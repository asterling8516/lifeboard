import { app } from 'electron';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getSecret } from './storage';

export interface SocialPostItem {
  id: string;
  author: string;
  handle?: string;
  text: string;
  publishedAt: string;
  url?: string;
  metrics?: {
    likes?: number;
    reposts?: number;
    replies?: number;
    views?: string;
  };
}

export interface TwitterFeedResponse {
  fetchedAt: string;
  mode: 'api' | 'rss';
  accountName?: string;
  accountHandle?: string;
  posts: SocialPostItem[];
  missingApiKey?: boolean;
  fromCache?: boolean;
  error?: string;
}

interface TwitterCacheEntry {
  fetchedAt: string;
  accountName?: string;
  accountHandle?: string;
  userId?: string;
  posts: SocialPostItem[];
}

type TwitterCacheFile = Record<string, TwitterCacheEntry>;

function getCachePath(): string {
  const dir = app.getPath('userData');
  mkdirSync(dir, { recursive: true });
  return join(dir, 'lifeboard-twitter-cache.json');
}

function readCache(): TwitterCacheFile {
  const filePath = getCachePath();
  if (!existsSync(filePath)) return {};
  try {
    return JSON.parse(readFileSync(filePath, 'utf-8')) as TwitterCacheFile;
  } catch {
    return {};
  }
}

function writeCache(cache: TwitterCacheFile): void {
  try {
    writeFileSync(getCachePath(), JSON.stringify(cache, null, 2), 'utf-8');
  } catch {
    // ignore cache write failure
  }
}

function decodeHtml(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = re.exec(block);
  return m ? m[1].trim() : '';
}

function parseRssOrAtom(xml: string, fallbackHandle: string, maxItems: number): {
  feedTitle?: string;
  posts: SocialPostItem[];
} {
  const feedTitle = decodeHtml(extractTag(xml, 'title'));
  const posts: SocialPostItem[] = [];

  // RSS <item>
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  if (itemMatches.length > 0) {
    for (const item of itemMatches.slice(0, maxItems)) {
      const title = decodeHtml(extractTag(item, 'title'));
      const desc = decodeHtml(extractTag(item, 'description'));
      const link = decodeHtml(extractTag(item, 'link'));
      const pubDate = decodeHtml(extractTag(item, 'pubDate'));
      const creator =
        decodeHtml(extractTag(item, 'dc:creator')) ||
        decodeHtml(extractTag(item, 'author')) ||
        fallbackHandle ||
        feedTitle ||
        'X Feed';
      const guid = decodeHtml(extractTag(item, 'guid')) || link || `rss-${posts.length}`;

      const text = desc && desc.length >= title.length ? desc : title || desc;
      const parsedDate = pubDate ? new Date(pubDate) : new Date();
      posts.push({
        id: guid,
        author: creator.replace(/^@/, ''),
        handle: fallbackHandle ? `@${fallbackHandle.replace(/^@/, '')}` : undefined,
        text: text || '(Media post)',
        publishedAt: Number.isNaN(parsedDate.getTime())
          ? new Date().toISOString()
          : parsedDate.toISOString(),
        url: link || undefined,
      });
    }
    return { feedTitle, posts };
  }

  // Atom <entry>
  const entryMatches = xml.match(/<entry\b[\s\S]*?<\/entry>/gi) ?? [];
  for (const entry of entryMatches.slice(0, maxItems)) {
    const title = decodeHtml(extractTag(entry, 'title'));
    const content =
      decodeHtml(extractTag(entry, 'content')) || decodeHtml(extractTag(entry, 'summary'));
    const linkMatch = /<link[^>]+href=["']([^"']+)["'][^>]*>/i.exec(entry);
    const link = linkMatch ? linkMatch[1] : '';
    const updated =
      decodeHtml(extractTag(entry, 'published')) || decodeHtml(extractTag(entry, 'updated'));
    const authorName =
      decodeHtml(extractTag(extractTag(entry, 'author'), 'name')) ||
      fallbackHandle ||
      feedTitle ||
      'X Feed';
    const id = decodeHtml(extractTag(entry, 'id')) || link || `atom-${posts.length}`;
    const parsedDate = updated ? new Date(updated) : new Date();

    posts.push({
      id,
      author: authorName,
      handle: fallbackHandle ? `@${fallbackHandle.replace(/^@/, '')}` : undefined,
      text: content && content.length >= title.length ? content : title || content || '(Media post)',
      publishedAt: Number.isNaN(parsedDate.getTime())
        ? new Date().toISOString()
        : parsedDate.toISOString(),
      url: link || undefined,
    });
  }

  return { feedTitle, posts };
}

