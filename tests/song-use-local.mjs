// Song use (songuse.js) against the LOCAL test CouchDB only: the look timer (glances, looks, use, time behind another
// window or with nobody touching it), saving into su-<name>-<year> on the server, and Admin's Song use groups.
// Seed first: node database/seed-local-church.mjs. usage: node tests/song-use-local.mjs [screenshot.png]
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = normalize(fileURLToPath(new URL('..', import.meta.url))).replace(/[\\/]$/, '');
const SHOT = process.argv[2];
const APP = 'http://localhost:8765';
const CDP_PORT = 9342;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const ok = (cond, what, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${what}${detail ? `  (${detail})` : ''}`); if (!cond) failed++; };

async function req(method, path, body, who = 'alice') {
  const res = await fetch('http://127.0.0.1:5984/church_a' + path, { method,
    headers: { Authorization: 'Basic ' + Buffer.from(`${who}:local-test-${who}`).toString('base64'), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
async function putDoc(doc, who = 'alice') {
  const old = await req('GET', '/' + encodeURIComponent(doc._id));
  if (old.json?._rev) doc._rev = old.json._rev;
  return req('PUT', '/' + encodeURIComponent(doc._id), doc, who);
}
async function delDoc(id) {
  const old = await req('GET', '/' + encodeURIComponent(id));
  if (old.json?._rev) await req('DELETE', `/${encodeURIComponent(id)}?rev=${old.json._rev}`);
}
const now = new Date();
const year = now.getFullYear();
const dayNum = d => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 1)) / 86400000) + 1;
const today = dayNum(now);
// Days before today in this year. In the first half of January some of them fall on day 1 together, so the checks
// that count different days are skipped then (they say so) instead of failing.
const ago = n => Math.max(1, today - n);
const early = today <= 15;
const okLater = (cond, what, detail) => early ? console.log(`SKIP  ${what}  (early January: too few days this year)`) : ok(cond, what, detail);

// Test songs and records: who opened what
const song = (id, title, extra = {}) => ({ _id: id, title, addedBy: 'u-alice', editedBy: 'u-alice', added: Date.now(), edited: Date.now(),
  authors: [''], scripture_ref: [''], introduction: '', key: 'G', categories: [], cclis: false, yt: '', chords: '', copyright: '',
  content: [[{ type: 'verse' }, [['la la la']]]], ...extra });
const TEST_DOCS = ['s-weekly-1', 's-look-1', 's-old-1', 's-never-1', 's-fav-1', 's-prior-1', 'sb-old-1', `su-vera-${year}`, `su-eddie-${year}`, `su-vera-${year - 1}`, `su-alice-${year}`];
for (const id of TEST_DOCS) await delDoc(id);
await putDoc(song('s-old-1', 'Old Songbook Song'));
await putDoc(song('s-look-1', 'Looked At Song'));
await putDoc(song('s-weekly-1', 'Weekly Song'));
await putDoc(song('s-never-1', 'Never Opened Song', { categories: ['Needs Work'] }));
await putDoc(song('s-fav-1', 'Favorite Song'));
await putDoc(song('s-prior-1', 'Last Year Song'));
await putDoc({ _id: 'sb-old-1', title: 'Old Book', addedBy: 'u-alice', editedBy: 'u-alice', added: Date.UTC(2024, 3, 1), edited: Date.UTC(2024, 3, 1),
  songrefs: [{ id: 's-old-1', status: 'n' }] });
await putDoc({ _id: `su-vera-${year}`, user: 'u-vera', year, songs: { 's-eddie-1': { l: [ago(3)], u: [] }, 's-vic-1': { l: [ago(2)], u: [] }, 's-look-1': { l: [ago(4)], u: [] } } }, 'vera');
await putDoc({ _id: `su-eddie-${year}`, user: 'u-eddie', year, songs: { 's-eddie-1': { l: [ago(5), ago(1)], u: [ago(1)] },
  // one person presents it every week, and nobody else opens it: still a song the church uses a lot
  's-weekly-1': { l: [ago(15), ago(8), ago(1)], u: [ago(15), ago(8), ago(1)], p: [ago(15), ago(8), ago(1)] } } }, 'eddie');
await putDoc({ _id: `su-vera-${year - 1}`, user: 'u-vera', year: year - 1, songs: { 's-prior-1': { l: [100], u: [] } } }, 'vera');
await putDoc({ _id: 'u-vera', name: 'vera', fav_sbs: [], fav_songs: ['s-fav-1'] }, 'vera');
const aliceBefore = (await req('GET', '/u-alice')).json;

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = createServer((rq, rs) => {
  let path = normalize(decodeURIComponent(new URL(rq.url, APP).pathname)).replace(/^([\\/])+/, '') || 'index.html';
  const file = join(ROOT, path);
  if (!file.startsWith(ROOT) || !existsSync(file) || statSync(file).isDirectory()) { rs.writeHead(404); rs.end(); return; }
  rs.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  rs.end(readFileSync(file));
});
await new Promise((r, j) => { server.on('error', j); server.listen(8765, '127.0.0.1', r); });

const browserPath = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const profile = mkdtempSync(join(tmpdir(), 'ycanta-songuse-'));
const browser = spawn(browserPath, [`--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--no-default-browser-check', '--window-size=1200,900', '--headless=new', '--mute-audio', 'about:blank'], { stdio: 'ignore' });

let ws, id = 0;
const pending = new Map();
const pageErrors = [];
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pending.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
for (let t = 0; t < 50 && !ws; t++) {
  try {
    const page = (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json()).find(p => p.type === 'page');
    if (page) {
      ws = new WebSocket(page.webSocketDebuggerUrl);
      await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
      ws.onmessage = e => {
        const m = JSON.parse(e.data);
        if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
        else if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
        else if (m.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true });
      };
    }
  } catch {}
  if (!ws) await sleep(200);
}
const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const until = async (expr, what, ms = 15000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await ev(expr).catch(() => false)) return true; await sleep(150); }
  throw new Error('timed out waiting for ' + what);
};
const tally = () => ev(`(() => { const k = Object.keys(localStorage).find(k => k.startsWith('songUse:')); return k ? JSON.parse(localStorage.getItem(k)).days[localDay()] || {} : {}; })()`);
const skew = ms => ev(`window.__skew = (window.__skew || 0) + ${ms}; 'ok'`);

