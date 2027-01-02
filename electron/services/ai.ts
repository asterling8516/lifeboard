import { performWebSearch, type WebSearchResultItem } from './search';
import { getSecret } from './storage';

export type AiProvider = 'gemini' | 'openai' | 'anthropic' | 'ollama';

export interface AiChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface WidgetContextItem {
  widgetId: string;
  widgetType: string;
  title: string;
  updatedAt: string;
  summary: string;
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
  customColors?: {
    enabled: boolean;
    background: string;
    surface: string;
    textPrimary: string;
    textSecondary: string;
    border: string;
    accentSecondary: string;
  };
  windowMode: 'full' | 'dock';
  alwaysOnTop: boolean;
  minimizeToDock?: boolean;
  dockEdge: 'left' | 'right' | 'bottom';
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

export interface AiChatRequest {
  provider: AiProvider;
  model: string;
  baseUrl?: string;
  customSystemPrompt?: string;
  allowWebSearch?: boolean;
  allowAppActions?: boolean;
  messages: AiChatMessage[];
  dashboardContext: WidgetContextItem[];
  appState?: AppStateSummaryForAi;
}

export interface AiChatResponse {
  reply: string;
  provider: AiProvider;
  model: string;
  actions: LifeboardAiAction[];
  webSources: WebSearchResultItem[];
  searchedQueries: string[];
}

function buildSystemPrompt(req: AiChatRequest): string {
  const now = new Date();
  const lines: string[] = [
    'You are the built-in AI assistant inside Lifeboard, the user’s personal desktop life dashboard.',
    `Current local date & time: ${now.toLocaleString()} (${Intl.DateTimeFormat().resolvedOptions().timeZone}).`,
    'Answer concisely, helpfully, and accurately using the live dashboard data below whenever relevant.',
    'If a piece of information is not present in the dashboard context, say so clearly (or search the web if web search is enabled).',
  ];

  if (req.appState) {
    const s = req.appState;
    if (s.userName && s.userName.trim()) {
      lines.push(
        `The user's name is "${s.userName.trim()}". Address them naturally by name when greeting or chatting.`
      );
    }
    const widgetLines = s.activeWidgets
      .map((w) => {
        const cfgStr = w.configSummary ? `, config=${JSON.stringify(w.configSummary)}` : '';
        return `${w.title} [id=${w.id}, type=${w.type}, grid=(x:${w.x},y:${w.y},w:${w.w},h:${w.h})${w.hidden ? ', hidden' : ''}${w.hideHeader ? ', noHeader' : ''}${w.customAccent ? `, accent=${w.customAccent}` : ''}${cfgStr}]`;
      })
      .join('\n  - ');
    const cc = s.customColors;
    const customColorDesc = cc?.enabled
      ? ` | customColors(bg=${cc.background}, surface=${cc.surface}, accent2=${cc.accentSecondary}, text=${cc.textPrimary}, subtext=${cc.textSecondary}, border=${cc.border})`
      : '';
    lines.push(
      '',
      '=== LIFEBOARD APP STATE ===',
      `User name: ${s.userName?.trim() || '(not set)'}`,
      `Active page: "${s.activePageName}" | Pages: ${s.pages.map((p) => `"${p.name}" (${p.widgetCount} widgets)`).join(', ')}`,
      `Widgets on this page (12-column bento grid, x=0..11, w=1..12, y>=0, h=1..12):\n  - ${widgetLines || 'None'}`,
      `Appearance: preset=${s.themePresetId}, uiStyle=${s.uiStyle ?? 'glass'}, font=${s.fontFamily ?? 'system'}, scene=${s.ambientSceneType ?? 'none'}${s.hasCustomCss ? ' (+customCSS)' : ''}, colorMode=${s.colorMode}, accent=${s.accentColor}, bg=${s.backgroundStyle ?? 'mesh'}, glass=${s.glassIntensity ?? 'frosted'} (blur=${s.glassBlur ?? 24}px, winOpacity=${s.windowOpacity ?? 0.76}, cardOpacity=${s.cardOpacity ?? 0.56}), radius=${s.borderRadius ?? 18}px, gridGap=${s.gridGap ?? 16}px, rowHeight=${s.rowHeight ?? 84}px, fontScale=${s.fontScale ?? 1}, topBar=${s.topBarMode ?? 'visible'}${customColorDesc}`,
      `Window: mode=${s.windowMode}, alwaysOnTop=${s.alwaysOnTop}, minimizeToDock=${Boolean(s.minimizeToDock)}, dockEdge=${s.dockEdge}, dockPinned=${Boolean(s.dockPinned)}, dockAutoCollapse=${s.dockAutoCollapse !== false}`,
      'Available widget types: clock, weather, calendar, github, tasks, search, obsidian, whois, twitter, telegram, rss, audiobookshelf, n8n, socials, music, dice, focus, sysmon, servers, uptime, notes, pet, ai-chat',
      'Available theme presets: liquid-glass, midnight-obsidian, aurora-borealis, cyber-dusk, solar-warmth, nordic-slate, daylight-frost',
      '=== END APP STATE ==='
    );
  }

  if (req.allowAppActions !== false || req.allowWebSearch !== false) {
    lines.push(
      '',
      '=== LIFEBOARD ACTIONS & TOOLS ===',
      'You can directly assist with Lifeboard by outputting one or more fenced JSON blocks labeled `lifeboard-action`.',
      'Format (exact JSON inside ```lifeboard-action ... ```):',
      '```lifeboard-action',
      '{"action":"add_task","title":"Renew domains","priority":"high","dueDate":"2027-01-05"}',
      '```',
      'Only emit actions when the user asks you to do something or when you genuinely need live web info. Always include a short friendly explanation outside the action block.'
    );

    if (req.allowWebSearch !== false) {
      lines.push(
        '',
        'Web search tool (executed automatically before your final reply):',
        '- {"action":"web_search","query":"your search query"} — Use this whenever the user asks about current events, live prices, docs, facts you are unsure about, or explicitly asks you to search the web. When calling web_search, output ONLY the lifeboard-action block and wait for the results.'
      );
    }

    if (req.allowAppActions !== false) {
      lines.push(
        '',
        'App control actions (executed directly inside Lifeboard):',
        '- {"action":"add_task","title":"...","priority":"low"|"medium"|"high","dueDate":"YYYY-MM-DD","category":"...","widgetId":"optional"}',
        '- {"action":"complete_task","taskId":"optional","matchText":"substring of task title","done":true|false,"widgetId":"optional"}',
        '- {"action":"remove_task","taskId":"optional","matchText":"substring of task title","widgetId":"optional"}',
        '- {"action":"clear_completed_tasks","widgetId":"optional"}',
        '- {"action":"add_widget","type":"tasks|search|weather|clock|calendar|github|obsidian|whois|twitter|telegram|rss|audiobookshelf|n8n|socials|music|dice|focus|sysmon|servers|uptime|notes|pet|ai-chat","title":"optional","x":0,"y":0,"w":4,"h":3,"customAccent":"#hex","hideHeader":false,"config":{...optional initial widget config...}} — You can add AND immediately configure a widget in one step by supplying its config fields!',
        '- {"action":"configure_widget","widgetId":"optional","titleMatch":"optional","type":"optional","config":{...fields to merge...},"appendTo":{"sources":[...],"repos":[...],"domains":[...],"worldClocks":[...],"targets":[...],"hosts":[...],"channels":[...],"macros":[...],"items":[...],"vaults":[...],"foods":[...],"toys":[...],"customPhrases":[...]},"removeFrom":{"sources":"match text or url or id"}} — Edit ANY widget’s settings/data! Use `config` to set/replace fields, `appendTo` to add items to an array without overwriting existing ones, and `removeFrom` to remove matching array items.',
        '- {"action":"update_widget","widgetId":"optional","titleMatch":"optional","type":"optional","title":"optional","x":0,"y":0,"w":4,"h":3,"hidden":true|false,"hideHeader":true|false,"customAccent":"#hex or empty string to clear","config":{...optional...},"appendTo":{...optional...},"removeFrom":{...optional...}} — Move, resize, rename, recolor, hide/show, toggle header, or edit config of an existing widget on the active page.',
        '- {"action":"arrange_layout","strategy":"compact|two-column|three-column|focus-ai","widgets":[{"widgetId":"...","titleMatch":"optional","x":0,"y":0,"w":6,"h":4,"hidden":false,"customAccent":"#hex"}]} — Reorganize multiple widgets at once on the 12-column bento grid (supply either a strategy OR an explicit widgets array with non-overlapping x,y,w,h coordinates).',
        '- {"action":"remove_widget","widgetId":"optional","titleMatch":"optional"}',
        '- {"action":"add_page","name":"Page Name"}',
        '- {"action":"switch_page","name":"Page Name"}',
        '- {"action":"set_theme","userName":"optional user name","presetId":"liquid-glass|midnight-obsidian|aurora-borealis|cyber-dusk|solar-warmth|nordic-slate|daylight-frost","uiStyle":"glass|solid|neobrutal|retro-terminal|minimal|cozy-paper|neon-cyber","fontFamily":"system|rounded|serif|mono","colorMode":"dark|light|system","accentColor":"#hex","backgroundStyle":"mesh|aurora|dots|solid","glassIntensity":"standard|frosted|liquid","glassBlur":24,"windowOpacity":0.76,"cardOpacity":0.56,"borderRadius":18,"gridGap":16,"rowHeight":84,"fontScale":1,"topBarMode":"visible|auto-hide|hidden","customColors":{"enabled":true,"background":"#hex","surface":"#hex","accentSecondary":"#hex","textPrimary":"#hex","textSecondary":"#hex","border":"#hex"},"ambientScene":{"type":"none|leaves|petals|snow|rain|fireflies|stars|bubbles|embers|matrix|custom-particles","colors":["#ea580c","#d97706"],"emojis":["optional custom emojis"],"shape":"leaf|petal|circle|star|diamond|spark|line|emoji","count":40,"speed":1,"size":14,"direction":"down|up|left|right|float","sway":1,"opacity":0.75},"customCss":"optional CSS rules targeting .app-bg, .widget-card, .widget-header, .widget-title, .top-bar, .item-card, .btn, .pill, .clock-time, .dock-capsule (no @import or remote URLs)"} — Full creative redesign engine! Combine uiStyle, fontFamily, customColors, ambientScene, and customCss to build ANY visual aesthetic the user imagines (e.g., solid autumn with floating leaves, CRT hacker terminal with matrix rain, pastel cherry blossom paper, underwater bubbles & fish, neo-brutalist studio, synthwave neon, etc.). Pass customCss:"" and ambientScene:{"type":"none"} to clear.',
        '- {"action":"set_window_mode","mode":"full|dock","alwaysOnTop":true|false,"minimizeToDock":true|false,"dockEdge":"left|right|bottom","dockPinned":true|false,"dockAutoCollapse":true|false,"dockExpandedWidth":520,"dockExpandedHeight":500,"dockRailWidth":62}',
        '- {"action":"interact_pet","widgetId":"optional","command":"feed|play|pet|sleep|wake|clean|say","foodName":"optional food name","toyName":"optional toy name","message":"optional speech bubble text"} — Interact directly with the user’s Virtual Pet (feed a snack, play with a toy, pet, tuck in/wake, clean, or show a speech bubble). To co-design the pet’s species, colors, accessories, habitat, custom foods, toys, and phrases, use add_widget or configure_widget on type "pet"!',
        '- {"action":"create_obsidian_note","title":"...","content":"...","tags":["optional"],"vaultName":"optional"}',
        '- {"action":"append_obsidian_daily","text":"...","vaultName":"optional"}',
        '- {"action":"open_url","url":"https://..."}',
        '',
        'Widget config schemas (for `add_widget.config`, `configure_widget`, and `update_widget`):',
        '- rss: { sources: [{ name, url, color:"#38bdf8", enabled:true }], maxItems:25, refreshMinutes:15 }',
        '- clock: { use24Hour:bool, showSeconds:bool, showDate:bool, showWeekNumber:bool, showGreeting:bool, worldClocks: [{ label, timeZone:"America/New_York" }] }',
        '- weather: { locationName:"City, State", latitude:number, longitude:number, units:"imperial"|"metric", refreshMinutes:15, showHourly:bool, showDaily:bool }',
        '- calendar: { sources: [{ name, type:"ics-url"|"caldav", url, color:"#38bdf8", enabled:true }], defaultView:"agenda"|"month"|"today", daysAhead:30, use24Hour:bool }',
        '- github: { username:"handle", repos: ["owner/repo"], refreshMinutes:10, defaultTab:"repos"|"commits"|"prs"|"issues" }',
        '- notes: { mode:"checklist"|"text", text:"...", items: [{ text, done:false }] }',
        '- tasks: { items: [{ title, priority:"low"|"medium"|"high", dueDate:"YYYY-MM-DD", category, done:false }], defaultFilter:"active"|"completed"|"all" }',
        '- whois: { provider:"whoisjson.com"|"whoisjsonapi.com", domains: ["example.com"], alertDays:30|60|90, refreshSchedule:"daily"|"weekly"|"monthly"|"manual", maxCallsPerMinute:20 }',
        '- twitter: { mode:"rss"|"api", username:"handle", rssUrl:"https://...", maxItems:12, refreshMinutes:15 }',
        '- telegram: { mode:"public-channels"|"bot-api", channels: ["channelname"], chatIdFilter:"", maxItems:15, refreshMinutes:5 }',
        '- obsidian: { vaults: [{ name, path, quickNoteFolder:"", dailyNotesFolder:"" }], activeVaultId:"all", defaultTags:"quick-note", maxNotes:20, openInObsidianAfterCreate:bool }',
        '- search: { defaultAction:"inline"|"browser", maxResults:6 }',
        '- audiobookshelf: { serverUrl:"https://...", limit:8, refreshMinutes:15, defaultTab:"in-progress"|"recent" }',
        '- n8n: { serverUrl:"https://...", limit:20, refreshMinutes:3, defaultTab:"executions"|"workflows" }',
        '- socials: { mode:"embedded"|"discord-bot"|"discord-webhook", activeApp:"discord-web"|"whatsapp"|"telegram-web"|"messenger"|"slack"|"bluesky"|"custom", customUrl:"", discordChannelId:"", discordChannelName:"", webhookUsername:"Lifeboard" }',
        '- music: { activeService:"youtube-music"|"spotify"|"apple-music"|"soundcloud"|"custom", customUrl:"" }',
        '- dice: { characterName:"...", autoPostDiscord:bool, macros: [{ label:"Fireball", formula:"8d6" }] }',
        '- focus: { focusMinutes:25, shortBreakMinutes:5, longBreakMinutes:15, longBreakInterval:4, enableSound:bool, enableNotifications:bool }',
        '- sysmon: { refreshSeconds:3, showDisks:bool, showNetwork:bool }',
        '- uptime: { targets: [{ name, url:"https://...", expectedStatus:200 }], refreshSeconds:60 }',
        '- servers: { hosts: [{ name, protocol:"lifeboard-agent"|"proxmox"|"glances"|"netdata", url:"http://...", username:"", proxmoxNode:"", allowSelfSigned:false }], refreshSeconds:15, showProxmoxGuests:bool }',
        '- pet: { name, speciesLabel, bodyStyle:"blob"|"cat"|"fox"|"dragon"|"axolotl"|"owl"|"ghost"|"robot"|"mushroom"|"frog"|"bunny"|"alien", primaryColor:"#hex", secondaryColor:"#hex", eyeColor:"#hex", accessory:"none"|"crown"|"wizard-hat"|"bow"|"headphones"|"halo"|"sunglasses"|"scarf"|"sprout"|"horns", backdrop:"meadow"|"starry-night"|"cozy-room"|"pixel-forest"|"sakura"|"cyber-grid"|"ocean", personality:"...", customPhrases:["..."], foods:[{ name, emoji, hungerRestore:25, happinessBoost:15, energyBoost:5, favorite:bool }], toys:[{ name, emoji, happinessBoost:24, energyCost:12 }] }',
        '- ai-chat: { customSystemPrompt:"...", showQuickPrompts:bool, allowWebSearch:bool, allowAppActions:bool }'
      );
    }
    lines.push('=== END ACTIONS ===');
  }

  if (req.customSystemPrompt && req.customSystemPrompt.trim()) {
    lines.push('', 'User custom instructions:', req.customSystemPrompt.trim());
  }

  if (req.dashboardContext.length > 0) {
    lines.push('', '=== LIVE DASHBOARD CONTEXT ===');
    for (const ctx of req.dashboardContext) {
      lines.push(`\n[${ctx.title} (type=${ctx.widgetType}, id=${ctx.widgetId}) | updated ${ctx.updatedAt}]`);
      lines.push(ctx.summary);
    }
    lines.push('=== END DASHBOARD CONTEXT ===');
  } else {
    lines.push('', '(No live dashboard widgets are currently shared with you.)');
  }

  return lines.join('\n');
}

function parseActionBlocks(rawText: string): {
  cleanText: string;
  actions: LifeboardAiAction[];
} {
  const actions: LifeboardAiAction[] = [];
  const regex = /```lifeboard-action\s*([\s\S]*?)```/gi;
  const cleanText = rawText
    .replace(regex, (_match, jsonBody: string) => {
      try {
        const parsed = JSON.parse(jsonBody.trim()) as unknown;
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item && typeof item === 'object' && 'action' in item) {
              actions.push(item as LifeboardAiAction);
            }
          }
        } else if (parsed && typeof parsed === 'object' && 'action' in parsed) {
          actions.push(parsed as LifeboardAiAction);
        }
      } catch {
        // Ignore malformed JSON block
      }
      return '';
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { cleanText, actions };
}

