import { app, shell } from 'electron';
import { autoUpdater, type UpdateInfo } from 'electron-updater';

export type UpdaterPhase =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error';

export interface UpdaterState {
  phase: UpdaterPhase;
  currentVersion: string;
  availableVersion?: string;
  releaseNotes?: string;
  releaseUrl: string;
  downloadPercent?: number;
  bytesPerSecond?: number;
  canAutoInstall: boolean;
  lastCheckedAt?: string;
  error?: string;
}

const REPO_OWNER = 'asterling8516';
const REPO_NAME = 'lifeboard';
const RELEASES_PAGE = `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases`;

function supportsNativeAutoUpdate(): boolean {
  if (!app.isPackaged) return false;
  if (process.platform === 'win32') {
    // Portable builds cannot hot-replace themselves; NSIS installs can
    return !process.env.PORTABLE_EXECUTABLE_FILE;
  }
  if (process.platform === 'linux') {
    // AppImage supports native self-update via electron-updater; .deb uses manual download
    return Boolean(process.env.APPIMAGE);
  }
  return false;
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function formatReleaseNotes(notes: UpdateInfo['releaseNotes']): string | undefined {
  if (!notes) return undefined;
  if (typeof notes === 'string') {
    return notes.replace(/<[^>]+>/g, '').trim().slice(0, 1200);
  }
  if (Array.isArray(notes)) {
    return notes
      .map((n) => `${n.version ? `v${n.version}: ` : ''}${String(n.note ?? '').replace(/<[^>]+>/g, '')}`)
      .join('\n')
      .trim()
      .slice(0, 1200);
  }
  return undefined;
}

let state: UpdaterState = {
  phase: 'idle',
  currentVersion: app.getVersion(),
  releaseUrl: RELEASES_PAGE,
  canAutoInstall: false,
};

let initialized = false;
let periodicTimer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<(next: UpdaterState) => void>();

function updateState(partial: Partial<UpdaterState>): UpdaterState {
  state = { ...state, ...partial };
  for (const cb of listeners) {
    try {
      cb(state);
    } catch {
      // ignore listener errors
    }
  }
  return state;
}

export function getUpdaterState(): UpdaterState {
  return state;
}

export function onUpdaterStateChange(cb: (next: UpdaterState) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

async function checkViaGitHubReleasesApi(): Promise<UpdaterState> {
  updateState({ phase: 'checking', error: undefined });
  try {
    const res = await fetch(
      `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `Lifeboard/${app.getVersion()}`,
        },
      }
    );

    const nowIso = new Date().toISOString();
    if (res.status === 404) {
      return updateState({
        phase: 'not-available',
        lastCheckedAt: nowIso,
        error: undefined,
      });
    }
    if (!res.ok) {
      throw new Error(`GitHub Releases check failed (HTTP ${res.status})`);
    }

    const release = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      body?: string;
      draft?: boolean;
    };

    const latestVersion = (release.tag_name ?? '').replace(/^v/i, '').trim();
    const isNewer = Boolean(latestVersion && compareSemver(latestVersion, app.getVersion()) > 0);

    if (isNewer) {
      return updateState({
        phase: 'available',
        availableVersion: latestVersion,
        releaseNotes: release.body?.trim().slice(0, 1200) || undefined,
        releaseUrl: release.html_url || RELEASES_PAGE,
        lastCheckedAt: nowIso,
        error: undefined,
      });
    }

    return updateState({
      phase: 'not-available',
      availableVersion: undefined,
      releaseNotes: undefined,
      releaseUrl: release.html_url || RELEASES_PAGE,
      lastCheckedAt: nowIso,
      error: undefined,
    });
  } catch (err) {
    return updateState({
      phase: 'error',
      lastCheckedAt: new Date().toISOString(),
      error: err instanceof Error ? err.message : 'Update check failed',
    });
  }
}

export function initUpdater(): void {
  if (initialized) return;
  initialized = true;

  const canAuto = supportsNativeAutoUpdate();
  updateState({
    currentVersion: app.getVersion(),
    canAutoInstall: canAuto,
    releaseUrl: RELEASES_PAGE,
  });

  if (canAuto) {
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('checking-for-update', () => {
      updateState({ phase: 'checking', error: undefined });
    });

    autoUpdater.on('update-available', (info: UpdateInfo) => {
      updateState({
        phase: 'available',
        availableVersion: info.version,
        releaseNotes: formatReleaseNotes(info.releaseNotes),
        releaseUrl: `${RELEASES_PAGE}/tag/v${info.version}`,
        lastCheckedAt: new Date().toISOString(),
        error: undefined,
      });
    });

    autoUpdater.on('update-not-available', () => {
      updateState({
        phase: 'not-available',
        availableVersion: undefined,
        releaseNotes: undefined,
        lastCheckedAt: new Date().toISOString(),
        error: undefined,
      });
    });

    autoUpdater.on('download-progress', (progress) => {
      updateState({
        phase: 'downloading',
        downloadPercent: Math.round(progress.percent),
        bytesPerSecond: Math.round(progress.bytesPerSecond),
      });
    });

    autoUpdater.on('update-downloaded', (info: UpdateInfo) => {
      updateState({
        phase: 'downloaded',
        availableVersion: info.version,
        downloadPercent: 100,
        lastCheckedAt: new Date().toISOString(),
        error: undefined,
      });
    });

    autoUpdater.on('error', (err) => {
      updateState({
        phase: 'error',
        lastCheckedAt: new Date().toISOString(),
        error: err?.message || 'Updater error',
      });
    });
  }

  // Initial quiet check 6 seconds after app boot, then every 6 hours
  setTimeout(() => {
    void checkForUpdates();
  }, 6000);

  periodicTimer = setInterval(() => {
    void checkForUpdates();
  }, 6 * 60 * 60 * 1000);
}

export function stopUpdater(): void {
  if (periodicTimer) {
    clearInterval(periodicTimer);
    periodicTimer = null;
  }
}

export async function checkForUpdates(): Promise<UpdaterState> {
  if (supportsNativeAutoUpdate()) {
    try {
      await autoUpdater.checkForUpdates();
      return state;
    } catch (err) {
      // Fall back to GitHub API check if updater feed check fails
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('404') || msg.includes('Cannot find latest')) {
        return checkViaGitHubReleasesApi();
      }
      return updateState({
        phase: 'error',
        lastCheckedAt: new Date().toISOString(),
        error: msg,
      });
    }
  }
  return checkViaGitHubReleasesApi();
}

export async function downloadUpdate(): Promise<UpdaterState> {
  if (supportsNativeAutoUpdate()) {
    updateState({ phase: 'downloading', downloadPercent: 0, error: undefined });
    try {
      await autoUpdater.downloadUpdate();
      return state;
    } catch (err) {
      return updateState({
        phase: 'error',
        error: err instanceof Error ? err.message : 'Download failed',
      });
    }
  }
  // For portable / .deb / dev builds, open the GitHub Release page directly
  await shell.openExternal(state.releaseUrl || RELEASES_PAGE);
  return state;
}

export function installUpdateNow(): void {
  if (supportsNativeAutoUpdate() && state.phase === 'downloaded') {
    autoUpdater.quitAndInstall(false, true);
  } else {
    void shell.openExternal(state.releaseUrl || RELEASES_PAGE);
  }
}
