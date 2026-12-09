# Kudsi Shop — digital store with accounts, messaging and crypto payments

> **Live site:** <https://90dsi.pythonanywhere.com/> — free PythonAnywhere
> hosting, deployed from this repository. The site root is a chooser: take the
> shop at <https://90dsi.pythonanywhere.com/shop/> or play **DEADCODE** at
> <https://90dsi.pythonanywhere.com/play/>, a separate typing game in
> [`deadcode/`](deadcode/README.md). See [deploy/pythonanywhere](deploy/pythonanywhere/README.md)
> for the combined deployment guide and the free-tier limits.

A complete shop for game cards, gift cards and subscriptions:

- **Customer database** (SQLite) — every buyer is an account with email, name, photo
  and a Telegram/Discord handle
- **Roles** — everyone who signs up is a `customer`; you (the first account) are `admin`
- **Admin dashboard** — sidebar console: Overview, Customers, Top-ups, Withdrawals,
  Orders, Support inbox, Products, Categories, Payments, Settings, Email log
- **Private messaging** — one thread per customer, visible only to that customer and you
- **Checkout** — buyer must leave a Telegram or Discord username; the order id is shown
  at every step so you can match a payment to a person
- **Codes** — generated on payment and shown on the order page; you can also copy them
  from the admin dashboard and send them by DM
- **Binance Pay** — hosted crypto checkout with automatic verification
- **Direct crypto** — BTC, LTC, USDT-TRC20 verified automatically with no API key;
  ETH and USDT-ERC20 with a free Etherscan key
- **Scan-to-pay QR** — each payment step renders a QR code: BTC/LTC use BIP21 so the
  wallet app fills in the address and exact amount, other chains show the plain address,
  and Binance orders encode the checkout link that opens the Binance app
- **Payment methods are editable** — rename, change/hide the address, set a manual rate,
  attach a picture shown while the customer pays
- **Sandbox mode** — test the whole flow before you have any credentials

```
app.py            Flask app + JSON API + payment watcher thread
db.py             SQLite schema, seed data, helpers
auth.py           scrypt password hashing, sessions, role guards
payments.py       Binance Pay client: signing, create order, webhook, status query
crypto.py         BTC/LTC/TRON/ETH address checks + live USD rates
delivery.py       code generation (on-site delivery)
mailer.py         SMTP sending, falls back to the outbox table
public/           storefront, login, setup, account, order, messages, admin
data/store.db     your database (created on first run — back this up!)
.env              your secrets (copy .env.example, never commit)
```

## 1. Run it

```powershell
python -m pip install -r requirements.txt
python app.py
```

Open <http://localhost:3000>. On a fresh install the site sends you to **/setup** —
enter your email and a password there and that account becomes the **admin**.
Everyone who buys afterwards is created as a `customer` automatically.

> `start.bat` does the same thing (installs Flask, starts the server).
> `public.bat` opens a temporary public HTTPS URL for the running server (Cloudflare
> Tunnel) — keep its window open; the URL is printed there and changes each run.

The first admin is the only special account: if that email is lost, delete
`data/store.db` and run setup again (that also wipes orders).

## 2. Admin dashboard

Open **/admin.html** (the Admin link only appears for admins — customers never see it).

| Tab | What you can do |
| --- | --- |
| **Customers** | Photo, name, email, Telegram/Discord handle, role, order count, total spent, every product bought. Search, filter by product/role, export CSV, open their orders, jump into their messages. |
| **Orders** | Every order with items, status, contact handle, payment method/address/txid, codes and delivery state. **Manage** opens the order: verify the payment now, mark paid, resend the codes email, mark delivered, message the customer. |
| **Products** | Add/edit products, upload pictures, prices, compare-at prices, duration options (see §2b), category, visibility, sort order. |
| **Categories** | Create, rename, reorder and delete the categories that power the storefront filters. Delete is blocked while products still use a category. |
| **Messages** | Two-pane inbox. Pick a customer, read the thread, reply. Unread replies are counted on the tab badge and the dashboard stat. |
| **Payments** | Binance keys, store/delivery settings, and the full payment-method editor. |
| **Emails** | Every email the shop generated, with its status (`sent`, `failed`, `skipped`) and the full body, so you can copy codes manually if SMTP is off. |

