import { app } from 'electron';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getSecret } from './storage';
import type { SocialPostItem } from './twitter';

export interface TelegramFeedResponse {
  fetchedAt: string;
  mode: 'public-channels' | 'bot-api';
  posts: SocialPostItem[];
  missingBotToken?: boolean;
  errors: string[];
}

interface StoredBotHistory {
  lastUpdateId: number;
  posts: Array<SocialPostItem & { chatId: string }>;
}

function getBotHistoryPath(): string {
  const dir = app.getPath('userData');
  mkdirSync(dir, { recursive: true });
  return join(dir, 'lifeboard-telegram-updates.json');
}

function readBotHistory(): StoredBotHistory {
  const filePath = getBotHistoryPath();
  if (!existsSync(filePath)) return { lastUpdateId: 0, posts: [] };
  try {
    return JSON.parse(readFileSync(filePath, 'utf-8')) as StoredBotHistory;
  } catch {
    return { lastUpdateId: 0, posts: [] };
  }
}

function writeBotHistory(history: StoredBotHistory): void {
  try {
    writeFileSync(getBotHistoryPath(), JSON.stringify(history, null, 2), 'utf-8');
  } catch {
    // ignore
  }
}

function normalizeChannelSlug(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\/(?:www\.)?(?:t\.me|telegram\.me)\/(?:s\/)?/i, '')
    .replace(/^@/, '')
    .split('/')[0]
    .split('?')[0]
    .trim();
}

function decodeHtml(input: string): string {
  return input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#039;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function fetchPublicChannel(slug: string): Promise<SocialPostItem[]> {
  const url = `https://t.me/s/${encodeURIComponent(slug)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml',
    },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const html = await res.text();

  const titleMatch =
    /<div class="tgme_channel_info_header_title"[^>]*>([\s\S]*?)<\/div>/i.exec(html) ||
    /<meta property="og:title" content="([^"]+)"/i.exec(html);
  const channelTitle = titleMatch ? decodeHtml(titleMatch[1]) : `@${slug}`;

  // Split by message blocks
  const parts = html.split('<div class="tgme_widget_message_wrap');
  const posts: SocialPostItem[] = [];

  for (let i = 1; i < parts.length; i++) {
    const chunk = parts[i];
    const postIdMatch = /data-post="([^"]+)"/i.exec(chunk);
    const dataPost = postIdMatch ? postIdMatch[1] : `${slug}/${i}`;

    const textMatch =
      /<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(chunk);
    const captionFallback = !textMatch && /tgme_widget_message_photo_wrap|tgme_widget_message_video/i.test(chunk)
      ? '[Media post — click to open in Telegram]'
      : '';
    const text = textMatch ? decodeHtml(textMatch[1]) : captionFallback;
    if (!text) continue;

    const timeMatch = /<time[^>]+datetime="([^"]+)"/i.exec(chunk);
    const publishedAt = timeMatch ? timeMatch[1] : new Date().toISOString();

    const viewsMatch = /<span class="tgme_widget_message_views">([^<]+)<\/span>/i.exec(chunk);
    const views = viewsMatch ? viewsMatch[1].trim() : undefined;

    posts.push({
      id: `tg:${dataPost}`,
      author: channelTitle,
      handle: `@${slug}`,
      text,
      publishedAt,
      url: `https://t.me/${dataPost}`,
      metrics: views ? { views } : undefined,
    });
  }

  return posts;
}

interface TelegramApiMessage {
  message_id: number;
  date: number;
  text?: string;
  caption?: string;
  chat?: {
    id: number;
    title?: string;
    username?: string;
    first_name?: string;
    last_name?: string;
  };
  from?: {
    username?: string;
    first_name?: string;
    last_name?: string;
  };
}

interface TelegramUpdate {
  update_id: number;
  message?: TelegramApiMessage;
  channel_post?: TelegramApiMessage;
  edited_message?: TelegramApiMessage;
  edited_channel_post?: TelegramApiMessage;
}

