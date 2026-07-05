# PushPilot Installation Guide

Complete setup instructions for local development and production deployment on an Ubuntu VPS (DigitalOcean, Linode, Hetzner, etc.).

---

## Table of Contents

1. [Requirements](#requirements)
2. [DigitalOcean VPS Setup](#digitalocean-vps-setup)
3. [Local Development Install](#local-development-install)
4. [Production Install (Ubuntu VPS)](#production-install-ubuntu-vps)
5. [Environment Variables](#environment-variables)
6. [Nginx Configuration](#nginx-configuration)
7. [SSL with Let's Encrypt](#ssl-with-lets-encrypt)
8. [First-Time Dashboard Setup](#first-time-dashboard-setup)
9. [Deploying Your First App](#deploying-your-first-app)
10. [GitHub Webhook Setup](#github-webhook-setup)
11. [Updating PushPilot](#updating-pushpilot)
12. [Troubleshooting](#troubleshooting)

---

## Requirements

### Server (production)

| Component | Minimum | Recommended |
|-----------|---------|-------------|
| OS | Ubuntu 22.04 LTS | Ubuntu 24.04 LTS |
| RAM | 1 GB | 2 GB+ |
| CPU | 1 vCPU | 2 vCPU |
| Disk | 25 GB | 50 GB+ |
| Node.js | 20.x | 20.x LTS |
| Nginx | 1.18+ | latest |
| PM2 | 5.x | latest |
| Git | 2.x | latest |

### Local development

- Node.js 20+
- npm 10+
- Git

---

## DigitalOcean VPS Setup

### 1. Create a Droplet

1. Log in to [DigitalOcean](https://cloud.digitalocean.com/)
2. **Create → Droplets**
3. Choose:
   - **Image:** Ubuntu 22.04 or 24.04 LTS
   - **Plan:** Basic, $6/mo (1 GB RAM) or higher
   - **Region:** closest to your users
   - **Authentication:** SSH key (recommended) or password
4. Create the Droplet and note the **public IP address**

### 2. Point your domain (optional but recommended)

In your DNS provider, add an **A record**:

```
deploy.yourdomain.com  →  YOUR_DROPLET_IP
*.yourdomain.com       →  YOUR_DROPLET_IP   (optional, for app subdomains)
```

DNS can take up to 24 hours to propagate; usually it is much faster.

### 3. Connect via SSH

```bash
ssh root@YOUR_DROPLET_IP
```

Or, if you created a non-root user:

```bash
ssh deploy@YOUR_DROPLET_IP
```

### 4. Basic server hardening (recommended)

```bash
# Update packages
sudo apt update && sudo apt upgrade -y

# Create deploy user (if using root)
sudo adduser deploy
sudo usermod -aG sudo deploy

# Allow SSH for deploy user, then use deploy@ from now on
```

---

## Local Development Install

Use this when developing PushPilot itself or testing deployments against a local machine.

### Step 1 — Clone the repository

```bash
git clone <your-repo-url> pushpilot
cd pushpilot
```

### Step 2 — Install dependencies

```bash
npm install
```

### Step 3 — Configure the backend

```bash
cp server/.env.example server/.env
mkdir -p data
```

Edit `server/.env` if needed. Defaults work for local dev.

### Step 4 — Configure the frontend

```bash
cp client/.env.local.example client/.env.local
```

Default contents:

```env
NEXT_PUBLIC_API_URL=http://localhost:4000
```

### Step 5 — Initialize the database

```bash
npm run db:push
npm run db:seed
```

This creates the SQLite database at `data/pushpilot.db` and an admin user.

### Step 6 — Start development servers

```bash
npm run dev
```

| Service | URL |
|---------|-----|
| Dashboard | http://localhost:3000 |
| API | http://localhost:4000 |
| Health check | http://localhost:4000/api/health |

**Default login**

- Email: `admin@pushpilot.local`
- Password: `changeme123`

---

## Production Install (Ubuntu VPS)

### Step 1 — Install system dependencies

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y nginx git curl build-essential jq
```

Install Node.js 20:

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v   # should print v20.x.x
```

Install PM2 globally:

```bash
sudo npm install -g pm2
pm2 -v
```

Enable PM2 on boot:

```bash
pm2 startup systemd
# Run the command PM2 prints (starts with sudo env PATH=...)
```

### Step 2 — Create directories

```bash
sudo mkdir -p /var/www/pushpilot
sudo mkdir -p /var/www/projects
sudo chown -R $USER:$USER /var/www/pushpilot /var/www/projects
```

`/var/www/projects` is where deployed applications live.  
PushPilot itself lives in `/var/www/pushpilot`.

### Step 3 — Clone PushPilot

```bash
cd /var/www
git clone <your-repo-url> pushpilot
cd pushpilot
npm install
```

### Step 4 — Configure environment

```bash
cp server/.env.example server/.env
cp client/.env.local.example client/.env.local
nano server/.env
```

**Production values to change:**

```env
JWT_SECRET="<generate-a-long-random-string>"
ENCRYPTION_KEY="<exactly-32-characters-minimum!!>"
ADMIN_EMAIL="you@yourdomain.com"
ADMIN_PASSWORD="<strong-password>"
CORS_ORIGIN="https://deploy.yourdomain.com"
```

Generate secrets:

```bash
# JWT secret
openssl rand -hex 32

# Encryption key (32+ chars)
openssl rand -base64 24
```

Update `client/.env.local` for production:

```env
NEXT_PUBLIC_API_URL=https://deploy.yourdomain.com
```

> If Nginx proxies `/api` to the backend on the same domain, set `NEXT_PUBLIC_API_URL` to your public dashboard URL (no port).

### Step 5 — Build and initialize

```bash
mkdir -p data
npm run db:push
npm run db:seed
npm run build
```

Verify the build:

```bash
ls server/dist/index.js    # API compiled
ls client/.next            # frontend built
```

### Step 6 — Start with PM2

```bash
# API server (port 4000)
pm2 start npm --name pushpilot-api --cwd /var/www/pushpilot -- run start -w server

# Web dashboard (port 3000)
pm2 start npm --name pushpilot-web --cwd /var/www/pushpilot/client -- start

pm2 save
pm2 status
```

### Step 7 — Automated install script (alternative)

If PushPilot is already cloned to `/var/www/pushpilot`:

```bash
sudo chmod +x /var/www/pushpilot/scripts/install-vps.sh
sudo /var/www/pushpilot/scripts/install-vps.sh
```

Edit `server/.env` **before** exposing the server publicly.

---

## Environment Variables

All backend variables live in `server/.env`.

| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_URL` | `file:../data/pushpilot.db` | SQLite database path |
| `JWT_SECRET` | — | Secret for signing auth tokens. **Required in production.** |
| `ENCRYPTION_KEY` | — | AES-256 key for SSH private keys. **Required in production.** |
| `PORT` | `4000` | API server port |
| `HOST` | `0.0.0.0` | API bind address |
| `DEFAULT_DEPLOY_PATH` | `/var/www/projects` | Root path for deployed apps |
| `NGINX_SITES_PATH` | `/etc/nginx/sites-available` | Nginx config directory |
| `NGINX_SITES_ENABLED` | `/etc/nginx/sites-enabled` | Nginx enabled sites |
| `CORS_ORIGIN` | `http://localhost:3000` | Allowed frontend origin |
| `ADMIN_EMAIL` | `admin@pushpilot.local` | Initial admin email (seed only) |
| `ADMIN_PASSWORD` | `changeme123` | Initial admin password (seed only) |

Frontend variable in `client/.env.local`:

| Variable | Description |
|----------|-------------|
| `NEXT_PUBLIC_API_URL` | Public URL of the API (used for REST + WebSocket) |

---

## Nginx Configuration

### PushPilot dashboard + API

Create `/etc/nginx/sites-available/pushpilot`:

```nginx
server {
    listen 80;
    server_name deploy.yourdomain.com;

    client_max_body_size 50M;

    # Next.js dashboard
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }

    # REST API
    location /api {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # WebSocket live logs
    location /ws {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "Upgrade";
        proxy_set_header Host $host;
        proxy_read_timeout 86400;
    }
}
```

Enable and reload:

```bash
sudo ln -sf /etc/nginx/sites-available/pushpilot /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

### Deployed apps

PushPilot **automatically** creates Nginx configs for each project when you set a domain. Configs are written to:

```
/etc/nginx/sites-available/pushpilot-{project-slug}
/etc/nginx/sites-enabled/pushpilot-{project-slug}
```

Example generated config:

```nginx
server {
    listen 80;
    server_name app.yourdomain.com;

    location / {
        proxy_pass http://127.0.0.1:3001;
        # ... proxy headers ...
    }
}
```

Ensure DNS for each app domain points to your VPS IP before deploying.

---

## SSL with Let's Encrypt

Install Certbot:

```bash
sudo apt install -y certbot python3-certbot-nginx
```

Issue certificates:

```bash
# PushPilot dashboard
sudo certbot --nginx -d deploy.yourdomain.com

# Each deployed app (after PushPilot created its Nginx config)
sudo certbot --nginx -d app.yourdomain.com
```

Certbot auto-renews. Test renewal:

```bash
sudo certbot renew --dry-run
```

After SSL is enabled, update:

```env
# server/.env
CORS_ORIGIN="https://deploy.yourdomain.com"

# client/.env.local
NEXT_PUBLIC_API_URL=https://deploy.yourdomain.com
```

Then rebuild the frontend and restart:

```bash
cd /var/www/pushpilot/client && npm run build
pm2 restart pushpilot-web pushpilot-api
```

---

## First-Time Dashboard Setup

### 1. Log in

Open `https://deploy.yourdomain.com` (or `http://YOUR_IP:3000` before Nginx is configured).

Use the credentials from `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `server/.env`.

### 2. Add a server

Go to **Servers → Add Server**.

For deployments on the **same VPS** where PushPilot runs:

| Field | Value |
|-------|-------|
| Name | `Local VPS` |
| IP Address | `127.0.0.1` |
| SSH Port | `22` |
| SSH User | `root` or your deploy user |
| SSH Private Key | Your private key (required field; not used for local IP) |
| Deploy Path | `/var/www/projects` |
| Default | ✓ checked |

Click **Test Connection**, then **Save Server**.

For a **remote VPS**, use that server's IP and SSH key. PushPilot connects over SSH to run deploy commands.

### 3. Verify permissions

The user running PushPilot (or the SSH user) needs permission to:

```bash
# Write deploy directories
sudo chown -R $USER:$USER /var/www/projects

# Manage Nginx (one of these approaches)
# Option A: run PushPilot as root (simplest)
# Option B: passwordless sudo for nginx reload
echo "$USER ALL=(ALL) NOPASSWD: /usr/sbin/nginx, /bin/systemctl reload nginx" | sudo tee /etc/sudoers.d/pushpilot

# PM2 (if not running as root)
pm2 startup
```

---

## Deploying Your First App

### 1. Create a project

**Projects → New Project**

Example for a Next.js app:

| Field | Value |
|-------|-------|
| Name | `My App` |
| Git URL | `https://github.com/user/my-app.git` |
| Branch | `main` |
| Domain | `app.yourdomain.com` |
| Install Command | `npm install` |
| Build Command | `npm run build` |
| Start Command | `npm start` |
| Server | Local VPS |

Example for a **static site**:

| Field | Value |
|-------|-------|
| Install Command | `npm install` |
| Build Command | `npm run build` |
| Start Command | `npx serve -s dist -l 3000` |

Example for **Laravel**:

| Field | Value |
|-------|-------|
| Install Command | `composer install --no-dev && npm install` |
| Build Command | `npm run build && php artisan config:cache` |
| Start Command | `php artisan serve --host=0.0.0.0 --port=3000` |

Add environment variables (one per line):

```
NODE_ENV=production
DATABASE_URL=postgres://...
```

### 2. Deploy

Click **Deploy** on the project page. Watch live logs in the dashboard.

On success, PushPilot:

1. Clones to `/var/www/projects/my-app/releases/{timestamp}`
2. Runs install + build
3. Symlinks `current` → new release
4. Starts PM2 process `pushpilot-my-app` on auto-assigned port (3001, 3002, …)
5. Writes Nginx config for your domain
6. Runs HTTP health check

### 3. Verify

```bash
pm2 list
curl -I http://127.0.0.1:3001
curl -I http://app.yourdomain.com
```

---

## GitHub Webhook Setup

Enable auto-deploy on git push.

### 1. Enable in PushPilot

On the project page, ensure **Auto deploy on webhook** is checked when creating/editing the project.

Copy from the project page:

- **Webhook URL:** `https://deploy.yourdomain.com/api/webhooks/{projectId}`
- **Secret:** the value shown on the project page

### 2. Add webhook in GitHub

1. GitHub repo → **Settings → Webhooks → Add webhook**
2. **Payload URL:** paste the PushPilot webhook URL
3. **Content type:** `application/json`
4. **Secret:** paste the PushPilot webhook secret
5. **Events:** Just the push event
6. Save

### 3. Test

Push to the configured branch (`main` by default). A deployment should start automatically in the PushPilot dashboard.

---

## Updating PushPilot

```bash
cd /var/www/pushpilot
git pull
npm install
npm run build
npm run db:push          # apply any schema changes
pm2 restart pushpilot-api pushpilot-web
pm2 save
```

---

## Troubleshooting

### API not reachable

```bash
pm2 logs pushpilot-api
curl http://127.0.0.1:4000/api/health
```

Expected: `{"status":"ok","version":"1.0.0"}`

### Dashboard shows login but API calls fail

- Check `NEXT_PUBLIC_API_URL` in `client/.env.local`
- Rebuild frontend after changing it: `cd client && npm run build && pm2 restart pushpilot-web`
- Check `CORS_ORIGIN` in `server/.env` matches your dashboard URL

### SSH connection test fails (remote server)

- Verify IP, port, username, and private key
- Ensure the public key is in `~/.ssh/authorized_keys` on the target server
- Test manually: `ssh -i key.pem user@ip`

### Deploy fails at git clone

- Ensure the VPS can reach the Git URL
- For private repos, add a deploy key to the server:

```bash
ssh-keygen -t ed25519 -C "pushpilot-deploy" -f ~/.ssh/pushpilot_deploy
cat ~/.ssh/pushpilot_deploy.pub   # add to GitHub Deploy Keys
```

### Build succeeds but health check fails

- Confirm the start command binds to the assigned port (PushPilot sets `PORT` env var)
- Check PM2 logs: `pm2 logs pushpilot-{slug}`
- Verify Nginx: `sudo nginx -t`

### Nginx reload permission denied

Run PushPilot as root, or grant passwordless sudo for nginx commands (see [First-Time Dashboard Setup](#first-time-dashboard-setup)).

### WebSocket logs not streaming

- Nginx must proxy `/ws` with `Upgrade` headers (see [Nginx Configuration](#nginx-configuration))
- Ensure firewall allows port 80/443

### Reset admin password

```bash
cd /var/www/pushpilot
# Edit ADMIN_EMAIL and ADMIN_PASSWORD in server/.env, then:
npm run db:seed -w server
```

> Seed only creates a user if none exists. To reset, delete the user from SQLite or recreate the database:

```bash
rm data/pushpilot.db
npm run db:push && npm run db:seed
```

---

## Quick Reference

```bash
# Start/stop PushPilot
pm2 start|stop|restart pushpilot-api pushpilot-web

# View logs
pm2 logs pushpilot-api
pm2 logs pushpilot-web

# Deployed app logs
pm2 logs pushpilot-{project-slug}

# Nginx
sudo nginx -t && sudo systemctl reload nginx

# Database
npm run db:push -w server
npm run db:seed -w server
```

---

For architecture, API reference, and feature overview, see [README.md](./README.md).
