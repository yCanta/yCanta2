// tests/music-local.mjs: sheet music drawn in a real browser (#175). No CouchDB, no sign-in.
//
// Opens tests/music.html (music.js with what it needs) in its own Chrome, Brave or Edge, and checks the music
// built from yCanta's words and drawn with OpenSheetMusicDisplay, using only the made-up and public domain songs
// in tests/music/:
//   - the Old 100th stacked page: 4 lines of words and the song's chords;
//   - the four-part hymn: the verse tune drawn once with 2 lines of words, then the refrain;
//   - one part on its own: a refrain with pickup notes starts with a short (implicit) bar;
//   - another key: G to F gives one flat and no sharps left over, a key change partway through moves too;
//   - notes split when a line has more syllables: a chord's notes split together, and the time steps are made
//     smaller first when a half would not be a whole number of them;
//   - chords drawn just as written ("Gsus", "D/F#", "Am7", "C2");
//   - lines of music cut into one SVG each at phone width, the words staying with their line;
//   - dark mode: no black left in the drawing;
//   - the projector's slides and the PDF's pieces;
//   - the message when the drawing library can't be fetched;
//   - every case built parses as XML and draws with no page error;
//   - files that would hurt: a small .mxl that unzips to 40 MB is stopped at 5 MB, a damaged one says so in
//     plain words, and a UTF-16 file is kept as UTF-8 with a first line that says so;
//   - the word splitter blocked the first time: the music is made with the vowel rules, the next try loads it,
//     and the music is made again with it.
//
// It serves this folder itself on TEST_PORT (8765 unless set; another server already there makes it stop, since
// it must test these files) and drives the browser over CDP_PORT (9351 unless set).
// usage: node tests/music-local.mjs        (SHOW=1 to watch, SHOTS=<folder> to save pictures)
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.TEST_PORT || 8765);
const APP = `http://localhost:${PORT}`;
const CDP_PORT = Number(process.env.CDP_PORT || 9351);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let passed = 0, failed = 0;
const ok = (cond, what, detail = '') => {
  if (cond) { passed++; console.log('  ok  ', what); }
  else { failed++; console.log('  FAIL', what, detail === '' ? '' : JSON.stringify(detail)); }
};

// ---------- this folder, served on its own port ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.mxl': 'application/vnd.recordare.musicxml',
  '.musicxml': 'application/xml', '.xml': 'application/xml' };
const server = createServer((rq, rs) => {
  let path = normalize(decodeURIComponent(new URL(rq.url, APP).pathname)).replace(/^([\\/])+/, '');
  if (!path) path = 'index.html';
  const file = join(ROOT, path);
  if (!file.startsWith(ROOT) || !existsSync(file) || statSync(file).isDirectory()) { rs.writeHead(404); rs.end(); return; }
  rs.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  rs.end(readFileSync(file));
});
try {
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(PORT, '127.0.0.1', resolve); });
} catch (err) {
  console.error(`Port ${PORT} is busy (${err.code}). This test serves its own files: set TEST_PORT to a free port.`);
  process.exit(2);
}

