This is a Blood package (`package.blood` + `.blood` files).
Run `blood guide` for syntax/laws, `blood guide std` for typed stdlib signatures, and `blood guide list` for all topics.
Run `blood check` and `blood test` after edits (both auto-sync disk).

## Documentation index

Read these before changing behaviour; the README keeps the feature tour/API/verification history, while `docs/` separates architecture, walkthroughs, development operations and dated state.

- `README.md` — overview, feature tour, API surface, verification notes
- `docs/INDEX.md` — documentation map and quick orientation
- `docs/ARCHITECTURE.md` — backend/data model/API/frontend modules/modal/reveal architecture
- `docs/HOW-IT-WORKS.md` — plain-language walkthrough and v2.7 modal/scroll-reveal explainer
- `docs/DEVELOPMENT.md` — build/run/data safety/test-copy workflow/conventions/deploy checklist
- `docs/STATE.md` — dated verified state, test evidence and known limitations

Live data rule: never delete `data/`; run mutating tests only against a copied test directory and restore the canonical live database before starting the live server from the project root.

Production runs on the Ubuntu VPS (`azureuser@20.217.26.145`) at https://financepro.20.217.26.145.sslip.io via `deploy/vps/` (systemd `financepro.service`, nginx, Let's Encrypt) alongside the existing `gmc-app` service — do not touch `gmc-app`, `gmc-monitor`, or their nginx site/backups. The live DB is `/opt/financepro/data/state.json` and is backed up automatically to the private repo `smithviz/financepro-blood-backup` by `financepro-backup.timer` every 15 minutes. Deployment and restore steps: `deploy/vps/README.md`.
