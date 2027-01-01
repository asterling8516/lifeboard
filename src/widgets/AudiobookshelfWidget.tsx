import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Headphones,
  KeyRound,
  RefreshCw,
  Settings,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import { useDashboardContextBus } from '../state/contextBus';
import type {
  AbsDashboardResponse,
  AbsItemSummary,
  AudiobookshelfWidgetConfig,
} from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

function formatDurationShort(sec: number): string {
  if (!sec || sec <= 0) return '0m';
  const totalMin = Math.round(sec / 60);
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hrs === 0) return `${mins}m`;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

export const AudiobookshelfWidget: React.FC<WidgetComponentProps<AudiobookshelfWidgetConfig>> = ({
  widget,
  config,
  onOpenSettings,
}) => {
  const [tab, setTab] = useState<'in-progress' | 'recent'>(config.defaultTab || 'in-progress');
  const [data, setData] = useState<AbsDashboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  const loadAbs = useCallback(async () => {
    if (!config.serverUrl?.trim()) {
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await bridge.fetchAudiobookshelf({
        serverUrl: config.serverUrl,
        limit: config.limit || 8,
      });
      setData(res);

      const ipLines = res.inProgress.map((item) => {
        const pct = Math.round(item.progress * 100);
        const left = formatDurationShort(Math.max(0, item.durationSec - item.currentTimeSec));
        return `- "${item.title}" by ${item.author} (${pct}% done, ${left} remaining)`;
      });
      publishSnapshot({
        widgetId: widget.id,
        widgetType: 'audiobookshelf',
        title: widget.title,
        updatedAt: new Date(res.fetchedAt).toLocaleTimeString(),
        summary: [
          `Audiobookshelf listening stats: ${formatDurationShort(res.stats.todaySec)} today, ${formatDurationShort(res.stats.totalSec)} total`,
          `Currently listening (${res.inProgress.length}):`,
          ...(ipLines.length ? ipLines : ['- None in progress']),
        ].join('\n'),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reach Audiobookshelf');
    } finally {
      setLoading(false);
    }
  }, [config.serverUrl, config.limit, publishSnapshot, widget.id, widget.title]);

  useEffect(() => {
    void loadAbs();
    const timer = window.setInterval(
      () => void loadAbs(),
      Math.max(5, config.refreshMinutes || 15) * 60000
    );
    return () => window.clearInterval(timer);
  }, [loadAbs, config.refreshMinutes]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  if (!config.serverUrl?.trim()) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Connect your self-hosted <strong>Audiobookshelf</strong> server to track your Continue
          Listening progress, daily/total listening stats, and recently added audiobooks or podcasts.
        </p>
        <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
          <Settings size={14} /> Connect Audiobookshelf
        </button>
      </div>
    );
  }

  const items: AbsItemSummary[] =
    tab === 'in-progress' ? data?.inProgress ?? [] : data?.recentlyAdded ?? [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      {/* Header tabs & listening stats */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
        <div className="seg-tabs">
          <button
            type="button"
            className={`seg-tab${tab === 'in-progress' ? ' active' : ''}`}
            onClick={() => setTab('in-progress')}
          >
            Listening {data ? `(${data.inProgress.length})` : ''}
          </button>
          <button
            type="button"
            className={`seg-tab${tab === 'recent' ? ' active' : ''}`}
            onClick={() => setTab('recent')}
          >
            Recent
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          {data && !data.missingToken ? (
            <span className="pill" style={{ fontSize: '0.71rem' }} title={`Total listening time: ${formatDurationShort(data.stats.totalSec)}`}>
              <Clock size={11} style={{ color: 'var(--accent)' }} />
              Today {formatDurationShort(data.stats.todaySec)}
            </span>
          ) : null}
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            onClick={() => void loadAbs()}
            disabled={loading}
            title="Refresh Audiobookshelf"
            aria-label="Refresh Audiobookshelf"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {data?.missingToken ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
          <div className="status-inline error">
            <KeyRound size={13} />
            <span>Audiobookshelf API Token missing</span>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
            <KeyRound size={13} /> Set API Token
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
          Connecting to Audiobookshelf...
        </div>
      ) : items.length === 0 && !data?.missingToken && !error ? (
        <div style={{ color: 'var(--text-muted)', fontSize: '0.83rem' }}>
          {tab === 'in-progress'
            ? 'No audiobooks or podcasts currently in progress.'
            : 'No recently added items found.'}
        </div>
      ) : (
        <div className="item-list" style={{ gap: 8, flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {items.map((item) => {
            const pct = Math.round(item.progress * 100);
            const leftSec = Math.max(0, item.durationSec - item.currentTimeSec);
            return (
              <div
                key={item.id}
                className="item-card clickable"
                style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 10px' }}
                onClick={() => void bridge.openExternal(item.webUrl)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') void bridge.openExternal(item.webUrl);
                }}
              >
                {item.coverDataUrl ? (
                  <img
                    src={item.coverDataUrl}
                    alt=""
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 8,
                      objectFit: 'cover',
                      flexShrink: 0,
                      border: '1px solid var(--border-subtle)',
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 8,
                      background: 'var(--accent-soft)',
                      color: 'var(--accent)',
                      display: 'grid',
                      placeItems: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Headphones size={20} />
                  </div>
                )}

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="field-row" style={{ gap: 6 }}>
                    <strong
                      style={{
                        fontSize: '0.84rem',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.title}
                    </strong>
                    <ExternalLink size={11} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                  </div>

                  <div
                    style={{
                      fontSize: '0.74rem',
                      color: 'var(--text-secondary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.author}
                  </div>

                  {tab === 'in-progress' ? (
                    <div style={{ marginTop: 6 }}>
                      <div
                        style={{
                          height: 5,
                          borderRadius: 999,
                          background: 'rgba(var(--surface-2-rgb), 0.9)',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${pct}%`,
                            height: '100%',
                            background: 'var(--accent)',
                            borderRadius: 999,
                          }}
                        />
                      </div>
                      <div
                        className="field-row"
                        style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 3 }}
                      >
                        <span>{pct}% complete</span>
                        <span>{formatDurationShort(leftSec)} left</span>
                      </div>
                    </div>
                  ) : (
                    <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', marginTop: 3 }}>
                      Duration: {formatDurationShort(item.durationSec)}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const AudiobookshelfWidgetSettings: React.FC<WidgetSettingsProps<AudiobookshelfWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  const [tokenDraft, setTokenDraft] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    bridge
      .getSecretsStatus()
      .then((s) => setHasToken(Boolean(s.audiobookshelfToken)))
      .catch(() => {});
  }, []);

  const saveToken = async () => {
    const res = await bridge.setSecret('audiobookshelfToken', tokenDraft);
    const status = await bridge.getSecretsStatus();
    setHasToken(Boolean(status.audiobookshelfToken));
    setNotice(
      tokenDraft.trim()
        ? `Audiobookshelf token saved${res.encrypted ? ' (OS-encrypted)' : ''}.`
        : 'Audiobookshelf token cleared.'
    );
    setTokenDraft('');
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
        Audiobookshelf Server URL
        <input
          className="input"
          placeholder="https://abs.yourdomain.com or http://192.168.1.50:13378"
          value={config.serverUrl}
          onChange={(e) => onUpdateConfig({ serverUrl: e.target.value })}
        />
      </label>

      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="field-row">
          <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>
            Audiobookshelf API Token (Settings → Users → API Token / API Keys)
          </span>
          <span className="pill">{hasToken ? 'Token Saved' : 'Not set'}</span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type="password"
            className="input"
            placeholder={hasToken ? 'Enter new token to replace or leave blank & click Clear' : 'Paste Bearer token...'}
            value={tokenDraft}
            onChange={(e) => setTokenDraft(e.target.value)}
          />
          <button type="button" className="btn btn-primary" onClick={() => void saveToken()}>
            {tokenDraft.trim() ? 'Save' : 'Clear'}
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
        <label className="field-label">
          Default Tab
          <select
            className="select"
            value={config.defaultTab || 'in-progress'}
            onChange={(e) =>
              onUpdateConfig({ defaultTab: e.target.value as 'in-progress' | 'recent' })
            }
          >
            <option value="in-progress">Continue Listening</option>
            <option value="recent">Recently Added</option>
          </select>
        </label>
        <label className="field-label">
          Items Limit
          <input
            type="number"
            min={3}
            max={15}
            className="input"
            value={config.limit || 8}
            onChange={(e) => onUpdateConfig({ limit: Number(e.target.value) || 8 })}
          />
        </label>
        <label className="field-label">
          Refresh (min)
          <input
            type="number"
            min={5}
            max={120}
            className="input"
            value={config.refreshMinutes || 15}
            onChange={(e) => onUpdateConfig({ refreshMinutes: Number(e.target.value) || 15 })}
          />
        </label>
      </div>
    </div>
  );
};
