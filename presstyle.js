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
//   button too (the h key still opens the Menu). It can't load files from other sites.

const STYLE_VERSION = 2; // 2: Layout and Line up became Size, Across, and Up and down; Dark screen became derived (Evan's review of #169)

// Kinds: 'color' ('' leaves the page's own, or for the words the readable black or white; autoLabel names that),
// 'number' (min, max, step, unit), 'choice' (choices: [value, label]), 'toggle'. css(value, all the values): the
// value as the variable gets it ('' or undefined leaves the variable unset, so the page's own fallback applies).
// when: the settings it only matters with. Settings with no css are read by presentation.js.
const STYLE_SETTINGS = [
  // ---- Words
  { key: 'size', group: 'Words', label: 'Size', kind: 'choice', default: 'fill',
    choices: [['fill', 'Fill the screen'], ['set', 'A set size']],
    help: 'A set size leaves room for a background.' },
  { key: 'across', group: 'Words', label: 'Across', kind: 'choice', default: 'left', choices: [['left', 'Left'], ['center', 'Center']] },
  { key: 'upDown', group: 'Words', label: 'Up and down', kind: 'choice', default: 'top', choices: [['top', 'Top'], ['middle', 'Middle']] },
  { key: 'wordColor', group: 'Words', label: 'Words', kind: 'color', default: '', var: '--font-color', autoLabel: 'Usual',
    css: v => v, help: 'Usual: black or white, whichever reads.' },
  { key: 'screenColor', group: 'Words', label: 'Screen', kind: 'color', default: '', var: '--bg-color', css: v => v },
  { key: 'wordFont', group: 'Words', label: 'Font', kind: 'choice', default: '', var: '--word-font', choices: 'fonts',
    css: v => FONT_STACKS[v] || (/^font-/.test(v) ? '"' + v + '", ' + FONT_STACKS.sans : '') },
  { key: 'wordWeight', group: 'Words', label: 'Bold words', kind: 'toggle', default: true, var: '--word-weight',
    css: v => v ? '' : 'normal' },
  { key: 'calmSize', group: 'Words', label: 'Set size', kind: 'number', default: 82, min: 40, max: 100, step: 2, unit: '%',
    help: 'Next to filling the screen.', when: s => s.size === 'set' },
  { key: 'calmCap', group: 'Words', label: 'Biggest line', kind: 'number', default: 10, min: 4, max: 30, step: 1, unit: '% of the screen',
    help: 'Short parts never grow past this.', when: s => s.size === 'set' },

  // ---- Part labels (Verse 1, Chorus)
  { key: 'labelPlace', group: 'Part labels', label: 'Where', kind: 'choice', default: 'above',
    choices: [['above', 'Above the part'], ['corner', 'Bottom left corner'], ['none', 'Hidden']] },
  { key: 'labelColor', group: 'Part labels', label: 'Color', kind: 'color', default: '', var: '--label-color', autoLabel: 'Matches the words' },
  { key: 'labelSize', group: 'Part labels', label: 'Size', kind: 'number', default: 60, min: 30, max: 100, step: 5, unit: '% of the words',
    var: '--label-size', css: v => String(v / 100) },

  // ---- Chords
  { key: 'chordColor', group: 'Chords', label: 'Color', kind: 'color', default: '', var: '--chord-color', autoLabel: 'Matches the words' },
  { key: 'chordSize', group: 'Chords', label: 'Size', kind: 'number', default: 100, min: 50, max: 120, step: 5, unit: '% of the words',
    var: '--chord-size', css: v => String(v / 100) },

  // ---- Song info (title, authors, key, copyright)
  { key: 'titlePlace', group: 'Song info', label: 'Title', kind: 'choice', default: 'above',
    choices: [['above', 'Above the words'], ['corner', 'Top left corner'], ['none', 'Hidden']], help: "It shows on the song's first part." },
  { key: 'titleSize', group: 'Song info', label: 'Title size', kind: 'number', default: 100, min: 40, max: 120, step: 5, unit: '% of the words',
    var: '--title-size', css: v => v === 100 ? '' : v / 100 + 'em', when: s => s.titlePlace === 'above' },
  { key: 'infoPlace', group: 'Song info', label: 'Authors, key and copyright', kind: 'choice', default: 'words',
    choices: [['words', 'With the words'], ['corner', 'In the corners']] },
  { key: 'metaSize', group: 'Song info', label: 'Their size', kind: 'number', default: 30, min: 15, max: 70, step: 5, unit: '% of the words',
    var: '--meta-size', css: v => v / 100 + 'em', help: 'Never smaller than easy to read.',
    when: s => s.infoPlace === 'words' },
  { key: 'cornerSize', group: 'Song info', label: 'Corner text', kind: 'number', default: 2.2, min: 1.4, max: 4, step: .2, unit: '% of the screen',
    var: '--corner-size', css: v => String(v),
    when: s => s.infoPlace === 'corner' || s.labelPlace === 'corner' || s.titlePlace === 'corner' },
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

  // ---- Blank screens: t takes the words off (the screen, or its background, stays); B and W cover it all
  { key: 'blankB', group: 'Blank screens', label: 'B', kind: 'color', default: '#000000', help: 'Capital B or W covers the screen with its color.' },
  { key: 'blankW', group: 'Blank screens', label: 'W', kind: 'color', default: '#ffffff' },
];

