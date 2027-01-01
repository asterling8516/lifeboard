import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Plus,
  RefreshCw,
  Trash2,
  XCircle,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import { useDashboardContextBus } from '../state/contextBus';
import type {
  UptimeCheckResult,
  UptimeTargetConfig,
  UptimeWidgetConfig,
} from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

function getStatusBadge(status: UptimeCheckResult['status']) {
  if (status === 'up') {
    return {
      label: 'Up',
      color: '#6ee7b7',
      bg: 'color-mix(in oklab, #10b981 15%, transparent)',
      border: 'color-mix(in oklab, #10b981 42%, transparent)',
      dot: '#10b981',
      Icon: CheckCircle2,
    };
  }
  if (status === 'degraded') {
    return {
      label: 'Slow / Warn',
      color: '#fcd34d',
      bg: 'color-mix(in oklab, #f59e0b 15%, transparent)',
      border: 'color-mix(in oklab, #f59e0b 42%, transparent)',
      dot: '#f59e0b',
      Icon: AlertTriangle,
    };
  }
  return {
    label: 'Down',
    color: '#fda4af',
    bg: 'color-mix(in oklab, #f43f5e 16%, transparent)',
    border: 'color-mix(in oklab, #f43f5e 45%, transparent)',
    dot: '#f43f5e',
    Icon: XCircle,
  };
}

