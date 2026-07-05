#!/bin/bash
set -euo pipefail

# PushPilot VPS installation script for Ubuntu 22.04+
# Usage: curl -sSL ... | bash   OR   ./scripts/install-vps.sh

echo "==> PushPilot VPS Installer"

if [ "$(id -u)" -ne 0 ]; then
  echo "Please run as root or with sudo"
  exit 1
fi

apt-get update
apt-get install -y nginx git curl build-essential

if ! command -v node &>/dev/null; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi

npm install -g pm2

DEPLOY_DIR="/var/www/pushpilot"
mkdir -p "$DEPLOY_DIR" /var/www/projects
mkdir -p /etc/nginx/sites-available /etc/nginx/sites-enabled

if [ ! -d "$DEPLOY_DIR/.git" ]; then
  echo "Clone PushPilot into $DEPLOY_DIR first, then re-run this script."
  exit 1
fi

cd "$DEPLOY_DIR"
npm install
npm run build
mkdir -p data

if [ ! -f server/.env ]; then
  cp server/.env.example server/.env
  echo "Generated server/.env — edit JWT_SECRET and ENCRYPTION_KEY before production use."
fi

npm run db:push
npm run db:seed

pm2 start npm --name pushpilot-api --cwd "$DEPLOY_DIR" -- run start -w server
cd client && npm run build
pm2 start npm --name pushpilot-web --cwd "$DEPLOY_DIR/client" -- start
pm2 save
pm2 startup systemd -u root --hp /root

echo ""
echo "PushPilot installed!"
echo "  API:  http://$(hostname -I | awk '{print $1}'):4000"
echo "  Web:  http://$(hostname -I | awk '{print $1}'):3000"
echo "  Login: admin@pushpilot.local / changeme123"
echo ""
echo "Configure Nginx for your domain and update server/.env secrets."
