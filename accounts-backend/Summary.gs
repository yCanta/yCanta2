/**
 * yCanta daily email to church admins (#178).
 *
 * Once a day, each church's admins get one email together about what changed in it since the last one (usually
 * the past day): songs added, deleted, put back from the Trash, and edited (who, and how many times), and people
 * added to the church, taken off it, or moved to another level. A day with no changes sends nothing.
 *
 * It is a second file in the accounts helper's project (next to Code.gs, whose functions it uses), because that
 * project already has all it needs:
 *   - the church list (CHURCHES) and an account that can read each church (it is a User of each one);
 *   - the admins' email addresses: the recovery email on their account, which only this helper can read, and
 *     only ones confirmed with a code (trustedEmail in Code.gs);
 *   - permission to send email.
 * Nothing here is reachable from the web app: only the daily trigger (or the editor) runs it.
 *
 * Who gets it: church admins on the church's list who have a confirmed recovery
 * email, unless they turned "Daily email of changes" off in the app's Admin panel (adminEmails: false on their
 * profile, u-<name>, in that church).
 *
 * How it knows what changed: CouchDB numbers every save in a church. After each run, this notes how far the
 * church's list of changes had got (Script Property SUMMARY_<church>, with the church's lists in SUMMARY_<church>_P1,
 * _P2, ...), and the next run reads only what came after. Each song save in the app first keeps a copy of the
 * version it replaces (an h- doc) that says who saved over it, and the save rules make that name the saver's own.
 * So each copy is one edit, but only once it checks out: its version has to be in the song's real history, and
 * already replaced. (Anyone can add a copy, so a made-up one, or one for a save the server then refused, is left
 * out.) People come from comparing the church's lists with the ones noted last time. The first run for a church
 * only notes where things are, and sends nothing. To start a church over, delete its SUMMARY_ properties.
 *
 * Script Properties: the ones Code.gs uses, plus APP_URL_<church> (optional): the address that church's people
 * use the app at, ending in "/", e.g. APP_URL_canaan = https://ycanta.canaanf.org/ . Each song in the email is a
 * link that opens it there; without one, the links go to DEFAULT_APP_URL.
 *
 * Run installSummaryTrigger() once from the editor to send it every morning, and sendAdminSummaries() to send one
 * now. If one church fails, the others still go, and Apps Script emails the project's owner.
 */

const SUMMARY_HOUR = 6; // in the morning, after the night's backups
const SUMMARY_TIME_ZONE = 'America/New_York';
const SUMMARY_PAGE = 1000; // changes per request to CouchDB
const SUMMARY_MAIL_RESERVE = 30; // Google's daily emails always left for codes (Code.gs mayEmail wants 25)
const SUMMARY_MOST = 40; // the most songs or people named in one section; the rest are counted
const SUMMARY_TITLE = 120; // longest song title shown; longer ones are cut, so no title can make the email too big
const SUMMARY_PART = 4000; // characters (bytes too: see saveSummaryState) in each saved piece of a church's lists (a Script Property holds 9 KB)
const SUMMARY_MINUTES = 4.5; // a run starts no new church after this; Apps Script stops a run at 6 minutes
const DEFAULT_APP_URL = 'https://login.ycanta.com/';
const SUMMARY_LEVELS = { viewer: 'User', editor: 'Editor', admin: 'Church admin' };

