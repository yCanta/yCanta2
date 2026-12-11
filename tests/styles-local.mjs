// Presentation styles (#169, and the rest of #103), against the LOCAL test server only. alice (a church admin)
// presents a CCLI song and checks: the Plain look (gray labels and chords, song info sized with the words), this
// device's changes, the words' color following a black or light screen, Calm's layout, hidden labels, the blanks
// (t, B, W), the Menu's Style section, a church font, saving a style for the church and making it the church's, and
// custom CSS. Any
// page error fails the test. It removes the styles it saved.
//
// Needs: the local CouchDB set up by database/seed-local-church.mjs, and Chrome, Brave or Edge (or set BROWSER).
// usage: node tests/styles-local.mjs        (SHOW=1 to watch it; SHOTS=<folder> for screenshots)
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = 'http://localhost:8765';
const COUCH = 'http://127.0.0.1:5984';
const CDP_PORT = 9335;
// A small font file for the church font check: one the computer already has (FONT_FILE to use another)
const FONT_FILE = [process.env.FONT_FILE, 'C:/Windows/Fonts/impact.ttf', '/System/Library/Fonts/Supplemental/Impact.ttf',
  '/Library/Fonts/Impact.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'].find(path => path && existsSync(path));
if (!FONT_FILE) { console.error('No small font file found for the church font check: set FONT_FILE to a .ttf under 450 KB.'); process.exit(1); }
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
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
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
  await new Promise(r => server.listen(8765, '127.0.0.1', r));
}