export const UptimeWidget: React.FC<WidgetComponentProps<UptimeWidgetConfig>> = ({
  widget,
  config,
  onOpenSettings,
}) => {
  const [results, setResults] = useState<UptimeCheckResult[]>([]);
  const [historyMap, setHistoryMap] = useState<Record<string, Array<'up' | 'degraded' | 'down'>>>({});
  const [loading, setLoading] = useState(false);
  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  const runChecks = useCallback(async () => {
    if ((config.targets ?? []).length === 0) {
      setResults([]);
      return;
    }
    setLoading(true);
    try {
      const res = await bridge.checkUptimeTargets(config.targets);
      setResults(res.results);
      setHistoryMap((prev) => {
        const next = { ...prev };
        for (const r of res.results) {
          next[r.id] = [...(next[r.id] ?? []), r.status].slice(-16);
        }
        return next;
      });

      const downCount = res.results.filter((r) => r.status === 'down').length;
      const lines = res.results.map(
        (r) =>
          `- ${r.name} (${r.url}): ${r.status.toUpperCase()} (${r.latencyMs}ms${r.httpStatus ? `, HTTP ${r.httpStatus}` : ''}${r.error ? `, ${r.error}` : ''})`
      );
      publishSnapshot({
        widgetId: widget.id,
        widgetType: 'uptime',
        title: widget.title,
        updatedAt: new Date(res.checkedAt).toLocaleTimeString(),
        summary: [
          `Uptime Monitor: ${res.results.length - downCount}/${res.results.length} services reachable${downCount > 0 ? ` (${downCount} DOWN!)` : ''}`,
          lines.join('\n'),
        ].join('\n'),
      });
    } finally {
      setLoading(false);
    }
  }, [config.targets, publishSnapshot, widget.id, widget.title]);

  useEffect(() => {
    void runChecks();
    const timer = window.setInterval(
      () => void runChecks(),
      Math.max(15, config.refreshSeconds || 60) * 1000
    );
    return () => window.clearInterval(timer);
  }, [runChecks, config.refreshSeconds]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  if ((config.targets ?? []).length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Monitor websites, domains, or homelab services (n8n, Audiobookshelf, Proxmox, etc.) with
          live HTTP health checks and response latency.
        </p>
        <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
          <Plus size={14} /> Add Services to Monitor
        </button>
      </div>
    );
  }

  const upCount = results.filter((r) => r.status === 'up').length;
  const downCount = results.filter((r) => r.status === 'down').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      <div className="field-row" style={{ gap: 6, flexShrink: 0 }}>
        {results.length > 0 ? (
          <span className={`status-inline ${downCount > 0 ? 'error' : 'ok'}`} style={{ padding: '3px 8px' }}>
            {downCount > 0 ? <XCircle size={13} /> : <CheckCircle2 size={13} />}
            <span>
              {downCount > 0
                ? `${downCount} down · ${upCount}/${results.length} up`
                : `All ${results.length} operational`}
            </span>
          </span>
        ) : (
          <span className="pill">
            <Activity size={11} /> Checking {config.targets.length} service(s)...
          </span>
        )}

        <button
          type="button"
          className="btn btn-icon btn-ghost"
          onClick={() => void runChecks()}
          disabled={loading}
          title="Check all services now"
          aria-label="Refresh uptime checks"
        >
          <RefreshCw size={13} />
        </button>
      </div>

      <div className="item-list" style={{ gap: 7, flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {results.map((item) => {
          const badge = getStatusBadge(item.status);
          const StatusIcon = badge.Icon;
          const hist = historyMap[item.id] ?? [item.status];
          return (
            <div
              key={item.id}
              className="item-card clickable"
              style={{ borderLeft: `3px solid ${badge.border}`, padding: '8px 10px' }}
              onClick={() => void bridge.openExternal(item.url)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') void bridge.openExternal(item.url);
              }}
            >
              <div className="field-row" style={{ gap: 8 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 650, fontSize: '0.84rem', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.name}
                    </span>
                    <ExternalLink size={10} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 1 }}>
                    {item.latencyMs}ms{item.httpStatus ? ` · HTTP ${item.httpStatus}` : ''}
                    {item.error ? ` · ${item.error}` : ''}
                  </div>
                </div>

                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '2px 7px',
                    borderRadius: 999,
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    color: badge.color,
                    background: badge.bg,
                    border: `1px solid ${badge.border}`,
                    flexShrink: 0,
                  }}
                >
                  <StatusIcon size={11} />
                  {badge.label}
                </span>
              </div>

              {/* Mini history ticks */}
              <div style={{ display: 'flex', gap: 3, marginTop: 6 }} aria-hidden="true">
                {hist.map((st, idx) => (
                  <span
                    key={idx}
                    style={{
                      flex: 1,
                      maxWidth: 14,
                      height: 5,
                      borderRadius: 3,
                      background: getStatusBadge(st).dot,
                      opacity: 0.85,
                    }}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const UptimeWidgetSettings: React.FC<WidgetSettingsProps<UptimeWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');

  const addTarget = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    const label = name.trim() || url.replace(/^https?:\/\//, '').split('/')[0];
    const next: UptimeTargetConfig = {
      id: `up-${Date.now()}`,
      name: label,
      url: url.trim(),
    };
    onUpdateConfig({ targets: [...(config.targets ?? []), next] });
    setName('');
    setUrl('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>Add Website or Self-Hosted Service</div>
        <form onSubmit={addTarget} style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr auto', gap: 8 }}>
          <input
            className="input"
            placeholder="Name (e.g. n8n, Blog)"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className="input"
            placeholder="https://status.example.com or http://192.168.1.50:5678"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            required
          />
          <button type="submit" className="btn btn-primary">
            <Plus size={14} /> Add
          </button>
        </form>

        <div className="item-list" style={{ maxHeight: 200, overflowY: 'auto' }}>
          {(config.targets ?? []).map((t) => (
            <div key={t.id} className="field-row" style={{ padding: '4px 6px' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 550, fontSize: '0.84rem' }}>{t.name}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{t.url}</div>
              </div>
              <button
                type="button"
                className="btn btn-icon btn-ghost"
                style={{ color: 'var(--danger)' }}
                onClick={() =>
                  onUpdateConfig({ targets: config.targets.filter((it) => it.id !== t.id) })
                }
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>

      <label className="field-label">
        Check Interval (seconds)
        <input
          type="number"
          min={15}
          max={600}
          className="input"
          value={config.refreshSeconds || 60}
          onChange={(e) => onUpdateConfig({ refreshSeconds: Number(e.target.value) || 60 })}
        />
      </label>
    </div>
  );
};
