import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  screen,
  shell,
  type Rectangle,
} from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import {
  sendAiChat,
  listOllamaModels,
  listProviderModels,
  type AiChatRequest,
  type AiProvider,
} from './services/ai';
import {
  fetchAbsPodcastEpisodes,
  fetchAudiobookshelf,
  startAbsPlayback,
  stopAbsAudioProxy,
  syncAbsProgress,
} from './services/audiobookshelf';
import { fetchAllCalendars, type CalendarSourceConfig } from './services/calendar';
import {
  fetchDiscordChannelMessages,
  postDiscordWebhook,
  sendDiscordChannelMessage,
} from './services/discord';
import {
  fetchAuthenticatedUserRepos,
  fetchGitHubTracker,
  fetchUserRepos,
} from './services/github';
import { fetchN8nDashboard, toggleN8nWorkflow } from './services/n8n';
import {
  appendObsidianDailyNote,
  createObsidianQuickNote,
  readObsidianNote,
  scanObsidianVault,
} from './services/obsidian';
import { fetchRssFeeds, type RssFeedSourceConfig } from './services/rss';
import { performWebSearch } from './services/search';
import { pollRemoteServers, type RemoteServerConfig } from './services/servers';
import { getSecretsStatus, readConfig, setSecret, writeConfig } from './services/storage';
import {
  pullSync,
  pushSync,
  smartSync,
  startFolderSyncWatcher,
  stopFolderSyncWatcher,
  type SyncSettingsConfig,
} from './services/sync';
import { getSystemMetrics } from './services/sysmon';
import { fetchTelegramFeed, sendTelegramBotMessage } from './services/telegram';
import { fetchTwitterFeed } from './services/twitter';
import { checkUptimeTargets, type UptimeTargetConfig } from './services/uptime';
import {
  checkForUpdates,
  downloadUpdate,
  getUpdaterState,
  initUpdater,
  installUpdateNow,
  onUpdaterStateChange,
  stopUpdater,
} from './services/updater';
import { fetchWeather, searchLocations } from './services/weather';
import {
  lookupWhoisDomains,
  type WhoisProvider,
  type WhoisRefreshSchedule,
} from './services/whois';

// Improve transparent window support on Linux compositors
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-transparent-visuals');
}

const devServerUrl = process.env.VITE_DEV_SERVER_URL;

type DockEdge = 'left' | 'right' | 'bottom';

interface WindowSettings {
  mode: 'full' | 'dock';
  alwaysOnTop: boolean;
  minimizeToDock: boolean;
  dockEdge: DockEdge;
  dockExpandedWidth: number;
  dockExpandedHeight: number;
  dockRailWidth: number;
  dockAutoCollapse: boolean;
  dockPinned: boolean;
  displayId: number | null;
}

interface DisplayInfo {
  id: number;
  label: string;
  width: number;
  height: number;
  x: number;
  y: number;
  isPrimary: boolean;
}

interface DockRuntimeState {
  mode: 'full' | 'dock';
  expanded: boolean;
  pinned: boolean;
  alwaysOnTop: boolean;
  dockEdge: DockEdge;
  displayId: number | null;
  isMaximized: boolean;
}

let mainWindow: BrowserWindow | null = null;

let winSettings: WindowSettings = {
  mode: 'full',
  alwaysOnTop: false,
  minimizeToDock: false,
  dockEdge: 'right',
  dockExpandedWidth: 520,
  dockExpandedHeight: 500,
  dockRailWidth: 62,
  dockAutoCollapse: true,
  dockPinned: false,
  displayId: null,
};

let dockExpanded = true;
let dockHoldOpen = false; // true while modal dialog or settings is open
let isCustomMaximized = false;
let isEdgeSnapped = false;
let savedNormalBounds: Rectangle | null = null;
let programmaticBoundsUntil = 0;

type SnapZone =
  | 'left'
  | 'right'
  | 'maximize'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

interface SnapTarget {
  zone: SnapZone;
  bounds: Rectangle;
}

let snapPreviewWindow: BrowserWindow | null = null;
let pendingSnapTarget: SnapTarget | null = null;
let linuxSnapSettleTimer: ReturnType<typeof setTimeout> | null = null;

function setWindowBoundsProgrammatic(bounds: Rectangle, animate = false): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  programmaticBoundsUntil = Date.now() + 260;
  mainWindow.setBounds(bounds, animate);
}