export interface AiModelOption {
  id: string;
  displayName: string;
  description?: string;
}

export async function listOllamaModels(baseUrl?: string): Promise<string[]> {
  const root = (baseUrl?.trim() || 'http://localhost:11434').replace(/\/+$/, '');
  const res = await fetch(`${root}/api/tags`);
  if (!res.ok) {
    throw new Error(`Ollama responded with ${res.status}`);
  }
  const json = (await res.json()) as { models?: Array<{ name: string }> };
  return (json.models ?? []).map((m) => m.name);
}

export async function listProviderModels(params: {
  provider: AiProvider;
  baseUrl?: string;
}): Promise<AiModelOption[]> {
  if (params.provider === 'gemini') {
    const apiKey = getSecret('geminiApiKey');
    if (!apiKey) {
      throw new Error('Save your Gemini API key first to load available models.');
    }
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=100`
    );
    const json = (await res.json()) as {
      error?: { message?: string };
      models?: Array<{
        name: string;
        displayName?: string;
        description?: string;
        supportedGenerationMethods?: string[];
      }>;
    };
    if (!res.ok) {
      throw new Error(json.error?.message || `Gemini models API returned HTTP ${res.status}`);
    }

    const models = (json.models ?? [])
      .filter((m) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
      .map((m) => {
        const id = m.name.replace(/^models\//, '');
        return {
          id,
          displayName: m.displayName || id,
          description: m.description,
        };
      })
      .filter((m) => !/embedding|aqa|imagen|veo/i.test(m.id));

    // Put flagship Gemini 3 / 2.5 / 2.0 models near the top
    const rank = (id: string) => {
      if (id.includes('gemini-3')) return 0;
      if (id.includes('gemini-2.5')) return 1;
      if (id.includes('gemini-2.0')) return 2;
      if (id.includes('gemini-1.5')) return 3;
      if (id.startsWith('gemini')) return 4;
      return 5;
    };
    models.sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));
    return models;
  }

  if (params.provider === 'openai') {
    const apiKey = getSecret('openaiApiKey');
    const root = (params.baseUrl?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const isLocal = root.includes('localhost') || root.includes('127.0.0.1');
    if (!apiKey && !isLocal) {
      throw new Error('Save your OpenAI API key first to load available models.');
    }
    const headers: Record<string, string> = {};
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const res = await fetch(`${root}/models`, { headers });
    const json = (await res.json()) as {
      error?: { message?: string };
      data?: Array<{ id: string }>;
    };
    if (!res.ok) {
      throw new Error(json.error?.message || `Models API returned HTTP ${res.status}`);
    }
    return (json.data ?? [])
      .map((m) => ({ id: m.id, displayName: m.id }))
      .filter((m) => !/embedding|whisper|tts|dall-e|moderation/i.test(m.id))
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  if (params.provider === 'anthropic') {
    const apiKey = getSecret('anthropicApiKey');
    if (!apiKey) {
      throw new Error('Save your Anthropic API key first to load available models.');
    }
    const res = await fetch('https://api.anthropic.com/v1/models', {
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
    });
    const json = (await res.json()) as {
      error?: { message?: string };
      data?: Array<{ id: string; display_name?: string }>;
    };
    if (!res.ok) {
      throw new Error(json.error?.message || `Anthropic models API returned HTTP ${res.status}`);
    }
    return (json.data ?? []).map((m) => ({
      id: m.id,
      displayName: m.display_name || m.id,
    }));
  }

  // Ollama
  const names = await listOllamaModels(params.baseUrl);
  return names.map((n) => ({ id: n, displayName: n }));
}

async function callProviderRaw(
  provider: AiProvider,
  model: string,
  baseUrl: string | undefined,
  systemPrompt: string,
  messages: AiChatMessage[]
): Promise<string> {
  if (provider === 'gemini') {
    const apiKey = getSecret('geminiApiKey');
    if (!apiKey) {
      throw new Error('Gemini API key is missing. Add it in Customize -> AI & API Keys.');
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: messages.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
      }),
    });

    const data = (await res.json()) as {
      error?: { message?: string };
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    if (!res.ok) {
      throw new Error(data.error?.message || `Gemini API error (${res.status})`);
    }
    return (
      data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim() || ''
    );
  }

  if (provider === 'openai') {
    const apiKey = getSecret('openaiApiKey');
    const root = (baseUrl?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const isLocalEndpoint = root.includes('localhost') || root.includes('127.0.0.1');
    if (!apiKey && !isLocalEndpoint) {
      throw new Error('OpenAI API key is missing. Add it in Customize -> AI & API Keys.');
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const res = await fetch(`${root}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          ...messages.map((m) => ({ role: m.role, content: m.content })),
        ],
      }),
    });

    const data = (await res.json()) as {
      error?: { message?: string };
      choices?: Array<{ message?: { content?: string } }>;
    };
    if (!res.ok) {
      throw new Error(data.error?.message || `OpenAI API error (${res.status})`);
    }
    return data.choices?.[0]?.message?.content?.trim() || '';
  }

  if (provider === 'anthropic') {
    const apiKey = getSecret('anthropicApiKey');
    if (!apiKey) {
      throw new Error('Anthropic API key is missing. Add it in Customize -> AI & API Keys.');
    }

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        system: systemPrompt,
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
      }),
    });

    const data = (await res.json()) as {
      error?: { message?: string };
      content?: Array<{ type: string; text?: string }>;
    };
    if (!res.ok) {
      throw new Error(data.error?.message || `Anthropic API error (${res.status})`);
    }
    return (
      data.content
        ?.filter((b) => b.type === 'text')
        .map((b) => b.text ?? '')
        .join('\n')
        .trim() || ''
    );
  }

  // Ollama local
  const root = (baseUrl?.trim() || 'http://localhost:11434').replace(/\/+$/, '');
  const res = await fetch(`${root}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      messages: [
        { role: 'system', content: systemPrompt },
        ...messages.map((m) => ({ role: m.role, content: m.content })),
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Ollama error (${res.status}): ${errText || 'Is Ollama running?'}`);
  }
  const data = (await res.json()) as { message?: { content?: string } };
  return data.message?.content?.trim() || '';
}

