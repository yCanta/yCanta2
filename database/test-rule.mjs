// Every save rule, as every kind of user, against the local test server.
import { readFileSync } from 'node:fs';
import { req, as, makeUser, freshDb } from './lib.mjs';

const DB = 'church_a';
const validate = readFileSync(new URL('./validate.js', import.meta.url), 'utf8');

await freshDb(DB);
for (const u of ['alice', 'eddie', 'vera', 'vic', 'olly']) await makeUser(u);
await makeUser('leo', ['church_a-editor']);
await req(as('admin'), 'PUT', `/${DB}/_security`, {
  admins: { names: ['alice'], roles: [] },
  members: { names: ['eddie', 'vera', 'vic', 'leo'], roles: ['_admin'] }, // leo: a member whose account still has an old tag
  editors: { names: ['eddie'] },
});
const ddoc = await req(as('admin'), 'PUT', `/${DB}/_design/auth`, { validate_doc_update: validate });
if (ddoc.status !== 201) { console.log('design doc failed', ddoc); process.exit(1); }

let pass = 0, fail = 0;
const rows = [];
async function expect(label, allowed, who, method, path, body) {
  const r = await req(who ? as(who) : null, method, `/${DB}/${path}`, body);
  const ok = r.status < 300;
  const good = ok === allowed;
  good ? pass++ : fail++;
  rows.push(`${good ? 'PASS' : 'FAIL'}  ${allowed ? 'allow' : 'deny '}  ${String(r.status).padEnd(3)}  ${label}${ok ? '' : '  -> ' + (r.json?.reason || r.json?.error)}`);
  return r;
}
const get = async id => (await req(as('admin'), 'GET', `/${DB}/${encodeURIComponent(id)}`)).json;
const put = (label, allowed, who, doc) => expect(label, allowed, who, 'PUT', encodeURIComponent(doc._id), doc);
const song = (id, by, extra = {}) => ({ _id: id, title: 'Song ' + id, content: 'la', addedBy: 'u-' + by, editedBy: 'u-' + by, ...extra });

// --- songs and songbooks
await put('viewer adds own song', true, 'vera', song('s-vera1', 'vera'));
await put('viewer adds song credited to someone else', false, 'vera', song('s-fake', 'eddie'));
await put('editor adds song', true, 'eddie', song('s-eddie1', 'eddie'));
await put('viewer edits own song', true, 'vera', { ...(await get('s-vera1')), title: 'Vera edited' });
await put("viewer edits editor's song", false, 'vera', { ...(await get('s-eddie1')), title: 'nope' });
await put("viewer hands own song to someone else", false, 'vera', { ...(await get('s-vera1')), addedBy: 'u-vic' });
await put("editor edits viewer's song", true, 'eddie', { ...(await get('s-vera1')), title: 'Eddie edited' });
await put("an old 'church_a-editor' tag no longer makes an editor (#144)", false, 'leo', { ...(await get('s-vera1')), title: 'Leo edited' });
await put("church admin edits anything", true, 'alice', { ...(await get('s-eddie1')), title: 'Alice edited' });
await put("other viewer edits viewer's song", false, 'vic', { ...(await get('s-vera1')), title: 'vic' });
await put('viewer adds own songbook', true, 'vera', { _id: 'sb-vera1', title: 'Book', songrefs: [], addedBy: 'u-vera' });
await put("viewer adds a song to editor's songbook", false, 'vera', { _id: 'sb-eddie1', title: 'E', songrefs: [], addedBy: 'u-eddie' });

