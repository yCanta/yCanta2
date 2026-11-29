// tests/chords.mjs — regression tests for chords at the end of a song line.
//
// Run with plain `node tests/chords.mjs`. No framework, no npm packages, no browser, no CouchDB.
//
// The bug these tests watch for: a chord at the end of a line ("...stormy seas <c>Am</c>")
// used to vanish from the exported PDF. The PDF parser looked for the space after each
// chord, and a chord at the end of a line has none. Two other things got fixed with it:
// a chord that overhangs a short last word, and a chord-only line (an intro riff, say)
// when the song wraps. The editor's save had its own version of the trouble: saving a
// part grew the words back out to the end of the chord line, tacking stray spaces onto
// the line's end.
//
// What's covered, in four parts:
//   1. Single lines through the PDF parser (pdfformatter.js): trailing chords, chords
//      that overhang a short last word, leading chords, chord-only lines, lines with
//      no chords, and real lines from the public-domain songbook.
//   2. word_wrap, the PDF line wrapper: a trailing chord stays with its line, a
//      chord-only line keeps its chords, and no blank line appears when a space
//      wraps onto a line of its own.
//   3. The editor's display -> save round trip (lib.js): saving a part keeps the
//      line just as it was, including chord names isChord doesn't pattern-match
//      (E7dim, C6/9, C7sus). Saving twice changes nothing.
//   4. Every song in "Public Domain.json": no chord is lost or reordered, in either
//      the plain parse or a wrapped one, and no chord lands past the end of its words.

import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert';

let passed = 0, failed = 0;
function ok(condition, label) {
  if (condition) { passed++; }
  else { failed++; console.error('  FAIL: ' + label); }
}
function same(actual, expected, label) {
  // deepEqual (not deepStrictEqual): objects made inside the vm sandbox have a
  // different Object.prototype, and comparing prototypes would fail every check.
  try { assert.deepEqual(actual, expected); ok(true, label); }
  catch (err) { failed++; console.error('  FAIL: ' + label + '\n    expected: ' + JSON.stringify(expected) + '\n    actual:   ' + JSON.stringify(actual)); }
}
const file = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');

// ---- The PDF worker's own code, loaded with its worker imports stubbed out. The
// functions being tested (expand_chord, parse_song, word_wrap) don't need pdfkit;
// only the real PDF output does. The width stub measures a string by its length,
// which is all word_wrap asks of the document.
const pdf = { importScripts() {}, console };
vm.createContext(pdf);
vm.runInContext(file('pdfformatter.js'), pdf, { filename: 'pdfformatter.js' });
const { expand_chord, parse_song, word_wrap } = pdf;
const widthDoc = { font() { return this; }, fontSize() { return this; }, widthOfString(s) { return s.length; } };
const wrap = (line, width) => word_wrap(line, width, 'Helvetica', 12, 0, widthDoc);
const parsedLine = line => parse_song({ title: 'test', authors: [], scripture_ref: [], introduction: '', key: 'C', categories: [], cclis: '', copyright: '', content: [[{ type: 'verse' }, [line]]] }).chunks[0].lines[0];

// ---- The editor's chord functions, pulled out of lib.js one function at a time
// (the whole file is a browser app and can't be loaded here). expand_chord needs a
// document, so a tiny stand-in parses <c> tags the way the browser would.
class FakeLine {
  set innerHTML(html) {
    this.childNodes = [];
    const re = /(<c>.*?<\/c>)/g;
    let last = 0, m;
    while ((m = re.exec(html))) {
      if (m.index > last) this.childNodes.push({ nodeName: '#text', wholeText: html.slice(last, m.index) });
      this.childNodes.push({ nodeName: 'C', innerText: m[0].replace('<c>', '').replace('</c>', '') });
      last = m.index + m[0].length;
    }
    if (last < html.length) this.childNodes.push({ nodeName: '#text', wholeText: html.slice(last) });
  }
}
const lib = { document: { createElement: () => new FakeLine() }, console };
vm.createContext(lib);
function libFunction(name) {
  const start = libSource.indexOf(`function ${name}(`);
  assert.notStrictEqual(start, -1, name + ' is in lib.js');
  const end = libSource.indexOf('\n}', start);
  assert.notStrictEqual(end, -1, 'end of ' + name + ' is found');
  return libSource.slice(start, end + 2);
}
const libSource = file('lib.js');
vm.runInContext(
  'String.prototype.count=function(s1){return (this.length-this.replace(new RegExp(s1,"g"),"").length)/s1.length;};\n'
  // isChord also needs the chord-name pattern it tests words against (lib.js line ~1164)
  + (libSource.match(/^const CHORD_WORD = .*$/m) || [])[0] + '\n'
  + ['expand_chord', 'isChord', 'combine', 'editedChunkLines'].map(libFunction).join('\n'),
  lib, { filename: 'lib-chord-functions.js' });
