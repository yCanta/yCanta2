# Testing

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

- starts CouchDB if it can (Podman/Docker first, then a native `couchdb` binary),
  otherwise prints the manual command to run;
- creates `test_church` and fills it with the songs and songbook from
  `Public Domain.json`;
- creates the usual local test users and the church lists;
- serves the app on `http://localhost:8765` and the accounts helper on
  `http://localhost:8790` (sent mail is readable at `/mail`);
- prints the URL and the logins below.

Press **Ctrl-C** to stop what the script started. If it started CouchDB (as a
container or a native process), it stops that too; a container it created is
removed, but its data volume stays, so `--reuse` still finds the last database.
A CouchDB that was already running is left alone.

| User | Password | Who they are |
|---|---|---|
| `alice` | `local-test-alice` | church admin |
| `eddie` | `local-test-eddie` | editor |
| `vera`, `vic` | `local-test-vera`, `local-test-vic` | members |
| `leo` | `local-test-leo` | member; old editor tag no longer counts |
| `olly` | `local-test-olly` | CouchDB user, **not** on the church list |
| `maker` | `local-test-maker` | accounts helper only |

Useful options: `--db <name>` (must contain `test`), `--couch <url>`,
`--app-port`, `--helper-port`, `--no-helper`, `--no-browser`. The script refuses a
CouchDB that is not on localhost unless you pass `--allow-remote` (strongly
discouraged).

The last run is remembered in `database/.test-instance.json`, and the generated
`test-login.html` preselects the database; both are gitignored. The CouchDB admin
password comes from `COUCH_ADMIN_PASS` or `database/.admin-pass` (gitignored), the
same as the other local scripts.
