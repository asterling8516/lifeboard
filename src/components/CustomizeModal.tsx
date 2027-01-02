import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDownCircle,
  Bot,
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  Download,
  ExternalLink,
  FolderOpen,
  Image,
  KeyRound,
  Lock,
  Monitor,
  Palette,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Sliders,
  Upload,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import { THEME_PRESETS } from '../state/defaults';
import type {
  AiGlobalSettings,
  AiModelOption,
  AiProvider,
  AmbientSceneType,
  AppConfig,
  BackgroundStyle,
  DisplayInfo,
  DockEdge,
  FontFamilyPreset,
  GlassIntensity,
  SyncProviderType,
  SyncSettingsConfig,
  SyncStatusResult,
  ThemeConfig,
  TopBarMode,
  UiStylePreset,
  UpdaterState,
  WindowSettingsConfig,
} from '../types/dashboard';
import { ModalDialog } from './ModalDialog';

interface CustomizeModalProps {
  open: boolean;
  onClose: () => void;
  config: AppConfig;
  updater: UpdaterState;
  syncBusy: boolean;
  lastSyncResult: SyncStatusResult | null;
  onCheckForUpdates: () => void;
  onDownloadUpdate: () => void;
  onInstallUpdate: () => void;
  onUpdateTheme: (partial: Partial<ThemeConfig>) => void;
  onUpdateAi: (partial: Partial<AiGlobalSettings>) => void;
  onUpdateWindow: (partial: Partial<WindowSettingsConfig>) => void;
  onUpdateSync: (partial: Partial<SyncSettingsConfig>) => void;
  onRunSync: (action: 'smart' | 'push' | 'pull') => void;
  onImportConfig: (imported: AppConfig) => void;
  onResetDefaults: () => void;
}

const ACCENT_SWATCHES = [
  '#6366f1',
  '#38bdf8',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#a855f7',
  '#ef4444',
  '#14b8a6',
];

