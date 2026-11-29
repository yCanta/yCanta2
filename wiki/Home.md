# yCanta2 wiki — Home

Orientation for agents working on this repo. Start here; details in the other pages.

## What it is

A church song app. A church's songs live in a CouchDB database; every member's browser
keeps a local PouchDB copy and syncs with it, so everything works offline. From the
same data you can search, build songbooks, print/export PDF songbooks, and present
words on a projector (with optional "Live" sharing to followers' phones). Admins
manage people and settings; an Apps Script helper handles accounts and password resets.

## Translating user questions → code

| If asked about… | It lives in… |
|---|---|
| "The songs list / search / filter" | `lib.js`: `songSearchText`, `stripAccents` (accent-insensitive search across scripts), song filter `songFilterPasses`; List.js renders the list |
| "Editing a song (parts, chords, languages)" | `lib.js` `editSong`, `toTextarea.js` (chunk editing rules), `myTransposer.js` (key wheel) |
| "Songbooks: ordering, sections, readings, song status" | `lib.js` songbook-edit section (`bind_songbook_edit`, `makeSongbookSortable`) |
| "Comments on songs" | `db.js` `addComment`, `loadSongbookComments` (`c_` docs; rules in `database/validate.js`) |
| "Favorites / Trash / Categories" | `db.js` `toggleFavorite`, `listTrash`, `restoreFromTrash`; categories doc, `lib.js` `editCategories` |
| "Export / printing a songbook to PDF" | `lib.js` export form (`prepExport`, `read_config_form`) → `generatePdf` → `pdfformatter.js` (layout engine) |
| "Presenting (the projector view)" | `presentation.js` (+ `presentation.html`); keyboard shortcuts in `processKey` |
| "Live: sharing a presentation to other devices / QR code / followers" | `presentation.js` (`startShare`, `publishLive`) + `live.js` module `Live` + `live.html`; data in the `ycanta_live` database (`database/live-validate.js`) |
| "Old versions / restoring a song" | `db.js` `showHistory`, `restoreSongRev`, `keepHistory` (`h-` docs) |
| "Backups / Restore from a backup" | `db.js` `restoreFromBackup`, `backupDifferences`; nightly job `backups/Backup.gs` |
| "Accounts, passwords, forgot-password" | `db.js` login section + `postToHelper` → `accounts-backend/Code.gs` (Apps Script) |
| "Admin panel (people, roles)" | `db.js` `loadAllUsers`, `addChurchPerson`, `changeUserPassword` |
| "The Help pages" | `help.js` — `HELP_SECTIONS` is the user-facing copy; update it for UX changes |
| "Importing songs" | `import.js` (`importSongV1`, `importSongV2`) |
| "Bible readings / passages" | `bible.js` module `Bible`; text files in `bible/<translation>/`, rebuilt with `node bible/build.mjs` |
| "Analytics / stats" | `analytics.js` (client queue) → `analytics-backend/Analytics.gs` |
| "Offline mode / install / updating the app" | `sw.js` (service worker; bump `CACHE_VERSION` per release), offline strip in `db.js` |
| "Sync problems / conflicted copies" | `db.js` `setUpSyncHandler`, `reconnectSync`, `dbChanges()` |
| "Linked songs in other languages (version groups)" | `db.js` `linkVersions`, `findVersions`, `findSpanishSongs` (`v-` docs) |

## Vocabulary

- **chunk** — a verse/chorus/bridge block of a song's text. Parts are typed, reorderable.
- **songbook** — an ordered list of songs, sections and Bible readings; the built-in
  `sb-allSongs` and `sb-favoriteSongs` are special.
- **version group** — records linking the same song in other languages/lengths (`v-` docs).
- **church database** — one CouchDB database per church (`window.dbName`), e.g. `canaan`.
- **the helper** — the Apps Script accounts web app (`accounts-backend/`).
- **Live** — the shared-presentation feature; followers open `live.html`, no account needed.
- `#NN` in comments = issue numbers in the project tracker.

## Pages in this wiki

- [Architecture](Architecture.md) — pages, script order, sync, service worker
- [Data model](Data-model.md) — doc prefixes, roles, save rules, sync details
- [Backends](Backends.md) — Apps Script projects and the bible data build
- [Testing](Testing.md) — running the tests locally