function sendAdminSummaries() {
  const churches = churchList();
  if (!churches.length) throw new Error('Set CHURCHES in Script Properties first.');
  // One run at a time (a Run from the editor while the trigger runs would email twice). The project's sheet has a
  // lock of its own (the document lock), apart from the script lock that Code.gs holds for a moment while it sends
  // codes: this run is too long to make those wait.
  const running = LockService.getDocumentLock();
  if (!running.tryLock(0)) {
    console.log('Another run is sending the admin emails now. This one stops.');
    return;
  }
  const started = Date.now();
  const failed = [];
  try {
    // The churches that waited longest go first, so one that a slow run left out goes first next time
    const lastRun = {};
    churches.forEach(function (db) { lastRun[db] = (loadSummaryState(db) || {}).at || 0; });
    churches.slice().sort(function (a, b) { return lastRun[a] - lastRun[b]; }).forEach(function (db) {
      if (Date.now() - started > SUMMARY_MINUTES * 60 * 1000) {
        console.log(db + ' is left for the next run (this one ran long). Its next email covers both.');
        return;
      }
      try {
        summarizeChurch(db);
      } catch (err) {
        failed.push(db + ': ' + (err && err.message || err));
      }
    });
  } finally {
    running.releaseLock();
  }
  if (failed.length) throw new Error('Some admin emails failed. ' + failed.join(' | '));
}

// One church: read what changed since last time, email its admins if anything did, and note how far it read.
// The note is saved only after the email goes, so if it can't go, the next run tries the same changes again.
function summarizeChurch(db) {
  const path = encodeURIComponent(db);
  const last = loadSummaryState(db);
  const startedAt = Date.now(); // before reading, so a song saved while this runs isn't missed next time
  const sec = summaryFetch('get', path + '/_security');
  const people = churchLevels(sec);
  const info = summaryFetch('get', path);
  const startOver = function (why) {
    saveSummaryState(db, { seq: info.update_seq, at: startedAt, people: people });
    console.log(why + ' ' + db + ': it notes where things are now. The first email comes after the next run.');
  };
  if (!last || !last.seq) return startOver('Started noting changes in');
  // Saves are numbered from 1 up. A lower number now means a new database under the same name (put back
  // from a backup after a lost server): its changes since "last time" would be every song ever.
  if (parseInt(info.update_seq, 10) < parseInt(last.seq, 10)) return startOver('The database is new for');
  let read;
  try {
    read = readSongChanges(path, last.seq);
  } catch (err) {
    if (err.status === 400) return startOver("The saved place isn't valid for"); // CouchDB didn't know it
    throw err;
  }
  const summary = summarizeChanges(read.docs, last.at, last.people || {}, people);
  if (summary.count) {
    const to = summaryRecipients(path, sec);
    if (to.length && MailApp.getRemainingDailyQuota() - to.length < SUMMARY_MAIL_RESERVE) {
      throw new Error('Not enough emails left for today. It tries again tomorrow.');
    }
    // One email to all the church's admins together, so they see who else got it and can reply to each other.
    // (Google counts each address toward the day's emails.) If it fails, nobody got it, so the place stays.
    if (to.length) {
      MailApp.sendEmail({
        to: to.join(','), subject: summarySubject(db, summary), name: 'yCanta',
        body: summaryText(db, summary, last.at), htmlBody: summaryHtml(db, summary, last.at),
      });
    }
    console.log(db + ': ' + plural(summary.count, 'change') + ', emailed to ' + plural(to.length, 'admin'));
  }
  saveSummaryState(db, { seq: read.seq, at: startedAt, people: people });
}

