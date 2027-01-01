# How It Works — Plain-Language Walkthrough

This is the "explain it to me" companion to
[ARCHITECTURE.md](ARCHITECTURE.md). It follows the app from opening the page to
saving data, then explains the v2.7 interface fixes in detail.

## 1. The 10,000-foot view

One Blood program does two jobs:

- It listens on port `8000` and answers `/api/...` requests.
- It also serves the HTML/CSS/JavaScript for the Volt Ledger UI directly from the
  `web/` folder.

The browser loads the SPA once. After that, every action (login, edit an item, save
a snapshot, add a ledger transaction) is a `fetch()` call to the API. The server
keeps the whole database in memory, mutates it under a lock, and writes the complete
state to `data/state.json` after every change.

```text
Browser SPA ──HTTPS/fetch──► Blood server ──mutex──► AppState ──► data/state.json
     ▲                                                               │
     └──────────── JSON response ────────────────────────────────────┘
```

## 2. Opening the app

1. `web/index.html` creates `#app`, `#modal-root`, and `#toast-root`, then loads
   `web/assets/app.js`.
2. `app.js` calls `loadSessionFromStorage()`: it restores the token, cached user,
   theme, server URL, and cached workspace data from `localStorage`.
3. `parseRoute()` decides which screen to show:
   - no token → login screen;
   - admin token → `/admin`;
   - normal user token → `/dashboard` or `/:module/:entityId`.
4. `renderRoute()` builds the shared shell (header, status bar, tabbar, main view),
   releases reveal observers from the previous view, and mounts the active view.
5. `ensureFreshData()` fetches `/api/data/load/`, `/api/snapshot/list/`,
   `/api/history/list/`, and `/api/ledger/entities/` in parallel. If the server is
   unreachable, the cached copy stays on screen and the app shows an offline bar.

## 3. Signing in

- **LOGIN** sends `POST /api/auth/login/` with username and password.
- **QUICK ACCESS** sends `POST /api/auth/access-code/` with a 6-digit code.
- On success the server returns a 7-day token plus the public user record. The SPA
  stores it in `localStorage.authToken` and sends it on every request.
- Admin accounts land in the management console only; normal users land on the
  dashboard. The server also rejects personal workspace endpoints for admins.

## 4. The dashboard and its numbers

The dashboard shows three modules:

- **POS / Inventory (`mainshop`)** — things owned.
- **People (`people`)** — payables, subtracted from net worth.
- **Bashi / Capital (`bashi`)** — capital and operating float.

Each item has a current amount, a previous amount, and a starting amount. The
headline numbers are:

```text
Net worth / TOTAL = POS + Bashi - People
Daily profit      = Current total - Previous total
Monthly profit    = Current total - Starting balance
```

Amounts are editable through simple item modals (name + amount). Starting Balance
and Previous Total can be overridden: Starting Balance is protected by a password
check via `/api/auth/verify-password/`, and both overrides persist as flags on the
audit record so the formulas respect the overridden value.

## 5. Ledger detail and two-way balance reconciliation

Opening a card goes to `/:module/:entityKey`. Each entity has a transaction list.

- Transactions are stored in entry order (`id` ascending). Running totals are
  computed in that order:
  `running_total[n] = running_total[n-1] + amount[n]`.
- The UI displays the list newest-first so a newly added transaction appears at the
  top, while its running total still reflects entry order.
- **Ledger changes update the dashboard card:** adding/editing/deleting/clearing
  transactions recalculates the ledger and writes its total back to the matching
  dashboard item's amount.
- **Dashboard changes update the ledger:** if you edit an item's amount on the
  dashboard, the server compares old and new amounts and appends a
  `"Balance adjustment"` (or `"Opening balance"` for a new item) transaction for the
  difference. This is why the dashboard total, card amount, and ledger hero always
  agree.

## 6. Snapshots, history, and offline saves

- **Save snapshot** (header button, Ctrl/Cmd+S, or archive modal) stores a frozen
  copy of the dashboard data with a note and total. Up to 50 snapshots are kept per
  user.
- **Save history** stores dashboard data, ledger summary counts, grand total, and
  daily profit. If the server is unreachable, the entry is queued in
  `localStorage.pending_history_sync` and synced later along with a snapshot.
- **Restore** applies a snapshot's or history entry's audit data back to the live
  dashboard. **Delete** removes the archive record.
- **Admin backups** are server-side snapshots associated with a user and managed
  from the admin Backups tab.

