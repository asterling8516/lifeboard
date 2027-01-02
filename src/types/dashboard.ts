export type WidgetType =
  | 'clock'
  | 'weather'
  | 'github'
  | 'calendar'
  | 'ai-chat'
  | 'notes'
  | 'whois'
  | 'twitter'
  | 'telegram'
  | 'obsidian'
  | 'tasks'
  | 'search'
  | 'rss'
  | 'audiobookshelf'
  | 'n8n'
  | 'dice'
  | 'focus'
  | 'socials'
  | 'music'
  | 'sysmon'
  | 'uptime'
  | 'servers'
  | 'pet';

export type AiProvider = 'gemini' | 'openai' | 'anthropic' | 'ollama';

export interface ClockWidgetConfig {
  use24Hour: boolean;
  showSeconds: boolean;
  showDate: boolean;
  showWeekNumber: boolean;
  showGreeting: boolean;
  worldClocks: Array<{ id: string; label: string; timeZone: string }>;
}

export interface WeatherWidgetConfig {
  locationName: string;
  latitude: number;
  longitude: number;
  units: 'imperial' | 'metric';
  refreshMinutes: number;
  showHourly: boolean;
  showDaily: boolean;
}

export interface GitHubWidgetConfig {
  username: string;
  repos: string[];
  refreshMinutes: number;
  defaultTab: 'repos' | 'commits' | 'prs' | 'issues';
}

export interface CalendarSourceConfig {
  id: string;
  name: string;
  type: 'ics-url' | 'caldav' | 'local-ics';
  color: string;
  enabled: boolean;
  url?: string;
  username?: string;
  icsData?: string;
}

export interface CalendarWidgetConfig {
  sources: CalendarSourceConfig[];
  defaultView: 'agenda' | 'month' | 'today';
  daysAhead: number;
  refreshMinutes: number;
  use24Hour: boolean;
}

export interface AiChatWidgetConfig {
  providerOverride?: AiProvider | '';
  modelOverride?: string;
  customSystemPrompt: string;
  excludedWidgetIds: string[];
  showQuickPrompts: boolean;
  allowWebSearch?: boolean;
  allowAppActions?: boolean;
  maxMessages?: number; // Stored & sent chat history length (default 16)
  savedMessages?: AiChatMessage[];
}

export interface NoteChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface NotesWidgetConfig {
  mode: 'checklist' | 'text';
  text: string;
  items: NoteChecklistItem[];
}

export type WhoisProvider = 'whoisjson.com' | 'whoisjsonapi.com';
export type WhoisRefreshSchedule = 'daily' | 'weekly' | 'monthly' | 'manual';

export interface WhoisWidgetConfig {
  provider: WhoisProvider;
  domains: string[];
  alertDays: 30 | 60 | 90;
  refreshSchedule: WhoisRefreshSchedule;
  maxCallsPerMinute: number;
  cacheHours?: number;
}

export interface TwitterWidgetConfig {
  mode: 'api' | 'rss';
  username: string;
  rssUrl: string;
  maxItems: number;
  refreshMinutes: number;
}

export interface TelegramWidgetConfig {
  mode: 'public-channels' | 'bot-api';
  channels: string[];
  chatIdFilter: string;
  maxItems: number;
  refreshMinutes: number;
}

export interface ObsidianVaultEntry {
  id: string;
  name: string;
  path: string;
  quickNoteFolder?: string;
  dailyNotesFolder?: string;
}

export interface ObsidianWidgetConfig {
  vaultPath: string;
  vaults?: ObsidianVaultEntry[];
  activeVaultId?: string; // 'all' or vault entry id
  quickNoteFolder: string;
  dailyNotesFolder: string;
  defaultTags: string;
  maxNotes: number;
  openInObsidianAfterCreate: boolean;
}

export type TaskPriority = 'low' | 'medium' | 'high';

export interface TaskItem {
  id: string;
  title: string;
  done: boolean;
  priority: TaskPriority;
  dueDate?: string; // YYYY-MM-DD
  category?: string;
  createdAt: string;
  addedBy?: 'user' | 'ai';
}

export interface TasksWidgetConfig {
  items: TaskItem[];
  defaultFilter: 'active' | 'completed' | 'all';
  showCompletedCount: boolean;
}

export interface GoogleSearchWidgetConfig {
  defaultAction: 'inline' | 'browser';
  maxResults: number;
  history: string[];
}

