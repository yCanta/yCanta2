// Builds a recording's timing file (#173): for each video of a Bible reading playlist, the second each verse
// starts, so the app can start a chapter's reading and light each verse as it's read.
//
//   node recordings/build.mjs <recording id> <captions folder> <playlist.tsv>
//
// The captions folder: one YouTube caption file (.srt) per video, named like the video's title (the app's matching
// tools save them as "<number> - <title>.en.srt"). The channel owner can download them in YouTube Studio
// (Subtitles), or a download tool can save them. They stay out of the repo: they're the channel's, and big.
// playlist.tsv: one line per video, its YouTube id, a tab, its title, as the playlist page lists them.
// Writes recordings/<recording id>.json and prints how well each video matched. Add the recording to
// recordings/recordings.json by hand (its name, who read it, the playlist's link).
//
// How it matches: the captions are YouTube's automatic ones, so they have no verse numbers and get some words
// wrong. The video's title says which chapters it reads; their words are lined up with the captions' words, the
// way a "compare documents" tool lines up two versions of a text, and a verse starts where its first word was
// heard. Readers use other translations than the app has, so each video is tried against all three and the one
// that matches best is used; words that differ are passed over. A verse the captions garbled too much to find is
// spread between its neighbors by its length.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const [recordingId, capDir, playlistFile] = process.argv.slice(2);
if (!playlistFile) {
  console.log('Usage: node recordings/build.mjs <recording id> <captions folder> <playlist.tsv>');
  process.exit(1);
}
const books = JSON.parse(fs.readFileSync(path.join(root, 'bible/books.json'), 'utf8'));
const byName = Object.fromEntries(books.map(b => [b.name.toLowerCase(), b]));
const byId = Object.fromEntries(books.map(b => [b.id, b]));
const TRANSLATIONS = ['KJV', 'WEB', 'BSB'];
const bookText = {};
const loadBook = (tr, id) => (bookText[tr + id] ??= JSON.parse(fs.readFileSync(path.join(root, `bible/${tr}/${id}.json`), 'utf8')));

// ---- Words: both sides are made alike before they're compared ----
// Old words and their plain ones, so a KJV verse matches a reader saying "you" for "thee"
const SAME = { thee: 'you', thou: 'you', ye: 'you', thy: 'your', thine: 'your', hath: 'has', doth: 'does',
  saith: 'says', spake: 'spoke', unto: 'to', shew: 'show', begat: 'fathered', yahweh: 'lord', jehovah: 'lord', an: 'a' };
const plain = w => w.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]/g, '');
const norm = w => { const p = plain(w); return SAME[p] ?? p; };
// Numbers as words: captions write "130", some Bibles "one hundred thirty"
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = ',,twenty,thirty,forty,fifty,sixty,seventy,eighty,ninety'.split(',');
function spell(n) {
  if (n >= 1000) return [...spell(Math.floor(n / 1000)), 'thousand', ...(n % 1000 ? spell(n % 1000) : [])];
  if (n >= 100) return [ONES[Math.floor(n / 100)], 'hundred', ...(n % 100 ? spell(n % 100) : [])];
  if (n >= 20) return [TENS[Math.floor(n / 10)], ...(n % 10 ? [ONES[n % 10]] : [])];
  return [ONES[n]];
}
const tokens = raw => { const d = raw.replace(/,/g, '').match(/^(\d{1,6})(?:fold|th|st|nd|rd)?\b/); return d ? spell(+d[1]) : [norm(raw)].filter(Boolean); };
// Small words count for little, so a stray "and the" can't pull a verse's start to the wrong place
const STOP = new Set('the and of to in a that he it was for his is with they be on as i you your she her him them their this at by from or not but all which shall will were have has so then there when who said'.split(' '));
// "created" and "create", "waters" and "water": close enough to count a little
const stem = w => w.length > 5 ? w.replace(/(eth|est|ing|ed|es|s)$/, '') : w.length > 3 ? w.replace(/s$/, '') : w;
const ids = new Map(), stems = new Map();
const wordId = w => { if (!ids.has(w)) ids.set(w, ids.size); return ids.get(w); };
const stemId = w => { const s = stem(w); if (!stems.has(s)) stems.set(s, stems.size); return stems.get(s); };

