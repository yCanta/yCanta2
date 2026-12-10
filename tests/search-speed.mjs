// tests/search-speed.mjs — how fast the search rule is at scale, the old one (in list.min.js) against the new
// one (lib.js, #160). Not a pass/fail test: it prints times.
//
// Run with plain `node tests/search-speed.mjs`. No framework, no npm packages, no browser, no CouchDB.
//
// The rows are Bible verses, one row per verse, as a list would hold them: 1,000 rows, 10,000, one translation
// (about 31,000) and all three (about 93,000). A church's songs are a few hundred to a few thousand rows, so the
// Bible is the big case. Each side gets its rows as the app makes them for it: the old searched the name and a
// search text without accents, lowering both on every search; the new searches only the search text, folded
// (no accents, small letters) once when the row is made. Drawing the rows (List.js's update) is the same for
// both and isn't timed.
//
// What's timed:
//   rows       making the rows' search text: stripAccents (old), foldForSearch (new)
//   each search, warm (the middle of 5 runs) and cold: in a fresh process, the very first search there is
//   typing     every key of a phrase, one search per key, the way the search box runs it
// Then the plain-array search the Bible "songbook" (#160) is planned to use.
//
// The cold times start a fresh node for each (this file runs itself with --cold).

import fs from 'node:fs';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const file = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');

// ---- lib.js's search functions and list.min.js's old search, loaded the way tests/search.mjs loads them
const libSource = file('lib.js');
const libFunction = name => {
  const start = libSource.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(name + ' is not in lib.js');
  return libSource.slice(start, libSource.indexOf('\n}', start) + 2);
};
const libLine = start => { const at = libSource.indexOf(start); return libSource.slice(at, libSource.indexOf('\n', at)); };
const ctx = { WeakMap, Map, Set };
vm.createContext(ctx);
vm.runInContext([libLine('const ARABIC_MARKS'),
  ...['stripAccents', 'foldForSearch', 'searchPieces', 'searchTerms', 'searchFinds', 'rowFinds', 'settleHeaders', 'runListSearch'].map(libFunction),
].join('\n'), ctx);
const listSource = file('list.min.js');
const from = listSource.indexOf('"./src/search.js":') + '"./src/search.js":'.length;
const oldSearchModule = vm.runInContext('(' + listSource.slice(from, listSource.indexOf(',"./src/sort.js":')) + ')', ctx);

function fakeList(rows, columns) {
  const list = {
    i: 1, searched: false, filtered: false, searchColumns: columns, handlers: {},
    items: rows.map(values => ({ found: false, filtered: false, values: () => values })),
    utils: { toString: v => (v == null ? '' : String(v)), events: { bind() {}, debounce: f => f }, getByClass: () => [] },
    listContainer: {}, templater: { clear() {} }, trigger() {}, update() {},
    reset: { search() { list.items.forEach(item => { item.found = false; }); } },
  };
  const module = { exports: null };
  oldSearchModule(module);
  list.search = module.exports(list);
  return list;
}

// ---- Every verse of BSB, WEB and KJV, as [reference, text]
const books = JSON.parse(file('bible/books.json'));
const verses = [];
for (const translation of ['BSB', 'WEB', 'KJV']) {
  for (const book of books) {
    JSON.parse(file(`bible/${translation}/${book.id}.json`)).c.forEach((chapter, ch) => chapter.forEach((text, v) => {
      if (text) verses.push([`${book.name} ${ch + 1}:${v + 1}`, text]);
    }));
  }
}
const now = () => performance.now();
// The rows each side searches. The verse's reference is in its search text too, as a song's title is in its own.
const oldRowsOf = list => list.map(([name, text]) => ({ name, 'song-search': ctx.stripAccents(name + '\n' + text) }));
const newRowsOf = list => list.map(([name, text]) => ({ name, 'song-search': ctx.foldForSearch(name + '\n' + text) }));
const sizes = [[1000, '1,000 rows'], [10000, '10,000 rows'], [verses.length / 3 | 0, 'one translation'], [verses.length, 'three translations']];
const searches = ['love', 'in the beginning', 'jesus wept', '"the lord" shepherd', '"faith" "hope" love', 'a', 'zzzz'];
const typed = 'in the beginning was the word';
const search = (which, list, text) => (which === 'old' ? list.search(text) : ctx.runListSearch(list, text));