// delete and restore (whole-doc delete, as the Trash branch does it)
const v1 = await get('s-vera1');
const del = await put('viewer deletes own song (keeps body)', true, 'vera', { ...v1, _deleted: true, deletedBy: 'u-vera', deletedAt: Date.now() });
const tomb = (await req(as('admin'), 'GET', `/${DB}/s-vera1?rev=${del.json.rev}&revs=true`)).json;
const { _deleted, deletedBy, deletedAt, _revisions, ...restored } = tomb;
// The app restores on the device and sync carries it up, so send it the way sync does (new_edits:false)
const synced = (hash) => ({ new_edits: false, docs: [{ ...restored, _rev: `${_revisions.start + 1}-${hash}`, _revisions: { start: _revisions.start + 1, ids: [hash, ..._revisions.ids] } }] });
const syncRestore = async (label, allowed, who, hash) => {
  const r = await req(as(who), 'POST', `/${DB}/_bulk_docs`, synced(hash));
  const ok = r.status === 201 && !(r.json?.[0]?.error);
  const good = ok === allowed; good ? pass++ : fail++;
  rows.push(`${good ? 'PASS' : 'FAIL'}  ${allowed ? 'allow' : 'deny '}  ${r.status}  ${label}${ok ? '' : '  -> ' + (r.json?.[0]?.reason || r.json?.reason)}`);
};
await syncRestore('other viewer restores it (via sync)', false, 'vic', 'aaaa1111');
await syncRestore('viewer restores own song (via sync)', true, 'vera', 'bbbb2222');
const live = (await req(as('admin'), 'GET', `/${DB}/s-vera1`)).json;
const back = live.title === v1.title && !live._deleted; back ? pass++ : fail++;
rows.push(`${back ? 'PASS' : 'FAIL'}  restored song is live with its title: ${live.title} (${live._rev})`);
await put("viewer deletes editor's song", false, 'vera', { ...(await get('s-eddie1')), _deleted: true });
const v1b = await get('s-vera1');
await expect('viewer deletes own song the old way (no body)', true, 'vera', 'DELETE', `s-vera1?rev=${v1b._rev}`);
const e1 = await get('s-eddie1');
await expect('editor deletes any song the old way', true, 'eddie', 'DELETE', `s-eddie1?rev=${e1._rev}`);

// --- a song's sheet music (#175): { mxl: base64 .mxl (a zip, so it starts "UEs"), name, added, addedBy }, checked
// for everyone, church admins too. The rule doesn't open the file, so a made-up zip start is enough here.
const mxl = (length = 400) => ('UEsDBBQAAAAI' + 'A'.repeat(length)).slice(0, length);
const music = (extra = {}) => ({ mxl: mxl(), name: 'Old 100th.mxl', added: Date.now(), ...extra });
await put('viewer adds a song with music', true, 'vera', song('s-mus-vera', 'vera', { music: music({ addedBy: 'u-vera' }) }));
await put('editor adds a song with music', true, 'eddie', song('s-mus-eddie', 'eddie', { music: music({ addedBy: 'u-eddie' }) }));
await put("editor replaces the music on a viewer's song", true, 'eddie', { ...(await get('s-mus-vera')), music: music({ name: 'New.mxl', addedBy: 'u-eddie' }) });
await put("viewer adds music to an editor's song", false, 'vic', { ...(await get('s-mus-eddie')), music: music({ addedBy: 'u-vic' }) });
await put("viewer removes the music from someone else's song", false, 'vic', (({ music: _, ...rest }) => rest)(await get('s-mus-vera')));
await put('viewer removes the music from their own song', true, 'vera', (({ music: _, ...rest }) => rest)(await get('s-mus-vera')));
await put('viewer adds music to their own song again', true, 'vera', { ...(await get('s-mus-vera')), music: music() });
await put('music of exactly 280000 characters (the limit)', true, 'eddie', { ...(await get('s-mus-eddie')), music: music({ mxl: mxl(280000) }) });
await put('church admin saves music over the limit (280004 characters)', false, 'alice', { ...(await get('s-mus-eddie')), music: music({ mxl: mxl(280004) }) });
await put('church admin saves music that is only text', false, 'alice', { ...(await get('s-mus-eddie')), music: 'x' });
await put('editor saves music that is null', false, 'eddie', { ...(await get('s-mus-eddie')), music: null });
await put('editor saves music that is a list', false, 'eddie', { ...(await get('s-mus-eddie')), music: [mxl()] });
await put("editor saves music that isn't base64", false, 'eddie', { ...(await get('s-mus-eddie')), music: music({ mxl: 'UEsD<script>AAAA' }) });
await put('editor saves base64 ending in ===', false, 'eddie', { ...(await get('s-mus-eddie')), music: music({ mxl: mxl(397) + '===' }) });
await put("editor saves music that isn't a zip (.mxl)", false, 'eddie', { ...(await get('s-mus-eddie')), music: music({ mxl: 'PD94' + 'A'.repeat(396) }) });
await put('editor saves music with no mxl', false, 'eddie', { ...(await get('s-mus-eddie')), music: { name: 'x.mxl' } });
await put('editor saves music with an empty name', false, 'eddie', { ...(await get('s-mus-eddie')), music: music({ name: '' }) });
await put('editor saves music whose name is a number', false, 'eddie', { ...(await get('s-mus-eddie')), music: music({ name: 7 }) });
await put('editor saves music whose name has < in it', false, 'eddie', { ...(await get('s-mus-eddie')), music: music({ name: '<img src=x onerror=alert(1)>.mxl' }) });
await put('editor saves music with a 201-letter name', false, 'eddie', { ...(await get('s-mus-eddie')), music: music({ name: 'a'.repeat(197) + '.mxl' }) });
await put("editor saves music whose 'added' isn't a time", false, 'eddie', { ...(await get('s-mus-eddie')), music: music({ added: 'today' }) });
await put('editor saves music with something else inside it', false, 'eddie', { ...(await get('s-mus-eddie')), music: music({ junk: 'x'.repeat(5000) }) });
await put('church admin saves music with something else inside it', false, 'alice', { ...(await get('s-mus-eddie')), music: music({ fingerprint: 'abc' }) });
await put('editor saves music with all four parts', true, 'eddie', { ...(await get('s-mus-eddie')), music: music({ addedBy: 'u-eddie' }) });
await put('editor deletes a song with music (keeps the body, as the Trash does)', true, 'eddie', { ...(await get('s-mus-eddie')), _deleted: true, deletedBy: 'u-eddie', deletedAt: Date.now() });
// a phone pushing a song with music that's too big (sync, new_edits:false) is refused the same way
const musicSync = await req(as('alice'), 'POST', `/${DB}/_bulk_docs`, { new_edits: false, docs: [
  { ...song('s-mus-sync', 'alice'), music: music({ mxl: mxl(300000) }), _rev: '1-eeee' },
] });
const musicSyncGone = (await req(as('admin'), 'GET', `/${DB}/s-mus-sync`)).status === 404;
musicSyncGone ? pass++ : fail++;
rows.push(`${musicSyncGone ? 'PASS' : 'FAIL'}  deny   sync push of a song with too-big music is refused, church admin too -> ${JSON.stringify(musicSync.json)}`);

