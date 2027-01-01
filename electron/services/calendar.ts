import ICAL from 'ical.js';
import { getSecret } from './storage';

export interface CalendarSourceConfig {
  id: string;
  name: string;
  type: 'ics-url' | 'caldav' | 'local-ics';
  color: string;
  enabled: boolean;
  url?: string;
  username?: string;
  icsData?: string;
}

export interface CalendarEventItem {
  id: string;
  calendarId: string;
  calendarName: string;
  calendarColor: string;
  title: string;
  description?: string;
  location?: string;
  start: string; // ISO string
  end: string; // ISO string
  allDay: boolean;
  isRecurring: boolean;
}

export interface CalendarFetchResult {
  fetchedAt: string;
  events: CalendarEventItem[];
  errors: Array<{ calendarId: string; calendarName: string; message: string }>;
}

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('webcal://')) {
    return 'https://' + trimmed.slice('webcal://'.length);
  }
  if (trimmed.startsWith('webcals://')) {
    return 'https://' + trimmed.slice('webcals://'.length);
  }
  return trimmed;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#13;/g, '\r')
    .replace(/&#10;/g, '\n');
}

function formatCalDavDate(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

async function fetchCalDavEventsIcs(
  source: CalendarSourceConfig,
  rangeStart: Date,
  rangeEnd: Date
): Promise<string[]> {
  if (!source.url) throw new Error('Missing CalDAV URL');
  const url = normalizeUrl(source.url);
  const password = getSecret(`caldav:${source.id}`);
  const authHeader =
    source.username || password
      ? 'Basic ' + Buffer.from(`${source.username ?? ''}:${password}`).toString('base64')
      : undefined;

  const body = `<?xml version="1.0" encoding="utf-8" ?>
<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop>
    <d:getetag />
    <c:calendar-data />
  </d:prop>
  <c:filter>
    <c:comp-filter name="VCALENDAR">
      <c:comp-filter name="VEVENT">
        <c:time-range start="${formatCalDavDate(rangeStart)}" end="${formatCalDavDate(rangeEnd)}" />
      </c:comp-filter>
    </c:comp-filter>
  </c:filter>
</c:calendar-query>`;

  const headers: Record<string, string> = {
    Depth: '1',
    'Content-Type': 'application/xml; charset=utf-8',
    'User-Agent': 'Lifeboard/0.1',
  };
  if (authHeader) headers.Authorization = authHeader;

  const res = await fetch(url, {
    method: 'REPORT',
    headers,
    body,
  });

  if (!res.ok) {
    throw new Error(`CalDAV REPORT failed (${res.status} ${res.statusText})`);
  }

  const xml = await res.text();
  const blocks: string[] = [];
  const regex = /<(?:[a-zA-Z0-9_-]+:)?calendar-data[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?calendar-data>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    const raw = match[1].trim();
    const unwrapped = raw.startsWith('<![CDATA[') && raw.endsWith(']]>')
      ? raw.slice(9, -3)
      : decodeXmlEntities(raw);
    if (unwrapped.includes('BEGIN:VCALENDAR')) {
      blocks.push(unwrapped);
    }
  }
  return blocks;
}

function parseIcsBlock(
  icsText: string,
  source: CalendarSourceConfig,
  rangeStart: Date,
  rangeEnd: Date
): CalendarEventItem[] {
  const results: CalendarEventItem[] = [];
  const jcal = ICAL.parse(icsText);
  const comp = new ICAL.Component(jcal);

  // Register any VTIMEZONE definitions so floating/TZID times convert properly
  const vtimezones = comp.getAllSubcomponents('vtimezone');
  for (const vtz of vtimezones) {
    try {
      const tz = new ICAL.Timezone(vtz);
      if (tz.tzid) {
        ICAL.TimezoneService.register(tz, tz.tzid);
      }
    } catch {
      // Ignore malformed timezone
    }
  }

  const vevents = comp.getAllSubcomponents('vevent');
  const rangeStartMs = rangeStart.getTime();
  const rangeEndMs = rangeEnd.getTime();

  // Track recurrence overrides (RECURRENCE-ID) so we don't duplicate overridden occurrences
  const overriddenKeys = new Set<string>();
  for (const vevent of vevents) {
    const recId = vevent.getFirstPropertyValue('recurrence-id');
    const uid = vevent.getFirstPropertyValue('uid');
    if (recId && uid && typeof recId === 'object' && 'toJSDate' in recId) {
      const d = (recId as ICAL.Time).toJSDate();
      overriddenKeys.add(`${String(uid)}::${d.getTime()}`);
    }
  }

  for (const vevent of vevents) {
    try {
      const event = new ICAL.Event(vevent);
      if (!event.startDate) continue;

      const title = event.summary || '(No title)';
      const description = event.description || undefined;
      const location = event.location || undefined;
      const uid = event.uid || `${source.id}-${Math.random().toString(36).slice(2)}`;
      const isAllDay = Boolean(event.startDate.isDate);

      if (event.isRecurring()) {
        const iterator = event.iterator();
        const duration = event.duration;
        let next: ICAL.Time | null;
        let guard = 0;

        while ((next = iterator.next()) && guard < 400) {
          guard++;
          const occStart = next.toJSDate();
          const occStartMs = occStart.getTime();
          if (occStartMs > rangeEndMs) break;

          const occEndTime = next.clone();
          if (duration) occEndTime.addDuration(duration);
          const occEnd = occEndTime.toJSDate();
          const occEndMs = occEnd.getTime();

          if (occEndMs < rangeStartMs) continue;
          if (overriddenKeys.has(`${uid}::${occStartMs}`)) continue;

          results.push({
            id: `${source.id}:${uid}:${occStartMs}`,
            calendarId: source.id,
            calendarName: source.name,
            calendarColor: source.color,
            title,
            description,
            location,
            start: occStart.toISOString(),
            end: occEnd.toISOString(),
            allDay: isAllDay,
            isRecurring: true,
          });
        }
      } else {
        const startJs = event.startDate.toJSDate();
        const endJs = event.endDate ? event.endDate.toJSDate() : new Date(startJs.getTime() + 3600000);
        if (endJs.getTime() < rangeStartMs || startJs.getTime() > rangeEndMs) continue;

        results.push({
          id: `${source.id}:${uid}:${startJs.getTime()}`,
          calendarId: source.id,
          calendarName: source.name,
          calendarColor: source.color,
          title,
          description,
          location,
          start: startJs.toISOString(),
          end: endJs.toISOString(),
          allDay: isAllDay,
          isRecurring: false,
        });
      }
    } catch {
      // Skip individual malformed VEVENT without breaking the calendar
    }
  }

  return results;
}

export async function fetchAllCalendars(params: {
  sources: CalendarSourceConfig[];
  daysBack?: number;
  daysAhead?: number;
}): Promise<CalendarFetchResult> {
  const now = new Date();
  const daysBack = params.daysBack ?? 14;
  const daysAhead = params.daysAhead ?? 60;
  const rangeStart = new Date(now.getTime() - daysBack * 86400000);
  const rangeEnd = new Date(now.getTime() + daysAhead * 86400000);

  const events: CalendarEventItem[] = [];
  const errors: Array<{ calendarId: string; calendarName: string; message: string }> = [];

  const activeSources = params.sources.filter((s) => s.enabled);

  await Promise.all(
    activeSources.map(async (source) => {
      try {
        if (source.type === 'ics-url') {
          if (!source.url) throw new Error('Missing ICS URL');
          const res = await fetch(normalizeUrl(source.url), {
            headers: { 'User-Agent': 'Lifeboard/0.1' },
          });
          if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
          const text = await res.text();
          events.push(...parseIcsBlock(text, source, rangeStart, rangeEnd));
        } else if (source.type === 'caldav') {
          const blocks = await fetchCalDavEventsIcs(source, rangeStart, rangeEnd);
          for (const block of blocks) {
            events.push(...parseIcsBlock(block, source, rangeStart, rangeEnd));
          }
        } else if (source.type === 'local-ics') {
          if (!source.icsData) throw new Error('Empty local ICS file');
          events.push(...parseIcsBlock(source.icsData, source, rangeStart, rangeEnd));
        }
      } catch (err) {
        errors.push({
          calendarId: source.id,
          calendarName: source.name,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    })
  );

  // Deduplicate identical event IDs and sort chronologically
  const seen = new Set<string>();
  const uniqueEvents: CalendarEventItem[] = [];
  for (const ev of events) {
    if (seen.has(ev.id)) continue;
    seen.add(ev.id);
    uniqueEvents.push(ev);
  }
  uniqueEvents.sort((a, b) => a.start.localeCompare(b.start));

  return {
    fetchedAt: new Date().toISOString(),
    events: uniqueEvents,
    errors,
  };
}