// ---- Cold: one search in this fresh process, then print how long it took, and stop
if (process.argv[2] === '--cold') {
  const [, , , which, size, text] = process.argv;
  const some = verses.slice(0, Number(size));
  const list = which === 'old' ? fakeList(oldRowsOf(some), ['name', 'song-search']) : fakeList(newRowsOf(some), ['song-search']);
  const t = now();
  search(which, list, text);
  console.log(now() - t);
  process.exit(0);
}
const coldTime = (which, size, text, runs = 5) => {
  const took = [];
  for (let i = 0; i < runs; i++) {
    took.push(Number(execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--cold', which, String(size), text]).toString()));
  }
  return median(took);
};

const median = list => [...list].sort((a, b) => a - b)[list.length >> 1];
const ms = t => (t < 10 ? t.toFixed(1) : Math.round(t).toLocaleString('en-US')).padStart(7) + ' ms';
function time(run, times = 5) {
  run(); // once to warm up
  const took = [];
  for (let i = 0; i < times; i++) { const t = now(); run(); took.push(now() - t); }
  return median(took);
}
const foundCount = list => list.items.filter(item => item.found).length;

console.log(`${verses.length.toLocaleString('en-US')} verses loaded (BSB, WEB, KJV). Times are the middle of 5 runs.\n`);
for (const [size, label] of sizes) {
  const some = verses.slice(0, size);
  let t = now(); const oldRows = oldRowsOf(some); const tOldRows = now() - t;
  t = now(); const newRows = newRowsOf(some); const tNewRows = now() - t;
  console.log(`== ${label}: ${some.length.toLocaleString('en-US')} rows. Making the rows: old ${ms(tOldRows).trim()}, new ${ms(tNewRows).trim()}`);
  console.log('   search'.padEnd(26) + 'found'.padStart(8) + '  old, warm' + '  new, warm' + '  old, cold' + '  new, cold');
  for (const text of searches) {
    const oldList = fakeList(oldRows, ['name', 'song-search']);
    const newList = fakeList(newRows, ['song-search']);
    const tOld = time(() => search('old', oldList, text));
    const tNew = time(() => search('new', newList, text));
    if (foundCount(oldList) !== foundCount(newList)) console.log('   !! old and new found different rows for ' + JSON.stringify(text));
    const cold = text === searches[0] ? [coldTime('old', size, text), coldTime('new', size, text)] : null;
    console.log('   ' + JSON.stringify(text).padEnd(23) + foundCount(newList).toLocaleString('en-US').padStart(8)
      + '  ' + ms(tOld) + '  ' + ms(tNew) + (cold ? '  ' + ms(cold[0]) + '  ' + ms(cold[1]) : ''));
  }
  const keys = [...typed].map((_, i) => typed.slice(0, i + 1));
  const oldList = fakeList(oldRows, ['name', 'song-search']), newList = fakeList(newRows, ['song-search']);
  t = now(); keys.forEach(text => search('old', oldList, text)); const tOldTyping = now() - t;
  t = now(); keys.forEach(text => search('new', newList, text)); const tNewTyping = now() - t;
  console.log(`   typing "${typed}" (${keys.length} keys): old ${ms(tOldTyping / keys.length).trim()} a key, new ${ms(tNewTyping / keys.length).trim()} a key\n`);
}

// The Bible "songbook" (#160) is planned to search its verses in a plain array, folded once when the books load,
// with the same rule, and to put only what's found (under its book headers) in the list it shows.
{
  let t = now();
  const folded = verses.map(([, text]) => ctx.foldForSearch(text));
  const tFold = now() - t;
  const searchVerses = text => {
    const terms = ctx.searchTerms(text);
    const hits = [];
    for (let i = 0; i < folded.length; i++) if (ctx.searchFinds(terms, folded[i])) hits.push(i);
    return hits;
  };
  console.log(`== The Bible's own search: ${folded.length.toLocaleString('en-US')} verses in a plain array (folded once, in ${ms(tFold).trim()})`);
  for (const text of searches) {
    console.log('   ' + JSON.stringify(text).padEnd(23) + searchVerses(text).length.toLocaleString('en-US').padStart(8) + ms(time(() => searchVerses(text))));
  }
  const keys = [...typed].map((_, i) => typed.slice(0, i + 1));
  t = now(); keys.forEach(searchVerses); const tTyping = now() - t;
  console.log(`   typing "${typed}" (${keys.length} keys): ${ms(tTyping / keys.length).trim()} a key`);
}
