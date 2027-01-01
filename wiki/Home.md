# yCanta2 wiki — Home

Function-level index and domain vocabulary for agents. See [`AGENTS.md`](../AGENTS.md)
for ground rules and the file-level map, and the other wiki pages for
[Architecture](Architecture.md), [Data model](Data-model.md), [Backends](Backends.md),
and [Testing](Testing.md).

## Translating user questions → code

| If asked about… | It lives in… |
|---|---|
| "The songs list / search / filter" | `lib.js`: `songSearchText`, `stripAccents` (accent-insensitive search across scripts); the search rule itself is `searchPieces`/`searchTerms`/`searchFinds`, run for every list's box by `newSearchList`/`runListSearch`; rows keep their search text folded by `foldForSearch` when they're made (`songSearchFolded`, `mapSongbookRowToValue`) (section headers kept by `settleHeaders`); song filter `songFilterPasses`; List.js only draws the list |
| "Editing a song (parts, chords, languages)" | `lib.js` `editSong`, `toTextarea.js` (chunk editing rules), `myTransposer.js` (key wheel) |
| "Keys, the capo, printing or presenting in another key" | `myTransposer.js` module `Transposer`: the song view's key list and capo frets (`window.Transposer`, set up by `bindKeyAndChords` in `lib.js`), `songIn` (a copy of a song with its chords moved, for the PDF and the projector), `keyLabel` ("D · Capo 3 (F)"), `splitCapoKey` (old "F (D capo 3)" keys). A songbook's key for a song: `pickRowKey` and `keepSongbookKey` in `lib.js`. Export: `setupExportKeys`, `exportForPdf`, `exportKeyNote` in `lib.js`. Presenting: the Capo chords section of `presentation.js` (`toggleCapo`, key K) (#176, #177) |
| "Songbooks: ordering, sections, readings, song status" | `lib.js` songbook-edit section (`bind_songbook_edit`, `makeSongbookSortable`) |
| "Comments on songs" | `db.js` `addComment`, `loadSongbookComments` (`c_` docs; rules in `database/validate.js`) |
| "Favorites / Trash / Categories" | `db.js` `toggleFavorite`, `listTrash`, `restoreFromTrash`; categories doc, `lib.js` `editCategories` |
| "Export / printing a songbook to PDF" | `lib.js` export form (`prepExport`, `read_config_form`) → `generatePdf` → `pdfformatter.js` (layout engine). Hindi and Arabic letters (#161): the Noto fonts in `fonts/`, loaded by `load_script_fonts`; lines with them are laid out by `script_layout` (Arabic right to left) and drawn by `draw_script_text`; text without them goes the old way. Layout steps: `parse` → `lay_out` (`calc_heights` measures, `paginate` puts things on pages) → the print layout's `page_order` → `format_page` draws. Auto, the fewest pages (#180): `auto_fit` tries text sizes, margins and columns with `lay_out`, and centers one column (`widest_line`, `kept_lines`); "no page turn in a song" and moving songs to fill gaps are in `paginate` (each print layout's `same_view` says which pages are seen together; songs keep to their section, and `calc_heights` puts each section's heading on its first song); the worker's 'order' message gives the new order, and `saveExportOrder` in `lib.js` saves it to the songbook when someone presses the button |
| "Presenting (the projector view)" | `presentation.js` (+ `presentation.html`); keyboard shortcuts in `processKey` |
| "Live: sharing a presentation to other devices / QR code / followers" | `presentation.js` (`startShare`, `publishLive`) + `live.js` module `Live` + `live.html`; data in the `ycanta_live` database (`database/live-validate.js`). Followers suggesting songs (#167/#168): `Live.suggest` sends one; the leader's card is `renderSuggestions`, `answerSuggestion` and `addSuggested` in `presentation.js` |
| "Old versions / restoring a song" | `db.js` `showHistory`, `restoreSongRev`, `keepHistory` (`h-` docs) |
| "Backups / Restore from a backup" | `db.js` `restoreFromBackup`, `backupDifferences`; nightly job `backups/Backup.gs` |
| "Accounts, passwords, forgot-password" | `db.js` login section + `postToHelper` → `accounts-backend/Code.gs` (Apps Script) |
| "The daily email to church admins (songs added, deleted, edited; people)" | `accounts-backend/Summary.gs` (`sendAdminSummaries`, `summarizeChanges`), run by a daily trigger in the accounts helper's project; the Admin panel's switch is `setAdminEmails` in `lib.js` (`adminEmails` on the profile) (#178) |
| "Admin panel (people, roles, church language, Bible)" | `db.js` `loadAllUsers`, `addChurchPerson`, `changeUserPassword`; church language, the presentation Bible, whether the Bible shows in Songbooks and which Bible recordings are on are the `settings` doc (`setChurchLang`, `setChurchBible`, `setChurchBibleList`, `setChurchRecording`; the Bible card's summary is `showChurchBibleNote`) |
| "The Help pages" | `help.js` — `HELP_SECTIONS` is the user-facing copy; update it for UX changes |
| "Importing songs" | `import.js` (`importSongV1`, `importSongV2`) |
| "Bible readings / passages" | `bible.js` module `Bible`; text files in `bible/<translation>/`, rebuilt with `node bible/build.mjs` |
| "The Bible in the Songbooks list, its chapters and its search" | `bible-list.js` module `BibleList` (`open`, `search`); `loadSongbook` opens it for `sb-bible`; its row is `showBibleRow` in `db.js`. The same search finds verses by their words in a reading's box in the songbook editor: `BibleList.verses`, shown by `readingChoices` in `lib.js` (`editReading`), and after `v:` in the presentation's search box (`searchVerses` in `presentation.js`, which reaches the app's `window.BibleList` from its frame) |
| "The YouTube player, Up next, songbook Play" | `lib.js` player section: `loadSongPlayer` (a song's ▶), `addSongToQueue` ("+ Up next"), `playerQueue`/`drawUpNext`, `searchMoreVideos`; `playSongbook` and the Edit video picker `pickRowVideo` (a row's `video`, saved by `saveSongbook` in `db.js`). Searches go through `searchYouTube` → `analytics-backend/Youtube.gs` (#151, #152) |
| "Listen to a Bible chapter, the lit verse, Follow along" | `lib.js` "Listening along" section (`showListen`, `listenTo`, `followListen`, `followAlong`; tapping a verse or changing chapter moves the reader: `moveListen`, `listenAlong`; the player's ⏮ ⏭ by chapter: `listenStep`) over `recordings.js` module `Recordings`; the timings are `recordings/<id>.json`, built by `node recordings/build.mjs` (#173). See [Architecture](Architecture.md#bible-recordings-173) |
| "Analytics / stats" | `analytics.js` (client queue) → `analytics-backend/Analytics.gs`. The day each person last used yCanta is not analytics: it is `lastUsed` on their profile (`noteLastUsed` in `lib.js`, shown by `lastUsedHtml` in `db.js`) |
| "Which songs a church uses (Admin, Song use)" | `songuse.js` module `SongUse`: the look timer on each open song, `used()` (called when a song is played, transposed, exported, starred or saved), `presented()` (from `presentationEnded`), `save()` (from the sync in `setUpSyncHandler`, into `su-` docs on the server), and the Admin page `loadAdmin()` |
| "Offline mode / install / updating the app" | `sw.js` (service worker; bump `CACHE_VERSION` per release). Offline state: `db.js` sets `html.offline`; the banner text and look are in `style.css` (`html.offline::after`) |
| "Sync problems / conflicted copies" | `db.js` `setUpSyncHandler`, `reconnectSync`, `dbChanges()` |
| "Linked songs in other languages (version groups)" | `db.js` `linkVersions`, `findVersions`, `findSpanishSongs` (`v-` docs) |

## Vocabulary

- **chunk** — a verse/chorus/bridge block of a song's text. Parts are typed, reorderable.
- **songbook** — an ordered list of songs, sections and Bible readings; the built-in
  `sb-allSongs` and `sb-favoriteSongs` are special, and `sb-bible` is the Bible to read and search (#160).
- **version group** — records linking the same song in other languages/lengths (`v-` docs).
- **church database** — one CouchDB database per church (`window.dbName`), e.g. `canaan`.
- **the helper** — the Apps Script accounts web app (`accounts-backend/`).
- **Live** — the shared-presentation feature; followers open `live.html`, no account needed.
- `#NN` in comments = issue numbers in the project tracker.
