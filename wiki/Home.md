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
| "The Words / Chords / Music switch under a song's title" (#175) | `lib.js` "How a song shows" section: `songShowRowHtml` (its markup, which `loadSong` in `db.js` puts first in `<song>`), `applySongShow` (also the fallbacks: Chords on a song with no chords shows Words; Music on a song with no music, `window.Music?.has`, shows chords or words and a quiet line), `bindKeyAndShow` (the switch and the Key list). The choice (`words`, `chords` or `music`; missing means words) is kept on each device for each person, in `localStorage` under `<user id>showSongAs` (`songShowChoice`, `saveSongShow`), like dark mode, and never in the `u-` profile; Settings has the same choice (`#show_song_as`, `setSongShowSetting`). The editor has no switch |
| "A song's sheet music on screen (Music under the title), Loading the music…, the music needs fixing / the internet" (#175) | `lib.js` "Sheet music in the song column" section: `applySongShow` calls `drawSongMusic` (`Music.page` drawn by `Music.draw` into the main card's `.music-view`, zoom from `songMusicZoom`; parts drawn get `.in-music`, hidden by `#song.music .in-music` in `style.css`; a part left out because its words changed gets a `.music-note`; a part the file doesn't have just shows as words), `songMusicFallback` (chords or words with a line: offline the first time, a file that can't be read; the language line is in `applySongShow`), `clearSongMusic` (leaving Music, the editor), `watchSongMusic` (draws again on a width change of 20 px or more and on dark mode); a key pick redraws through `bindKeyAndShow`. The drawing code is `music.js` (module `Music`) |
| "Adding sheet music to a song (Add music, Download, Replace, Remove, the report and the notes on each part)" (#175) | `lib.js` "Sheet music in the song editor" section: `addMusicRow` (the row under Language, called by `editSong`), `pickEditorMusic` (`Music.fromFile`), `downloadEditorMusic`, `removeEditorMusic`; a picked file waits in `window.songEditMusic` (cleared by `editSong`, Cancel and leaving the editor) and only `prepSaveSong` hands it to `saveSong` (`db.js`). The report and each part's notes are `refreshMusicMarks` over `Music.check` on `currentEditorContent()`, again a moment after typing, a part's type change, a drag or a language change (`scheduleMusicMarks`); `musicPartNotes` words them. Save rule: `database/validate.js` |
| "Songbooks: ordering, sections, readings, song status" | `lib.js` songbook-edit section (`bind_songbook_edit`, `makeSongbookSortable`) |
| "Comments on songs" | `db.js` `addComment`, `loadSongbookComments` (`c_` docs; rules in `database/validate.js`) |
| "Favorites / Trash / Categories" | `db.js` `toggleFavorite`, `listTrash`, `restoreFromTrash`; categories doc, `lib.js` `editCategories` |
| "Export / printing a songbook to PDF" | `lib.js` export form (`prepExport`, `read_config_form`) → `generatePdf` → `pdfformatter.js` (layout engine). Hindi and Arabic letters (#161): the Noto fonts in `fonts/`, loaded by `load_script_fonts`; lines with them are laid out by `script_layout` (Arabic right to left) and drawn by `draw_script_text`; text without them goes the old way |
| "Sheet music in a PDF songbook (the export's Music: Hide / Show)" (#175) | `lib.js` "Sheet music in the PDF" section: `generatePdf` numbers each PDF asked for (`pdfMusic.run`) and sends `exportForPdf` (the music files taken out); `drawPdfMusic` answers the worker's `music-width` question with `Music.pdf` per song; `exportMusicNote` is the line under Download when songs print as words. `pdfformatter.js` "Sheet music" section: `add_music` (asks, loads `music-libs/svg-to-pdfkit-0.1.8.js` once), `MusicSystem` (one line of music, placed by `parse_song`, sized in `calc_heights`, drawn by `draw_music` in `format_page`). The row is `#export_music_row` in `index.html`, shown by `prepExport` only when something has music |
| "Presenting (the projector view)" | `presentation.js` (+ `presentation.html`); keyboard shortcuts in `processKey` |
| "Sheet music in a presentation (the m key, Music in Help & Settings)" (#175) | `presentation.js` "Sheet music on screen" section: `toggleMusic` (main screen and mirrors), `showMusic` (puts the drawing in place of the words after `showChunk`), `musicSlides` (finds the biggest size that fits, else splits a part over slides at a line of music), `musicStep` (Space and arrows step those slides first), `wholeSongHtml` (the whole song's music on `w`). The frame borrows the app's `Music` and `db` through `window.parent` (`musicApi`, `musicDoc`); `presentationData` in `db.js` only says `music: true`, so the file stays out of the presentation's data, its Download file and Live. Styles are the `.music-part` rules in `presentation.html` |
| "Live: sharing a presentation to other devices / QR code / followers" | `presentation.js` (`startShare`, `publishLive`) + `live.js` module `Live` + `live.html`; data in the `ycanta_live` database (`database/live-validate.js`). Followers suggesting songs (#167/#168): `Live.suggest` sends one; the leader's card is `renderSuggestions`, `answerSuggestion` and `addSuggested` in `presentation.js` |
| "Old versions / restoring a song" | `db.js` `showHistory`, `restoreSongRev`, `keepHistory` (`h-` docs) |
| "Backups / Restore from a backup" | `db.js` `restoreFromBackup`, `backupDifferences`; nightly job `backups/Backup.gs` |
| "Accounts, passwords, forgot-password" | `db.js` login section + `postToHelper` → `accounts-backend/Code.gs` (Apps Script) |
| "Admin panel (people, roles, church language, Bible)" | `db.js` `loadAllUsers`, `addChurchPerson`, `changeUserPassword`; church language, the presentation Bible, whether the Bible shows in Songbooks and which Bible recordings are on are the `settings` doc (`setChurchLang`, `setChurchBible`, `setChurchBibleList`, `setChurchRecording`; the Bible card's summary is `showChurchBibleNote`) |
| "The Help pages" | `help.js` — `HELP_SECTIONS` is the user-facing copy; update it for UX changes |
| "Importing songs" | `import.js` (`importSongV1`, `importSongV2`) |
| "Bible readings / passages" | `bible.js` module `Bible`; text files in `bible/<translation>/`, rebuilt with `node bible/build.mjs` |
| "The Bible in the Songbooks list, its chapters and its search" | `bible-list.js` module `BibleList` (`open`, `search`); `loadSongbook` opens it for `sb-bible`; its row is `showBibleRow` in `db.js`. The same search finds verses by their words in a reading's box in the songbook editor: `BibleList.verses`, shown by `readingChoices` in `lib.js` (`editReading`), and after `v:` in the presentation's search box (`searchVerses` in `presentation.js`, which reaches the app's `window.BibleList` from its frame) |
| "The YouTube player, Up next, songbook Play" | `lib.js` player section: `loadSongPlayer` (a song's ▶), `addSongToQueue` ("+ Up next"), `playerQueue`/`drawUpNext`, `searchMoreVideos`; `playSongbook` and the Edit video picker `pickRowVideo` (a row's `video`, saved by `saveSongbook` in `db.js`). Searches go through `searchYouTube` → `analytics-backend/Youtube.gs` (#151, #152) |
| "Listen to a Bible chapter, the lit verse, Follow along" | `lib.js` "Listening along" section (`showListen`, `listenTo`, `followListen`, `followAlong`; tapping a verse or changing chapter moves the reader: `moveListen`, `listenAlong`; the player's ⏮ ⏭ by chapter: `listenStep`) over `recordings.js` module `Recordings`; the timings are `recordings/<id>.json`, built by `node recordings/build.mjs` (#173). See [Architecture](Architecture.md#bible-recordings-173) |
| "Analytics / stats" | `analytics.js` (client queue) → `analytics-backend/Analytics.gs` |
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
