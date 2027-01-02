import React from 'react';
import {
  Activity,
  AtSign,
  BookOpen,
  Bot,
  Calendar,
  CheckSquare,
  Clock,
  CloudSun,
  Cpu,
  Dices,
  GitBranch,
  Globe,
  Headphones,
  Heart,
  MessageSquare,
  Music,
  Rss,
  Search,
  Send,
  Server,
  StickyNote,
  Timer,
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
import { DiceWidget, DiceWidgetSettings } from './DiceWidget';
import { FocusTimerWidget, FocusTimerWidgetSettings } from './FocusTimerWidget';
import { GitHubWidget, GitHubWidgetSettings } from './GitHubWidget';
import { GoogleSearchWidget, GoogleSearchWidgetSettings } from './GoogleSearchWidget';
import { MusicWidget, MusicWidgetSettings } from './MusicWidget';
import { N8nWidget, N8nWidgetSettings } from './N8nWidget';
import { NotesWidget, NotesWidgetSettings } from './NotesWidget';
import { ObsidianWidget, ObsidianWidgetSettings } from './ObsidianWidget';
import { PetWidget, PetWidgetSettings } from './PetWidget';
import { RssWidget, RssWidgetSettings } from './RssWidget';
import { ServerMonitorWidget, ServerMonitorWidgetSettings } from './ServerMonitorWidget';
import { SocialsWidget, SocialsWidgetSettings } from './SocialsWidget';
import { SysMonWidget, SysMonWidgetSettings } from './SysMonWidget';
import { TasksWidget, TasksWidgetSettings } from './TasksWidget';
import { TelegramWidget, TelegramWidgetSettings } from './TelegramWidget';
import { TwitterWidget, TwitterWidgetSettings } from './TwitterWidget';
import { UptimeWidget, UptimeWidgetSettings } from './UptimeWidget';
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
  category: 'Essentials' | 'Productivity' | 'Developer' | 'Social' | 'Media & Fun' | 'AI';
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
      refreshSchedule: 'weekly',
      maxCallsPerMinute: 20,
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
  {
    type: 'socials',
    name: 'Socials & Chat Hub',
    description: 'Send & receive messages in Discord, WhatsApp, Telegram Web, Messenger, Slack, or Bluesky — plus native Discord Bot & Webhook support.',
    category: 'Social',
    icon: MessageSquare,
    defaultSize: { w: 4, h: 5 },
    minSize: { w: 3, h: 3 },
    defaultConfig: () => ({
      mode: 'embedded',
      activeApp: 'discord-web',
      customUrl: '',
      discordChannelId: '',
      discordChannelName: '',
      webhookUsername: 'Lifeboard',
      refreshSeconds: 20,
    }),
    component: SocialsWidget,
    settingsComponent: SocialsWidgetSettings,
  },
  {
    type: 'music',
    name: 'Music Player Hub',
    description: 'Switch seamlessly between YouTube Music, Spotify, Apple Music, SoundCloud, or a self-hosted music web player.',
    category: 'Media & Fun',
    icon: Music,
    defaultSize: { w: 4, h: 5 },
    minSize: { w: 3, h: 3 },
    defaultConfig: () => ({
      activeService: 'youtube-music',
      customUrl: '',
    }),
    component: MusicWidget,
    settingsComponent: MusicWidgetSettings,
  },
  {
    type: 'dice',
    name: 'D&D Dice Roller',
    description: 'Polyhedral dice (d4–d100), Advantage/Disadvantage, 4d6kh3 formulas, saved macros, roll log, and optional Discord webhook posting.',
    category: 'Media & Fun',
    icon: Dices,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    defaultConfig: () => ({
      characterName: '',
      autoPostDiscord: false,
      macros: [
        { id: 'm-atk', label: 'Attack', formula: '1d20+5' },
        { id: 'm-init', label: 'Initiative', formula: '1d20+2' },
        { id: 'm-stat', label: 'Ability Stat', formula: '4d6kh3' },
        { id: 'm-fire', label: 'Fireball', formula: '8d6' },
      ],
    }),
    component: DiceWidget,
    settingsComponent: DiceWidgetSettings,
  },
  {
    type: 'focus',
    name: 'Focus Timer',
    description: 'Pomodoro focus & break countdown ring with completion chime, desktop notifications, and daily focus tracking.',
    category: 'Productivity',
    icon: Timer,
    defaultSize: { w: 3, h: 4 },
    minSize: { w: 3, h: 3 },
    defaultConfig: () => ({
      focusMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      longBreakInterval: 4,
      enableSound: true,
      enableNotifications: true,
      sessionsCompletedToday: 0,
      focusMinutesToday: 0,
      lastSessionDate: '',
    }),
    component: FocusTimerWidget,
    settingsComponent: FocusTimerWidgetSettings,
  },
  {
    type: 'sysmon',
    name: 'PC Monitor',
    description: 'Live CPU usage, RAM consumption, disk capacity bars, system uptime, and local LAN IP on Windows & Linux.',
    category: 'Developer',
    icon: Cpu,
    defaultSize: { w: 4, h: 3 },
    minSize: { w: 3, h: 2 },
    defaultConfig: () => ({
      refreshSeconds: 3,
      showDisks: true,
      showNetwork: true,
    }),
    component: SysMonWidget,
    settingsComponent: SysMonWidgetSettings,
  },
  {
    type: 'uptime',
    name: 'Uptime Monitor',
    description: 'Live HTTP health checks, latency tracking, and history sparklines for your websites and self-hosted services.',
    category: 'Developer',
    icon: Activity,
    defaultSize: { w: 4, h: 3 },
    minSize: { w: 3, h: 2 },
    defaultConfig: () => ({
      targets: [],
      refreshSeconds: 60,
    }),
    component: UptimeWidget,
    settingsComponent: UptimeWidgetSettings,
  },
  {
    type: 'servers',
    name: 'Network & Server Monitor',
    description: 'Monitor remote PCs & servers via Proxmox VE (nodes, VMs, LXCs), Lifeboard Mini-Agent, Glances, or Netdata.',
    category: 'Developer',
    icon: Server,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    defaultConfig: () => ({
      hosts: [],
      refreshSeconds: 15,
      showProxmoxGuests: true,
    }),
    component: ServerMonitorWidget,
    settingsComponent: ServerMonitorWidgetSettings,
  },
  {
    type: 'pet',
    name: 'Virtual Pet (Tamagotchi)',
    description: '2D animated companion you can feed, play with, and co-design with Lifeboard AI — custom species, accessories, habitat, snacks & toys.',
    category: 'Media & Fun',
    icon: Heart,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    defaultConfig: () => ({
      name: 'Pip',
      speciesLabel: 'Starlight Blob',
      bodyStyle: 'blob',
      primaryColor: '#818cf8',
      secondaryColor: '#e0e7ff',
      eyeColor: '#1e1b4b',
      accessory: 'sprout',
      backdrop: 'meadow',
      personality: 'Playful, curious, and always ready for a snack',
      customPhrases: [
        'Hi friend! Ready to conquer today?',
        'Ooh, got any snacks?',
        '*happy wiggle*',
        'Ask AI to invent me a new treat!',
      ],
      foods: [
        { id: 'food-berry', name: 'Starberry', emoji: '🍓', hungerRestore: 24, happinessBoost: 12, energyBoost: 5, favorite: true },
        { id: 'food-ramen', name: 'Cozy Ramen', emoji: '🍜', hungerRestore: 38, happinessBoost: 10, energyBoost: 10 },
        { id: 'food-cookie', name: 'Moon Cookie', emoji: '🍪', hungerRestore: 16, happinessBoost: 18, energyBoost: 6 },
      ],
      toys: [
        { id: 'toy-ball', name: 'Bouncy Star', emoji: '⭐', happinessBoost: 22, energyCost: 12 },
        { id: 'toy-yarn', name: 'Glow Yarn', emoji: '🧶', happinessBoost: 26, energyCost: 14 },
      ],
      hunger: 84,
      happiness: 88,
      energy: 90,
      cleanliness: 96,
      level: 1,
      xp: 15,
      bornAt: new Date().toISOString(),
      lastTickAt: new Date().toISOString(),
      isSleeping: false,
      poopCount: 0,
    }),
    component: PetWidget,
    settingsComponent: PetWidgetSettings,
  },
];

export function getWidgetDefinition(type: WidgetType): WidgetDefinition {
  const found = WIDGET_DEFINITIONS.find((w) => w.type === type);
  if (!found) {
    throw new Error(`Unknown widget type: ${type}`);
  }
  return found;
}
