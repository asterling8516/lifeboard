import { app } from 'electron';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  watch,
  writeFileSync,
  type FSWatcher,
} from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import {
  applySyncedSecrets,
  getConfigPath,
  getSecret,
  getSyncableSecrets,
} from './storage';

export type SyncProviderType = 'none' | 'folder' | 'github-gist' | 'webdav';

export interface SyncSettingsConfig {
  provider: SyncProviderType;
  autoSync: boolean;
  syncSecrets: boolean;
  syncWindowSettings: boolean;
  folderPath: string;
  gistId: string;
  webdavUrl: string;
  webdavUsername: string;
  deviceName: string;
}

export interface SyncStatusResult {
  ok: boolean;
  direction?: 'push' | 'pull' | 'noop';
  timestamp: string;
  message: string;
  gistId?: string;
  secretsSynced?: number;
  remoteConfig?: Record<string, unknown>;
}

interface EncryptedVaultEnvelope {
  format: 'lifeboard-vault-v1';
  kdf: 'scrypt';
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

interface SyncPayload {
  schemaVersion: 1;
  updatedAt: string;
  deviceName: string;
  config: Record<string, unknown>;
  encryptedSecrets?: EncryptedVaultEnvelope;
}

const SYNC_FILENAME = 'lifeboard-sync.json';
let folderWatcher: FSWatcher | null = null;
let watchedFolderPath = '';
let lastLocalWriteMs = 0;

function encryptSecrets(
  secrets: Record<string, string>,
  passphrase: string
): EncryptedVaultEnvelope {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 });
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(secrets), 'utf-8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    format: 'lifeboard-vault-v1',
    kdf: 'scrypt',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

function decryptSecrets(
  envelope: EncryptedVaultEnvelope,
  passphrase: string
): Record<string, string> {
  if (envelope.format !== 'lifeboard-vault-v1') {
    throw new Error('Unsupported encrypted vault format.');
  }
  const salt = Buffer.from(envelope.salt, 'base64');
  const iv = Buffer.from(envelope.iv, 'base64');
  const tag = Buffer.from(envelope.tag, 'base64');
  const ciphertext = Buffer.from(envelope.ciphertext, 'base64');

  const key = scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 });
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  try {
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(decrypted.toString('utf-8')) as Record<string, string>;
  } catch {
    throw new Error('Invalid sync passphrase — could not decrypt remote API keys.');
  }
}

function stripMachineLocalFields(
  config: Record<string, unknown>,
  includeWindow: boolean
): Record<string, unknown> {
  const clone = JSON.parse(JSON.stringify(config)) as Record<string, unknown>;

  // Never overwrite the other device's sync provider pointer/deviceName
  if (clone.sync && typeof clone.sync === 'object') {
    delete clone.sync;
  }

  if (!includeWindow && clone.window) {
    delete clone.window;
  }

  // Strip OS-specific local filesystem paths (like Obsidian vaultPath) before pushing
  if (Array.isArray(clone.pages)) {
    for (const page of clone.pages as Array<{ widgets?: Array<{ type?: string; config?: Record<string, unknown> }> }>) {
      for (const w of page.widgets ?? []) {
        if (w.type === 'obsidian' && w.config) {
          w.config = { ...w.config, vaultPath: '' };
        }
      }
    }
  }

  return clone;
}

