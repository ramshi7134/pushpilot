# PushPilot

Self-hosted multi-app deployment manager for **DigitalOcean + PM2 + Nginx**. Deploy Node.js, Laravel, and static apps from Git repositories on a single Ubuntu VPS — no Docker, no Kubernetes.

![PushPilot](https://img.shields.io/badge/stack-Next.js%20%7C%20Express%20%7C%20PM2%20%7C%20Nginx-blue)

## Features

- **Git-based deployments** — clone, install, build, and release with symlink switching
- **PM2 process management** — auto start, reload on deploy, log streaming
- **Nginx reverse proxy** — auto-generated configs per domain/subdomain
- **Auto port allocation** — assigns ports 3001+ without conflicts
- **Deployment history** — commit hash, logs, duration, status
- **One-click rollback** — keeps last 10 releases
- **GitHub webhooks** — auto deploy on push with branch filtering
- **Live logs** — WebSocket streaming during deploy
- **Health checks** — optional auto-rollback on failure
- **Encrypted secrets** — SSH keys and env vars encrypted at rest

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Ubuntu VPS                           │
│  ┌──────────────┐  ┌─────────────┐  ┌────────────────┐ │
│  │  PushPilot   │  │    Nginx    │  │      PM2       │ │
│  │  (Manager)   │──│  :80 → apps │──│  app1 :3001    │ │
│  │  :4000/:3000 │  │             │  │  app2 :3002    │ │
│  └──────────────┘  └─────────────┘  └────────────────┘ │
│                                                         │
│  /var/www/projects/                                     │
│    app1/releases/{timestamp} → current → PM2            │
│    app2/releases/{timestamp} → current → PM2            │
└─────────────────────────────────────────────────────────┘
```

## Quick Start (Development)

> **Full guide:** see [INSTALLATION.md](./INSTALLATION.md) for DigitalOcean setup, production deployment, Nginx, SSL, webhooks, and troubleshooting.

### Prerequisites

- Node.js 20+
- npm 10+
- Git

### 1. Clone and install

```bash
git clone <your-repo> pushpilot
cd pushpilot
npm install
```

### 2. Configure backend

```bash
cp server/.env.example server/.env
# Edit JWT_SECRET, ENCRYPTION_KEY, ADMIN_PASSWORD
mkdir -p data
```

### 3. Initialize database

```bash
npm run db:push
npm run db:seed
```

### 4. Configure frontend

```bash
cp client/.env.local.example client/.env.local
```

### 5. Run

```bash
npm run dev
```

- Dashboard: http://localhost:3000
- API: http://localhost:4000
- Default login: `admin@pushpilot.local` / `changeme123`

## Production Installation

See **[INSTALLATION.md](./INSTALLATION.md)** for the full production guide (DigitalOcean, PM2, Nginx, SSL, permissions, webhooks, troubleshooting).

## Usage

### 1. Add a server

Go to **Servers → Add Server**. For deployments on the same VPS, use:

- IP: `127.0.0.1`
- SSH key: your server's private key (or any placeholder for local mode)

### 2. Create a project

**Projects → New Project** and configure:

| Field | Example |
|-------|---------|
| Git URL | `https://github.com/user/my-app.git` |
| Branch | `main` |
| Install | `npm install` |
| Build | `npm run build` |
| Start | `npm start` |
| Domain | `app.example.com` |

### 3. Deploy

Click **Deploy**. PushPilot will:

1. Clone repo to `/var/www/projects/{slug}/releases/{timestamp}`
2. Run install + build commands
3. Switch `current` symlink
4. Start/reload PM2 process
5. Generate Nginx config
6. Run health check

### 4. GitHub webhook

Add webhook URL from project page to GitHub:

- URL: `https://your-api/api/webhooks/{projectId}`
- Content type: `application/json`
- Secret: copy from project page

## Deployment Flow

```
Deploy triggered
    │
    ▼
Clone Git ──fail──► Mark FAILED, keep previous version
    │
    ▼
Install deps ──fail──► Mark FAILED, keep previous version
    │
    ▼
Build ──fail──► Mark FAILED, keep previous version
    │
    ▼
Switch symlink
    │
    ▼
PM2 reload/start
    │
    ▼
Nginx config + reload
    │
    ▼
Health check ──fail──► Auto rollback (if enabled)
    │
    ▼
SUCCESS
```

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/auth/login` | Admin login |
| GET | `/api/servers` | List servers |
| POST | `/api/servers` | Add server (tests SSH first) |
| GET | `/api/projects` | List projects |
| POST | `/api/projects` | Create project |
| POST | `/api/projects/:id/deploy` | Trigger deployment |
| POST | `/api/projects/:id/rollback` | Rollback release |
| POST | `/api/webhooks/:projectId` | GitHub webhook |
| WS | `/ws/logs?deploymentId=&token=` | Live deployment logs |

## Security

- JWT authentication for all admin routes
- SSH private keys encrypted with AES-256-GCM
- Webhook HMAC signature verification
- Single admin user (registration disabled after first user)

## Project Structure

```
pushpilot/
├── client/          # Next.js 15 dashboard
├── server/          # Express API + deployment engine
│   ├── prisma/      # SQLite schema
│   └── src/
│       ├── routes/
│       └── services/  # SSH, PM2, Nginx, Deploy
├── data/            # SQLite database
└── package.json     # npm workspaces
```

## License

MIT
