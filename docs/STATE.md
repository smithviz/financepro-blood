# Current State — 2027-01-01

Dated snapshot of verified working state. Evidence comes from runs performed on this
device; update this file when behavior changes rather than appending duplicates.

## Release

- **Version:** Volt Ledger **v2.7**
- **Code commit:** `38210d0` — `v2.7: fix snapshot modal layout, lock scroll, add scroll reveal`
- **Branch:** `main`, pushed to `https://github.com/smithviz/financepro-blood`
- **Working tree:** clean (excluding gitignored `data/` and `backups/`)

## Live deployment

| Item                       | Verified value                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server                     | Ubuntu 24.04.5 LTS x86_64 VPS `azureuser@20.217.26.145`; app at `/opt/financepro`, systemd `financepro.service` (user `financepro`, ~3.0 MB RSS, `MemoryMax=256M`), port 8000 restricted to localhost; existing `gmc-app`, `gmc-monitor`, `nginx` and `gmc-backup.timer` left running and healthy                                                                                                                                                                   |
| Public URL                 | `https://financepro.20.217.26.145.sslip.io/` → HTTP `200` (Let's Encrypt ECDSA cert valid to 2027-04-01; HTTP 80 → 301 HTTPS); nginx site `financepro` proxies to `127.0.0.1:8000`                                                                                                                                                                                                                                                                                  |
| App API check              | unauthenticated `/api/data/load/` → HTTP `401` (expected auth rejection)                                                                                                                                                                                                                                                                                                                                                                                            |
| Public assets              | `web/assets/app.js` SHA-256 `ed9be30f…b568` matches local file; page title `GMC FinancePro`                                                                                                                                                                                                                                                                                                                                                                         |
| Live database              | VPS `/opt/financepro/data/state.json` (SHA-256 `2b123adb01b31e7f17e59d502dd5edb09ca92e6f152f9345e0d98a669e3f102b`, 6,818 bytes) — byte-identical to the Termux snapshot at cutover                                                                                                                                                                                                                                                                                  |
| Canonical baseline SHA-256 | `06aee9cf0eb7b46e5d6ab9594c4832426e6752ef22004ace4918b5095171a023` (6,668 bytes)                                                                                                                                                                                                                                                                                                                                                                                    |
| Live content               | users `admin`, `PedroPOS`; 3 entities; 4 transactions; 2 snapshots; 17 activity rows; 0 history. The only delta from the canonical baseline is one `admin` password sign-in recorded at `2027-01-01T21:46:24Z` (plus `admin.last_login` and `next_id`); no workspace/ledger data changed.                                                                                                                                                                           |
| Rolling copy               | `/opt/financepro/data/state.prev.json` holds the canonical baseline (6,668 bytes, `06aee9cf…`)                                                                                                                                                                                                                                                                                                                                                                      |
| Offsite backup             | private repo `smithviz/financepro-blood-backup`; initial commit `49fd375` contains `state.json` with the live SHA-256; `financepro-backup.service` ran with `Result=success`; `financepro-backup.timer` enabled (every 15 min, commits/pushes only when state changes); first automatic run at `2027-01-01T23:00:01Z` succeeded; isolated systemd-sandboxed test committed and pushed a temporary branch (verified, then deleted), leaving `main` at the live state |
| Old Termux server          | phone `financepro` PID 5570 and `cloudflared` PID 12229 stopped after cutover; old `trycloudflare.com` URL returns HTTP 530; Termux `data/state.json` left untouched                                                                                                                                                                                                                                                                                                |
| Canonical backups          | Termux `~/backups/financepro/state-pre-vps-20270101-235209.json`, `state-pre-cutover-20270101-235708.json`; VPS `/var/backups/financepro/` and restore steps in `deploy/vps/README.md`                                                                                                                                                                                                                                                                              |

Note: the seed accounts (`admin`/`amina`/`staff`) and 8-entity demo workspace are
created only in a fresh test copy. The live database contains `admin` + `PedroPOS`
and the 3 entities above; do not run mutating tests against it.

## Test results (clean-seed test copy)

All suites reset the test copy to fresh seed before running and passed with zero
console/page errors:

| Suite                        | Result                    | Covers                                                                                                                                                                                                             |
| ---------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `api-full.py`                | **136 passed / 0 failed** | Full API surface, roles, validation, ledger/snapshot/history/admin/backup/config/activity.                                                                                                                         |
| `ui-verify.cjs`              | **72 / 0**                | Login/setup/quick access, admin management-only flows, dashboard overrides, archive, ledger, routes.                                                                                                               |
| `ledger-balance-ui.cjs`      | **17 / 0**                | Dashboard↔ledger reconciliation, adjustment/opening transactions, newest-first display with insertion-order running totals.                                                                                        |
| `mobile-check.cjs`           | **28 / 0**                | 390×844 mobile overflow/layout across auth, admin, dashboard, history, ledger, add modal.                                                                                                                          |
| `v26-admin-mobile.cjs`       | **11 / 0**                | Admin mobile tabs/forms, live search focus retention, ledger filter focus/caret.                                                                                                                                   |
| `v26-focus-during-load.cjs`  | **6 / 0**                 | Focus retention through async repaint, modal initial focus/select.                                                                                                                                                 |
| `v27-verify.cjs` (temporary) | **22 / 0**                | Snapshot/history modal responsive stats, scroll lock/fix/restore, dashboard/admin/ledger scroll reveal, reduced motion, no overflow/errors. Removed during post-run cleanup; evidence recorded here and in README. |

Additional verification:

- Modal stats checked at 320, 360, 390, 412, 620 (single-column stacked rows) and
  1280 (three columns) widths; values fit inside cards; no horizontal overflow.
- Reduced-motion probe: `prefers-reduced-motion: reduce` gives `matches: true`,
  reveal-ready `false`, `hidden: 0`.
- Progressive scroll on admin activity reveals all rows (skipped rows above viewport
  remain pending until scrolled through, by design).
- Live DB hash, user list, entity/transaction/snapshot/activity counts re-checked
  unchanged after restart and after local/public GET checks.

## Known limitations / caveats

- Single-process JSON store; state is loaded at startup and protected by one
  in-memory mutex. Do not run multiple writers against one `data/` directory.
- Port `8000` and relative `web/` + `data/` paths are hard-coded; server must run
  with CWD = project root.
- Hard-coded demo token secret and demo credentials are not production-grade auth;
  rotate/parameterize before exposing real financial data publicly beyond the demo.
- Production depends on one VPS; if it is lost, data is recoverable from the private
  GitHub backup repo (`smithviz/financepro-blood-backup`) up to the last 15-minute
  timer run. Restore steps are in `deploy/vps/README.md`; keep that repo private
  because `state.json` contains password hashes.
- The old Termux/phone `cloudflared` quick tunnel is retired and is no longer a live
  URL. Quick-tunnel hostnames are ephemeral when used for local development.
- Regression scripts are maintained in the local temporary test harness
  (`/data/data/com.termux/files/usr/tmp/opencode/`), not committed in the repo.
- Following the documented skip behavior of `IntersectionObserver`, a single
  jump straight to the bottom of a page leaves skipped middle rows hidden until the
  user scrolls past them; incremental scroll reveals all.

## Recent changes

- **Production VPS deployment (2027-01-01):** added `deploy/vps/` (systemd units,
  nginx vhost, backup script/runbook); built release binary with Blood v0.0.28 on
  the VPS; exposed `https://financepro.20.217.26.145.sslip.io` via nginx + Let's
  Encrypt; migrated the live `state.json` (SHA-256 `2b123adb…`); enabled 15-minute
  automatic backup to private GitHub repo `smithviz/financepro-blood-backup`;
  stopped the old Termux server and `cloudflared` quick tunnel; existing GMC VPS
  services left untouched and verified healthy.
- **v2.7 (`38210d0`):** snapshot/history modal `.snap-kpi-grid` responsive fix,
  modal fixed-body scroll lock + scroll/layout restoration, progressive scroll-reveal
  system across dashboard/admin/ledger, admin panel reveal coverage, above-viewport
  fail-open handling, README v2.7 notes and documentation set.
- **v2.6 (`b37d82c`):** corrupted-state preservation + rolling `state.prev.json`,
  focus/caret retention during async updates and modal focus, admin mobile layout,
  newest-first ledger display with entry-order running totals.
- **v2.5 (`8a4d442`):** compositor-only mobile motion profile, removal of heavy blur
  and backdrop animation layers.
