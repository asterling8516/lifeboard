import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Plus, Sparkles } from 'lucide-react';
import { AmbientSceneCanvas } from './components/AmbientSceneCanvas';
import { BentoGrid } from './components/BentoGrid';
import { CustomizeModal } from './components/CustomizeModal';
import { DockShell } from './components/DockShell';
import { TopBar } from './components/TopBar';
import { UpdateBanner } from './components/UpdateBanner';
import { WidgetCatalogModal } from './components/WidgetCatalogModal';
import { WidgetSettingsModal } from './components/WidgetSettingsModal';
import { bridge } from './services/bridge';
import { AppActionBusProvider } from './state/actionBus';
import { DashboardContextProvider, useDashboardContextBus } from './state/contextBus';
import { createDefaultConfig, THEME_PRESETS } from './state/defaults';
import type {
  AiActionExecutionLog,
  AiGlobalSettings,
  AmbientSceneConfig,
  AmbientSceneType,
  AppConfig,
  AppStateSummaryForAi,
  DockRuntimeState,
  FontFamilyPreset,
  LifeboardAiAction,
  ObsidianWidgetConfig,
  ParticleShape,
  PetWidgetConfig,
  SyncSettingsConfig,
  SyncStatusResult,
  TaskItem,
  TaskPriority,
  TasksWidgetConfig,
  ThemeConfig,
  TopBarMode,
  UiStylePreset,
  UpdaterState,
  WidgetInstance,
  WidgetType,
  WindowSettingsConfig,
} from './types/dashboard';
import { getWidgetDefinition, WIDGET_DEFINITIONS } from './widgets/registry';

function findNextOpenPosition(
  widgets: WidgetInstance[],
  w: number,
  h: number
): { x: number; y: number } {
  const maxY = widgets.reduce((acc, item) => Math.max(acc, item.y + item.h), 0);
  const overlaps = (x: number, y: number) =>
    widgets.some(
      (item) => x < item.x + item.w && x + w > item.x && y < item.y + item.h && y + h > item.y
    );

  for (let y = 0; y <= maxY + 1; y++) {
    for (let x = 0; x <= 12 - w; x++) {
      if (!overlaps(x, y)) return { x, y };
    }
  }
  return { x: 0, y: maxY };
}

function hexToRgbTriplet(hex: string): string | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-f]{6}$/i.test(clean)) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `${r}, ${g}, ${b}`;
}

