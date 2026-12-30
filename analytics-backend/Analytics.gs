/**
 * yCanta analytics, version 2. Replaces Responses.gs.
 *
 * Two tabs with fixed columns:
 *   Sessions  one row per visit (page load): who, device, location, settings, active minutes, and
 *             every page viewed, in order, in one cell. Updated in place as the visit goes on.
 *   Events    one row per rare thing: an edit, an export, analytics turned off, going offline.
 * Each POST writes straight to these tabs under the script lock. There is no Script Properties
 * cache and no new columns, so the tabs stay small and the dashboard fast. The one daily trigger is
 * the error email (mailNewErrors), which only reads.
 *
 * Needs from Config.gs: ANALYTICS_SHEET_ID, RESPONSE_SHEET (the old tab, only for migrateResponses).
 */
const SESSIONS_SHEET = 'Sessions';
const EVENTS_SHEET = 'Events';
const DASHBOARD_SHEET = 'Dashboard';

// Sessions columns, and the key each one has in the app's session object
const SESSION_COLUMNS = [
  ['Start', 'start'], ['Install', 'install'], ['Session', 'id'], ['User', 'user'], ['Database', 'db'],
  ['Platform', 'platform'], ['Screen', 'screen'], ['Touch', 'touch'], ['Installed', 'installed'],
  ['Dark mode', 'darkMode'], ['Font size', 'fontSize'], ['Load ms', 'loadMs'], ['Online', 'online'],
  ['Location', 'location'], ['Last seen', 'lastSeen'], ['Minutes', 'activeMin'], ['Views', 'views'],
  ['Pages', 'pages']
];
const EVENT_COLUMNS = ['Time', 'Install', 'Session', 'User', 'Event', 'Value'];
const col_ = key => SESSION_COLUMNS.findIndex(([, k]) => k === key); // 0-based column of a session key

const SESSION_GAP_MS = 30 * 60 * 1000; // version 1 data has no visit id: a 30 minute gap starts a new one
const MAX_SESSIONS_PER_POST = 60;
const MAX_EVENTS_PER_POST = 1000;
const MAX_TEXT = 2000;       // export events carry the whole export config as JSON
const MAX_PAGES_TEXT = 8000; // a sheet cell holds 50,000 characters
const PAGE_EVENTS = ['hashchanged'];     // these go in the visit's Pages cell, not the Events tab
const ACTIVITY_EVENTS = ['timing'];      // version 1 tab switches: they only move Last seen

// Version 1 names that are facts about the visit, and the session key each one fills
const V1_SESSION_FIELDS = {
  username: 'user', platform: 'platform', screenSize: 'screen', touch: 'touch', installed: 'installed',
  darkMode: 'darkMode', fontSize: 'fontSize', loadTime: 'loadMs', location: 'location'
};

/**
 * Entry point for {action: "log"} POSTs.
 *   Version 2: {v: 2, sessions: [{id, install, start, user, ..., activeMin, views, pages: []}],
 *               events: [[time, sessionId, user, event, value]], legacy: [version 1 entries]}
 *   Version 1 (the app before Nov 2026): {data: [{Timestamp, analyticId, <name>: <value>}]}
 */
function processAnalyticsPost(payload) {
  if (!payload) return { error: "No data provided" };

  let batch;
  if (payload.v === 2) {
    batch = fromV2_(payload);
    if (Array.isArray(payload.legacy) && payload.legacy.length) {
      const old = fromV1_(payload.legacy.slice(0, MAX_EVENTS_PER_POST));
      batch.sessions = batch.sessions.concat(old.sessions);
      batch.events = batch.events.concat(old.events);
    }
  } else {
    const data = Array.isArray(payload.data) ? payload.data : [payload.data];
    batch = fromV1_(data.slice(0, MAX_EVENTS_PER_POST));
  }

  writeBatch_(batch);
  return { result: "success" };
}

