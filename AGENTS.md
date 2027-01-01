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
