// tests/capo.mjs — the capo and printing in another key (#176, #177), in myTransposer.js.
//
// Run with plain `node tests/capo.mjs`. No framework, no npm packages, no browser, no CouchDB.
//
// What's covered:
//   1. Transposer.keyName: which Keys are one key the chords can move from.
//   2. Transposer.capoKey and keyLabel: F with capo 3 is played as D, and the Key says "D · Capo 3 (F)".
//   3. Transposer.songIn: a copy of a song with its chords (and intro chords) in another key or with a capo,
//      the saved song left as it was, slash chords keeping both notes, and a song with no usable key unmoved.
//   4. Every song with chords in "Public Domain.json": moved to each key and back, its chords come out the
//      same (up to sharps and flats), and no chord is lost.
//   5. Transposer.splitCapoKey: an old Key like "F (D capo 3)" becomes Key F and Capo 3, with the chords moved to F
//      only when they were written for the guitar (as in all the sample songs but Farther Along).

import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert';

let passed = 0, failed = 0;
function ok(condition, label) {
  if (condition) { passed++; }
  else { failed++; console.error('  FAIL: ' + label); }
}
function same(actual, expected, label) {
  try { assert.deepEqual(actual, expected); ok(true, label); }
  catch (err) { failed++; console.error('  FAIL: ' + label + '\n    expected: ' + JSON.stringify(expected) + '\n    actual:   ' + JSON.stringify(actual)); }
}

const root = new URL('../', import.meta.url);
const sandbox = {};
sandbox.window = sandbox; // as in a browser, where window is the page itself
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(new URL('myTransposer.js', root), 'utf8'), sandbox);
const T = sandbox.window.Transposer;

console.log('1. keyName');
same(T.keyName('F'), 'F', 'F');
same(T.keyName(' Bb '), 'Bb', 'spaces around');
same(T.keyName('F#m'), 'F#m', 'a minor key');
same(T.keyName(''), null, 'empty');
same(T.keyName('F (D capo 3)'), null, 'old capo words');
same(T.keyName('H'), null, 'not a key');

console.log('2. capoKey and keyLabel');
same(T.capoKey('F', 3), 'D', 'F capo 3 is D');
same(T.capoKey('Bb', 3), 'G', 'Bb capo 3 is G');
same(T.capoKey('E', 2), 'D', 'E capo 2 is D');
same(T.capoKey('E', 4), 'C', 'E capo 4 is C');
same(T.capoKey('Cm', 3), 'Am', 'Cm capo 3 is Am');
same(T.capoKey('D', 5), 'A', 'D capo 5 is A');
same(T.capoKey('F', 2), 'Eb', 'F capo 2 is Eb');
same(T.capoKey('F', 0), 'F', 'no capo');
same(T.keyLabel('F', 3), 'D · Capo 3 (F)', 'label with a capo');
same(T.keyLabel('F', 0), 'F', 'label without a capo');
same(T.keyLabel('', 3), '', 'no key: nothing to say');

console.log('3. songIn');
const song = {
  _id: 's-test', title: 'Test', key: 'F', introduction: 'Intro: F Bb C7 F',
  content: [[{ type: 'verse' }, ['<c>F</c>Hark the <c>Bb</c>herald <c>C7</c>angels <c>F/A</c>sing', 'no chords here']]],
};
const saved = JSON.stringify(song);
const capo = T.songIn(song, { capo: 3 });
same(capo.content[0][1][0], '<c>D</c>Hark the <c>G</c>herald <c>A7</c>angels <c>D/F#</c>sing', 'capo 3: D shapes, slash chord keeps both notes');
same(capo.content[0][1][1], 'no chords here', 'a line with no chords is the same');
same(capo.introduction, 'Intro: D G A7 D', 'intro chords move, the word Intro: stays');
same(capo.key, 'D · Capo 3 (F)', 'the key says what the chords are');
same(JSON.stringify(song), saved, 'the saved song is not changed');
const inG = T.songIn(song, { key: 'G' });
same(inG.content[0][1][0], '<c>G</c>Hark the <c>C</c>herald <c>D7</c>angels <c>G/B</c>sing', 'printed in G');
same(inG.key, 'G', 'its key is G');
const inGcapo = T.songIn(song, { key: 'G', capo: 5 });
same(inGcapo.content[0][1][0], '<c>D</c>Hark the <c>G</c>herald <c>A7</c>angels <c>D/F#</c>sing', 'G with capo 5: D shapes');
same(inGcapo.key, 'D · Capo 5 (G)', 'its key says so');
same(T.songIn(song, {}).content, song.content, 'no key and no capo: the same chords');
const oldWords = { ...song, key: 'F (D capo 3)' };
same(T.songIn(oldWords, { key: 'G' }).content, song.content, 'a Key that is not one key: nothing moves');
same(T.songIn(oldWords, { key: 'G' }).key, 'F (D capo 3)', 'and its Key stays as it was');
const minor = { ...song, key: 'Em', content: [[{ type: 'verse' }, ['<c>Em</c>One <c>C</c>two <c>B7</c>three']]] };
same(T.songIn(minor, { key: 'Gm' }).content[0][1][0], '<c>Gm</c>One <c>D#</c>two <c>D7</c>three', 'a minor song (spelled as the key list always has: sharps for G)');
same(T.songIn(minor, { capo: 2 }).content[0][1][0], '<c>Dm</c>One <c>A#</c>two <c>A7</c>three', 'a minor song with a capo');