export const CustomizeModal: React.FC<CustomizeModalProps> = ({
  open,
  onClose,
  config,
  updater,
  syncBusy,
  lastSyncResult,
  onCheckForUpdates,
  onDownloadUpdate,
  onInstallUpdate,
  onUpdateTheme,
  onUpdateAi,
  onUpdateWindow,
  onUpdateSync,
  onRunSync,
  onImportConfig,
  onResetDefaults,
}) => {
  const [tab, setTab] = useState<'appearance' | 'layout' | 'ai' | 'sync' | 'backup'>('appearance');
  const [secretStatus, setSecretStatus] = useState<Record<string, boolean>>({});
  const [secretDrafts, setSecretDrafts] = useState<Record<string, string>>({});
  const [secretNotice, setSecretNotice] = useState<string>('');
  const [providerModels, setProviderModels] = useState<AiModelOption[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState('');
  const [customModelMode, setCustomModelMode] = useState(false);
  const [displays, setDisplays] = useState<DisplayInfo[]>([]);
  const [backupNotice, setBackupNotice] = useState('');

  const { theme, ai, window: win, sync } = config;

  const refreshDisplays = () => {
    bridge.listDisplays().then(setDisplays).catch(() => {});
  };

  const handleFetchProviderModels = async (providerOverride?: AiProvider) => {
    const targetProvider = providerOverride ?? ai.provider;
    setModelsLoading(true);
    setModelsError('');
    try {
      const baseUrl =
        targetProvider === 'openai'
          ? ai.openaiBaseUrl
          : targetProvider === 'ollama'
            ? ai.ollamaBaseUrl
            : undefined;
      const list = await bridge.listAiModels({ provider: targetProvider, baseUrl });
      setProviderModels(list);
      setCustomModelMode(false);
      if (list.length > 0 && !list.some((m) => m.id === ai.models[targetProvider])) {
        onUpdateAi({ models: { ...ai.models, [targetProvider]: list[0].id } });
      }
    } catch (err) {
      setProviderModels([]);
      setModelsError(err instanceof Error ? err.message : 'Could not fetch models');
    } finally {
      setModelsLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    bridge.getSecretsStatus().then(setSecretStatus).catch(() => {});
    refreshDisplays();
  }, [open]);

  // Automatically ping active AI provider for live models when opening AI tab or switching provider
  useEffect(() => {
    if (!open || tab !== 'ai') return;
    void handleFetchProviderModels(ai.provider);
  }, [open, tab, ai.provider]);

  const saveSecretKey = async (key: string, label: string) => {
    const val = secretDrafts[key] ?? '';
    const res = await bridge.setSecret(key, val);
    const updated = await bridge.getSecretsStatus();
    setSecretStatus(updated);
    setSecretDrafts((prev) => ({ ...prev, [key]: '' }));
    setSecretNotice(
      val.trim()
        ? `${label} saved${res.encrypted ? ' (OS-encrypted)' : ''}.`
        : `${label} cleared.`
    );
    // Immediately refresh available AI models after saving an AI key
    if (
      val.trim() &&
      ((key === 'geminiApiKey' && ai.provider === 'gemini') ||
        (key === 'openaiApiKey' && ai.provider === 'openai') ||
        (key === 'anthropicApiKey' && ai.provider === 'anthropic'))
    ) {
      void handleFetchProviderModels(ai.provider);
    }
  };

  const handlePickWallpaper = async () => {
    const dataUrl = await bridge.pickImageFile();
    if (dataUrl) {
      onUpdateTheme({ backgroundStyle: 'image', backgroundImage: dataUrl });
    }
  };

  const handleExport = async () => {
    const res = await bridge.exportConfig(config);
    if (res.ok) {
      setBackupNotice(`Exported dashboard layout & settings${res.filePath ? ` to ${res.filePath}` : ''}.`);
    }
  };

  const handleImport = async () => {
    const res = await bridge.importConfig();
    if (res.ok && res.config) {
      onImportConfig(res.config);
      setBackupNotice('Imported dashboard configuration successfully!');
    } else if (res.error) {
      setBackupNotice(`Import failed: ${res.error}`);
    }
  };

  const customColors = theme.customColors;

  const updateCustomColor = (
    field: keyof ThemeConfig['customColors'],
    value: string | boolean
  ) => {
    onUpdateTheme({
      presetId: 'custom',
      customColors: {
        ...customColors,
        enabled: true,
        [field]: value,
      },
    });
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      wide
      title={
        <>
          <Palette size={18} style={{ color: 'var(--accent)' }} />
          <span>Customize Lifeboard</span>
        </>
      }
      footer={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Done
        </button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="seg-tabs" role="tablist" aria-label="Customization sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'appearance'}
            className={`seg-tab${tab === 'appearance' ? ' active' : ''}`}
            onClick={() => setTab('appearance')}
          >
            <Palette size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
            Themes & Visuals
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'layout'}
            className={`seg-tab${tab === 'layout' ? ' active' : ''}`}
            onClick={() => setTab('layout')}
          >
            <Sliders size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
            Dock, Window & Grid
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'ai'}
            className={`seg-tab${tab === 'ai' ? ' active' : ''}`}
            onClick={() => setTab('ai')}
          >
            <Bot size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
            AI & API Keys
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'sync'}
            className={`seg-tab${tab === 'sync' ? ' active' : ''}`}
            onClick={() => setTab('sync')}
          >
            <Cloud size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
            Cloud Sync
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'backup'}
            className={`seg-tab${tab === 'backup' ? ' active' : ''}`}
            onClick={() => setTab('backup')}
          >
            <Download size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
            Updates &amp; Backup
          </button>
        </div>

        {tab === 'appearance' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* Personal Profile Name */}
            <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>Your Name</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                Used in the dashboard title, Date &amp; Time greetings (&ldquo;Good morning, …&rdquo;), and when Lifeboard AI talks with you.
              </div>
              <input
                className="input"
                placeholder="Enter your name (e.g. Alex)"
                value={theme.userName}
                onChange={(e) => onUpdateTheme({ userName: e.target.value })}
              />
            </div>

            <div>
              <div style={{ fontSize: '0.84rem', fontWeight: 600, marginBottom: 8 }}>
                Theme Presets
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))',
                  gap: 10,
                }}
              >
                {THEME_PRESETS.map((preset) => {
                  const active = theme.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className="item-card clickable"
                      onClick={() =>
                        onUpdateTheme({
                          presetId: preset.id,
                          ...preset.values,
                          uiStyle: 'glass',
                          fontFamily: 'system',
                          ambientScene: { type: 'none' },
                          customCss: '',
                          customColors: {
                            ...customColors,
                            enabled: false,
                            background: preset.swatch[0],
                            accentSecondary: preset.swatch[2],
                          },
                        })
                      }
                      style={{
                        textAlign: 'left',
                        borderColor: active ? 'var(--accent)' : undefined,
                        background: active ? 'var(--accent-soft)' : undefined,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                        {preset.swatch.map((color, idx) => (
                          <span
                            key={idx}
                            style={{
                              width: 14,
                              height: 14,
                              borderRadius: 999,
                              background: color,
                              border: '1px solid rgba(255,255,255,0.25)',
                            }}
                          />
                        ))}
                      </div>
                      <div style={{ fontWeight: 600, fontSize: '0.86rem', color: 'var(--text-primary)' }}>
                        {preset.name}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                        {preset.description}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <label className="field-label">
                Color Mode
                <select
                  className="select"
                  value={theme.colorMode}
                  onChange={(e) =>
                    onUpdateTheme({ colorMode: e.target.value as ThemeConfig['colorMode'] })
                  }
                >
                  <option value="dark">Dark</option>
                  <option value="light">Light</option>
                  <option value="system">Follow OS Preference</option>
                </select>
              </label>

              <div className="field-label">
                Accent Color
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {ACCENT_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Set accent color ${c}`}
                      onClick={() => onUpdateTheme({ accentColor: c, presetId: 'custom' })}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 999,
                        border:
                          theme.accentColor.toLowerCase() === c
                            ? '2px solid var(--text-primary)'
                            : '1px solid rgba(255,255,255,0.25)',
                        background: c,
                        cursor: 'pointer',
                      }}
                    />
                  ))}
                  <input
                    type="color"
                    value={theme.accentColor}
                    onChange={(e) =>
                      onUpdateTheme({ accentColor: e.target.value, presetId: 'custom' })
                    }
                    title="Pick custom accent color"
                    style={{
                      width: 28,
                      height: 24,
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Full Custom Color Palette */}
            <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>Custom Color Palette</div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    Pick your own background, widget card surface, text, border, and glow colors.
                  </div>
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(customColors?.enabled)}
                    onChange={(e) =>
                      onUpdateTheme({
                        customColors: { ...customColors, enabled: e.target.checked },
                      })
                    }
                  />
                  <span>Enable custom colors</span>
                </label>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(165px, 1fr))',
                  gap: 10,
                }}
              >
                {(
                  [
                    { field: 'background', label: 'App Background' },
                    { field: 'surface', label: 'Card Surface' },
                    { field: 'accentSecondary', label: 'Secondary Glow' },
                    { field: 'textPrimary', label: 'Primary Text' },
                    { field: 'textSecondary', label: 'Secondary Text' },
                    { field: 'border', label: 'Card Border' },
                  ] as const
                ).map((item) => {
                  const val = String(customColors?.[item.field] ?? '#111827');
                  return (
                    <label
                      key={item.field}
                      className="field-row"
                      style={{
                        padding: '6px 9px',
                        borderRadius: 10,
                        border: '1px solid var(--border-subtle)',
                        background: 'rgba(var(--surface-2-rgb), 0.35)',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                        <span style={{ fontSize: '0.78rem', fontWeight: 550 }}>{item.label}</span>
                        <code style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                          {val.toUpperCase()}
                        </code>
                      </div>
                      <input
                        type="color"
                        value={val}
                        onChange={(e) => updateCustomColor(item.field, e.target.value)}
                        style={{
                          width: 30,
                          height: 28,
                          border: 'none',
                          background: 'transparent',
                          cursor: 'pointer',
                        }}
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <label className="field-label">
                Background Style
                <select
                  className="select"
                  value={theme.backgroundStyle}
                  onChange={(e) =>
                    onUpdateTheme({ backgroundStyle: e.target.value as BackgroundStyle })
                  }
                >
                  <option value="mesh">Ambient Mesh Gradient</option>
                  <option value="aurora">Aurora Glow</option>
                  <option value="dots">Subtle Dot Grid</option>
                  <option value="solid">Clean Solid</option>
                  <option value="image">Custom Wallpaper Image</option>
                </select>
              </label>

              {theme.backgroundStyle === 'image' ? (
                <div className="field-label">
                  Wallpaper Source
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      className="input"
                      placeholder="https://... or pick file"
                      value={theme.backgroundImage?.startsWith('data:') ? '(Local image loaded)' : theme.backgroundImage ?? ''}
                      onChange={(e) => onUpdateTheme({ backgroundImage: e.target.value })}
                    />
                    <button type="button" className="btn" onClick={handlePickWallpaper}>
                      <Image size={14} />
                      Browse
                    </button>
                  </div>
                </div>
              ) : (
                <label className="field-label">
                  Glass Style
                  <select
                    className="select"
                    value={theme.glassIntensity ?? 'frosted'}
                    onChange={(e) =>
                      onUpdateTheme({
                        glassIntensity: e.target.value as GlassIntensity,
                        presetId: 'custom',
                      })
                    }
                  >
                    <option value="standard">Subtle Glass</option>
                    <option value="frosted">Frosted Glass</option>
                    <option value="liquid">Liquid Glass (Specular Rim)</option>
                  </select>
                </label>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14 }}>
              <label className="field-label">
                Window Opacity ({Math.round((theme.windowOpacity ?? 0.76) * 100)}%)
                <input
                  type="range"
                  min={0.25}
                  max={1}
                  step={0.02}
                  value={theme.windowOpacity ?? 0.76}
                  onChange={(e) =>
                    onUpdateTheme({ windowOpacity: Number(e.target.value), presetId: 'custom' })
                  }
                />
              </label>

              <label className="field-label">
                Card Opacity ({Math.round(theme.cardOpacity * 100)}%)
                <input
                  type="range"
                  min={0.22}
                  max={0.98}
                  step={0.02}
                  value={theme.cardOpacity}
                  onChange={(e) =>
                    onUpdateTheme({ cardOpacity: Number(e.target.value), presetId: 'custom' })
                  }
                />
              </label>

              <label className="field-label">
                Glass Blur ({theme.glassBlur}px)
                <input
                  type="range"
                  min={0}
                  max={36}
                  step={1}
                  value={theme.glassBlur}
                  onChange={(e) =>
                    onUpdateTheme({ glassBlur: Number(e.target.value), presetId: 'custom' })
                  }
                />
              </label>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14 }}>
              <label className="field-label">
                UI Architecture
                <select
                  className="select"
                  value={theme.uiStyle ?? 'glass'}
                  onChange={(e) => {
                    const nextStyle = e.target.value as UiStylePreset;
                    const patch: Partial<ThemeConfig> = {
                      uiStyle: nextStyle,
                      presetId: 'custom',
                    };
                    if (nextStyle === 'solid' || nextStyle === 'neobrutal' || nextStyle === 'cozy-paper') {
                      patch.windowOpacity = 1;
                      patch.cardOpacity = 0.98;
                      patch.glassBlur = 0;
                    }
                    onUpdateTheme(patch);
                  }}
                >
                  <option value="glass">Glass (Frosted / Liquid)</option>
                  <option value="solid">Solid Matte</option>
                  <option value="cozy-paper">Cozy Paper</option>
                  <option value="minimal">Minimal Flat</option>
                  <option value="neobrutal">Neo-Brutalist</option>
                  <option value="retro-terminal">Retro Terminal (CRT)</option>
                  <option value="neon-cyber">Neon Cyberpunk</option>
                </select>
              </label>

              <label className="field-label">
                Typography
                <select
                  className="select"
                  value={theme.fontFamily ?? 'system'}
                  onChange={(e) =>
                    onUpdateTheme({
                      fontFamily: e.target.value as FontFamilyPreset,
                      presetId: 'custom',
                    })
                  }
                >
                  <option value="system">Modern Sans</option>
                  <option value="rounded">Soft Rounded</option>
                  <option value="serif">Editorial Serif</option>
                  <option value="mono">Monospace / Terminal</option>
                </select>
              </label>

              <label className="field-label">
                Animated Background Scene
                <select
                  className="select"
                  value={theme.ambientScene?.type ?? 'none'}
                  onChange={(e) =>
                    onUpdateTheme({
                      ambientScene: {
                        ...(theme.ambientScene ?? {}),
                        type: e.target.value as AmbientSceneType,
                      },
                      presetId: 'custom',
                    })
                  }
                >
                  <option value="none">None</option>
                  <option value="leaves">Floating Autumn Leaves</option>
                  <option value="petals">Cherry Blossom Petals</option>
                  <option value="snow">Gentle Snowfall</option>
                  <option value="rain">Ambient Rain</option>
                  <option value="fireflies">Glowing Fireflies</option>
                  <option value="stars">Starfield &amp; Shooting Stars</option>
                  <option value="bubbles">Rising Glass Bubbles</option>
                  <option value="embers">Fireplace Embers</option>
                  <option value="matrix">Matrix Code Rain</option>
                  <option value="custom-particles">Custom Particles / Emojis (AI)</option>
                </select>
              </label>
            </div>

            {theme.ambientScene && theme.ambientScene.type !== 'none' ? (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14 }}>
                <label className="field-label">
                  Scene Density ({theme.ambientScene.count ?? 40})
                  <input
                    type="range"
                    min={10}
                    max={140}
                    step={4}
                    value={theme.ambientScene.count ?? 40}
                    onChange={(e) =>
                      onUpdateTheme({
                        ambientScene: {
                          ...theme.ambientScene!,
                          count: Number(e.target.value),
                        },
                      })
                    }
                  />
                </label>

                <label className="field-label">
                  Scene Speed ({(theme.ambientScene.speed ?? 1).toFixed(1)}x)
                  <input
                    type="range"
                    min={0.2}
                    max={2.5}
                    step={0.1}
                    value={theme.ambientScene.speed ?? 1}
                    onChange={(e) =>
                      onUpdateTheme({
                        ambientScene: {
                          ...theme.ambientScene!,
                          speed: Number(e.target.value),
                        },
                      })
                    }
                  />
                </label>

                <label className="field-label">
                  Scene Opacity ({Math.round((theme.ambientScene.opacity ?? 0.72) * 100)}%)
                  <input
                    type="range"
                    min={0.15}
                    max={1}
                    step={0.05}
                    value={theme.ambientScene.opacity ?? 0.72}
                    onChange={(e) =>
                      onUpdateTheme({
                        ambientScene: {
                          ...theme.ambientScene!,
                          opacity: Number(e.target.value),
                        },
                      })
                    }
                  />
                </label>
              </div>
            ) : null}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14 }}>
              <label className="field-label">
                Corner Radius ({theme.borderRadius}px)
                <input
                  type="range"
                  min={0}
                  max={28}
                  step={1}
                  value={theme.borderRadius}
                  onChange={(e) => onUpdateTheme({ borderRadius: Number(e.target.value) })}
                />
              </label>

              {theme.backgroundStyle === 'image' ? (
                <label className="field-label">
                  Wallpaper Dim ({Math.round(theme.backgroundDim * 100)}%)
                  <input
                    type="range"
                    min={0}
                    max={0.85}
                    step={0.05}
                    value={theme.backgroundDim}
                    onChange={(e) => onUpdateTheme({ backgroundDim: Number(e.target.value) })}
                  />
                </label>
              ) : (
                <label className="field-label">
                  Font Scale ({Math.round(theme.fontScale * 100)}%)
                  <input
                    type="range"
                    min={0.85}
                    max={1.2}
                    step={0.05}
                    value={theme.fontScale}
                    onChange={(e) => onUpdateTheme({ fontScale: Number(e.target.value) })}
                  />
                </label>
              )}

              {theme.backgroundStyle === 'image' ? (
                <label className="field-label">
                  Glass Style
                  <select
                    className="select"
                    value={theme.glassIntensity ?? 'frosted'}
                    onChange={(e) =>
                      onUpdateTheme({
                        glassIntensity: e.target.value as GlassIntensity,
                        presetId: 'custom',
                      })
                    }
                  >
                    <option value="standard">Subtle Glass</option>
                    <option value="frosted">Frosted Glass</option>
                    <option value="liquid">Liquid Glass (Specular Rim)</option>
                  </select>
                </label>
              ) : (
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', alignSelf: 'end', paddingBottom: 4 }}>
                  Lower Window &amp; Card Opacity with Liquid Glass to see your desktop softly shine through.
                </div>
              )}
            </div>

            {/* Custom / AI Stylesheet Override */}
            <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="field-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>
                    Custom / AI Stylesheet (CSS)
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                    Lifeboard AI can write custom CSS here when you ask it to completely redesign the UI. You can edit or clear it anytime.
                  </div>
                </div>
                {(theme.customCss?.trim() ||
                  (theme.ambientScene && theme.ambientScene.type !== 'none') ||
                  (theme.uiStyle && theme.uiStyle !== 'glass')) ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      onUpdateTheme({
                        uiStyle: 'glass',
                        fontFamily: 'system',
                        ambientScene: { type: 'none' },
                        customCss: '',
                      })
                    }
                  >
                    <RotateCcw size={12} /> Reset Redesign
                  </button>
                ) : null}
              </div>
              <textarea
                className="textarea"
                style={{
                  minHeight: 72,
                  fontFamily: 'ui-monospace, Consolas, monospace',
                  fontSize: '0.76rem',
                }}
                placeholder="/* Ask Lifeboard AI to redesign the UI, or write custom CSS here... */"
                value={theme.customCss ?? ''}
                onChange={(e) => onUpdateTheme({ customCss: e.target.value, presetId: 'custom' })}
              />
            </div>
          </div>
        ) : null}

        {tab === 'layout' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Collapsible Edge Dock & Always-On-Top Controls */}
            <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                Floating Hover-Rail Dock & Always-On-Top
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="field-label">
                  Window Mode
                  <select
                    className="select"
                    value={win.mode}
                    onChange={(e) =>
                      onUpdateWindow({ mode: e.target.value as 'full' | 'dock' })
                    }
                  >
                    <option value="full">Full Dashboard Window</option>
                    <option value="dock">Collapsible Edge Hover-Rail</option>
                  </select>
                </label>

                <label className="field-label">
                  Dock Screen Edge
                  <select
                    className="select"
                    value={win.dockEdge}
                    onChange={(e) =>
                      onUpdateWindow({ dockEdge: e.target.value as DockEdge })
                    }
                  >
                    <option value="right">Right Edge (Vertical Rail)</option>
                    <option value="left">Left Edge (Vertical Rail)</option>
                    <option value="bottom">Bottom Edge (Horizontal Bar)</option>
                  </select>
                </label>
              </div>

              {/* Multi-Monitor Target Display Selector */}
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                <label className="field-label" style={{ flex: 1 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Monitor size={13} style={{ color: 'var(--accent)' }} />
                    Target Monitor / Display
                  </span>
                  <select
                    className="select"
                    value={win.displayId ?? ''}
                    onChange={(e) =>
                      onUpdateWindow({
                        displayId: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                  >
                    <option value="">Auto / Primary Display</option>
                    {displays.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="btn"
                  onClick={refreshDisplays}
                  title="Re-detect connected monitors"
                >
                  <RefreshCw size={14} /> Detect
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                <label className="field-label">
                  Side Dock Width ({win.dockExpandedWidth}px)
                  <input
                    type="range"
                    min={380}
                    max={980}
                    step={20}
                    value={win.dockExpandedWidth}
                    onChange={(e) =>
                      onUpdateWindow({ dockExpandedWidth: Number(e.target.value) })
                    }
                  />
                </label>

                <label className="field-label">
                  Bottom Dock Height ({win.dockExpandedHeight || 500}px)
                  <input
                    type="range"
                    min={320}
                    max={860}
                    step={20}
                    value={win.dockExpandedHeight || 500}
                    onChange={(e) =>
                      onUpdateWindow({ dockExpandedHeight: Number(e.target.value) })
                    }
                  />
                </label>

                <label className="field-label">
                  Collapsed Rail Size ({win.dockRailWidth}px)
                  <input
                    type="range"
                    min={54}
                    max={78}
                    step={2}
                    value={win.dockRailWidth}
                    onChange={(e) =>
                      onUpdateWindow({ dockRailWidth: Number(e.target.value) })
                    }
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <label className="field-row item-card">
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>Always On Top</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                      Keep Lifeboard permanently floating above other apps.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={win.alwaysOnTop}
                    onChange={(e) => onUpdateWindow({ alwaysOnTop: e.target.checked })}
                  />
                </label>

                <label className="field-row item-card">
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>Hover Expand / Auto-Collapse</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                      Expand when mouse hovers the rail; collapse when mouse leaves.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={win.dockAutoCollapse}
                    onChange={(e) => onUpdateWindow({ dockAutoCollapse: e.target.checked })}
                  />
                </label>
              </div>

              <label className="field-row item-card">
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>Minimize to Hover-Rail Dock</div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                    When ON, clicking Minimize snaps Lifeboard into your Hover-Rail Dock instead of the taskbar. Turn OFF for standard minimize.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(win.minimizeToDock)}
                  onChange={(e) => onUpdateWindow({ minimizeToDock: e.target.checked })}
                />
              </label>

              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                Tip: Press <code>Ctrl+Shift+L</code> from any app to toggle or summon Lifeboard.
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <label className="field-label">
                Grid Spacing ({theme.gridGap}px)
                <input
                  type="range"
                  min={8}
                  max={28}
                  step={2}
                  value={theme.gridGap}
                  onChange={(e) => onUpdateTheme({ gridGap: Number(e.target.value) })}
                />
              </label>

              <label className="field-label">
                Grid Row Height ({theme.rowHeight}px)
                <input
                  type="range"
                  min={64}
                  max={120}
                  step={4}
                  value={theme.rowHeight}
                  onChange={(e) => onUpdateTheme({ rowHeight: Number(e.target.value) })}
                />
              </label>
            </div>

            <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="field-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>Top Navigation Bar</div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    Keep it pinned, auto-hide so it slides down when you hover the top edge, or hide it completely. Press <code>Ctrl+Shift+B</code> anytime to cycle modes.
                  </div>
                </div>
              </div>
              <select
                className="select"
                value={theme.topBarMode ?? (theme.showTopBar ? 'visible' : 'hidden')}
                onChange={(e) => {
                  const next = e.target.value as TopBarMode;
                  onUpdateTheme({ topBarMode: next, showTopBar: next !== 'hidden' });
                }}
              >
                <option value="visible">Always Visible</option>
                <option value="auto-hide">Auto-Hide (Slide Down on Top-Edge Hover)</option>
                <option value="hidden">Hidden (Minimal Corner Pill)</option>
              </select>
            </div>
          </div>
        ) : null}

        {tab === 'ai' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {secretNotice ? (
              <div className="status-inline ok">
                <CheckCircle2 size={14} />
                <span>{secretNotice}</span>
              </div>
            ) : null}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 14, alignItems: 'end' }}>
              <label className="field-label">
                Default AI Provider
                <select
                  className="select"
                  value={ai.provider}
                  onChange={(e) => {
                    const nextProv = e.target.value as AiProvider;
                    onUpdateAi({ provider: nextProv });
                  }}
                >
                  <option value="gemini">Google Gemini</option>
                  <option value="openai">OpenAI / OpenAI-Compatible</option>
                  <option value="anthropic">Anthropic Claude</option>
                  <option value="ollama">Ollama (Local Private AI)</option>
                </select>
              </label>

              <div className="field-label">
                <div className="field-row">
                  <span>
                    Active Model ({ai.provider})
                    {providerModels.length > 0 ? ` — ${providerModels.length} live` : ''}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    style={{ padding: '1px 7px', fontSize: '0.73rem' }}
                    onClick={() => void handleFetchProviderModels(ai.provider)}
                    disabled={modelsLoading}
                  >
                    <RefreshCw size={11} />
                    {modelsLoading ? 'Fetching...' : 'Refresh Models'}
                  </button>
                </div>

                {providerModels.length > 0 && !customModelMode ? (
                  <select
                    className="select"
                    value={
                      providerModels.some((m) => m.id === ai.models[ai.provider])
                        ? ai.models[ai.provider]
                        : '__custom__'
                    }
                    onChange={(e) => {
                      if (e.target.value === '__custom__') {
                        setCustomModelMode(true);
                      } else {
                        onUpdateAi({
                          models: { ...ai.models, [ai.provider]: e.target.value },
                        });
                      }
                    }}
                  >
                    {providerModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.displayName !== m.id ? `${m.displayName} (${m.id})` : m.id}
                      </option>
                    ))}
                    <option value="__custom__">Custom model ID...</option>
                  </select>
                ) : (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      className="input"
                      value={ai.models[ai.provider]}
                      onChange={(e) =>
                        onUpdateAi({
                          models: { ...ai.models, [ai.provider]: e.target.value },
                        })
                      }
                      placeholder="Model ID"
                    />
                    {providerModels.length > 0 ? (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setCustomModelMode(false)}
                      >
                        List
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
            </div>

            {modelsError ? (
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                Model list note: {modelsError}
              </div>
            ) : null}

            {ai.provider === 'openai' ? (
              <label className="field-label">
                OpenAI-Compatible Base URL (works with OpenAI, LM Studio, OpenRouter, Groq)
                <input
                  className="input"
                  value={ai.openaiBaseUrl}
                  onChange={(e) => onUpdateAi({ openaiBaseUrl: e.target.value })}
                  placeholder="https://api.openai.com/v1"
                />
              </label>
            ) : null}

            {ai.provider === 'ollama' ? (
              <div className="item-card" style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                <label className="field-label" style={{ flex: 1 }}>
                  Ollama Server URL
                  <input
                    className="input"
                    value={ai.ollamaBaseUrl}
                    onChange={(e) => onUpdateAi({ ollamaBaseUrl: e.target.value })}
                    placeholder="http://localhost:11434"
                  />
                </label>
                <button
                  type="button"
                  className="btn"
                  onClick={() => void handleFetchProviderModels('ollama')}
                  disabled={modelsLoading}
                >
                  <RefreshCw size={14} />
                  {modelsLoading ? 'Checking...' : 'Detect Models'}
                </button>
              </div>
            ) : null}

            <div style={{ fontSize: '0.84rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
              <KeyRound size={15} style={{ color: 'var(--accent)' }} />
              API Keys & Tokens (stored securely via OS encryption)
            </div>

            {(
              [
                { key: 'geminiApiKey', label: 'Google Gemini API Key', placeholder: 'AIza...' },
                { key: 'openaiApiKey', label: 'OpenAI / Compatible API Key', placeholder: 'sk-...' },
                { key: 'anthropicApiKey', label: 'Anthropic API Key', placeholder: 'sk-ant-...' },
                { key: 'githubToken', label: 'GitHub Personal Access Token (optional, for private repos & higher rate limits)', placeholder: 'ghp_... or github_pat_...' },
                { key: 'whoisjsonApiKey', label: 'WhoisJSON API Key (for Domain Expiry Tracker widget)', placeholder: 'Your WhoisJSON API key' },
                { key: 'xBearerToken', label: 'X / Twitter API v2 Bearer Token (optional — RSS mode works without a key)', placeholder: 'AAAAAAAAAAAAAAAAAAAAA...' },
                { key: 'telegramBotToken', label: 'Telegram Bot Token from @BotFather (optional — public channels work without a token)', placeholder: '123456789:ABCdef...' },
                { key: 'googleSearchApiKey', label: 'Google Custom Search API Key (optional — built-in web search works without a key)', placeholder: 'AIza...' },
                { key: 'googleSearchCx', label: 'Google Custom Search Engine ID / CX (optional)', placeholder: '0123456789abcdef...' },
                { key: 'audiobookshelfToken', label: 'Audiobookshelf API Token', placeholder: 'Your Audiobookshelf Bearer token' },
                { key: 'n8nApiKey', label: 'n8n Public API Key (X-N8N-API-KEY)', placeholder: 'Your n8n API key' },
                { key: 'discordBotToken', label: 'Discord Bot Token (optional — for native Discord Bot channel widget)', placeholder: 'Your Discord Bot token' },
                { key: 'discordWebhookUrl', label: 'Discord Webhook URL (optional — for Socials quick-post)', placeholder: 'https://discord.com/api/webhooks/...' },
                { key: 'diceDiscordWebhookUrl', label: 'D&D Dice Discord Webhook URL (optional — for posting dice rolls)', placeholder: 'https://discord.com/api/webhooks/...' },
              ] as const
            ).map((entry) => (
              <div key={entry.key} className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                <div className="field-row">
                  <span style={{ fontSize: '0.82rem', fontWeight: 500 }}>{entry.label}</span>
                  <span className="pill">
                    {secretStatus[entry.key] ? 'Saved' : 'Not set'}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="password"
                    className="input"
                    placeholder={secretStatus[entry.key] ? 'Enter new key to replace or leave blank & click Clear' : entry.placeholder}
                    value={secretDrafts[entry.key] ?? ''}
                    onChange={(e) =>
                      setSecretDrafts((prev) => ({ ...prev, [entry.key]: e.target.value }))
                    }
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => saveSecretKey(entry.key, entry.label)}
                  >
                    {secretDrafts[entry.key]?.trim() ? 'Save' : 'Clear'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {tab === 'sync' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {secretNotice ? (
              <div className="status-inline ok">
                <CheckCircle2 size={14} />
                <span>{secretNotice}</span>
              </div>
            ) : null}

            {lastSyncResult ? (
              <div className={`status-inline ${lastSyncResult.ok ? 'ok' : 'error'}`}>
                {lastSyncResult.ok ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                <span>
                  {lastSyncResult.message} ({new Date(lastSyncResult.timestamp).toLocaleTimeString()})
                </span>
              </div>
            ) : null}

            {/* Provider Selector */}
            <div>
              <div style={{ fontSize: '0.84rem', fontWeight: 600, marginBottom: 8 }}>
                Choose How to Sync Between Desktop &amp; Laptop
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(185px, 1fr))',
                  gap: 10,
                }}
              >
                {(
                  [
                    {
                      id: 'none',
                      name: 'Local Only (Off)',
                      desc: 'Store configuration solely on this device.',
                    },
                    {
                      id: 'github-gist',
                      name: 'Private GitHub Gist',
                      desc: 'Built-in cloud sync via a private Gist on your GitHub account.',
                    },
                    {
                      id: 'folder',
                      name: 'Synced Cloud Folder',
                      desc: 'Sync via OneDrive, Google Drive, Dropbox, or Syncthing with live reload.',
                    },
                    {
                      id: 'webdav',
                      name: 'WebDAV Server',
                      desc: 'Optional generic WebDAV endpoint (Nextcloud, OwnCloud, Fastmail, NAS).',
                    },
                  ] as Array<{ id: SyncProviderType; name: string; desc: string }>
                ).map((opt) => {
                  const active = sync.provider === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className="item-card clickable"
                      onClick={() => onUpdateSync({ provider: opt.id })}
                      style={{
                        textAlign: 'left',
                        borderColor: active ? 'var(--accent)' : undefined,
                        background: active ? 'var(--accent-soft)' : undefined,
                      }}
                    >
                      <div style={{ fontWeight: 650, fontSize: '0.86rem', color: 'var(--text-primary)' }}>
                        {opt.name}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 3 }}>
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Provider-specific settings */}
            {sync.provider === 'github-gist' ? (
              <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="field-row">
                  <span style={{ fontWeight: 600, fontSize: '0.86rem' }}>
                    GitHub Personal Access Token (needs <code>gist</code> scope)
                  </span>
                  <span className="pill">
                    {secretStatus.syncGistToken || secretStatus.githubToken ? 'Token Ready' : 'Not set'}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="password"
                    className="input"
                    placeholder={
                      secretStatus.syncGistToken
                        ? 'Enter new Gist token to replace or leave blank & click Clear'
                        : secretStatus.githubToken
                          ? 'Optional: will reuse your GitHub Token, or paste a dedicated gist PAT here'
                          : 'ghp_... or github_pat_...'
                    }
                    value={secretDrafts.syncGistToken ?? ''}
                    onChange={(e) =>
                      setSecretDrafts((prev) => ({ ...prev, syncGistToken: e.target.value }))
                    }
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => saveSecretKey('syncGistToken', 'GitHub Gist Sync Token')}
                  >
                    {secretDrafts.syncGistToken?.trim() ? 'Save' : 'Clear'}
                  </button>
                </div>

                <label className="field-label">
                  Private Gist ID (optional — auto-created &amp; auto-discovered on first sync)
                  <input
                    className="input"
                    placeholder="Auto-detected from your GitHub account"
                    value={sync.gistId}
                    onChange={(e) => onUpdateSync({ gistId: e.target.value })}
                  />
                </label>
              </div>
            ) : null}

            {sync.provider === 'folder' ? (
              <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>
                  Synced Folder (OneDrive, Google Drive, Dropbox, Syncthing, iCloud)
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="input"
                    placeholder="Choose a folder synced between your desktop and laptop..."
                    value={sync.folderPath}
                    onChange={(e) => onUpdateSync({ folderPath: e.target.value })}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={async () => {
                      const picked = await bridge.pickSyncFolder();
                      if (picked) onUpdateSync({ folderPath: picked });
                    }}
                  >
                    <FolderOpen size={14} /> Browse
                  </button>
                </div>
              </div>
            ) : null}

            {sync.provider === 'webdav' ? (
              <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>WebDAV Endpoint Settings</div>
                <label className="field-label">
                  WebDAV Folder URL
                  <input
                    className="input"
                    placeholder="https://cloud.example.com/remote.php/dav/files/user/Lifeboard"
                    value={sync.webdavUrl}
                    onChange={(e) => onUpdateSync({ webdavUrl: e.target.value })}
                  />
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <label className="field-label">
                    Username
                    <input
                      className="input"
                      placeholder="username"
                      value={sync.webdavUsername}
                      onChange={(e) => onUpdateSync({ webdavUsername: e.target.value })}
                    />
                  </label>
                  <div className="field-label">
                    <div className="field-row">
                      <span>App Password</span>
                      <span className="pill">{secretStatus.syncWebdavPassword ? 'Saved' : 'Not set'}</span>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="password"
                        className="input"
                        placeholder="Password"
                        value={secretDrafts.syncWebdavPassword ?? ''}
                        onChange={(e) =>
                          setSecretDrafts((prev) => ({ ...prev, syncWebdavPassword: e.target.value }))
                        }
                      />
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => saveSecretKey('syncWebdavPassword', 'WebDAV Password')}
                      >
                        {secretDrafts.syncWebdavPassword?.trim() ? 'Save' : 'Clear'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {sync.provider !== 'none' ? (
              <>
                {/* Zero-Knowledge AES-256-GCM Encrypted Secrets Passphrase */}
                <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <label className="field-row" style={{ cursor: 'pointer' }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.86rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Lock size={14} style={{ color: 'var(--accent)' }} />
                        <span>Sync API Keys &amp; Tokens (Zero-Knowledge AES-256-GCM Encrypted)</span>
                      </div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                        Encrypts your Gemini, OpenAI, WhoisJSON, n8n, Audiobookshelf, and CalDAV keys
                        with your passphrase before uploading. Enter the same passphrase on each device.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={sync.syncSecrets}
                      onChange={(e) => onUpdateSync({ syncSecrets: e.target.checked })}
                    />
                  </label>

                  {sync.syncSecrets ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div className="field-row">
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          Sync Encryption Passphrase (stored locally via OS keychain)
                        </span>
                        <span className="pill">
                          {secretStatus.syncPassphrase ? 'Passphrase Set' : 'Required'}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          type="password"
                          className="input"
                          placeholder={
                            secretStatus.syncPassphrase
                              ? 'Enter new passphrase to replace or leave blank & click Clear'
                              : 'Choose a strong passphrase shared by your devices...'
                          }
                          value={secretDrafts.syncPassphrase ?? ''}
                          onChange={(e) =>
                            setSecretDrafts((prev) => ({ ...prev, syncPassphrase: e.target.value }))
                          }
                        />
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => saveSecretKey('syncPassphrase', 'Sync Passphrase')}
                        >
                          {secretDrafts.syncPassphrase?.trim() ? 'Save' : 'Clear'}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Behavior & Per-Device Guards */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <label className="field-row item-card">
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>Auto-Sync Automatically</div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                        Sync on startup and quietly push changes when you edit Lifeboard.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={sync.autoSync}
                      onChange={(e) => onUpdateSync({ autoSync: e.target.checked })}
                    />
                  </label>

                  <label className="field-row item-card">
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>Keep Dock &amp; Window Per-Device</div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                        Recommended so desktop &amp; laptop keep their own dock size/edge. Obsidian
                        vault paths are always kept per-device.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={!sync.syncWindowSettings}
                      onChange={(e) => onUpdateSync({ syncWindowSettings: !e.target.checked })}
                    />
                  </label>
                </div>

                <label className="field-label">
                  This Device Name (optional)
                  <input
                    className="input"
                    placeholder="e.g. Windows Desktop or Linux Laptop"
                    value={sync.deviceName}
                    onChange={(e) => onUpdateSync({ deviceName: e.target.value })}
                  />
                </label>

                {/* Manual Sync Actions */}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={syncBusy}
                    onClick={() => onRunSync('smart')}
                  >
                    <RefreshCw size={14} />
                    {syncBusy ? 'Syncing...' : 'Sync Now'}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={syncBusy}
                    onClick={() => onRunSync('push')}
                  >
                    <CloudUpload size={14} />
                    Push Local → Remote
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={syncBusy}
                    onClick={() => onRunSync('pull')}
                  >
                    <CloudDownload size={14} />
                    Pull Remote → Local
                  </button>
                  {sync.lastSyncedAt ? (
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginLeft: 'auto' }}>
                      Last synced: {new Date(sync.lastSyncedAt).toLocaleString()}
                    </span>
                  ) : null}
                </div>
              </>
            ) : null}
          </div>
        ) : null}

        {tab === 'backup' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Software Updates Card */}
            <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="field-row">
                <div>
                  <div style={{ fontWeight: 650, fontSize: '0.9rem' }}>
                    Software Updates — Lifeboard v{updater.currentVersion}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                    {updater.canAutoInstall
                      ? 'Automatic in-app download & install enabled (GitHub Releases).'
                      : 'Checks GitHub Releases and opens the latest installer for your platform.'}
                  </div>
                </div>
                <span className="pill">
                  {updater.phase === 'checking'
                    ? 'Checking...'
                    : updater.phase === 'available'
                      ? `v${updater.availableVersion} available`
                      : updater.phase === 'downloading'
                        ? `Downloading ${updater.downloadPercent ?? 0}%`
                        : updater.phase === 'downloaded'
                          ? `v${updater.availableVersion} ready`
                          : updater.phase === 'not-available'
                            ? 'Up to date'
                            : updater.phase === 'error'
                              ? 'Check failed'
                              : `v${updater.currentVersion}`}
                </span>
              </div>

              {updater.phase === 'error' && updater.error ? (
                <div className="status-inline error">
                  <AlertCircle size={14} />
                  <span>{updater.error}</span>
                </div>
              ) : null}

              {updater.phase === 'not-available' ? (
                <div className="status-inline ok">
                  <CheckCircle2 size={14} />
                  <span>
                    You are running the latest version of Lifeboard (v{updater.currentVersion}).
                  </span>
                </div>
              ) : null}

              {updater.releaseNotes && (updater.phase === 'available' || updater.phase === 'downloaded') ? (
                <div
                  style={{
                    fontSize: '0.78rem',
                    color: 'var(--text-secondary)',
                    whiteSpace: 'pre-wrap',
                    maxHeight: 120,
                    overflowY: 'auto',
                    padding: '8px 10px',
                    borderRadius: 9,
                    background: 'rgba(var(--surface-2-rgb), 0.45)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  {updater.releaseNotes}
                </div>
              ) : null}

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn"
                  disabled={updater.phase === 'checking' || updater.phase === 'downloading'}
                  onClick={onCheckForUpdates}
                >
                  <RefreshCw size={14} />
                  {updater.phase === 'checking' ? 'Checking...' : 'Check for Updates'}
                </button>

                {updater.phase === 'available' ? (
                  <button type="button" className="btn btn-primary" onClick={onDownloadUpdate}>
                    <ArrowDownCircle size={14} />
                    {updater.canAutoInstall
                      ? `Download v${updater.availableVersion}`
                      : `Open v${updater.availableVersion} Release`}
                  </button>
                ) : null}

                {updater.phase === 'downloaded' ? (
                  <button type="button" className="btn btn-primary" onClick={onInstallUpdate}>
                    <RotateCw size={14} />
                    Restart &amp; Install v{updater.availableVersion}
                  </button>
                ) : null}

                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => void bridge.openExternal(updater.releaseUrl)}
                >
                  <ExternalLink size={13} />
                  GitHub Releases
                </button>
              </div>

              {updater.lastCheckedAt ? (
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  Last checked: {new Date(updater.lastCheckedAt).toLocaleString()}
                </div>
              ) : null}
            </div>

            {/* Backup & Sync Card */}
            <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontWeight: 650, fontSize: '0.9rem' }}>Layout Backup &amp; Cross-OS Sync</div>
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                Export your dashboard pages, widget layout, theme settings, and calendar feed URLs to a
                JSON file so you can back it up or copy your exact setup between Windows and Linux.
                API keys and passwords are never included in exports.
              </p>
              {backupNotice ? (
                <div className="status-inline ok">
                  <CheckCircle2 size={14} />
                  <span>{backupNotice}</span>
                </div>
              ) : null}
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary" onClick={handleExport}>
                  <Download size={15} />
                  Export Layout &amp; Settings
                </button>
                <button type="button" className="btn" onClick={handleImport}>
                  <Upload size={15} />
                  Import Layout JSON
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    onResetDefaults();
                    setBackupNotice('Dashboard reset to default layout & theme.');
                  }}
                >
                  <RotateCcw size={15} />
                  Reset to Defaults
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </ModalDialog>
  );
};