async function fetchBotUpdates(
  chatIdFilter: string | undefined,
  maxItems: number
): Promise<TelegramFeedResponse> {
  const token = getSecret('telegramBotToken');
  if (!token) {
    return {
      fetchedAt: new Date().toISOString(),
      mode: 'bot-api',
      posts: [],
      missingBotToken: true,
      errors: [],
    };
  }

  const history = readBotHistory();
  const offsetParam = history.lastUpdateId > 0 ? `&offset=${history.lastUpdateId + 1}` : '';
  const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/getUpdates?limit=50${offsetParam}`;

  const res = await fetch(url);
  const json = (await res.json()) as {
    ok: boolean;
    description?: string;
    result?: TelegramUpdate[];
  };

  if (!res.ok || !json.ok) {
    throw new Error(json.description || `Telegram Bot API error (${res.status})`);
  }

  let lastUpdateId = history.lastUpdateId;
  const existingIds = new Set(history.posts.map((p) => p.id));
  const merged = [...history.posts];

  for (const upd of json.result ?? []) {
    if (upd.update_id > lastUpdateId) lastUpdateId = upd.update_id;
    const msg = upd.channel_post || upd.message || upd.edited_channel_post || upd.edited_message;
    if (!msg) continue;

    const text = (msg.text || msg.caption || '').trim();
    if (!text) continue;

    const chatId = String(msg.chat?.id ?? '');
    const postId = `bot:${chatId}:${msg.message_id}`;
    if (existingIds.has(postId)) continue;
    existingIds.add(postId);

    const chatName =
      msg.chat?.title ||
      [msg.chat?.first_name, msg.chat?.last_name].filter(Boolean).join(' ') ||
      msg.chat?.username ||
      `Chat ${chatId}`;

    const sender = msg.from
      ? msg.from.username
        ? `@${msg.from.username}`
        : [msg.from.first_name, msg.from.last_name].filter(Boolean).join(' ')
      : msg.chat?.username
        ? `@${msg.chat.username}`
        : `ID ${chatId}`;

    const directUrl = msg.chat?.username
      ? `https://t.me/${msg.chat.username}/${msg.message_id}`
      : undefined;

    merged.push({
      id: postId,
      chatId,
      author: chatName,
      handle: sender,
      text,
      publishedAt: new Date(msg.date * 1000).toISOString(),
      url: directUrl,
    });
  }

  merged.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  const trimmed = merged.slice(0, 80);
  writeBotHistory({ lastUpdateId, posts: trimmed });

  const filter = (chatIdFilter ?? '').trim();
  const visible = filter
    ? trimmed.filter((p) => p.chatId === filter)
    : trimmed;

  return {
    fetchedAt: new Date().toISOString(),
    mode: 'bot-api',
    posts: visible.slice(0, maxItems),
    errors: [],
  };
}

export async function fetchTelegramFeed(params: {
  mode: 'public-channels' | 'bot-api';
  channels?: string[];
  chatIdFilter?: string;
  maxItems?: number;
}): Promise<TelegramFeedResponse> {
  const maxItems = Math.max(5, Math.min(30, params.maxItems ?? 15));

  if (params.mode === 'bot-api') {
    return fetchBotUpdates(params.chatIdFilter, maxItems);
  }

  const slugs = Array.from(
    new Set((params.channels ?? []).map(normalizeChannelSlug).filter(Boolean))
  ).slice(0, 8);

  if (slugs.length === 0) {
    return {
      fetchedAt: new Date().toISOString(),
      mode: 'public-channels',
      posts: [],
      errors: [],
    };
  }

  const allPosts: SocialPostItem[] = [];
  const errors: string[] = [];

  await Promise.all(
    slugs.map(async (slug) => {
      try {
        const items = await fetchPublicChannel(slug);
        if (items.length === 0) {
          errors.push(`@${slug}: No public preview posts found (make sure it is a public channel).`);
        } else {
          allPosts.push(...items);
        }
      } catch (err) {
        errors.push(`@${slug}: ${err instanceof Error ? err.message : String(err)}`);
      }
    })
  );

  allPosts.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  return {
    fetchedAt: new Date().toISOString(),
    mode: 'public-channels',
    posts: allPosts.slice(0, maxItems),
    errors,
  };
}

export async function sendTelegramBotMessage(params: {
  chatId: string;
  text: string;
}): Promise<{ ok: boolean }> {
  const token = getSecret('telegramBotToken');
  if (!token) throw new Error('Telegram Bot Token is missing.');
  const chatId = params.chatId.trim();
  const text = params.text.trim();
  if (!chatId || !text) throw new Error('Chat ID and message text are required.');

  const res = await fetch(
    `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
    }
  );
  const json = (await res.json()) as { ok: boolean; description?: string };
  if (!res.ok || !json.ok) {
    throw new Error(json.description || `Telegram send failed (${res.status})`);
  }
  return { ok: true };
}