console.log('4. Every song in Public Domain.json, to each key and back');
const book = JSON.parse(fs.readFileSync(new URL('Public Domain.json', root), 'utf8'));
const songs = (book.songs || book).map(row => row.doc || row).filter(doc => T.keyName(doc.key) && JSON.stringify(doc.content).includes('<c>'));
// the same note, whatever its spelling (A# and Bb)
const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const sound = chord => chord.replace(/[A-G][b#]?/g, n => `<${NOTE[n] ?? n}>`);
const chordsOf = doc => doc.content.flatMap(([, lines]) => lines.flatMap(line => [...String(line).matchAll(/<c>([^<]*)<\/c>/g)].map(m => m[1])));
let checked = 0;
for (const doc of songs) {
  const before = chordsOf(doc).map(sound);
  for (const key of T.keys) {
    const there = T.songIn(doc, { key: key + (T.keyName(doc.key).endsWith('m') ? 'm' : '') });
    const back = T.songIn({ ...there, key: T.keyName(there.key) }, { key: doc.key });
    const after = chordsOf(back).map(sound);
    if (after.length !== before.length || after.some((c, i) => c !== before[i])) {
      failed++; console.error(`  FAIL: ${doc.title} to ${key} and back`); break;
    }
    checked++;
  }
}
ok(checked > 1000, `checked ${checked} round trips`);

console.log('5. splitCapoKey: old "F (D capo 3)" keys');
const old = {
  _id: 's-old', title: 'Old', key: 'F (D capo 3)', introduction: 'D A D',
  content: [[{ type: 'verse' }, ['<c>D</c>Come, Thou Al<c>A</c>mighty <c>D</c>King, <c>G</c>help <c>Bm</c>us']]],
};
const split = T.splitCapoKey(old);
same([split.doc.key, split.doc.capo, split.moved, split.unsure], ['F', 3, true, false], 'Key F, Capo 3, chords moved');
same(split.doc.content[0][1][0], '<c>F</c>Come, Thou Al<c>C</c>mighty <c>F</c>King, <c>Bb</c>help <c>Dm</c>us', 'chords now in F');
same(split.doc.introduction, 'F C F', 'intro chords too');
same(old.key, 'F (D capo 3)', 'the song it was given is not changed');
const inSung = { ...old, key: 'C (A capo 3)', introduction: '', content: [[{ type: 'verse' }, ['<c>C</c>Tempted and <c>F</c>tried, <c>G7</c>we <c>C</c>oft']]] };
const split2 = T.splitCapoKey(inSung);
same([split2.doc.key, split2.doc.capo, split2.moved], ['C', 3, false], 'chords already in the sung key: only the Key splits');
same(split2.doc.content, inSung.content, 'and the chords stay');
const other = T.splitCapoKey({ ...old, key: 'Cm (Capo 3 Am)', introduction: '', content: [[{ type: 'verse' }, ['<c>Am</c>Lord I <c>Dm</c>went to <c>E7</c>church <c>Am</c>one day']]] });
same([other.doc.key, other.doc.capo, other.moved, other.doc.content[0][1][0]], ['Cm', 3, true, '<c>Cm</c>Lord I <c>Fm</c>went to <c>G7</c>church <c>Cm</c>one day'], '"Cm (Capo 3 Am)"');
same(T.splitCapoKey({ ...old, key: 'F' }), null, 'a plain key: nothing to do');
same(T.splitCapoKey({ ...old, capo: 3 }), null, 'already has a Capo: nothing to do');
same(T.splitCapoKey({ ...old, key: 'F (E capo 3)' }), null, 'a Key that does not add up: left alone');
const bare = T.splitCapoKey({ ...old, key: 'E capo 2', content: [[{ type: 'verse' }, ['<c>D</c>Search <c>G</c>me, O <c>D</c>God']]], introduction: '' });
same([bare.doc.key, bare.doc.capo, bare.moved, bare.doc.content[0][1][0]], ['E', 2, true, '<c>E</c>Search <c>A</c>me, O <c>E</c>God'], '"E capo 2", no chord key written');
// The sample songs: every one with a capo in its Key splits, and only Farther Along keeps its chords
const withCapo = (book.songs || book).map(row => row.doc || row).filter(doc => /capo/i.test(doc.key || ''));
const results = withCapo.map(doc => [doc.title, T.splitCapoKey(doc)]);
ok(results.length === 23 && results.every(([, r]) => r && !r.unsure), 'all 23 sample songs with a capo split, none unsure');
same(results.filter(([, r]) => r && !r.moved).map(([title]) => title), ['Farther Along'], 'only Farther Along had chords in the sung key');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