export async function sendAiChat(req: AiChatRequest): Promise<AiChatResponse> {
  const model = req.model.trim();
  if (!model) {
    throw new Error('Please configure a model name in AI settings.');
  }

  const systemPrompt = buildSystemPrompt(req);
  const workingMessages: AiChatMessage[] = [...req.messages];
  const collectedActions: LifeboardAiAction[] = [];
  const webSources: WebSearchResultItem[] = [];
  const searchedQueries: string[] = [];

  // Allow up to 2 tool-use rounds for web_search before producing final answer
  for (let round = 0; round < 3; round++) {
    const rawReply = await callProviderRaw(
      req.provider,
      model,
      req.baseUrl,
      systemPrompt,
      workingMessages
    );

    const { cleanText, actions } = parseActionBlocks(rawReply);
    const searchActions =
      req.allowWebSearch !== false && round < 2
        ? actions.filter((a) => a.action === 'web_search' && typeof a.query === 'string' && a.query.trim())
        : [];
    const appActions = actions.filter((a) => a.action !== 'web_search');
    collectedActions.push(...appActions);

    if (searchActions.length > 0) {
      const searchResultBlocks: string[] = [];
      for (const sa of searchActions.slice(0, 2)) {
        const q = String(sa.query).trim();
        searchedQueries.push(q);
        try {
          const searchRes = await performWebSearch({ query: q, limit: 5 });
          webSources.push(...searchRes.results);
          const formatted = searchRes.results
            .map((r, idx) => `${idx + 1}. ${r.title}\n   URL: ${r.url}\n   Snippet: ${r.snippet}`)
            .join('\n');
          searchResultBlocks.push(
            `Web search results for "${q}":\n${formatted || '(No results returned)'}`
          );
        } catch (err) {
          searchResultBlocks.push(
            `Web search for "${q}" failed: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }

      workingMessages.push(
        { role: 'assistant', content: rawReply },
        {
          role: 'user',
          content: `[LIFEBOARD WEB SEARCH RESULTS]\n${searchResultBlocks.join('\n\n')}\n\nNow answer the user clearly using these live web results (do not call web_search again unless essential).`,
        }
      );
      continue;
    }

    const finalReply =
      cleanText ||
      (collectedActions.length > 0
        ? 'Done — I applied the requested update(s) in Lifeboard.'
        : '(Empty response)');

    // Deduplicate web sources by URL
    const seenUrls = new Set<string>();
    const uniqueSources = webSources.filter((s) => {
      if (seenUrls.has(s.url)) return false;
      seenUrls.add(s.url);
      return true;
    });

    return {
      reply: finalReply,
      provider: req.provider,
      model,
      actions: req.allowAppActions === false ? [] : collectedActions,
      webSources: uniqueSources.slice(0, 6),
      searchedQueries,
    };
  }

  return {
    reply: 'Finished web lookup.',
    provider: req.provider,
    model,
    actions: req.allowAppActions === false ? [] : collectedActions,
    webSources: webSources.slice(0, 6),
    searchedQueries,
  };
}