function fromV2_(payload) {
  const sessions = (Array.isArray(payload.sessions) ? payload.sessions : [])
    .slice(0, MAX_SESSIONS_PER_POST)
    .filter(s => s && typeof s === 'object' && s.id)
    .map(s => {
      const session = {};
      SESSION_COLUMNS.forEach(([, key]) => { if (s[key] !== undefined && s[key] !== null) session[key] = s[key]; });
      if (!Array.isArray(session.pages)) delete session.pages;
      return session;
    });

  // An event's install comes from its session, when the session is in this POST
  const installs = {};
  sessions.forEach(s => { installs[s.id] = s.install; });

  const events = (Array.isArray(payload.events) ? payload.events : [])
    .slice(0, MAX_EVENTS_PER_POST)
    .filter(e => Array.isArray(e) && e.length >= 5)
    .filter(([, , , type]) => !PAGE_EVENTS.includes(type) && !ACTIVITY_EVENTS.includes(type))
    .map(([time, session, user, type, value]) => ({
      time: Number(time), install: installs[session] || '', session: session || '', user: user || '', type, value
    }));

  return { sessions, events };
}

/**
 * Version 1 entries are one fact each: {Timestamp, analyticId, username: "u-carl"}. Group them into
 * visits: a visit starts at a login ('username' again for the same install) or after a 30 minute gap.
 * Facts fill the visit's Sessions row, pages go in its Pages cell, and the rest become events.
 * A visit with no facts is the rest of one already in the sheet (the old app sent on every tab
 * switch), so it is marked to be added to that row instead of getting its own.
 */
function fromV1_(entries) {
  const items = [];
  entries.forEach(entry => {
    if (!entry || typeof entry !== 'object') return;
    const time = Number(entry.Timestamp) || 0;
    Object.keys(entry).forEach(key => {
      if (key === 'Timestamp' || key === 'analyticId' || key === '') return;
      const value = entry[key];
      if (value === undefined || value === null || value === '' || value === 'undefined') return;
      items.push({ time, install: String(entry.analyticId || ''), type: key, value });
    });
  });
  items.sort((a, b) => a.time - b.time);

  const sessions = [];
  const events = [];
  const open = {}; // install -> the visit being filled
  items.forEach(item => {
    let session = open[item.install];
    const field = V1_SESSION_FIELDS[item.type];
    const relogin = item.type === 'username' && session && session.loggedIn; // a copied user isn't a login
    if (!session || item.time - session.lastSeen > SESSION_GAP_MS || relogin) {
      const previous = session;
      session = open[item.install] = {
        id: item.install + '-' + item.time, install: item.install, start: item.time, lastSeen: item.time,
        pages: [], views: 0, continuation: true
      };
      // Back to the tab after a break: no new login, so the same device, user and settings
      if (previous && !relogin) {
        copyFacts_(previous, session);
        session.continuation = false;
      }
      sessions.push(session);
    }
    session.lastSeen = Math.max(session.lastSeen, item.time);
    if (field) {
      session[field] = field === 'platform' ? platformName_(item.value) : item.value;
      if (item.type === 'username') session.loggedIn = true;
      session.continuation = false;
    } else if (item.type === 'connection') {
      session.online = item.value === 'online'; // logged at every login; a later change just updates it
    } else if (PAGE_EVENTS.includes(item.type)) {
      addPage_(session, item.value);
    } else if (!ACTIVITY_EVENTS.includes(item.type)) {
      events.push({ time: item.time, install: item.install, sessionRef: session, type: item.type, value: item.value });
    }
  });

  sessions.forEach(s => {
    if (s.start > 0) s.activeMin = minutesBetween_(s.start, s.lastSeen); // the old app didn't measure active time
  });
  events.forEach(e => {
    e.user = e.sessionRef.user || '';
    e.session = e.sessionRef.continuation ? '' : e.sessionRef.id;
    delete e.sessionRef;
  });
  return { sessions, events };
}

// Facts about the device and login that carry over to the next visit when there was no new login
const FACT_KEYS = ['user', 'db', 'platform', 'screen', 'touch', 'installed', 'darkMode', 'fontSize', 'location', 'online'];
function copyFacts_(from, to) {
  FACT_KEYS.forEach(key => {
    if (to[key] === undefined && from[key] !== undefined && from[key] !== '') to[key] = from[key];
  });
}

// The old app logged the whole user agent when it didn't know the platform
function platformName_(value) {
  const text = String(value);
  if (text.length < 25) return value;
  if (/CrOS/.test(text)) return 'ChromeOS';
  if (/iPhone|iPad|iPod/.test(text)) return 'iOS';
  if (/Android/.test(text)) return 'Android';
  if (/Macintosh|Mac OS X/.test(text)) return 'Mac OS';
  if (/Windows/.test(text)) return 'Windows';
  if (/Linux/.test(text)) return 'Linux';
  return value;
}