// --- comments
await put('viewer starts a comment thread', true, 'vera', { _id: 'c_sb-x_s-y', comments: [{ date: 1, user: 'u-vera', comment: 'hi' }] });
let c = await get('c_sb-x_s-y');
await put('other viewer adds own comment', true, 'vic', { ...c, comments: [...c.comments, { date: 2, user: 'u-vic', comment: 'yo' }] });
c = await get('c_sb-x_s-y');
await put("viewer changes someone else's comment", false, 'vic', { ...c, comments: [{ ...c.comments[0], comment: 'edited' }, c.comments[1]] });
await put('viewer adds a comment as someone else', false, 'vic', { ...c, comments: [...c.comments, { date: 3, user: 'u-vera', comment: 'fake' }] });
await put('viewer removes comments', false, 'vic', { ...c, comments: [c.comments[1]] });
await put('viewer deletes the thread', false, 'vic', { ...c, _deleted: true });
await put("editor changes someone else's comment", false, 'eddie', { ...c, comments: [{ ...c.comments[0], comment: 'tidied' }, c.comments[1]] });
await put('viewer edits own comment in a thread', true, 'vic', { ...c, comments: [c.comments[0], { ...c.comments[1], comment: 'yo!', edited: 5 }] });
c = await get('c_sb-x_s-y');
await put('viewer turns comments into a non-list', false, 'vic', { ...c, comments: { length: 2, 0: c.comments[0], 1: c.comments[1] } });
await put('viewer moves own comment to another time', false, 'vic', { ...c, comments: [c.comments[0], { ...c.comments[1], date: 99 }] });
await put('viewer removes own comment but keeps the words', false, 'vic', { ...c, comments: [c.comments[0], { ...c.comments[1], removed: { by: 'u-vic', date: 7 } }] });
await put('viewer removes own comment in a thread (cleared)', true, 'vera', { ...c, comments: [{ ...c.comments[0], comment: '', removed: { by: 'u-vera', date: 6 } }, c.comments[1]] });
c = await get('c_sb-x_s-y');
await put("church admin removes anyone's comment in a thread", true, 'alice', { ...c, comments: [c.comments[0], { ...c.comments[1], comment: '', removed: { by: 'u-alice', date: 8 } }] });
c = await get('c_sb-x_s-y');
await put('viewer deletes the whole thread', false, 'vera', { ...c, _deleted: true });

