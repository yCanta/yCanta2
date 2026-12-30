# Architecture

## Pages and scripts

Three HTML entry points, all served as static files straight from the repo root:

- **`index.html`** — the main app. Contains all markup (song column, settings cards,
  export form, admin panel, help overlay host). Loads synchronous scripts in order (the block of `<script src>` tags after the page markup, starting with `pouchdb.min.js`):
  `db.js` → `live.js` → `lib.js` → `help.js` → `bible.js` → `bible-list.js` → `recordings.js` →
  `songuse.js` → `myTransposer.js` → `toTextarea.js` → `sortable.js` → `analytics.js` (plus
  `jszip.min.js` and `import.js` with `async`, so their load order is not guaranteed).
  The inline script after that does the wiring (dark mode, search bindings,
  `dragDialog`s, export form handlers) and defines **`hashchanged()`** — the router
  that turns a URL hash like `#sb-allSongs&<song id>` into opening the right view.
  A presentation runs inside an `<iframe>` here.
- **`presentation.html` + `presentation.js`** — the projector/slide view, also usable
  standalone. Talks back to the parent via `window.parent.Live` and
  `window.presentationEnded` (defined in lib.js); announces readiness via
  `window.presentationReady`. It also borrows the parent's `remoteDb`, `qrcode`,
  `openHelp` and `BibleList` (finding verses by their words after `v:`).
- **`live.html` + `live.js`** — what a follower's phone opens. No account needed; reads
  the shared `ycanta_live` CouchDB database.

## Routing, CSS & DOM state

