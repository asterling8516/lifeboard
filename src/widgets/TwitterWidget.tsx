import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Heart,
  HelpCircle,
  KeyRound,
  MessageCircle,
  RefreshCw,
  Repeat2,
  Rss,
  Settings,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import { useDashboardContextBus } from '../state/contextBus';
import type { TwitterFeedResponse, TwitterWidgetConfig } from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

function timeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export const TwitterWidget: React.FC<WidgetComponentProps<TwitterWidgetConfig>> = ({
  widget,
  config,
  onOpenSettings,
}) => {
  const [data, setData] = useState<TwitterFeedResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  const isConfigured =
    config.mode === 'rss' ? Boolean(config.rssUrl.trim()) : Boolean(config.username.trim());

  const loadFeed = useCallback(
    async (forceRefresh = false) => {
      if (!isConfigured) {
        setData(null);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await bridge.fetchTwitterFeed({
          mode: config.mode,
          username: config.username,
          rssUrl: config.rssUrl,
          maxItems: config.maxItems || 12,
          forceRefresh,
        });
        setData(res);
        if (res.error) setError(res.error);

        const lines = res.posts.slice(0, 8).map(
          (p) =>
            `- [${timeAgo(p.publishedAt)}] ${p.handle || p.author}: ${p.text.replace(/\s+/g, ' ').slice(0, 220)}`
        );

        publishSnapshot({
          widgetId: widget.id,
          widgetType: 'twitter',
          title: widget.title,
          updatedAt: new Date(res.fetchedAt).toLocaleTimeString(),
          summary: [
            `X / Twitter feed (${res.accountHandle || res.accountName || config.mode}): ${res.posts.length} recent posts`,
            lines.length ? lines.join('\n') : '(No posts loaded)',
          ].join('\n'),
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load X / Twitter feed');
      } finally {
        setLoading(false);
      }
    },
    [
      isConfigured,
      config.mode,
      config.username,
      config.rssUrl,
      config.maxItems,
      publishSnapshot,
      widget.id,
      widget.title,
    ]
  );

  useEffect(() => {
    void loadFeed(false);
    const interval = window.setInterval(
      () => void loadFeed(false),
      Math.max(5, config.refreshMinutes || 15) * 60000
    );
    return () => window.clearInterval(interval);
  }, [loadFeed, config.refreshMinutes]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  if (!isConfigured) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Connect an X / Twitter account to see recent posts at a glance — works with either an
          official <strong>X API v2 Bearer Token</strong> or a free <strong>RSS / Nitter / RSSHub</strong> feed URL.
        </p>
        <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
          <Settings size={14} /> Connect X / Twitter Feed
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      <div className="field-row" style={{ gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span className="pill">
            {config.mode === 'rss' ? <Rss size={11} style={{ color: 'var(--accent)' }} /> : null}
            <span>
              {data?.accountHandle ||
                (config.username ? `@${config.username.replace(/^@/, '')}` : 'RSS Feed')}
            </span>
          </span>
          {data?.fromCache ? (
            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>cached</span>
          ) : null}
        </div>

        <button
          type="button"
          className="btn btn-icon btn-ghost"
          onClick={() => void loadFeed(true)}
          disabled={loading}
          title="Refresh tweets"
          aria-label="Refresh X feed"
        >
          <RefreshCw size={13} />
        </button>
      </div>

      {data?.missingApiKey ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
          <div className="status-inline error">
            <KeyRound size={13} />
            <span>X API v2 Bearer Token not set</span>
          </div>
          <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            Add an X Bearer Token in settings, or switch this widget to <strong>RSS Feed</strong> mode
            (works with RSS.app, RSSHub, or Nitter without an X API key).
          </p>
          <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
            <Settings size={13} /> Configure X Feed
          </button>
        </div>
      ) : null}

      {error && !data?.missingApiKey ? (
        <div className="status-inline error">
          <AlertCircle size={14} />
          <span>{error}</span>
        </div>
      ) : null}

      {!data && loading ? (
        <div style={{ color: 'var(--text-secondary)', fontSize: '0.84rem' }}>Loading recent posts...</div>
      ) : null}

      {data && data.posts.length > 0 ? (
        <div className="item-list" style={{ gap: 8 }}>
          {data.posts.map((post) => (
            <div
              key={post.id}
              className={`item-card${post.url ? ' clickable' : ''}`}
              onClick={() => {
                if (post.url) void bridge.openExternal(post.url);
              }}
              role={post.url ? 'button' : undefined}
              tabIndex={post.url ? 0 : undefined}
              onKeyDown={(e) => {
                if (post.url && (e.key === 'Enter' || e.key === ' ')) {
                  void bridge.openExternal(post.url);
                }
              }}
            >
              <div className="field-row" style={{ marginBottom: 5 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, fontSize: '0.78rem' }}>
                  <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {post.author}
                  </strong>
                  {post.handle ? (
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>{post.handle}</span>
                  ) : null}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.72rem', color: 'var(--text-muted)', flexShrink: 0 }}>
                  <span>{timeAgo(post.publishedAt)}</span>
                  {post.url ? <ExternalLink size={11} /> : null}
                </div>
              </div>

              <div
                style={{
                  fontSize: '0.83rem',
                  lineHeight: 1.45,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  color: 'var(--text-primary)',
                }}
              >
                {post.text}
              </div>

              {post.metrics ? (
                <div
                  style={{
                    display: 'flex',
                    gap: 12,
                    marginTop: 7,
                    fontSize: '0.72rem',
                    color: 'var(--text-muted)',
                  }}
                >
                  {post.metrics.replies !== undefined ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <MessageCircle size={11} /> {post.metrics.replies.toLocaleString()}
                    </span>
                  ) : null}
                  {post.metrics.reposts !== undefined ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <Repeat2 size={12} /> {post.metrics.reposts.toLocaleString()}
                    </span>
                  ) : null}
                  {post.metrics.likes !== undefined ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <Heart size={11} /> {post.metrics.likes.toLocaleString()}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : data && !loading && !data.missingApiKey && !error ? (
        <div style={{ color: 'var(--text-muted)', fontSize: '0.83rem' }}>No recent posts found.</div>
      ) : null}
    </div>
  );
};

export const TwitterWidgetSettings: React.FC<WidgetSettingsProps<TwitterWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  const [tokenDraft, setTokenDraft] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [notice, setNotice] = useState('');
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    bridge
      .getSecretsStatus()
      .then((s) => setHasToken(Boolean(s.xBearerToken)))
      .catch(() => {});
  }, []);

  const saveToken = async () => {
    const res = await bridge.setSecret('xBearerToken', tokenDraft);
    const status = await bridge.getSecretsStatus();
    setHasToken(Boolean(status.xBearerToken));
    setNotice(
      tokenDraft.trim()
        ? `X Bearer Token saved${res.encrypted ? ' (OS-encrypted)' : ''}.`
        : 'X Bearer Token cleared.'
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

      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="field-row">
          <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>Connection Mode</div>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => setShowHelp((v) => !v)}
          >
            <HelpCircle size={13} /> Setup Guide
          </button>
        </div>

        <div className="seg-tabs" style={{ alignSelf: 'flex-start' }}>
          <button
            type="button"
            className={`seg-tab${config.mode === 'rss' ? ' active' : ''}`}
            onClick={() => onUpdateConfig({ mode: 'rss' })}
          >
            RSS / Nitter / RSSHub (No API Key)
          </button>
          <button
            type="button"
            className={`seg-tab${config.mode === 'api' ? ' active' : ''}`}
            onClick={() => onUpdateConfig({ mode: 'api' })}
          >
            Official X API v2 (Bearer Token)
          </button>
        </div>

        {showHelp ? (
          <div
            style={{
              fontSize: '0.78rem',
              color: 'var(--text-secondary)',
              lineHeight: 1.55,
              padding: '10px 12px',
              borderRadius: 10,
              background: 'var(--accent-soft)',
              border: '1px solid color-mix(in oklab, var(--accent) 40%, transparent)',
            }}
          >
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              <li>
                <strong>RSS Mode (easiest / free):</strong> Generate an RSS feed for any X profile
                using <em>RSS.app</em>, a self-hosted <em>RSSHub</em> instance, or a working{' '}
                <em>Nitter</em> RSS URL (e.g. <code>https://your-nitter-host/handle/rss</code>) and
                paste the URL below.
              </li>
              <li>
                <strong>Official X API v2 Mode:</strong> Requires a Bearer Token from the X
                Developer Portal (Basic / pay-per-use tier) and pulls live tweets + like/repost
                counts directly from <code>api.x.com/2</code> (10-minute cache to protect quota).
              </li>
            </ul>
          </div>
        ) : null}

        {config.mode === 'rss' ? (
          <>
            <label className="field-label">
              RSS / Atom Feed URL
              <input
                className="input"
                placeholder="https://rss.app/feeds/...xml or https://nitter-host/username/rss"
                value={config.rssUrl}
                onChange={(e) => onUpdateConfig({ rssUrl: e.target.value })}
              />
            </label>
            <label className="field-label">
              Account Handle Label (optional)
              <input
                className="input"
                placeholder="@username"
                value={config.username}
                onChange={(e) => onUpdateConfig({ username: e.target.value })}
              />
            </label>
          </>
        ) : (
          <>
            <label className="field-label">
              X / Twitter Username (or profile URL)
              <input
                className="input"
                placeholder="@username"
                value={config.username}
                onChange={(e) => onUpdateConfig({ username: e.target.value })}
              />
            </label>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="field-row">
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                  X API v2 Bearer Token
                </span>
                <span className="pill">{hasToken ? 'Token Saved' : 'Not set'}</span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="password"
                  className="input"
                  placeholder={hasToken ? 'Enter new token to replace or leave blank & click Clear' : 'AAAAAAAAAAAAAAAAAAAAA...'}
                  value={tokenDraft}
                  onChange={(e) => setTokenDraft(e.target.value)}
                />
                <button type="button" className="btn btn-primary" onClick={() => void saveToken()}>
                  {tokenDraft.trim() ? 'Save' : 'Clear'}
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <label className="field-label">
          Max Posts Shown
          <input
            type="number"
            min={5}
            max={25}
            className="input"
            value={config.maxItems || 12}
            onChange={(e) => onUpdateConfig({ maxItems: Number(e.target.value) || 12 })}
          />
        </label>

        <label className="field-label">
          Refresh Interval (minutes)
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