// Where a church got to: { seq, at, people }, or null before its first run. The church's lists are saved in
// pieces, since a big church's names don't fit in one Script Property.
// If what's saved can't be read (a piece deleted by hand, say), it counts as nothing saved: that church starts over,
// and the others go on. (The first version kept the lists in the head itself, as people: still read.)
function loadSummaryState(db) {
  const props = PropertiesService.getScriptProperties();
  const key = 'SUMMARY_' + db;
  try {
    const head = JSON.parse(props.getProperty(key) || 'null');
    if (!head) return null;
    let text = '';
    for (let i = 1; i <= (head.parts || 0); i++) text += props.getProperty(key + '_P' + i) || '';
    return { seq: head.seq, at: head.at, people: text ? JSON.parse(text) : head.people || {} };
  } catch (err) {
    console.log('The saved place for ' + db + ' can\'t be read, so it starts over: ' + err.message);
    return null;
  }
}
function saveSummaryState(db, state) {
  const props = PropertiesService.getScriptProperties();
  const key = 'SUMMARY_' + db;
  // Every letter past plain English is written as \u0915 (6 plain characters), so a piece's characters are its
  // bytes, and Hindi or Arabic names fit like English ones. Reading joins the pieces first, so a cut anywhere is fine.
  const text = JSON.stringify(state.people || {}).replace(/[\u0080-\uffff]/g, function (c) { return '\\u' + ('0000' + c.charCodeAt(0).toString(16)).slice(-4); });
  const values = {};
  let parts = 0;
  for (let i = 0; i < text.length; i += SUMMARY_PART) values[key + '_P' + (++parts)] = text.slice(i, i + SUMMARY_PART);
  values[key] = JSON.stringify({ seq: state.seq, at: state.at, parts: parts });
  props.setProperties(values); // all together; other properties stay
  for (let i = parts + 1; props.getProperty(key + '_P' + i) !== null; i++) props.deleteProperty(key + '_P' + i);
}

// A request to CouchDB as the helper's own account; anything but a good answer stops this church's email
function summaryFetch(method, path, body) {
  const res = couch(method, path, { maker: true, body: body });
  if (res.status !== 200 && res.status !== 201) {
    const err = new Error(path.split('?')[0] + ' answered ' + res.status);
    err.status = res.status;
    throw err;
  }
  return res.json;
}

// The kept old song versions saved since `since`, and each song saved since then or named by one of them, as it
// is now (deleted ones too, with what they kept), with its revision history (_revisions) to check the copies by
function readSongChanges(path, since) {
  const byId = {};
  for (;;) {
    const page = summaryFetch('post', path + '/_changes?filter=_selector&include_docs=true&style=main_only&limit=' +
      SUMMARY_PAGE + '&since=' + encodeURIComponent(since), { selector: { _id: { $regex: '^(s|h-s)-' } } });
    page.results.forEach(function (row) { if (row.doc) byId[row.id] = row.doc; });
    since = page.last_seq;
    if (page.results.length < SUMMARY_PAGE) break;
  }
  const copies = [];
  const songIds = {};
  Object.keys(byId).forEach(function (id) {
    const doc = byId[id];
    if (/^s-/.test(id)) songIds[id] = true;
    else if (typeof doc.of === 'string' && /^s-/.test(doc.of)) { copies.push(doc); songIds[doc.of] = true; }
  });
  const ids = Object.keys(songIds);
  const songs = [];
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    // the newest revision of each (a deleted one's too); one that was never saved isn't there
    const now = summaryFetch('post', path + '/_all_docs', { keys: chunk }).rows
      .filter(function (row) { return row.value && row.value.rev; })
      .map(function (row) { return { id: row.id, rev: row.value.rev }; });
    if (!now.length) continue;
    summaryFetch('post', path + '/_bulk_get?revs=true', { docs: now }).results.forEach(function (result) {
      const found = result.docs && result.docs[0] && result.docs[0].ok;
      if (!found) return;
      found.inFeed = !!byId[found._id]; // saved since last time, or only named by a copy (which may be made up)
      songs.push(found);
    });
  }
  return { docs: songs.concat(copies), seq: since };
}

// name -> 'admin' | 'editor' | 'viewer', from the church's lists (like churchPeople in db.js)
function churchLevels(sec) {
  const levels = {};
  ((sec.members || {}).names || []).forEach(function (name) { levels[name] = 'viewer'; });
  ((sec.editors || {}).names || []).forEach(function (name) { levels[name] = 'editor'; });
  ((sec.admins || {}).names || []).forEach(function (name) { levels[name] = 'admin'; });
  return levels;
}

function shortText(text, most) {
  text = String(text || '').replace(/\s+/g, ' ').trim();
  return text.length > most ? text.slice(0, most - 1) + '…' : text;
}

