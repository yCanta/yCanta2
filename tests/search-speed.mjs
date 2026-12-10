// tests/search-speed.mjs — how fast the search rule is at scale, the old one (in list.min.js) against the new
// one (lib.js, #160). Not a pass/fail test: it prints times.
//
// Run with plain `node tests/search-speed.mjs`. No framework, no npm packages, no browser, no CouchDB.
//
// The rows are Bible verses, one row per verse, as a list would hold them: 1,000 rows, 10,000, one translation
// (about 31,000) and all three (about 93,000). A church's songs are a few hundred to a few thousand rows, so the
// Bible is the big case. Only the matching is timed. Drawing the rows (List.js's update) is the same for both
// and isn't part of it.
//
// What's timed for each search:
//   old        list.min.js's search, as it ran: it lowers every row's text again on every search
//   new, first lib.js's search on rows it hasn't seen: it folds each row's text once (small letters, no accents)
//   new, again the same rows searched again: the folded text is kept, as it is while someone types
// And "typing": every key of a phrase, one search per key, the way the search box runs it.

import fs from 'node:fs';
import vm from 'node:vm';

const file = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');

// ---- lib.js's search functions and list.min.js's old search, loaded the way tests/search.mjs loads them
const libSource = file('lib.js');
const libFunction = name => {
  const start = libSource.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(name + ' is not in lib.js');
  return libSource.slice(start, libSource.indexOf('\n}', start) + 2);
};
const libLine = start => { const at = libSource.indexOf(start); return libSource.slice(at, libSource.indexOf('\n', at)); };
const ctx = { console, WeakMap, Map, Set };
vm.createContext(ctx);
vm.runInContext([libLine('const ARABIC_MARKS'), libLine('const searchColumnKeys'),
  ...['stripAccents', 'searchPieces', 'searchTerms', 'searchFinds', 'foldForSearch', 'rowSearchText', 'settleHeaders', 'runListSearch'].map(libFunction),
].join('\n'), ctx);
const listSource = file('list.min.js');
const from = listSource.indexOf('"./src/search.js":') + '"./src/search.js":'.length;
const oldSearchModule = vm.runInContext('(' + listSource.slice(from, listSource.indexOf(',"./src/sort.js":')) + ')', ctx);

