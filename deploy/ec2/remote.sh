#!/usr/bin/env bash
# Runs ON the EC2 server (deploy.sh calls it, after uploading the API source and the website, which
# is built on the Mac). Installs/updates Vane & Craft in ~/vaneandcraft without touching other apps: own folder, own PM2 processes (vc-api, vc-web), ports 3100/4100 on
# 127.0.0.1 only, and an Nginx site that answers only for $DOMAIN.
set -euo pipefail
DOMAIN="${1:?usage: remote.sh <domain> [email-for-https]}"
CERT_EMAIL="${2:-}"
ROOT="$HOME/vaneandcraft"
say() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[31mSTOP: %s\033[0m\n' "$*" >&2; exit 1; }

say "Checking the server"
command -v nginx >/dev/null || die "Nginx isn't installed. Something else serves port 80 here ($(sudo ss -ltnp 'sport = :80' 2>/dev/null | tail -n +2 | awk '{print $NF}')). Tell Claude what it is before continuing."
command -v node >/dev/null || die "Node.js isn't installed. Install Node 20.9+ (e.g. with nvm) and rerun."
node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>20||(a===20&&b>=9)?0:1)' \
  || die "Node $(node -v) is too old (need 20.9+). It's shared with your other app, so upgrade it yourself or use nvm, then rerun."
# Ports must be free, or already held by this store's own PM2 processes (on a redeploy).
for pair in 3100:vc-web 4100:vc-api; do
  port=${pair%%:*}; app=${pair#*:}
  holder=$(sudo ss -ltnpH "sport = :$port" | grep -oE 'pid=[0-9]+' | head -1 | cut -d= -f2)
  [ -z "$holder" ] && continue
  own=$(pm2 pid "$app" 2>/dev/null | tail -1)
  parent=$(ps -o ppid= -p "$holder" | tr -d ' ')
  if [ "$holder" != "$own" ] && [ "$parent" != "$own" ]; then
    die "Port $port is already used by another program ($(ps -o comm= -p "$holder")). Change it in ecosystem.config.cjs and nginx-site.conf.template."
  fi
done
echo "Node $(node -v), $(nginx -v 2>&1)"

if ! command -v pm2 >/dev/null; then
  say "Installing PM2"
  npm install -g pm2 2>/dev/null || sudo npm install -g pm2
fi

say "Installing backend packages"
cd "$ROOT/backend"
[ -f .env ] || die "backend/.env is missing on the server."
chmod 600 .env
npm ci --omit=dev --no-audit --no-fund
npm cache clean --force >/dev/null 2>&1 || true
say "Connecting to the database and creating the admin if missing"
npm run seed

# API first, so the website can load the catalog as soon as it starts.
say "Starting vc-api"
pm2 startOrReload "$ROOT/backend/deploy/ec2/ecosystem.config.cjs" --only vc-api --update-env
for i in $(seq 1 30); do curl -fs http://127.0.0.1:4100/api/health >/dev/null && break; sleep 1; done
curl -fs http://127.0.0.1:4100/api/health >/dev/null || { pm2 logs vc-api --lines 40 --nostream; die "The API didn't start (log above)."; }

[ -f "$ROOT/frontend/server.js" ] || die "The website bundle is missing (frontend/server.js). Run deploy.sh from your Mac."

say "Starting vc-web (other PM2 apps are left alone)"
pm2 startOrReload "$ROOT/backend/deploy/ec2/ecosystem.config.cjs" --only vc-web --update-env
pm2 save
if ! systemctl list-unit-files 2>/dev/null | grep -q "^pm2-$USER"; then
  sudo env PATH="$PATH" "$(command -v pm2)" startup systemd -u "$USER" --hp "$HOME" >/dev/null
  pm2 save
fi

say "Checking the apps respond"
for i in $(seq 1 30); do curl -fs http://127.0.0.1:4100/api/health >/dev/null && break; sleep 1; done
curl -fs http://127.0.0.1:4100/api/health >/dev/null || { pm2 logs vc-api --lines 40 --nostream; die "The API didn't start (log above)."; }
for i in $(seq 1 30); do curl -fs -o /dev/null http://127.0.0.1:3100/ && break; sleep 1; done
curl -fs -o /dev/null http://127.0.0.1:3100/ || { pm2 logs vc-web --lines 40 --nostream; die "The website didn't start (log above)."; }
echo "API and website are running."

say "Adding the Nginx site for $DOMAIN"
if [ -d /etc/nginx/sites-available ]; then
  SITE=/etc/nginx/sites-available/vaneandcraft
  sudo sed "s/__DOMAIN__/$DOMAIN/g" "$ROOT/backend/deploy/ec2/nginx-site.conf.template" | sudo tee "$SITE" >/dev/null
  sudo ln -sf "$SITE" /etc/nginx/sites-enabled/vaneandcraft
else
  SITE=/etc/nginx/conf.d/vaneandcraft.conf
  # Keep certbot's HTTPS lines if they're already there.
  sudo test -f "$SITE" && sudo grep -q "managed by Certbot" "$SITE" || \
    sudo sed "s/__DOMAIN__/$DOMAIN/g" "$ROOT/backend/deploy/ec2/nginx-site.conf.template" | sudo tee "$SITE" >/dev/null
fi
if ! sudo nginx -t 2>/tmp/vc-nginx-test; then
  cat /tmp/vc-nginx-test; sudo rm -f /etc/nginx/sites-enabled/vaneandcraft
  die "Nginx rejected the config, so it was removed again. Your other sites were not changed."
fi
sudo systemctl reload nginx

if sudo test -d "/etc/letsencrypt/live/$DOMAIN"; then
  say "HTTPS certificate already exists for $DOMAIN"
  sudo certbot install --nginx --cert-name "$DOMAIN" --redirect --non-interactive >/dev/null 2>&1 || true
  sudo systemctl reload nginx
elif [ -n "$CERT_EMAIL" ]; then
  say "Getting a free HTTPS certificate for $DOMAIN"
  command -v certbot >/dev/null || sudo apt-get install -y certbot python3-certbot-nginx >/dev/null
  sudo certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$CERT_EMAIL" --redirect
else
  echo "Skipped HTTPS (no email given). Sign-in needs HTTPS in production, so rerun with an email."
fi

say "Done: https://$DOMAIN   (admin: https://$DOMAIN/admin/login)"
pm2 list
