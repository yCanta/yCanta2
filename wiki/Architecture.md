# Architecture

## Pages and scripts

Three HTML entry points, all served as static files straight from the repo root:

- **`index.html`** — the main app. Contains all markup (song column, settings cards,
  export form, admin panel, help overlay host). Loads scripts in order at ~line 712:
  `db.js` → `live.js` → `lib.js` → `help.js` → `bible.js` → `myTransposer.js` →
  `toTextarea.js` → `sortable.js` → `import.js` → `analytics.js`, plus `jszip` async.
  The inline script after that does the wiring (dark mode, search bindings,
  `dragDialog`s, export form handlers) and defines **`hashchanged()`** — the router
  that turns a URL hash like `#sb-allSongs&<song id>` into opening the right view.
  A presentation runs inside an `<iframe>` here.
- **`presentation.html` + `presentation.js`** — the projector/slide view, also usable
  standalone. Talks back to the parent via `window.parent.Live` and
  `window.presentationEnded` (defined in lib.js); announces readiness via
  `window.presentationReady`.
- **`live.html` + `live.js`** — what a follower's phone opens. No account needed; reads
  the shared `ycanta_live` CouchDB database.

## Code layout

No build step, no imports/exports: each file is a set of top-level functions sharing
the global scope. Self-contained pieces are IIFEs that return one global module:
`window.Live` (`live.js`), `window.Bible` (`bible.js`), `window.Transposer`
(`myTransposer.js`), `window.import` (`import.js`). Everything else (lib.js, db.js,
presentation.js) is just functions.

Key global state (set in `db.js` unless noted): `window.db`, `window.remoteDb`,
`window.syncHandler`, `window.user`, `window.users`, `window.roles`, `window.church`,
`window.dbName`, `window.song`, `window.songbook`, `window.songbooks_list`,
`window.songEditing`/`window.songbookEditing`, `window.churchLanguage`,
`window.export` (export config, set in lib.js), `window.analyticsURL`,
`window.accountsURL` (Apps Script endpoints).

`lib.js` is the grab-bag: search (accent-folding across Latin/Arabic/Devanagari),
icons (drawn from `icons.svg` into the page), toasts, chords, songbook list rendering,
the song filter, export form, YouTube player dock, misc utilities. Find sections via
its `// ---- … (#NN) ----` comment markers. `db.js` is the data layer; **`dbChanges()`
(~line 344) is the hub** — it receives every document change (local or synced) and
dispatches by id prefix (see [Data model](Data-model.md)).

## Data flow

1. Browser opens → PouchDB (`window.db`) loads local copy; if signed in, `window.remoteDb`
   points at the church's CouchDB database and `setUpSyncHandler()` starts two-way sync.
2. Every change (local save, or arriving from the server) fires `dbChanges()`, which
   updates the UI piece by piece — this is how a song edited on one device appears on
   another mid-session.
3. Before saving a song or songbook, `keepHistory()`/`saveWithHistory()` store the
   replaced version as an `h-` doc; these **never sync down** (sync selector excludes
   `^h-`), they're upload-only.
4. `canEdit()` in `lib.js` mirrors the server's save rules (`database/validate.js`) so
   the UI shows the same permissions CouchDB will enforce. Server rules win.

## Offline & updates

- `sw.js` precaches the app shell (`prefetchedURLs`) with `CACHE_VERSION = 'v25'`;
  bump it every release or users keep the stale shell. Bible JSON files live in a
  separate `BIBLE_CACHE` that survives updates. Strategy is cache-then-network.
- A yellow strip (db.js) shows when offline; edits queue locally and sync later.

## Vendored libraries (do not edit)

`*.min.js` (pouchdb, jszip, list.js, mark.js, notyf, qrcode, Sortable), plus
`pdfkit.standalone.js`, `blob-stream.js`, `pouchdb.*.min.js`, `pdfjs-2.8.335-dist/`.
`sortable.js` and `toTextarea.js` are the project's own thin helpers over Sortable.js
and a converted jQuery plugin, so those *are* editable.
