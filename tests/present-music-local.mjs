// Sheet music on the projector (#175), against the LOCAL test server only. alice presents a songbook of songs
// with music (made from the public domain and made-up files in tests/music/) and checks:
//   - music starts off; m turns it on and off, and the Music switch in Help & Settings does too;
//   - one part shows that part's tune with only that part's words; Space goes on to the next part's music;
//   - a part the music doesn't have shows its words, with nothing said on the screen; C still works on it;
//   - a part too tall (a four-part verse) goes over two slides: Space and → go through them first, ← back;
//   - a refrain with pickup notes shows as music;
//   - Whole song shows the song's page of music with the left-over part as words; Grid stays words;
//   - white words on a black screen: the music is drawn in the words' color;
//   - a smaller window draws the music again to fit;
//   - a mirror shows the music, and can turn it off for itself;
//   - the music file never goes into the presentation's data, its Download file, or what Live sends;
//   - no page errors.
//
// Needs: the local CouchDB set up by database/seed-local-church.mjs, and Chrome, Brave or Edge (or set BROWSER).
// Uses the app on TEST_PORT (8765 unless set; it serves this folder there itself if nothing does) and drives the
// browser over CDP_PORT (9353 unless set).
// usage: node tests/present-music-local.mjs     (SHOW=1 to watch it, SHOTS=<folder> to save pictures)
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
const CDP_PORT = Number(process.env.CDP_PORT || 9353);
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
  '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };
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
const profile = mkdtempSync(join(tmpdir(), 'ycanta-present-music-'));
const browser = spawn(browserPath, [`--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--no-default-browser-check', '--window-size=1280,800', '--disable-popup-blocking', ...(process.env.SHOW ? [] : ['--headless=new']), 'about:blank'], { stdio: 'ignore' });

async function tab(target) {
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
    while (Date.now() < end) { if (await ev(expr).catch(() => false)) return true; await sleep(50); }
    throw new Error(`Timed out waiting for ${what}`);
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  // never reach a live church server or YouTube from a test
  await send('Network.setBlockedURLs', { urls: ['*ycanta.canaanf.org*', '*login.ycanta.com*', '*demo.ycanta.com*', '*youtube.com*', '*ytimg.com*'] });
  const shot = async name => { if (!process.env.SHOTS) return;
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(process.env.SHOTS, name + '.png'), Buffer.from(r.data, 'base64')); };
  return { send, ev, until, errors, shot };
}
async function pageTarget(match = () => true) {
  for (let tries = 0; tries < 50; tries++) {
    try {
      const page = (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json()).find(p => p.type === 'page' && match(p));
      if (page) return page;
    } catch { /* not up yet */ }
    await sleep(200);
  }
  throw new Error('No such browser tab');
}

// ---------- the songs: yCanta's words, with chords, and their music ----------
const stamp = Date.now(), tag = stamp.toString(36);
const verse = lines => [{ type: 'verse' }, lines], chorus = lines => [{ type: 'chorus' }, lines];
const OLD100 = 's-presmusic-old100-' + tag, SATB = 's-presmusic-satb-' + tag, PC = 's-presmusic-pc-' + tag, PLAIN = 's-presmusic-plain-' + tag;
const BOOK = 'sb-presmusic-' + tag;
const song = (id, title, content, fixture) => ({ _id: id, title, addedBy: 'u-alice', editedBy: 'u-alice', added: stamp, edited: stamp,
  authors: ['Test Author'], scripture_ref: [''], introduction: '', key: 'G', categories: [], cclis: false, yt: '', chords: '',
  copyright: 'Public domain', langs: ['en'], content, search: 't:' + title + '\u0000a:Test Author\u0000addedBy:alice\u0000',
  ...(fixture ? { music: { mxl: mxlOf(fixture), name: fixture.replace('.musicxml', '.mxl'), added: stamp, addedBy: 'u-alice' } } : {}) });
const REFRAIN = chorus(['Sing out, sing out, the day is new,', 'The light shines on you and me.']);
const DOCS = [
  // the Old 100th, its four verses, and a bridge the music doesn't have (it shows as words)
  song(OLD100, 'Old Hundredth', [
    verse(['<c>G</c>All people that on earth do dwell,', '<c>D</c>Sing to the Lord with cheerful voice;', '<c>Em</c>Him serve with fear, his praise forth tell;', '<c>C</c>Come ye before him and rejoice.']),
    verse(['The Lord, ye know, is God indeed;', 'Without our aid he did us make;', 'We are his folk, he doth us feed,', 'And for his sheep he doth us take.']),
    verse(['O enter then his gates with praise;', 'Approach with joy his courts unto;', 'Praise, laud, and bless his name always,', 'For it is seemly so to do.']),
    verse(['For why? the Lord our God is good;', 'His mercy is for ever sure;', 'His truth at all times firmly stood,', 'And shall from age to age endure.']),
    [{ type: 'bridge' }, ['<c>C</c>Amen, a<c>G</c>men.']],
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
  song(PLAIN, 'No Music Here', [verse(['<c>G</c>Just the words', 'and chords'])], null),
];

let d = null, mirror = null;
try {
  for (const doc of DOCS) {
    const put = await req('alice', 'PUT', '/church_a/' + doc._id, doc);
    if (put.status !== 201) throw new Error(`Couldn't save ${doc._id}: ${JSON.stringify(put.json)}`);
  }
  const book = await req('alice', 'PUT', '/church_a/' + BOOK, { title: 'Music Test Book', addedBy: 'u-alice', editedBy: 'u-alice', added: stamp, edited: stamp,
    showStatus: false, showComments: true, songrefs: [OLD100, SATB, PC, PLAIN].map(id => ({ id, status: 'n', key: 'G' })) });
  if (book.status !== 201) throw new Error("Couldn't save the songbook: " + JSON.stringify(book.json));

  // ---------- alice presents the book ----------
  d = await tab(await pageTarget());
  await d.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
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
  await d.ev(`location.hash = ${JSON.stringify('#' + BOOK + '?present')}; 'ok'`);
  await d.until(`!!document.getElementById('presentation') && !!document.getElementById('presentation').contentWindow.presentationReady`, 'the presentation', 20000);
  await d.ev(`document.getElementById('presentation').contentWindow.presentationReady.then(() => 'ok')`);
  const P = `document.getElementById('presentation').contentWindow`;
  const slide = () => d.ev(`(() => { const W = ${P}, c = W.document.querySelector('#cur_slide .content');
    const svg = c.querySelector('.music-part svg, .music-whole svg');
    return { id: W.current_song.id, part: W.current_song.chunk_index, music: !!c.querySelector('.music-part'), whole: !!c.querySelector('.music-whole'),
      svgs: c.querySelectorAll('svg').length, texts: [...c.querySelectorAll('svg text')].map(t => t.textContent),
      words: [...c.querySelectorAll('chunk line')].map(l => l.textContent), label: (c.querySelector('.music-label') || {}).textContent || '',
      title: !!c.querySelector('stitle'), copyright: !!c.querySelector('copyright'), text: c.textContent, page: W.eval('musicAt.page'), pages: W.eval('musicAt.count'),
      fill: svg ? svg.getAttribute('fill') : null, color: svg ? W.getComputedStyle(svg).color : null,
      box: svg ? (r => ({ w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom) }))(svg.getBoundingClientRect()) : null,
      body: W.document.body.className }; })()`);
  const musicDrawn = (what = 'the music') => d.until(`!!${P}.document.querySelector('#cur_slide .music-part svg')`, what, 20000);
  ok(true, 'alice presents the test book');

  // ---------- the data the presentation was given has no music file ----------
  const data = await d.ev(`(() => { const W = ${P}; return { flags: W.songbook.songs.map(s => s.music), text: JSON.stringify(W.songbook),
    source: W.presentationSource.includes('UEsDB'), live: JSON.stringify(W.liveSongs(W.songbook.songs)) }; })()`);
  ok(JSON.stringify(data.flags) === '[true,true,true,false]', 'each song says whether it has music', data.flags);
  ok(!data.text.includes('UEsDB') && !data.text.includes('"mxl"') && !data.source, "the music file isn't in the presentation's data or its Download file");
  ok(!/"music"/.test(data.live) && !data.live.includes('UEsDB'), 'what Live sends has no music');

  // ---------- music starts off; the panel has its switch and its key ----------
  await d.ev(`${P}.nextChunk(), 'ok'`); // the first song's first part
  let s = await slide();
  ok(s.id === OLD100 && s.part === 0 && !s.music && s.words.length === 4 && !/\bmusic\b/.test(s.body), 'music starts off: the first part shows its words', s);
  await d.ev(`${P}.toggleHelp(), 'ok'`);
  await sleep(300);
  const panel = await d.ev(`(() => { const D = ${P}.document; return { box: !!D.getElementById('chngMusic'), checked: D.getElementById('chngMusic') && D.getElementById('chngMusic').checked,
    key: [...D.querySelectorAll('#helpKeys .keys > div')].some(row => row.textContent.startsWith('m') && /Sheet music/.test(row.textContent)) }; })()`);
  ok(panel.box && !panel.checked && panel.key, 'Help & Settings has a Music switch (off) and lists the m key', panel);
  // a book with no song with music offers neither (the panel made again as if no song had music)
  const noMusicBook = await d.ev(`(() => { const W = ${P}, D = W.document, flags = W.songbook.songs.map(s => s.music);
    W.songbook.songs.forEach(s => { s.music = false; }); D.getElementById('help').remove(); W.toggleHelp();
    const out = { box: !!D.getElementById('chngMusic'), key: [...D.querySelectorAll('#helpKeys .keys > div')].some(row => /Sheet music/.test(row.textContent)) };
    W.songbook.songs.forEach((s, i) => { s.music = flags[i]; }); D.getElementById('help').remove(); W.toggleHelp();
    return out; })()`);
  ok(!noMusicBook.box && !noMusicBook.key, 'a book with no music: no Music switch and no m key in Help & Settings', noMusicBook);
  // the first time with no internet (the drawing library can't be fetched): the words stay
  const libLoaded = await d.ev(`!!window.opensheetmusicdisplay`);
  if (!libLoaded) {
    await d.ev(`Music._test.libFile('music-libs/not-there.js'), 'ok'`);
    await d.ev(`${P}.toggleMusic(), 'ok'`);
    await sleep(1500);
    s = await slide();
    ok(!s.music && s.words.length === 4 && !/music/i.test(s.text), "music on with no internet the first time: the words stay, nothing said", s);
    await d.ev(`${P}.toggleMusic(), Music._test.libFile(), 'ok'`);
  }
  // the switch turns it on
  await d.ev(`(() => { const box = ${P}.document.getElementById('chngMusic'); box.checked = true; box.dispatchEvent(new Event('change')); return 'ok'; })()`);
  await musicDrawn('the music, from the switch');
  s = await slide();
  ok(s.music && s.title && s.label === '1:' && s.texts.includes('G') && s.texts.includes('dwell,') && s.texts.includes('All') && !s.texts.includes('indeed;'),
    "the switch turns music on: verse 1's tune with verse 1's words, its chord, the title and the part's name", { label: s.label, texts: s.texts.slice(0, 12) });
  ok(!s.texts.some(t => /^\d\. /.test(t)), "one part's words aren't numbered like a hymnal page", s.texts.slice(0, 6));
  ok(s.box && s.box.w > 900 && s.box.bottom <= 720, 'the music fills the slide and stays on the screen', s.box);
  const wordPx = await d.ev(`(() => { const t = [...${P}.document.querySelectorAll('#cur_slide svg text')].find(t => t.textContent === 'dwell,'); return t ? t.getBoundingClientRect().height : 0; })()`);
  ok(wordPx >= 720 / 30, 'the words under the notes are at least a 30th of the screen tall', wordPx);
  await d.ev(`${P}.hideHelp(), 'ok'`);
  await d.shot('1-old100-verse1-music');
  // m turns it off and on (the key, as the presentation hears it)
  const press = k => d.ev(`${P}.document.dispatchEvent(new (${P}.KeyboardEvent)('keydown', { key: ${JSON.stringify(k)}, bubbles: true })), 'ok'`);
  await press('m');
  s = await slide();
  ok(!s.music && s.words.length === 4 && !(await d.ev(`${P}.document.getElementById('chngMusic').checked`)), 'm turns music off: words again, the switch follows');
  await press('M');
  await musicDrawn('the music, from M');
  ok((await slide()).music && (await d.ev(`${P}.document.getElementById('chngMusic').checked`)), 'M turns it on again');

  // ---------- Space: the next verse's music, with its own words ----------
  await d.ev(`${P}.spaceNext(), 'ok'`);
  await musicDrawn('verse 2');
  s = await slide();
  ok(s.part === 1 && s.music && s.label === '2:' && !s.title && s.texts.includes('in') && s.texts.includes('deed;') && !s.texts.includes('dwell,'),
    "Space: verse 2's music, with only verse 2's words", { part: s.part, label: s.label, texts: s.texts.slice(0, 12) });

  // ---------- a part the music doesn't have: its words, nothing said ----------
  await d.ev(`${P}.gotoBridge(), 'ok'`);
  await sleep(600);
  s = await slide();
  ok(s.part === 4 && !s.music && s.svgs === 0 && s.words.length === 1 && /Amen/.test(s.words[0]) && !/music/i.test(s.text),
    "the bridge isn't in the music: its words, with no note about it", s);
  ok(s.copyright, 'the last part has the copyright');
  await d.shot('2-old100-bridge-words');
  // C still turns chords on and off on a words slide
  const chordsShown = () => d.ev(`(() => { const c = ${P}.document.querySelector('#cur_slide c'); return !!c && ${P}.getComputedStyle(c).display !== 'none'; })()`);
  const before = await chordsShown();
  await d.ev(`${P}.toggleChords(), 'ok'`);
  const after = await chordsShown();
  await d.ev(`${P}.toggleChords(), 'ok'`);
  ok(before !== after && (await chordsShown()) === before, 'C turns the chords on and off on a words slide', { before, after });

  // ---------- a four-part verse too tall for one slide: two slides ----------
  await d.ev(`${P}.nextChunk(), 'ok'`); // the next song, Morning Light, verse 1
  await musicDrawn('the hymn verse');
  s = await slide();
  ok(s.id === SATB && s.part === 0 && s.music && s.pages === 1 && s.box.bottom <= 720, 'a four-part verse fits one wide slide', { pages: s.pages, box: s.box });
  await d.shot('3-satb-verse1-wide');
  // on a screen held upright (a tablet) it's too tall even at the smallest size, so it goes over two slides
  await d.send('Emulation.setDeviceMetricsOverride', { width: 700, height: 1000, deviceScaleFactor: 1, mobile: false });
  await d.until(`(() => { const svg = ${P}.document.querySelector('#cur_slide .music-part svg'); return !!svg && Number(svg.getAttribute('width')) < 700; })()`, 'the verse drawn for the upright screen', 20000);
  s = await slide();
  const pages = s.pages;
  ok(s.part === 0 && s.music && pages >= 2 && s.page === 0 && s.title && !s.copyright && s.box.bottom <= 1000, 'upright, a four-part verse goes over more than one slide; the first has the title', { pages, page: s.page, box: s.box });
  const firstTexts = s.texts;
  await d.shot('3-satb-verse1-slide1');
  let stepped = true;
  for (let page = 1; page < pages; page++) {
    await d.ev(`${P}.spaceNext(), 'ok'`);
    await musicDrawn();
    s = await slide();
    stepped = stepped && s.part === 0 && s.page === page && s.music && !s.title && JSON.stringify(s.texts) !== JSON.stringify(firstTexts);
    if (page === 1) await d.shot('3-satb-verse1-slide2');
  }
  ok(stepped, "Space shows the verse's other slides first, the same part", { part: s.part, page: s.page });
  const sungOrder = await d.ev(`JSON.stringify(${P}.current_song.sungOrder)`);
  ok(sungOrder === '[0]', "a part's next slide isn't counted as singing it again (Space's order)", sungOrder);
  await d.ev(`${P}.spaceNext(), 'ok'`);
  await musicDrawn('the refrain');
  s = await slide();
  ok(s.part === 1 && s.page === 0 && s.music && s.label === 'Chorus:', 'then Space goes on to the refrain', { part: s.part, label: s.label });
  await d.ev(`${P}.prevChunk(), 'ok'`);
  await musicDrawn();
  s = await slide();
  ok(s.part === 0 && s.page === pages - 1, '← goes back to the verse, on its last slide', { part: s.part, page: s.page });
  for (let page = pages - 2; page >= 0; page--) await d.ev(`${P}.prevChunk(), 'ok'`);
  s = await slide();
  ok(s.part === 0 && s.page === 0 && s.title, '← again: back through its slides to the first', { part: s.part, page: s.page });
  await d.ev(`${P}.nextChunk(), 'ok'`);
  s = await slide();
  ok(s.part === 0 && s.page === 1, '→ also goes through the slides first', { part: s.part, page: s.page });
  await d.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await d.until(`(() => { const svg = ${P}.document.querySelector('#cur_slide .music-part svg'); return !!svg && Number(svg.getAttribute('width')) > 900; })()`, 'the verse drawn wide again', 20000);
  s = await slide();
  ok(s.part === 0 && s.pages === 1 && s.page === 0, 'wide again: one slide, and the screen shows it', { pages: s.pages, page: s.page });

  // ---------- a refrain with pickup notes ----------
  await d.ev(`${P}.nextSong(), ${P}.gotoChorus(), 'ok'`);
  await musicDrawn('the refrain with a pickup');
  s = await slide();
  ok(s.id === PC && s.part === 1 && s.music && s.texts.includes('Come') && s.texts.includes('day.') && s.texts.includes('A7') && !s.texts.includes('Now'),
    "a refrain with pickup notes shows its own music and words", { texts: s.texts });
  await d.shot('4-pc-refrain-pickup');

  // ---------- Whole song: the page of music, and the left-over part as words ----------
  await d.ev(`${P}.firstSong(), ${P}.pickView('whole'), 'ok'`);
  await d.until(`!!${P}.document.querySelector('#cur_slide .music-whole svg')`, 'the whole song as music', 20000);
  s = await slide();
  ok(s.whole && s.words.length === 1 && /Amen/.test(s.words[0]) && s.texts.includes('1. All') && s.texts.includes('4. For'),
    'Whole song: the stacked page of music, then the bridge as words', { words: s.words, texts: s.texts.slice(0, 8) });
  await d.shot('5-old100-whole');
  // Grid stays words
  await d.ev(`${P}.pickView('grid'), 'ok'`);
  await sleep(600);
  s = await slide();
  ok(!s.music && !s.whole && s.svgs === 0, 'Grid stays words');
  await d.ev(`${P}.pickView('part'), 'ok'`);
  await musicDrawn('back to one part');

  // ---------- white words on a black screen ----------
  await d.ev(`${P}.blackScreen(), ${P}.whiteScreen(), 'ok'`);
  await sleep(300);
  s = await slide();
  ok(s.music && s.fill === 'currentColor' && s.color === 'rgb(255, 255, 255)', 'white words on black: the music is drawn in the words\' color', { fill: s.fill, color: s.color });
  await d.shot('6-old100-black');
  await d.ev(`${P}.blackScreen(), ${P}.whiteScreen(), 'ok'`);

  // ---------- a smaller window ----------
  await d.send('Emulation.setDeviceMetricsOverride', { width: 640, height: 400, deviceScaleFactor: 1, mobile: false });
  await d.until(`(() => { const svg = ${P}.document.querySelector('#cur_slide .music-part svg'); return !!svg && Number(svg.getAttribute('width')) < 640; })()`, 'the music drawn again for the small window', 20000);
  s = await slide();
  ok(s.music && s.box && s.box.w <= 640 && s.box.bottom <= 400, 'a smaller window draws the music again to fit', s.box);
  await d.shot('7-old100-small');
  await d.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await d.until(`(() => { const svg = ${P}.document.querySelector('#cur_slide .music-part svg'); return !!svg && Number(svg.getAttribute('width')) > 900; })()`, 'the music at full size again', 20000);

  // ---------- a mirror ----------
  await d.ev(`${P}.openWindow(), 'ok'`);
  const mt = await pageTarget(p => p.url === 'about:blank' && p.id !== undefined);
  mirror = await tab(mt);
  await mirror.until(`!!document.querySelector('#cur_slide .music-part svg')`, 'the mirror to show the music', 20000);
  ok(true, 'a mirror shows the music');
  await mirror.shot('8-mirror-music');
  await mirror.ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'm' })), 'ok'`);
  await mirror.until(`!document.querySelector('#cur_slide .music-part') && document.querySelectorAll('#cur_slide chunk line').length > 0`, 'the mirror to show words', 10000);
  ok((await slide()).music, 'm in the mirror turns its music off; the main screen keeps it');
  await mirror.ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'm' })), 'ok'`);
  await mirror.until(`!!document.querySelector('#cur_slide .music-part svg')`, 'the mirror to show music again', 10000);
  ok(true, 'and m again turns it back on');
  // music off on the main screen: the mirrors too
  await press('m');
  await mirror.until(`!document.querySelector('#cur_slide .music-part')`, 'the mirror to follow the main screen', 10000);
  ok(!(await slide()).music, 'm on the main screen turns music off there and in the mirror');
  // music in the mirror only: Space never looks stuck on the main screen. Upright, the hymn verse needs two slides
  // of music; the mirror gets it on one, and one Space moves both screens on.
  await mirror.ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'm' })), 'ok'`);
  await d.send('Page.bringToFront');
  await d.send('Emulation.setDeviceMetricsOverride', { width: 700, height: 1000, deviceScaleFactor: 1, mobile: false });
  await d.until(`${P}.innerWidth <= 700 && ${P}.innerHeight > 900`, 'the main screen upright', 10000);
  await d.ev(`${P}.nextSong(), 'ok'`);
  await d.until(`${P}.current_song.id === ${JSON.stringify(SATB)} && ${P}.eval('musicAt.song === current_song && musicAt.count > 0 && !!part_music_html')`, 'the hymn verse drawn for the mirror', 20000);
  await mirror.until(`/Come,|morn/.test([...document.querySelectorAll('#cur_slide .music-part svg text')].map(t => t.textContent).join(' '))`, 'the mirror to show the hymn verse as music', 20000);
  s = await slide();
  const mirrorOnly = { id: s.id, part: s.part, music: s.music, pages: s.pages,
    mirrorFits: await mirror.ev(`(() => { const svg = document.querySelector('#cur_slide .music-part svg'); return Number(svg.getAttribute('height')) <= 1000; })()`) };
  await d.ev(`${P}.spaceNext(), 'ok'`);
  await sleep(300);
  s = await slide();
  ok(mirrorOnly.id === SATB && mirrorOnly.part === 0 && !mirrorOnly.music && mirrorOnly.pages === 1 && mirrorOnly.mirrorFits,
    'music in the mirror only: a part too tall for one slide is drawn smaller for the mirror, on one slide', mirrorOnly);
  ok(s.part === 1, 'and one Space moves the main screen on to the next part', { part: s.part });
  await mirror.ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'm' })), 'ok'`);
  await d.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await d.ev(`${P}.prevSong(), 'ok'`);
  ok(mirror.errors.length === 0, 'no page errors (mirror)', mirror.errors);

  // ---------- a song without music, with music on ----------
  await press('m');
  await d.ev(`${P}.lastSong(), 'ok'`);
  await sleep(500);
  s = await slide();
  ok(s.id === PLAIN && !s.music && s.words.length === 2, 'a song with no music shows its words with music on', s);

  ok(d.errors.length === 0, 'no page errors (presenter)', d.errors);
} catch (err) {
  failed++;
  console.log('  FAIL', err.message);
} finally {
  for (const id of [OLD100, SATB, PC, PLAIN, BOOK]) {
    const doc = await req('alice', 'GET', '/church_a/' + id);
    if (doc.status === 200) await req('alice', 'DELETE', `/church_a/${id}?rev=${doc.json._rev}`);
  }
  browser.kill();
  if (server) server.close();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* the browser may still hold it */ }
}
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