export interface RssFeedSourceConfig {
  id: string;
  name: string;
  url: string;
  color: string;
  enabled: boolean;
}

export interface RssWidgetConfig {
  sources: RssFeedSourceConfig[];
  maxItems: number;
  refreshMinutes: number;
}

export interface AudiobookshelfWidgetConfig {
  serverUrl: string;
  limit: number;
  refreshMinutes: number;
  defaultTab: 'in-progress' | 'recent';
}

export interface N8nWidgetConfig {
  serverUrl: string;
  limit: number;
  refreshMinutes: number;
  defaultTab: 'executions' | 'workflows';
  allowSelfSigned?: boolean;
}

export interface DiceMacro {
  id: string;
  label: string;
  formula: string;
}

export interface DiceWidgetConfig {
  characterName: string;
  autoPostDiscord: boolean;
  macros: DiceMacro[];
}

export interface FocusTimerWidgetConfig {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  longBreakInterval: number;
  enableSound: boolean;
  enableNotifications: boolean;
  sessionsCompletedToday: number;
  focusMinutesToday: number;
  lastSessionDate: string;
}

export type SocialAppPresetId =
  | 'discord-web'
  | 'whatsapp'
  | 'telegram-web'
  | 'messenger'
  | 'slack'
  | 'bluesky'
  | 'custom';

export interface SocialsWidgetConfig {
  mode: 'embedded' | 'discord-bot' | 'discord-webhook';
  activeApp: SocialAppPresetId;
  customUrl: string;
  discordChannelId: string;
  discordChannelName: string;
  webhookUsername: string;
  refreshSeconds: number;
}

export type MusicServiceId = 'spotify' | 'apple-music' | 'youtube-music' | 'soundcloud' | 'custom';

export interface MusicWidgetConfig {
  activeService: MusicServiceId;
  customUrl: string;
}

export interface SysMonWidgetConfig {
  refreshSeconds: number;
  showDisks: boolean;
  showNetwork: boolean;
}

export interface UptimeTargetConfig {
  id: string;
  name: string;
  url: string;
  expectedStatus?: number;
}

export interface UptimeWidgetConfig {
  targets: UptimeTargetConfig[];
  refreshSeconds: number;
}

export type ServerProtocol = 'lifeboard-agent' | 'proxmox' | 'glances' | 'netdata';

export interface RemoteServerConfig {
  id: string;
  name: string;
  protocol: ServerProtocol;
  url: string;
  username?: string;
  proxmoxNode?: string;
  allowSelfSigned?: boolean;
}

export interface ServerMonitorWidgetConfig {
  hosts: RemoteServerConfig[];
  refreshSeconds: number;
  showProxmoxGuests: boolean;
}

export type PetBodyStyle =
  | 'blob'
  | 'cat'
  | 'fox'
  | 'dragon'
  | 'axolotl'
  | 'owl'
  | 'ghost'
  | 'robot'
  | 'mushroom'
  | 'frog'
  | 'bunny'
  | 'alien';

export type PetAccessory =
  | 'none'
  | 'crown'
  | 'wizard-hat'
  | 'bow'
  | 'headphones'
  | 'halo'
  | 'sunglasses'
  | 'scarf'
  | 'sprout'
  | 'horns';

export type PetBackdrop =
  | 'meadow'
  | 'starry-night'
  | 'cozy-room'
  | 'pixel-forest'
  | 'sakura'
  | 'cyber-grid'
  | 'ocean';

export interface PetFoodItem {
  id: string;
  name: string;
  emoji: string;
  hungerRestore: number;
  happinessBoost: number;
  energyBoost?: number;
  favorite?: boolean;
}

export interface PetToyItem {
  id: string;
  name: string;
  emoji: string;
  happinessBoost: number;
  energyCost: number;
}

export interface PetWidgetConfig {
  name: string;
  speciesLabel: string;
  bodyStyle: PetBodyStyle;
  primaryColor: string;
  secondaryColor: string;
  eyeColor: string;
  accessory: PetAccessory;
  backdrop: PetBackdrop;
  personality: string;
  customPhrases: string[];
  foods: PetFoodItem[];
  toys: PetToyItem[];
  hunger: number;
  happiness: number;
  energy: number;
  cleanliness: number;
  level: number;
  xp: number;
  bornAt: string;
  lastTickAt: string;
  isSleeping: boolean;
  poopCount: number;
  lastAiMessage?: string;
  lastAiActionAt?: string;
}