## 7. What the admin console does

`/admin` has seven tabs: overview, users, snapshots, import/export, backups, config,
and activity. Admin accounts do not have a personal workspace. From here an admin
can create/disable/reset users, inspect any user's data/snapshots, import/export
user workspaces, create/delete backups, edit config rows, and read the activity log.
Search boxes filter their result containers in place so typing keeps focus.

## 8. v2.7 deep dive: snapshot modal layout

### The original problem

Snapshot and history modals showed three summary cards: Net worth, Total in /
Items captured, and Payables / Ledger counts. The card grid was created with an
inline `grid-template-columns: repeat(3, minmax(0, 1fr))`, and the shared
`.stat-card` style has `overflow: hidden`. On narrow phones, the three columns were
too tight for long naira values; text could clip inside the card.

### The fix

The grid now uses a dedicated CSS class, `.snap-kpi-grid`, in `styles.css`:

- **Desktop:** three equal columns with `gap: 10px`, `min-width: 0` on cards, and
  `overflow-wrap: anywhere` on values.
- **Phone (`max-width: 620px`):** one column. Each `.stat-card` becomes a flex row:
  the label sits on the left, the value is right-aligned and capped at `68%` width
  with normal wrapping, so the value always fits inside its card.
- `min-width: 0` prevents grid/flex children from forcing horizontal overflow.

Verified at 320, 360, 390, 412, and 620 px (stacked rows) and 1280 px (three
columns), with no horizontal overflow and all values inside their cards.

## 9. v2.7 deep dive: locking the page behind a modal

Scrolling behind an open modal makes the background move and makes closing the modal
jump or misalign the page.

When `openModal()` opens the first modal in the stack:

1. Remember the current `window.scrollY` and the existing inline `overflow`,
   `position`, offsets, width, and padding of `<html>` and `<body>`.
2. Add `.modal-open` to `<html>` and `<body>`.
3. Set inline `overflow: hidden` on both.
4. Set `body` to `position: fixed; top: -scrollY px; left: 0; right: 0;
width: 100%` (compensating for scrollbar width with right padding if needed).
   Because the body is pulled up by exactly the scroll amount, the visible
   background stays visually still instead of jumping to the top.
5. While fixed, the modal itself scrolls inside `.modal`, and `touchmove` outside
   the modal is prevented; `.modal` / backdrop also use `overscroll-behavior:
contain`.

When the last modal closes:

1. Restore the saved inline styles and remove `.modal-open`.
2. Temporarily set `scroll-behavior: auto` on `<html>` so the restoration jump is
   instant even though the site's CSS enables smooth scrolling.
3. Call `window.scrollTo(0, savedY)` so the user is back exactly where they were.

Verified: background card rect stays identical before/during/after, scroll position
restores, and html/body inline styles are cleaned up after close.

## 10. v2.7 deep dive: scroll reveal

The goal is for below-the-fold content to gently fade/lift in as the user scrolls,
without ever hiding content when JavaScript is unavailable or reduced motion is
requested.

### Markup

Components opt in by adding `data-reveal` to an element, for example:

```html
<div class="fp-kpi" data-reveal>…</div>
<article class="fp-card" data-reveal>…</article>
```

Coverage includes dashboard KPI cards, section heads, entity cards, add button,
archive rows/pending/empty states; admin stat cards, panels, snapshots, backups,
config rows, activity rows, and search result holders; ledger transaction rows and
the filtered results holder.

### JS lifecycle (`core.js`)

1. Each view calls `initScrollReveal(root)` after painting its HTML.
2. If `prefers-reduced-motion: reduce` is active, or `IntersectionObserver` is
   missing, it returns immediately — nothing is hidden.
3. For each `[data-reveal]` node without a `data-fp-reveal` marker:
   - Skip nodes inside a modal.
   - Measure `getBoundingClientRect()`.
   - If the element is **below the fold** (`top >= 94%` of viewport height, with
     non-zero size), it is a candidate: add `dataset.fpReveal = "pending"`, add the
     `.fp-reveal` class, and observe it with `IntersectionObserver`.
   - If it is already in view, above the viewport (for example after a repaint
     while scrolled down), or has zero size, mark it `done` and leave it visible.
     This "fail open" rule avoids hiding already-skipped content.
