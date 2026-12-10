// tests/search.mjs — the search rule every list's search box uses (#160).
//
// Run with plain `node tests/search.mjs`. No framework, no npm packages, no browser, no CouchDB.
// With SHOW=1 in front, it also prints how many songs each search finds.
//
// Search used to run inside list.min.js. lib.js now does it (searchPieces, searchTerms, searchFinds, rowFinds,
// foldForSearch, runListSearch), so a songbook's section headers can stay above the songs that match under
// them. What's checked:
//   1. The same songs are found as before. The old search code is taken out of list.min.js and run on the
//      same songs and the same searches, from "Public Domain.json" plus songs with accents, Arabic and Hindi.
//      Each side gets its rows as the app makes them for it: the old searched the name and a search text without
//      accents; the new searches only the search text, folded (no accents, small letters) when the row is made.
//   2. The rule as help.js tells it: no quotes is one phrase; quoted phrases and other words all must match,
//      in any order.
//   3. Headers: a section shows when a song under it shows, or when its own name is found with no filter on.

import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert';

let passed = 0, failed = 0;
function ok(condition, label) {
  if (condition) passed++;
  else { failed++; console.error('  FAIL: ' + label); }
}
const file = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');

// ---- lib.js's functions, pulled out one at a time (the whole file is a browser app)
const libSource = file('lib.js');
function libFunction(name) {
  const start = libSource.indexOf(`function ${name}(`);
  assert.notStrictEqual(start, -1, name + ' is in lib.js');
  const end = libSource.indexOf('\n}', start);
  return libSource.slice(start, end + 2);
}
const libLine = start => {
  const at = libSource.indexOf(start);
  assert.notStrictEqual(at, -1, start + ' is in lib.js');
  return libSource.slice(at, libSource.indexOf('\n', at));
};
const ctx = { console, WeakMap, Map, Set };
vm.createContext(ctx);
vm.runInContext([
  libLine('const ARABIC_MARKS'),
  ...['stripAccents', 'foldForSearch', 'searchPieces', 'searchTerms', 'searchFinds', 'rowFinds', 'settleHeaders', 'runListSearch'].map(libFunction),
].join('\n'), ctx, { filename: 'lib-search-functions.js' });
const { stripAccents, foldForSearch, searchPieces, runListSearch } = ctx;

// ---- The old search, out of list.min.js: its "./src/search.js" part, run on a stand-in for a List.js list
const listSource = file('list.min.js');
const from = listSource.indexOf('"./src/search.js":') + '"./src/search.js":'.length;
const to = listSource.indexOf(',"./src/sort.js":');
assert.ok(from > 20 && to > from, 'the search part of list.min.js is found');
const oldSearchModule = vm.runInContext('(' + listSource.slice(from, to) + ')', ctx);

// A stand-in for a List.js list: rows with values, found and filtered, and List.js's own "is it shown" rule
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
  list.search = module.exports(list); // the real List.js search: list.search(text) or list.search(text, fn)
  return list;
}
const shown = (list, item) => (list.filtered && list.searched && item.found && item.filtered)
  || (list.filtered && !list.searched && item.filtered) || (!list.filtered && list.searched && item.found)
  || (!list.filtered && !list.searched);
const foundNames = (list, rows) => list.items.map((item, i) => (shown(list, item) ? rows[i].name : null)).filter(Boolean);