export type AnyWidgetConfig =
  | ClockWidgetConfig
  | WeatherWidgetConfig
  | GitHubWidgetConfig
  | CalendarWidgetConfig
  | AiChatWidgetConfig
  | NotesWidgetConfig
  | WhoisWidgetConfig
  | TwitterWidgetConfig
  | TelegramWidgetConfig
  | ObsidianWidgetConfig
  | TasksWidgetConfig
  | GoogleSearchWidgetConfig
  | RssWidgetConfig
  | AudiobookshelfWidgetConfig
  | N8nWidgetConfig
  | DiceWidgetConfig
  | FocusTimerWidgetConfig
  | SocialsWidgetConfig
  | MusicWidgetConfig
  | SysMonWidgetConfig
  | UptimeWidgetConfig
  | ServerMonitorWidgetConfig
  | PetWidgetConfig;

export interface WidgetInstance {
  id: string;
  type: WidgetType;
  title: string;
  x: number; // 0-indexed column (0..11)
  y: number; // 0-indexed row
  w: number; // span columns (1..12)
  h: number; // span rows (1..12)
  hidden?: boolean;
  hideHeader?: boolean;
  customAccent?: string;
  config: AnyWidgetConfig;
}

export interface DashboardPage {
  id: string;
  name: string;
  icon: string;
  widgets: WidgetInstance[];
}

export type BackgroundStyle = 'mesh' | 'aurora' | 'dots' | 'solid' | 'image';
export type GlassIntensity = 'standard' | 'frosted' | 'liquid';
export type UiStylePreset =
  | 'glass'
  | 'solid'
  | 'neobrutal'
  | 'retro-terminal'
  | 'minimal'
  | 'cozy-paper'
  | 'neon-cyber';
export type FontFamilyPreset = 'system' | 'rounded' | 'serif' | 'mono';
export type TopBarMode = 'visible' | 'auto-hide' | 'hidden';

export type AmbientSceneType =
  | 'none'
  | 'leaves'
  | 'petals'
  | 'snow'
  | 'rain'
  | 'fireflies'
  | 'stars'
  | 'bubbles'
  | 'embers'
  | 'matrix'
  | 'custom-particles';

export type ParticleShape =
  | 'leaf'
  | 'petal'
  | 'circle'
  | 'star'
  | 'diamond'
  | 'spark'
  | 'line'
  | 'emoji';

export interface AmbientSceneConfig {
  type: AmbientSceneType;
  colors?: string[];
  emojis?: string[];
  shape?: ParticleShape;
  count?: number; // 10 - 160
  speed?: number; // 0.2 - 3.0
  size?: number; // 4 - 36
  direction?: 'down' | 'up' | 'left' | 'right' | 'float';
  sway?: number; // 0 - 2.0
  opacity?: number; // 0.15 - 1.0
}

export interface CustomColorsConfig {
  enabled: boolean;
  background: string;
  surface: string;
  textPrimary: string;
  textSecondary: string;
  border: string;
  accentSecondary: string;
}

export interface ThemeConfig {
  presetId: string;
  colorMode: 'dark' | 'light' | 'system';
  accentColor: string;
  customColors: CustomColorsConfig;
  backgroundStyle: BackgroundStyle;
  backgroundImage?: string;
  backgroundDim: number; // 0 - 0.85
  uiStyle?: UiStylePreset;
  fontFamily?: FontFamilyPreset;
  ambientScene?: AmbientSceneConfig;
  customCss?: string;
  glassBlur: number; // px (0 - 36)
  glassIntensity?: GlassIntensity;
  windowOpacity?: number; // 0.25 - 1.0 (translucent desktop glass backdrop)
  cardOpacity: number; // 0.22 - 0.98
  borderRadius: number; // px (0 - 28)
  gridGap: number; // px (8 - 28)
  rowHeight: number; // px (64 - 120)
  fontScale: number; // 0.85 - 1.2
  showTopBar: boolean;
  topBarMode?: TopBarMode;
  userName: string;
}

export interface AiGlobalSettings {
  provider: AiProvider;
  models: Record<AiProvider, string>;
  openaiBaseUrl: string;
  ollamaBaseUrl: string;
}

