# SkyLocker Cloud — VPS Setup Guide

Use this when you're ready to host **SkyLocker Cloud** on a persistent Ubuntu 22.04 / 24.04 VPS (Oracle Cloud Free Tier, Hetzner, DigitalOcean, etc.).

> The public static site (`https://skylocker.pages.dev`) keeps `VITE_CLOUD_ENABLED` off (`false`), so Cloud stays **Under development** publicly while **Your own Telegram** runs 100% in the browser.

## 1. Install Node.js 22+ & Caddy

```bash
sudo apt update && sudo apt install -y curl git caddy
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v   # must be 22.5+ (for built-in node:sqlite)
```

## 2. Create user & clone repo

```bash
sudo useradd -r -m -d /opt/skylocker -s /bin/bash skylocker || true
sudo git clone https://github.com/tanmayxverma/skylocker.git /opt/skylocker
sudo mkdir -p /opt/skylocker/data /opt/skylocker/tmp/uploads
sudo chown -R skylocker:skylocker /opt/skylocker
```

## 3. Configure `.env`

```bash
sudo -u skylocker cp /opt/skylocker/.env.example /opt/skylocker/.env
sudo -u skylocker nano /opt/skylocker/.env
```

Fill in:
- `API_ID`, `API_HASH` (from my.telegram.org)
- `BOT_TOKEN` (from `@BotFather`)
- `MAIN_CHANNEL_ID`, `BACKUP_CHANNEL_ID` (private channels where your bot is admin: Post + Delete)
- `SESSION_SECRET` (`openssl rand -hex 32`)
- `DB_BACKUP_KEY` (`openssl rand -hex 32` — **save a copy safely outside the VPS**)
- `OWNER_EMAIL` (your email so you automatically get Admin/owner access on first login)

Optional for public **Your own Telegram** mode if served from the same VPS:
Create `/opt/skylocker/web/.env.local` with `VITE_API_ID` and `VITE_API_HASH`.

## 4. Build server & Cloud-enabled frontend

```bash
sudo -u skylocker bash -c 'cd /opt/skylocker/server && npm ci && npm run build'
sudo -u skylocker bash -c 'cd /opt/skylocker/web && npm ci && VITE_CLOUD_ENABLED=true npm run build'
```

## 5. Enable the systemd service

```bash
sudo cp /opt/skylocker/deploy/skylocker.service /etc/systemd/system/skylocker.service
sudo systemctl daemon-reload
sudo systemctl enable --now skylocker
sudo systemctl status skylocker
```

Verify locally on the VPS:

```bash
curl -I http://127.0.0.1:3000
```

## 6. Put HTTPS in front (pick one)

### Option A: Caddy (auto HTTPS)
Edit `/opt/skylocker/Caddyfile`, replace `your-domain.example` with your domain, then:

```bash
sudo cp /opt/skylocker/Caddyfile /etc/caddy/Caddyfile
sudo systemctl reload caddy
sudo ufw allow 80,443/tcp
sudo ufw allow OpenSSH
sudo ufw enable
```

### Option B: Cloudflare Tunnel (zero open ports)
Point a Cloudflare Tunnel to `http://127.0.0.1:3000` so you don't even need to open ports 80/443 on the VPS.

## 7. Updating later

```bash
sudo bash /opt/skylocker/deploy/update.sh
```

## 8. First admin invite & backups

```bash
sudo -u skylocker bash -c 'cd /opt/skylocker/server && npm run invite:create'
sudo -u skylocker bash -c 'cd /opt/skylocker/server && npm run backup:now'
```
