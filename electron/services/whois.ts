import { app } from 'electron';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getSecret } from './storage';

export type WhoisProvider = 'whoisjson.com' | 'whoisjsonapi.com';
export type WhoisRefreshSchedule = 'daily' | 'weekly' | 'monthly' | 'manual';

export interface WhoisDomainRecord {
  domain: string;
  expiresAt: string | null; // ISO-8601 UTC string
  registrar?: string;
  createdAt?: string | null;
  registered?: boolean;
  checkedAt: string;
  fromCache: boolean;
  error?: string;
}

export interface WhoisLookupResponse {
  fetchedAt: string;
  records: WhoisDomainRecord[];
  missingApiKey: boolean;
  callsUsedThisMinute: number;
  maxCallsPerMinute: number;
  pendingCount: number;
  rateLimited: boolean;
}

interface CacheEntry {
  provider: WhoisProvider;
  record: Omit<WhoisDomainRecord, 'fromCache'>;
}

type CacheFile = Record<string, CacheEntry>;

// Rolling 60-second request timestamps so we strictly honor maxCallsPerMinute across refreshes
const recentCallTimestamps: number[] = [];

function pruneRecentCalls(now = Date.now()): void {
  const cutoff = now - 60000;
  while (recentCallTimestamps.length > 0 && recentCallTimestamps[0] < cutoff) {
    recentCallTimestamps.shift();
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function scheduleToCacheMs(schedule: WhoisRefreshSchedule | undefined, fallbackHours?: number): number {
  if (schedule === 'manual') return Number.POSITIVE_INFINITY;
  if (schedule === 'daily') return 24 * 3600000;
  if (schedule === 'weekly') return 7 * 24 * 3600000;
  if (schedule === 'monthly') return 30 * 24 * 3600000;
  return Math.max(1, fallbackHours ?? 168) * 3600000;
}

function getCachePath(): string {
  const dir = app.getPath('userData');
  mkdirSync(dir, { recursive: true });
  return join(dir, 'lifeboard-whois-cache.json');
}

function readCache(): CacheFile {
  const filePath = getCachePath();
  if (!existsSync(filePath)) return {};
  try {
    return JSON.parse(readFileSync(filePath, 'utf-8')) as CacheFile;
  } catch {
    return {};
  }
}

function writeCache(cache: CacheFile): void {
  try {
    writeFileSync(getCachePath(), JSON.stringify(cache, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to write WHOIS cache:', err);
  }
}

export function normalizeDomain(raw: string): string {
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

function parseWhoisDate(value: unknown): string | null {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  // Handle "YYYY-MM-DD HH:mm:ss" commonly returned by whoisjson.com
  const sqlLike = /^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})$/.exec(trimmed);
  const candidate = sqlLike ? `${sqlLike[1]}T${sqlLike[2]}Z` : trimmed;

  const parsed = new Date(candidate);
  if (Number.isNaN(parsed.getTime())) {
    const fallback = new Date(trimmed);
    return Number.isNaN(fallback.getTime()) ? null : fallback.toISOString();
  }
  return parsed.toISOString();
}

function extractExpiration(payload: Record<string, unknown>): string | null {
  const domainObj =
    payload.domain && typeof payload.domain === 'object'
      ? (payload.domain as Record<string, unknown>)
      : undefined;

  const candidates = [
    payload.expires,
    payload.expires_at,
    payload.expiration_date,
    payload.expiry_date,
    payload.registry_expiry_date,
    domainObj?.expiration_date,
    domainObj?.expires,
    domainObj?.expiry_date,
  ];

  for (const c of candidates) {
    if (Array.isArray(c)) {
      for (const entry of c) {
        const parsed = parseWhoisDate(entry);
        if (parsed) return parsed;
      }
    } else {
      const parsed = parseWhoisDate(c);
      if (parsed) return parsed;
    }
  }
  return null;
}

function extractRegistrar(payload: Record<string, unknown>): string | undefined {
  if (typeof payload.registrar === 'string' && payload.registrar.trim()) {
    return payload.registrar.trim();
  }
  if (payload.registrar && typeof payload.registrar === 'object') {
    const name = (payload.registrar as Record<string, unknown>).name;
    if (typeof name === 'string' && name.trim()) return name.trim();
  }
  return undefined;
}

async function fetchSingleDomain(
  domain: string,
  provider: WhoisProvider,
  apiKey: string
): Promise<Omit<WhoisDomainRecord, 'fromCache'>> {
  const nowIso = new Date().toISOString();

  const url =
    provider === 'whoisjsonapi.com'
      ? `https://whoisjsonapi.com/v1/${encodeURIComponent(domain)}`
      : `https://whoisjson.com/api/v1/whois?domain=${encodeURIComponent(domain)}`;

  const authHeader =
    provider === 'whoisjsonapi.com' ? `Bearer ${apiKey}` : `TOKEN=${apiKey}`;

  const res = await fetch(url, {
    headers: {
      Authorization: authHeader,
      Accept: 'application/json',
      'User-Agent': 'Lifeboard/0.1',
    },
  });

  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { message?: string; error?: string };
      if (body.message) errMsg = body.message;
      else if (body.error) errMsg = body.error;
    } catch {
      // ignore non-json error
    }
    return {
      domain,
      expiresAt: null,
      checkedAt: nowIso,
      error: errMsg,
    };
  }

  const data = (await res.json()) as Record<string, unknown>;
  const expiresAt = extractExpiration(data);
  const createdAt = parseWhoisDate(
    data.created ??
      data.creation_date ??
      (data.domain && typeof data.domain === 'object'
        ? (data.domain as Record<string, unknown>).created_date
        : undefined)
  );
  const registrar = extractRegistrar(data);
  const registered = typeof data.registered === 'boolean' ? data.registered : undefined;

  return {
    domain,
    expiresAt,
    registrar,
    createdAt,
    registered,
    checkedAt: nowIso,
    error: expiresAt ? undefined : 'No expiration date returned by WHOIS',
  };
}

export async function lookupWhoisDomains(params: {
  domains: string[];
  provider?: WhoisProvider;
  refreshSchedule?: WhoisRefreshSchedule;
  cacheHours?: number;
  maxCallsPerMinute?: number;
  forceRefresh?: boolean;
  onlyDomain?: string;
}): Promise<WhoisLookupResponse> {
  const provider: WhoisProvider = params.provider ?? 'whoisjson.com';
  const cacheMs = scheduleToCacheMs(params.refreshSchedule, params.cacheHours);
  const maxPerMin = Math.max(1, Math.min(60, Math.round(params.maxCallsPerMinute ?? 20)));
  const apiKey = getSecret('whoisjsonApiKey');
  const onlyTarget = params.onlyDomain ? normalizeDomain(params.onlyDomain) : '';

  const uniqueDomains = Array.from(
    new Set(
      params.domains
        .map(normalizeDomain)
        .filter((d) => d.includes('.') && !d.includes(' '))
    )
  );

  pruneRecentCalls();

  if (uniqueDomains.length === 0) {
    return {
      fetchedAt: new Date().toISOString(),
      records: [],
      missingApiKey: !apiKey,
      callsUsedThisMinute: recentCallTimestamps.length,
      maxCallsPerMinute: maxPerMin,
      pendingCount: 0,
      rateLimited: false,
    };
  }

  const cache = readCache();
  const now = Date.now();
  const records: WhoisDomainRecord[] = [];
  const toFetch: string[] = [];

  for (const domain of uniqueDomains) {
    const cacheKey = `${provider}:${domain}`;
    const cached = cache[cacheKey];
    const age = cached ? now - new Date(cached.record.checkedAt).getTime() : Infinity;

    const shouldForceThis =
      Boolean(params.forceRefresh) && (!onlyTarget || domain === onlyTarget);

    if (!shouldForceThis && cached && !cached.record.error && age < cacheMs) {
      records.push({ ...cached.record, fromCache: true });
    } else if (onlyTarget && domain !== onlyTarget) {
      // Single-domain refresh: preserve cached records for all other domains without burning API calls
      if (cached) {
        records.push({ ...cached.record, fromCache: true });
      }
    } else {
      toFetch.push(domain);
    }
  }

  if (toFetch.length > 0 && !apiKey) {
    for (const domain of toFetch) {
      const cached = cache[`${provider}:${domain}`];
      if (cached) {
        records.push({ ...cached.record, fromCache: true });
      } else {
        records.push({
          domain,
          expiresAt: null,
          checkedAt: new Date().toISOString(),
          fromCache: false,
          error: 'WhoisJSON API key is missing.',
        });
      }
    }
    return {
      fetchedAt: new Date().toISOString(),
      records,
      missingApiKey: true,
      callsUsedThisMinute: recentCallTimestamps.length,
      maxCallsPerMinute: maxPerMin,
      pendingCount: 0,
      rateLimited: false,
    };
  }

  // Strictly honor maxCallsPerMinute with polite spacing and immediate cache writes
  let pendingCount = 0;
  let rateLimited = false;
  const politeDelayMs = Math.min(1200, Math.max(250, Math.floor(60000 / maxPerMin / 4)));

  for (let i = 0; i < toFetch.length; i++) {
    const domain = toFetch[i];
    pruneRecentCalls();

    if (recentCallTimestamps.length >= maxPerMin) {
      rateLimited = true;
      pendingCount = toFetch.length - i;
      // Return previously cached data (if any) for domains deferred to next minute
      for (let j = i; j < toFetch.length; j++) {
        const deferred = toFetch[j];
        const prev = cache[`${provider}:${deferred}`];
        if (prev) {
          records.push({ ...prev.record, fromCache: true });
        }
      }
      break;
    }

    if (i > 0) {
      await sleep(politeDelayMs);
    }

    recentCallTimestamps.push(Date.now());
    let rec: Omit<WhoisDomainRecord, 'fromCache'>;
    try {
      rec = await fetchSingleDomain(domain, provider, apiKey);
    } catch (err) {
      rec = {
        domain,
        expiresAt: null,
        checkedAt: new Date().toISOString(),
        error: err instanceof Error ? err.message : String(err),
      };
    }

    records.push({ ...rec, fromCache: false });
    if (!rec.error && rec.expiresAt) {
      cache[`${provider}:${rec.domain}`] = { provider, record: rec };
      writeCache(cache);
    }
  }

  pruneRecentCalls();

  return {
    fetchedAt: new Date().toISOString(),
    records,
    missingApiKey: false,
    callsUsedThisMinute: recentCallTimestamps.length,
    maxCallsPerMinute: maxPerMin,
    pendingCount,
    rateLimited,
  };
}