- **Hash router (`hashchanged()` in `index.html`)**: URLs split on `&` into `route?mode`
  segments (`_parseHashSection`):
  - `#<songbookId>&<songId>` — view a song inside a songbook (e.g. `#sb-allSongs&s-123`)
  - `#<songbookId>&r-<ref>` — view a Bible reading inside a songbook (issue #157,
    e.g. `#sb-allSongs&r-Ps_95:1,2`). The reference is written with spaces as underscores and `:` `,` `;`
    left plain (`refInLink`, read back by `refFromLink`, issue #173). In the Bible list (`#sb-bible`, issue #160), a verse its search
    found opens its chapter with `?v<verse>` (`#sb-bible&r-John_3?v16`), scrolled to that verse (`showVerse`).
    A translation other than the church's rides along as `?KJV` or `?v16.KJV`; `showReading(ref, translation)`
    reads it, and the reading's Export keeps it (`window.readingShown`). One picked with the chapter's translation chip
    (a menu opened by `openChipMenu` in `db.js`, shared with a song's versions)
    stays for the next chapters (`BibleList.pick`/`picked`). The arrows at the bottom of a chapter (floating while it's
    read, stepping away on a scroll down: `floatNear`) and the swipe on a phone go to the chapter before or after (`BibleList.nearChapter`, kept in `window.readingShown.near`, issue #173);
    in songbooks the swipe follows the list's rows by their links (`neighborLink`).
    "Listen" on a reading plays a recording of it read aloud (issue #173, the "Listening along" section of `lib.js`:
    `showListen`, `listenTo`, `followListen`); see "Bible recordings" below
  - `?edit`, `?export`, `?present`, `?present+new` — mode suffix on a song, reading, or
    songbook segment (e.g. `#sb-allSongs&s-123?edit`, `#sb-123?export`)
  - `#songbooks`, `#login`, `#` (empty hash = header/settings cards)
- **Layout & styling (`style.css`, `2html.css`, `myTransposer.css`)**:
  `_getClassesFromHash()` sets `document.body.classList` (`header`, `login`,
  `songbookList`, `songList`, `song`, `export`, `present`) plus `.active` / `.edit` on
  the column containers (`#songList`, `#song`, `#export`) to control which columns are
  expanded or collapsed. Dark mode toggles `html.dark`; accent colors use CSS custom
  properties (`--song-color`, `--songbookList-color`, `--songList-color`,
  `--export-color`, …). There is no `--songbook-color`. Shared colors for grey text,
  reds, the dark layer behind windows, and lines are listed in AGENTS.md's design rules.
- **Icons (`icons.svg`)**: UI icons are `<symbol>` defs in `icons.svg`. Use the helper
  `icon(name)` in `lib.js`, which inlines the drawing once `icons.svg` has loaded. Don't
  write `<use href="icons.svg#…"/>` by hand: that's the slow path, and `icon()` only falls
  back to it before the file arrives (`drawIcons()` swaps those out).

## Code layout

No build step, no imports/exports: each file is a set of top-level functions sharing
the global scope. A few pieces are IIFEs that leave one name in that scope: `Live`
(`live.js`, also assigned to `window.Live` so a presentation frame can reach the
parent), `Bible` (`bible.js` — a top-level `const`, not `window.Bible`), `BibleList`
(`bible-list.js`, the Bible in the Songbooks list, also assigned to `window.BibleList` so
the presentation frame can find verses by their words), `Recordings` (`recordings.js`,
the Bible recordings to listen along with, #173), `SongUse` (`songuse.js`, which songs
people look at and use, and Admin's Song use; a top-level `const`), `Transposer`
(`window.Transposer` in `myTransposer.js`). `import.js` is ordinary top-level
functions; `window.import` is only the import progress counter, not an API.
`sortable.js` and `toTextarea.js` are the project's own editable helpers over
`Sortable.min.js` and a converted jQuery plugin. Everything else (`lib.js`, `db.js`,
`presentation.js`) is top-level functions.

Key global state (set in `db.js` unless noted): `window.db`, `window.remoteDb`,
`window.syncHandler`, `window.user`, `window.users`, `window.roles`, `window.church`,
`window.dbName`, `window.song`, `window.songbook`, `window.songbooks_list`,
`window.songEditing`/`window.songbookEditing`, `window.churchLanguage`,
`window.export` (export config, set in lib.js), `window.analyticsURL`,
`window.accountsURL` (Apps Script endpoints).

`lib.js` is the grab-bag: search (accent-folding across Latin/Arabic/Devanagari, and
the quotes rule every search box uses, `runListSearch`, handed to List.js through its search hook),
icons, toasts, chords, songbook list rendering, the song filter, export form, YouTube
player dock, misc utilities. Find sections via its `// ---- … (#NN) ----` comment
markers. `db.js` is the data layer; **`dbChanges()` is the hub** — it
receives every document change (local or synced) and dispatches by id prefix (see
[Data model](Data-model.md)).

## Data flow & offline

1. Browser opens → PouchDB (`window.db`) loads local copy; if signed in, `window.remoteDb`
   points at the church's CouchDB database and `setUpSyncHandler()` starts two-way sync.
   When offline, `db.js` sets `html.offline` and `style.css` (`html.offline::after`) shows
   the strip; edits queue locally and sync later.
2. Every change (local save, or arriving from the server) fires `dbChanges()`, which
   updates the UI piece by piece — this is how a song edited on one device appears on
   another mid-session. Synced songs often come in a burst (coming back online), so the
   slow redraws (All Songs, Recent) wait until the burst is over and run once (`allSongsSoon`, `recentSongsSoon`).
3. Before saving a song or songbook, `keepHistory()`/`saveWithHistory()` store the
   replaced version as an upload-only `h-` doc (see [Data model](Data-model.md)).
4. `canEdit()` in `lib.js` answers "may this person edit this song or songbook?" (an
   editor, or the person who added it). Comments and version groups are checked
   separately. The server rules in `database/validate.js` win.
5. `sw.js` serves app files from `CACHE` first and refreshes them in the background
   (stale-while-revalidate). Install precaches `prefetchedURLs` (required app-shell
   files) and then best-effort precaches `viewerURLs` (the ~3 MB PDF.js export preview
   viewer, plus the PDF's Hindi and Arabic fonts in `fonts/`, #161); Bible JSON files cache on demand in `BIBLE_CACHE`, except `bible/books.json`
   and `bible/translations.json`, which install fetches fresh (`precacheBibleList`) so the
   Bible opens offline on a new device. Add any new app-shell
   static file to `prefetchedURLs` (or `viewerURLs` if it belongs to the PDF viewer or PDF export).

## Bible recordings (#173)

A church admin can turn on recordings of the Bible read aloud (Admin → Bible → "Recordings to listen along with",
saved as `recordings` in the church's `settings` doc, off by default). Then a reading has "Listen", which plays the
recording in the YouTube player at the reading's first verse.

- `recordings/recordings.json` lists the recordings (id, name, who reads it, a link to the reader's channel).
- `recordings/<id>.json` has one line per video: its YouTube id, its title, which verses it reads (`runs`: the first
  verse and how many follow, in `bible/books.json` order) and the second each verse starts (`t`).
- `recordings.js` (`Recordings`) loads those and answers "which video and second starts this chapter" (`start`) and
  "which verse is being read now" (`verseAt`). A chapter split over two videos starts in the one that reads its
  first verse; `after` gives the next video when a reading runs past the end of one.
- Each recording in the player's list knows its reading: the Bible (`inBible`), or a songbook's, with its address
  (`songHash`) and its first and last verses (`begin`, `end`).
- While it plays, `followListen` in `lib.js` checks the time four times a second (and stops once no recording is in
  the list). It lights the verse, keeps it on screen unless you've scrolled away ("Follow along" brings it back),
  turns the page in the Bible when the chapter ends, puts the next day's video next in the list in the Bible
  (`listenOnward`; not with songs lined up after it, which then play when the day's video ends), and pauses after
  the last verse of a songbook reading.
- It goes the other way too (`moveListen`): a tap on a verse moves the reader there (`Recordings.find`), and
  opening another chapter in the Bible while a Bible recording is on takes the reader to its start (`listenAlong`,
  called by `showReading`; a songbook's reading stays). A page turn the player made itself is told apart because
  the reader is already in that chapter.
- The player's ⏮ ⏭ go by chapter for a Bible recording (`listenStep`, using `Recordings.chapterAt`): ⏭ to the next
  chapter, or to the songs lined up after it in Up next (`linedUpAfter`); ⏮ to this chapter's start, or the chapter
  before in its first few seconds. The page turns with them when it's on the chapter being read
  (`bibleChapterShown`). For a songbook's reading, ⏮ starts it over and ⏭ is the usual next video.
- `node recordings/build.mjs <id> <captions folder> <playlist.tsv>` builds `recordings/<id>.json` by matching each
  video's captions to the verses' words. The caption files belong to the reader, so they stay out of this public
  repo. `playlist.tsv` is the video ids and titles, one video per line.
- These files are not in `bible/` on purpose: the service worker keeps `bible/` files forever, and the timings may be
  fixed later. They load like any app file, cached and refreshed in the background.
