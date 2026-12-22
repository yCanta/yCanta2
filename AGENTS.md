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
  `pdfkit.standalone.js`, `pdfjs-2.8.335-dist/`, `fonts/`, `music-libs/`, is third-party
  (see README.md's Libraries list). Don't grep those, or `Public Domain.json`
  (one giant line): they drown the search.
- **No bundler**: everything is flat, top-level `function`/`const` in global scope.
  State lives on `window` (`window.db`, `window.user`, `window.song`,
  `window.songbook`, `window.roles`, `window.church`, …). Adding a module means a new
  `<script>` tag in `index.html`, an IIFE returning one global (see `live.js`,
  `bible.js`, `myTransposer.js` for the pattern), **and adding the file to
  `prefetchedURLs` in `sw.js`** so offline installs cache it. The one exception: the big
  sheet music libraries in `music-libs/` (#175) are fetched when first used and kept in
  `MUSIC_CACHE`, so they are not in `prefetchedURLs`.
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

## How we work

The team's process (Carl and Evan). Follow it unless one of them says otherwise for a task.

- **Branch, then master, then production.** Do each piece of work on its own branch off
  `master`. Merge into `master` when asked: `master` is where changes come together to be
  tested, and it is not live. GitHub Pages serves the **`production`** branch to every
  church, so **never push `production` without an OK for that push** from Carl or Evan.
  One OK covers one push.
- **Before a production push**: run the full test order once (`wiki/Testing.md`), bump
  `CACHE_VERSION` in `sw.js`, then ask.
- **Tests**: the full suites take a while. Run them when asked, and once before a production
  push. While working, check changes by hand in the browser. The four quick tests that need
  no server (`tests/space-order.mjs`, `tests/chords.mjs`, `tests/search.mjs`, `tests/music.mjs`) are fine whenever you change the
  code they cover. So is `tests/music-local.mjs` (a browser, but no CouchDB) when you change how sheet music is built or drawn.
- **Issues**: write `Refs #N` in commit messages, never `Fixes #N` (that closes the issue
  when the commit reaches `master`, before anyone has it). Close an issue once the change
  is on `production`, with a short comment on what shipped and in which version.
- **The live server**: changes to the live CouchDB (a church's data, users, or the save
  rules in `database/validate.js`) are made by hand by a server admin (Carl or Evan).
  Prepare the change and say what it does; don't run it.
- **Passwords**: never print a remote database's URL or `remoteDb.name` (it carries the
  password). Never type someone's password: people sign in themselves. The local test
  passwords are fine, and `database/.admin-pass` stays out of git.
- **These docs are public.** The repo is public, and Pages serves its files, this one and
  `wiki/` included. Keep secrets and private church details out of them.
- **Keep the docs current.** When a change moves, renames or adds something this file or
  the wiki points to, update them in the same change. Point to function names, not line
  numbers.

## Design rules

- **Reuse the shared styles.** Raised things use `--btn-color` (surface) and `--btn-raised`
  (shadow plus edge, built from `--btn-shadow-var` and `--btn-edge`); buttons use the `.btn` classes; folded sections
  use the export page's `.export-more` cards. Shared colors in `style.css` (each with a light and a
  dark value): `--light-text-color` for grey text, `--danger-color` for delete buttons and error
  marks, `--danger-text` for a problem said in words, `--scrim` for the dark layer behind an open
  window, `--line-color` and `--line-strong` for borders and dividers. Don't add a color, shadow,
  variable or class just for one component: look for the one that already does it, and ask if
  nothing fits.
- **The name button** at the top right (initials, and "Hi," on the home page) is a
  deliberate design. Don't change it or list it as a problem.
- **The Info window** (`#dialog`, opened from ⓘ) is round on every screen size. Fix fit
  problems inside the round shape; never swap the shape.
- **Help text** in `help.js` is what users read: update it when behavior changes.

## Where things live (quick map)

| If the change touches… | Look in |
|---|---|
| App page structure, menus, settings cards, hash router | `index.html` (the inline script after the `<script>` tags; `hashchanged()` is the router) |
| Styling, layout columns, dark mode (`html.dark`), icons | `style.css`, `2html.css`, `myTransposer.css`, `icons.svg` |
| Search, chords, songbook lists, export form, icons, toasts, editor UI | `lib.js` (the biggest file; find sections by their `// ---- … ----` comments) |
| Login, sync, saving/loading songs & songbooks, comments, history, trash, admin panel | `db.js` — **`dbChanges()` routes every doc change by id prefix** |
| What the audience sees (slides, Bible passages, keyboard control, Live sharing) | `presentation.js` (+ `presentation.html`) |
| Follower screens / the Live module | `live.js` (module `Live`, shared by index and `live.html`) |
| PDF songbook layout | `pdfformatter.js` with `pdfkit.standalone.js`; Hindi and Arabic print in the Noto fonts in `fonts/` (#161) |
| PDF export triggers | `generatePdf()` in `lib.js` → `pdfformatter.js` |
| User-facing help text and how-to copy | `help.js` (`HELP_SECTIONS`) — this doubles as the product spec |
| Importing songs from files | `import.js` |
| Telemetry | `analytics.js` → Apps Script (`analytics-backend/`) |
| Bible reading/parsing | `bible.js` (module `Bible`); data built by `node bible/build.mjs` |
| The Bible in the Songbooks list (chapters, full-text search) | `bible-list.js` (module `BibleList`) |
| Listening to a Bible reading (recordings, the lit verse) | `recordings.js` (module `Recordings`), `recordings/` (built by `node recordings/build.mjs`; caption files stay out of the repo), and the "Listening along" section of `lib.js` |
| Chord transposing | `myTransposer.js` (module `Transposer`) |
| Sheet music (#175): reading a song's MusicXML, fitting its words, syllables | `music.js` (module `Music`); its libraries are in `music-libs/` |
| Drag & drop, floating dialogs | `sortable.js` (helper over `Sortable.min.js`) |
| Server-side save rules (run by CouchDB itself) | `database/validate.js`, `database/live-validate.js` |
| Accounts helper, nightly backups, analytics server | `accounts-backend/`, `backups/`, `analytics-backend/` (`.gs` = Apps Script) |

## Testing

Plain `node tests/<name>.mjs` — no test framework. Scripts drive a **real browser over
CDP** and need a **local CouchDB seeded first**; see `wiki/Testing.md` before running
anything.
