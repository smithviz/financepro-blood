# GMC FinancePro — Volt Ledger (Blood rewrite)

A ground-up rewrite of GMC FinancePro in the [Blood](https://bloodlang.dev) programming
language. One Blood binary serves both the JSON API and a no-build single-page app
with its own original **Volt Ledger** UI — warm obsidian dark theme, acid-lime
accents, sky and tangerine highlights, and a warm-paper light theme.

- **Backend:** `api.blood` + `model.blood` (Blood v0.0.28, `http` package)
- **Persistence:** JSON state file at `data/state.json` (auto-seeded on first run)
- **Frontend:** vanilla ES modules in `web/assets/` (`styles.css`, `core.js`,
  `views-auth.js`, `views-dashboard.js`, `views-ledger.js`, `views-admin.js`, `app.js`),
  served live from disk — no bundler or build step
- **Hosting:** Ubuntu VPS (`systemd` + `nginx` + Let's Encrypt) → **https://financepro.20.217.26.145.sslip.io**; automatic offsite backups of `data/state.json` to a private GitHub repo every 15 minutes

## Documentation

- [docs/INDEX.md](docs/INDEX.md) — documentation map and quick orientation.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — backend, data model, API, frontend modules, caching, modal and reveal systems.
- [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md) — plain-language walkthrough plus a detailed v2.7 modal/scroll-reveal explainer.
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) — build, run, data safety, test-copy workflow, conventions, deployment checklist.
- [docs/STATE.md](docs/STATE.md) — dated verified deployment state, test results, and known limitations.
- [deploy/vps/README.md](deploy/vps/README.md) — production VPS layout, build/deploy commands, backup and restore runbook.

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

### Data safety (updates + restarts)

**Never delete `data/` to update, rebuild or restart the app.** `data/state.json` is
the live database and is preserved across binary rebuilds and restarts. The server
also keeps a rolling last-known-good copy at `data/state.prev.json` (written before
every save) and preserves an unreadable file as `data/state.corrupt.json` instead of
overwriting it with seed data.

Back up before touching the server or deploying an update:

```bash
mkdir -p backups
cp -p data/state.json "backups/state-$(date +%Y%m%d-%H%M%S).json"
```

To recover, stop the server and copy the chosen backup back to `data/state.json`
(or copy `data/state.prev.json` over it), then start the server again.

To intentionally reset to clean seed data, stop the server, back up first, then
move the state file aside (never `rm -rf data`):

```bash
mkdir -p backups
cp -p data/state.json "backups/state-before-reset-$(date +%Y%m%d-%H%M%S).json"
mv data/state.json "backups/state-reset-$(date +%Y%m%d-%H%M%S).json"
```

## Production deployment (VPS)

**Live URL: https://financepro.20.217.26.145.sslip.io**

The app runs 24/7 on the Ubuntu VPS (`azureuser@20.217.26.145`) as systemd service
`financepro.service` (user `financepro`, app root `/opt/financepro`, port `8000`
restricted to localhost). nginx terminates HTTPS with a Let's Encrypt certificate
for `financepro.20.217.26.145.sslip.io` and proxies to `127.0.0.1:8000`. The
existing `gmc-app`/`gmc-monitor` services and nginx site are separate and untouched.

Offsite backups run every 15 minutes via `financepro-backup.timer`; when
`/opt/financepro/data/state.json` changes, the backup script commits and pushes it
to the private GitHub repository
[smithviz/financepro-blood-backup](https://github.com/smithviz/financepro-blood-backup).
Git history preserves every backed-up version.

Deployment files and the build/restore runbook are in
[deploy/vps/README.md](deploy/vps/README.md).

### Local quick tunnel (development only)

The old Termux/phone server and `cloudflared` quick tunnel were retired when the
VPS deployment went live. For local development only:

```bash
setsid nohup cloudflared tunnel --url http://127.0.0.1:8000 --no-autoupdate \
  > /data/data/com.termux/files/usr/tmp/cloudflared.log 2>&1 &
grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' /data/data/com.termux/files/usr/tmp/cloudflared.log | head -1
```

Quick-tunnel hostnames are ephemeral and are not the production URL.

GitHub repository: **https://github.com/smithviz/financepro-blood**

## Demo accounts

| Role  | Username | Password   | Access code |
| ----- | -------- | ---------- | ----------- |
| Admin | `admin`  | `admin123` | `100001`    |
| User  | `amina`  | `amina123` | `482913`    |
| User  | `staff`  | `staff123` | `775210`    |

Admin accounts are management-only: `admin` lands on `/admin`, has no personal
dashboard, ledger, snapshots, history or backups, and personal workspace API
endpoints reject admin accounts with "Admin accounts manage users and do not have
a personal workspace". The seeded demo workspace (items, ledger entries, snapshot,
history) belongs to the normal users (`amina` and `staff`).

## Feature tour

- **Auth:** centered glass login card with **LOGIN** (username + password) and
  **QUICK ACCESS** (6-digit access code) tabs, show/hide toggles, 7-day tokens,
  `/setup` server address with live connection test, change-password dialog,
  sign-out and light/dark toggle.
- **Dashboard:** one compact Volt shell covering the live workflow:
  sticky header (brand, save, theme, settings, sign-out), online status bar, an
  obsidian hero **TOTAL** card with a three-account distribution bar, percentage
  legend and active item count, four KPI cards (**Starting**, **Previous total**,
  **Monthly profit**, **Daily profits**), **POS / People / Bashi** section tabs
  synced to `?tab=` with per-tab scroll restore, clean entity cards that show
  name + amount (swipe right, tap or Enter opens the ledger; menu holds pin/edit/
  delete; context menu on long-press), a minimal **Add / Edit Item** modal that
  asks only for **Item name** and **Amount**, and a floating pill bottom tabbar
  (`POS · PEOPLE · BASHI · HISTORY`). Pinned items sort first.
  **Starting balance / Previous total overrides:** displayed with `Locked /
2x to Edit`; double-clicking Starting Balance asks for the account password via
  `POST /api/auth/verify-password/` to unlock it, then a second double-click prompts
  for the new value. Previous total double-click prompts directly. Overrides are
  persisted server-side with `previous_override` / `starting_override` flags and drive
  Daily Profit until new data is imported or restored.
- **Entity ledgers:** full-screen `/:module/:id` sub-view (header and tabbar hidden)
  with a Volt balance hero, balance card, filter box, transaction rows with edit/
  delete, a labeled lime **Add transaction** pill that opens the new-entry modal
  (date, description, amount), delete-all, and CSV/JSON export; transactions are
  stored in entry order (`id` ascending) and running totals follow that order,
  while the list is displayed newest first so a newly added transaction appears at
  the top. Ledger totals and dashboard item amounts stay reconciled in both
  directions: adding/editing/deleting/clearing transactions updates the dashboard
  item amount, and editing an item amount (or adding an item with a non-zero
  amount) appends an opening/adjustment ledger transaction for the difference.
- **Archive & history (`?tab=history`):** combined archive list of snapshots and
  history entries, save snapshot / save history modals, inspect/restore/delete via
  row menu, offline queue fallback for history saves, and server cache refresh.
- **Admin console (`/admin`):** header-only management console (no personal
  tabbar) with tabs for overview, users, snapshots, data import/export, backups,
  config and activity. User rows for admins are marked "management only" and have
  no data actions; data import/export and backup targets exclude admin accounts;
  all-snapshots view is view-only. On phones the admin tabs become one horizontally
  scrollable row (auto-centred on the active tab), stat cards form a two-column
  grid, the users table becomes stacked labelled cards, and config/backup forms
  stack full-width without horizontal page overflow.
- **Offline awareness:** status pill + offline bar with Retry, cached dashboard,
  snapshots, history and ledger pages in `localStorage`, pending history sync queue
  replayed on reconnect.
- **Motion & visual layer (Volt Ledger v2 + v2.4 alive layer + v2.5 smooth pass):**
  explicit radial star field and drifting glow blobs and a sweeping light beam on a
  warm-obsidian canvas, acid-lime primary controls, breathing hero glow and sheen,
  animated distribution bar with matching three-account legend (lime POS, sky
  Bashi, orange People), KPI tiles with pulsing accent glows, staggered
  card/legend/tab entrances with periodic card sheen sweeps, floating ledger glows
  and row accents, pulsing FAB halo and tabbar glow, count-up numbers, button
  ripples, hover lifts, animated modal/context-menu/toast transitions, floating
  glass tabbar, and a `prefers-reduced-motion` fallback. The **v2.4 always-on
  layer** adds an orbiting aurora backdrop, reverse sweeping light beam, twinkling
  - rising second star layer, rotating hero/ledger aura and moving bottom edge
    light, noise shimmer, flowing distribution segments, KPI accent-bar pulses, card
    corner aura + gentle float + avatar bob + chevron nudge, section-mark pulse,
    ledger panel top beam with latest-transaction accent pulse, header scan line,
    brand-orb bob, FAB bob, tab-icon bob, auth logo ring + top-bar flow, and
    light-theme/reduced-motion tuning. The **v2.5 smooth-motion pass** rewrites every
    looping pulse from `filter`/`box-shadow`/`text-shadow`/`background-position` to
    compositor-only opacity/transform, removes redundant blurs and blend modes from
    huge ambient/hero layers, and applies a phone/tablet profile (≤1024 px or coarse
    pointer) that disables per-frame `backdrop-filter` re-blurring, uses opaque glass
    fallbacks, hides the full-screen beam/particle layers, and keeps one lighter
    aurora layer plus the hero, card, FAB and auth motion. The warm-paper light theme
    is fully supported. The **v2.7 reveal/layout pass** fixes snapshot and history
    modal stat clipping with a responsive `.snap-kpi-grid` (three stat columns on
    desktop, stacked label/value rows on phones), locks background scrolling while a
    modal is open with fixed-body positioning and restores scroll/layout on close,
    and adds a progressive-enhancement scroll-reveal layer (`data-reveal` on
    dashboard KPIs/sections/cards/archive rows, admin panels/rows, and ledger rows):
    only below-fold elements start hidden and reveal through IntersectionObserver
    with compositor-only opacity plus independent translate/scale, focus brings
    reveal elements into view, and reduced-motion or missing IntersectionObserver
    leaves everything visible.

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
- API regression (`api-full.py`) passed **136/136** on a clean seed, including
  insertion-order ledger listing (API/running-total order; the UI displays newest
  first), audit/ledger reconciliation in both directions (transaction
  add/edit/delete/delete-all and item amount edits), opening and balance-adjustment
  transactions, and the aligned seed (8 entities, 13 transactions).
- Obscura browser regression on the Volt shell (`ui-verify.cjs`) passed **72/72**:
  login/setup/quick-access flows, admin management-only menu + account modal,
  admin route guards, all 7 admin tabs, user/snapshot/data/backup rules, Starting
  Balance password gate (wrong password denied, right password unlocks, second
  double-click applies override), Previous Total override, persistence across
  reload, Daily Profit recalculation, hero legend mapping + distribution segment
  order, all dashboard tabs, archive row save/actions, ledger navigation +
  newest-first rows + add-transaction modal syncing the dashboard card/total and
  appearing at the top with the recalculated running total, `/setup` route, zero
  console/page errors.
- Ledger balance round-trip browser check (`ledger-balance-ui.cjs`) passed
  **17/17**: ledger item edit appends a Balance adjustment transaction (shown at
  the top) and syncs the dashboard card/total, transaction edit recalculates
  running totals and the dashboard, transaction delete removes the adjustment and
  restores the audit amount, dashboard item edit propagates to the ledger,
  display order stays newest first (`id` descending) while running totals stay in
  insertion order (`id` ascending), zero console/page errors.
- v2.6 reliability/UI fixes:
  - **Live-data safety:** `load_state()` copies an unreadable state file to
    `data/state.corrupt.json` before reseeding instead of silently overwriting it;
    `save_state()` keeps the last valid state in `data/state.prev.json` before each
    atomic write. Verified on a test copy with a corrupted JSON file and with a
    save, and verified the live `data/state.json` kept the same SHA-256 and contents
    (admin + PedroPOS, 3 entities, 4 transactions, 2 snapshots) across rebuilding
    and restarting the binary.
  - **No focus/flicker while typing:** ledger filtering and all three admin
    searches now replace only their results container and rebind only new rows
    instead of repainting the page; input focus/caret survives async data repaints.
    Modals use explicit initial focus (removed scattered delayed focus stealing).
    Verified by `v26-focus-during-load.cjs` **6/0** and the admin-mobile test.
  - **Admin mobile layout:** `v26-admin-mobile.cjs` at 390×844 passed **11/0**
    (single-row auto-centred tab strip, 2-column stat grid, stacked config rows,
    users table as labelled cards, live search focus preservation on all three
    searches and the ledger filter, no horizontal page overflow on all 7 tabs).
  - **Newest-first ledger:** all browser suites above re-passed with API
    **136/0**, UI **72/0**, ledger **17/0**, mobile **28/0**, public **7/0**, and
    public tunnel assets byte-identical to local.
- v2.7 snapshot modal + scroll reveal:
  - **Snapshot/history modal layout:** `.snap-kpi-grid` stacks the three stat cards
    into label/value rows on phones and columns on desktop; verified on 320, 360,
    390, 412, 620 (single-column stacked) and 1280 (three columns) widths with all
    stat values fitting inside their cards and no horizontal overflow. While open,
    the modal locks html/body scroll and fixed-positions the body so the background
    stays visually still, then restores scroll position and layout on close.
  - **Scroll reveal:** `v27-verify.cjs` passed **22/0** (modal metrics/lock/restore
    on admin + user pages, progressive reveal on dashboard, admin activity and
    ledger, and reduced-motion leaving every element visible with reveal setup
    skipped, zero console/page errors). Clean-seed regressions re-passed with API
    **136/0**, UI **72/0**, ledger **17/0**, mobile **28/0**, admin-mobile **11/0**,
    and focus-during-load **6/0**. Live `data/state.json` remained canonical
    (SHA-256 `06aee9cf…`, `admin` + `PedroPOS`, 3 entities, 4 transactions,
    2 snapshots, 16 activity rows) across the restart.
- v2.4 motion probe confirmed live computed-style motion on the dashboard and
  ledger (hero glows, noise, card float, avatar/chevron bob, brand orb, tab icon,
  section mark, add icon, ambient beam, particles, ledger glow/noise/FAB) with
  zero console/page errors.
- v2.5 performance fix (mobile Chrome Android stutter): audited the stylesheet and
  replaced every looping paint-heavy animation with opacity/transform, removed
  blur/blend from large ambient and hero layers, and disabled `backdrop-filter`,
  beams, particles, noise, aura-spin and KPI glow animation under the ≤1024 px /
  coarse-pointer profile. Live Obscura probe at 390×844 and 1280×900 confirmed the
  lite profile activates on mobile (opaque header/tabbar/cards, no beam/particle
  layers), motion still runs on hero glow/sheen, card float, tab icon, brand orb,
  section mark, active dot and ledger glow, no horizontal overflow, and zero
  console/page errors. API **136/0**, UI **72/0**, ledger round-trip **17/0**,
  mobile **28/0**, public **7/0** after the pass; CSS is served through the public
  tunnel with `cache-control: no-store`.
- Mobile regression (`mobile-check.cjs`, 390×844) passed **28/28**: no horizontal
  overflow on login, admin tabs, dashboard tabs, history archive and ledger; tabbar
  and FAB visible; header/tabbar hidden on ledger; admin logout returns to login.
- Public tunnel check (`public-check.cjs`) passed **7/7** against
  `https://via-posing-acquire-roughly.trycloudflare.com` (admin + user flows,
  zero console errors).
- Screenshot review covered login (password + quick access, mobile), dashboard
  dark/light + mobile, history dark/light + mobile, ledger desktop/mobile + add
  modal, simplified item modal, setup, and all 7 admin tabs on mobile
  (overview/users/snapshots/data/backups/config/activity) plus desktop; the
  ambient particle layer uses explicit radial dots to avoid Obscura tiling/mask
  artifacts. Icon+label button widths (archive actions, ledger FAB) have explicit
  minimums because Obscura under-measures intrinsic text widths.
