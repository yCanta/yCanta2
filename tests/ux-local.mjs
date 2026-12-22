// Click-through test of the UX audit's changes (Help, the menu under your name, error notes, Undo, search tips,
// the status button, the export page's cards, the profile and category forms, the swipe tip) and of yCanta's
// own icons (#95), against the LOCAL test server only, the same way tests/app-local.mjs does: a headless
// browser signed in as the local test user alice. Any page error fails the test.
//
// Needs the local CouchDB with church_a set up (database/seed-local-church.mjs) and Chrome, Brave or Edge.
// usage: node tests/ux-local.mjs        (SHOW=1 to watch it in a real window)
//
// It only adds docs whose titles start with "UX Test", and takes them out again at the end.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

async function req(method, path, body) {
  const res = await fetch('http://127.0.0.1:5984' + path, { method,
    headers: { Authorization: 'Basic ' + Buffer.from('alice:local-test-alice').toString('base64'), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = 'http://localhost:8765';
const DB = '/church_a';
const CDP_PORT = 9334;
const RUN = `UX Test ${Date.now().toString(36)}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

let failed = 0;
const ok = (cond, what, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${what}${!cond && detail ? `  (${detail})` : ''}`);
  if (!cond) failed++;
  return cond;
};

// ---------- file server (only if nothing is on 8765 yet) ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.xml': 'text/xml' };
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
const profile = mkdtempSync(join(tmpdir(), 'ycanta-ux-test-'));
const browser = spawn(browserPath, [`--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--no-default-browser-check', '--window-size=1100,900', ...(process.env.SHOW ? [] : ['--headless=new']), 'about:blank'], { stdio: 'ignore' });

let ws, id = 0;
const pending = new Map(), pageErrors = [], dialogs = [];
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const i = ++id; pending.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params }));
});
async function connect() {
  for (let tries = 0; tries < 50; tries++) {
    try {
      const page = (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json()).find(p => p.type === 'page');
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        ws.onmessage = e => {
          const m = JSON.parse(e.data);
          if (m.id && pending.has(m.id)) {
            const p = pending.get(m.id); pending.delete(m.id);
            m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
          } else if (m.method === 'Runtime.exceptionThrown') {
            pageErrors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
          } else if (m.method === 'Page.javascriptDialogOpening') {
            dialogs.push(m.params.message); // "leave without saving?", "move to the Trash?": yes
            send('Page.handleJavaScriptDialog', { accept: true });
          }
        };
        return;
      }
    } catch { /* not up yet */ }
    await sleep(200);
  }
  throw new Error('The browser did not start');
}
const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const until = async (expr, what, ms = 10000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await ev(expr).catch(() => false)) return true;
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${what}`);
};
// A real click in the middle of the first showing element, once it has stopped moving
const click = async selector => {
  const box = await ev(`(async () => {
    const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
    if (!el) return null;
    el.scrollIntoView({ block: 'nearest' });
    const frame = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    let r;
    for (let tries = 0; tries < 30; tries++) { r = el.getBoundingClientRect(); await frame(); const n = el.getBoundingClientRect(); if (n.top === r.top && n.left === r.left) break; }
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!box) throw new Error(`Nothing to click: ${selector}`);
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await sleep(200);
};
const key = async (k, code, vk, text) => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, text });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
  await sleep(250);
};
const closeNotices = () => ev(`document.querySelectorAll('.notyf__toast').forEach(t => t.remove()); 'ok'`);
const go = async (to, readyExpr, what) => { await ev(`location.hash = ${JSON.stringify(to)}, 'ok'`); await until(readyExpr, what, 15000); await sleep(600); await closeNotices(); };

// Every icon on screen: each <use> names a drawing icons.svg has, and draws something; no emoji or rare symbol
// left in a button or link (they show blank or as boxes on some devices, #95)
const iconCheck = where => ev(`(async () => {
  const names = window.__iconNames || (window.__iconNames = await fetch('icons.svg').then(r => r.text())
    .then(t => [...new DOMParser().parseFromString(t, 'image/svg+xml').querySelectorAll('symbol')].map(s => s.id)));
  // icons are drawn right into the page from icons.svg (lib.js icon, drawIcons), each naming its drawing in data-icon;
  // the few made before icons.svg is in use <use href="icons.svg#...">
  const icons = [...document.querySelectorAll('svg.icon')];
  const shown = icons.filter(s => s.getBoundingClientRect().width > 0);
  const unknown = [...icons.filter(s => !names.includes(s.dataset.icon)).map(s => 'unknown drawing: ' + s.dataset.icon),
    ...[...document.querySelectorAll('svg.icon use')].map(u => u.getAttribute('href')).filter(h => !h.startsWith('icons.svg#') || !names.includes(h.split('#')[1]))];
  const blank = shown.filter(s => { try { return !(s.getBBox().width > 0); } catch { return true; } }).map(s => s.outerHTML.slice(0, 60));
  const symbolRe = /[\\u{1F000}-\\u{1FAFF}\\u2190-\\u21FF\\u2300-\\u23FF\\u25A0-\\u25FF\\u2600-\\u27BF\\u2B00-\\u2BFF\\u2800-\\u28FF]/u;
  const leftover = [...document.querySelectorAll('button, a, [role=button], .float-menu-icon')]
    .filter(e => e.getClientRects().length && !e.closest('#helpOverlay, kbd') && symbolRe.test(e.textContent))
    .map(e => e.textContent.trim().slice(0, 20));
  return { shown: shown.length, unknown, blank, leftover: [...new Set(leftover)] }; })()`);
const iconOk = async where => {
  const r = await iconCheck(where);
  ok(r.shown > 0 && !r.unknown.length && !r.blank.length, `icons: ${where}, every icon is a drawing from icons.svg and draws (${r.shown})`, JSON.stringify(r));
  ok(!r.leftover.length, `icons: ${where}, no emoji or rare symbol left in a button or link`, r.leftover.join(' | '));
};
// The ::before or ::after drawn from the stylesheet's copy of a drawing
const maskOf = (sel, pseudo) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return 'missing';
  const s = getComputedStyle(e, ${JSON.stringify(pseudo)}); return s.maskImage || s.webkitMaskImage; })()`);

const made = [];
try {
  await connect();
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.setBlockedURLs', { urls: ['*ycanta.canaanf.org*', '*login.ycanta.com*', '*demo.ycanta.com*', '*youtube.com*', '*youtube-nocookie.com*', '*ytimg.com*'] });

  // ---- icons.svg itself ----
  const sprite = await (await fetch(APP + '/icons.svg')).text();
  const symbols = [...sprite.matchAll(/<symbol id="([^"]+)"/g)].map(m => m[1]);
  ok(symbols.length >= 40 && !/<!--[\s\S]*?--[^>][\s\S]*?-->/.test(sprite), 'icons.svg is there, with its drawings', `${symbols.length} drawings`);
  ok(readFileSync(join(ROOT, 'sw.js'), 'utf8').includes("'icons.svg'"), 'icons.svg is kept for offline use (sw.js)');

  // ---- the sign-in page: Forgot PIN for songs kept on this device ----
  await send('Page.navigate', { url: APP + '/#login' });
  await until(`!!document.getElementById('db_select')`, 'the sign-in page');
  await until(`typeof forgotPin === 'function'`, 'the app to load');
  ok(await ev(`/Forgot PIN/.test(document.getElementById('forgot_pin')?.textContent || '')`), 'sign-in: Forgot PIN? is there for songs kept on this device');

  // ---- sign in as alice ----
  await ev(`localStorage.setItem('databases', JSON.stringify({ 'church_a(remote)': { name: 'church_a(remote)', type: 'remote', url: 'http://localhost:5984/church_a' } }));
    localStorage.setItem('defaultdbName', 'church_a(remote)'); 'ok'`);
  await send('Page.reload');
  await until(`[...document.querySelectorAll('#db_select option')].some(o => o.value === 'church_a(remote)')`, 'the church list');
  await ev(`(() => { const s = document.getElementById('db_select'); s.value = 'church_a(remote)'; s.dispatchEvent(new Event('change'));
    document.getElementById('username').value = 'alice'; document.getElementById('pwd').value = 'local-test-alice'; })()`); // local test account, localhost only
  await ev(`checkLogin() && dbLogin('login'), 'ok'`);
  await until(`window.loggedin === true && !location.hash.startsWith('#login')`, 'sign-in', 30000);
  await until(`!document.getElementById('download_status')`, 'the first download', 60000);
  await closeNotices();
  ok(true, 'signed in as alice');

  // a song and a songbook holding it, made on the server as another device would
  const now = Date.now(), songId = `s-${now}-ux`, bookId = `sb-${now}-ux`;
  const song = await req('PUT', `${DB}/${songId}`, { _id: songId, title: `${RUN} Song`, authors: ['UX Author'], scripture_ref: [''], introduction: '',
    key: 'G', categories: [''], cclis: false, copyright: '', yt: '', chords: '', search: `t:${RUN} Song\0`,
    content: [[{ type: 'verse' }, ['First part']], [{ type: 'chorus' }, ['Second part']]], added: now, addedBy: 'u-alice', edited: now, editedBy: 'u-alice' });
  if (song.status === 201) made.push(songId);
  const book = await req('PUT', `${DB}/${bookId}`, { _id: bookId, title: `${RUN} Book`, songrefs: [{ id: songId, status: 'n' }],
    added: now, addedBy: 'u-alice', edited: now, editedBy: 'u-alice' });
  if (book.status === 201) made.push(bookId);
  ok(song.status === 201 && book.status === 201, 'a test song and songbook are made on the server');
  await until(`db.get('${bookId}').then(() => true, () => false)`, 'the test songbook to reach this browser', 20000);

  // ---- the menu under your name ----
  await go('#', `!!document.getElementById('username_legend')`, 'home');
  await click('#username_legend');
  const menu = await ev(`(() => { const items = [...document.querySelectorAll('#account_menu button')].filter(b => b.offsetParent);
    return { open: !document.querySelector('.accountBtn').classList.contains('closed'), items: items.map(b => b.textContent.trim()),
      drawn: items.filter(b => b.querySelector('svg.icon')?.getBBox().width > 0).length }; })()`);
  ok(menu.open && menu.items.length >= 6 && menu.drawn === menu.items.length, 'menu: your name opens the list, each item with its icon', JSON.stringify(menu));
  await iconOk('the menu under your name');
  await key('Escape', 'Escape', 27);
  ok(await ev(`document.querySelector('.accountBtn').classList.contains('closed')`), 'menu: Esc closes it');
  await click('#username_legend');
  await click('#account_menu [data-open="appSettings"]');
  await sleep(600);
  ok(await ev(`!document.getElementById('appSettings')?.classList.contains('closed')`), 'menu: Settings opens its card on the home page');

  // ---- Help ----
  await click('#username_legend');
  await click('#account_menu [data-open="help"]');
  await until(`document.getElementById('helpOverlay')?.open`, 'Help to open');
  ok(await ev(`document.querySelectorAll('#helpOverlay .help-tab').length === 7 && !!document.querySelector('#helpOverlay .help-find')`), 'Help: opens from the menu, with seven tabs (Listening came with the player, #152) and a find box');
  await key('Escape', 'Escape', 27);
  ok(await ev(`!document.getElementById('helpOverlay').open`), 'Help: Esc closes it');
  await ev(`document.activeElement?.blur(), 'ok'`);
  await key('?', 'Slash', 191, '?');
  ok(await ev(`!!document.getElementById('helpOverlay')?.open`), 'Help: ? outside a text box opens it');
  await ev(`closeHelp(), 'ok'`);

  // ---- error notes (no alert boxes) ----
  await closeNotices();
  await ev(`showError('Type your <b>username</b> and PIN.'), 'ok'`);
  await sleep(500);
  const short = await ev(`(() => { const t = [...document.querySelectorAll('.notyf__toast--error')].at(-1); return t ? t.textContent : null; })()`);
  ok(short && short.includes('<b>username</b>'), 'error note: a short one shows as a note, its text as typed (not as HTML)', String(short));
  await ev(`showError('Line one\\nLine two', { stay: true }), 'ok'`);
  await sleep(500);
  const stay = await ev(`(() => { const t = [...document.querySelectorAll('.notyf__toast--error')].find(t => t.textContent.includes('Line two')); return t ? { br: !!t.querySelector('br'), dismiss: !!t.querySelector('.notyf__dismiss-btn, .notyf__dismiss') } : null; })()`);
  ok(stay && stay.br && stay.dismiss, 'error note: one with details stays, line by line, with a close button', JSON.stringify(stay));
  await closeNotices();

  // ---- All Songs: icons, the search tips, the clear button ----
  await go('#sb-allSongs', `document.querySelectorAll('#songList li a').length > 0`, 'All Songs');
  await iconOk('All Songs');
  ok(await ev(`getComputedStyle(document.querySelector('svg.icon')).pointerEvents === 'none'`), 'icons: a tap or click goes to the button, not the drawing');
  const tipChar = await ev(`getComputedStyle(document.querySelector('#songList .search-tips'), '::after').content`);
  ok(tipChar === '"?"', 'search tips: the hint bubble shows a ?', tipChar);
  const row = await ev(`(() => { const mid = e => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; };
    const s = document.querySelector('#songList .search-row input.search'), q = document.querySelector('#songList .search-tips'), f = document.querySelector('#songList .song-filter');
    return { q: Math.round(mid(q) - mid(s)), f: Math.round(mid(f) - mid(s)) }; })()`);
  ok(Math.abs(row.q) <= 2 && Math.abs(row.f) <= 3, 'search tips: the ? sits level with the search box and Filter', JSON.stringify(row));
  const tipAt = await ev(`(() => { const r = document.querySelector('#songList .search-tips').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: tipAt.x, y: tipAt.y });
  const tops = [];
  for (let i = 0; i < 6; i++) { tops.push(await ev(`document.getElementById('tooltip') ? Math.round(document.getElementById('tooltip').getBoundingClientRect().top) : null`)); await sleep(25); }
  const tipText = await ev(`document.getElementById('tooltip')?.textContent || ''`);
  ok(tipText.includes('whole song') && tops.every(t => t !== null && t === tops[0]), 'search tips: they open in place (no sliding in) and say what search looks at', JSON.stringify(tops));
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
  ok((await maskOf('#songList span.deleteicon > span', '::after')).includes('svg'), 'search box: an empty one shows the magnifier drawing');
  await click('#songList input.search');
  await send('Input.insertText', { text: RUN });
  await sleep(900);
  const typed = await ev(`(() => { const s = document.querySelector('#songList span.deleteicon > span'); const m = getComputedStyle(s, '::after').maskImage;
    const box = document.querySelector('#songList input.search').getBoundingClientRect(), ic = s.getBoundingClientRect();
    return { clear: m.includes('mask'), inside: ic.right <= box.right && ic.left >= box.left, rows: document.querySelectorAll('#songList li:not([style*="none"]) a').length }; })()`);
  ok(typed.clear && typed.inside, 'search box: with text, a round clear button inside the box', JSON.stringify(typed));
  await click('#songList span.deleteicon > span');
  ok(await ev(`document.querySelector('#songList input.search').value === ''`), 'search box: the clear button empties it');

  // ---- a song: the header's icons ----
  await go(`#${bookId}&${songId}`, `!!document.querySelector('#song .song-card')`, 'the test song');
  await iconOk('a song');
  for (const [sel, pseudo, what] of [['#song .star', '::after', 'favorite star'], ['#song info', '::after', 'info'], ['#song .fsButton', '::after', 'full width']]) {
    ok((await maskOf(sel, pseudo)).includes('svg'), `icons: the ${what} is a drawing`);
  }
  const fsBefore = await maskOf('#song .fsButton', '::after');
  await ev(`document.querySelector('#song .fsButton').click(), 'ok'`); // its icon is drawn outside its own (empty) box
  await sleep(300);
  const fsAfter = await maskOf('#song .fsButton', '::after');
  ok(fsBefore !== fsAfter, 'full width: the arrows turn inward while the song is wide');
  await ev(`document.querySelector('#song .fsButton').click(), 'ok'`);

  // ---- the song editor: its how-to line; leaving without a change doesn't ask ----
  await go(`#${bookId}&${songId}?edit`, `!!document.querySelector('#song .edit_buttons')`, 'the song editor');
  ok(await ev(`!!document.querySelector('#song .edit-hint')`), 'song editor: a line says how chords and parts are typed');
  await iconOk('the song editor');
  const asked = dialogs.length;
  await go(`#${bookId}`, `!location.hash.includes('?edit') && !window.songEditing`, 'leaving the song editor');
  ok(dialogs.length === asked, "song editor: leaving with nothing changed doesn't ask");

  // ---- the songbook editor: the round status button ----
  await go(`#${bookId}?edit`, `!!document.getElementById('statusON')`, 'the songbook editor');
  if (!(await ev(`document.getElementById('songbook_content').classList.contains('showStatus')`))) await click('#showStatusID .switch-track');
  await sleep(400);
  await iconOk('the songbook editor');
  const before = await ev(`location.hash`);
  const label0 = await ev(`document.querySelector('#songbook_content li > .status-btn')?.getAttribute('aria-label')`);
  await click('#songbook_content li > .status-btn');
  const st = await ev(`(() => { const li = document.querySelector('#songbook_content li'); return { status: li.dataset.songStatus, label: li.querySelector('.status-btn').getAttribute('aria-label') }; })()`);
  ok(st.status === 'a' && st.label !== label0 && (await ev('location.hash')) === before, 'status: the round button moves a song on (new to approved), says so, and opens nothing', JSON.stringify({ label0, ...st }));
  ok((await maskOf('#songbook_content li > .status-btn', '::before')).includes('svg'), 'status: its mark is a drawing');
  const mid = await ev(`(() => { const li = document.querySelector('#songbook_content li'), b = li.querySelector(':scope > button[aria-label="Take out of the songbook"]'); const a = li.getBoundingClientRect(), c = b.getBoundingClientRect();
    return Math.round((c.top + c.height / 2) - (a.top + a.height / 2)) + 0; })()`); // + 0: a -0 comes back from the browser as nothing
  ok(Math.abs(mid) <= 2, "songbook editor: a row's trash sits in the middle of the row", String(mid));
  await click('#songbook_content .edit_buttons [data-cancel]'); // Cancel
  await until(`!location.hash.includes('?edit')`, 'leaving the songbook editor');

  // ---- the export page's cards ----
  await go(`#${bookId}?export`, `!!document.getElementById('export_words_summary')`, 'the export page');
  await sleep(1500);
  const exp = await ev(`(() => ({ cards: [...document.querySelectorAll('#export .export-more')].length,
    summaries: ['export_words_summary', 'export_page_summary', 'export_index_summary'].map(id => document.getElementById(id).textContent.trim()),
    titleChoices: [...document.getElementById('hide_booktitle').options].map(o => o.value).join(','),
    pill: !!document.getElementById('export_copy') && !!document.getElementById('export_paste') }))()`);
  ok(exp.cards >= 3 && exp.summaries.every(Boolean), 'export: the folded cards each say what is set inside', JSON.stringify(exp.summaries));
  ok(exp.titleChoices === 'yes,no,span,page' && exp.pill, 'export: the title has four places to go, and Copy and Paste are there', JSON.stringify(exp));
  await ev(`(() => { const s = document.getElementById('hide_booktitle'); s.value = 'span'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  ok(await ev(`serializeForm('export_form').find(f => f.name === 'hide_booktitle')?.value === 'span'`), 'export: "Across the top of the page" is what a Format saves');
  await iconOk('the export page');
  await ev(`closeExport(), 'ok'`);
  await sleep(800);

  // ---- Undo after a delete (the songbook: a song in a book can't go to the Trash) ----
  await go(`#${bookId}`, `window.songbook?._id === ${JSON.stringify(bookId)}`, 'the test songbook');
  await ev(`deleteSongbook(${JSON.stringify(bookId)}), 'ok'`);
  await until(`[...document.querySelectorAll('.notyf__toast')].some(t => t.textContent.includes('Undo'))`, 'the Undo note', 8000);
  ok(true, 'Undo: after a delete, a note offers Undo');
  await ev(`[...document.querySelectorAll('.notyf__toast')].find(t => t.textContent.includes('Undo')).querySelector('.notyf__wrapper, .notyf__message').click(), 'ok'`);
  await until(`db.get(${JSON.stringify(bookId)}).then(d => !d.deletedAt, () => false)`, 'the songbook to come back', 8000).catch(() => {});
  ok(await ev(`db.get(${JSON.stringify(bookId)}).then(d => !d.deletedAt, () => false)`), 'Undo: puts the songbook back');
  await until(`location.hash === ${JSON.stringify('#' + bookId)}`, 'the songbook to open again', 5000).catch(() => {});
  ok((await ev('location.hash')) === '#' + bookId, 'Undo: opens it again');

  // ---- the profile name and the category editor (no raw record editor) ----
  await go('#', `!!document.getElementById('username_legend')`, 'home');
  ev(`editProfileName()`).catch(() => {}); // it waits for the dialog: don't
  await until(`!!document.querySelector('dialog[open]')`, 'the name dialog', 5000);
  const nameBox = await ev(`(() => { const d = document.querySelector('dialog[open]'); return { field: !!d.querySelector('input'), text: d.textContent.includes('sign in as') }; })()`);
  ok(nameBox.field && nameBox.text, 'profile: Name opens a small form for the name others see', JSON.stringify(nameBox));
  await key('Escape', 'Escape', 27);
  await sleep(300);
  await ev(`editCategories(), 'ok'`);
  await until(`!!document.querySelector('#category_content .cat-edit')`, 'the category editor', 5000);
  const cats = await ev(`(() => ({ rows: document.querySelectorAll('#category_content .cat-row').length, grips: document.querySelectorAll('#category_content .cat-grip svg.icon').length,
    add: [...document.querySelectorAll('#category_content button')].some(b => /Category/.test(b.textContent)) }))()`);
  ok(cats.rows > 0 && cats.grips === cats.rows && cats.add, 'categories: an editor with a drag grip on each row and + Category', JSON.stringify(cats));

  // ---- the header: room under the name button on a wide screen ----
  const head = await ev(`(() => ({ legend: document.getElementById('username_legend').getBoundingClientRect().bottom, main: document.querySelector('main').getBoundingClientRect().top }))()`);
  ok(head.main - head.legend >= 8, 'header: the columns start clear of the name button', JSON.stringify(head));

  // ---- every alphabet (#90): search finds accented Spanish, Hindi and Arabic words; a song's languages ----
  // Songs made on the server as an older app saved them: a "search" field that lost accents and other
  // letters. The app builds its own from the song, so they're found anyway.
  const t90 = Date.now(), esId = `s-${t90}-es`, hiId = `s-${t90}-hi`, arId = `s-${t90}-ar`, enId = `s-${t90}-en`, langBook = `sb-${t90}-langs`;
  const song90 = (id, title, lines, extra = {}) => req('PUT', `${DB}/${id}`, { _id: id, title, authors: [''], scripture_ref: [''], introduction: '',
    key: '', categories: [''], cclis: false, copyright: '', yt: '', chords: '', search: `t:${title.replace(/[^a-zA-Z0-9 ]/g, '')}\0`,
    content: [[{ type: 'verse' }, lines]], added: t90, addedBy: 'u-alice', edited: t90, editedBy: 'u-alice', ...extra });
  const made90 = [
    [esId, await song90(esId, `${RUN} Canción`, ['Señor, Tú eres mi canción'])],
    [hiId, await song90(hiId, `${RUN} यीशु`, ['प्रभु की स्तुति करो', 'ज़िंदगी में ख़ुशी'])],
    [arId, await song90(arId, `${RUN} ترنيمة`, ['<c>C</c>يَسُوعُ رَبِّي، مَحَبَّتُهُ أَبَدِيَّةٌ', 'And an English line'])],
    [enId, await song90(enId, `${RUN} English`, ['Amazing grace how sweet the sound'])],
  ];
  made90.forEach(([docId, r]) => r.status === 201 && made.push(docId));
  const lb = await req('PUT', `${DB}/${langBook}`, { _id: langBook, title: `${RUN} Languages`, songrefs: made90.map(([docId]) => ({ id: docId, status: 'n' })),
    added: t90, addedBy: 'u-alice', edited: t90, editedBy: 'u-alice' });
  if (lb.status === 201) made.push(langBook);
  ok(made90.every(([, r]) => r.status === 201) && lb.status === 201, 'languages: Spanish, Hindi, Arabic and English test songs and a book are made');
  await until(`db.get('${langBook}').then(() => true, () => false)`, 'the language book to reach this browser', 20000);
  await go(`#${langBook}`, `document.querySelectorAll('#songbook_content .list > li').length === 4`, 'the language book');
  const searchFor = text => ev(`(async () => { const s = document.querySelector('#songbook_content .search'); s.value = ${JSON.stringify(text)};
    s.dispatchEvent(new KeyboardEvent('keyup')); await new Promise(r => setTimeout(r, 300));
    return [...document.querySelectorAll('#songbook_content .list > li .name')].map(n => n.textContent); })()`);
  for (const [typed, want, what] of [['cancion', 'Canción', 'Spanish without accents'], ['señor tú', 'Canción', 'Spanish with accents'],
    ['प्रभु की स्तुति', 'यीशु', 'Hindi words'], ['जिंदगी में खुशि', 'यीशु', 'Hindi typed without the nukta dots, short i for long,'],['يَسُوعُ', 'ترنيمة', 'Arabic words'], ['ربي محبته ابديه', 'ترنيمة', 'Arabic typed without marks, ا for أ and ه for ة,'], ['يَسُوعُ رَبِّي مَحَبَّتُهُ', 'ترنيمة', 'Arabic with marks'], ['t:' + RUN.toLowerCase() + ' यीशु', 'यीशु', 'a Hindi title with t:']]) {
    const found = await searchFor(typed);
    ok(found.length === 1 && found[0].endsWith(want), `search: ${what} ("${typed}") find the song`, JSON.stringify(found));
  }
  await searchFor('');
  // the presentation's search box too
  await ev(`location.hash = '#${langBook}?present', 'ok'`);
  await until(`document.getElementById('presentation')?.contentWindow?.window?.songbook?.songs?.length === 4`, 'the presentation', 15000);
  const presFind = text => ev(`(() => { const f = document.getElementById('presentation').contentWindow; f.document.querySelector('#searchbox input').value = ${JSON.stringify(text)};
    f.searchDatabase(); return f.document.getElementById('searchresults').textContent; })()`);
  for (const [typed, want] of [['senor tu', 'Señor Tú eres mi canción'], ['प्रभु', 'प्रभु की स्तुति करो'], ['رَبِّي', 'يَسُوعُ رَبِّي'], ['محبته ابديه', 'مَحَبَّتُهُ أَبَدِيَّةٌ'], ['जिंदगी में खुशि', 'ज़िंदगी में ख़ुशी'.normalize('NFC')]]) {
    const shown = await presFind(typed);
    ok(shown.includes(want), `presentation search: "${typed}" finds its line`, shown.slice(0, 200));
  }
  await go(`#${langBook}`, `!document.getElementById('presentation') && window.songbook?._id === ${JSON.stringify(langBook)}`, 'leaving the presentation');
  // the Filter's Language group: English (the church's usual, for songs with none), Hindi and Arabic from their letters
  await click('.song-filter[data-list="book"] .filter-btn');
  await until(`document.getElementById('filter_panel_book')?.classList.contains('open')`, 'the filter panel', 5000);
  const langChips = await ev(`[...document.querySelectorAll('#filter_panel_book .filter-chip[data-group="lang"]')].map(c => c.dataset.value + ':' + c.querySelector('.n').textContent)`);
  ok(JSON.stringify(langChips) === JSON.stringify(['en:2', 'ar:1', 'hi:1']), 'filter: a Language group, English (no language picked) first, Hindi and Arabic seen from their letters', JSON.stringify(langChips));
  await ev(`document.querySelector('#filter_panel_book .filter-chip[data-group="lang"][data-value="ar"]').click(), 'ok'`); // (the panel redraws on each sync change)
  await sleep(300);
  const arOnly = await ev(`window.songbook_list.visibleItems.map(i => i.values().name)`);
  ok(arOnly.length === 1 && arOnly[0].endsWith('ترنيمة'), 'filter: picking Arabic leaves the Arabic song', JSON.stringify(arOnly));
  await ev(`clearSongFilter('book'); toggleSongFilterPanel('book'), 'ok'`);
  await sleep(400);
  // right to left: an Arabic line turns by itself; an English line, even in the same song, doesn't
  await go(`#${langBook}&${arId}`, `!!document.querySelector('#song .song-card line')`, 'the Arabic song');
  const dirs = await ev(`[...document.querySelectorAll('#song .song-card line')].map(l => l.getAttribute('dir') + ':' + (l.matches(':dir(rtl)') ? 'rtl' : 'ltr'))`);
  // (the Arabic line starts with a chord: "rtl" from its first letter that isn't a chord's, lineDir)
  ok(JSON.stringify(dirs) === JSON.stringify(['rtl:rtl', 'auto:ltr']), 'right to left: the Arabic line (starting with a chord) reads right to left, the English line left to right', JSON.stringify(dirs));
  await click('#song info');
  await until(`document.getElementById('dialog').dataset.use === 'info' && !!document.querySelector('#dialog .song-langs')`, 'the Info window', 5000);
  const infoAr = await ev(`document.querySelector('#dialog .song-langs').textContent`);
  ok(infoAr.includes('Arabic') && infoAr.includes('from its letters'), "info: an Arabic song with no language picked says Arabic, from its letters", infoAr);
  await ev(`document.querySelector('#dialog .close-x, #dialog [aria-label="Close"]')?.click(), 'ok'`);
  // a song's languages: Spanish and English picked in the editor survive the save, and no search field is saved
  await go(`#${langBook}&${esId}?edit`, `!!document.querySelector('#song .lang-row .lang-add')`, 'the Spanish song editor');
  const hint90 = await ev(`document.querySelector('#song .lang-row [data-lang]') ? 'has a chip' : document.querySelector('#song .lang-add').placeholder`);
  ok(hint90 === 'English (usual)', "editor: a song with no language says in its box that it counts as the church's usual (English)", hint90);
  await click('#song .lang-add');
  await send('Input.insertText', { text: 'espa' }); // typed: the choices under the box narrow to Spanish (Español)
  await sleep(300);
  const offered = await ev(`[...document.querySelectorAll('#song .lang-suggest [data-add]')].map(b => b.dataset.add + (b.classList.contains('active') ? '*' : ''))`);
  ok(offered[0] === 'es', 'editor: typing "espa" offers Spanish first, with no choice marked until the arrow keys are used', JSON.stringify(offered));
  await click('#song .lang-suggest [data-add="es"]');
  await send('Input.insertText', { text: 'english' });
  await key('Enter', 'Enter', 13);
  const picked = await ev(`[...document.querySelectorAll('#song .lang-row [data-lang]')].map(c => c.dataset.lang)`);
  ok(JSON.stringify(picked) === '["es","en"]', 'editor: Spanish picked from the choices, English typed and Enter', JSON.stringify(picked));
  const langsNow = () => ev(`[...document.querySelectorAll('#song .lang-row [data-lang]')].map(c => c.dataset.lang).join()`);
  await send('Input.insertText', { text: 'fr' });
  await sleep(300);
  await key('ArrowDown', 'ArrowDown', 40);
  await key('Enter', 'Enter', 13);
  const withFr = await langsNow();
  await key('Backspace', 'Backspace', 8);
  const afterBack = await langsNow();
  ok(withFr === 'es,en,fr' && afterBack === 'es,en', 'editor: arrow down and Enter add the first choice; Backspace in the empty box takes the last one off', `${withFr} / ${afterBack}`);
  await key('Escape', 'Escape', 27);
  const field90 = await ev(`(() => { const box = document.querySelector('#song .lang-box').getBoundingClientRect(), row = document.querySelector('#song .lang-row').getBoundingClientRect();
    return { closed: document.querySelector('#song .lang-suggest').hidden, inBox: document.querySelectorAll('#song .lang-box > [data-lang]').length, sameLine: Math.abs(document.querySelector('#song .lang-label').getBoundingClientRect().top - box.top) < box.height, narrow: box.width < row.width - 40 }; })()`);
  ok(field90.closed && field90.inBox === 2 && field90.sameLine && field90.narrow, 'editor: Escape closes the choices; the chips are in the box, beside "Language:", and the box is only as wide as it needs', JSON.stringify(field90));
  await click('#song .edit_buttons [data-save]');
  await until(`!location.hash.includes('?edit') && !window.songEditing && !!document.querySelector('#song .song-card line')`, 'the save', 10000);
  let saved90 = {};
  for (let tries = 0; tries < 60 && !saved90.langs; tries++) { saved90 = (await req('GET', `${DB}/${esId}`)).json || {}; if (!saved90.langs) await sleep(250); } // synced up
  ok(JSON.stringify(saved90.langs) === '["es","en"]' && !('search' in saved90), 'save: the song keeps its two languages, and no search field is saved', JSON.stringify({ langs: saved90.langs, search: saved90.search }));
  await click('#song info');
  await until(`!!document.querySelector('#dialog .song-langs')`, 'the Info window', 5000);
  const info90 = await ev(`document.querySelector('#dialog .song-langs').textContent`);
  ok(info90.includes('Spanish') && info90.includes('Español') && info90.includes('English'), 'info: says both languages', info90);
  await ev(`document.querySelector('#dialog .close-x, #dialog [aria-label="Close"]')?.click(), 'ok'`);
  // export: the book's Hindi and Arabic songs print in fonts made for those letters (#161). The PDF maker loads them
  // and says none were missing, and the warning (for when they can't load) stays hidden.
  await go(`#${langBook}?export`, `!!document.getElementById('export_words_summary')`, 'the language book export');
  await ev(`window.exportFontsMissing = undefined; generatePdf(), 'ok'`);
  await until(`Array.isArray(window.exportFontsMissing) && !!document.querySelector('#exportDownload a')`, 'the PDF', 30000).catch(() => {});
  const export161 = await ev(`(() => { const n = document.getElementById('export_script_note'); return { missing: window.exportFontsMissing, note: n.hidden ? '' : n.textContent }; })()`);
  ok(Array.isArray(export161.missing) && !export161.missing.length && !export161.note, 'export: Hindi and Arabic letters print in their own fonts, with no warning', JSON.stringify(export161));
  await ev(`closeExport(), 'ok'`);
  await sleep(800);

  // ---- versions of a song (#90) and side by side (#117) ----
  // One Spanish and two English versions (same CCLI number; the same title but for "(short)"), and a song in the
  // Duplicate category that starts with the same words as the short one
  const tv = Date.now(), vEs = `s-${tv}-ves`, vEn = `s-${tv}-ven`, vShort = `s-${tv}-vshort`, vDup = `s-${tv}-vdup`, vBook = `sb-${tv}-versions`;
  const songV = (id, title, lines, extra = {}) => req('PUT', `${DB}/${id}`, { _id: id, title, authors: [''], scripture_ref: [''], introduction: '',
    key: 'G', categories: [''], cclis: false, copyright: '', yt: '', chords: '', content: [[{ type: 'verse' }, lines]],
    added: tv, addedBy: 'u-alice', edited: tv, editedBy: 'u-alice', ...extra });
  const madeV = [
    [vEs, await songV(vEs, `${RUN} Vive`, ['Cristo vive, Él resucitó'], { langs: ['es'], cclis: '7012345' })],
    [vEn, await songV(vEn, `${RUN} Lives`, ['Christ is living, He has risen'], { cclis: '7012345' })],
    [vShort, await songV(vShort, `${RUN} Lives (short)`, ['Hallelujah, Christ is living today'])],
    [vDup, await songV(vDup, `${RUN} Old Copy`, ['Hallelujah, Christ is living today', 'again'], { categories: ['Duplicate'] })],
  ];
  madeV.forEach(([docId, r]) => r.status === 201 && made.push(docId));
  const vb = await req('PUT', `${DB}/${vBook}`, { _id: vBook, title: `${RUN} Versions`, songrefs: madeV.map(([docId]) => ({ id: docId, status: 'n' })),
    added: tv, addedBy: 'u-alice', edited: tv, editedBy: 'u-alice' });
  if (vb.status === 201) made.push(vBook);
  ok(madeV.every(([, r]) => r.status === 201) && vb.status === 201, 'versions: test songs and a book are made');
  await until(`db.get('${vBook}').then(() => true, () => false)`, 'the versions book to reach this browser', 20000);
  const groupsOnServer = async () => ((await req('GET', `${DB}/_all_docs?include_docs=true&startkey=%22v-%22&endkey=%22v-%EF%BF%B0%22`)).json?.rows || [])
    .map(row => row.doc).filter(doc => Object.keys(doc.songs || {}).some(id => id.startsWith(`s-${tv}-`)));
  const serverGroupsUntil = async (test, what) => {
    let groups = [];
    for (let tries = 0; tries < 60; tries++) { groups = await groupsOnServer(); if (test(groups)) return groups; await sleep(250); }
    throw new Error(`Timed out waiting for ${what}: ${JSON.stringify(groups.map(g => g.songs))}`);
  };
  // the save rule's "members only link their own songs", as the app checks it before it asks
  const mirror = await ev(`(() => { const was = window.church; window.church = { editor: false };
    const r = [groupChangeAllowed({}, { a: 'u-alice', b: 'u-alice' }), groupChangeAllowed({}, { a: 'u-alice', b: 'u-eddie' }),
      groupChangeAllowed({ b: 'u-eddie' }, { a: 'u-alice', b: 'u-eddie' }), groupChangeAllowed({ a: 'u-alice', b: 'u-eddie' }, { a: 'u-alice' })];
    window.church = was; return r; })()`);
  ok(JSON.stringify(mirror) === '[true,false,true,false]', "versions: a member may link only their own songs, the same as the save rule", JSON.stringify(mirror));

  // a song with no versions: no pill after its title; its Info says so and offers Edit
  await go(`#${vBook}&${vEn}`, `!!document.querySelector('#song .song-card .version-pill')`, 'the English song');
  await sleep(800);
  ok(await ev(`document.querySelector('#song .version-pill').hidden && !document.querySelector('#song .version-chips')`), 'versions: a song with none shows no pill, and there is no Versions row');
  await click('#song info');
  await until(`/None yet/.test(document.querySelector('#dialog .version-info')?.textContent || '')`, 'the Info versions', 5000);
  const noneV = await ev(`(() => { const box = document.querySelector('#dialog .version-info'), b = box.querySelector('button');
    return { line: box.innerText.trim().split('\\n')[0].trim(), name: b?.getAttribute('aria-label'), shown: b?.textContent }; })()`);
  ok(noneV.line === 'Versions: Edit' && noneV.name === 'Edit versions' && noneV.shown === 'Edit',
    'info: a song with none says "Versions: [Edit]", then "None yet"; the button is named Edit versions', JSON.stringify(noneV));
  // Link versions: the songs that look like versions are offered first (same CCLI number; same title but for "(short)")
  await click('#dialog .version-info [onclick^="linkVersionsDialog"]');
  await until(`!!document.querySelector('.task-dialog .version-pick')`, 'the Link versions window', 8000);
  const titleV = await ev(`document.querySelector('.task-dialog h2').textContent`);
  ok(titleV === `Linked versions of "${RUN} Lives"`, 'link: the window is called "Linked versions of" the song', titleV);
  const offeredV = await ev(`[...document.querySelectorAll('.task-dialog .version-pick li:not([hidden]) input')].map(i => i.value)`);
  ok(offeredV.length === 2 && offeredV.includes(vEs) && offeredV.includes(vShort), 'link: offers the songs with the same CCLI number and the same title', JSON.stringify(offeredV));
  ok(await ev(`(() => { const s = document.querySelector('.task-dialog [type="submit"]'); return s.disabled && s.textContent === 'Save'; })()`), 'link: Save is off until a song is ticked');
  await ev(`(() => { const s = document.querySelector('.task-dialog .backup-search'); s.value = ${JSON.stringify(RUN + ' old')}; s.dispatchEvent(new Event('input')); })(), 'ok'`);
  const typedV = await ev(`[...document.querySelectorAll('.task-dialog .version-pick li:not([hidden]) input')].map(i => i.value)`);
  ok(JSON.stringify(typedV) === JSON.stringify([vDup]), 'link: typing part of a title finds that song', JSON.stringify(typedV));
  await ev(`(() => { const s = document.querySelector('.task-dialog .backup-search'); s.value = ''; s.dispatchEvent(new Event('input')); })(), 'ok'`);
  await click(`.task-dialog .version-pick input[value="${vEs}"]`);
  await click(`.task-dialog .version-pick input[value="${vShort}"]`);
  const labelV = await ev(`document.querySelector('.task-dialog [type="submit"]').textContent`);
  ok(labelV === 'Save: link 2', 'link: the button says what it will do, "Save: link 2"', labelV);
  await click('.task-dialog [type="submit"]');
  await until(`/Saved: linked 2 songs/.test(document.querySelector('.task-dialog .task-body')?.textContent || '')`, 'the link', 8000);
  await click('.task-dialog [type="submit"]'); // Close
  let groupsV = await serverGroupsUntil(g => g.length === 1 && Object.keys(g[0].songs).length === 3, 'the group on the server');
  groupsV.forEach(g => made.push(g._id));
  ok(JSON.stringify(Object.values(groupsV[0].songs)) === '["u-alice","u-alice","u-alice"]', 'link: one group record on the server, saying who added each song', JSON.stringify(groupsV[0].songs));
  // Info: "Versions: [Link]", then the versions as plain text, one per line
  await until(`/Lives \\(short\\)/.test(document.querySelector('#dialog .version-info')?.textContent || '')`, 'Info to list the versions', 8000);
  const infoV = await ev(`(() => { const box = document.querySelector('#dialog .version-info');
    return { text: box.innerText.replace(/[\\u2066-\\u2069]/g, ''), buttons: [...box.querySelectorAll('button')].map(b => b.getAttribute('aria-label')), links: box.querySelectorAll('a').length }; })()`);
  ok(infoV.buttons.join() === 'Edit versions' && !infoV.links && infoV.text.trim().startsWith('Versions: Edit')
    && infoV.text.includes(`English: ${RUN} Lives (short)`) && infoV.text.includes(`Spanish (Español): ${RUN} Vive`),
    'info: "Versions: [Edit]", then the versions as plain text, "Spanish (Español): ..."', JSON.stringify(infoV));
  await ev(`document.querySelector('#dialog .close-x, #dialog [aria-label="Close"]')?.click(), 'ok'`);
  // a pill after the title, "2 other versions"; it (or the title) opens a menu of the versions
  await until(`document.querySelector('#song .version-pill:not([hidden])')?.textContent.trim() === '2 other versions'`, 'the versions pill', 8000);
  ok(true, 'song: a pill after the title says "2 other versions"');
  await iconOk('a song with versions');
  await click('#song .version-pill');
  await until(`!!document.getElementById('version_menu')`, 'the versions menu', 5000);
  const menuV = await ev(`({ rows: [...document.querySelectorAll('#version_menu [data-version]')].map(b => b.dataset.version + '|' + b.textContent.replace(/[\\u2066-\\u2069]/g, '').trim()),
    expanded: document.querySelector('#song .version-pill').getAttribute('aria-expanded'), focus: document.activeElement?.dataset.version })`);
  ok(menuV.rows[0] === `${vShort}|English · ${RUN} Lives (short)` && menuV.rows[1] === `${vEs}|Spanish (Español) · ${RUN} Vive` && menuV.expanded === 'true' && menuV.focus === vShort,
    'menu: the pill opens a menu of the versions with their languages, the first one ready for the keyboard', JSON.stringify(menuV));
  await key('ArrowDown', 'ArrowDown', 40);
  ok(await ev(`document.activeElement?.dataset.version === '${vEs}'`), 'menu: the down arrow moves to the next version');
  await key('Escape', 'Escape', 27);
  ok(await ev(`!document.getElementById('version_menu') && document.activeElement === document.querySelector('#song .version-pill')`), 'menu: Escape closes it, back on the pill');
  // the title opens it too; picking a version opens it beside the song
  await click('#song .song-card:not(.version-card) .title_link');
  await until(`!!document.getElementById('version_menu')`, 'the menu from the title', 5000);
  ok(true, 'menu: the title opens it too');
  await click(`#version_menu [data-version="${vEs}"]`);
  await until(`!!document.querySelector('#song .song-card.version-card[data-id="${vEs}"]')`, 'the Spanish version beside the song', 8000);
  const besideV = await ev(`(() => { const cards = [...document.querySelectorAll('#song .content > .song-card')];
    return { cards: cards.map(c => c.dataset.id), song: window.song._id, menu: !!document.getElementById('version_menu'),
      words: cards[1]?.querySelector('line')?.textContent, keyRows: document.querySelectorAll('#keyToggle').length }; })()`);
  ok(JSON.stringify(besideV.cards) === JSON.stringify([vEn, vEs]) && besideV.song === vEn && !besideV.menu && besideV.words === 'Cristo vive, Él resucitó' && besideV.keyRows === 1,
    'side by side: picking the Spanish version opens it beside the song, whole, and the open song stays the same', JSON.stringify(besideV));
  // the open one is ticked in the menu, and picking it again closes it
  await click('#song .version-pill');
  await until(`!!document.getElementById('version_menu')`, 'the menu again', 5000);
  const tickedV = await ev(`[...document.querySelectorAll('#version_menu [aria-checked="true"]')].map(b => b.dataset.version + '|' + !!b.querySelector('svg.icon[data-icon="check"]'))`);
  ok(JSON.stringify(tickedV) === JSON.stringify([`${vEs}|true`]), 'menu: the open version is ticked', JSON.stringify(tickedV));
  await iconOk('the versions menu');
  await click(`#version_menu [data-version="${vEs}"]`);
  ok(await ev(`!document.querySelector('#song .version-card') && !document.getElementById('version_menu')`), 'side by side: picking it again closes it');
  // a click outside closes the menu; a version's × closes it
  await click('#song .version-pill');
  await until(`!!document.getElementById('version_menu')`, 'the menu once more', 5000);
  await click('#song .song-card:not(.version-card) line');
  ok(await ev(`!document.getElementById('version_menu')`), 'menu: a click outside closes it');
  await click('#song .version-pill');
  await until(`!!document.getElementById('version_menu')`, 'the menu for the short one', 5000);
  await click(`#version_menu [data-version="${vShort}"]`);
  await until(`!!document.querySelector('#song .version-card')`, 'the short version beside the song', 8000);
  await click('#song .version-card .close-x');
  ok(await ev(`!document.querySelector('#song .version-card')`), 'side by side: its × closes it');
  // the editor doesn't show them, so nothing of them can end up in the song
  await go(`#${vBook}&${vEn}?edit`, `!!document.querySelector('#song .edit_buttons')`, 'the song editor');
  ok(await ev(`!document.querySelector('#song .version-pill')?.getClientRects().length && !document.querySelector('#song .version-card')`), 'editor: no versions pill in the song editor');
  await click('#song .edit_buttons [data-cancel]');
  await until(`!location.hash.includes('?edit') && !window.songEditing`, 'leaving the editor', 8000);
  await go(`#${vBook}&${vEn}`, `document.querySelector('#song .version-pill:not([hidden])')?.textContent.trim() === '2 other versions'`, 'the English song again');
  // a member who didn't add these songs can't untick them, or tick one of them (the save rule, as the app shows it)
  await click('#song info');
  await until(`!!document.querySelector('#dialog .version-info [onclick^="linkVersionsDialog"]')`, 'Link versions in Info', 8000);
  await ev(`(window.__realUser = window.user, window.__realChurch = window.church, window.user = { ...window.user, _id: 'u-someone-else' },
    window.church = { ...window.church, editor: false, admin: false }), 'ok'`);
  let memberV;
  try {
    await click('#dialog .version-info [onclick^="linkVersionsDialog"]');
    await until(`!!document.querySelector('.task-dialog .version-pick li[data-linked]')`, 'the Link versions window, as a member', 8000);
    memberV = await ev(`({ linked: [...document.querySelectorAll('.task-dialog .version-pick li[data-linked]')].map(li => li.querySelector('input').disabled + '|' + /An editor has to unlink this one/.test(li.textContent)),
      offered: [...document.querySelectorAll('.task-dialog .version-pick li:not([data-linked]):not([hidden]) input')].map(i => i.disabled) })`);
    await click('.task-dialog [data-cancel]');
  } finally {
    await ev(`(window.user = window.__realUser, window.church = window.__realChurch), 'ok'`);
  }
  ok(memberV.linked.length === 3 && memberV.linked.every(x => x === 'true|true') && memberV.offered.every(Boolean),
    "link: a member can't untick or tick songs someone else added", JSON.stringify(memberV));
  // Link versions: the linked songs come first, ticked, this one at the top; untick the short one to unlink it
  await click('#dialog .version-info [onclick^="linkVersionsDialog"]');
  await until(`!!document.querySelector('.task-dialog .version-pick li[data-linked]')`, 'the Link versions window again', 8000);
  const linkedV = await ev(`[...document.querySelectorAll('.task-dialog .version-pick li[data-linked] input')].map(i => i.value + '|' + i.checked + '|' + i.disabled)`);
  ok(linkedV.length === 3 && linkedV[0] === `${vEn}|true|false` && linkedV.every(x => x.endsWith('|true|false')), 'link: the linked songs come first, ticked, this song at the top', JSON.stringify(linkedV));
  await click(`.task-dialog .version-pick input[value="${vShort}"]`);
  const unlinkLabelV = await ev(`document.querySelector('.task-dialog [type="submit"]').textContent`);
  ok(unlinkLabelV === 'Save: unlink 1', 'unlink: the button says "Save: unlink 1"', unlinkLabelV);
  await click('.task-dialog [type="submit"]');
  await until(`/Saved: unlinked one song/.test(document.querySelector('.task-dialog .task-body')?.textContent || '')`, 'the unlink', 8000);
  await click('.task-dialog [type="submit"]'); // Close
  groupsV = await serverGroupsUntil(g => g.length === 1 && Object.keys(g[0].songs).length === 2 && !(vShort in g[0].songs), 'the unlink on the server');
  ok(true, 'unlink: unticking the song takes it out of the group on the server');
  await until(`document.querySelector('#song .version-pill')?.textContent.trim() === '1 other version'`, 'the pill after the unlink', 8000);
  ok(true, 'unlink: the pill says "1 other version"');
  await ev(`document.querySelector('#dialog .close-x, #dialog [aria-label="Close"]')?.click(), 'ok'`);
  // two devices offline each linked the song: it says so, and Join them makes one group
  const twin = `v-${tv}-twin`;
  const twinPut = await req('PUT', `${DB}/${twin}`, { _id: twin, songs: { [vEn]: 'u-alice', [vDup]: 'u-alice' }, added: tv, addedBy: 'u-alice', edited: tv, editedBy: 'u-alice' });
  if (twinPut.status === 201) made.push(twin);
  await until(`!!document.querySelector('#song .version-overlap:not([hidden]) [onclick^="joinVersionGroups"]')`, 'the two-groups note', 15000);
  ok(true, 'two groups: a song in two groups says so and offers to join them');
  await click('#song .version-overlap [onclick^="joinVersionGroups"]');
  groupsV = await serverGroupsUntil(g => g.length === 1 && Object.keys(g[0].songs).length === 3, 'one joined group on the server');
  ok([vEs, vEn, vDup].every(id => id in groupsV[0].songs), 'two groups: Join them leaves one group with every song, and deletes the other', JSON.stringify(groupsV.map(g => g._id)));
  await until(`document.querySelector('#song .version-pill')?.textContent.trim() === '2 other versions' && document.querySelector('#song .version-overlap').hidden`, 'the pill after the join', 8000);
  // Find versions (editors): Song tools in the menu under your name opens its card on the home page; then each
  // suggestion on its own; Link the one with the short song
  await click('#username_legend');
  ok(await ev(`!!document.querySelector('#account_menu [data-open="songTools"]')?.getClientRects().length && !document.querySelector('#account_menu [data-open="findVersions"]')`),
    'song tools: one item in the menu under your name, for an editor');
  await click('#account_menu [data-open="songTools"]');
  await until(`['', '#'].includes(location.hash) && !document.getElementById('songTools').classList.contains('closed')`, 'the Song tools card', 8000);
  await sleep(500);
  await click('#songTools [onclick="findVersions()"]');
  await until(`/Duplicate category/.test(document.querySelector('.task-dialog .task-body')?.textContent || '')`, 'the Find versions window', 10000);
  await click('.task-dialog [type="submit"]'); // Start
  let foundShort = false;
  for (let step = 0; step < 30; step++) {
    await until(`!!document.querySelector('.task-dialog .version-pick, .task-dialog [type="submit"]')`, 'a suggestion', 8000);
    const body = await ev(`document.querySelector('.task-dialog .task-body')?.textContent || ''`);
    if (!/ of \d+/.test(body)) break; // the end
    if (body.includes(`${RUN} Lives (short)`)) {
      foundShort = true;
      ok(/the same title/.test(body) && body.includes(`${RUN} Lives`), 'find versions: suggests the short song with the one it has the same title as', body.slice(0, 200));
      await click('.task-dialog [type="submit"]'); // Link
    } else {
      await click('.task-dialog [data-skip]');
    }
    await sleep(400);
  }
  ok(foundShort, 'find versions: the short song is suggested');
  groupsV = await serverGroupsUntil(g => g.length === 1 && vShort in g[0].songs, 'the helper link on the server');
  ok(Object.keys(groupsV[0].songs).length === 4, 'find versions: Link joins it to the existing group (one group, four songs)', JSON.stringify(groupsV[0].songs));
  await ev(`document.querySelector('.task-dialog [type="submit"]')?.click(), 'ok'`); // Close
  await sleep(400);

  // ---- two languages in a presentation (#90): the Spanish song with its three English versions ----
  await go(`#${vBook}`, `window.songbook?._id === ${JSON.stringify(vBook)}`, 'the versions book');
  await ev(`location.hash = '#${vBook}?present', 'ok'`);
  await until(`document.getElementById('presentation')?.contentWindow?.window?.songbook?.songs?.length === 4`, 'the versions presentation', 15000);
  await ev(`document.getElementById('presentation').contentWindow.presentationReady.then(() => 'ok')`); // its "Presenting" slide is up
  const PF = `document.getElementById('presentation').contentWindow`;
  const presKey = k => ev(`${PF}.document.dispatchEvent(new (${PF}.KeyboardEvent)('keydown', { key: ${JSON.stringify(k)}, bubbles: true })), 'ok'`);
  const sent90 = await ev(`(() => { const s = ${PF}.window.songbook.songs.find(x => x.id === ${JSON.stringify(vEs)}); return { langs: s.langs, versions: (s.versions || []).map(v => v.lang) }; })()`);
  ok(sent90.langs.join() === 'es' && sent90.versions.join() === 'en,en,en', 'two languages: the presentation gets the Spanish song with its three English versions', JSON.stringify(sent90));
  await presKey(' '); // the first song: the Spanish one
  await sleep(300);
  const slide90 = () => ev(`(() => { const s = ${PF}.document.getElementById('cur_slide'), b = s.querySelector('.second-lang');
    return { id: ${PF}.current_song.id, lang: b ? b.lang : '', second: b ? b.textContent : '', fits: !${PF}.overflows(s), size: parseFloat(getComputedStyle(s.querySelector('.content')).fontSize) }; })()`);
  const alone90 = await slide90();
  await presKey('v');
  let two90 = await slide90();
  ok(alone90.id === vEs && !alone90.second && two90.lang === 'en' && /Christ is living/.test(two90.second) && two90.fits,
    'v: the English version under the Spanish part, and the slide still fits', JSON.stringify([alone90, two90]));
  await ev(`${PF}.toggleHelp(), 'ok'`);
  await sleep(300);
  const rows90 = await ev(`(() => { const box = ${PF}.document.getElementById('langRows');
    return { langs: [...box.querySelectorAll('input[name="secondLang"]')].map(i => i.value + (i.checked ? '*' : '')), versions: box.querySelectorAll('input[name="secondPick"]').length,
      key: [...${PF}.document.querySelectorAll('#helpKeys kbd')].some(k => k.textContent === 'v') }; })()`);
  ok(rows90.langs.join() === ',en*,es','panel: a Second language row (None, English, Spanish), English picked', JSON.stringify(rows90));
  ok(rows90.versions === 3 && rows90.key, 'panel: the three English versions to pick from, and v in the keys list', JSON.stringify(rows90));
  await ev(`${PF}.document.querySelectorAll('#langRows input[name="secondPick"]')[1].click(), ${PF}.hideHelp(), 'ok'`);
  const picked90 = await slide90();
  ok(/Hallelujah/.test(picked90.second) && picked90.fits, 'panel: picking another English version shows that one', JSON.stringify(picked90));
  const cycle90 = [];
  for (let i = 0; i < 3; i++) { await presKey('v'); cycle90.push((await slide90()).second ? 'two' : 'one'); }
  ok(cycle90.join() === 'two,one,two', 'v goes through the versions, then none, then back to the first', JSON.stringify(cycle90));
  await ev(`${PF}.setSecondLang(''), 'ok'`);
  // the words fit again when the window changes size (once, a moment later), as on a phone that's turned
  await ev(`(() => { const f = ${PF}; f.fitCount = 0; const was = f.scaleText; f.scaleText = function () { f.fitCount++; return was.apply(this, arguments); }; return 'ok'; })()`);
  // wait for the frame to take the new size and fit once (a fixed 900 ms was sometimes too short), then
  // a little longer, so a second fit for the same resize would still be counted
  await send('Emulation.setDeviceMetricsOverride', { width: 420, height: 800, deviceScaleFactor: 1, mobile: false });
  await until(`${PF}.document.getElementById('cur_slide').clientWidth === 420 && ${PF}.fitCount >= 1`, 'the slide to fit the narrow window', 8000).catch(() => {});
  await sleep(600);
  const resized90 = await ev(`({ fits: !${PF}.overflows(${PF}.document.getElementById('cur_slide')), count: ${PF}.fitCount, width: ${PF}.document.getElementById('cur_slide').clientWidth })`);
  await send('Emulation.clearDeviceMetricsOverride');
  await until(`${PF}.document.getElementById('cur_slide').clientWidth !== 420 && ${PF}.fitCount >= 2`, 'the slide to fit the full window', 8000).catch(() => {});
  await sleep(600);
  const back90 = await ev(`({ fits: !${PF}.overflows(${PF}.document.getElementById('cur_slide')), count: ${PF}.fitCount })`);
  ok(resized90.width === 420 && resized90.fits && resized90.count === 1 && back90.fits && back90.count === 2, 'resize: the slide is fitted again, once each time', JSON.stringify([resized90, back90]));
  await go(`#${vBook}`, `!document.getElementById('presentation')`, 'leaving the presentation');
  // right to left on a slide: an Arabic title stays on the right, and long Arabic lines fit inside the slide
  await ev(`location.hash = '#${langBook}?present', 'ok'`);
  await until(`document.getElementById('presentation')?.contentWindow?.window?.songbook?.songs?.length === 4`, 'the languages presentation', 15000);
  await ev(`document.getElementById('presentation').contentWindow.presentationReady.then(() => 'ok')`);
  const arTitle = await ev(`${PF}.titleHtml('ترنيمة')`);
  ok(arTitle.includes('dir="rtl"'), 'an Arabic title reads right to left, like the lines', arTitle);
  await presKey(' ');
  for (let i = 0; i < 5 && (await ev(`${PF}.current_song.id`)) !== arId; i++) await presKey('PageDown');
  const arFit = await ev(`(() => { const d = ${PF}.document, s = d.getElementById('cur_slide'), box = s.getBoundingClientRect();
    return [...s.querySelectorAll('line[dir="rtl"]')].map(l => { const r = d.createRange(); r.selectNodeContents(l); const b = r.getBoundingClientRect(); return b.left >= box.left - 1 && b.right <= box.right + 1; }); })()`);
  ok(arFit.length === 1 && arFit.every(Boolean), "the Arabic line fits inside the slide (it used to run off the left edge)", JSON.stringify(arFit));
  await go(`#${langBook}`, `!document.getElementById('presentation')`, 'leaving the presentation');
  // ---- Find Spanish songs (#90): spotting Spanish from the words, then Tag all and one at a time ----
  const looks = await ev(`(() => { const S = (title, ...parts) => ({ title, content: parts.map(p => [{ type: p[0] }, p.slice(1)]) });
    return [
      S('Tu Amor', ['verse', 'Señor, tu amor es grande', 'Tu gracia me sostiene cada día'], ['chorus', 'Te alabo, oh Dios, con todo mi corazón']),
      S('Mi Rey', ['verse', 'Senor tu eres mi rey', 'Te adoro con mi vida']),
      S('Cuan', ['verse', '<c>G</c>Cuan grande es <c>D</c>Él', '¿Quién como tú, Señor?']),
      S('Holy', ['verse', 'You are holy, You are good', 'Your love will never fail'], ['chorus', 'Santo, santo eres tú, Señor', 'Tu amor nunca fallará']),
      S('Lines', ['verse', 'Holy, holy, holy is the Lord', 'Santo, santo, santo es el Señor']),
      S('Hands', ['verse', 'We lift our hands to praise Your name', 'Lord You are faithful in all of Your ways']),
      S('Cristo Vive', ['verse', 'Christ is living, He has risen', 'Death has lost its sting today']),
      S('Sounds', ['verse', 'la la la']),
      S('Angels', ['verse', 'Angels we have heard on high'], ['chorus', 'Gloria in excelsis Deo', 'Gloria in excelsis Deo']),
      S('Roi', ['verse', "Je t'aime Seigneur, tu es mon roi", 'Que ta gloire remplisse la terre']),
    ].map(doc => { const r = spanishLook(doc); return r.look + (r.clear ? '!' : ''); }); })()`);
  ok(JSON.stringify(looks) === JSON.stringify(['es!', 'es!', 'es!', 'es,en', 'es,en', '', '', '', '', '']),
    'spanish: Spanish with or without accents and chords is clear; part Spanish, part English is both; English, "la la la", Latin and French are not Spanish', JSON.stringify(looks));
  const ts = Date.now(), esClear = `s-${ts}-esclear`, esMixed = `s-${ts}-esmixed`, esEnglish = `s-${ts}-esenglish`, esDone = `s-${ts}-esdone`;
  const songEs = (docId, title, parts, extra = {}) => req('PUT', `${DB}/${docId}`, { _id: docId, title, authors: [''], scripture_ref: [''], introduction: '',
    key: 'G', categories: [''], cclis: false, copyright: '', yt: '', chords: '', content: parts.map(([type, ...lines]) => [{ type }, lines]),
    added: ts, addedBy: 'u-eddie', edited: ts, editedBy: 'u-eddie', ...extra });
  const madeEs = [
    [esClear, await songEs(esClear, `${RUN} Grande`, [['verse', 'Señor, tu amor es grande', 'Tu gracia me sostiene'], ['chorus', 'Te alabo, oh Dios, con todo mi corazón']])],
    [esMixed, await songEs(esMixed, `${RUN} Santo`, [['verse', 'You are holy, You are good', 'Your love will never fail'], ['chorus', 'Santo, santo eres tú, Señor', 'Tu amor nunca fallará']])],
    [esEnglish, await songEs(esEnglish, `${RUN} Hands`, [['verse', 'We lift our hands to praise Your name', 'Lord You are faithful in all of Your ways']])],
    [esDone, await songEs(esDone, `${RUN} Gracias`, [['verse', 'Gracias Señor por tu amor', 'Gracias por la cruz y tu bondad']], { langs: ['es'] })],
  ];
  madeEs.forEach(([docId, r]) => r.status === 201 && made.push(docId));
  ok(madeEs.every(([, r]) => r.status === 201), 'spanish: test songs are made');
  await until(`db.get('${esDone}').then(() => true, () => false)`, 'the Spanish test songs to reach this browser', 20000);
  const offeredEs = await ev(`allLiveSongs().then(songs => spanishSuggestions(songs).map(f => f.song._id))`);
  ok(offeredEs.includes(esClear) && offeredEs.includes(esMixed) && !offeredEs.includes(esEnglish) && !offeredEs.includes(esDone),
    'spanish: offers the Spanish and the part Spanish songs, not the English one or one already tagged Spanish', JSON.stringify(offeredEs.filter(i => i.startsWith(`s-${ts}-`))));
  ok(!['s-eddie-1', 's-vera-1', 's-vic-1'].some(i => offeredEs.includes(i)), 'spanish: the seeded "la la la" songs are not offered');
  // editors only: Song tools (the menu item and its card), and the helper itself
  await click('#username_legend');
  await click('#account_menu [data-open="songTools"]');
  await until(`['', '#'].includes(location.hash) && !document.getElementById('songTools').classList.contains('closed')`, 'the Song tools card', 8000);
  await sleep(500);
  ok(await ev(`!!document.querySelector('#songTools [onclick="findSpanishSongs()"]')?.getClientRects().length`), 'song tools: the card has Find Spanish songs, for an editor');
  const memberEs = await ev(`(async () => { const html = document.documentElement, was = window.church; html.classList.remove('churchEditor');
    const hidden = !document.querySelector('#account_menu [data-open="songTools"]').getClientRects().length && !document.getElementById('songTools').getClientRects().length;
    window.church = { ...was, editor: false }; await findSpanishSongs(); await findVersions(); const opened = !!document.querySelector('.task-dialog');
    window.church = was; html.classList.add('churchEditor'); return { hidden, opened }; })()`);
  ok(memberEs.hidden && !memberEs.opened, 'song tools: the menu item and the card are hidden for a member, and the helpers open nothing for one', JSON.stringify(memberEs));
  await click('#songTools [onclick="findSpanishSongs()"]');
  await until(`!!document.querySelector('.task-dialog [data-tag-all]')`, 'the Find Spanish songs window', 10000);
  ok(/Nothing is saved unless you press Tag/.test(await ev(`document.querySelector('.task-dialog .task-body').textContent`)), 'find spanish: says nothing is saved without Tag');
  // Tag all: one confirm with the count; only this run's clear song stays ticked
  await click('.task-dialog [data-tag-all]');
  await until(`!!document.querySelector('.task-dialog .spanish-pick')`, 'the Tag all confirm', 8000);
  const pickEs = await ev(`(() => { const boxes = [...document.querySelectorAll('.task-dialog .spanish-pick input')];
    boxes.filter(b => b.value !== '${esClear}').forEach(b => { b.checked = false; });
    boxes[0].closest('ul').dispatchEvent(new Event('change', { bubbles: true }));
    return { ids: boxes.map(b => b.value), button: document.querySelector('.task-dialog [type="submit"]').textContent }; })()`);
  ok(pickEs.ids.includes(esClear) && !pickEs.ids.includes(esMixed) && pickEs.button === 'Tag 1 song as Spanish',
    'tag all: the confirm lists the clear Spanish song (not the part English one) and the button counts what will change', JSON.stringify(pickEs));
  await click('.task-dialog [type="submit"]');
  await until(`/Tagged 1 song as Spanish/.test(document.querySelector('.task-dialog .task-body')?.textContent || '')`, 'the Tag all', 15000);
  let clearDoc = {};
  for (let tries = 0; tries < 60 && !clearDoc.langs; tries++) { clearDoc = (await req('GET', `${DB}/${esClear}`)).json || {}; if (!clearDoc.langs) await sleep(250); }
  const clearHistory = (await req('GET', `${DB}/_all_docs?startkey=%22h-${esClear}%7C%22&endkey=%22h-${esClear}%7C%EF%BF%B0%22`)).json?.rows || [];
  clearHistory.forEach(row => made.push(row.id));
  ok(JSON.stringify(clearDoc.langs) === '["es"]' && clearDoc.editedBy === 'u-alice' && clearHistory.length === 1,
    'tag all: the song is saved as Spanish the normal way (saved by alice, the old version kept)', JSON.stringify({ langs: clearDoc.langs, by: clearDoc.editedBy, kept: clearHistory.length }));
  // one at a time: the part English song comes with both picked and lines of each; Tag it, Skip the others
  await click('.task-dialog [type="submit"]'); // One at a time
  let sawMixed = null;
  for (let step = 0; step < 40; step++) {
    await until(`!!document.querySelector('.task-dialog [type="submit"]')`, 'a Spanish suggestion', 8000);
    const text = await ev(`document.querySelector('.task-dialog .task-body')?.textContent || ''`);
    if (!/ of \d+/.test(text)) break;
    if (text.includes(`${RUN} Santo`)) {
      sawMixed = await ev(`({ look: document.querySelector('.task-dialog input[name="look"]:checked')?.value,
        words: document.querySelector('.task-dialog .history-version').textContent, buttons: [...document.querySelectorAll('.task-dialog .task-buttons .btn')].map(b => b.textContent) })`);
      await click('.task-dialog [type="submit"]'); // Tag
    } else {
      await click('.task-dialog [data-skip]');
    }
    await sleep(300);
  }
  ok(sawMixed?.look === 'es,en' && /Your love/.test(sawMixed.words) && /Santo/.test(sawMixed.words) && JSON.stringify(sawMixed.buttons) === '["Stop","Skip","Tag"]',
    'one at a time: the part English song shows lines of each, Spanish and English picked, and Stop, Skip, Tag', JSON.stringify(sawMixed));
  let mixedDoc = {};
  for (let tries = 0; tries < 60 && !mixedDoc.langs; tries++) { mixedDoc = (await req('GET', `${DB}/${esMixed}`)).json || {}; if (!mixedDoc.langs) await sleep(250); }
  ((await req('GET', `${DB}/_all_docs?startkey=%22h-${esMixed}%7C%22&endkey=%22h-${esMixed}%7C%EF%BF%B0%22`)).json?.rows || []).forEach(row => made.push(row.id));
  ok(JSON.stringify(mixedDoc.langs) === '["es","en"]', 'one at a time: Tag saves Spanish and English', JSON.stringify(mixedDoc.langs));
  const endEs = await ev(`document.querySelector('.task-dialog .task-body')?.textContent || ''`);
  ok(/^Tagged 2 songs \(1 Spanish only, 1 Spanish and English\)(, skipped \d+)?\./.test(endEs), 'one at a time: the end counts what was tagged (Tag all too) and skipped', endEs);
  await click('.task-dialog [type="submit"]'); // Close
  ok(await ev(`JSON.parse(localStorage.getItem('spanishSkips.' + window.dbName) || '[]').every(i => !i.startsWith('s-${ts}-'))`), 'one at a time: skips are kept on this device, tagged songs are not among them');
  await sleep(400);

  // ---- the Words, Chords, Music switch under a song's title (#175) ----
  {
    const sid = `s-${now}-sw1`, sid2 = `s-${now}-sw2`, bid = `sb-${now}-sw`;
    const chordy = id => ({ _id: id, title: `${RUN} Chordy`, authors: ['UX Author'], scripture_ref: [''], introduction: '', key: 'G', categories: [''],
      cclis: false, copyright: '', yt: '', chords: 'chords', search: `t:${RUN} Chordy\0`,
      content: [[{ type: 'verse' }, ['<c>G</c>Amazing <c>C</c>grace, how sweet']]], added: now, addedBy: 'u-alice', edited: now, editedBy: 'u-alice' });
    const plain = { ...chordy(sid2), title: `${RUN} Plain`, chords: '', search: `t:${RUN} Plain\0`, content: [[{ type: 'verse' }, ['Just words here']]] };
    const rs = [await req('PUT', `${DB}/${sid}`, chordy(sid)), await req('PUT', `${DB}/${sid2}`, plain),
      await req('PUT', `${DB}/${bid}`, { _id: bid, title: `${RUN} Switch Book`, songrefs: [{ id: sid, status: 'n' }, { id: sid2, status: 'n' }],
        added: now, addedBy: 'u-alice', edited: now, editedBy: 'u-alice' })];
    [sid, sid2, bid].forEach((docId, i) => rs[i].status === 201 && made.push(docId));
    await until(`db.get('${bid}').then(() => true, () => false)`, 'the switch test songbook to reach this browser', 20000);
    const openSong = id => go(`#${bid}&${id}`, `document.querySelector('#song .song-card')?.dataset.id === '${id}'`, 'the song');
    const shows = () => ev(`[...document.querySelectorAll('#song .song-show button')].filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.show).join()`);
    const chordsShown = () => ev(`!document.getElementById('song').classList.contains('nochords')`);
    const note = () => ev(`(() => { const n = document.querySelector('#song .song-show-note'); return n && !n.hidden ? n.textContent : ''; })()`);
    // The choice is kept on this device for this person (localStorage), never in the profile (#175)
    const saved = () => ev(`localStorage.getItem(window.user._id + 'showSongAs') || ''`);
    const profileRev = async () => (await req('GET', `${DB}/u-alice`)).json?._rev;
    await ev(`localStorage.removeItem(window.user._id + 'showSongAs'), 'ok'`); // start the way someone who never picked does

    await openSong(sid);
    const row = await ev(`(() => { const r = document.querySelector('#song .song-card song .song-show-row'); return { labels: [...document.querySelectorAll('#song .song-show button')].map(b => b.textContent.trim()),
      first: r?.previousElementSibling === null, switchInKeyList: !!document.getElementById('chordSwitch') || !!document.querySelector('#keyToggleFilter .switch') }; })()`);
    ok(JSON.stringify(row.labels) === '["Words","Chords","Music"]' && row.first, 'the switch: Words, Chords, Music, first thing under the song title', JSON.stringify(row));
    ok(!row.switchInKeyList, 'the switch: the Chords switch is gone from the Key list');
    ok(await shows() === 'words' && !await chordsShown(), 'the switch: someone who never picked sees Words, chords hidden');
    const revBefore = await profileRev();
    await click('#song .song-show [data-show="chords"]');
    ok(await shows() === 'chords' && await chordsShown() && await saved() === 'chords', 'the switch: Chords shows the chords and is kept on this device', `${await shows()} ${await saved()}`);
    await sleep(1500);
    ok(await profileRev() === revBefore, 'the switch: picking never saves the profile', `${revBefore} ${await profileRev()}`);

    await openSong(sid2);
    const nc = await ev(`(() => { const b = document.querySelector('#song .song-show [data-show="chords"]'); return { disabled: b.getAttribute('aria-disabled'), title: b.title }; })()`);
    ok(nc.disabled === 'true' && /no chords/.test(nc.title) && await shows() === 'words', 'the switch: a song with no chords greys out Chords and shows Words', JSON.stringify(nc));
    await click('#song .song-show [data-show="chords"]');
    ok(await shows() === 'words' && await saved() === 'chords', 'the switch: tapping the greyed Chords does nothing, and the saved choice stays Chords');
    await openSong(sid);
    ok(await shows() === 'chords' && await chordsShown(), 'the switch: the choice carries to the next song that has chords');

    await click('#song .song-show [data-show="music"]');
    ok(await shows() === 'music' && await note() === 'No music for this song. Showing chords.' && await chordsShown() && await saved() === 'music',
      'the switch: Music on a song with no music shows its chords with a quiet line, and is saved', `${await shows()} | ${await note()}`);
    await openSong(sid2);
    ok(await note() === 'No music for this song. Showing words.' && !await chordsShown(), 'the switch: the same on a song with no chords says it shows words', await note());
    await openSong(sid);
    await click('#song .song-show [data-show="words"]');
    ok(await note() === '' && await shows() === 'words' && !await chordsShown(), 'the switch: Words hides the chords and the line');

    // a key picked in Words shows the chords for this song only, and nothing else undoes that (the star saves the profile too)
    await click('#keyToggle');
    await click('#keyToggleContainer .transpose-keys a:not(.selected)');
    ok(await shows() === 'chords' && await chordsShown() && await saved() === 'words', 'the Key list: picking a key in Words shows chords for this song, not saved', `${await shows()} ${await saved()}`);
    await click('#song .star');
    await sleep(1500);
    ok(await shows() === 'chords' && await chordsShown(), 'the switch: starring the song (a profile save) does not undo that');
    await click('#song .star'); // star off again

    // each device keeps its own choice: a profile saved elsewhere, even one an earlier test build left a
    // showSongAs on, doesn't change what this device shows
    await click('#song .song-show [data-show="words"]');
    const profile = (await req('GET', `${DB}/u-alice`)).json;
    const put = await req('PUT', `${DB}/u-alice`, { ...profile, showSongAs: 'music' });
    await until(`window.user._rev === '${put.json?.rev}'`, 'the profile saved elsewhere to sync down', 15000);
    await sleep(400);
    ok(await shows() === 'words' && !await chordsShown() && await saved() === 'words', 'the switch: a profile saved on another device does not change this device\'s choice', `${await shows()} ${await saved()}`);
    const { showSongAs: _left, ...cleanProfile } = (await req('GET', `${DB}/u-alice`)).json;
    await req('PUT', `${DB}/u-alice`, cleanProfile); // the profile as it was

    // Settings: the same choice
    await go('#', `!!document.getElementById('username_legend')`, 'home');
    await click('#username_legend');
    await click('#account_menu [data-open="appSettings"]');
    await sleep(500);
    const setting = () => ev(`[...document.querySelectorAll('#show_song_as button')].filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.show).join()`);
    ok(await setting() === 'words', 'settings: "When I open a song, show" has the saved choice pressed', await setting());
    await click('#show_song_as [data-show="chords"]');
    ok(await setting() === 'chords' && await saved() === 'chords', 'settings: picking Chords there saves it', `${await setting()} ${await saved()}`);
    await openSong(sid);
    ok(await shows() === 'chords' && await chordsShown(), 'settings: the next song opens as Chords');

    // the editor has no switch and never shows music, whatever was picked
    await click('#song .song-show [data-show="music"]');
    await go(`#${bid}&${sid}?edit`, `!!document.querySelector('#song .edit_buttons') && document.getElementById('song').classList.contains('edit')`, 'the song editor');
    const ed = await ev(`(() => { const r = document.querySelector('#song .song-show-row'); return { rowShown: !!r && r.getClientRects().length > 0, music: document.getElementById('song').classList.contains('music') }; })()`);
    ok(!ed.rowShown && !ed.music, 'the editor: no Words, Chords, Music switch, and no music', JSON.stringify(ed));
    await go(`#${bid}&${sid}`, `document.querySelector('#song .song-card')?.dataset.id === '${sid}' && !document.querySelector('#song .edit_buttons')`, 'the song after the editor');
    ok(await ev(`!!document.querySelector('#song .song-show-row')?.getClientRects().length`) && await shows() === 'music', 'the switch: back from the editor it is there again, as picked');
    await ev(`localStorage.removeItem(window.user._id + 'showSongAs'), 'ok'`); // leave this device as it was
  }

  // ---- a phone: the swipe tip, once; the + menu turns into × ----
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await ev(`localStorage.removeItem('yCantaSwipeHint'), 'ok'`);
  await go(`#${bookId}&${songId}`, `!!document.querySelector('#song .song-card')`, 'the song on a phone');
  await sleep(1200);
  const tip1 = await ev(`[...document.querySelectorAll('.notyf__toast')].some(t => t.textContent.includes('swipe sideways'))`);
  await closeNotices();
  await go(`#${bookId}`, `!!document.querySelector('#songbook_content li')`, 'the book on a phone');
  await go(`#${bookId}&${songId}`, `!!document.querySelector('#song .song-card')`, 'the song again on a phone');
  await sleep(1200);
  const tip2 = await ev(`[...document.querySelectorAll('.notyf__toast')].some(t => t.textContent.includes('swipe sideways'))`);
  ok(tip1 && !tip2, 'phone: the first song opened says you can swipe, only once', JSON.stringify({ tip1, tip2 }));
  await go(`#${bookId}`, `!!document.querySelector('#songbook_content li')`, 'the book on a phone');
  const toggle = '#songList .float-menu-toggle button';
  await click(toggle);
  const fab = await ev(`(() => { const b = document.querySelector(${JSON.stringify(toggle)}); return { turned: b.classList.contains('icon-rotate'), plus: b.querySelector('svg.icon')?.dataset.icon }; })()`);
  ok(fab.turned && fab.plus === 'plus', 'phone: the + button opens its menu and turns into ×', JSON.stringify(fab));
  await iconOk('the + menu on a phone');
} catch (err) {
  ok(false, 'the test ran to the end', err.message);
} finally {
  ok(pageErrors.length === 0, 'no page errors', pageErrors.join(' | ').slice(0, 600));
  for (const docId of made) {
    const doc = (await req('GET', `${DB}/${encodeURIComponent(docId)}`)).json;
    if (doc?._rev) await req('DELETE', `${DB}/${encodeURIComponent(docId)}?rev=${doc._rev}`);
  }
  try { ws?.close(); } catch { /* gone */ }
  browser.kill();
  server?.close();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* the browser may still hold it */ }
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
}
