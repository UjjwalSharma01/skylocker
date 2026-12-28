<div align="center">

<img src="docs/logo.svg" alt="SkyLocker logo" width="72" height="72" />

# Your files. In your locker.

**Free storage in your own Telegram or with a verified Email account — in a Google Drive–style web app.**

<a href="https://skylocker.pages.dev"><img src="https://img.shields.io/badge/Open%20SkyLocker%20%E2%86%92-0A66F5?style=for-the-badge&logo=cloudflare&logoColor=F2F2F2" alt="Open SkyLocker" /></a>
<a href="https://github.com/tanmayxverma/skylocker"><img src="https://img.shields.io/badge/Star%20on%20GitHub-161616?style=for-the-badge&logo=github&logoColor=F2F2F2" alt="Star on GitHub" /></a>
<a href="https://bookieupi.lovable.app"><img src="https://img.shields.io/badge/Support%20via%20UPI-FF8A2A?style=for-the-badge" alt="Support via UPI" /></a>

<img src="https://img.shields.io/badge/React%2019-0A66F5?style=flat-square&logo=react&logoColor=white" alt="React 19" /> <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" /> <img src="https://img.shields.io/badge/Node.js%2022.5%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 22.5+" /> <img src="https://img.shields.io/badge/SQLite-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite" /> <img src="https://img.shields.io/badge/AES--256--GCM-0A66F5?style=flat-square&logo=letsencrypt&logoColor=white" alt="AES-256-GCM" /> <img src="https://img.shields.io/badge/Telegram%20API-26A5E4?style=flat-square&logo=telegram&logoColor=white" alt="Telegram API" /> <img src="https://img.shields.io/badge/Cloudflare%20Pages-F38020?style=flat-square&logo=cloudflarepages&logoColor=white" alt="Cloudflare Pages" /> <img src="https://img.shields.io/badge/AWS%20EC2-232F3E?style=flat-square&logo=amazonaws&logoColor=white" alt="AWS EC2" />

<a href="https://skylocker.pages.dev"><img src="docs/hero.jpg" alt="SkyLocker landing page" width="100%" /></a>