**Roles:** the dropdown on each customer row promotes them to admin or back.
You cannot demote yourself, and the last admin cannot be removed.

**Customer photos:** customers upload their own picture on /account.html (resized in the
browser). Products can use an uploaded picture or an emoji.

### 2b. Duration options (one card, several prices)

Sell the same product in several lengths — 14 days, 1 month, 3 months — from a single
card. Customers click a duration chip on the card, the price updates, and the chosen
duration is carried through the cart, order, codes and emails.

1. Products → **Edit** (or **+ New product**).
2. Tick **Sell several durations from one product card**.
3. Add one row per duration: a name (free text, e.g. `14 days`), its price, and an
   optional compare-at price. Add at most 12 rows.
4. Save. The card shows the **cheapest** duration as the headline price and "from";
   the first row is pre-selected for customers.

Notes:

- Every duration has its own price; the product's single `price` field is ignored while
  durations exist and is recalculated to the cheapest one.
- Prices are always recalculated on the server at checkout — a tampered browser cannot
  change what a duration costs.
- An order item/product must carry a known duration; unknown or missing ones are rejected.
- Codes are labelled `Product — duration` everywhere (order page, account, email, admin).
- Untick the duration option (or clear all rows) to go back to a single fixed price.

### 2c. Categories (admin → Categories)

Categories are the filter tabs on the storefront, and every product belongs to exactly
one. The shop starts with the categories it already had (`Game Cards`, `Gift Cards`,
`Subscriptions`), imported automatically.

1. **Categories** tab → **+ New category**.
2. Give it a name (e.g. `Xbox`, `PlayStation`, `Nintendo`) and a sort order. Lower
   numbers appear first on the storefront.
3. Open **Products**, edit a product, and pick the category from the dropdown.
4. Save. The storefront tab appears as soon as at least one visible product uses it.

- **Rename** updates every product in that category automatically.
- **Delete** is only allowed when no product uses the category. Move those products to
  another category first.
- Empty categories are hidden from customers but stay available in the admin dropdown.
- Changing a product's category changes where it appears in the storefront filters and
  on its card (`GAME CARDS`, `XBOX`, …).

## 2d. Marketplace, sellers and escrow

The shop now includes a multi-vendor marketplace layered onto the existing accounts,
wallet and admin console. Nothing about the original storefront changed: the new pages
are `/marketplace.html`, `/product.html`, `/seller-apply.html`, `/purchases.html`,
`/seller.html` and the public seller store at `/seller-store.html`.

- **Seller applications** — customers apply at `/seller-apply.html` with Discord/Telegram,
  what they sell, a business description and optional portfolio/files. Admin reviews,
  requests more information, approves or rejects. Approval creates the seller profile and
  unlocks the seller dashboard; rejection leaves the customer account untouched.
- **Seller dashboard** — Overview, My Products, Add Product, Orders, Earnings,
  Withdrawals, Analytics and Profile. Sellers can only manage their own listings and
  orders; every permission is enforced on the server.
- **Product approval** — listings start as Draft or Pending Approval and are only public
  after admin approval. Editing an approved listing sends it back for review. Admin can
  approve, reject, request changes, edit, suspend, restore or remove any listing.
- **Commission engine** — configure a global percentage, minimum/maximum, category and
  per-seller overrides, and optional promotions. The rate used is snapshotted on each
  order, so later rate changes never rewrite past sales.
- **Escrow and earnings** — buyer funds are reserved on purchase and held until the
  seller delivers and the buyer confirms (or the release period expires). Seller earnings
  move from pending to available; disputed funds can never be released automatically.
- **Withdrawals** — sellers request payouts from available earnings only. Admin approves
  or rejects them; a rejected payout returns the amount to available earnings.
- **Disputes** — buyers open a case with evidence, sellers respond, and admin resolves by
  releasing, refunding, partially refunding or requesting more information. Every action
  is written to the marketplace audit trail.
- **Reviews** — only verified buyers with completed orders can review, once per order.
  Ratings appear on listings and seller stores; admin can hide or delete reviews.
- **Notifications** — marketplace events use the existing Discord/Telegram notification
  system (`market_application`, `market_seller`, `market_product`, `market_order`,
  `market_complete`, `market_withdrawal`, `market_dispute`, `market_refund`).

