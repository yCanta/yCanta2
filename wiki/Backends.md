# Backends (all outside the browser)

Each backend directory has its own `README.md` with full setup, deployment, security
rules, and testing instructions — treat those READMEs as the source of truth.

## CouchDB (`database/`)

- One database per church (e.g. `canaan`), save rules in `database/validate.js`.
- `ycanta_live` — server-wide Live sharing database; save rules in
  `database/live-validate.js`.
- `_users` — locked down by CouchDB 3; managed via the accounts helper.
- **Details & server setup**: [`database/README.md`](../database/README.md).

## `accounts-backend/` — the accounts helper (Apps Script)

`Code.gs` is a web app bound to the **yCanta Server** Google Sheet, called via
`postToHelper` in `db.js` (`window.accountsURL`). Handles church-admin account creation
and password resets (scoped to their church via `created_for`), self-service password
changes, signed recovery emails (`email_sig`), and one-time forgot-password codes.

A second file, `Summary.gs`, sends each church's admins one **daily email of changes**
together (#178):
songs added, deleted, put back and edited (who, and how many times, from the `h-` docs'
`replacedBy`, counting only copies whose revision is in the song's `_revisions` and already
replaced, since members can add `h-` docs outside the app), and people added, removed or
moved to another level (from comparing `_security` with the copy it noted). It reads
`_changes` from where it stopped (Script Property `SUMMARY_<church>`), links songs at
`APP_URL_<church>` or `https://login.ycanta.com/`, sends to admins' confirmed recovery emails (`trustedEmail`),
and skips an admin whose profile says `adminEmails: false` (the Admin panel's switch,
`setAdminEmails` in `lib.js`). It runs from a daily trigger, never from the web app.

- Local dev/test: `local-shim.mjs`, `serve-local.mjs` (`http://localhost:8790`, mail at
  `/mail`), `test-local.mjs`, `test-summary-local.mjs` (the daily email).
- **Details & setup**: [`accounts-backend/README.md`](../accounts-backend/README.md).

## `backups/` — nightly backups (Apps Script)

`Backup.gs` runs nightly in a separate Apps Script project: writes one gzipped JSON per
church to Google Drive (retains 14 days + 12 monthly backups), covering all docs,
`_security`, and design docs. Restoring happens in the app under **Admin → Restore from
a backup** (`restoreFromBackup`/`backupDifferences` in `db.js`). Note:
`database/.admin-pass` is gitignored for local testing — never commit it.

- **Details & setup**: [`backups/README.md`](../backups/README.md).

## `analytics-backend/` — usage stats & YouTube search (Apps Script)

`Analytics.gs`, `Server.gs`, and `Youtube.gs` write to a Google Sheet (Sessions, Events,
Dashboard, YouTube tabs) and answer the app's keyless YouTube searches (#151). Client
side is `analytics.js`, which queues events in `localStorage` and posts to
`window.analyticsURL` (toggled via `setAnalytics` in `lib.js`).

- **Details & deploy steps**: [`analytics-backend/README.md`](../analytics-backend/README.md).

## `bible/` — Bible text data

Built by `node bible/build.mjs`, which fetches public-domain translations (BSB, WEB,
KJV) and writes one JSON per book: `bible/<ID>/<BOOK>.json` shaped
`{id, c: [[verse, …], …]}`, plus `books.json` and `translations.json`. A chapter's
verse count in `books.json` is the most any translation has (the WEB's Romans 14 runs to
26). Served
statically and cached in `sw.js`'s `BIBLE_CACHE`. A test copy opened through githack
(`raw.githack.com/yCanta/yCanta2/<branch>/`) reads them from `raw.githubusercontent.com`
for that branch instead, since githack was slow to send them (`startingBase` in `bible.js`);
those aren't kept offline by `sw.js`, which only caches its own site's files. `bible.js` (module `Bible`) parses
references like `Ps 95:1,2` using its `ALIASES` and renders passages in the presenter.
