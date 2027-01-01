import { createServer, request as httpRequest, type Server } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { randomBytes } from 'node:crypto';
import { getSecret } from './storage';

export interface AbsItemSummary {
  id: string; // libraryItemId
  episodeId?: string;
  title: string; // For podcasts with an episode, this is the episode title!
  seriesTitle?: string; // Parent podcast title when episodeId is set
  author: string;
  mediaType: string; // 'book' | 'podcast'
  durationSec: number;
  currentTimeSec: number;
  progress: number; // 0..1
  isFinished: boolean;
  lastUpdate?: string;
  addedAt?: string;
  publishedAt?: string;
  coverDataUrl?: string;
  webUrl: string;
}

export interface AbsEpisodeItem {
  id: string;
  libraryItemId: string;
  title: string;
  season?: string;
  episode?: string;
  publishedAt?: string;
  durationSec: number;
  currentTimeSec: number;
  progress: number;
  isFinished: boolean;
}

export interface AbsPlaybackTrack {
  index: number;
  title: string;
  startOffset: number;
  duration: number;
  proxyUrl: string;
}

export interface AbsPlaybackSession {
  sessionId: string;
  libraryItemId: string;
  episodeId?: string;
  title: string;
  subtitle: string;
  currentTime: number;
  duration: number;
  coverDataUrl?: string;
  tracks: AbsPlaybackTrack[];
}

export interface AbsDashboardResponse {
  fetchedAt: string;
  serverUrl: string;
  missingToken?: boolean;
  missingUrl?: boolean;
  inProgress: AbsItemSummary[];
  recentlyAdded: AbsItemSummary[];
  stats: {
    todaySec: number;
    totalSec: number;
  };
  error?: string;
}

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

// --- Localhost-only authenticated audio streaming proxy (supports Range / seeking cleanly) ---
let proxyServer: Server | null = null;
let proxyPort = 0;
const proxySecret = randomBytes(16).toString('hex');
const proxyTargets = new Map<string, { targetUrl: string; token: string }>();

async function ensureAudioProxy(): Promise<number> {
  if (proxyServer && proxyPort > 0) return proxyPort;

  proxyServer = createServer((req, res) => {
    try {
      const parsed = new URL(req.url || '/', 'http://127.0.0.1');
      const key = parsed.searchParams.get('k') || '';
      const sig = parsed.searchParams.get('s') || '';
      if (sig !== proxySecret) {
        res.statusCode = 403;
        res.end('Forbidden');
        return;
      }
      const entry = proxyTargets.get(key);
      if (!entry) {
        res.statusCode = 404;
        res.end('Track not found');
        return;
      }

      const upstreamUrl = new URL(entry.targetUrl);
      const isHttps = upstreamUrl.protocol === 'https:';
      const fn = isHttps ? httpsRequest : httpRequest;

      const forwardHeaders: Record<string, string> = {
        Authorization: `Bearer ${entry.token}`,
        'User-Agent': 'Lifeboard/0.1',
      };
      if (req.headers.range) {
        forwardHeaders.Range = String(req.headers.range);
      }

      const upstreamReq = fn(
        upstreamUrl,
        {
          method: req.method || 'GET',
          headers: forwardHeaders,
        },
        (upstreamRes) => {
          const outHeaders: Record<string, string | string[]> = {};
          for (const h of [
            'content-type',
            'content-length',
            'content-range',
            'accept-ranges',
            'cache-control',
          ]) {
            const v = upstreamRes.headers[h];
            if (v !== undefined) outHeaders[h] = v;
          }
          res.writeHead(upstreamRes.statusCode || 200, outHeaders);
          upstreamRes.pipe(res);
        }
      );

      upstreamReq.on('error', () => {
        if (!res.headersSent) res.statusCode = 502;
        res.end('Upstream audio error');
      });
      req.on('close', () => upstreamReq.destroy());
      upstreamReq.end();
    } catch {
      if (!res.headersSent) res.statusCode = 500;
      res.end('Proxy error');
    }
  });

  await new Promise<void>((resolve, reject) => {
    proxyServer!.once('error', reject);
    proxyServer!.listen(0, '127.0.0.1', () => {
      const addr = proxyServer!.address();
      if (addr && typeof addr === 'object') {
        proxyPort = addr.port;
      }
      resolve();
    });
  });

  return proxyPort;
}

