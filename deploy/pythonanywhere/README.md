# Deploying Kudsi Shop on PythonAnywhere (free, permanent URL)

Target: `https://<your-username>.pythonanywhere.com` — free, no card, stays online
after your PC is switched off.

Free-tier limits to know before you start:

| Limit | What it means for this shop |
| --- | --- |
| 100 CPU-seconds/day | Fine for a small shop; a busy day can hit the cap and the app pauses until the next day. |
| Outbound allowlist | **Binance Pay and CoinGecko are blocked.** Turn off Binance + automatic crypto verification, or set manual crypto rates. Card/PayPal/sandbox flows are unaffected. |
| No background tasks | The 45-second payment watcher cannot run. Buyers use **"I've paid — check now"**, or you approve payments in Admin → Orders. Keep `DISABLE_PAYMENT_WATCHER=1`. |
| No custom domain | You get the `*.pythonanywhere.com` address only. |
| 512 MB storage | The SQLite database and assets fit easily. |

Everything is enforced by three files in this folder: `wsgi.py` (entry point),
`subpath.py` (serves the chooser at `/`, DEADCODE at `/play/`, Kudasai Hostings at
`/host/` and the shop at `/shop/`) and `setup.sh` (one-shot bootstrap).

---

## 0. Combined site layout

The domain root is a chooser page. It sends visitors to **Kudsi Shop** at `/shop/`,
**DEADCODE** at `/play/` or **Kudasai Hostings** at `/host/`. DEADCODE is a
standalone Vite game that lives in [`deadcode/`](../../deadcode). The Flask shop is
mounted at `/shop/`, while its API, OAuth callbacks, avatars and payment webhooks
stay at the root so existing provider configuration and cookies keep working.

| URL | Served by | Source |
| --- | --- | --- |
| `/` | `subpath.py` | `deploy/pythonanywhere/landing.html` |
| `/play/`, `/play/*` | `subpath.py` | `/home/<username>/deadcode-root/index.html` |
| `/host/`, `/host/*` | Flask blueprint | `hosting/` in this repository |
| `/favicon.svg` | `subpath.py` | `/home/<username>/deadcode-root/favicon.svg` |
| `/assets/*` | PythonAnywhere static mapping | `/home/<username>/deadcode-root/assets/` |
| `/shop/`, `/shop/*.html` | Flask through `subpath.py` | `public/` in this repository |
| `/shop/assets/*` | PythonAnywhere static mapping | `/home/<username>/shop-assets/` |
| `/shop/css/*`, `/shop/js/*` | PythonAnywhere static mapping | `/home/<username>/shop-assets/css`, `.../js` |
| `/api/*`, `/auth/*`, `/avatars/*`, `/webhooks/*` | Flask | this repository |

`subpath.py` rewrites the shop's root-absolute HTML links to `/shop/...` on the way
out; JavaScript API calls stay at `/api/...`. Bare root shop pages
(`/login.html`, `/dashboard.html`, `/index.html`, …) redirect into `/shop/`, and
`/deadcode/*` redirects to `/play/`. A request for `/` that arrives from a shop page is
sent back to `/shop/` so the shop's "back to store" and logout links behave. If
`landing.html` is missing, `subpath.py` serves a small built-in chooser instead of
falling back to the shop.

The shop's CSS/JS/icons are uploaded separately into `~/shop-assets`. Build that
bundle from this repository with:

```bash
python deploy/pythonanywhere/prepare_shop_assets.py ~/shop-assets
```

DEADCODE is built and uploaded with its own script (see
[`deadcode/README.md`](../../deadcode/README.md)):

```powershell
$env:PA_API_TOKEN = "<your PythonAnywhere API token>"
powershell -ExecutionPolicy Bypass -File deadcode\scripts\deploy-pythonanywhere.ps1
```

### Bot-hosting panel (`/host/`)

**Kudasai Hostings** is a Flask blueprint in [`hosting/`](../../hosting) that shares
the shop's accounts and sessions but keeps a **separate SQLite database** at
`<data>/hosting/hosting.db`. It does not read or write `store.db`. Uploads live in
`<data>/hosting/bots/<bot id>/files`.

- Users sign in with their shop email/password, submit a bot, and track it in a dashboard.
- Every upload is statically scanned before review; credential checkers, carding, combo
  lists, miners, spam, scanners, proxies and self-bots are rejected.
- An admin reviews the files and can approve or reject with a reason.
- PythonAnywhere cannot run long-lived child processes, so approval queues the bot and
  says so plainly; execution needs the standalone runner process from the Node project.
- The browser is rate-limited: 5 pending/approved bots per account and 5 submissions per
  30 minutes.

