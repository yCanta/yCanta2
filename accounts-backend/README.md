# yCanta accounts helper

Lets a church admin create accounts and reset passwords for people in their own church, without being a
CouchDB server admin. It is an Apps Script web app bound to the **yCanta Server** sheet (owned by
info.ycanta@gmail.com), project **yCanta Accounts** (`1DjWTDez4G6qIi3wRqgstrwrijk8selL976C44AOh_9KUdHXNMEvshq6Z`).
Every request is written to the sheet's **Log** tab, without passwords.

## How a request is checked

1. The app sends the church admin's own name and password, the church database, and what to do.
2. The helper signs in to CouchDB as that admin, then reads that church's `_security` list with their session.
3. Only a church admin of that church (or a server admin) gets past this. Then the helper uses an
   **accounts-only** CouchDB account to:
   - `createAccount`: make an account with no tags, marked `created_for: <church>`. An existing account is left
     alone. The app then adds the name to the church's list itself.
   - `resetPassword`: a church admin can put any name on their own list, so the list alone isn't enough. The
     account must also have been made for (marked `created_for`) that church. Never for an admin of **any**
     church (the helper reads every church's list as its own account, from the `CHURCHES` setting), server
     admins, the helper's own account, or anyone else. If it can't read one of the churches, or `CHURCHES`
     is empty, it refuses the reset rather than skip the check.

## Your own account and forgotten passwords

CouchDB 3 closes the account list to regular users, so they can't read or change their own account record.
These requests carry the person's own name and password (the app sends the one they signed in with):

- `getEmail`, `changeOwnPassword`
- `startEmail` then `confirmEmail`: adds a **recovery email**. A code goes to that address first, so only an
  inbox the person controls is saved, and the saved email is signed (`email_sig`). People can edit their own
  account record, so an email typed straight into it is ignored. Church admins can't set someone else's email.
- `clearEmail`

"Forgot password?" on the login page needs no sign-in:

- `requestReset` with a name or recovery email: emails a one-time code from info.ycanta@gmail.com. The reply is
  the same whether or not the account exists, so it can't be used to find out who has an account.
- `confirmReset` with the name, code and new password.

Codes are 8 characters, last 20 minutes, allow 5 tries and work once. Asking again while a code is on its way
sends nothing new, so a stranger can't cancel it. Only a hash of each code is kept, in the script cache, which
empties itself, as do the counters, so nothing builds up in Script Properties.

Limits: 3 emails an hour per account, 5 recovery-email changes per 6 hours per account, 20 emails an hour in
all, and only "forgot password" emails once Google's daily quota runs low. After 10 wrong passwords in an hour
for one name, the helper stops checking that name's password for the rest of the hour, so it can't be used to
guess passwords. Unknown requests aren't logged, and logged text can't become a sheet formula.

The accounts-only account is an admin of the `_users` database, and a plain member (User) of each church so it
can read their lists. It can't change any church's list, see server settings, or make a server admin. It
**can** reset any non-server-admin's password, so its password belongs only in Script Properties.

## Daily email to church admins (`Summary.gs`, #178)

A second file in the same project. Every morning around 6 (New York time), each church admin gets an email of
their own (nobody is copied) about what changed in their church since the last one, usually the past day:

- songs added, deleted, and put back from the Trash, and who did it;
- songs edited: who saved each one, and how many times;
- people added to the church, removed, or moved to another level.

A day with no changes sends nothing. Songbooks, comments and settings are left out. Each song is a link that opens
it, at `https://login.ycanta.com/` unless the church has its own address (`APP_URL_<church>`, below): a link only
works where the admin is signed in.

It lives here, not in the backups project, because this project already has what it needs: the church list
(`CHURCHES`), an account that can read each church, the admins' **confirmed** recovery emails (only this helper
can read accounts, and only emails confirmed with a code count), and permission to send email. Nothing in it is
reachable from the web app: only its daily trigger, or the editor, runs it.

- **Who gets it:** church admins named on the church's list (the first 10) who have a confirmed recovery email
  (added in My Profile). Server admins and admins by role aren't named there, so they don't get it. An admin turns
  it off for themself in the app: Admin, "Daily email of changes". That saves `adminEmails: false` on their
  profile in that church. Turned back on, it doesn't send what came in while it was off.
