// music.js: sheet music for songs (#175). One module, `Music`.
//
// A song can carry its sheet music as a compressed MusicXML file (.mxl) in its `music` field. The file keeps the
// words it was made with, so it still opens right in MuseScore. When the app shows the music it puts yCanta's own
// words and chords under the notes instead: yCanta's words are the ones that count.
//
// What this file does, in the order of its sections:
//   Files      open a saved .mxl, and turn a file someone picks into one
//   Reading    read the notes and the words under them out of the MusicXML
//   Words      read yCanta's lines: their words, and the chords sitting on them
//   Syllables  split yCanta's words into sung syllables (Hyphenopoly patterns, plus rules and a fix list)
//   Matching   find each part of the song in the music by its words, and where each of its lines starts
//   Refit      when an edit changed a line's syllable count by one or two, hold a syllable over two notes, or
//              split a note in two, so the words still fit
//   Keys       the key and chord helpers the drawing uses to show the music in another key
//   Songs      a song's music read and fitted (kept so it's done once), and the editor's report
//   Building   write the MusicXML to draw: yCanta's words under the notes, its chords above them, notes split
//              where the refit says, the key the song is shown in
//   Drawing    draw that MusicXML with OpenSheetMusicDisplay (loaded the first time it's needed), and cut the
//              drawing into one picture per line of music, for the projector and the PDF
//
// This file must not touch the page while it loads: the tests load it outside a browser.

