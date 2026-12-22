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
| `tests/present-music-local.mjs` | Sheet music on the projector (#175), as alice: music starts off, `m` and the panel's switch, one part's tune with only its words, a part the music doesn't have as words, a part split over slides (an upright screen) and Space/arrows through them, a pickup refrain, Whole song and Grid, white on black, a smaller window, a mirror, music in a mirror only (each part on one slide there, so one Space moves on), no Music switch for a book without music, and no music file in the presentation's data. Makes its own songs from `tests/music/` (the .mxl zipped in Node) and deletes them. Uses the app on `TEST_PORT` (default 8765, served from this folder if nothing is there) and its browser on `CDP_PORT` (default 9353) |
| `tests/pdf-music-local.mjs` | Sheet music in PDF songbooks (#175), as alice: the export's Music row (only for a book with music, on Hide); Hide asks for no music, sends no music file to the PDF maker and prints words; Show prints the music as vector drawings with the book's word size (12 pt, 10 pt with Small text), verses stacked, chords as written, leftover parts and a song without music as words, every copyright, nothing past the margins (A6 paper too, so lines of music go over pages whole), the music libraries kept for offline; the first-line index; five columns print words with a note; two PDFs asked for at once make only the newer one; a Hide PDF does not wait behind a Show PDF whose music never comes. Reads the PDFs back with the app's pdf.js (`SHOTS=<folder>` saves the pages as pictures). Makes its own songs from `tests/music/` and deletes them. `TEST_PORT` (default 8765, served from this folder if nothing is there), `CDP_PORT` (default 9357) |
| `tests/live-demo.mjs` | Manual 3-window demo, stays open — not a regression test |
| `tests/screens-local.mjs` | `node tests/screens-local.mjs shoot <folder>` / `compare <before> <after>` — screenshot regression at every screen size |
| `tests/space-order.mjs` | Unit test, **no browser/CouchDB**: extracts `spaceTarget`/`chorusTarget` from `presentation.js` source and checks part order |
| `tests/chords.mjs` | Unit test, **no browser/CouchDB**: chords at the end of a line, through the PDF parser, `word_wrap`, the editor's save, and every song in `Public Domain.json` |
| `tests/search.mjs` | Unit test, **no browser/CouchDB**: the search rule in `lib.js` finds the same songs as the old one in `list.min.js` (run side by side), and section headers stay above matches |
| `tests/music.mjs` | Unit test, **no browser/CouchDB**: sheet music (#175). Loads `myTransposer.js` and `music.js` into a stand-in window with a small XML reader and the real Hyphenopoly patterns; covers syllables, matching, the refit, keys and chords (including `Transposer.transposeChordText` against the key wheel in every key), and fits `tests/music/old100.musicxml` and `tests/music/refrain-satb.musicxml` (public domain and invented; keep copyrighted songs out of the repo) to yCanta words |
| `tests/music-local.mjs` | Browser test, **no CouchDB**: sheet music (#175) built and drawn. Opens `tests/music.html` (which loads `myTransposer.js` and `music.js`) and checks the stacked page, one part's music, split notes, chords as written (Gsus, D/F#), a song shown in another key, the 375 px cut into lines, dark mode, slides, the PDF pieces, a verse that no longer fits, and the "needs the internet" message. Uses the fixtures in `tests/music/`, including `pickup-chords.musicxml` (invented: a pickup, two staves, notes sung together, a key change). Starts its own server on `TEST_PORT` (default 8765) and its browser on `CDP_PORT` (default 9351) |
| `tests/search-speed.mjs` | Timing, not pass/fail, **no browser/CouchDB**: the old and new search side by side on up to 93,000 Bible verses, warm and cold (a fresh process each), plus the plain-array search the Bible list (#160, `bible-list.js`) uses |
| `tests/fab-fit.html` | Standalone visual harness for checking floating action button layout across screen widths |

Backend-adjacent tests (need the same seeded CouchDB):

- `database/test-live.mjs` — the `ycanta_live` save rule (`live-validate.js`).
- `database/test-rule.mjs` — every save rule as every user kind; **deletes and
  recreates `church_a`**, so never point it at the live server. Run with
  `COUCH_ADMIN_PASS=… node database/test-rule.mjs`.
- `accounts-backend/test-local.mjs` and `backups/test-local.mjs` — run their `.gs`
  code unchanged in Node via shims; backups writes to `backups/local-test-output/`
  (gitignored). Seed first: `node database/seed-local-church.mjs && node backups/test-local.mjs`.

## The full run before a production push

Run once, in this order. The order matters: the rule test leaves documents behind that make
the app test time out, so reseed where shown.

1. `COUCH_ADMIN_PASS=… node database/test-rule.mjs`
2. `node database/test-live.mjs`
3. `node database/seed-local-church.mjs`
4. `node backups/test-local.mjs`
5. `node database/seed-local-church.mjs`
6. `node tests/app-local.mjs`
7. `node database/seed-local-church.mjs`
8. `node tests/ux-local.mjs`
9. `node tests/live-local.mjs`, `node tests/present-music-local.mjs` and `node tests/pdf-music-local.mjs`
10. `node tests/space-order.mjs`, `node tests/chords.mjs`, `node tests/search.mjs` and `node tests/music.mjs`
11. `node tests/music-local.mjs`

Every step should end with 0 failed. A single failure that passes on a rerun is worth a
note in the release message, not a silent retry.
