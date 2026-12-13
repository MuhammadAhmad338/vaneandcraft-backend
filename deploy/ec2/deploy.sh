#!/usr/bin/env bash
# Run on YOUR Mac from the backend folder:
#   ./deploy/ec2/deploy.sh
# Copies backend/ and frontend/ to ~/vaneandcraft on the server (never node_modules, .git or local
# .env files), uploads deploy/ec2/.env.production as the server's backend/.env, then runs remote.sh.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
BACKEND="$(cd "$HERE/../.." && pwd)"
FRONTEND="$(cd "$BACKEND/../frontend" && pwd)"

SERVER="${SERVER:-ubuntu@75.101.197.175}"
SSH_KEY="${SSH_KEY:-$HOME/Downloads/anzatexinternationalserver.pem}"
DOMAIN="${DOMAIN:-75-101-197-175.sslip.io}"
CERT_EMAIL="${CERT_EMAIL:-}"
ENV_FILE="$HERE/.env.production"

[ -f "$SSH_KEY" ] || { echo "SSH key not found: $SSH_KEY (set SSH_KEY=/path/to/key.pem)"; exit 1; }
chmod 600 "$SSH_KEY"
[ -f "$ENV_FILE" ] || { echo "Missing $ENV_FILE. Copy env.production.example to .env.production and fill it in."; exit 1; }
if grep -q "REPLACE_ME" "$ENV_FILE"; then echo "Fill in every REPLACE_ME in $ENV_FILE first:"; grep -n REPLACE_ME "$ENV_FILE" | cut -d= -f1; exit 1; fi
grep -q "^CLIENT_URL=https://$DOMAIN\$" "$ENV_FILE" || { echo "CLIENT_URL in $ENV_FILE must be https://$DOMAIN"; exit 1; }

SSH=(ssh -i "$SSH_KEY" -o StrictHostKeyChecking=accept-new)
EXCLUDES=(--exclude node_modules --exclude .next --exclude .git --exclude '.env*' --exclude .DS_Store --exclude coverage --exclude '*.log')

echo "==> Uploading to $SERVER:~/vaneandcraft"
"${SSH[@]}" "$SERVER" 'mkdir -p ~/vaneandcraft/backend ~/vaneandcraft/frontend'
rsync -az --delete "${EXCLUDES[@]}" -e "${SSH[*]}" "$BACKEND/" "$SERVER:vaneandcraft/backend/"
rsync -az --delete "${EXCLUDES[@]}" -e "${SSH[*]}" "$FRONTEND/" "$SERVER:vaneandcraft/frontend/"
rsync -az --chmod=F600 -e "${SSH[*]}" "$ENV_FILE" "$SERVER:vaneandcraft/backend/.env"

echo "==> Installing on the server"
"${SSH[@]}" -t "$SERVER" "bash ~/vaneandcraft/backend/deploy/ec2/remote.sh '$DOMAIN' '$CERT_EMAIL'"
