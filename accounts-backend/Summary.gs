/**
 * yCanta daily email to church admins (#178).
 *
 * Once a day, each church admin gets one email about what changed in their church since the last one:
 * songs added, deleted, put back from the Trash, and edited (who, and how many times), and people added to the
 * church, taken off it, or moved to another level. A day with no changes sends nothing.
 *
 * It is a second file in the accounts helper's project (next to Code.gs, whose functions it uses), because that
 * project already has all it needs:
 *   - the church list (CHURCHES) and an account that can read each church (it is a User of each one);
 *   - the admins' email addresses: the recovery email on their account, which only this helper can read, and
 *     only ones confirmed with a code (trustedEmail in Code.gs);
 *   - permission to send email.
 * Nothing here is reachable from the web app: only the daily trigger (or the editor) runs it.
 *
 * Who gets it: each church admin on the church's list who has a confirmed recovery email, unless they turned
 * "Daily email of changes" off in the app's Admin panel (adminEmails: false on their profile, u-<name>, in that
 * church).
 *
 * How it knows what changed: CouchDB numbers every save in a church. After each run, this notes how far the
 * church's list of changes had got (Script Property SUMMARY_<church>), and the next run reads only what came
 * after. Each song save keeps a copy of the version it replaced (an h- doc) that says who saved it, so each new
 * copy is one edit. People come from comparing the church's lists with the ones noted last time. The first run
 * for a church only notes where things are, and sends nothing. To start a church over, delete its SUMMARY_
 * property.
 *
 * Script Properties: the ones Code.gs uses, plus APP_URL (optional): the app's address ending in "/", e.g.
 * https://ycanta.canaanf.org/ . With it, each song in the email is a link that opens it.
 *
 * Run installSummaryTrigger() once from the editor to send it every morning, and sendAdminSummaries() to send
 * one now. If one church fails, the others still go, and Apps Script emails the project's owner.
 */

const SUMMARY_HOUR = 6; // in the morning, after the night's backups
const SUMMARY_TIME_ZONE = 'America/New_York';
const SUMMARY_PAGE = 1000; // changes per request to CouchDB
const SUMMARY_MAIL_RESERVE = 25; // Google's daily emails left over for password codes (Code.gs mayEmail)
const SUMMARY_MOST = 40; // the most songs named in one section; the rest are counted
const SUMMARY_LEVELS = { viewer: 'User', editor: 'Editor', admin: 'Church admin' };

function sendAdminSummaries() {
  const churches = churchList();
  if (!churches.length) throw new Error('Set CHURCHES in Script Properties first.');
  const failed = [];
  churches.forEach(function (db) {
    try {
      summarizeChurch(db);
    } catch (err) {
      failed.push(db + ': ' + (err && err.message || err));
    }
  });
  if (failed.length) throw new Error('Some admin emails failed. ' + failed.join(' | '));
}

// One church: read what changed since last time, email its admins if anything did, and note how far it read.
// The note is saved only after the emails go, so a run that fails tries again, with the same changes, next time.
function summarizeChurch(db) {
  const props = PropertiesService.getScriptProperties();
  const key = 'SUMMARY_' + db;
  const last = JSON.parse(props.getProperty(key) || 'null');
  const path = encodeURIComponent(db);
  const startedAt = Date.now(); // before reading, so a song saved while this runs isn't missed next time
  const sec = summaryFetch('get', path + '/_security');
  const people = churchLevels(sec);
  if (!last || !last.seq) {
    const info = summaryFetch('get', path);
    props.setProperty(key, JSON.stringify({ seq: info.update_seq, at: startedAt, people: people }));
    console.log('Started noting changes in ' + db + '. The first email comes after the next run.');
    return;
  }
  const read = readSongChanges(path, last.seq);
  const summary = summarizeChanges(read.docs, last.at, last.people || {}, people);
  if (summary.count) {
    const to = summaryRecipients(path, sec);
    const subject = summarySubject(db, summary);
    to.forEach(function (email) {
      if (MailApp.getRemainingDailyQuota() <= SUMMARY_MAIL_RESERVE) {
        throw new Error('Out of emails for today. It tries again tomorrow.');
      }
      MailApp.sendEmail({
        to: email, subject: subject, name: 'yCanta',
        body: summaryText(db, summary, last.at), htmlBody: summaryHtml(db, summary, last.at),
      });
    });
    console.log(db + ': ' + plural(summary.count, 'change') + ', emailed to ' + plural(to.length, 'admin'));
  }
  props.setProperty(key, JSON.stringify({ seq: read.seq, at: startedAt, people: people }));
}

