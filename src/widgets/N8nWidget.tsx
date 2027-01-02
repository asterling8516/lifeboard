import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  KeyRound,
  Pause,
  Play,
  RefreshCw,
  Workflow,
  XCircle,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import { useDashboardContextBus } from '../state/contextBus';
import type {
  N8nDashboardResponse,
  N8nWidgetConfig,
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
  return `${days}d ago`;
}

function formatMs(ms?: number): string {
  if (ms === undefined) return '';
  if (ms < 1000) return `${ms}ms`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return `${mins}m ${rem}s`;
}

function getStatusStyle(status: string): {
  label: string;
  color: string;
  bg: string;
  border: string;
  Icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>;
} {
  if (status === 'success') {
    return {
      label: 'Success',
      color: '#6ee7b7',
      bg: 'color-mix(in oklab, #10b981 15%, transparent)',
      border: 'color-mix(in oklab, #10b981 40%, transparent)',
      Icon: CheckCircle2,
    };
  }
  if (status === 'error' || status === 'crashed') {
    return {
      label: status === 'crashed' ? 'Crashed' : 'Error',
      color: '#fda4af',
      bg: 'color-mix(in oklab, #f43f5e 16%, transparent)',
      border: 'color-mix(in oklab, #f43f5e 45%, transparent)',
      Icon: XCircle,
    };
  }
  return {
    label: status.charAt(0).toUpperCase() + status.slice(1),
    color: '#fcd34d',
    bg: 'color-mix(in oklab, #f59e0b 15%, transparent)',
    border: 'color-mix(in oklab, #f59e0b 40%, transparent)',
    Icon: Clock,
  };
}