export function stopAbsAudioProxy(): void {
  if (proxyServer) {
    try {
      proxyServer.close();
    } catch {
      // ignore
    }
    proxyServer = null;
    proxyPort = 0;
  }
  proxyTargets.clear();
}

async function registerProxyTrack(targetUrl: string, token: string): Promise<string> {
  const port = await ensureAudioProxy();
  // Cap map size to avoid unbounded growth
  if (proxyTargets.size > 200) {
    const firstKey = proxyTargets.keys().next().value;
    if (firstKey) proxyTargets.delete(firstKey);
  }
  const key = randomBytes(12).toString('hex');
  proxyTargets.set(key, { targetUrl, token });
  return `http://127.0.0.1:${port}/stream?k=${key}&s=${proxySecret}`;
}

async function fetchCoverAsDataUrl(
  baseUrl: string,
  itemId: string,
  token: string
): Promise<string | undefined> {
  try {
    const res = await fetch(`${baseUrl}/api/items/${encodeURIComponent(itemId)}/cover?width=160`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return undefined;
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > 250_000) return undefined;
    return `data:${contentType};base64,${buf.toString('base64')}`;
  } catch {
    return undefined;
  }
}

interface RawAbsEpisode {
  id: string;
  libraryItemId?: string;
  title?: string;
  season?: string;
  episode?: string;
  pubDate?: string;
  publishedAt?: number;
  addedAt?: number;
  duration?: number;
  audioFile?: { duration?: number; ino?: string };
}

interface RawAbsLibraryItem {
  id: string;
  mediaType?: string;
  addedAt?: number;
  progressLastUpdate?: number;
  recentEpisode?: RawAbsEpisode;
  media?: {
    duration?: number;
    episodes?: RawAbsEpisode[];
    metadata?: {
      title?: string;
      authorName?: string;
      author?: string;
      authors?: Array<{ name?: string }>;
    };
  };
  userMediaProgress?: {
    episodeId?: string;
    duration?: number;
    currentTime?: number;
    progress?: number;
    isFinished?: boolean;
    lastUpdate?: number;
  };
}

interface RawAbsInProgressWrapper {
  libraryItem?: RawAbsLibraryItem;
  episode?: RawAbsEpisode;
  progress?: {
    episodeId?: string;
    duration?: number;
    currentTime?: number;
    progress?: number;
    isFinished?: boolean;
    lastUpdate?: number;
  };
}

interface RawMediaProgress {
  libraryItemId: string;
  episodeId?: string | null;
  duration?: number;
  currentTime?: number;
  progress?: number;
  isFinished?: boolean;
  lastUpdate?: number;
}

function extractAuthor(item: RawAbsLibraryItem): string {
  const md = item.media?.metadata;
  if (!md) return 'Unknown Author';
  if (md.authorName) return md.authorName;
  if (md.author) return md.author;
  if (Array.isArray(md.authors) && md.authors.length > 0) {
    return md.authors.map((a) => a.name).filter(Boolean).join(', ') || 'Unknown Author';
  }
  return 'Unknown Author';
}

async function fetchUserProgressMap(
  baseUrl: string,
  headers: Record<string, string>
): Promise<Map<string, RawMediaProgress>> {
  const map = new Map<string, RawMediaProgress>();
  try {
    const res = await fetch(`${baseUrl}/api/me`, { headers });
    if (!res.ok) return map;
    const me = (await res.json()) as { mediaProgress?: RawMediaProgress[] };
    for (const mp of me.mediaProgress ?? []) {
      const key = mp.episodeId ? `${mp.libraryItemId}:${mp.episodeId}` : mp.libraryItemId;
      map.set(key, mp);
    }
  } catch {
    // ignore
  }
  return map;
}

