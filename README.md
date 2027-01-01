# GMC FinancePro — Aurora Ledger (Blood rewrite)

A ground-up rewrite of GMC FinancePro in the [Blood](https://bloodlang.dev) programming
language. One Blood binary serves both the JSON API and a no-build single-page app
with a distinct "Aurora glass" UI.

- **Backend:** `api.blood` + `model.blood` (Blood v0.0.28, `http` package)
- **Persistence:** JSON state file at `data/state.json` (auto-seeded on first run)
- **Frontend:** vanilla ES modules in `web/assets/` (`styles.css`, `core.js`,
  `views-auth.js`, `views-dashboard.js`, `views-ledger.js`, `views-admin.js`, `app.js`),
  served live from disk — no bundler or build step
- **Hosting:** `cloudflared` quick tunnel → public HTTPS URL on port 8000

## Run locally

```bash
cd ~/projects/financepro-blood
export XDG_CACHE_HOME=/data/data/com.termux/files/usr/tmp/blood-xdg
blood build --dev -o financepro

# Server must run with CWD = project root (relative web/ and data/ paths)
env -u LD_PRELOAD setsid nohup ./financepro \
  > /data/data/com.termux/files/usr/tmp/financepro.log 2>&1 &
```

Open `http://127.0.0.1:8000/`.

Reset to clean seed data: stop the server, `rm -rf data`, start again.

## Public link (quick tunnel)

```bash
setsid nohup cloudflared tunnel --url http://127.0.0.1:8000 --no-autoupdate \
  > /data/data/com.termux/files/usr/tmp/cloudflared.log 2>&1 &
grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' /data/data/com.termux/files/usr/tmp/cloudflared.log | head -1
```

Current public URL: **https://tons-excellent-cuisine-looks.trycloudflare.com**

Quick-tunnel hostnames are ephemeral: if the `cloudflared` process exits, start a new
tunnel and use the new URL. The server and tunnel PIDs are written to
`/data/data/com.termux/files/usr/tmp/{financepro,cloudflared}.pid`.

GitHub repository: **https://github.com/smithviz/financepro-blood**

## Demo accounts

| Role  | Username | Password   | Access code |
| ----- | -------- | ---------- | ----------- |
| Admin | `admin`  | `admin123` | `100001`    |
| User  | `amina`  | `amina123` | `482913`    |
| User  | `staff`  | `staff123` | `775210`    |

The login screen has one-tap demo chips that fill these credentials. Admin accounts
are management-only: `admin` lands on `/admin`, has no personal dashboard, ledger,
snapshots, history or backups, and personal workspace API endpoints reject admin
accounts with "Admin accounts manage users and do not have a personal workspace".
The seeded demo workspace (items, ledger entries, snapshot, history) belongs to the
normal users (`amina` and `staff`).

## Feature tour

- **Auth:** password or access-code sign-in, 7-day tokens, `/setup` server address with
  live connection test, change-password dialog, sign-out.
- **Dashboard:** Inventory / People / Capital / History tabs with URL `?tab=` sync,
  per-tab scroll restore, KPI cards (net worth, liquidity, daily profit, growth),
  sparkline, composition donut, pinned items, item editor, context menus.
  **Starting balance / Previous total overrides:** displayed with `Locked / 2x to Edit`;
  double-clicking Starting Balance asks for the account password via
  `POST /api/auth/verify-password/` to unlock it, then a second double-click prompts
  for the new value. Previous total double-click prompts directly. Overrides are
  persisted server-side with `previous_override` / `starting_override` flags and drive
  Daily Profit and Growth vs Start until new data is imported or restored.
- **Entity ledgers:** `/:module/:id` route with transactions, date-ordered running
  totals recalculated on load, edit/delete, delete-all, filter, CSV/JSON export.
- **Archive & history:** snapshot save/view/restore/delete; history save/list/restore
  with offline queue fallback and local cache refresh.
- **Admin console (`/admin`):** overview, user management (add/delete/toggle/reset
  password; admin rows are marked "management only" and have no data actions),
  per-user data viewer/import/export (normal users only), all snapshots (view-only
  for admin), export, backups (target normal users only; admin lists all backups),
  system config formulas, activity log. Admin sidebar, mobile dock, command palette,
  profile menu and account modal expose only management actions — never personal
  dashboard/Save snapshot/Sync now/Net worth controls.
- **Offline awareness:** status pill + offline bar with Retry, cached dashboard,
  snapshots, history and ledger pages in `localStorage`, pending history sync queue
  replayed on reconnect.
- **Extras:** command palette (`Ctrl/⌘ K` or `/`), responsive sidebar + mobile dock,
  dark/light themes, toast notifications, keyboard-friendly modals.

## API surface

Envelope: success `{success:true, data, message}`; application errors HTTP 200 with
`{success:false, data:null, error, message}`; unauthenticated `401`; missing fields `422`;
unknown `/api/*` routes `404` JSON. Auth accepts `Authorization: Bearer <token>` or
`X-Access-Token`.

Auth: `/api/auth/login/`, `/api/auth/access-code/`, `/api/auth/verify-password/`,
`/api/password/change/`. Data: `/api/config/`, `/api/data/load/`, `/api/data/save/`.
Ledger: `/api/ledger/entities/`, `/api/ledger/{module}/{entity_key}/`,
`.../delete-all/`, `.../total/`, `/api/ledger/transactions/{tx_id}/`. Snapshots:
`/api/snapshot/list/`, `save/`, `restore/`, `delete/`. History: `/api/history/save/`,
`list/`, `restore/`. Users: `/api/users/list/`, `add/`, `delete/`, `reset-password/`.
Admin: `/api/admin/overview/`, `users/`, `user/{id}/data/`, `user/{id}/snapshots/`,
`snapshots/`, `user/toggle/`, `user/import/`, `user/{id}/export/`, `export/snapshots/`,
`activity/`, `config/`, `config/update/`. Backups: `/api/backup/list/`, `create/`,
`delete/`.

## Verification notes

- `blood check` passes; `blood build --dev -o financepro` succeeds.
- API checks passed against the live server, including: admin personal endpoints
  (`data/load`, ledger, snapshots, history) rejected; admin user data/export/import
  endpoints reject admin targets; admin backup creation requires a non-admin target;
  normal-user data/ledger/snapshot/history and override persistence work.
- Obscura headless browser flows verified on clean seed: admin login lands on `/admin`,
  `/dashboard` and ledger routes redirect to `/admin`, admin console all 7 tabs,
  admin sidebar/dock/profile/account modal hide personal workspace controls, user
  table admin row "management only" with no data actions, data/import/export and
  backup selectors exclude admin, admin snapshots are view-only, normal user (`amina`)
  dashboard + all tabs, Starting Balance password gate (wrong password denied, right
  password unlocks, second double-click applies override), Previous Total override,
  override persistence across reload and Daily Profit recalculation. Zero browser
  console/page errors.
- Public URL verified end-to-end (HTML, assets, login API, authed dashboard).
