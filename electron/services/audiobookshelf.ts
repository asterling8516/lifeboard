import { getSecret } from './storage';

export interface AbsItemSummary {
  id: string;
  title: string;
  author: string;
  mediaType: string;
  durationSec: number;
  currentTimeSec: number;
  progress: number; // 0..1
  isFinished: boolean;
  lastUpdate?: string;
  addedAt?: string;
  coverDataUrl?: string;
  webUrl: string;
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

interface RawAbsLibraryItem {
  id: string;
  mediaType?: string;
  addedAt?: number;
  media?: {
    duration?: number;
    metadata?: {
      title?: string;
      authorName?: string;
      author?: string;
      authors?: Array<{ name?: string }>;
    };
  };
  userMediaProgress?: {
    duration?: number;
    currentTime?: number;
    progress?: number;
    isFinished?: boolean;
    lastUpdate?: number;
  };
}

interface RawAbsInProgressWrapper {
  libraryItem?: RawAbsLibraryItem;
  progress?: {
    duration?: number;
    currentTime?: number;
    progress?: number;
    isFinished?: boolean;
    lastUpdate?: number;
  };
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

export async function fetchAudiobookshelf(params: {
  serverUrl: string;
  limit?: number;
}): Promise<AbsDashboardResponse> {
  const baseUrl = normalizeBaseUrl(params.serverUrl || '');
  const limit = Math.max(3, Math.min(15, params.limit ?? 8));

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

  // 1. Fetch items in progress
  const ipRes = await fetch(`${baseUrl}/api/me/items-in-progress?limit=${limit}`, { headers });
  if (!ipRes.ok) {
    throw new Error(`Audiobookshelf API returned HTTP ${ipRes.status} (${ipRes.statusText})`);
  }
  const ipJson = (await ipRes.json()) as {
    libraryItems?: RawAbsLibraryItem[];
    items?: RawAbsInProgressWrapper[];
  };

  const normalizedInProgress: AbsItemSummary[] = [];

  if (Array.isArray(ipJson.items)) {
    for (const entry of ipJson.items) {
      const li = entry.libraryItem;
      if (!li?.id) continue;
      const prog = entry.progress ?? li.userMediaProgress;
      const durationSec = prog?.duration ?? li.media?.duration ?? 0;
      const currentTimeSec = prog?.currentTime ?? 0;
      const progress =
        prog?.progress !== undefined
          ? prog.progress
          : durationSec > 0
            ? currentTimeSec / durationSec
            : 0;

      normalizedInProgress.push({
        id: li.id,
        title: li.media?.metadata?.title || 'Untitled',
        author: extractAuthor(li),
        mediaType: li.mediaType || 'book',
        durationSec,
        currentTimeSec,
        progress: Math.max(0, Math.min(1, progress)),
        isFinished: Boolean(prog?.isFinished),
        lastUpdate: prog?.lastUpdate ? new Date(prog.lastUpdate).toISOString() : undefined,
        webUrl: `${baseUrl}/item/${encodeURIComponent(li.id)}`,
      });
    }
  } else if (Array.isArray(ipJson.libraryItems)) {
    for (const li of ipJson.libraryItems) {
      if (!li?.id) continue;
      const prog = li.userMediaProgress;
      const durationSec = prog?.duration ?? li.media?.duration ?? 0;
      const currentTimeSec = prog?.currentTime ?? 0;
      const progress =
        prog?.progress !== undefined
          ? prog.progress
          : durationSec > 0
            ? currentTimeSec / durationSec
            : 0;

      normalizedInProgress.push({
        id: li.id,
        title: li.media?.metadata?.title || 'Untitled',
        author: extractAuthor(li),
        mediaType: li.mediaType || 'book',
        durationSec,
        currentTimeSec,
        progress: Math.max(0, Math.min(1, progress)),
        isFinished: Boolean(prog?.isFinished),
        lastUpdate: prog?.lastUpdate ? new Date(prog.lastUpdate).toISOString() : undefined,
        webUrl: `${baseUrl}/item/${encodeURIComponent(li.id)}`,
      });
    }
  }

  // 2. Fetch listening stats (non-fatal if endpoint unavailable)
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
    // ignore stats error
  }

  // 3. Fetch recently added items from first library (non-fatal)
  const recentlyAdded: AbsItemSummary[] = [];
  try {
    const libRes = await fetch(`${baseUrl}/api/libraries`, { headers });
    if (libRes.ok) {
      const libJson = (await libRes.json()) as { libraries?: Array<{ id: string }> };
      const firstLibId = libJson.libraries?.[0]?.id;
      if (firstLibId) {
        const recRes = await fetch(
          `${baseUrl}/api/libraries/${encodeURIComponent(firstLibId)}/items?sort=addedAt&desc=1&limit=${Math.min(limit, 8)}`,
          { headers }
        );
        if (recRes.ok) {
          const recJson = (await recRes.json()) as { results?: RawAbsLibraryItem[] };
          for (const li of recJson.results ?? []) {
            recentlyAdded.push({
              id: li.id,
              title: li.media?.metadata?.title || 'Untitled',
              author: extractAuthor(li),
              mediaType: li.mediaType || 'book',
              durationSec: li.media?.duration ?? 0,
              currentTimeSec: 0,
              progress: 0,
              isFinished: false,
              addedAt: li.addedAt ? new Date(li.addedAt).toISOString() : undefined,
              webUrl: `${baseUrl}/item/${encodeURIComponent(li.id)}`,
            });
          }
        }
      }
    }
  } catch {
    // ignore recently added failure
  }

  // Fetch small cover thumbnails for top items safely in main process
  await Promise.all([
    ...normalizedInProgress.slice(0, 6).map(async (item) => {
      item.coverDataUrl = await fetchCoverAsDataUrl(baseUrl, item.id, token);
    }),
    ...recentlyAdded.slice(0, 6).map(async (item) => {
      item.coverDataUrl = await fetchCoverAsDataUrl(baseUrl, item.id, token);
    }),
  ]);

  return {
    fetchedAt: new Date().toISOString(),
    serverUrl: baseUrl,
    inProgress: normalizedInProgress,
    recentlyAdded,
    stats: { todaySec, totalSec },
  };
}
