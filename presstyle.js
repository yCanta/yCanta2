// Presentation styles (#169, and the rest of #103): how a presentation's words look and where things sit, as one
// list of settings. The presentation (presentation.js), its mirrors and followers, and the app's Admin panel all
// use this file.
//
// How it fits together:
// - STYLE_SETTINGS is the one list. Each setting has a default (the Plain look), the control the Style editor
//   shows for it, and the CSS variable it sets. presentation.html's rules read only those variables, with the
//   Plain look as each one's fallback, so a page with no style looks like Plain. To add a setting: add a line
//   here and use its variable in presentation.html. The editor and the "Parts you can style" list in Help are
//   made from this list, so they need nothing more.
// - A style is a built-in (Plain or Calm, BUILT_IN_STYLES) or a church's own record ("style-..." in the church's
//   database, which only church admins can save). A church style keeps only the settings it changes and says
//   which built-in it's based on, so a better built-in later reaches every church style that didn't change that
//   setting. STYLE_VERSION and upgradeStyle() are for when a setting changes its meaning.
// - What a screen shows: the built-in, then the church style, then this device's own changes (resolveStyle).
// - The church's style is in its "settings" record (presentationStyle), next to its Bible and language.
// - A style can also carry custom CSS, for anything the settings don't cover. It may hide anything, the Menu
//   button too (the h key still opens the Menu). It can't load files from other sites, and on a CCLI song the
//   presentation puts the copyright line back if the CSS hides it.

const STYLE_VERSION = 1;

