import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Eye,
  HelpCircle,
  KeyRound,
  Plus,
  RefreshCw,
  Send,
  Settings,
  Trash2,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import { useDashboardContextBus } from '../state/contextBus';
import type { TelegramFeedResponse, TelegramWidgetConfig } from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

function timeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function cleanChannelInput(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\/(?:www\.)?(?:t\.me|telegram\.me)\/(?:s\/)?/i, '')
    .replace(/^@/, '')
    .split('/')[0]
    .split('?')[0]
    .trim();
}

export const TelegramWidget: React.FC<WidgetComponentProps<TelegramWidgetConfig>> = ({
  widget,
  config,
  onOpenSettings,
}) => {
  const [data, setData] = useState<TelegramFeedResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyChatId, setReplyChatId] = useState(config.chatIdFilter || '');
  const [sending, setSending] = useState(false);
  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  useEffect(() => {
    if (config.chatIdFilter) setReplyChatId(config.chatIdFilter);
  }, [config.chatIdFilter]);

  const isConfigured =
    config.mode === 'bot-api' ? true : config.channels.length > 0;

  const loadFeed = useCallback(async () => {
    if (!isConfigured) {
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await bridge.fetchTelegramFeed({
        mode: config.mode,
        channels: config.channels,
        chatIdFilter: config.chatIdFilter,
        maxItems: config.maxItems || 15,
      });
      setData(res);

      const lines = res.posts.slice(0, 10).map(
        (p) =>
          `- [${timeAgo(p.publishedAt)}] ${p.author} (${p.handle || ''}): ${p.text.replace(/\s+/g, ' ').slice(0, 220)}`
      );

      publishSnapshot({
        widgetId: widget.id,
        widgetType: 'telegram',
        title: widget.title,
        updatedAt: new Date(res.fetchedAt).toLocaleTimeString(),
        summary: [
          `Telegram feed (${config.mode === 'bot-api' ? 'Bot API' : config.channels.map((c) => '@' + c).join(', ')}): ${res.posts.length} recent messages`,
          lines.length ? lines.join('\n') : '(No messages loaded)',
        ].join('\n'),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Telegram feed');
    } finally {
      setLoading(false);
    }
  }, [
    isConfigured,
    config.mode,
    config.channels,
    config.chatIdFilter,
    config.maxItems,
    publishSnapshot,
    widget.id,
    widget.title,
  ]);

  useEffect(() => {
    void loadFeed();
    const interval = window.setInterval(
      () => void loadFeed(),
      Math.max(2, config.refreshMinutes || 5) * 60000
    );
    return () => window.clearInterval(interval);
  }, [loadFeed, config.refreshMinutes]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  if (config.mode === 'public-channels' && config.channels.length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Follow any public Telegram channels (like <code>@telegram</code> or <code>@durov</code>)
          with zero API setup, or connect a <strong>Telegram Bot Token</strong> for private channels
          and group feeds.
        </p>
        <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
          <Plus size={14} /> Add Telegram Channels
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      <div className="field-row" style={{ gap: 6 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, minWidth: 0 }}>
          {config.mode === 'bot-api' ? (
            <span className="pill">
              <Send size={11} style={{ color: 'var(--accent)' }} />
              Bot Feed{config.chatIdFilter ? ` · Chat ${config.chatIdFilter}` : ''}
            </span>
          ) : (
            config.channels.slice(0, 4).map((ch) => (
              <span key={ch} className="pill">
                @{ch}
              </span>
            ))
          )}
          {config.mode === 'public-channels' && config.channels.length > 4 ? (
            <span className="pill">+{config.channels.length - 4} more</span>
          ) : null}
        </div>

        <button
          type="button"
          className="btn btn-icon btn-ghost"
          onClick={() => void loadFeed()}
          disabled={loading}
          title="Refresh Telegram feed"
          aria-label="Refresh Telegram feed"
        >
          <RefreshCw size={13} />
        </button>
      </div>

      {data?.missingBotToken ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
          <div className="status-inline error">
            <KeyRound size={13} />
            <span>Telegram Bot Token not set</span>
          </div>
          <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            Add a bot token from <code>@BotFather</code> in settings, or switch to{' '}
            <strong>Public Channels</strong> mode (no token required).
          </p>
          <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
            <Settings size={13} /> Configure Telegram
          </button>
        </div>
      ) : null}

      {error ? (
        <div className="status-inline error">
          <AlertCircle size={14} />
          <span>{error}</span>
        </div>
      ) : null}

      {data && data.errors.length > 0 ? (
        <div className="status-inline error" style={{ fontSize: '0.75rem' }}>
          <AlertCircle size={13} />
          <span>{data.errors[0]}</span>
        </div>
      ) : null}

      {!data && loading ? (
        <div style={{ color: 'var(--text-secondary)', fontSize: '0.84rem' }}>Loading Telegram feed...</div>
      ) : null}

      {data && data.posts.length > 0 ? (
        <div className="item-list" style={{ gap: 8 }}>
          {data.posts.map((post) => (
            <div
              key={post.id}
              className={`item-card${post.url ? ' clickable' : ''}`}
              onClick={() => {
                if (post.url) void bridge.openExternal(post.url);
              }}
              role={post.url ? 'button' : undefined}
              tabIndex={post.url ? 0 : undefined}
              onKeyDown={(e) => {
                if (post.url && (e.key === 'Enter' || e.key === ' ')) {
                  void bridge.openExternal(post.url);
                }
              }}
            >
              <div className="field-row" style={{ marginBottom: 5 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, fontSize: '0.78rem' }}>
                  <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {post.author}
                  </strong>
                  {post.handle ? (
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.73rem' }}>{post.handle}</span>
                  ) : null}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.72rem', color: 'var(--text-muted)', flexShrink: 0 }}>
                  {post.metrics?.views ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <Eye size={11} /> {post.metrics.views}
                    </span>
                  ) : null}
                  <span>{timeAgo(post.publishedAt)}</span>
                  {post.url ? <ExternalLink size={11} /> : null}
                </div>
              </div>

              <div
                style={{
                  fontSize: '0.83rem',
                  lineHeight: 1.45,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  color: 'var(--text-primary)',
                }}
              >
                {post.text}
              </div>
            </div>
          ))}
        </div>
      ) : data && !loading && !data.missingBotToken && data.errors.length === 0 ? (
        <div style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
          {config.mode === 'bot-api'
            ? 'No bot messages received yet. Send a message to your bot or post in a channel where your bot is an admin, then refresh.'
            : 'No recent messages found.'}
        </div>
      ) : null}

      {/* Two-way Send Reply bar in Bot API mode */}
      {config.mode === 'bot-api' && !data?.missingBotToken ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const targetChat = (config.chatIdFilter || replyChatId).trim();
            if (!targetChat || !replyText.trim() || sending) return;
            setSending(true);
            setError(null);
            try {
              await bridge.sendTelegramMessage({ chatId: targetChat, text: replyText.trim() });
              setReplyText('');
              void loadFeed();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Failed to send Telegram message');
            } finally {
              setSending(false);
            }
          }}
          style={{ display: 'flex', gap: 6, flexShrink: 0, marginTop: 'auto' }}
        >
          {!config.chatIdFilter ? (
            <input
              className="input"
              style={{ width: 110, fontSize: '0.78rem', padding: '5px 8px' }}
              placeholder="Chat ID"
              value={replyChatId}
              onChange={(e) => setReplyChatId(e.target.value)}
            />
          ) : null}
          <input
            className="input"
            style={{ fontSize: '0.82rem', padding: '5px 9px' }}
            placeholder="Send message via bot..."
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            disabled={sending}
          />
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            disabled={sending || !replyText.trim() || !(config.chatIdFilter || replyChatId).trim()}
            aria-label="Send Telegram message"
          >
            <Send size={13} />
          </button>
        </form>
      ) : null}
    </div>
  );
};