// ---------- browser ----------
const browserPath = [process.env.BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => p && existsSync(p));
if (!browserPath) { console.error('No Chrome, Brave or Edge found; set BROWSER'); process.exit(2); }
const profile = mkdtempSync(join(tmpdir(), 'ycanta-styles-test-'));
const browser = spawn(browserPath, [`--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--no-default-browser-check', '--window-size=1280,800', ...(process.env.SHOW ? [] : ['--headless=new']), 'about:blank'], { stdio: 'ignore' });

async function tab(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map(), errors = [];
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    else if (m.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true });
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pending.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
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
  const VK = { B: 66, W: 87 };
  const key = async k => { // a capital letter, with Shift
    const base = { key: k, code: 'Key' + k.toUpperCase(), windowsVirtualKeyCode: VK[k], modifiers: 8 };
    await send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, text: k });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    await sleep(150);
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*ycanta.canaanf.org*', '*login.ycanta.com*', '*demo.ycanta.com*', '*youtube.com*', '*ytimg.com*'] });
  const shot = async name => { if (!process.env.SHOTS) return;
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(process.env.SHOTS, name + '.png'), Buffer.from(r.data, 'base64')); };
  return { ws, send, ev, until, key, errors, shot };
}
async function firstPage() {
  for (let tries = 0; tries < 50; tries++) {
    try {
      const page = (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json()).find(p => p.type === 'page');
      if (page) return page;
    } catch { /* not up yet */ }
    await sleep(200);
  }
  throw new Error('The browser did not start');
}

// A CCLI song with chords, an author, a key and a copyright, and a song with no CCLI number; a book of both
const stamp = Date.now(), tag = stamp.toString(36);
const SONG = 's-styletest-' + tag, PLAIN = 's-styletest-free-' + tag, BOOK = 'sb-styletest-' + tag;
const song = (id, title, cclis, copyright) => ({ title, addedBy: 'u-alice', editedBy: 'u-alice', added: stamp, edited: stamp,
  authors: ['Test Author'], scripture_ref: [''], introduction: '', key: 'G', categories: [], cclis, yt: '', chords: 'chords', copyright,
  content: [[{ type: 'verse' }, ['<c>G</c>Amazing <c>C</c>words of the <c>G</c>first verse', 'and a <c>D</c>second line here']],
    [{ type: 'chorus' }, ['<c>C</c>This is the <c>G</c>chorus', 'it <c>D</c>sings again']]] });
await req('alice', 'PUT', '/church_a/' + SONG, song(SONG, 'Style Test Song', '1234567', 'Copyright 2020 Test Music'));
await req('alice', 'PUT', '/church_a/' + PLAIN, song(PLAIN, 'Free Test Song', '', 'Public domain'));
// a long song, for Whole song on a phone: too long to fit, so it scrolls
const LONG = 's-styletest-long-' + tag;
await req('alice', 'PUT', '/church_a/' + LONG, { ...song(LONG, 'Long Test Song', '', ''), content: Array.from({ length: 12 }, (_, i) =>
  [{ type: i % 2 ? 'chorus' : 'verse' }, [`Line one of part ${i + 1} goes on a while here`, `line two of part ${i + 1}`, `and line three of part ${i + 1}`]]) });
await req('alice', 'PUT', '/church_a/' + BOOK, { title: 'Style Test Book', addedBy: 'u-alice', editedBy: 'u-alice', added: stamp, edited: stamp,
  showStatus: false, showComments: true, songrefs: [{ id: SONG, status: 'n', key: 'G' }, { id: PLAIN, status: 'n', key: 'G' }, { id: LONG, status: 'n', key: 'G' }] });
const settingsBefore = (await req('alice', 'GET', '/church_a/settings')).json;
try {
  const d = await tab(await firstPage());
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
  await d.until(`!!window.db && window.db.get(${JSON.stringify(BOOK)}).then(() => true, () => false)`, 'the test book on the device', 20000);
  await d.until(`!!(window.church && window.church.admin)`, 'alice is a church admin here', 20000);
  const present = async () => {
    await d.ev(`location.hash = ${JSON.stringify('#' + BOOK)}; 'ok'`);
    await d.until(`window.songbook && window.songbook._id === ${JSON.stringify(BOOK)}`, 'the songbook', 20000);
    await d.ev(`location.hash = ${JSON.stringify('#' + BOOK + '?present')}; 'ok'`);
    await d.until(`!!document.getElementById('presentation') && !!document.getElementById('presentation').contentWindow.presentationReady`, 'the presentation', 20000);
    await d.ev(`document.getElementById('presentation').contentWindow.presentationReady.then(() => 'ok')`);
  };
  await present();
  const P = `document.getElementById('presentation').contentWindow`;
  const D = `${P}.document`;
  // the "Presenting" start screen keeps its own look, whatever the style
  const start = () => d.ev(`(() => { const h = ${D}.querySelector('#cur_slide h1'), c = ${D}.querySelector('#cur_slide .content');
    return h ? { font: ${P}.getComputedStyle(h).fontFamily, size: ${P}.getComputedStyle(h).fontSize, top: c.style.marginTop || '0' } : null; })()`);
  const startPlain = await start();
  await d.ev(`${P}.pickStyle('calm'), ${P}.setTweak('wordFont', 'sans'), ${P}.scaleText(), 'ok'`);
  await sleep(300);
  const startCalm = await start();
  ok(startPlain && JSON.stringify(startCalm) === JSON.stringify(startPlain), 'the Presenting start screen looks the same in any style', { startPlain, startCalm });
  await d.ev(`${P}.backToChurchStyle(), ${P}.toggleChords(), ${P}.nextChunk(), 'ok'`); // chords on, the first part
  await sleep(400);
  ok(await d.ev(`${P}.current_song.id === ${JSON.stringify(SONG)} && !!${D}.querySelector('#cur_slide c')`), 'alice presents the CCLI song, chords on');

  // ---------- Plain (#103) ----------
  const look = () => d.ev(`(() => { const q = s => ${D}.querySelector('#cur_slide ' + s), cs = (el, p) => el ? ${P}.getComputedStyle(el, p || null) : {};
    const content = q('.content'), line = q('line'), chord = q('c'), chunk = q('chunk[type=chorus]') || q('chunk'), author = q('author');
    return { body: ${D}.body.className, words: cs(line).color, screen: cs(${D}.body).backgroundColor, chord: cs(chord).color,
      label: cs(chunk, '::before').color, labelShown: cs(chunk, '::before').display, verseLabel: q('span[data-verse]') ? cs(q('span[data-verse]')).color : '',
      chordPx: parseFloat(cs(chord).fontSize), linePx: parseFloat(cs(line).fontSize), authorPx: author ? parseFloat(cs(author).fontSize) : 0,
      contentPx: parseFloat(cs(content).fontSize) }; })()`);
  // search opens, is measured, and closes again (colors included)
  const searchNow = () => d.ev(`(() => { ${P}.beginSearch();
    const b = ${D}.getElementById('searchbox'), s = ${D}.getElementById('statusbar'), i = b.querySelector('input');
    const out = { shown: ${P}.getComputedStyle(b).display, height: Math.round(s.getBoundingClientRect().height),
      bg: ${P}.getComputedStyle(s).backgroundColor, fg: ${P}.getComputedStyle(i).color };
    ${P}.endSearch(); return out; })()`);
  let L = await look();
  ok(!/calm-words|labels-corner|labels-none|words-center|words-middle|info-corner/.test(L.body), 'Plain: the words fill the screen, labels above', L.body);
  ok(L.chord !== L.words && L.chord !== L.screen, 'chords are a gray, apart from the words (#103)', L);
  ok(L.verseLabel !== L.words && L.verseLabel !== L.screen, 'the verse label is a gray too (#103)', L);
  ok(Math.abs(L.authorPx - Math.max(16, L.contentPx * .3)) < 1.5, 'the author is a share of the words\' size (#103)', L);
  await d.shot('1-plain');
  await d.ev(`${P}.setTweak('screenColor', '#000000'), 'ok'`); // a black screen: usual words turn white
  await sleep(600); // (the slide's colors ease over a quarter second)
  L = await look();
  ok(L.words === 'rgb(255, 255, 255)' && L.screen === 'rgb(0, 0, 0)' && /\bdark\b/.test(L.body), 'black screen: usual words turn white', L);
  ok(/\blight-words\b/.test(L.body), 'light words get a dark veil', L);
  ok(L.chord !== L.words && L.chord !== L.screen, 'on a dark screen, the chords are a gray on black', L);
  await d.shot('2-plain-dark');
  await d.ev(`${P}.setTweak('screenColor', '#ff00ff'), 'ok'`);
  await sleep(600);
  L = await look();
  ok(L.words === 'rgb(0, 0, 0)' && !/\bdark\b/.test(L.body) && !/\blight-words\b/.test(L.body), 'light magenta screen: usual words turn black', L);
  await d.ev(`${P}.setTweak('screenColor', ''), 'ok'`);

  // ---------- this device's changes ----------
  await d.ev(`${P}.setTweak('chordSize', 80), 'ok'`);
  L = await look();
  ok(Math.abs(L.chordPx / L.linePx - .8) < .02, 'chord size 80%: chords are 80% of the words', L);
  ok(await d.ev(`JSON.parse(${P}.localStorage.getItem(${P}.stylePrefsKey())).tweaks.chordSize === 80`), 'the change is kept on this device');
  await d.ev(`${P}.setTweak('chordColor', '#ff0000'), 'ok'`);
  ok((await look()).chord === 'rgb(255, 0, 0)', 'a chord color of its own');
  await d.ev(`${P}.setTweak('chordColor', ''), ${P}.pickStyle('calm'), ${P}.setTweak('screenColor', '#000000'), ${P}.setTweak('chordSize', 80), 'ok'`);
  await sleep(300);
  L = await look();
  ok(['calm-words', 'words-center', 'words-middle', 'labels-corner', 'title-corner', 'info-corner'].every(c => new RegExp('\\b' + c + '\\b').test(L.body)),
    'Calm: a set size, centered both ways, the small text in the corners', L.body);
  ok(L.chord === 'rgb(253, 230, 138)', 'at a set size, chords are gold (light gold on white words)', L.chord);
  const middle = await d.ev(`(() => { const s = ${D}.getElementById('cur_slide'), c = s.querySelector('.content'), r = c.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(${P}.innerHeight - r.bottom) }; })()`);
  ok(middle.top > 60 && Math.abs(middle.top - middle.bottom) < 80, 'Up and down, Middle: the words sit in the middle', middle);
  const title = await d.ev(`(() => { const t = ${D}.querySelector('#cur_slide .content > stitle'), r = t.getBoundingClientRect(), w = ${D}.querySelector('#cur_slide line').getBoundingClientRect();
    return { cls: /title-corner/.test(${D}.body.className), top: Math.round(r.top), left: Math.round(r.left), aboveWords: r.bottom < w.top - 40, weight: ${P}.getComputedStyle(t).fontWeight }; })()`);
  ok(title.cls && title.top < 40 && title.left < 40 && title.aboveWords && title.weight === '400', 'centered, the title is small in the top left corner', title);
  const darkSearch = await searchNow();
  ok(darkSearch.bg === 'rgb(0, 0, 0)' && darkSearch.fg === 'rgb(238, 238, 238)', 'search follows a dark screen too', darkSearch);
  await d.shot('3-calm');
  await d.ev(`${P}.backToChurchStyle(), ${P}.setTweak('chordSize', 80), ${P}.setTweak('labelPlace', 'none'), 'ok'`);
  await sleep(200);
  L = await look();
  ok(/labels-none/.test(L.body) && L.labelShown === 'none', 'labels hidden', L);
  await d.ev(`${P}.setTweak('labelPlace', 'above'), 'ok'`);

  // ---------- the blanks: t words off, B and W covers, one at a time ----------
  const blankNow = () => d.ev(`({ body: ${D}.body.className, bg: ${P}.getComputedStyle(${D}.body).backgroundColor,
    slides: ${P}.getComputedStyle(${D}.getElementById('slides')).visibility,
    bar: ${P}.getComputedStyle(${D}.getElementById('progress')).display,
    status: Math.round(${D}.getElementById('statusbar').getBoundingClientRect().height) })`);
  await d.ev(`${P}.focus(), 'ok'`);
  await d.key('B');
  let blank = await blankNow();
  ok(/blanked/.test(blank.body) && blank.bg === 'rgb(0, 0, 0)' && blank.slides === 'hidden', 'B covers the screen black', blank);
  ok(blank.bar === 'none' && blank.status === 0, 'and the bar along the bottom goes too (no white strip)', blank);
  let search = await searchNow();
  ok(search.shown === 'block' && search.height > 0, 'search still opens over a black cover (B)', search);
  ok(search.bg === 'rgb(0, 0, 0)' && search.fg === 'rgb(238, 238, 238)', 'and takes the cover color, with light text', search);
  await d.shot('4-blank-B');
  await d.key('t');
  blank = await blankNow();
  ok(!/blanked/.test(blank.body) && /words-off/.test(blank.body) && blank.slides === 'hidden', 'from B, t changes to words off: one blank at a time', blank);
  search = await searchNow();
  ok(search.shown === 'block' && search.height > 0, 'search still opens with the words off (t)', search);
  ok(search.bg === 'rgb(255, 255, 255)' && search.fg === 'rgb(17, 17, 17)', 'a light screen keeps search light', search);
  await d.key('t');
  blank = await blankNow();
  ok(!/blanked|words-off/.test(blank.body) && blank.slides === 'visible', 't again brings the words back', blank);
  await d.key('W');
  blank = await blankNow();
  ok(/blanked/.test(blank.body) && blank.bg === 'rgb(255, 255, 255)', 'W covers the screen white', blank);
  search = await searchNow();
  ok(search.shown === 'block' && search.height > 0, 'search still opens over a white cover (W)', search);
  ok(search.bg === 'rgb(255, 255, 255)' && search.fg === 'rgb(17, 17, 17)', 'and a white cover gets dark text', search);
  await d.ev(`${P}.setTweak('blankW', '#123456'), 'ok'`);
  ok((await d.ev(`${P}.getComputedStyle(${D}.body).backgroundColor`)) === 'rgb(18, 52, 86)', "W uses the style's color for it");
  const customSearch = await searchNow();
  ok(customSearch.bg === 'rgb(18, 52, 86)' && customSearch.fg === 'rgb(238, 238, 238)', "search follows a custom cover color", customSearch);
  await d.key('W');
  await d.key('f');
  blank = await blankNow();
  ok(/words-off/.test(blank.body) && !/blanked/.test(blank.body), 'f takes the words off, like t');
  await d.key('f');
  ok(!/blanked|words-off/.test((await blankNow()).body), 'and f again brings them back');

  // ---------- a mirror: the main window's style, its screen and words, and the blanks ----------
  await d.ev(`${P}.pickStyle('calm'), ${P}.setTweak('screenColor', '#000000'), ${P}.openWindow(), 'ok'`);
  await sleep(1200);
  const M = `${P}.eval('secondary_windows')[0]`;
  const mirror = await d.ev(`(() => { const w = ${M}; return w ? { calm: w.document.body.classList.contains('calm-words'),
    screen: w.getComputedStyle(w.document.body).backgroundColor, words: w.getComputedStyle(w.document.querySelector('#cur_slide line')).color } : null; })()`);
  ok(mirror && mirror.calm && mirror.screen === 'rgb(0, 0, 0)' && mirror.words === 'rgb(255, 255, 255)',
    "a mirror shows the main window's style, its black screen and white words too", mirror);
  await d.key('t');
  ok(await d.ev(`${M}.document.body.classList.contains('words-off')`), 't takes the words off the mirror too');
  await d.key('t');
  await d.key('B');
  ok(await d.ev(`${M}.document.body.classList.contains('blanked')`), 'B covers the mirror too');
  await d.key('B');
  ok(!(await d.ev(`${M}.document.body.classList.contains('blanked') || ${M}.document.body.classList.contains('words-off')`)), 'and B again brings it back');
  const mirrorRow = await d.ev(`(${P}.toggleHelp(), ${D}.getElementById('mirrorList').textContent)`);
  ok(/Chords/.test(mirrorRow) && !/White text|Black background/.test(mirrorRow), "a mirror's own switches: chords and the arrow, not light or dark", mirrorRow);
  await d.ev(`${P}.hideHelp(), ${M}.close(), ${P}.backToChurchStyle(), ${P}.setTweak('chordSize', 80), ${P}.setTweak('blankW', '#123456'), 'ok'`);

  // ---------- a church picture ----------
  const pic = await d.ev(`(async () => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 36; c.getContext('2d').fillRect(0, 0, 64, 36);
    const file = new File([await new Promise(r => c.toBlob(r, 'image/png'))], 'Test Sky ${tag}.png', { type: 'image/png' });
    await ${P}.pickPicture('back', { files: [file], value: '', closest: () => null });
    const id = ${P}.eval('styleNow').values.backPicture;
    return { id, background: ${P}.eval('screenBg'), shown: ${D}.body.classList.contains('has-backdrop'),
      dark: ${P}.eval('pictureDark.back'), bodyDark: ${D}.body.classList.contains('dark'),
      words: ${P}.getComputedStyle(${D}.querySelector('#cur_slide line')).color,
      doc: await db.get(id).then(d => d.type + ':' + d.name, () => '') };
  })()`);
  ok(/^bg-/.test(pic.id) && pic.doc === 'background:Test Sky ' + tag && pic.background === 'picture' && pic.shown,
    "a church admin's picture goes in the church's pictures and shows", pic);
  // the slide eases its colors over a quarter second, so wait for the words to finish turning
  await d.until(`${P}.getComputedStyle(${D}.querySelector('#cur_slide line')).color === 'rgb(255, 255, 255)'`, 'the words white', 2000).catch(() => {});
  pic.words = await d.ev(`${P}.getComputedStyle(${D}.querySelector('#cur_slide line')).color`);
  ok(pic.dark === true && pic.bodyDark && pic.words === 'rgb(255, 255, 255)', 'a dark picture turns Usual words white', pic);
  const picSearch = await searchNow();
  ok(picSearch.bg === 'rgb(17, 17, 17)' && picSearch.fg === 'rgb(238, 238, 238)', 'search follows a dark picture', picSearch);
  ok(await d.ev(`${D}.body.classList.contains('calm-words') && ${D}.body.classList.contains('words-middle')`),
    "a background on Plain moves the words to Calm's layout, so it shows");
  await d.ev(`${P}.focus(), 'ok'`);
  await d.key('t');
  await sleep(1200);
  const veil = await d.ev(`${P}.getComputedStyle(${D}.getElementById('bdVeil')).opacity`);
  ok(Number(veil) < .2, 't takes the words and their veil off, leaving the picture', veil);
  await d.key('t');
  await d.ev(`${P}.setBackground(''), ${P}.setTweak('backPicture', ''), 'ok'`);
  ok(await d.ev(`!${D}.body.classList.contains('calm-words') && !('size' in ${P}.eval('stylePrefs').tweaks)`), 'None puts the words back');

  // ---------- a church font ----------
  const fontFile = readFileSync(FONT_FILE).toString('base64');
  const font = await d.ev(`(async () => {
    const bytes = Uint8Array.from(atob(${JSON.stringify(fontFile)}), ch => ch.charCodeAt(0));
    await ${P}.pickFont({ files: [new File([bytes], 'Test Font ${tag}.ttf', { type: 'font/ttf' })], value: '' });
    const id = ${P}.eval('styleNow').values.wordFont;
    await new Promise(r => setTimeout(r, 500));
    return { id, family: ${P}.getComputedStyle(${D}.querySelector('#cur_slide line')).fontFamily, loaded: [...${D}.fonts].some(f => f.family.replace(/"/g, '') === id && f.status === 'loaded'),
      doc: await db.get(id).then(d => d.type + ':' + d.name + ':' + !!d._attachments.file, () => '') };
  })()`);
  ok(/^font-/.test(font.id) && font.doc === 'font:Test Font ' + tag + ':true', "a church admin's font goes in the church's fonts", font);
  ok(font.loaded && font.family.includes(font.id), 'and the words show in it', font);
  ok((await d.ev(`${P}.sharedFonts && Object.keys(${P}.sharedFonts()).length`)) === 0, "a device's own font change isn't sent to phones (only a saved style's is)");
  const fontSaved = await d.ev(`${P}.withSavedStyle(${P}.presentationSource).includes('data-font="' + ${JSON.stringify(font.id)} + '"')`);
  ok(fontSaved, 'a downloaded presentation keeps the font inside it');
  await d.ev(`${P}.setTweak('wordFont', ''), 'ok'`);

  // ---------- the Menu ----------
  await d.ev(`${P}.toggleHelp(), 'ok'`);
  await sleep(400);
  const order = await d.ev(`[...${D}.querySelectorAll('#help .help-tabs label')].map(l => l.textContent).join('|')`);
  ok(order === 'This screen|Style|Sharing|Keys', 'the Menu\'s tabs: This screen, Style, Sharing, Keys', order);
  const tabs = await d.ev(`(() => { const help = ${D}.getElementById('help'), shown = () => [...help.querySelectorAll('.help-tab')].filter(t => !t.hidden).map(t => t.dataset.tab).join();
    const first = { shown: shown(), docked: help.classList.contains('docked') };
    ${P}.showHelpTab('style');
    const style = { shown: shown(), docked: help.classList.contains('docked'), blur: ${P}.getComputedStyle(help).backdropFilter };
    ${P}.minimizeHelp(true);
    const min = { bar: Math.round(help.firstElementChild.getBoundingClientRect().height), atBottom: Math.round(${P}.innerHeight - help.getBoundingClientRect().bottom) };
    help.firstElementChild.click();
    const back = !help.classList.contains('minimized');
    return { first, style, min, back }; })()`);
  ok(tabs.first.shown === 'screen' && !tabs.first.docked, 'the Menu opens on This screen', tabs);
  ok(tabs.style.shown === 'style' && tabs.style.docked && tabs.style.blur === 'none', 'the Style tab docks to the side, the screen unblurred', tabs);
  ok(tabs.min.bar < 80 && tabs.min.atBottom === 0 && tabs.back, 'Minimize: a bar along the bottom, a tap opens it again', tabs);
  // → on a focused tab moves to the next tab, and the slide stays where it is
  const slideText = () => d.ev(`${D}.getElementById('cur_slide').textContent`);
  await d.ev(`${P}.showHelpTab('screen'), ${D}.querySelector('#help input[name="helpTab"][value="screen"]').focus(), 'ok'`);
  const slideBefore = await slideText();
  const arrow = { key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 };
  await d.send('Input.dispatchKeyEvent', { type: 'keyDown', ...arrow });
  await d.send('Input.dispatchKeyEvent', { type: 'keyUp', ...arrow });
  await sleep(300);
  const arrowed = { tab: await d.ev(`${D}.getElementById('help').dataset.tab`), same: (await slideText()) === slideBefore };
  ok(arrowed.tab === 'style' && arrowed.same, 'an arrow key on the Menu\'s tabs changes the tab, not the slide', arrowed);
  await d.ev(`${P}.showHelpTab('screen'), 'ok'`);
  const bgPlace = await d.ev(`({ inStyle: !!${D}.querySelector('#styleSection .bg-row') && !!${D}.querySelector('#styleSection #helpBackgrounds'),
    dark: !!${D}.querySelector('#help section:first-of-type #darkScreen'), oldSwitches: !!${D}.getElementById('fgText') || !!${D}.getElementById('bgColor') })`);
  ok(bgPlace.inStyle && !bgPlace.dark && !bgPlace.oldSwitches, 'the background is under Style; no Dark screen switch, nor White text or Black background', bgPlace);
  // both colors picked and hard to tell apart: the Style editor says so
  await d.ev(`${P}.setTweak('wordColor', '#ffffff', false), ${P}.setTweak('screenColor', '#ffffff', false), 'ok'`);
  const warn = await d.ev(`(() => { const p = ${D}.getElementById('contrastWarn'); return p ? { hidden: p.hidden, text: p.textContent } : null; })()`);
  ok(warn && !warn.hidden && /hard to read/.test(warn.text), 'white words on a white screen are called hard to read', warn);
  await d.ev(`${P}.setTweak('wordColor', '', false), ${P}.setTweak('screenColor', '', false), 'ok'`);
  const menu = await d.ev(`(() => { const box = ${D}.getElementById('styleSection'); return { text: box.textContent,
    rows: box.querySelectorAll('#styleControls .style-row').length, changed: box.querySelectorAll('.style-row-changed').length,
    picks: [...box.querySelectorAll('#stylePick option')].map(o => o.textContent) }; })()`);
  ok(/Changed on this device/.test(menu.text) && /Back to the church style/.test(menu.text), 'the Menu says what this device changed, with a way back', menu.text.slice(0, 200));
  ok(menu.rows > 12 && menu.changed >= 2, 'the settings are there, the changed ones marked', menu);
  ok(!/Automatic|Dark screen/.test(menu.text) && /Matches the words/.test(menu.text) && /Browser default/.test(menu.text) && /Add a font/.test(menu.text)
    && /Up and down/.test(menu.text) && /Across/.test(menu.text), 'plain names: Matches the words, Browser default, Size, Across, Up and down', menu.text.slice(0, 300));
  ok(menu.picks.some(p => /^Plain/.test(p)) && menu.picks.some(p => /^Calm/.test(p)), 'the built-in styles can be picked', menu.picks);
  ok(!/Save for the church/.test(menu.text) && /Save as a new style/.test(menu.text) && /Custom CSS/.test(menu.text),
    'a church admin, on a built-in style, can save it as a new style, and has custom CSS', menu.text.slice(0, 300));
  await d.ev(`${P}.showHelpTab('style'), ${D}.getElementById('styleLook').open = true, 'ok'`);
  // Change the look: each group its own fold, shut until opened, and marked when this device changed it
  const folds = await d.ev(`(() => { const groups = [...${D}.querySelectorAll('#styleControls details.style-group')];
    return { names: groups.map(g => g.dataset.group), open: groups.filter(g => g.open).length,
      changed: groups.filter(g => g.querySelector('.style-group-changed')).map(g => g.dataset.group),
      save: [...${D}.querySelectorAll('#styleStatus .btn')].map(b => b.textContent) }; })()`);
  ok(folds.names.join() === 'Words,Part labels,Chords,Song info,Second language,Blank screens' && folds.open === 0,
    'Change the look: each group folds on its own, all shut at first', folds);
  ok(folds.changed.length >= 1 && folds.changed.every(g => folds.names.includes(g)), 'a group this device changed says so', folds.changed);
  ok(folds.save[0] === 'Save as a new style' && /^Back to/.test(folds.save[1]), "church admins: the save sits on the Changed on this device line too", folds.save);
  await d.ev(`(() => { const g = ${D}.querySelector('#styleControls details.style-group[data-group="Chords"]'); g.open = true; })(), 'ok'`);
  await sleep(100); // the toggle event comes a moment later
  await d.ev(`${P}.renderStyleControls(), 'ok'`);
  ok(await d.ev(`${D}.querySelector('#styleControls details.style-group[data-group="Chords"]').open`), 'an open group stays open when the list redraws');
  await sleep(200);
  await d.shot('5-menu-style');
  if (process.env.SHOTS) { // the rest of the Style section, a screen at a time, and Backgrounds
    for (let i = 1; i <= 4; i++) {
      await d.ev(`(() => { const el = ${D}.querySelector('#help > div'); el.scrollTop += el.clientHeight * .8; })(), 'ok'`);
      await sleep(150);
      await d.shot('5-menu-style-' + i);
    }
    await d.ev(`(() => { const b = ${D}.getElementById('helpBackgrounds'); b.open = true; b.scrollIntoView(); })(), 'ok'`);
    await sleep(200);
    await d.shot('5-menu-backgrounds');
  }

  // ---------- saving for the church ----------
  // the presentation's own question card (presAsk): type a name when it asks for one, then press its button or Cancel
  const ask = async ({ name, cancel = false, shot } = {}) => {
    await d.until(`!!${D}.getElementById('askBox')`, 'the question card');
    const card = await d.ev(`(() => { const b = ${D}.getElementById('askBox'), go = b.querySelector('[type="submit"]');
      return { title: b.querySelector('h4').textContent, text: b.querySelector('.ask-text').textContent, button: go.textContent, danger: go.classList.contains('danger') }; })()`);
    if (shot) await d.shot(shot);
    // keys are for the card while it's open: B doesn't blank the screen behind it
    const blanked = await d.ev(`(() => { ${D}.dispatchEvent(new KeyboardEvent('keydown', { key: 'B', bubbles: true })); return ${P}.eval('blankNow'); })()`);
    ok(!blanked, 'keys go to the question card, not the slides behind it', blanked);
    await d.ev(`(() => { const f = ${D}.querySelector('#askBox form'); f.dataset.answered = 1; ${name ? `f.elements.answer.value = ${JSON.stringify(name)};` : ''}
      ${cancel ? `f.querySelector('[data-cancel]').click();` : 'f.requestSubmit();'} })(), 'ok'`);
    // closed, or a new card in its place (a Replace question right after the name)
    await d.until(`!${D}.querySelector('#askBox form[data-answered]')`, 'the card to close');
    return card;
  };
  await d.ev(`${P}.setTweak('wordFont', ${JSON.stringify(font.id)}), ${P}.saving = ${P}.saveStyleForChurch(true), 'ok'`);
  const naming = await ask({ name: 'Test Style ' + tag, shot: '6-ask-name' });
  ok(naming.title === 'Save as a new style' && naming.button === 'Save' && !naming.danger, 'Save as a new style asks for a name in its own card', naming);
  await d.ev(`${P}.saving.then(() => 'ok')`);
  const problem = await d.ev(`${D}.getElementById('styleProblem') && ${D}.getElementById('styleProblem').textContent`);
  if (problem) console.log('  (the save said:', problem + ')');
  // the device saves it, then it syncs to the server
  let saved = null;
  for (let tries = 0; tries < 60 && !saved; tries++) {
    saved = (await req('alice', 'GET', `/church_a/_all_docs?include_docs=true&startkey="style-"&endkey="style-\uffff"`)).json.rows
      .map(row => row.doc).find(doc => doc.name === 'Test Style ' + tag);
    if (!saved) await sleep(250);
  }
  ok(saved && saved.type === 'style' && saved.basedOn === 'plain' && saved.values.chordSize === 80 && saved.values.blankW === '#123456',
    "Save as a new style keeps this device's changes in a church style", saved);
  ok(saved && !('size' in saved.values) && saved.v === 2, 'it keeps only what differs from Plain, at version 2', saved && saved.values);
  ok(saved && saved.values.wordFont === font.id, "it keeps the church's font", saved && saved.values);
  const sent = await d.ev(`Object.keys(${P}.sharedFonts())`);
  ok(sent.length === 1 && sent[0] === font.id, "phones following get a saved style's font", sent);
  ok(await d.ev(`Object.keys(${P}.eval('stylePrefs').tweaks).length === 0 && ${P}.eval('stylePrefs').pick === ${JSON.stringify(saved && saved._id)}`), 'this device now uses it, with no changes of its own');
  // the same name again (any capitals): it asks before replacing, like export Formats
  const sameName = `db.allDocs({ startkey: 'style-', endkey: 'style-￿', include_docs: true }).then(r => r.rows.map(x => x.doc)
    .filter(doc => doc.type === 'style' && doc.name.toLowerCase() === ${JSON.stringify(('Test Style ' + tag).toLowerCase())}).map(doc => doc._id))`;
  await d.ev(`${P}.saving = ${P}.saveStyleForChurch(true), 'ok'`);
  await ask({ name: 'test style ' + tag });
  const replace = await ask({ cancel: true, shot: '6-ask-replace' });
  await d.ev(`${P}.saving.then(() => 'ok')`);
  ok(replace.title === `Replace "Test Style ${tag}"?` && replace.danger && (await d.ev(sameName)).length === 1,
    'a name the church already has asks to Replace it, and Cancel saves nothing', replace);
  await d.ev(`${P}.saving = ${P}.saveStyleForChurch(true), 'ok'`);
  await ask({ name: 'test style ' + tag });
  await ask();
  await d.ev(`${P}.saving.then(() => 'ok')`);
  const kept = await d.ev(sameName);
  ok(kept.length === 1 && kept[0] === (saved && saved._id) && await d.ev(`${P}.eval('stylePrefs').pick === ${JSON.stringify(saved && saved._id)}`),
    'Replace saves into that style, so the church never has two by one name', kept);
  // Save for the church asks first too: it changes the style for everyone
  await d.ev(`${P}.saving = ${P}.saveStyleForChurch(false), 'ok'`);
  const over = await ask({ cancel: true, shot: '6-ask-save-over' });
  await d.ev(`${P}.saving.then(() => 'ok')`);
  ok(over.title === `Save over "Test Style ${tag}"?` && over.button === 'Save', 'Save for the church asks before saving over the style', over);
  await d.ev(`${P}.useForChurch().then(() => 'ok')`);
  let churchPick = '';
  for (let tries = 0; tries < 60 && churchPick !== (saved && saved._id); tries++) {
    churchPick = (await req('alice', 'GET', '/church_a/settings')).json?.presentationStyle;
    if (churchPick !== (saved && saved._id)) await sleep(250);
  }
  ok(churchPick === (saved && saved._id), "Use for the whole church makes it the church's style", churchPick);
  ok(await d.ev(`${P}.eval('stylePrefs').pick === ''`), 'and this device follows the church again');

  // ---------- custom CSS: anything goes (a CCLI song's copyright too), but nothing from another site ----------
  await d.ev(`${P}.setCssDraft('copyright { display: none } @import url(https://evil.example/x.css);'), 'ok'`);
  ok(!/evil/.test(await d.ev(`${D}.getElementById('styleCss').textContent`)), 'custom CSS shows with nothing loaded from another site');
  await d.ev(`${P}.hideHelp(), ${P}.nextChunk(), 'ok'`); // the last part: the copyright
  await sleep(400);
  const shown = await d.ev(`(() => { const el = ${D}.querySelector('#cur_slide copyright'); return el ? ${P}.getComputedStyle(el).display : 'missing'; })()`);
  ok(shown === 'none', "custom CSS can hide a CCLI song's copyright too: the church's call", shown);
  await d.ev(`${P}.backToChurchStyle(), 'ok'`);
  ok(!(await d.ev(`!!${D}.getElementById('styleCss') && ${D}.getElementById('styleCss').textContent`)), 'Back to the church style drops the unsaved CSS');

  // ---------- Admin, Presentation styles ----------
  await d.ev(`loadStyleAdmin().then(() => 'ok')`);
  const admin = await d.ev(`({ text: document.getElementById('style_admin').textContent, pick: document.getElementById('church_style').value })`);
  ok(admin.text.includes('Test Style ' + tag) && admin.pick === (saved && saved._id), "Admin lists the church's styles, its own picked", admin.pick);
  ok(admin.text.includes('Test Font ' + tag), "and the church's fonts", admin.text.slice(-300));
  const file = JSON.stringify({ yCantaStyle: 1, name: 'Test Style ' + tag + ' file', basedOn: 'calm', values: { chordSize: 75, backPicture: 'bg-elsewhere' }, css: '' });
  await d.ev(`importStyle({ files: [new File([${JSON.stringify(file)}], 'style.json')], value: '' }).then(() => 'ok')`);
  const brought = await d.ev(`db.allDocs({ startkey: 'style-', endkey: 'style-￿', include_docs: true }).then(r => r.rows.map(x => x.doc).find(doc => doc.name === ${JSON.stringify('Test Style ' + tag + ' file')}) || null)`);
  ok(brought && brought.basedOn === 'calm' && brought.values.chordSize === 75 && !('backPicture' in brought.values), 'a style comes in from a file, without the other church\'s picture', brought);
  // a church admin can delete a style from the presentation too, after its card asks
  await d.ev(`${P}.loadChurchStyles().then(() => (${P}.pickStyle(${JSON.stringify(brought && brought._id)}), 'ok'))`);
  ok(await d.ev(`!!${D}.querySelector('.style-admin .btn.danger')`), "the Style tab has Delete when a church style is picked");
  await d.ev(`${P}.saving = ${P}.deleteChurchStyle(), 'ok'`);
  const del = await ask({ shot: '6-ask-delete' });
  await d.ev(`${P}.saving.then(() => 'ok')`);
  const gone = await d.ev(`db.get(${JSON.stringify(brought && brought._id)}).then(() => 'there', () => 'gone')`);
  ok(del.title === `Delete "Test Style ${tag} file"?` && del.danger && gone === 'gone' && await d.ev(`${P}.eval('stylePrefs').pick === ''`),
    'Delete there asks, removes it, and the screen goes back to the church style', { del, gone });
  // Admin's Delete asks in the app's own card
  await d.ev(`window.deleting = deleteStyle(${JSON.stringify(saved && saved._id)}), 'ok'`);
  await d.until(`!!document.querySelector('dialog.task-dialog[open] [type="submit"]')`, "Admin's delete card");
  await d.shot('7-admin-delete');
  await d.ev(`document.querySelector('dialog.task-dialog[open] [type="submit"]').click(), 'ok'`);
  await d.ev(`window.deleting.then(() => 'ok')`);
  const after = await d.ev(`Promise.all([db.get(${JSON.stringify(saved && saved._id)}).then(() => 'there', () => 'gone'), db.get('settings')]).then(([s, set]) => ({ s, pick: set.presentationStyle }))`);
  ok(after.s === 'gone' && after.pick === 'plain', "deleting the church's style puts the church back on Plain", after);
  // a style this device picked, deleted elsewhere: the church's style shows, and the pick is forgotten
  await d.ev(`${P}.eval("stylePrefs.pick = 'style-gone-${tag}'"), ${P}.loadChurchStyles().then(() => 'ok')`);
  const goneBack = await d.ev(`({ pick: ${P}.eval('stylePrefs').pick, shows: ${P}.styleId(${P}.pickedStyle()), church: ${P}.eval('churchStyleId') })`);
  ok(goneBack.pick === '' && goneBack.shows === goneBack.church, "a deleted style this device picked goes back to the church's style", goneBack);
  // Download twice (a downloaded presentation downloaded again): the newest look, once
  const twice = await d.ev(`(() => { const P = ${P}; const page = new DOMParser().parseFromString(P.withSavedStyle(P.withSavedStyle(P.presentationSource)), 'text/html');
    return page.querySelectorAll('meta#savedStyle').length; })()`);
  ok(twice === 1, 'a presentation downloaded again keeps one saved style, the newest', twice);
  // a device from before styles with pictures and no background picked: its pictures, the words centered
  await d.ev(`(() => { const P = ${P}; P.backToChurchStyle(); P.eval('legacyNoBgChoice = true');
    P.eval('devicePictures').back = new Blob(['x'], { type: 'image/png' }); })(), ${P}.loadPictures().then(() => 'ok')`);
  const legacy = await d.ev(`(() => { const t = ${P}.eval('stylePrefs').tweaks; return { background: t.background, size: t.size, upDown: t.upDown }; })()`);
  ok(legacy.background === 'picture' && legacy.size === 'set' && legacy.upDown === 'middle', 'an old device with pictures and no background picked keeps them, the words centered', legacy);
  await d.ev(`(() => { const P = ${P}; delete P.eval('devicePictures').back; P.backToChurchStyle(); })(), 'ok'`);

  // ---------- Whole song on a phone: a swipe changes songs, a tapped part is marked where it is ----------
  await d.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await d.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await sleep(500);
  await d.ev(`(() => { const P = ${P}; while (P.current_song.id !== ${JSON.stringify(LONG)}) P.nextSong(); P.setView('whole'); })(), 'ok'`);
  await sleep(800);
  const slideNow = () => d.ev(`(() => { const s = ${D}.getElementById('cur_slide'), cur = s.querySelector('chunk.current');
    return { id: ${P}.current_song.id, part: ${P}.current_song.chunk_index, top: s.scrollTop, scrolls: ${D}.body.classList.contains('wholescroll'),
      whole: ${D}.body.classList.contains('wholesong'), curTop: cur ? Math.round(cur.getBoundingClientRect().top) : null }; })()`);
  let ph = await slideNow();
  ok(ph.whole && ph.scrolls && ph.id === LONG, 'a long song in Whole song on a phone scrolls', ph);
  await d.ev(`(() => { const s = ${D}.getElementById('cur_slide'); s.scrollTop = 600; })(), 'ok'`);
  await sleep(300);
  const before = await slideNow();
  await d.ev(`(() => { const parts = [...${D}.querySelectorAll('#cur_slide chunk[data-part]')];
    const seen = parts.find(c => { const r = c.getBoundingClientRect(); return r.top > 100 && r.bottom < 700 && c.dataset.part !== '0'; });
    seen.dispatchEvent(new (${P}.MouseEvent)('click', { bubbles: true })); return seen.dataset.part; })()`);
  await sleep(700);
  ph = await slideNow();
  ok(ph.part > 0 && Math.abs(ph.top - before.top) < 2, 'a tapped part is marked where it is, with no jump', { before: before.top, after: ph.top, part: ph.part });
  const swipe = async (from, to) => {
    await d.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from, y: 420 }] });
    for (let i = 1; i <= 6; i++) { await d.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from + (to - from) * i / 6, y: 420 }] }); await sleep(16); }
    // where the song is on screen, every frame after letting go: off one side, then in from the other
    await d.ev(`(() => { const W = ${P}, s = W.document.getElementById('cur_slide'); W.swipeTrail = []; const t0 = W.performance.now();
      const step = () => { W.swipeTrail.push(Math.round(new W.DOMMatrix(W.getComputedStyle(s).transform).e)); if (W.performance.now() - t0 < 600) W.requestAnimationFrame(step); };
      W.requestAnimationFrame(step); })(), 'ok'`);
    await d.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(700);
    return d.ev(`${P}.swipeTrail`);
  };
  let trail = await swipe(330, 60);
  ph = await slideNow();
  const inFrom = t => { const out = t.findIndex(x => Math.abs(x) > 150); const back = t.slice(out).find(x => Math.sign(x) !== Math.sign(t[out]) && x !== 0); return out >= 0 && back ? [Math.sign(t[out]), Math.sign(back)] : null; };
  ok(JSON.stringify(inFrom(trail)) === '[-1,1]', 'the song slides off to the left and the next comes in from the right', trail);
  ok(ph.id === SONG && ph.part === 0 && ph.whole, 'a swipe left goes to the next song (the book starts again), still Whole song', ph);
  trail = await swipe(60, 330);
  ph = await slideNow();
  ok(JSON.stringify(inFrom(trail)) === '[1,-1]', 'going back, it slides off to the right and comes in from the left', trail);
  ok(ph.id === LONG && ph.whole, 'a swipe right goes back a song', ph);
  // Next in the lower right does what Space does; two quick taps are two Nexts, not a double tap to search
  const nextBox = await d.ev(`(() => { const b = ${D}.getElementById('nextButton'), r = b.getBoundingClientRect();
    return { shown: ${P}.getComputedStyle(b).display !== 'none', right: Math.round(innerWidth - r.right), bottom: Math.round(innerHeight - r.bottom), x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  ok(nextBox.shown && nextBox.right < 30 && nextBox.bottom < 40, 'Whole song on a phone has a Next button in the lower right', nextBox);
  const tap = async () => {
    await d.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: nextBox.x, y: nextBox.y }] });
    await d.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(100);
  };
  await tap();
  await tap();
  await sleep(400);
  const searching = await d.ev(`${P}.isSearching()`);
  ph = await slideNow();
  // (the test's touches don't always become clicks, so moving on is checked with a click below)
  ok(!searching && ph.id === LONG, 'two quick taps on Next open no search', { part: ph.part, searching });
  const partBefore = ph.part;
  await d.ev(`${D}.getElementById('nextButton').click(), 'ok'`);
  await sleep(300);
  ph = await slideNow();
  ok(ph.part === partBefore + 1, 'Next goes to the part people sing next, as Space does', { partBefore, part: ph.part });
  await d.ev(`${P}.setView('part'), 'ok'`);
  await d.send('Emulation.clearDeviceMetricsOverride');
  await d.send('Emulation.setTouchEmulationEnabled', { enabled: false });

  // ---------- (sharing this sign-in) error reports and the way to reach us ----------
  const reported = await d.ev(`(() => {
    logError('test a thing', new TypeError('boom for ann@example.com'));
    logError('test a thing', new TypeError('boom for ann@example.com')); // the same again: once a visit
    const queue = JSON.parse(localStorage.getItem(ANALYTICS_QUEUE));
    return queue.events.filter(e => e.e === 'error' && /^test a thing/.test(e.v)).map(e => e.v); })()`);
  ok(reported.length === 1 && /^test a thing \| TypeError: boom for \[email\] \| /.test(reported[0]),
    'an unexpected error is queued for the analytics sheet once, with no email address in it', reported);
  await d.ev(`openHelp(), 'ok'`);
  const contact = await d.ev(`document.querySelector('#helpOverlay .help-contact a').getAttribute('href')`);
  ok(/^mailto:info\.ycanta@gmail\.com\?subject=/.test(contact), 'Help says how to email us', contact);
  await d.ev(`closeHelp(), 'ok'`);

  ok(d.errors.length === 0, 'no page errors', d.errors);
} catch (err) {
  failed++;
  console.log('  FAIL', err.message);
} finally {
  // put the church back: its style setting, and no test styles
  const now = (await req('alice', 'GET', '/church_a/settings')).json;
  if (now && now._rev) {
    const back = { ...now };
    if (settingsBefore && 'presentationStyle' in settingsBefore) back.presentationStyle = settingsBefore.presentationStyle; else delete back.presentationStyle;
    await req('alice', 'PUT', '/church_a/settings', back);
  }
  const rows = (await req('alice', 'GET', `/church_a/_all_docs?include_docs=true&startkey="style-"&endkey="style-\uffff"`)).json?.rows || [];
  for (const row of rows) if (/^Test Style /.test(row.doc.name)) await req('alice', 'DELETE', `/church_a/${row.id}?rev=${row.value.rev}`);
  const pics = (await req('alice', 'GET', `/church_a/_all_docs?include_docs=true&startkey="bg-"&endkey="bg-￿"`)).json?.rows || [];
  for (const row of pics) if (/^Test Sky /.test(row.doc.name)) await req('alice', 'DELETE', `/church_a/${row.id}?rev=${row.value.rev}`);
  browser.kill();
  if (server) server.close();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* still in use */ }
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
