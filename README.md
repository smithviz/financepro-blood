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

Current public URL: **https://via-posing-acquire-roughly.trycloudflare.com**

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
  (date, description, amount), delete-all, and CSV/JSON export; transactions stay
  in entry order (`id` ascending, first entered first) and running totals follow
  that order. Ledger totals and dashboard item amounts stay reconciled in both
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
  all-snapshots view is view-only.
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
    is fully supported.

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
  insertion-order ledger listing, audit/ledger reconciliation in both directions
  (transaction add/edit/delete/delete-all and item amount edits), opening and
  balance-adjustment transactions, and the aligned seed (8 entities, 13
  transactions).
- Obscura browser regression on the Volt shell (`ui-verify.cjs`) passed **72/72**:
  login/setup/quick-access flows, admin management-only menu + account modal,
  admin route guards, all 7 admin tabs, user/snapshot/data/backup rules, Starting
  Balance password gate (wrong password denied, right password unlocks, second
  double-click applies override), Previous Total override, persistence across
  reload, Daily Profit recalculation, hero legend mapping + distribution segment
  order, all dashboard tabs, archive row save/actions, ledger navigation +
  insertion-order rows + add-transaction modal syncing the dashboard card/total,
  `/setup` route, zero console/page errors.
- Ledger balance round-trip browser check (`ledger-balance-ui.cjs`) passed
  **17/17**: ledger item edit appends a Balance adjustment transaction and syncs
  the dashboard card/total, transaction edit recalculates running totals and the
  dashboard, transaction delete removes the adjustment and restores the audit
  amount, dashboard item edit propagates to the ledger, insertion order stays
  `id` ascending, zero console/page errors.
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
  modal, simplified item modal, setup, and admin overview/users/data/backups; the
  ambient particle layer uses explicit radial dots to avoid Obscura tiling/mask
  artifacts. Icon+label button widths (archive actions, ledger FAB) have explicit
  minimums because Obscura under-measures intrinsic text widths.
