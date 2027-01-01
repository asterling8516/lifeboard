import React from 'react';
import {
  AtSign,
  BookOpen,
  Bot,
  Calendar,
  CheckSquare,
  Clock,
  CloudSun,
  GitBranch,
  Globe,
  Headphones,
  Rss,
  Search,
  Send,
  StickyNote,
  Workflow,
} from 'lucide-react';
import type {
  AiGlobalSettings,
  AnyWidgetConfig,
  WidgetInstance,
  WidgetType,
} from '../types/dashboard';
import { AiChatWidget, AiChatWidgetSettings } from './AiChatWidget';
import { AudiobookshelfWidget, AudiobookshelfWidgetSettings } from './AudiobookshelfWidget';
import { CalendarWidget, CalendarWidgetSettings } from './CalendarWidget';
import { ClockWidget, ClockWidgetSettings } from './ClockWidget';
import { GitHubWidget, GitHubWidgetSettings } from './GitHubWidget';
import { GoogleSearchWidget, GoogleSearchWidgetSettings } from './GoogleSearchWidget';
import { N8nWidget, N8nWidgetSettings } from './N8nWidget';
import { NotesWidget, NotesWidgetSettings } from './NotesWidget';
import { ObsidianWidget, ObsidianWidgetSettings } from './ObsidianWidget';
import { RssWidget, RssWidgetSettings } from './RssWidget';
import { TasksWidget, TasksWidgetSettings } from './TasksWidget';
import { TelegramWidget, TelegramWidgetSettings } from './TelegramWidget';
import { TwitterWidget, TwitterWidgetSettings } from './TwitterWidget';
import { WeatherWidget, WeatherWidgetSettings } from './WeatherWidget';
import { WhoisWidget, WhoisWidgetSettings } from './WhoisWidget';

export interface WidgetComponentProps<TConfig = AnyWidgetConfig> {
  widget: WidgetInstance;
  config: TConfig;
  onUpdateConfig: (partial: Partial<TConfig>) => void;
  onOpenSettings: () => void;
  globalAi: AiGlobalSettings;
  userName: string;
}

export interface WidgetSettingsProps<TConfig = AnyWidgetConfig> {
  widget: WidgetInstance;
  config: TConfig;
  onUpdateConfig: (partial: Partial<TConfig>) => void;
  globalAi: AiGlobalSettings;
  onOpenGlobalSettings: () => void;
}

export interface WidgetDefinition {
  type: WidgetType;
  name: string;
  description: string;
  category: 'Essentials' | 'Productivity' | 'Developer' | 'Social' | 'AI';
  icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>;
  defaultSize: { w: number; h: number };
  minSize: { w: number; h: number };
  defaultConfig: () => AnyWidgetConfig;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  component: React.FC<WidgetComponentProps<any>>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  settingsComponent: React.FC<WidgetSettingsProps<any>>;
}