function computeEdgeSnapTarget(cursor: { x: number; y: number }): SnapTarget | null {
  const display = screen.getDisplayNearestPoint(cursor);
  const wa = display.workArea;
  const edgeThreshold = 16;
  const topThreshold = 12;
  const cornerBand = 78;

  const atLeft = cursor.x <= wa.x + edgeThreshold;
  const atRight = cursor.x >= wa.x + wa.width - edgeThreshold;
  const atTop = cursor.y <= wa.y + topThreshold;
  const atBottom = cursor.y >= wa.y + wa.height - edgeThreshold;

  const nearTop = cursor.y <= wa.y + cornerBand;
  const nearBottom = cursor.y >= wa.y + wa.height - cornerBand;
  const nearLeft = cursor.x <= wa.x + cornerBand;
  const nearRight = cursor.x >= wa.x + wa.width - cornerBand;

  const halfW = Math.floor(wa.width / 2);
  const halfH = Math.floor(wa.height / 2);

  if ((atLeft && nearTop) || (atTop && nearLeft)) {
    return { zone: 'top-left', bounds: { x: wa.x, y: wa.y, width: halfW, height: halfH } };
  }
  if ((atRight && nearTop) || (atTop && nearRight)) {
    return {
      zone: 'top-right',
      bounds: { x: wa.x + halfW, y: wa.y, width: wa.width - halfW, height: halfH },
    };
  }
  if ((atLeft && nearBottom) || (atBottom && nearLeft)) {
    return {
      zone: 'bottom-left',
      bounds: { x: wa.x, y: wa.y + halfH, width: halfW, height: wa.height - halfH },
    };
  }
  if ((atRight && nearBottom) || (atBottom && nearRight)) {
    return {
      zone: 'bottom-right',
      bounds: {
        x: wa.x + halfW,
        y: wa.y + halfH,
        width: wa.width - halfW,
        height: wa.height - halfH,
      },
    };
  }
  if (atLeft) {
    return { zone: 'left', bounds: { x: wa.x, y: wa.y, width: halfW, height: wa.height } };
  }
  if (atRight) {
    return {
      zone: 'right',
      bounds: { x: wa.x + halfW, y: wa.y, width: wa.width - halfW, height: wa.height },
    };
  }
  if (atTop) {
    return { zone: 'maximize', bounds: { x: wa.x, y: wa.y, width: wa.width, height: wa.height } };
  }
  return null;
}

function ensureSnapPreviewWindow(): BrowserWindow {
  if (snapPreviewWindow && !snapPreviewWindow.isDestroyed()) {
    return snapPreviewWindow;
  }
  snapPreviewWindow = new BrowserWindow({
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    focusable: false,
    skipTaskbar: true,
    show: false,
    alwaysOnTop: true,
  });
  snapPreviewWindow.setIgnoreMouseEvents(true);
  const html =
    '<!doctype html><html><body style="margin:0;padding:8px;width:100vw;height:100vh;box-sizing:border-box;background:transparent;overflow:hidden;">' +
    '<div style="width:100%;height:100%;border-radius:16px;background:rgba(99,102,241,0.18);border:2px solid rgba(165,180,252,0.8);box-shadow:inset 0 1px 0 rgba(255,255,255,0.35);box-sizing:border-box;"></div>' +
    '</body></html>';
  void snapPreviewWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  snapPreviewWindow.on('closed', () => {
    snapPreviewWindow = null;
  });
  return snapPreviewWindow;
}

function hideSnapPreview(): void {
  if (linuxSnapSettleTimer) {
    clearTimeout(linuxSnapSettleTimer);
    linuxSnapSettleTimer = null;
  }
  if (snapPreviewWindow && !snapPreviewWindow.isDestroyed() && snapPreviewWindow.isVisible()) {
    snapPreviewWindow.hide();
  }
}

function destroySnapPreview(): void {
  hideSnapPreview();
  if (snapPreviewWindow && !snapPreviewWindow.isDestroyed()) {
    snapPreviewWindow.destroy();
  }
  snapPreviewWindow = null;
}

function showSnapPreview(target: SnapTarget): void {
  const win = ensureSnapPreviewWindow();
  win.setBounds(target.bounds, false);
  if (!win.isVisible()) {
    win.showInactive();
  }
}