// What changed, from the songs (as they are now, each with _revisions, and inFeed: false if only a copy named it)
// and kept copies read, and the church's lists then and now. `since` is when the last run started. Each song lands in one list: deleted, added, or else
// put back from the Trash and/or edited.
function summarizeChanges(docs, since, peopleBefore, peopleNow) {
  const songs = {};
  const copies = {}; // song id -> its kept old versions saved since last time that check out, oldest first
  docs.forEach(function (doc) { if (/^s-/.test(doc._id)) songs[doc._id] = doc; });
  docs.forEach(function (doc) {
    const song = /^h-s-/.test(doc._id) && songs[doc.of];
    // A copy counts only if its version is in the song's history and was replaced: not made up, not of a song
    // that doesn't exist, and not kept just before a save the server refused
    if (song && replacedRevs(song)[doc.rev]) (copies[doc.of] = copies[doc.of] || []).push(doc);
  });
  const out = { added: [], deleted: [], restored: [], edited: [], people: [] };
  Object.keys(songs).forEach(function (id) {
    const doc = songs[id];
    const kept = (copies[id] || []).sort(function (a, b) { return a._id < b._id ? -1 : 1; }); // the id holds the revision number
    const revNum = parseInt(doc._rev, 10);
    const keptAt = function (num) { return kept.filter(function (copy) { return parseInt(copy.rev, 10) === num; })[0]; };
    // Nothing new to tell: only named by copies that didn't check out, or come along with no change since
    if (!kept.length && (doc.inFeed === false || (revNum > 1 && !(doc.edited >= since) && !doc._deleted))) return;
    // An old-style delete keeps no title: the copy kept just before it has it
    const before = keptAt(revNum - 1);
    const song = { id: id, title: shortText(doc.title || (before && before.version && before.version.title) || id.slice(2), SUMMARY_TITLE) };
    if (doc._deleted) {
      // the copy kept as part of the delete names who did it (the save rules check that); else what the song says
      song.by = [before ? before.replacedBy : doc.deletedBy];
      out.deleted.push(song);
      return;
    }
    const edits = {};
    let restoredBy = null, deletedBy = null;
    kept.forEach(function (copy, i) {
      const next = kept[i + 1];
      // the version it replaced was a delete (the Trash keeps deletedAt): put back from the Trash
      if (copy.deleted && copy.version && copy.version.deletedAt) restoredBy = copy.replacedBy;
      else if (next && next.deleted && parseInt(next.rev, 10) === parseInt(copy.rev, 10) + 1) deletedBy = copy.replacedBy;
      else { // (the copy kept just before a delete is the delete itself)
        const who = copy.replacedBy || '';
        edits[who] = (edits[who] || 0) + 1;
      }
    });
    // New: its first version came since last time. A song already on the server doesn't come again until it
    // changes, so a first revision here is new; a later one is new if its first version was replaced since
    // and it says it was added since. (A device with its clock wrong can only fool the second test, on one day.)
    const first = keptAt(1);
    if ((revNum === 1 && doc.inFeed !== false) || (first && doc.added >= since)) {
      song.by = [doc.addedBy];
      delete edits[doc.addedBy || '']; // the person who added it, still working on it, isn't news
      if (Object.keys(edits).length) song.edits = sortedEdits(edits);
      out.added.push(song);
      return;
    }
    // saved without keeping a copy (a device that didn't have the old version): one edit. Who did it is only what
    // the song says, which the save rules don't check, so it isn't named.
    if (!kept.length) edits[''] = 1;
    if (restoredBy !== null) {
      // deleted since last time too, then put back: it's in both lists, so the delete isn't hidden
      if (deletedBy !== null) out.deleted.push({ id: id, title: song.title, by: [deletedBy] });
      out.restored.push({ id: id, title: song.title, by: [restoredBy] });
    }
    if (Object.keys(edits).length) {
      song.edits = sortedEdits(edits);
      out.edited.push(song);
    }
  });
  ['added', 'deleted', 'restored', 'edited'].forEach(function (list) {
    out[list].sort(function (a, b) { return a.title.toLowerCase() < b.title.toLowerCase() ? -1 : 1; });
  });
  Object.keys(peopleNow).forEach(function (name) {
    if (!peopleBefore[name]) out.people.push({ name: name, change: 'added', level: peopleNow[name] });
    else if (peopleBefore[name] !== peopleNow[name]) out.people.push({ name: name, change: 'level', level: peopleNow[name], was: peopleBefore[name] });
  });
  Object.keys(peopleBefore).forEach(function (name) {
    if (!peopleNow[name]) out.people.push({ name: name, change: 'removed', was: peopleBefore[name] });
  });
  out.people.sort(function (a, b) { return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1; });
  out.count = out.added.length + out.deleted.length + out.restored.length + out.edited.length + out.people.length;
  return out;
}