// Pages are kept without the "#", and a page repeated straight after itself is counted but not listed again
function addPage_(session, hash) {
  const page = String(hash).replace(/^#/, '') || 'home';
  if (session.pages[session.pages.length - 1] !== page) session.pages.push(page);
  session.views += 1;
}

function minutesBetween_(start, end) {
  return Math.round((end - start) / 6000) / 10;
}

function writeBatch_(batch, appendOnly) {
  if (!batch.sessions.length && !batch.events.length) return;

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.openById(ANALYTICS_SHEET_ID);
    const sessionSheet = getOrCreateSheet_(ss, SESSIONS_SHEET, SESSION_COLUMNS.map(([name]) => name));
    const eventSheet = getOrCreateSheet_(ss, EVENTS_SHEET, EVENT_COLUMNS);

    const knownUsers = {}; // install -> user, from rows already in the sheet
    const newSessions = appendOnly ? batch.sessions : updateExistingSessions_(sessionSheet, batch.sessions, knownUsers);
    batch.events.forEach(e => { if (!e.user && knownUsers[e.install]) e.user = knownUsers[e.install]; });
    appendRows_(sessionSheet, newSessions.map(sessionRow_));
    appendRows_(eventSheet, batch.events.map(eventRow_));
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

/**
 * Updates the rows of visits the tab already has, and returns the visits that still need a row.
 *   Version 2 visit: found by its Session id. The app sends the whole visit each time, so new values win.
 *   Version 1 continuation: added to the install's latest row if that one ended less than 30 minutes before.
 *     Otherwise it is a visit of its own, with the user and device facts of that latest row.
 * knownUsers gets install -> user for each row looked at, for events that came without a user.
 */
function updateExistingSessions_(sheet, sessions, knownUsers) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return sessions;
  const width = SESSION_COLUMNS.length;

  return sessions.filter(session => {
    let found;
    if (session.continuation) {
      const matches = sheet.getRange(2, col_('install') + 1, lastRow - 1, 1)
        .createTextFinder(String(session.install)).matchEntireCell(true).findAll();
      // The install's latest visit by Last seen (rows without a time sort to the end)
      const ends = matches.length ? sheet.getRange(2, col_('lastSeen') + 1, lastRow - 1, 1).getValues() : [];
      const endOf = m => (ends[m.getRow() - 2][0] instanceof Date ? ends[m.getRow() - 2][0].getTime() : 0);
      found = matches.reduce((best, m) => (!best || endOf(m) > endOf(best) ? m : best), null);
    } else {
      found = sheet.getRange(2, col_('id') + 1, lastRow - 1, 1)
        .createTextFinder(String(session.id)).matchEntireCell(true).findNext();
    }
    if (!found) return true;

    const rowRange = sheet.getRange(found.getRow(), 1, 1, width);
    const row = rowRange.getValues()[0];
    if (row[col_('user')]) knownUsers[session.install] = row[col_('user')];
    const oldEnd = row[col_('lastSeen')];
    if (session.continuation && !(oldEnd instanceof Date && session.start - oldEnd.getTime() <= SESSION_GAP_MS)) {
      // Too long after that visit: a visit of its own, on the same device and login
      FACT_KEYS.forEach(key => {
        const value = row[col_(key)];
        if (session[key] === undefined && value !== '') session[key] = value;
      });
      return true;
    }

    const update = sessionRow_(session);
    const merged = row.map((old, i) => {
      const value = update[i];
      if (session.continuation) {
        if (i === col_('pages')) return joinPages_(String(old || '').split(' ').filter(Boolean).concat(session.pages));
        if (i === col_('views')) return (Number(old) || 0) + session.views;
        if (i === col_('id') || i === col_('start')) return old;
      }
      if (value === '' || value === null) return old;
      if (i === col_('start') && old instanceof Date) return value < old ? value : old;
      if (i === col_('lastSeen') && old instanceof Date) return value > old ? value : old;
      return value;
    });
    if (session.continuation && merged[col_('start')] instanceof Date && merged[col_('lastSeen')] instanceof Date) {
      merged[col_('activeMin')] = minutesBetween_(merged[col_('start')].getTime(), merged[col_('lastSeen')].getTime());
    }
    rowRange.setValues([merged]);
    return false;
  });
}

function sessionRow_(session) {
  return SESSION_COLUMNS.map(([, key]) => {
    const value = session[key];
    if (key === 'start' || key === 'lastSeen') return toDate_(value);
    if (key === 'pages') return Array.isArray(value) ? joinPages_(value) : '';
    if (key === 'views' && !value) return '';
    return cell_(value);
  });
}

// One cell, pages separated by spaces. A very long visit keeps its first pages and says how many more there were.
function joinPages_(pages) {
  let text = pages.map(p => String(p).replace(/\s+/g, '')).join(' ');
  if (text.length > MAX_PAGES_TEXT) {
    const kept = text.slice(0, MAX_PAGES_TEXT).split(' ').slice(0, -1);
    text = kept.join(' ') + ` ...+${pages.length - kept.length}`;
  }
  return cell_(text, MAX_PAGES_TEXT + 20);
}

function eventRow_(e) {
  return [toDate_(e.time), cell_(e.install), cell_(e.session), cell_(e.user), cell_(e.type), cell_(e.value)];
}

function toDate_(ms) {
  ms = Number(ms);
  return ms > 0 ? new Date(ms) : '';
}

// A sheet cell value. Text that starts like a formula is kept as text: anyone can POST to this web app.
function cell_(value, maxLength = MAX_TEXT) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  let text = typeof value === 'string' ? value : JSON.stringify(value);
  if (text.length > maxLength) text = text.slice(0, maxLength);
  if (/^[=+\-@]/.test(text)) text = "'" + text;
  return text;
}

