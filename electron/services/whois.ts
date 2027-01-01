import { app } from 'electron';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getSecret } from './storage';

export type WhoisProvider = 'whoisjson.com' | 'whoisjsonapi.com';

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
}

interface CacheEntry {
  provider: WhoisProvider;
  record: Omit<WhoisDomainRecord, 'fromCache'>;
}

type CacheFile = Record<string, CacheEntry>;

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
  cacheHours?: number;
  forceRefresh?: boolean;
}): Promise<WhoisLookupResponse> {
  const provider: WhoisProvider = params.provider ?? 'whoisjson.com';
  const cacheMs = Math.max(1, params.cacheHours ?? 24) * 3600000;
  const apiKey = getSecret('whoisjsonApiKey');

  const uniqueDomains = Array.from(
    new Set(
      params.domains
        .map(normalizeDomain)
        .filter((d) => d.includes('.') && !d.includes(' '))
    )
  );

  if (uniqueDomains.length === 0) {
    return { fetchedAt: new Date().toISOString(), records: [], missingApiKey: !apiKey };
  }

  const cache = readCache();
  const now = Date.now();
  const records: WhoisDomainRecord[] = [];
  const toFetch: string[] = [];

  for (const domain of uniqueDomains) {
    const cacheKey = `${provider}:${domain}`;
    const cached = cache[cacheKey];
    const age = cached ? now - new Date(cached.record.checkedAt).getTime() : Infinity;
    if (!params.forceRefresh && cached && !cached.record.error && age < cacheMs) {
      records.push({ ...cached.record, fromCache: true });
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
    };
  }

  // Fetch uncached domains in small batches of 3 to avoid rate limiting
  let cacheDirty = false;
  for (let i = 0; i < toFetch.length; i += 3) {
    const batch = toFetch.slice(i, i + 3);
    const batchResults = await Promise.all(
      batch.map(async (domain) => {
        try {
          return await fetchSingleDomain(domain, provider, apiKey);
        } catch (err) {
          return {
            domain,
            expiresAt: null,
            checkedAt: new Date().toISOString(),
            error: err instanceof Error ? err.message : String(err),
          };
        }
      })
    );

    for (const rec of batchResults) {
      records.push({ ...rec, fromCache: false });
      if (!rec.error && rec.expiresAt) {
        cache[`${provider}:${rec.domain}`] = { provider, record: rec };
        cacheDirty = true;
      }
    }
  }

  if (cacheDirty) {
    writeCache(cache);
  }

  return {
    fetchedAt: new Date().toISOString(),
    records,
    missingApiKey: false,
  };
}
