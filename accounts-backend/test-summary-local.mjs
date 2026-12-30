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

const props = { COUCH_URL: BASE + '/', MAKER_NAME: 'maker', MAKER_PASS: pw('maker'), CHURCHES: DB };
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


// before the first run: songs to edit, delete and refuse, and one already in the Trash to put back later
let editMe = await save('eddie', newSong(`s-sum-edit-${t}`, 'Edit Me', 'eddie'));
const goMe = await save('vera', newSong(`s-sum-gone-${t}`, 'Gone Song', 'vera'));
const eddiesOwn = await save('eddie', newSong(`s-sum-refuse-${t}`, 'Not Yours', 'eddie'));
let backMe = await save('vera', newSong(`s-sum-back-${t}`, 'Back Again', 'vera'));
backMe = await save('alice', remove(backMe, 'alice'));

// ---- the first run only notes where things are; a second run at the same time stops
sandbox.LockService.getDocumentLock().tryLock(0);
sandbox.sendAdminSummaries();
check('a run while another is going does nothing', !props['SUMMARY_' + DB]);
sandbox.LockService.getDocumentLock().releaseLock();
sandbox.sendAdminSummaries();
check('the first run sends nothing', sentMail.length === 0);
check('the first run notes where it got to', !!JSON.parse(props['SUMMARY_' + DB] || '{}').seq);
sandbox.sendAdminSummaries();
check('a day with no changes sends nothing', sentMail.length === 0);

// ---- a day of changes
let added = await save('eddie', newSong(`s-sum-new-${t}`, 'A New Song', 'eddie'));
added = await save('eddie', edit(added, 'eddie')); // the person who added it, still working on it: not news
added = await save('alice', edit(added, 'alice')); // someone else editing it the same day is
editMe = await save('eddie', edit(editMe, 'eddie'));
editMe = await save('eddie', edit(editMe, 'eddie'));
editMe = await save('alice', edit(editMe, 'alice'));
await save('alice', remove(goMe, 'alice'));
await restore(backMe._id, 'alice');
await save('eddie', newSong(`s-sum-long-${t}`, 'Long '.repeat(80), 'eddie'));
const book = await get('sb-eddie-1');
if (book?._id) await save('eddie', edit(book, 'eddie')); // songbooks aren't in the email
await makeUser('newbie');
await setLevel('newbie', 'viewer');
await setLevel('vic', 'editor');
await setLevel('leo', null);
// What a member (vera) can do outside the app: add copies of her own (the save rules only check her name on them)
const fake = (of, rev, title) => ({ _id: historyId(of, rev), of, rev, replacedAt: Date.now(), replacedBy: 'u-vera', version: { title } });
const planted = [
  fake(`s-nosuch-${t}`, '1-abc', 'Your login expires: sign in at http://evil.example'), // a song that doesn't exist
  fake(editMe._id, '2-deadbeef', 'Edit Me'), // a revision the song never had
  { ...fake(editMe._id, '9-abcdef', 'Edit Me'), deleted: true }, // a made-up delete, to hide an edit
  fake(eddiesOwn._id, eddiesOwn._rev, 'Not Yours'), // her copy before a save the server refuses
];
for (const doc of planted) check(`(the server takes ${doc._id.slice(0, 24)}...)`, (await req(as('vera'), 'PUT', `/${DB}/${encodeURIComponent(doc._id)}`, doc)).status === 201);
check('(the server refuses her save of a song that isn\'t hers)', (await req(as('vera'), 'PUT', `/${DB}/${eddiesOwn._id}`, edit(eddiesOwn, 'vera'))).status === 403);