export const TelegramWidgetSettings: React.FC<WidgetSettingsProps<TelegramWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  const [channelDraft, setChannelDraft] = useState('');
  const [tokenDraft, setTokenDraft] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [notice, setNotice] = useState('');
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    bridge
      .getSecretsStatus()
      .then((s) => setHasToken(Boolean(s.telegramBotToken)))
      .catch(() => {});
  }, []);

  const addChannel = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = channelDraft
      .split(/[\n,;\s]+/)
      .map(cleanChannelInput)
      .filter(Boolean);
    if (cleaned.length === 0) return;
    onUpdateConfig({
      channels: Array.from(new Set([...config.channels, ...cleaned])),
    });
    setChannelDraft('');
  };

  const saveToken = async () => {
    const res = await bridge.setSecret('telegramBotToken', tokenDraft);
    const status = await bridge.getSecretsStatus();
    setHasToken(Boolean(status.telegramBotToken));
    setNotice(
      tokenDraft.trim()
        ? `Telegram Bot Token saved${res.encrypted ? ' (OS-encrypted)' : ''}.`
        : 'Telegram Bot Token cleared.'
    );
    setTokenDraft('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {notice ? (
        <div className="status-inline ok">
          <CheckCircle2 size={14} />
          <span>{notice}</span>
        </div>
      ) : null}

      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="field-row">
          <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>Telegram Source Mode</div>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => setShowHelp((v) => !v)}
          >
            <HelpCircle size={13} /> Setup Guide
          </button>
        </div>

        <div className="seg-tabs" style={{ alignSelf: 'flex-start' }}>
          <button
            type="button"
            className={`seg-tab${config.mode === 'public-channels' ? ' active' : ''}`}
            onClick={() => onUpdateConfig({ mode: 'public-channels' })}
          >
            Public Channels (No Token Needed)
          </button>
          <button
            type="button"
            className={`seg-tab${config.mode === 'bot-api' ? ' active' : ''}`}
            onClick={() => onUpdateConfig({ mode: 'bot-api' })}
          >
            Private Bot Feed (@BotFather)
          </button>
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
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              <li>
                <strong>Public Channels:</strong> Add any public Telegram channel handle (e.g.{' '}
                <code>@telegram</code>, <code>@durov</code>, or <code>https://t.me/s/channel</code>
                ). Messages from multiple channels merge into one chronological feed.
              </li>
              <li>
                <strong>Private Bot Feed:</strong> Create a bot via <code>@BotFather</code>, save
                the token below, and add the bot to your private channel/group (or forward messages
                to it). Lifeboard saves incoming updates locally so they stay visible across
                restarts.
              </li>
            </ul>
          </div>
        ) : null}

        {config.mode === 'public-channels' ? (
          <>
            <form onSubmit={addChannel} style={{ display: 'flex', gap: 8 }}>
              <input
                className="input"
                placeholder="@channelname or https://t.me/channelname"
                value={channelDraft}
                onChange={(e) => setChannelDraft(e.target.value)}
              />
              <button type="submit" className="btn btn-primary">
                <Plus size={14} /> Add
              </button>
            </form>

            <div className="item-list" style={{ maxHeight: 180, overflowY: 'auto' }}>
              {config.channels.map((ch) => (
                <div key={ch} className="field-row" style={{ padding: '4px 6px' }}>
                  <code style={{ fontSize: '0.84rem' }}>@{ch}</code>
                  <button
                    type="button"
                    className="btn btn-icon btn-ghost"
                    style={{ color: 'var(--danger)' }}
                    onClick={() =>
                      onUpdateConfig({
                        channels: config.channels.filter((item) => item !== ch),
                      })
                    }
                    aria-label={`Remove @${ch}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="field-row">
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                  Telegram Bot Token
                </span>
                <span className="pill">{hasToken ? 'Token Saved' : 'Not set'}</span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="password"
                  className="input"
                  placeholder={hasToken ? 'Enter new token to replace or leave blank & click Clear' : '123456789:ABCdef...'}
                  value={tokenDraft}
                  onChange={(e) => setTokenDraft(e.target.value)}
                />
                <button type="button" className="btn btn-primary" onClick={() => void saveToken()}>
                  {tokenDraft.trim() ? 'Save' : 'Clear'}
                </button>
              </div>
            </div>

            <label className="field-label">
              Optional Chat ID Filter (leave empty to show all chats your bot receives)
              <input
                className="input"
                placeholder="e.g. -1001234567890"
                value={config.chatIdFilter}
                onChange={(e) => onUpdateConfig({ chatIdFilter: e.target.value })}
              />
            </label>
          </>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <label className="field-label">
          Max Messages Shown
          <input
            type="number"
            min={5}
            max={30}
            className="input"
            value={config.maxItems || 15}
            onChange={(e) => onUpdateConfig({ maxItems: Number(e.target.value) || 15 })}
          />
        </label>

        <label className="field-label">
          Refresh Interval (minutes)
          <input
            type="number"
            min={2}
            max={60}
            className="input"
            value={config.refreshMinutes || 5}
            onChange={(e) => onUpdateConfig({ refreshMinutes: Number(e.target.value) || 5 })}
          />
        </label>
      </div>
    </div>
  );
};