function mergeRemoteIntoLocal(
  localConfig: Record<string, unknown>,
  remoteConfig: Record<string, unknown>,
  syncSettings: SyncSettingsConfig
): Record<string, unknown> {
  // Save a safety pre-sync backup locally before merging
  try {
    const backupPath = join(app.getPath('userData'), 'lifeboard-config.pre-sync-backup.json');
    writeFileSync(backupPath, JSON.stringify(localConfig, null, 2), 'utf-8');
  } catch {
    // non-fatal
  }

  const merged = JSON.parse(JSON.stringify(remoteConfig)) as Record<string, unknown>;

  // Preserve this device's sync config
  merged.sync = localConfig.sync;

  // Preserve this device's window / dock geometry unless user explicitly enabled syncing it
  if (!syncSettings.syncWindowSettings && localConfig.window) {
    merged.window = localConfig.window;
  }

  // Collect local Obsidian vaultPaths and local Tasks by widgetId so cross-OS paths & tasks merge cleanly
  const localVaultByWidget = new Map<string, string>();
  const localTasksByWidget = new Map<string, Array<{ id: string }>>();

  if (Array.isArray(localConfig.pages)) {
    for (const page of localConfig.pages as Array<{
      widgets?: Array<{ id?: string; type?: string; config?: Record<string, unknown> }>;
    }>) {
      for (const w of page.widgets ?? []) {
        if (!w.id || !w.config) continue;
        if (w.type === 'obsidian' && typeof w.config.vaultPath === 'string' && w.config.vaultPath) {
          localVaultByWidget.set(w.id, w.config.vaultPath);
        }
        if (w.type === 'tasks' && Array.isArray(w.config.items)) {
          localTasksByWidget.set(w.id, w.config.items as Array<{ id: string }>);
        }
      }
    }
  }

  // Re-attach local Obsidian vault paths & union task items by ID
  const fallbackLocalVault = Array.from(localVaultByWidget.values())[0] ?? '';
  if (Array.isArray(merged.pages)) {
    for (const page of merged.pages as Array<{
      widgets?: Array<{ id?: string; type?: string; config?: Record<string, unknown> }>;
    }>) {
      for (const w of page.widgets ?? []) {
        if (!w.id || !w.config) continue;
        if (w.type === 'obsidian') {
          w.config.vaultPath = localVaultByWidget.get(w.id) || fallbackLocalVault;
        }
        if (w.type === 'tasks' && Array.isArray(w.config.items)) {
          const remoteItems = w.config.items as Array<{ id: string }>;
          const localItems = localTasksByWidget.get(w.id) ?? [];
          const remoteIds = new Set(remoteItems.map((it) => it.id));
          // Keep remote order + preserve any brand-new local tasks not yet on remote
          const extraLocal = localItems.filter((it) => !remoteIds.has(it.id));
          w.config.items = [...extraLocal, ...remoteItems];
        }
      }
    }
  }

  return merged;
}

function buildPayload(
  localConfig: Record<string, unknown>,
  settings: SyncSettingsConfig
): SyncPayload {
  const cleanConfig = stripMachineLocalFields(localConfig, settings.syncWindowSettings);
  const payload: SyncPayload = {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    deviceName: settings.deviceName?.trim() || hostname(),
    config: cleanConfig,
  };

  if (settings.syncSecrets) {
    const passphrase = getSecret('syncPassphrase');
    if (!passphrase) {
      throw new Error('Set a Sync Passphrase before enabling encrypted API key sync.');
    }
    const secrets = getSyncableSecrets();
    payload.encryptedSecrets = encryptSecrets(secrets, passphrase);
  }

  return payload;
}

// --- Provider 1: Synced Folder (OneDrive / Google Drive / Dropbox / Syncthing) ---
async function readFromFolder(folderPath: string): Promise<SyncPayload | null> {
  if (!folderPath?.trim()) throw new Error('Choose a synced folder first.');
  const target = join(folderPath.trim(), SYNC_FILENAME);
  if (!existsSync(target)) return null;
  return JSON.parse(readFileSync(target, 'utf-8')) as SyncPayload;
}

async function writeToFolder(folderPath: string, payload: SyncPayload): Promise<void> {
  if (!folderPath?.trim()) throw new Error('Choose a synced folder first.');
  mkdirSync(folderPath.trim(), { recursive: true });
  const target = join(folderPath.trim(), SYNC_FILENAME);
  lastLocalWriteMs = Date.now();
  writeFileSync(target, JSON.stringify(payload, null, 2), 'utf-8');
}

// --- Provider 2: Private GitHub Gist ---
function getGistToken(): string {
  // Allow dedicated syncGistToken, or reuse main githubToken if set
  return getSecret('syncGistToken') || getSecret('githubToken');
}

async function findExistingLifeboardGist(token: string): Promise<string | null> {
  const res = await fetch('https://api.github.com/gists?per_page=50', {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Lifeboard/0.1',
    },
  });
  if (!res.ok) return null;
  const list = (await res.json()) as Array<{
    id: string;
    files?: Record<string, unknown>;
  }>;
  const match = list.find((g) => g.files && SYNC_FILENAME in g.files);
  return match?.id ?? null;
}

async function readFromGist(
  gistId: string
): Promise<{ payload: SyncPayload | null; resolvedGistId?: string }> {
  const token = getGistToken();
  if (!token) {
    throw new Error('GitHub token with "gist" scope is required for GitHub Gist Sync.');
  }

  let targetId = gistId.trim();
  if (!targetId) {
    const discovered = await findExistingLifeboardGist(token);
    if (!discovered) return { payload: null };
    targetId = discovered;
  }

  const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(targetId)}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Lifeboard/0.1',
    },
  });
  if (res.status === 404) {
    return { payload: null, resolvedGistId: targetId };
  }
  if (!res.ok) {
    throw new Error(`GitHub Gist read failed (HTTP ${res.status})`);
  }
  const gist = (await res.json()) as {
    id: string;
    files?: Record<string, { content?: string; truncated?: boolean; raw_url?: string }>;
  };
  const file = gist.files?.[SYNC_FILENAME];
  if (!file) return { payload: null, resolvedGistId: gist.id };

  let rawText = file.content ?? '';
  if (file.truncated && file.raw_url) {
    const rawRes = await fetch(file.raw_url, {
      headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'Lifeboard/0.1' },
    });
    if (rawRes.ok) rawText = await rawRes.text();
  }
  if (!rawText.trim()) return { payload: null, resolvedGistId: gist.id };

  return {
    payload: JSON.parse(rawText) as SyncPayload,
    resolvedGistId: gist.id,
  };
}

