// tests/music.mjs: the sheet music module's reading, matching, syllables and refit (#175).
//
// Run with plain `node tests/music.mjs`. No framework, no npm packages, no browser, no CouchDB.
//
// music.js and myTransposer.js are loaded the way the app loads them, into a stand-in window. The browser's
// XML reader (DOMParser) isn't in Node, so a small one below reads the test files; JSZip (jszip.min.js) runs as
// it is. Hyphenopoly's real English and Spanish patterns are loaded from music-libs/ and handed to Music.
//
// What's covered:
//   1. Splitting words into syllables: the fix list, Hyphenopoly's patterns, the vowel rules behind them,
//      punctuation and capitals, Spanish.
//   2. Reading a song's lines (chords, &amp; and friends), and the word matcher (lcs).
//   3. The refit on made-up notes: a line with 3 fewer to 3 more syllables than notes, split lengths, splits
//      shared by two verses drawn together.
//   4. Keys and chords: respelling notes in another key, key names, chords written as MusicXML, and
//      Transposer.transposeChordText giving the same chords as the key wheel in the song view.
//   5. The test files: tests/music/old100.musicxml (the Old 100th, public domain) and
//      tests/music/refrain-satb.musicxml (an invented hymn in four parts with a refrain), read and fitted to
//      yCanta words, unchanged and edited.
//   6. Music files: a plain MusicXML file compressed into an .mxl, and the files that are turned away.

import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert';
import { fileURLToPath } from 'node:url';

let passed = 0, failed = 0;
function ok(condition, label) {
  if (condition) passed++;
  else { failed++; console.error('  FAIL: ' + label); }
}
function same(actual, expected, label) {
  // deepEqual (not deepStrictEqual): objects made inside the vm have a different Object.prototype
  try { assert.deepEqual(actual, expected); ok(true, label); }
  catch (err) { failed++; console.error('  FAIL: ' + label + '\n    expected: ' + JSON.stringify(expected) + '\n    actual:   ' + JSON.stringify(actual)); }
}
const fileUrl = name => new URL('../' + name, import.meta.url);
const file = name => fs.readFileSync(fileUrl(name), 'utf8');

