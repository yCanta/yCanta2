// tests/pdf-music-local.mjs: sheet music in PDF songbooks (#175), as alice, on the local CouchDB.
//
// Makes a book of songs with music (the made-up and public domain files in tests/music/, zipped here into .mxl),
// plus a song without any, opens its export and checks the PDFs the app makes, read back with the app's own pdf.js:
//   - the Music row shows (this book has music) and starts on Hide;
//   - Hide: the PDF maker never asks for music, every song prints as words, nothing is drawn, and it never gets
//     a song's music file (only "music: true");
//   - Show: the songs print their music as drawings (lines and shapes, no pictures), the music's words are
//     separate syllables at the book's word size, verses stacked under the notes ("1. All", "2. The"); a part the
//     music doesn't have (a bridge) and the song without music print as words; every copyright still prints;
//     nothing reaches past the margins, so no line of music is cut across a page;
//   - Small text: the music's words get smaller with the book's;
//   - columns too narrow for music: words, and a line under Download says why;
//   - two PDFs asked for one right after the other: only the newer one is made, with the newer settings (the older
//     one's music is dropped);
//   - a Show PDF whose music never comes (the music library stuck loading) doesn't hold up a Hide PDF after it;
//   - no page errors.
// It deletes what it made.
//
// Uses the app on TEST_PORT (default 8765, served from this folder if nothing is there) and its browser on CDP_PORT
// (default 9357). SHOTS=<folder> saves each Show PDF's pages as pictures.
// usage: node tests/pdf-music-local.mjs        (SHOW=1 to watch)
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.TEST_PORT || 8765);
const APP = `http://localhost:${PORT}`;
const COUCH = 'http://127.0.0.1:5984';
const CDP_PORT = Number(process.env.CDP_PORT || 9357);
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function req(name, method, path, body) {
  const res = await fetch(COUCH + path, { method,
    headers: { Authorization: 'Basic ' + Buffer.from(`${name}:local-test-${name}`).toString('base64'), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
let passed = 0, failed = 0;
const ok = (cond, what, detail = '') => {
  if (cond) { passed++; console.log('  ok  ', what); }
  else { failed++; console.log('  FAIL', what, detail === '' ? '' : JSON.stringify(detail)); }
};

// ---------- the app, served from this folder unless something already serves it ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json',
  '.ttf': 'font/ttf', '.bcmap': 'application/octet-stream' };
let server = null;
if (!(await fetch(APP + '/index.html').then(r => r.ok).catch(() => false))) {
  server = createServer((rq, rs) => {
    let path = normalize(decodeURIComponent(new URL(rq.url, APP).pathname)).replace(/^([\\/])+/, '');
    if (!path) path = 'index.html';
    const file = join(ROOT, path);
    if (!file.startsWith(ROOT) || !existsSync(file) || statSync(file).isDirectory()) { rs.writeHead(404); rs.end(); return; }
    rs.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    rs.end(readFileSync(file));
  });
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
}

// ---------- a test file as a song's saved music: a .mxl (a zip with the MusicXML in it), as base64 ----------
function mxlOf(fixture) {
  const data = readFileSync(join(ROOT, 'tests', 'music', fixture));
  const name = Buffer.from('score.musicxml');
  const packed = deflateRawSync(data);
  const crc = crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(crc, 14); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc, 16); central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(name.length, 28);
  const files = Buffer.concat([local, name, packed]), list = Buffer.concat([central, name]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(files.length, 16);
  return Buffer.concat([files, list, end]).toString('base64');
}

// ---------- browser ----------
const browserPath = [process.env.BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => p && existsSync(p));
if (!browserPath) { console.error('No Chrome, Brave or Edge found; set BROWSER'); if (server) server.close(); process.exit(2); }
const profile = mkdtempSync(join(tmpdir(), 'ycanta-pdf-music-'));
const browser = spawn(browserPath, [`--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--no-default-browser-check', '--window-size=1280,900', '--mute-audio', ...(process.env.SHOW ? [] : ['--headless=new']), 'about:blank'], { stdio: 'ignore' });

async function tab() {
  let target = null;
  for (let tries = 0; tries < 50 && !target; tries++) {
    try { target = (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json()).find(p => p.type === 'page'); } catch { /* not up yet */ }
    if (!target) await sleep(200);
  }
  if (!target) throw new Error('The browser did not start');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map(), errors = [];
  const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pending.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    else if (m.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true });
  };
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const until = async (expr, what, ms = 10000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (await ev(expr).catch(() => false)) return true; await sleep(100); }
    throw new Error(`Timed out waiting for ${what}`);
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  // never reach a live church server or YouTube from a test
  await send('Network.setBlockedURLs', { urls: ['*ycanta.canaanf.org*', '*login.ycanta.com*', '*demo.ycanta.com*', '*youtube.com*', '*ytimg.com*'] });
  return { send, ev, until, errors };
}

// ---------- the songs: yCanta's words, with chords, and their music ----------
const stamp = Date.now(), tag = stamp.toString(36);
const verse = lines => [{ type: 'verse' }, lines], chorus = lines => [{ type: 'chorus' }, lines];
const OLD100 = 's-pdfmusic-old100-' + tag, SATB = 's-pdfmusic-satb-' + tag, PC = 's-pdfmusic-pc-' + tag, PLAIN = 's-pdfmusic-plain-' + tag;
const BOOK = 'sb-pdfmusic-' + tag;
const song = (id, title, content, fixture) => ({ _id: id, title, addedBy: 'u-alice', editedBy: 'u-alice', added: stamp, edited: stamp,
  authors: ['Test Author'], scripture_ref: [''], introduction: '', key: 'G', categories: [], cclis: false, yt: '', chords: '',
  copyright: 'Public domain', langs: ['en'], content, search: 't:' + title + '\u0000a:Test Author\u0000addedBy:alice\u0000',
  ...(fixture ? { music: { mxl: mxlOf(fixture), name: fixture.replace('.musicxml', '.mxl'), added: stamp, addedBy: 'u-alice' } } : {}) });
const REFRAIN = chorus(['Sing out, sing out, the day is new,', 'The light shines on you and me.']);
const DOCS = [
  // the Old 100th, its four verses, and a bridge the music doesn't have (it prints as words)
  song(OLD100, 'Old Hundredth', [
    verse(['<c>G</c>All people that on earth do dwell,', '<c>D</c>Sing to the Lord with cheerful voice;', '<c>Em</c>Him serve with fear, his praise forth tell;', '<c>C</c>Come ye before him and rejoice.']),
    verse(['The Lord, ye know, is God indeed;', 'Without our aid he did us make;', 'We are his folk, he doth us feed,', 'And for his sheep he doth us take.']),
    verse(['O enter then his gates with praise;', 'Approach with joy his courts unto;', 'Praise, laud, and bless his name always,', 'For it is seemly so to do.']),
    verse(['For why? the Lord our God is good;', 'His mercy is for ever sure;', 'His truth at all times firmly stood,', 'And shall from age to age endure.']),
    [{ type: 'bridge' }, ['<c>C</c>Amen, a<c>G</c>men, we sing.']],
  ], 'old100.musicxml'),
  // a four-part hymn (two staves): verse, refrain, verse, refrain
  song(SATB, 'Morning Light', [verse(['<c>G</c>Come, sing a song of morning light,', 'The sun is up, the day is bright.']), REFRAIN,
    verse(['The birds are calling from the trees,', 'Their music rides upon the breeze.']), REFRAIN], 'refrain-satb.musicxml'),
  // a refrain that starts on pickup notes
  song(PC, 'Joyful Song', [
    verse(['<c>G</c>Now let us <c>C2</c>sing a <c>D/F#</c>joyful <c>Gsus</c>song,<c>G</c>', '<c>Am7</c>And lift our <c>D</c>voices <c>G</c>high.<c>D7</c>']),
    chorus(['Come and <c>D</c>sing, come and <c>A7</c>sing to<c>G</c>day.']),
    verse(['The stars are shining in the bright sky,', 'The night is passing on by.']),
    chorus(['Come and sing, come and sing today.']),
  ], 'pickup-chords.musicxml'),
  song(PLAIN, 'No Music Here', [verse(['<c>G</c>Just the words', 'and the chords'])], null),
];

// What a PDF holds, read with pdf.js in the page: each page's size, its text (with where it is and how tall), and
// how much is drawn (path pieces) and how many pictures it has. SHOTS saves the pages as pictures too.
const READ_PDF = `async function readPdf(url, shots) {
  if (!window.pdfjsLib) {
    await new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = 'pdfjs-2.8.335-dist/build/pdf.js'; s.onload = resolve; s.onerror = reject; document.head.appendChild(s); });
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdfjs-2.8.335-dist/build/pdf.worker.js';
  }
  const data = new Uint8Array(await (await fetch(url)).arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const view = page.getViewport({ scale: 1 });
    const text = (await page.getTextContent()).items.map(t => ({ str: t.str, x: t.transform[4], y: view.height - t.transform[5], h: Math.hypot(t.transform[2], t.transform[3]) }));
    const ops = await page.getOperatorList();
    let paths = 0, pictures = 0;
    ops.fnArray.forEach(fn => { if (fn === pdfjsLib.OPS.constructPath) paths++; if (fn === pdfjsLib.OPS.paintImageXObject || fn === pdfjsLib.OPS.paintInlineImageXObject) pictures++; });
    let png = null;
    if (shots) {
      const scaled = page.getViewport({ scale: 2 }), canvas = document.createElement('canvas');
      canvas.width = scaled.width; canvas.height = scaled.height;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: scaled }).promise;
      png = canvas.toDataURL('image/png').split(',')[1];
    }
    pages.push({ width: view.width, height: view.height, text, paths, pictures, png });
  }
  return { pages, bytes: data.length };
}`;

let d = null;
try {
  for (const doc of DOCS) {
    const put = await req('alice', 'PUT', '/church_a/' + doc._id, doc);
    if (put.status !== 201) throw new Error(`Couldn't save ${doc._id}: ${JSON.stringify(put.json)}`);
  }
  const book = await req('alice', 'PUT', '/church_a/' + BOOK, { title: 'PDF Music Test Book', addedBy: 'u-alice', editedBy: 'u-alice', added: stamp, edited: stamp,
    showStatus: false, showComments: true, songrefs: [OLD100, SATB, PC, PLAIN].map(id => ({ id, status: 'n', key: 'G' })) });
  if (book.status !== 201) throw new Error("Couldn't save the songbook: " + JSON.stringify(book.json));

  // ---------- alice opens the book's export ----------
  d = await tab();
  await d.send('Page.navigate', { url: APP + '/#login' });
  await d.until(`!!document.getElementById('db_select')`, 'the sign-in page');
  await d.ev(`localStorage.setItem('databases', JSON.stringify({ 'church_a(remote)': { name: 'church_a(remote)', type: 'remote', url: 'http://localhost:5984/church_a' } }));
    localStorage.setItem('defaultdbName', 'church_a(remote)'); 'ok'`);
  await d.send('Page.reload');
  await d.until(`[...document.querySelectorAll('#db_select option')].some(o => o.value === 'church_a(remote)')`, 'the church list');
  await d.ev(`(() => { const s = document.getElementById('db_select'); s.value = 'church_a(remote)'; s.dispatchEvent(new Event('change'));
    document.getElementById('username').value = 'alice'; document.getElementById('pwd').value = 'local-test-alice'; })()`);
  await d.ev(`checkLogin() && dbLogin('login'), 'ok'`);
  await d.until(`window.loggedin === true && !location.hash.startsWith('#login')`, 'sign-in', 30000);
  await d.until(`!!window.db && window.db.get(${JSON.stringify(BOOK)}).then(() => true, () => false)`, 'the test book on the device', 30000);
  await d.until(`window.db.get(${JSON.stringify(PC)}).then(d => !!d.music, () => false)`, 'the songs on the device', 30000);
  await d.ev(`location.hash = ${JSON.stringify('#' + BOOK)}; 'ok'`);
  await d.until(`window.songbook && window.songbook._id === ${JSON.stringify(BOOK)}`, 'the songbook', 20000);
  await d.ev(`location.hash = ${JSON.stringify('#' + BOOK + '?export')}; 'ok'`);
  await d.until(`!!window.pdfFormatter && document.body.classList.contains('export') && !!document.querySelector('#exportDownload a')`, 'the first PDF', 60000);
  await d.ev(`${READ_PDF}; window.readPdf = readPdf;
    // what the PDF maker says, in order: [kind, run] (a PDF is ['pdf', its address])
    window.pdfTalk = []; pdfFormatter.addEventListener('message', e => { if (e.data[0] !== 'progress') window.pdfTalk.push([e.data[0], e.data[1]]); });
    // what it's sent
    window.pdfSent = []; const post = pdfFormatter.postMessage.bind(pdfFormatter);
    pdfFormatter.postMessage = msg => { window.pdfSent.push(msg); post(msg); };
    document.getElementById('auto_refresh').checked = false; 'ok'`);

  // A PDF with these settings (field id: value), read back
  let shotCount = 0;
  const makePdf = async (fields, name) => {
    await d.ev(`(() => { window.pdfTalk = []; window.pdfSent = [];
      for (const [id, value] of Object.entries(${JSON.stringify(fields)})) { const el = document.getElementById(id); if (el.type === 'checkbox') el.checked = !!value; else el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); }
      generatePdf(); return 'ok'; })()`);
    await d.until(`window.pdfTalk.some(m => m[0] === 'pdf')`, 'the PDF', 60000);
    await sleep(300);
    const url = await d.ev(`window.pdfTalk.find(m => m[0] === 'pdf')[1]`);
    const read = await d.ev(`readPdf(${JSON.stringify(url)}, ${!!process.env.SHOTS})`);
    if (process.env.SHOTS && name) read.pages.forEach((p, i) => writeFileSync(join(process.env.SHOTS, `${++shotCount}-${name}-page${i + 1}.png`), Buffer.from(p.png, 'base64')));
    const talk = await d.ev(`window.pdfTalk.map(m => m[0])`);
    const sent = await d.ev(`window.pdfSent.filter(m => typeof m[0] === 'object').map(m => JSON.stringify(m[0]))`);
    return { ...read, talk, sent, all: read.pages.flatMap(p => p.text.map(t => t.str)) };
  };
  // the margins, in points, of the settings in the form
  const margins = await d.ev(`({ top: +document.getElementById('paper_margin_top').value * 72, bottom: +document.getElementById('paper_margin_bottom').value * 72,
    left: +document.getElementById('paper_margin_left').value * 72, right: +document.getElementById('paper_margin_right').value * 72 })`);
  // everything inside the margins: a line of music cut across a page would reach past the bottom one
  // (by each text's baseline; gives what's outside, with its page and where it is: nothing, when all is well)
  const outsideMargins = (pdf, m = margins) => pdf.pages.flatMap((p, n) => p.text.filter(t => t.str.trim() && !(t.y >= m.top && t.y <= p.height - m.bottom + 1))
    .map(t => `page ${n + 1}: "${t.str}" at ${Math.round(t.y)} of ${p.height}`));
  const syllableHeights = (pdf, word) => pdf.pages.flatMap(p => p.text.filter(t => t.str === word).map(t => Math.round(t.h * 10) / 10));

  // ---------- the Music row ----------
  const row = await d.ev(`(() => { const r = document.getElementById('export_music_row'), on = r.querySelector('[aria-pressed="true"]');
    return { shown: !r.hidden && !!r.getClientRects().length, value: document.getElementById('display_music').value, pressed: on && on.textContent }; })()`);
  ok(row.shown && row.value === 'no' && row.pressed === 'Hide', 'the Music row shows for a book with music, on Hide', row);

  // ---------- Hide: as before ----------
  const hide = await makePdf({ display_music: 'no', columns: '1', text: 'default' }, null);
  ok(!hide.talk.includes('music-width'), 'Hide: the PDF maker never asks for music', hide.talk);
  ok(hide.sent.length === 1 && !hide.sent[0].includes('"mxl"') && hide.sent[0].includes('"music":true'),
    "Hide: the PDF maker gets no music files, only that a song has music", hide.sent.map(s => s.length));
  ok(hide.all.includes('All people that on earth do dwell,') && hide.all.includes('1)') && !hide.all.includes('1. All'),
    'Hide: the songs print as words, with their verse numbers', hide.all.slice(0, 12));
  // (each page has one path of its own: the edge of the column, which keeps what's printed inside it)
  ok(hide.pages.every(p => p.paths <= 1 && p.pictures === 0), 'Hide: nothing is drawn', hide.pages.map(p => p.paths));
  ok(hide.all.filter(s => s === 'Public domain.').length === 4, 'Hide: every song has its copyright', hide.all.filter(s => /Public/.test(s)));

  // ---------- Show ----------
  const show = await makePdf({ display_music: 'yes' }, 'show-default');
  ok(show.talk.includes('music-width') && show.talk.includes('pdf'), 'Show: the PDF maker asks for the music, then makes the PDF', show.talk);
  ok(show.sent.length === 1 && !show.sent[0].includes('"mxl"'), 'Show: the PDF maker still gets no music files', show.sent.map(s => s.length));
  ok(show.all.includes('1. All') && show.all.includes('2. The') && show.all.includes('4. For') && show.all.includes('peo') && show.all.includes('ple'),
    "Show: the Old 100th's verses are stacked under its notes, as syllables", show.all.slice(0, 30));
  ok(!show.all.includes('All people that on earth do dwell,') && !show.all.includes('Sing out, sing out, the day is new,') && !show.all.includes('Come and sing, come and sing today.'),
    'Show: the parts in the music no longer print as words');
  ok(show.all.includes('Amen, amen, we sing.') && show.all.includes('Just the words') && show.all.includes('and the chords'),
    "Show: a part the music doesn't have, and the song without music, print as words", show.all.filter(s => /Amen|Just/.test(s)));
  ok(show.all.includes('1. Come,') && show.all.includes('2. The') && show.all.filter(s => s === 'Sing').length >= 1,
    'Show: the four-part hymn: both verses under its verse tune, then the refrain', show.all.filter(s => /Come|Sing/.test(s)));
  ok(show.all.includes('Gsus') && show.all.includes('D/F#') && show.all.includes('Am7'), 'Show: chords print as written, in the music', show.all.filter(s => /^[A-G]/.test(s)).slice(0, 20));
  ok(show.all.filter(s => s === 'Public domain.').length === 4, 'Show: every song still has its copyright', show.all.filter(s => /Public/.test(s)));
  ok(show.pages.reduce((n, p) => n + p.paths, 0) > 200 && show.pages.every(p => p.pictures === 0), 'Show: the music is drawn in lines and shapes, not pictures',
    show.pages.map(p => [p.paths, p.pictures]));
  const sizes = syllableHeights(show, 'peo');
  ok(sizes.length && sizes.every(h => Math.abs(h - 12) < 0.3), "Show: the music's words are the book's word size (12 pt)", sizes);
  ok(!outsideMargins(show).length, 'Show: everything is inside the margins (no line of music cut across a page)', outsideMargins(show));
  ok(show.pages.length > hide.pages.length, 'Show: music takes more pages than words', [hide.pages.length, show.pages.length]);
  const kept = await d.ev(`caches.open('music-v1').then(c => c.keys()).then(keys => keys.map(k => k.url.split('/').pop()))`);
  ok(kept.includes('svg-to-pdfkit-0.1.8.js') && kept.includes('opensheetmusicdisplay-3.0.0.min.js'),
    "Show: the PDF's music libraries are kept on the device, for printing music offline", kept);

  // ---------- smaller paper: the music goes over pages, broken between lines of music ----------
  const a6 = await makePdf({ paper_size: 'A6', margin: 'narrow' }, 'show-a6');
  const a6outside = outsideMargins(a6, { top: 36, bottom: 36 });
  const a6music = a6.pages.filter(p => p.paths > 1).length; // (each page has one path of its own: the edge things are kept inside)
  ok(!a6outside.length && a6music >= 3, 'A6: the music goes over several pages, every line of music whole', { pagesWithMusic: a6music, pages: a6.pages.length, a6outside });
  await makePdf({ paper_size: 'LETTER', margin: 'normal' }, null);

  // ---------- Small text ----------
  const small = await makePdf({ text: 'small' }, 'show-small');
  const smallSizes = syllableHeights(small, 'peo');
  ok(smallSizes.length && smallSizes.every(h => Math.abs(h - 10) < 0.3), "Small text: the music's words get smaller with the book's (10 pt)", smallSizes);
  ok(!outsideMargins(small).length, 'Small text: everything inside the margins', outsideMargins(small));

  // ---------- the index still lists first lines that print as music ----------
  const indexed = await makePdf({ text: 'default', display_index: 'on-new-page', include_first_line: true }, null);
  // (the index lists a chorus's first line; a verse's isn't listed, with or without music)
  ok(indexed.all.includes('Sing out, sing out, the day is new,') && indexed.all.includes('Come and sing, come and sing today.'),
    'the index lists the first lines of choruses printed as music', indexed.all.filter(s => /^(All|Sing|Come)/.test(s)));
  await makePdf({ display_index: 'no-index', include_first_line: false }, null);

  // ---------- columns too narrow ----------
  const narrow = await makePdf({ text: 'default', columns: '5', paper_orientation: 'portrait' }, null);
  const note = await d.ev(`(() => { const n = document.getElementById('export_music_note'); return n.hidden ? '' : n.textContent; })()`);
  ok(!narrow.talk.includes('music-width') && narrow.talk.includes('music-narrow') && narrow.all.includes('Just the words') && narrow.pages.every(p => p.paths <= 5), // (a column's edge each)
    'five columns: too narrow for music, so the songs print as words', narrow.talk);
  ok(/too narrow/.test(note), 'five columns: the line under Download says why', note);

  // ---------- two PDFs asked for at once: only the newer one ----------
  // (narrow margins, so two columns have room for music)
  await d.ev(`(() => { const margin = document.getElementById('margin'), cols = document.getElementById('columns');
    margin.value = 'narrow'; margin.dispatchEvent(new Event('change', { bubbles: true }));
    window.pdfTalk = []; cols.value = '1'; generatePdf(); cols.value = '2'; generatePdf(); return 'ok'; })()`);
  await d.until(`window.pdfTalk.some(m => m[0] === 'pdf')`, 'the newer PDF', 60000);
  await sleep(1500); // time for a second PDF, if one were coming
  const talk = await d.ev(`window.pdfTalk.map(m => m[0] + ':' + m[1])`);
  const runs = await d.ev(`pdfMusic.run`);
  const twoUrl = await d.ev(`window.pdfTalk.find(m => m[0] === 'pdf')[1]`);
  const two = await d.ev(`readPdf(${JSON.stringify(twoUrl)}, false)`);
  const firstPeo = two.pages.flatMap(p => p.text.filter(t => t.str === 'peo'));
  ok(talk.filter(m => m.startsWith('pdf:')).length === 1 && talk.filter(m => m.startsWith('music-width:')).length === 2,
    'two quick PDFs: both ask for music, only one PDF is made', talk);
  ok(talk.includes(`music-width:${runs - 1}`) && talk.includes(`music-width:${runs}`) && firstPeo.length && firstPeo.every(t => t.x < 306),
    'two quick PDFs: the one made has the newer settings (two columns)', firstPeo.map(t => Math.round(t.x)));
  const noteAfter = await d.ev(`document.getElementById('export_music_note').hidden`);
  ok(noteAfter, 'the narrow-columns line goes once the music fits again');

  // ---------- music that never comes doesn't hold up the next PDF ----------
  // (the music library loading over a bad connection can take minutes: here it never answers at all)
  await d.ev(`(() => { window.realMusicPdf = Music.pdf; Music.pdf = () => new Promise(() => {});
    window.pdfTalk = []; const music = document.getElementById('display_music');
    music.value = 'yes'; music.dispatchEvent(new Event('change', { bubbles: true })); generatePdf(); return 'ok'; })()`);
  await d.until(`window.pdfTalk.some(m => m[0] === 'music-width')`, 'the Show PDF asking for music', 30000);
  await d.ev(`(() => { window.pdfTalk = []; const music = document.getElementById('display_music');
    music.value = 'no'; music.dispatchEvent(new Event('change', { bubbles: true })); generatePdf(); return 'ok'; })()`);
  const hideAfter = await d.until(`window.pdfTalk.some(m => m[0] === 'pdf')`, 'the Hide PDF', 20000).then(() => true, () => false);
  const hideTalk = await d.ev(`window.pdfTalk.map(m => m[0])`);
  await d.ev(`Music.pdf = window.realMusicPdf; 'ok'`);
  ok(hideAfter && !hideTalk.includes('music-width'), "a Hide PDF doesn't wait for a Show PDF whose music never comes", hideTalk);

  // ---------- a book with no music: no Music row ----------
  await d.ev(`location.hash = '#sb-eddie-1?export'; 'ok'`);
  await d.until(`window.exportObject && window.exportObject._id === 'sb-eddie-1'`, 'a book with no music', 20000);
  await sleep(500);
  ok(await d.ev(`document.getElementById('export_music_row').hidden`), "a book with no music doesn't show the Music row");

  ok(d.errors.length === 0, 'no page errors', d.errors);
} catch (err) {
  failed++;
  console.log('  FAIL the test stopped:', err.stack || err.message);
} finally {
  for (const id of [OLD100, SATB, PC, PLAIN, BOOK]) {
    const got = await req('alice', 'GET', '/church_a/' + id);
    if (got.status === 200) await req('alice', 'DELETE', `/church_a/${id}?rev=${got.json._rev}`);
  }
  try { browser.kill(); } catch { /* gone */ }
  if (server) server.close();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* still in use */ }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