async function writeToGist(gistId: string, payload: SyncPayload): Promise<string> {
  const token = getGistToken();
  if (!token) {
    throw new Error('GitHub token with "gist" scope is required for GitHub Gist Sync.');
  }

  let targetId = gistId.trim();
  if (!targetId) {
    targetId = (await findExistingLifeboardGist(token)) ?? '';
  }

  const body = JSON.stringify({
    description: 'Lifeboard Encrypted Cross-Device Sync',
    public: false,
    files: {
      [SYNC_FILENAME]: {
        content: JSON.stringify(payload, null, 2),
      },
    },
  });

  const url = targetId
    ? `https://api.github.com/gists/${encodeURIComponent(targetId)}`
    : 'https://api.github.com/gists';

  const res = await fetch(url, {
    method: targetId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'Lifeboard/0.1',
    },
    body,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`GitHub Gist write failed (HTTP ${res.status}): ${errText.slice(0, 140)}`);
  }

  const saved = (await res.json()) as { id: string };
  return saved.id;
}

// --- Provider 3: Generic WebDAV (Nextcloud / OwnCloud / Fastmail / Synology) ---
function normalizeWebdavTarget(rawUrl: string): string {
  const clean = rawUrl.trim().replace(/\/+$/, '');
  if (!clean) throw new Error('Enter a WebDAV folder or file URL.');
  return clean.endsWith('.json') ? clean : `${clean}/${SYNC_FILENAME}`;
}

function buildWebdavHeaders(username: string): Record<string, string> {
  const password = getSecret('syncWebdavPassword');
  const headers: Record<string, string> = {
    'User-Agent': 'Lifeboard/0.1',
  };
  if (username.trim() || password) {
    headers.Authorization =
      'Basic ' + Buffer.from(`${username.trim()}:${password}`).toString('base64');
  }
  return headers;
}

async function readFromWebdav(url: string, username: string): Promise<SyncPayload | null> {
  const target = normalizeWebdavTarget(url);
  const res = await fetch(target, {
    method: 'GET',
    headers: buildWebdavHeaders(username),
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`WebDAV GET failed (HTTP ${res.status} ${res.statusText})`);
  }
  const text = await res.text();
  if (!text.trim()) return null;
  return JSON.parse(text) as SyncPayload;
}

async function writeToWebdav(
  url: string,
  username: string,
  payload: SyncPayload
): Promise<void> {
  const target = normalizeWebdavTarget(url);
  const res = await fetch(target, {
    method: 'PUT',
    headers: {
      ...buildWebdavHeaders(username),
      'Content-Type': 'application/json; charset=utf-8',
    },
    body: JSON.stringify(payload, null, 2),
  });
  if (!res.ok) {
    throw new Error(`WebDAV PUT failed (HTTP ${res.status} ${res.statusText})`);
  }
}

// --- Public Orchestration API ---
export async function pushSync(params: {
  settings: SyncSettingsConfig;
  localConfig: Record<string, unknown>;
}): Promise<SyncStatusResult> {
  const { settings, localConfig } = params;
  const nowIso = new Date().toISOString();
  if (settings.provider === 'none') {
    return { ok: false, timestamp: nowIso, message: 'Sync is currently disabled.' };
  }

  const payload = buildPayload(localConfig, settings);
  let gistId: string | undefined = settings.gistId || undefined;

  if (settings.provider === 'folder') {
    await writeToFolder(settings.folderPath, payload);
  } else if (settings.provider === 'github-gist') {
    gistId = await writeToGist(settings.gistId, payload);
  } else if (settings.provider === 'webdav') {
    await writeToWebdav(settings.webdavUrl, settings.webdavUsername, payload);
  }

  return {
    ok: true,
    direction: 'push',
    timestamp: nowIso,
    gistId,
    message: `Pushed Lifeboard config${settings.syncSecrets ? ' + encrypted keys' : ''} (${settings.provider}).`,
  };
}