export async function fetchAudiobookshelf(params: {
  serverUrl: string;
  limit?: number;
}): Promise<AbsDashboardResponse> {
  const baseUrl = normalizeBaseUrl(params.serverUrl || '');
  const limit = Math.max(4, Math.min(20, params.limit ?? 10));

  if (!baseUrl) {
    return {
      fetchedAt: new Date().toISOString(),
      serverUrl: '',
      missingUrl: true,
      inProgress: [],
      recentlyAdded: [],
      stats: { todaySec: 0, totalSec: 0 },
    };
  }

  const token = getSecret('audiobookshelfToken');
  if (!token) {
    return {
      fetchedAt: new Date().toISOString(),
      serverUrl: baseUrl,
      missingToken: true,
      inProgress: [],
      recentlyAdded: [],
      stats: { todaySec: 0, totalSec: 0 },
    };
  }

  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
    'User-Agent': 'Lifeboard/0.1',
  };

  // Fetch in-progress items & user's mediaProgress map in parallel
  const [ipRes, progressMap] = await Promise.all([
    fetch(`${baseUrl}/api/me/items-in-progress?limit=${limit}`, { headers }),
    fetchUserProgressMap(baseUrl, headers),
  ]);

  if (!ipRes.ok) {
    throw new Error(`Audiobookshelf API returned HTTP ${ipRes.status} (${ipRes.statusText})`);
  }

  const ipJson = (await ipRes.json()) as {
    libraryItems?: RawAbsLibraryItem[];
    items?: RawAbsInProgressWrapper[];
  };

  const normalizedInProgress: AbsItemSummary[] = [];

  const pushInProgress = (
    li: RawAbsLibraryItem,
    explicitEp?: RawAbsEpisode,
    explicitProg?: RawMediaProgress
  ) => {
    const ep = explicitEp ?? li.recentEpisode;
    const epId = ep?.id || explicitProg?.episodeId || li.userMediaProgress?.episodeId || undefined;
    const progKey = epId ? `${li.id}:${epId}` : li.id;
    const prog = explicitProg ?? progressMap.get(progKey) ?? li.userMediaProgress;

    const seriesTitle = li.media?.metadata?.title || 'Untitled';
    const isPodcastEp = Boolean(ep && li.mediaType === 'podcast');
    const title = isPodcastEp ? ep!.title || seriesTitle : seriesTitle;
    const durationSec =
      prog?.duration || ep?.audioFile?.duration || ep?.duration || li.media?.duration || 0;
    const currentTimeSec = prog?.currentTime ?? 0;
    const progress =
      prog?.progress !== undefined
        ? prog.progress
        : durationSec > 0
          ? currentTimeSec / durationSec
          : 0;

    normalizedInProgress.push({
      id: li.id,
      episodeId: epId,
      title,
      seriesTitle: isPodcastEp ? seriesTitle : undefined,
      author: extractAuthor(li),
      mediaType: li.mediaType || 'book',
      durationSec,
      currentTimeSec,
      progress: Math.max(0, Math.min(1, progress)),
      isFinished: Boolean(prog?.isFinished),
      lastUpdate: (prog?.lastUpdate ?? li.progressLastUpdate)
        ? new Date(prog?.lastUpdate ?? li.progressLastUpdate!).toISOString()
        : undefined,
      publishedAt: ep?.publishedAt ? new Date(ep.publishedAt).toISOString() : ep?.pubDate,
      webUrl: `${baseUrl}/item/${encodeURIComponent(li.id)}`,
    });
  };

  if (Array.isArray(ipJson.items)) {
    for (const entry of ipJson.items) {
      if (entry.libraryItem?.id) {
        pushInProgress(
          entry.libraryItem,
          entry.episode,
          entry.progress
            ? {
                libraryItemId: entry.libraryItem.id,
                ...entry.progress,
              }
            : undefined
        );
      }
    }
  } else if (Array.isArray(ipJson.libraryItems)) {
    for (const li of ipJson.libraryItems) {
      if (li?.id) pushInProgress(li);
    }
  }

  // Listening stats
  let todaySec = 0;
  let totalSec = 0;
  try {
    const statsRes = await fetch(`${baseUrl}/api/me/listening-stats`, { headers });
    if (statsRes.ok) {
      const statsJson = (await statsRes.json()) as { today?: number; totalTime?: number };
      todaySec = Number(statsJson.today ?? 0);
      totalSec = Number(statsJson.totalTime ?? 0);
    }
  } catch {
    // ignore
  }

  // Fetch recent items across ALL libraries (podcast libraries -> recent-episodes! book libraries -> recent items!)
  const recentlyAdded: AbsItemSummary[] = [];
  try {
    const libRes = await fetch(`${baseUrl}/api/libraries`, { headers });
    if (libRes.ok) {
      const libJson = (await libRes.json()) as {
        libraries?: Array<{ id: string; name?: string; mediaType?: string }>;
      };

      await Promise.all(
        (libJson.libraries ?? []).slice(0, 4).map(async (lib) => {
          if (lib.mediaType === 'podcast') {
            try {
              const epRes = await fetch(
                `${baseUrl}/api/libraries/${encodeURIComponent(lib.id)}/recent-episodes?limit=${Math.min(limit, 10)}`,
                { headers }
              );
              if (!epRes.ok) return;
              const epJson = (await epRes.json()) as {
                episodes?: Array<
                  RawAbsEpisode & {
                    libraryItemId: string;
                    podcast?: { metadata?: { title?: string; author?: string } };
                  }
                >;
              };
              for (const ep of epJson.episodes ?? []) {
                const prog = progressMap.get(`${ep.libraryItemId}:${ep.id}`);
                const dur = prog?.duration || ep.audioFile?.duration || ep.duration || 0;
                const cur = prog?.currentTime ?? 0;
                recentlyAdded.push({
                  id: ep.libraryItemId,
                  episodeId: ep.id,
                  title: ep.title || 'Untitled Episode',
                  seriesTitle: ep.podcast?.metadata?.title || lib.name || 'Podcast',
                  author: ep.podcast?.metadata?.author || ep.podcast?.metadata?.title || 'Podcast',
                  mediaType: 'podcast',
                  durationSec: dur,
                  currentTimeSec: cur,
                  progress: prog?.progress ?? (dur > 0 ? cur / dur : 0),
                  isFinished: Boolean(prog?.isFinished),
                  addedAt: ep.addedAt ? new Date(ep.addedAt).toISOString() : undefined,
                  publishedAt: ep.publishedAt
                    ? new Date(ep.publishedAt).toISOString()
                    : ep.pubDate,
                  webUrl: `${baseUrl}/item/${encodeURIComponent(ep.libraryItemId)}`,
                });
              }
            } catch {
              // ignore individual podcast library error
            }
          } else {
            try {
              const recRes = await fetch(
                `${baseUrl}/api/libraries/${encodeURIComponent(lib.id)}/items?sort=addedAt&desc=1&limit=${Math.min(limit, 8)}`,
                { headers }
              );
              if (!recRes.ok) return;
              const recJson = (await recRes.json()) as { results?: RawAbsLibraryItem[] };
              for (const li of recJson.results ?? []) {
                const prog = progressMap.get(li.id);
                const dur = prog?.duration || li.media?.duration || 0;
                const cur = prog?.currentTime ?? 0;
                recentlyAdded.push({
                  id: li.id,
                  title: li.media?.metadata?.title || 'Untitled',
                  author: extractAuthor(li),
                  mediaType: li.mediaType || 'book',
                  durationSec: dur,
                  currentTimeSec: cur,
                  progress: prog?.progress ?? (dur > 0 ? cur / dur : 0),
                  isFinished: Boolean(prog?.isFinished),
                  addedAt: li.addedAt ? new Date(li.addedAt).toISOString() : undefined,
                  webUrl: `${baseUrl}/item/${encodeURIComponent(li.id)}`,
                });
              }
            } catch {
              // ignore
            }
          }
        })
      );
    }
  } catch {
    // ignore
  }

  recentlyAdded.sort((a, b) => {
    const tA = a.publishedAt || a.addedAt || '';
    const tB = b.publishedAt || b.addedAt || '';
    return tB.localeCompare(tA);
  });

  // Deduplicate cover fetches by libraryItemId
  const coverCache = new Map<string, string | undefined>();
  const uniqueIds = Array.from(
    new Set([
      ...normalizedInProgress.slice(0, 8).map((i) => i.id),
      ...recentlyAdded.slice(0, 10).map((i) => i.id),
    ])
  );
  await Promise.all(
    uniqueIds.map(async (id) => {
      coverCache.set(id, await fetchCoverAsDataUrl(baseUrl, id, token));
    })
  );
  for (const item of normalizedInProgress) item.coverDataUrl = coverCache.get(item.id);
  for (const item of recentlyAdded) item.coverDataUrl = coverCache.get(item.id);

  return {
    fetchedAt: new Date().toISOString(),
    serverUrl: baseUrl,
    inProgress: normalizedInProgress,
    recentlyAdded: recentlyAdded.slice(0, limit),
    stats: { todaySec, totalSec },
  };
}