// The revisions a song had before its newest one, as {"3-abc": true}, from its _revisions
function replacedRevs(song) {
  const revs = {};
  const history = song._revisions;
  if (!history || !history.ids) return revs;
  for (let i = 1; i < history.ids.length; i++) revs[(history.start - i) + '-' + history.ids[i]] = true;
  return revs;
}

function sortedEdits(edits) {
  return Object.keys(edits).sort(function (a, b) { return edits[b] - edits[a] || (a < b ? -1 : 1); })
    .map(function (who) { return { who: who, times: edits[who] }; });
}

// The admins' confirmed recovery emails, leaving out anyone who turned the email off in this church
function summaryRecipients(path, sec) {
  const names = (sec.admins || {}).names || []; // all of them: it's one email, however many are on it
  if (!names.length) return [];
  const profiles = summaryFetch('post', path + '/_all_docs?include_docs=true', { keys: names.map(function (n) { return 'u-' + n; }) });
  const off = {};
  profiles.rows.forEach(function (row) { if (row.doc && row.doc.adminEmails === false) off[row.key.slice(2)] = true; });
  const emails = [];
  names.forEach(function (name) {
    if (off[name]) return;
    const user = couch('get', userPath(name), { maker: true });
    const email = user.status === 200 ? trustedEmail(user.json) : '';
    if (email && emails.indexOf(email) === -1) emails.push(email);
  });
  return emails;
}

// ---- The email itself ----

function personName(userId) {
  return shortText(String(userId || '').replace(/^u-/, ''), 64) || 'someone';
}
function plural(n, word) {
  return n + ' ' + word + (n === 1 ? '' : 's');
}
function summaryWhen(time) {
  return Utilities.formatDate(new Date(time), SUMMARY_TIME_ZONE, "EEE MMM d 'at' h:mm a");
}

function summarySubject(db, s) {
  const parts = [];
  if (s.added.length) parts.push(s.added.length + ' added');
  if (s.deleted.length) parts.push(s.deleted.length + ' deleted');
  if (s.restored.length) parts.push(s.restored.length + ' put back');
  if (s.edited.length) parts.push(s.edited.length + ' edited');
  const songs = parts.length ? 'Songs: ' + parts.join(', ') : '';
  const people = s.people.length ? plural(s.people.length, 'change') + ' to people' : '';
  return 'yCanta ' + db + ': ' + [songs, people].filter(Boolean).join('. ');
}