// ---- 1. The same songs as before
const book = JSON.parse(file('Public Domain.json'));
const lineText = line => String(line).replace(/<c>.*?<\/c>/gi, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
// [name, search text], as mapSongRowToValue gets them (a song's text always starts with its title, "t:")
const songs = book.songs.filter(row => row.doc).map(row => [row.doc.title,
  ['t:' + row.doc.title, 'a:' + (row.doc.authors || []).join(' a:'),
    ...(row.doc.content || []).flatMap(chunk => (chunk[1] || []).map(lineText))].join('\n')]);
songs.push(
  ['Cristo Jesús', 't:Cristo Jesús\nCuán grande es Él, ¡Señor!'],
  ['المحبة', 't:المحبة\nمَحَبَّة الله'],
  ['ज़िन्दगी', 't:ज़िन्दगी\nयीशु मसीह'],
  ['Romans', 't:Romans\ns:Romans 8:28-39\nit be, that all'],
  ['Number', 12345], // a bad record's text may be a number
);
const rows = songs.map(([name, text]) => ({ name, 'song-search': typeof text === 'string' ? stripAccents(text) : text })); // the old rows
const newRows = songs.map(([name, text]) => ({ name, 'song-search': foldForSearch(text) })); // the new rows
// A deleted song: the old rows had no search text and were found by the name shown; the new ones search that name
rows.push({ name: 'Old Hymn (deleted)', 'song-search': '' });
newRows.push({ name: 'Old Hymn (deleted)', 'song-search': foldForSearch('Old Hymn (deleted)') });
const words = [...new Set(rows.flatMap(row => String(row['song-search'] ?? '').toLowerCase().split(/\s+/)))].filter(w => w.length > 2);
const searches = [
  'amazing grace', '"amazing grace" chains', 'Grace', 'GRACE ', ' grace', 'jesus', 'Jésus', 'cuan grande',
  't:amazing', 't:a', 'a:charles', 'a:!a', 'lord', "lord's", 'Romans 8:28-39', 'it be, that', 'محبة', 'मसीह',
  'ज', '"holy holy" "lord god"', '"holy" lord god', 'a b', '"a b" c "d', '"', '""', '" "', 'zzzz', '123',
  '"come thou" fount "every blessing"', 'o', 'the the', '"the" "the"', 'ah\tha', 'deleted', 'old hymn',
  ...words.filter((_, i) => i % 37 === 0).slice(0, 60), // a spread of words from the songs
  ...words.filter((_, i) => i % 53 === 0).slice(0, 30).map((w, i) => `"${w}" ${words[(i * 7) % words.length]}`),
];
let same = 0;
for (const text of searches) {
  const before = fakeList(rows, ['name', 'song-search']);
  before.search(text); // the old rule, as list.min.js ran it
  const after = fakeList(newRows, ['song-search']);
  runListSearch(after, text); // the new rule, through List.js's own hook
  const a = foundNames(before, rows).join('|'), b = foundNames(after, newRows).join('|');
  ok(a === b, `"${text}" finds the same songs as before (before ${foundNames(before, rows).length}, now ${foundNames(after, newRows).length})`);
  if (a === b) same++;
  if (process.env.SHOW) console.log(String(foundNames(after, newRows).length).padStart(4), JSON.stringify(text));
}
console.log(`${same} of ${searches.length} searches find the same songs as list.min.js did`);

// ---- 2. The rule, as help.js says it
const finds = (text, texts) => ctx.searchFinds(ctx.searchTerms(text), texts.map(ctx.foldForSearch).join('\0'));
ok(finds('amazing grace', ['Amazing grace how sweet']), 'no quotes: a phrase is found');
ok(!finds('grace amazing', ['Amazing grace how sweet']), 'no quotes: the words out of order are not');
ok(finds('"grace" amazing', ['Amazing grace how sweet']), 'quotes: every piece, in any order');
ok(finds('"amazing grace" chains', ['Amazing grace', 'my chains are gone']), 'quotes: pieces may be in different fields');
ok(!finds('"amazing grace" fount', ['Amazing grace']), 'quotes: every piece must be found');
ok(finds('JÉSUS', ['jesus']), "capitals and accents don't matter");
ok(!finds('', ['anything']), 'nothing typed finds nothing here (List.js shows every row for that)');
ok(JSON.stringify(searchPieces('"t:amazing grace" a:newton')) === '["t:amazing grace","a:newton"]', 'pieces for the song marks, as typed');
ok(JSON.stringify(searchPieces('')) === '[]', 'no pieces for an empty box');

// ---- 3. Section headers in a songbook
const bookRows = [
  { 'song-id': 's-0', name: 'Before any section', 'song-search': 'grace first' },
  { 'song-id': 'section', name: 'Opening', 'song-search': 'opening' },
  { 'song-id': 's-1', name: 'Amazing Grace', 'song-search': 'amazing grace' },
  { 'song-id': 's-2', name: 'Be Thou My Vision', 'song-search': 'be thou my vision' },
  { 'song-id': 'section', name: 'Response', 'song-search': 'response' },
  { 'song-id': 's-3', name: 'Holy Holy Holy', 'song-search': 'holy holy holy' },
  { 'song-id': 'reading', name: 'John 3:16', 'song-search': 'john 3:16' },
  { 'song-id': 'section', name: 'Communion', 'song-search': 'communion' },
  { 'song-id': 's-4', name: 'Grace Greater', 'song-search': 'grace greater than our sin' },
];
const sectionList = () => {
  const list = fakeList(bookRows, ['song-search']); // (search text folded, as rows are made)
  list.searchHeader = item => item.values()['song-id'] === 'section';
  return list;
};
const names = list => foundNames(list, bookRows).join(', ');
let list = sectionList();
runListSearch(list, 'grace');
ok(names(list) === 'Before any section, Opening, Amazing Grace, Communion, Grace Greater', 'headers stay above the songs that match: ' + names(list));
runListSearch(list, 'communion');
ok(names(list) === 'Communion', 'a header found by its own name shows alone: ' + names(list));
runListSearch(list, 'john');
ok(names(list) === 'Response, John 3:16', 'a reading under a header keeps it: ' + names(list));
runListSearch(list, 'zzzz');
ok(names(list) === '', 'nothing found, no headers: ' + names(list));

// The filter (applySongFilter works the headers out the same way, then filters): only Grace Greater passes
list = sectionList();
const passes = item => item.values()['song-id'] === 's-4';
const filterBy = () => {
  const headers = ctx.settleHeaders(list, item => passes(item) && (!list.searched || item.found), () => false);
  list.filtered = true;
  list.items.forEach(item => { item.filtered = headers.has(item) ? headers.get(item) : passes(item); });
};
filterBy();
ok(names(list) === 'Communion, Grace Greater', 'a filter keeps the header over what it keeps: ' + names(list));
runListSearch(list, 'grace');
ok(names(list) === 'Communion, Grace Greater', 'search and filter together: ' + names(list));
runListSearch(list, 'opening');
ok(names(list) === '', "with a filter on, a header's own name alone doesn't show it: " + names(list));
runListSearch(list, '');
ok(names(list) === 'Communion, Grace Greater', 'emptying the search box leaves the filter, headers and all: ' + names(list));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
