// The daily email to church admins (#178): runs Code.gs and Summary.gs unchanged in Node, with stand-ins for the
// Apps Script services, against the LOCAL test CouchDB. Seed first: node database/seed-local-church.mjs
// Saves songs the way the app does (a kept copy, an h- doc, before each save), changes the church's lists,
// and checks what the email says, who gets it, and when nothing is sent.
import { loadHelper } from './local-shim.mjs';
import { req, as, pw, BASE, makeUser } from '../database/lib.mjs';

const DB = 'church_a';
const EMAIL = 'alice@example.test';

// The helper's own account: an admin of the account list only (as on the live server), and a User of the church
await makeUser('maker');
await req(as('admin'), 'PUT', '/_users/_security', { admins: { names: ['maker'], roles: [] }, members: { names: [], roles: ['_admin'] } });
const sec0 = (await req(as('admin'), 'GET', `/${DB}/_security`)).json;
if (!sec0.members.names.includes('maker')) {
  sec0.members.names.push('maker');
  await req(as('admin'), 'PUT', `/${DB}/_security`, sec0);
}

const props = { COUCH_URL: BASE + '/', MAKER_NAME: 'maker', MAKER_PASS: pw('maker'), CHURCHES: DB, APP_URL: 'https://app.example.test/' };
const sentMail = [];
const { sandbox } = loadHelper(props, { sentMail });