const Music = (function () {
  'use strict';

  // Where the app's globals live: the browser window, or the stand-in a test gives.
  const host = () => (typeof window !== 'undefined' ? window : globalThis);
  // Numbers of quarter notes are kept to six decimals, so 1/3 + 1/3 + 1/3 comes back to exactly 1.
  const round = x => Math.round(x * 1e6) / 1e6;
  const letterCount = s => (String(s).match(/\p{L}/gu) || []).length;

  // ---- Files (#175) ----

  // The longest a song's music may be, as base64 text (about 200 KB of .mxl). The server's save rules
  // (database/validate.js) hold every song to the same limit, so a huge file can't slow every phone that syncs.
  const MAX_MXL = 280000;
  // The most MusicXML a file may hold once it's unzipped (5 MB), so a file that unzips to something enormous
  // can't freeze the phone opening it.
  const MAX_XML = 5 * 1024 * 1024;

  // What a person is told when a music file can't be used, in plain words.
  const SAY = {
    'too-big': "This music file is too big. A song's music can be 200 KB or less once it's compressed (.mxl).",
    'too-big-inside': 'This music file is too big to open: it holds more than 5 MB of music.',
    'not-musicxml': "This isn't a MusicXML file. In MuseScore, use File, Export, and pick MusicXML (.mxl).",
    'timewise': "This MusicXML file is written bar by bar across all the parts (\"timewise\"), which yCanta can't read. Export it again as ordinary MusicXML.",
    'unreadable': "This music file is damaged or isn't MusicXML, so it can't be read.",
    'no-lyrics': "This music has no words under its notes, so yCanta can't tell where the song's lines go.",
    'language': 'Music shows for English and Spanish songs for now.',
    'no-zip': "The music couldn't be opened: part of the app didn't load. Check the internet connection and try again.",
    'offline': "The music needs the internet the first time it's opened.",
  };
  function musicError(code) {
    const err = new Error(SAY[code] || SAY.unreadable);
    err.code = code;
    return err;
  }

  // JSZip opens and makes .mxl files. index.html loads it without waiting (async), so it may not be there yet:
  // wait for it, and if it still hasn't come after 2 seconds, load it here.
  let zipWait = null;
  function needZip() {
    const w = host();
    if (w.JSZip) return Promise.resolve(w.JSZip);
    if (zipWait) return zipWait;
    zipWait = new Promise((resolve, reject) => {
      const started = Date.now();
      let loading = false;
      const look = () => {
        if (w.JSZip) return resolve(w.JSZip);
        const waited = Date.now() - started;
        if (!loading && waited >= 2000 && typeof document !== 'undefined') {
          loading = true;
          const script = document.createElement('script');
          script.src = 'jszip.min.js';
          document.head.appendChild(script);
        }
        if (waited > 15000) { zipWait = null; return reject(musicError('no-zip')); }
        setTimeout(look, 100);
      };
      look();
    });
    return zipWait;
  }

  // One file inside a zip, unzipped a piece at a time, and given up as soon as it passes `most` bytes. A zip can
  // say a file is small and still unzip to hundreds of megabytes (a "zip bomb"): a 200 KB .mxl can hold 150 MB
  // of spaces. The size the zip says is never trusted; the bytes are counted as they come out (#175).
  function readCapped(entry, most) {
    return new Promise((resolve, reject) => {
      const pieces = [];
      let size = 0, done = false;
      const stop = err => { if (!done) { done = true; reject(err); } };
      let stream;
      try { stream = entry.internalStream('uint8array'); }
      catch (err) { stop(musicError('unreadable')); return; }
      stream.on('data', piece => {
        if (done) return;
        size += piece.length;
        if (size > most) { stream.pause(); stop(musicError('too-big-inside')); return; }
        pieces.push(piece);
      });
      stream.on('error', () => { stream.pause(); stop(musicError('unreadable')); });
      stream.on('end', () => {
        if (done) return;
        done = true;
        const bytes = new Uint8Array(size);
        let at = 0;
        for (const piece of pieces) { bytes.set(piece, at); at += piece.length; }
        resolve(bytes);
      });
      stream.resume();
    });
  }

  // Which file inside an .mxl is the music: the one its META-INF/container.xml names, else the first
  // .musicxml or .xml file outside META-INF. None means it isn't a MusicXML file (a MuseScore .mscz, say).
  async function scorePath(zip) {
    const container = zip.file('META-INF/container.xml');
    if (container) {
      // A file list is a few lines: 64 KB is plenty, and keeps a lying one from unzipping forever too
      const named = /full-path\s*=\s*["']([^"']+)["']/.exec(decodeText(await readCapped(container, 64 * 1024)));
      if (named && zip.file(named[1]) && /\.(musicxml|xml)$/i.test(named[1])) return named[1];
    }
    return Object.keys(zip.files).find(name => !zip.files[name].dir && !/^META-INF\//i.test(name) && /\.(musicxml|xml)$/i.test(name)) || null;
  }

  // A saved song's music (base64 .mxl) back to MusicXML text. Whatever goes wrong inside the zip, the person
  // is told in plain words (SAY), never the zip library's own message.
  async function unzip(base64) {
    const JSZip = await needZip();
    try {
      const zip = await JSZip.loadAsync(base64, { base64: true });
      const path = await scorePath(zip);
      if (!path) throw musicError('not-musicxml');
      return decodeText(await readCapped(zip.file(path), MAX_XML));
    } catch (err) {
      throw err && err.code && SAY[err.code] ? err : musicError('unreadable');
    }
  }

  function checkKind(xml) {
    if (/<score-timewise[\s>]/.test(xml)) throw musicError('timewise');
    if (!/<score-partwise[\s>]/.test(xml)) throw musicError('not-musicxml');
  }

  // A MusicXML file saved as text may be UTF-8 or UTF-16: the first two bytes tell.
  function decodeText(bytes) {
    if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes);
    if (bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder('utf-16be').decode(bytes);
    return new TextDecoder('utf-8').decode(bytes);
  }

  // The music is always kept as UTF-8 inside the .mxl, so the file's first line has to say so. A file that was
  // UTF-16 (or said another encoding) keeps its words, and its first line is changed to match, so MuseScore
  // reads the given-back file right (#175).
  function saysUtf8(xml) {
    return String(xml).replace(/^﻿/, '').replace(/^(<\?xml\b[^>]*?\bencoding\s*=\s*)(["'])[^"']*\2/, '$1$2UTF-8$2');
  }

  function toBase64(bytes) {
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(text);
  }

  // The file list every .mxl starts with, pointing at the music inside.
  const CONTAINER = '<?xml version="1.0" encoding="UTF-8"?><container><rootfiles>' +
    '<rootfile full-path="score.musicxml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>';

  async function zipXml(xml) {
    const JSZip = await needZip();
    const zip = new JSZip();
    zip.file('mimetype', 'application/vnd.recordare.musicxml', { compression: 'STORE' });
    zip.file('META-INF/container.xml', CONTAINER);
    zip.file('score.musicxml', saysUtf8(xml)); // JSZip writes text as UTF-8
    return zip.generateAsync({ type: 'base64', compression: 'DEFLATE' });
  }

  // A file someone picked in the editor → {mxl, name, xml}. A compressed .mxl is kept just as it is; a plain
  // .musicxml or .xml file is compressed into one first. Throws an error with plain words when it can't be used.
  async function fromFile(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let mxl, xml;
    if (bytes[0] === 0x50 && bytes[1] === 0x4B) { // "PK": a zip
      mxl = toBase64(bytes);
      if (mxl.length > MAX_MXL) throw musicError('too-big');
      xml = await unzip(mxl);
      checkKind(xml);
    } else {
      xml = saysUtf8(decodeText(bytes));
      if (xml.length > MAX_XML) throw musicError('too-big-inside');
      checkKind(xml);
      mxl = await zipXml(xml);
      if (mxl.length > MAX_MXL) throw musicError('too-big');
    }
    const name = String(file.name || 'music.mxl').replace(/\.(musicxml|xml)$/i, '.mxl');
    return { mxl, name, xml };
  }

  // ---- Reading (#175) ----
  //
  // Repeat signs, first and second endings, D.S. and D.C. are not followed: the file is read straight through,
  // top to bottom, the way it's written. A song written with repeats reads as one pass, and parts that don't
  // match the words then show as words. (Following repeats can come later.)

  const kids = (el, name) => { const out = []; for (const c of el.children) if (c.tagName === name) out.push(c); return out; };
  const kid = (el, name) => { for (const c of el.children) if (c.tagName === name) return c; return null; };
  const kidText = (el, name) => { const k = kid(el, name); return k ? k.textContent.trim() : ''; };

  // Where everything in one bar (<measure>) starts, in quarter notes from the start of the bar. Notes move the
  // time on; <backup> goes back (to write the next voice); <forward> skips ahead; a note marked <chord/> sounds
  // with the note before it; grace notes take no time. Every other part of the app that walks a bar (building
  // the music to draw, too) goes through here, so they all agree on where each thing is.
  // state carries <divisions> (how many steps make a quarter note) from bar to bar.
  function walkMeasure(measure, state) {
    let pos = 0, longest = 0, lastStart = 0;
    const items = [];
    for (const el of measure.children) {
      const tag = el.tagName;
      if (tag === 'attributes') {
        const divisions = Number(kidText(el, 'divisions'));
        if (divisions > 0) state.divisions = divisions;
        items.push({ el, tag, at: pos, len: 0 });
        continue;
      }
      const dur = round((Number(kidText(el, 'duration')) || 0) / state.divisions);
      if (tag === 'note') {
        const grace = !!kid(el, 'grace');
        const chord = !!kid(el, 'chord');
        const len = grace ? 0 : dur;
        const at = chord ? lastStart : pos;
        if (!chord) { lastStart = pos; pos = round(pos + len); }
        items.push({ el, tag, at, len, voice: kidText(el, 'voice') || '1', grace, chord });
      } else if (tag === 'backup') {
        pos = Math.max(0, round(pos - dur));
        items.push({ el, tag, at: pos, len: 0 });
      } else if (tag === 'forward') {
        items.push({ el, tag, at: pos, len: dur, voice: kidText(el, 'voice') || '1' });
        pos = round(pos + dur);
      } else {
        items.push({ el, tag, at: pos, len: 0 });
      }
      if (pos > longest) longest = pos;
    }
    return { items, len: longest };
  }

  // Read MusicXML text → a Score:
  //   ok, problem (null, 'unreadable', 'not-partwise' or 'no-lyrics'), title, key {fifths, mode},
  //   keys (every key in force, with where it starts: a key change partway through is kept),
  //   carrier {part, voice}: the part and voice with the most words under it (the tune the words are sung to),
  //   lyricNumbers: the lines of words under the notes ('1', '2', ...), in the order they're first met,
  //   measures [{index, number, at, len, implicit}], times in quarter notes from the start,
  //   notes: the carrier's sung notes in order (rests, grace notes and the lower notes of a chord left out):
  //     {i, m, at, len, pitch {step, alter, octave}, held, tieStart, tuplet, chordSize, afterRest, lyrics}
  //   i is the note's place among every <note> of the carrier part, counting all voices, rests, chord notes
  //   and grace notes, in file order; building the music to draw finds the same note again by counting the
  //   same way. held: tied on from the note before (the same sound held longer: it never gets its own
  //   syllable). lyrics: {'1': {text, syllabic, extend}, ...}; words sung together on one note (an elision)
  //   are joined with '‿'.
  function read(xml) {
    const empty = problem => ({ ok: false, problem, title: '', key: { fifths: 0, mode: 'major' }, keys: [], carrier: null,
      lyricNumbers: [], measures: [], notes: [], xml: String(xml || '') });
    let doc;
    try { doc = new (host().DOMParser)().parseFromString(String(xml || ''), 'application/xml'); }
    catch (err) { return empty('unreadable'); }
    if (!doc || !doc.documentElement || doc.getElementsByTagName('parsererror').length) return empty('unreadable');
    const root = doc.documentElement;
    if (root.tagName === 'score-timewise') return empty('not-partwise');
    if (root.tagName !== 'score-partwise') return empty('unreadable');

    const work = kid(root, 'work');
    const title = (work && kidText(work, 'work-title')) || kidText(root, 'movement-title');

    // Walk every part once, keeping each note with where it starts, and count the words under each voice.
    const counts = new Map();
    const walked = kids(root, 'part').map((part, p) => {
      const state = { divisions: 1 };
      const measures = [], events = [];
      let at = 0, i = 0;
      kids(part, 'measure').forEach((measure, m) => {
        const { items, len } = walkMeasure(measure, state);
        measures.push({ index: m, number: measure.getAttribute('number') || String(m + 1), at, len,
          implicit: measure.getAttribute('implicit') === 'yes', el: measure });
        for (const item of items) {
          if (item.tag === 'note') {
            item.i = i++;
            const lyricCount = kids(item.el, 'lyric').filter(l => kids(l, 'text').some(t => t.textContent.trim())).length;
            const key = p + '|' + item.voice;
            counts.set(key, (counts.get(key) || 0) + lyricCount);
          }
          events.push(Object.assign(item, { m, abs: round(at + item.at) }));
        }
        at = round(at + len);
      });
      return { part, measures, events };
    });
    if (!walked.length) return empty('unreadable');

    // The carrier: the part and voice with the most words (the first one, when two have the same)
    let carrier = { part: 0, voice: '1' }, most = -1;
    for (const [key, count] of counts) {
      if (count > most) { most = count; const [p, voice] = key.split('|'); carrier = { part: Number(p), voice }; }
    }
    const { measures, events } = walked[carrier.part];

    const keys = [];
    for (const ev of events) {
      if (ev.tag !== 'attributes') continue;
      const keyEl = kid(ev.el, 'key');
      if (!keyEl) continue;
      keys.push({ at: ev.abs, fifths: Number(kidText(keyEl, 'fifths')) || 0, mode: kidText(keyEl, 'mode') || 'major' });
    }

    const notes = [], lyricNumbers = [];
    let afterRest = true;
    for (const ev of events) {
      if (ev.tag !== 'note' || ev.voice !== carrier.voice) continue;
      if (kid(ev.el, 'rest')) { afterRest = true; continue; }
      if (ev.chord) { if (notes.length) notes[notes.length - 1].chordSize++; continue; }
      if (ev.grace) continue;
      const pitchEl = kid(ev.el, 'pitch');
      if (!pitchEl) continue; // a drum note: no pitch to sing
      const ties = kids(ev.el, 'tie').map(t => t.getAttribute('type'));
      const lyrics = {};
      for (const lyric of kids(ev.el, 'lyric')) {
        const number = lyric.getAttribute('number') || '1';
        if (lyrics[number]) continue;
        const text = kids(lyric, 'text').map(t => t.textContent.trim()).filter(Boolean).join('‿');
        const extend = !!kid(lyric, 'extend');
        if (!text && !extend) continue;
        lyrics[number] = { text, syllabic: kidText(lyric, 'syllabic') || 'single', extend };
        if (text && !lyricNumbers.includes(number)) lyricNumbers.push(number);
      }
      const hasWords = Object.values(lyrics).some(l => l.text);
      notes.push({
        i: ev.i, m: ev.m, at: ev.abs, len: ev.len,
        pitch: { step: kidText(pitchEl, 'step'), alter: Number(kidText(pitchEl, 'alter')) || 0, octave: Number(kidText(pitchEl, 'octave')) || 4 },
        held: ties.includes('stop') && !hasWords, // a tied note with its own words is sung, whatever the tie says
        tieStart: ties.includes('start'),
        tuplet: !!kid(ev.el, 'time-modification'),
        chordSize: 1,
        afterRest,
        lyrics,
      });
      afterRest = false;
    }

    const score = {
      ok: true, problem: null, title, key: keys[0] ? { fifths: keys[0].fifths, mode: keys[0].mode } : { fifths: 0, mode: 'major' },
      keys, carrier, lyricNumbers,
      measures: measures.map(({ index, number, at, len, implicit }) => ({ index, number, at, len, implicit })),
      notes, xml: String(xml),
    };
    if (!lyricNumbers.length) { score.ok = false; score.problem = 'no-lyrics'; }
    return score;
  }

  // ---- yCanta words (#175) ----

  // The few named characters a song line can hold (safeSongLine in lib.js escapes only these), plus numbered ones.
  const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  function decodeEntities(text) {
    return String(text).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
      if (name[0] === '#') {
        const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
      }
      return ENTITIES[name.toLowerCase()] ?? whole;
    });
  }

  // A word as it's compared: lowercase, accents taken off, letters only ("Jesús," → "jesus", "You'd" → "youd").
  function normWord(word) {
    return String(word).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}]/gu, '');
  }

  // One saved line of a song → {index, html, text, chordsAt [{pos, chord}], words [{text, norm, start, end}]}.
  // A chord (<c>G</c>) sits right before the letter it's played on, so its pos is that letter's place in the
  // plain text. A <br> or <div> inside a saved line counts as a space: one saved line is one line of the song.
  function lineOf(html, index) {
    const plain = s => decodeEntities(s.replace(/<br\s*\/?>|<\/?div[^>]*>/gi, ' ').replace(/<[^>]*>/g, ''));
    const chordsAt = [];
    let text = '', pos = 0, m;
    const re = /<c>([\s\S]*?)<\/c>/gi;
    while ((m = re.exec(html))) {
      text += plain(html.slice(pos, m.index));
      const chord = plain(m[1]).trim();
      if (chord) chordsAt.push({ pos: text.length, chord });
      pos = m.index + m[0].length;
    }
    text += plain(html.slice(pos));
    const words = [];
    const wre = /\S+/g;
    let w;
    while ((w = wre.exec(text))) {
      if (/\p{L}/u.test(w[0])) words.push({ text: w[0], norm: normWord(w[0]), start: w.index, end: w.index + w[0].length });
    }
    return { index, html, text, chordsAt, words };
  }

  // A part of a song (a content chunk: [{type}, [lines]]) → its lines, read by lineOf.
  function songLines(chunk) {
    const lines = Array.isArray(chunk?.[1]) ? chunk[1] : [];
    return lines.map((html, index) => lineOf(String(html ?? ''), index));
  }

  // ---- Syllables (#175) ----
  //
  // A word that's the same as the music file's keeps the file's own split (see Matching). A new or changed word
  // is split here: first the fix list (words the patterns get wrong), else Hyphenopoly's patterns. The patterns
  // never split a word near its ends ("ho-ly", "glo-ry", "e-ven"), so when they give fewer pieces than a simple
  // vowel rule does, the rule's split is used.
  // Spanish sinalefa (two words sung on one note, "que_en") is not worked out for changed lines yet: each word
  // gets its own note. (An unchanged line keeps the file's own way of singing it.)

  const HYPHENOPOLY = 'music-libs/hyphenopoly-6.1.0/hyphenopoly.module.js';
  const PATTERNS = { en: 'en-us', es: 'es' };
  const SHY = '­'; // the soft hyphen Hyphenopoly marks each split with
  const FIX = {
    en: [
      'bride-groom', 'a-tone-ment', 'ra-di-ate', 'cry-ing', 'for-ev-er-more', 'long-ing', 'ech-oes', 'ev-ery',
      'heav-en', 'heav-en-ly', 'lov-er', 'won-der', 'glo-ries', 're-demp-tion', 'with-in', 'with-stood',
      'pur-chased', 'dis-o-bey', 'sat-is-fy', 'giv-ing', 'woo-ing', 'mar-vel', 'great-er', 'yearn-ing', 'a-bove',
      'spir-it', 'lin-en', 'good-ness', 'deep-er', 'je-sus', 'on-ly', 'chil-dren', 'be-hold', 'be-stows',
      'spot-less', 'lim-it', 'de-ny', 'an-swer', 'nev-er', 'e-ven', 'ev-er', 'fa-ther', 'oth-ers', 'oth-er', 'to-geth-er',
      'great-est', 'hat-ed', 'emp-tied', 're-deem-er', 'thirst-y', 'hun-gry', "is-n't", "did-n't", "hav-en't",
      'ac-cept-ed', 'ac-cept', 'pos-si-ble', 'ten-der-ly', 'wit-ness-es', 'wit-ness', 'com-fort-er', 'sav-ior',
      'hap-pen', 'tell-ing', 'clos-er', 'bet-ter', 'man-y', 'pov-er-ty', 'be-gin-ning', 'o-me-ga', 'al-pha',
      'emp-ty', 'trib-u-la-tion', 'un-der-stand', 'tes-ti-fy', 'be-lieved', 're-viles', 're-ceive', 'be-cause',
      'spo-ken', 'o-ver-come', 'qui-et-ed', 'qui-et', 'mak-er', 'is-ra-el', 'lift-ed', 'a-lone', 'a-way',
      're-deemed', 'a-bout', 'al-so',
    ],
    es: ['a-le-lu-ya', 'a-mén', 'je-sús'],
  };
  const FIX_MAP = {};
  for (const lang of Object.keys(FIX)) {
    FIX_MAP[lang] = new Map(FIX[lang].map(w => [w.replace(/-/g, ''), w.split('-').map(letterCount)]));
  }

  const HY = {};          // lang → Hyphenopoly's function for it, once loaded
  const HY_SPLITS = {};   // lang → Map of words already split by it
  let hyLoad = null;

  const langCode = lang => {
    const code = String(lang || '').toLowerCase().slice(0, 2);
    return PATTERNS[code] ? code : null;
  };

  // Hyphenopoly's English and Spanish patterns, loaded once, the first time they're needed. If they can't load
  // (offline before they were ever kept), the vowel rules below do the splitting.
  // The browser remembers a failed import() for as long as the page is open, so a try after a failure asks for
  // the file under a slightly different address (?try=2), or it would fail again without even looking (#175).
  let hyTries = 0;
  async function loadHyphenopoly() {
    // Found beside music.js (its <script> tag says where that is), else from the page's own address
    const script = typeof document !== 'undefined' ? document.querySelector('script[src$="music.js"]') : null;
    const base = script ? script.src : (typeof document !== 'undefined' ? document.baseURI : undefined);
    const url = new URL(HYPHENOPOLY, base);
    if (++hyTries > 1) url.searchParams.set('try', hyTries);
    const module = await import(url.href);
    return module.default.config({
      require: ['en-us', 'es'],
      minWordLength: 2, // its usual 6 would leave "glory" and "Lord" alone
      hyphen: SHY,
      loader: (file, dir) => fetch(new URL(file, dir)).then(r => {
        if (!r.ok) throw new Error('Hyphenopoly patterns: ' + r.status);
        return r.arrayBuffer();
      }),
      exceptions: {
        'en-us': FIX.en.filter(w => !w.includes("'")).join(', '),
        es: FIX.es.join(', '),
      },
    });
  }

  // After a failed try, the next is at least this long after it, so a song drawn while offline doesn't ask for
  // the file again on every redraw.
  const HY_RETRY = 30 * 1000;
  let hyFailedAt = 0;
  async function ready(lang) {
    const code = langCode(lang);
    if (!code || HY[code]) return;
    if (!hyLoad && hyFailedAt && Date.now() - hyFailedAt < HY_RETRY) return;
    try {
      if (!hyLoad) hyLoad = loadHyphenopoly();
      const hyphenator = await hyLoad;
      for (const c of Object.keys(PATTERNS)) if (!HY[c]) HY[c] = await hyphenator.get(PATTERNS[c]);
      hyFailedAt = 0;
    } catch (err) {
      hyLoad = null; // tried again later (see HY_RETRY); the vowel rules split words meanwhile
      hyFailedAt = Date.now();
    }
  }
  // Which splitter a language's words get right now: the patterns, or the vowel rules while they can't load.
  // Kept results say which, so ones made by the vowel rules are made again once the patterns are here.
  const splitter = lang => (HY[langCode(lang)] ? 'patterns' : 'vowels');

  // For the tests: use this function in place of Hyphenopoly's for a language. It takes text and gives it back
  // with soft hyphens (U+00AD) where it may split, the way Hyphenopoly does.
  function injectHyphenator(lang, fn) {
    const code = langCode(lang);
    if (!code) return;
    HY[code] = fn;
    HY_SPLITS[code] = new Map();
  }

  // How many sung syllables an English word has, by simple rules (ported from the test scripts' vowel_groups).
  function englishVowelGroups(word) {
    const w = word.replace(/'(s|ve|ll|d|re|m)$/, '').replace(/[^a-z]/g, '');
    let n = (w.match(/[aeiouy]+/g) || []).length;
    if (n > 1 && w.endsWith('e') && !/(le|ee)$/.test(w)) n--;            // a silent e at the end: "praise"
    else if (n > 1 && /[^aeiouytd]ed$/.test(w)) n--;                       // "purchased"
    else if (n > 1 && w.endsWith('es') && !/[^aeiou][^aeiouy]es$/.test(w) && !/(s|x|z|ch|sh|g|c)es$/.test(w)) n--; // "comes"
    return Math.max(1, n);
  }

  // An English word's syllables by rule, as letter counts: cut between groups of vowels; one consonant between
  // them goes with the next syllable, two or more are shared out ("glo-ry", "won-der").
  function englishCounts(word) {
    const total = letterCount(word);
    const n = englishVowelGroups(word);
    if (n <= 1 || total !== word.length - (word.match(/['’]/g) || []).length) return [total];
    const base = word.replace(/'(s|ve|ll|d|re|m)$/, '');
    const spots = [...base.matchAll(/[aeiouy]+/g)].map(m => [m.index, m.index + m[0].length]);
    const cuts = [];
    for (let k = 1; k < spots.length; k++) cuts.push(spots[k][0] - spots[k - 1][1] <= 1 ? spots[k - 1][1] : spots[k - 1][1] + 1);
    const counts = [];
    let last = 0;
    for (const cut of cuts.slice(0, n - 1)) { counts.push(letterCount(word.slice(last, cut))); last = cut; }
    counts.push(letterCount(word.slice(last)));
    return counts.filter(c => c > 0);
  }

  // A Spanish word's syllables by rule, as letter counts. Each syllable has one vowel sound: two strong vowels
  // (a, e, o, or an accented í or ú) side by side are two syllables ("ma-rí-a"), a weak one (i, u) with another
  // vowel makes one ("dios"). One consonant between vowels goes with the next syllable; of two, the second goes,
  // unless they're a pair that stays together (pr, bl, tr, ...); ch, ll and rr count as one letter.
  function spanishCounts(word) {
    const units = [];
    for (let i = 0; i < word.length;) {
      const two = word.slice(i, i + 2), next = word[i + 2] || '';
      if (two === 'ch' || two === 'll' || two === 'rr') { units.push({ s: two, v: false }); i += 2; continue; }
      if ((two === 'qu' || two === 'gu') && /[eéií]/.test(next)) { units.push({ s: two, v: false }); i += 2; continue; } // a silent u
      const c = word[i];
      if ('aeoáéóíú'.includes(c)) units.push({ s: c, v: true, strong: true });
      else if ('iuü'.includes(c) || (c === 'y' && i === word.length - 1 && i > 0 && /[aeiouáéíóú]/.test(word[i - 1]))) units.push({ s: c, v: true, strong: false });
      else units.push({ s: c, v: false });
      i++;
    }
    const nuclei = [];
    units.forEach((u, k) => {
      if (!u.v) return;
      const prev = units[k - 1];
      if (prev && prev.v && !(prev.strong && u.strong)) nuclei[nuclei.length - 1][1] = k;
      else nuclei.push([k, k]);
    });
    if (nuclei.length < 2) return [letterCount(word)];
    const together = /^(pr|br|tr|dr|cr|kr|gr|fr|pl|bl|cl|kl|gl|fl|tl)$/;
    const starts = [0];
    for (let n = 1; n < nuclei.length; n++) {
      const a = nuclei[n - 1][1] + 1, b = nuclei[n][0];
      const cons = units.slice(a, b).map(u => u.s);
      if (cons.length === 0) starts.push(b);
      else if (cons.length === 1) starts.push(a);
      else starts.push(together.test(cons.slice(-2).join('')) ? b - 2 : b - 1);
    }
    starts.push(units.length);
    const counts = [];
    for (let k = 0; k + 1 < starts.length; k++) counts.push(letterCount(units.slice(starts[k], starts[k + 1]).map(u => u.s).join('')));
    return counts.filter(c => c > 0);
  }

  // Cut a word at letter counts ([2, 3] → its first 2 letters, then the rest). Marks such as an apostrophe stay
  // with the letters before them.
  function cutByLetters(word, counts) {
    const pieces = [''];
    let k = 0, seen = 0;
    for (const ch of word) {
      const isLetter = /\p{L}/u.test(ch);
      if (isLetter && seen === counts[k] && k < counts.length - 1) { pieces.push(''); k++; seen = 0; }
      pieces[k] += ch;
      if (isLetter) seen++;
    }
    return pieces;
  }

  function fixCounts(core, code) {
    const map = FIX_MAP[code];
    if (!map) return null;
    const key = core.toLowerCase().replace(/’/g, "'");
    if (map.has(key)) return map.get(key).slice();
    if (code !== 'en') return null;
    const base = key.replace(/'(s|ve|ll|d|re|m)$/, '');
    if (base === key || !map.has(base)) return null;
    const counts = map.get(base).slice();
    counts[counts.length - 1] += letterCount(key.slice(base.length)); // "heaven's": the 's goes on the end
    return counts;
  }

  function patternCounts(low, code) {
    const fn = HY[code];
    if (!fn) return null;
    const kept = HY_SPLITS[code] || (HY_SPLITS[code] = new Map());
    if (!kept.has(low)) {
      let counts = null;
      try { counts = String(fn(low)).split(SHY).map(letterCount); } catch (err) {}
      kept.set(low, counts);
    }
    return kept.get(low);
  }

  function coreSyllables(part, code) {
    const dash = part.endsWith('-') ? '-' : '';
    const core = dash ? part.slice(0, -1) : part;
    if (!core) return [part];
    let counts = fixCounts(core, code);
    if (!counts) {
      const low = core.toLowerCase();
      const rule = code === 'es' ? spanishCounts(low) : englishCounts(low);
      const patterns = patternCounts(low, code);
      const whole = letterCount(low);
      counts = patterns && patterns.reduce((a, b) => a + b, 0) === whole && patterns.length >= rule.length ? patterns : rule;
    }
    const pieces = cutByLetters(core, counts);
    pieces[pieces.length - 1] += dash;
    return pieces;
  }

  // A word → its sung syllables, as pieces that join back into the word exactly: punctuation stays on the
  // outside pieces and capitals as written ("Heaven's," → ["Heav", "en's,"]). A word written with a hyphen
  // ("ever-flowing") splits at it too.
  function syllables(word, lang) {
    word = String(word);
    const code = langCode(lang) || 'en';
    const m = /^([^\p{L}]*)(\p{L}(?:[\p{L}\p{M}'’-]*[\p{L}\p{M}])?)([^\p{L}]*)$/u.exec(word);
    if (!m) return [word];
    const [, pre, core, post] = m;
    const pieces = [];
    core.split(/(?<=-)/).forEach(part => pieces.push(...coreSyllables(part, code)));
    pieces[0] = pre + pieces[0];
    pieces[pieces.length - 1] += post;
    return pieces;
  }

  // ---- Matching (#175) ----

  // The longest run of words two lists have in common, in order (gaps allowed): the pairs of places that match.
  function lcs(a, b) {
    const n = a.length, m = b.length, w = m + 1;
    const T = new Int32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        T[i * w + j] = a[i] === b[j] ? T[(i + 1) * w + j + 1] + 1 : Math.max(T[(i + 1) * w + j], T[i * w + j + 1]);
      }
    }
    const pairs = [];
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { pairs.push([i, j]); i++; j++; }
      else if (T[(i + 1) * w + j] >= T[i * w + j + 1]) i++;
      else j++;
    }
    return pairs;
  }

  // The words of one line of words under the notes (lyric number L), joined from their syllables:
  // [{norm, notes: [note places], sylls: [{text, syllabic, note}]}].
  function fileWords(score, L) {
    const words = [];
    let cur = null;
    score.notes.forEach((note, k) => {
      const lyric = note.lyrics[L];
      if (!lyric || !lyric.text) return;
      const syll = { text: lyric.text, syllabic: lyric.syllabic, note: k };
      if (cur && (lyric.syllabic === 'middle' || lyric.syllabic === 'end')) { cur.sylls.push(syll); cur.notes.push(k); }
      else { cur = { sylls: [syll], notes: [k] }; words.push(cur); }
      if (lyric.syllabic === 'single' || lyric.syllabic === 'end') cur = null;
    });
    for (const word of words) word.norm = normWord(word.sylls.map(s => s.text).join(''));
    return words.filter(word => word.norm);
  }

  // Where a part's words are in the music: every place (lyric number and starting word) where at least half its
  // words are found in order, best first.
  function partCandidates(target, streams) {
    const found = new Map();
    const n = target.length;
    if (!n) return [];
    const span = Math.floor(n * 1.4) + 4;
    const firsts = new Set(target.slice(0, 4));
    for (let pass = 0; pass < 2 && !found.size; pass++) {
      for (const L of Object.keys(streams)) {
        const W = streams[L];
        for (let s = 0; s < W.length; s++) {
          if (pass === 0 && !firsts.has(W[s].norm)) continue; // first try only places that start like the part
          const pairs = lcs(target, W.slice(s, s + span).map(w => w.norm));
          const score = pairs.length / n;
          if (score < 0.5) continue;
          const at = s + pairs[0][1];
          const key = L + ':' + at;
          if (!found.has(key) || found.get(key).score < score) found.set(key, { L, s, pairs, score, at });
        }
      }
    }
    return [...found.values()].sort((a, b) => b.score - a.score || a.at - b.at);
  }

  // Move through the notes from note k by count sung notes (held notes don't count), forward or back.
  function stepNotes(notes, k, count) {
    const dir = count < 0 ? -1 : 1;
    let left = Math.abs(count);
    while (left > 0 && k + dir >= 0 && k + dir < notes.length) { k += dir; if (!notes[k].held) left--; }
    return k;
  }

  const startsWord = note => Object.values(note.lyrics).some(l => l.text && (l.syllabic === 'single' || l.syllabic === 'begin'));

  // Which notes each line of a matched part is sung on. Each line starts at its first word found in the music,
  // moved back by the syllables of any words before it that weren't found. A line with no word found is placed
  // after the line before it, and marked: a line that isn't in the music makes the part show as words.
  function placeLines(part, cand, streams, notes) {
    const W = streams[cand.L];
    const flat = [];
    part.lines.forEach((line, li) => line.words.forEach((word, wi) => flat.push({ li, wi, word })));
    for (const [k, j] of cand.pairs) flat[k].word.match = W[cand.s + j];
    const starts = part.lines.map((line, li) => {
      if (!line.words.length) return null;
      const wi = line.words.findIndex(w => w.match);
      if (wi < 0) { line.unmatched = true; return null; }
      const before = line.words.slice(0, wi).reduce((sum, w) => sum + w.sylls.length, 0);
      return stepNotes(notes, line.words[wi].match.notes[0], -before);
    });
    // Lines with no word found, filled in from the line before (or after) them
    let prev = null;
    part.lines.forEach((line, li) => {
      if (!line.words.length) return;
      if (starts[li] == null && prev != null) starts[li] = stepNotes(notes, starts[prev], part.lines[prev].sylls.length);
      if (starts[li] != null) prev = li;
    });
    for (let li = part.lines.length - 1; li >= 0; li--) {
      if (!part.lines[li].words.length || starts[li] != null) continue;
      const next = starts.findIndex((s, k) => k > li && s != null);
      starts[li] = next >= 0 ? stepNotes(notes, starts[next], -part.lines[li].sylls.length) : 0;
    }
    // Each line starts after the one before it
    let last = -1;
    part.lines.forEach((line, li) => {
      if (starts[li] == null) return;
      if (starts[li] <= last) starts[li] = Math.min(notes.length - 1, last + 1);
      last = starts[li];
    });
    // The part ends after its last word found (and any words after it that weren't), held over any held or
    // slurred notes after it, up to the next word sung (on any line of words) or the next breath (a rest).
    let lastK = -1, lastJ = -1;
    for (const [k, j] of cand.pairs) if (k > lastK) { lastK = k; lastJ = j; }
    const wordAt = Math.min(W.length - 1, cand.s + lastJ + (flat.length - 1 - lastK));
    let end = W[wordAt].notes[W[wordAt].notes.length - 1] + 1;
    while (end < notes.length && !startsWord(notes[end]) && !notes[end].afterRest) end++;
    return { starts, end };
  }

  // Fit a song's words to its music. score comes from read; song is the song doc; content (the parts to fit, the
  // editor's when it's open) defaults to the song's own. Gives a Fit:
  //   {lang, ok, problem, parts, tunes, report}
  //   parts[i]: {index, type, status: 'music'|'words'|'comment', reason, tune, lyric, score, dupOf, borrowedFrom,
  //              first, end, lines: [{index, first, end, slots, syllables, trailing, diff, how, say, level}]}
  //   tunes: [{first, end, parts: [part indexes drawn together], splits: [note places split in two]}]
  //   report: [{part, line, level: 'ok'|'warn'|'bad', say}]
  async function fit(score, song, opts = {}) {
    const content = Array.isArray(opts.content) ? opts.content : (Array.isArray(song?.content) ? song.content : []);
    const lang = opts.lang || langOf(song);
    const parts = content.map((chunk, index) => ({
      index, type: String(chunk?.[0]?.type || 'verse'), status: 'words', reason: null, tune: null, lyric: null,
      score: 0, dupOf: null, borrowedFrom: null, first: null, end: null, lines: [],
    }));
    const result = { lang, ok: false, problem: null, parts, tunes: [], report: [] };
    if (!supports(lang)) { result.problem = 'language'; parts.forEach(p => { p.reason = 'language'; }); return result; }
    if (!score || !score.ok) {
      result.problem = (score && score.problem) || 'unreadable';
      parts.forEach(p => { p.reason = result.problem; });
      return result;
    }
    await ready(lang);
    const notes = score.notes;

    // Each part's lines, words and syllables
    const seen = new Map();
    parts.forEach((part, pi) => {
      part.lines = songLines(content[pi]).map(line => {
        line.words.forEach(word => { word.sylls = syllables(word.text, lang); });
        line.sylls = line.words.flatMap(word => word.sylls);
        return line;
      });
      if (part.type === 'comment') { part.status = 'comment'; part.reason = 'comment'; return; }
      const key = part.lines.map(line => line.words.map(w => w.norm).join(' ')).join('/');
      if (!part.lines.some(line => line.words.length)) { part.reason = 'empty'; return; }
      if (seen.has(key)) { part.dupOf = seen.get(key); return; } // the same words again (a chorus sung twice)
      seen.set(key, pi);
    });

    // Find each part in the music, preferring places another part hasn't taken already
    const streams = {};
    for (const L of score.lyricNumbers) streams[L] = fileWords(score, L);
    const taken = new Set();
    const matched = [];
    for (const part of parts) {
      if (part.status === 'comment' || part.dupOf != null || part.reason === 'empty') continue;
      const target = part.lines.flatMap(line => line.words.map(w => w.norm));
      const cands = partCandidates(target, streams);
      if (!cands.length) continue;
      const overlap = c => c.pairs.some(([, j]) => taken.has(c.L + ':' + (c.s + j)));
      const best = cands.reduce((a, b) => ((b.score - (overlap(b) ? 0.1 : 0)) > (a.score - (overlap(a) ? 0.1 : 0)) ? b : a));
      best.pairs.forEach(([, j]) => taken.add(best.L + ':' + (best.s + j)));
      part.lyric = best.L;
      part.score = Math.round(best.score * 100) / 100;
      const { starts, end } = placeLines(part, best, streams, notes);
      part.starts = starts;
      part.first = starts.find(s => s != null);
      part.end = end;
      part.status = 'music';
      matched.push(part);
    }

    // A part ends before the next part found in the music starts, whatever line of words that one is on: a verse
    // sung before a refrain mustn't run on into it
    for (const part of matched) {
      const next = matched.filter(p => p.first > part.first).reduce((min, p) => Math.min(min, p.first), Infinity);
      if (next < part.end) part.end = next;
    }

    // Parts sung to the same notes are one tune, drawn once with their words stacked: parts whose notes overlap
    // by at least half
    const tunes = [];
    for (const part of [...matched].sort((a, b) => a.first - b.first || a.index - b.index)) {
      const tune = tunes.find(t => {
        const shared = Math.min(t.end, part.end) - Math.max(t.first, part.first);
        return shared > 0 && shared >= 0.5 * Math.min(t.end - t.first, part.end - part.first);
      });
      if (tune) { tune.parts.push(part.index); tune.first = Math.min(tune.first, part.first); tune.end = Math.max(tune.end, part.end); }
      else tunes.push({ first: part.first, end: part.end, parts: [part.index], splits: [] });
    }
    tunes.sort((a, b) => a.first - b.first);
    tunes.forEach((tune, t) => { tune.parts.sort((a, b) => a - b); tune.parts.forEach(pi => { parts[pi].tune = t; }); });

    // A part not in the music (a verse the file doesn't have) is sung to the tune of the first part found of the
    // same kind with the same number of lines
    for (const part of parts) {
      if (part.status !== 'words' || part.dupOf != null || part.reason === 'empty') continue;
      const lineCount = part.lines.filter(l => l.words.length).length;
      const like = matched.find(p => p.type === part.type && p.borrowedFrom == null && p.lines.filter(l => l.words.length).length === lineCount);
      if (!like) { part.reason = 'not-in-file'; continue; }
      part.status = 'music';
      part.borrowedFrom = like.index;
      part.tune = like.tune;
      part.first = like.first;
      part.end = like.end;
      // Its lines go on the notes of that part's lines, in order
      const theirs = like.lines.map((l, li) => (l.words.length ? like.starts[li] : null)).filter(s => s != null);
      let n = 0;
      part.starts = part.lines.map(line => (line.words.length ? theirs[n++] : null));
      tunes[part.tune].parts.push(part.index);
      tunes[part.tune].parts.sort((a, b) => a - b);
    }

    // Fit the words of each tune's parts to its notes, together, since they're drawn together
    tunes.forEach(tune => {
      const out = refit(score, result, tune.parts);
      tune.splits = out.splits;
      tune.parts = tune.parts.filter(pi => parts[pi].status === 'music');
    });

    // A repeated part is placed wherever its first copy is
    for (const part of parts) {
      if (part.dupOf == null) continue;
      const first = parts[part.dupOf];
      Object.assign(part, { status: first.status, reason: first.reason, tune: first.tune, lyric: first.lyric, score: first.score,
        first: first.first, end: first.end, lines: first.lines, borrowedFrom: first.borrowedFrom });
    }

    // The report: a line for each line placed or not, and for each part that isn't in the music
    for (const part of parts) {
      if (part.status === 'comment' || part.dupOf != null || part.reason === 'empty') continue;
      if (part.reason === 'not-in-file') { result.report.push({ part: part.index, line: null, level: 'bad', say: 'Not in the music (shows as words)' }); continue; }
      for (const line of part.lines) {
        if (!line.how) continue;
        result.report.push({ part: part.index, line: line.index, level: line.level, say: line.say });
      }
    }
    result.tunes = tunes.filter(t => t.parts.length);
    result.tunes.forEach((tune, t) => tune.parts.forEach(pi => { parts[pi].tune = t; }));
    parts.forEach(p => { if (p.status !== 'music') p.tune = p.dupOf != null && parts[p.dupOf].status === 'music' ? parts[p.dupOf].tune : null; delete p.starts; });
    result.ok = parts.some(p => p.status === 'music');
    return result;
  }

  // ---- Refit (#175) ----

  // How a note may be split in two (lengths in sixteenth notes): a half note into two quarters, and so on.
  // Rests, grace notes and notes in a triplet (tuplet) are never split. When a split is written into the music
  // to draw (see Building), the note's whole chord (the notes marked <chord/> with it) splits with it, and
  // <divisions> and every <duration>, <forward> and <backup> are first scaled up so the halves stay whole
  // numbers.
  const SPLITS = { 16: [8, 8], 12: [8, 4], 8: [4, 4], 6: [4, 2], 4: [2, 2], 3: [2, 1], 2: [1, 1] };
  const TYPES = { 16: ['whole', 0], 12: ['half', 1], 8: ['half', 0], 6: ['quarter', 1], 4: ['quarter', 0], 3: ['eighth', 1], 2: ['eighth', 0], 1: ['16th', 0] };
  const sixteenths = q => { const s = Math.round(q * 4); return Math.abs(s - q * 4) < 1e-6 ? s : null; };
  // A note length (in quarter notes) → the two lengths it splits into, or null when it can't be split
  function splitLen(q) { const s = SPLITS[sixteenths(q)]; return s ? [s[0] / 4, s[1] / 4] : null; }
  // A note length → how it's written: {type, dots}, or null for a length the split table never makes
  function noteType(q) { const t = TYPES[sixteenths(q)]; return t ? { type: t[0], dots: t[1] } : null; }

  function sayFor(shown, bad, unmatched) {
    if (unmatched) return "isn't in the music: shows as words";
    if (!shown) return 'fits';
    const n = Math.abs(shown), s = n > 1 ? 's' : '';
    if (shown < 0) return bad ? `${n} more notes than syllables: shows as words` : `${n} more note${s} than syllables (held)`;
    return bad ? `${n} more syllables than notes: shows as words` : `${n} more syllable${s} than notes (note split)`;
  }

  // The heart of the refit, for the lines of parts drawn together (tested on its own). notes are a Score's notes;
  // each line is {first, end, S (its syllable count), F (syllables the music file has on lyric L there),
  // L, unchanged (its words are the file's, syllable for syllable), fileNotes (for an unchanged line, the note
  // each syllable is on in the file), unmatched}. Gives {splits, lines: [{diff, how, say, level, bad, slots,
  // places: [[note, half]...] for each syllable, extend: [true where a syllable is held on]}]}.
  //   slots (K0) is the line's sung notes (held notes don't count). A line with more syllables than that needs
  //   notes split; one with fewer holds syllables over notes. More than 2 either way can't be fitted.
  //   Splits are shared by every line drawn over the same notes, so a line that didn't need one holds a
  //   syllable over both halves (the second half of a split note is the first choice to hold over).
  function refitLine(notes, lines) {
    const slotNotes = line => { const out = []; for (let k = line.first; k < line.end; k++) if (!notes[k].held) out.push(k); return out; };
    const info = lines.map(line => {
      const sung = line.first != null && line.end > line.first ? slotNotes(line) : [];
      const K0 = sung.length;
      const over = line.S - K0;                       // more syllables than notes: notes to split
      const under = line.S - (line.F || K0);          // fewer syllables than the file sang there
      const bad = !!line.unmatched || over > 2 || under < -2 || K0 === 0;
      const shown = line.unchanged ? 0 : (over > 0 ? over : (under < 0 ? under : 0));
      return { line, sung, K0, over, bad, shown };
    });
    const split = new Set();
    // Lines needing splits, most first, so the others can use the same notes
    for (const it of info.filter(x => !x.bad && !x.line.unchanged && x.over > 0).sort((a, b) => b.over - a.over)) {
      let need = it.over - it.sung.filter(k => split.has(k)).length;
      if (need <= 0) continue;
      const choices = it.sung.filter(k => !split.has(k) && !notes[k].tuplet && splitLen(notes[k].len))
        .sort((a, b) => notes[b].len - notes[a].len || b - a); // longest first; the later one when two are as long
      if (choices.length < need) { it.bad = true; continue; }
      choices.slice(0, need).forEach(k => split.add(k));
    }
    const out = info.map(it => {
      const { line, sung, K0, shown } = it;
      const res = { diff: shown, slots: K0, bad: it.bad, places: [], extend: [] };
      if (it.bad) {
        Object.assign(res, { how: 'bad', level: 'bad', say: sayFor(shown || it.over, true, line.unmatched) });
        return res;
      }
      const slots = [];
      for (const k of sung) { slots.push([k, 0]); if (split.has(k)) slots.push([k, 1]); }
      let keep; // which slots get a syllable
      if (line.unchanged && line.fileNotes && line.fileNotes.length === line.S) {
        const used = new Set(line.fileNotes);
        keep = slots.map(([k, h]) => h === 0 && used.has(k));
      } else {
        const merges = slots.length - line.S;
        keep = slots.map(() => true);
        if (merges > 0) {
          const scored = slots.map(([k, h], t) => {
            if (t === 0) return { t, score: -Infinity }; // never the first note of a line
            const note = notes[k];
            const parts = splitLen(note.len);
            const at = h ? note.at + parts[0] : note.at;
            const len = h ? parts[1] : (split.has(k) ? parts[0] : note.len);
            const [pk, ph] = slots[t - 1];
            const prevNote = notes[pk], prevParts = splitLen(prevNote.len);
            const prevLen = ph ? prevParts[1] : (split.has(pk) ? prevParts[0] : prevNote.len);
            let score = 0;
            if (h) score += 5;                                                   // the second half of a split note
            if (!h && line.L && !(note.lyrics[line.L] && note.lyrics[line.L].text)) score += 3; // the file held over here too
            if (Math.abs(at - Math.round(at)) > 1e-6) score += 1;               // off the beat
            if (len <= prevLen + 1e-9) score += 1;                               // not longer than the note before
            return { t, score };
          }).sort((a, b) => b.score - a.score || b.t - a.t);
          scored.slice(0, merges).forEach(({ t }) => { keep[t] = false; });
        }
      }
      const taken = slots.filter((s, t) => keep[t]);
      if (taken.length !== line.S) {
        Object.assign(res, { bad: true, how: 'bad', level: 'bad', say: sayFor(shown || it.over || -1, true, false) });
        return res;
      }
      res.places = taken;
      // A syllable is held on when the slot after it gets no syllable of its own
      let t = 0;
      slots.forEach((slot, s) => { if (keep[s]) { res.extend[t] = s + 1 < slots.length && !keep[s + 1]; t++; } });
      const merged = slots.length - line.S;
      res.how = line.unchanged || (shown === 0 && merged === 0) ? 'same' : (it.over > 0 ? 'split' : 'melisma');
      res.level = shown === 0 ? 'ok' : 'warn';
      res.say = sayFor(shown, false, false);
      return res;
    });
    return { splits: [...split].sort((a, b) => a - b), lines: out };
  }

  // Chords onto syllables: a chord at a place in the line goes on the syllable that place is in (or the next one
  // after it). A chord after the last word is left over (trailing): drawn on the next note or rest after the line.
  function chordsOnto(line, sylls) {
    const trailing = [];
    for (const { pos, chord } of line.chordsAt) {
      const target = sylls.find(s => (s.start <= pos && pos < s.end) || pos < s.start);
      if (target) target.chords.push(chord); else trailing.push(chord);
    }
    return trailing;
  }

  // Fit the words of some parts (indexes into fit.parts) drawn together onto their notes. Used by fit for each
  // tune's parts, and later for one part drawn on its own (the projector), where only that part's splits are
  // wanted. A part with any line that can't be fitted, or a line added or taken away, shows whole as words, and
  // the others are fitted again without it. Gives {splits}; sets each part's lines (syllables, how, say).
  function refit(score, fitResult, partIndexes) {
    const notes = score.notes;
    let live = partIndexes.filter(pi => fitResult.parts[pi].status === 'music');
    for (let pass = 0; pass <= partIndexes.length; pass++) {
      const lines = [];
      for (const pi of live) {
        const part = fitResult.parts[pi];
        const starts = part.starts || part.lines.map(l => l.first);
        const placed = part.lines.map((line, li) => ({ line, li, start: starts[li] })).filter(x => x.line.words.length && x.start != null);
        placed.forEach((x, n) => {
          const { line } = x;
          const first = x.start, end = n + 1 < placed.length ? placed[n + 1].start : part.end;
          line.first = first;
          line.end = end;
          // The syllables, with the file's own split for each word that's the same as the file's
          const sylls = [];
          let unchanged = !!part.lyric && line.words.every(w => w.match);
          const fileNotes = [];
          line.words.forEach(word => {
            let pieces = word.sylls, fromFile = false;
            if (word.match && word.match.norm === word.norm) {
              const counts = word.match.sylls.map(s => letterCount(s.text));
              pieces = cutByLetters(word.text, counts);
              fromFile = true;
              if (pieces.length === word.match.sylls.length) word.match.sylls.forEach(s => fileNotes.push(s.note));
              else unchanged = false;
            } else unchanged = false;
            let off = word.start;
            pieces.forEach((text, i) => {
              const syllabic = pieces.length === 1 ? 'single' : i === 0 ? 'begin' : i === pieces.length - 1 ? 'end' : 'middle';
              sylls.push({ text, syllabic, chords: [], fromFile, start: off, end: off + text.length });
              off += text.length;
            });
          });
          let F = 0;
          if (part.lyric) for (let k = first; k < end; k++) if (notes[k].lyrics[part.lyric]?.text) F++;
          if (unchanged && F !== sylls.length) unchanged = false;
          line.trailing = chordsOnto(line, sylls);
          line.syllables = sylls;
          lines.push({ pi, line, req: { first, end, S: sylls.length, F, L: part.lyric, unchanged, fileNotes, unmatched: !!line.unmatched && part.borrowedFrom == null } });
        });
      }
      const res = refitLine(notes, lines.map(x => x.req));
      const failed = new Set();
      lines.forEach((x, n) => {
        const r = res.lines[n];
        Object.assign(x.line, { slots: r.slots, diff: r.diff, how: r.how, say: r.say, level: r.level });
        x.line.syllables.forEach((s, t) => {
          if (r.places[t]) { s.note = r.places[t][0]; s.half = r.places[t][1]; s.extend = !!r.extend[t]; }
          delete s.start; delete s.end;
        });
        if (r.bad) failed.add(x.pi);
      });
      if (!failed.size) return { splits: res.splits };
      for (const pi of failed) {
        const part = fitResult.parts[pi];
        part.status = 'words';
        part.reason = 'needs-fixing';
      }
      live = live.filter(pi => !failed.has(pi));
      if (!live.length) return { splits: [] };
    }
    return { splits: [] };
  }

  // ---- Keys and chords (#175) ----
  //
  // The music follows the key the song is shown in. Notes move by the difference between the keys' home notes
  // (tonics), the same rule the chords follow in myTransposer.js: a song in Em picked to "A" moves up 5 half
  // steps, chords and notes alike. Building the music to draw uses these.

  const LETTERS = 'CDEFGAB';
  const NATURAL = [0, 2, 4, 5, 7, 9, 11];
  const FIFTHS_OF = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, F: -1 };

  function keyInfo(step, alter, minor) {
    const idx = LETTERS.indexOf(step);
    let fifths = FIFTHS_OF[step] + 7 * alter - (minor ? 3 : 0);
    // A key with more than 7 sharps or flats is written the other way (A# major is written Bb major)
    if (fifths > 7 || fifths < -7) {
      const up = fifths > 7 ? 1 : -1; // respell a sharp key with flats, a flat key with sharps
      const newIdx = (idx + up + 7) % 7;
      const pc = (NATURAL[idx] + alter + 12) % 12;
      let newAlter = pc - NATURAL[newIdx];
      if (newAlter > 6) newAlter -= 12;
      if (newAlter < -6) newAlter += 12;
      return keyInfo(LETTERS[newIdx], newAlter, minor);
    }
    const name = step + (alter > 0 ? '#'.repeat(alter) : 'b'.repeat(-alter)) + (minor ? 'm' : '');
    return { name, step, alter, minor, fifths, pc: ((NATURAL[idx] + alter) % 12 + 12) % 12 };
  }

  // A key as yCanta writes it ("G", "Bb", "F#m") → {name, step, alter, minor, fifths, pc}; null if it isn't one
  function keyFromName(name) {
    const m = /^\s*([A-Ga-g])([#b]?)(m(?!aj))?/.exec(String(name || ''));
    if (!m) return null;
    return keyInfo(m[1].toUpperCase(), m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0, !!m[3]);
  }

  // A MusicXML key (<fifths>, <mode>) → the same kind of key
  function keyFromFifths(fifths, mode) {
    const minor = mode === 'minor';
    const n = (Number(fifths) || 0) + (minor ? 3 : 0) + 1;
    const step = 'FCGDAEB'[((n % 7) + 7) % 7];
    return keyInfo(step, Math.floor(n / 7), minor);
  }

  // One note's pitch moved from one key to another, spelled for the new key: the letter moves by as many steps
  // as the keys' home notes do (G to F: F# becomes E). If that would need more than a double sharp or flat,
  // the note is spelled the simplest way instead.
  function respell(pitch, fromKey, toKey) {
    let delta = ((toKey.pc - fromKey.pc) % 12 + 12) % 12;
    if (delta > 5) delta -= 12;
    let steps = ((LETTERS.indexOf(toKey.step) - LETTERS.indexOf(fromKey.step)) % 7 + 7) % 7;
    if (steps > 3) steps -= 7;
    if (delta < 0 && steps > 0) steps -= 7;
    if (delta > 0 && steps < 0) steps += 7;
    const idx = LETTERS.indexOf(pitch.step);
    const midi = (pitch.octave + 1) * 12 + NATURAL[idx] + (pitch.alter || 0) + delta;
    const abs = pitch.octave * 7 + idx + steps;
    let octave = Math.floor(abs / 7), newIdx = ((abs % 7) + 7) % 7;
    let alter = midi - ((octave + 1) * 12 + NATURAL[newIdx]);
    if (Math.abs(alter) > 2) {
      // the nearest letter with at most one sharp or flat, leaning the way the new key does
      let best = null;
      for (let d = -2; d <= 2; d++) {
        const a2 = octave * 7 + newIdx + d, o2 = Math.floor(a2 / 7), i2 = ((a2 % 7) + 7) % 7;
        const al = midi - ((o2 + 1) * 12 + NATURAL[i2]);
        if (Math.abs(al) > 1) continue;
        const cost = Math.abs(al) * 2 + (al !== 0 && Math.sign(al) !== Math.sign(toKey.fifths || 1) ? 1 : 0);
        if (!best || cost < best.cost) best = { cost, o2, i2, al };
      }
      if (best) { octave = best.o2; newIdx = best.i2; alter = best.al; }
    }
    return { step: LETTERS[newIdx], alter, octave };
  }

  const escapeXml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const CHORD_KINDS = {
    '': 'major', m: 'minor', '7': 'dominant', maj7: 'major-seventh', M7: 'major-seventh', m7: 'minor-seventh',
    sus4: 'suspended-fourth', sus: 'suspended-fourth', sus2: 'suspended-second', dim: 'diminished', dim7: 'diminished-seventh',
    aug: 'augmented', '6': 'major-sixth', m6: 'minor-sixth', '9': 'dominant-ninth', maj9: 'major-ninth', m9: 'minor-ninth', add9: 'major',
  };

  // A chord as yCanta writes it ("G", "F#m7", "D/F#", "Gsus") → a MusicXML <harmony> to draw above the notes. The
  // chord's own text is kept (kind text="...") so it shows as written. One that can't be read is kept as text.
  function chordXml(sym) {
    const chord = String(sym).trim();
    const m = /^([A-G])([#b]?)(.*?)(?:\/([A-G])([#b]?))?$/.exec(chord);
    if (!m) return `<harmony print-frame="no"><root><root-step>C</root-step></root><kind text="${escapeXml(chord)}">none</kind></harmony>`;
    const [, root, acc, quality, bass, bassAcc] = m;
    const alter = { '#': 1, b: -1 }[acc];
    let xml = `<harmony print-frame="no"><root><root-step>${root}</root-step>${alter ? `<root-alter>${alter}</root-alter>` : ''}</root>`;
    const kind = CHORD_KINDS[quality] || 'other';
    xml += quality ? `<kind text="${escapeXml(quality)}">${kind}</kind>` : `<kind>${kind}</kind>`;
    if (bass) {
      const bassAlter = { '#': 1, b: -1 }[bassAcc];
      xml += `<bass><bass-step>${bass}</bass-step>${bassAlter ? `<bass-alter>${bassAlter}</bass-alter>` : ''}</bass>`;
    }
    return xml + '</harmony>';
  }

  // ---- Songs (#175) ----

  // Does this song have music saved?
  function has(song) {
    return !!(song && song.music && typeof song.music.mxl === 'string' && song.music.mxl);
  }

  // The song's language, the way the rest of the app works it out: its saved languages (songLangs in lib.js),
  // else the church's usual one.
  function langOf(song) {
    const w = host();
    let langs = [];
    try {
      if (typeof w.songLangs === 'function') langs = w.songLangs(song) || [];
      else if (Array.isArray(song?.langs)) langs = song.langs;
    } catch (err) {}
    let church = 'en';
    try { if (typeof w.churchLang === 'function') church = w.churchLang() || 'en'; } catch (err) {}
    return String(langs[0] || church).toLowerCase();
  }

  // Music shows for English and Spanish songs for now; others show their words.
  const supports = lang => lang === 'en' || lang === 'es';

  // A short fingerprint of some text, to tell two music files (or two drawings) apart without keeping them whole.
  // Every letter counts, so two files that start the same (every .mxl does) still get different fingerprints.
  function fingerprint(text) {
    text = String(text);
    let a = 0x811c9dc5, b = 0x9e3779b9;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      a = Math.imul(a ^ c, 16777619);
      b = Math.imul(b ^ c, 2246822519);
    }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36) + text.length.toString(36);
  }

  // A song's music read into a Score, kept so it's read once.
  const scores = new Map();
  function load(song) {
    if (!has(song)) return Promise.reject(musicError('unreadable'));
    const mxl = song.music.mxl;
    const key = (song._id || '') + '|' + fingerprint(mxl);
    if (!scores.has(key)) {
      if (scores.size > 30) scores.delete(scores.keys().next().value);
      const reading = unzip(mxl).then(read);
      reading.catch(() => scores.delete(key));
      scores.set(key, reading);
    }
    return scores.get(key);
  }

  // A song's music, read and fitted to its words (or to content: the parts being edited) → {score, fit}.
  async function prepare(song, opts = {}) {
    const score = await load(song);
    return { score, fit: await fit(score, song, { content: opts.content }) };
  }

  // What a part is called in a report: "Verse 2", "Chorus", "Bridge".
  const TYPE_NAMES = { verse: 'Verse', chorus: 'Chorus', 'pre-chorus': 'Pre-chorus', 'final chorus': 'Final chorus',
    bridge: 'Bridge', ending: 'Ending', 'no label': 'Part', 'indented no label': 'Part', comment: 'Comment' };
  function partName(content, index) {
    const type = String(content?.[index]?.[0]?.type || 'verse');
    if (type === 'verse') return 'Verse ' + content.slice(0, index + 1).filter(c => String(c?.[0]?.type || 'verse') === 'verse').length;
    if (type === 'no label' || type === 'indented no label') return 'Part ' + (index + 1);
    return TYPE_NAMES[type] || type.charAt(0).toUpperCase() + type.slice(1);
  }

  // For the song editor (no drawing): how the music fits the words being edited. Gives {ok, problem, fit,
  // placed: [part indexes], cantPlace: [{part, line, say}], notInMusic: [part indexes], summary: [sentences]}.
  async function check(song, content) {
    content = Array.isArray(content) ? content : (song?.content || []);
    const out = { ok: false, problem: null, fit: null, placed: [], cantPlace: [], notInMusic: [], summary: [] };
    if (!has(song)) { out.problem = 'no-music'; return out; }
    let score;
    try { score = await load(song); }
    catch (err) { out.problem = err.code || 'unreadable'; out.summary.push(err.message || SAY.unreadable); return out; }
    const result = await fit(score, song, { content });
    out.fit = result;
    out.ok = result.ok;
    out.problem = result.problem;
    if (result.problem) { out.summary.push(SAY[result.problem] || SAY.unreadable); return out; }
    for (const part of result.parts) {
      if (part.dupOf != null || part.status === 'comment' || part.reason === 'empty') continue;
      if (part.status === 'music') out.placed.push(part.index);
      else if (part.reason === 'not-in-file') out.notInMusic.push(part.index);
      else {
        const lines = part.lines.filter(l => l.level === 'bad');
        if (!lines.length) out.cantPlace.push({ part: part.index, line: null, say: "couldn't be placed" });
        lines.forEach(l => out.cantPlace.push({ part: part.index, line: l.index, say: l.say }));
      }
    }
    const names = list => list.map(i => partName(content, i)).join(', ');
    if (out.placed.length) out.summary.push(`Placed: ${names(out.placed)}.`);
    if (out.cantPlace.length) out.summary.push("Couldn't place: " + out.cantPlace.map(c => partName(content, c.part) + (c.line != null ? ` line ${c.line + 1}` : '') + ` (${c.say})`).join('; ') + '.');
    if (out.notInMusic.length) out.summary.push(`Not in the music (shows as words): ${names(out.notInMusic)}.`);
    return out;
  }

  // ---- Building the music to draw (#175) ----
  //
  // The music file is copied, its own words and chord symbols are taken out, and yCanta's go in:
  //   - The stacked page (the whole song, hymnal style): each tune is drawn once, and every part sung to it is
  //     stacked under the notes as lines of words 1, 2, 3 ..., with "1. ", "2. " before each verse when a tune
  //     has more than one. Bars before the first tune and after the last are left out, and so are bars that
  //     only repeat a tune already drawn.
  //   - One part on its own (the projector): only that part's notes and words. Pickup notes before it come with
  //     it, as a short first bar (marked implicit, so it isn't counted as a bar).
  // A part with any line that can't be fitted isn't drawn (it shows as words). Notes are split in two where the
  // refit says, the chords come from the first part of each tune that has chords, and everything is moved to
  // the key the song is shown in. Repeat signs and first and second endings are taken out, since the file is
  // read straight through (see Reading).

  const ATTR_ORDER = ['footnote', 'level', 'divisions', 'key', 'time', 'staves', 'part-symbol', 'instruments', 'clef',
    'staff-details', 'transpose', 'for-part', 'directive', 'measure-style'];
  const EPS = 1e-6;
  const near = (a, b) => Math.abs(a - b) < EPS;

  function parseXml(text) {
    let doc = null;
    try { doc = new (host().DOMParser)().parseFromString(String(text), 'application/xml'); } catch (err) {}
    if (!doc || !doc.documentElement || doc.getElementsByTagName('parsererror').length) throw musicError('unreadable');
    return doc;
  }
  const serialize = node => new (host().XMLSerializer)().serializeToString(node);
  function make(doc, tag, text) {
    const el = doc.createElement(tag);
    if (text != null) el.textContent = String(text);
    return el;
  }
  // A piece of MusicXML written as text (a <harmony>, say), made into an element of doc
  function fragment(doc, text) {
    return doc.importNode(parseXml('<x>' + text + '</x>').documentElement.firstElementChild, true);
  }
  const copyOf = value => (typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value)));
  const docOrder = (a, b) => (a.el === b.el ? 0 : (a.el.compareDocumentPosition(b.el) & 4 ? -1 : 1));

  // One part of the file walked once, before anything is changed: each bar's start, length, the <divisions> in
  // force at its start and the bar settings (key, time, clef ...) in force at its start, plus every <note> in
  // file order (the same count Reading uses for a note's place i) and the <divisions> each one was written with.
  function walkPart(partEl) {
    const state = { divisions: 1 };
    const now = { keys: new Map(), clefs: new Map(), time: null, staves: null, transpose: null };
    const measures = [], noteEls = [], noteDiv = new Map();
    let at = 0;
    for (const measure of kids(partEl, 'measure')) {
      const snap = { divisions: state.divisions, keys: new Map(now.keys), clefs: new Map(now.clefs), time: now.time, staves: now.staves, transpose: now.transpose };
      const { items, len } = walkMeasure(measure, state);
      let div = snap.divisions;
      for (const it of items) {
        if (it.tag === 'attributes') {
          const d = Number(kidText(it.el, 'divisions'));
          if (d > 0) div = d;
          for (const c of it.el.children) {
            if (c.tagName === 'key') { if (!c.getAttribute('number')) now.keys.clear(); now.keys.set(c.getAttribute('number') || '*', c); }
            else if (c.tagName === 'clef') now.clefs.set(c.getAttribute('number') || '1', c);
            else if (c.tagName === 'time') now.time = c;
            else if (c.tagName === 'staves') now.staves = c;
            else if (c.tagName === 'transpose') now.transpose = c;
          }
        } else if (it.tag === 'note') { noteEls.push(it.el); noteDiv.set(it.el, div); }
      }
      measures.push({ el: measure, at, len, snap });
      at = round(at + len);
    }
    return { el: partEl, measures, noteEls, noteDiv };
  }

  // Which key the music is drawn in. The chords move from the song's own key (yCanta's Key) to the key it's
  // shown in, by the difference between the keys' home notes, just as the key wheel moves them. The notes go
  // to the key signature of the key shown, keeping the file's own major or minor: a song in Em picked to "A"
  // is drawn in A minor, and a song written as G whose music is in Em stays in Em until another key is picked.
  // A file written in another key than the song's (music in F, chords in G) is moved to the song's key.
  function keyPlan(score, opts) {
    const from = keyFromFifths(score.key.fifths, score.key.mode);
    const songKey = keyFromName(opts.songKey) || from;
    const shown = keyFromName(opts.key) || songKey;
    const sig = keyInfo(shown.step, shown.alter, songKey.minor).fifths;
    const to = keyFromFifths(sig, from.minor ? 'minor' : 'major');
    const chordDelta = ((shown.pc - songKey.pc) % 12 + 12) % 12;
    return { from, to, chordDelta, shownName: opts.key || opts.songKey || from.name, moved: to.step !== from.step || to.alter !== from.alter };
  }

  // The chord's own text rides along inside the <harmony>, so the drawing shows it just as yCanta writes it
  // (see Drawing: OpenSheetMusicDisplay would otherwise write "Gsus" as "Gsus4" and "C2" as "C").
  function chordTextXml(text) {
    const degree = value => `<degree print-object="no"><degree-value>${value}</degree-value><degree-alter>0</degree-alter><degree-type>add</degree-type></degree>`;
    return degree(999) + [...String(text)].map(ch => degree(1000 + ch.charCodeAt(0))).join('');
  }
  const withoutChordText = xmlText => String(xmlText).replace(/<degree print-object="no">[\s\S]*?<\/degree>/g, '');

  // Make one note (with the notes of its chord) into the first or second half of a split note.
  function shapeHalf(doc, note, duration, type, half) {
    const durEl = kid(note, 'duration');
    if (durEl) durEl.textContent = String(Math.round(duration));
    for (const b of kids(note, 'beam')) b.remove();
    for (const d of kids(note, 'dot')) d.remove();
    let typeEl = kid(note, 'type');
    if (!typeEl) {
      typeEl = make(doc, 'type');
      const after = kid(note, 'voice') || kid(note, 'duration');
      note.insertBefore(typeEl, after ? after.nextSibling : null);
    }
    typeEl.textContent = type.type;
    for (let n = 0; n < type.dots; n++) note.insertBefore(make(doc, 'dot'), typeEl.nextSibling);
    // The first half keeps how the note starts (a tie or slur coming into it); the second half keeps how it ends
    // (a tie or slur going on, a fermata). The two halves are sung on two syllables, so they aren't tied together.
    const gone = half === 'first' ? ['start'] : ['stop'];
    for (const t of kids(note, 'tie')) if (gone.includes(t.getAttribute('type'))) t.remove();
    for (const notations of kids(note, 'notations')) {
      for (const t of kids(notations, 'tied')) if (gone.includes(t.getAttribute('type'))) t.remove();
      for (const s of kids(notations, 'slur')) if (s.getAttribute('type') === (half === 'first' ? 'stop' : 'start')) s.remove();
      if (half === 'first') for (const f of kids(notations, 'fermata')) f.remove();
      else for (const a of kids(notations, 'articulations')) a.remove();
      if (!notations.children.length) notations.remove();
    }
    if (half === 'second') for (const a of kids(note, 'accidental')) a.remove(); // the sharp or flat already holds for the bar
  }

  function addLyric(doc, note, number, text, syllabic, extend) {
    const lyric = make(doc, 'lyric');
    lyric.setAttribute('number', number);
    lyric.appendChild(make(doc, 'syllabic', syllabic || 'single'));
    lyric.appendChild(make(doc, 'text', text));
    if (extend) lyric.appendChild(make(doc, 'extend'));
    const tail = [...note.children].find(c => c.tagName === 'play' || c.tagName === 'listen');
    note.insertBefore(lyric, tail || null);
  }

  // Write one bar again with only what starts between lo and hi (quarter notes from the bar's start), voice by
  // voice: a <forward> where a voice is silent, a <backup> to go back for the next voice. Used where a part
  // starts or ends inside a bar. Words to the conductor (<direction>s) in such a bar are left out.
  function rebuildMeasure(doc, measure, divisions, lo, hi) {
    const state = { divisions };
    const { items } = walkMeasure(measure, state);
    const steps = q => String(Math.max(0, Math.round(q * state.divisions)));
    const attrs = [], left = [], right = [], voices = new Map();
    let chordsBefore = [], last = null;
    for (const it of items) {
      if (it.tag === 'attributes') attrs.push(it.el);
      else if (it.tag === 'barline') (it.el.getAttribute('location') === 'left' ? left : right).push(it.el);
      else if (it.tag === 'harmony') chordsBefore.push(it.el);
      else if (it.tag === 'note') {
        if (it.chord && last) { last.els.push(it.el); continue; }
        const rec = { at: it.at, len: it.len, els: chordsBefore.concat(it.el), keep: it.at >= lo - EPS && it.at < hi - EPS, staff: kidText(it.el, 'staff') };
        chordsBefore = [];
        last = rec;
        if (!voices.has(it.voice)) voices.set(it.voice, []);
        voices.get(it.voice).push(rec);
      }
    }
    while (measure.firstChild) measure.removeChild(measure.firstChild);
    for (const el of attrs.concat(left)) measure.appendChild(el);
    let wrote = false, end = lo;
    for (const [voice, recs] of voices) {
      const keep = recs.filter(r => r.keep);
      if (!keep.length) continue;
      if (wrote && end > lo + EPS) {
        const back = make(doc, 'backup');
        back.appendChild(make(doc, 'duration', steps(end - lo)));
        measure.appendChild(back);
      }
      let pos = lo;
      for (const r of keep) {
        if (r.at > pos + EPS) {
          const fwd = make(doc, 'forward');
          fwd.appendChild(make(doc, 'duration', steps(r.at - pos)));
          fwd.appendChild(make(doc, 'voice', voice));
          if (r.staff) fwd.appendChild(make(doc, 'staff', r.staff));
          measure.appendChild(fwd);
          pos = r.at;
        }
        for (const el of r.els) measure.appendChild(el);
        pos = Math.max(pos, round(r.at + r.len));
      }
      end = pos;
      wrote = true;
    }
    for (const el of right) measure.appendChild(el);
  }

  // A bar after some left out (or the first one kept, when bars before it were left out) gets the settings in
  // force there (divisions, key, time, staves, clefs), or it wouldn't know them. Ones the bar already has stay.
  function addSettings(doc, measure, snap) {
    const add = [];
    if (snap.divisions) add.push(make(doc, 'divisions', snap.divisions));
    for (const k of snap.keys.values()) add.push(k.cloneNode(true));
    if (snap.time) add.push(snap.time.cloneNode(true));
    if (snap.staves) add.push(snap.staves.cloneNode(true));
    for (const c of snap.clefs.values()) add.push(c.cloneNode(true));
    if (snap.transpose) add.push(snap.transpose.cloneNode(true));
    let attrs = null;
    for (const c of measure.children) {
      if (c.tagName === 'attributes') { attrs = c; break; }
      if (c.tagName === 'note' || c.tagName === 'backup' || c.tagName === 'forward') break;
    }
    if (!attrs) { attrs = make(doc, 'attributes'); measure.insertBefore(attrs, measure.firstChild); }
    const has = new Set([...attrs.children].map(c => c.tagName));
    for (const el of add) if (!has.has(el.tagName)) attrs.appendChild(el);
    const rank = el => { const r = ATTR_ORDER.indexOf(el.tagName); return r < 0 ? ATTR_ORDER.length : r; };
    [...attrs.children].sort((a, b) => rank(a) - rank(b)).forEach(el => attrs.appendChild(el));
  }

  // The MusicXML to draw. score comes from read, fitResult from fit. opts:
  //   parts: 'all' (the stacked page, the default) or [index] (that one part on its own),
  //   key: the key the song is shown in ("A", "Bb"; none means the song's own key),
  //   songKey: the song's own key, the key its chords are written in (yCanta's Key).
  // Gives the MusicXML text, or null when there's nothing to draw (no part fits). fitResult isn't changed.
  function xml(score, fitResult, opts = {}) {
    if (!score || !score.ok || !fitResult || !fitResult.ok) return null;
    const notes = score.notes;
    const one = Array.isArray(opts.parts) ? opts.parts[0] : null;
    let fitted = fitResult, groups;
    if (one != null) {
      // One part on its own is fitted again by itself, so only the notes it needs are split
      fitted = copyOf(fitResult);
      let index = one;
      if (fitted.parts[index] && fitted.parts[index].dupOf != null) index = fitted.parts[index].dupOf;
      const part = fitted.parts[index];
      if (!part || part.status !== 'music') return null;
      const { splits } = refit(score, fitted, [index]);
      if (part.status !== 'music') return null;
      groups = [{ parts: [index], splits, first: part.first, end: part.end }];
    } else {
      groups = fitted.tunes.filter(t => t.parts.length)
        .map(t => ({ parts: t.parts.slice().sort((a, b) => a - b), splits: t.splits || [], first: t.first, end: t.end }));
    }
    if (!groups.length) return null;
    const plan = keyPlan(score, opts);
    const Transposer = host().Transposer;
    const moveChord = text => (plan.chordDelta && Transposer && Transposer.transposeChordText
      ? Transposer.transposeChordText(text, plan.chordDelta, plan.shownName) : text);

    const doc = parseXml(score.xml);
    const root = doc.documentElement;
    const parts = kids(root, 'part').map(walkPart);
    const carrier = parts[score.carrier.part];
    const noteEl = k => carrier.noteEls[notes[k].i];

    // 1. The file's own words and chords come out, and so do repeat signs, endings, and D.S./D.C. jumps
    for (const tag of ['lyric', 'harmony']) for (const el of [...root.getElementsByTagName(tag)]) el.remove();
    for (const bar of [...root.getElementsByTagName('barline')]) if (kid(bar, 'repeat') || kid(bar, 'ending')) bar.remove();
    for (const s of [...root.getElementsByTagName('sound')]) {
      if (['dacapo', 'dalsegno', 'segno', 'coda', 'tocoda', 'fine'].some(a => s.hasAttribute(a))) s.remove();
    }
    for (const dir of [...root.getElementsByTagName('direction')]) {
      if (dir.getElementsByTagName('segno').length || dir.getElementsByTagName('coda').length) dir.remove();
    }

    // 2. Before splitting notes, the tune's part counts time in smaller steps when it has to, so each half of a
    // split note is still a whole number of steps (a quarter note of 1 step can't be cut into two halves of 0.5)
    const splits = [...new Set(groups.flatMap(g => g.splits))].sort((a, b) => a - b);
    const whole = x => Math.abs(x - Math.round(x)) < EPS;
    let factor = 1;
    for (const f of [1, 2, 4, 8, 16]) {
      factor = f;
      const fits = splits.every(k => {
        const lens = splitLen(notes[k].len), div = carrier.noteDiv.get(noteEl(k)) * f;
        return lens && whole(lens[0] * div) && whole(lens[1] * div);
      });
      if (fits) break;
    }
    if (factor > 1) {
      for (const tag of ['divisions', 'duration', 'offset']) {
        for (const el of carrier.el.getElementsByTagName(tag)) el.textContent = String(Math.round(Number(el.textContent) * factor));
      }
      for (const [el, d] of carrier.noteDiv) carrier.noteDiv.set(el, d * factor);
      for (const m of carrier.measures) m.snap.divisions *= factor;
    }

    // 3. Split the notes: the note and the notes of its chord, all together
    const second = new Map(); // the first half's note → the second half's
    for (const k of splits) {
      const main = noteEl(k);
      const lens = splitLen(notes[k].len);
      if (!main || !lens) continue;
      const div = carrier.noteDiv.get(main);
      const group = [main];
      for (let next = main.nextElementSibling; next && next.tagName === 'note' && kid(next, 'chord'); next = next.nextElementSibling) group.push(next);
      const halves = group.map(n => n.cloneNode(true));
      group.forEach(n => shapeHalf(doc, n, lens[0] * div, noteType(lens[0]), 'first'));
      halves.forEach(n => shapeHalf(doc, n, lens[1] * div, noteType(lens[1]), 'second'));
      const after = group[group.length - 1];
      const ref = after.nextSibling;
      for (const h of halves) after.parentNode.insertBefore(h, ref);
      second.set(main, halves[0]);
    }
    const slotEl = (k, half) => (half ? second.get(noteEl(k)) : noteEl(k));

    // The tune's own notes and rests in order (after the splits), with where each starts: a chord written after
    // a line's last word goes on the next one
    const seq = [];
    {
      const state = { divisions: 1 };
      let at = 0;
      for (const measure of kids(carrier.el, 'measure')) {
        const { items, len } = walkMeasure(measure, state);
        for (const it of items) if (it.tag === 'note' && !it.chord && !it.grace && it.voice === score.carrier.voice) seq.push({ el: it.el, at: round(at + it.at) });
        at = round(at + len);
      }
    }
    const seqAt = new Map(seq.map((s, n) => [s.el, n]));

    // 4. yCanta's words under the notes, and its chords above them
    const verseNo = {};
    let verses = 0;
    for (const p of fitted.parts) if (p.type === 'verse') verseNo[p.index] = ++verses;
    // The last chord written is remembered from one tune to the next (the tunes run in the music's order), so a
    // verse that ends on A followed by a chorus that starts on A shows A only once (#175)
    let prev = null;
    for (const g of [...groups].sort((a, b) => a.first - b.first)) {
      g.parts.forEach((pi, n) => {
        const part = fitted.parts[pi];
        const prefix = one == null && g.parts.length > 1 && part.type === 'verse' ? verseNo[pi] + '. ' : '';
        let first = true;
        for (const line of part.lines) {
          for (const s of line.syllables || []) {
            if (s.note == null) continue;
            const target = slotEl(s.note, s.half);
            if (!target) continue;
            // a word's last syllable held over more notes gets a line after it (a syllable inside a word gets dashes)
            const held = !!s.extend && (s.syllabic === 'single' || s.syllabic === 'end');
            addLyric(doc, target, String(n + 1), (first ? prefix : '') + s.text, s.syllabic, held);
            first = false;
          }
        }
      });
      const hasChords = p => p.lines.some(l => (l.syllables || []).some(s => s.chords && s.chords.length) || (l.trailing || []).length);
      const chordPart = g.parts.map(pi => fitted.parts[pi]).find(hasChords);
      if (!chordPart) continue;
      const endAt = g.end < notes.length ? notes[g.end].at : Infinity;
      const plans = [], planOf = new Map();
      const put = (el, text, offset) => {
        if (!planOf.has(el)) { const p = { el, chords: [] }; planOf.set(el, p); plans.push(p); }
        planOf.get(el).chords.push({ text, offset });
      };
      const duration = el => Number(kidText(el, 'duration')) || 0;
      // Two chords on one syllable: the second comes partway through its note
      const putOn = (el, text) => {
        const n = planOf.has(el) ? planOf.get(el).chords.length : 0;
        put(el, text, n ? Math.round(duration(el) * n / (n + 1)) : 0);
      };
      const lines = chordPart.lines.map(line => ({ line, sylls: (line.syllables || []).filter(s => s.note != null && slotEl(s.note, s.half)) }));
      const onSyllable = new Set();
      for (const { sylls } of lines) {
        for (const s of sylls) for (const c of s.chords) { const el = slotEl(s.note, s.half); putOn(el, c); onSyllable.add(el); }
      }
      // A chord after a line's last word goes on the tune's next note or rest (a held note, a rest), when that's
      // still in this tune and no word's chord is on it; otherwise partway through the last word's note
      for (const { line, sylls } of lines) {
        if (!line.trailing || !line.trailing.length || !sylls.length) continue;
        const lastEl = slotEl(sylls[sylls.length - 1].note, sylls[sylls.length - 1].half);
        const n = seqAt.get(lastEl);
        const next = n != null ? seq[n + 1] : null;
        const free = next && next.at < endAt - EPS && !onSyllable.has(next.el);
        for (const c of line.trailing) putOn(free ? next.el : lastEl, c);
      }
      plans.sort(docOrder);
      for (const p of plans) {
        for (const c of p.chords) {
          const text = moveChord(c.text);
          if (text === prev) continue; // the same chord twice in a row is written once
          prev = text;
          let extra = chordTextXml(text);
          if (c.offset) extra += `<offset>${c.offset}</offset>`;
          const staff = kidText(p.el, 'staff');
          if (staff) extra += `<staff>${escapeXml(staff)}</staff>`;
          p.el.parentNode.insertBefore(fragment(doc, chordXml(text).replace(/<\/harmony>$/, extra + '</harmony>')), p.el);
        }
      }
    }

    // 5. Only the bars being drawn are kept
    const startNote = Math.min(...groups.map(g => g.first));
    const endNote = Math.max(...groups.map(g => g.end));
    const cutStart = notes[startNote].at;
    const lastM = score.measures[notes[endNote - 1].m];
    let cutEnd = round(lastM.at + lastM.len);
    if (endNote < notes.length) cutEnd = Math.min(cutEnd, notes[endNote].at);
    const inTune = k => groups.some(g => k >= g.first && k < g.end);
    const sungIn = score.measures.map(() => []);
    notes.forEach((note, k) => sungIn[note.m].push(k));
    const kept = score.measures.map((m, mi) => {
      const mEnd = round(m.at + m.len);
      if (mEnd <= cutStart + EPS && !(m.len === 0 && near(m.at, cutStart))) return false;
      if (m.at >= cutEnd - EPS) return false;
      // a bar whose notes all belong to no tune being drawn repeats one already drawn
      if (sungIn[mi].length && !sungIn[mi].some(inTune)) return false;
      return true;
    });
    for (const part of parts) {
      part.measures.forEach((m, mi) => {
        if (mi >= kept.length || !kept[mi]) { m.el.remove(); return; }
        const sm = score.measures[mi];
        const lo = Math.max(0, round(cutStart - sm.at)), hi = Math.min(sm.len, round(cutEnd - sm.at));
        if (lo > EPS || hi < sm.len - EPS) rebuildMeasure(doc, m.el, m.snap.divisions, lo, hi);
        if (lo > EPS) m.el.setAttribute('implicit', 'yes'); // a short first bar: a pickup
      });
      part.measures.forEach((m, mi) => {
        if (!kept[mi] || mi === 0) return;
        if (!kept[mi - 1]) addSettings(doc, m.el, m.snap);
      });
    }

    // 6. The key the song is shown in: every note, every key signature (a key change partway through moves by
    // the same step), and the sharps and flats drawn before notes, which the drawing works out again itself
    if (plan.moved) {
      const { from, to } = plan;
      for (const p of root.getElementsByTagName('pitch')) {
        const stepEl = kid(p, 'step'), alterEl = kid(p, 'alter'), octEl = kid(p, 'octave');
        if (!stepEl || !octEl) continue;
        const np = respell({ step: stepEl.textContent.trim(), alter: Number(alterEl && alterEl.textContent) || 0, octave: Number(octEl.textContent) }, from, to);
        stepEl.textContent = np.step;
        octEl.textContent = String(np.octave);
        if (np.alter) {
          if (alterEl) alterEl.textContent = String(np.alter);
          else p.insertBefore(make(doc, 'alter', np.alter), octEl);
        } else if (alterEl) alterEl.remove();
      }
      for (const keyEl of root.getElementsByTagName('key')) {
        const fifthsEl = kid(keyEl, 'fifths');
        if (!fifthsEl) continue;
        const k = keyFromFifths(Number(fifthsEl.textContent), kidText(keyEl, 'mode') || 'major');
        const home = respell({ step: k.step, alter: k.alter, octave: 4 }, from, to);
        fifthsEl.textContent = String(keyInfo(home.step, home.alter, k.minor).fifths);
      }
      for (const acc of [...root.getElementsByTagName('accidental')]) acc.remove();
    }
    return serialize(doc);
  }

  // What a part left as words is told (the song view puts it beside the part)
  function partSay(fitResult, part) {
    if (fitResult.problem) return SAY[fitResult.problem] || SAY.unreadable;
    if (part.reason === 'not-in-file') return 'Not in the music (shows as words)';
    const bad = part.lines.find(l => l.level === 'bad');
    if (bad) return `Line ${bad.index + 1}: ${bad.say}`;
    return "Couldn't be placed in the music (shows as words)";
  }

  // Kept results, so a song is built and drawn once for each way it's shown
  function remember(map, key, value, most) {
    if (map.size >= most) map.delete(map.keys().next().value);
    map.set(key, value);
    if (value && typeof value.catch === 'function') value.catch(() => { if (map.get(key) === value) map.delete(key); });
    return value;
  }
  const songPrint = song => [song._id || '', song._rev || '', fingerprint(song.music.mxl), fingerprint(JSON.stringify(song.content || [])),
    song.key || '', langOf(song), splitter(langOf(song))].join('|');

  // The stacked page for a song: {xml, covered, left, problem}. covered: the parts drawn in the music (a repeated
  // chorus too, when its first copy is drawn); left: [{index, say, reason}] the parts that show as words, and why
  // (reason 'not-in-file': the music doesn't have that part; 'needs-fixing': its words changed too much to fit).
  // xml is null when no part is drawn. opts.key: the key it's shown in.
  const pages = new Map();
  async function page(song, opts = {}) {
    if (!has(song)) return { xml: null, covered: [], left: [], problem: 'no-music' };
    if (supports(langOf(song))) await ready(langOf(song)); // first, so the kept result says which splitter made it
    const key = songPrint(song) + '|' + (opts.key || '');
    if (pages.has(key)) return pages.get(key);
    return remember(pages, key, (async () => {
      const { score, fit: fitted } = await prepare(song);
      const out = { xml: null, covered: [], left: [], problem: fitted.problem };
      for (const part of fitted.parts) {
        if (part.status === 'comment' || part.reason === 'empty') continue;
        if (part.status === 'music') out.covered.push(part.index);
        else out.left.push({ index: part.index, say: partSay(fitted, part), reason: part.reason || null });
      }
      out.xml = xml(score, fitted, { parts: 'all', key: opts.key, songKey: song.key });
      if (!out.xml) {
        out.left = out.left.concat(out.covered.map(index => ({ index, say: partSay(fitted, fitted.parts[index]), reason: fitted.parts[index].reason || null }))).sort((a, b) => a.index - b.index);
        out.covered = [];
      }
      return out;
    })(), 40);
  }

  // One part of a song on its own (the projector): its MusicXML, or null when that part shows as words.
  const partPages = new Map();
  async function partXml(song, index, opts = {}) {
    if (!has(song)) return null;
    if (supports(langOf(song))) await ready(langOf(song));
    const key = songPrint(song) + '|' + index + '|' + (opts.key || '');
    if (partPages.has(key)) return partPages.get(key);
    return remember(partPages, key, (async () => {
      const { score, fit: fitted } = await prepare(song);
      return xml(score, fitted, { parts: [index], key: opts.key, songKey: song.key });
    })(), 60);
  }

  // ---- Drawing (#175) ----
  //
  // OpenSheetMusicDisplay (OSMD, music-libs/) draws MusicXML as an SVG picture. It's big and only songs with
  // music need it, so it's fetched the first time music is drawn and never with the app itself; the service
  // worker then keeps it in MUSIC_CACHE (sw.js). With no internet that first time, the drawing says
  // SAY.offline (the error's code is 'offline').
  //
  // Checked when this was built (#175), with OSMD 3.0.0 in Chrome:
  //   - OSMD draws in a box that's off the screen and hidden with visibility:hidden (not display:none, which
  //     gives it no size), so a drawing can be made and cut up before anyone sees it.
  //   - OSMD doesn't show a chord the way it's written in <kind text="...">: it writes its own name for the
  //     chord's kind, so "Gsus" came out "Gsus4", "C2" came out "C" and "F#m7b5" came out "F#". So each chord's
  //     own text rides along in its <harmony> as <degree> numbers (999, then 1000 + each letter's code), and
  //     OSMD's chord namer (ChordSymbolContainer.calculateChordText) is wrapped to read the text back. Now
  //     "Gsus", "D/F#", "Am7" and "C2" show just as yCanta writes them.
  //   - Colors: defaultColorMusic, defaultColorLabel and the other color options reach every notehead, stem,
  //     staff line, word and chord, so dark mode just passes the text color. (Anything still black is
  //     recolored too, to be safe.)
  //   - A short first bar (implicit), <forward> gaps and several voices with <backup> between them draw.
  //   - Each line of music (a "system") is found from OSMD's own layout (GraphicSheet.MusicPages[0].
  //     MusicSystems); the drawing is cut halfway between lines, and each piece of the picture goes with the
  //     line its middle is in. The words under a line stay with it.

  const OSMD_FILE = 'music-libs/opensheetmusicdisplay-3.0.0.min.js';
  const MUSIC_CACHE = 'music-v1'; // the service worker's name for the cache the music libraries are kept in (sw.js)
  let osmdFile = OSMD_FILE;
  let osmdWait = null;
  let chordTextOK = false;

  // A file beside music.js (its <script> tag says where that is), else from the page's own address
  function besideMusic(path) {
    const script = typeof document !== 'undefined' ? document.querySelector('script[src$="music.js"]') : null;
    const base = script ? script.src : (typeof document !== 'undefined' ? document.baseURI : undefined);
    return new URL(path, base).href;
  }

  function wrapChordNamer(O) {
    const C = O && O.ChordSymbolContainer;
    if (C && typeof C.calculateChordText === 'function') {
      if (!C.calculateChordText.yCanta) {
        const theirs = C.calculateChordText;
        const ours = function (chord) {
          const d = chord && chord.degrees;
          if (Array.isArray(d) && d.length && d[0] && d[0].value === 999) return d.slice(1).map(x => String.fromCharCode(x.value - 1000)).join('');
          return theirs.apply(this, arguments);
        };
        ours.yCanta = true;
        C.calculateChordText = ours;
      }
      chordTextOK = true;
    }
    return O;
  }

  // OpenSheetMusicDisplay, loaded once
  function lib() {
    const w = host();
    if (w.opensheetmusicdisplay) return Promise.resolve(wrapChordNamer(w.opensheetmusicdisplay));
    if (osmdWait) return osmdWait;
    osmdWait = new Promise((resolve, reject) => {
      if (typeof document === 'undefined') { osmdWait = null; reject(musicError('offline')); return; }
      const src = besideMusic(osmdFile);
      const script = document.createElement('script');
      script.src = src;
      const fail = () => {
        script.remove();
        osmdWait = null;
        // A broken copy kept on this device would break music here for good: let it go, so the next try fetches it again
        try { if (w.caches) w.caches.open(MUSIC_CACHE).then(c => c.delete(src)).catch(() => {}); } catch (err) {}
        reject(musicError('offline'));
      };
      script.onload = () => (w.opensheetmusicdisplay ? resolve(wrapChordNamer(w.opensheetmusicdisplay)) : fail());
      script.onerror = fail;
      document.head.appendChild(script);
    });
    return osmdWait;
  }

  const BLACK = /^(#000|#000000|black|rgb\(0,\s*0,\s*0\))$/i;
  async function render(O, el, xmlText, zoom, color) {
    const osmd = new O.OpenSheetMusicDisplay(el, {
      backend: 'svg', autoResize: false, drawTitle: false, drawSubtitle: false, drawComposer: false, drawLyricist: false,
      drawCredits: false, drawPartNames: false, drawPartAbbreviations: false, drawMeasureNumbers: false,
      drawMetronomeMarks: false, autoBeam: false, drawingParameters: 'compact', newSystemFromXML: false,
      defaultColorMusic: color, defaultColorNotehead: color, defaultColorStem: color, defaultColorRest: color,
      defaultColorLabel: color, defaultColorTitle: color,
    });
    const rules = osmd.EngravingRules;
    if (rules) { rules.DefaultColorLyrics = color; rules.StaffLineColor = color; rules.LedgerLineColorDefault = color; }
    await osmd.load(chordTextOK ? xmlText : withoutChordText(xmlText));
    osmd.zoom = zoom;
    osmd.render();
    const svg = el.querySelector('svg');
    if (svg && !BLACK.test(color)) {
      // Anything the color options missed: black written out, or no color given (which SVG draws black)
      svg.setAttribute('fill', color);
      for (const node of svg.querySelectorAll('*')) {
        for (const a of ['fill', 'stroke']) {
          const v = node.getAttribute(a);
          if (v && BLACK.test(v.trim())) node.setAttribute(a, color);
          if (node.style && node.style[a] && BLACK.test(node.style[a])) node.style[a] = color;
        }
      }
    }
    return osmd;
  }

  // Where each line of music is, in pixels from the top of the drawing
  function systemBands(osmd) {
    const unit = 10 * (osmd.zoom || 1); // OSMD measures in staff spaces: 10 pixels each at zoom 1
    const pagesDrawn = (osmd.GraphicSheet && osmd.GraphicSheet.MusicPages) || [];
    const out = [];
    for (const sys of (pagesDrawn[0] && pagesDrawn[0].MusicSystems) || []) {
      const ps = sys.PositionAndShape;
      const y = ps.AbsolutePosition.y;
      out.push({ top: (y + ps.BorderMarginTop) * unit, bottom: (y + ps.BorderMarginBottom) * unit });
    }
    return out;
  }

  // Cut a drawing into one SVG per line of music. Each piece of the picture goes with the line its middle is in;
  // a group that reaches over two lines is looked into, piece by piece.
  function cutSystems(svg, bands, color) {
    const box = svg.getBoundingClientRect();
    const width = Math.round(box.width), height = box.height;
    const vb = svg.viewBox && svg.viewBox.baseVal && svg.viewBox.baseVal.width ? svg.viewBox.baseVal : { x: 0, y: 0, width: box.width, height: box.height };
    const unit = vb.width / box.width; // the picture's own units in one pixel
    if (!bands.length) bands = [{ top: 0, bottom: height }];
    const n = bands.length;
    const cuts = bands.map((b, i) => (i + 1 < n ? (b.bottom + bands[i + 1].top) / 2 : Infinity));
    const lineAt = y => { for (let i = 0; i < n; i++) if (y < cuts[i]) return i; return n - 1; };
    const reach = bands.map(b => ({ top: b.top, bottom: b.bottom }));
    const shared = [];
    const pieces = bands.map(() => ({ clones: new Map(), top: [] }));
    const placeIn = (i, node) => {
      let parent = null;
      const chain = [];
      for (let p = node.parentNode; p && p !== svg; p = p.parentNode) chain.unshift(p);
      for (const anc of chain) {
        let c = pieces[i].clones.get(anc);
        if (!c) {
          c = anc.cloneNode(false);
          pieces[i].clones.set(anc, c);
          if (parent) parent.appendChild(c); else pieces[i].top.push(c);
        }
        parent = c;
      }
      const copy = node.cloneNode(true);
      if (parent) parent.appendChild(copy); else pieces[i].top.push(copy);
    };
    const visit = node => {
      const tag = node.tagName.toLowerCase();
      if (tag === 'defs' || tag === 'style') { shared.push(node); return; }
      const r = node.getBoundingClientRect();
      if (!r.width && !r.height) { for (const c of node.children) visit(c); return; }
      const top = r.top - box.top, bottom = r.bottom - box.top;
      if (node.children.length && lineAt(top + 0.5) !== lineAt(bottom - 0.5)) { for (const c of node.children) visit(c); return; }
      const i = lineAt((top + bottom) / 2);
      reach[i].top = Math.min(reach[i].top, top);
      reach[i].bottom = Math.max(reach[i].bottom, bottom);
      placeIn(i, node);
    };
    for (const c of [...svg.children]) visit(c);
    const sharedText = shared.map(serialize).join('');
    return pieces.map((piece, i) => {
      const top = Math.max(0, Math.floor(reach[i].top - 2));
      const bottom = Math.min(Math.ceil(height), Math.ceil(reach[i].bottom + 2));
      const h = Math.max(1, bottom - top);
      const viewBox = `${round(vb.x)} ${round(vb.y + top * unit)} ${round(width * unit)} ${round(h * unit)}`;
      const inner = sharedText + piece.top.map(serialize).join('');
      return {
        svg: `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${width}" height="${h}" viewBox="${viewBox}" fill="${escapeXml(color)}">${inner}</svg>`,
        top, height: h, width, viewBox, inner,
      };
    });
  }

  // A box off the screen to draw in: hidden with visibility (not display:none, so it has a size to draw to)
  function offscreen(width) {
    const el = document.createElement('div');
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = `position:absolute;left:-100000px;top:0;width:${width}px;visibility:hidden;pointer-events:none`;
    document.body.appendChild(el);
    return el;
  }

  // Draw MusicXML into el, where it's seen (the song view). opts: zoom (1 is OSMD's usual size), color (the
  // notes and words, e.g. the page's text color in dark mode). Gives {height, systems: [{top, bottom}]}.
  async function draw(el, xmlText, opts = {}) {
    const O = await lib();
    el.innerHTML = '';
    const osmd = await render(O, el, xmlText, opts.zoom || 1, opts.color || '#000000');
    const svg = el.querySelector('svg');
    return { height: svg ? svg.getBoundingClientRect().height : 0, systems: systemBands(osmd) };
  }

  // Draw MusicXML off the screen and cut it into one SVG per line of music:
  // {width, height, systems: [{svg, top, height, width}]}. opts: width (pixels), zoom, color.
  const drawings = new Map();
  function svgs(xmlText, opts = {}) {
    const width = Math.max(120, Math.round(opts.width || 600)), zoom = opts.zoom || 1, color = opts.color || '#000000';
    const key = fingerprint(xmlText) + '|' + width + '|' + zoom + '|' + color;
    if (drawings.has(key)) return drawings.get(key);
    return remember(drawings, key, (async () => {
      const O = await lib();
      const el = offscreen(width);
      try {
        const osmd = await render(O, el, xmlText, zoom, color);
        const svg = el.querySelector('svg');
        if (!svg) return { width, height: 0, systems: [] };
        const systems = cutSystems(svg, systemBands(osmd), color);
        return { width, height: systems.reduce((sum, s) => sum + s.height, 0), systems };
      } finally {
        el.remove();
      }
    })(), 24);
  }

  // Lines of music stacked into one SVG (a projector slide)
  function stack(list, width, color) {
    let y = 0;
    const inner = list.map(s => {
      const piece = `<svg x="0" y="${y}" width="${s.width}" height="${s.height}" viewBox="${s.viewBox}">${s.inner}</svg>`;
      y += s.height;
      return piece;
    }).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${width}" height="${y}" viewBox="0 0 ${width} ${y}" fill="${escapeXml(color)}">${inner}</svg>`;
  }

  // The projector's slides for a song: index is a part (that part on its own) or 'whole' (the stacked page).
  // opts: width and height of the slide in pixels, color, key. The music is drawn as big as fits (up to 2.5
  // times OSMD's usual size); a part too tall is drawn smaller, up to four steps but never so small a staff
  // space is under a 70th of the slide's height, and then goes over more than one slide, split between lines
  // of music. Gives [svg text, ...], or [] when that part shows as words.
  async function slides(song, index, opts = {}) {
    const width = Math.round(opts.width || 800), height = Math.round(opts.height || 600), color = opts.color || '#000000';
    const xmlText = index === 'whole' ? (await page(song, opts)).xml : await partXml(song, index, opts);
    if (!xmlText) return [];
    let zoom = Math.min(2.5, height / 400);
    const smallest = height / 70;
    let drawn = await svgs(xmlText, { width, zoom, color });
    for (let step = 0; step < 4 && drawn.height > height && 10 * zoom * 0.85 >= smallest; step++) {
      zoom = round(zoom * 0.85);
      drawn = await svgs(xmlText, { width, zoom, color });
    }
    const out = [];
    let cur = [], used = 0;
    for (const sys of drawn.systems) {
      if (cur.length && used + sys.height > height) { out.push(cur); cur = []; used = 0; }
      cur.push(sys);
      used += sys.height;
    }
    if (cur.length) out.push(cur);
    return out.map(list => stack(list, width, color));
  }

  // The music for a PDF songbook, in black: {covered, left, at, systems: [{svg, width, height}]}, one SVG per
  // line of music so pages break between lines. One pixel of the drawing is one point on the page. at: the first
  // part covered (where the music goes in the song). opts: zoom (follows the book's text size), key.
  async function pdf(song, widthPt, opts = {}) {
    const p = await page(song, { key: opts.key });
    const out = { covered: p.covered, left: p.left, at: p.covered.length ? Math.min(...p.covered) : null, systems: [] };
    if (!p.xml) return out;
    const drawn = await svgs(p.xml, { width: widthPt, zoom: opts.zoom || 0.75, color: '#000000' });
    out.systems = drawn.systems.map(s => ({ svg: s.svg, width: s.width, height: s.height }));
    return out;
  }

  const api = {
    MAX_MXL, MAX_XML, SAY,
    needZip, unzip, fromFile,
    read, walkMeasure,
    songLines, normWord,
    ready, syllables, injectHyphenator,
    fit, refit,
    keyFromName, keyFromFifths, respell, chordXml, splitLen, noteType,
    has, langOf, supports, load, prepare, check, partName, fingerprint,
    xml, page, partXml,
    lib, draw, svgs, slides, pdf,
    _test: { normWord, lcs, syllables, refitLine, respell, keyFromName, keyFromFifths, chordXml, splitLen, noteType,
      fileWords, englishCounts, spanishCounts, decodeEntities, cutByLetters, lineOf, keyPlan, fingerprint, saysUtf8, splitter,
      // the tests point the drawing library at a file that isn't there, to see what happens offline
      libFile(path) { osmdFile = path || OSMD_FILE; osmdWait = null; },
      // and let the next try at Hyphenopoly happen now, not HY_RETRY after a failed one
      hyRetryNow() { hyFailedAt = 0; } },
  };
  return api;
})();
// Also on window, so the presentation's frame can reach it (window.parent.Music)
if (typeof window !== 'undefined') window.Music = Music;