// one comment per record: "c_<book>_<song>|<when>"
await put('viewer adds a comment of their own', true, 'vera', { _id: 'c_sb-x_s-y|a1', sb: 'sb-x', song: 's-y', date: 10, user: 'u-vera', comment: 'hello' });
await put('viewer adds a comment as someone else (one record)', false, 'vic', { _id: 'c_sb-x_s-y|a2', date: 11, user: 'u-vera', comment: 'fake' });
await put('viewer adds a comment that starts out removed', false, 'vic', { _id: 'c_sb-x_s-y|a3', date: 12, user: 'u-vic', comment: '', removed: { by: 'u-vic', date: 12 } });
let one = await get('c_sb-x_s-y|a1');
await put("other viewer edits someone else's comment", false, 'vic', { ...one, comment: 'changed' });
await put("editor edits someone else's comment", false, 'eddie', { ...one, comment: 'changed' });
await put("editor removes someone else's comment", false, 'eddie', { ...one, comment: '', removed: { by: 'u-eddie', date: 13 } });
await put('viewer edits own comment', true, 'vera', { ...one, comment: 'hello there', edited: 14 });
one = await get('c_sb-x_s-y|a1');
await put('viewer changes the time on own comment', false, 'vera', { ...one, date: 1 });
await put('viewer hands own comment to someone else', false, 'vera', { ...one, user: 'u-vic' });
await expect('viewer deletes own comment outright', false, 'vera', 'DELETE', `${encodeURIComponent(one._id)}?rev=${one._rev}`);
await put('viewer removes own comment but keeps the words (one record)', false, 'vera', { ...one, removed: { by: 'u-vera', date: 15 } });
await put('viewer removes own comment (cleared)', true, 'vera', { ...one, comment: '', removed: { by: 'u-vera', date: 15 } });
await put('editor adds own comment', true, 'eddie', { _id: 'c_sb-x_s-y|a4', date: 16, user: 'u-eddie', comment: 'mine' });
const ed = await get('c_sb-x_s-y|a4');
await put('editor removes own comment', true, 'eddie', { ...ed, comment: '', removed: { by: 'u-eddie', date: 17 } });
await put('viewer adds a comment', true, 'vic', { _id: 'c_sb-x_s-y|a6', date: 19, user: 'u-vic', comment: 'by vic' });
const vics = await get('c_sb-x_s-y|a6');
await put("church admin removes anyone's comment", true, 'alice', { ...vics, comment: '', removed: { by: 'u-alice', date: 20 } });
await put('viewer saves the built-in "All Songs" songbook', false, 'vera', { _id: 'sb-allSongs', title: 'x', addedBy: 'u-vera' });
await put('church admin saves the built-in "Favorite Songs" songbook', false, 'alice', { _id: 'sb-favoriteSongs', title: 'x', addedBy: 'u-alice' });

// --- saved export settings
await put('viewer saves own export settings', true, 'vera', { _id: 'cfg-sb-x' + 'u-vera', cfg: [], name: '' });
await put('viewer saves own named export settings', true, 'vera', { _id: 'cfg-sb-x' + 'u-vera:Big Print', cfg: [], name: 'Big Print' });
await put("viewer saves someone else's export settings", false, 'vera', { _id: 'cfg-sb-x' + 'u-eddie', cfg: [], name: '' });
await put("viewer sneaks a name onto someone else's", false, 'vera', { _id: 'cfg-sb-x' + 'u-eddie:u-vera', cfg: [], name: '' });
const cfg = await get('cfg-sb-xu-vera');
await expect('viewer deletes own export settings', true, 'vera', 'DELETE', `cfg-sb-xu-vera?rev=${cfg._rev}`);