export const N8nWidget: React.FC<WidgetComponentProps<N8nWidgetConfig>> = ({
  widget,
  config,
  onUpdateConfig,
  onOpenSettings,
}) => {
  const [tab, setTab] = useState<'executions' | 'workflows'>(config.defaultTab || 'executions');
  const [execFilter, setExecFilter] = useState<'all' | 'error' | 'success'>('all');
  const [data, setData] = useState<N8nDashboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inlineUrl, setInlineUrl] = useState(config.serverUrl || '');
  const [inlineApiKey, setInlineApiKey] = useState('');
  const [inlineSelfSigned, setInlineSelfSigned] = useState(Boolean(config.allowSelfSigned));
  const [savingInline, setSavingInline] = useState(false);
  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  const loadN8n = useCallback(async () => {
    if (!config.serverUrl?.trim()) {
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await bridge.fetchN8nDashboard({
        serverUrl: config.serverUrl,
        limit: config.limit || 20,
        allowSelfSigned: Boolean(config.allowSelfSigned),
      });
      setData(res);

      const execLines = res.executions.slice(0, 10).map(
        (ex) =>
          `- [${ex.status.toUpperCase()}] ${ex.workflowName} (${ex.mode}, ${timeAgo(ex.startedAt)}${ex.durationMs !== undefined ? `, ${formatMs(ex.durationMs)}` : ''})`
      );
      const activeWfNames = res.workflows
        .filter((w) => w.active)
        .map((w) => w.name)
        .slice(0, 12);

      publishSnapshot({
        widgetId: widget.id,
        widgetType: 'n8n',
        title: widget.title,
        updatedAt: new Date(res.fetchedAt).toLocaleTimeString(),
        summary: [
          `n8n instance: ${res.summary.activeWorkflows}/${res.summary.totalWorkflows} workflows active | Recent runs: ${res.summary.recentSuccess} success, ${res.summary.recentErrors} error(s), ${res.summary.recentRunning} running/waiting`,
          activeWfNames.length ? `Active workflows: ${activeWfNames.join(', ')}` : '',
          `Latest executions:\n${execLines.join('\n') || '- None'}`,
        ]
          .filter(Boolean)
          .join('\n'),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect to n8n');
    } finally {
      setLoading(false);
    }
  }, [config.serverUrl, config.limit, config.allowSelfSigned, publishSnapshot, widget.id, widget.title]);

  useEffect(() => {
    void loadN8n();
    const timer = window.setInterval(
      () => void loadN8n(),
      Math.max(1, config.refreshMinutes || 3) * 60000
    );
    return () => window.clearInterval(timer);
  }, [loadN8n, config.refreshMinutes]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  const filteredExecutions = useMemo(() => {
    const list = data?.executions ?? [];
    if (execFilter === 'all') return list;
    if (execFilter === 'error') {
      return list.filter((e) => e.status === 'error' || e.status === 'crashed');
    }
    return list.filter((e) => e.status === 'success');
  }, [data, execFilter]);

  const handleToggleWorkflow = async (wfId: string, nextActive: boolean) => {
    setTogglingId(wfId);
    setError(null);
    try {
      await bridge.toggleN8nWorkflow({
        serverUrl: config.serverUrl,
        workflowId: wfId,
        active: nextActive,
        allowSelfSigned: Boolean(config.allowSelfSigned),
      });
      await loadN8n();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not toggle workflow');
    } finally {
      setTogglingId(null);
    }
  };

  const handleInlineConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = inlineUrl.trim();
    if (!cleanUrl) return;
    setSavingInline(true);
    setError(null);
    try {
      if (inlineApiKey.trim()) {
        await bridge.setSecret('n8nApiKey', inlineApiKey.trim());
        setInlineApiKey('');
      }
      onUpdateConfig({
        serverUrl: cleanUrl,
        allowSelfSigned: inlineSelfSigned,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save n8n settings');
    } finally {
      setSavingInline(false);
    }
  };

  if (!config.serverUrl?.trim()) {
    return (
      <form
        onSubmit={handleInlineConnect}
        style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
      >
        <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
          Point this widget at your local, LAN, or hosted <strong>n8n</strong> instance URL and API key.
        </p>
        <input
          className="input"
          style={{ fontSize: '0.8rem', padding: '6px 9px' }}
          placeholder="http://localhost:5678 or http://192.168.1.50:5678"
          value={inlineUrl}
          onChange={(e) => setInlineUrl(e.target.value)}
        />
        <input
          type="password"
          className="input"
          style={{ fontSize: '0.8rem', padding: '6px 9px' }}
          placeholder="n8n API Key (optional if already saved)"
          value={inlineApiKey}
          onChange={(e) => setInlineApiKey(e.target.value)}
        />
        <div className="field-row" style={{ gap: 8 }}>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: '0.74rem',
              color: 'var(--text-secondary)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={inlineSelfSigned}
              onChange={(e) => setInlineSelfSigned(e.target.checked)}
            />
            <span>Self-signed HTTPS</span>
          </label>
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            disabled={savingInline || !inlineUrl.trim()}
          >
            <Workflow size={13} /> {savingInline ? 'Saving...' : 'Connect n8n'}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      {/* Tabs & Health Summary */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
        <div className="seg-tabs">
          <button
            type="button"
            className={`seg-tab${tab === 'executions' ? ' active' : ''}`}
            onClick={() => setTab('executions')}
          >
            Executions
          </button>
          <button
            type="button"
            className={`seg-tab${tab === 'workflows' ? ' active' : ''}`}
            onClick={() => setTab('workflows')}
          >
            Workflows {data ? `(${data.summary.activeWorkflows}/${data.summary.totalWorkflows})` : ''}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            className="pill"
            style={{ fontSize: '0.68rem', cursor: 'pointer', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            onClick={onOpenSettings}
            title={`Connected to ${config.serverUrl} — click to change URL or API key`}
          >
            {config.serverUrl.replace(/^https?:\/\//i, '')}
          </button>
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            onClick={() => void loadN8n()}
            disabled={loading}
            title="Refresh n8n executions"
            aria-label="Refresh n8n"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {/* Health stats pills */}
      {data && !data.missingApiKey ? (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className={`context-chip${tab === 'executions' && execFilter === 'all' ? ' enabled' : ''}`}
            onClick={() => {
              setTab('executions');
              setExecFilter('all');
            }}
          >
            All ({data.executions.length})
          </button>
          <button
            type="button"
            className={`context-chip${tab === 'executions' && execFilter === 'success' ? ' enabled' : ''}`}
            onClick={() => {
              setTab('executions');
              setExecFilter('success');
            }}
          >
            <CheckCircle2 size={11} style={{ color: '#6ee7b7' }} />
            OK ({data.summary.recentSuccess})
          </button>
          <button
            type="button"
            className={`context-chip${tab === 'executions' && execFilter === 'error' ? ' enabled' : ''}`}
            style={
              data.summary.recentErrors > 0
                ? { borderColor: 'color-mix(in oklab, #f43f5e 50%, transparent)', color: '#fda4af' }
                : undefined
            }
            onClick={() => {
              setTab('executions');
              setExecFilter('error');
            }}
          >
            <XCircle size={11} />
            Errors ({data.summary.recentErrors})
          </button>
        </div>
      ) : null}

      {data?.missingApiKey ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
          <div className="status-inline error">
            <KeyRound size={13} />
            <span>n8n API Key missing</span>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
            <KeyRound size={13} /> Set n8n API Key
          </button>
        </div>
      ) : null}

      {error ? (
        <div className="status-inline error">
          <AlertCircle size={14} />
          <span>{error}</span>
        </div>
      ) : null}

      {!data && loading ? (
        <div style={{ color: 'var(--text-secondary)', fontSize: '0.84rem' }}>
          Fetching n8n executions...
        </div>
      ) : null}

      {data && !data.missingApiKey && tab === 'executions' ? (
        <div className="item-list" style={{ gap: 7, flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {filteredExecutions.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
              No matching executions found.
            </div>
          ) : (
            filteredExecutions.map((ex) => {
              const st = getStatusStyle(ex.status);
              const StatusIcon = st.Icon;
              return (
                <div
                  key={ex.id}
                  className="item-card clickable"
                  style={{ borderLeft: `3px solid ${st.border}`, padding: '8px 10px' }}
                  onClick={() => void bridge.openExternal(ex.webUrl)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') void bridge.openExternal(ex.webUrl);
                  }}
                >
                  <div className="field-row" style={{ gap: 8 }}>
                    <strong
                      style={{
                        fontSize: '0.84rem',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {ex.workflowName}
                    </strong>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: '2px 7px',
                        borderRadius: 999,
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        color: st.color,
                        background: st.bg,
                        border: `1px solid ${st.border}`,
                        flexShrink: 0,
                      }}
                    >
                      <StatusIcon size={11} />
                      {st.label}
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      gap: 8,
                      fontSize: '0.72rem',
                      color: 'var(--text-muted)',
                      marginTop: 4,
                      alignItems: 'center',
                    }}
                  >
                    <span>#{ex.id}</span>
                    <span>· {ex.mode}</span>
                    {ex.durationMs !== undefined ? <span>· {formatMs(ex.durationMs)}</span> : null}
                    <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      {timeAgo(ex.startedAt)}
                      <ExternalLink size={10} />
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : null}

      {data && !data.missingApiKey && tab === 'workflows' ? (
        <div className="item-list" style={{ gap: 7, flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {data.workflows.map((wf) => (
            <div key={wf.id} className="item-card field-row" style={{ padding: '8px 10px', gap: 8 }}>
              <div
                style={{ minWidth: 0, flex: 1, cursor: 'pointer' }}
                onClick={() => void bridge.openExternal(wf.webUrl)}
              >
                <div
                  style={{
                    fontWeight: 600,
                    fontSize: '0.84rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Workflow size={13} style={{ color: wf.active ? 'var(--success)' : 'var(--text-muted)', flexShrink: 0 }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {wf.name}
                  </span>
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
                  {wf.active ? 'Active' : 'Inactive'} · {wf.nodeCount} nodes
                </div>
              </div>

              <button
                type="button"
                className={`btn btn-sm${wf.active ? '' : ' btn-primary'}`}
                disabled={togglingId === wf.id}
                onClick={() => void handleToggleWorkflow(wf.id, !wf.active)}
                title={wf.active ? 'Deactivate workflow' : 'Activate workflow'}
              >
                {wf.active ? <Pause size={12} /> : <Play size={12} />}
                <span>{wf.active ? 'Pause' : 'Activate'}</span>
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
};

export const N8nWidgetSettings: React.FC<WidgetSettingsProps<N8nWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  const [keyDraft, setKeyDraft] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    bridge
      .getSecretsStatus()
      .then((s) => setHasKey(Boolean(s.n8nApiKey)))
      .catch(() => {});
  }, []);

  const saveKey = async () => {
    const res = await bridge.setSecret('n8nApiKey', keyDraft);
    const status = await bridge.getSecretsStatus();
    setHasKey(Boolean(status.n8nApiKey));
    setNotice(
      keyDraft.trim()
        ? `n8n API key saved${res.encrypted ? ' (OS-encrypted)' : ''}.`
        : 'n8n API key cleared.'
    );
    setKeyDraft('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {notice ? (
        <div className="status-inline ok">
          <CheckCircle2 size={14} />
          <span>{notice}</span>
        </div>
      ) : null}

      <label className="field-label">
        n8n Instance URL
        <input
          className="input"
          placeholder="http://localhost:5678, http://192.168.1.50:5678, or https://n8n.yourdomain.com"
          value={config.serverUrl}
          onChange={(e) => onUpdateConfig({ serverUrl: e.target.value })}
        />
      </label>

      <label className="field-row item-card">
        <div>
          <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>Allow Self-Signed HTTPS Certificates</div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
            Enable for local/LAN n8n instances running behind a self-signed TLS certificate.
          </div>
        </div>
        <input
          type="checkbox"
          checked={Boolean(config.allowSelfSigned)}
          onChange={(e) => onUpdateConfig({ allowSelfSigned: e.target.checked })}
        />
      </label>

      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="field-row">
          <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>
            n8n Public API Key (n8n Settings → n8n API → Create an API key)
          </span>
          <span className="pill">{hasKey ? 'Key Saved' : 'Not set'}</span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type="password"
            className="input"
            placeholder={hasKey ? 'Enter new API key to replace or leave blank & click Clear' : 'Paste X-N8N-API-KEY...'}
            value={keyDraft}
            onChange={(e) => setKeyDraft(e.target.value)}
          />
          <button type="button" className="btn btn-primary" onClick={() => void saveKey()}>
            {keyDraft.trim() ? 'Save' : 'Clear'}
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
        <label className="field-label">
          Default Tab
          <select
            className="select"
            value={config.defaultTab || 'executions'}
            onChange={(e) =>
              onUpdateConfig({ defaultTab: e.target.value as 'executions' | 'workflows' })
            }
          >
            <option value="executions">Executions</option>
            <option value="workflows">Workflows</option>
          </select>
        </label>
        <label className="field-label">
          Executions Limit
          <input
            type="number"
            min={5}
            max={50}
            className="input"
            value={config.limit || 20}
            onChange={(e) => onUpdateConfig({ limit: Number(e.target.value) || 20 })}
          />
        </label>
        <label className="field-label">
          Refresh (min)
          <input
            type="number"
            min={1}
            max={60}
            className="input"
            value={config.refreshMinutes || 3}
            onChange={(e) => onUpdateConfig({ refreshMinutes: Number(e.target.value) || 3 })}
          />
        </label>
      </div>
    </div>
  );
};
