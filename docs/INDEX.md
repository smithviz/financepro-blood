# GMC FinancePro — Documentation

This directory explains how the Blood rewrite works, how to build and verify it, and
what is currently known to be live and tested.

| Document                           | Read this when you want to…                                                                                                                                 |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [../README.md](../README.md)       | Get the project overview, feature tour, API surface, and verification history.                                                                              |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Understand the backend, data model, persistence, API dispatcher, auth, ledger reconciliation, frontend modules, routing, caching, and modal/reveal systems. |
| [HOW-IT-WORKS.md](HOW-IT-WORKS.md) | Follow the app end-to-end in plain language and see a detailed walkthrough of the v2.7 snapshot modal, scroll lock, and scroll-reveal mechanics.            |
| [DEVELOPMENT.md](DEVELOPMENT.md)   | Build, run, restart, back up data, test safely on a copy, or change the UI without breaking live data.                                                      |
| [STATE.md](STATE.md)               | Check the dated, verified state of the deployment, tests, and known limitations.                                                                            |

## Quick orientation

- **Language:** Blood (`api.blood`, `model.blood`; entry `financepro.main`).
- **Frontend:** vanilla ES modules in `web/assets/` served live from disk. There is no
  build step for the UI.
- **Persistence:** one JSON database at `data/state.json` (plus rolling
  `data/state.prev.json` and corrupt-file preservation in `data/state.corrupt.json`).
- **Serving:** one process on port `8000` serves both the JSON API under `/api/` and
  the SPA routes/assets.
- **Live data rule:** never delete `data/`. Mutating tests must run against a copied
  test directory, not the live project root.
- **Production:** Ubuntu VPS at `/opt/financepro` (`financepro.service`) behind nginx:
  **https://financepro.20.217.26.145.sslip.io**; offsite backup of `data/state.json`
  to private repo `smithviz/financepro-blood-backup` every 15 minutes. See
  [../deploy/vps/README.md](../deploy/vps/README.md).
- **Interface version:** Volt Ledger v2.7 (commit `38210d0`, 2027-01-01).