// The fonts every screen has (near enough), and the church's own ("font-..." records with the file attached)
const FONTS = [['', 'Browser default'], ['sans', 'Plain (sans-serif)'], ['humanist', 'Soft (Optima, Gill Sans)'], ['serif', 'Book (serif)'],
  ['oldstyle', 'Old style (Garamond, Palatino)'], ['slab', 'Slab (Rockwell)'], ['rounded', 'Rounded'], ['condensed', 'Narrow'], ['hand', 'Handwritten']];
const FONT_STACKS = {
  sans: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif',
  humanist: 'Optima, Candara, "Gill Sans", "Gill Sans MT", "Noto Sans", sans-serif',
  serif: 'Georgia, Cambria, "Times New Roman", serif',
  oldstyle: '"EB Garamond", Garamond, "Palatino Linotype", Palatino, "Book Antiqua", serif',
  slab: 'Rockwell, "Roboto Slab", "Courier New", serif',
  rounded: 'ui-rounded, "SF Pro Rounded", "Nunito", "Varela Round", "Arial Rounded MT Bold", system-ui, sans-serif',
  condensed: '"Arial Narrow", "Roboto Condensed", "Helvetica Neue Condensed", "Sans Condensed", sans-serif-condensed, sans-serif',
  hand: '"Segoe Print", "Bradley Hand", "Comic Neue", "Chalkboard SE", cursive',
};

// The built-in styles: each is the changes it makes to the defaults above (the defaults are Plain)
const BUILT_IN_STYLES = {
  plain: { name: 'Plain', values: {},
    about: 'Words as big as fit, at the top left of a plain screen.' },
  calm: { name: 'Calm', values: { size: 'set', across: 'center', upDown: 'middle', labelPlace: 'corner', titlePlace: 'corner', infoPlace: 'corner' },
    about: 'Words a set size in the middle, with the small text in the corners. Good with a background.' },
};
// How Calm lays out the words: picking a background on a style that fills the screen moves the words to this,
// so the background shows (as a background always did before styles)
const CALM_LAYOUT = ['size', 'across', 'upDown', 'labelPlace', 'titlePlace', 'infoPlace'];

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
      if (s.choices === 'fonts') return FONTS.some(([v]) => v === value) || (typeof value === 'string' && /^font-[\w-]+$/.test(value)) ? value : undefined;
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

// The color a "usual" setting shows as, worked out from the one beside it. Black or white, whichever reads
// better on the background (WCAG contrast: the same rule as a web page's text). #abc, #abcd, #aabbcc and
// #aabbccdd are all understood; alpha is ignored, as a screen and words color is opaque anyway.
function luminance(color) {
  const hex = String(color || '').replace('#', '');
  if (!/^[0-9a-f]{3}$|^[0-9a-f]{4}$|^[0-9a-f]{6}$|^[0-9a-f]{8}$/i.test(hex)) return 1; // an unreadable color is treated as white
  const full = hex.length <= 4 ? hex.slice(0, 3).split('').map(c => c + c).join('') : hex.slice(0, 6);
  const [r, g, b] = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16) / 255)
    .map(c => c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4));
  return .2126 * r + .7152 * g + .0722 * b;
}
function contrastRatio(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + .05) / (dark + .05);
}
function readableOn(background) {
  return contrastRatio(background || '#ffffff', '#000000') >= contrastRatio(background || '#ffffff', '#ffffff')
    ? '#000000' : '#ffffff';
}
// A style's screen and words colors, with "Usual" words filled in to read on the background. background is
// true for a dark picture or drawing, false for a light one, and null/undefined when there is none (then the
// screen color decides). Explicit colors always win, even a pair that is hard to read (the editor warns about
// that). lightWords and dark screen are what the veil, chords and corner buttons follow.
function styleColors(values, background) {
  const screen = (values && values.screenColor) || '#ffffff';
  const words = (values && values.wordColor) ||
    (background === true ? '#ffffff' : background === false ? '#000000' : readableOn(screen));
  const dark = background === true || (background !== false && readableOn(screen) === '#ffffff');
  return { screen, words, dark, lightWords: readableOn(words) === '#000000' };
}