export type DockEdge = 'left' | 'right' | 'bottom';

export interface DisplayInfo {
  id: number;
  label: string;
  width: number;
  height: number;
  x: number;
  y: number;
  isPrimary: boolean;
}

export interface WindowSettingsConfig {
  mode: 'full' | 'dock';
  alwaysOnTop: boolean;
  minimizeToDock?: boolean;
  dockEdge: DockEdge;
  dockExpandedWidth: number; // px (380 - 1100) for left/right dock
  dockExpandedHeight: number; // px (320 - 860) for bottom dock
  dockRailWidth: number; // px (54 - 80)
  dockAutoCollapse: boolean;
  dockPinned: boolean;
  displayId: number | null;
}

export interface DockRuntimeState {
  mode: 'full' | 'dock';
  expanded: boolean;
  pinned: boolean;
  alwaysOnTop: boolean;
  dockEdge: DockEdge;
  displayId: number | null;
  isMaximized: boolean;
}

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
  lastSyncedAt?: string;
}

export interface SyncStatusResult {
  ok: boolean;
  direction?: 'push' | 'pull' | 'noop';
  timestamp: string;
  message: string;
  gistId?: string;
  secretsSynced?: number;
  remoteConfig?: AppConfig;
}

export interface AppConfig {
  version: number;
  updatedAt?: string;
  activePageId: string;
  pages: DashboardPage[];
  theme: ThemeConfig;
  ai: AiGlobalSettings;
  window: WindowSettingsConfig;
  sync: SyncSettingsConfig;
}

export interface WidgetContextSnapshot {
  widgetId: string;
  widgetType: WidgetType;
  title: string;
  updatedAt: string;
  summary: string;
}

