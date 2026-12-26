# SkyLocker (placeholder name): build spec, version 1

## Goal
Invite-only web drive. Files live in the owner's private Telegram channel.
Users log in on the site; they do not need Telegram.

## Stack
- React + Vite + TypeScript + Tailwind (frontend)
- Node + TypeScript + Express (backend)
- teleproto, logged in with a BOT TOKEN (MTProto, not the HTTP Bot API). Not "telegram"/GramJS (archived).
  Pin the version and read its current docs.
- SQLite on a persistent disk
- Caddy for HTTPS. Host: a server with persistent disk (not a free tier that wipes files).

## Secrets (.env, gitignored, never in frontend)
API_ID, API_HASH, BOT_TOKEN, MAIN_CHANNEL_ID, BACKUP_CHANNEL_ID, SESSION_SECRET, DB_BACKUP_KEY
The server refuses to start if any is missing.

## Data
users(id, email, password_hash, role, quota_bytes, blocked)
invites(code_hash, used_by)
folders(id, user_id, name)
files(id, user_id, folder_id, name, size, sha256, status, created_at)
parts(file_id, index, main_message_id, backup_message_id, size)
shares(token_hash, file_id, expires_at, revoked)
reports(id, share_token_hash, reason, created_at)

## Rules
- Stream uploads and downloads; never hold a whole file in memory. Temp files are always removed.
- Up to 2 GB per file in v1. (Later: split larger files into several parts.)
- Before each download, fetch the message again by id (Telegram file references expire).
- No fallback storage: if Telegram fails, the upload fails with a clear error. Never invent message ids.
- A file counts as saved only after Telegram confirms it. Copy it to the backup channel.
- Delete removes the messages from BOTH channels and disables its shares.
- Every file request checks ownership.
- Share links: 32 random bytes, stored hashed, expiry and revoke, download limit, support Range requests.
- Report button disables the link immediately. Owner has an admin page to delete files and block users.
- Passwords hashed with scrypt or argon2. Secure HttpOnly cookies. Rate limits on login, upload and shares.
- Daily encrypted database backup sent to the backup channel, with a tested restore script.
- On flood-wait, wait the stated time. No retry loops.
- Signup page states that the owner can access uploaded files.

## Phases (test each before the next)
1. Setup; bot uploads and downloads one large test file from a script
2. Invite signup and login
3. Upload, list, download, quotas
4. Folders and delete
5. Share links, report, admin
6. Backups and restore
7. Deploy. Before inviting strangers: malware and image scanning.

## Ideas borrowed from other projects
Reuse ideas; if you copy code, keep its licence notice.
- TGWebDrive (MIT): drag and drop, folder upload, progress dock with cancel and retry, thumbnails,
  grid/list view, splitting files over ~1.9 GB into parts. Do NOT copy its login: it uses each user's
  Telegram account, and this project uses one bot. Do not use its "telegram" (GramJS) dependency.
- MediaNest (MIT): HTTP Range streaming mapped across parts, usage accounting, rate limits.
- OTCS (MIT): folders, file preview, storage dashboard.

## Upload flow
The browser sends files to the server in chunks so an interrupted upload can resume.
Unfinished uploads are deleted after 24 hours. Check quota and free disk space before accepting one.

## Scope
Must have (first release): phases 1 to 7 above.
Next: previews and video streaming, thumbnails, drag and drop, folder upload, files over 2 GB.
Later: developer API.
Not doing: payments, anonymous uploads, public signup.
