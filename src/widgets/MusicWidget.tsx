import React, { useState } from 'react';
import { ExternalLink, Music, RefreshCw } from 'lucide-react';
import { bridge, isElectronEnv } from '../services/bridge';
import type { MusicServiceId, MusicWidgetConfig } from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

const MUSIC_SERVICES: Array<{ id: MusicServiceId; label: string; url: string; color: string }> = [
  { id: 'youtube-music', label: 'YouTube Music', url: 'https://music.youtube.com', color: '#ef4444' },
  { id: 'spotify', label: 'Spotify', url: 'https://open.spotify.com', color: '#10b981' },
  { id: 'apple-music', label: 'Apple Music', url: 'https://music.apple.com', color: '#f43f5e' },
  { id: 'soundcloud', label: 'SoundCloud', url: 'https://soundcloud.com', color: '#f97316' },
];

const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

export const MusicWidget: React.FC<WidgetComponentProps<MusicWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  const [reloadNonce, setReloadNonce] = useState(0);

  const selected = MUSIC_SERVICES.find((s) => s.id === config.activeService);
  const activeUrl =
    config.activeService === 'custom'
      ? config.customUrl?.trim() || 'https://music.youtube.com'
      : selected?.url || 'https://music.youtube.com';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%' }}>
      {/* Service Switcher Bar */}
      <div className="field-row" style={{ gap: 6, flexWrap: 'wrap', flexShrink: 0 }}>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {MUSIC_SERVICES.map((svc) => (
            <button
              key={svc.id}
              type="button"
              className={`context-chip${config.activeService === svc.id ? ' enabled' : ''}`}
              onClick={() => onUpdateConfig({ activeService: svc.id })}
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 999,
                  background: svc.color,
                }}
              />
              <span>{svc.label}</span>
            </button>
          ))}
          {config.customUrl?.trim() ? (
            <button
              type="button"
              className={`context-chip${config.activeService === 'custom' ? ' enabled' : ''}`}
              onClick={() => onUpdateConfig({ activeService: 'custom' })}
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
            title="Reload music player"
            aria-label="Reload music player"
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
            partition="persist:lifeboard-music"
            style={{ width: '100%', height: '100%', display: 'flex' }}
            {...({ allowpopups: 'true', useragent: CHROME_UA } as Record<string, unknown>)}
          />
        </div>
      ) : (
        <div
          className="item-card"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 8,
            padding: 20,
            color: 'var(--text-secondary)',
            fontSize: '0.84rem',
          }}
        >
          <Music size={22} style={{ color: 'var(--accent)' }} />
          <span>Embedded Music Hub runs inside the Electron desktop app.</span>
        </div>
      )}
    </div>
  );
};

export const MusicWidgetSettings: React.FC<WidgetSettingsProps<MusicWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <label className="field-label">
        Default Music Service
        <select
          className="select"
          value={config.activeService || 'youtube-music'}
          onChange={(e) =>
            onUpdateConfig({ activeService: e.target.value as MusicServiceId })
          }
        >
          <option value="youtube-music">YouTube Music</option>
          <option value="spotify">Spotify</option>
          <option value="apple-music">Apple Music</option>
          <option value="soundcloud">SoundCloud</option>
          <option value="custom">Custom Web Player URL</option>
        </select>
      </label>

      <label className="field-label">
        Custom Music / Radio / Navidrome / Jellyfin URL (optional)
        <input
          className="input"
          placeholder="e.g. https://music.yourdomain.com"
          value={config.customUrl}
          onChange={(e) => onUpdateConfig({ customUrl: e.target.value })}
        />
      </label>

      <div
        className="item-card"
        style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}
      >
        <strong>Playback tip:</strong> <strong>YouTube Music</strong>, <strong>SoundCloud</strong>,
        and self-hosted players (Navidrome/Jellyfin) stream audio directly inside the widget.{' '}
        <strong>Spotify</strong> and <strong>Apple Music</strong> web players use browser Widevine
        DRM for direct audio, so Spotify works great here as a <em>Spotify Connect</em> remote for
        your desktop/phone app (or click the top-right external button to pop out to Chrome/Edge).
      </div>
    </div>
  );
};
