# Lifeboard

A deeply customizable cross-platform (**Windows & Linux**) personal life dashboard built with Electron, React, and TypeScript—available as both a full bento dashboard and a floating always-on-top collapsible hover-rail dock.

## Highlights

- **Full Dashboard + Floating Hover-Rail Dock**:
  - Switch between a **12-column drag-and-resize bento grid** (`Ctrl+E` to edit layout, multi-page workspaces) and a **Collapsible Edge Hover-Rail** anchored to the left or right edge of your screen that expands smoothly on mouse hover and collapses back to a slim icon rail when you move away.
  - Permanent **Always On Top** support across workspaces, plus a global `Ctrl+Shift+L` shortcut to summon or toggle Lifeboard from any app.
- **Full Theme & Custom Color Studio**:
  - 6 built-in themes (*Midnight Obsidian*, *Aurora Borealis*, *Cyber Dusk*, *Solar Warmth*, *Nordic Slate*, *Daylight Frost*), Dark/Light/System color modes, **full custom color palette pickers** (background, card surface, primary/secondary text, borders, dual accent/glow), glass blur, card opacity, border radius, grid spacing, font scale, custom wallpaper images, and JSON layout export/import.
- **Agentic Dashboard-Aware AI Assistant**:
  - Supports **Google Gemini**, **OpenAI / OpenAI-compatible** (LM Studio, OpenRouter, Groq), **Anthropic Claude**, and **local Ollama** (auto-detects installed local models).
  - Reads live context from your active widgets (with per-widget privacy toggles and a context inspector), runs **live Web Search** with clickable sources, and can **directly assist with Lifeboard** (add/complete/remove tasks, add/remove widgets, switch/create pages, change themes, toggle dock/always-on-top mode, and create Obsidian notes).

## Included Widgets

- **Date & Time**: Live 12h/24h clock, greeting, full date, ISO week number, and world clocks.
- **Weather**: Live conditions, hourly strip, and 5-day forecast via Open-Meteo (no API key required).
- **Unified Calendar**: Combine Google, Outlook, iCloud, Fastmail, and CalDAV calendars (ICS/iCal URLs, CalDAV servers, and local `.ics` import) in one color-coded Agenda, Today, and Month view with recurring-event support.
- **Tasks**: Priorities, due dates, tags, Active/Done/All filters—manageable by both you and Lifeboard AI.
- **Google Search**: Inline web results + one-click Google, Images, News, YouTube, and GitHub search with search history (works with zero keys; optional Google Custom Search API key & CX supported).
- **Obsidian Vault**: Local vault browser & instant search, inline note preview, open Markdown tasks view, Quick Note creator, Daily Note quick-append, and `obsidian://` deep links—100% local with zero plugins required.
- **GitHub Tracker**: Track `owner/repo` lists or import from a GitHub username—view repos, stars, releases, commits, PRs, and open issues.
- **Domain Expiry (WhoisJSON)**: Monitors domains via WhoisJSON with local disk caching—displays domains expiring within 90/60/30 days, or automatically lists the next 3 soonest-expiring domains when all are clear.
- **X / Twitter Feed**: Glanceable account feed supporting both RSS/Nitter/RSSHub (no API key) and official X API v2 Bearer Token.
- **Telegram Feed**: Stream public Telegram channels (no token needed) or private channels/groups via a `@BotFather` token.
- **Quick Scratchpad**: Lightweight checklist or freeform notes pad synced to AI context.
- **Lifeboard AI Chat**: Multi-provider assistant with live dashboard context, Web Search, and App Control.

## Running Locally

```bash
# Install dependencies
npm install

# Development mode (Vite HMR + Electron)
npm run dev

# Build & launch desktop app
npm start
```

## Building Installers (Windows & Linux)

```bash
# Windows (NSIS installer + portable exe)
npm run dist:win

# Linux (AppImage + .deb)
npm run dist:linux
```

## Security & Secrets

All API keys, tokens, and CalDAV passwords are stored locally outside the project directory in Electron's `userData` folder and encrypted via Electron `safeStorage` (Windows DPAPI / Linux keyring). They are never written into layout exports or this repository.