function sanitizeCustomCss(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/[<>]/g, '')
    .replace(/@import\b[^;]*;?/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/expression\s*\(/gi, '')
    .replace(/behavior\s*:/gi, '')
    .replace(/-moz-binding\s*:/gi, '')
    .replace(/url\(\s*['"]?\s*(?:https?:|\/\/)/gi, 'url(blocked:')
    .slice(0, 12000);
}

const FEED_COLOR_PALETTE = [
  '#38bdf8',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#a855f7',
  '#6366f1',
  '#14b8a6',
  '#f43f5e',
];

function summarizeWidgetConfigForAi(widget: WidgetInstance): Record<string, unknown> {
  const raw = (widget.config ?? {}) as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'icsData' || k === 'history' || k === 'savedMessages') continue;
    if (typeof v === 'string') {
      out[k] = v.length > 180 ? `${v.slice(0, 180)}…` : v;
    } else if (Array.isArray(v)) {
      out[k] = v.slice(0, 12).map((item) => {
        if (item && typeof item === 'object') {
          const obj = { ...(item as Record<string, unknown>) };
          delete obj.icsData;
          return obj;
        }
        return item;
      });
    } else if (typeof v === 'number' || typeof v === 'boolean') {
      out[k] = v;
    }
  }
  return out;
}

function normalizeArrayEntry(
  widgetType: WidgetType,
  field: string,
  rawItem: unknown,
  idx: number
): unknown {
  const nowId = `${field.slice(0, 3)}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
  const pickColor = FEED_COLOR_PALETTE[idx % FEED_COLOR_PALETTE.length];

  // String-array fields (repos, domains, channels)
  if (field === 'repos' || field === 'domains' || field === 'channels') {
    if (typeof rawItem === 'string') return rawItem.trim();
    if (rawItem && typeof rawItem === 'object') {
      const o = rawItem as Record<string, unknown>;
      return String(o.url ?? o.name ?? o.domain ?? o.repo ?? o.channel ?? '').trim();
    }
    return '';
  }

  if (!rawItem || typeof rawItem !== 'object') {
    if (field === 'items' && typeof rawItem === 'string') {
      return widgetType === 'tasks'
        ? {
            id: nowId,
            title: rawItem.trim(),
            done: false,
            priority: 'medium',
            createdAt: new Date().toISOString(),
            addedBy: 'ai',
          }
        : { id: nowId, text: rawItem.trim(), done: false };
    }
    return rawItem;
  }

  const obj = { ...(rawItem as Record<string, unknown>) };
  if (typeof obj.id !== 'string' || !obj.id.trim()) {
    obj.id = nowId;
  }

  if (field === 'sources' && widgetType === 'rss') {
    const url = String(obj.url ?? '').trim();
    return {
      id: obj.id,
      name: String(obj.name ?? obj.title ?? url).trim() || 'RSS Feed',
      url,
      color:
        typeof obj.color === 'string' && /^#[0-9a-f]{6}$/i.test(obj.color)
          ? obj.color
          : pickColor,
      enabled: typeof obj.enabled === 'boolean' ? obj.enabled : true,
    };
  }

  if (field === 'sources' && widgetType === 'calendar') {
    const url = String(obj.url ?? '').trim();
    return {
      id: obj.id,
      name: String(obj.name ?? 'Calendar').trim(),
      type: obj.type === 'caldav' || obj.type === 'local-ics' ? obj.type : 'ics-url',
      url,
      color:
        typeof obj.color === 'string' && /^#[0-9a-f]{6}$/i.test(obj.color)
          ? obj.color
          : pickColor,
      enabled: typeof obj.enabled === 'boolean' ? obj.enabled : true,
      ...(typeof obj.username === 'string' ? { username: obj.username } : {}),
    };
  }

  if (field === 'worldClocks') {
    const tz = String(obj.timeZone ?? obj.tz ?? 'UTC').trim();
    return {
      id: obj.id,
      label: String(obj.label ?? obj.name ?? tz.split('/').pop()?.replace(/_/g, ' ') ?? tz).trim(),
      timeZone: tz,
    };
  }

  if (field === 'targets' && widgetType === 'uptime') {
    const url = String(obj.url ?? '').trim();
    return {
      id: obj.id,
      name: String(obj.name ?? url).trim(),
      url,
      expectedStatus:
        typeof obj.expectedStatus === 'number' && Number.isFinite(obj.expectedStatus)
          ? obj.expectedStatus
          : 200,
    };
  }

  if (field === 'hosts' && widgetType === 'servers') {
    const proto = String(obj.protocol ?? 'lifeboard-agent');
    return {
      id: obj.id,
      name: String(obj.name ?? 'Server').trim(),
      protocol:
        proto === 'proxmox' || proto === 'glances' || proto === 'netdata'
          ? proto
          : 'lifeboard-agent',
      url: String(obj.url ?? '').trim(),
      ...(typeof obj.username === 'string' ? { username: obj.username } : {}),
      ...(typeof obj.proxmoxNode === 'string' ? { proxmoxNode: obj.proxmoxNode } : {}),
      allowSelfSigned: Boolean(obj.allowSelfSigned),
    };
  }

  if (field === 'macros' && widgetType === 'dice') {
    return {
      id: obj.id,
      label: String(obj.label ?? obj.name ?? 'Roll').trim(),
      formula: String(obj.formula ?? '1d20').trim(),
    };
  }

  if (field === 'items' && widgetType === 'notes') {
    return {
      id: obj.id,
      text: String(obj.text ?? obj.title ?? '').trim(),
      done: Boolean(obj.done),
    };
  }

  if (field === 'items' && widgetType === 'tasks') {
    const prioRaw = String(obj.priority ?? 'medium').toLowerCase();
    return {
      id: obj.id,
      title: String(obj.title ?? obj.text ?? '').trim(),
      done: Boolean(obj.done),
      priority: prioRaw === 'high' || prioRaw === 'low' ? prioRaw : 'medium',
      ...(typeof obj.dueDate === 'string' ? { dueDate: obj.dueDate } : {}),
      ...(typeof obj.category === 'string' ? { category: obj.category } : {}),
      createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
      addedBy: 'ai',
    };
  }

  if (field === 'vaults' && widgetType === 'obsidian') {
    const p = String(obj.path ?? '').trim();
    const parts = p.replace(/[\\/]+$/, '').split(/[\\/]/);
    return {
      id: obj.id,
      name: String(obj.name ?? (parts[parts.length - 1] || 'Vault')).trim(),
      path: p,
      quickNoteFolder: typeof obj.quickNoteFolder === 'string' ? obj.quickNoteFolder : '',
      dailyNotesFolder: typeof obj.dailyNotesFolder === 'string' ? obj.dailyNotesFolder : '',
    };
  }

  if (field === 'foods' && widgetType === 'pet') {
    const clamp = (v: unknown, def: number, min: number, max: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : def;
    return {
      id: obj.id,
      name: String(obj.name ?? 'Treat').trim() || 'Treat',
      emoji: String(obj.emoji ?? '🍓').trim().slice(0, 6) || '🍓',
      hungerRestore: clamp(obj.hungerRestore, 25, 8, 60),
      happinessBoost: clamp(obj.happinessBoost, 14, 0, 40),
      energyBoost: clamp(obj.energyBoost, 5, -10, 35),
      favorite: Boolean(obj.favorite),
    };
  }

  if (field === 'toys' && widgetType === 'pet') {
    const clamp = (v: unknown, def: number, min: number, max: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : def;
    return {
      id: obj.id,
      name: String(obj.name ?? 'Toy').trim() || 'Toy',
      emoji: String(obj.emoji ?? '⭐').trim().slice(0, 6) || '⭐',
      happinessBoost: clamp(obj.happinessBoost, 24, 8, 45),
      energyCost: clamp(obj.energyCost, 12, 4, 30),
    };
  }

  return obj;
}

function dedupeKeyForArrayEntry(item: unknown): string {
  if (typeof item === 'string') return item.trim().toLowerCase();
  if (item && typeof item === 'object') {
    const o = item as Record<string, unknown>;
    if (typeof o.url === 'string' && o.url.trim()) return `url:${o.url.trim().toLowerCase()}`;
    if (typeof o.path === 'string' && o.path.trim()) return `path:${o.path.trim().toLowerCase()}`;
    if (typeof o.timeZone === 'string' && o.timeZone.trim()) {
      return `tz:${o.timeZone.trim().toLowerCase()}`;
    }
    if (typeof o.id === 'string' && o.id.trim()) return `id:${o.id.trim()}`;
  }
  return JSON.stringify(item);
}

function applyWidgetConfigMutation(
  widgetType: WidgetType,
  currentConfig: Record<string, unknown>,
  patch?: Record<string, unknown>,
  appendTo?: Record<string, unknown>,
  removeFrom?: Record<string, unknown>
): { next: Record<string, unknown>; summaryParts: string[] } {
  const next: Record<string, unknown> = { ...currentConfig };
  const summaryParts: string[] = [];

  if (patch && typeof patch === 'object' && !Array.isArray(patch)) {
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) continue;
      if (Array.isArray(v)) {
        const normalized = v
          .map((item, idx) => normalizeArrayEntry(widgetType, k, item, idx))
          .filter((item) => item !== '' && item !== null && item !== undefined);
        next[k] = normalized;
        summaryParts.push(`${k} (${normalized.length})`);
      } else {
        next[k] = v;
        summaryParts.push(k);
      }
    }
  }

  if (appendTo && typeof appendTo === 'object' && !Array.isArray(appendTo)) {
    for (const [k, rawVal] of Object.entries(appendTo)) {
      const incomingRaw = Array.isArray(rawVal) ? rawVal : [rawVal];
      const existing = Array.isArray(next[k]) ? [...(next[k] as unknown[])] : [];
      const seen = new Set(existing.map(dedupeKeyForArrayEntry));
      let added = 0;
      for (let i = 0; i < incomingRaw.length; i++) {
        const norm = normalizeArrayEntry(widgetType, k, incomingRaw[i], existing.length + i);
        if (norm === '' || norm === null || norm === undefined) continue;
        const key = dedupeKeyForArrayEntry(norm);
        if (seen.has(key)) continue;
        seen.add(key);
        existing.push(norm);
        added++;
      }
      next[k] = existing;
      if (added > 0) summaryParts.push(`+${added} ${k}`);
    }
  }

  if (removeFrom && typeof removeFrom === 'object' && !Array.isArray(removeFrom)) {
    for (const [k, rawMatch] of Object.entries(removeFrom)) {
      if (!Array.isArray(next[k])) continue;
      const matchers = (Array.isArray(rawMatch) ? rawMatch : [rawMatch])
        .map((m) => String(m ?? '').trim().toLowerCase())
        .filter(Boolean);
      if (matchers.length === 0) continue;
      const before = (next[k] as unknown[]).length;
      next[k] = (next[k] as unknown[]).filter((entry) => {
        const hay =
          typeof entry === 'string'
            ? entry.toLowerCase()
            : JSON.stringify(entry).toLowerCase();
        return !matchers.some((m) => hay.includes(m));
      });
      const removed = before - (next[k] as unknown[]).length;
      if (removed > 0) summaryParts.push(`-${removed} ${k}`);
    }
  }

  // Keep Obsidian legacy vaultPath synced with vaults[]
  if (widgetType === 'obsidian' && Array.isArray(next.vaults)) {
    const first = next.vaults[0] as { path?: string } | undefined;
    next.vaultPath = first?.path ?? '';
  }

  return { next, summaryParts };
}

function DashboardAppInner(): React.ReactElement {
  const { emitActivity } = useDashboardContextBus();
  const [config, setConfig] = useState<AppConfig>(() => createDefaultConfig());
  const [loaded, setLoaded] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [settingsWidgetId, setSettingsWidgetId] = useState<string | null>(null);
  const [dockState, setDockState] = useState<DockRuntimeState>({
    mode: 'full',
    expanded: true,
    pinned: false,
    alwaysOnTop: false,
    dockEdge: 'right',
    displayId: null,
    isMaximized: false,
  });
  const [updater, setUpdater] = useState<UpdaterState>({
    phase: 'idle',
    currentVersion: '0.1.0',
    releaseUrl: 'https://github.com/asterling8516/lifeboard/releases',
    canAutoInstall: false,
  });
  const [dismissedUpdateVersion, setDismissedUpdateVersion] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [lastSyncResult, setLastSyncResult] = useState<SyncStatusResult | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const syncPushTimerRef = useRef<number | null>(null);
  const skipNextAutoPushRef = useRef(false);
  const startupSyncedRef = useRef(false);
  const configRef = useRef<AppConfig>(config);
  configRef.current = config;

  // Sync runtime dock/window state with Electron main process
  useEffect(() => {
    bridge.getWindowState().then(setDockState).catch(() => {});
    return bridge.onWindowStateChange((next) => {
      setDockState(next);
      setConfig((prev) => {
        if (prev.window.mode === next.mode && prev.window.alwaysOnTop === next.alwaysOnTop) {
          return prev;
        }
        return {
          ...prev,
          window: {
            ...prev.window,
            mode: next.mode,
            alwaysOnTop: next.alwaysOnTop,
          },
        };
      });
    });
  }, []);

  // Sync software updater state with Electron main process
  useEffect(() => {
    bridge.getUpdaterState().then(setUpdater).catch(() => {});
    return bridge.onUpdaterStateChange((next) => setUpdater(next));
  }, []);

  // Keep dock expanded whenever any modal dialog is open
  useEffect(() => {
    const anyModalOpen = catalogOpen || customizeOpen || Boolean(settingsWidgetId);
    void bridge.setDockHoldOpen(anyModalOpen);
  }, [catalogOpen, customizeOpen, settingsWidgetId]);

  // Load saved config from Electron userData (or localStorage fallback)
  useEffect(() => {
    bridge
      .loadConfig()
      .then((saved) => {
        if (saved && Array.isArray(saved.pages) && saved.pages.length > 0 && saved.theme) {
          const fallback = createDefaultConfig();
          setConfig({
            ...fallback,
            ...saved,
            theme: {
              ...fallback.theme,
              ...saved.theme,
              customColors: {
                ...fallback.theme.customColors,
                ...(saved.theme?.customColors ?? {}),
              },
            },
            ai: {
              ...fallback.ai,
              ...(saved.ai ?? {}),
              models: { ...fallback.ai.models, ...(saved.ai?.models ?? {}) },
            },
            window: {
              ...fallback.window,
              ...(saved.window ?? {}),
            },
            sync: {
              ...fallback.sync,
              ...(saved.sync ?? {}),
            },
          });
          if (saved.window) {
            bridge.applyWindowSettings({ ...fallback.window, ...saved.window }).then(setDockState).catch(() => {});
          }
        }
      })
      .finally(() => setLoaded(true));
  }, []);

  // Helper to run smart / push / pull sync safely
  const runSyncAction = useCallback(async (action: 'smart' | 'push' | 'pull') => {
    const current = configRef.current;
    if (current.sync.provider === 'none') return;
    setSyncBusy(true);
    try {
      const res =
        action === 'push'
          ? await bridge.pushSync({ settings: current.sync, localConfig: current })
          : action === 'pull'
            ? await bridge.pullSync({ settings: current.sync, localConfig: current })
            : await bridge.smartSync({
                settings: current.sync,
                localConfig: current,
                localUpdatedAt: current.updatedAt,
              });

      setLastSyncResult(res);

      if (res.ok) {
        if (res.direction === 'pull' && res.remoteConfig) {
          skipNextAutoPushRef.current = true;
          const fallback = createDefaultConfig();
          setConfig({
            ...fallback,
            ...res.remoteConfig,
            theme: {
              ...fallback.theme,
              ...res.remoteConfig.theme,
              customColors: {
                ...fallback.theme.customColors,
                ...(res.remoteConfig.theme?.customColors ?? {}),
              },
            },
            ai: {
              ...fallback.ai,
              ...(res.remoteConfig.ai ?? {}),
              models: { ...fallback.ai.models, ...(res.remoteConfig.ai?.models ?? {}) },
            },
            window: {
              ...fallback.window,
              ...(res.remoteConfig.window ?? current.window),
            },
            sync: {
              ...current.sync,
              ...(res.gistId ? { gistId: res.gistId } : {}),
              lastSyncedAt: res.timestamp,
            },
          });
        } else {
          skipNextAutoPushRef.current = true;
          setConfig((prev) => ({
            ...prev,
            sync: {
              ...prev.sync,
              ...(res.gistId ? { gistId: res.gistId } : {}),
              lastSyncedAt: res.timestamp,
            },
          }));
        }
      }
    } catch (err) {
      setLastSyncResult({
        ok: false,
        timestamp: new Date().toISOString(),
        message: err instanceof Error ? err.message : 'Sync failed',
      });
    } finally {
      setSyncBusy(false);
    }
  }, []);

  // Auto-sync once on startup when configured
  useEffect(() => {
    if (!loaded || startupSyncedRef.current) return;
    startupSyncedRef.current = true;
    if (config.sync.provider !== 'none' && config.sync.autoSync) {
      void runSyncAction('smart');
    }
  }, [loaded, config.sync.provider, config.sync.autoSync, runSyncAction]);

  // Live file watcher for Synced Folder mode
  useEffect(() => {
    if (!loaded) return;
    if (config.sync.provider === 'folder' && config.sync.folderPath.trim()) {
      void bridge.watchSyncFolder(config.sync.folderPath.trim());
    } else {
      void bridge.watchSyncFolder('');
    }
    return bridge.onSyncExternalFolderChange(() => {
      if (configRef.current.sync.provider === 'folder' && configRef.current.sync.autoSync) {
        void runSyncAction('pull');
      }
    });
  }, [loaded, config.sync.provider, config.sync.folderPath, runSyncAction]);

  // Debounced auto-save locally + debounced background auto-push to sync provider
  useEffect(() => {
    if (!loaded) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      const stamped: AppConfig = {
        ...config,
        updatedAt: new Date().toISOString(),
      };
      void bridge.saveConfig(stamped);
    }, 300);

    if (skipNextAutoPushRef.current) {
      skipNextAutoPushRef.current = false;
    } else if (config.sync.provider !== 'none' && config.sync.autoSync) {
      if (syncPushTimerRef.current) window.clearTimeout(syncPushTimerRef.current);
      syncPushTimerRef.current = window.setTimeout(() => {
        void runSyncAction('push');
      }, 3500);
    }

    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (syncPushTimerRef.current) window.clearTimeout(syncPushTimerRef.current);
    };
  }, [config, loaded, runSyncAction]);

  // Apply dynamic theme CSS custom properties and color-scheme cleanly
  useEffect(() => {
    const root = document.documentElement;
    const { theme } = config;

    const applyMode = (prefersDark: boolean) => {
      const effective =
        theme.colorMode === 'system' ? (prefersDark ? 'dark' : 'light') : theme.colorMode;
      root.setAttribute('data-color-mode', effective);
    };

    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    applyMode(mql.matches);
    const onSchemeChange = (e: MediaQueryListEvent) => applyMode(e.matches);
    mql.addEventListener('change', onSchemeChange);

    root.setAttribute('data-glass', theme.glassIntensity ?? 'frosted');
    root.setAttribute('data-ui-style', theme.uiStyle ?? 'glass');
    root.setAttribute('data-font', theme.fontFamily ?? 'system');
    root.style.setProperty('--accent', theme.accentColor);
    root.style.setProperty('--glass-blur', `${theme.glassBlur}px`);
    root.style.setProperty('--window-alpha', String(theme.windowOpacity ?? 0.76));
    root.style.setProperty('--card-alpha', String(theme.cardOpacity));
    root.style.setProperty('--radius', `${theme.borderRadius}px`);
    root.style.setProperty('--grid-gap', `${theme.gridGap}px`);
    root.style.setProperty('--row-height', `${theme.rowHeight}px`);
    root.style.setProperty('--font-scale', String(theme.fontScale));
    root.style.setProperty('--bg-dim', String(theme.backgroundDim));

    // Inject sanitized custom / AI-generated CSS stylesheet
    const styleId = 'lifeboard-custom-css';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    const cleanCss = sanitizeCustomCss(theme.customCss ?? '');
    if (cleanCss.trim()) {
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = styleId;
        document.head.appendChild(styleEl);
      }
      styleEl.textContent = cleanCss;
    } else if (styleEl) {
      styleEl.remove();
    }

    const custom = theme.customColors;
    if (custom?.enabled) {
      root.style.setProperty('--bg-base', custom.background);
      const bgRgb = hexToRgbTriplet(custom.background);
      if (bgRgb) {
        root.style.setProperty('--bg-base-rgb', bgRgb);
      }
      root.style.setProperty('--accent-2', custom.accentSecondary);
      root.style.setProperty('--text-primary', custom.textPrimary);
      root.style.setProperty('--text-secondary', custom.textSecondary);
      root.style.setProperty(
        '--text-muted',
        `color-mix(in oklab, ${custom.textSecondary} 72%, ${custom.background})`
      );

      const surfaceRgb = hexToRgbTriplet(custom.surface);
      if (surfaceRgb) {
        root.style.setProperty('--surface-rgb', surfaceRgb);
        root.style.setProperty('--surface-2-rgb', surfaceRgb);
      }

      const borderRgb = hexToRgbTriplet(custom.border);
      if (borderRgb) {
        root.style.setProperty('--border-subtle', `rgba(${borderRgb}, 0.16)`);
        root.style.setProperty('--border-strong', `rgba(${borderRgb}, 0.32)`);
      }
    } else {
      root.style.removeProperty('--bg-base');
      root.style.removeProperty('--bg-base-rgb');
      root.style.removeProperty('--accent-2');
      root.style.removeProperty('--surface-rgb');
      root.style.removeProperty('--surface-2-rgb');
      root.style.removeProperty('--text-primary');
      root.style.removeProperty('--text-secondary');
      root.style.removeProperty('--text-muted');
      root.style.removeProperty('--border-subtle');
      root.style.removeProperty('--border-strong');
    }

    return () => {
      mql.removeEventListener('change', onSchemeChange);
    };
  }, [config.theme]);

  // Keyboard shortcuts: Ctrl+E (Edit Mode) & Ctrl+Shift+B (Cycle Top Bar Mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setEditMode((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setConfig((prev) => {
          const cur: TopBarMode =
            prev.theme.topBarMode ?? (prev.theme.showTopBar ? 'visible' : 'hidden');
          const next: TopBarMode =
            cur === 'visible' ? 'auto-hide' : cur === 'auto-hide' ? 'hidden' : 'visible';
          return {
            ...prev,
            theme: {
              ...prev.theme,
              topBarMode: next,
              showTopBar: next !== 'hidden',
            },
          };
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activePage = useMemo(() => {
    return config.pages.find((p) => p.id === config.activePageId) ?? config.pages[0];
  }, [config.pages, config.activePageId]);

  const activeSettingsWidget = useMemo(
    () => activePage.widgets.find((w) => w.id === settingsWidgetId) ?? null,
    [activePage.widgets, settingsWidgetId]
  );

  const updateActivePageWidgets = (
    updater: (widgets: WidgetInstance[]) => WidgetInstance[]
  ) => {
    setConfig((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === activePage.id ? { ...p, widgets: updater(p.widgets) } : p
      ),
    }));
  };

  const handleAddWidget = (type: WidgetType) => {
    const def = getWidgetDefinition(type);
    updateActivePageWidgets((widgets) => {
      const pos = findNextOpenPosition(widgets, def.defaultSize.w, def.defaultSize.h);
      const instance: WidgetInstance = {
        id: `w-${type}-${Date.now()}`,
        type,
        title: def.name,
        x: pos.x,
        y: pos.y,
        w: def.defaultSize.w,
        h: def.defaultSize.h,
        config: def.defaultConfig(),
      };
      return [...widgets, instance];
    });
  };

  const handleDuplicateWidget = (widgetId: string) => {
    updateActivePageWidgets((widgets) => {
      const orig = widgets.find((w) => w.id === widgetId);
      if (!orig) return widgets;
      const pos = findNextOpenPosition(widgets, orig.w, orig.h);
      const copy: WidgetInstance = {
        ...orig,
        id: `w-${orig.type}-${Date.now()}`,
        title: `${orig.title} (Copy)`,
        x: pos.x,
        y: pos.y,
        config: JSON.parse(JSON.stringify(orig.config)),
      };
      return [...widgets, copy];
    });
  };

  const handleRemoveWidget = (widgetId: string) => {
    updateActivePageWidgets((widgets) => widgets.filter((w) => w.id !== widgetId));
  };

  const handleUpdateWidget = (widgetId: string, partial: Partial<WidgetInstance>) => {
    updateActivePageWidgets((widgets) =>
      widgets.map((w) => (w.id === widgetId ? { ...w, ...partial } : w))
    );
  };

  const handleUpdateWidgetConfig = (
    widgetId: string,
    partial: Record<string, unknown>
  ) => {
    updateActivePageWidgets((widgets) =>
      widgets.map((w) =>
        w.id === widgetId
          ? { ...w, config: { ...w.config, ...partial } as WidgetInstance['config'] }
          : w
      )
    );
  };

  const handleAddPage = (name: string) => {
    const id = `page-${Date.now()}`;
    setConfig((prev) => ({
      ...prev,
      activePageId: id,
      pages: [...prev.pages, { id, name, icon: 'layout', widgets: [] }],
    }));
  };

  const handleRenamePage = (pageId: string, name: string) => {
    setConfig((prev) => ({
      ...prev,
      pages: prev.pages.map((p) => (p.id === pageId ? { ...p, name } : p)),
    }));
  };

  const handleDeletePage = (pageId: string) => {
    setConfig((prev) => {
      if (prev.pages.length <= 1) return prev;
      const remaining = prev.pages.filter((p) => p.id !== pageId);
      return {
        ...prev,
        activePageId:
          prev.activePageId === pageId ? remaining[0].id : prev.activePageId,
        pages: remaining,
      };
    });
  };

  const handleUpdateTheme = (partial: Partial<ThemeConfig>) => {
    setConfig((prev) => ({
      ...prev,
      theme: { ...prev.theme, ...partial },
    }));
  };

  const handleUpdateAi = (partial: Partial<AiGlobalSettings>) => {
    setConfig((prev) => ({
      ...prev,
      ai: { ...prev.ai, ...partial },
    }));
  };

  const handleUpdateSync = (partial: Partial<SyncSettingsConfig>) => {
    skipNextAutoPushRef.current = true;
    setConfig((prev) => ({
      ...prev,
      sync: { ...prev.sync, ...partial },
    }));
  };

  const handleUpdateWindow = (partial: Partial<WindowSettingsConfig>) => {
    setConfig((prev) => {
      const nextWin = { ...prev.window, ...partial };
      // Entering dock mode turns on alwaysOnTop by default unless explicitly specified
      if (prev.window.mode !== 'dock' && partial.mode === 'dock' && partial.alwaysOnTop === undefined) {
        nextWin.alwaysOnTop = true;
      }
      bridge.applyWindowSettings(nextWin).then(setDockState).catch(() => {});
      return {
        ...prev,
        window: nextWin,
      };
    });
  };

  const handleWindowAction = (action: 'minimize' | 'maximize' | 'close') => {
    bridge.windowAction(action).then((res) => {
      if (res) setDockState(res);
    }).catch(() => {});
  };

  // App state summary exposed to Lifeboard AI
  const appStateForAi = useMemo<AppStateSummaryForAi>(
    () => ({
      userName: config.theme.userName,
      activePageName: activePage.name,
      pages: config.pages.map((p) => ({
        id: p.id,
        name: p.name,
        widgetCount: p.widgets.length,
      })),
      activeWidgets: activePage.widgets.map((w) => ({
        id: w.id,
        type: w.type,
        title: w.title,
        x: w.x,
        y: w.y,
        w: w.w,
        h: w.h,
        hidden: w.hidden,
        hideHeader: w.hideHeader,
        customAccent: w.customAccent,
        configSummary: summarizeWidgetConfigForAi(w),
      })),
      themePresetId: config.theme.presetId,
      colorMode: config.theme.colorMode,
      accentColor: config.theme.accentColor,
      backgroundStyle: config.theme.backgroundStyle,
      uiStyle: config.theme.uiStyle ?? 'glass',
      fontFamily: config.theme.fontFamily ?? 'system',
      ambientSceneType: config.theme.ambientScene?.type ?? 'none',
      hasCustomCss: Boolean(config.theme.customCss?.trim()),
      glassIntensity: config.theme.glassIntensity ?? 'frosted',
      glassBlur: config.theme.glassBlur,
      windowOpacity: config.theme.windowOpacity ?? 0.76,
      cardOpacity: config.theme.cardOpacity,
      borderRadius: config.theme.borderRadius,
      gridGap: config.theme.gridGap,
      rowHeight: config.theme.rowHeight,
      fontScale: config.theme.fontScale,
      topBarMode: config.theme.topBarMode ?? (config.theme.showTopBar ? 'visible' : 'hidden'),
      customColors: config.theme.customColors,
      windowMode: config.window.mode,
      alwaysOnTop: config.window.alwaysOnTop,
      minimizeToDock: Boolean(config.window.minimizeToDock),
      dockEdge: config.window.dockEdge,
      dockPinned: config.window.dockPinned,
      dockAutoCollapse: config.window.dockAutoCollapse,
    }),
    [activePage, config.pages, config.theme, config.window]
  );

  // Full app-control action executor invoked when Lifeboard AI performs actions
  const executeAiActions = useCallback(
    async (actions: LifeboardAiAction[]): Promise<AiActionExecutionLog[]> => {
      const logs: AiActionExecutionLog[] = [];
      let working: AppConfig = JSON.parse(JSON.stringify(configRef.current)) as AppConfig;
      let windowChanged = false;
      const validWidgetTypes = new Set(WIDGET_DEFINITIONS.map((d) => d.type));

      const getActivePageObj = () =>
        working.pages.find((p) => p.id === working.activePageId) ?? working.pages[0];

      const findOrCreateTasksWidget = (widgetId?: string): WidgetInstance => {
        const page = getActivePageObj();
        let target = widgetId
          ? page.widgets.find((w) => w.id === widgetId && w.type === 'tasks')
          : page.widgets.find((w) => w.type === 'tasks');
        if (!target) {
          const def = getWidgetDefinition('tasks');
          const pos = findNextOpenPosition(page.widgets, def.defaultSize.w, def.defaultSize.h);
          target = {
            id: `w-tasks-${Date.now()}`,
            type: 'tasks',
            title: def.name,
            x: pos.x,
            y: pos.y,
            w: def.defaultSize.w,
            h: def.defaultSize.h,
            config: def.defaultConfig(),
          };
          page.widgets.push(target);
        }
        return target;
      };

      for (const act of actions) {
        try {
          if (act.action === 'add_task') {
            const title = String(act.title ?? '').trim();
            if (!title) continue;
            const target = findOrCreateTasksWidget(
              typeof act.widgetId === 'string' ? act.widgetId : undefined
            );
            const cfg = target.config as TasksWidgetConfig;
            const prioRaw = String(act.priority ?? 'medium').toLowerCase();
            const priority: TaskPriority =
              prioRaw === 'high' || prioRaw === 'low' ? prioRaw : 'medium';
            const newItem: TaskItem = {
              id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              title,
              done: false,
              priority,
              dueDate:
                typeof act.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(act.dueDate)
                  ? act.dueDate
                  : undefined,
              category: typeof act.category === 'string' ? act.category.trim() || undefined : undefined,
              createdAt: new Date().toISOString(),
              addedBy: 'ai',
            };
            cfg.items = [newItem, ...(cfg.items ?? [])];
            emitActivity({ kind: 'task-added', widgetType: 'tasks', title });
            logs.push({
              action: act.action,
              ok: true,
              summary: `Added task "${title}" (${priority})`,
            });
          } else if (act.action === 'complete_task' || act.action === 'remove_task') {
            const page = getActivePageObj();
            const taskWidgets = page.widgets.filter((w) => w.type === 'tasks');
            const targetWidget =
              (typeof act.widgetId === 'string'
                ? taskWidgets.find((w) => w.id === act.widgetId)
                : taskWidgets[0]) ?? null;
            if (!targetWidget) {
              logs.push({ action: act.action, ok: false, summary: 'No Tasks widget found on this page.' });
              continue;
            }
            const cfg = targetWidget.config as TasksWidgetConfig;
            const taskId = typeof act.taskId === 'string' ? act.taskId.trim() : '';
            const matchText = typeof act.matchText === 'string' ? act.matchText.trim().toLowerCase() : '';
            const idx = (cfg.items ?? []).findIndex(
              (it) =>
                (taskId && it.id === taskId) ||
                (matchText && it.title.toLowerCase().includes(matchText))
            );
            if (idx < 0) {
              logs.push({
                action: act.action,
                ok: false,
                summary: `Could not find task matching "${matchText || taskId}".`,
              });
              continue;
            }
            const matched = cfg.items[idx];
            if (act.action === 'remove_task') {
              cfg.items.splice(idx, 1);
              logs.push({ action: act.action, ok: true, summary: `Removed task "${matched.title}"` });
            } else {
              const doneVal = typeof act.done === 'boolean' ? act.done : true;
              matched.done = doneVal;
              if (doneVal) {
                emitActivity({ kind: 'task-completed', widgetType: 'tasks', title: matched.title });
              }
              logs.push({
                action: act.action,
                ok: true,
                summary: `${doneVal ? 'Completed' : 'Reopened'} task "${matched.title}"`,
              });
            }
          } else if (act.action === 'clear_completed_tasks') {
            const page = getActivePageObj();
            const target = page.widgets.find(
              (w) =>
                w.type === 'tasks' &&
                (!act.widgetId || w.id === String(act.widgetId))
            );
            if (target) {
              const cfg = target.config as TasksWidgetConfig;
              const before = cfg.items.length;
              cfg.items = cfg.items.filter((i) => !i.done);
              logs.push({
                action: act.action,
                ok: true,
                summary: `Cleared ${before - cfg.items.length} completed task(s)`,
              });
            }
          } else if (act.action === 'add_widget') {
            const type = String(act.type ?? '') as WidgetType;
            if (!validWidgetTypes.has(type)) {
              logs.push({ action: act.action, ok: false, summary: `Unknown widget type "${type}".` });
              continue;
            }
            const page = getActivePageObj();
            const def = getWidgetDefinition(type);
            const wVal =
              typeof act.w === 'number' && Number.isFinite(act.w)
                ? Math.max(1, Math.min(12, Math.round(act.w)))
                : def.defaultSize.w;
            const hVal =
              typeof act.h === 'number' && Number.isFinite(act.h)
                ? Math.max(1, Math.min(12, Math.round(act.h)))
                : def.defaultSize.h;
            const pos = findNextOpenPosition(page.widgets, wVal, hVal);
            const xVal =
              typeof act.x === 'number' && Number.isFinite(act.x)
                ? Math.max(0, Math.min(12 - wVal, Math.round(act.x)))
                : pos.x;
            const yVal =
              typeof act.y === 'number' && Number.isFinite(act.y)
                ? Math.max(0, Math.round(act.y))
                : pos.y;
            const title =
              typeof act.title === 'string' && act.title.trim() ? act.title.trim() : def.name;
            const customAccent =
              typeof act.customAccent === 'string' && /^#[0-9a-f]{6}$/i.test(act.customAccent)
                ? act.customAccent
                : undefined;

            const baseCfg = def.defaultConfig() as unknown as Record<string, unknown>;
            const { next: mergedCfg, summaryParts } = applyWidgetConfigMutation(
              type,
              baseCfg,
              act.config && typeof act.config === 'object'
                ? (act.config as Record<string, unknown>)
                : undefined,
              act.appendTo && typeof act.appendTo === 'object'
                ? (act.appendTo as Record<string, unknown>)
                : undefined
            );

            // Auto-geocode Weather location if AI provided locationName without coordinates
            if (
              type === 'weather' &&
              typeof mergedCfg.locationName === 'string' &&
              mergedCfg.locationName.trim() &&
              !(act.config && typeof (act.config as Record<string, unknown>).latitude === 'number')
            ) {
              try {
                const geo = await bridge.searchWeatherLocations(mergedCfg.locationName.trim());
                if (geo[0]) {
                  mergedCfg.locationName = [geo[0].name, geo[0].admin1, geo[0].country]
                    .filter(Boolean)
                    .join(', ');
                  mergedCfg.latitude = geo[0].latitude;
                  mergedCfg.longitude = geo[0].longitude;
                }
              } catch {
                // keep provided/default coordinates
              }
            }

            page.widgets.push({
              id: `w-${type}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              type,
              title,
              x: xVal,
              y: yVal,
              w: wVal,
              h: hVal,
              hideHeader: typeof act.hideHeader === 'boolean' ? act.hideHeader : undefined,
              customAccent,
              config: mergedCfg as unknown as WidgetInstance['config'],
            });
            logs.push({
              action: act.action,
              ok: true,
              summary:
                summaryParts.length > 0
                  ? `Added "${title}" widget (${summaryParts.join(', ')})`
                  : `Added "${title}" widget`,
            });
          } else if (act.action === 'configure_widget' || act.action === 'update_widget') {
            const page = getActivePageObj();
            const idStr = typeof act.widgetId === 'string' ? act.widgetId.trim() : '';
            const titleMatch =
              typeof act.titleMatch === 'string' ? act.titleMatch.trim().toLowerCase() : '';
            const typeMatch = typeof act.type === 'string' ? act.type.trim().toLowerCase() : '';
            const target = page.widgets.find(
              (w) =>
                (idStr && w.id === idStr) ||
                (titleMatch && w.title.toLowerCase().includes(titleMatch)) ||
                (typeMatch && w.type.toLowerCase() === typeMatch)
            );
            if (!target) {
              logs.push({ action: act.action, ok: false, summary: 'Widget not found to update.' });
              continue;
            }
            const changes: string[] = [];
            if (typeof act.title === 'string' && act.title.trim()) {
              target.title = act.title.trim();
              changes.push(`title "${target.title}"`);
            }
            if (typeof act.w === 'number' && Number.isFinite(act.w)) {
              target.w = Math.max(1, Math.min(12, Math.round(act.w)));
              changes.push(`size ${target.w}×${target.h}`);
            }
            if (typeof act.h === 'number' && Number.isFinite(act.h)) {
              target.h = Math.max(1, Math.min(12, Math.round(act.h)));
              if (!changes.some((c) => c.startsWith('size '))) {
                changes.push(`size ${target.w}×${target.h}`);
              }
            }
            if (typeof act.x === 'number' && Number.isFinite(act.x)) {
              target.x = Math.max(0, Math.min(12 - target.w, Math.round(act.x)));
              changes.push(`pos (${target.x},${target.y})`);
            } else if (target.x + target.w > 12) {
              target.x = Math.max(0, 12 - target.w);
            }
            if (typeof act.y === 'number' && Number.isFinite(act.y)) {
              target.y = Math.max(0, Math.round(act.y));
              if (!changes.some((c) => c.startsWith('pos '))) {
                changes.push(`pos (${target.x},${target.y})`);
              }
            }
            if (typeof act.hidden === 'boolean') {
              target.hidden = act.hidden;
              changes.push(act.hidden ? 'hidden' : 'shown');
            }
            if (typeof act.hideHeader === 'boolean') {
              target.hideHeader = act.hideHeader;
              changes.push(act.hideHeader ? 'header hidden' : 'header shown');
            }
            if (typeof act.customAccent === 'string') {
              const trimmed = act.customAccent.trim();
              if (!trimmed) {
                target.customAccent = undefined;
                changes.push('accent reset');
              } else if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
                target.customAccent = trimmed;
                changes.push(`accent ${trimmed}`);
              }
            }

            const hasConfigPatch = act.config && typeof act.config === 'object';
            const hasAppend = act.appendTo && typeof act.appendTo === 'object';
            const hasRemove = act.removeFrom && typeof act.removeFrom === 'object';
            if (hasConfigPatch || hasAppend || hasRemove) {
              const { next: updatedCfg, summaryParts } = applyWidgetConfigMutation(
                target.type,
                target.config as unknown as Record<string, unknown>,
                hasConfigPatch ? (act.config as Record<string, unknown>) : undefined,
                hasAppend ? (act.appendTo as Record<string, unknown>) : undefined,
                hasRemove ? (act.removeFrom as Record<string, unknown>) : undefined
              );

              if (
                target.type === 'weather' &&
                hasConfigPatch &&
                typeof (act.config as Record<string, unknown>).locationName === 'string' &&
                typeof (act.config as Record<string, unknown>).latitude !== 'number'
              ) {
                try {
                  const geo = await bridge.searchWeatherLocations(
                    String((act.config as Record<string, unknown>).locationName).trim()
                  );
                  if (geo[0]) {
                    updatedCfg.locationName = [geo[0].name, geo[0].admin1, geo[0].country]
                      .filter(Boolean)
                      .join(', ');
                    updatedCfg.latitude = geo[0].latitude;
                    updatedCfg.longitude = geo[0].longitude;
                  }
                } catch {
                  // ignore geocoding failure
                }
              }

              if (target.type === 'pet') {
                updatedCfg.lastAiActionAt = new Date().toISOString();
                if (!updatedCfg.lastAiMessage) {
                  updatedCfg.lastAiMessage = `Ooh, love the new look & treats!`;
                }
              }

              target.config = updatedCfg as unknown as WidgetInstance['config'];
              if (summaryParts.length > 0) {
                changes.push(...summaryParts);
              }
            }

            logs.push({
              action: act.action,
              ok: true,
              summary:
                changes.length > 0
                  ? `Updated "${target.title}": ${changes.join(', ')}`
                  : `Updated "${target.title}"`,
            });
          } else if (act.action === 'arrange_layout') {
            const page = getActivePageObj();
            const explicit = Array.isArray(act.widgets)
              ? (act.widgets as Array<Record<string, unknown>>)
              : [];

            if (explicit.length > 0) {
              let updatedCount = 0;
              for (const spec of explicit) {
                const idStr = typeof spec.widgetId === 'string' ? spec.widgetId.trim() : '';
                const titleMatch =
                  typeof spec.titleMatch === 'string' ? spec.titleMatch.trim().toLowerCase() : '';
                const typeMatch = typeof spec.type === 'string' ? spec.type.trim().toLowerCase() : '';
                const target = page.widgets.find(
                  (w) =>
                    (idStr && w.id === idStr) ||
                    (titleMatch && w.title.toLowerCase().includes(titleMatch)) ||
                    (typeMatch && w.type.toLowerCase() === typeMatch)
                );
                if (!target) continue;
                if (typeof spec.w === 'number' && Number.isFinite(spec.w)) {
                  target.w = Math.max(1, Math.min(12, Math.round(spec.w)));
                }
                if (typeof spec.h === 'number' && Number.isFinite(spec.h)) {
                  target.h = Math.max(1, Math.min(12, Math.round(spec.h)));
                }
                if (typeof spec.x === 'number' && Number.isFinite(spec.x)) {
                  target.x = Math.max(0, Math.min(12 - target.w, Math.round(spec.x)));
                } else if (target.x + target.w > 12) {
                  target.x = Math.max(0, 12 - target.w);
                }
                if (typeof spec.y === 'number' && Number.isFinite(spec.y)) {
                  target.y = Math.max(0, Math.round(spec.y));
                }
                if (typeof spec.hidden === 'boolean') {
                  target.hidden = spec.hidden;
                }
                if (typeof spec.hideHeader === 'boolean') {
                  target.hideHeader = spec.hideHeader;
                }
                if (typeof spec.customAccent === 'string') {
                  const trimmed = spec.customAccent.trim();
                  if (!trimmed) {
                    target.customAccent = undefined;
                  } else if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
                    target.customAccent = trimmed;
                  }
                }
                updatedCount += 1;
              }
              logs.push({
                action: act.action,
                ok: updatedCount > 0,
                summary:
                  updatedCount > 0
                    ? `Rearranged ${updatedCount} widget(s) on "${page.name}"`
                    : 'No matching widgets found to rearrange.',
              });
            } else {
              const strategy = String(act.strategy ?? 'compact').toLowerCase();
              const visible = page.widgets.filter((w) => !w.hidden);
              const placed: WidgetInstance[] = [];

              if (strategy === 'focus-ai') {
                const aiWidget = visible.find((w) => w.type === 'ai-chat');
                if (aiWidget) {
                  aiWidget.x = 8;
                  aiWidget.y = 0;
                  aiWidget.w = 4;
                  aiWidget.h = Math.max(6, aiWidget.h);
                  placed.push(aiWidget);
                }
                for (const w of visible) {
                  if (w === aiWidget) continue;
                  w.w = Math.min(w.w, 8);
                  if (w.w > 4 && w.w < 8) w.w = 4;
                  const pos = findNextOpenPosition(placed, w.w, w.h);
                  w.x = pos.x;
                  w.y = pos.y;
                  placed.push(w);
                }
              } else {
                const forcedW =
                  strategy === 'two-column' ? 6 : strategy === 'three-column' ? 4 : null;
                for (const w of visible) {
                  if (forcedW !== null) w.w = forcedW;
                  const pos = findNextOpenPosition(placed, w.w, w.h);
                  w.x = pos.x;
                  w.y = pos.y;
                  placed.push(w);
                }
              }

              logs.push({
                action: act.action,
                ok: true,
                summary: `Arranged "${page.name}" using ${strategy} layout (${visible.length} widgets)`,
              });
            }
          } else if (act.action === 'remove_widget') {
            const page = getActivePageObj();
            const idStr = typeof act.widgetId === 'string' ? act.widgetId.trim() : '';
            const titleMatch =
              typeof act.titleMatch === 'string' ? act.titleMatch.trim().toLowerCase() : '';
            const idx = page.widgets.findIndex(
              (w) =>
                (idStr && w.id === idStr) ||
                (titleMatch && w.title.toLowerCase().includes(titleMatch))
            );
            if (idx >= 0) {
              const removed = page.widgets[idx];
              page.widgets.splice(idx, 1);
              logs.push({ action: act.action, ok: true, summary: `Removed "${removed.title}" widget` });
            } else {
              logs.push({ action: act.action, ok: false, summary: 'Widget not found to remove.' });
            }
          } else if (act.action === 'add_page') {
            const name = String(act.name ?? '').trim();
            if (name) {
              const id = `page-${Date.now()}`;
              working.pages.push({ id, name, icon: 'layout', widgets: [] });
              working.activePageId = id;
              logs.push({ action: act.action, ok: true, summary: `Created and switched to page "${name}"` });
            }
          } else if (act.action === 'switch_page') {
            const name = String(act.name ?? '').trim().toLowerCase();
            const found = working.pages.find((p) => p.name.toLowerCase() === name || p.name.toLowerCase().includes(name));
            if (found) {
              working.activePageId = found.id;
              logs.push({ action: act.action, ok: true, summary: `Switched to page "${found.name}"` });
            } else {
              logs.push({ action: act.action, ok: false, summary: `Page "${act.name}" not found.` });
            }
          } else if (act.action === 'set_theme') {
            const isHex = (v: unknown): v is string =>
              typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim());
            const clamp = (v: number, min: number, max: number) =>
              Math.max(min, Math.min(max, v));
            const changedLabels: string[] = [];

            if (typeof act.userName === 'string') {
              working.theme.userName = act.userName.trim();
              changedLabels.push(
                working.theme.userName ? `name "${working.theme.userName}"` : 'cleared name'
              );
            }

            if (typeof act.presetId === 'string') {
              const preset = THEME_PRESETS.find((p) => p.id === act.presetId);
              if (preset) {
                working.theme = {
                  ...working.theme,
                  presetId: preset.id,
                  ...preset.values,
                  uiStyle: 'glass',
                  fontFamily: 'system',
                  ambientScene: { type: 'none' },
                  customCss: '',
                  customColors: {
                    ...working.theme.customColors,
                    enabled: false,
                    background: preset.swatch[0],
                    accentSecondary: preset.swatch[2],
                  },
                };
                changedLabels.push(`preset "${preset.name}"`);
              }
            }
            const validUiStyles = new Set<UiStylePreset>([
              'glass',
              'solid',
              'neobrutal',
              'retro-terminal',
              'minimal',
              'cozy-paper',
              'neon-cyber',
            ]);
            if (typeof act.uiStyle === 'string' && validUiStyles.has(act.uiStyle as UiStylePreset)) {
              working.theme.uiStyle = act.uiStyle as UiStylePreset;
              working.theme.presetId = 'custom';
              if (act.uiStyle === 'solid' || act.uiStyle === 'neobrutal' || act.uiStyle === 'cozy-paper') {
                if (typeof act.windowOpacity !== 'number') working.theme.windowOpacity = 1;
                if (typeof act.cardOpacity !== 'number') working.theme.cardOpacity = 0.98;
                if (typeof act.glassBlur !== 'number') working.theme.glassBlur = 0;
              }
              changedLabels.push(`${act.uiStyle} style`);
            }
            const validFonts = new Set<FontFamilyPreset>(['system', 'rounded', 'serif', 'mono']);
            if (typeof act.fontFamily === 'string' && validFonts.has(act.fontFamily as FontFamilyPreset)) {
              working.theme.fontFamily = act.fontFamily as FontFamilyPreset;
              changedLabels.push(`${act.fontFamily} font`);
            }
            if (act.ambientScene !== undefined) {
              const validScenes = new Set<AmbientSceneType>([
                'none',
                'leaves',
                'petals',
                'snow',
                'rain',
                'fireflies',
                'stars',
                'bubbles',
                'embers',
                'matrix',
                'custom-particles',
              ]);
              const validShapes = new Set<ParticleShape>([
                'leaf',
                'petal',
                'circle',
                'star',
                'diamond',
                'spark',
                'line',
                'emoji',
              ]);
              if (typeof act.ambientScene === 'string' && validScenes.has(act.ambientScene as AmbientSceneType)) {
                working.theme.ambientScene = { type: act.ambientScene as AmbientSceneType };
                changedLabels.push(`scene: ${act.ambientScene}`);
              } else if (act.ambientScene && typeof act.ambientScene === 'object') {
                const sc = act.ambientScene as Record<string, unknown>;
                const sceneType =
                  typeof sc.type === 'string' && validScenes.has(sc.type as AmbientSceneType)
                    ? (sc.type as AmbientSceneType)
                    : 'custom-particles';
                const nextScene: AmbientSceneConfig = { type: sceneType };
                if (Array.isArray(sc.colors)) {
                  const cleanColors = sc.colors
                    .map((c) => String(c ?? '').trim())
                    .filter((c) => /^#[0-9a-f]{3,8}$/i.test(c) || /^rgba?\(/i.test(c))
                    .slice(0, 10);
                  if (cleanColors.length > 0) nextScene.colors = cleanColors;
                }
                if (Array.isArray(sc.emojis)) {
                  const cleanEmojis = sc.emojis
                    .map((e) => String(e ?? '').trim().slice(0, 6))
                    .filter(Boolean)
                    .slice(0, 10);
                  if (cleanEmojis.length > 0) nextScene.emojis = cleanEmojis;
                }
                if (typeof sc.shape === 'string' && validShapes.has(sc.shape as ParticleShape)) {
                  nextScene.shape = sc.shape as ParticleShape;
                }
                if (typeof sc.count === 'number' && Number.isFinite(sc.count)) {
                  nextScene.count = Math.round(clamp(sc.count, 10, 160));
                }
                if (typeof sc.speed === 'number' && Number.isFinite(sc.speed)) {
                  nextScene.speed = Number(clamp(sc.speed, 0.2, 3).toFixed(2));
                }
                if (typeof sc.size === 'number' && Number.isFinite(sc.size)) {
                  nextScene.size = Math.round(clamp(sc.size, 4, 36));
                }
                if (
                  sc.direction === 'down' ||
                  sc.direction === 'up' ||
                  sc.direction === 'left' ||
                  sc.direction === 'right' ||
                  sc.direction === 'float'
                ) {
                  nextScene.direction = sc.direction;
                }
                if (typeof sc.sway === 'number' && Number.isFinite(sc.sway)) {
                  nextScene.sway = Number(clamp(sc.sway, 0, 2).toFixed(2));
                }
                if (typeof sc.opacity === 'number' && Number.isFinite(sc.opacity)) {
                  nextScene.opacity = Number(clamp(sc.opacity, 0.15, 1).toFixed(2));
                }
                working.theme.ambientScene = nextScene;
                changedLabels.push(`scene: ${sceneType}`);
              }
            }
            if (typeof act.customCss === 'string') {
              working.theme.customCss = sanitizeCustomCss(act.customCss);
              changedLabels.push(working.theme.customCss.trim() ? 'custom CSS redesign' : 'cleared custom CSS');
            }
            if (act.colorMode === 'dark' || act.colorMode === 'light' || act.colorMode === 'system') {
              working.theme.colorMode = act.colorMode;
              changedLabels.push(`${act.colorMode} mode`);
            }
            if (isHex(act.accentColor)) {
              working.theme.accentColor = act.accentColor.trim();
              changedLabels.push(`accent ${working.theme.accentColor}`);
            }
            if (
              act.backgroundStyle === 'mesh' ||
              act.backgroundStyle === 'aurora' ||
              act.backgroundStyle === 'dots' ||
              act.backgroundStyle === 'solid'
            ) {
              working.theme.backgroundStyle = act.backgroundStyle;
              changedLabels.push(`${act.backgroundStyle} background`);
            }
            if (
              act.glassIntensity === 'standard' ||
              act.glassIntensity === 'frosted' ||
              act.glassIntensity === 'liquid'
            ) {
              working.theme.glassIntensity = act.glassIntensity;
              changedLabels.push(`${act.glassIntensity} glass`);
            }
            if (typeof act.glassBlur === 'number' && Number.isFinite(act.glassBlur)) {
              working.theme.glassBlur = Math.round(clamp(act.glassBlur, 0, 36));
              changedLabels.push(`blur ${working.theme.glassBlur}px`);
            }
            if (typeof act.windowOpacity === 'number' && Number.isFinite(act.windowOpacity)) {
              working.theme.windowOpacity = Number(clamp(act.windowOpacity, 0.25, 1).toFixed(2));
              changedLabels.push(`window opacity ${Math.round(working.theme.windowOpacity * 100)}%`);
            }
            if (typeof act.cardOpacity === 'number' && Number.isFinite(act.cardOpacity)) {
              working.theme.cardOpacity = Number(clamp(act.cardOpacity, 0.22, 0.98).toFixed(2));
              changedLabels.push(`card opacity ${Math.round(working.theme.cardOpacity * 100)}%`);
            }
            if (typeof act.borderRadius === 'number' && Number.isFinite(act.borderRadius)) {
              working.theme.borderRadius = Math.round(clamp(act.borderRadius, 0, 28));
              changedLabels.push(`radius ${working.theme.borderRadius}px`);
            }
            if (typeof act.gridGap === 'number' && Number.isFinite(act.gridGap)) {
              working.theme.gridGap = Math.round(clamp(act.gridGap, 8, 28));
              changedLabels.push(`grid gap ${working.theme.gridGap}px`);
            }
            if (typeof act.rowHeight === 'number' && Number.isFinite(act.rowHeight)) {
              working.theme.rowHeight = Math.round(clamp(act.rowHeight, 64, 120));
              changedLabels.push(`row height ${working.theme.rowHeight}px`);
            }
            if (typeof act.fontScale === 'number' && Number.isFinite(act.fontScale)) {
              working.theme.fontScale = Number(clamp(act.fontScale, 0.85, 1.2).toFixed(2));
              changedLabels.push(`font scale ${Math.round(working.theme.fontScale * 100)}%`);
            }
            if (
              act.topBarMode === 'visible' ||
              act.topBarMode === 'auto-hide' ||
              act.topBarMode === 'hidden'
            ) {
              working.theme.topBarMode = act.topBarMode;
              working.theme.showTopBar = act.topBarMode !== 'hidden';
              changedLabels.push(`top bar ${act.topBarMode}`);
            } else if (typeof act.showTopBar === 'boolean') {
              working.theme.showTopBar = act.showTopBar;
              working.theme.topBarMode = act.showTopBar ? 'visible' : 'hidden';
              changedLabels.push(`top bar ${working.theme.topBarMode}`);
            }
            if (act.customColors && typeof act.customColors === 'object') {
              const cc = act.customColors as Record<string, unknown>;
              const nextCustom = { ...working.theme.customColors };
              let anyColorSet = false;
              const colorFields = [
                'background',
                'surface',
                'accentSecondary',
                'textPrimary',
                'textSecondary',
                'border',
              ] as const;
              for (const field of colorFields) {
                if (isHex(cc[field])) {
                  nextCustom[field] = (cc[field] as string).trim();
                  anyColorSet = true;
                }
              }
              if (typeof cc.enabled === 'boolean') {
                nextCustom.enabled = cc.enabled;
              } else if (anyColorSet) {
                nextCustom.enabled = true;
              }
              if (nextCustom.enabled) {
                working.theme.presetId = 'custom';
              }
              working.theme.customColors = nextCustom;
              changedLabels.push(nextCustom.enabled ? 'custom color palette' : 'preset colors');
            }
            logs.push({
              action: act.action,
              ok: true,
              summary:
                changedLabels.length > 0
                  ? `Updated UI look: ${changedLabels.join(', ')}`
                  : 'Updated Lifeboard theme settings',
            });
            emitActivity({ kind: 'theme-changed', title: 'Theme updated' });
          } else if (act.action === 'set_window_mode') {
            if (act.mode === 'full' || act.mode === 'dock') {
              working.window.mode = act.mode;
              if (act.mode === 'dock' && act.alwaysOnTop === undefined) {
                working.window.alwaysOnTop = true;
              }
            }
            if (typeof act.alwaysOnTop === 'boolean') working.window.alwaysOnTop = act.alwaysOnTop;
            if (typeof act.minimizeToDock === 'boolean') {
              working.window.minimizeToDock = act.minimizeToDock;
            }
            if (act.dockEdge === 'left' || act.dockEdge === 'right' || act.dockEdge === 'bottom') {
              working.window.dockEdge = act.dockEdge;
            }
            if (typeof act.dockPinned === 'boolean') working.window.dockPinned = act.dockPinned;
            if (typeof act.dockAutoCollapse === 'boolean') {
              working.window.dockAutoCollapse = act.dockAutoCollapse;
            }
            if (typeof act.dockExpandedWidth === 'number' && Number.isFinite(act.dockExpandedWidth)) {
              working.window.dockExpandedWidth = Math.max(380, Math.min(1100, Math.round(act.dockExpandedWidth)));
            }
            if (typeof act.dockExpandedHeight === 'number' && Number.isFinite(act.dockExpandedHeight)) {
              working.window.dockExpandedHeight = Math.max(320, Math.min(860, Math.round(act.dockExpandedHeight)));
            }
            if (typeof act.dockRailWidth === 'number' && Number.isFinite(act.dockRailWidth)) {
              working.window.dockRailWidth = Math.max(54, Math.min(80, Math.round(act.dockRailWidth)));
            }
            windowChanged = true;
            logs.push({
              action: act.action,
              ok: true,
              summary: `Updated window (${working.window.mode} mode${working.window.alwaysOnTop ? ', always on top' : ''}${working.window.minimizeToDock ? ', minimize to dock' : ''})`,
            });
          } else if (act.action === 'interact_pet') {
            const page = getActivePageObj();
            const idStr = typeof act.widgetId === 'string' ? act.widgetId.trim() : '';
            const petWidget =
              (idStr ? page.widgets.find((w) => w.id === idStr && w.type === 'pet') : undefined) ??
              page.widgets.find((w) => w.type === 'pet') ??
              working.pages.flatMap((p) => p.widgets).find((w) => w.type === 'pet');
            if (!petWidget) {
              logs.push({
                action: act.action,
                ok: false,
                summary: 'No Virtual Pet widget found yet. Add a pet widget first.',
              });
              continue;
            }
            const pCfg = petWidget.config as PetWidgetConfig;
            const cmd = String(act.command ?? 'pet').toLowerCase();
            const clamp100 = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
            const customMsg = typeof act.message === 'string' ? act.message.trim() : '';
            const addXp = (amt: number) => {
              let lv = pCfg.level || 1;
              let xp = (pCfg.xp || 0) + amt;
              while (xp >= Math.max(40, lv * 50)) {
                xp -= Math.max(40, lv * 50);
                lv += 1;
              }
              pCfg.level = lv;
              pCfg.xp = xp;
            };

            let summaryText = `Interacted with ${pCfg.name}`;
            if (cmd === 'feed') {
              const foodQuery = typeof act.foodName === 'string' ? act.foodName.trim().toLowerCase() : '';
              const foods = pCfg.foods ?? [];
              const chosen =
                (foodQuery ? foods.find((f) => f.name.toLowerCase().includes(foodQuery)) : undefined) ??
                foods.find((f) => f.favorite) ??
                foods[0];
              const restore = chosen ? chosen.hungerRestore : 25;
              const joy = chosen ? chosen.happinessBoost : 12;
              const eng = chosen ? (chosen.energyBoost ?? 5) : 5;
              pCfg.isSleeping = false;
              pCfg.hunger = clamp100(pCfg.hunger + restore);
              pCfg.happiness = clamp100(pCfg.happiness + joy);
              pCfg.energy = clamp100(pCfg.energy + eng);
              addXp(12);
              pCfg.lastAiMessage =
                customMsg || (chosen ? `*nom nom* ${chosen.emoji} ${chosen.name}!` : '*nom nom* Yummy!');
              summaryText = `Fed ${pCfg.name}${chosen ? ` ${chosen.emoji} ${chosen.name}` : ''}`;
            } else if (cmd === 'play') {
              const toyQuery = typeof act.toyName === 'string' ? act.toyName.trim().toLowerCase() : '';
              const toys = pCfg.toys ?? [];
              const chosen =
                (toyQuery ? toys.find((t) => t.name.toLowerCase().includes(toyQuery)) : undefined) ??
                toys[0];
              pCfg.isSleeping = false;
              pCfg.happiness = clamp100(pCfg.happiness + (chosen ? chosen.happinessBoost : 20));
              pCfg.energy = clamp100(pCfg.energy - (chosen ? chosen.energyCost : 10));
              addXp(14);
              pCfg.lastAiMessage =
                customMsg || (chosen ? `Playing with ${chosen.emoji} ${chosen.name}!` : 'Wheee!');
              summaryText = `Played with ${pCfg.name}${chosen ? ` (${chosen.emoji} ${chosen.name})` : ''}`;
            } else if (cmd === 'sleep') {
              pCfg.isSleeping = true;
              pCfg.lastAiMessage = customMsg || 'Goodnight... Zzz';
              summaryText = `Tucked ${pCfg.name} in for a nap`;
            } else if (cmd === 'wake') {
              pCfg.isSleeping = false;
              pCfg.lastAiMessage = customMsg || 'Good morning! Ready to play!';
              summaryText = `Woke up ${pCfg.name}`;
            } else if (cmd === 'clean') {
              pCfg.cleanliness = 100;
              pCfg.poopCount = 0;
              pCfg.happiness = clamp100(pCfg.happiness + 6);
              addXp(8);
              pCfg.lastAiMessage = customMsg || 'All sparkling clean!';
              summaryText = `Cleaned ${pCfg.name}'s habitat`;
            } else if (cmd === 'say') {
              pCfg.lastAiMessage = customMsg || '*happy wiggle*';
              summaryText = `${pCfg.name} said "${pCfg.lastAiMessage}"`;
            } else {
              pCfg.happiness = clamp100(pCfg.happiness + 10);
              addXp(6);
              pCfg.lastAiMessage = customMsg || '*happy purr & wiggle*';
              summaryText = `Petted ${pCfg.name}`;
            }

            pCfg.lastTickAt = new Date().toISOString();
            pCfg.lastAiActionAt = new Date().toISOString();
            logs.push({ action: act.action, ok: true, summary: summaryText });
          } else if (act.action === 'create_obsidian_note' || act.action === 'append_obsidian_daily') {
            const obsWidget = working.pages
              .flatMap((p) => p.widgets)
              .find((w) => {
                if (w.type !== 'obsidian') return false;
                const c = w.config as ObsidianWidgetConfig;
                return Boolean(c.vaultPath?.trim() || (c.vaults ?? []).some((v) => v.path?.trim()));
              });
            if (!obsWidget) {
              logs.push({
                action: act.action,
                ok: false,
                summary: 'No configured Obsidian Vault widget found.',
              });
              continue;
            }
            const obsCfg = obsWidget.config as ObsidianWidgetConfig;
            const configuredVaults = (obsCfg.vaults ?? []).filter((v) => v.path?.trim());
            const requestedVault =
              typeof act.vaultName === 'string' ? act.vaultName.trim().toLowerCase() : '';
            const matchedVault =
              (requestedVault
                ? configuredVaults.find((v) => v.name.toLowerCase().includes(requestedVault))
                : undefined) ??
              (obsCfg.activeVaultId && obsCfg.activeVaultId !== 'all'
                ? configuredVaults.find((v) => v.id === obsCfg.activeVaultId)
                : undefined) ??
              configuredVaults[0];
            const targetVaultPath = matchedVault?.path ?? obsCfg.vaultPath;
            const targetQuickFolder = matchedVault?.quickNoteFolder ?? obsCfg.quickNoteFolder;
            const targetDailyFolder = matchedVault?.dailyNotesFolder ?? obsCfg.dailyNotesFolder;

            if (act.action === 'create_obsidian_note') {
              const created = await bridge.createObsidianQuickNote({
                vaultPath: targetVaultPath,
                folder: targetQuickFolder,
                title: String(act.title ?? 'AI Note'),
                content: String(act.content ?? ''),
                tags: Array.isArray(act.tags) ? act.tags.map(String) : undefined,
              });
              logs.push({
                action: act.action,
                ok: true,
                summary: `Created Obsidian note "${created.title}.md"${matchedVault ? ` in ${matchedVault.name}` : ''}`,
              });
            } else {
              const updated = await bridge.appendObsidianDailyNote({
                vaultPath: targetVaultPath,
                dailyFolder: targetDailyFolder,
                text: String(act.text ?? ''),
              });
              logs.push({
                action: act.action,
                ok: true,
                summary: `Appended to Obsidian daily note "${updated.title}.md"${matchedVault ? ` in ${matchedVault.name}` : ''}`,
              });
            }
          } else if (act.action === 'open_url') {
            const url = String(act.url ?? '').trim();
            if (url.startsWith('https://') || url.startsWith('http://')) {
              await bridge.openExternal(url);
              logs.push({ action: act.action, ok: true, summary: `Opened ${url}` });
            }
          }
        } catch (err) {
          logs.push({
            action: act.action,
            ok: false,
            summary: err instanceof Error ? err.message : 'Action failed',
          });
        }
      }

      setConfig(working);
      if (windowChanged) {
        bridge.applyWindowSettings(working.window).then(setDockState).catch(() => {});
      }
      return logs;
    },
    [emitActivity]
  );

  const actionBusValue = useMemo(
    () => ({ appState: appStateForAi, executeAiActions }),
    [appStateForAi, executeAiActions]
  );

  const handleCheckForUpdates = () => {
    setDismissedUpdateVersion(null);
    bridge.checkForUpdates().then(setUpdater).catch(() => {});
  };

  const handleDownloadUpdate = () => {
    bridge.downloadUpdate().then(setUpdater).catch(() => {});
  };

  const handleInstallUpdate = () => {
    void bridge.installUpdateNow();
  };

  const showUpdateBanner = Boolean(
    (updater.phase === 'available' ||
      updater.phase === 'downloading' ||
      updater.phase === 'downloaded') &&
      updater.availableVersion !== dismissedUpdateVersion
  );

  const isDockMode = config.window.mode === 'dock';

  return (
    <AppActionBusProvider value={actionBusValue}>
    <div
      className={`app-shell${isDockMode ? ' mode-dock' : ' mode-full'}${!isDockMode && dockState.isMaximized ? ' maximized' : ''}`}
    >
      {isDockMode ? (
        <DockShell
          pages={config.pages}
          activePage={activePage}
          dockState={dockState}
          windowSettings={config.window}
          globalAi={config.ai}
          userName={config.theme.userName}
          updater={updater}
          showUpdateBanner={showUpdateBanner}
          onDownloadUpdate={handleDownloadUpdate}
          onInstallUpdate={handleInstallUpdate}
          onDismissUpdateBanner={() =>
            setDismissedUpdateVersion(updater.availableVersion ?? 'dismissed')
          }
          onSelectPage={(pageId) => setConfig((prev) => ({ ...prev, activePageId: pageId }))}
          onUpdateWidgetConfig={handleUpdateWidgetConfig}
          onOpenWidgetSettings={(id) => setSettingsWidgetId(id)}
          onOpenCatalog={() => setCatalogOpen(true)}
          onOpenCustomize={() => setCustomizeOpen(true)}
          onUpdateWindowSettings={handleUpdateWindow}
          onCloseApp={() => handleWindowAction('close')}
        />
      ) : (
        <>
          {/* Dynamic Background Layer + Animated Ambient Scene */}
          {config.theme.backgroundStyle === 'image' && config.theme.backgroundImage ? (
            <>
              <div
                className="app-bg-image"
                style={{ backgroundImage: `url("${config.theme.backgroundImage}")` }}
              />
              <div className="app-bg-scrim" />
            </>
          ) : (
            <div className="app-bg" data-bg={config.theme.backgroundStyle} />
          )}
          <AmbientSceneCanvas
            scene={config.theme.ambientScene}
            accentColor={config.theme.accentColor}
          />

          <TopBar
            pages={config.pages}
            activePageId={activePage.id}
            editMode={editMode}
            topBarMode={
              config.theme.topBarMode ?? (config.theme.showTopBar ? 'visible' : 'hidden')
            }
            userName={config.theme.userName}
            alwaysOnTop={config.window.alwaysOnTop}
            minimizeToDock={Boolean(config.window.minimizeToDock)}
            isMaximized={dockState.isMaximized}
            updater={updater}
            syncEnabled={config.sync.provider !== 'none'}
            syncBusy={syncBusy}
            onSelectPage={(pageId) => setConfig((prev) => ({ ...prev, activePageId: pageId }))}
            onAddPage={handleAddPage}
            onRenamePage={handleRenamePage}
            onDeletePage={handleDeletePage}
            onToggleEditMode={() => setEditMode((v) => !v)}
            onChangeTopBarMode={(mode) =>
              handleUpdateTheme({ topBarMode: mode, showTopBar: mode !== 'hidden' })
            }
            onToggleAlwaysOnTop={() =>
              handleUpdateWindow({ alwaysOnTop: !config.window.alwaysOnTop })
            }
            onEnterDockMode={() => handleUpdateWindow({ mode: 'dock' })}
            onWindowAction={handleWindowAction}
            onOpenCatalog={() => setCatalogOpen(true)}
            onOpenCustomize={() => setCustomizeOpen(true)}
            onOpenUpdateAction={() => {
              if (updater.phase === 'downloaded') {
                handleInstallUpdate();
              } else {
                handleDownloadUpdate();
              }
            }}
            onQuickSync={() => void runSyncAction('smart')}
          />

          <main className="dashboard-main">
            {showUpdateBanner ? (
              <UpdateBanner
                updater={updater}
                onDownload={handleDownloadUpdate}
                onInstall={handleInstallUpdate}
                onDismiss={() =>
                  setDismissedUpdateVersion(updater.availableVersion ?? 'dismissed')
                }
              />
            ) : null}
            {editMode ? (
              <div className="edit-banner">
                <div>
                  <strong>Layout Edit Mode:</strong> Drag any widget header to move it, drag the
                  bottom-right corner to resize it, or right-click any widget to open its settings.
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setEditMode(false)}
                >
                  <Check size={14} /> Finish Editing
                </button>
              </div>
            ) : null}

            {activePage.widgets.filter((w) => !w.hidden).length === 0 ? (
              <div
                className="item-card"
                style={{
                  maxWidth: 460,
                  margin: '80px auto',
                  padding: 28,
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <Sparkles size={28} style={{ color: 'var(--accent)' }} />
                <h2 style={{ margin: 0, fontSize: '1.15rem' }}>
                  "{activePage.name}" has no visible widgets
                </h2>
                <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
                  Add new widgets or turn hidden widgets back on from the Widgets Manager.
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setCatalogOpen(true)}
                >
                  <Plus size={15} /> Manage or Add Widgets
                </button>
              </div>
            ) : (
              <BentoGrid
                widgets={activePage.widgets}
                editMode={editMode}
                gridGap={config.theme.gridGap}
                rowHeight={config.theme.rowHeight}
                globalAi={config.ai}
                userName={config.theme.userName}
                onUpdateWidgets={(next) => updateActivePageWidgets(() => next)}
                onUpdateWidgetConfig={handleUpdateWidgetConfig}
                onOpenWidgetSettings={(id) => setSettingsWidgetId(id)}
                onDuplicateWidget={handleDuplicateWidget}
                onHideWidget={(id) => handleUpdateWidget(id, { hidden: true })}
                onRemoveWidget={handleRemoveWidget}
              />
            )}
          </main>
        </>
      )}

      <WidgetCatalogModal
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        pageWidgets={activePage.widgets}
        onAddWidget={handleAddWidget}
        onToggleWidgetHidden={(id, hidden) => handleUpdateWidget(id, { hidden })}
        onOpenWidgetSettings={(id) => setSettingsWidgetId(id)}
        onRemoveWidget={handleRemoveWidget}
      />

      <CustomizeModal
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        config={config}
        updater={updater}
        syncBusy={syncBusy}
        lastSyncResult={lastSyncResult}
        onCheckForUpdates={handleCheckForUpdates}
        onDownloadUpdate={handleDownloadUpdate}
        onInstallUpdate={handleInstallUpdate}
        onUpdateTheme={handleUpdateTheme}
        onUpdateAi={handleUpdateAi}
        onUpdateWindow={handleUpdateWindow}
        onUpdateSync={handleUpdateSync}
        onRunSync={(action) => void runSyncAction(action)}
        onImportConfig={(imported) => setConfig(imported)}
        onResetDefaults={() => setConfig(createDefaultConfig())}
      />

      <WidgetSettingsModal
        widget={activeSettingsWidget}
        globalAi={config.ai}
        onClose={() => setSettingsWidgetId(null)}
        onUpdateWidget={handleUpdateWidget}
        onUpdateWidgetConfig={handleUpdateWidgetConfig}
        onRemoveWidget={handleRemoveWidget}
        onOpenGlobalSettings={() => setCustomizeOpen(true)}
      />
    </div>
    </AppActionBusProvider>
  );
}

export function App(): React.ReactElement {
  return (
    <DashboardContextProvider>
      <DashboardAppInner />
    </DashboardContextProvider>
  );
}