// ---- Captions: YouTube's rolling captions show each new line once, in a cue that lasts until the next one.
// A line's words are spread evenly over its time.
function readCaptions(file) {
  const cues = fs.readFileSync(file, 'utf8').replace(/\r/g, '').split(/\n\n+/).map(block => {
    const lines = block.split('\n');
    const m = lines[1]?.match(/(\d+):(\d+):(\d+),(\d+) --> (\d+):(\d+):(\d+),(\d+)/);
    if (!m) return null;
    const s = (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) + m[4] / 1000;
    const e = (+m[5]) * 3600 + (+m[6]) * 60 + (+m[7]) + m[8] / 1000;
    return { s, e, text: lines.slice(2).map(l => l.trim()).filter(Boolean) };
  }).filter(c => c && c.e - c.s > 0.05 && c.text.length); // the 10ms cues between lines repeat what's shown
  const words = [];
  cues.forEach(c => {
    const said = c.text[c.text.length - 1].split(/\s+/).flatMap(w => tokens(w).map(n => [w, n]));
    said.forEach(([w, n], k) => {
      words.push({ raw: w, n, w: wordId(n), st: stemId(n), stop: STOP.has(n), t: c.s + (c.e - c.s) * k / said.length });
    });
  });
  return words;
}

// ---- Which chapters a video reads, from its title ("Genesis 6:9 - 11:26 | Day 2 of 180"), with a chapter more
// on each side (marked pad): titles are sometimes off by a few verses. Null when the title names no book.
function chaptersFor(title) {
  const t = title.replace(/^\d+ - /, '').replace(/\s*[|｜].*$/, '').replace(/^The (Gospel|Book) of /, '').trim();
  const whole = names => names.flatMap(n => { const b = byName[n.toLowerCase()]; return [...Array(b.chapters)].map((_, i) => [b.id, i + 1, false]); });
  if (t.startsWith('1st, 2nd, 3rd John')) return whole(['1 John', '2 John', '3 John']);
  if (t.includes('&')) { // "Colossians & Philemon", "1 & 2 Timothy"
    const [a, b] = t.split('&').map(s => s.trim());
    return whole([/^\d$/.test(a) ? b.replace(/^\d/, a) : a, /^\d$/.test(b) ? a.replace(/^\d/, b) : b]);
  }
  const m = t.match(/^(\d?\s?[A-Za-z][A-Za-z ]*?)\s*(\d.*)?$/);
  const book = m && byName[m[1].trim().toLowerCase()];
  if (!book) return null;
  if (!m[2]) return whole([book.name]);
  const [from, to] = m[2].split('-').map(s => s.trim());
  const toBook = to && to.match(/^(\d\s[A-Za-z ]+?)\s*(\d+)/); // "1 Chronicles 27:1- 2 Chronicles 5:14"
  const c1 = parseInt(from), c2 = toBook ? parseInt(toBook[2]) : parseInt(to ?? from);
  if (toBook) {
    const b2 = byName[toBook[1].toLowerCase()];
    const a = [];
    for (let c = Math.max(1, c1 - 1); c <= book.chapters; c++) a.push([book.id, c, c < c1]);
    for (let c = 1; c <= Math.min(c2 + 1, b2.chapters); c++) a.push([b2.id, c, c > c2]);
    return a;
  }
  const out = [];
  for (let c = Math.max(1, c1 - 1); c <= Math.min(book.chapters, c2 + 1); c++) out.push([book.id, c, c < c1 || c > c2]);
  return out;
}

function verseWords(tr, chapters) {
  const vw = [];
  vw.refs = []; // every verse in order, a verse with no words (one some Bibles leave out) too
  for (const [id, c, pad] of chapters) {
    // as many verses as the app's book list says, which can be more than this translation has (Romans 14 is 23
    // verses in the KJV, 26 in newer Bibles): the app walks a recording's verses by that list
    const texts = loadBook(tr, id).c[c - 1];
    Array.from({ length: Math.max(byId[id].verses[c - 1], texts.length) }, (_, i) => texts[i]).forEach((text, i) => {
      vw.refs.push(`${id} ${c}:${i + 1}`);
      (text ?? '').split(/\s+/).flatMap(tokens).forEach((w, k) => // a verse some Bibles leave out is empty
        vw.push({ w: wordId(w), st: stemId(w), ref: `${id} ${c}:${i + 1}`, k, pad }));
    });
  }
  return vw;
}