const libExpand = lib.expand_chord, isChord = lib.isChord, editedChunkLines = lib.editedChunkLines;

// One part through the editor, saved as editedChunkLines saves it.
const saveFold = src => editedChunkLines({ innerHTML: libExpand(src) }).replace(/^<line>|<\/line>$/g, '');

console.log('1. Single lines through the PDF parser');

// The reported bug: a chord at the very end of a lyric line used to be dropped.
same(parsedLine('You raise me up, to walk on stormy seas <c>Am</c>').chords,
  { 40: 'Am' }, 'a chord at the end of a line is kept, just past the last word');

// Two chords well separated at the end of a line: each keeps its own place
// (the earlier fix, clamping both to the last word, could lose one or overlap them).
same(parsedLine('Rol<c>E7dim</c>e         <c>Am</c>').chords,
  { 3: 'E7dim', 13: 'Am' }, 'two chords at the end of a line keep their own spots');

// The overwrite case from review: two trailing chords must not collapse into one.
same(parsedLine('x <c>C</c>   <c>Am</c>').chords,
  { 2: 'C', 5: 'Am' }, 'a short word with two trailing chords keeps both');

// A chord overhanging a short last word was dropped too (no space after it on
// the chord line), even though words follow the chord.
same(parsedLine('sea  seaa <c>C7sus</c> a').chords,
  { 10: 'C7sus' }, 'a chord overhanging a short last word is kept');

// The shapes that already worked must not change.
same(parsedLine('<c>Am</c>You raise me up').chords, { 0: 'Am' }, 'a leading chord');
same(parsedLine('<c>G</c>You raise me up, <c>Am</c>so I can stand on mountains').chords,
  { 0: 'G', 17: 'Am' }, 'mid-line chords keep their positions');
same(parsedLine('<c>Am</c>').chords, { 0: 'Am' }, 'a chord-only line');
same(parsedLine('<c>Am</c>').text, '', 'a chord-only line has no words under it');
same(parsedLine('just words, no chords').chords, {}, 'a line with no chords has an empty chord map');
same(parsedLine('just words, no chords').text, 'just words, no chords', 'plain words pass through untouched');

// Adjacent chord tags merge into one run on the chord line. Not the prettiest,
// but it is what the code has always done; this pins it so any change is deliberate.
same(parsedLine('Rol<c>E7dim</c>e <c>Am</c>').chords,
  { 3: 'E7dimAm' }, 'adjacent chords merge (existing behavior, pinned)');

// Real lines from the public-domain songbook, with hand-computed positions.
same(parsedLine('As <c>F</c>I  <c>G</c>have loved <c>C</c>you!').chords,
  { 3: 'F', 6: 'G', 17: 'C' }, 'A New Commandment: trailing C survives with F and G in place');
same(parsedLine('Was <c>Em</c>blind, but <c>D</c>now I <c>C</c>see.  <c>G</c> ').chords,
  { 4: 'Em', 15: 'D', 21: 'C', 27: 'G' }, 'Amazing Grace: the final G survives even with a trailing space in the source');

console.log('2. word_wrap');

const bugLine = parsedLine('You raise me up, to walk on stormy seas <c>Am</c>');
const wrapped = wrap(bugLine, 18);
same(wrapped.map(l => l.text), ['You raise me up,', 'to walk on stormy', 'seas '], 'the line wraps at the width');
same(wrapped[wrapped.length - 1].chords, { 5: 'Am' }, 'the trailing chord rides to the end of the last wrapped line');
same(wrap(parsedLine('<c>Am</c>'), 18).map(l => l.chords), [{ 0: 'Am' }], 'a chord-only line keeps its chord in wrap mode');

// A space that wraps onto a line of its own must not print a blank line; a
// whitespace-only line that holds a chord still prints.
const spaced = wrap(parsedLine('Rol<c>E7dim</c>e         <c>Am</c>'), 30);
ok(spaced.every(l => l.text.trim() !== '' || Object.keys(l.chords).length > 0), 'no blank wrapped lines appear');

// Mid-line chords still wrap the way they always did.
const midWrapped = wrap(parsedLine('<c>G</c>You raise me up, <c>Am</c>so I can stand on mountains'), 18);
same(midWrapped.map(l => Object.keys(l.chords).sort((a, b) => a - b).map(k => l.chords[k]).join('')).join(''),
  'GAm', 'mid-line chords all survive wrapping');