// IPC response shapes matching electron/services/*
export interface GeoLocationResult {
  id: number;
  name: string;
  admin1?: string;
  country: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

export interface WeatherForecastResult {
  locationName: string;
  latitude: number;
  longitude: number;
  timezone: string;
  units: 'imperial' | 'metric';
  fetchedAt: string;
  current: {
    temperature: number;
    apparentTemperature: number;
    humidity: number;
    windSpeed: number;
    weatherCode: number;
    isDay: boolean;
  };
  hourly: Array<{
    time: string;
    temperature: number;
    weatherCode: number;
    precipProbability: number;
  }>;
  daily: Array<{
    date: string;
    weatherCode: number;
    tempMax: number;
    tempMin: number;
    precipProbability: number;
    sunrise: string;
    sunset: string;
  }>;
}

export interface GitHubRepoSummary {
  fullName: string;
  description: string | null;
  htmlUrl: string;
  language: string | null;
  stars: number;
  forks: number;
  openIssues: number;
  defaultBranch: string;
  pushedAt: string;
  isPrivate: boolean;
  latestRelease?: string;
}

export interface GitHubCommitItem {
  repo: string;
  sha: string;
  message: string;
  author: string;
  date: string;
  htmlUrl: string;
}

export interface GitHubIssueOrPr {
  repo: string;
  number: number;
  title: string;
  author: string;
  state: string;
  isPr: boolean;
  draft?: boolean;
  labels: Array<{ name: string; color: string }>;
  updatedAt: string;
  htmlUrl: string;
}

export interface GitHubTrackerResponse {
  fetchedAt: string;
  rateLimitRemaining?: number;
  repos: GitHubRepoSummary[];
  commits: GitHubCommitItem[];
  pullRequests: GitHubIssueOrPr[];
  issues: GitHubIssueOrPr[];
  errors: string[];
}

export interface GitHubAccountRepoItem {
  fullName: string;
  name: string;
  owner: string;
  isPrivate: boolean;
  description: string | null;
  language: string | null;
  stars: number;
  pushedAt: string;
}

export interface GitHubAccountReposResponse {
  authenticated: boolean;
  login?: string;
  repos: GitHubAccountRepoItem[];
}

export interface AiModelOption {
  id: string;
  displayName: string;
  description?: string;
}

export interface CalendarEventItem {
  id: string;
  calendarId: string;
  calendarName: string;
  calendarColor: string;
  title: string;
  description?: string;
  location?: string;
  start: string;
  end: string;
  allDay: boolean;
  isRecurring: boolean;
}

export interface CalendarFetchResult {
  fetchedAt: string;
  events: CalendarEventItem[];
  errors: Array<{ calendarId: string; calendarName: string; message: string }>;
}

export interface WebSearchResultItem {
  title: string;
  url: string;
  snippet: string;
  displayUrl?: string;
}

export interface WebSearchResponse {
  query: string;
  engine: 'google-cse' | 'duckduckgo';
  fetchedAt: string;
  results: WebSearchResultItem[];
  googleUrl: string;
}

export interface RssArticleItem {
  id: string;
  feedId: string;
  feedName: string;
  feedColor: string;
  title: string;
  link: string;
  snippet: string;
  publishedAt: string;
  author?: string;
}

export interface RssFetchResponse {
  fetchedAt: string;
  items: RssArticleItem[];
  errors: Array<{ feedId: string; feedName: string; message: string }>;
}

export interface AbsItemSummary {
  id: string;
  episodeId?: string;
  title: string;
  seriesTitle?: string;
  author: string;
  mediaType: string;
  durationSec: number;
  currentTimeSec: number;
  progress: number;
  isFinished: boolean;
  lastUpdate?: string;
  addedAt?: string;
  publishedAt?: string;
  coverDataUrl?: string;
  webUrl: string;
}

export interface AbsEpisodeItem {
  id: string;
  libraryItemId: string;
  title: string;
  season?: string;
  episode?: string;
  publishedAt?: string;
  durationSec: number;
  currentTimeSec: number;
  progress: number;
  isFinished: boolean;
}

export interface AbsPlaybackTrack {
  index: number;
  title: string;
  startOffset: number;
  duration: number;
  proxyUrl: string;
}

export interface AbsPlaybackSession {
  sessionId: string;
  libraryItemId: string;
  episodeId?: string;
  title: string;
  subtitle: string;
  currentTime: number;
  duration: number;
  coverDataUrl?: string;
  tracks: AbsPlaybackTrack[];
}

export interface AbsDashboardResponse {
  fetchedAt: string;
  serverUrl: string;
  missingToken?: boolean;
  missingUrl?: boolean;
  inProgress: AbsItemSummary[];
  recentlyAdded: AbsItemSummary[];
  stats: {
    todaySec: number;
    totalSec: number;
  };
  error?: string;
}

export interface N8nExecutionItem {
  id: string;
  workflowId: string;
  workflowName: string;
  status: string;
  mode: string;
  startedAt: string;
  stoppedAt?: string;
  durationMs?: number;
  webUrl: string;
}

export interface N8nWorkflowItem {
  id: string;
  name: string;
  active: boolean;
  isArchived?: boolean;
  nodeCount: number;
  updatedAt: string;
  webUrl: string;
}

export interface N8nDashboardResponse {
  fetchedAt: string;
  serverUrl: string;
  missingUrl?: boolean;
  missingApiKey?: boolean;
  executions: N8nExecutionItem[];
  workflows: N8nWorkflowItem[];
  summary: {
    activeWorkflows: number;
    totalWorkflows: number;
    recentSuccess: number;
    recentErrors: number;
    recentRunning: number;
  };
}

export interface DiscordChannelMessage {
  id: string;
  author: string;
  authorUsername: string;
  isBot: boolean;
  content: string;
  timestamp: string;
}

export interface DiscordMessagesResponse {
  fetchedAt: string;
  channelId: string;
  messages: DiscordChannelMessage[];
  missingToken?: boolean;
}

export interface DiskUsageInfo {
  mount: string;
  usedGb: number;
  totalGb: number;
  percent: number;
}

export interface SystemMetricsSnapshot {
  sampledAt: string;
  hostname: string;
  platform: string;
  osRelease: string;
  arch: string;
  cpuModel: string;
  cpuCores: number;
  cpuPercent: number;
  memUsedGb: number;
  memTotalGb: number;
  memPercent: number;
  uptimeSeconds: number;
  localIp: string;
  disks: DiskUsageInfo[];
}

export interface UptimeCheckResult {
  id: string;
  name: string;
  url: string;
  status: 'up' | 'degraded' | 'down';
  httpStatus?: number;
  latencyMs: number;
  checkedAt: string;
  error?: string;
}

export interface UptimeBatchResponse {
  checkedAt: string;
  results: UptimeCheckResult[];
}

export interface ProxmoxGuestSummary {
  vmid: number;
  name: string;
  type: 'vm' | 'lxc';
  status: string;
  cpuPercent: number;
  memPercent: number;
}

export interface RemoteServerMetrics {
  id: string;
  name: string;
  protocol: ServerProtocol;
  url: string;
  online: boolean;
  latencyMs: number;
  checkedAt: string;
  hostname?: string;
  osInfo?: string;
  uptimeSeconds?: number;
  cpuPercent?: number;
  cpuCores?: number;
  memUsedGb?: number;
  memTotalGb?: number;
  memPercent?: number;
  diskUsedGb?: number;
  diskTotalGb?: number;
  diskPercent?: number;
  tempC?: number;
  proxmox?: {
    nodeName: string;
    vmsRunning: number;
    vmsTotal: number;
    lxcRunning: number;
    lxcTotal: number;
    guests: ProxmoxGuestSummary[];
  };
  error?: string;
}

export interface RemoteServersResponse {
  checkedAt: string;
  hosts: RemoteServerMetrics[];
}

export interface AppStateSummaryForAi {
  userName?: string;
  activePageName: string;
  pages: Array<{ id: string; name: string; widgetCount: number }>;
  activeWidgets: Array<{
    id: string;
    type: string;
    title: string;
    x: number;
    y: number;
    w: number;
    h: number;
    hidden?: boolean;
    hideHeader?: boolean;
    customAccent?: string;
    configSummary?: Record<string, unknown>;
  }>;
  themePresetId: string;
  colorMode: string;
  accentColor: string;
  backgroundStyle?: string;
  uiStyle?: string;
  fontFamily?: string;
  ambientSceneType?: string;
  hasCustomCss?: boolean;
  glassIntensity?: string;
  glassBlur?: number;
  windowOpacity?: number;
  cardOpacity?: number;
  borderRadius?: number;
  gridGap?: number;
  rowHeight?: number;
  fontScale?: number;
  topBarMode?: string;
  customColors?: CustomColorsConfig;
  windowMode: 'full' | 'dock';
  alwaysOnTop: boolean;
  minimizeToDock?: boolean;
  dockEdge: DockEdge;
  dockPinned?: boolean;
  dockAutoCollapse?: boolean;
}

export interface LifeboardAiAction {
  action:
    | 'add_task'
    | 'complete_task'
    | 'remove_task'
    | 'clear_completed_tasks'
    | 'add_widget'
    | 'update_widget'
    | 'configure_widget'
    | 'arrange_layout'
    | 'remove_widget'
    | 'add_page'
    | 'switch_page'
    | 'set_theme'
    | 'set_window_mode'
    | 'interact_pet'
    | 'create_obsidian_note'
    | 'append_obsidian_daily'
    | 'open_url'
    | 'web_search';
  [key: string]: unknown;
}

export interface AiActionExecutionLog {
  action: string;
  ok: boolean;
  summary: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  provider?: AiProvider;
  model?: string;
  webSources?: WebSearchResultItem[];
  searchedQueries?: string[];
  actionLogs?: AiActionExecutionLog[];
}

export interface WhoisDomainRecord {
  domain: string;
  expiresAt: string | null;
  registrar?: string;
  createdAt?: string | null;
  registered?: boolean;
  checkedAt: string;
  fromCache: boolean;
  error?: string;
}

export interface WhoisLookupResponse {
  fetchedAt: string;
  records: WhoisDomainRecord[];
  missingApiKey: boolean;
  callsUsedThisMinute: number;
  maxCallsPerMinute: number;
  pendingCount: number;
  rateLimited: boolean;
}

export interface SocialPostItem {
  id: string;
  author: string;
  handle?: string;
  text: string;
  publishedAt: string;
  url?: string;
  metrics?: {
    likes?: number;
    reposts?: number;
    replies?: number;
    views?: string;
  };
}

export interface TwitterFeedResponse {
  fetchedAt: string;
  mode: 'api' | 'rss';
  accountName?: string;
  accountHandle?: string;
  posts: SocialPostItem[];
  missingApiKey?: boolean;
  fromCache?: boolean;
  error?: string;
}

export interface TelegramFeedResponse {
  fetchedAt: string;
  mode: 'public-channels' | 'bot-api';
  posts: SocialPostItem[];
  missingBotToken?: boolean;
  errors: string[];
}

export interface ObsidianNoteSummary {
  relativePath: string;
  title: string;
  folder: string;
  modifiedAt: string;
  size: number;
  excerpt: string;
  tags: string[];
  openTasks: string[];
}

export interface ObsidianScanResult {
  vaultPath: string;
  vaultName: string;
  scannedAt: string;
  totalNotes: number;
  modifiedToday: number;
  notes: ObsidianNoteSummary[];
  openTasks: Array<{ noteTitle: string; relativePath: string; text: string }>;
}

export interface LifeboardBridge {
  platform: string;
  loadConfig: () => Promise<AppConfig | null>;
  saveConfig: (config: AppConfig) => Promise<{ ok: boolean; error?: string }>;
  exportConfig: (config: AppConfig) => Promise<{ ok: boolean; canceled?: boolean; filePath?: string }>;
  importConfig: () => Promise<{ ok: boolean; canceled?: boolean; config?: AppConfig; error?: string }>;
  getSecretsStatus: () => Promise<Record<string, boolean>>;
  setSecret: (key: string, value: string) => Promise<{ ok: boolean; encrypted: boolean }>;
  openExternal: (url: string) => Promise<void>;
  pickImageFile: () => Promise<string | null>;
  pickIcsFile: () => Promise<{ name: string; content: string } | null>;
  searchWeatherLocations: (query: string) => Promise<GeoLocationResult[]>;
  fetchWeather: (params: {
    latitude: number;
    longitude: number;
    locationName: string;
    units: 'imperial' | 'metric';
  }) => Promise<WeatherForecastResult>;
  fetchGitHubUserRepos: (username: string) => Promise<string[]>;
  fetchGitHubMyRepos: () => Promise<GitHubAccountReposResponse>;
  fetchGitHubTracker: (params: {
    repos: string[];
    username?: string;
    includeCommits?: boolean;
    includePrs?: boolean;
    includeIssues?: boolean;
  }) => Promise<GitHubTrackerResponse>;
  fetchCalendars: (params: {
    sources: CalendarSourceConfig[];
    daysBack?: number;
    daysAhead?: number;
  }) => Promise<CalendarFetchResult>;
  sendAiChat: (payload: {
    provider: AiProvider;
    model: string;
    baseUrl?: string;
    customSystemPrompt?: string;
    allowWebSearch?: boolean;
    allowAppActions?: boolean;
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
    dashboardContext: WidgetContextSnapshot[];
    appState?: AppStateSummaryForAi;
  }) => Promise<{
    reply: string;
    provider: AiProvider;
    model: string;
    actions: LifeboardAiAction[];
    webSources: WebSearchResultItem[];
    searchedQueries: string[];
  }>;
  listOllamaModels: (baseUrl?: string) => Promise<string[]>;
  listAiModels: (params: { provider: AiProvider; baseUrl?: string }) => Promise<AiModelOption[]>;
  lookupWhoisDomains: (params: {
    domains: string[];
    provider?: WhoisProvider;
    refreshSchedule?: WhoisRefreshSchedule;
    cacheHours?: number;
    maxCallsPerMinute?: number;
    forceRefresh?: boolean;
    onlyDomain?: string;
  }) => Promise<WhoisLookupResponse>;
  fetchTwitterFeed: (params: {
    mode: 'api' | 'rss';
    username?: string;
    rssUrl?: string;
    maxItems?: number;
    forceRefresh?: boolean;
  }) => Promise<TwitterFeedResponse>;
  fetchTelegramFeed: (params: {
    mode: 'public-channels' | 'bot-api';
    channels?: string[];
    chatIdFilter?: string;
    maxItems?: number;
  }) => Promise<TelegramFeedResponse>;
  sendTelegramMessage: (params: {
    chatId: string;
    text: string;
  }) => Promise<{ ok: boolean }>;