// ---- Lining the words up. Free to skip talk before, between and after the reading.
const MATCH = 3, NEAR = 1, MISS = -1, GAP = -1;
function align(tw, vw) {
  const n = tw.length, m = vw.length;
  const back = new Uint8Array((n + 1) * (m + 1)); // 0 stop, 1 both, 2 skip a caption word, 3 skip a verse word
  let prev = new Int32Array(m + 1), cur = new Int32Array(m + 1);
  let best = 0, bi = 0, bj = 0;
  for (let i = 1; i <= n; i++) {
    const a = tw[i - 1];
    cur[0] = 0;
    for (let j = 1; j <= m; j++) {
      const b = vw[j - 1];
      const sc = a.w === b.w ? (a.stop ? NEAR : MATCH) : a.st === b.st ? NEAR : MISS;
      let s = prev[j - 1] + sc, d = 1;
      if (prev[j] + GAP > s) { s = prev[j] + GAP; d = 2; }
      if (cur[j - 1] + GAP > s) { s = cur[j - 1] + GAP; d = 3; }
      if (s <= 0) { s = 0; d = 0; }
      cur[j] = s; back[i * (m + 1) + j] = d;
      if (s > best) { best = s; bi = i; bj = j; }
    }
    [prev, cur] = [cur, prev];
  }
  const pairs = []; // [caption word, verse word] heard as the same word
  let i = bi, j = bj;
  while (i > 0 && j > 0) {
    const d = back[i * (m + 1) + j];
    if (d === 0) break;
    if (d === 1) { if (tw[i - 1].st === vw[j - 1].st) pairs.push([i - 1, j - 1]); i--; j--; }
    else if (d === 2) i--; else j--;
  }
  return pairs.reverse();
}

// ---- When each verse starts. sure: how many of its words were heard (%); guess: none were, it's spread.
function verseTimes(tw, vw, pairs) {
  const perVerse = new Map();
  for (const [ti, vi] of pairs) {
    const ref = vw[vi].ref;
    if (!perVerse.has(ref)) perVerse.set(ref, { first: [ti, vw[vi].k], hits: 0 });
    perVerse.get(ref).hits++;
  }
  const size = new Map();
  vw.forEach(v => size.set(v.ref, (size.get(v.ref) ?? 0) + 1));
  const out = [];
  let lastIdx = -1;
  for (const [ref, v] of perVerse) {
    // back up from its first word heard by how many of its words came before that one
    let idx = Math.max(lastIdx + 1, v.first[0] - v.first[1]);
    // a chapter starts where the reader says it, "(Genesis) chapter 2" or "Psalm 46" and its heading
    if (ref.endsWith(':1')) {
      const bookWords = new Set(byId[ref.split(' ')[0]].name.toLowerCase().split(' ').concat('psalm', 'the', 'book', 'of'));
      const said = spell(+ref.split(' ')[1].split(':')[0]);
      for (let k = idx - 1; k >= Math.max(lastIdx + 1, idx - 40); k--) {
        if (['chapter', 'psalm'].includes(tw[k].n) && said.every((x, q) => tw[k + 1 + q]?.n === x)) {
          idx = k;
          while (idx - 1 > lastIdx && bookWords.has(norm(tw[idx - 1].raw))) idx--;
          break;
        }
      }
    }
    out.push({ ref, t: Math.round(tw[idx].t * 10) / 10, sure: Math.round(100 * v.hits / size.get(ref)) });
    lastIdx = v.first[0];
  }
  // stray weak matches at the very start or end are talk before or after the reading
  const padded = new Set(vw.filter(v => v.pad).map(v => v.ref));
  const stray = v => v.sure < 10 || (v.sure < 30 && padded.has(v.ref));
  while (out.length && stray(out[0])) out.shift();
  while (out.length && stray(out.at(-1))) out.pop();
  // verses read but not found: spread between their neighbors by their length
  const order = vw.refs;
  const at = new Map(out.map(v => [v.ref, v]));
  const a = order.indexOf(out[0]?.ref), b = order.indexOf(out.at(-1)?.ref);
  const full = [];
  for (let i = a; i <= b && a >= 0; i++) {
    if (at.has(order[i])) { full.push(at.get(order[i])); continue; }
    let j = i; while (!at.has(order[j])) j++;
    const before = full.at(-1), after = at.get(order[j]);
    const total = order.slice(i - 1, j).reduce((sum, r) => sum + (size.get(r) ?? 0), 0) || 1;
    let sofar = 0;
    for (let k = i; k < j; k++) {
      sofar += size.get(order[k - 1]) ?? 0;
      full.push({ ref: order[k], t: Math.round((before.t + (after.t - before.t) * sofar / total) * 10) / 10, sure: 0, guess: true });
    }
    i = j - 1;
  }
  return full;
}

