import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CalendarPlus,
  CheckCircle2,
  CheckSquare,
  ExternalLink,
  FilePlus2,
  FileText,
  FolderOpen,
  Hash,
  RefreshCw,
  Search,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import { useDashboardContextBus } from '../state/contextBus';
import type { ObsidianScanResult, ObsidianWidgetConfig } from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

function timeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function buildObsidianUri(vaultName: string, relativePath: string): string {
  const cleanFile = relativePath.replace(/\.md$/i, '');
  return `obsidian://open?vault=${encodeURIComponent(vaultName)}&file=${encodeURIComponent(cleanFile)}`;
}

export const ObsidianWidget: React.FC<WidgetComponentProps<ObsidianWidgetConfig>> = ({
  widget,
  config,
  onUpdateConfig,
}) => {
  const [tab, setTab] = useState<'recent' | 'quick' | 'tasks'>('recent');
  const [quickMode, setQuickMode] = useState<'new' | 'daily'>('new');
  const [searchQuery, setSearchQuery] = useState('');
  const [data, setData] = useState<ObsidianScanResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Inline note preview state
  const [previewNote, setPreviewNote] = useState<{
    title: string;
    relativePath: string;
    content: string;
    modifiedAt: string;
  } | null>(null);

  // Quick note form state
  const [noteTitle, setNoteTitle] = useState('');
  const [noteTags, setNoteTags] = useState(config.defaultTags || '');
  const [noteBody, setNoteBody] = useState('');
  const [dailyText, setDailyText] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{ text: string; relativePath?: string } | null>(null);

  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  const scanVault = useCallback(
    async (queryOverride?: string) => {
      if (!config.vaultPath?.trim()) {
        setData(null);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await bridge.scanObsidianVault({
          vaultPath: config.vaultPath,
          maxNotes: config.maxNotes || 20,
          searchQuery: queryOverride ?? searchQuery,
        });
        setData(res);

        // Only publish full unfiltered vault summary to AI context
        if (!(queryOverride ?? searchQuery).trim()) {
          const noteLines = res.notes.slice(0, 10).map(
            (n) =>
              `- "${n.title}"${n.folder ? ` (${n.folder})` : ''} [${timeAgo(n.modifiedAt)}]${n.tags.length ? ` #${n.tags.join(' #')}` : ''}: ${n.excerpt || '(empty)'}`
          );
          const taskLines = res.openTasks
            .slice(0, 10)
            .map((t) => `- [ ] ${t.text} (in "${t.noteTitle}")`);

          publishSnapshot({
            widgetId: widget.id,
            widgetType: 'obsidian',
            title: widget.title,
            updatedAt: new Date(res.scannedAt).toLocaleTimeString(),
            summary: [
              `Obsidian Vault "${res.vaultName}": ${res.totalNotes} total notes (${res.modifiedToday} modified today)`,
              `Latest notes:\n${noteLines.join('\n') || '- None'}`,
              taskLines.length ? `\nOpen tasks in recent notes:\n${taskLines.join('\n')}` : '',
            ]
              .filter(Boolean)
              .join('\n'),
          });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to scan Obsidian vault');
      } finally {
        setLoading(false);
      }
    },
    [config.vaultPath, config.maxNotes, searchQuery, publishSnapshot, widget.id, widget.title]
  );

  useEffect(() => {
    const t = window.setTimeout(() => void scanVault(), 160);
    return () => window.clearTimeout(t);
  }, [scanVault]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  const handlePickVault = async () => {
    const folder = await bridge.pickObsidianVault();
    if (folder) {
      onUpdateConfig({ vaultPath: folder });
    }
  };

  const handleOpenPreview = async (relativePath: string) => {
    try {
      const note = await bridge.readObsidianNote({
        vaultPath: config.vaultPath,
        relativePath,
      });
      setPreviewNote(note);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read note');
    }
  };

  const handleOpenInObsidian = (relativePath: string) => {
    if (!data?.vaultName) return;
    void bridge.openExternal(buildObsidianUri(data.vaultName, relativePath));
  };

  const handleCreateQuickNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() && !noteBody.trim()) return;
    setSaving(true);
    setSaveNotice(null);
    setError(null);
    try {
      const tags = noteTags
        .split(/[,\s]+/)
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean);
      const created = await bridge.createObsidianQuickNote({
        vaultPath: config.vaultPath,
        folder: config.quickNoteFolder,
        title: noteTitle.trim(),
        content: noteBody,
        tags,
      });
      setNoteTitle('');
      setNoteBody('');
      setSaveNotice({
        text: `Created "${created.title}.md"`,
        relativePath: created.relativePath,
      });
      if (config.openInObsidianAfterCreate && data?.vaultName) {
        void bridge.openExternal(buildObsidianUri(data.vaultName, created.relativePath));
      }
      void scanVault('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create note');
    } finally {
      setSaving(false);
    }
  };

  const handleAppendDaily = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dailyText.trim()) return;
    setSaving(true);
    setSaveNotice(null);
    setError(null);
    try {
      const updated = await bridge.appendObsidianDailyNote({
        vaultPath: config.vaultPath,
        dailyFolder: config.dailyNotesFolder,
        text: dailyText,
      });
      setDailyText('');
      setSaveNotice({
        text: `Appended to Daily Note "${updated.title}.md"`,
        relativePath: updated.relativePath,
      });
      void scanVault('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to append to Daily Note');
    } finally {
      setSaving(false);
    }
  };

  if (!config.vaultPath?.trim()) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Connect a local <strong>Obsidian Vault</strong> folder to browse your latest notes, search
          your vault, track open Markdown tasks, and capture quick notes or daily entries—100%
          locally with zero API keys.
        </p>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void handlePickVault()}>
          <FolderOpen size={14} /> Select Obsidian Vault Folder
        </button>
      </div>
    );
  }

  // Inline note reader view
  if (previewNote) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
        <div className="field-row" style={{ gap: 8 }}>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => setPreviewNote(null)}
          >
            <ArrowLeft size={13} /> Back
          </button>
          <strong
            style={{
              fontSize: '0.86rem',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              flex: 1,
            }}
          >
            {previewNote.title}
          </strong>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => handleOpenInObsidian(previewNote.relativePath)}
            title="Open this note directly in Obsidian"
          >
            <ExternalLink size={12} /> Obsidian
          </button>
        </div>

        <div
          className="item-card"
          style={{
            flex: 1,
            overflowY: 'auto',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            fontSize: '0.81rem',
            lineHeight: 1.55,
            fontFamily: 'ui-monospace, Consolas, monospace',
          }}
        >
          {previewNote.content || '(Empty note)'}
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      {/* Tabs & Vault info */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
        <div className="seg-tabs">
          <button
            type="button"
            className={`seg-tab${tab === 'recent' ? ' active' : ''}`}
            onClick={() => setTab('recent')}
          >
            Recent {data ? `(${data.totalNotes})` : ''}
          </button>
          <button
            type="button"
            className={`seg-tab${tab === 'quick' ? ' active' : ''}`}
            onClick={() => setTab('quick')}
          >
            Quick Note
          </button>
          <button
            type="button"
            className={`seg-tab${tab === 'tasks' ? ' active' : ''}`}
            onClick={() => setTab('tasks')}
          >
            Tasks {data ? `(${data.openTasks.length})` : ''}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {data ? (
            <span className="pill" style={{ fontSize: '0.7rem' }} title={data.vaultPath}>
              <BookOpen size={11} style={{ color: 'var(--accent)' }} />
              {data.vaultName}
            </span>
          ) : null}
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            onClick={() => void scanVault()}
            disabled={loading}
            title="Rescan Obsidian vault"
            aria-label="Rescan Obsidian vault"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {error ? (
        <div className="status-inline error">
          <AlertCircle size={14} />
          <span>{error}</span>
        </div>
      ) : null}

      {saveNotice ? (
        <div className="status-inline ok" style={{ justifyContent: 'space-between' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <CheckCircle2 size={14} />
            <span>{saveNotice.text}</span>
          </span>
          {saveNotice.relativePath ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => handleOpenInObsidian(saveNotice.relativePath!)}
            >
              <ExternalLink size={11} /> Open
            </button>
          ) : null}
        </div>
      ) : null}

      {tab === 'recent' ? (
        <>
          <div style={{ position: 'relative', flexShrink: 0 }}>
            <Search
              size={13}
              style={{
                position: 'absolute',
                left: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              className="input"
              style={{ padding: '6px 10px 6px 30px', fontSize: '0.82rem' }}
              placeholder="Search notes, folders, #tags..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          {!data && loading ? (
            <div style={{ color: 'var(--text-secondary)', fontSize: '0.84rem' }}>Scanning vault...</div>
          ) : data && data.notes.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.83rem' }}>
              {searchQuery.trim() ? 'No matching notes found.' : 'No Markdown notes in this vault yet.'}
            </div>
          ) : (
            <div className="item-list" style={{ gap: 7 }}>
              {(data?.notes ?? []).map((note) => (
                <div
                  key={note.relativePath}
                  className="item-card clickable"
                  onClick={() => void handleOpenPreview(note.relativePath)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      void handleOpenPreview(note.relativePath);
                    }
                  }}
                >
                  <div className="field-row" style={{ marginBottom: 3 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      <FileText size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                      <strong
                        style={{
                          fontSize: '0.85rem',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {note.title}
                      </strong>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                      <span style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                        {timeAgo(note.modifiedAt)}
                      </span>
                      <button
                        type="button"
                        className="btn btn-icon btn-ghost"
                        style={{ width: 22, height: 22 }}
                        title="Open in Obsidian app"
                        aria-label={`Open ${note.title} in Obsidian`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenInObsidian(note.relativePath);
                        }}
                      >
                        <ExternalLink size={12} />
                      </button>
                    </div>
                  </div>

                  {note.excerpt ? (
                    <div
                      style={{
                        fontSize: '0.77rem',
                        color: 'var(--text-secondary)',
                        lineHeight: 1.4,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {note.excerpt}
                    </div>
                  ) : null}

                  {note.folder || note.tags.length > 0 ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>
                      {note.folder ? (
                        <span className="pill" style={{ padding: '1px 6px', fontSize: '0.68rem' }}>
                          {note.folder}
                        </span>
                      ) : null}
                      {note.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="pill"
                          style={{
                            padding: '1px 6px',
                            fontSize: '0.68rem',
                            color: 'var(--accent-strong)',
                          }}
                        >
                          <Hash size={9} />
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </>
      ) : null}

      {tab === 'quick' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="seg-tabs" style={{ alignSelf: 'flex-start' }}>
            <button
              type="button"
              className={`seg-tab${quickMode === 'new' ? ' active' : ''}`}
              onClick={() => setQuickMode('new')}
            >
              <FilePlus2 size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
              New Note
            </button>
            <button
              type="button"
              className={`seg-tab${quickMode === 'daily' ? ' active' : ''}`}
              onClick={() => setQuickMode('daily')}
            >
              <CalendarPlus size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
              Append to Daily Note
            </button>
          </div>

          {quickMode === 'new' ? (
            <form onSubmit={handleCreateQuickNote} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <input
                className="input"
                placeholder="Note title (leave blank for timestamped Quick Note)..."
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
              />
              <input
                className="input"
                placeholder="Tags (comma-separated, e.g. inbox, idea)"
                value={noteTags}
                onChange={(e) => setNoteTags(e.target.value)}
              />
              <textarea
                className="textarea"
                style={{ minHeight: 96 }}
                placeholder="Write Markdown content..."
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
              />
              <div className="field-row">
                <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                  Folder: <code>{config.quickNoteFolder || '(Vault Root)'}</code>
                </span>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={saving || (!noteTitle.trim() && !noteBody.trim())}
                >
                  <FilePlus2 size={13} /> {saving ? 'Saving...' : 'Create Note'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleAppendDaily} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <textarea
                className="textarea"
                style={{ minHeight: 96 }}
                placeholder="Drop a quick timestamped thought into today's YYYY-MM-DD.md Daily Note..."
                value={dailyText}
                onChange={(e) => setDailyText(e.target.value)}
              />
              <div className="field-row">
                <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                  Folder: <code>{config.dailyNotesFolder || '(Vault Root)'}</code>
                </span>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={saving || !dailyText.trim()}
                >
                  <CalendarPlus size={13} /> {saving ? 'Appending...' : 'Append to Today'}
                </button>
              </div>
            </form>
          )}
        </div>
      ) : null}

      {tab === 'tasks' ? (
        <div className="item-list" style={{ gap: 7 }}>
          {(data?.openTasks ?? []).length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.83rem' }}>
              No unchecked <code>- [ ]</code> tasks found in your recent notes.
            </div>
          ) : (
            (data?.openTasks ?? []).map((task, idx) => (
              <div
                key={`${task.relativePath}-${idx}`}
                className="item-card clickable"
                onClick={() => handleOpenInObsidian(task.relativePath)}
                title="Click to open note in Obsidian"
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 7, fontSize: '0.83rem' }}>
                  <CheckSquare size={14} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 2 }} />
                  <span>{task.text}</span>
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 4, paddingLeft: 21 }}>
                  From <strong>{task.noteTitle}</strong>
                </div>
              </div>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
};

export const ObsidianWidgetSettings: React.FC<WidgetSettingsProps<ObsidianWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  const handlePickVault = async () => {
    const folder = await bridge.pickObsidianVault();
    if (folder) {
      onUpdateConfig({ vaultPath: folder });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>Local Obsidian Vault Folder</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            className="input"
            placeholder="C:\Users\You\Documents\MyVault or /home/you/Vault"
            value={config.vaultPath}
            onChange={(e) => onUpdateConfig({ vaultPath: e.target.value })}
          />
          <button type="button" className="btn btn-primary" onClick={() => void handlePickVault()}>
            <FolderOpen size={14} /> Browse
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <label className="field-label">
          Quick Notes Subfolder (optional)
          <input
            className="input"
            placeholder="e.g. Inbox (leave blank for vault root)"
            value={config.quickNoteFolder}
            onChange={(e) => onUpdateConfig({ quickNoteFolder: e.target.value })}
          />
        </label>

        <label className="field-label">
          Daily Notes Subfolder (optional)
          <input
            className="input"
            placeholder="e.g. Daily Notes (leave blank for vault root)"
            value={config.dailyNotesFolder}
            onChange={(e) => onUpdateConfig({ dailyNotesFolder: e.target.value })}
          />
        </label>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <label className="field-label">
          Default Quick Note Tags
          <input
            className="input"
            placeholder="e.g. quick-note, inbox"
            value={config.defaultTags}
            onChange={(e) => onUpdateConfig({ defaultTags: e.target.value })}
          />
        </label>

        <label className="field-label">
          Recent Notes Count
          <input
            type="number"
            min={5}
            max={60}
            className="input"
            value={config.maxNotes || 20}
            onChange={(e) => onUpdateConfig({ maxNotes: Number(e.target.value) || 20 })}
          />
        </label>
      </div>

      <label className="field-row item-card">
        <div>
          <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>Open in Obsidian after creating a Quick Note</div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
            Automatically launches the newly created note in Obsidian via <code>obsidian://</code>.
          </div>
        </div>
        <input
          type="checkbox"
          checked={config.openInObsidianAfterCreate}
          onChange={(e) => onUpdateConfig({ openInObsidianAfterCreate: e.target.checked })}
        />
      </label>
    </div>
  );
};
