<div align="center">

<br />

<img src="docs/logo.svg" alt="SkyLocker logo" width="68" height="68" />

# Your files. In your locker.

**Upload, preview, and share files — stored on Telegram.**

Open-source web drive with **two modes**: straight from your browser to your own Saved Messages, or an invite-only Cloud drive backed by dual private channels.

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
  <img src="https://img.shields.io/badge/Encryption-AES--256--GCM-FF7DA8?style=flat-square&labelColor=161616" alt="AES-256-GCM" />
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

SkyLocker gives you a single clean drive interface with **two completely separate storage modes**.

| | **Your own Telegram** | **SkyLocker Cloud** |
|---|---|---|
| **Where files live** | Your personal **Saved Messages** | Owner's **two private Telegram channels** (main + backup) |
| **Login** | Phone → 6-digit OTP → 2FA (if enabled) | Email + password + one-time **invite code** |
| **Server involvement** | **None.** Browser talks straight to Telegram (MTProto) | Express + SQLite backend handles auth, metadata, shares, and backups |
| **Encryption** | Optional **Vault** — encrypted in your browser with your passphrase (AES-256-GCM) | Chunked **AES-256-GCM** encrypted by the server before reaching Telegram |
| **File size limit** | **2 GB** per file (**4 GB** with Telegram Premium) | Splits large files across parts in dual channels |
| **Folders & rename** | Saved in message captions + local fallback (no re-upload) | Stored in SQLite (instant rename/move, Trash & Restore) |
| **Share links** | Download or forward right inside Telegram | Expiring links, download limits, passwords, Range resume & abuse protection |

> **Honest note on encryption:**
> - In **Your own Telegram** mode with **Vault** turned on, files and names are encrypted in your browser with your passphrase before upload. **If you forget that passphrase, you won't be able to open those files again.**
> - In **SkyLocker Cloud** mode, files are encrypted before they reach Telegram, and the server holds the encryption key to handle abuse or legal requests.

<br />

## What's inside

- **Drop it. Keep it. Share it.** — Drag files from your computer straight into the current folder, or drag files/selections between folders with live drop highlights.
- **In-browser previews** — View images, videos, audio, PDFs, and text files without downloading first (works in both Cloud and Own Telegram modes).
- **Unified dark/light UI** — Built with **Bricolage Grotesque** and **Inter**, CSS design tokens, inline SVG grain, a single `FileIcon` type map (with extension badges), Grid/List views, `/` search shortcut, multi-select bar, and Dark / Light / System themes.
- **Calm inside, expressive outside** — Landing page uses GSAP, SplitText, ScrollTrigger, and Lenis (respects `prefers-reduced-motion` and pauses off-screen loops). Drive and Admin stay snappy with no scroll effects.
- **Share links that hold up** — Set expiry times, download limits (enforced even on Range requests, with signed resume cookies), and optional passwords.
- **Abuse-resistant reporting** — Public share pages include a quiet **Report this file** form. Links auto-disable only after **5 unique reporters** (HMAC-hashed IPs, never raw), always return the same neutral reply so nobody learns the threshold, and the owner can review reports in **Admin → Reports** to either **Allow sharing** (resets resolved reports) or **Delete**.
- **Retry-safe dual-channel delete** — Deletes revoke share links first, mark the file `deleting`, remove both main and backup Telegram messages, and automatically retry any stuck deletes on startup and hourly.
- **No native browser popups** — Custom dark modals, portal-rendered action menus (never clipped by table scroll), searchable worldwide country code picker, 6-box OTP input with paste/autofill, and smooth `Opening your locker` transition.
- **Encrypted DB backups** — Take AES-256-GCM encrypted SQLite snapshots straight to your backup Telegram channel and restore/verify them anytime.

<br />

## Stack & layout

```text
Skylocker/
├── server/          Node 22.5+ · Express 5 · TypeScript · node:sqlite · teleproto@1.237.1
│   └── src/         auth, files, shares, admin, dual-channel delete, cryptoFile, backups
├── web/             React 19 · Vite 8 · Tailwind CSS 4 · GSAP 3 · Lenis · teleproto@1.237.1
│   └── src/
│       ├── telegram/  Only frontend folder importing teleproto (lazy-loaded)
│       └── ui/        Shared FileIcon, DriveMenu, PromptModal, SettingsSheet, LockerOpening, etc.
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

### 3. Configure **SkyLocker Cloud** mode (server)

Copy `.env.example` to `.env` in the repo root and fill in all 7 required variables:

| Variable | Where to get it |
|---|---|
| `API_ID`, `API_HASH` | [my.telegram.org](https://my.telegram.org) |
| `BOT_TOKEN` | `@BotFather` |
| `MAIN_CHANNEL_ID`, `BACKUP_CHANNEL_ID` | Private Telegram channels where your bot is admin (**Post** + **Delete**) |
| `SESSION_SECRET` | `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `DB_BACKUP_KEY` | `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `FILE_ENC_KEY` *(optional)* | Separate 32-byte hex key for file encryption (falls back to `DB_BACKUP_KEY` via HKDF) |

The server refuses to start if any required secret is missing.

### 4. Create your first invite code

The **first account created** becomes `owner` (everyone after is a normal `user`):

```bash
cd server && npm run invite:create
```

### 5. Run locally

In two terminals:

```bash
cd server && npm run dev
cd web && npm run dev
```

Open `http://localhost:5173` (or build `web/` and run `server/` to serve both API + site on `http://localhost:3000`).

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

## Production deploy

> **Use a server with a persistent disk** (VPS + Caddy, or similar). Do **not** deploy Cloud mode to an ephemeral host that wipes disk on restart — SQLite (`data/skylocker.db`) and the bot session (`data/bot-session/`) need persistent storage.

```bash
cd server && npm ci && npm run build
cd ../web && npm ci && npm run build
cd ../server && NODE_ENV=production npm start
```

When `web/dist` exists, Express serves both the API and frontend on port `3000`. Put **Caddy** in front using the included [`Caddyfile`](Caddyfile) (replace `your-domain.example` with your domain) and store a copy of `DB_BACKUP_KEY` safely outside the server.

### Before inviting people outside your circle
- **Malware scanning** (e.g., ClamAV) before marking uploads saved or serving public shares
- **Abuse monitoring** — check **Admin → Reports** regularly and integrate image safety scanning if opening shares publicly
- **Disk monitoring** — watch free space for `tmp/uploads/` and `data/skylocker.db`
- **Test restores** — periodically verify `npm run backup:restore` works with a recent backup message ID

<br />

## Contributing & Support

SkyLocker is a **solo indie project, built on a small budget**.

- **Help wanted:** share links and affordable Cloud hosting — see [CONTRIBUTING.md](CONTRIBUTING.md).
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