// Wrapping works on a copy of the chord map: the original line can be wrapped
// again without its chords having been emptied by the first pass.
const reusable = parsedLine('<c>G</c>You raise me up, <c>Am</c>so I can stand on mountains');
wrap(reusable, 18);
same(reusable.chords, { 0: 'G', 17: 'Am' }, 'wrapping leaves the original chord map intact');
same(wrap(reusable, 18).map(l => Object.keys(l.chords).sort((a, b) => a - b).map(k => l.chords[k]).join('')).join(''),
  'GAm', 'wrapping the same line again keeps its chords');

// A chord after a word, but before the space where the line wraps, belongs to
// that word. The competing fix moves it to the start of the next line instead.
const boundaryWrapped = wrap(parsedLine('abc<c>C</c> def'), 3);
same(boundaryWrapped.map(l => l.text), ['abc', 'def'], 'the wrap-boundary example splits at the space');
same(boundaryWrapped.map(l => l.chords), [{ 3: 'C' }, {}], 'a chord at a wrap boundary stays with the word before it');

console.log('3. The editor\'s display -> save round trip');

// Each of these saves back to exactly the line it started as. The odd chord names
// (E7dim, C6/9, C7sus) also check that isChord still recognizes the display's chord
// line: the padding it adds is what lifts them over the space-fraction threshold.
for (const src of [
  'seas <c>Am</c>',
  '<c>Am</c>',
  '<c>E7dim</c>',
  '<c>C6/9</c>',
  'a <c>C7sus</c>',
  'Rol<c>E7dim</c>e         <c>Am</c>',
  'x <c>C</c>   <c>Am</c>',
  '<c>G</c>You raise me up, <c>Am</c>so I can stand on mountains',
  'You raise me up, to walk on stormy seas <c>Am</c>',
]) {
  const once = saveFold(src), twice = saveFold(once);
  same(once, src, 'saving keeps the line exactly: ' + JSON.stringify(src));
  same(twice, once, 'saving twice changes nothing: ' + JSON.stringify(src));
}
ok(isChord(libExpand('<c>E7dim</c>').split('\n')[0]), 'isChord still recognizes a chord-only display line (E7dim)');
ok(isChord(libExpand('a <c>C7sus</c>').split('\n')[0]), 'isChord recognizes a short chord line (C7sus)');

console.log('4. Every song in Public Domain.json');

const book = JSON.parse(file('Public Domain.json'));
let songs = 0, lines = 0, trailingChordLines = 0, chordsTotal = 0;
for (const entry of book.songs) {
  const doc = entry.doc;
  let parsed;
  try { parsed = parse_song(doc); }
  catch (err) { failed++; console.error('  FAIL: parse_song threw on ' + doc._id + ' (' + doc.title + '): ' + err.message); continue; }
  // Zip the parsed chunks back to the source by index: parse_song skips comment
  // chunks, so skip them here too, keeping the two lists aligned.
  const sourceChunks = doc.content.filter(chunk => chunk[0].type !== 'comment');
  parsed.chunks.forEach((chunk, ci) => {
    chunk.lines.forEach((line, li) => {
      const sourceLine = sourceChunks[ci][1][li];
      lines++;
      const sourceChords = (sourceLine.match(/<c>(.*?)<\/c>/g) || []).map(c => c.replace(/<\/?c>/g, '')).join('');
      const parsedChords = Object.keys(line.chords).map(Number).sort((a, b) => a - b).map(k => line.chords[k]).join('');
      same(parsedChords, sourceChords, doc.title + ': chords kept in order: ' + JSON.stringify(sourceLine));
      chordsTotal += (sourceLine.match(/<c>/g) || []).length;
      if (/<c>[^<]*<\/c>\s*$/.test(sourceLine)) trailingChordLines++;
      for (const spot of Object.keys(line.chords)) {
        ok(Number(spot) <= line.text.length, doc.title + ': no chord lands past the words: ' + JSON.stringify(sourceLine));
      }
      // Wrapping leaves the original line's chord map alone, so the same parsed
      // line can be checked at both widths.
      for (const width of [5, 18]) {
        const segs = wrap(line, width);
        same(segs.map(seg => Object.keys(seg.chords).map(Number).sort((a, b) => a - b).map(k => seg.chords[k]).join('')).join(''),
          sourceChords, doc.title + ': no chord lost when wrapped to ' + width + ': ' + JSON.stringify(sourceLine));
        ok(segs.every(seg => seg.text.trim() !== '' || Object.keys(seg.chords).length > 0),
          doc.title + ': no blank wrapped line: ' + JSON.stringify(sourceLine));
      }
    });
  });
  songs++;
}
console.log(`   ${songs} songs, ${lines} lines, ${chordsTotal} chords checked; ${trailingChordLines} lines end with a chord`);

console.log(`\n${passed} checks passed, ${failed} failed`);
if (failed) process.exitCode = 1;
