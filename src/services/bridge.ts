import type {
  AppConfig,
  CalendarFetchResult,
  DockRuntimeState,
  GeoLocationResult,
  GitHubTrackerResponse,
  LifeboardBridge,
  TelegramFeedResponse,
  TwitterFeedResponse,
  UpdaterState,
  WeatherForecastResult,
  WhoisLookupResponse,
} from '../types/dashboard';

const STORAGE_KEY = 'lifeboard-config-v1';

// Graceful fallback when running renderer standalone in a browser (outside Electron)
const browserFallback: LifeboardBridge = {
  platform: 'web',
  async loadConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as AppConfig) : null;
    } catch {
      return null;
    }
  },
  async saveConfig(config) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    return { ok: true };
  },
  async exportConfig(config) {
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lifeboard-backup.json';
    a.click();
    URL.revokeObjectURL(url);
    return { ok: true };
  },
  async importConfig() {
    return { ok: false, error: 'Import file dialog requires the Electron desktop app.' };
  },
  async getSecretsStatus() {
    return {};
  },
  async setSecret() {
    return { ok: false, encrypted: false };
  },
  async openExternal(url) {
    window.open(url, '_blank', 'noopener,noreferrer');
  },
  async pickImageFile() {
    return null;
  },
  async pickIcsFile() {
    return null;
  },
  async searchWeatherLocations(query): Promise<GeoLocationResult[]> {
    const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
    url.searchParams.set('name', query);
    url.searchParams.set('count', '6');
    const res = await fetch(url.toString());
    const json = (await res.json()) as { results?: GeoLocationResult[] };
    return json.results ?? [];
  },
  async fetchWeather(params): Promise<WeatherForecastResult> {
    const isImp = params.units === 'imperial';
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', String(params.latitude));
    url.searchParams.set('longitude', String(params.longitude));
    url.searchParams.set('current', 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m');
    url.searchParams.set('hourly', 'temperature_2m,precipitation_probability,weather_code');
    url.searchParams.set('daily', 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max');
    url.searchParams.set('temperature_unit', isImp ? 'fahrenheit' : 'celsius');
    url.searchParams.set('wind_speed_unit', isImp ? 'mph' : 'kmh');
    url.searchParams.set('timezone', 'auto');
    url.searchParams.set('forecast_days', '7');
    const res = await fetch(url.toString());
    const data = await res.json();
    const startIdx = Math.max(0, data.hourly.time.findIndex((t: string) => t.startsWith(data.current.time.slice(0, 13))));
    return {
      locationName: params.locationName,
      latitude: params.latitude,
      longitude: params.longitude,
      timezone: data.timezone,
      units: params.units,
      fetchedAt: new Date().toISOString(),
      current: {
        temperature: Math.round(data.current.temperature_2m),
        apparentTemperature: Math.round(data.current.apparent_temperature),
        humidity: Math.round(data.current.relative_humidity_2m),
        windSpeed: Math.round(data.current.wind_speed_10m),
        weatherCode: data.current.weather_code,
        isDay: data.current.is_day === 1,
      },
      hourly: data.hourly.time.slice(startIdx, startIdx + 12).map((time: string, i: number) => ({
        time,
        temperature: Math.round(data.hourly.temperature_2m[startIdx + i]),
        weatherCode: data.hourly.weather_code[startIdx + i],
        precipProbability: data.hourly.precipitation_probability[startIdx + i] ?? 0,
      })),
      daily: data.daily.time.map((date: string, i: number) => ({
        date,
        weatherCode: data.daily.weather_code[i],
        tempMax: Math.round(data.daily.temperature_2m_max[i]),
        tempMin: Math.round(data.daily.temperature_2m_min[i]),
        precipProbability: data.daily.precipitation_probability_max[i] ?? 0,
        sunrise: data.daily.sunrise[i],
        sunset: data.daily.sunset[i],
      })),
    };
  },
  async fetchGitHubUserRepos() {
    return [];
  },
  async fetchGitHubMyRepos() {
    return { authenticated: false, repos: [] };
  },
  async fetchGitHubTracker(): Promise<GitHubTrackerResponse> {
    return { fetchedAt: new Date().toISOString(), repos: [], commits: [], pullRequests: [], issues: [], errors: ['Run inside Electron for full GitHub integration.'] };
  },
  async fetchCalendars(): Promise<CalendarFetchResult> {
    return { fetchedAt: new Date().toISOString(), events: [], errors: [{ calendarId: 'web', calendarName: 'Browser Preview', message: 'Run inside Electron to sync ICS & CalDAV feeds without CORS limits.' }] };
  },
  async sendAiChat() {
    throw new Error('AI chat requires running inside the Electron desktop app.');
  },
  async listOllamaModels() {
    return [];
  },
  async listAiModels() {
    return [];
  },
  async lookupWhoisDomains(): Promise<WhoisLookupResponse> {
    return {
      fetchedAt: new Date().toISOString(),
      records: [],
      missingApiKey: true,
      callsUsedThisMinute: 0,
      maxCallsPerMinute: 20,
      pendingCount: 0,
      rateLimited: false,
    };
  },
  async fetchTwitterFeed(params): Promise<TwitterFeedResponse> {
    return {
      fetchedAt: new Date().toISOString(),
      mode: params.mode,
      posts: [],
      error: 'Run inside the Electron desktop app to load X / Twitter feeds.',
    };
  },
  async fetchTelegramFeed(params): Promise<TelegramFeedResponse> {
    return {
      fetchedAt: new Date().toISOString(),
      mode: params.mode,
      posts: [],
      errors: ['Run inside the Electron desktop app to load Telegram feeds.'],
    };
  },
  async sendTelegramMessage() {
    throw new Error('Sending Telegram messages requires the Electron desktop app.');
  },
  async fetchDiscordMessages(params) {
    return {
      fetchedAt: new Date().toISOString(),
      channelId: params.channelId,
      messages: [],
      missingToken: true,
    };
  },
  async sendDiscordMessage() {
    throw new Error('Sending Discord messages requires the Electron desktop app.');
  },
  async postDiscordWebhook() {
    throw new Error('Posting to Discord webhooks requires the Electron desktop app.');
  },
  async getSystemMetrics() {
    return {
      sampledAt: new Date().toISOString(),
      hostname: 'browser-preview',
      platform: 'web',
      osRelease: '',
      arch: 'x64',
      cpuModel: 'Browser Preview',
      cpuCores: navigator.hardwareConcurrency || 4,
      cpuPercent: 0,
      memUsedGb: 0,
      memTotalGb: 0,
      memPercent: 0,
      uptimeSeconds: 0,
      localIp: '127.0.0.1',
      disks: [],
    };
  },
  async checkUptimeTargets() {
    return { checkedAt: new Date().toISOString(), results: [] };
  },
  async pollRemoteServers() {
    return { checkedAt: new Date().toISOString(), hosts: [] };
  },
  async getWindowState(): Promise<DockRuntimeState> {
    return {
      mode: 'full',
      expanded: true,
      pinned: false,
      alwaysOnTop: false,
      dockEdge: 'right',
      displayId: null,
      isMaximized: false,
    };
  },
  async listDisplays() {
    return [
      {
        id: 1,
        label: `Display 1 (Primary) — ${window.screen.width}×${window.screen.height}`,
        width: window.screen.width,
        height: window.screen.height,
        x: 0,
        y: 0,
        isPrimary: true,
      },
    ];
  },
  async applyWindowSettings(s): Promise<DockRuntimeState> {
    return {
      mode: s.mode ?? 'full',
      expanded: true,
      pinned: Boolean(s.dockPinned),
      alwaysOnTop: Boolean(s.alwaysOnTop),
      dockEdge: s.dockEdge ?? 'right',
      displayId: s.displayId ?? null,
      isMaximized: false,
    };
  },
  async setDockExpanded(expanded): Promise<DockRuntimeState> {
    return {
      mode: 'dock',
      expanded,
      pinned: false,
      alwaysOnTop: true,
      dockEdge: 'right',
      displayId: null,
      isMaximized: false,
    };
  },
  async setDockHoldOpen() {},
  async windowAction() {},
  onWindowStateChange() {
    return () => {};
  },
  async pickObsidianVault() {
    return null;
  },
  async scanObsidianVault() {
    throw new Error('Obsidian vault access requires the Electron desktop app.');
  },
  async readObsidianNote() {
    throw new Error('Obsidian vault access requires the Electron desktop app.');
  },
  async createObsidianQuickNote() {
    throw new Error('Obsidian vault access requires the Electron desktop app.');
  },
  async appendObsidianDailyNote() {
    throw new Error('Obsidian vault access requires the Electron desktop app.');
  },
  async webSearch(params) {
    return {
      query: params.query,
      engine: 'duckduckgo',
      fetchedAt: new Date().toISOString(),
      results: [],
      googleUrl: `https://www.google.com/search?q=${encodeURIComponent(params.query)}`,
    };
  },
  async fetchRssFeeds() {
    return { fetchedAt: new Date().toISOString(), items: [], errors: [] };
  },
  async fetchAudiobookshelf() {
    return {
      fetchedAt: new Date().toISOString(),
      serverUrl: '',
      missingUrl: true,
      inProgress: [],
      recentlyAdded: [],
      stats: { todaySec: 0, totalSec: 0 },
    };
  },
  async fetchAbsPodcastEpisodes() {
    throw new Error('Audiobookshelf requires the Electron desktop app.');
  },
  async startAbsPlayback() {
    throw new Error('Audiobookshelf playback requires the Electron desktop app.');
  },
  async syncAbsProgress() {
    return { ok: false };
  },
  async fetchN8nDashboard() {
    return {
      fetchedAt: new Date().toISOString(),
      serverUrl: '',
      missingUrl: true,
      executions: [],
      workflows: [],
      summary: { activeWorkflows: 0, totalWorkflows: 0, recentSuccess: 0, recentErrors: 0, recentRunning: 0 },
    };
  },
  async toggleN8nWorkflow() {
    throw new Error('n8n control requires the Electron desktop app.');
  },
  async getUpdaterState(): Promise<UpdaterState> {
    return {
      phase: 'idle',
      currentVersion: '0.1.0',
      releaseUrl: 'https://github.com/asterling8516/lifeboard/releases',
      canAutoInstall: false,
    };
  },
  async checkForUpdates(): Promise<UpdaterState> {
    return {
      phase: 'not-available',
      currentVersion: '0.1.0',
      releaseUrl: 'https://github.com/asterling8516/lifeboard/releases',
      canAutoInstall: false,
      lastCheckedAt: new Date().toISOString(),
    };
  },
  async downloadUpdate(): Promise<UpdaterState> {
    return this.getUpdaterState();
  },
  async installUpdateNow() {},
  onUpdaterStateChange() {
    return () => {};
  },
  async pickSyncFolder() {
    return null;
  },
  async pushSync() {
    return {
      ok: false,
      timestamp: new Date().toISOString(),
      message: 'Cloud Sync requires the Electron desktop app.',
    };
  },
  async pullSync() {
    return {
      ok: false,
      timestamp: new Date().toISOString(),
      message: 'Cloud Sync requires the Electron desktop app.',
    };
  },
  async smartSync() {
    return {
      ok: false,
      timestamp: new Date().toISOString(),
      message: 'Cloud Sync requires the Electron desktop app.',
    };
  },
  async watchSyncFolder() {},
  onSyncExternalFolderChange() {
    return () => {};
  },
};

export const bridge: LifeboardBridge = window.lifeboard ?? browserFallback;
export const isElectronEnv = Boolean(window.lifeboard);
