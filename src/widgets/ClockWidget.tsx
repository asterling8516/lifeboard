import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Globe, Plus, Trash2 } from 'lucide-react';
import { useDashboardContextBus } from '../state/contextBus';
import type { ClockWidgetConfig } from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

function getIsoWeekNumber(d: Date): number {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function getGreeting(hour: number): string {
  if (hour < 5) return 'Late night';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  if (hour < 22) return 'Good evening';
  return 'Good night';
}

function formatWorldTime(now: Date, timeZone: string, use24Hour: boolean): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      hour12: !use24Hour,
      timeZone,
    }).format(now);
  } catch {
    return '--:--';
  }
}

export const ClockWidget: React.FC<WidgetComponentProps<ClockWidgetConfig>> = ({
  widget,
  config,
  userName,
}) => {
  const [now, setNow] = useState(() => new Date());
  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const hour = now.getHours();
  const minuteBucket = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${hour}-${now.getMinutes()}`;

  // Publish live time/date context once per minute for the AI widget
  useEffect(() => {
    const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const dateStr = now.toLocaleDateString(undefined, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    const timeStr = now.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      hour12: !config.use24Hour,
    });
    const worldLines = config.worldClocks.map(
      (wc) => `${wc.label} (${wc.timeZone}): ${formatWorldTime(now, wc.timeZone, config.use24Hour)}`
    );

    publishSnapshot({
      widgetId: widget.id,
      widgetType: 'clock',
      title: widget.title,
      updatedAt: now.toLocaleTimeString(),
      summary: [
        `Local time: ${timeStr} (${localTz})`,
        `Date: ${dateStr} (Week ${getIsoWeekNumber(now)})`,
        worldLines.length ? `World clocks: ${worldLines.join(' | ')}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    });
  }, [minuteBucket, config.use24Hour, config.worldClocks, publishSnapshot, widget.id, widget.title]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  const timeParts = useMemo(() => {
    const h24 = now.getHours();
    const h12 = h24 % 12 || 12;
    const hrs = config.use24Hour ? String(h24).padStart(2, '0') : String(h12);
    const mins = String(now.getMinutes()).padStart(2, '0');
    const secs = String(now.getSeconds()).padStart(2, '0');
    const ampm = config.use24Hour ? '' : h24 >= 12 ? 'PM' : 'AM';
    return { hrs, mins, secs, ampm };
  }, [now, config.use24Hour]);

  const formattedDate = now.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const greeting = getGreeting(hour);
  const weekNum = getIsoWeekNumber(now);
  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%' }}>
      <div>
        {config.showGreeting ? (
          <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginBottom: 4, fontWeight: 500 }}>
            {greeting}
            {userName ? `, ${userName}` : ''}
          </div>
        ) : null}

        <div className="clock-time" aria-live="off">
          <span>
            {timeParts.hrs}:{timeParts.mins}
          </span>
          {config.showSeconds ? <span className="clock-seconds">:{timeParts.secs}</span> : null}
          {timeParts.ampm ? (
            <span className="clock-seconds" style={{ marginLeft: 8 }}>
              {timeParts.ampm}
            </span>
          ) : null}
        </div>

        {config.showDate ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
              marginTop: 8,
              color: 'var(--text-secondary)',
              fontSize: '0.88rem',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <CalendarDays size={14} style={{ color: 'var(--accent)' }} />
              {formattedDate}
            </span>
            {config.showWeekNumber ? <span className="pill">Week {weekNum}</span> : null}
            <span className="pill" style={{ fontSize: '0.72rem' }}>
              {localTz}
            </span>
          </div>
        ) : null}
      </div>

      {config.worldClocks.length > 0 ? (
        <div className="clock-world-grid">
          {config.worldClocks.map((wc) => (
            <div key={wc.id} className="item-card" style={{ padding: '7px 9px' }}>
              <div
                style={{
                  fontSize: '0.72rem',
                  color: 'var(--text-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Globe size={11} />
                {wc.label}
              </div>
              <div style={{ fontWeight: 650, fontSize: '0.92rem', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                {formatWorldTime(now, wc.timeZone, config.use24Hour)}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
};

const POPULAR_TIMEZONES = [
  { label: 'UTC', tz: 'UTC' },
  { label: 'New York', tz: 'America/New_York' },
  { label: 'Chicago', tz: 'America/Chicago' },
  { label: 'Los Angeles', tz: 'America/Los_Angeles' },
  { label: 'London', tz: 'Europe/London' },
  { label: 'Berlin', tz: 'Europe/Berlin' },
  { label: 'Tokyo', tz: 'Asia/Tokyo' },
  { label: 'Sydney', tz: 'Australia/Sydney' },
];

export const ClockWidgetSettings: React.FC<WidgetSettingsProps<ClockWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  const [label, setLabel] = useState('');
  const [tz, setTz] = useState('Europe/London');

  const addWorldClock = () => {
    const cleanTz = tz.trim();
    const cleanLabel = label.trim() || cleanTz.split('/').pop()?.replace(/_/g, ' ') || cleanTz;
    if (!cleanTz) return;
    onUpdateConfig({
      worldClocks: [
        ...config.worldClocks,
        { id: `wc-${Date.now()}`, label: cleanLabel, timeZone: cleanTz },
      ],
    });
    setLabel('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <label className="field-row item-card">
          <span>24-Hour Clock</span>
          <input
            type="checkbox"
            checked={config.use24Hour}
            onChange={(e) => onUpdateConfig({ use24Hour: e.target.checked })}
          />
        </label>
        <label className="field-row item-card">
          <span>Show Seconds</span>
          <input
            type="checkbox"
            checked={config.showSeconds}
            onChange={(e) => onUpdateConfig({ showSeconds: e.target.checked })}
          />
        </label>
        <label className="field-row item-card">
          <span>Show Full Date</span>
          <input
            type="checkbox"
            checked={config.showDate}
            onChange={(e) => onUpdateConfig({ showDate: e.target.checked })}
          />
        </label>
        <label className="field-row item-card">
          <span>Show Week Number</span>
          <input
            type="checkbox"
            checked={config.showWeekNumber}
            onChange={(e) => onUpdateConfig({ showWeekNumber: e.target.checked })}
          />
        </label>
        <label className="field-row item-card">
          <span>Show Greeting</span>
          <input
            type="checkbox"
            checked={config.showGreeting}
            onChange={(e) => onUpdateConfig({ showGreeting: e.target.checked })}
          />
        </label>
      </div>

      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>World Clocks</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8 }}>
          <input
            className="input"
            placeholder="Label (e.g. Tokyo)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          <select className="select" value={tz} onChange={(e) => setTz(e.target.value)}>
            {POPULAR_TIMEZONES.map((item) => (
              <option key={item.tz} value={item.tz}>
                {item.label} ({item.tz})
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-primary" onClick={addWorldClock}>
            <Plus size={14} />
            Add
          </button>
        </div>

        <div className="item-list">
          {config.worldClocks.map((wc) => (
            <div key={wc.id} className="field-row" style={{ padding: '4px 6px' }}>
              <span style={{ fontSize: '0.84rem' }}>
                <strong>{wc.label}</strong>{' '}
                <span style={{ color: 'var(--text-muted)' }}>({wc.timeZone})</span>
              </span>
              <button
                type="button"
                className="btn btn-icon btn-ghost"
                style={{ color: 'var(--danger)' }}
                onClick={() =>
                  onUpdateConfig({
                    worldClocks: config.worldClocks.filter((item) => item.id !== wc.id),
                  })
                }
                aria-label={`Remove ${wc.label} clock`}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
