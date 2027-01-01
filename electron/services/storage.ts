import { app, safeStorage } from 'electron';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export type SecretKey =
  | 'githubToken'
  | 'geminiApiKey'
  | 'openaiApiKey'
  | 'anthropicApiKey'
  | 'whoisjsonApiKey'
  | 'xBearerToken'
  | 'telegramBotToken'
  | 'googleSearchApiKey'
  | 'googleSearchCx'
  | 'audiobookshelfToken'
  | 'n8nApiKey'
  | 'syncPassphrase'
  | 'syncGistToken'
  | 'syncWebdavPassword'
  | 'discordBotToken'
  | 'discordWebhookUrl'
  | 'diceDiscordWebhookUrl';

interface StoredSecretsFile {
  encrypted: boolean;
  values: Record<string, string>;
}

function getDataDir(): string {
  const dir = app.getPath('userData');
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function getConfigPath(): string {
  return join(getDataDir(), 'lifeboard-config.json');
}

export function getSecretsPath(): string {
  return join(getDataDir(), 'lifeboard-secrets.json');
}

export function readConfig(): unknown | null {
  const filePath = getConfigPath();
  if (!existsSync(filePath)) return null;
  try {
    const raw = readFileSync(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('Failed to read Lifeboard config:', err);
    return null;
  }
}

export function writeConfig(data: unknown): { ok: boolean; error?: string } {
  try {
    const filePath = getConfigPath();
    writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function readSecretsMap(): Record<string, string> {
  const filePath = getSecretsPath();
  if (!existsSync(filePath)) return {};
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf-8')) as StoredSecretsFile;
    const out: Record<string, string> = {};
    const canDecrypt = safeStorage.isEncryptionAvailable();
    for (const [k, v] of Object.entries(parsed.values ?? {})) {
      if (!v) continue;
      if (parsed.encrypted && canDecrypt) {
        try {
          out[k] = safeStorage.decryptString(Buffer.from(v, 'base64'));
        } catch {
          // Skip undecryptable entry
        }
      } else if (!parsed.encrypted) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeSecretsMap(values: Record<string, string>): void {
  const filePath = getSecretsPath();
  const canEncrypt = safeStorage.isEncryptionAvailable();
  const encoded: Record<string, string> = {};
  for (const [k, v] of Object.entries(values)) {
    if (!v) continue;
    encoded[k] = canEncrypt
      ? safeStorage.encryptString(v).toString('base64')
      : v;
  }
  const payload: StoredSecretsFile = {
    encrypted: canEncrypt,
    values: encoded,
  };
  writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf-8');
}

export function getSecret(key: string): string {
  const map = readSecretsMap();
  return map[key] ?? '';
}

export function setSecret(key: string, value: string): { ok: boolean; encrypted: boolean } {
  const map = readSecretsMap();
  if (!value.trim()) {
    delete map[key];
  } else {
    map[key] = value.trim();
  }
  writeSecretsMap(map);
  return { ok: true, encrypted: safeStorage.isEncryptionAvailable() };
}

export function getSecretsStatus(): Record<string, boolean> {
  const map = readSecretsMap();
  const status: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(map)) {
    status[k] = Boolean(v && v.trim().length > 0);
  }
  return status;
}

const LOCAL_ONLY_SECRET_KEYS = new Set([
  'syncPassphrase',
  'syncGistToken',
  'syncWebdavPassword',
]);

export function getSyncableSecrets(): Record<string, string> {
  const map = readSecretsMap();
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(map)) {
    if (!LOCAL_ONLY_SECRET_KEYS.has(k) && v && v.trim()) {
      out[k] = v;
    }
  }
  return out;
}

export function applySyncedSecrets(incoming: Record<string, string>): number {
  const map = readSecretsMap();
  let count = 0;
  for (const [k, v] of Object.entries(incoming)) {
    if (LOCAL_ONLY_SECRET_KEYS.has(k)) continue;
    if (typeof v === 'string' && v.trim()) {
      map[k] = v.trim();
      count++;
    }
  }
  writeSecretsMap(map);
  return count;
}
