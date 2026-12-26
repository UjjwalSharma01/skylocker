# SkyLocker

An invite-only web drive where files are stored in the owner's private Telegram channels via a bot account (MTProto using `teleproto`). Users sign in on the website with an invite code and do not need Telegram.

> SkyLocker uses the Telegram API and is not affiliated with, endorsed by, or sponsored by Telegram.

## Folder layout

- `server/` — Node + TypeScript + Express + built-in SQLite (`node:sqlite`) + `teleproto@1.237.1` (pinned)
- `web/` — React + Vite + TypeScript + Tailwind CSS (no `teleproto`, no secrets)
- `Caddyfile` — HTTPS reverse proxy config for production
- `.env.example` — Template for the 7 required server-only secrets

## Local setup

1. Copy `.env.example` to `.env` in the repo root and fill in all 7 values:
   - `API_ID` and `API_HASH` from https://my.telegram.org
   - `BOT_TOKEN` from `@BotFather`
   - `MAIN_CHANNEL_ID` and `BACKUP_CHANNEL_ID` (private channels where the bot is an admin with **Post** and **Delete** permissions)
   - `SESSION_SECRET` and `DB_BACKUP_KEY` (generate random hex strings: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
   - The server refuses to start if any of these 7 variables is missing.
2. Install dependencies:
   ```bash
   cd server && npm install
   cd ../web && npm install
   ```
3. Run the Phase 1 transfer test (optional check):
   ```bash
   cd server && npm run test:transfer -- --size-mb 100 --cleanup
   ```
4. Create your first invite code (the first account signed up becomes `owner`):
   ```bash
   cd server && npm run invite:create
   ```
5. Start backend and frontend in two terminals:
   ```bash
   cd server && npm run dev
   cd web && npm run dev
   ```
   Open `http://localhost:5173`.

## Useful server scripts

Run inside `server/`:
- `npm run invite:create` — generate a one-time invite code (only its hash is stored)
- `npm run test:transfer -- --size-mb 100 --cleanup` — upload/copy/download/verify a test file
- `npm run backup:now` — take an encrypted SQLite backup and upload it to `BACKUP_CHANNEL_ID`
- `npm run backup:restore -- --message-id <id>` — download, decrypt, and verify a backup into `data/skylocker.restored.db` (does not overwrite the live DB)

## Production deploy (server with persistent disk + Caddy)

Do **not** deploy to a free host that wipes its disk on restart — SQLite (`data/skylocker.db`) and the bot session (`data/bot-session/`) must live on a persistent disk.

1. Install Node.js 22.5+ (recommended 24/26 LTS) and Caddy on your server.
2. Copy the repository and create `.env` with `API_ID`, `API_HASH`, `BOT_TOKEN`, `MAIN_CHANNEL_ID`, `BACKUP_CHANNEL_ID`, `SESSION_SECRET`, and `DB_BACKUP_KEY`.
3. Build both apps:
   ```bash
   cd server && npm ci && npm run build
   cd ../web && npm ci && npm run build
   ```
4. Start the server with `NODE_ENV=production` (use `systemd` or `pm2` so it restarts automatically):
   ```bash
   cd server && NODE_ENV=production npm start
   ```
   When `web/dist` exists, the Node server serves both the API and the website on port `3000`.
5. Edit `Caddyfile`, replace `your-domain.example` with your real domain, and run Caddy:
   ```bash
   sudo cp Caddyfile /etc/caddy/Caddyfile
   sudo systemctl reload caddy
   ```
6. Keep a copy of `DB_BACKUP_KEY` stored safely **outside** the server (without it, encrypted backups cannot be decrypted).

## Before inviting strangers (required safety checklist)

- **Malware scanning:** Add virus/malware scanning (for example ClamAV) before marking uploaded files as saved or allowing public share downloads.
- **Image/abuse scanning:** If people outside your trusted circle can upload images or share links publicly, integrate automated image safety scanning and monitor the **Admin → Reports** queue regularly.
- **Terms & privacy:** Keep the signup notice stating that the owner can access uploaded files, and add a contact method for abuse reports.
- **Disk monitoring:** Watch free disk space for temporary chunked uploads (`tmp/uploads/`) and database growth (`data/skylocker.db`).
- **Backups:** Periodically test `npm run backup:restore` on a recent backup message ID to confirm you can recover.