// --- profiles and favorites
await put('viewer creates own profile', true, 'vera', { _id: 'u-vera', name: 'vera', fav_sbs: [], fav_songs: [] });
await put('viewer adds a favorite', true, 'vera', { ...(await get('u-vera')), fav_songs: ['s-eddie1'] });
await put("viewer changes someone else's profile", false, 'vera', { _id: 'u-eddie', name: 'eddie', fav_sbs: [], fav_songs: [] });
await put("editor changes someone else's profile", false, 'eddie', { ...(await get('u-vera')), fav_songs: [] });
await put("church admin changes someone's profile", true, 'alice', { ...(await get('u-vera')), fav_songs: [] });

// --- category list
await put('church admin creates categories', true, 'alice', { _id: 'categories', categories: ['Joy'] });
await put('viewer changes categories', false, 'vera', { ...(await get('categories')), categories: ['x'] });
await put('editor changes categories', true, 'eddie', { ...(await get('categories')), categories: ['Joy', 'Hope'] });
const login = await put('viewer login re-puts categories with no rev (putIfNotExists)', false, 'vera', { _id: 'categories', categories: [] });
rows.push(`      -> status the app sees at login: ${login.status} (putIfNotExists only ignores 409)`);

// --- kept old versions (#138 phase 2)
const hist = (by, of = 's-vera1', rev = '3-abc123') => {
  let [n, h] = rev.split('-'); n = n.padStart(6, '0');
  return { _id: `h-${of}|${n}-${h}`, of, rev, replacedAt: Date.now(), replacedBy: 'u-' + by, version: { title: 'old' } };
};
await put('viewer keeps an old version', true, 'vera', hist('vera'));
await put('viewer keeps an old version of a song they can\'t edit', true, 'vic', hist('vic', 's-eddie1'));
await put('old version credited to someone else', false, 'vera', hist('eddie', 's-vera1', '4-abc'));
await put('old version whose name doesn\'t match', false, 'vera', { ...hist('vera', 's-vera1', '5-abc'), _id: 'h-s-vera1|000006-abc' });
await put('old version with no revision', false, 'vera', { ...hist('vera', 's-vera1', '7-abc'), rev: undefined });
await put('editor changes an old version', false, 'eddie', { ...(await get('h-s-vera1|000003-abc123')), version: { title: 'faked' } });
await put('viewer removes own old version', false, 'vera', { ...(await get('h-s-vera1|000003-abc123')), _deleted: true });
await put('church admin removes an old version', true, 'alice', { ...(await get('h-s-vera1|000003-abc123')), _deleted: true });
await put('outsider keeps an old version', false, 'olly', hist('olly', 's-x'));
await put('viewer keeps an old version of their profile', false, 'vera', hist('vera', 'u-vera'));
await put('viewer keeps an old version of an export setup', false, 'vera', hist('vera', 'cfg-sb-1u-vera'));
await put('viewer keeps an old version of a songbook', true, 'vera', hist('vera', 'sb-vera1', '2-abc'));
// an old version of a song keeps what its music was, never the file itself (#175)
const histMusic = (by, rev, aboutMusic) => ({ ...hist(by, 's-vera1', rev), version: { title: 'old', music: aboutMusic } });
await put("viewer keeps an old version with what its music was", true, 'vera', histMusic('vera', '8-abc', { name: 'Old 100th.mxl', added: 1, addedBy: 'u-vera', fingerprint: 'k3x9' }));
await put('viewer keeps an old version with the music file in it', false, 'vera', histMusic('vera', '9-abc', music()));
await put('church admin keeps an old version with the music file in it', false, 'alice', { ...histMusic('vera', '10-abc', music()), replacedBy: 'u-alice' });
// the same version kept on two devices offline: the second arrives by sync as its own branch
const histSync = await req(as('vic'), 'POST', `/${DB}/_bulk_docs`, { new_edits: false, docs: [
  { ...hist('vic', 's-eddie1'), _rev: '1-ffff0000' },
] });
const histOk = histSync.status === 201 && !histSync.json?.[0]?.error;
histOk ? pass++ : fail++;
rows.push(`${histOk ? 'PASS' : 'FAIL'}  allow  same old version from a second device (sync) -> ${JSON.stringify(histSync.json)}`);