// Kinds: 'color' ('' is the automatic color), 'number' (min, max, step, unit), 'choice' (choices: [value, label]),
// 'toggle'. css: the value as the variable gets it ('' or undefined leaves the variable unset, so the page's own
// fallback applies). when: the settings it only matters with. Settings with no css are read by presentation.js.
const STYLE_SETTINGS = [
  // ---- Words
  { key: 'layout', group: 'Words', label: 'Layout', kind: 'choice', default: 'auto',
    choices: [['auto', 'Automatic'], ['fill', 'Fill the screen'], ['calm', 'Centered']],
    help: 'Fill the screen makes the words as big as fits. Centered keeps them a set size in the middle, with the small text in the corners. Automatic fills the screen, and centers when a background is on.' },
  { key: 'align', group: 'Words', label: 'Line up', kind: 'choice', default: 'auto',
    choices: [['auto', 'Automatic'], ['left', 'Left'], ['center', 'Center']], help: 'Automatic: left, or centered when the words are centered.' },
  { key: 'wordColor', group: 'Words', label: 'Words', kind: 'color', default: '', var: '--font-color',
    help: 'White text (f) still makes them white.' },
  { key: 'screenColor', group: 'Words', label: 'Screen', kind: 'color', default: '', var: '--bg-color',
    help: 'Black background (t) still makes it black.' },
  { key: 'wordFont', group: 'Words', label: 'Font', kind: 'choice', default: '', var: '--word-font',
    choices: [['', 'The usual one'], ['sans', 'Plain (sans-serif)'], ['serif', 'Book (serif)'], ['rounded', 'Rounded'], ['condensed', 'Narrow']],
    css: v => FONT_STACKS[v] || '' },
  { key: 'wordWeight', group: 'Words', label: 'Bold words', kind: 'toggle', default: true, var: '--word-weight',
    css: v => v ? '' : 'normal' },
  { key: 'calmSize', group: 'Words', label: 'Centered size', kind: 'number', default: 82, min: 40, max: 100, step: 2, unit: '%',
    help: 'How big the centered words are, next to filling the screen.', when: s => s.layout !== 'fill' },
  { key: 'calmCap', group: 'Words', label: 'Biggest line', kind: 'number', default: 10, min: 4, max: 30, step: 1, unit: '% of the screen',
    help: 'Centered words never grow taller than this, however short the part.', when: s => s.layout !== 'fill' },

  // ---- Part labels (Verse 1, Chorus)
  { key: 'labelPlace', group: 'Part labels', label: 'Where', kind: 'choice', default: 'auto',
    choices: [['auto', 'Automatic'], ['above', 'Above the part'], ['corner', 'Bottom left corner'], ['none', 'Hidden']],
    help: 'Automatic: above the part, or in the corner when the words are centered.' },
  { key: 'labelColor', group: 'Part labels', label: 'Color', kind: 'color', default: '', var: '--label-color',
    help: 'Automatic: a gray between the words and the screen (#103).' },
  { key: 'labelSize', group: 'Part labels', label: 'Size', kind: 'number', default: 60, min: 30, max: 100, step: 5, unit: '% of the words',
    var: '--label-size', css: v => String(v / 100) },

  // ---- Chords
  { key: 'chordColor', group: 'Chords', label: 'Color', kind: 'color', default: '', var: '--chord-color',
    help: 'Automatic: a gray that reads apart from the words, or gold when centered.' },
  { key: 'chordSize', group: 'Chords', label: 'Size', kind: 'number', default: 100, min: 50, max: 120, step: 5, unit: '% of the words',
    var: '--chord-size', css: v => String(v / 100) },

  // ---- Song info (title, authors, key, copyright)
  { key: 'titlePlace', group: 'Song info', label: 'Title', kind: 'choice', default: 'auto',
    choices: [['auto', 'Automatic'], ['above', 'Above the words'], ['corner', 'Top left corner'], ['none', 'Hidden']],
    help: "Automatic: above the words, or in the top left corner when the words are centered. It shows on the song's first part." },
  { key: 'titleSize', group: 'Song info', label: 'Title size', kind: 'number', default: 0, min: 0, max: 120, step: 5, unit: '% of the words',
    var: '--title-size', css: v => v ? v / 100 + 'em' : '', help: '0 is automatic: as big as the words, or a little smaller when centered.',
    when: s => s.titlePlace === 'above' || (s.titlePlace === 'auto' && s.layout === 'fill') },
  { key: 'metaSize', group: 'Song info', label: 'Authors and copyright', kind: 'number', default: 30, min: 15, max: 70, step: 5, unit: '% of the words',
    var: '--meta-size', css: v => v / 100 + 'em', help: 'They grow and shrink with the words, never smaller than easy to read.',
    when: s => s.layout !== 'calm' },
  { key: 'cornerSize', group: 'Song info', label: 'Corner text', kind: 'number', default: 2.2, min: 1.4, max: 4, step: .2, unit: '% of the screen',
    var: '--corner-size', css: v => String(v), help: 'The small text in the corners when centered.', when: s => s.layout !== 'fill' },
  { key: 'showKey', group: 'Song info', label: 'Key', kind: 'toggle', default: true, var: '--key-display', css: v => v ? '' : 'none' },

  // ---- A second language under each part (#90)
  { key: 'secondSize', group: 'Second language', label: 'Size', kind: 'number', default: 80, min: 40, max: 100, step: 5, unit: '% of the words',
    var: '--second-size', css: v => v / 100 + 'em' },
  { key: 'secondFade', group: 'Second language', label: 'Strength', kind: 'number', default: 75, min: 30, max: 100, step: 5, unit: '%',
    var: '--second-opacity', css: v => String(v / 100) },

  // ---- Background (presentation.js: the drawings, and the church's pictures)
  { key: 'background', group: 'Background', label: 'Background', kind: 'choice', default: '', choices: 'backgrounds' },
  { key: 'backPicture', group: 'Background', label: 'Background picture', kind: 'picture', default: '',
    help: 'Behind the words. It drifts slowly, and moves left to right as the song goes on.', when: s => s.background === 'picture' },
  { key: 'stillPicture', group: 'Background', label: 'Still picture', kind: 'picture', default: '',
    help: 'Behind the words; it stays put.', when: s => s.background === 'picture' },
  { key: 'frontPicture', group: 'Background', label: 'Front picture', kind: 'picture', default: '',
    help: 'Over the words, so use one with see-through parts (a frame, light leaks).', when: s => s.background === 'picture' },
  { key: 'motion', group: 'Background', label: 'Motion', kind: 'choice', default: 1, choices: [[0, 'Off'], [1, 'Gentle'], [2, 'Lively']] },

  // ---- Blank screens (B and W)
  { key: 'blankB', group: 'Blank screens', label: 'B', kind: 'color', default: '#000000', help: 'Capital B blanks the screen with this color.' },
  { key: 'blankBKeep', group: 'Blank screens', label: 'Keep the background on B', kind: 'toggle', default: false },
  { key: 'blankW', group: 'Blank screens', label: 'W', kind: 'color', default: '#ffffff', help: 'Capital W blanks the screen with this color.' },
  { key: 'blankWKeep', group: 'Blank screens', label: 'Keep the background on W', kind: 'toggle', default: false },
];

