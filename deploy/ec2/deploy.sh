#!/usr/bin/env bash
# Run on YOUR Mac from the backend folder:
#   ./deploy/ec2/deploy.sh
# 1. Builds the website here (Next.js standalone, ~60 MB) so the small server never has to.
# 2. Uploads it and the API source to ~/vaneandcraft on the server (never .git or local .env files),
#    and deploy/ec2/.env.production as the server's backend/.env.
# 3. Runs remote.sh on the server.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
BACKEND="$(cd "$HERE/../.." && pwd)"
FRONTEND="$(cd "$BACKEND/../frontend" && pwd)"

SERVER="${SERVER:-ubuntu@75.101.197.175}"
SSH_KEY="${SSH_KEY:-$HOME/Downloads/anzatexintl-backend.pem}"
DOMAIN="${DOMAIN:-75-101-197-175.sslip.io}"
CERT_EMAIL="${CERT_EMAIL:-}"
ENV_FILE="$HERE/.env.production"

[ -f "$SSH_KEY" ] || { echo "SSH key not found: $SSH_KEY (set SSH_KEY=/path/to/key.pem)"; exit 1; }
chmod 600 "$SSH_KEY"
[ -f "$ENV_FILE" ] || { echo "Missing $ENV_FILE. Copy env.production.example to .env.production and fill it in."; exit 1; }
if grep -q "REPLACE_ME" "$ENV_FILE"; then echo "Fill in every REPLACE_ME in $ENV_FILE first:"; grep -n REPLACE_ME "$ENV_FILE" | cut -d= -f1; exit 1; fi
grep -q "^CLIENT_URL=https://$DOMAIN\$" "$ENV_FILE" || { echo "CLIENT_URL in $ENV_FILE must be https://$DOMAIN"; exit 1; }

echo "==> Building the website on this Mac"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
# Build from a clean copy of the committed + new files, so local .env files and dev caches stay out.
(cd "$FRONTEND" && { git ls-files -z; git ls-files -z --others --exclude-standard; } | rsync -a --from0 --files-from=- ./ "$WORK/src/")
(cd "$WORK/src" && npm ci --no-audit --no-fund --loglevel=error \
  && BACKEND_URL=http://127.0.0.1:4100 NEXT_PUBLIC_SITE_URL="https://$DOMAIN" npx next build)
DIST="$WORK/dist"
cp -R "$WORK/src/.next/standalone" "$DIST"
mkdir -p "$DIST/.next" && cp -R "$WORK/src/.next/static" "$DIST/.next/static"
[ -d "$WORK/src/public" ] && cp -R "$WORK/src/public" "$DIST/public"
# Image resizing (sharp) needs the server's Linux binaries, not this Mac's.
SHARP_V="$(node -p "require('$WORK/src/node_modules/sharp/package.json').version")"
mkdir -p "$WORK/sharp" && echo '{}' > "$WORK/sharp/package.json"
(cd "$WORK/sharp" && npm install --no-audit --no-fund --loglevel=error --no-save --os=linux --cpu=x64 --libc=glibc "sharp@$SHARP_V")
rm -rf "$DIST"/node_modules/@img/sharp-darwin-* "$DIST"/node_modules/@img/sharp-libvips-darwin-*
cp -R "$WORK"/sharp/node_modules/@img/sharp-linux-x64 "$WORK"/sharp/node_modules/@img/sharp-libvips-linux-x64 "$DIST/node_modules/@img/"
echo "Website bundle: $(du -sh "$DIST" | cut -f1)"

SSH=(ssh -i "$SSH_KEY" -o StrictHostKeyChecking=accept-new)
echo "==> Uploading to $SERVER:~/vaneandcraft"
"${SSH[@]}" "$SERVER" 'mkdir -p ~/vaneandcraft/backend ~/vaneandcraft/frontend'
rsync -az --delete --exclude node_modules --exclude .git --exclude '.env*' --exclude .DS_Store --exclude '*.log' \
  -e "${SSH[*]}" "$BACKEND/" "$SERVER:vaneandcraft/backend/"
rsync -az --delete -e "${SSH[*]}" "$DIST/" "$SERVER:vaneandcraft/frontend/"
# (macOS rsync has no --chmod, so copy with scp and lock the file down right after.)
scp -q -i "$SSH_KEY" "$ENV_FILE" "$SERVER:vaneandcraft/backend/.env"
"${SSH[@]}" "$SERVER" 'chmod 600 ~/vaneandcraft/backend/.env'

echo "==> Installing on the server"
"${SSH[@]}" -t "$SERVER" "bash ~/vaneandcraft/backend/deploy/ec2/remote.sh '$DOMAIN' '$CERT_EMAIL'"