try {
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true }); // headless has no window to be in front
  await send('Network.setBlockedURLs', { urls: ['*ycanta.canaanf.org*', '*login.ycanta.com*', '*demo.ycanta.com*', '*youtube.com*', '*script.google.com*', '*ipapi.co*'] });
  // A clock the test can move forward: Date.now plus a skew (nothing else in the test needs real time to jump)
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const real = Date.now.bind(Date); Date.now = () => real() + (window.__skew || 0); })();` });
  await send('Page.navigate', { url: APP + '/#login' });
  await until(`!!document.getElementById('db_select')`, 'sign-in page');
  await ev(`localStorage.setItem('databases', JSON.stringify({ 'church_a(remote)': { name: 'church_a(remote)', type: 'remote', url: 'http://localhost:5984/church_a' } })); localStorage.setItem('defaultdbName', 'church_a(remote)'); 'ok'`);
  await send('Page.reload');
  await until(`[...document.querySelectorAll('#db_select option')].some(o => o.value === 'church_a(remote)')`, 'church list');
  await ev(`(() => { const s = document.getElementById('db_select'); s.value = 'church_a(remote)'; s.dispatchEvent(new Event('change'));
    document.getElementById('username').value = 'alice'; document.getElementById('pwd').value = 'local-test-alice'; return 'ok'; })()`);
  await ev(`checkLogin() && dbLogin('login'), 'ok'`);
  await until(`window.loggedin === true && !location.hash.startsWith('#login')`, 'sign-in', 40000);
  ok(true, 'signed in as alice');
  ok(await ev(`document.hasFocus() && document.visibilityState === 'visible'`), 'the page counts as in front');

  // 1. A glance: under 5 seconds, not counted
  await ev(`location.hash = '#sb-allSongs&s-vera-1'; 'ok'`);
  await until(`window.song?._id === 's-vera-1'`, 'the song to open');
  await sleep(2000);
  await ev(`location.hash = '#sb-allSongs'; 'ok'`);
  await sleep(300);
  ok(!('s-vera-1' in await tally()), 'a 2-second glance is not counted', JSON.stringify(await tally()));

  // 2. A look: 5 seconds or more, with someone scrolling
  await ev(`location.hash = '#sb-allSongs&s-eddie-1'; 'ok'`);
  await until(`window.song?._id === 's-eddie-1'`, 'the song to open');
  for (let i = 0; i < 6; i++) { await sleep(1000); await ev(`document.dispatchEvent(new Event('scroll')); 'ok'`); }
  await ev(`location.hash = '#sb-allSongs'; 'ok'`);
  await sleep(300);
  ok((await tally())['s-eddie-1'] === 1, 'six seconds on screen counts as looked at', JSON.stringify(await tally()));

  // 3. Left open with nobody touching it: counts up to two minutes after the last touch, so it's "used" (a minute+),
  //    but it never counts while the app is behind another window
  await ev(`location.hash = '#sb-allSongs&s-vic-1'; 'ok'`);
  await until(`window.song?._id === 's-vic-1'`, 'the song to open');
  await ev(`window.dispatchEvent(new Event('blur')); 'ok'`); // another window in front
  await skew(5 * 60 * 1000);
  await ev(`document.dispatchEvent(new Event('visibilitychange')); 'ok'`); // a check while still behind
  ok(!('s-vic-1' in await tally()), 'five minutes behind another window counts nothing', JSON.stringify(await tally()));
  await ev(`window.dispatchEvent(new Event('focus')); 'ok'`); // back in front
  await skew(30 * 1000);
  await ev(`document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })); 'ok'`);
  await skew(3 * 60 * 1000); // then nobody touches it for 3 minutes
  await ev(`location.hash = '#sb-allSongs'; 'ok'`);
  await sleep(300);
  ok((await tally())['s-vic-1'] === 2, 'in front 30s, then left alone: the 2 minutes after the last touch count, so it is used', JSON.stringify(await tally()));

  // 4. Doing something counts as using: starring a song
  await ev(`toggleFavorite('s-vera-1', 'fav_songs').then(() => 'ok')`);
  ok((await tally())['s-vera-1'] === 2, 'starring a song counts as using it', JSON.stringify(await tally()));
  await ev(`toggleFavorite('s-vera-1', 'fav_songs').then(() => 'ok')`); // un-star it again

  // 4b. Presenting: a song in the presentation's CCLI list at the end is presented; one left unticked is not
  await ev(`location.hash = ''; 'ok'`);
  await sleep(300);
  await ev(`window.presentationEnded(JSON.stringify({ id: 'test-1', book: 'Test', start: Date.now() - 60000, end: Date.now(), used: [],
    items: [{ id: 's-vic-1', kind: 'song', title: "Vic's Song", ccli: '', seconds: 50, shown: 1, total: 1, auto: true, counted: true },
            { id: 's-look-1', kind: 'song', title: 'Looked At Song', ccli: '', seconds: 10, shown: 1, total: 1, auto: false, counted: false }] })); 'ok'`);
  ok((await tally())['s-vic-1'] === 3, 'a song counted in a presentation is presented', JSON.stringify(await tally()));
  ok(!('s-look-1' in await tally()), 'a song left out of the CCLI list is not', JSON.stringify(await tally()));
  await ev(`document.querySelectorAll('.corner-card').forEach(c => c.remove()); 'ok'`);

  // 5. Saving: the day goes into su-alice-<year> on the server. (The sync may already have saved part of it by
  // itself; the rest would wait up to 4 hours, so the test says the last save was long ago.)
  await ev(`(() => { const k = Object.keys(localStorage).find(k => k.startsWith('songUse:')); const s = JSON.parse(localStorage.getItem(k)); s.saved = 0; localStorage.setItem(k, JSON.stringify(s)); return 'ok'; })()`);
  await ev(`SongUse.save().then(() => 'ok')`);
  let rec = (await req('GET', `/su-alice-${year}`)).json;
  ok(rec?.user === 'u-alice' && rec?.year === year, 'the record is saved on the server under her name and the year', JSON.stringify(rec)?.slice(0, 200));
  ok(JSON.stringify(rec?.songs?.['s-eddie-1']) === JSON.stringify({ l: [today], u: [] }), 'looked at: today in l, not in u', JSON.stringify(rec?.songs?.['s-eddie-1']));
  ok(JSON.stringify(rec?.songs?.['s-vic-1']) === JSON.stringify({ l: [today], u: [today], p: [today] }), 'presented: today in l, u and p', JSON.stringify(rec?.songs?.['s-vic-1']));
  ok(!('p' in (rec?.songs?.['s-eddie-1'] || {})), 'a song only looked at has no presented list', JSON.stringify(rec?.songs?.['s-eddie-1']));
  ok(!rec?.songs?.['s-vera-1'] || rec.songs['s-vera-1'].l.length === 1, 'the starred song is in once', JSON.stringify(rec?.songs?.['s-vera-1']));
  ok(Object.keys(await tally()).length === 0, 'what was saved leaves the device tally');

  // 6. Another device saves in between: nothing is lost, and the same day isn't counted twice
  await req('PUT', `/su-alice-${year}`, { ...rec, songs: { ...rec.songs, 's-old-1': { l: [ago(10)], u: [] } } });
  await ev(`location.hash = '#sb-allSongs&s-eddie-1'; 'ok'`);
  await until(`window.song?._id === 's-eddie-1'`, 'the song to open');
  for (let i = 0; i < 6; i++) { await sleep(1000); await ev(`document.dispatchEvent(new Event('scroll')); 'ok'`); }
  await ev(`location.hash = '#sb-allSongs'; 'ok'`);
  await sleep(300);
  await ev(`(() => { const k = Object.keys(localStorage).find(k => k.startsWith('songUse:')); const s = JSON.parse(localStorage.getItem(k)); s.saved = 0; localStorage.setItem(k, JSON.stringify(s)); return 'ok'; })()`);
  await ev(`SongUse.save().then(() => 'ok')`);
  rec = (await req('GET', `/su-alice-${year}`)).json;
  okLater(rec?.songs?.['s-old-1']?.l?.[0] === ago(10), "the other device's day is kept", JSON.stringify(rec?.songs?.['s-old-1']));
  ok(JSON.stringify(rec?.songs?.['s-eddie-1']?.l) === JSON.stringify([today]), 'the same day twice is counted once', JSON.stringify(rec?.songs?.['s-eddie-1']));
  // put s-old-1 back out of alice's record, so it's only in the old songbook for the Admin check
  rec = (await req('GET', `/su-alice-${year}`)).json;
  delete rec.songs['s-old-1'];
  await req('PUT', `/su-alice-${year}`, rec);

  // 7. Within 4 hours, today's tally waits; it saves by itself when the sync catches up after that
  await ev(`location.hash = '#sb-allSongs&s-vera-1'; 'ok'`);
  await until(`window.song?._id === 's-vera-1'`, 'the song to open');
  for (let i = 0; i < 6; i++) { await sleep(1000); await ev(`document.dispatchEvent(new Event('scroll')); 'ok'`); }
  await ev(`location.hash = '#sb-allSongs'; 'ok'`);
  await sleep(300);
  const revBefore = (await req('GET', `/su-alice-${year}`)).json._rev;
  await ev(`SongUse.save().then(() => 'ok')`);
  ok((await req('GET', `/su-alice-${year}`)).json._rev === revBefore, 'a second save within 4 hours waits');

  // 8. Admin: Song use
  await ev(`location.hash = ''; 'ok'`);
  await sleep(800);
  await ev(`document.querySelector('#account_menu [data-open=adminSettings]').click(); 'ok'`);
  await sleep(500);
  await ev(`(() => { document.getElementById('adminSettings').classList.remove('closed'); const d = document.querySelector('.song-use-fold'); d.open = true; return 'ok'; })()`);
  await until(`/songs in/.test(document.getElementById('song_use_note').textContent)`, 'Song use to load');
  const note = await ev(`document.getElementById('song_use_note').textContent`);
  console.log('      note:', note);
  await ev(`(() => { document.querySelectorAll('#song_use details').forEach(d => { d.open = true; d.dispatchEvent(new Event('toggle')); }); return 'ok'; })()`);
  await sleep(500);
  const groups = await ev(`Object.fromEntries([...document.querySelectorAll('#song_use details')].map(d => [d.dataset.group, [...d.querySelectorAll('li a')].map(a => a.textContent)]))`);
  console.log('      groups:', JSON.stringify(groups));
  ok(groups.a?.includes("Eddie's Song"), "Used a lot: Eddie's Song (3 people, in a songbook this year)");
  okLater(groups.a?.[0] === 'Weekly Song', 'Used a lot: a song one person presented on 3 days, first', JSON.stringify(groups.a));
  const weekly = await ev(`[...document.querySelectorAll('#song_use li')].find(li => li.textContent.includes('Weekly Song'))?.querySelector('small')?.textContent`);
  okLater(/^presented 3 days · 1 person · 3 days/.test(weekly), 'its row starts with presented 3 days', weekly);
  const vicRow = await ev(`[...document.querySelectorAll('#song_use li')].find(li => li.textContent.includes("Vic's Song"))?.querySelector('small')?.textContent`);
  ok(/^presented 1 day · /.test(vicRow), "Vic's Song says presented 1 day", vicRow);
  ok(groups.b?.includes("Vera's Song"), "Used: Vera's Song (in a songbook this year)");
  ok(groups.b?.includes("Vic's Song"), "Used: Vic's Song (alice had it open over a minute)");
  ok(JSON.stringify(groups.c) === JSON.stringify(['Looked At Song']), 'Only looked at: a song vera opened, not in a songbook, not used', JSON.stringify(groups.c));
  ok(['Old Songbook Song', 'Favorite Song', 'Last Year Song'].every(t => groups.d?.includes(t)), 'Not this year: old songbook, a favorite, and last year');
  ok(groups.e?.includes('Never Opened Song'), 'Never: the song nobody opened');
  const row = await ev(`[...document.querySelectorAll('#song_use li')].find(li => li.textContent.includes("Eddie's Song"))?.querySelector('small')?.textContent`);
  console.log('      Eddie\'s Song row:', row);
  okLater(/3 people/.test(row) && /4 days/.test(row) && /1 songbook/.test(row) && /alice/.test(row), "the row says 3 people, 4 days, 1 songbook, last by alice", row);
  await ev(`SongUse.needsOnly(true), 'ok'`);
  const needs = await ev(`[...document.querySelectorAll('#song_use li a')].map(a => a.textContent)`);
  ok(needs.length === 1 && needs[0] === 'Never Opened Song', '"Only songs that need work" shows just those', JSON.stringify(needs));
  await ev(`SongUse.needsOnly(false), 'ok'`);
  const years = await ev(`[...document.querySelectorAll('#song_use select option')].map(o => o.textContent)`);
  ok(years.includes(String(year - 1)), 'the year menu offers last year', JSON.stringify(years));
  await ev(`(() => { document.querySelectorAll('#song_use details').forEach(d => { if (d.dataset.group !== 'a' && d.dataset.group !== 'b') d.open = false; }); document.querySelector('.song-use-fold').scrollIntoView({ block: 'start' }); return 'ok'; })()`);
  await sleep(400);
  const arrows = await ev(`[...document.querySelectorAll('#song_use details')].map(d => [d.open, getComputedStyle(d.querySelector('.export-more-title'), '::after').getPropertyValue('--ico').trim()])`);
  ok(arrows.every(([open, ico]) => ico.includes('M6 15l6-6') === open), 'each group arrow matches whether it is open', JSON.stringify(arrows).slice(0, 300));
  if (SHOT) writeFileSync(SHOT, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));

  // 8b. The home cards on a wide screen: no wider than 40rem (Song tools ran the whole column)
  await send('Emulation.setDeviceMetricsOverride', { width: 2000, height: 900, deviceScaleFactor: 1, mobile: false }); // wide, so the column is wider than 40rem
  await sleep(300);
  const widths = await ev(`(async () => { const rem = parseFloat(getComputedStyle(document.documentElement).fontSize); const out = {};
    for (const id of ['songTools', 'appSettings', 'adminSettings']) { await closeOtherHomeCards(id); const card = document.getElementById(id); card.classList.remove('closed');
      out[id] = Math.round(card.getBoundingClientRect().width / rem * 10) / 10; }
    return out; })()`);
  console.log('      card widths (rem):', JSON.stringify(widths));
  ok(Object.values(widths).every(w => w > 10 && w <= 40) && widths.songTools > 38, 'on a wide screen, Song tools, Settings and Admin are at most 40rem wide (Song tools reaches it)', JSON.stringify(widths));
  await send('Emulation.clearDeviceMetricsOverride');
  await sleep(300);
  if (process.argv[3]) { await ev(`(async () => { await closeOtherHomeCards('songTools'); document.getElementById('songTools').classList.remove('closed'); return 'ok'; })()`); await sleep(300); writeFileSync(process.argv[3], Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); }

  // 9. Help
  await ev(`openHelp('start'), 'ok'`);
  await sleep(500);
  ok(await ev(`document.body.innerText.includes('Admin\\'s Song use shows')`), 'Help has "Church admins: song use"');

  await ev(`(async () => { await dbLogout(); localStorage.removeItem('loggedin'); return 'ok'; })()`);
} catch (err) {
  ok(false, 'ran to the end', err.message);
} finally {
  ok(pageErrors.length === 0, 'no page errors', pageErrors.join(' | ').slice(0, 600));
  for (const id of TEST_DOCS) await delDoc(id);
  await delDoc('u-vera');
  const a = (await req('GET', '/u-alice')).json;
  if (a?._rev && aliceBefore) await req('PUT', '/u-alice', { ...aliceBefore, _rev: a._rev });
  try { ws?.close(); } catch {}
  browser.kill(); server.close();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
}