export async function fetchTwitterFeed(params: {
  mode: 'api' | 'rss';
  username?: string;
  rssUrl?: string;
  maxItems?: number;
  forceRefresh?: boolean;
}): Promise<TwitterFeedResponse> {
  const maxItems = Math.max(5, Math.min(25, params.maxItems ?? 12));
  const cleanUser = (params.username ?? '')
    .trim()
    .replace(/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\//i, '')
    .replace(/^@/, '')
    .split('/')[0]
    .split('?')[0];

  if (params.mode === 'rss') {
    const url = (params.rssUrl ?? '').trim();
    if (!url) {
      return {
        fetchedAt: new Date().toISOString(),
        mode: 'rss',
        posts: [],
        error: 'Enter an RSS / Nitter / RSSHub feed URL in widget settings.',
      };
    }

    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Lifeboard/0.1 (+https://lifeboard.local)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9',
      },
    });
    if (!res.ok) {
      throw new Error(`RSS feed returned HTTP ${res.status}`);
    }
    const xml = await res.text();
    const { feedTitle, posts } = parseRssOrAtom(xml, cleanUser, maxItems);
    return {
      fetchedAt: new Date().toISOString(),
      mode: 'rss',
      accountName: feedTitle || (cleanUser ? `@${cleanUser}` : 'X Feed'),
      accountHandle: cleanUser ? `@${cleanUser}` : undefined,
      posts,
    };
  }

  // Official X API v2 mode
  const token = getSecret('xBearerToken');
  if (!token) {
    return {
      fetchedAt: new Date().toISOString(),
      mode: 'api',
      accountHandle: cleanUser ? `@${cleanUser}` : undefined,
      posts: [],
      missingApiKey: true,
    };
  }

  if (!cleanUser) {
    return {
      fetchedAt: new Date().toISOString(),
      mode: 'api',
      posts: [],
      error: 'Enter an X / Twitter username in widget settings.',
    };
  }

  const cache = readCache();
  const cacheKey = `api:${cleanUser.toLowerCase()}`;
  const cached = cache[cacheKey];
  const cacheAgeMs = cached ? Date.now() - new Date(cached.fetchedAt).getTime() : Infinity;

  // Cache for 10 minutes to protect X API rate limits & credits
  if (!params.forceRefresh && cached && cacheAgeMs < 10 * 60000) {
    return {
      fetchedAt: cached.fetchedAt,
      mode: 'api',
      accountName: cached.accountName,
      accountHandle: cached.accountHandle,
      posts: cached.posts.slice(0, maxItems),
      fromCache: true,
    };
  }

  const headers = {
    Authorization: `Bearer ${token}`,
    'User-Agent': 'Lifeboard/0.1',
  };

  let userId = cached?.userId;
  let accountName = cached?.accountName ?? cleanUser;
  let accountHandle = cached?.accountHandle ?? `@${cleanUser}`;

  if (!userId) {
    const userRes = await fetch(
      `https://api.x.com/2/users/by/username/${encodeURIComponent(cleanUser)}?user.fields=name,username`,
      { headers }
    );
    const userJson = (await userRes.json()) as {
      data?: { id: string; name: string; username: string };
      title?: string;
      detail?: string;
    };
    if (!userRes.ok || !userJson.data) {
      throw new Error(userJson.detail || userJson.title || `X user lookup failed (${userRes.status})`);
    }
    userId = userJson.data.id;
    accountName = userJson.data.name;
    accountHandle = `@${userJson.data.username}`;
  }

  const tweetsRes = await fetch(
    `https://api.x.com/2/users/${encodeURIComponent(userId)}/tweets?max_results=${maxItems}&tweet.fields=created_at,public_metrics&exclude=replies`,
    { headers }
  );
  const tweetsJson = (await tweetsRes.json()) as {
    data?: Array<{
      id: string;
      text: string;
      created_at?: string;
      public_metrics?: {
        like_count?: number;
        retweet_count?: number;
        reply_count?: number;
        impression_count?: number;
      };
    }>;
    title?: string;
    detail?: string;
  };

  if (!tweetsRes.ok) {
    throw new Error(tweetsJson.detail || tweetsJson.title || `X timeline fetch failed (${tweetsRes.status})`);
  }

  const handleNoAt = accountHandle.replace(/^@/, '');
  const posts: SocialPostItem[] = (tweetsJson.data ?? []).map((t) => ({
    id: t.id,
    author: accountName,
    handle: accountHandle,
    text: t.text,
    publishedAt: t.created_at ?? new Date().toISOString(),
    url: `https://x.com/${handleNoAt}/status/${t.id}`,
    metrics: t.public_metrics
      ? {
          likes: t.public_metrics.like_count,
          reposts: t.public_metrics.retweet_count,
          replies: t.public_metrics.reply_count,
        }
      : undefined,
  }));

  const nowIso = new Date().toISOString();
  cache[cacheKey] = {
    fetchedAt: nowIso,
    accountName,
    accountHandle,
    userId,
    posts,
  };
  writeCache(cache);

  return {
    fetchedAt: nowIso,
    mode: 'api',
    accountName,
    accountHandle,
    posts,
    fromCache: false,
  };
}