function getOrCreateSheet_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
    // A new tab has 26 columns; keep only the ones used so the cell count stays small
    if (sheet.getMaxColumns() > headers.length) {
      sheet.deleteColumns(headers.length + 1, sheet.getMaxColumns() - headers.length);
    }
  }
  return sheet;
}

function appendRows_(sheet, rows) {
  if (!rows.length) return;
  const startRow = sheet.getLastRow() + 1;
  const neededRows = startRow + rows.length - 1;
  if (neededRows > sheet.getMaxRows()) {
    sheet.insertRowsAfter(sheet.getMaxRows(), neededRows - sheet.getMaxRows());
  }
  sheet.getRange(startRow, 1, rows.length, rows[0].length).setValues(rows);
}

/**
 * Run once by hand after deploying (a second run refuses): copies the old Responses tab (columns A:R)
 * into Sessions and Events, and empties the old Script Properties cache into them. Then delete the
 * old Responses and Dash tabs: the file was at Google's 20 million cell limit.
 */
function migrateResponses() {
  const props = PropertiesService.getScriptProperties();
  // First, since the old cache can fill the property store and then the flag below can't be saved
  const fromCache = writeCacheToSheets();
  if (props.getProperty('responsesMigrated')) {
    throw new Error('Already migrated on ' + props.getProperty('responsesMigrated') + '. Delete that script property to migrate again.');
  }
  const ss = SpreadsheetApp.openById(ANALYTICS_SHEET_ID);
  const old = ss.getSheetByName(RESPONSE_SHEET);
  const values = old.getRange(1, 1, old.getLastRow(), 18).getValues();
  const header = values[0];
  const entries = values.slice(1).map(row => {
    const entry = {};
    header.forEach((name, i) => {
      let value = row[i];
      if (name === 'Timestamp' && value instanceof Date) value = value.getTime();
      if (name && value !== '') entry[name] = value;
    });
    return entry;
  });

  // In one pass every visit is complete, so none of them is a continuation of a row in the sheet
  const batch = fromV1_(entries);
  batch.sessions.forEach(s => { s.continuation = false; });
  writeBatch_(batch, true);
  props.setProperty('responsesMigrated', new Date().toISOString());

  // The app may have sent new rows before this ran, so put both tabs in time order
  [SESSIONS_SHEET, EVENTS_SHEET].forEach(name => {
    const sheet = ss.getSheetByName(name);
    if (sheet.getLastRow() > 2) sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).sort(1);
  });
  const summary = `Migrated ${entries.length} rows into ${batch.sessions.length} visits and ${batch.events.length} events, plus ${fromCache} cached entries`;
  console.log(summary);
  return summary;
}

/**
 * Empties the caches the old versions kept in Script Properties into the new tabs. Named like the
 * old function so the existing daily trigger keeps working; delete that trigger once it has run.
 */