  // Discord Bot & Webhook
  fetchDiscordMessages: (params: {
    channelId: string;
    limit?: number;
  }) => Promise<DiscordMessagesResponse>;
  sendDiscordMessage: (params: {
    channelId: string;
    content: string;
  }) => Promise<{ ok: boolean; id?: string }>;
  postDiscordWebhook: (params: {
    webhookUrl?: string;
    secretKey?: string;
    username?: string;
    content?: string;
    embed?: { title: string; description: string; color?: number; footer?: string };
  }) => Promise<{ ok: boolean }>;

  // PC Monitor, Remote Servers & Uptime Monitor
  getSystemMetrics: () => Promise<SystemMetricsSnapshot>;
  pollRemoteServers: (hosts: RemoteServerConfig[]) => Promise<RemoteServersResponse>;
  checkUptimeTargets: (targets: UptimeTargetConfig[]) => Promise<UptimeBatchResponse>;

  // Window, Always-On-Top & Collapsible Edge Dock controls
  getWindowState: () => Promise<DockRuntimeState>;
  listDisplays: () => Promise<DisplayInfo[]>;
  applyWindowSettings: (settings: Partial<WindowSettingsConfig>) => Promise<DockRuntimeState>;
  setDockExpanded: (expanded: boolean) => Promise<DockRuntimeState>;
  setDockHoldOpen: (hold: boolean) => Promise<void>;
  windowAction: (action: 'minimize' | 'maximize' | 'close') => Promise<DockRuntimeState | void>;
  onWindowStateChange: (cb: (state: DockRuntimeState) => void) => () => void;