// the download filter the app uses: no h- docs, deleted docs still come through, even an old-style
// delete that kept only _id and _rev
const gone = await req(as('alice'), 'PUT', `/${DB}/s-gone`, song('s-gone', 'alice'));
await req(as('alice'), 'DELETE', `/${DB}/s-gone?rev=${gone.json.rev}`);
const pulled = await req(as('vera'), 'POST', `/${DB}/_changes?filter=_selector&include_docs=true`, { selector: { _id: { $not: { $regex: '^h-' } } } });
const pulledIds = pulled.json.results.map(r => r.id);
const filterOk = !pulledIds.some(id => id.startsWith('h-')) && pulledIds.includes('s-vera1') && pulledIds.includes('s-gone');
filterOk ? pass++ : fail++;
rows.push(`${filterOk ? 'PASS' : 'FAIL'}  download filter: ${pulledIds.length} docs, none h-, deleted ones included`);

// --- version groups (#90): songs = { song id: who added it }; members link and unlink only their own songs
const group = (id, songs, by = 'vera') => ({ _id: id, songs, addedBy: 'u-' + by, editedBy: 'u-' + by });
await put('viewer links two of their own songs', true, 'vera', group('v-vera', { 's-va': 'u-vera', 's-vb': 'u-vera' }));
await put("viewer links own song with someone else's", false, 'vera', group('v-mixed', { 's-va2': 'u-vera', 's-e9': 'u-eddie' }));
await put("viewer links two songs that aren't theirs", false, 'vic', group('v-others', { 's-e7': 'u-eddie', 's-e8': 'u-eddie' }, 'vic'));
await put('editor links anyone\'s songs', true, 'eddie', group('v-ed', { 's-e1': 'u-eddie', 's-v1': 'u-vic' }, 'eddie'));
let vg = await get('v-ed');
await put("viewer adds own song to a group of someone else's", true, 'vera', { ...vg, songs: { ...vg.songs, 's-vc': 'u-vera' } });
vg = await get('v-ed');
await put("viewer adds someone else's song to a group", false, 'vera', { ...vg, songs: { ...vg.songs, 's-e5': 'u-eddie' } });
await put("viewer takes someone else's song out", false, 'vera', { ...vg, songs: { 's-e1': 'u-eddie', 's-vc': 'u-vera' } });
await put("viewer changes who added someone else's song", false, 'vera', { ...vg, songs: { ...vg.songs, 's-v1': 'u-vera' } });
await put('viewer hands own entry to someone else', false, 'vera', { ...vg, songs: { ...vg.songs, 's-vc': 'u-vic' } });
await put("viewer deletes a group with others' songs", false, 'vera', { ...vg, _deleted: true });
await put('viewer takes own song back out', true, 'vera', { ...vg, songs: { 's-e1': 'u-eddie', 's-v1': 'u-vic' } });
vg = await get('v-ed');
await put("song's adder takes it out, leaving one song", true, 'vic', { ...vg, songs: { 's-e1': 'u-eddie' } });
await put('outsider links songs', false, 'olly', group('v-olly', { 's-o1': 'u-olly', 's-o2': 'u-olly' }, 'olly'));
await put('signed-out link', false, null, group('v-anon', { 's-a1': 'u-anon', 's-a2': 'u-anon' }));
await put('editor saves a group whose songs are a list', false, 'eddie', group('v-list', ['s-e1', 's-e2'], 'eddie'));
await put('editor saves a group holding a songbook', false, 'eddie', group('v-book', { 's-e1': 'u-eddie', 'sb-x': 'u-eddie' }, 'eddie'));
await put('editor saves a group with no "who added"', false, 'eddie', group('v-who', { 's-e1': 'u-eddie', 's-e2': 1 }, 'eddie'));
// joining two groups: one gets all the songs, the other is deleted
await put('editor starts a second group', true, 'eddie', group('v-ed2', { 's-e3': 'u-eddie', 's-va': 'u-vera' }, 'eddie'));
const vVera = await get('v-vera'), vEd2 = await get('v-ed2');
await put("viewer joins a group of someone else's songs into theirs", false, 'vera', { ...vVera, songs: { ...vVera.songs, ...vEd2.songs } });
await put('editor joins two groups (one gets every song)', true, 'eddie', { ...vVera, songs: { ...vVera.songs, ...vEd2.songs } });
await put('editor joins two groups (the other is deleted)', true, 'eddie', { ...vEd2, _deleted: true });
const vVera2 = await get('v-vera');
await expect("viewer deletes a group holding someone else's song the old way", false, 'vera', 'DELETE', `v-vera?rev=${vVera2._rev}`);
await put('viewer makes another group of own songs', true, 'vera', group('v-vera3', { 's-vd': 'u-vera', 's-ve': 'u-vera' }));
const vVera3 = await get('v-vera3');
await expect('viewer deletes a group of only their own songs', true, 'vera', 'DELETE', `v-vera3?rev=${vVera3._rev}`);
await put('church admin changes any group', true, 'alice', { ...(await get('v-vera')), songs: { 's-va': 'u-vera', 's-zz': 'u-nobody' } });
// a group made offline arrives by sync (new_edits:false, so the rule sees no old version)
const vgSync = await req(as('vic'), 'POST', `/${DB}/_bulk_docs`, { new_edits: false, docs: [
  { ...group('v-sync-bad', { 's-v1': 'u-vic', 's-e1': 'u-eddie' }, 'vic'), _rev: '1-cccc' },
  { ...group('v-sync-ok', { 's-v1': 'u-vic', 's-v2': 'u-vic' }, 'vic'), _rev: '1-dddd' },
] });
const vgBad = (await req(as('admin'), 'GET', `/${DB}/v-sync-bad`)).status, vgOk = (await req(as('admin'), 'GET', `/${DB}/v-sync-ok`)).status;
const vgSyncGood = vgSync.status === 201 && vgOk === 200 && vgBad === 404;
vgSyncGood ? pass++ : fail++;
rows.push(`${vgSyncGood ? 'PASS' : 'FAIL'}  sync push of groups: own songs saved (${vgOk}), someone else's refused (${vgBad})`);
const vgPulled = (await req(as('vera'), 'POST', `/${DB}/_changes?filter=_selector`, { selector: { _id: { $not: { $regex: '^h-' } } } })).json.results.map(r => r.id);
const vgDown = vgPulled.includes('v-vera') && vgPulled.includes('v-ed2');
vgDown ? pass++ : fail++;
rows.push(`${vgDown ? 'PASS' : 'FAIL'}  version groups (and deleted ones) come down with the app's download filter`);