// ---- A small XML reader, standing in for the browser's DOMParser. It knows just what music.js asks of a
// document: tagName, children, getAttribute, textContent and getElementsByTagName.
const XML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescapeXml = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (w, n) => (n[0] === '#' ? String.fromCodePoint(n[1].toLowerCase() === 'x' ? parseInt(n.slice(2), 16) : +n.slice(1)) : XML_ENTITIES[n] ?? w));
class XmlElement {
  constructor(tagName, attrs) { this.tagName = tagName; this.attrs = attrs; this.children = []; this.nodes = []; }
  getAttribute(name) { return name in this.attrs ? this.attrs[name] : null; }
  get textContent() { return this.nodes.map(n => (typeof n === 'string' ? n : n.textContent)).join(''); }
  getElementsByTagName(name) {
    const out = [];
    const walk = el => el.children.forEach(c => { if (c.tagName === name) out.push(c); walk(c); });
    walk(this);
    return out;
  }
}
class DOMParser {
  parseFromString(src) {
    const doc = new XmlElement('#document', {});
    const stack = [doc];
    const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?\s*>|<!\[CDATA\[([\s\S]*?)\]\]>|<\/([^\s>]+)\s*>|<([^\s>\/!?]+)((?:\s+[^\s=>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)|(<)/g;
    let m, broken = false;
    while ((m = re.exec(src))) {
      const top = stack[stack.length - 1];
      if (m[1] != null) top.nodes.push(m[1]);
      else if (m[2]) { if (stack.length < 2 || top.tagName !== m[2]) { broken = true; break; } stack.pop(); }
      else if (m[3]) {
        const attrs = {};
        for (const a of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = unescapeXml(a[2] ?? a[3]);
        const el = new XmlElement(m[3], attrs);
        top.children.push(el); top.nodes.push(el);
        if (!m[5]) stack.push(el);
      } else if (m[6] != null) top.nodes.push(unescapeXml(m[6]));
      else if (m[7]) { broken = true; break; }
    }
    if (broken || stack.length !== 1 || doc.children.length !== 1) {
      const bad = new XmlElement('#document', {});
      const root = new XmlElement('html', {});
      root.children.push(new XmlElement('parsererror', {}));
      bad.children.push(root);
      bad.documentElement = root;
      return bad;
    }
    doc.documentElement = doc.children[0];
    return doc;
  }
}

// ---- The app's files, loaded into a stand-in window
const win = { console, DOMParser, TextDecoder, TextEncoder, btoa, atob, setTimeout, clearTimeout, URL, Promise, Uint8Array, ArrayBuffer };
win.window = win;
win.self = win;
vm.createContext(win);
for (const name of ['jszip.min.js', 'myTransposer.js', 'music.js']) vm.runInContext(file(name), win, { filename: name });
const Music = win.Music;
const T = Music._test;
ok(typeof win.JSZip === 'function', 'JSZip loads in the stand-in window');
ok(Music && typeof Music.fit === 'function', 'music.js sets window.Music');

// Hyphenopoly's own patterns, read from music-libs/
const hyphenopoly = (await import(fileUrl('music-libs/hyphenopoly-6.1.0/hyphenopoly.module.js'))).default;
const hyphenator = hyphenopoly.config({
  require: ['en-us', 'es'], minWordLength: 2, hyphen: '­',
  loader: (f, dir) => fs.promises.readFile(fileURLToPath(new URL(f, dir))),
});
Music.injectHyphenator('en', await hyphenator.get('en-us'));
Music.injectHyphenator('es', await hyphenator.get('es'));

// ---- 1. Syllables
console.log('1. Syllables');
const syl = (w, lang = 'en') => T.syllables(w, lang).join('|');
same(syl('heaven'), 'heav|en', 'fix list: heaven');
same(syl('Jesus,'), 'Je|sus,', 'fix list keeps the capital and the comma');
same(syl("Heaven's"), "Heav|en's", "fix list with 's on the end");
same(syl('every'), 'ev|ery', 'fix list: every (two syllables, as sung)');
same(syl("didn't"), "did|n't", 'fix list with an apostrophe inside');
same(syl('holy'), 'ho|ly', 'the patterns leave holy whole: the vowel rule splits it');
same(syl('glory'), 'glo|ry', 'glory');
same(syl('glorious'), 'glo|ri|ous', 'glorious from the patterns');
same(syl('wonderful!'), 'won|der|ful!', 'wonderful, the ! on the last piece');
same(syl('(blessings'), '(bless|ings', 'blessings, the bracket on the first piece');
same(syl('praise'), 'praise', 'praise: one syllable (silent e)');
same(syl('creatures'), 'crea|tures', 'creatures');
same(syl('ever-flowing'), 'ev|er-|flow|ing', 'a word written with a hyphen splits at it too');
same(syl('O'), 'O', 'a one-letter word');
same(syl('alegría', 'es'), 'a|le|grí|a', 'Spanish: alegría, the vowel rule beats the patterns');
same(syl('Jesús', 'es'), 'Je|sús', 'Spanish: Jesús');
same(syl('corazón,', 'es'), 'co|ra|zón,', 'Spanish: corazón');
same(syl('país', 'es'), 'pa|ís', 'Spanish: país (an accented í is its own syllable)');
same(syl('Dios', 'es'), 'Dios', 'Spanish: Dios is one syllable');
same(syl('aleluya', 'es'), 'a|le|lu|ya', 'Spanish: aleluya');
same(syl('guerra', 'es'), 'gue|rra', 'Spanish: gu and rr');
same(syl('instante', 'es'), 'ins|tan|te', 'Spanish: three consonants between vowels');
same(T.spanishCounts('obstruir'), [3, 5], 'Spanish rule: obs-truir (tr stays together)');
same(T.englishCounts('purchased'), [3, 6], 'English rule: purchased has 2 syllables');
same(T.cutByLetters("you'd", [4]), ["you'd"], 'cutting keeps an apostrophe with its letters');
for (const w of ['Hallelujah!', 'Lord,', '"Holy', 'Señor', 'él']) same(T.syllables(w, w === 'Señor' || w === 'él' ? 'es' : 'en').join(''), w, `the pieces of ${w} join back into it`);

// ---- 2. Lines and matching
console.log('2. Lines and matching');
const line = T.lineOf('<c>G</c>Praise God from <c>D/F#</c>whom all bless<c>Em</c>ings &amp; flow<c>C</c>', 0);
same(line.text, 'Praise God from whom all blessings & flow', 'a line with its chords taken out and &amp; read');
same(line.chordsAt, [{ pos: 0, chord: 'G' }, { pos: 16, chord: 'D/F#' }, { pos: 30, chord: 'Em' }, { pos: 41, chord: 'C' }], 'each chord at the letter it sits on, the last one after the words');
same(line.words.map(w => w.norm), ['praise', 'god', 'from', 'whom', 'all', 'blessings', 'flow'], 'words without the & (no letters)');
same(T.lineOf('one<br>two', 0).words.map(w => w.text), ['one', 'two'], 'a <br> inside a line is a space');
same(T.normWord('Jesús,'), 'jesus', 'normWord takes off accents and punctuation');
same(T.normWord("You'd"), 'youd', "normWord drops the apostrophe");
same(T.lcs(['a', 'b', 'c', 'd'], ['x', 'a', 'c', 'd', 'y']), [[0, 1], [2, 2], [3, 3]], 'lcs pairs');
same(T.lcs([], ['a']), [], 'lcs of nothing');

// ---- 3. Refit on made-up notes: one line of 8 quarter notes (the 2nd and 7th are half notes)
console.log('3. Refit');
const madeNotes = lens => { let at = 0; return lens.map((len, k) => { const n = { at, len, held: false, tuplet: false, lyrics: { 1: { text: 'x', syllabic: 'single' } } }; at += len; return n; }); };
const eight = madeNotes([1, 2, 1, 1, 1, 1, 2, 1]);
for (let d = -3; d <= 3; d++) {
  const res = T.refitLine(eight, [{ first: 0, end: 8, S: 8 + d, F: 8, L: '1', unchanged: false }]);
  const r = res.lines[0];
  const want = { '-3': ['bad', true], '-2': ['melisma', false], '-1': ['melisma', false], '0': ['same', false], '1': ['split', false], '2': ['split', false], '3': ['bad', true] }[d];
  same([r.how, r.bad], want, `a line with ${d >= 0 ? '+' : ''}${d} syllables is ${want[0]}`);
  if (!r.bad) {
    same(r.places.length, 8 + d, `${d}: every syllable has a note`);
    same(res.splits.length, Math.max(0, d), `${d}: ${Math.max(0, d)} note(s) split`);
    ok(r.places[0][0] === 0 && r.places[0][1] === 0, `${d}: the first syllable is on the first note`);
  }
}
same(T.refitLine(eight, [{ first: 0, end: 8, S: 9, F: 8, L: '1' }]).splits, [6], 'one split: the longest note, the later of two');
same(T.refitLine(eight, [{ first: 0, end: 8, S: 10, F: 8, L: '1' }]).splits, [1, 6], 'two splits: both half notes');
same(T.refitLine(eight, [{ first: 0, end: 8, S: 6, F: 8, L: '1' }]).lines[0].say, '2 more notes than syllables (held)', 'the words for 2 more notes');
same(T.refitLine(eight, [{ first: 0, end: 8, S: 9, F: 8, L: '1' }]).lines[0].say, '1 more syllable than notes (note split)', 'the words for 1 more syllable');
same(T.refitLine(eight, [{ first: 0, end: 8, S: 11, F: 8, L: '1' }]).lines[0].say, '3 more syllables than notes: shows as words', 'the words for 3 more syllables');
// Two verses drawn over the same notes: verse 2 has one more syllable, so one note splits and verse 1 holds over it
const shared = T.refitLine(eight, [{ first: 0, end: 8, S: 8, F: 8, L: '1', unchanged: true, fileNotes: [0, 1, 2, 3, 4, 5, 6, 7] }, { first: 0, end: 8, S: 9, F: 8, L: '2' }]);
same(shared.splits, [6], 'two verses: the split one needs');
same(shared.lines[0].places.map(p => p.join('.')), ['0.0', '1.0', '2.0', '3.0', '4.0', '5.0', '6.0', '7.0'], 'verse 1 keeps its notes, holding over the split half');
same(shared.lines[0].extend[6], true, 'verse 1 is held on at the split note');
same(shared.lines[1].places.length, 9, 'verse 2 sings both halves');
same([shared.lines[0].how, shared.lines[0].say], ['same', 'fits'], 'verse 1 still fits');
// A held (tied) note never gets a syllable; a tuplet note is never split
const tied = madeNotes([1, 1, 1, 1]); tied[2].held = true;
same(T.refitLine(tied, [{ first: 0, end: 4, S: 3, F: 3, L: '1' }]).lines[0].places.map(p => p[0]), [0, 1, 3], 'a tied note is skipped');
const trip = madeNotes([2, 1, 1]); trip[0].tuplet = true;
same(T.refitLine(trip, [{ first: 0, end: 3, S: 4, F: 3, L: '1' }]).splits, [2], 'a tuplet note is not split');
// The split lengths always add up to the note, and each half can be written
for (const q of [4, 3, 2, 1.5, 1, 0.75, 0.5]) {
  const [a, b] = Music.splitLen(q);
  ok(a + b === q && Music.noteType(a) && Music.noteType(b), `a ${q}-quarter note splits into ${a} + ${b}, both writable`);
}
same(Music.splitLen(0.25), null, 'a sixteenth note is not split');
same(Music.splitLen(2.5), null, 'a length the table does not have is not split');
same(Music.noteType(1.5), { type: 'quarter', dots: 1 }, 'a dotted quarter');

// ---- 4. Keys and chords
console.log('4. Keys and chords');
const K = name => Music.keyFromName(name);
const pitch = (step, alter, octave) => ({ step, alter, octave });
same(Music.respell(pitch('F', 1, 4), K('G'), K('F')), pitch('E', 0, 4), 'G to F: F# becomes E natural');
same(Music.respell(pitch('F', 1, 4), K('G'), K('A')), pitch('G', 1, 4), 'G to A: F# becomes G#');
same(Music.respell(pitch('B', 0, 4), K('G'), K('Bb')), pitch('D', 0, 5), 'G to Bb: B4 becomes D5');
same(Music.respell(pitch('C', 0, 5), K('G'), K('Eb')), pitch('A', -1, 4), 'G to Eb: C5 becomes Ab4 (down)');
same(Music.respell(pitch('G', 0, 4), K('Em'), K('A')), pitch('C', 0, 5), 'an Em song picked to A moves up 5, like its chords');
same(Music.respell(pitch('D', 1, 4), K('E'), K('F')), pitch('E', 0, 4), 'E to F: D# becomes E natural');
same([K('Em').step, K('Em').minor, K('Em').fifths], ['E', true, 1], 'Em: home note E, minor, one sharp (like G major)');
same([K('A#').name, K('A#').fifths], ['Bb', -2], 'A# is written as Bb');
same([K('D#').name, K('G#').name, K('G#m').name], ['Eb', 'Ab', 'G#m'], 'D# and G# as Eb and Ab; G#m stays');
same([K('F#').fifths, K('Bb').fifths, K('C').fifths], [6, -2, 0], 'sharps and flats of a few keys');
same(K('Cmaj7')?.minor, false, 'maj is not minor');
same(K('nonsense'), null, 'not a key');
same([Music.keyFromFifths(1, 'major').name, Music.keyFromFifths(1, 'minor').name, Music.keyFromFifths(-3, 'major').name], ['G', 'Em', 'Eb'], 'keys from MusicXML');
same(Music.chordXml('G'), '<harmony print-frame="no"><root><root-step>G</root-step></root><kind>major</kind></harmony>', 'a G chord');
same(Music.chordXml('F#m7'), '<harmony print-frame="no"><root><root-step>F</root-step><root-alter>1</root-alter></root><kind text="m7">minor-seventh</kind></harmony>', 'F#m7');
same(Music.chordXml('D/F#'), '<harmony print-frame="no"><root><root-step>D</root-step></root><kind>major</kind><bass><bass-step>F</bass-step><bass-alter>1</bass-alter></bass></harmony>', 'D/F# keeps its bass note');
ok(Music.chordXml('C2').includes('<kind text="2">other</kind>'), 'C2 keeps its text');
ok(Music.chordXml('Gsus').includes('<kind text="sus">suspended-fourth</kind>'), 'Gsus');
ok(Music.chordXml('N.C.').includes('<kind text="N.C.">none</kind>'), 'something that is not a chord is kept as text');
ok(Music.chordXml('A&B').includes('text="&amp;B"'), 'chord text is escaped');

// The key wheel in the song view, run on a stand-in page: its chords must come out the same as
// Transposer.transposeChordText gives for every key.
function keyWheel(chords, startKey) {
  const cs = chords.map(t => ({ textContent: t }));
  const keyEl = { textContent: startKey };
  let links = [];
  const document = {
    querySelector: sel => (sel === 'key' ? keyEl : null),
    querySelectorAll: sel => (sel === '#song chunk' ? [{ children: [{}], querySelectorAll: () => cs }] : []),
    createElement: () => ({
      set innerHTML(html) {
        links = [...html.matchAll(/<a [^>]*>([^<]*)<\/a>/g)].map(m => ({
          textContent: m[1], handlers: {}, classList: { add() {}, remove() {} },
          addEventListener(type, fn) { this.handlers[type] = fn; },
        }));
      },
      querySelectorAll: () => links,
    }),
  };
  win.document = document;
  win.Transposer({ parentNode: { after() {} } }, {});
  return { pick(name) { const link = links.find(l => l.textContent === name); link.handlers.click({ preventDefault() {}, target: link }); return cs.map(c => c.textContent); } };
}
const CHORDS = ['G', 'Am7', 'D/F#', 'C2', 'Em', 'Bb', 'F#m7b5', 'Gsus4', 'Dsus', 'A7', 'Cmaj7', 'E/G#', 'Am7/G', 'Ebdim', 'C#m'];
const KEY_NAMES = ['Ab', 'A', 'A#', 'Bb', 'B', 'C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G#'];
const VALUES = { Ab: 0, A: 1, 'A#': 2, Bb: 2, B: 3, C: 4, 'C#': 5, Db: 5, D: 6, 'D#': 7, Eb: 7, E: 8, F: 9, 'F#': 10, Gb: 10, G: 11, 'G#': 0 };
let wheelAgrees = 0;
for (const target of KEY_NAMES) {
  const shown = keyWheel(CHORDS, 'G').pick(target);
  const delta = VALUES[target] - VALUES.G;
  const text = CHORDS.map(c => win.Transposer.transposeChordText(c, delta, target));
  if (JSON.stringify(shown) === JSON.stringify(text)) wheelAgrees++;
  else same(text, shown, `transposeChordText matches the key wheel for G to ${target}`);
}
same(wheelAgrees, KEY_NAMES.length, `transposeChordText matches the key wheel in all ${KEY_NAMES.length} keys`);
const tc = (c, from, to) => win.Transposer.transposeChordText(c, VALUES[to] - VALUES[from], to);
same([tc('D/F#', 'G', 'A'), tc('D/F#', 'G', 'F'), tc('Am7/G', 'G', 'F'), tc('D/F#', 'G', 'Bb')], ['E/G#', 'C/E', 'Gm7/F', 'F/A'], 'a slash chord keeps both notes');
same([tc('G', 'G', 'Bb'), tc('Em', 'G', 'A'), tc('F#m7b5', 'G', 'F'), tc('C2', 'G', 'D')], ['Bb', 'F#m', 'Em7b5', 'G2'], 'plain chords move and keep their endings');
same(win.Transposer.transposeChordText('G', 2, 'nonsense'), 'G', 'an unknown key leaves the chord alone');
// The key wheel's steps as they were before the chord speller was shared (#175), copied here: every chord
// without a slash must still come out the same, from every key to every key.
const OLD_KEYS = Object.entries(VALUES).map(([name, value]) => ({ name, value, type: name.length === 1 ? 'N' : name[1] === '#' ? 'S' : 'F' }));
const OLD_REGEX = /([A-G][b#]?(2|5|6|7|9|11|13|6\/9|7-5|7-9|7#5|7#9|7\+5|7\+9|7b5|7b9|7sus2|7sus4|add2|add4|add9|aug|dim|dim7|m\/maj7|m6|m7|m7b5|m9|m11|m13|maj7|maj9|maj11|maj13|mb5|m|sus|sus2|sus4)*)/g;
function oldTranspose(text, delta, targetName) {
  const byName = n => OLD_KEYS.find(k => k.name === (n.endsWith('m') ? n.slice(0, -1) : n));
  const target = byName(targetName);
  const oldChord = text.match(OLD_REGEX)?.[0];
  if (!oldChord) return text;
  const root = oldChord.length > 1 && (oldChord[1] === 'b' || oldChord[1] === '#') ? oldChord.slice(0, 2) : oldChord[0];
  const old = byName(root);
  if (!old) return text;
  const value = (old.value + delta + 12) % 12;
  const type = ['A', 'A#', 'B', 'C', 'C#', 'D', 'D#', 'E', 'F#', 'G', 'G#'].includes(target.name) ? 'S' : 'F';
  const next = OLD_KEYS.find(k => k.value === value && (k.type === 'N' || k.type === type)) || OLD_KEYS.find(k => k.value === value);
  return text.replace(OLD_REGEX, next.name + oldChord.slice(root.length));
}
const MANY = ['A', 'Bb', 'B', 'C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'G#', 'A#', 'D#']
  .flatMap(r => ['', 'm', '7', 'm7', 'maj7', 'sus', 'sus4', '2', 'add9', 'dim', 'm7b5', ' (x2)'].map(e => r + e)).concat(['N.C.', 'x']);
let oldSame = 0, oldTotal = 0;
for (const from of Object.keys(VALUES)) for (const to of Object.keys(VALUES)) {
  for (const c of MANY) {
    oldTotal++;
    const now = win.Transposer.transposeChordText(c, VALUES[to] - VALUES[from], to), before = oldTranspose(c, VALUES[to] - VALUES[from], to);
    if (now === before) oldSame++;
    else if (oldTotal - oldSame < 4) same(now, before, `${c} from ${from} to ${to} as before`);
  }
}
same(oldSame, oldTotal, `every chord without a slash moves as it did before (${oldTotal} tried)`);

// ---- 5. The test files, fitted to yCanta words
console.log('5. The test files');
const old100xml = file('tests/music/old100.musicxml');
const old100 = Music.read(old100xml);
same([old100.ok, old100.problem, old100.title], [true, null, 'All People That on Earth Do Dwell'], 'the Old 100th reads');
same([old100.notes.length, old100.lyricNumbers, old100.measures.length], [32, ['1', '2', '3', '4'], old100.measures.length], 'its 32 notes and 4 verses');
same([old100.key.fifths, old100.carrier.part, old100.carrier.voice], [1, 0, '1'], 'its key and the voice with the words');
same(old100.notes[1].lyrics['1'], { text: 'peo', syllabic: 'begin', extend: false }, 'a syllable under a note');
same([old100.notes[0].at, old100.notes[1].at, old100.notes[8].at], [0, 2, 10], 'where notes start, in quarter notes');

const VERSES = [
  ['All people that on earth do dwell,', 'Sing to the Lord with cheerful voice;', 'Him serve with fear, his praise forth tell;', 'Come ye before him and rejoice.'],
  ['The Lord, ye know, is God indeed;', 'Without our aid he did us make;', 'We are his folk, he doth us feed,', 'And for his sheep he doth us take.'],
  ['O enter then his gates with praise;', 'Approach with joy his courts unto;', 'Praise, laud, and bless his name always,', 'For it is seemly so to do.'],
  ['For why? the Lord our God is good;', 'His mercy is for ever sure;', 'His truth at all times firmly stood,', 'And shall from age to age endure.'],
];
const chorded = l => '<c>G</c>' + l.replace(' ', ' <c>D</c>'); // a chord at the start and on the second word
const song = content => ({ _id: 's-test', title: 'All People That on Earth Do Dwell', key: 'G', langs: ['en'], content });
const verse = lines => [{ type: 'verse' }, lines];
let f = await Music.fit(old100, song(VERSES.map(v => verse(v.map(chorded)))));
same([f.ok, f.problem, f.tunes.length], [true, null, 1], 'unchanged words: one tune');
same(f.parts.map(p => [p.status, p.lyric]), [['music', '1'], ['music', '2'], ['music', '3'], ['music', '4']], 'each verse found on its own line of words');
same(f.tunes[0].parts, [0, 1, 2, 3], 'all four verses stacked under the tune');
same(f.tunes[0].splits, [], 'no notes split');
same(f.parts[0].lines.map(l => [l.first, l.end]), [[0, 8], [8, 16], [16, 24], [24, 32]], 'the line starts, 8 notes each');
ok(f.parts.every(p => p.lines.every(l => l.how === 'same' && l.say === 'fits')), 'every line fits as it is');
same(f.parts[0].lines[0].syllables.map(s => s.text).join(' '), 'All peo ple that on earth do dwell,', "the file's own split, with yCanta's punctuation");
same(f.parts[0].lines[0].syllables.map(s => s.chords), [['G'], ['D'], [], [], [], [], [], []], 'chords on the syllables they sit on');
ok(f.parts[0].lines[0].syllables.every(s => s.fromFile), 'unchanged words keep the file split');
same(f.report.filter(r => r.level !== 'ok'), [], 'nothing in the report but fits');

// Edits: a word with one more syllable, one with one fewer, three more, a fifth verse, a comment, a repeat
const edited = VERSES.map(v => v.slice());
edited[0][1] = 'Sing to the Lord with joyful, glad voice;';       // +1: 9 syllables
edited[1][1] = 'Without our aid he made us;';                     // -1: 7 syllables
edited[2][3] = 'For it is seemly and right so to do it.';         // +3: can't be fitted
f = await Music.fit(old100, song([
  ...edited.map(verse),
  [{ type: 'comment' }, ['Sing it slowly']],
  verse(['Praise God from whom all blessings flow;', 'Praise him, all creatures here below;', 'Praise him above, ye heavenly host;', 'Praise Father, Son, and Holy Ghost.']),
  verse(edited[1]),
]));
same(f.parts.map(p => p.status), ['music', 'music', 'words', 'music', 'comment', 'music', 'music'], 'statuses after the edits');
same([f.parts[0].lines[1].how, f.parts[0].lines[1].say], ['split', '1 more syllable than notes (note split)'], 'the +1 line splits a note');
same(f.tunes[0].splits.length, 2, 'two notes split for the whole tune (this line, and the fifth verse "heav-en-ly")');
same([f.parts[1].lines[1].how, f.parts[1].lines[1].say], ['melisma', '1 more note than syllables (held)'], 'the -1 line holds a syllable over two notes');
same([f.parts[2].reason, f.parts[2].lines[3].say], ['needs-fixing', '3 more syllables than notes: shows as words'], 'the +3 line sends its whole verse to words');
same([f.parts[5].borrowedFrom, f.parts[5].tune], [0, 0], 'a fifth verse not in the music is sung to the first verse');
same(f.parts[5].lines.map(l => l.syllables.length), [8, 8, 9, 8], 'its words are placed too');
same([f.parts[6].dupOf, f.parts[6].status], [1, 'music'], 'a repeated verse follows its first copy');
same(f.tunes[0].parts, [0, 1, 3, 5], 'the tune draws the verses that fit (not the one that needs fixing, nor the repeat)');
// Verse 1 didn't need the split in line 2, so it holds a syllable over it
const v1line2 = f.parts[3].lines[1];
same(v1line2.syllables.length, 8, 'another verse in the tune keeps its 8 syllables');
ok(v1line2.syllables.some(s => s.extend), 'and holds one of them over the split note');

// A line added (no word of it in the music) sends the verse to words
f = await Music.fit(old100, song([verse([...VERSES[0].slice(0, 2), 'Something quite new here now', ...VERSES[0].slice(2)])]));
same([f.parts[0].status, f.parts[0].reason], ['words', 'needs-fixing'], 'a line added: the verse shows as words');
// Not English or Spanish
f = await Music.fit(old100, { ...song(VERSES.map(verse)), langs: ['hi'] });
same([f.ok, f.problem], [false, 'language'], 'a Hindi song shows words');

// The four-part hymn: verses 1 and 2 on lyrics 1 and 2, the refrain on lyric 1 after them
const satb = Music.read(file('tests/music/refrain-satb.musicxml'));
same([satb.ok, satb.carrier.part, satb.carrier.voice, satb.lyricNumbers], [true, 0, '1', ['1', '2']], 'the hymn reads; the soprano carries the words');
same(satb.notes.length, 32, 'the soprano has 32 notes (the tied one counted, rests and the alto left out)');
same(satb.measures[0].implicit && satb.measures[0].len, 1, 'a one-beat pickup bar');
same(satb.notes[1].chordSize, 2, 'soprano and alto on one stem in bar 1');
same(satb.notes[16].held, true, 'the note tied across the bar line is held');
same(satb.notes[16].at, 17, 'and starts where the bar starts');
same(satb.notes.slice(12, 17).map(n => n.pitch.step + (n.pitch.alter ? '#' : '')), ['D', 'C#', 'D', 'D', 'D'], 'the C# accidental');
const hymn = c => ({ _id: 's-hymn', langs: ['en'], key: 'G', content: c });
const REFRAIN = [{ type: 'chorus' }, ['Sing out, sing out, the day is new,', 'The light shines on you and me.']];
f = await Music.fit(satb, hymn([
  verse(['Come, sing a song of morning light,', 'The sun is up, the day is bright.']),
  REFRAIN,
  verse(['The birds are calling from the trees,', 'Their music rides upon the breeze.']),
  REFRAIN,
]));
same(f.parts.map(p => [p.status, p.lyric, p.tune, p.dupOf]), [['music', '1', 0, null], ['music', '1', 1, null], ['music', '2', 0, null], ['music', '1', 1, 1]], 'verses share the first tune, the refrain is the second');
same(f.tunes.map(t => [t.first, t.end, t.parts]), [[0, 17, [0, 2]], [17, 32, [1]]], 'the verse tune ends where the refrain starts (it does not run on)');
same(f.parts[0].lines.map(l => [l.first, l.end]), [[0, 8], [8, 17]], 'the verse lines, the last holding over the tie');
ok(f.parts.every(p => p.lines.every(l => l.say === 'fits')), 'everything fits');
same(f.parts[0].lines[0].syllables.map(s => s.text).join(' '), 'Come, sing a song of mor ning light,', 'morning split as the file splits it');

// ---- 6. Music files, and check() for the editor
console.log('6. Music files');
const blob = (name, text) => ({ name, arrayBuffer: async () => new TextEncoder().encode(text).buffer });
const made = await Music.fromFile(blob('Old 100th.musicxml', old100xml));
ok(/^[A-Za-z0-9+/]+=*$/.test(made.mxl) && made.mxl.length < 10000, 'a plain MusicXML file is compressed into base64 .mxl');
same(made.name, 'Old 100th.mxl', 'its name ends in .mxl');
same(await Music.unzip(made.mxl), old100xml, 'and it opens back to the same MusicXML');
const again = await Music.fromFile({ name: 'x.mxl', arrayBuffer: async () => Uint8Array.from(atob(made.mxl), c => c.charCodeAt(0)).buffer });
same(again.mxl, made.mxl, 'an .mxl file is kept just as it is');
const refused = async (f2, code, label) => { try { await Music.fromFile(f2); ok(false, label); } catch (err) { same(err.code, code, label); } };
await refused(blob('a.xml', '<score-timewise version="4.0"></score-timewise>'), 'timewise', 'a timewise file is turned away');
await refused(blob('a.txt', 'Hello'), 'not-musicxml', 'a file that is not MusicXML is turned away');
const zip = new win.JSZip(); zip.file('score.mscx', '<museScore/>');
const mscz = await zip.generateAsync({ type: 'uint8array' });
await refused({ name: 'song.mscz', arrayBuffer: async () => mscz.buffer }, 'not-musicxml', 'a MuseScore .mscz (a zip with no MusicXML inside) is turned away');
await refused(blob('big.musicxml', '<score-partwise>' + 'x'.repeat(Music.MAX_XML) + '</score-partwise>'), 'too-big-inside', 'a file over 5 MB is turned away');
ok(Music.has({ music: { mxl: made.mxl } }) && !Music.has({}) && !Music.has({ music: {} }), 'has() tells songs with music');

const withMusic = { ...song(edited.map(verse)), music: { mxl: made.mxl, name: made.name } };
const report = await Music.check(withMusic);
same(report.placed, [0, 1, 3], 'check: the verses placed');
same(report.summary, ['Placed: Verse 1, Verse 2, Verse 4.', "Couldn't place: Verse 3 line 4 (3 more syllables than notes: shows as words)."], 'check: the words for the editor');
const report2 = await Music.check(withMusic, [...VERSES.map(verse), [{ type: 'bridge' }, ['A bridge the music never had']]]);
same(report2.summary, ['Placed: Verse 1, Verse 2, Verse 3, Verse 4.', 'Not in the music (shows as words): Bridge.'], 'check: a part not in the music');
same((await Music.check({ content: [] })).problem, 'no-music', 'check: a song with no music');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
