# Architecture

## 1. System at a glance

GMC FinancePro is a single Blood executable that serves two things on port `8000`:

1. A JSON API under `/api/...`.
2. The no-build Volt Ledger single-page app (`web/index.html` + `web/assets/*`).

```
                 Browser (Volt Ledger SPA)
                 ├── localStorage cache / offline queue
                 ├── fetch("/api/...")  ──►  Blood server (0.0.0.0:8000)
                 └── ES modules in web/assets/        │
                                                      ▼
                                     FinanceProApp (api.blood)
                                     Shared<Mutex<AppState>>
                                                      │
                                                      ▼
                                     data/state.json (atomic writes)
                                     data/state.prev.json (rolling copy)
```

Public access is through a `cloudflared` quick tunnel pointing at
`http://127.0.0.1:8000`. The server and tunnel PIDs are written to
`/data/data/com.termux/files/usr/tmp/{financepro,cloudflared}.pid`.

## 2. Repository layout

| Path                            | Responsibility                                                                                                                                                                      |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api.blood`                     | HTTP router/layer, API dispatcher, auth and role checks, ledger reconciliation, file serving, main entry point.                                                                     |
| `model.blood`                   | Data structs (`User`, `AuditData`, `LedgerEntity`, `LedgerTx`, snapshots, history, backups, activity, config), JSON helpers, seed data, state load/save, password/token helpers.    |
| `web/index.html`                | Static shell containers (`#app`, `#modal-root`, `#toast-root`) and ambient layers; loads `/assets/app.js` as a module.                                                              |
| `web/assets/app.js`             | Boot, router, shell chrome, global events, auth/session transitions, refresh loop, ripples, route rendering.                                                                        |
| `web/assets/core.js`            | Shared helpers, state store `S`, `localStorage` cache, `api()` wrapper, audit normalization/metrics, offline sync queue, toasts, context menus, modal system, scroll-reveal system. |
| `web/assets/views-auth.js`      | Login/quick-access screen and `/setup` server-address screen.                                                                                                                       |
| `web/assets/views-dashboard.js` | Dashboard tabs (POS/People/Bashi/History), KPI computation, item editor, snapshot/history modals, archive, import/export.                                                           |
| `web/assets/views-ledger.js`    | Entity ledger detail page: transactions, running totals, add/edit/delete/clear, filter, FAB.                                                                                        |
| `web/assets/views-admin.js`     | Management-only console: overview, users, snapshots, import/export, backups, config, activity.                                                                                      |
| `web/assets/styles.css`         | Complete theme, layout, motion, responsive rules, and the v2.7 modal/reveal layer appended near the end.                                                                            |
| `data/`                         | Live JSON database (gitignored).                                                                                                                                                    |
| `backups/`                      | Manual backups (gitignored).                                                                                                                                                        |
| `docs/`                         | This documentation set.                                                                                                                                                             |

## 3. Backend

### 3.1 Startup and request path

`api.blood` defines `layer FinanceProApp: http.App`:

- `store_new()` calls `load_state()` once and wraps `AppState` in
  `std.sync.Shared<Mutex<AppState>>`.
- `routes()` registers API route IDs `0–39`, static/SPA route IDs `100–110`, and
  fallback handlers for unknown `/api/*` paths.
- `handle()` handles `OPTIONS` (204 + CORS headers), static files/index for
  non-API routes, and sends every API call through the mutex:

```text
HTTP request
  └─ route_id
      ├─ >= 100: serve_asset / serve_index (index.html fallback for SPA routes)
      └─ API: handle_api(state, route_id, params, token, body)
               └─ response wrapped by json_response()
```

Every API response is JSON (except auth 401, which is an empty `401` body).
Errors use HTTP 200 with `{success:false, data:null, error, message}` for normal
application failures, `422` for missing required fields, and `404` JSON for unknown
`/api/*` routes.

### 3.2 Persistence and data safety

`AppState` is the whole database:

- `users`, `audit`, `entities`, `transactions`, `snapshots`, `history`, `backups`,
  `activity`, `config`, and `next_id`.

State handling (`model.blood`):

- `load_state()` reads `data/state.json`. If the JSON cannot be decoded, it copies
  the raw file to `data/state.corrupt.json` before falling back to seed data; it
  never silently overwrites unreadable data.
- `save_state()` writes the current state atomically. Before writing, it validates
  the previous file and stores it as `data/state.prev.json` for rollback.
- Paths are relative to the process working directory, so the server **must** run
  with CWD = project root.
- All API mutations execute inside one mutex, so writes are serialized at the
  application level.
- State is loaded at startup; there is no multi-process database server.

### 3.3 Authentication and roles

- **Passwords:** hashed with SHA-256 over a fixed application/username/password
  string (`sha256:<hex>`), verified by re-hashing.