  // Obsidian Local Vault
  pickObsidianVault: () => Promise<string | null>;
  scanObsidianVault: (params: {
    vaultPath: string;
    maxNotes?: number;
    searchQuery?: string;
  }) => Promise<ObsidianScanResult>;
  readObsidianNote: (params: {
    vaultPath: string;
    relativePath: string;
  }) => Promise<{ title: string; relativePath: string; content: string; modifiedAt: string }>;
  createObsidianQuickNote: (params: {
    vaultPath: string;
    folder?: string;
    title: string;
    content: string;
    tags?: string[];
  }) => Promise<{ relativePath: string; title: string }>;
  appendObsidianDailyNote: (params: {
    vaultPath: string;
    dailyFolder?: string;
    text: string;
  }) => Promise<{ relativePath: string; title: string }>;

  // Web / Google Search
  webSearch: (params: { query: string; limit?: number }) => Promise<WebSearchResponse>;

  // RSS, Audiobookshelf & n8n
  fetchRssFeeds: (params: {
    sources: RssFeedSourceConfig[];
    maxItems?: number;
  }) => Promise<RssFetchResponse>;
  fetchAudiobookshelf: (params: {
    serverUrl: string;
    limit?: number;
  }) => Promise<AbsDashboardResponse>;
  fetchAbsPodcastEpisodes: (params: {
    serverUrl: string;
    libraryItemId: string;
  }) => Promise<{ title: string; author: string; episodes: AbsEpisodeItem[] }>;
  startAbsPlayback: (params: {
    serverUrl: string;
    libraryItemId: string;
    episodeId?: string;
  }) => Promise<AbsPlaybackSession>;
  syncAbsProgress: (params: {
    serverUrl: string;
    libraryItemId: string;
    episodeId?: string;
    currentTime: number;
    duration: number;
    isFinished?: boolean;
  }) => Promise<{ ok: boolean }>;
  fetchN8nDashboard: (params: {
    serverUrl: string;
    limit?: number;
    statusFilter?: string;
    allowSelfSigned?: boolean;
  }) => Promise<N8nDashboardResponse>;
  toggleN8nWorkflow: (params: {
    serverUrl: string;
    workflowId: string;
    active: boolean;
    allowSelfSigned?: boolean;
  }) => Promise<{ ok: boolean; active: boolean }>;

  // Software Auto-Updater
  getUpdaterState: () => Promise<UpdaterState>;
  checkForUpdates: () => Promise<UpdaterState>;
  downloadUpdate: () => Promise<UpdaterState>;
  installUpdateNow: () => Promise<void>;
  onUpdaterStateChange: (cb: (state: UpdaterState) => void) => () => void;

  // Cross-Device Sync
  pickSyncFolder: () => Promise<string | null>;
  pushSync: (params: {
    settings: SyncSettingsConfig;
    localConfig: AppConfig;
  }) => Promise<SyncStatusResult>;
  pullSync: (params: {
    settings: SyncSettingsConfig;
    localConfig: AppConfig;
  }) => Promise<SyncStatusResult>;
  smartSync: (params: {
    settings: SyncSettingsConfig;
    localConfig: AppConfig;
    localUpdatedAt?: string;
  }) => Promise<SyncStatusResult>;
  watchSyncFolder: (folderPath: string) => Promise<void>;
  onSyncExternalFolderChange: (cb: () => void) => () => void;
}

declare global {
  interface Window {
    lifeboard?: LifeboardBridge;
  }
}