function fakeList(rows) {
  const list = {
    i: 1, searched: false, filtered: false, searchColumns: ['name', 'song-search'], handlers: {},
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

// ---- Rows: every verse of BSB, WEB and KJV. Its text is folded the way a song's search text is (songSearchText
// keeps it without accents), and its name is the reference.
const books = JSON.parse(file('bible/books.json'));
const allRows = [];
for (const translation of ['BSB', 'WEB', 'KJV']) {
  for (const book of books) {
    const { c: chapters } = JSON.parse(file(`bible/${translation}/${book.id}.json`));
    chapters.forEach((verses, ch) => verses.forEach((text, v) => {
      if (text) allRows.push({ name: `${book.name} ${ch + 1}:${v + 1}`, 'song-search': ctx.stripAccents(text) });
    }));
  }
}
const oneTranslation = allRows.length / 3 | 0;
const sizes = [[1000, '1,000 rows'], [10000, '10,000 rows'], [oneTranslation, 'one translation'], [allRows.length, 'three translations']];

const searches = ['love', 'in the beginning', 'jesus wept', '"the lord" shepherd', '"faith" "hope" love', 'a', 'zzzz'];
const typed = 'in the beginning was the word';

const now = () => performance.now();
const median = list => [...list].sort((a, b) => a - b)[list.length >> 1];
const ms = t => (t < 10 ? t.toFixed(1) : Math.round(t).toLocaleString('en-US')).padStart(7) + ' ms';
function time(run, times = 5) {
  run(); // once to warm up
  const took = [];
  for (let i = 0; i < times; i++) { const t = now(); run(); took.push(now() - t); }
  return median(took);
}
const foundCount = list => list.items.filter(item => item.found).length;

console.log(`${allRows.length.toLocaleString('en-US')} verses loaded (BSB, WEB, KJV). Times are the middle of 5 runs.\n`);
for (const [size, label] of sizes) {
  const rows = allRows.slice(0, size);
  console.log(`== ${label}: ${rows.length.toLocaleString('en-US')} rows`);
  console.log('   search'.padEnd(26) + 'found'.padStart(8) + '      old' + '   new, first' + '   new, again' + '   new/old');
  for (const text of searches) {
    const oldList = fakeList(rows);
    const tOld = time(() => oldList.search(text));
    const newList = fakeList(rows);
    let t = now(); ctx.runListSearch(newList, text); const tFirst = now() - t; // nothing folded yet
    const tAgain = time(() => ctx.runListSearch(newList, text));
    if (foundCount(oldList) !== foundCount(newList)) console.log('   !! old and new found different rows for ' + JSON.stringify(text));
    console.log('   ' + JSON.stringify(text).padEnd(23) + foundCount(newList).toLocaleString('en-US').padStart(8)
      + ms(tOld) + '   ' + ms(tFirst) + '   ' + ms(tAgain) + '   ' + (tAgain / tOld).toFixed(2).padStart(6) + 'x');
  }
  // Typing a phrase: one search per key, with the box's text so far
  const keys = [...typed].map((_, i) => typed.slice(0, i + 1));
  const oldList = fakeList(rows), newList = fakeList(rows);
  ctx.runListSearch(newList, 'x'); // the list has been searched once before, as when someone starts typing
  let t = now(); keys.forEach(text => oldList.search(text)); const tOldTyping = now() - t;
  t = now(); keys.forEach(text => ctx.runListSearch(newList, text)); const tNewTyping = now() - t;
  console.log(`   typing "${typed}" (${keys.length} keys): old ${ms(tOldTyping).trim()} in all, ${ms(tOldTyping / keys.length).trim()} a key;`
    + ` new ${ms(tNewTyping).trim()} in all, ${ms(tNewTyping / keys.length).trim()} a key\n`);
}

// The Bible "songbook" (#160) won't put its verses in a List.js list: it keeps them in a plain array, folded once
// (small letters, no accents) when the books load, and goes through it with the same rule. This is that.
{
  let t = now();
  const verses = allRows.map(row => ctx.foldForSearch(row['song-search']));
  const tFold = now() - t;
  const searchVerses = text => {
    const terms = ctx.searchTerms(text);
    const hits = [];
    for (let i = 0; i < verses.length; i++) if (ctx.searchFinds(terms, verses[i])) hits.push(i);
    return hits;
  };
  console.log(`== The Bible's own search: ${verses.length.toLocaleString('en-US')} verses in a plain array (folded once, in ${ms(tFold).trim()})`);
  for (const text of searches) {
    const found = searchVerses(text).length;
    console.log('   ' + JSON.stringify(text).padEnd(23) + found.toLocaleString('en-US').padStart(8) + ms(time(() => searchVerses(text))));
  }
  const keys = [...typed].map((_, i) => typed.slice(0, i + 1));
  t = now(); keys.forEach(searchVerses); const tTyping = now() - t;
  console.log(`   typing "${typed}" (${keys.length} keys): ${ms(tTyping).trim()} in all, ${ms(tTyping / keys.length).trim()} a key\n`);
}

// Memory: the new search keeps each row's folded text. Roughly how much that is, for all three translations
// and for a list the size of a church's songs (the Public Domain songbook's 419). The list's rows are made
// first, so only what the search keeps is counted.
if (global.gc) {
  const kept = rows => {
    const list = fakeList(rows);
    global.gc();
    const before = process.memoryUsage().heapUsed;
    ctx.runListSearch(list, 'love');
    global.gc();
    const mb = (process.memoryUsage().heapUsed - before) / 1048576;
    return { list, mb };
  };
  const bible = kept(allRows);
  const book = JSON.parse(file('Public Domain.json'));
  const songRows = book.songs.filter(row => row.doc).map(row => ({ name: row.doc.title,
    'song-search': ctx.stripAccents([row.doc.title, ...(row.doc.content || []).flatMap(chunk => chunk[1] || [])].join('\n')) }));
  const songs = kept(songRows);
  console.log(`Folded text kept: about ${bible.mb.toFixed(0)} MB for ${allRows.length.toLocaleString('en-US')} verses;`
    + ` about ${songs.mb.toFixed(1)} MB for ${songRows.length} songs.`);
} else {
  console.log('(Run with node --expose-gc to see how much memory the kept folded text takes.)');
}
