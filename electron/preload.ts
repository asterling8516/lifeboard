import { contextBridge, ipcRenderer } from 'electron';

const api = {
  platform: process.platform,

  // Persistence
  loadConfig: () => ipcRenderer.invoke('config:load'),
  saveConfig: (config: unknown) => ipcRenderer.invoke('config:save', config),
  exportConfig: (config: unknown) => ipcRenderer.invoke('config:export', config),
  importConfig: () => ipcRenderer.invoke('config:import'),

  // Secrets (OS keychain encrypted via Electron safeStorage)
  getSecretsStatus: () => ipcRenderer.invoke('secrets:status'),
  setSecret: (key: string, value: string) => ipcRenderer.invoke('secrets:set', { key, value }),

  // Native dialogs / OS helpers
  openExternal: (url: string) => ipcRenderer.invoke('system:openExternal', url),
  pickImageFile: () => ipcRenderer.invoke('system:pickImage'),
  pickIcsFile: () => ipcRenderer.invoke('system:pickIcs'),

  // Weather
  searchWeatherLocations: (query: string) => ipcRenderer.invoke('weather:search', query),
  fetchWeather: (params: {
    latitude: number;
    longitude: number;
    locationName: string;
    units: 'imperial' | 'metric';
  }) => ipcRenderer.invoke('weather:fetch', params),

  // GitHub
  fetchGitHubUserRepos: (username: string) => ipcRenderer.invoke('github:userRepos', username),
  fetchGitHubMyRepos: () => ipcRenderer.invoke('github:myRepos'),
  fetchGitHubTracker: (params: {
    repos: string[];
    username?: string;
    includeCommits?: boolean;
    includePrs?: boolean;
    includeIssues?: boolean;
  }) => ipcRenderer.invoke('github:tracker', params),

  // Calendar (ICS + CalDAV)
  fetchCalendars: (params: {
    sources: unknown[];
    daysBack?: number;
    daysAhead?: number;
  }) => ipcRenderer.invoke('calendar:fetchAll', params),

  // AI
  sendAiChat: (payload: unknown) => ipcRenderer.invoke('ai:chat', payload),
  listOllamaModels: (baseUrl?: string) => ipcRenderer.invoke('ai:ollamaModels', baseUrl),
  listAiModels: (params: { provider: string; baseUrl?: string }) =>
    ipcRenderer.invoke('ai:listModels', params),

  // WhoisJSON Domain Expiry
  lookupWhoisDomains: (params: {
    domains: string[];
    provider?: 'whoisjson.com' | 'whoisjsonapi.com';
    refreshSchedule?: 'daily' | 'weekly' | 'monthly' | 'manual';
    cacheHours?: number;
    maxCallsPerMinute?: number;
    forceRefresh?: boolean;
    onlyDomain?: string;
  }) => ipcRenderer.invoke('whois:lookup', params),

  // X / Twitter & Telegram Feeds
  fetchTwitterFeed: (params: {
    mode: 'api' | 'rss';
    username?: string;
    rssUrl?: string;
    maxItems?: number;
    forceRefresh?: boolean;
  }) => ipcRenderer.invoke('twitter:feed', params),
  fetchTelegramFeed: (params: {
    mode: 'public-channels' | 'bot-api';
    channels?: string[];
    chatIdFilter?: string;
    maxItems?: number;
  }) => ipcRenderer.invoke('telegram:feed', params),
  sendTelegramMessage: (params: { chatId: string; text: string }) =>
    ipcRenderer.invoke('telegram:send', params),

  // Discord Bot & Webhook
  fetchDiscordMessages: (params: { channelId: string; limit?: number }) =>
    ipcRenderer.invoke('discord:messages', params),
  sendDiscordMessage: (params: { channelId: string; content: string }) =>
    ipcRenderer.invoke('discord:send', params),
  postDiscordWebhook: (params: {
    webhookUrl?: string;
    secretKey?: string;
    username?: string;
    content?: string;
    embed?: { title: string; description: string; color?: number; footer?: string };
  }) => ipcRenderer.invoke('discord:webhook', params),

  // PC Monitor, Remote Servers & Uptime Monitor
  getSystemMetrics: () => ipcRenderer.invoke('sysmon:metrics'),
  pollRemoteServers: (hosts: unknown[]) => ipcRenderer.invoke('servers:poll', hosts),
  checkUptimeTargets: (targets: unknown[]) => ipcRenderer.invoke('uptime:check', targets),

  // Window, Always-On-Top & Collapsible Edge Dock controls
  getWindowState: () => ipcRenderer.invoke('window:getState'),
  listDisplays: () => ipcRenderer.invoke('window:listDisplays'),
  applyWindowSettings: (settings: unknown) => ipcRenderer.invoke('window:applySettings', settings),
  setDockExpanded: (expanded: boolean) => ipcRenderer.invoke('window:setDockExpanded', expanded),
  setDockHoldOpen: (hold: boolean) => ipcRenderer.invoke('window:setDockHoldOpen', hold),
  windowAction: (action: 'minimize' | 'maximize' | 'close') =>
    ipcRenderer.invoke('window:action', action),
  onWindowStateChange: (cb: (state: unknown) => void) => {
    const listener = (_ev: Electron.IpcRendererEvent, state: unknown) => cb(state);
    ipcRenderer.on('window:stateChanged', listener);
    return () => {
      ipcRenderer.removeListener('window:stateChanged', listener);
    };
  },

  // Obsidian Local Vault
  pickObsidianVault: () => ipcRenderer.invoke('obsidian:pickVault'),
  scanObsidianVault: (params: { vaultPath: string; maxNotes?: number; searchQuery?: string }) =>
    ipcRenderer.invoke('obsidian:scanVault', params),
  readObsidianNote: (params: { vaultPath: string; relativePath: string }) =>
    ipcRenderer.invoke('obsidian:readNote', params),
  createObsidianQuickNote: (params: {
    vaultPath: string;
    folder?: string;
    title: string;
    content: string;
    tags?: string[];
  }) => ipcRenderer.invoke('obsidian:createNote', params),
  appendObsidianDailyNote: (params: {
    vaultPath: string;
    dailyFolder?: string;
    text: string;
  }) => ipcRenderer.invoke('obsidian:appendDailyNote', params),

  // Web / Google Search
  webSearch: (params: { query: string; limit?: number }) =>
    ipcRenderer.invoke('search:web', params),

  // RSS, Audiobookshelf & n8n
  fetchRssFeeds: (params: { sources: unknown[]; maxItems?: number }) =>
    ipcRenderer.invoke('rss:fetch', params),
  fetchAudiobookshelf: (params: { serverUrl: string; limit?: number }) =>
    ipcRenderer.invoke('abs:fetch', params),
  fetchAbsPodcastEpisodes: (params: { serverUrl: string; libraryItemId: string }) =>
    ipcRenderer.invoke('abs:episodes', params),
  startAbsPlayback: (params: { serverUrl: string; libraryItemId: string; episodeId?: string }) =>
    ipcRenderer.invoke('abs:play', params),
  syncAbsProgress: (params: {
    serverUrl: string;
    libraryItemId: string;
    episodeId?: string;
    currentTime: number;
    duration: number;
    isFinished?: boolean;
  }) => ipcRenderer.invoke('abs:syncProgress', params),
  fetchN8nDashboard: (params: {
    serverUrl: string;
    limit?: number;
    statusFilter?: string;
    allowSelfSigned?: boolean;
  }) => ipcRenderer.invoke('n8n:fetch', params),
  toggleN8nWorkflow: (params: {
    serverUrl: string;
    workflowId: string;
    active: boolean;
    allowSelfSigned?: boolean;
  }) => ipcRenderer.invoke('n8n:toggleWorkflow', params),

  // Software Auto-Updater
  getUpdaterState: () => ipcRenderer.invoke('updater:getState'),
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  downloadUpdate: () => ipcRenderer.invoke('updater:download'),
  installUpdateNow: () => ipcRenderer.invoke('updater:install'),
  onUpdaterStateChange: (cb: (state: unknown) => void) => {
    const listener = (_ev: Electron.IpcRendererEvent, state: unknown) => cb(state);
    ipcRenderer.on('updater:stateChanged', listener);
    return () => {
      ipcRenderer.removeListener('updater:stateChanged', listener);
    };
  },

  // Cross-Device Sync
  pickSyncFolder: () => ipcRenderer.invoke('sync:pickFolder'),
  pushSync: (params: { settings: unknown; localConfig: unknown }) =>
    ipcRenderer.invoke('sync:push', params),
  pullSync: (params: { settings: unknown; localConfig: unknown }) =>
    ipcRenderer.invoke('sync:pull', params),
  smartSync: (params: { settings: unknown; localConfig: unknown; localUpdatedAt?: string }) =>
    ipcRenderer.invoke('sync:smart', params),
  watchSyncFolder: (folderPath: string) => ipcRenderer.invoke('sync:watchFolder', folderPath),
  onSyncExternalFolderChange: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on('sync:externalFolderChange', listener);
    return () => {
      ipcRenderer.removeListener('sync:externalFolderChange', listener);
    };
  },
};

contextBridge.exposeInMainWorld('lifeboard', api);
