import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  MessageSquare,
  RefreshCw,
  Send,
  Settings,
} from 'lucide-react';
import { bridge, isElectronEnv } from '../services/bridge';
import { useDashboardContextBus } from '../state/contextBus';
import type {
  DiscordMessagesResponse,
  SocialAppPresetId,
  SocialsWidgetConfig,
} from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

const SOCIAL_PRESETS: Array<{ id: SocialAppPresetId; label: string; url: string }> = [
  { id: 'discord-web', label: 'Discord', url: 'https://discord.com/app' },
  { id: 'whatsapp', label: 'WhatsApp', url: 'https://web.whatsapp.com' },
  { id: 'telegram-web', label: 'Telegram', url: 'https://web.telegram.org/a/' },
  { id: 'messenger', label: 'Messenger', url: 'https://www.messenger.com' },
  { id: 'slack', label: 'Slack', url: 'https://app.slack.com/client' },
  { id: 'bluesky', label: 'Bluesky', url: 'https://bsky.app' },
];

const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

function timeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export const SocialsWidget: React.FC<WidgetComponentProps<SocialsWidgetConfig>> = ({
  widget,
  config,
  onUpdateConfig,
  onOpenSettings,
}) => {
  const [discordData, setDiscordData] = useState<DiscordMessagesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [okNotice, setOkNotice] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  const loadDiscordBot = useCallback(async () => {
    if (config.mode !== 'discord-bot' || !config.discordChannelId?.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await bridge.fetchDiscordMessages({
        channelId: config.discordChannelId,
        limit: 18,
      });
      setDiscordData(res);

      const lines = res.messages.slice(-8).map(
        (m) => `- ${m.author} (${timeAgo(m.timestamp)}): ${m.content.slice(0, 180)}`
      );
      publishSnapshot({
        widgetId: widget.id,
        widgetType: 'socials',
        title: widget.title,
        updatedAt: new Date(res.fetchedAt).toLocaleTimeString(),
        summary: [
          `Discord Channel #${config.discordChannelName || config.discordChannelId}:`,
          lines.length ? lines.join('\n') : '(No recent messages)',
        ].join('\n'),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Discord fetch failed');
    } finally {
      setLoading(false);
    }
  }, [config.mode, config.discordChannelId, config.discordChannelName, publishSnapshot, widget.id, widget.title]);

  useEffect(() => {
    if (config.mode !== 'discord-bot') return;
    void loadDiscordBot();
    const timer = window.setInterval(
      () => void loadDiscordBot(),
      Math.max(10, config.refreshSeconds || 20) * 1000
    );
    return () => window.clearInterval(timer);
  }, [config.mode, config.refreshSeconds, loadDiscordBot]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [discordData?.messages.length]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  // Mode 1: Embedded Live Social Apps (full ToS-safe send & receive via persistent webview)
  if (config.mode === 'embedded') {
    const preset = SOCIAL_PRESETS.find((p) => p.id === config.activeApp);
    const activeUrl =
      config.activeApp === 'custom'
        ? config.customUrl?.trim() || 'https://discord.com/app'
        : preset?.url || 'https://discord.com/app';

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%' }}>
        <div className="field-row" style={{ gap: 6, flexWrap: 'wrap', flexShrink: 0 }}>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {SOCIAL_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`context-chip${config.activeApp === p.id ? ' enabled' : ''}`}
                onClick={() => onUpdateConfig({ activeApp: p.id })}
              >
                {p.label}
              </button>
            ))}
            {config.customUrl?.trim() ? (
              <button
                type="button"
                className={`context-chip${config.activeApp === 'custom' ? ' enabled' : ''}`}
                onClick={() => onUpdateConfig({ activeApp: 'custom' })}
              >
                Custom
              </button>
            ) : null}
          </div>

          <div style={{ display: 'flex', gap: 3, flexShrink: 0 }}>
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              style={{ width: 24, height: 24 }}
              onClick={() => setReloadNonce((n) => n + 1)}
              title="Reload view"
              aria-label="Reload social app"
            >
              <RefreshCw size={12} />
            </button>
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              style={{ width: 24, height: 24 }}
              onClick={() => void bridge.openExternal(activeUrl)}
              title="Open in default browser"
              aria-label="Open in browser"
            >
              <ExternalLink size={12} />
            </button>
          </div>
        </div>

        {isElectronEnv ? (
          <div
            style={{
              flex: 1,
              minHeight: 220,
              borderRadius: 12,
              overflow: 'hidden',
              border: '1px solid var(--border-subtle)',
              background: '#0b0f19',
            }}
          >
            <webview
              key={`${activeUrl}-${reloadNonce}`}
              src={activeUrl}
              partition="persist:lifeboard-socials"
              style={{ width: '100%', height: '100%', display: 'flex' }}
              {...({ allowpopups: 'true', useragent: CHROME_UA } as Record<string, unknown>)}
            />
          </div>
        ) : (
          <div className="item-card" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            Embedded live social apps run inside the Electron desktop app.
          </div>
        )}
      </div>
    );
  }

  // Mode 2: Native Discord Bot (Send & Receive messages in a server channel)
  if (config.mode === 'discord-bot') {
    const sendBotMsg = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!draft.trim() || sending) return;
      setSending(true);
      setError(null);
      try {
        await bridge.sendDiscordMessage({
          channelId: config.discordChannelId,
          content: draft,
        });
        setDraft('');
        await loadDiscordBot();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to send Discord message');
      } finally {
        setSending(false);
      }
    };

    if (!config.discordChannelId?.trim()) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
          <p style={{ margin: 0, fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
            Enter your Discord Bot Token and Channel ID in widget settings to natively read and send
            messages in that channel.
          </p>
          <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
            <Settings size={13} /> Configure Discord Bot
          </button>
        </div>
      );
    }

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%' }}>
        <div className="field-row" style={{ flexShrink: 0 }}>
          <span className="pill">
            <MessageSquare size={11} style={{ color: 'var(--accent)' }} />#
            {config.discordChannelName || config.discordChannelId}
          </span>
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            style={{ width: 24, height: 24 }}
            onClick={() => void loadDiscordBot()}
            disabled={loading}
            title="Refresh Discord messages"
          >
            <RefreshCw size={12} />
          </button>
        </div>

        {discordData?.missingToken ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
            <div className="status-inline error">
              <KeyRound size={13} />
              <span>Discord Bot Token missing</span>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
              Set Discord Bot Token
            </button>
          </div>
        ) : null}

        {error ? (
          <div className="status-inline error" style={{ fontSize: '0.75rem' }}>
            <AlertCircle size={13} />
            <span>{error}</span>
          </div>
        ) : null}

        <div
          ref={listRef}
          className="item-list"
          style={{ gap: 6, flex: 1, minHeight: 0, overflowY: 'auto' }}
        >
          {(discordData?.messages ?? []).map((msg) => (
            <div key={msg.id} className="item-card" style={{ padding: '7px 10px' }}>
              <div className="field-row" style={{ fontSize: '0.74rem', marginBottom: 3 }}>
                <strong style={{ color: msg.isBot ? 'var(--accent-strong)' : 'var(--text-primary)' }}>
                  {msg.author}
                  {msg.isBot ? ' [BOT]' : ''}
                </strong>
                <span style={{ color: 'var(--text-muted)' }}>{timeAgo(msg.timestamp)}</span>
              </div>
              <div style={{ fontSize: '0.82rem', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                {msg.content}
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={sendBotMsg} style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
          <input
            className="input"
            style={{ fontSize: '0.82rem', padding: '6px 10px' }}
            placeholder={`Message #${config.discordChannelName || 'channel'}...`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            disabled={sending}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={sending || !draft.trim()}>
            <Send size={13} />
          </button>
        </form>
      </div>
    );
  }

  // Mode 3: Discord Webhook Quick-Post
  const sendWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || sending) return;
    setSending(true);
    setError(null);
    setOkNotice('');
    try {
      await bridge.postDiscordWebhook({
        secretKey: 'discordWebhookUrl',
        username: config.webhookUsername || 'Lifeboard',
        content: draft,
      });
      setDraft('');
      setOkNotice('Sent to Discord channel!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Webhook post failed');
    } finally {
      setSending(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
        Quick-post a message to your configured Discord Webhook channel.
      </div>
      {okNotice ? (
        <div className="status-inline ok">
          <CheckCircle2 size={13} />
          <span>{okNotice}</span>
        </div>
      ) : null}
      {error ? (
        <div className="status-inline error">
          <AlertCircle size={13} />
          <span>{error}</span>
        </div>
      ) : null}
      <form onSubmit={sendWebhook} style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
        <textarea
          className="textarea"
          style={{ flex: 1, minHeight: 80 }}
          placeholder="Write a message to post to Discord..."
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          style={{ alignSelf: 'flex-end' }}
          disabled={sending || !draft.trim()}
        >
          <Send size={13} /> {sending ? 'Sending...' : 'Post to Discord'}
        </button>
      </form>
    </div>
  );
};

export const SocialsWidgetSettings: React.FC<WidgetSettingsProps<SocialsWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  const [botDraft, setBotDraft] = useState('');
  const [webhookDraft, setWebhookDraft] = useState('');
  const [status, setStatus] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState('');

  useEffect(() => {
    bridge.getSecretsStatus().then(setStatus).catch(() => {});
  }, []);

  const saveSecret = async (key: string, val: string, label: string) => {
    const res = await bridge.setSecret(key, val);
    setStatus(await bridge.getSecretsStatus());
    setNotice(val.trim() ? `${label} saved${res.encrypted ? ' (OS-encrypted)' : ''}.` : `${label} cleared.`);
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
        <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>Socials Widget Mode</div>
        <div className="seg-tabs" style={{ flexWrap: 'wrap', alignSelf: 'flex-start' }}>
          <button
            type="button"
            className={`seg-tab${config.mode === 'embedded' ? ' active' : ''}`}
            onClick={() => onUpdateConfig({ mode: 'embedded' })}
          >
            Embedded Live Apps (Full DMs)
          </button>
          <button
            type="button"
            className={`seg-tab${config.mode === 'discord-bot' ? ' active' : ''}`}
            onClick={() => onUpdateConfig({ mode: 'discord-bot' })}
          >
            Discord Bot Channel (Send &amp; Receive)
          </button>
          <button
            type="button"
            className={`seg-tab${config.mode === 'discord-webhook' ? ' active' : ''}`}
            onClick={() => onUpdateConfig({ mode: 'discord-webhook' })}
          >
            Discord Webhook Quick-Post
          </button>
        </div>

        {config.mode === 'embedded' ? (
          <>
            <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Sign into Discord, WhatsApp, Telegram Web, Messenger, Slack, or Bluesky normally in an
              isolated session—100% ToS-safe with full send/receive messaging that stays logged in
              across restarts.
            </p>
            <label className="field-label">
              Custom Social / Chat URL (optional)
              <input
                className="input"
                placeholder="https://app.element.io or https://mastodon.social"
                value={config.customUrl}
                onChange={(e) => onUpdateConfig({ customUrl: e.target.value })}
              />
            </label>
          </>
        ) : null}

        {config.mode === 'discord-bot' ? (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="field-row">
                <span style={{ fontSize: '0.82rem', fontWeight: 550 }}>
                  Discord Bot Token (enable Message Content Intent in Discord Developer Portal)
                </span>
                <span className="pill">{status.discordBotToken ? 'Saved' : 'Not set'}</span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="password"
                  className="input"
                  placeholder="Bot token..."
                  value={botDraft}
                  onChange={(e) => setBotDraft(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    void saveSecret('discordBotToken', botDraft, 'Discord Bot Token');
                    setBotDraft('');
                  }}
                >
                  {botDraft.trim() ? 'Save' : 'Clear'}
                </button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label className="field-label">
                Discord Channel ID
                <input
                  className="input"
                  placeholder="Right-click channel -> Copy Channel ID"
                  value={config.discordChannelId}
                  onChange={(e) => onUpdateConfig({ discordChannelId: e.target.value })}
                />
              </label>
              <label className="field-label">
                Channel Display Name
                <input
                  className="input"
                  placeholder="e.g. general"
                  value={config.discordChannelName}
                  onChange={(e) => onUpdateConfig({ discordChannelName: e.target.value })}
                />
              </label>
            </div>
          </>
        ) : null}

        {config.mode === 'discord-webhook' ? (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="field-row">
                <span style={{ fontSize: '0.82rem', fontWeight: 550 }}>Discord Webhook URL</span>
                <span className="pill">{status.discordWebhookUrl ? 'Saved' : 'Not set'}</span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="password"
                  className="input"
                  placeholder="https://discord.com/api/webhooks/..."
                  value={webhookDraft}
                  onChange={(e) => setWebhookDraft(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    void saveSecret('discordWebhookUrl', webhookDraft, 'Discord Webhook URL');
                    setWebhookDraft('');
                  }}
                >
                  {webhookDraft.trim() ? 'Save' : 'Clear'}
                </button>
              </div>
            </div>
            <label className="field-label">
              Display Username
              <input
                className="input"
                placeholder="Lifeboard"
                value={config.webhookUsername}
                onChange={(e) => onUpdateConfig({ webhookUsername: e.target.value })}
              />
            </label>
          </>
        ) : null}
      </div>
    </div>
  );
};
