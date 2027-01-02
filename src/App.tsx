import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Plus, Sparkles } from 'lucide-react';
import { BentoGrid } from './components/BentoGrid';
import { CustomizeModal } from './components/CustomizeModal';
import { DockShell } from './components/DockShell';
import { TopBar } from './components/TopBar';
import { UpdateBanner } from './components/UpdateBanner';
import { WidgetCatalogModal } from './components/WidgetCatalogModal';
import { WidgetSettingsModal } from './components/WidgetSettingsModal';
import { bridge } from './services/bridge';
import { AppActionBusProvider } from './state/actionBus';
import { DashboardContextProvider } from './state/contextBus';
import { createDefaultConfig, THEME_PRESETS } from './state/defaults';
import type {
  AiActionExecutionLog,
  AiGlobalSettings,
  AppConfig,
  AppStateSummaryForAi,
  DockRuntimeState,
  LifeboardAiAction,
  ObsidianWidgetConfig,
  SyncSettingsConfig,
  SyncStatusResult,
  TaskItem,
  TaskPriority,
  TasksWidgetConfig,
  ThemeConfig,
  TopBarMode,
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

function DashboardAppInner(): React.ReactElement {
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
    root.style.setProperty('--accent', theme.accentColor);
    root.style.setProperty('--glass-blur', `${theme.glassBlur}px`);
    root.style.setProperty('--window-alpha', String(theme.windowOpacity ?? 0.76));
    root.style.setProperty('--card-alpha', String(theme.cardOpacity));
    root.style.setProperty('--radius', `${theme.borderRadius}px`);
    root.style.setProperty('--grid-gap', `${theme.gridGap}px`);
    root.style.setProperty('--row-height', `${theme.rowHeight}px`);
    root.style.setProperty('--font-scale', String(theme.fontScale));
    root.style.setProperty('--bg-dim', String(theme.backgroundDim));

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
      })),
      themePresetId: config.theme.presetId,
      colorMode: config.theme.colorMode,
      accentColor: config.theme.accentColor,
      backgroundStyle: config.theme.backgroundStyle,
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
              config: def.defaultConfig(),
            });
            logs.push({ action: act.action, ok: true, summary: `Added "${title}" widget` });
          } else if (act.action === 'update_widget') {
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
            if (typeof act.title === 'string' && act.title.trim()) {
              target.title = act.title.trim();
            }
            if (typeof act.w === 'number' && Number.isFinite(act.w)) {
              target.w = Math.max(1, Math.min(12, Math.round(act.w)));
            }
            if (typeof act.h === 'number' && Number.isFinite(act.h)) {
              target.h = Math.max(1, Math.min(12, Math.round(act.h)));
            }
            if (typeof act.x === 'number' && Number.isFinite(act.x)) {
              target.x = Math.max(0, Math.min(12 - target.w, Math.round(act.x)));
            } else if (target.x + target.w > 12) {
              target.x = Math.max(0, 12 - target.w);
            }
            if (typeof act.y === 'number' && Number.isFinite(act.y)) {
              target.y = Math.max(0, Math.round(act.y));
            }
            if (typeof act.hidden === 'boolean') {
              target.hidden = act.hidden;
            }
            if (typeof act.hideHeader === 'boolean') {
              target.hideHeader = act.hideHeader;
            }
            if (typeof act.customAccent === 'string') {
              const trimmed = act.customAccent.trim();
              if (!trimmed) {
                target.customAccent = undefined;
              } else if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
                target.customAccent = trimmed;
              }
            }
            logs.push({
              action: act.action,
              ok: true,
              summary: `Updated "${target.title}" (${target.w}×${target.h} at col ${target.x}, row ${target.y}${target.hidden ? ', hidden' : ''})`,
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

            if (typeof act.presetId === 'string') {
              const preset = THEME_PRESETS.find((p) => p.id === act.presetId);
              if (preset) {
                working.theme = {
                  ...working.theme,
                  presetId: preset.id,
                  ...preset.values,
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
              working.theme.borderRadius = Math.round(clamp(act.borderRadius, 8, 28));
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
    []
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
          {/* Dynamic Background Layer */}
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