let pass = 0, fail = 0;
const check = (label, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`); };

// alice (the church admin) has a confirmed recovery email: signed the way confirmEmail signs it
{
  const doc = (await req(as('admin'), 'GET', '/_users/org.couchdb.user:alice')).json;
  doc.email = EMAIL;
  doc.email_sig = sandbox.emailSignature('alice', EMAIL);
  await req(as('admin'), 'PUT', '/_users/org.couchdb.user:alice', doc);
}

// ---- saving like the app (db.js saveWithHistory, deletedDoc, restoreDeleted)
const t = Date.now();
const get = async id => (await req(as('admin'), 'GET', `/${DB}/${encodeURIComponent(id)}`)).json;
function historyId(id, rev) {
  let [num, hash] = rev.split('-');
  while (num.length < 6) num = '0' + num;
  return `h-${id}|${num}-${hash}`;
}
async function save(who, doc) {
  const user = 'u-' + who;
  if (doc._rev) {
    const old = (await req(as('admin'), 'GET', `/${DB}/${encodeURIComponent(doc._id)}?rev=${doc._rev}`)).json;
    const { _id, _rev, _deleted, ...version } = old;
    const entry = { _id: historyId(doc._id, doc._rev), of: doc._id, rev: doc._rev, replacedAt: Date.now(), replacedBy: user, version };
    if (_deleted) entry.deleted = true;
    const kept = await req(as(who), 'PUT', `/${DB}/${encodeURIComponent(entry._id)}`, entry);
    if (kept.status !== 201) throw new Error('keeping a copy failed: ' + JSON.stringify(kept.json));
  }
  // A deleted doc comes back with a save that names no revision (PouchDB does this part itself when it syncs)
  const body = { ...doc };
  if (doc._rev && (await req(as('admin'), 'GET', `/${DB}/${encodeURIComponent(doc._id)}`)).status === 404) delete body._rev;
  const saved = await req(as(who), 'PUT', `/${DB}/${encodeURIComponent(doc._id)}`, body);
  if (!saved.json?.ok) throw new Error(`saving ${doc._id} as ${who} failed: ` + JSON.stringify(saved.json));
  return { ...doc, _rev: saved.json.rev };
}
const newSong = (id, title, who) => ({ _id: id, title, content: [], added: Date.now(), addedBy: 'u-' + who, edited: Date.now(), editedBy: 'u-' + who });
const edit = (doc, who) => ({ ...doc, edited: Date.now(), editedBy: 'u-' + who });
const remove = (doc, who) => ({ ...doc, _deleted: true, deletedBy: 'u-' + who, deletedAt: Date.now() });
async function restore(id, who) {
  const row = (await req(as('admin'), 'GET', `/${DB}/_changes?style=main_only&include_docs=true&filter=_doc_ids&doc_ids=${encodeURIComponent(JSON.stringify([id]))}`)).json.results[0];
  const { _deleted, deletedBy, deletedAt, ...doc } = row.doc;
  return save(who, edit(doc, who));
}
async function setLevel(name, level) { // like setPersonLevel in db.js
  const sec = (await req(as('admin'), 'GET', `/${DB}/_security`)).json;
  for (const group of [sec.admins, sec.members, sec.editors]) group.names = (group.names || []).filter(n => n !== name);
  if (level === 'editor') sec.editors.names.push(name);
  if (level === 'editor' || level === 'viewer') sec.members.names.push(name);
  if (level === 'admin') sec.admins.names.push(name);
  await req(as('alice'), 'PUT', `/${DB}/_security`, sec);
}
async function setAdminEmails(who, on) { // the Admin panel's switch: the person's own profile
  const old = await req(as(who), 'GET', `/${DB}/u-${who}`);
  const doc = old.status === 200 ? old.json : { _id: 'u-' + who, name: who };
  doc.adminEmails = on;
  await req(as(who), 'PUT', `/${DB}/u-${who}`, doc);
}
await setAdminEmails('alice', true);

// before the first run: a song to edit, one to delete, and one already in the Trash to put back later
let editMe = await save('eddie', newSong(`s-sum-edit-${t}`, 'Edit Me', 'eddie'));
let goMe = await save('vera', newSong(`s-sum-gone-${t}`, 'Gone Song', 'vera'));
let backMe = await save('vera', newSong(`s-sum-back-${t}`, 'Back Again', 'vera'));
backMe = await save('alice', remove(backMe, 'alice'));

// ---- the first run only notes where things are
sandbox.sendAdminSummaries();
check('the first run sends nothing', sentMail.length === 0);
check('the first run notes where it got to', !!JSON.parse(props['SUMMARY_' + DB] || '{}').seq);
sandbox.sendAdminSummaries();
check('a day with no changes sends nothing', sentMail.length === 0);

// ---- a day of changes
let added = await save('eddie', newSong(`s-sum-new-${t}`, 'A New Song', 'eddie'));
added = await save('eddie', edit(added, 'eddie')); // edited the same day: still "added"
editMe = await save('eddie', edit(editMe, 'eddie'));
editMe = await save('eddie', edit(editMe, 'eddie'));
editMe = await save('alice', edit(editMe, 'alice'));
await save('alice', remove(goMe, 'alice'));
await restore(backMe._id, 'alice');
const book = await get('sb-eddie-1');
if (book?._id) await save('eddie', edit(book, 'eddie')); // songbooks aren't in the email
await makeUser('newbie');
await setLevel('newbie', 'viewer');
await setLevel('vic', 'editor');
await setLevel('leo', null);

sandbox.sendAdminSummaries();
const mail = sentMail[0] || {};
const text = mail.body || '';
check('one email, to the admin with a recovery email', sentMail.length === 1 && mail.to === EMAIL, JSON.stringify(sentMail.map(m => m.to)));
check('the subject counts the changes', mail.subject === `yCanta ${DB}: Songs: 1 added, 1 deleted, 1 put back, 1 edited. 3 changes to people`, mail.subject);
check('songs added, and who', /Songs added \(1\)\n- A New Song \(eddie\)/.test(text));
check('songs deleted, and who', /Songs deleted \(1\)\n- Gone Song \(alice\)/.test(text));
check('songs put back from the Trash, and who', /Songs put back from the Trash \(1\)\n- Back Again \(alice\)/.test(text));
check('songs edited: who, and how many times', /Songs edited \(1\)\n- Edit Me \(eddie 2 times, alice\)/.test(text));
check('a new song edited the same day is not also "edited"', !/A New Song \(eddie 1/.test(text) && (text.match(/A New Song/g) || []).length === 1);
check('people added, moved and removed', /Added: newbie \(User\)/.test(text) && /Now Editor: vic \(was User\)/.test(text) && /Removed: leo \(was User\)/.test(text));
check('songbooks are left out', !/Eddie's Songbook/.test(text));
check('it says how to stop it', /turn off "Daily email of changes"/.test(text));
check('the HTML email links each song', (mail.htmlBody || '').includes(`href="https://app.example.test/#sb-allSongs&amp;s-sum-edit-${t}"`));
check('titles are escaped in the HTML email', !/<script/i.test(mail.htmlBody || ''));

// ---- turned off: no email, and the changes are passed over (turning it back on doesn't send a pile)
await setAdminEmails('alice', false);
editMe = await save('eddie', edit(editMe, 'eddie'));
sandbox.sendAdminSummaries();
check('turned off in the Admin panel: no email', sentMail.length === 1);
await setAdminEmails('alice', true);
sandbox.sendAdminSummaries();
check('turned back on, the changes from while it was off are not sent', sentMail.length === 1);

// ---- a title someone could use to sneak in HTML is shown as plain text
await save('eddie', newSong(`s-sum-html-${t}`, '<script>x</script> & "Grace"', 'eddie'));
sandbox.sendAdminSummaries();
const html = sentMail[1]?.htmlBody || '';
check('a title with HTML in it is escaped', html.includes('&lt;script&gt;x&lt;/script&gt; &amp; &quot;Grace&quot;') && !html.includes('<script>'));

// ---- a failure throws (so Apps Script emails the project's owner) and the next run tries the same changes again
const before = props['SUMMARY_' + DB];
await save('eddie', edit(editMe, 'eddie')).then(doc => { editMe = doc; });
const pass0 = props.MAKER_PASS;
props.MAKER_PASS = 'wrong';
let threw = '';
try { sandbox.sendAdminSummaries(); } catch (err) { threw = err.message; }
props.MAKER_PASS = pass0;
check('a failed run throws', /answered 401/.test(threw), threw.slice(0, 80));
check('a failed run keeps its place', props['SUMMARY_' + DB] === before);
sandbox.sendAdminSummaries();
check('the next run sends what the failed one missed', sentMail.length === 3 && /Edit Me \(eddie\)/.test(sentMail[2].body));

// ---- the pure part, without a server
const s = sandbox.summarizeChanges([
  { _id: 's-x', _rev: '4-a', title: 'X', added: 0, edited: 5, editedBy: 'u-b' },
  { _id: 'h-s-x|000002-a', of: 's-x', rev: '2-a', replacedBy: 'u-a', version: { title: 'X' } },
  { _id: 'h-s-x|000003-a', of: 's-x', rev: '3-a', replacedBy: 'u-b', version: { title: 'X' } },
  { _id: 's-old', _rev: '1-a', title: 'Old offline song', added: 0 },
  { _id: 'h-s-y|000005-a', of: 's-y', rev: '5-a', replacedBy: 'u-c', version: { title: 'Y before' } },
  { _id: 's-z', _rev: '3-a', _deleted: true },
  { _id: 'h-s-z|000002-a', of: 's-z', rev: '2-a', replacedBy: 'u-d', version: { title: 'Z' } },
], 10, { a: 'viewer' }, { a: 'viewer' });
check('edits counted from kept copies', JSON.stringify(s.edited.find(x => x.id === 's-x')?.edits) === JSON.stringify([{ who: 'u-a', times: 1 }, { who: 'u-b', times: 1 }]));
check('a first revision counts as added, whatever its date', s.added.some(x => x.id === 's-old'));
check("an edit whose song didn't come along uses the copy's title", s.edited.some(x => x.id === 's-y' && x.title === 'Y before'));
check('an old-style delete (nothing kept) takes its title from the copy', s.deleted.some(x => x.id === 's-z' && x.title === 'Z'));
check('no people changes, none listed', s.people.length === 0);

// ---- put the church's lists back for the other tests
await setLevel('vic', 'viewer');
await setLevel('leo', 'viewer');
await setLevel('newbie', null);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
