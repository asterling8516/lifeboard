import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import { useDashboardContextBus } from '../state/contextBus';
import type {
  ObsidianNoteSummary,
  ObsidianScanResult,
  ObsidianVaultEntry,
  ObsidianWidgetConfig,
} from '../types/dashboard';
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

function vaultNameFromPath(p: string): string {
  const clean = p.replace(/[\\/]+$/, '');
  const parts = clean.split(/[\\/]/);
  return parts[parts.length - 1] || 'Vault';
}

function resolveVaults(config: ObsidianWidgetConfig): ObsidianVaultEntry[] {
  const configured = (config.vaults ?? []).filter((v) => v.path?.trim());
  if (configured.length > 0) return configured;
  if (config.vaultPath?.trim()) {
    return [
      {
        id: 'vault-primary',
        name: vaultNameFromPath(config.vaultPath),
        path: config.vaultPath.trim(),
        quickNoteFolder: config.quickNoteFolder,
        dailyNotesFolder: config.dailyNotesFolder,
      },
    ];
  }
  return [];
}

function buildObsidianUri(vaultName: string, relativePath: string): string {
  const cleanFile = relativePath.replace(/\.md$/i, '');
  return `obsidian://open?vault=${encodeURIComponent(vaultName)}&file=${encodeURIComponent(cleanFile)}`;
}

interface MergedNote extends ObsidianNoteSummary {
  vaultId: string;
  vaultName: string;
  vaultPath: string;
}

interface MergedTask {
  noteTitle: string;
  relativePath: string;
  text: string;
  vaultId: string;
  vaultName: string;
  vaultPath: string;
}

interface MergedObsidianData {
  scannedAt: string;
  totalNotes: number;
  modifiedToday: number;
  notes: MergedNote[];
  openTasks: MergedTask[];
  vaultErrors: string[];
  vaultSummaries: Array<{ name: string; totalNotes: number; modifiedToday: number }>;
}

