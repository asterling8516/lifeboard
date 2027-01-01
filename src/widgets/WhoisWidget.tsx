import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Globe,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import { useDashboardContextBus } from '../state/contextBus';
import type {
  WhoisDomainRecord,
  WhoisLookupResponse,
  WhoisProvider,
  WhoisRefreshSchedule,
  WhoisWidgetConfig,
} from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

interface EnrichedDomain extends WhoisDomainRecord {
  expiresAt: string;
  daysRemaining: number;
}

const SCHEDULE_LABELS: Record<WhoisRefreshSchedule, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  manual: 'Manual only',
};

function daysUntil(isoDate: string): number {
  const diffMs = new Date(isoDate).getTime() - Date.now();
  return Math.ceil(diffMs / 86400000);
}

function formatExpiryDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getUrgencyMeta(days: number): {
  label: string;
  tierLabel: string;
  color: string;
  bg: string;
  border: string;
  Icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>;
} {
  if (days <= 0) {
    return {
      label: days === 0 ? 'Expires today' : `Expired ${Math.abs(days)}d ago`,
      tierLabel: 'Expired',
      color: '#fda4af',
      bg: 'color-mix(in oklab, #f43f5e 18%, transparent)',
      border: 'color-mix(in oklab, #f43f5e 48%, transparent)',
      Icon: ShieldAlert,
    };
  }
  if (days <= 30) {
    return {
      label: `${days}d left`,
      tierLabel: '≤ 30d',
      color: '#fda4af',
      bg: 'color-mix(in oklab, #f43f5e 16%, transparent)',
      border: 'color-mix(in oklab, #f43f5e 45%, transparent)',
      Icon: AlertCircle,
    };
  }
  if (days <= 60) {
    return {
      label: `${days}d left`,
      tierLabel: '≤ 60d',
      color: '#fcd34d',
      bg: 'color-mix(in oklab, #f59e0b 16%, transparent)',
      border: 'color-mix(in oklab, #f59e0b 45%, transparent)',
      Icon: AlertTriangle,
    };
  }
  if (days <= 90) {
    return {
      label: `${days}d left`,
      tierLabel: '≤ 90d',
      color: '#7dd3fc',
      bg: 'color-mix(in oklab, #38bdf8 16%, transparent)',
      border: 'color-mix(in oklab, #38bdf8 45%, transparent)',
      Icon: CalendarClock,
    };
  }
  return {
    label: `${days}d left`,
    tierLabel: 'Safe',
    color: '#6ee7b7',
    bg: 'color-mix(in oklab, #10b981 14%, transparent)',
    border: 'color-mix(in oklab, #10b981 36%, transparent)',
    Icon: ShieldCheck,
  };
}

function cleanDomainInput(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0]
    .split('?')[0]
    .split(':')[0]
    .replace(/\.+$/, '');
}

