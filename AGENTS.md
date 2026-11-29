# AGENTS.md — orientation for coding agents

yCanta2 is an offline-first PWA for churches: songs and songbooks are created, edited,
searched, exported to PDF, and projected on screen. Plain HTML/JS, **no build step, no
npm, no framework** — the browser runs these files directly. Backend services are
Google Apps Script scripts (checked in as `.gs` files) plus a CouchDB server.

Start with `wiki/Home.md` — it translates user-level questions ("where does the app
show X") into files and function names. Then:

- `wiki/Architecture.md` — the pages, script load order, sync, service worker
- `wiki/Data-model.md` — document id prefixes, roles/permissions, save rules, sync
- `wiki/Backends.md` — the Apps Script projects (accounts, analytics, backups), bible data
- `wiki/Testing.md` — how to run the tests, and what they need

## Ground rules

- **Do not edit vendored libraries.** Anything ending in `.min.js`, plus
  `pdfkit.standalone.js`, `blob-stream.js`, `pdfjs-2.8.335-dist/`, is third-party
  (see README.md's Libraries list). Don't grep those, or `Public Domain.json`
  (one giant line): they drown the search.
- **No bundler**: everything is flat, top-level `function`/`const` in global scope.
  State lives on `window` (`window.db`, `window.user`, `window.song`,
  `window.songbook`, `window.roles`, `window.church`, …). Adding a module means a new
  `<script>` tag in `index.html`, an IIFE returning one global (see `live.js`,
  `bible.js`, `myTransposer.js` for the pattern), **and adding the file to
  `prefetchedURLs` in `sw.js`** so offline installs cache it.
- **Comments here are written for non-technical readers**, deliberately — plain words,
  often explaining *why* and citing an issue number (`#84`). Match that style; don't
  write terse jargon comments.
- **A new kind of saved document** is a multi-file change: the save rules in
  `database/validate.js`, a branch in `dbChanges()` if the UI should react, a label in
  `backupItemKind()`, and `SYNC_OPTIONS` if it should not sync down. `canEdit()` only
  covers songs and songbooks. Details: `wiki/Data-model.md`.
- **Apps Script code (`*.gs`) is not deployed by a commit.** Editing `accounts-backend/`,
  `backups/`, or `analytics-backend/` changes the repo only; the live script has to be
  updated by hand in Apps Script. Each folder's README has the steps.
- **Commit messages** start with an area and describe the user-visible change, e.g.
  `Admin: the users list folds shut behind a bar that says who's there`.
- **Release**: bump `CACHE_VERSION` in `sw.js` or users keep the old app-shell. Bible
  files cache separately (`BIBLE_CACHE`) and survive updates.
- URLs use hash routing: `hashchanged()` in the inline script in `index.html` opens
  songs, songbooks and settings cards from `#sb-allSongs&<id>` style hashes.

## Where things live (quick map)

| If the change touches… | Look in |
|---|---|
| App page structure, menus, settings cards, hash router | `index.html` (inline script from ~line 734) |
| Styling, layout columns, dark mode (`html.dark`), icons | `style.css`, `2html.css`, `myTransposer.css`, `icons.svg` |
| Search, chords, songbook lists, export form, icons, toasts, editor UI | `lib.js` (~6,000 lines; section comments `// ---- … ----`) |
| Login, sync, saving/loading songs & songbooks, comments, history, trash, admin panel | `db.js` — **`dbChanges()` (~line 344) routes every doc change by id prefix** |
| What the audience sees (slides, Bible passages, keyboard control, Live sharing) | `presentation.js` (+ `presentation.html`) |
| Follower screens / the Live module | `live.js` (module `Live`, shared by index and `live.html`) |
| PDF songbook layout | `pdfformatter.js` with `pdfkit.standalone.js` |
| PDF export triggers | `generatePdf()` in `lib.js` → `pdfformatter.js` |
| User-facing help text and how-to copy | `help.js` (`HELP_SECTIONS`) — this doubles as the product spec |
| Importing songs from files | `import.js` |
| Telemetry | `analytics.js` → Apps Script (`analytics-backend/`) |
| Bible reading/parsing | `bible.js` (module `Bible`); data built by `node bible/build.mjs` |
| Chord transposing | `myTransposer.js` (module `Transposer`) |
| Drag & drop, floating dialogs | `sortable.js` (helper over `Sortable.min.js`) |
| Server-side save rules (run by CouchDB itself) | `database/validate.js`, `database/live-validate.js` |
| Accounts helper, nightly backups, analytics server | `accounts-backend/`, `backups/`, `analytics-backend/` (`.gs` = Apps Script) |

## Testing

Plain `node tests/<name>.mjs` — no test framework. Scripts drive a **real browser over
CDP** and need a **local CouchDB seeded first**; see `wiki/Testing.md` before running
anything.
