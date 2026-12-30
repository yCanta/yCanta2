// Presentation styles (#169): presstyle.js's settings list and what it does with a style, with no browser.
// Checks every setting is whole (a default that passes its own check, a control), every variable it sets is
// used in presentation.html, styles stack in the right order, and custom CSS loads nothing from other sites.
// usage: node tests/styles.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const S = createRequire(import.meta.url)(join(ROOT, 'presstyle.js'));
const page = readFileSync(join(ROOT, 'presentation.html'), 'utf8');
const code = readFileSync(join(ROOT, 'presentation.js'), 'utf8');
let passed = 0, failed = 0;
const ok = (cond, what, detail = '') => {
  if (cond) { passed++; console.log('  ok  ', what); }
  else { failed++; console.log('  FAIL', what, detail === '' ? '' : JSON.stringify(detail)); }
};

// ---- the list
const keys = S.STYLE_SETTINGS.map(s => s.key);
ok(new Set(keys).size === keys.length, 'every setting has its own key');
for (const s of S.STYLE_SETTINGS) {
  ok(['color', 'number', 'choice', 'toggle', 'picture'].includes(s.kind) && s.label && s.group, `${s.key}: a kind, a label and a group`);
  ok(S.cleanValue(s.key, s.default) === s.default, `${s.key}: its default passes its own check`, s.default);
  if (s.var) ok(page.includes('var(' + s.var), `${s.key}: presentation.html uses ${s.var}`);
  // (a picture is read as which + 'Picture', a blank as 'blank' + which)
  else ok(new RegExp('\\.' + s.key + '\\b').test(code) || (s.kind === 'picture' && code.includes("+ 'Picture'")) || (/^blank/.test(s.key) && code.includes("'blank' + blankNow")),
    `${s.key}: presentation.js reads it`);
  if (s.kind === 'number') ok(s.min <= s.default && s.default <= s.max && s.step > 0, `${s.key}: its default is in range`);
}
for (const [id, style] of Object.entries(S.BUILT_IN_STYLES)) {
  ok(JSON.stringify(S.cleanValues(style.values)) === JSON.stringify(style.values), `built-in ${id}: every value passes its check`);
}

// ---- checking values
ok(S.cleanValue('chordSize', 500) === 120 && S.cleanValue('chordSize', 'x') === undefined, 'a number is kept in range, and a word dropped');
ok(S.cleanValue('chordColor', 'red;}body{display:none') === undefined && S.cleanValue('chordColor', '#abc') === '#abc', 'a color is a #color or nothing');
ok(S.cleanValue('size', 'sideways') === undefined, 'a choice is one of its choices');
ok(S.cleanValue('wordFont', 'serif') === 'serif' && S.cleanValue('wordFont', 'font-abc12') === 'font-abc12'
  && S.cleanValue('wordFont', 'Comic Sans; } body {') === undefined, "a font is one of the list or one of the church's");
ok(S.cleanValue('backPicture', 'http://elsewhere/pic.jpg') === undefined && S.cleanValue('backPicture', 'bg-abc12') === 'bg-abc12'
  && S.cleanValue('backPicture', 'none') === 'none', "a picture is one of the church's, none, or this device's ('')");
ok(JSON.stringify(S.cleanValues({ chordSize: 80, nonsense: 1, size: 'nope' })) === '{"chordSize":80}', 'unknown settings and bad values are dropped');

// ---- stacking: defaults, then the built-in, then the church style, then this device
const church = S.upgradeStyle({ _id: 'style-x', name: 'Ours', basedOn: 'calm', values: { chordSize: 90, labelPlace: 'none' }, css: 'c { color: red }' });
const r = S.resolveStyle(church, { chordSize: 70 });
ok(r.values.size === 'set' && r.values.across === 'center' && r.values.upDown === 'middle' && r.values.infoPlace === 'corner',
  'a church style based on Calm is a set size in the middle, the song info in the corners (from Calm)');
ok(r.values.labelPlace === 'none', "the church style's own change shows");
ok(r.values.chordSize === 70, "this device's change wins");
ok(r.values.metaSize === 30, 'a setting no one changed is the default');
ok(r.css === 'c { color: red }', "the church style's custom CSS comes along");
ok(S.resolveStyle('plain', {}).css === '' && S.resolveStyle('nonsense', {}).values.size === 'fill', 'a built-in has no CSS; an unknown name is Plain');
ok(S.upgradeStyle({ basedOn: 'fancy' }).basedOn === 'plain', 'a style based on an unknown built-in is based on Plain');

// ---- variables
const vars = S.styleVariables(S.resolveStyle('plain', { chordSize: 85, wordFont: 'sans', showKey: false }).values);
ok(vars['--chord-size'] === '0.85', 'chord size as a share of the words', vars['--chord-size']);
ok(/system-ui/.test(vars['--word-font']), 'a font choice gives its font list');
ok(vars['--key-display'] === 'none', 'Key off hides the key');
ok(vars['--chord-color'] === '' && vars['--title-size'] === '' && vars['--font-color'] === '' && vars['--bg-color'] === '', 'usual settings leave their variable unset (the page picks)');
ok(S.readableOn('#000000') === '#ffffff' && S.readableOn('#ffffff') === '#000000' && S.readableOn('#ff00ff') === '#000000',
  'Usual words: white on black, black on white, black on light magenta');
ok(S.contrastRatio('#000000', '#ffffff') > 20 && S.contrastRatio('#ff00ff', '#ffffff') < 4.5,
  'contrast measures how readable two colors are together');