// --- everything else
await put('viewer saves an unknown kind of doc', false, 'vera', { _id: 'x-thing' });
await put('editor saves an unknown kind of doc', false, 'eddie', { _id: 'x-thing' });
await put('church admin saves an unknown kind of doc', true, 'alice', { _id: 'x-thing' });
await expect('editor changes the rule itself', false, 'eddie', 'PUT', '_design/auth', { ...(await get('_design/auth')), validate_doc_update: 'function(){}' });
await expect('church admin can update the rule', true, 'alice', 'PUT', '_design/auth', { ...(await get('_design/auth')) });
await put('outsider saves anything', false, 'olly', song('s-olly', 'olly'));
await put('signed-out save', false, null, song('s-anon', 'anon'));

// --- sync: a phone pushing a mix of allowed and refused docs (PouchDB uses new_edits:false)
const bulk = await req(as('vera'), 'POST', `/${DB}/_bulk_docs`, { new_edits: false, docs: [
  { ...song('s-sync-ok', 'vera'), _rev: '1-aaaa' },
  { ...song('s-sync-bad', 'eddie'), _rev: '1-bbbb' },
] });
const okDoc = (await req(as('admin'), 'GET', `/${DB}/s-sync-ok`)).status;
const badDoc = (await req(as('admin'), 'GET', `/${DB}/s-sync-bad`)).status;
const goodSync = bulk.status === 201 && okDoc === 200 && badDoc === 404;
goodSync ? pass++ : fail++;
rows.push(`${goodSync ? 'PASS' : 'FAIL'}  sync push: allowed doc saved (${okDoc}), refused doc skipped (${badDoc}); reply ${JSON.stringify(bulk.json)}`);

console.log(rows.join('\n'));
console.log(`\n${pass} passed, ${fail} failed`);