export const WhoisWidget: React.FC<WidgetComponentProps<WhoisWidgetConfig>> = ({
  widget,
  config,
  onOpenSettings,
}) => {
  const [data, setData] = useState<WhoisLookupResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshingDomain, setRefreshingDomain] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  const alertDays = config.alertDays || 90;
  const refreshSchedule: WhoisRefreshSchedule = config.refreshSchedule || 'weekly';
  const maxCallsPerMinute = Math.max(1, Math.min(60, config.maxCallsPerMinute || 20));

  const loadDomains = useCallback(
    async (opts?: { forceRefresh?: boolean; onlyDomain?: string }) => {
      if (config.domains.length === 0) {
        setData(null);
        return;
      }
      setLoading(true);
      if (opts?.onlyDomain) setRefreshingDomain(opts.onlyDomain);
      setError(null);
      try {
        const res = await bridge.lookupWhoisDomains({
          domains: config.domains,
          provider: config.provider || 'whoisjson.com',
          refreshSchedule,
          cacheHours: config.cacheHours,
          maxCallsPerMinute,
          forceRefresh: opts?.forceRefresh ?? false,
          onlyDomain: opts?.onlyDomain,
        });
        setData(res);

        const valid = res.records
          .filter((r): r is WhoisDomainRecord & { expiresAt: string } => Boolean(r.expiresAt))
          .map((r) => ({ ...r, daysRemaining: daysUntil(r.expiresAt) }))
          .sort((a, b) => a.daysRemaining - b.daysRemaining);

        const expiringSoon = valid.filter((d) => d.daysRemaining <= alertDays);
        const lines = valid.map(
          (d) =>
            `- ${d.domain}: expires ${formatExpiryDate(d.expiresAt)} (${d.daysRemaining} days left${d.registrar ? `, registrar: ${d.registrar}` : ''})`
        );

        publishSnapshot({
          widgetId: widget.id,
          widgetType: 'whois',
          title: widget.title,
          updatedAt: new Date(res.fetchedAt).toLocaleTimeString(),
          summary: [
            `Monitored domains: ${config.domains.length} (alert window: ${alertDays} days, refresh: ${SCHEDULE_LABELS[refreshSchedule]})`,
            `Expiring within ${alertDays} days: ${expiringSoon.length}`,
            lines.length ? lines.join('\n') : '(No valid WHOIS expiration dates loaded yet)',
          ].join('\n'),
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'WhoisJSON lookup failed');
      } finally {
        setLoading(false);
        setRefreshingDomain(null);
      }
    },
    [
      config.domains,
      config.provider,
      config.cacheHours,
      refreshSchedule,
      maxCallsPerMinute,
      alertDays,
      publishSnapshot,
      widget.id,
      widget.title,
    ]
  );

  // Initial load from cache (only fetches uncached or stale domains per schedule)
  useEffect(() => {
    void loadDomains({ forceRefresh: false });
  }, [loadDomains]);

  // If a large list hit the per-minute limit, automatically resume remaining uncached domains after 62s
  useEffect(() => {
    if (!data?.rateLimited || !data.pendingCount || loading) return;
    const t = window.setTimeout(() => {
      void loadDomains({ forceRefresh: false });
    }, 62000);
    return () => window.clearTimeout(t);
  }, [data?.rateLimited, data?.pendingCount, loading, loadDomains]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  const { expiringList, nextThree, failedRecords, tierCounts, latestCheckedAt } = useMemo(() => {
    const valid: EnrichedDomain[] = [];
    const failed: WhoisDomainRecord[] = [];
    let latestMs = 0;

    for (const r of data?.records ?? []) {
      const checkedMs = r.checkedAt ? new Date(r.checkedAt).getTime() : 0;
      if (checkedMs > latestMs) latestMs = checkedMs;
      if (r.expiresAt) {
        valid.push({ ...r, expiresAt: r.expiresAt, daysRemaining: daysUntil(r.expiresAt) });
      } else {
        failed.push(r);
      }
    }
    valid.sort((a, b) => a.daysRemaining - b.daysRemaining);

    const expiring = valid.filter((d) => d.daysRemaining <= alertDays);
    const counts = {
      d30: expiring.filter((d) => d.daysRemaining <= 30).length,
      d60: expiring.filter((d) => d.daysRemaining > 30 && d.daysRemaining <= 60).length,
      d90: expiring.filter((d) => d.daysRemaining > 60 && d.daysRemaining <= 90).length,
    };

    return {
      expiringList: expiring,
      nextThree: valid.slice(0, 3),
      failedRecords: failed,
      tierCounts: counts,
      latestCheckedAt: latestMs > 0 ? new Date(latestMs).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : null,
    };
  }, [data, alertDays]);

  if (config.domains.length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Add your domains and WhoisJSON API key to monitor upcoming expirations within 90 / 60 / 30
          days (or show the next 3 domains due to expire when everything is safe). Results are saved
          locally with configurable rate limiting.
        </p>
        <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
          <Plus size={14} /> Add Domains &amp; API Key
        </button>
      </div>
    );
  }

  const showingFallback = expiringList.length === 0;
  const visibleItems = showingFallback ? nextThree : expiringList;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      {/* Header status bar + Manual Refresh */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        {data?.missingApiKey ? (
          <div className="status-inline error">
            <KeyRound size={13} />
            <span>API key needed</span>
          </div>
        ) : !showingFallback ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span className="status-inline error" style={{ padding: '3px 8px' }}>
              <AlertTriangle size={13} />
              <span>
                {expiringList.length} expiring ≤ {alertDays}d
              </span>
            </span>
            {tierCounts.d30 > 0 ? <span className="pill">≤30d: {tierCounts.d30}</span> : null}
            {tierCounts.d60 > 0 ? <span className="pill">≤60d: {tierCounts.d60}</span> : null}
            {tierCounts.d90 > 0 ? <span className="pill">≤90d: {tierCounts.d90}</span> : null}
          </div>
        ) : data && visibleItems.length > 0 ? (
          <span className="status-inline ok" style={{ padding: '3px 8px' }}>
            <ShieldCheck size={13} />
            <span>None expiring in {alertDays}d · Next {visibleItems.length}</span>
          </span>
        ) : (
          <span className="pill">
            <Globe size={12} /> {config.domains.length} domain{config.domains.length === 1 ? '' : 's'}
          </span>
        )}

        <button
          type="button"
          className="btn btn-sm"
          onClick={() => void loadDomains({ forceRefresh: true })}
          disabled={loading}
          title={`Manually pull fresh dates for all domains (respects ${maxCallsPerMinute}/min limit)`}
          aria-label="Manually refresh WHOIS domains"
        >
          <RefreshCw size={12} />
          <span>{loading && !refreshingDomain ? 'Refreshing...' : 'Refresh'}</span>
        </button>
      </div>

      {data?.missingApiKey ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
          <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            Add your WhoisJSON API key to check expiration dates for your {config.domains.length} domain
            {config.domains.length === 1 ? '' : 's'}.
          </p>
          <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
            <KeyRound size={13} /> Set WhoisJSON API Key
          </button>
        </div>
      ) : null}

      {data?.rateLimited && data.pendingCount > 0 ? (
        <div className="status-inline" style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent)', fontSize: '0.75rem', justifyContent: 'space-between' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Clock size={13} />
            <span>
              Paused at {data.maxCallsPerMinute}/min limit ({data.pendingCount} domain{data.pendingCount === 1 ? '' : 's'} queued — resumes in ~60s).
            </span>
          </span>
          <button
            type="button"
            className="btn btn-sm"
            disabled={loading}
            onClick={() => void loadDomains({ forceRefresh: false })}
          >
            Continue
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
          Checking {config.domains.length} domain{config.domains.length === 1 ? '' : 's'} via WhoisJSON (max {maxCallsPerMinute}/min)...
        </div>
      ) : null}

      {visibleItems.length > 0 ? (
        <div className="item-list" style={{ gap: 7 }}>
          {visibleItems.map((item) => {
            const meta = getUrgencyMeta(item.daysRemaining);
            const StatusIcon = meta.Icon;
            return (
              <div
                key={item.domain}
                className="item-card"
                style={{
                  borderLeft: `3px solid ${meta.border}`,
                  padding: '9px 11px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontWeight: 650,
                      fontSize: '0.86rem',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.domain}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                    Expires <strong>{formatExpiryDate(item.expiresAt)}</strong>
                    {item.registrar ? ` · ${item.registrar}` : ''}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '4px 8px',
                      borderRadius: 999,
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                      color: meta.color,
                      background: meta.bg,
                      border: `1px solid ${meta.border}`,
                    }}
                  >
                    <StatusIcon size={12} />
                    <span>{meta.label}</span>
                  </div>

                  <button
                    type="button"
                    className="btn btn-icon btn-ghost"
                    style={{ width: 24, height: 24 }}
                    disabled={loading}
                    title={`Refresh only ${item.domain} (1 API call)`}
                    aria-label={`Refresh ${item.domain}`}
                    onClick={() =>
                      void loadDomains({ forceRefresh: true, onlyDomain: item.domain })
                    }
                  >
                    <RefreshCw size={11} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {!data?.missingApiKey && failedRecords.length > 0 ? (
        <div className="status-inline error" style={{ fontSize: '0.74rem' }}>
          <AlertCircle size={13} style={{ flexShrink: 0 }} />
          <span>
            {failedRecords.length} lookup issue{failedRecords.length === 1 ? '' : 's'}:{' '}
            {failedRecords
              .slice(0, 2)
              .map((f) => `${f.domain} (${f.error})`)
              .join('; ')}
          </span>
        </div>
      ) : null}

      {/* Saved cache & rate limit footer */}
      {data && !data.missingApiKey ? (
        <div
          style={{
            marginTop: 'auto',
            paddingTop: 4,
            fontSize: '0.7rem',
            color: 'var(--text-muted)',
            display: 'flex',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span>
            Saved locally · {SCHEDULE_LABELS[refreshSchedule]}
            {latestCheckedAt ? ` · Last checked ${latestCheckedAt}` : ''}
          </span>
          <span>
            API budget: {data.callsUsedThisMinute}/{data.maxCallsPerMinute} this min
          </span>
        </div>
      ) : null}
    </div>
  );
};

export const WhoisWidgetSettings: React.FC<WidgetSettingsProps<WhoisWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  const [domainInput, setDomainInput] = useState('');
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [hasApiKey, setHasApiKey] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    bridge
      .getSecretsStatus()
      .then((status) => setHasApiKey(Boolean(status.whoisjsonApiKey)))
      .catch(() => {});
  }, []);

  const addDomains = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = domainInput
      .split(/[\n,;\s]+/)
      .map(cleanDomainInput)
      .filter((d) => d.includes('.') && !d.includes(' '));

    if (parsed.length === 0) {
      setNotice('Enter one or more valid domain names (e.g. example.com).');
      return;
    }

    const merged = Array.from(new Set([...config.domains, ...parsed]));
    onUpdateConfig({ domains: merged });
    setDomainInput('');
    setNotice(`Added ${parsed.length} domain${parsed.length === 1 ? '' : 's'}.`);
  };

  const saveApiKey = async () => {
    const res = await bridge.setSecret('whoisjsonApiKey', apiKeyDraft);
    const status = await bridge.getSecretsStatus();
    setHasApiKey(Boolean(status.whoisjsonApiKey));
    setNotice(
      apiKeyDraft.trim()
        ? `WhoisJSON API key saved${res.encrypted ? ' (OS-encrypted)' : ''}.`
        : 'WhoisJSON API key cleared.'
    );
    setApiKeyDraft('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {notice ? (
        <div className="status-inline ok">
          <CheckCircle2 size={14} />
          <span>{notice}</span>
        </div>
      ) : null}

      {/* API Key & Free-Tier Quota Protection */}
      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="field-row">
          <div style={{ fontWeight: 600, fontSize: '0.86rem', display: 'flex', alignItems: 'center', gap: 6 }}>
            <KeyRound size={14} style={{ color: 'var(--accent)' }} />
            WhoisJSON API Credentials &amp; Quota Protection
          </div>
          <span className="pill">{hasApiKey ? 'Key Saved' : 'Not set'}</span>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type="password"
            className="input"
            placeholder={hasApiKey ? 'Enter new key to replace or leave blank & click Clear' : 'Paste your WhoisJSON API key...'}
            value={apiKeyDraft}
            onChange={(e) => setApiKeyDraft(e.target.value)}
          />
          <button type="button" className="btn btn-primary" onClick={() => void saveApiKey()}>
            {apiKeyDraft.trim() ? 'Save Key' : 'Clear'}
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label className="field-label">
            Auto-Refresh Schedule (Saved to Disk)
            <select
              className="select"
              value={config.refreshSchedule || 'weekly'}
              onChange={(e) =>
                onUpdateConfig({ refreshSchedule: e.target.value as WhoisRefreshSchedule })
              }
            >
              <option value="daily">Once a Day (every 24h)</option>
              <option value="weekly">Once a Week (Recommended for Free Tier)</option>
              <option value="monthly">Once a Month (every 30 days)</option>
              <option value="manual">Manual Refresh Only</option>
            </select>
          </label>

          <label className="field-label">
            Rate Limit (Max API Calls / Minute)
            <input
              type="number"
              min={1}
              max={60}
              className="input"
              value={config.maxCallsPerMinute || 20}
              onChange={(e) =>
                onUpdateConfig({
                  maxCallsPerMinute: Math.max(1, Math.min(60, Number(e.target.value) || 20)),
                })
              }
            />
          </label>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label className="field-label">
            Expiring Alert Window
            <select
              className="select"
              value={config.alertDays || 90}
              onChange={(e) =>
                onUpdateConfig({ alertDays: Number(e.target.value) as 30 | 60 | 90 })
              }
            >
              <option value={90}>90 days (90 / 60 / 30 tiers)</option>
              <option value={60}>60 days (60 / 30 tiers)</option>
              <option value={30}>30 days only</option>
            </select>
          </label>

          <label className="field-label">
            API Endpoint
            <select
              className="select"
              value={config.provider || 'whoisjson.com'}
              onChange={(e) =>
                onUpdateConfig({ provider: e.target.value as WhoisProvider })
              }
            >
              <option value="whoisjson.com">whoisjson.com (TOKEN=)</option>
              <option value="whoisjsonapi.com">whoisjsonapi.com (Bearer)</option>
            </select>
          </label>
        </div>

        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
          Results are saved locally so restarting Lifeboard uses <strong>0 API calls</strong> until
          your chosen refresh schedule expires (or until you click <strong>Refresh</strong> on all
          domains or on a single domain).
        </div>
      </div>

      {/* Domains Manager */}
      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>
          Monitored Domains ({config.domains.length})
        </div>

        <form onSubmit={addDomains} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <textarea
            className="textarea"
            style={{ minHeight: 64 }}
            placeholder="Add one or multiple domains (separated by commas or new lines), e.g.&#10;example.com&#10;myproject.dev, anotherdomain.org"
            value={domainInput}
            onChange={(e) => setDomainInput(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }}>
            <Plus size={14} /> Add Domain(s)
          </button>
        </form>

        {config.domains.length > 0 ? (
          <div className="item-list" style={{ maxHeight: 200, overflowY: 'auto' }}>
            {config.domains.map((domain) => (
              <div key={domain} className="field-row" style={{ padding: '4px 6px' }}>
                <code style={{ fontSize: '0.84rem' }}>{domain}</code>
                <button
                  type="button"
                  className="btn btn-icon btn-ghost"
                  style={{ color: 'var(--danger)' }}
                  onClick={() =>
                    onUpdateConfig({
                      domains: config.domains.filter((d) => d !== domain),
                    })
                  }
                  aria-label={`Remove ${domain}`}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
};