export async function pullSync(params: {
  settings: SyncSettingsConfig;
  localConfig: Record<string, unknown>;
}): Promise<SyncStatusResult> {
  const { settings, localConfig } = params;
  const nowIso = new Date().toISOString();
  if (settings.provider === 'none') {
    return { ok: false, timestamp: nowIso, message: 'Sync is currently disabled.' };
  }

  let remote: SyncPayload | null = null;
  let resolvedGistId: string | undefined = settings.gistId || undefined;

  if (settings.provider === 'folder') {
    remote = await readFromFolder(settings.folderPath);
  } else if (settings.provider === 'github-gist') {
    const res = await readFromGist(settings.gistId);
    remote = res.payload;
    resolvedGistId = res.resolvedGistId;
  } else if (settings.provider === 'webdav') {
    remote = await readFromWebdav(settings.webdavUrl, settings.webdavUsername);
  }

  if (!remote || !remote.config) {
    return {
      ok: true,
      direction: 'noop',
      timestamp: nowIso,
      gistId: resolvedGistId,
      message: 'No remote Lifeboard backup exists yet — click Push to create the first sync snapshot.',
    };
  }

  let secretsSynced = 0;
  if (settings.syncSecrets && remote.encryptedSecrets) {
    const passphrase = getSecret('syncPassphrase');
    if (!passphrase) {
      throw new Error('Remote sync includes encrypted API keys — enter your Sync Passphrase first.');
    }
    const decrypted = decryptSecrets(remote.encryptedSecrets, passphrase);
    secretsSynced = applySyncedSecrets(decrypted);
  }

  const mergedConfig = mergeRemoteIntoLocal(localConfig, remote.config, settings);
  writeFileSync(getConfigPath(), JSON.stringify(mergedConfig, null, 2), 'utf-8');

  return {
    ok: true,
    direction: 'pull',
    timestamp: nowIso,
    gistId: resolvedGistId,
    secretsSynced,
    remoteConfig: mergedConfig,
    message: `Pulled sync from "${remote.deviceName}" (${new Date(remote.updatedAt).toLocaleTimeString()})${secretsSynced > 0 ? ` + ${secretsSynced} encrypted key(s)` : ''}.`,
  };
}

export async function smartSync(params: {
  settings: SyncSettingsConfig;
  localConfig: Record<string, unknown>;
  localUpdatedAt?: string;
}): Promise<SyncStatusResult> {
  const { settings, localConfig, localUpdatedAt } = params;
  const nowIso = new Date().toISOString();
  if (settings.provider === 'none') {
    return { ok: false, timestamp: nowIso, message: 'Sync is currently disabled.' };
  }

  let remote: SyncPayload | null = null;
  let resolvedGistId: string | undefined = settings.gistId || undefined;

  if (settings.provider === 'folder') {
    remote = await readFromFolder(settings.folderPath);
  } else if (settings.provider === 'github-gist') {
    const res = await readFromGist(settings.gistId);
    remote = res.payload;
    resolvedGistId = res.resolvedGistId;
  } else if (settings.provider === 'webdav') {
    remote = await readFromWebdav(settings.webdavUrl, settings.webdavUsername);
  }

  if (!remote) {
    return pushSync({ settings: { ...settings, gistId: resolvedGistId ?? settings.gistId }, localConfig });
  }

  const remoteMs = new Date(remote.updatedAt).getTime();
  const localMs = localUpdatedAt ? new Date(localUpdatedAt).getTime() : 0;

  if (remoteMs > localMs + 2000) {
    return pullSync({ settings: { ...settings, gistId: resolvedGistId ?? settings.gistId }, localConfig });
  }

  return pushSync({ settings: { ...settings, gistId: resolvedGistId ?? settings.gistId }, localConfig });
}

export function startFolderSyncWatcher(
  folderPath: string,
  onExternalChange: () => void
): void {
  stopFolderSyncWatcher();
  const clean = folderPath?.trim();
  if (!clean || !existsSync(clean)) return;

  watchedFolderPath = clean;
  let debounce: ReturnType<typeof setTimeout> | null = null;
  try {
    folderWatcher = watch(clean, (_eventType, filename) => {
      if (filename && filename !== SYNC_FILENAME) return;
      // Ignore our own writes for 2.5 seconds
      if (Date.now() - lastLocalWriteMs < 2500) return;
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => {
        onExternalChange();
      }, 600);
    });
  } catch {
    watchedFolderPath = '';
  }
}

export function stopFolderSyncWatcher(): void {
  if (folderWatcher) {
    try {
      folderWatcher.close();
    } catch {
      // ignore
    }
    folderWatcher = null;
    watchedFolderPath = '';
  }
}

export function getWatchedFolder(): string {
  return watchedFolderPath;
}
