# Data model

Everything is a CouchDB/PouchDB document. Identity is the `_id` prefix; **`dbChanges()`
in `db.js` is the change router** that dispatches on prefixes. When adding
a new document kind, say what the server will accept in `database/validate.js`, add a
branch in `dbChanges()` if the UI should react, and a label in `backupItemKind()`.
`canEdit()` only covers songs and songbooks. `categories` is not special-cased in
`dbChanges()` today (a change just logs); `settings` redraws the Bible's row
(`showBibleRow`) and the Listen button (`refreshListen`).

## Document id prefixes & shapes

| Prefix | Kind | Key fields / notes |
|---|---|---|
| `s-<name or timestamp>` | Song | `title`, `content`: `[[{type}, [lineHTML, …]], …]` (chords are `<c>` tags in line HTML), `authors`: `[…]`, `scripture_ref`: `[…]`, `categories`: `[…]`, `key` (the key it is sung in, and its chords are saved in that key), optional `capo` (the fret guitarists put a capo on, 1 to 11, #176; before it, people wrote it into `key`, like `"F (D capo 3)"`: `Transposer.splitCapoKey` in `myTransposer.js` turns those into `key` and `capo` on import, and `database/convert-capo-keys.mjs` does it once for a church's saved songs), `copyright`, `cclis`, `introduction`, `chords` (`'chords'` or `''`), `yt` (count or `''`), optional `langs`: `['es', …]`, `added`/`addedBy`, `edited`/`editedBy` |
| `sb-<name or timestamp>` | Songbook | `title`, `songrefs` (a song is `{id: 's-…', status}`, a section `{id: 'section', title}`, a reading `{id: 'reading', ref}`), `showStatus`, `showComments`, `added`/`addedBy`, `edited`/`editedBy`. `status` is `n` new, `a` approved, `r` rejected. A row has a `useKey` (the key this songbook sings the song in) and a `capo` (its fret here, `0` for no capo) only if they were set for it, in the songbook's Edit or with "Keep … for this songbook" in the song view (#177). They belong to the row, like `video`. The song view, the PDF and the presentation use them (`bindKeyAndChords` in `lib.js`, `exportDocs`, `presentationData` in `db.js`); the song itself doesn't change. They aren't called `key` because old rows carry a placeholder `key` (below). A row has a `video` (an 11-character YouTube id) only if one was picked for it in the songbook's Edit: songbook Play plays it instead of the song's first saved link. It belongs to the row, so a song listed twice can have two (#152). Saves used to write `key: 'Am'` on every song row and `comments: ['Hi']` on songs added from the editor, as placeholders nothing read: saving now drops them, and older songbooks may still have them (#163). Built-ins `sb-allSongs`, `sb-favoriteSongs` and `sb-bible` (the Bible, #160) are never saved; `sb-new-songbook` is transient |
| `u-<username>` | User profile doc | profile/settings (`saveUserSettings`): `name`, `fav_sbs`, `fav_songs`, `analytics` (`false` when the person turned analytics off; missing means on), `analyticsNoticed`, and `lastUsed`, the day they last used yCanta (`"2026-12-24"`, saved at most once a day by `noteLastUsed` in `lib.js`, each time the live sync has caught up with the server, so never over an old copy; with analytics on or off; it never goes to the analytics sheet, and only moves later). Every member of the church can read every profile, since they all sync down. The Admin users list shows `lastUsed` under each name (`lastUsedHtml` in `db.js`), and "Analytics off" to server admins. `instrument` is `"guitar"` or `"piano"` (missing means piano), from Settings' "I play: Piano / Guitar": for a guitarist, a song with a capo opens with the chords played with the capo on, and the export's Capo row starts on For guitar (`setInstrument`, `playsGuitar` in `lib.js`, #176). `adminEmails` is `false` when a church admin turned off the daily email of changes in Admin (`setAdminEmails` in `lib.js`; missing means on); the accounts helper reads it each morning (`accounts-backend/Summary.gs`, #178) |
| `cfg-<item id><user id>` or `cfg-<item id><user id>:<name>` | Export setup (format) | per-user PDF format, named when saved as a format (`createExportCfg`, `saveExport`). The item id is the exported doc's `_id`; readings export as `s-reading`, so one saved format serves all Bible readings (the reading branch of `hashchanged()` in `index.html`). The export form's `print_key` (the key a song prints in, saved only when it isn't the song's own) and `capo_chords` (`yes`: For guitar, the chords played with the capo on) are in it too (#176, #177: `exportFormatValues`, `exportForPdf` in `lib.js`) |
| `su-<username>-<year>` | Song use | one person's year: `user` (`u-<name>`), `year`, `songs: { "<song id>": { l: [days looked], u: [days used], p: [days presented] } }`, each day as the day of the year (1 is January 1st); a used day is in `l` too, and a presented day in all three; `p` is left out until a song is presented. A song is looked at after 5 seconds on screen (in front, with someone touching it in the last 2 minutes), used after a minute or when it's played, transposed, exported, starred or saved, and presented when it's in a presentation's CCLI list at the end (`presentationEnded` in `lib.js`). Presented on 3 or more days puts a song in "Used a lot" whoever presented it. Kept with analytics on or off. Saved by `SongUse.save` in `songuse.js` straight to the server, when the sync has caught up, never on the device first (two devices saving one doc through the sync could undo each other's days); `upsert` reads it again and adds when saves cross. A save that fails waits an hour before the next try (for a server that doesn't have the `su-` rule yet). Each person saves only their own; only church admins remove one (`validate.js`). It doesn't sync down to devices (`SYNC_OPTIONS` in `db.js`, like `h-`): each save would add another copy to every phone. So Restore from a backup leaves them out of its list (`backupDifferences`), like `h-`. Read by Admin's Song use (`SongUse.loadAdmin`), with songbooks and favorites |
| `v-<time><rand>` | Version group | links the same song in other languages/lengths; `songs: { "<song id>": "<who added it>" }`; a song is in at most one group (issues #90/#117) |
| `h-<doc id>\|<rev 6 digits>-<hash>` | Kept old version | history copy saved before replacing a song/songbook (#138). Upload-only: `SYNC_OPTIONS` selector in `db.js` excludes `^h-`; the "Old versions" window reads a doc's range from the server |
| `c_<songbook>_<song>\|<when>` | Comment | per-comment doc (older legacy docs used `c_<songbook>_<song>` with a `comments` array); removed comments keep the doc with words cleared and `removed: {by, date}` |
| `categories` | Category list | church-wide `{ _id: 'categories', categories: […] }` |
| `settings` | Church settings | `{ lang, bible, bibleList, recordings }` — the usual language of songs, the church's Bible translation (presentations and the Bible list use it), whether the Bible shows in the Songbooks list (`false` hides it; missing means shown), and the ids of the Bible recordings its readings can play (from `recordings/recordings.json`, #173; missing means none). Church admins only, by the catch-all in `validate.js` (there is no named rule for this id). In `dbChanges()`, a change redraws the Bible's row (`showBibleRow`) and the Listen button (`refreshListen`) |
| live DB `ycanta_live`: `set:CODE`, `part:CODE:N`, `now:CODE`, `lead:CODE:name`, `sug:CODE:id` | Live sharing | each share = title/settings/order + songs split into <700 KB parts + current slide |

## Roles, permissions & sync

Per church database, permissions live in CouchDB `_security` and are enforced by
`database/validate.js` (`_design/auth`). `canEdit()` is only the song/songbook half
(an editor, or the person in `addedBy`); comments and version groups are checked
elsewhere:

- **Server admin** (CouchDB `_admin` role): can save anything on the server.
- **Church admin** (listed in `_security.admins`): can save anything in that church.
- **Editor** (listed in `_security.editors`): any song, songbook, or category list; own comments.
- **Member** (listed in `_security.members`): own songs/songbooks (`addedBy`), own comments, own
  `cfg-`/`u-` docs, and can link/unlink their own songs in `v-` version groups.

**See [`database/README.md`](../database/README.md) as the source of truth** for detailed
save rules (comment deletion, `h-` verification, `v-` group linking rules), known
CouchDB validation limits, and the `ycanta_live` database rules (`database/live-validate.js`).

## Sync specifics

- Two-way live sync (`SYNC_OPTIONS` in `db.js`). When two edits collide, CouchDB keeps
  the losing one as a conflict revision (`GET /db/doc?conflicts=true`). There is no
  conflict screen: a save that hits one (`err.name === 'conflict'`, handled in `db.js`)
  gets the message "someone else changed it… Reload and try again" (`reportDbError()` in `lib.js`). The restore dialog does say that the other copy
  is kept as a conflict. Refused saves stay on the local device only (#139).
- Passwords/accounts: CouchDB 3 hides `_users` from regular users, so the app talks to
  the Apps Script helper (`accounts-backend/Code.gs`) via `postToHelper`. See
  [Backends](Backends.md).
