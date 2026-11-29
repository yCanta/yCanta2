# Testing

No test framework — plain `node tests/<name>.mjs` scripts. Nothing needs npm.

## What the tests need first

1. **A local CouchDB** at `127.0.0.1:5984` (CouchDB 3.3.3 matches the live server).
2. **Seed it once per session**: `node database/seed-local-church.mjs`
   — creates database `church_a`, the save rules, categories, sample songs
   (`s-eddie-1`, …) and users alice (church admin), eddie (editor), vera / vic / leo
   (members), and olly. Passwords are `local-test-<name>`. olly is a CouchDB user who
   is **not** on the church list — the outsider `database/test-rule.mjs` must refuse.
   leo still has an old `church_a-editor` tag; it no longer counts. Helper functions
   live in `database/lib.mjs`.
3. Each test script starts its **own static file server on localhost:8765** if the
   port is free (CouchDB's local CORS config allows only that origin; see
   `database/setup-local-cors.mjs`).

## How the browser tests drive the browser

No puppeteer/playwright. Each script launches a real Chrome/Brave/Edge itself
(`BROWSER` env var to choose) with `--remote-debugging-port=9333/…` and talks raw
CDP over the `/json/list` WebSocket. `SHOW=1` makes it visible, `QUICK=1` skips the
phone-size pass in `app-local.mjs`.

## The test files

| File | What it does |
|---|---|
| `tests/app-local.mjs` | Full click-through as alice: login, songs, songbooks; any page error fails |
| `tests/ux-local.mjs` | UX-audit behaviors (Help overlay, menus, undo, export cards, icons) |
| `tests/live-local.mjs` | Live sharing end-to-end: presenter tab + follower tab on `live.html` |
| `tests/live-demo.mjs` | Manual 3-window demo, stays open — not a regression test |
| `tests/screens-local.mjs` | `node tests/screens-local.mjs shoot <folder>` / `compare <before> <after>` — screenshot regression at every screen size |
| `tests/space-order.mjs` | Unit test, **no browser/CouchDB**: extracts `spaceTarget`/`chorusTarget` from `presentation.js` source and checks part order |
| `tests/fab-fit.html` | Standalone visual harness for checking floating action button layout across screen widths |

Backend-adjacent tests (need the same seeded CouchDB):

- `database/test-live.mjs` — the `ycanta_live` save rule (`live-validate.js`).
- `database/test-rule.mjs` — every save rule as every user kind; **deletes and
  recreates `church_a`**, so never point it at the live server. Run with
  `COUCH_ADMIN_PASS=… node database/test-rule.mjs`.
- `accounts-backend/test-local.mjs` and `backups/test-local.mjs` — run their `.gs`
  code unchanged in Node via shims; backups writes to `backups/local-test-output/`
  (gitignored). Seed first: `node database/seed-local-church.mjs && node backups/test-local.mjs`.