- **Quick access:** lookup by 6+ character access code.
- **Tokens:** JWT-shaped tokens signed with HMAC-SHA256 using a hard-coded demo
  secret. Claims include `sub`, `username`, `role`, issuer `gmc-financepro`,
  audience `gmc-app`, `iat`, and `exp` (7 days). `verify_token()` checks signature,
  issuer/audience, expiry, and that the user still exists and is active.
- **Transport:** token accepted as `Authorization: Bearer <token>` or
  `X-Access-Token`.
- **Roles:**
  - `admin`: management console only. Any personal workspace endpoint returns
    "Admin accounts manage users and do not have a personal workspace".
  - `user`: dashboard, ledger, snapshots, history, backups.
- The frontend stores the token in `localStorage.authToken` and attaches both auth
  headers on every request.

### 3.4 Financial model

Each user has one `AuditData` row. The three modules are stored as JSON-encoded item
arrays (`mainshop`, `people`, `bashi`), and each item has `id`, `name`, `amount`,
`previous_amount`, `starting_balance`, `note`, and `pinned`.

```text
liquidity      = sum(mainshop.amount) + sum(bashi.amount) - sum(people.amount)
current_total  = liquidity
previous_total = sum(previous_amount, same +/- signs)   unless previous_override
starting_total = sum(starting_balance, same +/- signs)   unless starting_override
daily_profit   = current_total - previous_total
growth_%       = (current_total - starting_total) / |starting_total| * 100
```

Both backend (`recalc_audit`) and frontend (`recalcAudit` / `computeMetrics`) use
this formula. Overrides are persisted as `previous_override` / `starting_override`
flags; the Starting Balance override requires password confirmation through
`POST /api/auth/verify-password/`.

### 3.5 Ledger reconciliation

Ledger tables are first-class server records:

- `LedgerEntity` stores one total/tx count per user + module + entity key.
- `LedgerTx` stores `id`, user, module, entity key, date, description, amount,
  `running_total`, and timestamp.
- Running totals are computed in **entry order** (`id` ascending), while the UI
  displays rows newest-first.

Two-way reconciliation keeps dashboard cards and ledger totals aligned:

1. **Ledger → dashboard:** adding, editing, deleting, clearing, or recalculating
   transactions updates running totals and writes the ledger sum back into the
   matching dashboard item's `amount` (`sync_audit_from_ledger`).
2. **Dashboard → ledger:** saving dashboard data compares old and new item amounts.
   For a newly added item or a changed amount, `reconcile_module_ledgers` appends an
   `"Opening balance"` or `"Balance adjustment"` transaction for the difference,
   then recalculates the ledger. Existing transactions are preserved.

### 3.6 Snapshots, history, backups, activity, config

- **Snapshots:** store a JSON copy of dashboard data + total + note; trimmed to the
  50 newest per user. Restore applies the snapshot's audit data back to the user.
- **History:** stores dashboard data, ledger summary JSON, grand total, and daily
  profit. Saving can be queued offline on the client; restore applies the audit
  data and logs activity.
- **Backups:** manual server-side copies associated with a user; admin can list,
  create, and delete them.
- **Activity:** append-only audit trail (`login`, `access_login`, `data_save`,
  `ledger_add/edit/delete/clear`, snapshot/history actions, user management,
  password events, config updates, backups).
- **Config:** key/label/formula rows served to authenticated clients via
  `/api/config/` and editable by admins.
- **Activity logging:** mutations call `log_activity` before `save_state`.

## 4. Frontend

### 4.1 Modules and responsibilities

- **`app.js`:** boots after `loadSessionFromStorage()`, applies theme, binds global
  events, redirects `/` by role, and renders the current route.
- **`core.js`:** owns `S` (in-memory app state), `api()`, offline detection,
  localStorage keys, normalization/metrics, toast/context menus, the modal system,
  and the scroll-reveal system.
- **`views-auth.js`:** login/quick-access and `/setup`; on success emits the
  `authed` bus event and saves the session.
- **`views-dashboard.js`:** renders dashboard tabs, KPIs, hero distribution, item
  cards, archive rows, save/inspect/restore modals, and import/export.
- **`views-ledger.js`:** renders one entity's ledger, loads/caches transactions per
  entity, filters rows, and handles transaction mutations.
- **`views-admin.js`:** loads admin-tab data on demand, supports local search and
  actions, and renders the snapshot modal in view-only mode where appropriate.

### 4.2 Routing

`parseRoute()` reads `location.pathname` and query parameters:

| Route                                                                    | Screen                                                                                         |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `/`                                                                      | Login when signed out; redirects to dashboard/admin when signed in.                            |
| `/setup`                                                                 | Server URL configuration.                                                                      |
| `/dashboard?tab=mainshop\|people\|bashi\|history`                        | User workspace (default `mainshop`; legacy aliases `inventory`→`mainshop`, `capital`→`bashi`). |
| `/admin?tab=overview\|users\|snapshots\|data\|backups\|config\|activity` | Admin console.                                                                                 |
| `/:module/:entityKey`                                                    | Entity ledger detail (`mainshop`, `people`, `bashi`).                                          |