// The verse after "GEN 1:31" is "GEN 2:1"; after a book's last, the next book's first
function nextRef(ref) {
  const [id, cv] = ref.split(' ');
  const [c, v] = cv.split(':').map(Number);
  const book = byId[id];
  if (v < book.verses[c - 1]) return `${id} ${c}:${v + 1}`;
  if (c < book.chapters) return `${id} ${c + 1}:1`;
  const next = books[books.indexOf(book) + 1];
  return next && `${next.id} 1:1`;
}

// ---- Each video in the playlist, with its caption file found by title
const key = t => t.replace(/^\d+ - /, '').replace(/\.en(-orig)?\.srt$/, '').replace(/_/g, ':').replace(/｜/g, '|')
  .replace(/？/g, '?').replace(/\s+/g, '').toLowerCase();
const captionFiles = new Map(fs.readdirSync(capDir).filter(f => /\.en\.srt$/.test(f)).map(f => [key(f), f]));
const playlist = fs.readFileSync(playlistFile, 'utf8').trim().split(/\r?\n/).map(line => {
  const [v, title] = line.split('\t');
  return { v, title };
});
const videos = [];
for (const { v, title } of playlist) {
  const chapters = chaptersFor(title);
  const file = captionFiles.get(key(title));
  if (!chapters || !file) {
    console.log(`-\t${v}\tskipped (${!chapters ? 'no Bible book in its title' : 'no caption file'}): ${title}`);
    continue;
  }
  const tw = readCaptions(path.join(capDir, file));
  let pick = null;
  for (const tr of TRANSLATIONS) {
    const vw = verseWords(tr, chapters);
    const pairs = align(tw, vw);
    if (!pick || pairs.length > pick.pairs.length) pick = { tr, vw, pairs };
  }
  const times = verseTimes(tw, pick.vw, pick.pairs);
  if (!times.length) { console.log(`-\t${v}\tnothing matched: ${title}`); continue; }
  // the times run verse after verse with none missing, so the file names only the first verse of each run: one run,
  // or more for a video that reads books apart in the Bible (Colossians, then Philemon)
  const runs = [];
  times.forEach((x, i) => {
    if (i && x.ref === nextRef(times[i - 1].ref)) runs.at(-1)[1]++;
    else runs.push([x.ref, 1]);
  });
  const day = +(title.match(/Day (\d+)/) || [])[1] || undefined;
  videos.push({ v, title: title.split(/\s*\|\s*/)[0], day, runs, t: times.map(x => x.t) });
  const weak = times.filter(x => x.sure < 40).length, guessed = times.filter(x => x.guess).length;
  console.log(`${day ?? '-'}\t${v}\t${pick.tr}\t${Math.round(100 * pick.pairs.length / tw.length)}% of words\t${times.length} verses (${weak} weak, ${guessed} spread)\t${times[0].ref} .. ${times.at(-1).ref}`);
}
const out = path.join(here, `${recordingId}.json`);
fs.writeFileSync(out, JSON.stringify({ id: recordingId, videos }).replace(/\},\{"v"/g, '},\n{"v"') + '\n');
console.log(`Wrote ${out}: ${videos.length} videos`);