export async function fetchAbsPodcastEpisodes(params: {
  serverUrl: string;
  libraryItemId: string;
}): Promise<{ title: string; author: string; episodes: AbsEpisodeItem[] }> {
  const baseUrl = normalizeBaseUrl(params.serverUrl);
  const token = getSecret('audiobookshelfToken');
  if (!baseUrl || !token) throw new Error('Audiobookshelf URL and API token are required.');

  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
  const [itemRes, progressMap] = await Promise.all([
    fetch(`${baseUrl}/api/items/${encodeURIComponent(params.libraryItemId)}?expanded=1`, { headers }),
    fetchUserProgressMap(baseUrl, headers),
  ]);

  if (!itemRes.ok) {
    throw new Error(`Failed to fetch podcast episodes (HTTP ${itemRes.status})`);
  }

  const item = (await itemRes.json()) as RawAbsLibraryItem;
  const rawEps = item.media?.episodes ?? [];

  const episodes: AbsEpisodeItem[] = rawEps
    .map((ep) => {
      const prog = progressMap.get(`${params.libraryItemId}:${ep.id}`);
      const durationSec = prog?.duration || ep.audioFile?.duration || ep.duration || 0;
      const currentTimeSec = prog?.currentTime ?? 0;
      return {
        id: ep.id,
        libraryItemId: params.libraryItemId,
        title: ep.title || 'Untitled Episode',
        season: ep.season,
        episode: ep.episode,
        publishedAt: ep.publishedAt ? new Date(ep.publishedAt).toISOString() : ep.pubDate,
        durationSec,
        currentTimeSec,
        progress: prog?.progress ?? (durationSec > 0 ? currentTimeSec / durationSec : 0),
        isFinished: Boolean(prog?.isFinished),
      };
    })
    .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));

  return {
    title: item.media?.metadata?.title || 'Podcast',
    author: extractAuthor(item),
    episodes: episodes.slice(0, 50),
  };
}

