import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Plus,
  RefreshCw,
  Rss,
  Trash2,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import { useDashboardContextBus } from '../state/contextBus';
import type {
  RssFeedSourceConfig,
  RssFetchResponse,
  RssWidgetConfig,
} from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

const FEED_COLORS = ['#f97316', '#38bdf8', '#10b981', '#a855f7', '#ec4899', '#f59e0b', '#6366f1'];

const SAMPLE_FEEDS = [
  { name: 'Hacker News', url: 'https://hnrss.org/frontpage', color: '#f97316' },
  { name: 'The Verge', url: 'https://www.theverge.com/rss/index.xml', color: '#ec4899' },
  { name: 'Ars Technica', url: 'https://feeds.arstechnica.com/arstechnica/index', color: '#38bdf8' },
  { name: 'GitHub Blog', url: 'https://github.blog/feed/', color: '#10b981' },
];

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

export const RssWidget: React.FC<WidgetComponentProps<RssWidgetConfig>> = ({
  widget,
  config,
  onOpenSettings,
}) => {
  const [data, setData] = useState<RssFetchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedFeedId, setSelectedFeedId] = useState<string>('all');
  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  const loadFeeds = useCallback(async () => {
    if (config.sources.length === 0) {
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await bridge.fetchRssFeeds({
        sources: config.sources,
        maxItems: config.maxItems || 25,
      });
      setData(res);

      const lines = res.items.slice(0, 12).map(
        (it) => `- [${it.feedName}, ${timeAgo(it.publishedAt)}] ${it.title}`
      );
      publishSnapshot({
        widgetId: widget.id,
        widgetType: 'rss',
        title: widget.title,
        updatedAt: new Date(res.fetchedAt).toLocaleTimeString(),
        summary: [
          `RSS Feeds (${config.sources.filter((s) => s.enabled).map((s) => s.name).join(', ')}):`,
          lines.length ? lines.join('\n') : '(No articles loaded)',
        ].join('\n'),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load RSS feeds');
    } finally {
      setLoading(false);
    }
  }, [config.sources, config.maxItems, publishSnapshot, widget.id, widget.title]);

  useEffect(() => {
    void loadFeeds();
    const timer = window.setInterval(
      () => void loadFeeds(),
      Math.max(5, config.refreshMinutes || 15) * 60000
    );
    return () => window.clearInterval(timer);
  }, [loadFeeds, config.refreshMinutes]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  const visibleItems = useMemo(() => {
    const list = data?.items ?? [];
    if (selectedFeedId === 'all') return list;
    return list.filter((it) => it.feedId === selectedFeedId);
  }, [data, selectedFeedId]);

  if (config.sources.length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Subscribe to any RSS or Atom feeds (news sites, tech blogs, Reddit <code>.rss</code>,
          YouTube channels, GitHub release feeds) in one unified stream.
        </p>
        <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
          <Plus size={14} /> Add RSS Feeds
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      {/* Feed filter bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', minWidth: 0 }}>
          <button
            type="button"
            className={`context-chip${selectedFeedId === 'all' ? ' enabled' : ''}`}
            onClick={() => setSelectedFeedId('all')}
          >
            All
          </button>
          {config.sources
            .filter((s) => s.enabled)
            .map((src) => (
              <button
                key={src.id}
                type="button"
                className={`context-chip${selectedFeedId === src.id ? ' enabled' : ''}`}
                onClick={() => setSelectedFeedId(src.id)}
              >
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 999,
                    background: src.color,
                  }}
                />
                <span>{src.name}</span>
              </button>
            ))}
        </div>

        <button
          type="button"
          className="btn btn-icon btn-ghost"
          onClick={() => void loadFeeds()}
          disabled={loading}
          title="Refresh RSS feeds"
          aria-label="Refresh RSS feeds"
        >
          <RefreshCw size={13} />
        </button>
      </div>

      {error ? (
        <div className="status-inline error">
          <AlertCircle size={14} />
          <span>{error}</span>
        </div>
      ) : null}

      {data && data.errors.length > 0 ? (
        <div className="status-inline error" style={{ fontSize: '0.74rem' }}>
          <AlertCircle size={13} />
          <span>
            {data.errors[0].feedName}: {data.errors[0].message}
          </span>
        </div>
      ) : null}

      {!data && loading ? (
        <div style={{ color: 'var(--text-secondary)', fontSize: '0.84rem' }}>Loading feeds...</div>
      ) : (
        <div className="item-list" style={{ gap: 7, flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {visibleItems.map((item) => (
            <div
              key={item.id}
              className={`item-card${item.link ? ' clickable' : ''}`}
              style={{ borderLeft: `3px solid ${item.feedColor}`, padding: '8px 10px' }}
              onClick={() => {
                if (item.link) void bridge.openExternal(item.link);
              }}
              role={item.link ? 'button' : undefined}
              tabIndex={item.link ? 0 : undefined}
              onKeyDown={(e) => {
                if (item.link && (e.key === 'Enter' || e.key === ' ')) {
                  void bridge.openExternal(item.link);
                }
              }}
            >
              <div className="field-row" style={{ marginBottom: 3, gap: 6 }}>
                <span style={{ fontSize: '0.71rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Rss size={10} style={{ color: item.feedColor }} />
                  {item.feedName}
                </span>
                <span style={{ fontSize: '0.71rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {timeAgo(item.publishedAt)}
                  {item.link ? <ExternalLink size={10} /> : null}
                </span>
              </div>

              <div style={{ fontWeight: 600, fontSize: '0.84rem', lineHeight: 1.35 }}>
                {item.title}
              </div>

              {item.snippet ? (
                <div
                  style={{
                    fontSize: '0.76rem',
                    color: 'var(--text-secondary)',
                    marginTop: 4,
                    lineHeight: 1.4,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {item.snippet}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const RssWidgetSettings: React.FC<WidgetSettingsProps<RssWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [color, setColor] = useState(FEED_COLORS[config.sources.length % FEED_COLORS.length]);

  const addFeed = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    const label = name.trim() || url.replace(/^https?:\/\/(?:www\.)?/, '').split('/')[0];
    const next: RssFeedSourceConfig = {
      id: `rss-${Date.now()}`,
      name: label,
      url: url.trim(),
      color,
      enabled: true,
    };
    onUpdateConfig({ sources: [...config.sources, next] });
    setName('');
    setUrl('');
    setColor(FEED_COLORS[(config.sources.length + 1) % FEED_COLORS.length]);
  };

  const addSample = (sample: (typeof SAMPLE_FEEDS)[number]) => {
    if (config.sources.some((s) => s.url === sample.url)) return;
    onUpdateConfig({
      sources: [
        ...config.sources,
        {
          id: `rss-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          name: sample.name,
          url: sample.url,
          color: sample.color,
          enabled: true,
        },
      ],
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>Add RSS / Atom Feed</div>
        <form onSubmit={addFeed} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 8 }}>
            <input
              className="input"
              placeholder="Feed Name (e.g. Hacker News)"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              style={{ width: 38, height: 36, border: 'none', background: 'transparent', cursor: 'pointer' }}
            />
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              placeholder="https://example.com/feed.xml"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              required
            />
            <button type="submit" className="btn btn-primary">
              <Plus size={14} /> Add
            </button>
          </div>
        </form>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
          <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>Quick presets:</span>
          {SAMPLE_FEEDS.map((sf) => (
            <button
              key={sf.url}
              type="button"
              className="context-chip"
              onClick={() => addSample(sf)}
            >
              + {sf.name}
            </button>
          ))}
        </div>
      </div>

      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>
          Subscribed Feeds ({config.sources.length})
        </div>
        {config.sources.map((src) => (
          <div key={src.id} className="field-row" style={{ padding: '4px 4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <input
                type="checkbox"
                checked={src.enabled}
                onChange={(e) =>
                  onUpdateConfig({
                    sources: config.sources.map((it) =>
                      it.id === src.id ? { ...it, enabled: e.target.checked } : it
                    ),
                  })
                }
              />
              <span style={{ width: 10, height: 10, borderRadius: 999, background: src.color, flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 550, fontSize: '0.84rem' }}>{src.name}</div>
                <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {src.url}
                </div>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              style={{ color: 'var(--danger)' }}
              onClick={() =>
                onUpdateConfig({ sources: config.sources.filter((it) => it.id !== src.id) })
              }
              aria-label={`Remove ${src.name}`}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <label className="field-label">
          Max Articles Shown
          <input
            type="number"
            min={5}
            max={60}
            className="input"
            value={config.maxItems || 25}
            onChange={(e) => onUpdateConfig({ maxItems: Number(e.target.value) || 25 })}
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