function writeCacheToSheets() {
  const props = PropertiesService.getScriptProperties();
  const entries = JSON.parse(props.getProperty('analyticsCache') || "[]");

  // Version 6 kept each GET as [key, value] pairs, split on the raw "&" and "=" and decoded once.
  // When the "=" arrived encoded, the pair is ["Timestamp%3D123", "undefined"].
  JSON.parse(props.getProperty('responseCache') || "[]").forEach(sub => {
    const entry = {};
    (Array.isArray(sub) ? sub : []).forEach(param => {
      if (!Array.isArray(param)) return;
      let [key, value] = param;
      if (value === undefined || value === null || value === 'undefined') {
        const pair = safeDecode_(String(key));
        const at = pair.indexOf('=');
        if (at <= 0) return;
        key = pair.slice(0, at);
        value = pair.slice(at + 1);
      }
      entry[key] = safeDecode_(String(value)); // the old app encoded values twice
    });
    entries.push(entry);
  });

  if (entries.length) {
    const batch = fromV1_(entries);
    batch.sessions.forEach(s => { s.continuation = false; }); // the cache holds whole visits too
    writeBatch_(batch, true);
  }
  props.deleteProperty('analyticsCache');
  props.deleteProperty('responseCache');
  return entries.length;
}

function safeDecode_(value) {
  try { return decodeURIComponent(value); } catch (err) { return value; }
}

/**
 * Run once by hand: builds the Dashboard tab. Every table is one QUERY over the narrow tabs,
 * so it stays quick as data grows (the old Dash ran a COUNTIF over 900+ columns for each row).
 */
function buildDashboard() {
  const ss = SpreadsheetApp.openById(ANALYTICS_SHEET_ID);
  const sheet = ss.getSheetByName(DASHBOARD_SHEET) || ss.insertSheet(DASHBOARD_SHEET, 0);
  sheet.clear();

  const S = `${SESSIONS_SHEET}!A2:R`;
  const E = `${EVENTS_SHEET}!A2:F`;
  const last30 = `${SESSIONS_SHEET}!A2:A >= TODAY() - 30`;
  const cells = [
    ['A1', 'Installs'], ['A2', `=COUNTUNIQUE(${SESSIONS_SHEET}!B2:B)`],
    ['B1', 'Users, last 30 days'], ['B2', `=IFERROR(COUNTUNIQUE(FILTER(${SESSIONS_SHEET}!D2:D, ${last30})), 0)`],
    ['C1', 'Visits, last 30 days'], ['C2', `=COUNTIF(${SESSIONS_SHEET}!A2:A, ">=" & (TODAY() - 30))`],
    ['D1', 'Median minutes per visit, last 30 days'], ['D2', `=IFERROR(MEDIAN(FILTER(${SESSIONS_SHEET}!P2:P, ${last30}, ${SESSIONS_SHEET}!P2:P <> "")), 0)`],
    ['E1', 'Exports, last 30 days'], ['E2', `=COUNTIFS(${EVENTS_SHEET}!E2:E, "exported", ${EVENTS_SHEET}!A2:A, ">=" & (TODAY() - 30))`],
    ['F1', 'Errors, last 7 days'], ['F2', `=COUNTIFS(${EVENTS_SHEET}!E2:E, "error", ${EVENTS_SHEET}!A2:A, ">=" & (TODAY() - 7))`],

    ['A4', `=QUERY(${S}, "select D, count(C), avg(P), sum(Q), max(A) where D <> '' group by D order by max(A) desc label D 'User', count(C) 'Visits', avg(P) 'Avg minutes', sum(Q) 'Page views', max(A) 'Last seen' format avg(P) '0.0'", 0)`],
    ['G4', `=QUERY(${S}, "select N, count(C), max(A) where N <> '' group by N order by max(A) desc label N 'Location', count(C) 'Visits', max(A) 'Last seen'", 0)`],
    ['K4', `=QUERY(${S}, "select F, count(C), avg(P) where F <> '' group by F order by count(C) desc label F 'Platform', count(C) 'Visits', avg(P) 'Avg minutes' format avg(P) '0.0'", 0)`],
    ['O4', `=QUERY(${S}, "select year(A), month(A) + 1, count(C), avg(P), sum(Q) where A is not null group by year(A), month(A) + 1 order by year(A) desc, month(A) + 1 desc label year(A) 'Year', month(A) + 1 'Month', count(C) 'Visits', avg(P) 'Avg minutes', sum(Q) 'Page views' format avg(P) '0.0'", 0)`],
    ['U4', `=QUERY(${E}, "select D, count(A), max(A) where E = 'edited' group by D order by count(A) desc label D 'Editor', count(A) 'Edits', max(A) 'Last edit'", 0)`],
    // the errors the app reported (analytics.js logError): what failed | its kind and message | the app version
    ['Y4', `=QUERY(${E}, "select F, count(A), max(A) where E = 'error' and A >= date '" & TEXT(TODAY() - 30, "yyyy-mm-dd") & "' group by F order by count(A) desc label F 'Error, last 30 days', count(A) 'Times', max(A) 'Last'", 0)`]
  ];
  cells.forEach(([a1, value]) => sheet.getRange(a1).setValue(value));
  sheet.getRange('A1:F1').setFontWeight('bold');
  sheet.getRange('A2:F2').setFontSize(18);
  sheet.setFrozenRows(2);
}

