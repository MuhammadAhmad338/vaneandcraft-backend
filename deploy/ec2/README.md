# Deploying to the EC2 server (next to another app)

Vane & Craft runs on the same server as your other project without touching it:

| | Vane & Craft | Your other app |
|---|---|---|
| Folder | `~/vaneandcraft/backend`, `~/vaneandcraft/frontend` | unchanged |
| Processes | PM2 `vc-api` (127.0.0.1:4100), `vc-web` (127.0.0.1:3100) | unchanged; `pm2 list` shows both |
| Web address | Nginx site `vaneandcraft`, only for its own domain | its own Nginx site |

Ports 3100/4100 listen on 127.0.0.1 only. Don't open them in the security group: Nginx (80/443) is the only way in.

## First deploy

1. **Database.** In MongoDB Atlas, add the server IP `75.101.197.175` under Network Access.
2. **Settings.** Open `deploy/ec2/.env.production` and fill in `MONGODB_URI` and `SEED_ADMIN_PASSWORD`.
   The S3, Resend and alert settings are already filled in.
3. **Deploy from your Mac** (in the `backend` folder):
   ```bash
   CERT_EMAIL=you@example.com ./deploy/ec2/deploy.sh
   ```
   Defaults: `SERVER=ubuntu@75.101.197.175`, `SSH_KEY=~/Downloads/anzatexinternationalserver.pem`,
   `DOMAIN=75-101-197-175.sslip.io`. Override any of them in front of the command if needed.
4. Open `https://75-101-197-175.sslip.io/admin/login` and sign in with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`.

The first run takes about 5 minutes (it builds the website on the server).

## Updating

Run the same command again. It uploads only the changed files, rebuilds and restarts `vc-api`/`vc-web`
without downtime for your other app.

## Using your own domain later

1. Point the domain's A record at `75.101.197.175`.
2. Set `CLIENT_URL` and `API_URL` in `.env.production` to `https://yourdomain.pk`.
3. `DOMAIN=yourdomain.pk CERT_EMAIL=you@example.com ./deploy/ec2/deploy.sh`

## Useful commands on the server

```bash
pm2 list                       # all apps, including your other project
pm2 logs vc-api                # API log (new-order emails show as [notify] when they fail)
pm2 restart vc-api vc-web      # restart only Vane & Craft
```

## What the script refuses to do

It stops instead of guessing if: Nginx isn't installed (something else owns port 80), Node is older than 20.9
(it won't upgrade the Node your other app uses), or port 3100/4100 is taken by another program.
If Nginx rejects the new site, it's removed again so your other sites keep working.
