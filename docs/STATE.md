# Current State — 2027-01-01

Dated snapshot of verified working state. Evidence comes from runs performed on this
device; update this file when behavior changes rather than appending duplicates.

## Release

- **Version:** Volt Ledger **v2.7**
- **Commit:** `38210d0` — `v2.7: fix snapshot modal layout, lock scroll, add scroll reveal`
- **Branch:** `main`, pushed to `https://github.com/smithviz/financepro-blood`
- **Working tree:** clean (excluding gitignored `data/` and `backups/`)

## Live deployment

| Item              | Verified value                                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Server            | running from `~/projects/financepro-blood` (CWD = project root), port `8000`                                                                     |
| Local URL         | `http://127.0.0.1:8000/` → HTTP `200`                                                                                                            |
| Public URL        | `https://via-posing-acquire-roughly.trycloudflare.com/` → HTTP `200`                                                                             |
| Public assets     | `index.html`, `core.js`, `styles.css`, `app.js`, `views-dashboard.js`, `views-admin.js`, `views-ledger.js` byte-identical to local (`cmp` match) |
| Live database     | `data/state.json`                                                                                                                                |
| Canonical baseline SHA-256 | `06aee9cf0eb7b46e5d6ab9594c4832426e6752ef22004ace4918b5095171a023` (6,668 bytes; restored during v2.7) |
| Live SHA-256 (at docs update) | `2b123adb01b31e7f17e59d502dd5edb09ca92e6f152f9345e0d98a669e3f102b` (6,818 bytes) |
| Live content | users `admin`, `PedroPOS`; 3 entities; 4 transactions; 2 snapshots; 17 activity rows; 0 history. The only delta from the canonical baseline is one `admin` password sign-in recorded at `2027-01-01T21:46:24Z` (plus `admin.last_login` and `next_id`); no workspace/ledger data changed. |
| Rolling copy | `data/state.prev.json` holds the canonical baseline (6,668 bytes, `06aee9cf…`) |
| Canonical backups | `~/backups/financepro/state-20270101-210807.json`, `state-pre-v26-20270101-211405.json` |

Note: the seed accounts (`admin`/`amina`/`staff`) and 8-entity demo workspace are
created only in a fresh test copy. The live database contains `admin` + `PedroPOS`
and the 3 entities above; do not run mutating tests against it.

## Test results (clean-seed test copy)

All suites reset the test copy to fresh seed before running and passed with zero
console/page errors:

| Suite                       | Result                    | Covers                                                                                                                                      |
| --------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `api-full.py`               | **136 passed / 0 failed** | Full API surface, roles, validation, ledger/snapshot/history/admin/backup/config/activity.                                                  |
| `ui-verify.cjs`             | **72 / 0**                | Login/setup/quick access, admin management-only flows, dashboard overrides, archive, ledger, routes.                                        |
| `ledger-balance-ui.cjs`     | **17 / 0**                | Dashboard↔ledger reconciliation, adjustment/opening transactions, newest-first display with insertion-order running totals.                 |
| `mobile-check.cjs`          | **28 / 0**                | 390×844 mobile overflow/layout across auth, admin, dashboard, history, ledger, add modal.                                                   |
| `v26-admin-mobile.cjs`      | **11 / 0**                | Admin mobile tabs/forms, live search focus retention, ledger filter focus/caret.                                                            |
| `v26-focus-during-load.cjs` | **6 / 0**                 | Focus retention through async repaint, modal initial focus/select.                                                                          |
| `v27-verify.cjs` (temporary) | **22 / 0** | Snapshot/history modal responsive stats, scroll lock/fix/restore, dashboard/admin/ledger scroll reveal, reduced motion, no overflow/errors. Removed during post-run cleanup; evidence recorded here and in README. |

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
- Quick-tunnel URLs are ephemeral; restarting `cloudflared` changes the public URL.
- Regression scripts are maintained in the local temporary test harness
  (`/data/data/com.termux/files/usr/tmp/opencode/`), not committed in the repo.
- Following the documented skip behavior of `IntersectionObserver`, a single
  jump straight to the bottom of a page leaves skipped middle rows hidden until the
  user scrolls past them; incremental scroll reveals all.

## Recent changes

- **v2.7 (`38210d0`):** snapshot/history modal `.snap-kpi-grid` responsive fix,
  modal fixed-body scroll lock + scroll/layout restoration, progressive scroll-reveal
  system across dashboard/admin/ledger, admin panel reveal coverage, above-viewport
  fail-open handling, README v2.7 notes and documentation set.
- **v2.6 (`b37d82c`):** corrupted-state preservation + rolling `state.prev.json`,
  focus/caret retention during async updates and modal focus, admin mobile layout,
  newest-first ledger display with entry-order running totals.
- **v2.5 (`8a4d442`):** compositor-only mobile motion profile, removal of heavy blur
  and backdrop animation layers.
