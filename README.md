<div align="center">

<br />

<img src="docs/logo.svg" alt="SkyLocker logo" width="68" height="68" />

# Your files. In your locker.

**Free cloud storage with shareable links in a Google Drive–style UI, backed by Telegram — no Telegram account needed for Cloud mode.**

Open-source web drive with **two modes**: straight from your browser to your own private **SkyLocker Drive** Telegram channel (**live now**), or a self-hosted **SkyLocker Cloud** drive backed by dual private channels (**under development for public hosting; VPS-ready**).

<p>
  <a href="https://skylocker.pages.dev">
    <img src="https://img.shields.io/badge/Open%20SkyLocker%20%E2%86%92-0A66F5?style=for-the-badge&logo=cloudflare&logoColor=F2F2F2" alt="Open SkyLocker" />
  </a>
  &nbsp;
  <a href="https://github.com/tanmayxverma/skylocker">
    <img src="https://img.shields.io/badge/Star%20on%20GitHub-161616?style=for-the-badge&logo=github&logoColor=F2F2F2" alt="Star on GitHub" />
  </a>
</p>

<p>
  <a href="https://github.com/tanmayxverma/skylocker/stargazers">
    <img src="https://img.shields.io/github/stars/tanmayxverma/skylocker?style=flat-square&color=0A66F5&labelColor=161616" alt="GitHub stars" />
  </a>
  <img src="https://img.shields.io/badge/Node.js-22.5%2B-0A66F5?style=flat-square&labelColor=161616" alt="Node.js 22.5+" />
  <img src="https://img.shields.io/badge/React-19-CFC6FF?style=flat-square&labelColor=161616" alt="React 19" />
  <img src="https://img.shields.io/badge/Encryption-AES--256--GCM-0A66F5?style=flat-square&labelColor=161616" alt="AES-256-GCM" />
  <img src="https://img.shields.io/badge/Storage-Telegram%20API-FF8A2A?style=flat-square&labelColor=161616" alt="Telegram API" />
</p>

<br />

<a href="https://skylocker.pages.dev">
  <img src="docs/hero.jpg" alt="SkyLocker landing page preview" width="100%" />
</a>

</div>

<br />

## Why this exists

We saw this meme floating around on X. **So we took it literally and built a whole drive.**

<div align="center">
  <img src="docs/tg-meme.png" alt="Parody tweet meme joking about Telegram being free storage" width="520" />
  <br />
  <p align="center"><sub><a href="https://x.com/telegram/status/2136470771820093480">Source: the post on X</a></sub></p>
</div>

<br />

## Two ways to store

SkyLocker gives you **one clean drive interface** with two completely separate storage sources. Use **Switch** anytime to move between them without logging out.

| | **Your own Telegram** *(Live now)* | **SkyLocker Cloud** *(Under development · VPS-ready)* |
|---|---|---|
| **Where files live** | A dedicated private **`SkyLocker Drive`** channel inside your Telegram account | Owner's **two private Telegram channels** (main + backup) |
| **Login** | QR code or Phone → 6-digit OTP → 2FA (if enabled) | Email + password + invite code (`OWNER_EMAIL` sets Admin) |
| **Server involvement** | **None.** Browser talks straight to Telegram (MTProto) | Express + SQLite backend handles auth, metadata, shares, and backups |
| **Encryption** | Optional **Vault** + per-folder **Encrypted folders** with 12-word & `.json` recovery kits (AES-256-GCM in browser) | Chunked server **AES-256-GCM** + optional per-file/per-folder browser encryption |
| **Large uploads** | **Up to 8 GB** via automatic multipart splitting | **Up to 8 GB** via rolling 1.9 GB buffer (capped server disk) |
| **Folders & Notes** | Auto-folders (`Photos`, `Videos`, `Documents`, `Music`), pinned folder cards, Notes (`.md` diary), instant rename/move | Same unified folders & Notes, plus Trash/Restore & activity log |
| **Share links** | Download, forward, or send to SkyCloud | Customizable **file & folder** links (`Hours`/`Days`/`Date`/`Never`, limits, password, preview/download toggles), **Links** dashboard, encrypted-folder passphrase unlock & report protection |