Marketplace settings live in **Admin → Marketplace** (overview, applications, sellers,
listings, orders, disputes, reviews, commission/payout settings and the transaction
ledger). Financial writes are integer-cent, append-only and transactional; buyer wallet
balances and seller earnings are separate ledgers.

Run the marketplace test suite (uses a throwaway data directory):

```powershell
python -m unittest tests.test_marketplace -v
```

## 3. Payment methods (admin → Payments)

Each method is one row: **label**, **type** (`Direct crypto` or `Binance Pay`),
**asset**, **network**, **receiving address**, **instructions**, an optional
**payment picture**, a **manual USD rate**, auto-check and visibility.

- **Direct crypto** — paste your wallet address. The customer only sees it after
  choosing the method. Leave the address empty to hide the method from checkout.
  The payment step also shows a QR code: Bitcoin and Litecoin are encoded as BIP21
  URIs so the wallet app prefills the address and the unique amount.
- **Binance Pay** — paste your **Binance Pay ID** (for example `1026195358`) or the
  link from your Binance Pay QR (`https://app.binance.com/uni-qr/...`), and optionally
  upload the QR picture. Customers scan/send, then submit either the Binance
  **transaction ID (TXID)** or a **payment screenshot**; an admin checks it in Orders and
  marks the order paid. With working merchant keys you can tick "Verify with the Binance
  merchant API" for automatic confirmation (see section 4).
- **Hide / show** without deleting: the Hide button on the row, or uncheck "Show at
  checkout". Existing orders keep their details.
- **Manual rate** — leave empty to use the live CoinGecko price (cached 5 minutes).
  Set a number when an explorer/market feed is unavailable.
- **Payment picture** — upload a screenshot/QR; it is shown on the payment step.

The **Store & delivery** card controls the delivery note shown on the order page, the
support handle, and whether codes are shown on the customer's order page. Codes are only
delivered on the site — nothing is emailed.

### How amounts are matched

For direct crypto the server quotes a **unique amount** per order: the USD total is
converted at the current rate and nudged by a few of the coin's smallest units. The
customer must send that exact amount; the address is shared, but the amount identifies
the order. That is why the UI says "send exactly" three times.

- BTC → Blockstream Esplora API
- LTC → Litecoinspace Esplora API
- USDT-TRC20 → TronGrid
- ETH / USDT-ERC20 → Etherscan (`ETHERSCAN_API_KEY` required)

The background watcher checks pending crypto orders **every 45 seconds**, and the
customer's "I've paid — check now" button triggers an immediate check. A match marks
the order paid once, generates the codes, and emails them.

> **Exchange withdrawals:** if the customer sends from an exchange that deducts a fee,
> the received amount will differ and the automatic match fails. Ask them to send the
> exact quoted amount (or confirm the order manually in Orders → Manage → Mark as paid).
> Confirmations are not required for BTC/LTC/TRON (a mempool transaction counts), which
> keeps delivery instant but means a dropped/replaced transaction is rare — you can see
> the txid in the order.

## 4. Binance Pay

1. Create a **Binance merchant** account and get API credentials
   (Merchant dashboard → Developers → API keys).
2. Paste the key, secret and optional certificate SN into **Admin → Payments → Binance
   Pay** and save. (Or put them in `.env`; environment values win over the database.)
3. The status line turns green and Binance Pay appears at checkout.

How verification works:

- **Webhook** — Binance calls `POST /api/webhooks/binance` the moment funds arrive.
  `payments.verify_webhook()` checks the `BinancePay-Signature` HMAC-SHA512 over
  `timestamp \n nonce \n body \n`; bad signatures get a 401. Good ones mark the order
  **paid** immediately. Replays are idempotent.
- **Polling fallback** — checkout/order pages poll `/api/orders/<id>/status`, and
  `GET /api/orders/<id>/verify` asks Binance for the authoritative order status.
- Buyers return to `/order.html?id=...`, which triggers a verification on load.

**Testing before you have credentials:** with no keys the store runs in **Sandbox**
mode — checkout shows "Simulate successful payment", which runs the same paid path as a
real webhook. Set `PAYMENTS_ALLOW_SANDBOX=0` once real keys are in place.

### Manual Pay ID / QR (no merchant keys)

If the merchant API is unavailable (for example on PythonAnywhere free, where
`bpay.binanceapi.com` is blocked), Binance Pay can run manually:

1. **Admin → Payments → Edit** the Binance method.
2. Put your **Binance Pay ID** (e.g. `1026195358`) or the QR link from your Binance
   app into **Binance Pay ID or QR link**. Optionally upload the QR picture as the
   **payment picture**.
3. Leave **Verify with the Binance merchant API** unchecked and enable the method.
4. At checkout the customer sees the QR/Pay ID and the amount, pays in Binance, and
   submits **either** the **transaction ID** from the Binance receipt **or** a payment
   screenshot (orders and wallet top-ups both require one of them). Screenshots are
   compressed in the browser and kept private behind the customer/admin login.
5. Check the proof in your Binance app (the order/top-up view shows the TXID and a
   clickable screenshot thumbnail), then use **Orders → Manage → Mark as paid** (or
   approve the top-up). Manual payments are never auto-marked paid.

## 5. Email (password resets only)

Order codes are delivered on the site and never emailed. SMTP is used only for
"Forgot password" links. Add SMTP details to `.env` (see `.env.example`):

```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=you@gmail.com
SMTP_PASSWORD=your-app-password
SMTP_FROM=you@gmail.com
SMTP_FROM_NAME=Kudsi Shop
```

With no SMTP configured the reset email is still composed and saved in `outbox` with
status `skipped` — read/copy the link from **Admin → Email log**, or use the reset-link
generator in the customer's profile. Customers can always be helped with a manually
generated link.

## 6. Customer flow

1. Add products to the cart (pick a duration chip first when the card offers one), open checkout.
2. Enter email/password (account is created automatically) or use the signed-in account.
3. Choose **Telegram** or **Discord** and type the username.
4. Pick a payment method. Binance → hosted checkout, or the Pay ID/QR plus a TXID
   field for the manual flow. Crypto → exact amount + address + optional picture,
   with copy buttons.
5. Pay, then "I've paid — check now" (or wait for the watcher).
6. When paid, the codes appear on the order page and in the dashboard, and the receipt
   reminds them to send the order id on Telegram/Discord so you can match the payer.
7. Questions? **Messages** in the header opens the private thread; unread replies show a
   badge. You can also open the thread from Customers or an order.

## 7. Security notes

- Passwords: `hashlib.scrypt` with per-user salt; never stored in plain text.
- Sessions: signed, HttpOnly, SameSite=Lax cookies (14 days). Set `COOKIE_SECURE=1`
  behind HTTPS. Each browser also has a hashed session record so "sign out other
  sessions" works and a stolen cookie can be revoked immediately.
- OAuth: random single-use `state` values are checked on every callback; provider
  identities are unique; accounts are never merged just because an email matches.
  Tokens and client secrets never reach the browser.
- Avatars: uploads are type-checked from file bytes (not the filename), capped at
  2 MB, stored with random names, and served with `nosniff` plus a long cache.
- Discord: the bot verifies real guild membership and role hierarchy server-side.
  A customer cannot mark themselves verified by editing a request.
- Login/signup/messages are rate-limited per IP.
- Prices are always read from the database — a tampered cart can't change the total.
- `/api/admin/*` requires `role = 'admin'`; page guards redirect customers away from
  /admin.html; order pages only show your own orders (admins can view all).
- Payment addresses and Binance secrets are only returned by admin endpoints.
- Binance secrets saved from the dashboard are stored in `data/store.db` (plain text);
  protect that file. `.env` values are never written back to the database read path.
- Set `SECRET_KEY` in production so sessions survive restarts.

## 7b. Social sign-in, avatars and Discord verification

Accounts can now use Google, Discord, or email + password. All three are the
same shop account; profiles, orders, balance and codes carry over.

### What customers see

- **Sign in / sign up** — Google and Discord buttons next to the email form.
  Social sign-ups get one short completion page that asks only for a display
  name. Existing account names are never changed automatically.
- **Account → Connected accounts** — shows email/password, Google and Discord
  with provider icons and profile pictures. Connect or disconnect any method.
  The last remaining sign-in method cannot be disconnected.
- **Account → Security centre** — active sessions (sign out other browsers),
  recent sign-in activity with masked IPs, and password change. Customers who
  signed up with Google/Discord are not forced to create a password.
- **Account → Discord verification** — checks real membership in your Discord
  server with the bot, then assigns the configured role. If they are not in the
  server yet, the page shows your invite link.