export const ObsidianWidget: React.FC<WidgetComponentProps<ObsidianWidgetConfig>> = ({
  widget,
  config,
  onUpdateConfig,
}) => {
  const vaults = useMemo(() => resolveVaults(config), [config]);
  const activeVaultId = useMemo(() => {
    if (vaults.length === 0) return '';
    if (config.activeVaultId === 'all' && vaults.length > 1) return 'all';
    if (config.activeVaultId && vaults.some((v) => v.id === config.activeVaultId)) {
      return config.activeVaultId;
    }
    return vaults.length > 1 ? 'all' : vaults[0].id;
  }, [vaults, config.activeVaultId]);

  const [tab, setTab] = useState<'recent' | 'quick' | 'tasks'>('recent');
  const [quickMode, setQuickMode] = useState<'new' | 'daily'>('new');
  const [quickTargetVaultId, setQuickTargetVaultId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [data, setData] = useState<MergedObsidianData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Inline note preview state
  const [previewNote, setPreviewNote] = useState<{
    title: string;
    relativePath: string;
    content: string;
    modifiedAt: string;
    vaultName: string;
  } | null>(null);

  // Quick note form state
  const [noteTitle, setNoteTitle] = useState('');
  const [noteTags, setNoteTags] = useState(config.defaultTags || '');
  const [noteBody, setNoteBody] = useState('');
  const [dailyText, setDailyText] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{
    text: string;
    relativePath?: string;
    vaultName?: string;
  } | null>(null);

  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  // Keep quick-note target vault valid
  const effectiveQuickVault = useMemo(() => {
    if (vaults.length === 0) return null;
    if (quickTargetVaultId && vaults.some((v) => v.id === quickTargetVaultId)) {
      return vaults.find((v) => v.id === quickTargetVaultId) ?? vaults[0];
    }
    if (activeVaultId !== 'all') {
      return vaults.find((v) => v.id === activeVaultId) ?? vaults[0];
    }
    return vaults[0];
  }, [vaults, quickTargetVaultId, activeVaultId]);

  const scanVaults = useCallback(
    async (queryOverride?: string) => {
      if (vaults.length === 0) {
        setData(null);
        return;
      }

      const targets =
        activeVaultId === 'all'
          ? vaults
          : vaults.filter((v) => v.id === activeVaultId);
      const scanList = targets.length > 0 ? targets : [vaults[0]];

      setLoading(true);
      setError(null);
      try {
        const maxNotes = config.maxNotes || 20;
        const perVaultLimit =
          scanList.length > 1 ? Math.max(8, Math.ceil((maxNotes * 1.4) / scanList.length)) : maxNotes;
        const q = queryOverride ?? searchQuery;

        const results = await Promise.allSettled(
          scanList.map(async (v) => {
            const res = await bridge.scanObsidianVault({
              vaultPath: v.path,
              maxNotes: perVaultLimit,
              searchQuery: q,
            });
            return { entry: v, res };
          })
        );

        const mergedNotes: MergedNote[] = [];
        const mergedTasks: MergedTask[] = [];
        const vaultErrors: string[] = [];
        const vaultSummaries: Array<{ name: string; totalNotes: number; modifiedToday: number }> = [];
        let totalNotes = 0;
        let modifiedToday = 0;
        let latestScanIso = new Date().toISOString();

        for (let i = 0; i < results.length; i++) {
          const r = results[i];
          const entry = scanList[i];
          if (r.status === 'rejected') {
            vaultErrors.push(
              `${entry.name}: ${r.reason instanceof Error ? r.reason.message : 'Scan failed'}`
            );
            continue;
          }
          const scan: ObsidianScanResult = r.value.res;
          const displayName = entry.name?.trim() || scan.vaultName;
          totalNotes += scan.totalNotes;
          modifiedToday += scan.modifiedToday;
          latestScanIso = scan.scannedAt;
          vaultSummaries.push({
            name: displayName,
            totalNotes: scan.totalNotes,
            modifiedToday: scan.modifiedToday,
          });

          for (const n of scan.notes) {
            mergedNotes.push({
              ...n,
              vaultId: entry.id,
              vaultName: scan.vaultName,
              vaultPath: scan.vaultPath,
            });
          }
          for (const t of scan.openTasks) {
            mergedTasks.push({
              ...t,
              vaultId: entry.id,
              vaultName: scan.vaultName,
              vaultPath: scan.vaultPath,
            });
          }
        }

        mergedNotes.sort(
          (a, b) => new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime()
        );

        const nextData: MergedObsidianData = {
          scannedAt: latestScanIso,
          totalNotes,
          modifiedToday,
          notes: mergedNotes.slice(0, maxNotes),
          openTasks: mergedTasks.slice(0, 40),
          vaultErrors,
          vaultSummaries,
        };

        setData(nextData);
        if (vaultErrors.length > 0 && vaultSummaries.length === 0) {
          setError(vaultErrors.join(' | '));
        }

        // Only publish full unfiltered vault summary to AI context
        if (!q.trim() && vaultSummaries.length > 0) {
          const headerLine =
            vaultSummaries.length > 1
              ? `Obsidian Vaults (${vaultSummaries.map((vs) => `"${vs.name}": ${vs.totalNotes}`).join(', ')}) — ${totalNotes} total notes (${modifiedToday} modified today)`
              : `Obsidian Vault "${vaultSummaries[0].name}": ${totalNotes} total notes (${modifiedToday} modified today)`;
          const noteLines = nextData.notes.slice(0, 10).map(
            (n) =>
              `- "${n.title}"${vaultSummaries.length > 1 ? ` [${n.vaultName}]` : ''}${n.folder ? ` (${n.folder})` : ''} [${timeAgo(n.modifiedAt)}]${n.tags.length ? ` #${n.tags.join(' #')}` : ''}: ${n.excerpt || '(empty)'}`
          );
          const taskLines = nextData.openTasks
            .slice(0, 10)
            .map(
              (t) =>
                `- [ ] ${t.text} (in "${t.noteTitle}"${vaultSummaries.length > 1 ? ` [${t.vaultName}]` : ''})`
            );

          publishSnapshot({
            widgetId: widget.id,
            widgetType: 'obsidian',
            title: widget.title,
            updatedAt: new Date(latestScanIso).toLocaleTimeString(),
            summary: [
              headerLine,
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
    [vaults, activeVaultId, config.maxNotes, searchQuery, publishSnapshot, widget.id, widget.title]
  );

  useEffect(() => {
    const t = window.setTimeout(() => void scanVaults(), 160);
    return () => window.clearTimeout(t);
  }, [scanVaults]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  const handleAddVaultQuick = async () => {
    const folder = await bridge.pickObsidianVault();
    if (!folder) return;
    const existing = resolveVaults(config);
    if (existing.some((v) => v.path.toLowerCase() === folder.toLowerCase())) {
      const match = existing.find((v) => v.path.toLowerCase() === folder.toLowerCase())!;
      onUpdateConfig({ activeVaultId: match.id });
      return;
    }
    const newEntry: ObsidianVaultEntry = {
      id: `vault-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: vaultNameFromPath(folder),
      path: folder,
      quickNoteFolder: config.quickNoteFolder || '',
      dailyNotesFolder: config.dailyNotesFolder || '',
    };
    const nextVaults = [...existing, newEntry];
    onUpdateConfig({
      vaultPath: nextVaults[0].path,
      vaults: nextVaults,
      activeVaultId: nextVaults.length > 1 ? 'all' : newEntry.id,
    });
  };

  const handleOpenPreview = async (note: MergedNote) => {
    try {
      const read = await bridge.readObsidianNote({
        vaultPath: note.vaultPath,
        relativePath: note.relativePath,
      });
      setPreviewNote({
        ...read,
        vaultName: note.vaultName,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read note');
    }
  };

  const handleOpenInObsidian = (vaultName: string, relativePath: string) => {
    if (!vaultName) return;
    void bridge.openExternal(buildObsidianUri(vaultName, relativePath));
  };

  const handleCreateQuickNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveQuickVault || (!noteTitle.trim() && !noteBody.trim())) return;
    setSaving(true);
    setSaveNotice(null);
    setError(null);
    try {
      const tags = noteTags
        .split(/[,\s]+/)
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean);
      const created = await bridge.createObsidianQuickNote({
        vaultPath: effectiveQuickVault.path,
        folder: effectiveQuickVault.quickNoteFolder ?? config.quickNoteFolder,
        title: noteTitle.trim(),
        content: noteBody,
        tags,
      });
      const actualVaultName = vaultNameFromPath(effectiveQuickVault.path);
      setNoteTitle('');
      setNoteBody('');
      setSaveNotice({
        text: `Created "${created.title}.md" in ${effectiveQuickVault.name}`,
        relativePath: created.relativePath,
        vaultName: actualVaultName,
      });
      if (config.openInObsidianAfterCreate) {
        void bridge.openExternal(buildObsidianUri(actualVaultName, created.relativePath));
      }
      void scanVaults('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create note');
    } finally {
      setSaving(false);
    }
  };

  const handleAppendDaily = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveQuickVault || !dailyText.trim()) return;
    setSaving(true);
    setSaveNotice(null);
    setError(null);
    try {
      const updated = await bridge.appendObsidianDailyNote({
        vaultPath: effectiveQuickVault.path,
        dailyFolder: effectiveQuickVault.dailyNotesFolder ?? config.dailyNotesFolder,
        text: dailyText,
      });
      const actualVaultName = vaultNameFromPath(effectiveQuickVault.path);
      setDailyText('');
      setSaveNotice({
        text: `Appended to Daily Note "${updated.title}.md" in ${effectiveQuickVault.name}`,
        relativePath: updated.relativePath,
        vaultName: actualVaultName,
      });
      void scanVaults('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to append to Daily Note');
    } finally {
      setSaving(false);
    }
  };

  if (vaults.length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Connect one or more local <strong>Obsidian Vault</strong> folders to browse your latest
          notes, search across vaults, track open Markdown tasks, and capture quick notes or daily
          entries—100% locally with zero API keys.
        </p>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleAddVaultQuick()}>
          <FolderOpen size={14} /> Add Obsidian Vault Folder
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
          {vaults.length > 1 ? (
            <span className="pill" style={{ fontSize: '0.68rem' }}>
              {previewNote.vaultName}
            </span>
          ) : null}
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => handleOpenInObsidian(previewNote.vaultName, previewNote.relativePath)}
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

  const showVaultBadge = vaults.length > 1 && activeVaultId === 'all';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      {/* Tabs & Vault Selector */}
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
          {vaults.length > 1 ? (
            <select
              className="select"
              style={{
                width: 'auto',
                maxWidth: 148,
                padding: '3px 8px',
                fontSize: '0.73rem',
                borderRadius: 999,
              }}
              aria-label="Filter by Obsidian vault"
              value={activeVaultId}
              onChange={(e) => onUpdateConfig({ activeVaultId: e.target.value })}
            >
              <option value="all">All Vaults ({vaults.length})</option>
              {vaults.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="pill" style={{ fontSize: '0.7rem' }} title={vaults[0].path}>
              <BookOpen size={11} style={{ color: 'var(--accent)' }} />
              {vaults[0].name}
            </span>
          )}
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            onClick={() => void handleAddVaultQuick()}
            title="Add another Obsidian vault"
            aria-label="Add another Obsidian vault"
          >
            <Plus size={13} />
          </button>
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            onClick={() => void scanVaults()}
            disabled={loading}
            title="Rescan Obsidian vaults"
            aria-label="Rescan Obsidian vaults"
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

      {data && data.vaultErrors.length > 0 && data.vaultSummaries.length > 0 ? (
        <div className="status-inline error" style={{ fontSize: '0.74rem' }}>
          <AlertCircle size={13} />
          <span>{data.vaultErrors.join(' • ')}</span>
        </div>
      ) : null}

      {saveNotice ? (
        <div className="status-inline ok" style={{ justifyContent: 'space-between' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <CheckCircle2 size={14} />
            <span>{saveNotice.text}</span>
          </span>
          {saveNotice.relativePath && saveNotice.vaultName ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => handleOpenInObsidian(saveNotice.vaultName!, saveNotice.relativePath!)}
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
              placeholder={
                vaults.length > 1 && activeVaultId === 'all'
                  ? 'Search across all vaults, folders, #tags...'
                  : 'Search notes, folders, #tags...'
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          {!data && loading ? (
            <div style={{ color: 'var(--text-secondary)', fontSize: '0.84rem' }}>
              Scanning {vaults.length > 1 ? 'vaults' : 'vault'}...
            </div>
          ) : data && data.notes.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.83rem' }}>
              {searchQuery.trim() ? 'No matching notes found.' : 'No Markdown notes found yet.'}
            </div>
          ) : (
            <div className="item-list" style={{ gap: 7 }}>
              {(data?.notes ?? []).map((note) => (
                <div
                  key={`${note.vaultId}::${note.relativePath}`}
                  className="item-card clickable"
                  onClick={() => void handleOpenPreview(note)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      void handleOpenPreview(note);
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
                          handleOpenInObsidian(note.vaultName, note.relativePath);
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

                  {showVaultBadge || note.folder || note.tags.length > 0 ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>
                      {showVaultBadge ? (
                        <span
                          className="pill"
                          style={{
                            padding: '1px 6px',
                            fontSize: '0.68rem',
                            borderColor: 'color-mix(in oklab, var(--accent) 45%, transparent)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <BookOpen size={9} style={{ color: 'var(--accent)' }} />
                          {note.vaultName}
                        </span>
                      ) : null}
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
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div className="seg-tabs">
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

            {vaults.length > 1 && effectiveQuickVault ? (
              <select
                className="select"
                style={{ width: 'auto', padding: '4px 8px', fontSize: '0.76rem' }}
                aria-label="Target vault for quick note"
                value={effectiveQuickVault.id}
                onChange={(e) => setQuickTargetVaultId(e.target.value)}
              >
                {vaults.map((v) => (
                  <option key={v.id} value={v.id}>
                    Save to: {v.name}
                  </option>
                ))}
              </select>
            ) : null}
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
                  {effectiveQuickVault?.name}:{' '}
                  <code>
                    {(effectiveQuickVault?.quickNoteFolder ?? config.quickNoteFolder) || '(Vault Root)'}
                  </code>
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
                  {effectiveQuickVault?.name}:{' '}
                  <code>
                    {(effectiveQuickVault?.dailyNotesFolder ?? config.dailyNotesFolder) || '(Vault Root)'}
                  </code>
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
                key={`${task.vaultId}::${task.relativePath}-${idx}`}
                className="item-card clickable"
                onClick={() => handleOpenInObsidian(task.vaultName, task.relativePath)}
                title="Click to open note in Obsidian"
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 7, fontSize: '0.83rem' }}>
                  <CheckSquare size={14} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 2 }} />
                  <span>{task.text}</span>
                </div>
                <div
                  style={{
                    fontSize: '0.72rem',
                    color: 'var(--text-muted)',
                    marginTop: 4,
                    paddingLeft: 21,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    flexWrap: 'wrap',
                  }}
                >
                  <span>
                    From <strong>{task.noteTitle}</strong>
                  </span>
                  {showVaultBadge ? (
                    <span className="pill" style={{ padding: '0 6px', fontSize: '0.66rem' }}>
                      {task.vaultName}
                    </span>
                  ) : null}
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
  const vaults = resolveVaults(config);

  const commitVaults = (nextVaults: ObsidianVaultEntry[], nextActiveId?: string) => {
    onUpdateConfig({
      vaults: nextVaults,
      vaultPath: nextVaults[0]?.path ?? '',
      ...(nextActiveId !== undefined ? { activeVaultId: nextActiveId } : {}),
    });
  };

  const handleAddVault = async () => {
    const folder = await bridge.pickObsidianVault();
    if (!folder) return;
    const entry: ObsidianVaultEntry = {
      id: `vault-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: vaultNameFromPath(folder),
      path: folder,
      quickNoteFolder: config.quickNoteFolder || '',
      dailyNotesFolder: config.dailyNotesFolder || '',
    };
    commitVaults([...vaults, entry], vaults.length >= 1 ? 'all' : entry.id);
  };

  const handleBrowseVault = async (id: string) => {
    const folder = await bridge.pickObsidianVault();
    if (!folder) return;
    const next = vaults.map((v) =>
      v.id === id
        ? { ...v, path: folder, name: v.name.trim() ? v.name : vaultNameFromPath(folder) }
        : v
    );
    commitVaults(next);
  };

  const handleUpdateVault = (id: string, patch: Partial<ObsidianVaultEntry>) => {
    commitVaults(vaults.map((v) => (v.id === id ? { ...v, ...patch } : v)));
  };

  const handleRemoveVault = (id: string) => {
    const next = vaults.filter((v) => v.id !== id);
    const nextActive =
      config.activeVaultId === id
        ? next.length > 1
          ? 'all'
          : (next[0]?.id ?? '')
        : config.activeVaultId;
    commitVaults(next, nextActive);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="field-row">
          <div>
            <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>
              Connected Obsidian Vaults ({vaults.length})
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              Add as many local vaults as you want — view them unified or switch individually in the widget.
            </div>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleAddVault()}>
            <Plus size={13} /> Add Vault
          </button>
        </div>

        {vaults.length === 0 ? (
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', padding: '6px 0' }}>
            No vaults connected yet. Click <strong>Add Vault</strong> to pick a local folder.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {vaults.map((v) => (
              <div
                key={v.id}
                style={{
                  padding: 10,
                  borderRadius: 10,
                  border: '1px solid var(--border-subtle)',
                  background: 'rgba(var(--surface-2-rgb), 0.35)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input
                    className="input"
                    style={{ width: 155, flexShrink: 0 }}
                    placeholder="Vault name"
                    value={v.name}
                    onChange={(e) => handleUpdateVault(v.id, { name: e.target.value })}
                  />
                  <input
                    className="input"
                    style={{ flex: 1 }}
                    placeholder="C:\Users\You\Documents\MyVault"
                    value={v.path}
                    onChange={(e) => handleUpdateVault(v.id, { path: e.target.value })}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleBrowseVault(v.id)}
                    title="Browse folder"
                  >
                    <FolderOpen size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => handleRemoveVault(v.id)}
                    title="Remove vault"
                    aria-label={`Remove ${v.name}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <input
                    className="input"
                    style={{ fontSize: '0.78rem', padding: '5px 8px' }}
                    placeholder="Quick notes subfolder (optional, e.g. Inbox)"
                    value={v.quickNoteFolder ?? ''}
                    onChange={(e) => handleUpdateVault(v.id, { quickNoteFolder: e.target.value })}
                  />
                  <input
                    className="input"
                    style={{ fontSize: '0.78rem', padding: '5px 8px' }}
                    placeholder="Daily notes subfolder (optional, e.g. Daily Notes)"
                    value={v.dailyNotesFolder ?? ''}
                    onChange={(e) => handleUpdateVault(v.id, { dailyNotesFolder: e.target.value })}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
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
