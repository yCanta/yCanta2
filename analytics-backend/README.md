# Analytics backend (Apps Script)

These are three files from the "yCanta - Analytics" Apps Script project. `Config.gs` and `Auth.gs` live only in Apps Script (Config holds a password).

- `Analytics.gs` replaces `Responses.gs`.
- `Server.gs` replaces `Server.gs`.
- `Youtube.gs` answers the app's YouTube searches for songs with no video links (#151). It uses Apps Script's built-in YouTube service (no API key), turned on in the project's manifest (`enabledAdvancedServices`: YouTube v3), asks for 10 results in the song's language (#152), keeps answers 30 days in a "YouTube" tab, and allows 90 new searches a day. The first deploy with it asks the deploying yCanta account for a YouTube permission.

## Tabs it writes

| Tab | One row per | Columns |
|---|---|---|
| Sessions | visit (page load) | Start, Install, Session, User, Database, Platform, Screen, Touch, Installed, Dark mode, Font size, Load ms, Online, Location, Last seen, Minutes, Views, Pages |
| Events | rare thing that happened | Time, Install, Session, User, Event, Value |

Pages lists every page viewed in the visit, in order and without the `#`, in one cell. Minutes counts time with the tab visible. For data from the old app, it's Last seen minus Start. Events are `edited`, `exported`, `analytics` (turned on or off), `connection` (went offline or back online) and `error`.

## Errors

The app reports errors it has no plain reason for as an `error` event (`analytics.js` `logError`), once per visit each, at most 20 a visit, only with analytics on. Its value is `what failed | kind: message | app version`, for example `save the song | TypeError: x is undefined | v28`. The Dashboard has "Errors, last 7 days" and a table of the last 30 days' errors (column Y).

`mailNewErrors` emails the errors added to the Events tab since its last run, grouped, with how many times and how many people, and sends nothing on a day with none. It goes to `ERROR_EMAIL_TO` if `Config.gs` sets it, else info.ycanta. To start it, run `setUpErrorEmail` once by hand, signed in as the yCanta account: it asks to send email as that account, then sets a daily trigger for about 7 in the morning. Running it again replaces the trigger, so there's never two.

## Deploy

1. In Apps Script, delete `Responses.gs`. Paste in `Analytics.gs`, and replace `Server.gs`.
2. Deploy, then Manage deployments, then edit the existing web app deployment and pick **New version**. Editing keeps the `/exec` URL that the app uses. A new deployment would get a new URL.
3. Run `migrateResponses` once. It copies the old Responses tab into Sessions and Events, and empties the old Script Properties caches.
4. Run `buildDashboard` once.
5. Check the Dashboard tab, then delete the old `Responses` and `Dash` tabs. Responses has about 20 million cells, mostly empty.
6. Delete the daily `writeCacheToSheets` trigger (Triggers, on the left).

The new backend accepts both the old app (`{action: "log", data: [...]}`) and the new one (`{action: "log", v: 2, ...}`), so the app and the backend can ship in either order.