- **Avatars** — custom upload first, then Discord, then Google, then the first
  letter of the display name. Uploads are validated by real file type (JPG,
  PNG or WebP, max 2 MB) and stored under `NEXUSKEYS_DATA_DIR/avatars` with
  random filenames, so backups of `data/` include them.

### Configure Google

1. Google Cloud Console → **APIs & Services → OAuth consent screen**. Add your
   domain as an authorised domain and publish the app when ready.
2. **Credentials → Create credentials → OAuth client ID → Web application**.
3. Authorised redirect URI:
   `https://YOUR-DOMAIN/auth/google/callback`
   (use `http://localhost:3000/auth/google/callback` for local testing).
4. Put the client ID and secret in the environment:
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.

### Configure Discord

1. Discord Developer Portal → **Applications → OAuth2**. Add the redirect:
   `https://YOUR-DOMAIN/auth/discord/callback`
   (local: `http://localhost:3000/auth/discord/callback`).
2. Copy the client ID and secret to `DISCORD_CLIENT_ID` and
   `DISCORD_CLIENT_SECRET`. The shop requests `identify email` only.
3. Create a bot (**Bot → Add Bot**) and copy its token to
   `DISCORD_BOT_TOKEN`. Invite the bot to your server with **Manage Roles**.
4. Create the role customers should receive and copy its ID to
   `DISCORD_VERIFIED_ROLE_ID`; copy the server ID to `DISCORD_GUILD_ID`.
5. In **Server Settings → Roles**, drag the bot's own role **above** the
   verified role. A bot can never assign a role at or above its own position.
6. Optional: set `DISCORD_INVITE_URL` to your public invite so the account page
   can offer a Join button.

Verification is idempotent: the bot checks membership and whether the role is
already present before assigning it. Admins can recheck or revoke a customer's
verification from the customer profile; revocation also asks Discord to remove
the role. Client-provided IDs or "verified" flags are never trusted.

### Admin customer views

The customer table now shows Google/Discord badges, the Discord username and
verification state. Filters: **Google connected**, **Discord connected**,
**Discord verified** and **No social accounts**. The customer profile has a
Sign-in & identity panel plus Discord recheck/revoke buttons.

### Database and deployment

`init_db()` migrates existing databases automatically. It adds the social and
avatar columns to `users`, creates `user_sessions`, `login_events` and
`oauth_pending`, and adds unique partial indexes on `google_sub` and
`discord_id` so one provider identity cannot be linked to two shop accounts.
There is no destructive migration: existing customers, IDs, balances, orders
and history stay exactly as they are.

Required environment variables for the full feature set:

```
GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET
DISCORD_CLIENT_ID
DISCORD_CLIENT_SECRET
DISCORD_BOT_TOKEN
DISCORD_GUILD_ID
DISCORD_VERIFIED_ROLE_ID
DISCORD_INVITE_URL          # optional, for the Join button
SECRET_KEY                  # already used by the shop
PUBLIC_BASE_URL             # used to build OAuth redirect URIs
```

On PythonAnywhere the same `.env` file is used. Set `PUBLIC_BASE_URL` to
`https://90dsi.pythonanywhere.com`, keep `COOKIE_SECURE=1` and `TRUST_PROXY=1`,
and make sure `NEXUSKEYS_DATA_DIR` (e.g. `~/kudsi-data`) is writable so
`avatars/` can be created. After uploading/pulling the new files and adding
the variables, click **Reload** on the Web tab.

> **Status:** the OAuth and Discord code is implemented and the local flows
> (accounts, sessions, avatars, security centre, admin filters) are tested.
> Real Google/Discord sign-in and role assignment can only be confirmed after
> the credentials above are added and the redirect URIs registered.

## 8. Going live

This is a Flask dev server; for real traffic use a WSGI server:

```powershell
python -m pip install waitress
waitress-serve --port=8000 app:app
```

Then put it behind HTTPS (Caddy, nginx, or a platform like Render/Railway/Fly.io).
Two things matter:

1. **Persistent disk** for `data/store.db` — most free tiers are ephemeral, so use a
   volume or managed database before taking real orders.
2. **Public HTTPS URL** in `PUBLIC_BASE_URL` — Binance needs it for the webhook,
   and reset links use it.

### Quick public test URL (no hosting account)

For showing the site to someone today, a tunnel forwards a public HTTPS URL to your
local port 3000:

```powershell
# Cloudflare Tunnel (free, no account for a quick tunnel)
winget install --id Cloudflare.cloudflared
cloudflared tunnel --url http://localhost:3000
```

That prints a `https://<random>.trycloudflare.com` URL that works for anyone while your
PC and the tunnel are running. Set the same base URL when you need payment webhooks:

```powershell
$env:PUBLIC_BASE_URL="https://<random>.trycloudflare.com"
```

The URL changes each time you restart a quick tunnel. For a permanent address, use a
named Cloudflare tunnel with your own domain, or deploy to a VPS and run
`waitress-serve` behind Caddy.

### Permanent free hosting (PythonAnywhere)

Step-by-step guide: **[deploy/pythonanywhere/README.md](deploy/pythonanywhere/README.md)**
— a free `<username>.pythonanywhere.com` URL that keeps running when your PC is off,
with SQLite stored outside the code directory so it survives redeploys.

This project is already deployed at <https://90dsi.pythonanywhere.com/>. On that host:

- The site root is a chooser page (`deploy/pythonanywhere/landing.html`): the shop
  is at `/shop/` and DEADCODE is at `/play/`. DEADCODE's build lives in
  `~/deadcode-root`; the front door is `deploy/pythonanywhere/subpath.py`.
- `store.db` lives in `~/kudsi-data` (outside the repo), uploaded from `data/store.db`.
- `.env` holds `SECRET_KEY`, `PUBLIC_BASE_URL`, `COOKIE_SECURE=1`, `TRUST_PROXY=1`,
  `DISABLE_PAYMENT_WATCHER=1`, `PAYMENTS_ALLOW_SANDBOX=0`.
- Shop CSS/JS/icons are served from `~/shop-assets` through `/shop/assets/`,
  `/shop/css/` and `/shop/js/`; the DEADCODE build is served from
  `~/deadcode-root` through `/assets/`.
- CoinGecko and `blockstream.info` are reachable, but **`litecoinspace.org` is not**, so
  LTC has automatic verification off and a manual rate; BTC stays automatic.
- To update: `git push` locally, then in a PythonAnywhere Bash console
  `cd ~/kudsi-shop && git pull --ff-only`, rebuild `~/shop-assets` if CSS/JS changed,
  then **Reload** on the Web tab. DEADCODE deploys separately with
  `deadcode/scripts/deploy-pythonanywhere.ps1`.
- Free accounts pause web apps that go 3 months without a visit — open the site now and
  then to keep it alive.

### Containers (Railway, Fly.io, any VPS)

`Dockerfile` and `Procfile` are included. `NEXUSKEYS_DATA_DIR` points the database at a
mounted volume (default `/data` in the image), and `PORT` is read from the environment.
`/api/health` is a ready-made liveness probe.

Back up `data/store.db` regularly (copy it while the server is stopped, or use
`sqlite3 data/store.db ".backup backup.db"`). The watcher stops with the process, so
don't run two copies of the app against one database.

## 9. Everyday maintenance

- Change a customer's role: Customers → role dropdown.
- Hide a product: Products → Hide.
- Change/hide a wallet address: Payments → Edit, or Hide on the row.
- See order codes: Orders → Manage, or the customer's profile → Transactions.
- Reset everything: stop the server, delete `data/store.db`, restart → setup wizard.
- Run a second test copy on another port with its own database:
  ```powershell
  $env:PORT=3001
  $env:NEXUSKEYS_DATA_DIR="C:\temp\nexus-test"
  python app.py
  ```

## Sister app: KudsiHost (client website hosting)

The `kudsihost/` folder is a **separate Flask app** that turns a domain into a hosting
platform: each client gets `client.yourdomain.com`, a ZIP upload / file editor, a storage
quota, an optional login and optional custom domains. It has its own database, templates
and deployment files, and does not import anything from the shop. See
[kudsihost/README.md](kudsihost/README.md) for requirements, DNS and the Cloudflare Tunnel
(or VPS/Caddy) setup.

## Legal reminders

Digital gift-card resale needs authorized suppliers, and most payment providers will
ask about your sourcing. Digital goods are taxable in most countries — a merchant of
record (Lemon Squeezy, Paddle) handles VAT for you. Add real Terms, Refund and Privacy
pages before launch; the footer links are placeholders.