export const WIDGET_DEFINITIONS: WidgetDefinition[] = [
  {
    type: 'clock',
    name: 'Date & Time',
    description: 'Live customizable clock with date, greeting, ISO week number, and world timezones.',
    category: 'Essentials',
    icon: Clock,
    defaultSize: { w: 4, h: 3 },
    minSize: { w: 2, h: 2 },
    defaultConfig: () => ({
      use24Hour: false,
      showSeconds: true,
      showDate: true,
      showWeekNumber: true,
      showGreeting: true,
      worldClocks: [{ id: `wc-${Date.now()}`, label: 'UTC', timeZone: 'UTC' }],
    }),
    component: ClockWidget,
    settingsComponent: ClockWidgetSettings,
  },
  {
    type: 'weather',
    name: 'Weather',
    description: 'Live local conditions, hourly outlook, and 5-day forecast powered by Open-Meteo (no API key needed).',
    category: 'Essentials',
    icon: CloudSun,
    defaultSize: { w: 4, h: 3 },
    minSize: { w: 2, h: 2 },
    defaultConfig: () => ({
      locationName: 'Chicago, Illinois',
      latitude: 41.8781,
      longitude: -87.6298,
      units: 'imperial',
      refreshMinutes: 15,
      showHourly: true,
      showDaily: true,
    }),
    component: WeatherWidget,
    settingsComponent: WeatherWidgetSettings,
  },
  {
    type: 'calendar',
    name: 'Unified Calendar',
    description: 'Combine Google, Outlook, iCloud, Fastmail, and CalDAV calendars in one color-coded agenda & month view.',
    category: 'Productivity',
    icon: Calendar,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    defaultConfig: () => ({
      sources: [],
      defaultView: 'agenda',
      daysAhead: 30,
      refreshMinutes: 15,
      use24Hour: false,
    }),
    component: CalendarWidget,
    settingsComponent: CalendarWidgetSettings,
  },
  {
    type: 'github',
    name: 'GitHub Tracker',
    description: 'Track repositories, stars, releases, recent commits, pull requests, and open issues.',
    category: 'Developer',
    icon: GitBranch,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    defaultConfig: () => ({
      username: '',
      repos: [],
      refreshMinutes: 10,
      defaultTab: 'repos',
    }),
    component: GitHubWidget,
    settingsComponent: GitHubWidgetSettings,
  },
  {
    type: 'ai-chat',
    name: 'Lifeboard AI Chat',
    description: 'Dashboard-aware AI assistant supporting Gemini, OpenAI, Anthropic, and local Ollama.',
    category: 'AI',
    icon: Bot,
    defaultSize: { w: 4, h: 6 },
    minSize: { w: 3, h: 4 },
    defaultConfig: () => ({
      providerOverride: '',
      modelOverride: '',
      customSystemPrompt: '',
      excludedWidgetIds: [],
      showQuickPrompts: true,
      allowWebSearch: true,
      allowAppActions: true,
    }),
    component: AiChatWidget,
    settingsComponent: AiChatWidgetSettings,
  },
  {
    type: 'notes',
    name: 'Quick Scratchpad',
    description: 'Lightweight checklist or freeform notes pad that also feeds into your AI assistant context.',
    category: 'Productivity',
    icon: StickyNote,
    defaultSize: { w: 4, h: 2 },
    minSize: { w: 2, h: 2 },
    defaultConfig: () => ({
      mode: 'checklist',
      text: '',
      items: [],
    }),
    component: NotesWidget,
    settingsComponent: NotesWidgetSettings,
  },
  {
    type: 'whois',
    name: 'Domain Expiry (WhoisJSON)',
    description: 'Monitor domain renewals via WhoisJSON — alerts within 90/60/30 days or shows the next 3 soonest expirations.',
    category: 'Developer',
    icon: Globe,
    defaultSize: { w: 4, h: 3 },
    minSize: { w: 3, h: 2 },
    defaultConfig: () => ({
      provider: 'whoisjson.com',
      domains: [],
      alertDays: 90,
      cacheHours: 24,
    }),
    component: WhoisWidget,
    settingsComponent: WhoisWidgetSettings,
  },
  {
    type: 'twitter',
    name: 'X / Twitter Feed',
    description: 'Glanceable feed of recent posts from an X account via official X API v2 or RSS/Nitter/RSSHub.',
    category: 'Social',
    icon: AtSign,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    defaultConfig: () => ({
      mode: 'rss',
      username: '',
      rssUrl: '',
      maxItems: 12,
      refreshMinutes: 15,
    }),
    component: TwitterWidget,
    settingsComponent: TwitterWidgetSettings,
  },
  {
    type: 'telegram',
    name: 'Telegram Feed',
    description: 'Stream updates from public Telegram channels (no token needed) or private channels/groups via Bot API.',
    category: 'Social',
    icon: Send,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    defaultConfig: () => ({
      mode: 'public-channels',
      channels: [],
      chatIdFilter: '',
      maxItems: 15,
      refreshMinutes: 5,
    }),
    component: TelegramWidget,
    settingsComponent: TelegramWidgetSettings,
  },
  {
    type: 'obsidian',
    name: 'Obsidian Vault',
    description: 'Browse & search latest vault notes, view open tasks, create Quick Notes, append to Daily Notes, and jump straight into Obsidian.',
    category: 'Productivity',
    icon: BookOpen,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    defaultConfig: () => ({
      vaultPath: '',
      quickNoteFolder: '',
      dailyNotesFolder: '',
      defaultTags: 'quick-note',
      maxNotes: 20,
      openInObsidianAfterCreate: false,
    }),
    component: ObsidianWidget,
    settingsComponent: ObsidianWidgetSettings,
  },
  {
    type: 'tasks',
    name: 'Tasks',
    description: 'Full task manager with priorities, due dates, and tags — both you and Lifeboard AI can add, complete, and remove tasks.',
    category: 'Productivity',
    icon: CheckSquare,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    defaultConfig: () => ({
      items: [],
      defaultFilter: 'active',
      showCompletedCount: true,
    }),
    component: TasksWidget,
    settingsComponent: TasksWidgetSettings,
  },
  {
    type: 'search',
    name: 'Google Search',
    description: 'Search Google right from your dashboard with inline web results, quick engine switches, and search history.',
    category: 'Essentials',
    icon: Search,
    defaultSize: { w: 4, h: 3 },
    minSize: { w: 3, h: 2 },
    defaultConfig: () => ({
      defaultAction: 'inline',
      maxResults: 6,
      history: [],
    }),
    component: GoogleSearchWidget,
    settingsComponent: GoogleSearchWidgetSettings,
  },
  {
    type: 'rss',
    name: 'RSS Feed Reader',
    description: 'Subscribe to blogs, news, Reddit .rss, YouTube channels, and Atom feeds in one color-coded reader.',
    category: 'Social',
    icon: Rss,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    defaultConfig: () => ({
      sources: [],
      maxItems: 25,
      refreshMinutes: 15,
    }),
    component: RssWidget,
    settingsComponent: RssWidgetSettings,
  },
  {
    type: 'audiobookshelf',
    name: 'Audiobookshelf',
    description: 'Continue listening progress, cover art, recently added library items, and daily listening stats from your Audiobookshelf server.',
    category: 'Essentials',
    icon: Headphones,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    defaultConfig: () => ({
      serverUrl: '',
      limit: 8,
      refreshMinutes: 15,
      defaultTab: 'in-progress',
    }),
    component: AudiobookshelfWidget,
    settingsComponent: AudiobookshelfWidgetSettings,
  },
  {
    type: 'n8n',
    name: 'n8n Executions',
    description: 'Monitor live n8n workflow executions, spot failures instantly, and activate or pause workflows right from your dashboard.',
    category: 'Developer',
    icon: Workflow,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    defaultConfig: () => ({
      serverUrl: '',
      limit: 20,
      refreshMinutes: 3,
      defaultTab: 'executions',
    }),
    component: N8nWidget,
    settingsComponent: N8nWidgetSettings,
  },
];

export function getWidgetDefinition(type: WidgetType): WidgetDefinition {
  const found = WIDGET_DEFINITIONS.find((w) => w.type === type);
  if (!found) {
    throw new Error(`Unknown widget type: ${type}`);
  }
  return found;
}
