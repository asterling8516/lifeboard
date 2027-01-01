import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Clock,
  ExternalLink,
  Globe,
  KeyRound,
  Search,
  Trash2,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import { useDashboardContextBus } from '../state/contextBus';
import type {
  GoogleSearchWidgetConfig,
  WebSearchResponse,
} from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

const SEARCH_TARGETS = [
  { id: 'google', label: 'Google', buildUrl: (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
  { id: 'images', label: 'Images', buildUrl: (q: string) => `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q)}` },
  { id: 'news', label: 'News', buildUrl: (q: string) => `https://www.google.com/search?tbm=nws&q=${encodeURIComponent(q)}` },
  { id: 'youtube', label: 'YouTube', buildUrl: (q: string) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}` },
  { id: 'github', label: 'GitHub', buildUrl: (q: string) => `https://github.com/search?q=${encodeURIComponent(q)}` },
] as const;

export const GoogleSearchWidget: React.FC<WidgetComponentProps<GoogleSearchWidgetConfig>> = ({
  widget,
  config,
  onUpdateConfig,
}) => {
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<(typeof SEARCH_TARGETS)[number]['id']>('google');
  const [response, setResponse] = useState<WebSearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  useEffect(() => {
    const recentHist = (config.history ?? []).slice(0, 5);
    const resultLines = (response?.results ?? [])
      .slice(0, 4)
      .map((r) => `- ${r.title} (${r.url}): ${r.snippet.slice(0, 140)}`);

    publishSnapshot({
      widgetId: widget.id,
      widgetType: 'search',
      title: widget.title,
      updatedAt: new Date().toLocaleTimeString(),
      summary: [
        response?.query ? `Last web search: "${response.query}"` : 'Google Search widget ready.',
        resultLines.length ? `Top results:\n${resultLines.join('\n')}` : '',
        recentHist.length ? `Recent queries: ${recentHist.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    });
  }, [response, config.history, publishSnapshot, widget.id, widget.title]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  const recordHistory = (q: string) => {
    const clean = q.trim();
    if (!clean) return;
    const next = [clean, ...(config.history ?? []).filter((h) => h !== clean)].slice(0, 8);
    onUpdateConfig({ history: next });
  };

  const openOnTarget = (q: string, targetId = target) => {
    const clean = q.trim();
    if (!clean) return;
    recordHistory(clean);
    const def = SEARCH_TARGETS.find((t) => t.id === targetId) ?? SEARCH_TARGETS[0];
    void bridge.openExternal(def.buildUrl(clean));
  };

  const runSearch = async (qOverride?: string, forceBrowser = false) => {
    const clean = (qOverride ?? query).trim();
    if (!clean) return;
    setQuery(clean);
    recordHistory(clean);

    // Direct URL open if user typed a full URL
    if (/^https?:\/\/\S+$/i.test(clean)) {
      void bridge.openExternal(clean);
      return;
    }

    if (forceBrowser || target !== 'google' || config.defaultAction === 'browser') {
      openOnTarget(clean);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await bridge.webSearch({
        query: clean,
        limit: config.maxResults || 6,
      });
      setResponse(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      {/* Search Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch();
        }}
        style={{ display: 'flex', gap: 6, flexShrink: 0 }}
      >
        <div style={{ position: 'relative', flex: 1 }}>
          <Search
            size={14}
            style={{
              position: 'absolute',
              left: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--accent)',
            }}
          />
          <input
            className="input"
            style={{ paddingLeft: 32 }}
            placeholder="Search Google or enter a URL..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <button type="submit" className="btn btn-primary btn-sm" disabled={loading || !query.trim()}>
          {loading ? '...' : 'Search'}
        </button>
        <button
          type="button"
          className="btn btn-icon"
          title="Open directly on Google.com"
          aria-label="Open search on Google.com"
          disabled={!query.trim()}
          onClick={() => openOnTarget(query, 'google')}
        >
          <ExternalLink size={14} />
        </button>
      </form>

      {/* Search Scope Chips */}
      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center', flexShrink: 0 }}>
        {SEARCH_TARGETS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`context-chip${target === t.id ? ' enabled' : ''}`}
            onClick={() => setTarget(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error ? (
        <div className="status-inline error" style={{ justifyContent: 'space-between' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <AlertCircle size={14} />
            <span>{error}</span>
          </span>
          <button type="button" className="btn btn-sm" onClick={() => openOnTarget(query, 'google')}>
            Open Google
          </button>
        </div>
      ) : null}

      {/* Inline Results */}
      {response ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7, flex: 1, minHeight: 0, overflowY: 'auto' }}>
          <div className="field-row" style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
            <span>
              Results for <strong>"{response.query}"</strong>
            </span>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              style={{ fontSize: '0.73rem' }}
              onClick={() => void bridge.openExternal(response.googleUrl)}
            >
              View on Google <ExternalLink size={11} />
            </button>
          </div>

          {response.results.length === 0 ? (
            <div className="item-card" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              No inline results parsed —{' '}
              <button
                type="button"
                className="btn btn-sm btn-primary"
                style={{ marginLeft: 6 }}
                onClick={() => void bridge.openExternal(response.googleUrl)}
              >
                Open in Google
              </button>
            </div>
          ) : (
            <div className="item-list" style={{ gap: 7 }}>
              {response.results.map((item) => (
                <div
                  key={item.url}
                  className="item-card clickable"
                  onClick={() => void bridge.openExternal(item.url)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') void bridge.openExternal(item.url);
                  }}
                >
                  <div
                    style={{
                      fontSize: '0.71rem',
                      color: 'var(--text-muted)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      marginBottom: 2,
                    }}
                  >
                    <Globe size={10} style={{ color: 'var(--accent)' }} />
                    <span>{item.displayUrl || item.url}</span>
                  </div>
                  <div style={{ fontWeight: 650, fontSize: '0.84rem', color: 'var(--accent-strong)' }}>
                    {item.title}
                  </div>
                  {item.snippet ? (
                    <div
                      style={{
                        fontSize: '0.77rem',
                        color: 'var(--text-secondary)',
                        marginTop: 3,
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
      ) : (config.history ?? []).length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="field-row" style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Clock size={11} /> Recent Searches
            </span>
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              style={{ width: 22, height: 22 }}
              title="Clear search history"
              onClick={() => onUpdateConfig({ history: [] })}
            >
              <Trash2 size={11} />
            </button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {(config.history ?? []).map((h) => (
              <button
                key={h}
                type="button"
                className="context-chip"
                onClick={() => void runSearch(h)}
              >
                {h}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
};

export const GoogleSearchWidgetSettings: React.FC<WidgetSettingsProps<GoogleSearchWidgetConfig>> = ({
  config,
  onUpdateConfig,
  onOpenGlobalSettings,
}) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <label className="field-label">
          Default Enter Key Behavior
          <select
            className="select"
            value={config.defaultAction || 'inline'}
            onChange={(e) =>
              onUpdateConfig({
                defaultAction: e.target.value as 'inline' | 'browser',
              })
            }
          >
            <option value="inline">Show Inline Results in Widget</option>
            <option value="browser">Open Directly on Google.com</option>
          </select>
        </label>

        <label className="field-label">
          Inline Results Limit
          <input
            type="number"
            min={3}
            max={10}
            className="input"
            value={config.maxResults || 6}
            onChange={(e) => onUpdateConfig({ maxResults: Number(e.target.value) || 6 })}
          />
        </label>
      </div>

      <div className="item-card field-row">
        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
          Inline search works out of the box with zero keys. Want official Google Custom Search JSON
          API results? Add an optional Google Search API Key &amp; Engine ID (CX) in Global Settings.
        </div>
        <button type="button" className="btn btn-sm" onClick={onOpenGlobalSettings}>
          <KeyRound size={13} /> Keys
        </button>
      </div>
    </div>
  );
};
