# Lifeboard

A deeply customizable cross-platform (**Windows & Linux**) personal life dashboard built with Electron, React, and TypeScript—available as both a full bento dashboard and a floating always-on-top collapsible hover-rail dock.

## Highlights

- **Full Dashboard + Floating Hover-Rail Dock**:
  - Switch between a **12-column drag-and-resize bento grid** (`Ctrl+E` to edit layout, multi-page workspaces) and a **Collapsible Edge Hover-Rail** anchored to the left or right edge of your screen that expands smoothly on mouse hover and collapses back to a slim icon rail when you move away.
  - Permanent **Always On Top** support across workspaces, plus a global `Ctrl+Shift+L` shortcut to summon or toggle Lifeboard from any app.
- **Cross-Device Cloud Sync (Desktop ↔ Laptop, Windows ↔ Linux)**:
  - Choose between **Private GitHub Gist**, **Synced Cloud Folder** (OneDrive, Google Drive, Dropbox, Syncthing with live reload), or **WebDAV** (Nextcloud, OwnCloud, Fastmail, NAS).
  - Optional **Zero-Knowledge AES-256-GCM + `scrypt`** passphrase encryption for syncing API keys & tokens safely, while keeping local Obsidian paths and per-device window/dock geometry separate.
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
- **Telegram Feed**: Stream public Telegram channels (no token needed) or send & receive messages in private channels/groups via a `@BotFather` token.
- **Socials & Chat Hub**: Send & receive messages across Discord, WhatsApp, Telegram Web, Messenger, Slack, and Bluesky via isolated persistent webviews, plus native Discord Bot send/receive & Webhook quick-post.
- **Music Player Hub**: Switch between YouTube Music, Spotify, Apple Music, SoundCloud, or custom self-hosted music players.
- **D&D Dice Roller**: Polyhedral dice (`d4`–`d100`), Advantage/Disadvantage with NAT 20/NAT 1 highlights, custom formulas (`4d6kh3`, `8d6`), saved roll macros, roll log, and optional Discord webhook roll-posting.
- **Focus Timer**: Circular Pomodoro focus & break timer with gentle audio chime, desktop notifications, and daily focus tracking.
- **PC Monitor**: Live CPU, RAM, disk usage, system uptime, and local IP on Windows & Linux.
- **Network & Server Monitor**: Multi-protocol remote resource monitor for **Proxmox VE** (node CPU/RAM/Disk + running VMs & LXCs with self-signed TLS support), **Lifeboard Mini-Agent** (`agent/lifeboard-agent.mjs` — zero-dependency script for any Windows/Linux PC), **Glances**, and **Netdata**.
- **Uptime Monitor**: Live HTTP health checks, latency tracking, and history sparklines for websites and homelab services.
- **RSS Feed Reader**: Subscribe to blogs, news, Reddit `.rss`, YouTube channels, and Atom feeds in one color-coded reader.
- **Audiobookshelf**: Continue listening progress, cover art, recently added library items, and daily/total listening stats from your Audiobookshelf server.
- **n8n Executions**: Monitor live n8n workflow runs, spot failures instantly, and activate or pause workflows directly from your dashboard.
- **Quick Scratchpad**: Lightweight checklist or freeform notes pad synced to AI context.
- **Lifeboard AI Chat**: Multi-provider assistant with live dashboard context, Web Search, and App Control.
- **Non-Destructive Widget Toggle**: Turn any widget Off to keep your board uncluttered without losing its saved settings, and turn it back On anytime.

## Running Locally

```bash
# Install dependencies
npm install

# Development mode (Vite HMR + Electron)
npm run dev

# Build & launch desktop app
npm start
```

## Building Installers & Automated GitHub Releases

```bash
# Local Windows build (NSIS installer + portable exe)
npm run dist:win

# Local Linux build (AppImage + .deb)
npm run dist:linux
```

### Publishing a New Release (GitHub Actions + Auto-Update)

Lifeboard ships with `.github/workflows/release.yml` and built-in `electron-updater` support pointing at GitHub Releases:

```bash
# 1. Bump version in package.json (e.g. 0.2.0) and commit
npm version patch   # or minor / major (creates commit + vX.Y.Z tag)

# 2. Push commit and tag to GitHub
git push origin main --follow-tags
```

GitHub Actions will automatically build Windows (`.exe` NSIS installer + Portable `.exe`) and Linux (`.AppImage` + `.deb`) packages along with `latest.yml` / `latest-linux.yml` auto-update manifests and publish them as a GitHub Release. Installed copies of Lifeboard will automatically detect the update, show an in-app update banner, download the update with progress, and restart to install it.

## Security & Secrets

All API keys, tokens, and CalDAV passwords are stored locally outside the project directory in Electron's `userData` folder and encrypted via Electron `safeStorage` (Windows DPAPI / Linux keyring). They are never written into layout exports or this repository.