- **How it knows what changed:** after each run it notes how far the church's list of changes (CouchDB's
  `_changes`) had got, in a Script Property named `SUMMARY_<church>`, and the church's lists as they were, in
  `SUMMARY_<church>_P1`, `_P2`... (pieces, since one property holds only 9 KB). The next run reads only songs and
  their kept old versions (`h-` docs) saved after that. The app keeps a copy before each song save, and the save
  rules make the copy name its saver, so each copy is one edit by that person. Anyone can add a copy outside the
  app, though, so a copy counts only if its version is in the song's real history and has been replaced: a made-up
  one, or one for a save the server refused, is left out, and titles always come from the song itself.
- **Starting over:** the first run for a church only notes where things are and sends nothing. It also starts
  over by itself if its saved place stops making sense (a church put back from a backup into a new database). To
  start a church over by hand, delete its `SUMMARY_` properties.
- **If something goes wrong:** a church that fails doesn't stop the others, and Apps Script emails the project's
  owner. If no email went, its place isn't moved, so the next run tries the same changes again. If some went
  before the failure, its place moves on, so nobody gets the same changes twice. It always leaves 30 of Google's
  daily emails for password and email codes, and sends nothing for a church unless all its admins' emails fit.
  A second run while one is going stops at once. A run starts no new church after 4.5 minutes (Apps Script stops
  runs at 6); the churches that waited longest go first next time.

## One-time setup

On the CouchDB server, as a server admin:

1. Create a plain user for the helper, for example `ycanta-accounts`, with a long random password.
2. Set `[couchdb] users_db_security_editable = true` (CouchDB 3 needs this before `_users/_security` can change).
3. Set `_users/_security` to
   `{"admins": {"names": ["ycanta-accounts"], "roles": []}, "members": {"names": [], "roles": ["_admin"]}}`.
   The members part keeps public sign-up closed.

In the Apps Script project, signed in as info.ycanta@gmail.com:

4. Project Settings > Script Properties: `COUCH_URL` (the app's CouchDB address, ending in `/`),
   `MAKER_NAME`, `MAKER_PASS`, and `CHURCHES` (every church database, comma-separated, e.g.
   `canaan,being_church`).

**Each church** (now, and for every new church later): add the helper's account as a User of the church (the
app's Admin panel, "+ Add") and add the church to `CHURCHES`. Until both are done, church admins' password
resets stop working everywhere. `{"action":"status"}` shows `readsChurches` for checking.
5. Deploy > New deployment > Web app, execute as **me**, access **Anyone**. Authorize it (it asks to reach other
   websites, send email as you, and edit this sheet), and put the web app URL in `window.accountsURL` in `db.js`.

For the daily email to church admins (once, after the steps above):

6. Add a file named **Summary** (Files > + > Script) and paste in `Summary.gs`. Paste the new `appsscript.json` too:
   it adds permission to make its own triggers (`script.scriptapp`). The web app needs no new deployment, since
   `doPost` hasn't changed; time triggers always run the newest saved code.
7. For each church whose people use the app at its own address, a Script Property `APP_URL_<church>` with that
   address, e.g. `APP_URL_canaan` = `https://ycanta.canaanf.org/`. The song links in its email go there. Without
   one, they go to `https://login.ycanta.com/`.
8. Choose `sendAdminSummaries` and Run. Google asks to allow the new permission. This first run sends nothing: it
   notes where each church is.
9. Choose `installSummaryTrigger` and Run once. Triggers (the clock icon) then shows a daily `sendAdminSummaries`.

## Testing

- `test-local.mjs` runs `Code.gs` unchanged in Node against the local test CouchDB (see `../database/`), with
  stand-ins for the Apps Script services in `local-shim.mjs` (which loads `Summary.gs` too, as one project).
- `test-summary-local.mjs` checks the daily email: saves songs the way the app does, changes the church's lists,
  and checks what the email says, who gets it, and when nothing is sent. Seed first:
  `node database/seed-local-church.mjs && node accounts-backend/test-summary-local.mjs`.
- `serve-local.mjs` serves it at `http://localhost:8790` for the app's local test page. Emails it would send
  are kept at `http://localhost:8790/mail` instead.