function commitPendingSnap(): void {
  const target = pendingSnapTarget;
  pendingSnapTarget = null;
  hideSnapPreview();
  if (!target || !mainWindow || mainWindow.isDestroyed() || winSettings.mode !== 'full') return;

  if (!isCustomMaximized && !isEdgeSnapped) {
    savedNormalBounds = mainWindow.getBounds();
  }

  if (target.zone === 'maximize') {
    isCustomMaximized = true;
    isEdgeSnapped = false;
  } else {
    isCustomMaximized = false;
    isEdgeSnapped = true;
  }
  setWindowBoundsProgrammatic(target.bounds, false);
  broadcastWindowState();
}

let hoverPollTimer: ReturnType<typeof setInterval> | null = null;
let hoverEnterSince: number | null = null;
let hoverLeaveSince: number | null = null;

function getRuntimeState(): DockRuntimeState {
  return {
    mode: winSettings.mode,
    expanded: winSettings.mode === 'full' ? true : dockExpanded,
    pinned: winSettings.dockPinned,
    alwaysOnTop: winSettings.alwaysOnTop,
    dockEdge: winSettings.dockEdge,
    displayId: winSettings.displayId,
    isMaximized: isCustomMaximized,
  };
}

function listAvailableDisplays(): DisplayInfo[] {
  const primaryId = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, idx) => {
    const isPrimary = d.id === primaryId;
    const rawLabel = (d as unknown as { label?: string }).label;
    const name = rawLabel ? rawLabel : `Display ${idx + 1}`;
    return {
      id: d.id,
      label: `${name}${isPrimary ? ' (Primary)' : ''} — ${d.bounds.width}×${d.bounds.height}`,
      width: d.bounds.width,
      height: d.bounds.height,
      x: d.bounds.x,
      y: d.bounds.y,
      isPrimary,
    };
  });
}

function broadcastWindowState(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('window:stateChanged', getRuntimeState());
  }
}

function getTargetDisplayWorkArea(): Rectangle {
  const all = screen.getAllDisplays();
  if (winSettings.displayId !== null && winSettings.displayId !== undefined) {
    const exact = all.find((d) => d.id === winSettings.displayId);
    if (exact) return exact.workArea;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    const b = mainWindow.getBounds();
    const display = screen.getDisplayMatching(b);
    return display.workArea;
  }
  return screen.getPrimaryDisplay().workArea;
}

function computeFullBoundsOnDisplay(wa: Rectangle): Rectangle {
  const width = Math.min(1440, wa.width - 80);
  const height = Math.min(900, wa.height - 80);
  return {
    x: wa.x + Math.round((wa.width - width) / 2),
    y: wa.y + Math.round((wa.height - height) / 2),
    width,
    height,
  };
}

function computeDockBounds(expanded: boolean): Rectangle {
  const wa = getTargetDisplayWorkArea();

  if (winSettings.dockEdge === 'bottom') {
    const marginBottom = 6;
    const railH = Math.max(54, Math.min(80, winSettings.dockRailWidth || 62));
    const expH = Math.max(320, Math.min(wa.height - 40, winSettings.dockExpandedHeight || 500));
    const collapsedW = Math.min(wa.width - 120, 740);
    const expandedW = Math.min(wa.width - 60, Math.max(winSettings.dockExpandedWidth || 520, 920));
    const width = expanded ? expandedW : collapsedW;
    const height = expanded ? expH : railH;
    const x = wa.x + Math.round((wa.width - width) / 2);
    const y = wa.y + wa.height - height - marginBottom;
    return { x, y, width, height };
  }

  const marginY = 18;
  const marginX = 6;
  const height = Math.max(460, Math.min(wa.height - marginY * 2, 920));
  const y = wa.y + Math.round((wa.height - height) / 2);

  const railW = Math.max(54, Math.min(84, winSettings.dockRailWidth || 62));
  const expW = Math.max(380, Math.min(wa.width - 40, winSettings.dockExpandedWidth || 520));
  const width = expanded ? expW : railW;

  const x =
    winSettings.dockEdge === 'left'
      ? wa.x + marginX
      : wa.x + wa.width - width - marginX;

  return { x, y, width, height };
}

function applyAlwaysOnTop(enabled: boolean): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (enabled) {
    // 'floating' on Linux/macOS and 'screen-saver' / 'pop-up-menu' keeps it reliably above regular apps
    mainWindow.setAlwaysOnTop(true, process.platform === 'win32' ? 'pop-up-menu' : 'floating');
    mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } else {
    mainWindow.setAlwaysOnTop(false);
    mainWindow.setVisibleOnAllWorkspaces(false);
  }
}