const onBlack = S.styleColors({ screenColor: '#000000' }, null), onMagenta = S.styleColors({ screenColor: '#ff00ff' }, null);
ok(onBlack.words === '#ffffff' && onBlack.dark && onBlack.lightWords, 'black screen: usual words are white', onBlack);
ok(onMagenta.words === '#000000' && !onMagenta.dark && !onMagenta.lightWords, 'light magenta screen: usual words are black', onMagenta);
ok(S.styleColors({ wordColor: '#ffffff', screenColor: '#ffffff' }, null).words === '#ffffff',
  'a color someone picked wins over what would read better');
ok(S.styleColors({}, true).words === '#ffffff' && S.styleColors({}, true).dark,
  'a dark drawing or picture, so its usual words are white');
ok(S.styleColors({ screenColor: '#000000' }, false).words === '#000000' && !S.styleColors({ screenColor: '#000000' }, false).dark,
  'a light picture wins over a dark screen: usual words are black');
ok(S.styleColors({ screenColor: '#ffffff' }, true).words === '#ffffff' && S.styleColors({ screenColor: '#ffffff' }, true).dark,
  'a dark picture wins over a light screen: usual words are white');
ok(!S.STYLE_SETTINGS.some(s => s.key === 'dark') && !S.STYLE_SETTINGS.find(s => s.key === 'screenColor').autoLabel,
  'no Dark screen setting, and the screen is a color with no "Usual"');
const darkV2 = S.upgradeStyle({ _id: 'style-dark', v: 2, basedOn: 'plain', values: { dark: true } });
ok(darkV2.values.screenColor === '#000000' && darkV2.values.wordColor === '#ffffff' && !('dark' in darkV2.values),
  'a version 2 Dark screen style keeps its look as colors', darkV2.values);
ok(/^"font-abc12", /.test(S.styleVariables(S.resolveStyle('plain', { wordFont: 'font-abc12' }).values)['--word-font']),
  "a church font, with a usual font after it");

// ---- version 1 styles (Layout and Line up, "automatic" places) as version 2's
const v1 = S.upgradeStyle({ _id: 'style-old', basedOn: 'plain', values: { layout: 'calm', align: 'left', labelPlace: 'auto', blankBKeep: true } });
ok(v1.values.size === 'set' && v1.values.across === 'left' && v1.values.upDown === 'middle' && v1.values.labelPlace === 'corner'
  && v1.values.titlePlace === 'corner' && v1.values.infoPlace === 'corner' && !('layout' in v1.values) && !('blankBKeep' in v1.values),
  'a version 1 Centered style keeps its look', v1.values);
const v1calm = S.upgradeStyle({ _id: 'style-old2', basedOn: 'calm', values: { chordSize: 90 } });
ok(JSON.stringify(v1calm.values) === '{"chordSize":90}', 'a version 1 style based on Calm needs nothing more', v1calm.values);
const v1bg = S.upgradeValues({ background: 'waves' }, 1);
ok(v1bg.size === 'set' && v1bg.upDown === 'middle', 'version 1 "automatic" with a background was centered, and stays so', v1bg);
ok(JSON.stringify(S.upgradeValues({ layout: 'fill', align: 'auto' }, 1)) === '{"size":"fill"}', 'version 1 Fill the screen stays filled');
ok(S.upgradeStyle({ _id: 'style-new', v: 2, basedOn: 'plain', values: { size: 'set' } }).values.size === 'set', 'a version 2 style is kept as it is');
for (const key of S.CALM_LAYOUT) ok(key in S.BUILT_IN_STYLES.calm.values, 'Calm sets ' + key);

// ---- custom CSS
const css = S.cleanCss('@import url(https://evil.example/x.css); body { background: url("https://evil.example/t.png") } c { background: url(data:image/png;base64,AAA) } </style><script>');
ok(!/evil\.example/.test(css), 'custom CSS loads nothing from another site', css);
ok(/data:image\/png/.test(css), 'a picture written into the CSS itself (data:) stays');
ok(!/<\/?style/i.test(css), "custom CSS can't end its own <style>");
// written in codes (u\72l is url, @\69mport is @import), or an address with no url(): still nothing from another site
const coded = S.cleanCss('body { background: u\\72l(https://evil.example/a.png) } @\\69mport "https://evil.example/b.css"; '
  + 'c { background: image-set("https://evil.example/c.png" 1x) } line { background: -webkit-image-set("https://evil.example/d.png" 1x) }');
ok(!/evil\.example\/[ab]\./.test(coded) && !/image-set\(/i.test(coded), 'custom CSS written in codes, or with image-set(), loads nothing from another site', coded);
ok(!/<\/?style/i.test(S.cleanCss('</st</styleyle><script>')), "nor can pieces of </style> be put back together");
const marks = S.cleanCss('chunk::before { content: "\\201C" "\\a" "\\2014" }');
ok(marks === 'chunk::before { content: "\\201C" "\\a" "\\2014" }', 'codes for other marks (a curly quote, a new line, a dash) stay as they are', marks);

// ---- a style as a file
const file = S.styleFile({ ...church, values: { ...church.values, backPicture: 'bg-abc', background: 'picture' } });
const back = S.readStyleFile(file);
ok(back.name === 'Ours' && back.basedOn === 'calm' && back.values.chordSize === 90 && back.css === church.css, 'a style saved as a file reads back');
ok(!('backPicture' in back.values) && !('background' in back.values), "another church's pictures don't come along");
ok(!('wordFont' in S.readStyleFile(S.styleFile({ ...church, values: { wordFont: 'font-abc' } })).values), 'or its fonts');
ok(S.readStyleFile(S.styleFile({ ...church, values: { wordFont: 'serif' } })).values.wordFont === 'serif', 'a font every screen has does');
let threw = '';
try { S.readStyleFile('{"hello": 1}'); } catch (err) { threw = err.message; }
ok(/isn't a yCanta style/.test(threw), 'a file that is not a style says so');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
