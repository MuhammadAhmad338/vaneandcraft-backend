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
| `CLOUDINARY_*` | Needed for image uploads in the admin. Without it you can still paste image URLs. |
| `SAFEPAY_*` | `SAFEPAY_ENV` is `sandbox` or `production`. Without keys, checkout offers Cash on Delivery only. |
| `SMTP_*`, `EMAIL_FROM` | Outgoing email for password resets. Any SMTP account works (Gmail app password, Resend, Brevo, your host); examples are in `.env.example`. Without it, development prints reset links in this terminal and production sends nothing. |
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