4. The observer uses `rootMargin: "0px 0px -5% 0px"` and `threshold: 0.06`.
   When an element intersects, `revealElement()`:
   - adds `.fp-revealed` and `data-fp-reveal="done"`,
   - applies a small staggered delay (`min(index, 5) * 45ms`, capped at 260ms),
   - unobserves and removes it from the active set,
   - after the transition (`delay + 600ms`) removes `.fp-reveal`/`.fp-revealed`
     and the CSS delay variable, restoring the element's normal hover/animation
     transitions untouched.
5. A capturing `focusin` handler reveals a focused element immediately if it is
   inside a pending `.fp-reveal` node (e.g. tabbing to an archive row).
6. If the user changes to reduced motion while the page is open, all active elements
   are revealed, the reveal-ready class is removed, and future setup is skipped.
7. On route changes or view repaint, `releaseScrollReveal(root)` unobserves and
   cleans classes for stale nodes. Result containers replaced by live searches call
   `initScrollReveal(holder)` on their new content.
8. Any exception during setup falls into a catch that removes reveal classes from
   all matching nodes and marks them done — content is never left hidden.

Because a single jump to the bottom of a long page can skip rows that never
crossed the viewport, those skipped rows stay hidden until the user scrolls through
them; normal/progressive scrolling reveals each row as it passes through the
viewport. (Verified with stepwise scrolling.)

### CSS

The stylesheet uses only compositor-friendly properties:

```css
.fp-reveal {
  will-change: opacity, translate, scale;
}
html.fp-reveal-ready .fp-reveal:not(.fp-revealed) {
  opacity: 0 !important;
  translate: 0 16px !important;
}
html.fp-reveal-ready .fp-card.fp-reveal:not(.fp-revealed) {
  translate: none !important;
  scale: 0.97 !important;
}
.fp-reveal.fp-revealed {
  opacity: 1;
  translate: none;
  scale: 1;
  transition:
    opacity 0.52s cubic-bezier(0.16, 1, 0.3, 1) var(--fp-reveal-delay, 0ms),
    translate 0.52s cubic-bezier(0.16, 1, 0.3, 1) var(--fp-reveal-delay, 0ms),
    scale 0.52s cubic-bezier(0.16, 1, 0.3, 1) var(--fp-reveal-delay, 0ms);
}
```

- CSS alone hides nothing: the hiding rule only applies when the `html` element has
  `fp-reveal-ready`, which JS adds only after it has confirmed the browser supports
  the feature and motion is allowed.
- `@media (prefers-reduced-motion: reduce)` forces reveal elements visible and
  removes transitions/will-change as a second safety net.
- Independent `translate`/`scale` properties and opacity stay on the compositor and
  do not conflict with existing hover transforms as much as animating a combined
  `transform` string would.

## 11. Motion profile and reduced motion (v2.4/v2.5)

The visual layer has three historical passes:

- **v2:** ambient background, hero glow, entrance motion, ripples, count-ups.
- **v2.4:** always-on aurora/orbit/beam/particles/glow/card float/FAB/tab motion.
- **v2.5:** rewrote looping animations to use only opacity/transform, removed heavy
  blur/blend layers, and added a mobile/coarse-pointer profile that disables
  per-frame backdrop-filter and large ambient layers.

`prefers-reduced-motion` reduces transition durations globally and disables reveal
hiding; the ripple handler also exits early when reduced motion is requested.

## 12. Where to make common changes

| I want to…                  | Do this                                                                                                                                                                                              |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add reveal to a new element | Add `data-reveal` in its template and make sure the view calls `initScrollReveal(root)` (or `initScrollReveal(holder)` after replacing a results container).                                         |
| Add a new modal             | Use `openModal()` from `core.js`; it automatically gets scroll locking, Escape/backdrop close, focus restoration, and `modal-closed`.                                                                |
| Change a computed total     | Update both backend `recalc_audit` in `api.blood` and frontend `recalcAudit`/`computeMetrics` in `core.js`/`views-dashboard.js`.                                                                     |
| Add a persisted field       | Add it to the matching struct in `model.blood`, JSON serializers in `api.blood`, and normalization/caching in `core.js`; bump data handling carefully because existing state JSON must still decode. |
| Add an API route            | Add a route id in `api.blood` `routes()` and handle it in `handle_api()`, then add the frontend call.                                                                                                |
| Change table styling        | Append a scoped layer near the end of `web/assets/styles.css` (existing v2.7 layer starts at the `v2.7 snapshot modal responsiveness + scroll reveal` comment) and keep mobile breakpoints.          |
