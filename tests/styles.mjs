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
ok(S.cleanValue('layout', 'sideways') === undefined, 'a choice is one of its choices');
ok(S.cleanValue('backPicture', 'http://elsewhere/pic.jpg') === undefined && S.cleanValue('backPicture', 'bg-abc12') === 'bg-abc12'
  && S.cleanValue('backPicture', 'none') === 'none', "a picture is one of the church's, none, or this device's ('')");
ok(JSON.stringify(S.cleanValues({ chordSize: 80, nonsense: 1, layout: 'nope' })) === '{"chordSize":80}', 'unknown settings and bad values are dropped');

// ---- stacking: defaults, then the built-in, then the church style, then this device
const church = S.upgradeStyle({ _id: 'style-x', name: 'Ours', basedOn: 'calm', values: { chordSize: 90, labelPlace: 'none' }, css: 'c { color: red }' });
const r = S.resolveStyle(church, { chordSize: 70 });
ok(r.values.layout === 'calm', 'a church style based on Calm is centered (from Calm)');
ok(r.values.labelPlace === 'none', "the church style's own change shows");
ok(r.values.chordSize === 70, "this device's change wins");
ok(r.values.metaSize === 30, 'a setting no one changed is the default');
ok(r.css === 'c { color: red }', "the church style's custom CSS comes along");
ok(S.resolveStyle('plain', {}).css === '' && S.resolveStyle('nonsense', {}).values.layout === 'auto', 'a built-in has no CSS; an unknown name is Plain');
ok(S.upgradeStyle({ basedOn: 'fancy' }).basedOn === 'plain', 'a style based on an unknown built-in is based on Plain');

// ---- variables
const vars = S.styleVariables(S.resolveStyle('plain', { chordSize: 85, wordFont: 'sans', showKey: false }).values);
ok(vars['--chord-size'] === '0.85', 'chord size as a share of the words', vars['--chord-size']);
ok(/system-ui/.test(vars['--word-font']), 'a font choice gives its font list');
ok(vars['--key-display'] === 'none', 'Key off hides the key');
ok(vars['--chord-color'] === '' && vars['--title-size'] === '', 'automatic settings leave their variable unset (the page picks)');

// ---- custom CSS
const css = S.cleanCss('@import url(https://evil.example/x.css); body { background: url("https://evil.example/t.png") } c { background: url(data:image/png;base64,AAA) } </style><script>');
ok(!/evil\.example/.test(css), 'custom CSS loads nothing from another site', css);
ok(/data:image\/png/.test(css), 'a picture written into the CSS itself (data:) stays');
ok(!/<\/?style/i.test(css), "custom CSS can't end its own <style>");

// ---- a style as a file
const file = S.styleFile({ ...church, values: { ...church.values, backPicture: 'bg-abc', background: 'picture' } });
const back = S.readStyleFile(file);
ok(back.name === 'Ours' && back.basedOn === 'calm' && back.values.chordSize === 90 && back.css === church.css, 'a style saved as a file reads back');
ok(!('backPicture' in back.values) && !('background' in back.values), "another church's pictures don't come along");
let threw = '';
try { S.readStyleFile('{"hello": 1}'); } catch (err) { threw = err.message; }
ok(/isn't a yCanta style/.test(threw), 'a file that is not a style says so');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