const FONT_STACKS = {
  sans: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif',
  serif: 'Georgia, Cambria, "Times New Roman", serif',
  rounded: 'ui-rounded, "SF Pro Rounded", "Nunito", "Varela Round", "Arial Rounded MT Bold", system-ui, sans-serif',
  condensed: '"Arial Narrow", "Roboto Condensed", "Helvetica Neue Condensed", "Sans Condensed", sans-serif-condensed, sans-serif',
};

// The built-in styles: each is the changes it makes to the defaults above (the defaults are Plain)
const BUILT_IN_STYLES = {
  plain: { name: 'Plain', values: {},
    about: 'Words as big as fit on a plain screen. Centered, with the small text in the corners, when a background is on.' },
  calm: { name: 'Calm', values: { layout: 'calm' },
    about: 'Words a set size in the middle, with the small text in the corners, with or without a background.' },
};

const SETTING = Object.fromEntries(STYLE_SETTINGS.map(s => [s.key, s]));
const STYLE_KEYS = STYLE_SETTINGS.map(s => s.key);

// A setting's value, checked: anything that doesn't fit the setting is dropped (the default applies)
function cleanValue(key, value) {
  const s = SETTING[key];
  if (!s || value === undefined || value === null) return undefined;
  switch (s.kind) {
    case 'color': return typeof value === 'string' && (value === '' || /^#[0-9a-f]{3,8}$/i.test(value)) ? value : undefined;
    case 'number': {
      const n = Number(value);
      return Number.isFinite(n) ? Math.min(s.max, Math.max(s.min, n)) : undefined;
    }
    case 'toggle': return typeof value === 'boolean' ? value : undefined;
    // '' this device's own picture if it has one, 'none', or one of the church's ("bg-...")
    case 'picture': return typeof value === 'string' && (value === '' || value === 'none' || /^bg-[\w-]+$/.test(value)) ? value : undefined;
    case 'choice': {
      if (s.choices === 'backgrounds') return typeof value === 'string' && /^[\w-]*$/.test(value) ? value : undefined;
      return s.choices.some(([v]) => v === value) ? value : undefined;
    }
  }
  return undefined;
}
function cleanValues(values) {
  const out = {};
  if (values && typeof values === 'object') {
    for (const key of STYLE_KEYS) {
      const v = cleanValue(key, values[key]);
      if (v !== undefined) out[key] = v;
    }
  }
  return out;
}

// A church style record, brought up to this version of the settings (nothing to change yet, at version 1)
function upgradeStyle(doc) {
  if (!doc || typeof doc !== 'object') return null;
  const style = {
    id: doc._id || doc.id || '', name: String(doc.name || 'Untitled style').slice(0, 60),
    basedOn: BUILT_IN_STYLES[doc.basedOn] ? doc.basedOn : 'plain',
    values: cleanValues(doc.values), css: typeof doc.css === 'string' ? doc.css.slice(0, 20000) : '',
  };
  // (when STYLE_VERSION goes up: if ((doc.v || 1) < 2) { ...move the old setting's value to the new one... })
  return style;
}

// What a screen shows: the defaults, the built-in the style is based on, the style's own changes, then this
// device's. style: a church style (upgradeStyle) or a built-in's name.
function resolveStyle(style, tweaks) {
  const church = typeof style === 'string' ? null : style;
  const builtIn = BUILT_IN_STYLES[church ? church.basedOn : style] || BUILT_IN_STYLES.plain;
  const values = Object.fromEntries(STYLE_SETTINGS.map(s => [s.key, s.default]));
  Object.assign(values, cleanValues(builtIn.values), church ? church.values : {}, cleanValues(tweaks));
  return { values, css: church ? church.css : '' };
}

// The variables a style sets, as CSS ("--chord-size: .85em; ...")
function styleVariables(values) {
  const out = {};
  for (const s of STYLE_SETTINGS) {
    if (!s.var) continue;
    const v = values[s.key];
    const css = s.css ? s.css(v) : v;
    out[s.var] = css === undefined || css === null ? '' : String(css);
  }
  return out;
}

// Custom CSS, made safe to run on every screen: nothing loaded from another site (so followers' phones load
// nothing but yCanta, and the style works offline), and nothing that ends the <style> it goes in
function cleanCss(css) {
  return String(css || '')
    .replace(/<\/?\s*style/gi, '')
    .replace(/@import[^;]*;?/gi, '/* @import removed */')
    .replace(/url\(\s*(['"]?)(?!data:)[^)]*\)/gi, 'none /* url() removed */')
    .replace(/expression\s*\(/gi, '(');
}

// A style as a file, to keep or give to another church (Admin, Export); and back (Import)
function styleFile(style) {
  return JSON.stringify({ yCantaStyle: STYLE_VERSION, name: style.name, basedOn: style.basedOn, values: style.values, css: style.css }, null, 2);
}
function readStyleFile(text) {
  let data;
  try { data = JSON.parse(text); } catch (err) { throw new Error("That file isn't a yCanta style."); }
  if (!data || !data.yCantaStyle) throw new Error("That file isn't a yCanta style.");
  const style = upgradeStyle(data);
  // pictures are this church's own, so another church's picture names mean nothing here
  for (const key of ['backPicture', 'stillPicture', 'frontPicture']) delete style.values[key];
  if (style.values.background === 'picture') delete style.values.background;
  return style;
}

// The "Parts you can style" list in Help, for custom CSS: the variables (from the list above) and the page's parts
const STYLE_PARTS = [
  ['#slides .content', 'The words on screen, all of them'],
  ['stitle', "The song's title"],
  ['line', 'A line of words'],
  ['c', 'A chord'],
  ['chunk', 'A part; chunk[type=chorus], [type=verse], [type=bridge] and so on for one kind'],
  ['chunk::before, chunk[type=verse] span[data-verse]', "A part's label (Chorus, Verse 1)"],
  ['author, scripture_ref, key, copyright', 'The song info'],
  ['.second-lang', 'A second language under the part'],
  ['#backdrop, #bdFront', 'The background, and the picture over the words'],
  ['#progress', 'The thin bar along the bottom'],
  ['#menuButton, #searchButton, #leaveButton', 'The buttons in the corners (hide them, and h still opens the Menu)'],
  ['body.calm-words', 'Centered words; body.wholesong for Whole song, body.white and body.black for f and t'],
];
function stylePartsHtml(escape) {
  const vars = STYLE_SETTINGS.filter(s => s.var).map(s => '<tr><td><code>' + s.var + '</code></td><td>' + escape(s.group + ': ' + s.label) + '</td></tr>').join('');
  const parts = STYLE_PARTS.map(([sel, what]) => '<tr><td><code>' + escape(sel) + '</code></td><td>' + escape(what) + '</td></tr>').join('');
  return '<table class="style-parts"><tr><th colspan="2">Variables (the easy way in)</th></tr>' + vars
    + '<tr><th colspan="2">Parts</th></tr>' + parts + '</table>'
    + '<p class="help-note">For anything else, right-click the screen and choose Inspect to see its parts.</p>';
}

if (typeof module !== 'undefined') { // the tests (tests/styles.mjs)
  module.exports = { STYLE_VERSION, STYLE_SETTINGS, BUILT_IN_STYLES, FONT_STACKS, cleanValue, cleanValues, upgradeStyle,
    resolveStyle, styleVariables, cleanCss, styleFile, readStyleFile, STYLE_PARTS };
}