[Why](#why-this-exists) · [How it works](#how-it-works) · [Modes](#two-ways-to-store) · [Security](#two-sided-security) · [Features](#features) · [Architecture](#architecture) · [Quick start](#quick-start) · [Deploy](#deploy) · [Support](#support)

</div>

## What is SkyLocker?

SkyLocker turns Telegram into a fast, structured drive you can actually browse. **Both modes are live right now at [skylocker.pages.dev](https://skylocker.pages.dev)** — sign up with a verified **Email** account (no Telegram account required) or connect your own Telegram via **Self Host**.

- **No storage bill.** Files are encrypted and stored inside private Telegram channels.
- **Two-sided security.** Server-side chunked `AES-256-GCM` encryption **plus** optional browser-side zero-knowledge encryption before bytes ever leave your device.
- **Built like a real drive.** Folders, thumbnails, Markdown notes, video seeking, shareable links, and keyboard search instead of scrolling a chat thread.

<a id="why-this-exists"></a>

## Why this exists

We saw this meme floating around on X. **So we took it literally and built a whole drive.**

<div align="center">
  <img src="docs/tg-meme.png" alt="Parody tweet meme joking about Telegram being free storage" width="520" />
  <br />
  <p align="center"><sub><a href="https://x.com/telegram/status/2136470771820093480">Source: the post on X</a></sub></p>
</div>

<a id="how-it-works"></a>

## How it works

```mermaid
flowchart LR
  A["Your browser"] -->|"Self Host (MTProto)"| B["Private SkyLocker Drive channel"]
  A -->|"Email mode (HTTPS)"| CF["Cloudflare Pages /api/* proxy"]
  CF --> C["Express 5 + SQLite (AWS EC2)"]
  C -->|"6-digit OTP"| R["Resend Email API"]
  C -->|"AES-256-GCM chunks"| D["Main + Backup channels"]
```

<a id="two-ways-to-store"></a>

## Two ways to store

One drive interface, two completely separate storage sources. **Switch** between them anytime without logging out.

| | **Email** · *Live* | **Self Host** · *Live* |
|---|---|---|
| **Where files live** | Two private database channels (main + backup mirror) | A private `SkyLocker Drive` channel in your own Telegram |
| **Sign in** | Email + password + **6-digit OTP verification** | QR code, or phone → code → 2FA |
| **Server** | Express 5 + `node:sqlite` on AWS EC2 behind Cloudflare Pages | **None.** Browser talks straight to Telegram |
| **Encryption** | Server chunked `AES-256-GCM` **+** optional browser E2EE | Optional browser Vault & encrypted folders (`AES-256-GCM`) |
| **Large uploads** | Up to **8 GB**, rolling 1.9 GB server buffer | Up to **8 GB**, auto-split into 1.9 GB parts |
| **Sharing** | Customizable file & folder share links | Download, forward, or send to Email drive |

> Both **Email** and **Self Host** are live at [skylocker.pages.dev](https://skylocker.pages.dev). Files over 1.9 GB are split and rejoined automatically; with browser Vault encryption enabled, the single-file cap is 1.9 GB.

<a id="two-sided-security"></a>

## Two-sided security

SkyLocker protects your files on **both** ends — whether you want effortless email sign-in or full zero-knowledge privacy:

1. **Device-side (optional zero-knowledge E2EE)**
   - Encrypt individual files or entire **Encrypted folders** right in your browser using `PBKDF2-SHA256` (200,000 iterations) + random salt/IV + `AES-256-GCM` (`SLB1` envelope).
   - File names, MIME types, and contents are locked **before** a single byte leaves your device — neither our server nor Telegram can read them.
   - Folder passphrases stay strictly in memory (never written to `localStorage` or sent to the server), with optional **Hide encrypted folders** stealth mode.
2. **Server-side (Email mode)**
   - Every upload is encrypted into `AES-256-GCM` chunks with `HKDF`-derived per-file keys and mirrored across **dual private channels** (main + backup) before being acknowledged.
   - SQLite database backups themselves are encrypted with `AES-256-GCM` and stored off-box.
3. **Account & link protection**
   - **Verified Email OTP:** new signups receive a single-use 6-digit code via Resend (only SHA-256 hashes are stored, 10-minute expiry, 45s resend cooldown, 5-attempt lockout).
   - Passwords use `scrypt` (`N=16384`) + `timingSafeEqual`; sessions are SHA-256-hashed 7-day `HttpOnly; SameSite=Lax; Secure` cookies.
   - Strict **two-account isolation** across every endpoint, HMAC-sealed file IDs on folder shares, and auto-disable after **5 unique reporters**.

> **Keep your recovery kit.** For browser-encrypted files and folders, without your passphrase (and `.json` recovery kit / 12-word phrase), not even the server owner can decrypt your data.

<a id="features"></a>

## Features

### Drive & organization
- Layered illustrated folder cards with pinned favourites in `My Drive`
- Compact 5-column preview grid with extension badges (`JPG`, `MP4`, `PDF`, `MD`, `ENC`) plus List view
- Auto-routed default folders for `Photos`, `Videos`, `Documents`, and `Music`
- Right-click context menus, compact `•••` menus, nested `Move to ▸`, drag-and-drop moves, multi-select bulk actions, and `/` search
- Storage donut breakdown and rolling 7-day Uploads bar chart (no quota/limit bars)

### Previews, video & notes
- Progressive image thumbnails, video poster capture, PDF, ZIP archive listing, Markdown, and code viewers
- Browser-side video player with playback speed (`0.75×`–`2×`), local `.srt`/`.vtt` subtitles, Picture-in-Picture, and VLC / stream URL fallback
- Built-in **Notes** tab with `Write | Preview` Markdown editor, live word/character counter, folder picker, and optional auto-expiry in Cloud mode (saved as `.md` files)

### Sharing *(Cloud)*
- Share individual files or **entire folders** with custom titles, `Hours | Days | Date | Never` expiry, download limits, optional link passwords, and preview/download toggles
- Encrypted folder share links prompt recipients for the folder's passphrase directly in the browser
- Dedicated **Links** dashboard with status filter pills (`All`, `Active`, `Expired`, `Revoked`, `Restricted`, `Limit reached`, `Password`), search, instant revoke, and bulk revoke

### Privacy & safety
- Optional **Vault** and per-folder **Encrypted folders** with 12-word recovery phrase and `.json` recovery kit, plus stealth **Hide encrypted folders**
- Links auto-disable after **5 unique reporters** (HMAC-hashed IPs) with neutral responses *(Cloud)*
- Retry-safe dual-channel deletes across main and backup channels *(Cloud)*

> **Keep your recovery kit.** Without it and your passphrase, browser-encrypted files cannot be opened. In Cloud mode, unencrypted-in-browser files are encrypted with the server's key so abuse/legal takedowns remain possible.

<a id="architecture"></a>

## Architecture & security

Designed to keep server disk, CPU, and attack surface minimal:

| Layer | Implementation |
|---|---|
| **Client E2EE (`SLB1`)** | `PBKDF2-SHA256` (200,000 iterations) + random 16-byte salt & 12-byte IV + `AES-256-GCM` over `[metaLen][metaJSON][bytes]`. File names, MIME types, and contents are opaque before upload. |
| **Encrypted folders** | Independent in-memory passphrase map verified locally against an encrypted `SL_FOLDER_OK` sentinel. Passphrases never touch `localStorage` or the server. |
| **Server encryption** | Chunked `AES-256-GCM` with `HKDF`-derived per-file keys, allowing HTTP `Range` video seeking to decrypt only the requested byte slice in RAM. |
| **Multipart streaming** | Files up to 8 GB are sliced into `1,900 MiB` parts (below Telegram's 2,000 MiB bot cap). Rolling buffers cap temp disk to one slice; cross-part `Range` reads stitch transparently on download. |
| **Share isolation** | Folder shares expose only HMAC-sealed file IDs scoped to that exact share token (raw DB IDs never leak). Share passwords exchange for short-lived signed `HttpOnly` cookies (never passed in URLs). |
| **Atomic limits & reports** | Download limits enforce inside SQLite `BEGIN IMMEDIATE` transactions even on `Range` requests, with signed resume cookies valid strictly for `byte > 0`. |
| **Auth & sessions** | `scrypt` (`N=16384`) + `timingSafeEqual` verification, SHA-256-hashed 7-day `HttpOnly; SameSite=Lax; Secure` sessions, rate limiting, and optional `OWNER_EMAIL` admin pinning. |
| **Resilience** | Dual-channel writes (main + backup), retryable delete state machine, AES-256-GCM encrypted SQLite backups to Telegram, and `no-store` headers on `index.html` with guarded stale-chunk recovery. |

<a id="quick-start"></a>

## Quick start

Requires **Node.js 22.5+** (built-in `node:sqlite`) and Telegram API credentials from [my.telegram.org](https://my.telegram.org).

```bash
cd server && npm install
cd ../web && npm install
```

### Your own Telegram (browser-only)

Create `web/.env.local` (gitignored — never commit it):

```env
VITE_API_ID=your_api_id
VITE_API_HASH=your_api_hash
```

```bash
cd web && npm run dev
```

### SkyLocker Cloud (local or VPS)

Copy `.env.example` to `.env` in the repo root and fill in:

| Variable | Value |
|---|---|
| `API_ID`, `API_HASH` | From [my.telegram.org](https://my.telegram.org) |
| `BOT_TOKEN` | From `@BotFather` |
| `MAIN_CHANNEL_ID`, `BACKUP_CHANNEL_ID` | Private channels where the bot can post and delete |
| `SESSION_SECRET`, `DB_BACKUP_KEY` | Two different random 32-byte hex strings (`openssl rand -hex 32`) |
| `OWNER_EMAIL` *(optional)* | Pins the owner/Admin role to this email |
| `FILE_ENC_KEY` *(optional)* | Separate 32-byte hex key for server-side file encryption |
| `RESEND_API_KEY` *(optional)* | Enables 6-digit Email OTP verification via Resend |
| `EMAIL_FROM` *(optional)* | Sender address for OTP emails (e.g. `SkyLocker <noreply@yourdomain.com>`) |

```bash
cd web && VITE_CLOUD_ENABLED=true npm run build
cd ../server && npm run build && npm start
```

Open `http://localhost:3000`. On PowerShell, set `$env:VITE_CLOUD_ENABLED="true"` before running `npm run build`. Invite codes are optional (open email signup is enabled by default).

<a id="scripts"></a>

## Scripts

Run inside `server/`:

| Command | Purpose |
|---|---|
| `npm run test:security` | Runs all 6 security suites (Range limits, 5-reporter threshold, two-account isolation, retry-safe delete, password shares/Trash, chunked AES-256-GCM) |
| `npm run test:transfer -- --size-mb 100 --cleanup` | End-to-end upload, backup copy, download, and hash verification |
| `npm run invite:create` | Generates a one-time invite code (only its hash is stored) |
| `npm run backup:now` | Uploads an encrypted SQLite snapshot to `BACKUP_CHANNEL_ID` |
| `npm run backup:restore -- --message-id <id>` | Downloads, decrypts, and verifies a backup into a separate file |

<a id="layout"></a>

## Project layout

```text
skylocker/
├── server/     Express 5 · TypeScript · node:sqlite · teleproto
├── web/        React 19 · Vite 8 · Tailwind 4 · GSAP · Lenis
│   └── src/
│       ├── telegram/   Lazy-loaded MTProto client, browser E2EE, recovery kits
│       └── ui/         FolderCardArt, StorageOverview, NotesView, LinksView, ShareModal, SmartVideoPlayer
├── deploy/     systemd unit, update.sh, and VPS_SETUP.md
├── docs/       README assets (logo, hero screenshot, meme)
└── Caddyfile   Auto-HTTPS reverse proxy config
```

<a id="deploy"></a>

## Deploy

- **Live production stack:**
  - **Frontend + `/api/*` proxy:** Cloudflare Pages ([skylocker.pages.dev](https://skylocker.pages.dev)) via `web/functions/api/[[path]].ts` (same-origin cookies, streaming uploads, `Range` support).
  - **Backend API:** AWS EC2 (`ap-south-1`, Ubuntu 24.04) running `systemd` + Caddy auto-HTTPS.
- **Self-host your own VPS:** Follow [`deploy/VPS_SETUP.md`](deploy/VPS_SETUP.md) for Ubuntu + `systemd` + Caddy or Cloudflare Tunnel.

<a id="support"></a>

## Support SkyLocker

> [!TIP]
> ### Support hosting & development via UPI (India)
> SkyLocker is a **solo indie project** — both **Email** and **Self Host** modes are live and free to use. Optional support helps cover ongoing server, domain, and email costs so SkyLocker stays online and fast for everyone.
>
> **UPI ID:** `xtanmay@fam`
>
> <a href="https://bookieupi.lovable.app"><img src="https://img.shields.io/badge/Support%20via%20UPI-FF8A2A?style=for-the-badge" alt="Support via UPI" /></a>

- **Contribute:** help with Cloud hosting, testing, or code — see [CONTRIBUTING.md](CONTRIBUTING.md).
- **Licence:** [AGPL-3.0-or-later](LICENSE) · Copyright (c) 2026 Tanmay Verma

<div align="center">
<br />
<sub>Uses the Telegram API. Not affiliated with, endorsed by, or sponsored by Telegram.</sub>
</div>

## License

Copyright (c) 2026 Tanmay Verma. SkyLocker is licensed under the GNU Affero General Public License, version 3 or later (AGPL-3.0-or-later). See [LICENSE](LICENSE).

**Additional permission under AGPL section 7:** you may link or combine SkyLocker with GSAP and its plugins, and convey the combined work, without applying the AGPL to GSAP itself. GSAP stays under its own license.

**About GSAP, in simple words:** SkyLocker uses [GSAP](https://gsap.com) for animations. No worries: you can use, change and share SkyLocker with GSAP included. Just remember that GSAP is not AGPL; its own [license terms](https://gsap.com/standard-license) apply to it.

Versions released earlier under the MIT License remain available under MIT.
