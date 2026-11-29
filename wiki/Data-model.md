# Data model

Everything is a CouchDB/PouchDB document. Identity is the `_id` prefix; **`dbChanges()`
in `db.js` (~line 344) and `backupItemKind` are the two places that dispatch on
prefixes** — add a new kind in both, plus `database/validate.js` (what the server will
accept) and `lib.js` `canEdit()` (what the UI claims).

## Document id prefixes

| Prefix | Kind | Notes |
|---|---|---|
| `s-<name>` | Song | text with typed parts (chunks), chords, `langs` list (2-letter codes, optional) |
| `sb-<name or timestamp>` | Songbook | ordered songs, sections, readings. `sb-allSongs` / `sb-favoriteSongs` are built-in and must never be saved; `sb-new-songbook` is transient |
| `u-<username>` | User profile doc | profile/settings (`saveUserSettings`) |
| `cfg-…` | Export setup | per-user PDF config (`createExportCfg`, `saveExport`) |
| `v-<time><rand>` | Version group | links the same song in other languages/lengths; `songs: { "<song id>": "<who added it>" }`; a song is in at most one group (issues #90/#117) |
| `h-<doc id>\|<rev 6 digits>-<hash>` | Kept old version | history copy saved before replacing a song/songbook (#138). Upload-only: sync selector excludes `^h-`; the "Old versions" window reads a doc's range from the server |
| `c_<songbook>_<song>` | Comments | older shape: one doc with a `comments` list. New ones are per-comment: `c_<songbook>_<song>\|<when>`; removed comments are blanked with `removed: {by, date}`, never deleted except by church admins |
| `categories` | Category list | church-wide doc |
| live DB `ycanta_live`: `set:CODE`, `part:CODE:N`, `now:CODE`, `lead:CODE:name`, `sug:CODE:id` | Live sharing | each share = title/settings/order + songs split into ~700 KB parts (server nginx rejects >1 MB uploads) + current slide |

## Roles & permissions

Per church database, via CouchDB `_security` — mirrored client-side by `lib.js`
`canEdit()` and enforced server-side by `database/validate.js` (the
`validate_doc_update` design doc, stored as `_design/auth`):

| Who | How known | Can save |
|---|---|---|
| Server admin | CouchDB server admin | anything |
| Church admin | name in `_security.admins` | anything in that church |
| Editor | name in `_security.editors` | any song/songbook + categories; own comments |
| Member | name in `_security.members` | own songs/songbooks (`addedBy`), own comments, own `cfg-`/`u-` docs |

Rules the server enforces that the UI should respect: members can join their own song
to a version group but can't start one with someone else's song; comments are
self-service except church-admin removal; refused saves stay on the device only
(issue #139).

Known limits (documented in `database/README.md`): a crafted sync-branch revision can
override the visible version of someone else's song (original kept as a conflict), and
`v-` docs can't be verified against other docs.

## Sync specifics

- Two-way live sync, `SYNC_OPTIONS` in `db.js` — the selector excludes `h-` docs
  (upload-only) so old versions never bloat other devices.
- Conflicts: CouchDB keeps them; the app surfaces them rather than losing data.
- Passwords/accounts: CouchDB 3 hides `_users` from regular users, so the app talks to
  the Apps Script helper (`accounts-backend/Code.gs`) via `postToHelper` — password
  resets, recovery email, etc. See [Backends](Backends.md).
