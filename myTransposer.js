/*!
 * Vanilla JavaScript Chord Transposer v2.0
 * Based on original jQuery plugin by Jesse Gavin
 * Converted to vanilla JS
 *
 * Copyright 2010, Jesse Gavin
 * Dual licensed under the MIT or GPL Version 2 licenses.
 * http://codegavin.com/license
 */

// Wrap everything in an IIFE to avoid polluting global namespace
(function() {
  // The list of keys and the chord speller below sit outside the key wheel, so the sheet music (#175, music.js)
  // spells chords with exactly the same rules as the song view: Transposer.transposeChordText at the bottom.
  const keys = [
    { name: 'Ab', value: 0, type: 'F' },
    { name: 'A', value: 1, type: 'N' },
    { name: 'A#', value: 2, type: 'S' },
    { name: 'Bb', value: 2, type: 'F' },
    { name: 'B', value: 3, type: 'N' },
    { name: 'C', value: 4, type: 'N' },
    { name: 'C#', value: 5, type: 'S' },
    { name: 'Db', value: 5, type: 'F' },
    { name: 'D', value: 6, type: 'N' },
    { name: 'D#', value: 7, type: 'S' },
    { name: 'Eb', value: 7, type: 'F' },
    { name: 'E', value: 8, type: 'N' },
    { name: 'F', value: 9, type: 'N' },
    { name: 'F#', value: 10, type: 'S' },
    { name: 'Gb', value: 10, type: 'F' },
    { name: 'G', value: 11, type: 'N' },
    { name: 'G#', value: 0, type: 'S' }
  ];

  function getKeyByName(name) {
    if (name.endsWith('m')) {
      name = name.slice(0, -1);
    }
    return keys.find(key => key.name === name);
  }

  function getChordRoot(input) {
    if (input.length > 1 && (input[1] === 'b' || input[1] === '#')) {
      return input.slice(0, 2);
    }
    return input[0];
  }

  function getNewKey(oldKey, delta, targetKey) {
    const oldKeyObj = getKeyByName(oldKey);
    if (!oldKeyObj) return null;

    let keyValue = oldKeyObj.value + delta;
    keyValue = (keyValue + 12) % 12; // Handle wrap-around

    const preferredType = ['A', 'A#', 'B', 'C', 'C#', 'D', 'D#', 'E', 'F#', 'G', 'G#']
      .includes(targetKey.name) ? 'S' : 'F';

    return keys.find(key => 
      key.value === keyValue && 
      (key.type === 'N' || key.type === preferredType)
    ) || keys.find(key => key.value === keyValue);
  }

  // One chord's text moved by delta half steps toward targetKey (a key from the list above). Each chord name
  // in the text moves on its own, so a slash chord keeps both of its notes: D/F# up a step is E/G#. (It used
  // to put the first one in place of both, so D/F# came out E/E.)
  function transposeChordWith(text, delta, targetKey, chordReplaceRegex) {
    return text.replace(chordReplaceRegex, oldChord => {
      const oldChordRoot = getChordRoot(oldChord);
      const newChordRoot = getNewKey(oldChordRoot, delta, targetKey);
      return newChordRoot ? newChordRoot.name + oldChord.slice(oldChordRoot.length) : oldChord;
    });
  }

  // A line of only chords (a part written as chord lines): each chord moves, and a longer new chord eats one of
  // the spaces after it, so the chords after it stay lined up
  function transposeLine(line, delta, targetKey) {
    const newline = [];
    let diff = 0;
    const tokens = line.split(' ');

    tokens.forEach(token => {
      if (token) {
        const oldChordRoot = getChordRoot(token);
        const newChordRoot = getNewKey(oldChordRoot, delta, targetKey);
        if (newChordRoot) {
          const newChord = newChordRoot.name + token.slice(oldChordRoot.length);
          newline.push(newChord);
          diff = token.length - newChord.length;
        } else {
          newline.push(token);
        }
      } else {
        // A longer new chord eats one of the spaces after it, so the chords below stay lined up
        if (diff < 0) {
          diff += 1;
        } else {
          newline.push(token);
        }
      }

      while (diff > 0) {
        newline.push('');
        diff--;
      }
    });

    return newline.join(' ');
  }

  // ---- Keys and the capo (#176, #177) ----
  // A song's chords are saved in the key it's sung in. With a capo on fret 3, a guitarist plays a song sung in F
  // with D chords: the capo raises them 3 half steps, D to F. What's below gives that key, the words the Key
  // shows, and a copy of a song with its chords moved, for the PDF and the projector.

  // The key a Key says, when it's one key the key list knows ("F", "Bb", "F#m"); null for anything else (empty,
  // or other words)
  function keyName(text) {
    const found = String(text || '').trim().match(/^([A-G][b#]?)(m?)$/);
    return found && getKeyByName(found[1]) ? found[1] + found[2] : null;
  }
  // A guitarist's chords with a capo get the plain names guitar chords have (D, Eb, F#)
  const CAPO_MAJOR = ['Ab', 'A', 'Bb', 'B', 'C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G'];
  const CAPO_MINOR = ['G#m', 'Am', 'Bbm', 'Bm', 'Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm'];
  // The key of the chords a guitarist plays with the capo on that fret, for a song sung in key: F, capo 3: D
  function capoKey(key, capo) {
    const name = keyName(key);
    capo = Number(capo) || 0;
    if (!name || !capo) return name;
    const value = (getKeyByName(name).value - capo % 12 + 12) % 12;
    return (name.endsWith('m') ? CAPO_MINOR : CAPO_MAJOR)[value];
  }
  // What the Key says in the song view, the PDF and the projector: "F", or with a capo "D · Capo 3 (F)": the key of
  // the chords on the page first (what the guitarist plays), then the fret, then the key it's sung in (#176)
  function keyLabel(key, capo) {
    const shapes = capoKey(key, capo);
    return shapes && Number(capo) ? `${shapes} · Capo ${Number(capo)} (${keyName(key)})` : String(key || '');
  }
  // How many half steps from one key to another
  function steps(from, to) {
    return getKeyByName(keyName(to)).value - getKeyByName(keyName(from)).value;
  }
  // A song's intro chords: only what reads as a chord moves, so a word like "Intro:" stays as it is
  function moveIntro(text, delta, targetKey) {
    return String(text || '').replace(/\S+/g, word =>
      Transposer.defaults.chordRegex.test(word) ? transposeChordWith(word, delta, targetKey, Transposer.defaults.chordReplaceRegex) : word);
  }

  // ---- Old capo keys ----
  // Before the Capo field, people wrote the capo into the Key, like "F (D capo 3)": sung in F, played with D chords
  // and the capo on fret 3. Most of those songs have their chords written in D, as the guitarist plays them. This
  // turns such a song into the new shape: Key F, Capo 3, and chords in F, the key people sing. It's used when a
  // song is imported, and by the one-time script that fixes a church's songs (database/convert-capo-keys.mjs).

  // A song's chords, as written: [{ root: "D", minor: false }, …]
  function songChords(doc) {
    const chords = [];
    const add = text => {
      const found = String(text).trim().match(/^([A-G][b#]?)(m(?!aj))?/);
      if (found && getKeyByName(found[1])) chords.push({ root: found[1], minor: !!found[2] });
    };
    for (const [, lines] of doc.content || []) {
      for (const line of lines || []) String(line).replace(/<c>([^<]*)<\/c>/g, (all, chord) => add(chord));
    }
    String(doc.introduction || '').split(/\s+/).filter(word => Transposer.defaults.chordRegex.test(word)).forEach(add);
    return chords;
  }
  // How well a song's chords fit a key: how many are one of that key's usual chords. In F those are F, Gm, Am,
  // Bb, C and Dm; in a minor key like Am: Am, C, Dm, E or Em, F and G.
  function keyFit(chords, key) {
    const minorKey = key.endsWith('m');
    const home = getKeyByName(key.replace(/m$/, '')).value;
    const usual = minorKey
      ? { 0: [true], 3: [false], 5: [true], 7: [true, false], 8: [false], 10: [false] }
      : { 0: [false], 2: [true], 4: [true], 5: [false], 7: [false], 9: [true] };
    return chords.filter(chord => (usual[(getKeyByName(chord.root).value - home + 12) % 12] || []).includes(chord.minor)).length;
  }
  // What an old capo key says: { sung: "F", capo: 3, shapes: "D" }, or null when the Key doesn't name a capo fret
  // and the key sung. shapes is the chords' key when it's written ("F (D capo 3)"), or the one the capo gives.
  function readCapoKey(text) {
    text = String(text || '').trim();
    const fret = text.match(/capo\s*(\d+)/i) || text.match(/(\d+)(?:st|nd|rd|th)?\s*fret/i);
    const sung = keyName((text.match(/^([A-G][b#]?m?)\b/) || [])[1]);
    const capo = fret ? Number(fret[1]) : 0;
    if (!sung || !(capo >= 1 && capo <= 11)) return null;
    const rest = text.slice(sung.length).replace(/capo\s*\d+/i, ' ').replace(/\d+(?:st|nd|rd|th)?\s*fret/i, ' ');
    const written = keyName((rest.match(/\b([A-G][b#]?m?)(?![\w#])/) || [])[1]);
    return { sung, capo, shapes: written || capoKey(sung, capo) };
  }
  // The song with its old capo key split into Key and Capo. Returns { doc, moved, unsure }, or null when there's
  // nothing to change (no capo in the Key, or a Key this can't read, or the song already has a Capo).
  //   moved: the chords were in the guitar's key, and now are in the sung key
  //   unsure: the chords fit neither key clearly, so they were left as they are, for someone to look at
  function splitCapoKey(doc) {
    if (!doc || doc.capo || !/capo|fret/i.test(String(doc.key || ''))) return null;
    const found = readCapoKey(doc.key);
    if (!found) return null;
    // The written chord key has to be the one that capo gives, or the Key says something this doesn't follow
    if (steps(found.shapes, capoKey(found.sung, found.capo)) % 12 !== 0) return null;
    const chords = songChords(doc);
    const asSung = keyFit(chords, found.sung), asPlayed = keyFit(chords, found.shapes);
    const first = chords[0] ? getKeyByName(chords[0].root).value : -1;
    const firstIs = key => first === getKeyByName(key.replace(/m$/, '')).value;
    let inShapes;
    if (asPlayed !== asSung) inShapes = asPlayed > asSung;
    else if (firstIs(found.shapes) !== firstIs(found.sung)) inShapes = firstIs(found.shapes);
    const unsure = chords.length > 0 && inShapes === undefined;
    const fixed = inShapes
      ? Transposer.songIn({ ...doc, key: found.shapes }, { key: found.sung })
      : { ...doc };
    fixed.key = found.sung;
    fixed.capo = found.capo;
    return { doc: fixed, moved: !!inShapes, unsure };
  }

  // The song view's key list (#143) and capo frets (#176). element is the Key button; the list opens under its
  // row. The chords on the page move as a key or a fret is picked. Nothing here is saved: a pick is for this
  // screen only. options: key, the key to start in (a songbook's key for the song, or none for the song's own);
  // capo, the fret to start on (0: the chords as sung); ownCapo, the song's own fret (or its songbook's), ringed in
  // the list like the song's own key, so going back to it doesn't rely on memory; onShow(state) each time the chords change, the first time
  // too, and onPick(state) after a key or fret is picked, where state is { key, capo, shapes, label, moves }.
  window.Transposer = function(element, options) {
  const opts = Object.assign({}, Transposer.defaults, options);
  const song = element.closest('song') || document; // just this song, not another version open beside it
  const keyEl = song.querySelector('key');
  const startText = keyEl?.textContent || '';
  // The key the chords are saved in, and the key they show in now. A song with no key (or other words in its
  // Key) has nothing to move from: picking a key only changes what the button says, as it always has.
  const savedKey = keyName(startText);
  let shown = savedKey;
  let sung = keyName(opts.key) || savedKey;
  let capo = savedKey ? Number(opts.capo) || 0 : 0;
  let ownCapo = Number(opts.ownCapo) || 0;

  function moveChordsTo(target) {
    if (!shown || !target || shown === target) return;
    const delta = steps(shown, target);
    const targetKey = getKeyByName(target);
    song.querySelectorAll('chunk').forEach(chunk => {
      if (chunk.children.length === 0) {
        const output = [];
        chunk.textContent.split('\n').forEach(line => {
          output.push(isChordLine(line) ? transposeLine(line, delta, targetKey) : line);
        });
        chunk.textContent = output.join('\n');
      } else {
        chunk.querySelectorAll('c').forEach(c => {
          const newText = transposeChordWith(c.textContent, delta, targetKey, opts.chordReplaceRegex);
          if (newText !== c.textContent) c.textContent = newText;
        });
      }
    });
    const intro = song.querySelector('introduction');
    if (intro?.textContent.trim()) intro.textContent = moveIntro(intro.textContent, delta, targetKey);
    shown = target;
  }

  function isChordLine(input) {
    const tokens = input.replace(/\s+/, ' ').split(' ');
    return tokens.every(token =>
      !token.trim() || token.match(opts.chordRegex)
    );
  }

  function state() {
    return {
      key: sung, capo, shapes: capo ? capoKey(sung, capo) : sung,
      label: sung ? keyLabel(sung, capo) : startText,
      moves: !!savedKey, // whether the chords can move at all
    };
  }

  // Build the key links. The song's own key is ringed (default); the one it's in now is filled (selected).
  const ownKey = savedKey && getKeyByName(savedKey);
  const keyLinks = keys.map(key => {
    const own = ownKey?.name === key.name ? 'default' : '';
    return `<a tabindex='0' id='${key.name.replace('#','_')}' data-key='${key.name}' class='${own}'>${key.name}</a>`;
  });
  // and, for a song whose chords can move, the capo frets: Piano (no capo, the chords as sung), then 1 to 7 (#176)
  const frets = savedKey && song.querySelector('c, introduction:not(:empty)')
    ? `<span class="capo-name">Capo</span>` + [0, 1, 2, 3, 4, 5, 6, 7].map(fret =>
      `<a tabindex='0' class='fret' data-capo='${fret}' title='${fret ? `Guitar, capo on fret ${fret}` : 'Piano: the chords as sung'}'>${fret || 'Piano'}</a>`).join('')
    : '';

  const keysHtml = document.createElement('div');
  keysHtml.className = 'transpose-keys';
  keysHtml.innerHTML = keyLinks.join('') + frets;

  function show() {
    moveChordsTo(capo && sung ? capoKey(sung, capo) : sung);
    if (keyEl && sung) keyEl.textContent = sung; // a tap on the key searches for songs in the key it's sung in
    const sungKey = sung && getKeyByName(sung);
    keysHtml.querySelectorAll('a[data-key]').forEach(a => a.classList.toggle('selected', a.dataset.key === sungKey?.name));
    keysHtml.querySelectorAll('a[data-capo]').forEach(a => {
      a.classList.toggle('selected', Number(a.dataset.capo) === capo);
      a.classList.toggle('default', Number(a.dataset.capo) === ownCapo);
    });
    opts.onShow?.(state());
  }

  keysHtml.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', e => {
      e.preventDefault();
      if (link.dataset.capo !== undefined) {
        capo = Number(link.dataset.capo);
      } else {
        // a minor song stays minor: an Em song picked to G is in Gm
        sung = link.dataset.key + (savedKey?.endsWith('m') ? 'm' : '');
      }
      show();
      opts.onPick?.(state());
    });
    link.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); link.click(); } });
  });

  element.parentNode.after(keysHtml); // same spot as the old $(this).parent().after(keysHtml)
  show();

  // Set the key, the fret, or the ringed fret from outside the list (after "Keep … for this songbook")
  return {
    set(change) {
      if ('key' in change) sung = keyName(change.key) || sung;
      if ('capo' in change && savedKey) capo = Number(change.capo) || 0;
      if ('ownCapo' in change) ownCapo = Number(change.ownCapo) || 0;
      show();
      return state();
    },
    state,
  };
  };

  // Add defaults to the Transposer function
  Transposer.defaults = {
  chordRegex: /^[A-G][b#]?(2|5|6|7|9|11|13|6\/9|7-5|7-9|7#5|7#9|7\+5|7\+9|7b5|7b9|7sus2|7sus4|add2|add4|add9|aug|dim|dim7|m\/maj7|m6|m7|m7b5|m9|m11|m13|maj7|maj9|maj11|maj13|mb5|m|sus|sus2|sus4)*(\/[A-G][b#]*)*$/,
  chordReplaceRegex: /([A-G][b#]?(2|5|6|7|9|11|13|6\/9|7-5|7-9|7#5|7#9|7\+5|7\+9|7b5|7b9|7sus2|7sus4|add2|add4|add9|aug|dim|dim7|m\/maj7|m6|m7|m7b5|m9|m11|m13|maj7|maj9|maj11|maj13|mb5|m|sus|sus2|sus4)*)/g
  };

  // One chord's text in another key, for the sheet music (#175): the same spelling the key wheel gives the
  // song's chords. delta is how many half steps to move; targetKeyName is the key picked ("Bb", "F#m").
  Transposer.transposeChordText = function(text, delta, targetKeyName) {
    const targetKey = getKeyByName(String(targetKeyName || ''));
    if (!targetKey) return String(text);
    return transposeChordWith(String(text), delta, targetKey, Transposer.defaults.chordReplaceRegex);
  };

  // A copy of a song with its chords in another key, or as a guitarist plays them with a capo on (#176, #177),
  // for the PDF and the projector. key: the key to sing it in (none: the song's own); capo: the fret (0 or none:
  // no capo). The chords move from the song's saved key. A song whose Key isn't one key, or is empty, can't move,
  // so it comes back as it was. The copy's key says what its chords are: "G", or "D · Capo 3 (F)".
  Transposer.songIn = function(doc, { key, capo } = {}) {
    const from = keyName(doc.key);
    const sung = keyName(key) || from;
    if (!from || !sung) return { ...doc };
    const target = Number(capo) ? capoKey(sung, capo) : sung;
    const delta = steps(from, target);
    const targetKey = getKeyByName(target);
    const move = text => transposeChordWith(text, delta, targetKey, Transposer.defaults.chordReplaceRegex);
    return {
      ...doc,
      key: keyLabel(sung, capo),
      content: (doc.content || []).map(([type, lines]) => [type, (lines || []).map(line =>
        String(line).replace(/<c>([^<]*)<\/c>/g, (all, chord) => `<c>${move(chord)}</c>`))]),
      introduction: moveIntro(doc.introduction, delta, targetKey),
    };
  };
  Transposer.keyName = keyName;   // "F", or null when a Key isn't one key
  Transposer.capoKey = capoKey;   // F with capo 3: "D"
  Transposer.keyLabel = keyLabel; // F with capo 3: "D · Capo 3 (F)"
  Transposer.keys = keys.map(key => key.name); // the key list's keys, in its order
  Transposer.splitCapoKey = splitCapoKey; // "F (D capo 3)" to Key F, Capo 3, chords in F (see Old capo keys)
})();