function setDockExpansion(nextExpanded: boolean): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (winSettings.mode !== 'dock') return;
  if (dockExpanded === nextExpanded) return;

  dockExpanded = nextExpanded;
  const target = computeDockBounds(dockExpanded);
  mainWindow.setMinimumSize(48, 48);
  setWindowBoundsProgrammatic(target, true);
  broadcastWindowState();
}

function stopHoverPoller(): void {
  if (hoverPollTimer) {
    clearInterval(hoverPollTimer);
    hoverPollTimer = null;
  }
  hoverEnterSince = null;
  hoverLeaveSince = null;
}

function startHoverPoller(): void {
  stopHoverPoller();
  hoverPollTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed() || winSettings.mode !== 'dock') {
      stopHoverPoller();
      return;
    }

    // Never auto-collapse while pinned, auto-collapse disabled, or a modal dialog is open
    if (winSettings.dockPinned || !winSettings.dockAutoCollapse || dockHoldOpen) {
      hoverLeaveSince = null;
      if (!dockExpanded && (winSettings.dockPinned || dockHoldOpen)) {
        setDockExpansion(true);
      }
      return;
    }

    const cursor = screen.getCursorScreenPoint();
    const bounds = mainWindow.getBounds();
    // Add small 6px edge forgiveness so bumping the monitor bezel counts as inside
    const pad = 8;
    const isInside =
      cursor.x >= bounds.x - pad &&
      cursor.x <= bounds.x + bounds.width + pad &&
      cursor.y >= bounds.y - pad &&
      cursor.y <= bounds.y + bounds.height + pad;

    const now = Date.now();
    if (isInside) {
      hoverLeaveSince = null;
      if (!dockExpanded) {
        if (hoverEnterSince === null) hoverEnterSince = now;
        if (now - hoverEnterSince >= 90) {
          hoverEnterSince = null;
          setDockExpansion(true);
        }
      }
    } else {
      hoverEnterSince = null;
      if (dockExpanded) {
        if (hoverLeaveSince === null) hoverLeaveSince = now;
        if (now - hoverLeaveSince >= 380) {
          hoverLeaveSince = null;
          setDockExpansion(false);
        }
      }
    }
  }, 70);
}

function applyWindowSettings(partial: Partial<WindowSettings>): DockRuntimeState {
  const prevMode = winSettings.mode;
  const prevDisplayId = winSettings.displayId;
  winSettings = { ...winSettings, ...partial };

  if (!mainWindow || mainWindow.isDestroyed()) {
    return getRuntimeState();
  }

  // Entering dock mode automatically enables Always-On-Top unless explicitly turned off in same call
  if (prevMode !== 'dock' && winSettings.mode === 'dock') {
    pendingSnapTarget = null;
    hideSnapPreview();
    if (!isCustomMaximized && !isEdgeSnapped) {
      savedNormalBounds = mainWindow.getBounds();
    }
    isCustomMaximized = false;
    isEdgeSnapped = false;
    if (partial.alwaysOnTop === undefined) {
      winSettings.alwaysOnTop = true;
    }
    dockExpanded = winSettings.dockPinned || !winSettings.dockAutoCollapse;
    mainWindow.setResizable(false);
    mainWindow.setSkipTaskbar(false);
    mainWindow.setMinimumSize(48, 48);
    setWindowBoundsProgrammatic(computeDockBounds(dockExpanded), false);
    applyAlwaysOnTop(winSettings.alwaysOnTop);
    startHoverPoller();
  } else if (prevMode === 'dock' && winSettings.mode === 'full') {
    stopHoverPoller();
    dockExpanded = true;
    mainWindow.setResizable(true);
    mainWindow.setMinimumSize(640, 420);
    const wa = getTargetDisplayWorkArea();
    const restore =
      savedNormalBounds && winSettings.displayId === prevDisplayId
        ? savedNormalBounds
        : computeFullBoundsOnDisplay(wa);
    setWindowBoundsProgrammatic(restore, false);
    applyAlwaysOnTop(winSettings.alwaysOnTop);
  } else if (winSettings.mode === 'dock') {
    // Already in dock mode — update edge / monitor / width / height / pinned / alwaysOnTop cleanly
    if (winSettings.dockPinned || !winSettings.dockAutoCollapse) {
      dockExpanded = true;
    }
    applyAlwaysOnTop(winSettings.alwaysOnTop);
    mainWindow.setMinimumSize(48, 48);
    setWindowBoundsProgrammatic(computeDockBounds(dockExpanded), false);
    startHoverPoller();
  } else {
    // Full mode settings update (alwaysOnTop or target monitor change)
    applyAlwaysOnTop(winSettings.alwaysOnTop);
    if (partial.displayId !== undefined && partial.displayId !== prevDisplayId) {
      const wa = getTargetDisplayWorkArea();
      if (isCustomMaximized) {
        setWindowBoundsProgrammatic(wa, false);
      } else {
        const nextBounds = computeFullBoundsOnDisplay(wa);
        savedNormalBounds = nextBounds;
        isEdgeSnapped = false;
        setWindowBoundsProgrammatic(nextBounds, false);
      }
    }
  }

  broadcastWindowState();
  return getRuntimeState();
}

