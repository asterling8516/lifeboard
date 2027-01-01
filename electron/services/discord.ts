import { getSecret } from './storage';

export interface DiscordChannelMessage {
  id: string;
  author: string;
  authorUsername: string;
  isBot: boolean;
  content: string;
  timestamp: string;
}

export interface DiscordMessagesResponse {
  fetchedAt: string;
  channelId: string;
  messages: DiscordChannelMessage[];
  missingToken?: boolean;
}

export async function fetchDiscordChannelMessages(params: {
  channelId: string;
  limit?: number;
}): Promise<DiscordMessagesResponse> {
  const token = getSecret('discordBotToken');
  const channelId = params.channelId.trim();
  if (!token) {
    return {
      fetchedAt: new Date().toISOString(),
      channelId,
      messages: [],
      missingToken: true,
    };
  }
  if (!channelId) {
    throw new Error('Enter a Discord Channel ID in widget settings.');
  }

  const limit = Math.max(5, Math.min(30, params.limit ?? 15));
  const res = await fetch(
    `https://discord.com/api/v10/channels/${encodeURIComponent(channelId)}/messages?limit=${limit}`,
    {
      headers: {
        Authorization: `Bot ${token}`,
        'User-Agent': 'Lifeboard (https://github.com/asterling8516/lifeboard, 0.1.1)',
      },
    }
  );

  if (!res.ok) {
    let msg = `Discord API ${res.status}`;
    try {
      const err = (await res.json()) as { message?: string };
      if (err.message) msg = err.message;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  const raw = (await res.json()) as Array<{
    id: string;
    content: string;
    timestamp: string;
    attachments?: Array<{ filename?: string }>;
    embeds?: Array<{ title?: string; description?: string }>;
    author: { username: string; global_name?: string | null; bot?: boolean };
  }>;

  const messages: DiscordChannelMessage[] = raw
    .map((m) => {
      let text = (m.content || '').trim();
      if (!text && m.embeds?.length) {
        const e = m.embeds[0];
        text = [e.title, e.description].filter(Boolean).join(' — ');
      }
      if (!text && m.attachments?.length) {
        text = `[Attachment: ${m.attachments.map((a) => a.filename || 'file').join(', ')}]`;
      }
      return {
        id: m.id,
        author: m.author.global_name || m.author.username,
        authorUsername: m.author.username,
        isBot: Boolean(m.author.bot),
        content: text || '(Message content empty — check Bot Message Content Intent)',
        timestamp: m.timestamp,
      };
    })
    .reverse();

  return {
    fetchedAt: new Date().toISOString(),
    channelId,
    messages,
  };
}

export async function sendDiscordChannelMessage(params: {
  channelId: string;
  content: string;
}): Promise<{ ok: boolean; id?: string }> {
  const token = getSecret('discordBotToken');
  if (!token) throw new Error('Discord Bot Token is not set.');
  const channelId = params.channelId.trim();
  const content = params.content.trim();
  if (!channelId || !content) throw new Error('Channel ID and message are required.');

  const res = await fetch(
    `https://discord.com/api/v10/channels/${encodeURIComponent(channelId)}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bot ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'Lifeboard (https://github.com/asterling8516/lifeboard, 0.1.1)',
      },
      body: JSON.stringify({ content: content.slice(0, 2000) }),
    }
  );
  if (!res.ok) {
    let msg = `Discord send failed (${res.status})`;
    try {
      const err = (await res.json()) as { message?: string };
      if (err.message) msg = err.message;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  const created = (await res.json()) as { id?: string };
  return { ok: true, id: created.id };
}

export async function postDiscordWebhook(params: {
  webhookUrl?: string;
  secretKey?: string;
  username?: string;
  content?: string;
  embed?: {
    title: string;
    description: string;
    color?: number;
    footer?: string;
  };
}): Promise<{ ok: boolean }> {
  const url = (
    params.webhookUrl?.trim() ||
    (params.secretKey ? getSecret(params.secretKey) : '') ||
    getSecret('discordWebhookUrl')
  ).trim();

  if (!url || !/^https:\/\/(?:canary\.|ptb\.)?(?:discord\.com|discordapp\.com)\/api\/webhooks\//i.test(url)) {
    throw new Error('Please enter a valid Discord Webhook URL.');
  }

  const payload: Record<string, unknown> = {};
  if (params.username?.trim()) payload.username = params.username.trim();
  if (params.content?.trim()) payload.content = params.content.trim().slice(0, 2000);
  if (params.embed) {
    payload.embeds = [
      {
        title: params.embed.title,
        description: params.embed.description,
        color: params.embed.color ?? 0x6366f1,
        footer: params.embed.footer ? { text: params.embed.footer } : undefined,
        timestamp: new Date().toISOString(),
      },
    ];
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Discord webhook returned HTTP ${res.status}`);
  }
  return { ok: true };
}