No extra static mapping is needed — `/host/assets/host.css` is served by the blueprint.

---

## 1. Create the account

1. Go to <https://www.pythonanywhere.com> → **Pricing & signup** → **Create a Beginner account** (free).
2. Pick a username — it becomes your URL: `https://<username>.pythonanywhere.com`.
3. Verify the email they send you.

## 2. Get the code onto PythonAnywhere

Pick **one** of these.

### A. From a Git repository (recommended)

Put this project on GitHub first (from your PC) — already done if you cloned the repo
we pushed:

```powershell
& "C:\Program Files\Git\cmd\git.exe" remote add origin https://github.com/<you>/kudsi-shop.git
& "C:\Program Files\Git\cmd\git.exe" push -u origin main
```

Then in PythonAnywhere open **Consoles → Bash**, clone it, and run the bootstrap:

```bash
cd ~
git clone https://github.com/<you>/kudsi-shop.git
bash ~/kudsi-shop/deploy/pythonanywhere/setup.sh
```

If the repo is private, the `git clone` asks for your GitHub username and a personal
access token (GitHub → Settings → Developer settings → Personal access tokens) in place
of the password — or make the repo public and it clones without a prompt.

### B. Without GitHub (zip upload)

1. On your PC, build the bundle:
   ```powershell
   powershell -ExecutionPolicy Bypass -File deploy\pythonanywhere\make-bundle.ps1
   ```
2. PythonAnywhere → **Files** → upload `kudsi-shop.zip` to `/home/<username>/`.
3. In a **Bash** console:

```bash
cd ~ && unzip kudsi-shop.zip && rm kudsi-shop.zip
bash ~/kudsi-shop/deploy/pythonanywhere/setup.sh
```

## 3. Copy your database

Your shop lives in one file. Upload it from **Files → Upload a file** on your PC to:

```
/home/<username>/kudsi-data/store.db
```

Use the **same** file that is running locally (`data/store.db`) so accounts, balances
and products carry over. Do **not** upload `data/secret.key` — a fresh key is created
on the server (that just logs everyone out once).

> If you start empty instead, `/setup` will ask for an admin email and password.

## 4. Check the environment file

`setup.sh` already wrote `.env` with a random `SECRET_KEY` and
`PUBLIC_BASE_URL=https://<username>.pythonanywhere.com`. Confirm it:

```bash
cat ~/kudsi-shop/.env
```

It should look like this:

```
SECRET_KEY=<64 random hex characters>
COOKIE_SECURE=1
TRUST_PROXY=1
DISABLE_PAYMENT_WATCHER=1
PUBLIC_BASE_URL=https://<username>.pythonanywhere.com
PAYMENTS_ALLOW_SANDBOX=0
```

Change anything with `nano ~/kudsi-shop/.env` (`Ctrl+O`, `Enter`, `Ctrl+X` to save).

## 5. Create the web app

1. **Web** tab → **Add a new web app** → **Next**.
2. If asked, choose **Manual configuration** (not "Flask" quickstart) → pick the newest
   Python 3 (3.10 / 3.13). Do not use a version older than 3.10.
3. On the web app page set:

| Field | Value |
| --- | --- |
| **Source code** | `/home/<username>/kudsi-shop` |
| **Working directory** | `/home/<username>/kudsi-shop` |
| **Virtualenv** | `/home/<username>/.virtualenvs/kudsi` |
| **WSGI configuration file** | click it, delete everything, paste the contents of `deploy/pythonanywhere/wsgi.py`, save |

The WSGI file already sets `NEXUSKEYS_DATA_DIR=/home/<username>/kudsi-data`,
`COOKIE_SECURE`, `TRUST_PROXY`, disables the watcher and points
`DEADCODE_DIR` at `/home/<username>/deadcode-root`, so the app finds the database
and can serve the game from `/play/`.

4. In the same **Web** tab add these **Static files** mappings:

| URL | Directory |
| --- | --- |
| `/assets/` | `/home/<username>/deadcode-root/assets/` |
| `/shop/assets/` | `/home/<username>/shop-assets/` |
| `/shop/css/` | `/home/<username>/shop-assets/css/` |
| `/shop/js/` | `/home/<username>/shop-assets/js/` |

Remove any older `/deadcode/` mapping — it would shadow the `/deadcode/*` redirect.

5. Upload the shop asset bundle and the DEADCODE build:

```bash
python ~/kudsi-shop/deploy/pythonanywhere/prepare_shop_assets.py ~/shop-assets
```

```powershell
$env:PA_API_TOKEN = "<your PythonAnywhere API token>"
powershell -ExecutionPolicy Bypass -File deadcode\scripts\deploy-pythonanywhere.ps1
```

