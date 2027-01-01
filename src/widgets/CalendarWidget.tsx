import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  FileUp,
  HelpCircle,
  MapPin,
  Plus,
  RefreshCw,
  Repeat,
  Trash2,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import { useDashboardContextBus } from '../state/contextBus';
import type {
  CalendarEventItem,
  CalendarFetchResult,
  CalendarSourceConfig,
  CalendarWidgetConfig,
} from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

const CAL_COLORS = ['#38bdf8', '#a855f7', '#10b981', '#f59e0b', '#f43f5e', '#6366f1', '#14b8a6', '#ec4899'];

function toLocalDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatEventTime(ev: CalendarEventItem, use24Hour: boolean): string {
  if (ev.allDay) return 'All day';
  const start = new Date(ev.start);
  const end = new Date(ev.end);
  const fmt = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: !use24Hour,
  });
  return `${fmt.format(start)} – ${fmt.format(end)}`;
}

function formatDayHeader(dateKey: string): string {
  const todayKey = toLocalDateKey(new Date());
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowKey = toLocalDateKey(tomorrow);

  const d = new Date(dateKey + 'T12:00:00');
  const pretty = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  if (dateKey === todayKey) return `Today · ${pretty}`;
  if (dateKey === tomorrowKey) return `Tomorrow · ${pretty}`;
  return pretty;
}