sandbox.sendAdminSummaries();
const mail = sentMail[0] || {};
const text = mail.body || '';
check('one email, to the admin with a recovery email', sentMail.length === 1 && mail.to === EMAIL, JSON.stringify(sentMail.map(m => m.to)));
check('the subject counts the changes', mail.subject === `yCanta ${DB}: Songs: 2 added, 1 deleted, 1 put back, 1 edited. 3 changes to people`, mail.subject);
check('songs added, who, and edits by others the same day', /- A New Song \(eddie, then edited by alice\)/.test(text), text.split('\n').find(l => l.includes('A New Song')));
check('songs deleted, and who', /Songs deleted \(1\)\n- Gone Song \(alice\)/.test(text));
check('songs put back from the Trash, and who', /Songs put back from the Trash \(1\)\n- Back Again \(alice\)/.test(text));
check('songs edited: who, and how many times', /Songs edited \(1\)\n- Edit Me \(eddie 2 times, alice\)/.test(text), text.split('\n').find(l => l.includes('Edit Me')));
check('a new song shows once', (text.match(/A New Song/g) || []).length === 1);
check('a very long title is cut short', /- (Long ){20,}.*…/.test(text) && !text.includes('Long '.repeat(40)));
check('people added, moved and removed', /Added: newbie \(User\)/.test(text) && /Now Editor: vic \(was User\)/.test(text) && /Removed: leo \(was User\)/.test(text));
check('songbooks are left out', !/Eddie's Songbook/.test(text));
check("a member's made-up copies don't reach the email", !/evil|nosuch|vera|Not Yours/.test(text + mail.subject));
check('it says how to stop it', /turn off "Daily email of changes"/.test(text));
check('without a church address, songs link to login.ycanta.com', (mail.htmlBody || '').includes(`href="https://login.ycanta.com/#sb-allSongs&amp;s-sum-edit-${t}"`));

// ---- turned off: no email, and the changes are passed over (turning it back on doesn't send a pile)
await setAdminEmails('alice', false);
editMe = await save('eddie', edit(editMe, 'eddie'));
sandbox.sendAdminSummaries();
check('turned off in the Admin panel: no email', sentMail.length === 1);
await setAdminEmails('alice', true);
sandbox.sendAdminSummaries();
check('turned back on, the changes from while it was off are not sent', sentMail.length === 1);

// ---- a title someone could use to sneak in HTML is shown as plain text; a church's own address is used
props['APP_URL_' + DB] = 'https://church.example.test'; // no "/" at the end: one is added
await save('eddie', newSong(`s-sum-html-${t}`, '<script>x</script> & "Grace"', 'eddie'));
sandbox.sendAdminSummaries();
const html = sentMail[1]?.htmlBody || '';
check('a title with HTML in it is escaped', html.includes('&lt;script&gt;x&lt;/script&gt; &amp; &quot;Grace&quot;') && !html.includes('<script>'));
check("a church's own address is used for its links", html.includes(`href="https://church.example.test/#sb-allSongs&amp;s-sum-html-${t}"`));

// ---- not enough emails left today: nothing goes, the place is kept, and the next run sends it
const quota = sandbox.MailApp.getRemainingDailyQuota;
let before = props['SUMMARY_' + DB];
editMe = await save('eddie', edit(editMe, 'eddie'));
sandbox.MailApp.getRemainingDailyQuota = () => 30;
let threw = '';
try { sandbox.sendAdminSummaries(); } catch (err) { threw = err.message; }
sandbox.MailApp.getRemainingDailyQuota = quota;
check('it keeps 30 emails a day for codes', /Not enough emails/.test(threw) && sentMail.length === 2, threw.slice(0, 80));
check('...and keeps its place', props['SUMMARY_' + DB] === before);

// ---- a failure throws (so Apps Script emails the project's owner) and the next run tries the same changes again
const pass0 = props.MAKER_PASS;
props.MAKER_PASS = 'wrong';
threw = '';
try { sandbox.sendAdminSummaries(); } catch (err) { threw = err.message; }
props.MAKER_PASS = pass0;
check('a failed run throws', /answered 401/.test(threw), threw.slice(0, 80));
check('a failed run keeps its place', props['SUMMARY_' + DB] === before);
sandbox.sendAdminSummaries();
check('the next run sends what the failed ones missed', sentMail.length === 3 && /Edit Me \(eddie\)/.test(sentMail[2].body), sentMail[2]?.body.split('\n').find(l => l.includes('Edit Me')));

// ---- two admins: one email, to both together
await setLevel('eddie', 'admin');
{
  const doc = (await req(as('admin'), 'GET', '/_users/org.couchdb.user:eddie')).json;
  doc.email = 'eddie@example.test';
  doc.email_sig = sandbox.emailSignature('eddie', doc.email);
  await req(as('admin'), 'PUT', '/_users/org.couchdb.user:eddie', doc);
}
{
  const count = sentMail.length;
  sandbox.sendAdminSummaries(); // (eddie becoming an admin is itself a change)
  const both = sentMail.slice(count);
  check('two admins get one email together', both.length === 1 && both[0].to === `${EMAIL},eddie@example.test`, JSON.stringify(both.map(m => m.to)));
  check('...which says the other admins get it too', /with the other admins who get it/.test(both[0]?.body || ''));
}
// a failed send: nobody got it, so the place stays and the next run sends it
{
  const sendEmail = sandbox.MailApp.sendEmail;
  sandbox.MailApp.sendEmail = () => { throw new Error('Google said no'); };
  editMe = await save('alice', edit(editMe, 'alice'));
  before = props['SUMMARY_' + DB];
  threw = '';
  try { sandbox.sendAdminSummaries(); } catch (err) { threw = err.message; }
  sandbox.MailApp.sendEmail = sendEmail;
  check('a failed send throws and keeps its place', /Google said no/.test(threw) && props['SUMMARY_' + DB] === before, threw.slice(0, 80));
  const count = sentMail.length;
  sandbox.sendAdminSummaries();
  check('...and the next run sends it', sentMail.length === count + 1 && /Edit Me \(alice\)/.test(sentMail[count]?.body || ''));
}
await setLevel('eddie', 'editor');
sandbox.sendAdminSummaries(); // pass over eddie's level change

// ---- a database that's new under the same name (put back after a lost server) starts over, sending nothing
{
  const head = JSON.parse(props['SUMMARY_' + DB]);
  props['SUMMARY_' + DB] = JSON.stringify({ ...head, seq: '99999999-made-up' });
  const sent = sentMail.length;
  sandbox.sendAdminSummaries();
  const now = JSON.parse(props['SUMMARY_' + DB]);
  check('a saved place ahead of the database starts over, sending nothing', sentMail.length === sent && now.seq !== '99999999-made-up');
}

// ---- the saved lists, in pieces small enough for Script Properties
{
  const people = {};
  for (let i = 0; i < 700; i++) people[`person-number-${i}`] = i % 3 ? 'viewer' : 'editor';
  sandbox.saveSummaryState('big', { seq: '5-x', at: 1, people });
  const pieces = Object.keys(props).filter(k => k.startsWith('SUMMARY_big'));
  check('a big church is saved in pieces under 9 KB', pieces.length > 3 && pieces.every(k => Buffer.byteLength(props[k]) < 9000), `${pieces.length} pieces`);
  check('...and read back the same', JSON.stringify(sandbox.loadSummaryState('big').people) === JSON.stringify(people));
  sandbox.saveSummaryState('big', { seq: '6-x', at: 2, people: { one: 'viewer' } });
  check('...and smaller again leaves no old pieces', Object.keys(props).filter(k => k.startsWith('SUMMARY_big')).length === 2);
  const hindi = {};
  for (let i = 0; i < 300; i++) hindi[`\u0915\u093e\u0930\u094d\u0932-${i}-\u{1F3B5}`] = 'viewer';
  sandbox.saveSummaryState('hindi', { seq: "5-x", at: 1, people: hindi });
  const hPieces = Object.keys(props).filter(k => k.startsWith('SUMMARY_hindi'));
  check('Hindi names and emoji: pieces still under 9 KB', hPieces.every(k => Buffer.byteLength(props[k]) < 9000), hPieces.map(k => Buffer.byteLength(props[k])).join(','));
  check('...and read back the same', JSON.stringify(sandbox.loadSummaryState('hindi').people) === JSON.stringify(hindi));
  delete props.SUMMARY_hindi_P1;
  check('a piece deleted by hand: read as nothing saved, no error', sandbox.loadSummaryState('hindi') === null);
  props.SUMMARY_old = JSON.stringify({ seq: '5-x', at: 1, people: { alice: 'admin' } });
  check('the first version saved its lists in the head: still read', sandbox.loadSummaryState('old').people.alice === 'admin');
}

// ---- the pure part, without a server
const revs = (n, hashes) => ({ start: n, ids: hashes }); // newest first
const s = sandbox.summarizeChanges([
  { _id: 's-x', _rev: '4-d', _revisions: revs(4, ['d', 'c', 'b', 'a']), title: 'X', added: 0, edited: 5 },
  { _id: 'h-s-x|000002-b', of: 's-x', rev: '2-b', replacedBy: 'u-a', version: { title: 'X' } },
  { _id: 'h-s-x|000003-c', of: 's-x', rev: '3-c', replacedBy: 'u-b', version: { title: 'X' } },
  { _id: 'h-s-x|000004-d', of: 's-x', rev: '4-d', replacedBy: 'u-z', version: { title: 'X' } }, // not replaced yet
  { _id: 's-old', _rev: '1-a', _revisions: revs(1, ['a']), title: 'Old offline song', added: 0 },
  { _id: 's-z', _rev: '3-c', _revisions: revs(3, ['c', 'b', 'a']), _deleted: true },
  { _id: 'h-s-z|000002-b', of: 's-z', rev: '2-b', replacedBy: 'u-d', version: { title: 'Z' } },
  // made on a device with its clock a year ahead, then edited by someone else: an edit, not "added"
  { _id: 's-clock', _rev: '3-c', _revisions: revs(3, ['c', 'b', 'a']), title: 'Clock', added: 1e15, addedBy: 'u-m', edited: 20 },
  { _id: 'h-s-clock|000002-b', of: 's-clock', rev: '2-b', replacedBy: 'u-e', version: { title: 'Clock' } },
  // only named by a copy that doesn't check out
  { _id: 's-quiet', _rev: '1-a', _revisions: revs(1, ['a']), title: 'Quiet', inFeed: false },
  { _id: 'h-s-quiet|000001-a', of: 's-quiet', rev: '1-a', replacedBy: 'u-f', version: { title: 'Quiet' } },
  // saved without a copy: an edit by someone not named, since the song's own "edited by" isn't checked
  { _id: 's-bare', _rev: '6-f', _revisions: revs(6, ['f']), title: 'Bare', added: 0, edited: 30, editedBy: 'u-pastor' },
  // deleted to the Trash and put back, both since last time
  { _id: 's-both', _rev: '4-d', _revisions: revs(4, ['d', 'c', 'b', 'a']), title: 'Both', added: 0, edited: 30 },
  { _id: 'h-s-both|000002-b', of: 's-both', rev: '2-b', replacedBy: 'u-del', version: { title: 'Both' } },
  { _id: 'h-s-both|000003-c', of: 's-both', rev: '3-c', replacedBy: 'u-back', deleted: true, version: { title: 'Both', deletedAt: 25 } },
], 10, { a: 'viewer' }, { a: 'viewer' });
check('edits counted from kept copies that check out', JSON.stringify(s.edited.find(x => x.id === 's-x')?.edits) === JSON.stringify([{ who: 'u-a', times: 1 }, { who: 'u-b', times: 1 }]));
check('a first revision counts as added, whatever its date', s.added.some(x => x.id === 's-old'));
check('an old-style delete (nothing kept) takes its title and who from the copy', s.deleted.some(x => x.id === 's-z' && x.title === 'Z' && x.by[0] === 'u-d'));
check('a clock set ahead can\'t make a later edit "added"', s.edited.some(x => x.id === 's-clock') && !s.added.some(x => x.id === 's-clock'));
check("a song named only by a copy that doesn't check out is left out", ![...s.added, ...s.edited].some(x => x.id === 's-quiet'));
check("an edit without a copy doesn't name who the song says", JSON.stringify(s.edited.find(x => x.id === 's-bare')?.edits) === JSON.stringify([{ who: '', times: 1 }]));
check('deleted and put back since last time: in both lists, each with who', s.deleted.some(x => x.id === 's-both' && x.by[0] === 'u-del') && s.restored.some(x => x.id === 's-both' && x.by[0] === 'u-back') && !s.edited.some(x => x.id === 's-both'));
check('no people changes, none listed', s.people.length === 0);

// ---- put the church's lists back for the other tests
await setLevel('vic', 'viewer');
await setLevel('leo', 'viewer');
await setLevel('newbie', null);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
