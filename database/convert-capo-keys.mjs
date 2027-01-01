// One-time fix for old capo keys (#176). Before songs had a Capo field, people wrote the capo into the Key, like
// "F (D capo 3)". This turns each such song in one church's database into Key F and Capo 3, with its chords in F,
// the key people sing. Most of these songs have their chords written for the guitar (in D here): those chords
// move up. A song whose chords are already in the sung key only has its Key split. The work is done by
// Transposer.splitCapoKey in myTransposer.js, the same code the app uses when it imports a song.
//
// A server admin (Carl or Evan) runs it, one church at a time. It only looks until you add --save:
//
//   COUCH_URL=https://name:password@your.server node database/convert-capo-keys.mjs church_name
//   COUCH_URL=https://name:password@your.server node database/convert-capo-keys.mjs church_name --save
//
// With no COUCH_URL it uses the local test server (database/.admin-pass). The address is never printed, since it
// carries the password.
//
// What --save does, for each song it lists:
//   - keeps a copy of the song as it was, as the app does before any save (an "h-" doc, so it shows in the song's
//     Old versions and can be put back)
//   - saves the song with its new Key, Capo and chords. Its "edited" date and "edited by" stay as they were: this
//     changes how the song is stored, not what anyone wrote.
// Songs it can't be sure of ("check the chords") keep their chords and only have the Key split. Look at those
// in the app after saving. Songs that mention a capo only in their words, not in the Key, are left alone.
import fs from 'node:fs';
import vm from 'node:vm';

const [dbName, ...flags] = process.argv.slice(2);
const save = flags.includes('--save');
if (!dbName || flags.some(flag => flag !== '--save')) {
  console.log('Use: node database/convert-capo-keys.mjs <church database> [--save]');
  process.exit(1);
}

// The server and its admin sign-in, from COUCH_URL (or the local test server)
let base = 'http://127.0.0.1:5984', auth;
if (process.env.COUCH_URL) {
  const url = new URL(process.env.COUCH_URL);
  auth = [decodeURIComponent(url.username), decodeURIComponent(url.password)];
  url.username = url.password = '';
  base = url.origin + url.pathname.replace(/\/$/, '');
} else {
  auth = ['admin', fs.readFileSync(new URL('./.admin-pass', import.meta.url), 'utf8').trim()];
}
const headers = {
  'Content-Type': 'application/json',
  Authorization: 'Basic ' + Buffer.from(auth.join(':')).toString('base64'),
};
async function couch(method, path, body) {
  const res = await fetch(`${base}/${encodeURIComponent(dbName)}${path}`, { method, headers, body: body && JSON.stringify(body) });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${json?.reason || json?.error || ''}`);
  return json;
}

// The app's chord code, run here as it runs in a browser
const sandbox = {};
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(new URL('../myTransposer.js', import.meta.url), 'utf8'), sandbox);
const { splitCapoKey } = sandbox.window.Transposer;

// A kept old version's id, as historyId() in db.js makes it
function historyId(id, rev) {
  const [num, hash] = rev.split('-');
  return `h-${id}|${num.padStart(6, '0')}-${hash}`;
}

const songs = (await couch('GET', `/_all_docs?include_docs=true&startkey=${encodeURIComponent('"s-"')}&endkey=${encodeURIComponent('"s-￰"')}`))
  .rows.map(row => row.doc).filter(doc => doc && !doc._deleted);
const changes = songs.map(doc => ({ doc, split: splitCapoKey(doc) })).filter(({ split }) => split);
const leftAlone = songs.filter(doc => /capo|fret/i.test(String(doc.key || '')) && !splitCapoKey(doc));

console.log(`${dbName}: ${songs.length} songs, ${changes.length} with a capo in the Key${save ? '' : ' (looking only: add --save to change them)'}\n`);
for (const { doc, split } of changes) {
  const what = split.unsure ? 'check the chords: they fit neither key, so they stay as they are'
    : split.moved ? 'chords move to the sung key' : 'chords were already in the sung key';
  console.log(`  ${doc.title}: "${doc.key}" -> Key ${split.doc.key}, Capo ${split.doc.capo}; ${what}`);
}
if (leftAlone.length) {
  console.log(`\nLeft alone (the Key mentions a capo, but not in a way this can read):`);
  for (const doc of leftAlone) console.log(`  ${doc.title}: "${doc.key}"`);
}
if (save && changes.length) {
  let saved = 0;
  for (const { doc, split } of changes) {
    try {
      const { _id, _rev, _deleted, _revisions, _conflicts, _attachments, ...version } = doc;
      try {
        await couch('PUT', `/${encodeURIComponent(historyId(_id, _rev))}`,
          { of: _id, rev: _rev, replacedAt: Date.now(), replacedBy: 'the capo key update', version });
      } catch (err) {
        if (!/409/.test(err.message)) throw err; // 409: that version is already kept
      }
      delete split.doc.search; // the app builds a song's search text when it's shown (#90), and drops the old saved one
      await couch('PUT', `/${encodeURIComponent(_id)}`, split.doc);
      saved++;
    } catch (err) {
      console.error(`  Couldn't save ${doc.title}: ${err.message}`);
    }
  }
  console.log(`\nSaved ${saved} of ${changes.length}.`);
}