// The sections, as [title, [[song or person words, link or ''], ...], extra line], for the text and HTML emails
function summarySections(db, s) {
  const editsText = function (edits) {
    return edits.map(function (e) { return personName(e.who) + (e.times > 1 ? ' ' + e.times + ' times' : ''); }).join(', ');
  };
  const songLine = function (song) {
    let who = song.by ? song.by.map(personName).join(', ') : editsText(song.edits);
    if (song.by && song.edits) who += ', then edited by ' + editsText(song.edits);
    return [song.title + ' (' + who + ')', songLink(db, song.id)];
  };
  const most = function (lines, word) {
    if (lines.length <= SUMMARY_MOST) return lines;
    return lines.slice(0, SUMMARY_MOST).concat([['and ' + plural(lines.length - SUMMARY_MOST, word), '']]);
  };
  const sections = [];
  if (s.added.length) sections.push(['Songs added (' + s.added.length + ')', most(s.added.map(songLine), 'more song'), '']);
  if (s.deleted.length) sections.push(['Songs deleted (' + s.deleted.length + ')', most(s.deleted.map(songLine), 'more song'),
    'They are in the Trash. A church admin, or the person a song belongs to, can put one back from the Trash in yCanta.']);
  if (s.restored.length) sections.push(['Songs put back from the Trash (' + s.restored.length + ')', most(s.restored.map(songLine), 'more song'), '']);
  if (s.edited.length) sections.push(['Songs edited (' + s.edited.length + ')', most(s.edited.map(songLine), 'more song'),
    'Each song says who saved it, and how many times. Its Old versions show what changed.']);
  if (s.people.length) {
    sections.push(['People (' + s.people.length + ')', most(s.people.map(function (p) {
      const name = personName(p.name);
      if (p.change === 'added') return ['Added: ' + name + ' (' + SUMMARY_LEVELS[p.level] + ')', ''];
      if (p.change === 'removed') return ['Removed: ' + name + ' (was ' + SUMMARY_LEVELS[p.was] + ')', ''];
      return ['Now ' + SUMMARY_LEVELS[p.level] + ': ' + name + ' (was ' + SUMMARY_LEVELS[p.was] + ')', ''];
    }), 'more person'), '']);
  }
  return sections;
}

// A link that opens the song at the address this church uses the app at
function songLink(db, id) {
  let app = PropertiesService.getScriptProperties().getProperty('APP_URL_' + db) || DEFAULT_APP_URL;
  if (app.slice(-1) !== '/') app += '/';
  return app + '#sb-allSongs&' + encodeURIComponent(id);
}

function summaryIntro(db, since) {
  return 'What changed in yCanta for ' + db + ' since the last email (' + summaryWhen(since) + ', New York time):';
}
function summaryFooter(db) {
  return 'You get this because you are a church admin of ' + db + ', with the other admins who get it. It goes to the recovery email in your yCanta ' +
    'profile, and only on days something changed. To stop it, open yCanta, press your name at the top right, ' +
    'choose Admin, and turn off "Daily email of changes".';
}

function summaryText(db, s, since) {
  const lines = [summaryIntro(db, since), ''];
  summarySections(db, s).forEach(function (section) {
    lines.push(section[0]);
    section[1].forEach(function (line) { lines.push('- ' + line[0]); });
    if (section[2]) lines.push(section[2]);
    lines.push('');
  });
  lines.push('--', summaryFooter(db));
  return lines.join('\n');
}

function summaryHtml(db, s, since) {
  const esc = function (text) {
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };
  let html = '<p>' + esc(summaryIntro(db, since)) + '</p>';
  summarySections(db, s).forEach(function (section) {
    html += '<h3 style="margin:1em 0 .3em">' + esc(section[0]) + '</h3><ul style="margin-top:0">';
    section[1].forEach(function (line) {
      html += '<li>' + (line[1] ? '<a href="' + esc(line[1]) + '">' + esc(line[0]) + '</a>' : esc(line[0])) + '</li>';
    });
    html += '</ul>';
    if (section[2]) html += '<p style="color:#555">' + esc(section[2]) + '</p>';
  });
  html += '<hr><p style="color:#555;font-size:small">' + esc(summaryFooter(db)) + '</p>';
  return html;
}

// Run once from the editor: the email every morning around SUMMARY_HOUR
function installSummaryTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === 'sendAdminSummaries') ScriptApp.deleteTrigger(trigger);
  });
  ScriptApp.newTrigger('sendAdminSummaries').timeBased().everyDays(1).atHour(SUMMARY_HOUR).inTimezone(SUMMARY_TIME_ZONE).create();
}
