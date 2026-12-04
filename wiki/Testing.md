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