function hydrateInitialWindowSettings(): void {
  const saved = readConfig() as { window?: Partial<WindowSettings> } | null;
  if (saved?.window) {
    winSettings = { ...winSettings, ...saved.window };
  }
}

function createWindow(): void {
  hydrateInitialWindowSettings();

  const wa = getTargetDisplayWorkArea();
  const startInDock = winSettings.mode === 'dock';
  dockExpanded = startInDock ? winSettings.dockPinned || !winSettings.dockAutoCollapse : true;

  const initialBounds: Rectangle = startInDock
    ? computeDockBounds(dockExpanded)
    : computeFullBoundsOnDisplay(wa);

  mainWindow = new BrowserWindow({
    x: initialBounds.x,
    y: initialBounds.y,
    width: initialBounds.width,
    height: initialBounds.height,
    minWidth: startInDock ? 48 : 640,
    minHeight: startInDock ? 48 : 420,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: !startInDock,
    title: 'Lifeboard',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
    },
  });

  // Harden embedded <webview> widgets (Socials & Music players) so guests never get Node access
  mainWindow.webContents.on('will-attach-webview', (_ev, webPreferences) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
  });

  applyAlwaysOnTop(winSettings.alwaysOnTop);
  if (startInDock) {
    startHoverPoller();
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  if (devServerUrl && !app.isPackaged) {
    mainWindow.loadURL(devServerUrl).catch(() => {
      mainWindow?.loadFile(join(__dirname, '..', 'dist', 'index.html'));
    });
  } else {
    void mainWindow.loadFile(join(__dirname, '..', 'dist', 'index.html'));
  }

  // Windows/Linux Edge Snap for transparent frameless full window (restores Aero Snap feel)
  mainWindow.on('move', () => {
    if (!mainWindow || mainWindow.isDestroyed() || winSettings.mode !== 'full') return;
    if (Date.now() < programmaticBoundsUntil) return;

    // If user drags away from a maximized/snapped state, clear maximized flag cleanly
    if (isCustomMaximized || isEdgeSnapped) {
      isCustomMaximized = false;
      isEdgeSnapped = false;
      broadcastWindowState();
    }

    const cursor = screen.getCursorScreenPoint();
    const wb = mainWindow.getBounds();
    // Guard against Wayland sessions where global cursor queries return (0,0)
    const cursorNearWindow =
      cursor.x >= wb.x - 48 &&
      cursor.x <= wb.x + wb.width + 48 &&
      cursor.y >= wb.y - 48 &&
      cursor.y <= wb.y + wb.height + 48;
    if (!cursorNearWindow) {
      if (pendingSnapTarget) {
        pendingSnapTarget = null;
        hideSnapPreview();
      }
      return;
    }

    const target = computeEdgeSnapTarget(cursor);
    if (target) {
      const changed = !pendingSnapTarget || pendingSnapTarget.zone !== target.zone;
      pendingSnapTarget = target;
      if (changed) {
        showSnapPreview(target);
      }
      if (process.platform !== 'win32') {
        if (linuxSnapSettleTimer) clearTimeout(linuxSnapSettleTimer);
        linuxSnapSettleTimer = setTimeout(() => commitPendingSnap(), 420);
      }
    } else if (pendingSnapTarget) {
      pendingSnapTarget = null;
      hideSnapPreview();
    }
  });

  mainWindow.on('moved', () => {
    if (!mainWindow || mainWindow.isDestroyed() || winSettings.mode !== 'full') return;
    if (Date.now() < programmaticBoundsUntil) return;
    if (pendingSnapTarget) {
      commitPendingSnap();
    } else {
      hideSnapPreview();
    }
  });

  mainWindow.on('resize', () => {
    if (Date.now() < programmaticBoundsUntil) return;
    if (pendingSnapTarget) {
      pendingSnapTarget = null;
      hideSnapPreview();
    }
  });

  mainWindow.on('minimize', () => {
    if (winSettings.mode === 'full' && winSettings.minimizeToDock) {
      setImmediate(() => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        if (mainWindow.isMinimized()) {
          mainWindow.restore();
        }
        applyWindowSettings({ mode: 'dock' });
      });
    }
  });

  mainWindow.on('closed', () => {
    stopHoverPoller();
    destroySnapPreview();
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  // Window & Edge Dock IPC
  ipcMain.handle('window:getState', () => getRuntimeState());
  ipcMain.handle('window:listDisplays', () => listAvailableDisplays());
  ipcMain.handle('window:applySettings', (_ev, partial: Partial<WindowSettings>) =>
    applyWindowSettings(partial)
  );
  ipcMain.handle('window:setDockExpanded', (_ev, expanded: boolean) => {
    setDockExpansion(Boolean(expanded));
    return getRuntimeState();
  });
  ipcMain.handle('window:setDockHoldOpen', (_ev, hold: boolean) => {
    dockHoldOpen = Boolean(hold);
    if (dockHoldOpen && winSettings.mode === 'dock' && !dockExpanded) {
      setDockExpansion(true);
    }
  });
  ipcMain.handle('window:action', (_ev, action: 'minimize' | 'maximize' | 'close') => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (action === 'minimize') {
      if (winSettings.mode === 'full' && winSettings.minimizeToDock) {
        return applyWindowSettings({ mode: 'dock' });
      }
      mainWindow.minimize();
      return getRuntimeState();
    } else if (action === 'close') {
      mainWindow.close();
    } else if (action === 'maximize' && winSettings.mode === 'full') {
      if (isCustomMaximized && savedNormalBounds) {
        isCustomMaximized = false;
        isEdgeSnapped = false;
        setWindowBoundsProgrammatic(savedNormalBounds, false);
      } else {
        if (!isEdgeSnapped) {
          savedNormalBounds = mainWindow.getBounds();
        }
        isCustomMaximized = true;
        isEdgeSnapped = false;
        const currentDisplay = screen.getDisplayMatching(mainWindow.getBounds());
        setWindowBoundsProgrammatic(currentDisplay.workArea, false);
      }
      broadcastWindowState();
      return getRuntimeState();
    }
  });

  // Config persistence
  ipcMain.handle('config:load', () => readConfig());
  ipcMain.handle('config:save', (_ev, config: unknown) => writeConfig(config));

  ipcMain.handle('config:export', async (_ev, config: unknown) => {
    const res = await dialog.showSaveDialog({
      title: 'Export Lifeboard Layout & Settings',
      defaultPath: 'lifeboard-backup.json',
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    writeFileSync(res.filePath, JSON.stringify(config, null, 2), 'utf-8');
    return { ok: true, filePath: res.filePath };
  });

  ipcMain.handle('config:import', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Import Lifeboard Layout & Settings',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
    try {
      const parsed = JSON.parse(readFileSync(res.filePaths[0], 'utf-8'));
      return { ok: true, config: parsed };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  // Secrets
  ipcMain.handle('secrets:status', () => getSecretsStatus());
  ipcMain.handle('secrets:set', (_ev, payload: { key: string; value: string }) =>
    setSecret(payload.key, payload.value)
  );

  // OS helpers
  ipcMain.handle('system:openExternal', (_ev, url: string) => {
    if (
      typeof url === 'string' &&
      (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('obsidian://'))
    ) {
      return shell.openExternal(url);
    }
    return Promise.resolve();
  });

  ipcMain.handle('system:pickImage', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Choose Background Wallpaper',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const filePath = res.filePaths[0];
    const ext = extname(filePath).toLowerCase().replace('.', '') || 'png';
    const mime = ext === 'jpg' ? 'jpeg' : ext;
    const data = readFileSync(filePath).toString('base64');
    return `data:image/${mime};base64,${data}`;
  });

  ipcMain.handle('system:pickIcs', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Import iCalendar (.ics) File',
      properties: ['openFile'],
      filters: [{ name: 'iCalendar', extensions: ['ics'] }],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const filePath = res.filePaths[0];
    const content = readFileSync(filePath, 'utf-8');
    const name = filePath.split(/[\\/]/).pop()?.replace(/\.ics$/i, '') || 'Imported Calendar';
    return { name, content };
  });

  // Weather
  ipcMain.handle('weather:search', (_ev, query: string) => searchLocations(query));
  ipcMain.handle(
    'weather:fetch',
    (
      _ev,
      params: { latitude: number; longitude: number; locationName: string; units: 'imperial' | 'metric' }
    ) => fetchWeather(params)
  );

  // GitHub
  ipcMain.handle('github:userRepos', (_ev, username: string) => fetchUserRepos(username));
  ipcMain.handle('github:myRepos', () => fetchAuthenticatedUserRepos());
  ipcMain.handle(
    'github:tracker',
    (
      _ev,
      params: {
        repos: string[];
        username?: string;
        includeCommits?: boolean;
        includePrs?: boolean;
        includeIssues?: boolean;
      }
    ) => fetchGitHubTracker(params)
  );

  // Calendars
  ipcMain.handle(
    'calendar:fetchAll',
    (_ev, params: { sources: CalendarSourceConfig[]; daysBack?: number; daysAhead?: number }) =>
      fetchAllCalendars(params)
  );

  // AI
  ipcMain.handle('ai:chat', (_ev, payload: AiChatRequest) => sendAiChat(payload));
  ipcMain.handle('ai:ollamaModels', (_ev, baseUrl?: string) => listOllamaModels(baseUrl));
  ipcMain.handle(
    'ai:listModels',
    (_ev, params: { provider: AiProvider; baseUrl?: string }) => listProviderModels(params)
  );

  // WhoisJSON
  ipcMain.handle(
    'whois:lookup',
    (
      _ev,
      params: {
        domains: string[];
        provider?: WhoisProvider;
        refreshSchedule?: WhoisRefreshSchedule;
        cacheHours?: number;
        maxCallsPerMinute?: number;
        forceRefresh?: boolean;
        onlyDomain?: string;
      }
    ) => lookupWhoisDomains(params)
  );

  // X / Twitter
  ipcMain.handle(
    'twitter:feed',
    (
      _ev,
      params: {
        mode: 'api' | 'rss';
        username?: string;
        rssUrl?: string;
        maxItems?: number;
        forceRefresh?: boolean;
      }
    ) => fetchTwitterFeed(params)
  );

  // Telegram
  ipcMain.handle(
    'telegram:feed',
    (
      _ev,
      params: {
        mode: 'public-channels' | 'bot-api';
        channels?: string[];
        chatIdFilter?: string;
        maxItems?: number;
      }
    ) => fetchTelegramFeed(params)
  );
  ipcMain.handle(
    'telegram:send',
    (_ev, params: { chatId: string; text: string }) => sendTelegramBotMessage(params)
  );

  // Discord Bot & Webhook
  ipcMain.handle(
    'discord:messages',
    (_ev, params: { channelId: string; limit?: number }) =>
      fetchDiscordChannelMessages(params)
  );
  ipcMain.handle(
    'discord:send',
    (_ev, params: { channelId: string; content: string }) =>
      sendDiscordChannelMessage(params)
  );
  ipcMain.handle(
    'discord:webhook',
    (
      _ev,
      params: {
        webhookUrl?: string;
        secretKey?: string;
        username?: string;
        content?: string;
        embed?: { title: string; description: string; color?: number; footer?: string };
      }
    ) => postDiscordWebhook(params)
  );

  // System / PC Monitor, Remote Servers & Uptime Monitor
  ipcMain.handle('sysmon:metrics', () => getSystemMetrics());
  ipcMain.handle('servers:poll', (_ev, hosts: RemoteServerConfig[]) =>
    pollRemoteServers(hosts)
  );
  ipcMain.handle('uptime:check', (_ev, targets: UptimeTargetConfig[]) =>
    checkUptimeTargets(targets)
  );

  // Obsidian Local Vault
  ipcMain.handle('obsidian:pickVault', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Select Obsidian Vault Folder',
      properties: ['openDirectory'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    return res.filePaths[0];
  });
  ipcMain.handle(
    'obsidian:scanVault',
    (_ev, params: { vaultPath: string; maxNotes?: number; searchQuery?: string }) =>
      scanObsidianVault(params)
  );
  ipcMain.handle(
    'obsidian:readNote',
    (_ev, params: { vaultPath: string; relativePath: string }) => readObsidianNote(params)
  );
  ipcMain.handle(
    'obsidian:createNote',
    (
      _ev,
      params: {
        vaultPath: string;
        folder?: string;
        title: string;
        content: string;
        tags?: string[];
      }
    ) => createObsidianQuickNote(params)
  );
  ipcMain.handle(
    'obsidian:appendDailyNote',
    (_ev, params: { vaultPath: string; dailyFolder?: string; text: string }) =>
      appendObsidianDailyNote(params)
  );

  // Web Search
  ipcMain.handle('search:web', (_ev, params: { query: string; limit?: number }) =>
    performWebSearch(params)
  );

  // RSS Feeds
  ipcMain.handle(
    'rss:fetch',
    (_ev, params: { sources: RssFeedSourceConfig[]; maxItems?: number }) =>
      fetchRssFeeds(params)
  );

  // Audiobookshelf
  ipcMain.handle(
    'abs:fetch',
    (_ev, params: { serverUrl: string; limit?: number }) => fetchAudiobookshelf(params)
  );
  ipcMain.handle(
    'abs:episodes',
    (_ev, params: { serverUrl: string; libraryItemId: string }) =>
      fetchAbsPodcastEpisodes(params)
  );
  ipcMain.handle(
    'abs:play',
    (_ev, params: { serverUrl: string; libraryItemId: string; episodeId?: string }) =>
      startAbsPlayback(params)
  );
  ipcMain.handle(
    'abs:syncProgress',
    (
      _ev,
      params: {
        serverUrl: string;
        libraryItemId: string;
        episodeId?: string;
        currentTime: number;
        duration: number;
        isFinished?: boolean;
      }
    ) => syncAbsProgress(params)
  );

  // n8n
  ipcMain.handle(
    'n8n:fetch',
    (
      _ev,
      params: { serverUrl: string; limit?: number; statusFilter?: string; allowSelfSigned?: boolean }
    ) => fetchN8nDashboard(params)
  );
  ipcMain.handle(
    'n8n:toggleWorkflow',
    (
      _ev,
      params: { serverUrl: string; workflowId: string; active: boolean; allowSelfSigned?: boolean }
    ) => toggleN8nWorkflow(params)
  );

  // Software Auto-Updater
  ipcMain.handle('updater:getState', () => getUpdaterState());
  ipcMain.handle('updater:check', () => checkForUpdates());
  ipcMain.handle('updater:download', () => downloadUpdate());
  ipcMain.handle('updater:install', () => installUpdateNow());

  // Cross-Device Sync (Synced Folder, Private GitHub Gist, WebDAV + AES-256-GCM Vault)
  ipcMain.handle('sync:pickFolder', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Choose Synced Folder (OneDrive, Google Drive, Dropbox, Syncthing...)',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    return res.filePaths[0];
  });
  ipcMain.handle(
    'sync:push',
    (_ev, params: { settings: SyncSettingsConfig; localConfig: Record<string, unknown> }) =>
      pushSync(params)
  );
  ipcMain.handle(
    'sync:pull',
    (_ev, params: { settings: SyncSettingsConfig; localConfig: Record<string, unknown> }) =>
      pullSync(params)
  );
  ipcMain.handle(
    'sync:smart',
    (
      _ev,
      params: {
        settings: SyncSettingsConfig;
        localConfig: Record<string, unknown>;
        localUpdatedAt?: string;
      }
    ) => smartSync(params)
  );
  ipcMain.handle('sync:watchFolder', (_ev, folderPath: string) => {
    if (!folderPath?.trim()) {
      stopFolderSyncWatcher();
      return;
    }
    startFolderSyncWatcher(folderPath, () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('sync:externalFolderChange');
      }
    });
  });
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();

  onUpdaterStateChange((next) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('updater:stateChanged', next);
    }
  });
  initUpdater();

  // Keep dock cleanly positioned if monitors are plugged/unplugged or resized
  const realignDock = () => {
    if (mainWindow && !mainWindow.isDestroyed() && winSettings.mode === 'dock') {
      mainWindow.setBounds(computeDockBounds(dockExpanded), false);
    }
  };
  screen.on('display-added', realignDock);
  screen.on('display-removed', realignDock);
  screen.on('display-metrics-changed', realignDock);

  // Global shortcut Ctrl+Shift+L to summon/toggle Lifeboard from anywhere
  try {
    globalShortcut.register('CommandOrControl+Shift+L', () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (winSettings.mode === 'dock') {
        setDockExpansion(!dockExpanded);
        if (dockExpanded) mainWindow.focus();
      } else {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      }
    });
  } catch {
    // Shortcut already taken by another app
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  stopHoverPoller();
  destroySnapPreview();
  stopUpdater();
  stopFolderSyncWatcher();
  stopAbsAudioProxy();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
