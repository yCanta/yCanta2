# Testing

No test framework — plain `node tests/<name>.mjs` scripts. Nothing needs npm.

## What the tests need first

1. **A local CouchDB** at `127.0.0.1:5984` (CouchDB 3.3.3 matches the live server).
2. **Seed it once per session**: `node database/seed-local-church.mjs`
   — creates database `church_a`, the save rules, categories, sample songs
   (`s-eddie-1`, …) and users alice (church admin), eddie (editor), vera / vic / leo
   (members), and olly. Passwords are `local-test-<name>`. olly is a CouchDB user who
   is **not** on the church list — the outsider `database/test-rule.mjs` must refuse.
   leo still has an old `church_a-editor` tag; it no longer counts. Helper functions
   live in `database/lib.mjs`.
3. Each test script starts its **own static file server on localhost:8765** if the
   port is free (CouchDB's local CORS config allows only that origin; see
   `database/setup-local-cors.mjs`).

## How the browser tests drive the browser

No puppeteer/playwright. Each script launches a real Chrome/Brave/Edge itself
(`BROWSER` env var to choose) with `--remote-debugging-port=9333/…` and talks raw
CDP over the `/json/list` WebSocket. `SHOW=1` makes it visible, `QUICK=1` skips the
phone-size pass in `app-local.mjs`.

## The test files

| File | What it does |
|---|---|
| `tests/app-local.mjs` | Full click-through as alice: login, songs, songbooks; any page error fails |
| `tests/ux-local.mjs` | UX-audit behaviors (Help overlay, menus, undo, export cards, icons) |
| `tests/live-local.mjs` | Live sharing end-to-end: presenter tab + follower tab on `live.html` |
| `tests/live-demo.mjs` | Manual 3-window demo, stays open — not a regression test |
| `tests/screens-local.mjs` | `node tests/screens-local.mjs shoot <folder>` / `compare <before> <after>` — screenshot regression at every screen size |
| `tests/space-order.mjs` | Unit test, **no browser/CouchDB**: extracts `spaceTarget`/`chorusTarget` from `presentation.js` source and checks part order |
| `tests/chords.mjs` | Unit test, **no browser/CouchDB**: chords at the end of a line, through the PDF parser, `word_wrap`, the editor's save, and every song in `Public Domain.json` |
| `tests/fab-fit.html` | Standalone visual harness for checking floating action button layout across screen widths |

Backend-adjacent tests (need the same seeded CouchDB):

- `database/test-live.mjs` — the `ycanta_live` save rule (`live-validate.js`).
- `database/test-rule.mjs` — every save rule as every user kind; **deletes and
  recreates `church_a`**, so never point it at the live server. Run with
  `COUCH_ADMIN_PASS=… node database/test-rule.mjs`.
- `accounts-backend/test-local.mjs` and `backups/test-local.mjs` — run their `.gs`
  code unchanged in Node via shims; backups writes to `backups/local-test-output/`
  (gitignored). Seed first: `node database/seed-local-church.mjs && node backups/test-local.mjs`.

## The full run before a production push

Run once, in this order. The order matters: the rule test leaves documents behind that make
the app test time out, so reseed where shown.

1. `COUCH_ADMIN_PASS=… node database/test-rule.mjs`
2. `node database/test-live.mjs`
3. `node database/seed-local-church.mjs`
4. `node backups/test-local.mjs`
5. `node database/seed-local-church.mjs`
6. `node tests/app-local.mjs`
7. `node database/seed-local-church.mjs`
8. `node tests/ux-local.mjs`
9. `node tests/live-local.mjs`
10. `node tests/space-order.mjs` and `node tests/chords.mjs`

Every step should end with 0 failed. A single failure that passes on a rerun is worth a
note in the release message, not a silent retry.

## Try the app by hand: local test instance (development only)

**This is a test tool, not a setup script for a real church.** It creates public
test users with public passwords, deletes and recreates a database, and runs
everything on localhost. Never point it at a live server and never expose it to a
network.

```sh
node tests/test-instance.mjs            # fresh test_church, seeded from Public Domain.json
node tests/test-instance.mjs --reuse    # keep the last test database; edits survive a restart
```

It brings up a throwaway instance and opens the browser on the login page with
`test_church (remote)` already selected:

- runs its **own** CouchDB container (`ycanta-test-couch`) on
  `http://127.0.0.1:15984`, with its own volume; it never borrows a CouchDB it
  did not start. Port 5984 is left for the automated tests (`church_a`);
- creates `test_church` and fills it with the songs and songbook from
  `Public Domain.json`;
- creates the usual local test users and the church lists;
- serves the app on `http://localhost:8765` and the accounts helper on
  `http://localhost:8790` (sent mail is readable at `/mail`);
- prints the URL and the logins below.

If port 15984 is already taken, the script stops with a message instead of using
whatever is there; choose another port with `--couch-port <n>`.

Press **Ctrl-C** to stop what the script started. Its CouchDB container is
stopped and removed; the `ycanta-test-couch-data` volume stays, so `--reuse`
still finds the last database. A CouchDB you pointed at with `--couch` is left
alone.

| User | Password | Who they are |
|---|---|---|
| `alice` | `local-test-alice` | church admin |
| `eddie` | `local-test-eddie` | editor |
| `vera`, `vic` | `local-test-vera`, `local-test-vic` | members |
| `leo` | `local-test-leo` | member; old editor tag no longer counts |
| `olly` | `local-test-olly` | CouchDB user, **not** on the church list |
| `maker` | `local-test-maker` | accounts helper only |

Useful options: `--db <name>` (must contain `test`), `--couch-port <n>` (default
15984), `--couch <url>` (use a CouchDB you started yourself instead of the
script's own container), `--app-port`, `--helper-port`, `--no-helper`,
`--no-browser`. The script refuses a CouchDB that is not on localhost unless you
pass `--allow-remote` (strongly discouraged).

The last run is remembered in `database/.test-instance.json`, and the generated
`test-login.html` preselects the database; both are gitignored. The CouchDB admin
password comes from `COUCH_ADMIN_PASS` or `database/.admin-pass` (gitignored), the
same as the other local scripts.

### Other platforms

The script is plain Node with no npm dependencies, so it should run anywhere Node
and a container runtime do. We have only tried Linux:

- **macOS** — the same Podman/Docker path should work. `openBrowser()` uses
  `open` there. Native CouchDB (`brew install couchdb`) only listens on 5984, so
  the default 15984 port needs a container.
- **Windows** — `which` becomes `where`, and `openBrowser()` uses `start`. Podman
  Desktop or Docker Desktop should publish `127.0.0.1:15984` the same way.
  Ctrl-C cleanup has not been exercised under PowerShell or Git Bash, and file
  paths use `path.join`, so they should be fine, but this is untested.
- **No container runtime** — the fallback starts a native `couchdb` only when the
  port is 5984, because a native server listens on its configured port. The
  script refuses to borrow whatever is already on 15984 either way.

**Do not merge this without someone running it once on Windows** (and ideally
macOS): the container lifecycle, browser opening and Ctrl-C cleanup are the parts
most likely to differ.