`renderRoute()` guards admin users away from dashboard/ledger routes, cancels the
previous view cleanup, releases stale scroll-reveal observers, paints shared shell
chrome, and mounts the active view. Navigation uses `history.pushState` /
`popstate`; tab changes update query parameters via `replaceState` or navigation.

### 4.3 Shared shell and status

`ensureShell()` builds the persistent shell:

- header (brand, account menu, theme toggle, Save snapshot, settings, sign out),
- online/offline status bar with clock,
- offline bar with Retry,
- `<main id="view">`,
- floating tabbar (`POS`, `PEOPLE`, `BASHI`, `HISTORY`; hidden for admins).

`paintChrome()` repaints header/status/tabbar/offline state. The header changes
between `GMC ADMIN` and `GMC PRO` based on role.

### 4.4 Client state and caching

`S` holds token, user, server URL, audit, entities, snapshots, history, pending
history queue, online flag, last sync, loaded flags, theme, and entitiesLoaded.

`localStorage` keys:

- `authToken`, `cached_user`, `serverUrl`, `darkMode`,
- `cached_audit`, `cached_entities`, `cached_snapshots`, `cached_history`,
  `last_sync`,
- `pending_history_sync`, `pinned_items`, `cached_config`,
- per-entity ledger caches `cached_ledger_<module>_<entityKey>`.

`sessionStorage` stores per-tab dashboard scroll positions
(`scroll:dashboard:<tab>`). Admin accounts clear workspace cache on login/session
load.

`bootstrapData()` loads audit, snapshots, history, and entities in parallel via
`Promise.all`; failures fall back to cached data with offline notifications.
`ensureFreshData()` runs once per session after route paint to pick up server changes
and trigger a soft refresh if the data stamp changed. `softRefresh()` avoids
interrupting typing or open modals, preserving scroll where appropriate.

### 4.5 Offline awareness

- `api()` wraps fetch with a 15-second timeout, `cache: "no-store"`, auth headers,
  JSON envelope parsing, network-error classification, and `401` session expiry.
- Network failures mark the app offline; cached dashboard, snapshots, history, and
  ledger data remain visible.
- Saving history while offline queues the entry in `pending_history_sync`; on
  reconnect/manual sync, entries are POSTed to `/api/history/save/` and paired with
  `/api/snapshot/save/` so the archive is populated on other devices.
- A 20-second interval retries while offline and visible; the Retry button calls the
  same path.

### 4.6 Modal system

`openModal({title, body, footer, size, ...})` creates a backdrop in `#modal-root`:

- Maintains a `modalStack` so stacked dialogs close from the top.
- The first open modal locks document scrolling using fixed-body positioning and
  restores the original scroll position on the last close (details in
  [HOW-IT-WORKS.md](HOW-IT-WORKS.md)).
- Escape closes the top dismissible modal; clicking a `[data-close]` control or the
  backdrop closes it; backdrop touchmove is prevented so the page does not scroll
  behind the dialog.
- Initial focus is applied only if the user has not already focused something inside
  the modal; previous focus is restored on close.
- Emits `modal-closed`, which lets the app run a deferred soft refresh.

### 4.7 Motion, responsive UI, and scroll reveal

- **v2.4/v2.5 motion:** ambient stars/aurora/beam/glow animations use compositor-
  only opacity/transform loops. Mobile/coarse-pointer profiles disable per-frame
  `backdrop-filter` re-blurring, large beam/particle layers, and some ambient
  animations while retaining hero/card/FAB/auth motion. `prefers-reduced-motion`
  shortens transitions and disables reveal hiding.
- **Admin mobile layout:** tabs scroll horizontally in one row; stat cards use two
  columns; users table becomes stacked labelled cards; forms stack full width.
- **v2.7 scroll reveal:** markup opts in with `data-reveal`. Only elements below the
  fold are hidden by JS (`html.fp-reveal-ready .fp-reveal`), then revealed as they
  intersect the viewport. Reduced-motion, missing `IntersectionObserver`, and setup
  errors fail open. Full mechanics are documented in
  [HOW-IT-WORKS.md](HOW-IT-WORKS.md).

## 5. Design constraints and known limitations

- The state store is a single JSON file, not a concurrent database. The server is a
  single process with an in-memory mutex; do not run multiple writers against the
  same `data/` directory.
- Port `8000`, relative paths `web/` and `data/`, and CWD = project root are
  hard-coded assumptions.
- The token secret and demo credentials are development/demo values; this is not a
  hardened multi-tenant production auth system.
- Public tunnel URLs are ephemeral quick-tunnel hostnames.
- Regression scripts live in the local temporary test harness, not in the git repo;
  see [DEVELOPMENT.md](DEVELOPMENT.md) and [STATE.md](STATE.md).