// Settings saved before version 2 (Layout and Line up, and "automatic" places), as version 2's
function upgradeValues(values, from) {
  const v = values && typeof values === 'object' ? { ...values } : {};
  // Dark screen was a setting until the colors worked it out themselves: keep its look as the colors it stood for
  if ('dark' in v) {
    if (v.dark) {
      if (!v.wordColor) v.wordColor = '#ffffff';
      if (!v.screenColor) v.screenColor = '#000000';
    }
    delete v.dark;
  }
  if (from < 2) {
    // Calm's layout: picked, or 'automatic' with a background on (what a background did then)
    const calm = v.layout === 'calm' || ((v.layout === undefined || v.layout === 'auto') && !!v.background);
    if (calm) Object.assign(v, { size: 'set', upDown: 'middle', infoPlace: 'corner' });
    if (v.layout === 'fill') v.size = 'fill';
    if (v.align === 'left' || v.align === 'center') v.across = v.align;
    else if (calm) v.across = 'center';
    for (const key of ['labelPlace', 'titlePlace']) if (v[key] === 'auto') delete v[key];
    if (calm && !v.labelPlace) v.labelPlace = 'corner';
    if (calm && !v.titlePlace) v.titlePlace = 'corner';
    if (v.titleSize === 0) delete v.titleSize;
    delete v.layout; delete v.align; delete v.blankBKeep; delete v.blankWKeep;
  }
  return v;
}
// A church style record, brought up to this version of the settings
function upgradeStyle(doc) {
  if (!doc || typeof doc !== 'object') return null;
  const from = Number(doc.v || doc.yCantaStyle) || 1;
  const style = {
    id: doc._id || doc.id || '', name: String(doc.name || 'Untitled style').slice(0, 60),
    basedOn: BUILT_IN_STYLES[doc.basedOn] ? doc.basedOn : 'plain',
    values: cleanValues(upgradeValues(doc.values, from)), css: typeof doc.css === 'string' ? doc.css.slice(0, 20000) : '',
  };
  // a style based on Calm keeps only what differs from Calm, which now holds the layout itself
  if (style.basedOn === 'calm') for (const key of CALM_LAYOUT) if (style.values[key] === BUILT_IN_STYLES.calm.values[key]) delete style.values[key];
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
    const css = s.css ? s.css(v, values) : v;
    out[s.var] = css === undefined || css === null ? '' : String(css);
  }
  return out;
}

// Custom CSS, made safe to run on every screen: nothing loaded from another site (so followers' phones load
// nothing but yCanta, and the style works offline), and nothing that ends the <style> it goes in
function cleanCss(css) {
  let text = String(css || '');
  // a letter, number, @ or - can be written as a code (u\72l is url, @\69mport is @import): written out
  // plainly first, so the checks below see them. Codes for other marks (a curly quote, a dash) stay as they are.
  text = text.replace(/\\([0-9a-f]{1,6})[ \t\n\r\f]?/gi, (code, hex) => {
    const ch = String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff));
    return /[\w@-]/.test(ch) ? ch : code;
  }).replace(/\\([g-z_@-])/gi, '$1'); // (not 0-9 or a-f: those start a code, like \a for a new line)
  // (again until nothing changes, so a part that ends the <style> can't be put back together from pieces)
  for (let before = ''; before !== text;) { before = text; text = text.replace(/<\/?\s*style/gi, ''); }
  return text
    .replace(/@import[^;]*;?/gi, '/* @import removed */')
    .replace(/url\(\s*(['"]?)(?!data:)[^)]*\)/gi, 'none /* url() removed */')
    // these take a plain address with no url() (image-set("https://...")): renamed, the browser skips the line
    .replace(/\b((?:-webkit-)?image-set|src)\s*\(/gi, '$1-removed(')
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
  if (/^font-/.test(style.values.wordFont || '')) delete style.values.wordFont; // and so are its fonts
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
  ['body.calm-words', 'Words at a set size. Also body.words-center, body.words-middle, body.info-corner, body.dark (a dark screen), body.light-words, body.has-art, body.wholesong (Whole song)'],
];
function stylePartsHtml(escape) {
  const vars = STYLE_SETTINGS.filter(s => s.var).map(s => '<tr><td><code>' + s.var + '</code></td><td>' + escape(s.group + ': ' + s.label) + '</td></tr>').join('');
  const parts = STYLE_PARTS.map(([sel, what]) => '<tr><td><code>' + escape(sel) + '</code></td><td>' + escape(what) + '</td></tr>').join('');
  return '<table class="style-parts"><tr><th colspan="2">Variables (the easy way in)</th></tr>' + vars
    + '<tr><th colspan="2">Parts</th></tr>' + parts + '</table>'
    + '<p class="help-note">For anything else, right-click the screen and choose Inspect to see its parts. A color the style picks is set on the page, so add <code>!important</code> to override it from here.</p>';
}

if (typeof module !== 'undefined') { // the tests (tests/styles.mjs)
  module.exports = { upgradeValues, STYLE_VERSION, STYLE_SETTINGS, BUILT_IN_STYLES, CALM_LAYOUT, FONTS, FONT_STACKS, cleanValue, cleanValues, upgradeStyle,
    luminance, contrastRatio, readableOn, styleColors, resolveStyle, styleVariables, cleanCss, styleFile, readStyleFile, STYLE_PARTS };
}
