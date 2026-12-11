# Data model

Everything is a CouchDB/PouchDB document. Identity is the `_id` prefix; **`dbChanges()`
in `db.js` is the change router** that dispatches on prefixes. When adding
a new document kind, say what the server will accept in `database/validate.js`, add a
branch in `dbChanges()` if the UI should react, and a label in `backupItemKind()`.
`canEdit()` only covers songs and songbooks. `categories` is not special-cased in
`dbChanges()` today (a change just logs); `settings` only redraws the Bible's row
(`showBibleRow`).

## Document id prefixes & shapes

| Prefix | Kind | Key fields / notes |
|---|---|---|
| `s-<name or timestamp>` | Song | `title`, `content`: `[[{type}, [lineHTML, …]], …]` (chords are `<c>` tags in line HTML), `authors`: `[…]`, `scripture_ref`: `[…]`, `categories`: `[…]`, `key`, `copyright`, `cclis`, `introduction`, `chords` (`'chords'` or `''`), `yt` (count or `''`), optional `langs`: `['es', …]`, `added`/`addedBy`, `edited`/`editedBy` |
| `sb-<name or timestamp>` | Songbook | `title`, `songrefs` (a song is `{id: 's-…', status}`, a section `{id: 'section', title}`, a reading `{id: 'reading', ref}`), `showStatus`, `showComments`, `added`/`addedBy`, `edited`/`editedBy`. `status` is `n` new, `a` approved, `r` rejected. A row has a `key` only if one was set for it (#65, tabled); loading uses the song's own `key`. Saves used to write `key: 'Am'` on every song row and `comments: ['Hi']` on songs added from the editor, as placeholders nothing read: saving now drops them, and older songbooks may still have them (#163). Built-ins `sb-allSongs`, `sb-favoriteSongs` and `sb-bible` (the Bible, #160) are never saved; `sb-new-songbook` is transient |
| `u-<username>` | User profile doc | profile/settings (`saveUserSettings`) |
| `cfg-<item id><user id>` or `cfg-<item id><user id>:<name>` | Export setup (format) | per-user PDF format, named when saved as a format (`createExportCfg`, `saveExport`). The item id is the exported doc's `_id`; readings export as `s-reading`, so one saved format serves all Bible readings (the reading branch of `hashchanged()` in `index.html`) |
| `v-<time><rand>` | Version group | links the same song in other languages/lengths; `songs: { "<song id>": "<who added it>" }`; a song is in at most one group (issues #90/#117) |
| `h-<doc id>\|<rev 6 digits>-<hash>` | Kept old version | history copy saved before replacing a song/songbook (#138). Upload-only: `SYNC_OPTIONS` selector in `db.js` excludes `^h-`; the "Old versions" window reads a doc's range from the server |
| `c_<songbook>_<song>\|<when>` | Comment | per-comment doc (older legacy docs used `c_<songbook>_<song>` with a `comments` array); removed comments keep the doc with words cleared and `removed: {by, date}` |
| `categories` | Category list | church-wide `{ _id: 'categories', categories: […] }` |
| `settings` | Church settings | `{ lang, bible, bibleList, presentationStyle }` — the usual language of songs, the church's Bible translation (presentations and the Bible list use it), whether the Bible shows in the Songbooks list (`false` hides it; missing means shown), and the style every presentation starts in (a built-in's name, `plain` or `calm`, or a `style-` id; #169). Church admins only, by the catch-all in `validate.js` (there is no named rule for this id). In `dbChanges()`, a change redraws the Bible's row (`showBibleRow`) |
| `style-<time><rand>` | Presentation style (#169) | `{ type: 'style', v, name, basedOn, values, css, updatedBy, updatedAt }`: `basedOn` is a built-in (`plain`, `calm`), `values` only what the style changes from it (the settings in `presstyle.js` `STYLE_SETTINGS`), `css` the church admin's custom CSS. `v` is `STYLE_VERSION`; `upgradeStyle()` brings older ones up. Church admins only, by the catch-all. Saved from a presentation (`saveStyleForChurch`) or brought in from a file in Admin (`importStyle`) |
| `bg-<time><rand>` | The church's picture (#169) | `{ type: 'background', name, addedBy, addedAt }` with the image as the attachment `file`. A style picks it by id (`backPicture`, `stillPicture`, `frontPicture`). Church admins only |
| `font-<time><rand>` | The church's font (#169) | `{ type: 'font', name, addedBy, addedAt }` with the font file (up to 1 MB) as the attachment `file`. A style picks it by id (`wordFont`). Church admins only |
| live DB `ycanta_live`: `set:CODE`, `part:CODE:N`, `now:CODE`, `lead:CODE:name`, `sug:CODE:id` | Live sharing | each share = title/settings/order + songs split into <700 KB parts + current slide. `part:CODE:999` holds the church's font the style uses, if any, so phones following show it (#169) |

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