export const CalendarWidget: React.FC<WidgetComponentProps<CalendarWidgetConfig>> = ({
  widget,
  config,
  onUpdateConfig,
  onOpenSettings,
}) => {
  const [view, setView] = useState<CalendarWidgetConfig['defaultView']>(config.defaultView || 'agenda');
  const [result, setResult] = useState<CalendarFetchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [monthCursor, setMonthCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedDayKey, setSelectedDayKey] = useState(() => toLocalDateKey(new Date()));
  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  const loadCalendars = useCallback(async () => {
    if (config.sources.length === 0) {
      setResult(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await bridge.fetchCalendars({
        sources: config.sources,
        daysBack: 14,
        daysAhead: Math.max(14, config.daysAhead || 30),
      });
      setResult(res);

      const now = new Date();
      const todayKey = toLocalDateKey(now);
      const upcoming = res.events.filter((ev) => new Date(ev.end).getTime() >= now.getTime() - 3600000);
      const todayEvents = upcoming.filter((ev) => toLocalDateKey(new Date(ev.start)) === todayKey);

      const formatForAi = (ev: CalendarEventItem) => {
        const dKey = toLocalDateKey(new Date(ev.start));
        const time = formatEventTime(ev, config.use24Hour);
        const loc = ev.location ? ` @ ${ev.location}` : '';
        return `- [${dKey} ${time}] ${ev.title} (${ev.calendarName})${loc}`;
      };

      publishSnapshot({
        widgetId: widget.id,
        widgetType: 'calendar',
        title: widget.title,
        updatedAt: new Date(res.fetchedAt).toLocaleTimeString(),
        summary: [
          `Connected calendars: ${config.sources.filter((s) => s.enabled).map((s) => s.name).join(', ') || 'None'}`,
          `Today's events (${todayEvents.length}):`,
          ...(todayEvents.length ? todayEvents.map(formatForAi) : ['- None scheduled']),
          `\nUpcoming events (next ${config.daysAhead} days, showing up to 20):`,
          ...(upcoming.slice(0, 20).length ? upcoming.slice(0, 20).map(formatForAi) : ['- No upcoming events']),
        ].join('\n'),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Calendar sync failed');
    } finally {
      setLoading(false);
    }
  }, [config.sources, config.daysAhead, config.use24Hour, publishSnapshot, widget.id, widget.title]);

  useEffect(() => {
    void loadCalendars();
    const timer = window.setInterval(
      () => void loadCalendars(),
      Math.max(5, config.refreshMinutes || 15) * 60000
    );
    return () => window.clearInterval(timer);
  }, [loadCalendars, config.refreshMinutes]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const ev of result?.events ?? []) {
      const key = toLocalDateKey(new Date(ev.start));
      const list = map.get(key) ?? [];
      list.push(ev);
      map.set(key, list);
    }
    return map;
  }, [result]);

  const todayKey = toLocalDateKey(new Date());

  const upcomingDayKeys = useMemo(() => {
    const keys = Array.from(eventsByDay.keys()).filter((k) => k >= todayKey).sort();
    return view === 'today' ? keys.filter((k) => k === todayKey) : keys.slice(0, 14);
  }, [eventsByDay, todayKey, view]);

  const monthCells = useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const startDate = new Date(year, month, 1 - firstDayOfWeek);
    const cells: Array<{ date: Date; key: string; inMonth: boolean }> = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
      cells.push({
        date: d,
        key: toLocalDateKey(d),
        inMonth: d.getMonth() === month,
      });
    }
    return cells;
  }, [monthCursor]);

  const toggleCalendarEnabled = (id: string) => {
    onUpdateConfig({
      sources: config.sources.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)),
    });
  };

  if (config.sources.length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Unify all your Google, iCloud, Outlook, Fastmail, and CalDAV calendars in one color-coded
          view — just like CalenGoo.
        </p>
        <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
          <Plus size={14} /> Connect Calendars
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
        <div className="seg-tabs">
          <button
            type="button"
            className={`seg-tab${view === 'agenda' ? ' active' : ''}`}
            onClick={() => setView('agenda')}
          >
            Agenda
          </button>
          <button
            type="button"
            className={`seg-tab${view === 'today' ? ' active' : ''}`}
            onClick={() => setView('today')}
          >
            Today
          </button>
          <button
            type="button"
            className={`seg-tab${view === 'month' ? ' active' : ''}`}
            onClick={() => setView('month')}
          >
            Month
          </button>
        </div>

        <button
          type="button"
          className="btn btn-icon btn-ghost"
          onClick={() => void loadCalendars()}
          disabled={loading}
          title="Sync calendars now"
          aria-label="Sync calendars now"
        >
          <RefreshCw size={13} />
        </button>
      </div>

      {/* Quick toggle chips per connected calendar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
        {config.sources.map((src) => (
          <button
            key={src.id}
            type="button"
            className={`context-chip${src.enabled ? ' enabled' : ''}`}
            onClick={() => toggleCalendarEnabled(src.id)}
            title={src.enabled ? 'Click to hide calendar' : 'Click to show calendar'}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 999,
                background: src.color,
                opacity: src.enabled ? 1 : 0.35,
              }}
            />
            <span>{src.name}</span>
          </button>
        ))}
      </div>

      {error ? (
        <div className="status-inline error">
          <AlertCircle size={14} />
          <span>{error}</span>
        </div>
      ) : null}

      {result && result.errors.length > 0 ? (
        <div className="status-inline error" style={{ fontSize: '0.75rem' }}>
          <AlertCircle size={13} />
          <span>
            {result.errors[0].calendarName}: {result.errors[0].message}
          </span>
        </div>
      ) : null}

      {view === 'month' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="field-row">
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              onClick={() =>
                setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() - 1, 1))
              }
              aria-label="Previous month"
            >
              <ChevronLeft size={15} />
            </button>
            <strong style={{ fontSize: '0.88rem' }}>
              {monthCursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
            </strong>
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              onClick={() =>
                setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 1))
              }
              aria-label="Next month"
            >
              <ChevronRight size={15} />
            </button>
          </div>

          <div className="cal-month-grid" style={{ textAlign: 'center', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
            {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>

          <div className="cal-month-grid">
            {monthCells.map((cell) => {
              const dayEvents = eventsByDay.get(cell.key) ?? [];
              const isToday = cell.key === todayKey;
              const isSelected = cell.key === selectedDayKey;
              return (
                <button
                  key={cell.key}
                  type="button"
                  className={`cal-day-cell${isToday ? ' today' : ''}${isSelected ? ' selected' : ''}${!cell.inMonth ? ' outside' : ''}`}
                  onClick={() => setSelectedDayKey(cell.key)}
                >
                  <span>{cell.date.getDate()}</span>
                  {dayEvents.length > 0 ? (
                    <div style={{ display: 'flex', gap: 2, flexWrap: 'wrap', justifyContent: 'center' }}>
                      {dayEvents.slice(0, 3).map((ev) => (
                        <span
                          key={ev.id}
                          style={{
                            width: 5,
                            height: 5,
                            borderRadius: 999,
                            background: isSelected ? '#fff' : ev.calendarColor,
                          }}
                        />
                      ))}
                    </div>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div style={{ marginTop: 4 }}>
            <div style={{ fontSize: '0.76rem', fontWeight: 650, color: 'var(--text-secondary)', marginBottom: 6 }}>
              {formatDayHeader(selectedDayKey)}
            </div>
            {(eventsByDay.get(selectedDayKey) ?? []).length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No events on this day.</div>
            ) : (
              <div className="item-list" style={{ gap: 6 }}>
                {(eventsByDay.get(selectedDayKey) ?? []).map((ev) => (
                  <div
                    key={ev.id}
                    className="item-card"
                    style={{ borderLeft: `3px solid ${ev.calendarColor}`, padding: '7px 10px' }}
                  >
                    <div style={{ fontWeight: 600, fontSize: '0.82rem' }}>{ev.title}</div>
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                      {formatEventTime(ev, config.use24Hour)} · {ev.calendarName}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="item-list" style={{ gap: 12 }}>
          {!result && loading ? (
            <div style={{ color: 'var(--text-secondary)', fontSize: '0.84rem' }}>Syncing calendars...</div>
          ) : upcomingDayKeys.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.83rem' }}>
              {view === 'today'
                ? 'Nothing scheduled for today.'
                : `No upcoming events in the next ${config.daysAhead} days.`}
            </div>
          ) : (
            upcomingDayKeys.map((dayKey) => {
              const items = eventsByDay.get(dayKey) ?? [];
              return (
                <div key={dayKey} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div
                    style={{
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                      color: dayKey === todayKey ? 'var(--accent-strong)' : 'var(--text-muted)',
                    }}
                  >
                    {formatDayHeader(dayKey)}
                  </div>
                  {items.map((ev) => (
                    <div
                      key={ev.id}
                      className="item-card"
                      style={{
                        borderLeft: `3px solid ${ev.calendarColor}`,
                        padding: '8px 10px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <strong style={{ fontSize: '0.84rem' }}>{ev.title}</strong>
                        {ev.isRecurring ? (
                          <Repeat size={11} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                        ) : null}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 2, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <span>{formatEventTime(ev, config.use24Hour)}</span>
                        <span style={{ opacity: 0.75 }}>· {ev.calendarName}</span>
                      </div>
                      {ev.location ? (
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 3, display: 'flex', alignItems: 'center', gap: 4 }}>
                          <MapPin size={11} />
                          <span>{ev.location}</span>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};

export const CalendarWidgetSettings: React.FC<WidgetSettingsProps<CalendarWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  const [mode, setMode] = useState<'ics-url' | 'caldav'>('ics-url');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [color, setColor] = useState(CAL_COLORS[config.sources.length % CAL_COLORS.length]);
  const [showHelp, setShowHelp] = useState(false);

  const addSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !url.trim()) return;
    const id = `cal-${Date.now()}`;
    const newSrc: CalendarSourceConfig = {
      id,
      name: name.trim(),
      type: mode,
      color,
      enabled: true,
      url: url.trim(),
      username: mode === 'caldav' ? username.trim() : undefined,
    };
    if (mode === 'caldav' && password.trim()) {
      await bridge.setSecret(`caldav:${id}`, password.trim());
    }
    onUpdateConfig({ sources: [...config.sources, newSrc] });
    setName('');
    setUrl('');
    setUsername('');
    setPassword('');
    setColor(CAL_COLORS[(config.sources.length + 1) % CAL_COLORS.length]);
  };

  const handleImportIcs = async () => {
    const picked = await bridge.pickIcsFile();
    if (!picked) return;
    const newSrc: CalendarSourceConfig = {
      id: `cal-${Date.now()}`,
      name: picked.name,
      type: 'local-ics',
      color: CAL_COLORS[config.sources.length % CAL_COLORS.length],
      enabled: true,
      icsData: picked.content,
    };
    onUpdateConfig({ sources: [...config.sources, newSrc] });
  };

  const removeSource = async (id: string) => {
    await bridge.setSecret(`caldav:${id}`, '').catch(() => {});
    onUpdateConfig({ sources: config.sources.filter((s) => s.id !== id) });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="field-row">
          <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>Add Calendar Feed</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-sm" onClick={handleImportIcs}>
              <FileUp size={13} /> Import .ics File
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setShowHelp((v) => !v)}
            >
              <HelpCircle size={13} /> Setup Guide
            </button>
          </div>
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
            <strong>Connecting the same calendars you use in CalenGoo:</strong>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              <li>
                <strong>Google Calendar:</strong> Open calendar.google.com → Settings → pick your calendar →
                <em> Integrate calendar</em> → copy <em>Secret address in iCal format</em> and paste as ICS URL.
              </li>
              <li>
                <strong>Outlook / Microsoft 365:</strong> Outlook Web → Settings → Calendar → Shared calendars →
                Publish a calendar → copy the <strong>ICS</strong> link.
              </li>
              <li>
                <strong>Apple iCloud / Fastmail / Nextcloud:</strong> Use an iCloud public calendar link (ICS URL)
                or connect directly via <strong>CalDAV</strong> using your CalDAV URL, email, and an app-specific password
                (stored OS-encrypted).
              </li>
            </ul>
          </div>
        ) : null}

        <div className="seg-tabs" style={{ alignSelf: 'flex-start' }}>
          <button
            type="button"
            className={`seg-tab${mode === 'ics-url' ? ' active' : ''}`}
            onClick={() => setMode('ics-url')}
          >
            ICS / iCal Feed URL
          </button>
          <button
            type="button"
            className={`seg-tab${mode === 'caldav' ? ' active' : ''}`}
            onClick={() => setMode('caldav')}
          >
            CalDAV Server
          </button>
        </div>

        <form onSubmit={addSource} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 8 }}>
            <input
              className="input"
              placeholder="Calendar name (e.g. Work, Personal, Family)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              title="Calendar color"
              style={{ width: 38, height: 36, border: 'none', background: 'transparent', cursor: 'pointer' }}
            />
          </div>

          <input
            className="input"
            placeholder={
              mode === 'ics-url'
                ? 'https://... or webcal://... (.ics feed URL)'
                : 'CalDAV calendar collection URL (e.g. https://caldav.fastmail.com/dav/calendars/user/...)'
            }
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            required
          />

          {mode === 'caldav' ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input
                className="input"
                placeholder="Username / Email"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
              <input
                type="password"
                className="input"
                placeholder="App-specific password (stored OS-encrypted)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          ) : null}

          <button type="submit" className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }}>
            <Plus size={14} /> Add Calendar
          </button>
        </form>
      </div>

      {/* Connected Calendars List */}
      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>
          Connected Calendars ({config.sources.length})
        </div>
        {config.sources.map((src) => (
          <div key={src.id} className="field-row" style={{ padding: '4px 4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <input
                type="checkbox"
                checked={src.enabled}
                onChange={(e) =>
                  onUpdateConfig({
                    sources: config.sources.map((item) =>
                      item.id === src.id ? { ...item, enabled: e.target.checked } : item
                    ),
                  })
                }
              />
              <input
                type="color"
                value={src.color}
                onChange={(e) =>
                  onUpdateConfig({
                    sources: config.sources.map((item) =>
                      item.id === src.id ? { ...item, color: e.target.value } : item
                    ),
                  })
                }
                style={{ width: 22, height: 22, border: 'none', background: 'transparent', cursor: 'pointer' }}
              />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 550, fontSize: '0.84rem' }}>{src.name}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  {src.type.toUpperCase()}
                  {src.url ? ` · ${src.url.slice(0, 48)}${src.url.length > 48 ? '...' : ''}` : ''}
                </div>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              style={{ color: 'var(--danger)' }}
              onClick={() => void removeSource(src.id)}
              aria-label={`Remove ${src.name}`}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
        <label className="field-label">
          Default View
          <select
            className="select"
            value={config.defaultView}
            onChange={(e) =>
              onUpdateConfig({ defaultView: e.target.value as CalendarWidgetConfig['defaultView'] })
            }
          >
            <option value="agenda">Agenda</option>
            <option value="today">Today Focus</option>
            <option value="month">Month Grid</option>
          </select>
        </label>

        <label className="field-label">
          Lookahead (days)
          <input
            type="number"
            min={7}
            max={90}
            className="input"
            value={config.daysAhead}
            onChange={(e) => onUpdateConfig({ daysAhead: Number(e.target.value) || 30 })}
          />
        </label>

        <label className="field-label">
          Time Format
          <select
            className="select"
            value={config.use24Hour ? '24' : '12'}
            onChange={(e) => onUpdateConfig({ use24Hour: e.target.value === '24' })}
          >
            <option value="12">12-hour (AM/PM)</option>
            <option value="24">24-hour</option>
          </select>
        </label>
      </div>
    </div>
  );
};
