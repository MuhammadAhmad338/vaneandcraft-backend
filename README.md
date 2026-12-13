# Vane & Craft: backend API

The REST API for the Vane & Craft footwear store: an Express 5 app in plain JavaScript (ESM) with MongoDB through Mongoose. It serves the storefront and the admin dashboard in [vaneandcraft-frontend](https://github.com/MuhammadAhmad338/vaneandcraft-frontend).

All routes live under `/api` (see `src/routes/index.js`). Auth uses an httpOnly JWT cookie. The frontend proxies `/api/*` to this server, so the browser treats the cookie as first-party.

## Run it locally

You need Node 20.6 or newer.

```bash
npm install
cp .env.example .env        # then edit it (see Configuration)
```

You need a database. Use one of these:

- **No install:** run `npm run db:memory` in its own terminal. It starts a throwaway MongoDB on `127.0.0.1:27017`, and the data is lost when you stop it.
- **Local MongoDB or Atlas:** set `MONGODB_URI` in `.env`.

Then:

```bash
npm run seed     # store settings + the admin account from SEED_ADMIN_*; the store starts empty
npm run dev      # http://localhost:4000, restarts on file changes
```

The seed only creates the admin if that email doesn't exist yet. Change the password before going live.

To try the store with sample data:

- `npm run seed -- --sample` adds 6 categories, 15 products and two coupons.
- `npm run seed -- --demo` adds the same, plus demo customers, orders and reviews. Demo customer login: `ayesha@example.com` / `Customer!2026`.
- `npm run db:clear -- --yes` empties the store again. It keeps staff accounts and store settings.
- `npm run seed -- --reset` drops the whole database first. It is refused when `NODE_ENV=production`.

## Configuration

All settings come from `.env` (never committed). `.env.example` lists every variable.

| Variable | Notes |
| --- | --- |
| `MONGODB_URI` | e.g. `mongodb://127.0.0.1:27017/vaneandcraft` or an Atlas `mongodb+srv://…` URI |
| `JWT_SECRET` | At least 32 random characters: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `CLIENT_URL` | The storefront's URL. Used for CORS, Safepay redirects and password-reset links. |
| `API_URL` | This API's public URL, used for the Safepay webhook |
| `AWS_REGION`, `S3_BUCKET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Image uploads in the admin go to this S3 bucket. Without them you can still paste image URLs. See [Image storage (S3)](#image-storage-s3). |
| `S3_PREFIX` | Folder in the bucket for this store's images. Default `vaneandcraft`. |
| `S3_PUBLIC_URL` | Optional: serve images from CloudFront or your own domain instead of the bucket URL |
| `S3_ENDPOINT` | Optional: use an S3-compatible service (Cloudflare R2, DigitalOcean Spaces, MinIO) instead of AWS |
| `SAFEPAY_*` | `SAFEPAY_ENV` is `sandbox` or `production`. Without keys, checkout offers Cash on Delivery only. |
| `RESEND_API_KEY`, `EMAIL_FROM` | Outgoing email (password resets and new-order alerts) through [Resend](https://resend.com). See [Email and order alerts](#email-and-order-alerts). |
| `ORDER_NOTIFICATION_EMAILS` | Comma-separated addresses that get an email for every new order. Empty = the contact email in Admin → Settings. |
| `SMTP_*` | Optional alternative to Resend: any SMTP account, used only when `RESEND_API_KEY` is empty. Without either, development prints emails in this terminal and production sends nothing. |
| `SEED_ADMIN_*` | The first Super Admin account |

## How orders, stock and payments work

- **Prices come from the server.** The cart only sends product, size and quantity. The API recalculates every price, the coupon, shipping (flat fee, free above a threshold) and tax from the database.
- **Stock is reserved when the order is placed.** For each size, the stock is decremented with one conditional update (`stock >= qty`). Two customers can't buy the last pair. If any line fails, the lines already reserved are put back. Every change is written to the inventory history.
- **Stock goes back** when an order is cancelled or returned, when a Safepay payment fails, or when an unpaid Safepay order is 60 minutes old (the API checks every few minutes).
- **Orders are marked paid only after verification.**
  - Safepay orders are paid only after a webhook with a valid signature, a matching tracker and the right amount, or after the API confirms the redirect signature.
  - COD orders are paid only when staff press "Record cash collected" on a delivered order.
- **Orders keep a copy of each item:** name, SKU, size, price and image. Old orders stay correct after a product changes.
- **Guest orders** can be viewed with a private link token, which is shown on the confirmation page. The order-tracking page works with order number + phone.

### Safepay

The integration is in `backend/src/services/safepay.service.js`. It follows Safepay's documented flow: create a tracker (`/order/v1/init`), redirect to the hosted checkout, then verify with the webhook and the redirect signature. **Check the endpoint paths and signature headers against your Safepay merchant docs and test in sandbox before taking real payments.** Point the dashboard webhook at `{API_URL}/api/payments/safepay/webhook`.

### Safepay

The integration is in `src/services/safepay.service.js`. It follows Safepay's documented flow: create a tracker (`/order/v1/init`), redirect to the hosted checkout, then verify with the webhook and the redirect signature. **Check the endpoint paths and signature headers against your Safepay merchant docs and test in sandbox before taking real payments.** Point the dashboard webhook at `{API_URL}/api/payments/safepay/webhook`.

## Image storage (S3)

Images uploaded in the admin (products, categories, logo) are stored at `<S3_PREFIX>/<products|categories|branding>/<year>/<month>/<random id>.<ext>`. The API checks each file's actual bytes, so only real JPEG, PNG, WebP, AVIF and GIF images are accepted (5 MB each). It saves them with long-term cache headers. When a product or category is deleted, or an image is removed from one, the API deletes the file too. It only ever deletes files inside the store's own upload folders.

One-time AWS setup:

1. **Create a bucket** in S3 (this store uses `us-east-1`, US East N. Virginia). Keep "ACLs disabled" (the default).
2. **Allow public reads of the store's images only.** Under Permissions → Block public access, turn off the two settings about *bucket policies* (leave the two ACL settings on). Then add this bucket policy, with your bucket name:
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [{
       "Sid": "PublicReadStoreImages",
       "Effect": "Allow",
       "Principal": "*",
       "Action": "s3:GetObject",
       "Resource": "arn:aws:s3:::vaneandcraft-s3-bucket/vaneandcraft/*"
     }]
   }
   ```
3. **Create an IAM user for the API** that can only add and remove those images, and create an access key for it (put it in `.env`):
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [{
       "Effect": "Allow",
       "Action": ["s3:PutObject", "s3:DeleteObject"],
       "Resource": "arn:aws:s3:::vaneandcraft-s3-bucket/vaneandcraft/*"
     }]
   }
   ```
   On an AWS host with an IAM role, give the role this policy and leave the keys empty instead.
4. Set `AWS_REGION` and `S3_BUCKET` in `.env` and restart the API. The startup warning "S3 not configured" disappears.

Images load from `https://YOUR_BUCKET.s3.YOUR_REGION.amazonaws.com/...`, which the frontend allows by default. If you set `S3_PUBLIC_URL` (for example a CloudFront domain), set the frontend's `NEXT_PUBLIC_IMAGE_HOST` to that host. Browsers never upload to S3 directly, so the bucket needs no CORS settings.