/**
 * The daily error email: the errors the app reported (an "error" event, analytics.js logError) since the
 * last email, grouped, with how many times and how many people. No email on a day with none. It reads only
 * the Events rows added since the last run (kept in Script Properties), so errors a device sent late, after
 * being offline, still come once. To: ERROR_EMAIL_TO in Config.gs if it's there, else info.ycanta.
 * Run setUpErrorEmail once (by hand, as the yCanta account) to start it.
 */
function mailNewErrors() {
  const sheet = SpreadsheetApp.openById(ANALYTICS_SHEET_ID).getSheetByName(EVENTS_SHEET);
  if (!sheet) return 0;
  const props = PropertiesService.getScriptProperties();
  const last = sheet.getLastRow();
  let from = Number(props.getProperty('errorsMailedThroughRow')) + 1;
  if (!from || from < 2 || from > last + 1) from = Math.max(2, last - 4999); // the first run, or the tab was cut back
  if (from > last) return 0;
  const rows = sheet.getRange(from, 1, last - from + 1, EVENT_COLUMNS.length).getValues();
  const groups = new Map();
  rows.forEach(([time, , , user, event, value]) => {
    if (event !== 'error') return;
    const key = String(value);
    const group = groups.get(key) || { times: 0, users: new Set(), first: time, last: time };
    group.times++;
    if (user) group.users.add(String(user));
    if (time < group.first) group.first = time;
    if (time > group.last) group.last = time;
    groups.set(key, group);
  });
  props.setProperty('errorsMailedThroughRow', String(last));
  if (!groups.size) return 0;
  const zone = Session.getScriptTimeZone();
  const when = t => Object.prototype.toString.call(t) === '[object Date]' ? Utilities.formatDate(t, zone, 'MMM d, h:mm a') : String(t);
  const list = [...groups.entries()].sort((a, b) => b[1].times - a[1].times);
  const total = list.reduce((sum, [, g]) => sum + g.times, 0);
  const body = list.map(([value, g]) => {
    const [what, message, version] = value.split(' | ');
    return `Couldn't ${what}\n  ${message || ''}\n  ${g.times} time${g.times === 1 ? '' : 's'}, ${g.users.size} ${g.users.size === 1 ? 'person' : 'people'}, `
      + `app ${version || '?'}, ${when(g.first)}${g.times > 1 ? ' to ' + when(g.last) : ''}`;
  }).join('\n\n');
  const to = typeof ERROR_EMAIL_TO !== 'undefined' && ERROR_EMAIL_TO ? ERROR_EMAIL_TO : 'info.ycanta' + '@gmail.com';
  MailApp.sendEmail(to, `yCanta: ${total} error${total === 1 ? '' : 's'} reported`,
    `The app reported these errors since the last email. Each comes once per visit, from people with analytics on.\n\n${body}\n\n`
    + 'The Dashboard tab of the yCanta - Analytics sheet lists the last 30 days.');
  return total;
}

/** Run once by hand: the daily error email, each morning around 7. Running it again doesn't add a second one. */
function setUpErrorEmail() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'mailNewErrors').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('mailNewErrors').timeBased().everyDays(1).atHour(7).create();
  // start from now: the errors before today aren't news
  const sheet = SpreadsheetApp.openById(ANALYTICS_SHEET_ID).getSheetByName(EVENTS_SHEET);
  if (sheet) PropertiesService.getScriptProperties().setProperty('errorsMailedThroughRow', String(sheet.getLastRow()));
  return 'The error email is on: daily, around 7 in the morning.';
}