export async function startAbsPlayback(params: {
  serverUrl: string;
  libraryItemId: string;
  episodeId?: string;
}): Promise<AbsPlaybackSession> {
  const baseUrl = normalizeBaseUrl(params.serverUrl);
  const token = getSecret('audiobookshelfToken');
  if (!baseUrl || !token) throw new Error('Audiobookshelf URL and API token are required.');

  const playUrl = params.episodeId
    ? `${baseUrl}/api/items/${encodeURIComponent(params.libraryItemId)}/play/${encodeURIComponent(params.episodeId)}`
    : `${baseUrl}/api/items/${encodeURIComponent(params.libraryItemId)}/play`;

  const res = await fetch(playUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': 'Lifeboard/0.1',
    },
    body: JSON.stringify({
      deviceInfo: {
        clientName: 'Lifeboard',
        clientVersion: '0.1.3',
      },
      supportedMimeTypes: [
        'audio/flac',
        'audio/mpeg',
        'audio/mp4',
        'audio/ogg',
        'audio/aac',
        'audio/webm',
      ],
      forceDirectPlay: true,
      mediaPlayer: 'html5',
    }),
  });

  if (!res.ok) {
    throw new Error(`Audiobookshelf play session failed (HTTP ${res.status})`);
  }

  const session = (await res.json()) as {
    id: string;
    libraryItemId: string;
    episodeId?: string | null;
    displayTitle?: string;
    displayAuthor?: string;
    currentTime?: number;
    duration?: number;
    audioTracks?: Array<{
      index?: number;
      startOffset?: number;
      duration?: number;
      title?: string;
      contentUrl: string;
    }>;
  };

  const rawTracks = session.audioTracks ?? [];
  if (rawTracks.length === 0) {
    throw new Error('Audiobookshelf returned no playable audio tracks for this item.');
  }

  const tracks: AbsPlaybackTrack[] = await Promise.all(
    rawTracks.map(async (t, idx) => {
      const fullUrl = t.contentUrl.startsWith('http')
        ? t.contentUrl
        : `${baseUrl}${t.contentUrl.startsWith('/') ? '' : '/'}${t.contentUrl}`;
      const proxyUrl = await registerProxyTrack(fullUrl, token);
      return {
        index: t.index ?? idx,
        title: t.title || `Track ${idx + 1}`,
        startOffset: Number(t.startOffset ?? 0),
        duration: Number(t.duration ?? 0),
        proxyUrl,
      };
    })
  );

  const coverDataUrl = await fetchCoverAsDataUrl(baseUrl, params.libraryItemId, token);
  const totalDuration =
    session.duration ||
    tracks.reduce((acc, t) => Math.max(acc, t.startOffset + t.duration), 0);

  return {
    sessionId: session.id,
    libraryItemId: params.libraryItemId,
    episodeId: params.episodeId || session.episodeId || undefined,
    title: session.displayTitle || 'Playing',
    subtitle: session.displayAuthor || '',
    currentTime: Number(session.currentTime ?? 0),
    duration: totalDuration,
    coverDataUrl,
    tracks,
  };
}

export async function syncAbsProgress(params: {
  serverUrl: string;
  libraryItemId: string;
  episodeId?: string;
  currentTime: number;
  duration: number;
  isFinished?: boolean;
}): Promise<{ ok: boolean }> {
  const baseUrl = normalizeBaseUrl(params.serverUrl);
  const token = getSecret('audiobookshelfToken');
  if (!baseUrl || !token) return { ok: false };

  const progress =
    params.duration > 0 ? Math.max(0, Math.min(1, params.currentTime / params.duration)) : 0;
  const endpoint = params.episodeId
    ? `${baseUrl}/api/me/progress/${encodeURIComponent(params.libraryItemId)}/${encodeURIComponent(params.episodeId)}`
    : `${baseUrl}/api/me/progress/${encodeURIComponent(params.libraryItemId)}`;

  const res = await fetch(endpoint, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      duration: params.duration,
      currentTime: params.currentTime,
      progress,
      isFinished: Boolean(params.isFinished || progress >= 0.99),
    }),
  });

  return { ok: res.ok };
}