## Email and order alerts

The API sends two kinds of email, through Resend when `RESEND_API_KEY` is set (otherwise SMTP):

- **New order** → the store team (`ORDER_NOTIFICATION_EMAILS`, else the contact email in Settings). Sent right after an order is placed, with the customer's name, phone, address, items, total, payment method and a button that opens the order in the admin. Replying goes to the customer. The email is sent after the customer's response, so a slow or failed email never affects the order; failures are logged as `[notify]`.
- **Password reset** → the customer.

To get order alerts as phone notifications, install the Gmail (or your mail) app on the phone, sign in with a notification address, and turn on notifications for it.

Setting up Resend:

1. Create an account at resend.com and an API key (Sending access is enough). Put it in `RESEND_API_KEY`.
2. Add your domain at resend.com/domains and create the DNS records it shows. Then set `EMAIL_FROM`, e.g. `"Vane & Craft <orders@yourdomain.pk>"`.
3. Before the domain is verified you can test with `EMAIL_FROM="Vane & Craft <onboarding@resend.dev>"`, but Resend then delivers only to your own Resend account's email address, so customers won't get reset emails.

## Passwords and sign-in

- **New passwords** (create account, change password, new staff) need 8+ characters with an uppercase letter, a lowercase letter, a number and a symbol. Very common passwords and passwords containing the person's email name or first name are refused. The API enforces this (`src/validators/password.js`), and the forms show the same rules live (`lib/password.ts` in the frontend repo). Keep the two files in step.
- **Login** doesn't apply these rules, so older passwords keep working. After 5 wrong passwords an account is locked for 15 minutes. On top of that, each network gets 20 sign-in attempts per 15 minutes.
- **Forgot password** (`/account/forgot-password`, linked from both sign-in pages) emails a single-use link that expires after 30 minutes. Only a SHA-256 hash of the token is stored. The page gives the same answer whether or not the email has an account, and it sends at most one email per minute per account. Resetting signs the account out everywhere else and clears any login lockout.
- Passwords are stored as bcrypt hashes. Changing a password signs out the account's other devices.

## Admin roles

| Role | Can do |
| --- | --- |
| Super Admin | Everything, including staff accounts |
| Admin | Everything except staff accounts |
| Order Manager | Dashboard, orders, payments, customers; view products |
| Inventory Manager | Dashboard, products, categories, stock |

The API enforces these permissions (`src/config/permissions.js`), and the sidebar hides what a role can't use. The API refuses to remove or block the last Super Admin. Changing someone's role or blocking them signs them out.

## Scripts

| Command | |
| --- | --- |
| `npm run dev` | Start with auto-restart on file changes |
| `npm start` | Start for production |
| `npm run seed [-- --sample \| --demo] [-- --reset]` | Seed the database |
| `npm run db:clear -- --yes` | Delete all store data except staff and settings |
| `npm run db:memory` | Throwaway in-memory MongoDB |
| `npm run check` | Syntax-check every source file |

## Deploying

Any Node host works (Render, Railway, a VPS). Use `npm install` as the build command and `npm start` as the start command. Set every variable from `.env.example` in the host's settings, with `NODE_ENV=production`, `CLIENT_URL` set to the storefront's URL and `API_URL` to this API's URL. Serve it over HTTPS.