The DEADCODE script builds with root-relative asset paths, uploads `index.html`,
`favicon.svg` and `assets/*` to `/home/<username>/deadcode-root/`, and reloads the
web app.

6. Press the big green **Reload** button.
7. Open `https://<username>.pythonanywhere.com/` — the chooser should load. The shop is
   at `https://<username>.pythonanywhere.com/shop/` and DEADCODE is at
   `https://<username>.pythonanywhere.com/play/`.

## 6. Verify

```bash
curl -s https://<username>.pythonanywhere.com/api/health
# {"app":"kudsi-shop","ok":true,...}
```

Then check:

- [ ] `/` shows the chooser with links to `/shop/`, `/play/` and `/host/`
- [ ] `/play/` loads DEADCODE and `/assets/*` returns 200
- [ ] `/host/` loads the hosting panel and `/host/login` accepts a shop account
- [ ] `/shop/` loads the storefront with products
- [ ] `https://<username>.pythonanywhere.com/shop/login.html` shows the Telegram/Discord cards
- [ ] `/login.html` and `/dashboard.html` redirect under `/shop/`
- [ ] `/deadcode/*` redirects to `/play/`
- [ ] you can log in as the admin
- [ ] Admin → Settings saves, Admin → Withdrawals shows the current minimum
- [ ] a test order can be created and its codes appear on the order page

If the page shows an error, open the **Web** tab → **Error log** — it names the exact
Python file and line.

## 7. Because the free tier blocks Binance/CoinGecko

Do this once after the first login:

1. **Admin → Payments**: disable **Binance Pay**, and either disable automatic
   verification for BTC/LTC/USDT or set a **manual rate** on each method.
2. Leave **sandbox** off for real orders (`PAYMENTS_ALLOW_SANDBOX=0` already does this).
3. Payments are then confirmed by you in **Admin → Orders** → Manage → **Mark paid**,
   or by the buyer pressing **"I've paid — check now"** when a rate is reachable.

## 8. Updating the site later

For shop-only changes:

```bash
cd ~/kudsi-shop
git pull --ff-only
```

If you'd rather do it from your PC, the API script uploads the panel files and reloads:

```powershell
$env:PA_API_TOKEN = "<token from https://www.pythonanywhere.com/account/#api_token>"
powershell -ExecutionPolicy Bypass -File deploy\pythonanywhere\deploy-hosting.ps1
```

It uploads `app.py`, `notify.py`, the landing page, `subpath.py` and the whole
`hosting/` package with the files API, presses **Reload**, and verifies that `/`
shows the hosting card and `/host/` returns 200. This is the path that works on
free accounts — their API cannot start consoles or scheduled tasks. Use
`-AppDir` / `-Username` / `-Domain` if your paths differ, and `-DryRun` to preview.
For future changes, `git pull --ff-only` in the server's Bash console is still
the simplest route.

If CSS/JS changed, rebuild and re-upload the asset bundle, then press **Reload** on
the **Web** tab:

```bash
python ~/kudsi-shop/deploy/pythonanywhere/prepare_shop_assets.py ~/shop-assets
```

For DEADCODE changes, run `deadcode/scripts/deploy-pythonanywhere.ps1` from your PC
(it rebuilds, uploads and reloads). Dependency changes need:

```bash
source ~/.virtualenvs/kudsi/bin/activate && pip install -r requirements.txt
```

## 9. Backups

PythonAnywhere → **Files** → `kudsi-data/` → download `store.db` now and then, or:

```bash
cp ~/kudsi-data/store.db ~/kudsi-data/store-$(date +%F).db
```

Free accounts keep 512 MB, so delete old copies.

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `502` or "Something went wrong" | Web tab → Error log. Usually a wrong WSGI path or missing package in the virtualenv. |
| `no such table` | `NEXUSKEYS_DATA_DIR` points somewhere without `store.db`; check the path in the WSGI file. |
| Everyone is logged out after a deploy | `SECRET_KEY` changed (no `.env`, or `secret.key` was replaced). Fix and reload. |
| Login redirects in a loop | `COOKIE_SECURE=1` without HTTPS, or a stale cookie — clear cookies for the domain. |
| `external network access is disabled` | The free tier's allowlist. Expected for Binance/CoinGecko; use manual approval. |
| CSS/JS looks stale | The app sets `?v=N` on assets; bump it in the HTML files if you edited CSS/JS. |

## Why not Vercel?

Vercel's filesystem is ephemeral (SQLite would reset every deploy) and it has no
long-running process for the payment watcher, so it would need Turso + a cron rewrite.
PythonAnywhere runs the same Flask app against a real file on disk — no code changes.