// ---------- browser ----------
const browserPath = [process.env.BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => p && existsSync(p));
if (!browserPath) { console.error('No Chrome, Brave or Edge found; set BROWSER'); server.close(); process.exit(2); }
const profile = mkdtempSync(join(tmpdir(), 'ycanta-music-test-'));
const browser = spawn(browserPath, [`--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--no-default-browser-check', '--window-size=1100,900', ...(process.env.SHOW ? [] : ['--headless=new']), 'about:blank'], { stdio: 'ignore' });

async function connect() {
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
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '));
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pending.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const open = async url => {
    await send('Page.navigate', { url });
    for (let tries = 0; tries < 100; tries++) {
      await sleep(100);
      if (await ev(`document.readyState === 'complete' && !!window.T && !!window.Music`).catch(() => false)) return;
    }
    throw new Error('The test page did not load');
  };
  const shot = async name => {
    if (!process.env.SHOTS) return;
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    writeFileSync(join(process.env.SHOTS, name + '.png'), Buffer.from(r.data, 'base64'));
  };
  await send('Page.enable'); await send('Runtime.enable');
  return { send, ev, open, shot, errors };
}

// The songs, in yCanta's own form (words with <c> chords), set up inside the page as window.S
const SETUP = `(async () => {
  const OLD100 = [
    ['<c>G</c>All people that on earth do dwell,', '<c>D</c>Sing to the Lord with cheerful voice;', '<c>Em</c>Him serve with fear, his praise forth tell;', '<c>C</c>Come ye before him and rejoice.'],
    ['The Lord, ye know, is God indeed;', 'Without our aid he did us make;', 'We are his folk, he doth us feed,', 'And for his sheep he doth us take.'],
    ['O enter then his gates with praise;', 'Approach with joy his courts unto;', 'Praise, laud, and bless his name always,', 'For it is seemly so to do.'],
    ['For why? the Lord our God is good;', 'His mercy is for ever sure;', 'His truth at all times firmly stood,', 'And shall from age to age endure.'],
  ].map(T.verse);
  const REFRAIN = T.chorus(['Sing out, sing out, the day is new,', 'The light shines on you and me.']);
  const SATB = [T.verse(['<c>G</c>Come, sing a song of morning light,', 'The sun is up, the day is bright.']), REFRAIN,
    T.verse(['The birds are calling from the trees,', 'Their music rides upon the breeze.']), REFRAIN];
  // pickup-chords: verse 2 has one more syllable on each line ("bright", "on"), so a chorded half note and a
  // quarter note are split
  const PC = [
    T.verse(['<c>G</c>Now let us <c>C2</c>sing a <c>D/F#</c>joyful <c>Gsus</c>song,<c>G</c>', '<c>Am7</c>And lift our <c>D</c>voices <c>G</c>high.<c>D7</c>']),
    T.chorus(['Come and <c>D</c>sing, come and <c>A7</c>sing to<c>G</c>day.']),
    T.verse(['The stars are shining in the bright sky,', 'The night is passing on by.']),
    T.chorus(['Come and sing, come and sing today.']),
  ];
  window.S = {
    old100: await T.song('old100.musicxml', OLD100),
    satb: await T.song('refrain-satb.musicxml', SATB),
    pc: await T.song('pickup-chords.musicxml', PC),
  };
  return 'ok';
})()`;

// Facts about built MusicXML, worked out in the page: window.facts(xml). Every MusicXML looked at is kept in
// window.BUILT, to be drawn at the end.
const FACTS = `window.BUILT = [];
window.facts = xml => {
  if (!BUILT.includes(xml)) BUILT.push(xml);
  const doc = T.parse(xml);
  const all = tag => [...doc.getElementsByTagName(tag)];
  const kid = (el, tag) => [...el.children].find(c => c.tagName === tag);
  const text = (el, tag) => { const k = kid(el, tag); return k ? k.textContent : ''; };
  const measures = all('measure');
  return {
    parses: !doc.getElementsByTagName('parsererror').length,
    measures: measures.map(m => m.getAttribute('number') + (m.getAttribute('implicit') === 'yes' ? 'i' : '')),
    lyricNumbers: [...new Set(all('lyric').map(l => l.getAttribute('number')))].sort(),
    words: all('lyric').map(l => l.getAttribute('number') + ':' + text(l, 'text')),
    extends: all('lyric').filter(l => kid(l, 'extend')).map(l => text(l, 'text')),
    chords: all('harmony').map(h => [...h.getElementsByTagName('degree-value')].slice(1).map(d => String.fromCharCode(Number(d.textContent) - 1000)).join('')),
    offsets: all('harmony').filter(h => kid(h, 'offset')).length,
    fifths: all('fifths').map(f => Number(f.textContent)),
    alters: all('alter').map(a => Number(a.textContent)),
    accidentals: all('accidental').length,
    divisions: all('divisions').map(d => Number(d.textContent)),
    forwards: all('forward').length, backups: all('backup').length,
    firstMeasure: measures[0] ? { forwards: measures[0].getElementsByTagName('forward').length, backups: measures[0].getElementsByTagName('backup').length,
      settings: [...(measures[0].getElementsByTagName('attributes')[0] || { children: [] }).children].map(c => c.tagName) } : null,
    durationsWhole: all('duration').every(d => /^\\d+$/.test(d.textContent.trim())),
  };
};
// A drawing's words and chords as they show in the SVG
window.svgTexts = root => [...root.querySelectorAll('text')].map(t => t.textContent);
'ok'`;

let d;
try {
  d = await connect();
  await d.open(APP + '/tests/music.html');
  await d.ev(SETUP);
  await d.ev(FACTS);

  // ---------- the Old 100th: the stacked page ----------
  let f = await d.ev(`Music.page(S.old100).then(p => { window.X = p.xml; return { covered: p.covered, left: p.left, facts: facts(p.xml) }; })`);
  ok(f.facts.parses, 'Old 100th: the built MusicXML parses');
  ok(JSON.stringify(f.covered) === '[0,1,2,3]' && f.left.length === 0, 'Old 100th: all four verses are drawn', f);
  ok(JSON.stringify(f.facts.lyricNumbers) === '["1","2","3","4"]', 'Old 100th: four lines of words under the notes', f.facts.lyricNumbers);
  ok(JSON.stringify(f.facts.chords) === '["G","D","Em","C"]', "Old 100th: the four chords from yCanta's words, nothing from the file", f.facts.chords);
  ok(f.facts.words.slice(0, 4).join('|') === '1:1. All|2:2. The|3:3. O|4:4. For', 'Old 100th: each verse starts with its number', f.facts.words.slice(0, 4));
  ok(f.facts.words.includes('1:dwell,') && f.facts.words.includes('4:en') && f.facts.words.includes('4:dure.'), "Old 100th: yCanta's words, with the file's own syllables");
  let drawn = await d.ev(`T.show(X, 1000).then(r => ({ systems: r.systems.length, height: r.height, texts: svgTexts(document.getElementById('view')) }))`);
  ok(drawn.systems >= 2 && drawn.height > 300, 'Old 100th: drawn at 1000 pixels, in more than one line of music', drawn.systems);
  ok(['G', 'D', 'Em', 'C'].every(c => drawn.texts.includes(c)) && drawn.texts.includes('1. All') && drawn.texts.includes('dwell,'), 'Old 100th: the drawing shows the chords and the words');
  await d.shot('old100-page');

  // ---------- the four-part hymn: verses stacked on one tune, then the refrain ----------
  f = await d.ev(`Music.page(S.satb).then(p => ({ covered: p.covered, facts: facts(p.xml), xml: p.xml }))`);
  ok(f.facts.parses && JSON.stringify(f.covered) === '[0,1,2,3]', 'hymn: every part is drawn (the second refrain with the first)', f.covered);
  ok(f.facts.words.filter(w => /:1\. Come,$/.test(w)).length === 1 && f.facts.words.filter(w => /:2\. The$/.test(w)).length === 1, 'hymn: the verse tune is drawn once, with verse 1 and verse 2 under it');
  ok(f.facts.words.filter(w => /Sing$/.test(w)).length === 1 && !f.facts.words.some(w => /^2:Sing/.test(w)), 'hymn: then the refrain once, on one line of words');
  ok(f.facts.measures.length === 10 && f.facts.measures[0] === '0i', 'hymn: all ten bars, the pickup bar first', f.facts.measures);
  drawn = await d.ev(`T.show(${JSON.stringify(f.xml)}, 1000).then(r => ({ systems: r.systems.length }))`);
  ok(drawn.systems >= 2, 'hymn: drawn', drawn);
  await d.shot('satb-page');

  // ---------- one part on its own ----------
  f = await d.ev(`Music.partXml(S.pc, 1).then(x => { window.X = x; return facts(x); })`);
  ok(f.parses && f.measures[0] === '4i', 'refrain on its own: it starts with a short bar (implicit) holding its pickup notes', f.measures);
  ok(f.measures.join(',') === '4i,5,6', 'refrain on its own: only its own bars', f.measures);
  ok(f.firstMeasure.forwards === 1 && f.firstMeasure.backups === 2, 'refrain on its own: the short bar is written voice by voice, with a gap where the alto is silent', f.firstMeasure);
  ok(['divisions', 'key', 'time', 'staves', 'clef'].every(s => f.firstMeasure.settings.includes(s)), 'refrain on its own: its first bar carries the key, time and clefs', f.firstMeasure.settings);
  ok(f.words.join(' ') === '1:Come 1:and 1:sing, 1:come 1:and 1:sing 1:to 1:day.' && JSON.stringify(f.lyricNumbers) === '["1"]', 'refrain on its own: only its own words, no verse number', f.words);
  ok(JSON.stringify(f.chords) === '["D","A7","G"]', 'refrain on its own: its own chords', f.chords);
  drawn = await d.ev(`T.show(X, 1000).then(r => ({ systems: r.systems.length, texts: svgTexts(document.getElementById('view')) }))`);
  ok(drawn.systems === 1 && drawn.texts.includes('Come'), 'refrain on its own: drawn, short bar and all', drawn);
  await d.shot('refrain-part');
  f = await d.ev(`Music.partXml(S.satb, 1).then(x => facts(x))`);
  ok(f.parses && f.measures.join(',') === '6,7,8,9' && f.firstMeasure.settings.includes('staves'), "hymn refrain on its own: starts on its own bar, with the settings of the bars left out", f);
  f = await d.ev(`Music.partXml(S.satb, 2).then(x => facts(x))`);
  ok(f.parses && JSON.stringify(f.lyricNumbers) === '["1"]' && f.words[0] === '1:The' && f.measures.join(',') === '0i,1,2,3,4,5', 'hymn verse 2 on its own: the verse tune with only its words', f);
  ok(await d.ev(`Music.partXml(S.satb, 3).then(x => facts(x).words[0])`) === '1:Sing', 'a repeated refrain on its own is the refrain');

  // ---------- notes split for one more syllable ----------
  f = await d.ev(`Music.page(S.pc).then(p => { window.X = p.xml; return facts(p.xml); })`);
  const pcDoc = `T.parse(X)`;
  const m2 = await d.ev(`(() => { const m = [...${pcDoc}.getElementsByTagName('measure')].find(m => m.getAttribute('number') === '2');
    return [...m.children].filter(c => c.tagName === 'note' && c.querySelector('voice').textContent === '1').map(n => (n.querySelector('chord') ? '+' : '') + n.querySelector('step').textContent + ':' + n.querySelector('duration').textContent + ':' + n.querySelector('type').textContent); })()`);
  ok(JSON.stringify(m2) === JSON.stringify(['B:2:quarter', 'A:2:quarter', 'G:2:quarter', '+D:2:quarter', 'G:2:quarter', '+D:2:quarter']),
    "a chord's notes split together: the half note G with its D becomes two quarter-note chords", m2);
  ok(f.words.includes('2:bright') && f.words.includes('2:sky,') && f.extends.includes('song,'), 'verse 2 sings both halves; verse 1 holds "song" over them, with a line after it', f.extends);
  ok(f.divisions.every(n => n === 2) && f.durationsWhole, 'a quarter note split in two: time is counted in half-quarter steps first, so every length is a whole number', f.divisions);
  const m4 = await d.ev(`(() => { const m = [...${pcDoc}.getElementsByTagName('measure')].find(m => m.getAttribute('number') === '4');
    return [...m.children].filter(c => c.tagName === 'note' && c.querySelector('voice').textContent === '1').map(n => n.querySelector('type').textContent); })()`);
  ok(JSON.stringify(m4) === JSON.stringify(['quarter', 'eighth', 'eighth', 'quarter', 'quarter']), 'the split quarter is written as two eighth notes', m4);
  ok(JSON.stringify(f.chords) === JSON.stringify(['G', 'C2', 'D/F#', 'Gsus', 'G', 'Am7', 'D', 'G', 'D7', 'D', 'A7', 'G']), "every chord from yCanta's words, the first verse's for the verse tune", f.chords);
  const trailing = await d.ev(`(() => { const hs = [...T.parse(X).getElementsByTagName('harmony')];
    const next = h => { let n = h.nextElementSibling; while (n && n.tagName !== 'note') n = n.nextElementSibling; return n; };
    return hs.filter((h, i) => i === 4 || i === 8).map(h => { const n = next(h); return n.querySelector('type').textContent + ':' + (n.querySelector('lyric text') ? n.querySelector('lyric text').textContent : '-'); }); })()`);
  ok(f.offsets === 0 && JSON.stringify(trailing) === JSON.stringify(['quarter:sky,', 'eighth:by.']),
    "a chord after a line's last word goes on the next note, here the second half of the split note", trailing);
  f = await d.ev(`(async () => { const s = Object.assign({}, S.old100, { _id: 's-end', content: S.old100.content.map((c, i) => i === 0 ? T.verse([...c[1].slice(0, 3), '<c>C</c>Come ye before him and re<c>D</c>joice.<c>G</c>']) : c) });
    return facts((await Music.page(s)).xml); })()`);
  ok(f.offsets === 1 && f.chords.slice(-3).join(' ') === 'C D G', 'a chord after the last word of the song goes partway through the last note', f.chords);
  drawn = await d.ev(`T.show(X, 1000).then(r => ({ systems: r.systems.length, texts: svgTexts(document.getElementById('view')) }))`);
  ok(['Gsus', 'D/F#', 'Am7', 'C2'].every(c => drawn.texts.includes(c)), 'chords show just as yCanta writes them: Gsus, D/F#, Am7, C2', drawn.texts.filter(t => /^[A-G]/.test(t)));
  ok(!drawn.texts.some(t => /Gsus4|\(1\d\d\d/.test(t)), "and never in the drawing library's own words for them");
  await d.shot('pickup-chords-page');

  // ---------- another key ----------
  f = await d.ev(`Music.page(S.old100, { key: 'F' }).then(p => { window.X = p.xml; return facts(p.xml); })`);
  ok(JSON.stringify(f.fifths) === '[-1]', 'G to F: the key signature has one flat', f.fifths);
  ok(!f.alters.includes(1) && f.accidentals === 0, 'G to F: no sharps left over (F# became E)', f.alters);
  ok(JSON.stringify(f.chords) === '["F","C","Dm","Bb"]', 'G to F: the chords move with the notes', f.chords);
  const firstNotes = await d.ev(`[...T.parse(X).getElementsByTagName('pitch')].slice(0, 3).map(p => p.textContent)`);
  ok(JSON.stringify(firstNotes) === '["F4","F4","E4"]', 'G to F: the first notes are F F E (were G G F#)', firstNotes);
  f = await d.ev(`Music.page(S.pc, { key: 'F' }).then(p => { window.X = p.xml; return facts(p.xml); })`);
  ok(JSON.stringify(f.fifths) === '[-1,0]', 'a key change partway through moves too: G and D become F and C', f.fifths);
  ok(f.chords.slice(0, 4).join(' ') === 'F Bb2 C/E Fsus', 'slash chords and endings move: C2 to Bb2, D/F# to C/E', f.chords);
  f = await d.ev(`(async () => { const s = Object.assign({}, S.old100, { _id: 's-em', key: 'Em' }); const p = await Music.page(s, { key: 'A' }); return facts(p.xml); })()`);
  ok(JSON.stringify(f.fifths) === '[0]' && JSON.stringify(f.chords) === '["C","G","Am","F"]',
    'a song written as Em whose music is in G major: picked to A, notes and chords both move up 5 (G major to C major)', f);
  const plan = await d.ev(`(() => { const p = Music._test.keyPlan({ key: { fifths: 1, mode: 'minor' } }, { songKey: 'Em', key: 'A' }); return [p.to.name, p.to.fifths, p.chordDelta]; })()`);
  ok(JSON.stringify(plan) === '["Am",0,5]', 'a song in Em picked to A: drawn in A minor, chords up 5', plan);

  // ---------- lines of music cut apart, at phone width ----------
  const cut = await d.ev(`(async () => {
    const x = (await Music.page(S.old100)).xml;
    const r = await Music.svgs(x, { width: 375, zoom: 0.75 });
    const whole = document.getElementById('view'); await T.show(x, 375, '#000000', 0.75);
    const all = svgTexts(whole).sort();
    const pieces = r.systems.map(s => new DOMParser().parseFromString(s.svg, 'image/svg+xml'));
    const wellFormed = pieces.every(p => !p.getElementsByTagName('parsererror').length && p.documentElement.tagName === 'svg');
    const texts = pieces.flatMap(p => [...p.querySelectorAll('text')].map(t => t.textContent)).sort();
    // each piece's words sit inside its own picture
    const host = document.createElement('div'); document.body.appendChild(host);
    let inside = true;
    for (const s of r.systems) {
      host.innerHTML = s.svg;
      const svg = host.querySelector('svg'), box = svg.getBoundingClientRect();
      for (const t of svg.querySelectorAll('text')) { const b = t.getBoundingClientRect(); if (b.top < box.top - 1 || b.bottom > box.bottom + 1) inside = false; }
    }
    host.remove();
    return { n: r.systems.length, wellFormed, same: JSON.stringify(all) === JSON.stringify(texts), inside, firstHas: r.systems[0].svg.includes('1. All'), firstNot: !r.systems[0].svg.includes('>dure.<'),
      heights: r.systems.map(s => s.height) };
  })()`);
  ok(cut.n > 1, 'at 375 pixels the Old 100th is several lines of music', cut.n);
  ok(cut.wellFormed, 'each line of music is its own well-formed SVG');
  ok(cut.same, 'the pieces hold every word and chord of the drawing, none lost and none twice');
  ok(cut.inside && cut.firstHas && cut.firstNot, "each line's words stay with it (the first line has \"1. All\", not the last words)", cut);
  await d.shot('old100-375');

  // ---------- dark mode ----------
  const dark = await d.ev(`(async () => {
    const r = await Music.svgs((await Music.page(S.satb)).xml, { width: 800, color: '#e0e0e0' });
    const text = r.systems.map(s => s.svg).join('');
    return { black: /(fill|stroke)="(#000000|#000|black)"|(fill|stroke):\\s*(#000000|#000|black)/i.test(text), light: (text.match(/#e0e0e0/gi) || []).length,
      heads: (() => { const host = document.createElement('div'); host.innerHTML = r.systems[0].svg; const n = host.querySelectorAll('.vf-notehead path, .vf-notehead'); const c = [...n].map(e => getComputedStyle(e).fill); host.remove(); return c.slice(0, 3); })() };
  })()`);
  ok(!dark.black && dark.light > 20, 'dark mode: the light color reaches the drawing, and no black is left', dark);
  await d.ev(`(async () => { document.documentElement.classList.add('dark'); await T.show((await Music.page(S.satb)).xml, 1000, '#e0e0e0'); })()`);
  await d.shot('satb-dark');
  await d.ev(`document.documentElement.classList.remove('dark'), 'ok'`);

  // ---------- the projector and the PDF ----------
  const slides = await d.ev(`(async () => {
    const part = await Music.slides(S.pc, 0, { width: 1024, height: 768 });
    const whole = await Music.slides(S.satb, 'whole', { width: 375, height: 260 });
    const words = await Music.slides(Object.assign({}, S.old100, { _id: 's-hi', langs: ['hi'] }), 'whole', { width: 800, height: 600 });
    const okSvg = list => list.every(s => !new DOMParser().parseFromString(s, 'image/svg+xml').getElementsByTagName('parsererror').length);
    const tall = list => list.map(s => Number(/height="([\\d.]+)"/.exec(s)[1]));
    return { part: part.length, whole: whole.length, words: words.length, okSvg: okSvg(part) && okSvg(whole), tall: tall(whole) };
  })()`);
  ok(slides.part === 1 && slides.okSvg, "projector: a verse is one slide of music", slides);
  ok(slides.whole > 1 && slides.tall.every(h => h <= 260), 'projector: the whole song on a short screen goes over several slides, each fitting', slides);
  ok(slides.words === 0, 'projector: a Hindi song gives no music slides (it shows as words)');
  const pdf = await d.ev(`Music.pdf(S.satb, 400).then(r => ({ covered: r.covered, at: r.at, n: r.systems.length, sizes: r.systems.every(s => s.width === 400 && s.height > 20 && s.svg.startsWith('<svg')), black: r.systems.every(s => s.svg.includes('fill="#000000"')) }))`);
  ok(pdf.n > 1 && pdf.sizes && pdf.black && pdf.at === 0, 'PDF: lines of music in black, one SVG each, the column wide', pdf);

  // ---------- a part that shows as words ----------
  f = await d.ev(`(async () => { const s = Object.assign({}, S.old100, { _id: 's-bad', content: S.old100.content.map((c, i) => i === 2 ? T.verse(['O enter then his gates with praise and song and joy;', ...c[1].slice(1)]) : c) });
    const p = await Music.page(s); return { covered: p.covered, left: p.left, facts: facts(p.xml) }; })()`);
  ok(JSON.stringify(f.covered) === '[0,1,3]' && f.left.length === 1 && f.left[0].index === 2 && /Line 1/.test(f.left[0].say), 'a verse that no longer fits is left out of the music, with a reason', f.left);
  ok(JSON.stringify(f.facts.lyricNumbers) === '["1","2","3"]' && f.facts.words.includes('3:4. For'), 'the others are stacked without it, keeping their verse numbers', f.facts.words.slice(0, 4));
  const none = await d.ev(`Music.page(Object.assign({}, S.old100, { _id: 's-hi2', langs: ['hi'] })).then(p => ({ xml: p.xml, left: p.left.length, say: p.left[0].say }))`);
  ok(none.xml === null && none.left === 4 && /English and Spanish/.test(none.say), 'a Hindi song: nothing drawn, every part shows as words', none);

  // ---------- every MusicXML built above, drawn ----------
  const every = await d.ev(`(async () => {
    const out = [];
    for (const xml of BUILT) {
      const parses = !T.parse(xml).getElementsByTagName('parsererror').length;
      let drew = false;
      try { const r = await T.show(xml, 700); drew = r.height > 50 && !!document.querySelector('#view svg'); } catch (err) { drew = String(err); }
      out.push(parses && drew === true);
    }
    return out;
  })()`);
  ok(every.length >= 10 && every.every(Boolean), `every one of the ${every.length} kinds of music built parses and draws`, every);
  ok(d.errors.length === 0, 'no page errors', d.errors);

  // ---------- music files that would hurt: a zip bomb, a damaged file, a UTF-16 file ----------
  // A .mxl small enough for the save rules whose zip says its music is 1000 bytes, but that unzips to 40 MB:
  // opening it stops at 5 MB with plain words, and never shows the zip library's own message.
  await d.open(APP + '/tests/music.html');
  await d.ev(SETUP);
  const bomb = await d.ev(`(async () => {
    const big = '<?xml version="1.0"?><score-partwise version="3.1"><part-list/>' + ' '.repeat(40 * 1024 * 1024) + '</score-partwise>';
    const zip = new JSZip();
    zip.file('mimetype', 'application/vnd.recordare.musicxml', { compression: 'STORE' });
    zip.file('score.musicxml', big);
    const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 9 } });
    const dv = new DataView(bytes.buffer);
    for (let i = 0; i + 30 < bytes.length; i++) { // the zip's two headers say the music is 1000 bytes
      const sig = dv.getUint32(i, true);
      if (sig === 0x04034b50 && dv.getUint32(i + 22, true) > 5e6) dv.setUint32(i + 22, 1000, true);
      if (sig === 0x02014b50 && dv.getUint32(i + 24, true) > 5e6) dv.setUint32(i + 24, 1000, true);
    }
    let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    const mxl = btoa(s);
    const out = { size: mxl.length, rule: mxl.length <= Music.MAX_MXL && mxl.length % 4 === 0 && /^UEs[A-Za-z0-9+\\/]+={0,2}$/.test(mxl) };
    try { await Music.unzip(mxl); out.got = 'opened'; } catch (err) { out.got = err.code + ': ' + err.message; }
    // the editor's Add music, picking the same file
    const file = { name: 'bomb.mxl', arrayBuffer: async () => bytes.buffer };
    try { await Music.fromFile(file); out.picked = 'opened'; } catch (err) { out.picked = err.code; }
    // a zip whose music is damaged inside (its packed bytes changed)
    const good = await JSZip.loadAsync(S.old100.music.mxl, { base64: true });
    const raw = await new JSZip().file('score.musicxml', await good.file('score.musicxml').async('string')).generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    for (let i = 60; i < 90; i++) raw[i] ^= 0x55;
    let t = ''; for (let i = 0; i < raw.length; i++) t += String.fromCharCode(raw[i]);
    try { await Music.unzip(btoa(t)); out.damaged = 'opened'; } catch (err) { out.damaged = err.code + ': ' + err.message; }
    return out; })()`);
  ok(bomb.rule && bomb.got === 'too-big-inside: ' + 'This music file is too big to open: it holds more than 5 MB of music.',
    'a small .mxl that unzips to 40 MB (its zip says 1000 bytes) is stopped at 5 MB, in plain words', bomb);
  ok(bomb.picked === 'too-big-inside', 'and the song editor refuses it the same way', bomb.picked);
  ok(/^unreadable: This music file/.test(bomb.damaged) && !/bug|crc|zip/i.test(bomb.damaged), 'a damaged music file says so in plain words, not the zip library\'s', bomb.damaged);
  // A plain MusicXML file saved as UTF-16 is kept as UTF-8 inside the .mxl, and its first line says UTF-8
  const utf16 = await d.ev(`(async () => {
    const text = (await T.fixture('old100.musicxml')).replace(/encoding="[^"]*"/, 'encoding="UTF-16"');
    const bytes = new Uint8Array(2 + text.length * 2);
    bytes[0] = 0xFF; bytes[1] = 0xFE;
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); bytes[2 + i * 2] = c & 255; bytes[3 + i * 2] = c >> 8; }
    const made = await Music.fromFile({ name: 'a.musicxml', arrayBuffer: async () => bytes.buffer });
    const zip = await JSZip.loadAsync(made.mxl, { base64: true });
    const raw = await zip.file('score.musicxml').async('uint8array');
    const inside = new TextDecoder('utf-8').decode(raw);
    return { utf8: raw[1] !== 0, says: (/encoding="([^"]*)"/.exec(inside.slice(0, 100)) || [])[1], same: inside === text.replace('encoding="UTF-16"', 'encoding="UTF-8"'),
      back: (await Music.unzip(made.mxl)) === inside }; })()`);
  ok(utf16.utf8 && utf16.says === 'UTF-8' && utf16.same && utf16.back, 'a UTF-16 MusicXML file is kept as UTF-8, and its first line says UTF-8', utf16);

  // ---------- the word splitter (Hyphenopoly) can't load the first time, then can ----------
  // The browser remembers a failed import for the page's life: the next try must still fetch it. Meanwhile the
  // music is made with the vowel rules, and that result isn't kept as if it were the final one.
  await d.open(APP + '/tests/music.html');
  await d.send('Network.enable');
  await d.send('Network.setBlockedURLs', { urls: ['*hyphenopoly*'] });
  await d.ev(SETUP);
  const hyOff = await d.ev(`(async () => {
    await Music.ready('en');
    window.firstPage = await Music.page(S.old100);
    return { splitter: Music._test.splitter('en'), drawn: !!firstPage.xml }; })()`);
  await d.send('Network.setBlockedURLs', { urls: [] });
  const hyOn = await d.ev(`(async () => {
    Music._test.hyRetryNow();
    await Music.ready('en');
    const again = await Music.page(S.old100);
    return { splitter: Music._test.splitter('en'), remade: again !== firstPage, drawn: !!again.xml }; })()`);
  ok(hyOff.splitter === 'vowels' && hyOff.drawn, "with the word splitter blocked, the music is still made, with the vowel rules", hyOff);
  ok(hyOn.splitter === 'patterns', 'unblocked, the next try loads the word splitter (the failed try is not remembered)', hyOn);
  ok(hyOn.remade && hyOn.drawn, 'and the music made with the vowel rules is made again with it', hyOn);
  d.errors.length = 0; // the blocked file is reported as a page error; that's this check's own doing

  // ---------- with no internet the first time ----------
  await d.open(APP + '/tests/music.html');
  const offline = await d.ev(`(async () => { Music._test.libFile('music-libs/not-there.js');
    try { await Music.draw(document.getElementById('view'), '<score-partwise/>'); return 'drew'; } catch (err) { return err.code + ': ' + err.message; } })()`);
  ok(offline === "offline: The music needs the internet the first time it's opened.", 'with no internet the first time, the drawing says the music needs it', offline);
  const back = await d.ev(`(async () => { Music._test.libFile(); await Music.lib(); return typeof opensheetmusicdisplay; })()`);
  ok(back === 'object', 'and it tries again next time');
} catch (err) {
  failed++;
  console.log('  FAIL', err.message);
} finally {
  browser.kill();
  server.close();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* the browser may still hold it */ }
}
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