// A request to CouchDB as the helper's own account; anything but a good answer stops this church's email
function summaryFetch(method, path, body) {
  const res = couch(method, path, { maker: true, body: body });
  if (res.status !== 200) throw new Error(path.split('?')[0] + ' answered ' + res.status);
  return res.json;
}

// Every song and kept old song version saved since `since`, as it is now (deleted ones too, with what they kept)
function readSongChanges(path, since) {
  const byId = {};
  for (;;) {
    const page = summaryFetch('post', path + '/_changes?filter=_selector&include_docs=true&style=main_only&limit=' +
      SUMMARY_PAGE + '&since=' + encodeURIComponent(since), { selector: { _id: { $regex: '^(s|h-s)-' } } });
    page.results.forEach(function (row) { if (row.doc) byId[row.id] = row.doc; });
    since = page.last_seq;
    if (page.results.length < SUMMARY_PAGE) break;
  }
  return { docs: Object.keys(byId).map(function (id) { return byId[id]; }), seq: since };
}

// name -> 'admin' | 'editor' | 'viewer', from the church's lists (like churchPeople in db.js)
function churchLevels(sec) {
  const levels = {};
  ((sec.members || {}).names || []).forEach(function (name) { levels[name] = 'viewer'; });
  ((sec.editors || {}).names || []).forEach(function (name) { levels[name] = 'editor'; });
  ((sec.admins || {}).names || []).forEach(function (name) { levels[name] = 'admin'; });
  return levels;
}

