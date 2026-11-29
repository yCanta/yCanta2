# Backends (all outside the browser)

## One CouchDB server, three databases per church + live

- One database per church (e.g. `canaan`), save rules from `database/validate.js`.
- `ycanta_live` — the Live sharing database; rule in `database/live-validate.js`
  (anyone reads, only signed-in users share, only the share's owner changes/ends it).
- `_users` — locked down by CouchDB 3; the app works through the accounts helper.

## `accounts-backend/` — the accounts helper (Apps Script)

`Code.gs` is a web app bound to the **yCanta Server** Google Sheet. The app calls it
via `postToHelper` in `db.js` (endpoint in `window.accountsURL`). What it does:

- Lets a church admin create accounts / reset passwords **for their own church only**
  (checks `_security` with the admin's own session; resets need `created_for` match).
- Own-account requests: `getEmail`, `changeOwnPassword`, `startEmail`/`confirmEmail`
  (signed `email_sig`), `clearEmail`.
- "Forgot password": `requestReset`/`confirmReset` — one-time 8-char codes, hashed,
  20-minute expiry, rate limits.

`local-shim.mjs` fakes the Apps Script services for Node; `serve-local.mjs` runs it at
`http://localhost:8790` (sent mail is viewable at `/mail`); `test-local.mjs` tests it
against the local CouchDB. Setup/config details in `accounts-backend/README.md`.

## `backups/` — nightly backups (Apps Script, separate project on purpose)

`Backup.gs` runs nightly: one gzipped JSON per church into a Drive folder, keeps 14
days + first backup of each of the last 12 months. Covers **everything**, unlike the
`h-` docs (which cover only songs/songbooks). Restore happens **in the app**:
Admin → "Restore from a backup" → `restoreFromBackup`/`backupDifferences` in `db.js`;
a server admin can copy a whole backup back into a fresh database. Note the
`.gitignore`d `database/.admin-pass` — local-test admin password, never commit it.

## `analytics-backend/` — usage stats (Apps Script)

`Analytics.gs` + `Server.gs` + `Youtube.gs` written into a Google Sheet (tabs:
Sessions, Events, Dashboard, YouTube). Client side is `analytics.js`, which queues
events in localStorage (cap 500 events / 50 sessions) and posts to
`window.analyticsURL`; users can switch it off (`setAnalytics` in lib.js). Accepts
both old- and new-format log payloads so app and backend can deploy in either order.

## `bible/` — Bible text data

Built by `node bible/build.mjs`, which fetches public-domain translations (BSB, WEB,
KJV) and writes one JSON per book: `bible/<ID>/<BOOK>.json` shaped
`{id, c: [[verse, …], …]}`, plus `books.json` and `translations.json`. Served
statically with the app and cached in the service worker's `BIBLE_CACHE`. `bible.js`
(module `Bible`) parses references like `Ps 95:1,2` using its `ALIASES` and renders
passages in the presenter.