> **Honest note on encryption & status:**
> - **Public hosting:** The live site at [skylocker.pages.dev](https://skylocker.pages.dev) keeps `VITE_CLOUD_ENABLED=false`, so **Your own Telegram** runs 100% in your browser while **SkyLocker Cloud** stays marked **Under development** until we move it to a dedicated VPS.
> - **Zero-knowledge Vault / Encrypted folders:** Files encrypted in your browser with your passphrase cannot be recovered without that passphrase or your downloaded recovery kit.

<br />

## What's inside

- **Modern Drive UI** — Layered illustrated **Folders** cards (pin your favorites to `My Drive`), compact **5-column preview grid** with crisp extension badges (`JPG`, `MP4`, `PDF`, `MD`, `ENC`), **Storage donut + 7-day Uploads** overview (no storage limit bars), and full **List / Grid** toggle.
- **Built-in Notes tab** — A distraction-free `Write it down.` notepad with **Write / Preview** Markdown mode, live word & character counts, folder picker, and optional auto-expiry in Cloud mode. Notes save directly as `.md` files in your drive.
- **Fast previews & Smart Video Player** — Progressive image thumbnails, video poster frames, ZIP entry viewer, Markdown/code viewer, and a browser-side video player with playback speed (`0.75×`–`2×`), local `.srt`/`.vtt` subtitles, Picture-in-Picture, and VLC/Stream URL fallback.
- **Effortless organization** — Pre-made auto-routed folders (`Photos`, `Videos`, `Documents`, `Music`), right-click & compact `•••` menus, nested **`Move to ▸`**, drag-and-drop moves (including dragging to Trash or Restore), multi-select bulk actions, and `/` search shortcut.
- **Privacy controls (Advanced settings)** — Subtle muted-grey collapsible **Advanced settings** to toggle **Vault settings**, **Encrypt & upload files**, **Encrypted folders** (with 12-word recovery phrase + `.json` kit), and stealth **Hide encrypted folders**.
- **Workspace Switcher** — Switch cleanly between **Your own Telegram**, **SkyLocker Cloud**, and **Home** without repeatedly re-entering OTPs.
- **Customizable Share Links & Links Dashboard** *(Cloud)* — Share individual files or **entire folders** (only saved files inside that folder via HMAC-sealed IDs) with custom titles, **`Hours | Days | Date | Never`** expiry, download limits, optional passwords, and preview/download toggles. Encrypted folder share links prompt recipients for the folder's passphrase directly in the browser. Manage, filter, search, and bulk-revoke links from the **Links** tab (with clear notice if a link is disabled due to persistent reports).
- **Abuse-resistant & retry-safe** *(Cloud)* — Neutral report form (auto-disables after **5 unique reporters**, HMAC-hashed IPs), owner review in **Admin → Reports**, and retry-safe dual-channel Telegram deletes.

<br />

## Stack & layout

```text
Skylocker/
├── server/          Node 22.5+ · Express 5 · TypeScript · node:sqlite · teleproto@1.237.1
│   └── src/         auth, files, shares (file + folder + Links API), admin, dual-channel delete, cryptoFile, backups
├── web/             React 19 · Vite 8 · Tailwind CSS 4 · GSAP 3 · Lenis · teleproto@1.237.1
│   └── src/
│       ├── telegram/  Only frontend folder importing teleproto (lazy-loaded, browser-side E2EE + recovery)
│       └── ui/        FolderCardArt, StorageOverview, NotesView, LinksView, ShareModal, EncryptedFolderModals, SmartVideoPlayer, ContextMenu, DriveMenu, etc.
├── deploy/          VPS-ready systemd service, update.sh, and step-by-step VPS_SETUP.md
├── docs/            README assets (logo, landing screenshot, meme)
├── Caddyfile        HTTPS reverse proxy config for production
└── .env.example     Template for server environment variables
```

<br />

## Quick start

### Requirements
- **Node.js 22.5+** (24/26 LTS recommended — uses built-in `node:sqlite`)
- Telegram API credentials (`API_ID` & `API_HASH`) from [my.telegram.org](https://my.telegram.org)

### 1. Install dependencies

```bash
cd server && npm install
cd ../web && npm install
```

### 2. Configure **Your own Telegram** mode (browser-only)

Create `web/.env.local` (gitignored — never commit it):

```env
VITE_API_ID=your_api_id
VITE_API_HASH=your_api_hash
```

### 3. Configure **SkyLocker Cloud** mode (local or VPS)

Copy `.env.example` to `.env` in the repo root and fill in the required variables:

| Variable | Where to get it |
|---|---|
| `API_ID`, `API_HASH` | [my.telegram.org](https://my.telegram.org) |
| `BOT_TOKEN` | `@BotFather` |
| `MAIN_CHANNEL_ID`, `BACKUP_CHANNEL_ID` | Private Telegram channels where your bot is admin (**Post** + **Delete**) |
| `SESSION_SECRET` | `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `DB_BACKUP_KEY` | `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `OWNER_EMAIL` *(optional)* | Pins Admin/owner role to this exact email |
| `FILE_ENC_KEY` *(optional)* | Separate 32-byte hex key for file encryption (falls back to `DB_BACKUP_KEY` via HKDF) |

### 4. Create your first invite code & run locally

```bash
cd server && npm run invite:create
```

Build the Cloud-enabled frontend and start Express on `http://localhost:3000`:

```bash
cd web && VITE_CLOUD_ENABLED=true npm run build
cd ../server && npm run build && npm start
```

*(Or run `npm run dev` in both `server/` and `web/` for live reload.)*

<br />

## Scripts & security tests

Run inside `server/`:

| Command | What it does |
|---|---|
| `npm run test:security` | Runs all **6 security suites**: Range download limits & resume cookies, 5-reporter threshold & post-review reset, two-account isolation, retry-safe dual-channel delete, rename/password-shares/Trash, and chunked AES-256-GCM encryption |
| `npm run test:transfer -- --size-mb 100 --cleanup` | Uploads, copies, downloads, and verifies a test file across both channels |
| `npm run invite:create` | Generates a one-time invite code (only its hash is stored) |
| `npm run backup:now` | Takes an encrypted SQLite backup and uploads it to `BACKUP_CHANNEL_ID` |
| `npm run backup:restore -- --message-id <id>` | Downloads, decrypts, and verifies a backup into `data/skylocker.restored.db` (never overwrites live DB) |

<br />

## VPS deployment (ready for later)

When you're ready to launch **SkyLocker Cloud** on a persistent VPS (Oracle Cloud Free Tier, Hetzner, DigitalOcean, etc.), follow the full guide in [`deploy/VPS_SETUP.md`](deploy/VPS_SETUP.md).

Includes:
- [`deploy/skylocker.service`](deploy/skylocker.service) — hardened `systemd` unit with auto-restart
- [`deploy/update.sh`](deploy/update.sh) — one-command pull, build (`VITE_CLOUD_ENABLED=true`), and restart
- [`Caddyfile`](Caddyfile) — automatic HTTPS reverse proxy (or use a Cloudflare Tunnel with zero open ports)

> **Static hosting note:** Keep `VITE_CLOUD_ENABLED` unset (or `false`) on Cloudflare Pages so the public site only runs browser-side **Your own Telegram** mode and shows **Under development** for Cloud until your VPS is live.

<br />

## Contributing & Support

SkyLocker is a **solo indie project, built on a small budget**.

- **Help wanted:** affordable Cloud VPS hosting and testing — see [CONTRIBUTING.md](CONTRIBUTING.md).
- **Optional support via UPI (India):** `xtanmay@fam`
- **Licence:** Released under the [MIT License](LICENSE) — please keep the copyright credit (`Copyright (c) 2026 Tanmay Verma`).

<br />

<div align="center">

### Open source

If this made you smile (or gave you a cleaner place for your files), **star the repo** so more people find it.

<a href="https://github.com/tanmayxverma/skylocker">
  <img src="https://img.shields.io/badge/Star%20SkyLocker%20on%20GitHub-161616?style=for-the-badge&logo=github&logoColor=F2F2F2" alt="Star SkyLocker on GitHub" />
</a>

<br /><br />

<sub>Uses the Telegram API. Not affiliated with, endorsed by, or sponsored by Telegram.</sub>

</div>