// What changed, from the docs read and the church's lists then and now. `since` is when the last run started.
// Each song lands in one list: deleted, added, or else put back from the Trash and/or edited.
function summarizeChanges(docs, since, peopleBefore, peopleNow) {
  const songs = {};
  const copies = {}; // song id -> its kept old versions saved since last time, oldest first
  docs.forEach(function (doc) {
    if (/^s-/.test(doc._id)) songs[doc._id] = doc;
    else if (/^h-s-/.test(doc._id) && doc.of) (copies[doc.of] = copies[doc.of] || []).push(doc);
  });
  const ids = Object.keys(songs);
  Object.keys(copies).forEach(function (id) {
    if (!songs[id]) ids.push(id);
    copies[id].sort(function (a, b) { return a._id < b._id ? -1 : 1; }); // the id holds the revision number
  });
  const out = { added: [], deleted: [], restored: [], edited: [], people: [] };
  ids.forEach(function (id) {
    const doc = songs[id];
    const kept = copies[id] || [];
    const newest = kept.length ? kept[kept.length - 1].version || {} : {};
    const song = { id: id, title: String((doc && doc.title) || newest.title || id.slice(2)) };
    if (doc && doc._deleted) {
      song.by = [doc.deletedBy];
      out.deleted.push(song);
      return;
    }
    // New: its first revision is new (a song already on the server doesn't come again until it changes), or it
    // says it was added since. A song made on a device that was offline for days, and changed there before it
    // got online, shows as edited instead.
    if (doc && (parseInt(doc._rev, 10) === 1 || doc.added >= since)) {
      song.by = [doc.addedBy];
      out.added.push(song);
      return;
    }
    const edits = {};
    let restoredBy = null;
    kept.forEach(function (copy, i) {
      if (copy.deleted) restoredBy = copy.replacedBy; // the version it replaced was a delete: put back from the Trash
      else if (!(kept[i + 1] && kept[i + 1].deleted)) { // (the copy kept just before a delete is the delete itself)
        const who = copy.replacedBy || '';
        edits[who] = (edits[who] || 0) + 1;
      }
    });
    // saved without keeping a copy (the device didn't have the old version): one edit, by whoever it says
    if (!kept.length && doc && doc.edited >= since) edits[doc.editedBy || ''] = 1;
    if (restoredBy !== null) out.restored.push({ id: id, title: song.title, by: [restoredBy] });
    if (Object.keys(edits).length) {
      song.edits = Object.keys(edits).sort(function (a, b) { return edits[b] - edits[a] || (a < b ? -1 : 1); })
        .map(function (who) { return { who: who, times: edits[who] }; });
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

// The admins' confirmed recovery emails, leaving out anyone who turned the email off in this church
function summaryRecipients(path, sec) {
  const names = ((sec.admins || {}).names || []);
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
  return String(userId || '').replace(/^u-/, '') || 'someone';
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
function summarySections(s) {
  const songLine = function (song) {
    const who = song.edits
      ? song.edits.map(function (e) { return personName(e.who) + (e.times > 1 ? ' ' + e.times + ' times' : ''); }).join(', ')
      : song.by.map(personName).join(', ');
    return [song.title + ' (' + who + ')', songLink(song.id)];
  };
  const songs = function (list) {
    const lines = list.slice(0, SUMMARY_MOST).map(songLine);
    if (list.length > SUMMARY_MOST) lines.push(['and ' + plural(list.length - SUMMARY_MOST, 'more song'), '']);
    return lines;
  };
  const sections = [];
  if (s.added.length) sections.push(['Songs added (' + s.added.length + ')', songs(s.added), '']);
  if (s.deleted.length) sections.push(['Songs deleted (' + s.deleted.length + ')', songs(s.deleted),
    'They are in the Trash. A church admin, or the person a song belongs to, can put one back from the Trash in yCanta.']);
  if (s.restored.length) sections.push(['Songs put back from the Trash (' + s.restored.length + ')', songs(s.restored), '']);
  if (s.edited.length) sections.push(['Songs edited (' + s.edited.length + ')', songs(s.edited),
    'Each song says who saved it, and how many times. Its Old versions show what changed.']);
  if (s.people.length) {
    sections.push(['People (' + s.people.length + ')', s.people.map(function (p) {
      if (p.change === 'added') return ['Added: ' + p.name + ' (' + SUMMARY_LEVELS[p.level] + ')', ''];
      if (p.change === 'removed') return ['Removed: ' + p.name + ' (was ' + SUMMARY_LEVELS[p.was] + ')', ''];
      return ['Now ' + SUMMARY_LEVELS[p.level] + ': ' + p.name + ' (was ' + SUMMARY_LEVELS[p.was] + ')', ''];
    }), '']);
  }
  return sections;
}

function songLink(id) {
  const app = PropertiesService.getScriptProperties().getProperty('APP_URL');
  return app ? app + '#sb-allSongs&' + encodeURIComponent(id) : '';
}

function summaryIntro(db, since) {
  return 'What changed in yCanta for ' + db + ' since ' + summaryWhen(since) + ' (New York time):';
}
function summaryFooter(db) {
  return 'You get this because you are a church admin of ' + db + '. It goes to the recovery email in your yCanta ' +
    'profile, and only on days something changed. To stop it, open yCanta, press your name at the top right, ' +
    'choose Admin, and turn off "Daily email of changes".';
}

function summaryText(db, s, since) {
  const lines = [summaryIntro(db, since), ''];
  summarySections(s).forEach(function (section) {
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
  summarySections(s).forEach(function (section) {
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
