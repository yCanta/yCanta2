String.prototype.count=function(s1) { 
    return (this.length - this.replace(new RegExp(s1,"g"), '').length) / s1.length;
};
// Search text without accents, so "jesus" finds "Jesús" (issue #124). list.min.js folds the query with
// this same function, so the two always line up.
// - Latin accents go (U+0300 to U+036F, once NFD takes "é" apart into "e" and its accent).
// - Arabic goes the way Arabic search usually works (#90): the vowel marks and shadda, sukun, tanween,
//   the small alef, tatweel (the stretch line) and the Quran marks go; أ إ آ ٱ are searched as ا (NFD
//   takes the first three apart into ا and a hamza or madda mark, and the mark goes), ؤ as و and ئ as ي
//   the same way, ة as ه and ى as ي. So "محبة" finds "مَحَبَّة", and the other way around.
// - Hindi (Devanagari) gets a light folding, as Hindi search often does (#90): the nukta dot goes, so ज
//   finds ज़ (NFD takes a letter like क़ apart into क and the dot first); chandrabindu ँ counts as anusvara
//   ं; the invisible joiners (ZWJ, ZWNJ) go; long and short i and u are the same (ी as ि, ू as ु, ई as इ,
//   ऊ as उ). Every other vowel sign stays, so कम and काम are still different words.
// The text stays taken apart (NFD).
const ARABIC_MARKS = /[\u0610-\u061a\u0640\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e8\u06ea-\u06ed]/g;
function stripAccents(text) {
  return String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(ARABIC_MARKS, '').replace(/\u0671/g, '\u0627').replace(/\u0629/g, '\u0647').replace(/\u0649/g, '\u064a') // Arabic
    .replace(/[\u093c\u200c\u200d]/g, '').replace(/\u0901/g, '\u0902') // Hindi
    .replace(/\u0940/g, '\u093f').replace(/\u0942/g, '\u0941').replace(/\u0908/g, '\u0907').replace(/\u090a/g, '\u0909');
}

// A song's search text (#90): its fields, each after its letters (t: title, a: author, s: scripture,
// i: introduction, k: key, c: category, cp: copyright, and so on; "!a" when it has no author), then each
// different line of its words once, without chords or punctuation. Built from the song when it's shown,
// not saved with it: the saved "search" field kept only a-z and 0-9, which lost Spanish accents and every
// Hindi and Arabic word, and fixing the saved one would have meant saving every song again. Letters, marks
// and numbers of every alphabet stay. Kept per song until the song changes, since All Songs is listed again
// on every synced change.
// (The song lists keep only the folded copy, in songSearchFolded, so this cache holds just the songs shown.)
const songSearchCache = new Map(); // song id -> { rev, text }
function songSearchText(doc) {
  if (!doc) return '';
  const kept = doc._id && doc._rev ? songSearchCache.get(doc._id) : null;
  if (kept && kept.rev === doc._rev) return kept.text;
  const result = buildSongSearchText(doc);
  if (doc._id && doc._rev) songSearchCache.set(doc._id, { rev: doc._rev, text: result });
  return result;
}
// A deleted song's kept search text is let go, so the caches don't grow with songs that are gone
function forgetSongSearch(id) {
  songSearchCache.delete(id);
  songFoldedCache.delete(id);
}
function buildSongSearchText(doc) {
  const song = songShape(doc);
  const spaces = value => String(value).replace(/\s{2,}/g, ' ');
  const list = (items, letter) => spaces(items.join(',') !== '' ? items.join(` ${letter}:`) : `!${letter}`);
  const text = (value, letter) => spaces(value ? value : `!${letter}`);
  const number = (value, letter) => (value ? `${letter}${value}` : `!${letter}`);
  const person = (id, label) => text(typeof id === 'string' ? id.slice(2) : '', label); // "u-alice" -> alice
  const lines = new Set();
  song.content.forEach(([, chunkLines]) => chunkLines.forEach(line => {
    const words = line
      .replace(/<c>.*?<\/c>/gi, '') // chords
      .replace(/<[^>]*>/g, ' ') // other markup
      .replace(/&(amp|lt|gt|quot|apos|#39);/g, '').replace(/&[#\w]+;/g, ' ') // punctuation written as &amp; and the like goes too; &nbsp; is a space
      .replace(/[^\p{L}\p{M}\p{N}\s:-]/gu, '') // punctuation, so "lords" finds "Lord's"
      .replace(/\s+/g, ' ').trim();
    if (words) lines.add(words);
  }));
  const fields = [
    `t:${doc.title == null ? '(no title)' : song.title}`,`a:${list(song.authors, 'a')}`, `s:${list(song.scripture_ref, 's')}`,
    `i:${text(song.introduction, 'i')}`, `k:${text(song.key, 'k')}`, `c:${list(song.categories, 'c')}`,
    `cp:${text(song.copyright, 'cp')}`, `yt:${number(doc.yt, 'yt')}`, `cclis:${number(doc.cclis, 'cclis')}`,
    `chords:${text(doc.chords, 'chords')}`, `addedBy:${person(doc.addedBy, 'addedBy')}`, `editedBy:${person(doc.editedBy, 'editedBy')}`,
  ];
  return fields.map(field => field + '\0').join('') + [...lines].map(line => line + '\n').join('') + '\0';
}

// ---- A song's languages (#90): an optional `langs` list of two-letter codes on the song ("es", or
// ["es", "en"] for a song in both). A song without one is in the church's usual language (English unless a
// church admin picks another), except that a song written in Hindi or Arabic letters counts as Hindi or
// Arabic. Nothing is saved for those: they're recognized from the song each time.
// The two-letter language codes (ISO 639-1). Their names come from the browser, so there's no list to keep.
const LANGUAGE_CODES = ('aa ab ae af ak am an ar as av ay az ba be bg bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz '
  + 'ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja '
  + 'jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne '
  + 'ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su '
  + 'sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu').split(' ');
const languageNames = new Map(); // code -> { english, own, label }
// A language's names: in English ("Spanish"), in itself ("Español"), and both for the picker
// ("Spanish (Español)"; just "English" when they're the same). The language's own name is kept apart from
// the text around it, so an Arabic one doesn't turn the brackets around.
function languageName(code) {
  if (languageNames.has(code)) return languageNames.get(code);
  let english = code, own = '';
  try {
    english = new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code;
    own = new Intl.DisplayNames([code], { type: 'language' }).of(code) || '';
    own = own.charAt(0).toLocaleUpperCase(code) + own.slice(1); // "español" -> "Español"
  } catch (err) { /* an old browser: the code */ }
  const sameName = !own || own === code || own.toLowerCase() === english.toLowerCase();
  const names = { english, own: sameName ? '' : own, label: sameName ? english : `${english} (⁨${own}⁩)` };
  languageNames.set(code, names);
  return names;
}
// The codes the picker offers: those the browser has a name for
let languageCodes = null;
function knownLanguageCodes() {
  return languageCodes ||= LANGUAGE_CODES.filter(code => languageName(code).english !== code);
}
// The church's usual language: its "settings" doc, kept in window.churchLanguage once read
function churchLang() { return window.churchLanguage || 'en'; }
async function loadChurchLang() {
  try {
    window.churchLanguage = (await db.get('settings')).lang || 'en';
  } catch (err) {
    window.churchLanguage = 'en';
  }
  return window.churchLanguage;
}
// Languages its letters show, for a song with none saved: Devanagari is Hindi, Arabic letters Arabic
function scriptLangs(doc) {
  const words = [doc?.title, ...(Array.isArray(doc?.content) ? doc.content : []).flatMap(chunk => (Array.isArray(chunk?.[1]) ? chunk[1] : []))].join('\n');
  const found = [];
  if (/\p{Script=Devanagari}/u.test(words)) found.push('hi');
  if (/\p{Script=Arabic}/u.test(words)) found.push('ar');
  return found;
}
// The song's saved languages
function savedLangs(doc) {
  return Array.isArray(doc?.langs) ? [...new Set(doc.langs.filter(code => typeof code === 'string' && /^[a-z]{2,3}$/.test(code)))] : [];
}
// What language a song is in: its saved ones, else what its letters show, else none (the church's usual)
function songLangs(doc) {
  const saved = savedLangs(doc);
  return saved.length ? saved : scriptLangs(doc);
}
// Escape user-entered text before putting it into innerHTML
function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// One of yCanta's own icons (#95), from icons.svg: a line drawing in the text color, the same on every
// device. Hidden from screen readers; the button or link it's in says what it does.
// icons.svg is read once, and each icon is drawn right into the page. (It was <use href="icons.svg#...">: the
// browser copied the drawing out of the file into every icon a bit at a time, and each copy made it restyle
// the page again. With a book's rows full of icons, opening a songbook took about four times as long as in v21.)
const iconDrawings = new Map(); // name -> { attributes: [[name, value]...], parts: its inside, as markup }
function icon(name, cls = '') {
  const drawing = iconDrawings.get(name);
  const start = `<svg class="icon${cls ? ' ' + cls : ''}" aria-hidden="true" data-icon="${name}"`; // which drawing, for the tests
  // before icons.svg is in: the slower kind, which always draws (drawIcons swaps the ones on the page when it's in)
  if (!drawing) return `${start}><use href="icons.svg#${name}"/></svg>`;
  return `${start} ${drawing.attributes.map(([a, v]) => `${a}="${v}"`).join(' ')}>${drawing.parts}</svg>`;
}
// The icons already on the page in the slower kind (<use href="icons.svg#...">): drawn right into the page instead
function drawIcons(root = document) {
  root.querySelectorAll('svg > use[href^="icons.svg#"]').forEach(use => {
    const svg = use.parentElement, name = use.getAttribute('href').split('#')[1], drawing = iconDrawings.get(name);
    if (!drawing) return;
    drawing.attributes.forEach(([a, v]) => svg.setAttribute(a, v));
    svg.dataset.icon = name;
    svg.innerHTML = drawing.parts;
  });
}
fetch('icons.svg').then(r => r.text()).then(text => {
  new DOMParser().parseFromString(text, 'image/svg+xml').querySelectorAll('symbol[id]').forEach(symbol => {
    iconDrawings.set(symbol.id, {
      attributes: [...symbol.attributes].filter(a => a.name !== 'id').map(a => [a.name, a.value]),
      parts: symbol.innerHTML.replace(/ xmlns="[^"]*"/g, ''),
    });
  });
  drawIcons();
}).catch(err => console.error("Couldn't load the icons:", err));

// Song text shows as text, never as page code: a title like <img onerror=...> would otherwise run for
// everyone who opens the list. Fields are plain text (the editor saves them as text). A lyric line keeps
// the markup songs really carry: chords (<c>), line breaks, blocks pasted in (<div>), and links to web
// pages (in comment sections). Anything else in a line shows as its text.
function safeSongLine(line) {
  const box = document.createElement('template'); // parsed inert: nothing in it loads or runs
  box.innerHTML = String(line ?? '');
  const walk = parent => [...parent.childNodes].map(node => {
    if (node.nodeType === Node.TEXT_NODE) return escapeHtml(node.textContent);
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const tag = node.localName;
    if (tag === 'c') return `<c>${escapeHtml(node.textContent)}</c>`;
    if (tag === 'br') return '<br>';
    if (tag === 'div') return `<div>${walk(node)}</div>`;
    if (tag === 'a') {
      const href = node.getAttribute('href') || '';
      return /^https?:\/\//i.test(href) ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener">${walk(node)}</a>` : walk(node);
    }
    return walk(node); // any other tag: just its text
  }).join('');
  return walk(box.content);
}
// A song's scripture refs are typed as one line split at its commas, so "Ps 95:1,2,6,7" came apart into
// "Ps 95:1", "2", "6", "7". A piece with no letters in it (a verse, a range, a chapter:verse) goes back
// onto the ref before it; one with a book's name ("1 John 4:8", "Rom 8:11") starts a new ref.
function joinScriptureRefs(refs) {
  const joined = [];
  refs.forEach(ref => {
    const piece = String(ref ?? '').trim();
    if (joined.length && piece && !/\p{L}/u.test(piece) && joined.at(-1)) joined[joined.length - 1] += ', ' + piece;
    else joined.push(piece);
  });
  return joined;
}
// A copy of a song in the shape the app expects, whatever an old import, a bug or another app saved: text
// where text belongs, lists where lists belong, and its words as parts of lines. Used before showing,
// presenting or exporting a song, so one bad record can't stop them. The song itself never changes.
function songShape(doc) {
  if (!doc) return doc;
  const textOf = value => (value == null ? '' : String(value));
  const listOf = value => (Array.isArray(value) ? value : [value]).map(textOf); // a missing one is ['']
  const content = Array.isArray(doc.content) ? doc.content
    : doc.content == null ? [] : [[{ type: 'verse' }, [doc.content]]]; // plain text or a number: one verse
  return {
    ...doc,
    title: textOf(doc.title), key: textOf(doc.key), introduction: textOf(doc.introduction), copyright: textOf(doc.copyright),
    authors: listOf(doc.authors), scripture_ref: joinScriptureRefs(listOf(doc.scripture_ref)),
    categories: doc.categories == null ? [] : listOf(doc.categories),
    content: content.map(chunk => [
      { ...(chunk?.[0] && typeof chunk[0] === 'object' ? chunk[0] : {}), type: textOf(chunk?.[0]?.type || 'verse') },
      (Array.isArray(chunk?.[1]) ? chunk[1] : chunk?.[1] == null ? [] : [chunk[1]]).map(textOf),
    ]),
  };
}

// Which way a song line reads (#90): right to left when its first letter, not counting chords, is Arabic
// (or Hebrew), else "auto", the browser's choice. Plain dir="auto" goes by the first letter in the line,
// and in an Arabic line that starts with a chord that's the chord's, so the line stayed left to right.
// (presentation.js has the same.)
const RTL_LETTER = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;
function lineDir(line) {
  const first = String(line ?? '').replace(/<c>.*?<\/c>/gi, '').replace(/<[^>]*>/g, '').replace(/&[#\w]+;/g, ' ').match(/\p{L}/u);
  return first && RTL_LETTER.test(first[0]) ? 'rtl' : 'auto';
}

// A copy of a song to show: its fields as text, its lines through safeSongLine. The song itself (saved,
// edited, kept in old versions) never changes.
function displaySong(doc) {
  if (!doc) return doc;
  doc = songShape(doc);
  const text = value => escapeHtml(value);
  return {
    ...doc,
    title: text(doc.title), key: text(doc.key), introduction: text(doc.introduction), copyright: text(doc.copyright),
    authors: doc.authors.map(text), scripture_ref: doc.scripture_ref.map(text), categories: doc.categories.map(text),
    cclis: typeof doc.cclis === 'string' ? text(doc.cclis) : doc.cclis,
    search: text(songSearchText(doc)), // built from the song (#90); a presentation searches it
    content: doc.content.map(chunk => [
      { ...chunk[0], type: chunk[0].type.replace(/[^a-z -]/gi, '') },
      chunk[1].map(safeSongLine),
    ]),
  };
}
// Tells the user a database call failed (#1), with the details in the console.
// whatFailed finishes "Couldn't ...", for example 'save the song'.
// stay: the most serious failures (work not saved, sync stopped) stay on screen until closed instead of
// fading after 5 seconds (#137); more adds a sentence; onClick makes the message a "try again". Returns
// the sticky message.
function reportDbError(err, whatFailed, { stay = false, more = '', onClick = null } = {}) {
  console.error(`Couldn't ${whatFailed}:`, err);
  let why;
  if (err?.status === 409 || err?.name === 'conflict') why = 'someone else changed it at the same time. Reload and try again.';
  else if (err?.status === 401 || err?.name === 'unauthorized') why = 'please log in again.';
  else if (err?.status === 403 || err?.name === 'forbidden') why = "you don't have permission.";
  else if (err?.status === 404 || err?.name === 'not_found') why = "it wasn't found.";
  else if (!navigator.onLine || err?.status === 0 || err?.name === 'unknown_error') why = "the server can't be reached.";
  else why = (err?.message || String(err)) + '.';
  const message = `Couldn't ${escapeHtml(whatFailed)}: ${escapeHtml(why)}${more ? ' ' + escapeHtml(more) : ''}`;
  if (!stay) {
    notyf.error(message);
    return null;
  }
  return stickyError(onClick ? `${message} Tap here to try again.` : message, onClick, whatFailed);
}

// A red message at the top that stays until it's closed (#137), or tapped when it offers to try again.
// One per kind: a second failure of the same kind (a save tried again) replaces the first.
const stickyErrors = new Map();
function stickyError(message, onClick = null, kind = message) {
  clearStickyError(kind);
  // className replaces the type's own (Notyf merges the two), so the error look's class goes in too
  const notice = dysmyssable.open({ type: 'error', message, background: 'crimson', className: 'notyf__toast--error' + (onClick ? ' clickable-note' : '') });
  stickyErrors.set(kind, notice);
  notice.on('dismiss', () => { if (stickyErrors.get(kind) === notice) stickyErrors.delete(kind); });
  if (onClick) notice.on('click', () => {
    clearStickyError(kind);
    onClick();
  });
  return notice;
}
// Take a kind's message away, e.g. when the save it was about worked after all
function clearStickyError(kind) { // true if there was one to clear
  const notice = stickyErrors.get(kind);
  if (!notice) return false;
  stickyErrors.delete(kind);
  dysmyssable.dismiss(notice);
  return true;
}
// One style for errors (UX audit #24): the app's own red note, never the browser's alert box. A short one fades
// after 5 seconds in the corner; stay: true keeps it at the top until it's closed, for one worth reading twice
// (it has details or a list). The message is plain text: a new line in it starts a new line.
function showError(message, { stay = false } = {}) {
  const html = escapeHtml(message).replace(/\n/g, '<br>');
  if (stay) return stickyError(html);
  notyf.error(html);
  return null;
}
// A step-by-step dialog for tasks that need input: adding people, passwords, recovery email.
// It is the browser's own <dialog> and <form>: showModal() dims the page, keeps keyboard focus inside
// and closes on Esc, and the inputs' required/minlength/type checks show the browser's own messages.
// One dialog stays open through every step. While it waits it says what it is doing, an error shows
// in place so the person can fix it and try again, and the last step stays until they close it.
//
//   const d = new TaskDialog('Add someone');
//   const result = await d.run({ text, fields: [{ name, label, type }], submit: 'Add', action: async values => ... });
//   if (result === null) return;          // cancelled
//   await d.finish('Added.');             // shows the result until they close it
//
// (The floating #dialog is a different thing: song info and the YouTube player, beside the page.)
//
// new TaskDialog(title, { movable: true }) is one that works with songs shown behind it (Find versions, Link
// versions, Find Spanish songs, #90 #117): it doesn't lock or dim the page, so the songs behind it can be scrolled
// and read, and it drags aside from anywhere but its buttons, boxes and links (sortable.js dragDialog). On a phone held upright, where it covers the
// songs, Minimize shrinks it to a bar at the bottom; a tap on the bar opens it again. Esc (in it) and Cancel close it.
class TaskDialog {
  constructor(title, { movable = false } = {}) {
    this.movable = movable;
    const titleId = 'task-title-' + Math.random().toString(36).slice(2);
    this.dialog = document.createElement('dialog');
    this.dialog.className = 'task-dialog';
    this.dialog.setAttribute('aria-labelledby', titleId);
    const heading = `<h2 id="${titleId}">${escapeHtml(title)}</h2>`;
    this.dialog.innerHTML = `<form method="dialog">
        ${movable ? `<div class="task-grab" title="Drag to move it aside"><span class="task-grip" aria-hidden="true">${icon('drag')}</span>${heading}
          <button type="button" class="btn btn-tiny task-min" title="Minimize it to the bottom, to see the songs behind it"><span>${icon('chevron-down')} Minimize</span></button>
          <small class="task-back">Tap to open it again ${icon('chevron-up')}</small></div>` : heading}
        <fieldset>
          <div class="task-body"></div>
          <p class="task-error" role="alert" hidden></p>
          <p class="task-status" role="status"></p>
          <div class="task-buttons"></div>
        </fieldset>
      </form>`;
    this.form = this.dialog.querySelector('form');
    this.fieldset = this.dialog.querySelector('fieldset');
    this.body = this.dialog.querySelector('.task-body');
    this.errorLine = this.dialog.querySelector('.task-error');
    this.statusLine = this.dialog.querySelector('.task-status');
    this.buttons = this.dialog.querySelector('.task-buttons');
    this.settle = null;
    this.busy = false;
    // Esc: cancel, unless something is in progress
    this.dialog.addEventListener('cancel', event => { if (this.busy) event.preventDefault(); });
    this.dialog.addEventListener('close', () => {
      // Browsers close a dialog on a second Esc even when the first was refused: while something is
      // in progress, open it again, so the person still sees how it ends
      if (this.busy) {
        this.open();
        return;
      }
      this.resolveWith(null);
      this.unhookDrag?.();
      this.dialog.remove();
    });
    document.body.append(this.dialog);
    if (movable) {
      this.dialog.classList.add('movable');
      // shown without locking the page (the browser only closes that kind on Esc by itself if it's modal)
      this.dialog.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !event.defaultPrevented && !this.busy) {
          event.preventDefault();
          this.close();
        }
      });
      this.unhookDrag = dragDialog(this.dialog); // from anywhere on it but its controls, like the Info window and the player
      this.dialog.querySelector('.task-min').addEventListener('click', event => { event.stopPropagation(); this.minimize(true); });
      this.dialog.addEventListener('click', () => { if (this.minimized) this.minimize(false); });
    }
    this.open();
  }

  // A movable one leaves the page usable behind it (the songs scroll); the others lock it until they close
  open() {
    if (this.movable) this.dialog.show();
    else this.dialog.showModal();
  }

  // Minimize: a bar at the bottom (like the player's Minimize), so the songs behind it can be seen whole
  minimize(on) {
    if (!!this.minimized === on || !this.dialog.open) return;
    this.minimized = on;
    this.dialog.classList.toggle('minimized', on);
    if (!on) {
      this.dialog.style.transform = ''; // back in the middle, wherever it had been dragged to
      this.dialog.querySelector('.task-min').focus();
    }
  }

  resolveWith(value) {
    const settle = this.settle;
    this.settle = null;
    if (settle) settle(value);
  }

  render({ text = '', html = '', fields = [], submit = '', cancel = 'Cancel', danger = false }) {
    this.setBusy(false); // new content after working() must be usable (working() sets busy again after this)
    this.errorLine.hidden = true;
    const paragraphs = text ? text.split('\n\n').map(p => `<p>${escapeHtml(p)}</p>`).join('') : '';
    this.body.innerHTML = paragraphs + html + fields.map(field => {
      const attrs = [
        `name="${escapeHtml(field.name)}"`,
        `type="${escapeHtml(field.type || 'text')}"`,
        field.value ? `value="${escapeHtml(field.value)}"` : '',
        field.required === false ? '' : 'required',
        field.minlength ? `minlength="${field.minlength}"` : '',
        field.maxlength ? `maxlength="${field.maxlength}"` : '',
        field.accept ? `accept="${escapeHtml(field.accept)}"` : '',
        `autocomplete="${escapeHtml(field.autocomplete || 'off')}"`,
        field.inputmode ? `inputmode="${escapeHtml(field.inputmode)}"` : '',
        field.type === 'text' || !field.type ? 'autocapitalize="off" spellcheck="false"' : '',
      ].filter(Boolean).join(' ');
      const help = field.help ? `<small>${escapeHtml(field.help)}</small>` : '';
      return `<label>${escapeHtml(field.label)}${help}<input ${attrs}></label>`;
    }).join('');
    this.buttons.innerHTML =
      (cancel ? `<button type="button" class="btn" data-cancel>${escapeHtml(cancel)}</button>` : '') +
      (submit ? `<button type="submit" class="btn ${danger ? 'danger' : 'primary'}">${escapeHtml(submit)}</button>` : '');
    this.buttons.querySelector('[data-cancel]')?.addEventListener('click', () => this.close());

    // "Password again" fields must match the field they repeat
    for (const field of fields.filter(f => f.match)) {
      const again = this.form.elements[field.name];
      const first = this.form.elements[field.match];
      const check = () => again.setCustomValidity(again.value && again.value !== first.value ? "The passwords don't match." : '');
      again.addEventListener('input', check);
      first.addEventListener('input', check);
    }
    (this.body.querySelector('input:not([value]), input') || this.buttons.querySelector('[type="submit"]'))?.focus();
  }

  setBusy(message) {
    this.busy = !!message;
    this.fieldset.disabled = this.busy;
    this.statusLine.innerHTML = message ? `<span class="spinner" aria-hidden="true"></span>${escapeHtml(message)}` : '';
  }

  showError(err) {
    let message = err?.message || err?.reason || err?.name || String(err);
    if (!navigator.onLine) message += ' You seem to be offline.';
    this.errorLine.textContent = message;
    this.errorLine.hidden = false;
  }

  // One step: show it, and when it is submitted run action(values). Resolves with what action returns
  // (true if nothing), or null if they cancel. If action throws, the error shows and they can retry.
  run(spec) {
    this.setBusy(false); // a step after working() must start unlocked
    this.render(spec);
    return new Promise(resolve => {
      this.settle = resolve;
      this.form.onsubmit = async event => {
        event.preventDefault();
        const values = Object.fromEntries(new FormData(this.form)); // before the fieldset is disabled
        for (const field of spec.fields || []) {
          if (!['password', 'file', 'checkbox'].includes(field.type)) values[field.name] = (values[field.name] || '').trim();
        }
        this.errorLine.hidden = true;
        this.setBusy(spec.working || 'Working…');
        try {
          const result = await spec.action(values);
          this.setBusy(false);
          this.resolveWith(result === undefined ? true : result);
        } catch (err) {
          console.error(err);
          this.setBusy(false);
          this.showError(err);
          this.body.querySelector('input')?.focus();
        }
      };
    });
  }

  // Something is happening and there is nothing to fill in yet
  working(message) {
    this.render({ cancel: '' });
    this.setBusy(message);
  }

  // The last step: a result that stays until they close it
  finish(text, { html = '', error = false } = {}) {
    this.setBusy(false);
    this.render({ text, html, submit: 'Close', cancel: '' });
    if (error) this.body.classList.add('task-error');
    return new Promise(resolve => {
      this.settle = resolve;
      this.form.onsubmit = event => {
        event.preventDefault();
        this.close();
      };
    });
  }

  close() {
    if (this.dialog.open) this.dialog.close();
  }

  // A one-step message, e.g. when a quick change fails
  static async message(title, text) {
    await new TaskDialog(title).finish(text);
  }
}

const copyToClipboard = str => {
  const el = document.createElement('textarea');  // Create a <textarea> element
  el.value = str;                                 // Set its value to the string that you want copied
  el.setAttribute('readonly', '');                // Make it readonly to be tamper-proof
  el.style.position = 'absolute';                 
  el.style.left = '-9999px';                      // Move outside the screen to make it invisible
  document.body.appendChild(el);                  // Append the <textarea> element to the HTML document
  const selected =            
    document.getSelection().rangeCount > 0        // Check if there is any content selected previously
      ? document.getSelection().getRangeAt(0)     // Store selection if found
      : false;                                    // Mark as false to know no selection existed before
  el.select();                                    // Select the <textarea> content
  document.execCommand('copy');                   // Copy - only works as a result of a user action (e.g. click events)
  document.body.removeChild(el);                  // Remove the <textarea> element
  if (selected) {                                 // If a selection existed before copying
    document.getSelection().removeAllRanges();    // Unselect everything on the HTML document
    document.getSelection().addRange(selected);   // Restore the original selection
  }
  notyf.info('Format copied to your clipboard', 'var(--export-color)');
  blueHighlight(document.getElementById('export_copy'));
};
// Paste export settings someone copied. It says so only once they're in, and says plainly when the
// clipboard holds something else, or the browser won't let the app read it (#131).
async function pasteFromClipboard() {
  blueHighlight(document.getElementById('export_paste'));
  let settings;
  try {
    settings = JSON.parse(await navigator.clipboard.readText());
  } catch (err) {
    console.warn('Could not paste export settings:', err);
    notyf.error(err instanceof SyntaxError
      ? "The clipboard doesn't hold export settings. Use Copy on an export first."
      : "Couldn't read the clipboard. Allow this site to paste, or try again.");
    return;
  }
  if (!Array.isArray(settings) || !settings.every(s => s && typeof s.name === 'string')) {
    notyf.error("The clipboard doesn't hold export settings. Use Copy on an export first.");
    return;
  }
  set_value_by_id(settings);
  document.getElementById('paper_margin_top').dispatchEvent(new Event('change', { bubbles: true }));
  notyf.info('Format pasted from your clipboard', 'var(--export-color)');
}
function blueHighlight(highlightElement){
  highlightElement.classList.add('bluehighlight'); 
  setTimeout(function(){ highlightElement.classList.remove('bluehighlight')}, 300);
}
/*!
 * Check if two objects or arrays are equal
 * (c) 2017 Chris Ferdinandi, MIT License, https://gomakethings.com
 * @param  {Object|Array}  value  The first object or array to compare
 * @param  {Object|Array}  other  The second object or array to compare
 * @return {Boolean}              Returns true if they're equal
 */
var isEqual = function (value, other) {
  // Get the value type
  var type = Object.prototype.toString.call(value);
  // If the two objects are not the same type, return false
  if (type !== Object.prototype.toString.call(other)) return false;
  // If items are not an object or array, return false
  if (['[object Array]', '[object Object]'].indexOf(type) < 0) return false;
  // Compare the length of the length of the two items
  var valueLen = type === '[object Array]' ? value.length : Object.keys(value).length;
  var otherLen = type === '[object Array]' ? other.length : Object.keys(other).length;
  if (valueLen !== otherLen) return false;
  // Compare two items
  var compare = function (item1, item2) {
    // Get the object type
    var itemType = Object.prototype.toString.call(item1);
    // If an object or array, compare recursively
    if (['[object Array]', '[object Object]'].indexOf(itemType) >= 0) {
      if (!isEqual(item1, item2)) return false;
    }
    // Otherwise, do a simple comparison
    else {
      // If the two items are not the same type, return false
      if (itemType !== Object.prototype.toString.call(item2)) return false;
      // Else if it's a function, convert to a string and compare
      // Otherwise, just compare
      if (itemType === '[object Function]') {
        if (item1.toString() !== item2.toString()) return false;
      } else {
        if (item1 !== item2) return false;
      }
    }
  };
  // Compare properties
  if (type === '[object Array]') {
    for (var i = 0; i < valueLen; i++) {
      if (compare(value[i], other[i]) === false) return false;
    }
  } else {
    for (var key in value) {
      if (value.hasOwnProperty(key)) {
        if (compare(value[key], other[key]) === false) return false;
      }
    }
  }
  // If nothing failed, return true
  return true;
};

// Warn if overriding existing method
if(Array.prototype.equals)
    console.warn("Overriding existing Array.prototype.equals. Possible causes: New API defines the method, there's a framework conflict or you've got double inclusions in your code.");
// attach the .equals method to Array's prototype to call it on any array
Array.prototype.equals = function (array) {
    // if the other array is a falsy value, return
    if (!array)
        return false;

    // compare lengths - can save a lot of time 
    if (this.length != array.length)
        return false;

    for (var i = 0, l=this.length; i < l; i++) {
        // Check if we have nested arrays
        if (this[i] instanceof Array && array[i] instanceof Array) {
            // recurse into the nested arrays
            if (!this[i].equals(array[i]))
                return false;       
        }           
        else if (this[i] != array[i]) { 
            // Warning - two different object instances will never be equal: {x:20} != {x:20}
            return false;   
        }           
    }       
    return true;
}
// Hide method from for-in loops
Object.defineProperty(Array.prototype, "equals", {enumerable: false});

var notyf = new Notyf({
  duration: 5000,
  position: {x: 'left', y: 'bottom'},
  types: [{
      type: 'info',
      background: 'var(--songbookList-color)',
      icon: false
    },{
      type: 'success',
      background: 'var(--song-color)',
      icon: false
    }]
});

notyf.info = function(message, color='var(--songbookList-color)', url=false){
  if(url){
    notyf.open({
      type: 'info',
      message: message,
      background: color,
      className: 'clickable-note'
    }).on('click', ({target, event}) => {
      window.location.href = url;
    });
  } else {
    notyf.open({
      type: 'info',
      message: message,
      background: color
    });
  }
}

var dysmyssable = new Notyf({
  duration: 0,
  position: {x: 'center', y: 'top'},
  types: [{
      type: 'info',
      background: 'var(--songbookList-color)',
      icon: true
    }],
  dismissible: true
});

dysmyssable.info = function(message, color='var(--songbookList-color)', url=false){
  if(url){
    dysmyssable.open({
      type: 'info',
      message: message,
      background: color,
      className: 'clickable-note'
    }).on('click', ({target, event}) => {
      window.location.hash = url;
    });
  } else {
    dysmyssable.open({
      type: 'info',
      message: message,
      background: color
    });
  }
}

// A card in the bottom right corner that stays until it's closed: a click on it does what it offers
// (style.css .corner-card: the pointer)
const cornerCard = new Notyf({
  duration: 0,
  position: {x: 'right', y: 'bottom'},
  types: [{ type: 'info', background: 'var(--songbookList-color)', icon: false }],
  dismissible: true
});

// The person's own settings that follow them to every device: kept on their user record, which only they can
// change (database/validate.js)
// Revisions of the user record saved here, so the changes feed doesn't say "User Updated" for them (db.js).
// .saving: saves under way, since the feed can hear of one before upsert returns.
const ownUserRevs = Object.assign(new Set(), { saving: 0 });
async function saveUserSettings(fields, tries = 0) {
  Object.assign(window.user, fields);
  ownUserRevs.saving++;
  try {
    // Not on this device yet (a first sign-in still downloading): wait for it, so a bare record isn't made
    // to fight the real one
    const here = await db.get(window.user._id).then(() => true, err => (err.status === 404 ? false : Promise.reject(err)));
    if (!here) {
      if (tries < 12) setTimeout(() => saveUserSettings(fields, tries + 1), 5000);
      return;
    }
    const saved = await db.upsert(window.user._id, doc => ({ ...doc, ...fields }));
    ownUserRevs.add(saved.rev);
  } catch (err) {
    reportDbError(err, 'save your settings');
  } finally {
    setTimeout(() => { ownUserRevs.saving--; }, 1000);
  }
}

// Settings' analytics switch. Turned off, the last thing sent says so; turned on, the first.
function setAnalytics(on) {
  if (!on) logData('analytics', false);
  saveUserSettings({ analytics: on });
  if (on) logData('analytics', true);
}

// Once for each person (on their user record, so not again on their other devices): what analytics sends, and
// where to turn it off. A click opens that switch; closing it is enough to have seen it.
function showAnalyticsNotice() {
  if (window.user.analytics === false || window.user.analyticsNoticed) return;
  let seen = false;
  const noticed = () => {
    if (seen) return;
    seen = true;
    saveUserSettings({ analyticsNoticed: Date.now() });
  };
  const card = cornerCard.open({
    type: 'info',
    className: 'corner-card',
    message: 'yCanta sends information to help us improve how it works. You can <u>toggle this in settings</u>.',
  });
  card.on('dismiss', noticed);
  card.on('click', () => {
    noticed();
    cornerCard.dismiss(card);
    openSetting('analytics');
  });
}

// Settings (on the home page, as the account menu's Settings button opens it), scrolled to one setting
// ---- The menu under your name: a list that jumps to the home page's cards (My Profile, Settings, Categories,
// Trash, Admin) and opens the one picked, so it's two taps away from anywhere. Help opens over the screen you're
// on. Esc or a click outside closes it; ↑ ↓ move through it.
function toggleAccountMenu(open, fromKeyboard = false) {
  const box = document.querySelector('.accountBtn');
  const show = open ?? box.classList.contains('closed');
  box.classList.toggle('closed', !show);
  document.getElementById('username_legend').setAttribute('aria-expanded', String(show));
  if (show && fromKeyboard) accountMenuItems()[0]?.focus({ preventScroll: true }); // a mouse or a tap leaves focus be
}
const accountMenuItems = () => [...document.querySelectorAll('#account_menu button')].filter(b => b.offsetParent);
// The home page's cards (My Profile, Categories, Song tools, Settings, Admin, Trash) open one at a time, from the menu
// under your name; a closed one isn't shown at all (style.css #settings), so opening one closes the others
// On a phone (the one-column layout, under 40rem wide like style.css's phone rules) Recently Updated Songs
// folds up while one is open, out of its way, and opens again when it closes (unless you had folded it
// yourself). Wider, the card sits beside it, so it stays open.
// Unsaved changes in the Categories editor are asked about first; false means they kept editing.
async function closeOtherHomeCards(id) {
  if (id !== 'categorySettings' && !await okToDropCategoryEdits()) return false;
  document.querySelectorAll('#settings > fieldset:not(.closed)').forEach(f => { if (f.id !== id) f.classList.add('closed'); });
  const recent = document.querySelector('.updatedSongs');
  if (recent && !recent.classList.contains('closed') && matchMedia('(max-width: 39.99rem)').matches) {
    recent.classList.add('closed');
    recent.dataset.foldedForCard = '1';
  }
  return true;
}
function reopenRecentSongs() {
  const recent = document.querySelector('.updatedSongs');
  if (recent?.dataset.foldedForCard && !document.querySelector('#settings > fieldset:not(.closed)')) {
    recent.classList.remove('closed');
    delete recent.dataset.foldedForCard;
  }
}
// a card's title closes it (its own onclick); then Recently Updated comes back. Folding or opening Recently
// Updated yourself ends the automatic part.
document.addEventListener('click', e => {
  if (e.target.closest('#settings > fieldset > legend')) setTimeout(reopenRecentSongs);
  else if (e.target.closest('.updatedSongs > legend')) delete document.querySelector('.updatedSongs').dataset.foldedForCard;
});
// Go home, open a card there (its header's click runs whatever it loads), and bring it into view
function openHomeCard(id) {
  const card = document.getElementById(id);
  if (!card) return;
  const atHome = () => location.hash === '#' || location.hash === '';
  const show = async () => {
    if (!atHome()) return; // they stayed, at "you'll lose your changes"
    if (!await closeOtherHomeCards(id)) return;
    if (card.classList.contains('closed')) card.querySelector(':scope > legend')?.click();
    setTimeout(() => card.scrollIntoView({ block: 'start', behavior: 'smooth' }), 350);
  };
  if (atHome()) show();
  else { location.hash = '#'; setTimeout(show, 300); }
}
document.addEventListener('DOMContentLoaded', () => {
  const box = document.querySelector('.accountBtn'), menu = document.getElementById('account_menu');
  if (!box || !menu) return;
  menu.addEventListener('click', e => {
    const item = e.target.closest('[data-open]');
    if (!item) return;
    toggleAccountMenu(false);
    const what = item.dataset.open;
    if (what === 'help') openHelp();
    else if (what === 'logout') okToDropCategoryEdits().then(ok => ok && dbLogout());
    else if (what === 'install') showInstallSteps();
    else openHomeCard(what); // Song tools (#90, editors) is a card too: Find versions, Find Spanish songs
  });
  document.getElementById('username_legend').addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleAccountMenu(undefined, true); }
  });
  box.addEventListener('keydown', e => {
    if (box.classList.contains('closed')) return;
    const items = accountMenuItems(), at = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); toggleAccountMenu(false); document.getElementById('username_legend').focus(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const down = e.key === 'ArrowDown';
      items[at < 0 ? (down ? 0 : items.length - 1) : (at + (down ? 1 : items.length - 1)) % items.length]?.focus();
    }
  });
  document.addEventListener('pointerdown', e => {
    if (!box.classList.contains('closed') && !box.contains(e.target)) toggleAccountMenu(false);
  }, true);
});

function openSetting(id) {
  if (location.hash !== '#' && location.hash !== '') location.hash = '#';
  setTimeout(() => {
    goToSettings();
    setTimeout(() => document.getElementById(id)?.closest('.content')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350);
  }, 100);
}

// What a presentation showed (#158). When it closes it sends its list here (presentation.js, endReport): it
// goes to the analytics sheet, and a card in the corner offers to show it until it's closed.
const presentationsEnded = new Set();
window.presentationEnded = function(json) {
  let report;
  try { report = JSON.parse(json); } catch (err) { return; }
  if (!report?.items?.length || presentationsEnded.has(report.id)) return;
  presentationsEnded.add(report.id);
  logData('presented', {
    book: report.book,
    minutes: Math.round((report.end - report.start) / 6000) / 10,
    // [title, CCLI # or translation, seconds on screen, slides shown, slides, counted]
    items: report.items.map(it => [it.title, it.ccli, it.seconds, it.shown, it.total, it.counted ? 1 : 0]),
    used: report.used || [], // features used: 'whole song', 'grid', 'mirror', 'shared', 'background', 'motion gentle'...
  }, report.start);
  const counted = report.items.filter(it => it.counted);
  const songs = counted.filter(it => it.kind === 'song').length, passages = counted.length - songs;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const what = [songs && plural(songs, 'song'), passages && plural(passages, 'Bible passage')].filter(Boolean).join(' and ');
  cornerCard.open({
    type: 'info',
    className: 'corner-card', // the whole card opens the list
    message: `${what ? `Counted ${what} for your CCLI report.` : 'Nothing was on screen long enough to count for your CCLI report.'} <u>See the list</u>`
  }).on('click', () => showPresentationReport(report));
};
// The list, as the presentation showed it: counted ones ticked, to copy for a CCLI report
function showPresentationReport(report) {
  const dialog = new TaskDialog('Presented');
  dialog.dialog.classList.add('report-dialog');
  const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const time = ms => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const day = new Date(report.start).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  const row = (it, i) => `<tr><td><input type="checkbox" data-i="${i}"${it.counted ? ' checked' : ''} aria-label="Count it"></td>
    <td>${it.kind === 'passage' ? icon('book') + ' ' : ''}${escapeHtml(it.title)}</td><td>${escapeHtml(it.ccli)}</td>
    <td>${clock(it.seconds)}</td><td>${it.shown} of ${it.total}</td></tr>`;
  const head = '<tr class="report-head"><td></td><td>Song or scripture</td><td>CCLI #</td><td>On screen</td><td>Slides</td></tr>';
  const rows = filter => report.items.map((it, i) => filter(it) ? row(it, i) : '').join('');
  const counted = rows(it => it.auto), brief = rows(it => !it.auto);
  dialog.render({
    html: `<p>${escapeHtml(report.book)}, ${escapeHtml(day)}, ${escapeHtml(time(report.start))} to ${escapeHtml(time(report.end))}</p>`
      + (counted ? `<table class="report-list">${head}${counted}</table>` : '')
      + (brief ? `<p>Shown briefly, not counted:</p><table class="report-list">${head}${brief}</table>` : ''),
    cancel: 'Close',
  });
  dialog.body.addEventListener('change', e => {
    const it = report.items[e.target.dataset.i];
    if (it) it.counted = e.target.checked;
  });
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'btn primary';
  copy.textContent = 'Copy list';
  copy.addEventListener('click', async () => {
    const lines = report.items.filter(it => it.counted)
      .map(it => it.title + (it.ccli ? (it.kind === 'song' ? ` (CCLI ${it.ccli})` : ` (${it.ccli})`) : ''));
    try {
      await navigator.clipboard.writeText([`${report.book}, ${day}, ${time(report.start)} to ${time(report.end)}`, ...lines].join('\n'));
      copy.textContent = 'Copied';
    } catch (err) {
      copy.textContent = "Couldn't copy";
    }
    setTimeout(() => { copy.textContent = 'Copy list'; }, 1500);
  });
  dialog.buttons.append(copy);
}

window.addEventListener("resize", function(){
  window.setTimeout(function(){
    document.activeElement.scrollIntoView({block: 'start'});
  },0);
});
let export_form = {};

let margins = [];
margins['narrow'] = [.5,.5,.5,.5,.5,0];
margins['wide'] = [1,2,1,2,1,1];
margins['normal'] = [1,1,1,1,1,1];
margins['phone'] = [.3,.3,.3,.3,.3,0]; // a 4" wide phone page (#146)

let text = [];
text['default'] = [
  {name: 'booktitle_size', value: '24'},{name: 'booktitle_space',    value:  '26'},
  {name: 'songtitle_size', value: '14'},{name: 'songtitle_space',    value:  '6' },
  {name: 'small_size',     value: '8' },{name: 'small_space',        value:  '8' },
  {name: 'songline_size',  value: '12'},{name: 'songline_space',     value:  '4' },{name: 'resize_percent', value:  '100'},
  {name: 'songchord_size', value: '12'},{name: 'songchord_space',    value:  '1' },
  {name: 'songchunk_b4',   value: '12'},{name: 'song_space_after',   value:  '12'},
  {name: 'copyright_size', value: '8' },{name: 'copyright_space_b4', value:  '3' }
];

text['small'] = [
  {name: 'booktitle_size', value: '18'},{name: 'booktitle_space',    value: '18'},
  {name: 'songtitle_size', value: '12'},{name: 'songtitle_space',    value: '4' },
  {name: 'small_size',     value: '6' },{name: 'small_space',        value: '6' },
  {name: 'songline_size',  value: '10'},{name: 'songline_space',     value: '2' },{name: 'resize_percent', value: '75'},
  {name: 'songchord_size', value: '8' },{name: 'songchord_space',    value: '1' },
  {name: 'songchunk_b4',   value: '10'},{name: 'song_space_after',   value: '10'},
  {name: 'copyright_size', value: '6' },{name: 'copyright_space_b4', value: '2' }
];

text['large'] = [
  {name: 'booktitle_size', value: '36'},{name: 'booktitle_space',    value: '30'},
  {name: 'songtitle_size', value: '18'},{name: 'songtitle_space',    value: '10'},
  {name: 'small_size',     value: '10'},{name: 'small_space',        value: '10'},
  {name: 'songline_size',  value: '14'},{name: 'songline_space',     value: '6' },{name: 'resize_percent', value: '100'},
  {name: 'songchord_size', value: '14'},{name: 'songchord_space',    value: '4' },
  {name: 'songchunk_b4',   value: '14'},{name: 'song_space_after',   value: '14'},
  {name: 'copyright_size', value: '10'},{name: 'copyright_space_b4', value: '4' }
];

let index = [];
index['default'] = [
  {name: 'index_title_size', value: '18'},{name: 'index_title_space', value: '6'},{name: 'index_title_font', value: 'Times-Roman'},
  {name: 'index_title_b4',   value: '20'},
  {name: 'index_cat_size',   value: '14'},{name: 'index_cat_space',   value: '6'},{name: 'index_cat_font',   value: 'Times-Roman'},
  {name: 'index_cat_b4',     value: '12'},
  {name: 'index_song_size',  value: '12'},{name: 'index_song_space',  value: '4'},{name: 'index_song_font',  value: 'Times-Roman'},
  {name: 'index_first_line_size',  value: '11'},{name: 'index_first_line_space',  value: '4'},{name: 'index_first_line_font',  value: 'Times-Italic'},
  {name: 'index_cat_exclude',   value: 'Needs,Duplicate'}
];
index['small'] = [
  {name: 'index_title_size', value: '14'},{name: 'index_title_space', value: '4'},{name: 'index_title_font', value: 'Times-Roman'},
  {name: 'index_title_b4',   value: '16'},
  {name: 'index_cat_size',   value: '12'},{name: 'index_cat_space',   value: '4'},{name: 'index_cat_font',   value: 'Times-Roman'},
  {name: 'index_cat_b4',     value: '10'},
  {name: 'index_song_size',  value: '10'},{name: 'index_song_space',  value: '2'},{name: 'index_song_font',  value: 'Times-Roman'},
  {name: 'index_first_line_size',  value: '9'},{name: 'index_first_line_space',  value: '2'},{name: 'index_first_line_font',  value: 'Times-Italic'},
  {name: 'index_cat_exclude',   value: 'Needs,Duplicate'}
];
index['large'] = [
  {name: 'index_title_size', value: '26'},{name: 'index_title_space', value: '10'},{name: 'index_title_font', value: 'Times-Roman'},
  {name: 'index_title_b4',   value: '24'},
  {name: 'index_cat_size',   value: '18'},{name: 'index_cat_space',   value: '10'},{name: 'index_cat_font',   value: 'Times-Roman'},
  {name: 'index_cat_b4',     value: '16'},
  {name: 'index_song_size',  value: '16'},{name: 'index_song_space',  value: '8'},{name: 'index_song_font',  value: 'Times-Roman'},
  {name: 'index_first_line_size',  value: '14'},{name: 'index_first_line_space',  value: '6'},{name: 'index_first_line_font',  value: 'Times-Italic'},
  {name: 'index_cat_exclude',   value: 'Needs,Duplicate'}
];

let def_configs = [];
def_configs['1-column'] = [
  {name: 'font_face',           value: 'Times-Roman'}, // Text Options
  {name: 'display_chords',      value: 'no'},
  {name: 'display_music',       value: 'no'},  // sheet music (#175): Hide, so a book prints as it always did
  {name: 'start_song_on_new_page', value: 'no'},
  {name: 'hide_booktitle',      value: 'yes'},
  {name: 'songtitle_format',    value: '${num} '},
  {name: 'scripture_location',  value: 'under-title'},
  {name: 'text',                value: 'default' },
  {name: 'columns',             value: '1'},           // Page Options
  {name: 'page_layout',         value: 'single-sided'},
  {name: 'paper_orientation',   value: 'portrait'},
  {name: 'paper_size',          value: 'LETTER'},
  {name: 'margin',              value: 'normal'},
  {name: 'paper_margin_gutter', value: '1'},
  {name: 'display_index',       value: 'no-index'},    // Index Options
  {name: 'include_first_line',  value: false},
  {name: 'display_cat_index',   value: 'no-index'},
  {name: 'display_scrip_index', value: 'no-index'},
  {name: 'index',               value: 'default'}
];
def_configs['2-column'] = [
  {name: 'font_face',           value: 'Times-Roman'}, // Text Options
  {name: 'display_chords',      value: 'no'},
  {name: 'display_music',       value: 'no'},  // sheet music (#175): Hide, so a book prints as it always did
  {name: 'start_song_on_new_page', value: 'no'},
  {name: 'hide_booktitle',      value: 'yes'},
  {name: 'songtitle_format',    value: '${num} '},
  {name: 'scripture_location',  value: 'under-title'},
  {name: 'text',                value: 'default' },
  {name: 'columns',             value: '2'},           // Page Options
  {name: 'page_layout',         value: 'single-sided'},
  {name: 'paper_orientation',   value: 'portrait'},
  {name: 'paper_size',          value: 'LETTER'},
  {name: 'margin',              value: 'narrow'},
  {name: 'display_index',       value: 'no-index'},    // Index Options
  {name: 'include_first_line',  value: false},
  {name: 'display_cat_index',   value: 'no-index'},
  {name: 'display_scrip_index', value: 'no-index'},
  {name: 'index',               value: 'default'}
];
def_configs['3-column'] = [
  {name: 'font_face',           value: 'Times-Roman'}, // Text Options
  {name: 'display_chords',      value: 'no'},
  {name: 'display_music',       value: 'no'},  // sheet music (#175): Hide, so a book prints as it always did
  {name: 'start_song_on_new_page', value: 'no'},
  {name: 'hide_booktitle',      value: 'yes'},
  {name: 'songtitle_format',    value: '${num} '},
  {name: 'scripture_location',  value: 'under-title'},
  {name: 'text',                value: 'default' },
  {name: 'columns',             value: '3'},           // Page Options
  {name: 'page_layout',         value: 'single-sided'},
  {name: 'paper_orientation',   value: 'landscape'},
  {name: 'paper_size',          value: 'LETTER'},
  {name: 'margin',              value: 'narrow'},
  {name: 'display_index',       value: 'no-index'},    // Index Options
  {name: 'include_first_line',  value: false},
  {name: 'display_cat_index',   value: 'no-index'},
  {name: 'display_scrip_index', value: 'no-index'},
  {name: 'index',               value: 'default'}
];
// To read on a phone or send in a chat: 4" wide, a page per song, each as long as its song (#146, #39)
def_configs['Phone'] = [
  {name: 'font_face',           value: 'Times-Roman'}, // Text Options
  {name: 'display_chords',      value: 'no'},
  {name: 'display_music',       value: 'no'},  // sheet music (#175): Hide, so a book prints as it always did
  {name: 'start_song_on_new_page', value: 'page'},
  {name: 'hide_booktitle',      value: 'yes'},
  {name: 'songtitle_format',    value: '${num} '},
  {name: 'scripture_location',  value: 'under-title'},
  {name: 'text',                value: 'default' },
  {name: 'columns',             value: '1'},           // Page Options
  {name: 'page_layout',         value: 'single-sided'},
  {name: 'paper_orientation',   value: 'portrait'},
  {name: 'paper_size',          value: 'PHONE'},
  {name: 'margin',              value: 'phone'},
  {name: 'display_index',       value: 'no-index'},    // Index Options
  {name: 'include_first_line',  value: false},
  {name: 'display_cat_index',   value: 'no-index'},
  {name: 'display_scrip_index', value: 'no-index'},
  {name: 'index',               value: 'default'}
];

// "Start each song" was an on/off switch: saved setups have true (a new column) or false (#145)
function exportSettingValue(element, value) {
  if (element.id === 'start_song_on_new_page' && typeof value === 'boolean') return value ? 'on' : 'no';
  // The index's old default "Needs,Duplicate" meant the songs still being worked on, but a category has to
  // match a name exactly, so it only ever left out Duplicate. It reads as this church's "Work to do" group
  // (loadExcludeChips finds it), in a saved Format too.
  if (element.id === 'index_cat_exclude' && window.exportWorkGroup?.length
    && String(value).split(',').map(c => c.trim()).join(',') === 'Needs,Duplicate') return window.exportWorkGroup.join(',');
  return value;
}

export_form.margins = margins;
export_form.text = text;
export_form.def_configs = def_configs;
export_form.index = index;
window.export = export_form;

function set_value_by_id(list) {
  for(const item of list) {
    let element = document.getElementById(item.name);
    if (!element) continue; // a setting this version of the app doesn't have (pasted, or from an older config)
    if(element.type == 'checkbox'){
      element.checked = item.value;
    }
    else{
      element.value = exportSettingValue(element, item.value);
    }
    if(['margin','text','index'].includes(item.name)){
      document.getElementById(item.name).dispatchEvent(new Event('change', { bubbles: true })); //trigger specifics
    }
  }
}
// A new version (UX audit #23): sw.js takes over as soon as it installs, but this page still runs the old code
// until it reloads. Say so once, and let a click reload. Not during a presentation (it would show on the
// projector): it waits until the presentation closes.
function offerUpdateReload() {
  if (offerUpdateReload.shown) return;
  if (document.body.classList.contains('present')) {
    window.addEventListener('hashchange', offerUpdateReload, { once: true });
    return;
  }
  offerUpdateReload.shown = true;
  const toast = notyf.open({
    type: 'info',
    duration: 0, // stays until it's clicked or closed
    dismissible: true,
    background: 'var(--songbookList-color)',
    className: 'clickable-note',
    message: 'A new version of yCanta is ready. <u>Reload</u>',
  });
  toast.on('click', () => {
    if (window.songEditing || window.songbookEditing) {
      notyf.info('Save or cancel your changes first, then reload.', 'var(--songbookList-color)');
      return;
    }
    location.reload();
  });
}
if ('serviceWorker' in navigator) {
  // only an update: the first visit has no worker yet, and getting one isn't news
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', offerUpdateReload);
  navigator.serviceWorker.register('sw.js', {
    scope: './'
  })
  .then((serviceWorker) => {
    console.log('service worker registration successful');
  })
  .catch((err) => {
    console.error('service worker registration failed');
    console.error(err);
  });
} else {
  console.log('service worker unavailable');
}

function scaleRemove(el, time=250) {
  el.style = "transform: scale(1.2,0); background-color: var(--danger-color);";
  setTimeout(function(){ el.remove(); }, time);
}

// A chord line in the editor: every word on it looks like a chord (C, Am7, F#m, Gsus4, D/F#, |), or it's a
// long line that is mostly spaces. A short line of words ("Amen", "Oh", "Lord") stays words.
const CHORD_WORD = /^\(?[A-G](#|b)?(m|maj|min|dim|aug|sus|add|M)?\d*((sus|add|maj|b|#)\d+)*(\/[A-G](#|b)?)?\)?$|^(\||-|\/|N\.?C\.?|x\d+)$/;
function isChord(line) {
  var fraction = 0.45;
  var count = line.count(' ');

  if((line.length == 0) || !(line.match(/[a-z]/i))) {
    return false;
  }
  else if (line.trim().split(/\s+/).every(word => CHORD_WORD.test(word))) { // C  G  Am
    return true;
  }
  else if (line.length > 4 && count/line.length > fraction) { // spread out over the words below
    return true;
  }
  else { // you're not a chord
    return false;
  }
}
function is_chord_line(line) {
  if(line.search('<c>') != -1) {
    return true;
  }
  else {
    return false;
  }
}
function expand_chord(line){
  var CHORD_SPACE_RATIO = 0.45;
  var tmp = document.createElement('line');
  tmp.innerHTML = line;
  
  var old_line = Array.from(tmp.childNodes);
  line = '';
  var chord_line = '';
  old_line.forEach(function(item){
    if(item.nodeName === 'C'){
      chord_line += item.innerText;
    }
    else if(item.nodeName == '#text'){
      line += item.wholeText;
      if(line.length > chord_line.length) {
        chord_line += ' '.repeat(line.length - chord_line.length);
      }
    }
  });
  
  // Add space to the end of the chord line to make the chord recognized as a chord when reimporting.
  var w = chord_line.count(' ');
  var char = chord_line.length - w;

  var w_ad = parseInt(((CHORD_SPACE_RATIO * char)/(1-CHORD_SPACE_RATIO) - w) + 1);
  if (w_ad > 0) {
    chord_line += ' '.repeat(w_ad);
  }

  var expanded_line = chord_line + '\n' + line.trimEnd();
  return expanded_line;
}
function combine(chord, text) {
  //convert chord to dictionary with [start, chord]
  var chords = {};
  var re = /[\S]+/g;
  var last = 0;
  while ((match = re.exec(chord)) != null) {
    chords[match.index] = chord.substring(match.index,(match.index + match[0].length));
    last = match.index;
  }

  // A chord at the end of the line sits on spaces the display trims off the
  // words: grow the words back out to the last chord's spot, so the space
  // between the word and the chord isn't eaten at every save.
  if (text.length < last) {
    text += ' '.repeat(last - text.length);
  }

  //combine
  var line = text;
  var chord_keys = Object.keys(chords);
  chord_keys.sort((a, b) => b - a);
  for (let key in chord_keys) {
    line = line.substring(0,chord_keys[key])+'<c>'+chords[chord_keys[key]] + '</c>' + line.substring(chord_keys[key],line.length);
  }
  return line;
}
function parseHash(part) {
  // The first id in the hash that starts with part ('s-' or 'sb-'), or undefined if there is none
  if (part == 's-' || part == 'sb-') {
    return location.hash.match(new RegExp(`(?:^#|&)(${part}.*?)(\\?|&|$)`))?.[1];
  }
}
function sortFavSongbooks(a,b){
  //console.log(a);
  if(a._values['songbook-id'] == 'sb-allSongs'){
    return 2;
  }
  else if(b._values['songbook-id'] == 'sb-allSongs'){
    return -2;
  }
  else if(a._values['songbook-id'] == 'sb-favoriteSongs'){
    return 1;
  }
  else if(b._values['songbook-id'] == 'sb-favoriteSongs'){
    return -1;
  }
  else if(a._values['songbook-id'] == 'sb-bible'){ // the Bible comes next, before the church's own books (#160)
    return 1;
  }
  else if(b._values['songbook-id'] == 'sb-bible'){
    return -1;
  }
  else if(a._values['user-fav'] == b._values['user-fav']){
    if(a._values['songbook-title'] > b._values['songbook-title']) {
      return -1;
    }
    if(a._values['songbook-title'] < b._values['songbook-title']) {
      return 1;
    }
    return 0
  }
  else if(a._values['user-fav'] > b._values['user-fav']) {
    return 1;
  }
  else {
    return -1;
  }
}

function updateAllLinks(whatChanged = 'all') {
  const songbook_id = window.songbook._id || 'sb-allSongs';
  const song_id = window.song._id;
  const formattedSbId = formatSbID(songbook_id);

  // Helper function to update multiple elements
  function updateElements(selector, href) {
    document.querySelectorAll(selector).forEach(el => el.setAttribute('href', href)); // attribute, like jQuery .attr: buttons need it for CSS too
  }

  // Highlighting. A list's rows that its search or filter hides are taken out of the page (List.js), so the
  // ones to light are also found through the lists, and the ones lit last time are remembered; else one hidden
  // while another song was picked comes back still highlighted (#154). This used to check every hidden row
  // against each selector, several times per page move (#170).
  const listsOf = { song: [window.songbook_list, window.songbook_edit_togglesongs_list], songbook: [window.songbooks_list] };
  function highlight(kind, id, onlyIf = () => true) {
    const className = kind + '-highlight';
    const lit = new Set();
    if (id !== undefined) {
      document.querySelectorAll(`[data-${kind}-id='${id}']`).forEach(el => lit.add(el));
      listsOf[kind].forEach(list => list?.get(kind + '-id', id).forEach(item => item.elm && lit.add(item.elm)));
      lit.forEach(el => { if (!onlyIf(el)) lit.delete(el); });
    }
    const before = [...(litBefore[kind] || []), ...document.querySelectorAll('.' + className)];
    before.forEach(el => { if (!lit.has(el)) el.classList.remove(className); });
    lit.forEach(el => el.classList.add(className));
    litBefore[kind] = lit;
  }

  // Update all links
  updateElements('[data-song-edit]', `#${formattedSbId}&${song_id}?edit`);
  updateElements('[data-song-edit="new"]', `#${formattedSbId}&s-new-song?edit`);
  updateElements('[data-song]', `#${formattedSbId}&${song_id}`);
  updateElements('[data-song-export]', `#${formattedSbId}&${song_id}?export`);
  updateElements('[data-songbook-edit]', `#${songbook_id}?edit`);
  updateElements('[data-songbook-edit="new"]', '#sb-new-songbook?edit');
  updateElements('[data-songbook-present]', `#${songbook_id}?present`);
  updateElements('[data-songbook]', `#${songbook_id}`);
  updateElements('[data-songbook-export]', `#${songbook_id}?export`);
  updateElements('[data-home]', '#');
  // While a song is being edited its title is a text field, not a link
  if (window.songEditing) {
    document.querySelector('#song .title_link')?.removeAttribute('href');
  }

  // Update highlights: the open song, or the open reading instead (#157), and the open songbook
  if (location.hash.includes('&r-')) {
    const isOpen = openReadingMatch((window.songbook_list?.items || []).map(item => item.values().link));
    highlight('song', 'reading', el => isOpen(el.querySelector('a')?.getAttribute('href')));
  } else {
    highlight('song', song_id);
  }
  highlight('songbook', songbook_id);
}
const litBefore = {}; // updateAllLinks: the rows it highlighted last time, by kind ('song', 'songbook')

function formatSbID(songbook_id) {
  return songbook_id + (window.songbookEditing ? '?edit' : '');
}

document.addEventListener('DOMContentLoaded', function() {
  // float menu activation
  document.body.addEventListener('click', function(e) {
    const toggle = e.target.closest('.float-menu-toggle');
    if (toggle) {
      toggle.querySelector('.float-menu-icon')?.classList.toggle('icon-rotate');
      Array.from(toggle.parentElement.children)
        .filter(el => el !== toggle)
        .forEach(el => el.classList.toggle('uncollapsed'));
    }
  });

  // The Present button: delegated, because #present is re-created each time a songbook renders. It always
  // presents in the page (#53): a second screen gets a mirrored window from the presentation's help, and
  // "Download" there makes a file that opens anywhere.
  document.getElementById('songList').addEventListener('click', function(e) {
    if (e.target.closest('#present')) window.location = '#' + window.songbook._id + '?present';
  });
});

//initial logging of alerts... probably better not to have it be the console ultimately?
if (typeof console  != "undefined") 
    if (typeof console.log != 'undefined')
        console.olog = console.log;
    else
        console.olog = function() {};

function toggleFullscreen(el) {
  const fullscreen = el.closest(".column");
  const isFull = fullscreen.classList.contains('fullscreen');

  document.querySelectorAll('.fullscreen').forEach(el => el.classList.remove('fullscreen'));
  if (!isFull) {
    fullscreen.classList.add('fullscreen');
    document.querySelector('main').classList.add('fullscreen');
  }
}
// ---- Search: one rule for every list's search box and the open song's marks (#160) ----
// No quotes: what's typed is found as one phrase ("amazing grace"). With quotes: each quoted phrase and each
// other word must be found, in any order ("amazing grace" chains). There is no OR. Capital letters and accents
// don't matter. help.js ("Finding a song") tells people this. The rule used to live inside list.min.js, where
// it couldn't be read or shared. Here the open song's marks use it too, and a songbook's section headers can
// stay above the songs that match under them. List.js still draws the list: it hands its search to ours.

// The pieces of what was typed, as typed. Nothing typed: none.
function searchPieces(text) {
  text = String(text ?? '');
  if (!text) return [];
  let rest = text.includes('"') ? text : `"${text}"`; // no quotes: all of it is one phrase, spaces and all
  const pieces = [];
  let quoted;
  while ((quoted = rest.match(/"([^"]+)"/))) {
    pieces.push(quoted[1]);
    rest = rest.slice(0, quoted.index) + rest.slice(quoted.index + quoted[0].length);
  }
  rest = rest.trim();
  return rest ? pieces.concat(rest.split(/\s+/)) : pieces;
}

// Text ready for searching: accents off (stripAccents) and in small letters. A list's rows keep their search
// text this way from when they're made (song-search, songbook-title, a category's search), so a search only
// compares, and even the first one after a list loads does no other work (tests/search-speed.mjs). The Bible's
// verses (#160) are to be kept the same way.
function foldForSearch(text) {
  return stripAccents(String(text ?? '')).toLowerCase();
}

// The pieces ready to compare, folded the same way
function searchTerms(text) {
  return searchPieces(foldForSearch(text));
}

// Is every piece somewhere in a (folded) text? Plain loops: this runs once per row on every key.
function searchFinds(terms, text) {
  if (!terms.length) return false;
  for (let i = 0; i < terms.length; i++) if (!text.includes(terms[i])) return false;
  return true;
}

// Is every piece in one of a list row's search columns (each folded when the row was made)?
function rowFinds(terms, values, columns) {
  if (!terms.length) return false;
  for (let t = 0; t < terms.length; t++) {
    let hit = false;
    for (let c = 0; c < columns.length; c++) {
      const text = values[columns[c]];
      if (text != null && String(text).includes(terms[t])) { hit = true; break; }
    }
    if (!hit) return false;
  }
  return true;
}

// Headers (a songbook's sections) stay above what matches under them: a header shows when any row under it
// shows (`shows`), or when its own name was found and no filter is on (`own`). Sets each header's found and
// filtered the same way, so List.js shows it or not whether a search, a filter or both are on, and gives
// back header -> shown, for a filter to use.
function settleHeaders(list, shows, own) {
  const kept = new Map();
  let header = null, any = false;
  const close = () => {
    if (!header) return;
    const show = any || own(header);
    header.found = header.filtered = show;
    kept.set(header, show);
  };
  for (const item of list.items) {
    if (list.searchHeader(item)) { close(); header = item; any = false; }
    else if (header && !any && shows(item)) any = true;
  }
  close();
  return kept;
}

// Search a list with our rule. Its searchColumns must hold text made with foldForSearch. A list can say which
// rows are headers (searchHeader) and which rows always stay ("New Section" and "New Reading" in "Add songs":
// searchKeep).
function runListSearch(list, text) {
  // An emptied box ends the search without asking us (List.js shows every row the filter keeps), so the headers
  // are settled for that first: one shows if the filter keeps a song under it.
  if (list.searchHeader && list.filtered && !foldForSearch(text)) {
    settleHeaders(list, item => item.filtered, () => false);
  }
  return list.search(text, (folded, columns) => {
    const terms = searchTerms(folded);
    const ownFound = new Set();
    const { items, searchKeep: keep, searchHeader: isHeader } = list;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      item.found = (keep && keep(item)) || rowFinds(terms, item.values(), columns);
      if (item.found && isHeader && isHeader(item)) ownFound.add(item);
    }
    if (list.searchHeader) {
      settleHeaders(list, item => item.found && (!list.filtered || item.filtered), header => !list.filtered && ownFound.has(header));
      list.headerOwnFound = ownFound; // for the filter: turning it off can show a header found by its own name
    }
  });
}

// Make a List.js list whose search box uses our rule. List.js binds its own search to the box when the list is
// made; naming a class no box has keeps it from binding, and the box is bound here instead. The search runs as
// the words change (keyup and input, so pasting and phone keyboards count), and again whenever other code sends
// the box a keyup to search the list's new rows. A key that changes nothing (an arrow, Shift) doesn't search.
function newSearchList(container, options, values) {
  const list = new List(container, { ...options, searchClass: 'search-is-bound-by-lib' }, values);
  list.listContainer.querySelectorAll('input.search').forEach(box => {
    let last = null;
    const run = () => {
      last = box.value;
      if (list.searchOwn) return list.searchOwn(box.value); // a list that searches its own way: the Bible (#160)
      if (box.value === '' && !list.searched) return; // nothing to undo
      runListSearch(list, box.value);
    };
    box.addEventListener('input', () => { if (box.value !== last) run(); });
    box.addEventListener('keyup', e => { if (!e.isTrusted || box.value !== last) run(); });
  });
  return list;
}

function highlightText(){
  // the search's own pieces, as typed (mark.js finds them without minding capitals or accents), with any
  // "t:", "a:" and the like taken off the front. Only those: "romans 8:28" keeps its whole reference.
  const text = searchPieces(document.querySelector('#songList .search').value)
    .map(word => word.replace(/^(t|a|s|i|k|c|cp|yt|cclis|chords|addedby|editedby):/i, ''));
  if(!document.getElementById('song').classList.contains('edit')){
    instance.unmark().mark(text, {
      "exclude": [
          "c", ".music-view", ".music-view *" // not inside drawn sheet music (#175): a mark would break the picture
      ],
      "ignorePunctuation": ":;.,-–—‒_(){}[]!'\"+=".split(""),
      "acrossElements": true,
      "separateWordSearch": false
    });
    markSongFilter();
  }
}
// The songbook's filter marks what it picked on the open song, as the search marks its words (#155): the
// key, the categories, and the scripture or CCLI line for "Has". Only those fields, so a key "G" doesn't
// mark every G in the words. The search's unmark() clears these too: it removes the <mark data-markjs>s
// that mark.js makes.
function markSongFilter() {
  const f = songFilters.book;
  const song = document.querySelector('#song song');
  if (!f || !song) return;
  const mark = el => { if (!el.querySelector('mark')) el.innerHTML = `<mark data-markjs="true">${el.innerHTML}</mark>`; };
  const picked = (sel, set) => song.querySelectorAll(sel).forEach(el => set.has(el.textContent.trim()) && mark(el));
  picked('key, #keyToggle .key-name', f.key);
  picked('cat', f.cat);
  if (f.has.has('scripture')) song.querySelectorAll('scrip_ref').forEach(el => el.textContent.trim() && mark(el));
  if (f.has.has('ccli')) song.querySelectorAll('cclis').forEach(el => el.textContent.trim() && mark(el));
}
// The keyboard in the searchable lists (#66): ↓ from the search box goes to the first result, ↑ and ↓ move
// through the results (Home and End to the ends), and ↑ from the first result or Esc goes back to the
// search box. Enter does what a click does: a link does that by itself; a category's checkbox is ticked.
// A songbook's section headings are skipped (nothing to open), but "New Section" in "Add songs" is not.
const KEYBOARD_LISTS = '#songbooks_container, #songbook_content, #songbook_edit_togglesongs, #categories';
document.addEventListener('keydown', e => {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Escape', 'Enter'].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
  const box = e.target.closest?.(KEYBOARD_LISTS);
  if (!box || e.target.isContentEditable) return;
  const search = box.querySelector('.search');
  const stops = [...box.querySelectorAll('.list > li')]
    .filter(li => li.offsetParent !== null && !(box.id === 'songbook_content' && li.dataset.songId === 'section')) // a reading opens its verses
    .map(li => li.querySelector('a, input'))
    .filter(Boolean);
  const onSearch = e.target === search;
  const at = stops.indexOf(e.target);
  if (!onSearch && at < 0) return;
  if (e.key === 'Enter') {
    if (e.target.type === 'checkbox') {
      e.preventDefault();
      e.target.click();
    }
    return; // a link opens by itself
  }
  let next = null;
  if (e.key === 'ArrowDown') next = onSearch ? stops[0] : stops[at + 1];
  else if (onSearch) return; // ↑, Home, End and Esc keep their usual job in the search box
  else if (e.key === 'ArrowUp') next = at > 0 ? stops[at - 1] : search;
  else if (e.key === 'Home') next = stops[0];
  else if (e.key === 'End') next = stops.at(-1);
  else if (e.key === 'Escape') next = search;
  if (!next || next.disabled) return;
  e.preventDefault(); // and the page doesn't scroll
  next.focus();
  next.scrollIntoView?.({ block: 'nearest' });
});

function bindSearchToList(list, id) {
  const updateCountDisplay = (list, targetId) => {
    const countElement = document.querySelector(`${targetId} .search + span`);
    if (!countElement) return;

    if (list === window.songbook_list) {
      const songs = list.visibleItems.filter(item => !isBookExtra(item.values()['song-id'])); // not its sections and readings
      const songPlacement = songs.findIndex(
        el => el._values['song-id'] === window.song?._id // no song open after a cancelled edit
      ) + 1;
      const visibleCount = songs.length;
      countElement.dataset.numberVisible = `${songPlacement ? `${songPlacement}/` : ''}${visibleCount}`;
    } else {
      countElement.dataset.numberVisible = songCount(list);
    }
  };
  // "New Section" and "New Reading" in "Add songs" aren't songs
  const songCount = list => list.visibleItems.filter(item => !isBookExtra(item.values()['song-id'])).length;

  const handleSearchComplete = () => {
    updateCountDisplay(list, id);
    highlightText();
  };

  // Initial count setup
  if (list === window.songbook_list) {
    const initialPlacement = list.visibleItems.findIndex(
      el => el._values['song-id'] === window.song?._id
    ) + 1;
    const totalCount = document.querySelectorAll(`${id} .list li`).length;
    const countElement = document.querySelector(`${id} .search + span`);
    if (countElement) {
      countElement.dataset.numberVisible = `${initialPlacement ? `${initialPlacement}/` : ''}${totalCount}`;
    }
  } else {
    const countElement = document.querySelector(`${id} .search + span`);
    if (countElement) {
      countElement.dataset.numberVisible = songCount(list);
    }
  }

  // Bind search complete event (and filter, for the Category menu in "Add songs")
  list.on('searchComplete', handleSearchComplete);
  list.on('filterComplete', handleSearchComplete);
}

function bindToSongEdit() {
  const song = document.getElementById('song');
  if (!song) return;

  // Handle category checkbox changes
  song.querySelector('#categories')?.addEventListener('change', e => {
    if (e.target.type === 'checkbox') {
      const cats = document.querySelector('categories');
      if (!cats) return;
      
      const currentCats = cats.textContent.trim().split(/\s*,\s*/).filter(Boolean);
      const catName = e.target.nextElementSibling?.textContent.trim();
      
      if (catName) {
        const updatedCats = e.target.checked
          ? [...currentCats, catName].sort()
          : currentCats.filter(c => c !== catName);
        cats.textContent = updatedCats.join(', ');
      }
    }
  });

  // A part's type menu: the type goes on its part (the chunk in the same .wrap), which saveSong reads. It
  // used to go on the menu's next sibling, which has been the drag grip since v11, so a changed type was
  // lost on save and the grip showed the label ("Chorus:").
  song.addEventListener('change', e => {
    if (e.target.matches('.wrap > select[name="types"]')) {
      e.target.closest('.wrap').querySelector('chunk')?.setAttribute('type', e.target.value);
    }
  });
}

function checkLogin() {
  const dbSelect = document.getElementById('db_select');
  const pinInput = document.getElementById('pin');
  const pwdInput = document.getElementById('pwd');
  const usernameInput = document.getElementById('username');

  const dbName = dbSelect.options[dbSelect.selectedIndex].value;
  const pin = pinInput.value.trim();
  const pwd = pwdInput.value.trim();
  const username = usernameInput.value.trim();

  let isValid = true;

  if (dbName.endsWith('(local)') && (pin === '' || username === '')) {
    isValid = false;
    showError('Type your username and PIN.');
  } else if (dbName.endsWith('(remote)') && (pwd === '' || username === '')) {
    isValid = false;
    showError('Type your username and password.');
  }

  return isValid;
}

function checkCreateNew() {
  const dbNameInput = document.getElementById('newDbName');
  const pinInput = document.getElementById('pin');
  const pin2Input = document.getElementById('pin2');
  const usernameInput = document.getElementById('username');

  // Get and validate inputs
  const dbName = dbNameInput.value.trim();
  const pin = pinInput.value.trim();
  const pin2 = pin2Input.value.trim();
  const username = usernameInput.value.trim();

  // Check for invalid database name
  if (!dbName) {
    showError('Give your songs a name.');
    return false;
  }
  if (dbName.includes('(local)')) {
    showError(`The name can't have "(local)" in it.`);
    return false;
  }

  // Validate required fields
  if (!username || !pin) {
    showError('Type a username and a PIN.');
    return false;
  }

  // Check pin confirmation
  if (pin !== pin2) {
    showError(`The two PINs don't match.`);
    return false;
  }

  // Check if database already exists
  const databases = JSON.parse(localStorage.getItem('databases') || '{}');
  const fullDbName = `${dbName}(local)`;
  
  if (databases[fullDbName]) {
    showError('You already have songs by that name on this device. Pick another name.');
    return false;
  }

  // If all validations pass, proceed with login
  dbLogin('create_local');
  return true;
}

function parseUrl(url, username=false, pwd=false){
  //browser parts of an a element ['href','protocol','host','hostname','port','pathname','search','hash']
  let a = document.createElement('a');
  a.href = url;

  if(username){ //we want to add username/pwd
    if(a['host']!=''){
      url = `${a['protocol']}//${encodeURIComponent(username)}:${encodeURIComponent(pwd)}@${a['host']}${a['pathname']}`;
    } else { //no protocol included
      url = `http://${encodeURIComponent(username)}:${encodeURIComponent(pwd)}@${url}`;
    }
  }
  else {  //we want to strip out the username/pwd
    if(a['host']!=''){
      url = `${a['protocol']}//${a['host']}${a['pathname']}`;
    } else { //no protocol included
      url = `http://${url}`;
    }
  }
  return url;
}

function addDBtoLocalStorage(dbName, type, remote_url=false){
  //UPDATE LOCAL STORAGE DATABASES
  let new_db = {};
  new_db.name = dbName;
  new_db.type = type;
  if(remote_url){
    new_db.url = parseUrl(remote_url);
  }
  let databases = JSON.parse(localStorage.getItem('databases'));
  if(!databases){databases = {};}
  databases[dbName] = new_db;
  localStorage.setItem('databases',JSON.stringify(databases));
}
function removeDbfromLocalStorage(dbName){
  let databases = JSON.parse(localStorage.getItem('databases'));
  delete databases[dbName];
  localStorage.setItem('databases',JSON.stringify(databases)); 
}

async function updateUser() {
  // the name from the record's id when the record has none (an old or odd record, or a moment during a
  // second sign-in on the same page, which the app test hit)
  const name = String(window.user?.name ?? window.user?._id?.slice(2) ?? '').trim();
  if (!name) return;
  const usernameContainer = document.getElementById('username_d');
  const userContent = document.getElementById('user_content');

  // Update username display
  let html = '';
  for (const word of name.split(/\W+/).filter(Boolean)) {
    html += `${word[0]}<span class="closing">${word.substring(1)} </span>`;
  }
  usernameContainer.innerHTML = html;
  showSongShowSetting(); // Settings: how songs show (#175)

  // Build user profile content
  // the pencil beside the name changes it (the name others see)
  let profileHtml = `<h3>${escapeHtml(name)}<button type="button" class="inline-icon" onclick="editProfileName()"
    aria-label="Change your name" title="Change your name">${icon('edit')}</button></h3>`;

  // Favorite Songbooks
  const favSongbooks = (Array.isArray(window.user.fav_sbs) ? window.user.fav_sbs : []).filter(sb => typeof sb === 'string' && sb.length !== 0);
  profileHtml += '<h4>Favorite Songbooks</h4><ul>';
  
  if (favSongbooks.length) {
    try {
      const result = await db.allDocs({
        include_docs: true,
        keys: favSongbooks
      });
      
      profileHtml += result.rows
        .sort((a, b) => String(a.doc?.title ?? '').localeCompare(String(b.doc?.title ?? '')))
        .filter(sb => sb.doc)
        .map(sb => `<li><a class="link" href="#${escapeHtml(sb.doc._id)}">${escapeHtml(sb.doc.title)}</a></li>`)
        .join('');
    } catch (err) {
      console.error('Error loading favorite songbooks:', err);
    }
  } else {
    profileHtml += '<li>None yet!</li>';
  }
  profileHtml += '</ul>';

  // Favorite Songs
  const favSongs = (Array.isArray(window.user.fav_songs) ? window.user.fav_songs : []).filter(song => typeof song === 'string' && song.length !== 0);
  profileHtml += '<h4>Favorite Songs</h4><ul>';
  
  if (favSongs.length) {
    try {
      const result = await db.allDocs({
        include_docs: true,
        keys: favSongs
      });
      
      // A deleted favorite shows its old title when that can be found (#69)
      const favorites = await Promise.all(result.rows.map(async row => ({
        id: row.key,
        title: row.doc ? row.doc.title : (row.value?.deleted && await deletedTitle(row.key, row.value.rev)),
        deleted: !row.doc
      })));
      profileHtml += favorites
        .sort((a, b) => String(a.title ?? '').localeCompare(String(b.title ?? '')))
        .map(fav => {
          const label = fav.deleted ? `<s>${fav.title || 'deleted song'}</s> (deleted)` : fav.title;
          return `<li><a class="link" href="#sb-favoriteSongs&${fav.id}">${label}</a></li>`;
        }).join('');
    } catch (err) {
      console.error('Error loading favorite songs:', err);
    }
  } else {
    profileHtml += '<li>None yet!</li>';
  }
  profileHtml += '</ul>';

  // Permissions
  const access = window.church || {};
  const permissions = [
    access.serverAdmin ? 'Server admin' : access.admin ? 'Church admin' : access.editor ? 'Editor' : 'User',
    access.editor ? 'can change any song or songbook' : 'can change the songs and songbooks you add',
  ].join(': ');
  
  profileHtml += `<h4>Permissions</h4><ul class="fit-text">${permissions}</ul>`;
  if (remoteDb) profileHtml += '<h4>Recovery email</h4><div id="recovery_email"><p class="hint">Loading…</p></div>';

  // the password last, under its own heading (the name's pencil is beside the name, the email's beside it)
  profileHtml += `<h4>Password</h4>
    <button onclick="change${document.documentElement.classList.contains('_admin') ? 'Admin' : 'User'}Password(window.user._id.replace('u-', ''))" class="btn">
      ${icon('reset')} Change password
    </button>`;

  userContent.innerHTML = profileHtml;
  if (remoteDb) loadRecoveryEmail();
}

async function loadCategories() {
  const categoryContent = document.getElementById('category_content');
  
  try {
    // Get categories from database
    const result = await db.get('categories');
    
    // Build HTML content
    let html = `<h3>Ordered List <button type="button" class="btn btn-small editor-only" onclick="editCategories()">${icon('edit')} Edit</button></h3><ul>`;

    // Each category as a list item. A "-----" divider starts a group: "----- Seasons" shows Seasons as a
    // heading, a plain "-----" a line (#84). A category listed twice shows once.
    const seen = new Set();
    result.categories.forEach(raw => {
      const cat = String(raw).trim();
      const divider = cat.match(/^-{3,}\s*(.*)$/);
      if (divider) {
        html += divider[1].trim()
          ? `</ul><h4 class="category-group">${escapeHtml(divider[1].trim())}</h4><ul>`
          : '</ul><hr class="category-divider"><ul>';
      } else if (cat && !seen.has(cat)) {
        seen.add(cat);
        html += `
        <li><a href="#sb-allSongs" onclick="searchSBfor(this.textContent)">${escapeHtml(cat)}</a></li>`;
      }
    });

    html += '</ul>';
    html = html.replace(/<ul><\/ul>/g, ''); // a list that starts with a divider
    
    // Update DOM
    categoryContent.innerHTML = html;
    
  } catch (err) {
    console.error('Error loading categories:', err);
    categoryContent.innerHTML = '<p>Error loading categories</p>';
  }
}

// ---- Plain forms for the profile and the categories (UX audit #21). They used to open a raw record editor
// that showed field names like fav_sbs and analyticsNoticed.

// Your name, as others see it ("updated by", "Added by"). Signing in still uses the account name.
async function editProfileName() {
  const account = window.user._id.replace(/^u-/, '');
  const dialog = new TaskDialog('Your name');
  const done = await dialog.run({
    text: `How others see your name, like on songs you add or change. You still sign in as ${account}.`,
    fields: [{ name: 'name', label: 'Name', value: window.user.name || account, maxlength: 60, autocomplete: 'name' }],
    submit: 'Save',
    working: 'Saving…',
    action: async ({ name }) => {
      if (!name) throw new Error('Please type a name.');
      await saveUserSettings({ name });
    },
  });
  if (done === null) return;
  dialog.close();
  updateUser();
}

// The category list, edited in place: drag to reorder, type to rename, the trash can to remove, and group headings
// ("----- Seasons" in the list). Save asks first when a category was renamed, and can rename it on the songs too.
async function editCategories() {
  const box = document.getElementById('category_content');
  let doc;
  try {
    doc = await db.get('categories');
  } catch (err) {
    reportDbError(err, 'load the categories');
    return;
  }
  const row = (kind, text, original = '') => `<li class="cat-row${kind === 'heading' ? ' cat-heading' : ''}" data-kind="${kind}" data-original="${escapeHtml(original)}">
      <span class="cat-grip" aria-hidden="true" title="Drag to move">${icon('drag')}</span>
      <input type="text" value="${escapeHtml(text)}" aria-label="${kind === 'heading' ? 'Group heading' : 'Category name'}" placeholder="${kind === 'heading' ? 'A line, or a group name' : 'Category name'}">
      <button type="button" class="cat-remove" aria-label="Remove" title="Remove">${icon('trash')}</button>
    </li>`;
  const rows = (doc.categories || []).map(raw => {
    const cat = String(raw).trim();
    const divider = cat.match(/^-{3,}\s*(.*)$/);
    return divider ? row('heading', divider[1].trim()) : cat ? row('cat', cat, cat) : '';
  }).join('');
  box.innerHTML = `<div class="cat-edit">
      <p class="cat-edit-help">Drag ${icon('drag')} to move. Enter adds a row under the one you're in. A group heading starts a new group. Removing a category here doesn't take it off songs that have it.</p>
      <ul class="cat-list">${rows}</ul>
      <div class="cat-edit-buttons">
        <button type="button" class="btn btn-small" data-add="cat">+ Category</button>
        <button type="button" class="btn btn-small" data-add="heading">+ Group heading</button>
      </div>
      <div class="cat-edit-buttons">
        <button type="button" class="btn" data-cancel>Cancel</button>
        <button type="button" class="btn primary" data-save>Save</button>
      </div>
    </div>`;
  const list = box.querySelector('.cat-list');
  Sortable.create(list, { handle: '.cat-grip', animation: 150 });
  box.querySelector('.cat-edit').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.classList.contains('cat-remove')) button.closest('.cat-row').remove();
    else if (button.dataset.add) {
      // a new category goes at the end; a new heading too, ready for categories under it
      list.insertAdjacentHTML('beforeend', row(button.dataset.add, ''));
      list.lastElementChild.querySelector('input').focus();
    }
    else if (button.hasAttribute('data-cancel')) loadCategories();
    else if (button.hasAttribute('data-save')) saveCategoryEdits(box, doc);
  });
  // Enter in a row adds a new empty category row right under it, ready to type in, the way people expect a list
  // to work. It never saves: Save does that. (Under a group heading, the new row is the first one in that group.)
  // The Enter that finishes a word in a Chinese or Japanese keyboard isn't one (Safari marks it with keyCode 229),
  // and holding Enter down adds just one row.
  list.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229 || !event.target.matches('.cat-row input')) return;
    event.preventDefault();
    if (event.repeat) return;
    event.target.closest('.cat-row').insertAdjacentHTML('afterend', row('cat', ''));
    event.target.closest('.cat-row').nextElementSibling.querySelector('input').focus();
  });
  box.dataset.startList = categoryEditList(box); // what "changed" is measured against
}
// The editor's list as it stands, to compare with how it started. An empty category row (Enter adds one) isn't
// saved, so it isn't a change either.
const categoryEditList = box => JSON.stringify([...box.querySelectorAll('.cat-row')]
  .map(li => [li.dataset.kind, li.querySelector('input').value.trim()])
  .filter(([kind, text]) => kind === 'heading' || text));
function categoryEditsChanged() {
  const box = document.getElementById('category_content');
  return !!box?.querySelector('.cat-edit') && categoryEditList(box) !== box.dataset.startList;
}
// Before something would close or replace the Categories editor: ask, if it has changes. True means go
// ahead (nothing changed, or they chose to drop the changes, and the plain list is back).
async function okToDropCategoryEdits() {
  if (!categoryEditsChanged()) return true;
  const dialog = new TaskDialog('Unsaved category changes');
  const drop = await dialog.run({
    text: "You changed the category list but haven't saved it. Drop those changes?",
    submit: 'Drop changes', cancel: 'Keep editing', danger: true,
    action: () => true,
  });
  if (drop === null) {
    const card = document.getElementById('categorySettings');
    card.classList.remove('closed');
    card.scrollIntoView({ block: 'start', behavior: 'smooth' });
    return false;
  }
  dialog.close();
  await loadCategories();
  return true;
}
// The Categories title: opens the plain list, or closes the card (asking first about unsaved changes)
async function toggleCategoryCard(card) {
  if (card.classList.contains('closed')) {
    card.classList.remove('closed');
    loadCategories();
    return;
  }
  if (!await okToDropCategoryEdits()) return;
  card.classList.add('closed');
  loadCategories();
  reopenRecentSongs();
}

// A second press of Save while the first is still working (a double click) does nothing, so two questions
// about the same rename can't open one on top of the other
async function saveCategoryEdits(box, doc) {
  if (box.dataset.saving) return;
  box.dataset.saving = 'yes';
  try {
    await saveCategoryList(box, doc);
  } finally {
    delete box.dataset.saving;
  }
}
async function saveCategoryList(box, doc) {
  const categories = [], renames = new Map(), seen = new Set();
  box.querySelectorAll('.cat-row').forEach(li => {
    const text = li.querySelector('input').value.trim().replace(/\s+/g, ' ');
    if (li.dataset.kind === 'heading') {
      categories.push(text ? `----- ${text}` : '-----');
    } else if (text && !seen.has(text)) {
      seen.add(text);
      categories.push(text);
      if (li.dataset.original && li.dataset.original !== text) renames.set(li.dataset.original, text);
    }
  });
  const saveList = () => db.put({ ...doc, categories });
  if (renames.size) {
    if (!await saveWithRenames(renames, saveList)) return; // Cancel: nothing saved, the editor stays open with the edits
  } else {
    try {
      await saveList();
    } catch (err) {
      reportDbError(err, 'save the categories');
      return;
    }
  }
  window.songCategories = categories;
  notyf.info('Categories saved', 'var(--edit-color)');
  loadCategories();
}

// Save found a renamed category. Before anything is saved, the person sees each rename, old name then new, and
// picks: change the songs that have the old name too, save only the list, or Cancel. Cancel saves nothing and
// leaves the editor open with their changes, so a slip (like a stray paste that turned "Table Songs" into
// "Table SongsLead") can be fixed first. Resolves true once the list is saved.
async function saveWithRenames(renames, saveList) {
  // The songs that have an old name (only their ids: each is read again when it's changed)
  let songs = [], lookupFailed = false;
  try {
    songs = (await db.allDocs({ startkey: 's-', endkey: 's-￿', include_docs: true })).rows
      .map(r => r.doc).filter(song => Array.isArray(song?.categories) && song.categories.some(c => renames.has(c)))
      .map(song => song._id);
  } catch (err) {
    // Can't look (the server can't be reached, say): the list can still be saved, and the songs wait
    console.error('Could not find the songs with a renamed category', err);
    lookupFailed = true;
  }
  const count = songs.length;
  const songWord = `${count} song${count === 1 ? '' : 's'}`;
  const list = [...renames].map(([from, to]) => `<li>"${escapeHtml(from)}" → "${escapeHtml(to)}"</li>`).join('');
  const songsLine = lookupFailed ? "yCanta couldn't check which songs have the old name, so for now only the list can be saved. Songs keep the old name."
    : count ? `${songWord} ${count === 1 ? 'has' : 'have'} the old name. Change ${count === 1 ? 'it' : 'them'} too, or save only the list?`
    : 'No songs have the old name, so only the list changes.';
  let saved = false;
  const changed = new Set();
  const dialog = new TaskDialog(renames.size === 1 ? 'Save a renamed category?' : 'Save renamed categories?');
  const step = dialog.run({
    html: `<p>You renamed:</p><ul>${list}</ul><p>${songsLine}</p><p data-cancel-note>Cancel saves nothing and goes back to your changes.</p>`,
    submit: count ? `Change ${songWord} too` : lookupFailed ? 'Save the list' : 'Save',
    cancel: 'Cancel',
    working: count ? 'Saving and changing the songs…' : 'Saving…',
    action: async () => {
      if (!saved) {
        await saveList(); // if this fails, the error shows here and nothing is saved yet
        saved = true;
      }
      let failed = 0;
      for (const id of songs) {
        if (changed.has(id)) continue; // a retry does only the ones that failed
        try {
          // The song as it is now, so a retry after a clash (someone saved it meanwhile) saves over the newest
          // version, and a name is never renamed twice
          const song = await db.get(id);
          song.categories = [...new Set((song.categories || []).map(c => renames.get(c) ?? c))];
          song.edited = Date.now();
          song.editedBy = window.user._id;
          await saveWithHistory(song);
          changed.add(id);
        } catch (err) {
          failed++;
          console.error('Could not rename the category on', id, err);
        }
      }
      if (failed) {
        // The list is saved now, so Cancel can't take it back: the buttons and words say what they do from here
        dialog.body.querySelector('[data-cancel-note]')?.remove();
        dialog.buttons.querySelector('[data-list-only]')?.remove();
        dialog.buttons.querySelector('[data-cancel]').textContent = 'Close';
        dialog.buttons.querySelector('[type="submit"]').textContent = 'Try again';
        throw new Error(`The list is saved, but ${failed} song${failed === 1 ? '' : 's'} couldn't be changed. Try again to finish them.`);
      }
    },
  });
  const cancel = dialog.buttons.querySelector('[data-cancel]');
  if (count) {
    cancel.insertAdjacentHTML('afterend', '<button type="button" class="btn" data-list-only>Only the list</button>');
    dialog.buttons.querySelector('[data-list-only]').addEventListener('click', () => dialog.resolveWith('list'));
  }
  cancel.focus(); // a quick second Enter after Save backs out instead of saving
  const choice = await step;
  dialog.close();
  if (choice !== 'list') return saved; // saved (and the songs changed), or Cancel before anything was saved
  try {
    await saveList();
    return true;
  } catch (err) {
    reportDbError(err, 'save the categories');
    return false;
  }
}

// Mirrors database/validate.js: editors and church admins change anything; everyone else what they added
function canEdit(doc) {
  if (!doc || ['sb-allSongs', 'sb-favoriteSongs', 'sb-bible'].includes(doc._id)) return false; // not real docs
  if (window.church?.editor) return true;
  return !!doc.addedBy && !!window.user?._id && doc.addedBy.trim() === window.user._id.trim();
}

// A change to a version group's songs (#90) that this person may make, the same as database/validate.js:
// being in a group counts as part of each song, so editors link and unlink any song, and everyone else only
// songs they added. before and after are a group's songs, { song id: who added it } ({} for no group).
function groupChangeAllowed(before = {}, after = {}) {
  if (window.church?.editor) return true;
  const me = window.user?._id;
  const has = (list, key) => Object.prototype.hasOwnProperty.call(list, key);
  const mine = (list, key) => !has(list, key) || list[key] === me;
  return [...Object.keys(before), ...Object.keys(after)].every(key =>
    (has(before, key) === has(after, key) && before[key] === after[key]) || (mine(before, key) && mine(after, key)));
}
// A song's languages in words, to tell its versions apart: "Spanish (Español)", or the church's usual one
function songLangLabel(doc) {
  const codes = songLangs(doc);
  return (codes.length ? codes : [churchLang()]).map(code => languageName(code).label).join(', ');
}
// A title to compare (Find versions): folded like the search, so accents and marks don't count, with no
// capitals, no words in brackets ("(short)") and no punctuation
function titleKey(title) {
  return stripAccents(title).toLowerCase().replace(/[([{][^)\]}]*[)\]}]/g, ' ').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

// ---- Find Spanish songs (#90): how Spanish a song looks, from its title and words ----
// Words are compared without accents ("señor" as "senor"), so a song typed without them is found too. Words
// that are the same in both languages ("a", "no", "me", "sin", "son") count for neither.
const SPANISH_WORDS = new Set(('de la el los las del lo le les se su sus mi mis tu tus te ti nos nuestro nuestra nuestros '
  + 'que y en con por para como cuando donde porque pero mas muy ya hoy aqui alli hay todo todos toda todas siempre nunca '
  + 'una uno unos al es eres soy esta estas estoy estan estamos somos ser fue sera tengo tiene ver yo ella ellos '
  + 'dios senor cristo espiritu santo santa santos gloria aleluya alabar alabo alabamos alabad alabanza alabanzas adorar adoro '
  + 'adoramos adoracion cantar canto cantamos cantare cancion bendito bendita bendice bendicion bendigo gracia gracias corazon '
  + 'alma rey reino cielo cielos tierra padre hijo sangre cruz salvador nombre poder poderoso quiero quiere digno fiel fuerza '
  + 'paz gozo luz camino verdad dia noche mundo mano manos ojos voz palabra ven viene vive vivir eterno eterna grande grandeza '
  + 'majestad misericordia perdon salvacion esperanza fe senal amado amigo cuan').split(' '));
const ENGLISH_WORDS = new Set(("the and you your yours i i'm im my mine is are was were be been of to in we our us he his him "
  + 'she her they them their it its this that these those with for from all will shall can not love lord god king holy '
  + 'praise grace glory heart name worship sing song come give thank thanks forever ever always never there here who what '
  + 'when where how why so just only now let lift high above over through into upon every everything nothing life light '
  + 'way truth savior saviour christ spirit power blood cross father heaven earth world amazing great good mercy hope faith '
  + 'peace joy hands eyes voice word day night have has had do does know see need want am').split(' '));
// Latin in an English song ("Gloria in excelsis Deo") is not Spanish: a line with one of these counts for neither
const LATIN_WORDS = /\b(excelsis|deo|dei|domine|dominus|agnus|sanctus|nobis|pacem|benedictus|venite|adoremus|fideles)\b/i;
// French and Portuguese share many Spanish words: their own letters and words count against Spanish
const OTHER_LETTERS = /[àèêçãõâôûëïœ]/i;
const OTHER_WORDS = new Set('et est je vous nous avec pour dans mon ma nao voce meu minha teu seu sao com'.split(' '));
// Every line of a song as words, for spanishLook: no chords or markup, lower case, keeping accents
function looseWords(line) {
  const text = String(line ?? '').replace(/<c>.*?<\/c>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/&(amp|lt|gt|quot|apos|#39);/g, ' ').replace(/&[#\w]+;/g, ' ');
  const words = (text.toLowerCase().match(/[\p{L}\p{M}']+/gu) || []).map(word => word.replace(/^'+|'+$/g, '')).filter(Boolean);
  // sung sounds ("la la la", "na na") aren't words: a short word said again right after itself goes, every time
  return words.filter((word, n) => !(word.length <= 2 && (words[n - 1] === word || words[n + 1] === word)));
}
// The Spanish and English signs in one line: { es, en, other, text }
function lineLanguageSigns(line) {
  const words = looseWords(line);
  const text = words.join(' ');
  const signs = { es: 0, en: 0, other: 0, text };
  if (!words.length || LATIN_WORDS.test(text)) return signs;
  if (/[¿¡]/.test(line)) signs.es += 2; // only Spanish opens a question or a shout upside down
  for (const word of words) {
    const plain = stripAccents(word).normalize('NFC');
    if (OTHER_LETTERS.test(word) || OTHER_WORDS.has(plain)) signs.other++;
    else if (SPANISH_WORDS.has(plain) || /[ñáéíóú]/.test(word)) signs.es++;
    else if (ENGLISH_WORDS.has(plain)) signs.en++;
  }
  return signs;
}
// How Spanish a song looks, from its title and words. Each part (verse, chorus...) is Spanish, English, both or
// neither by its words. look: 'es' (Spanish only), 'es,en' (some parts Spanish, some English, or parts in both),
// or '' (not Spanish). clear: Spanish only beyond doubt (the "Tag all" button). maybe: only a few signs.
// es and en: the Spanish and English words found; lines: each line of words with the language it looks like.
// The title counts for Spanish (a Spanish title) but not for English, since a Spanish song often has an English title.
function spanishLook(doc) {
  const song = songShape(doc);
  let es = 0, en = 0, other = 0, esParts = 0, enParts = 0;
  const lines = [];
  for (const [part, partLines] of song.content) {
    if (part.type === 'comment') continue;
    const sum = { es: 0, en: 0 };
    for (const line of partLines) {
      const signs = lineLanguageSigns(line);
      if (!signs.text) continue;
      sum.es += signs.es;
      sum.en += signs.en;
      other += signs.other;
      const lang = signs.es >= 2 && signs.es >= 2 * signs.en ? 'es' : signs.en >= 2 && signs.en >= 2 * signs.es ? 'en' : '';
      lines.push({ text: lineText(line), lang });
    }
    es += sum.es;
    en += sum.en;
    if (sum.es >= 2 && sum.es >= sum.en / 3) esParts++;
    if (sum.en >= 2 && sum.en >= sum.es / 3) enParts++;
  }
  const title = lineLanguageSigns(song.title);
  es += title.es;
  other += title.other;
  const share = es / Math.max(1, es + en);
  let look = '';
  if (other * 2 >= es) look = ''; // French or Portuguese, more likely
  else if (esParts && enParts) look = 'es,en';
  else if (esParts && share >= 0.6) look = 'es';
  else if (es >= 4 && share >= 0.25) look = share >= 0.7 ? 'es' : 'es,en';
  return {
    look, es, en, lines,
    clear: look === 'es' && esParts > 0 && es >= 6 && share >= 0.85,
    maybe: !!look && !esParts,
  };
}

function searchSBfor(text) {
  const searchInput = document.querySelector('#songbook_header .search');
  if (searchInput) {
    searchInput.value = `"c:${text}"`;
    searchInput.dispatchEvent(new KeyboardEvent('keyup'));
  }
}

// ---- The install notice (#126). On a phone or tablet in a browser (not the installed app), the name
// button gets a dot and its menu an "Install yCanta" button with the steps for this device. Desktops and
// laptops never see it. The dot goes once the steps have been opened; the button once the app is installed
// (Android says so) or after "Don't show this again".
const installNotice = { prompt: null }; // the browser's own install prompt, when it offers one (Android)
const installKey = name => `install-${name}`;
function installFlag(name, value) {
  try {
    if (value === undefined) return localStorage.getItem(installKey(name)) === '1';
    localStorage.setItem(installKey(name), '1');
  } catch (err) {
    return false; // no storage (private browsing): the notice just doesn't remember
  }
}
// iPads say they're Macs, but Macs have no touch screen
const onIos = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const onPhoneOrTablet = () => onIos() || /Android/i.test(navigator.userAgent);
const runningInstalled = () => ['standalone', 'fullscreen', 'minimal-ui'].some(mode => matchMedia(`(display-mode: ${mode})`).matches) || navigator.standalone === true;

function updateInstallNotice() {
  const offer = onPhoneOrTablet() && !runningInstalled() && !installFlag('hidden') && !installFlag('done');
  document.documentElement.classList.toggle('install-offer', offer);
  document.documentElement.classList.toggle('install-dot', offer && !installFlag('seen'));
}
window.addEventListener('beforeinstallprompt', event => {
  if (!onPhoneOrTablet()) return; // desktops keep the browser's own install icon
  event.preventDefault(); // our button offers it instead of the browser's banner
  installNotice.prompt = event;
});
window.addEventListener('appinstalled', () => {
  installFlag('done', true);
  installNotice.prompt = null;
  updateInstallNotice();
});
updateInstallNotice();

async function showInstallSteps() {
  installFlag('seen', true);
  updateInstallNotice();
  const why = "Installed, yCanta opens from your home screen like any other app, full screen, and works better without a connection.";
  const prompt = installNotice.prompt;
  let steps;
  if (prompt) steps = 'Tap Install, then confirm.';
  else if (onIos()) steps = 'Tap the Share button (a square with an arrow pointing up). In Safari on an iPhone it\'s at the bottom; on an iPad, and in Chrome, it\'s at the top.\n\nThen tap "Add to Home Screen" (scroll down if you don\'t see it), then "Add".';
  else steps = 'Open your browser\'s menu (⋮, at the top right), then tap "Install app" or "Add to Home screen".';
  const dialog = new TaskDialog('Install yCanta');
  const pending = dialog.run({
    text: `${why}\n\n${steps}`,
    html: '<p><button type="button" class="install-hide">Don\'t show this again</button></p>',
    submit: prompt ? 'Install' : 'OK',
    cancel: prompt ? 'Not now' : '',
    action: async () => {
      if (!prompt) return 'closed';
      prompt.prompt();
      const { outcome } = await prompt.userChoice;
      installNotice.prompt = null; // the browser offers each prompt once
      return outcome;
    },
  });
  dialog.body.querySelector('.install-hide').addEventListener('click', () => {
    installFlag('hidden', true);
    updateInstallNotice();
    dialog.close();
  });
  const result = await pending;
  if (result === 'accepted') await dialog.finish('Installing. Look for yCanta on your home screen.');
  else dialog.close();
}

function handleDarkMode(){
  let value = document.querySelector('input[name="darkmode"]:checked').value;
  switch(value) {
    case 'dark':
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
      break;
    case 'light':
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
      break;
    case 'auto':
      document.getElementById('autoRadio').checked = true;
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.remove('light');
  }
  //save value to system/user prefs.  
  localStorage.setItem(window.user._id+'darkMode',value);
}
async function goToSettings(){
  if (!await closeOtherHomeCards('appSettings')) return;
  document.getElementById('appSettings').classList.remove('closed');
  setTimeout(function() {scrollIntoViewIfNeed(document.getElementById('appSettings'))},300);
}
// route: false shows the logged-in state but doesn't open the linked page or load the lists yet, for
// while the first download runs. takeNextStep calls it again with route: true once that's done.
function setLoginState({ route = true } = {}) {
  window.loggedin = true;
  
  // Update user interface
  updateUser();
  
  // Add logged-in class to HTML element
  document.documentElement.classList.add('loggedin');
  
  // Update title display
  const titleLink = document.getElementById('title').querySelector('a');
  if (titleLink) {
    const dbNameParts = (window.dbChoice || window.db.name).split('('); // the church, not this person's copy (#139)
    const dbName = capEachWord(dbNameParts[0], "_");
    // Plain words, not LOCAL / REMOTE (UX audit #24): a church's songs need no tag; songs kept only here get one
    const onlyHere = dbNameParts[1]?.startsWith('local') ? 'on this device only' : '';

    titleLink.innerHTML = `${dbName}<sup style="font-size: .8rem; font-weight: normal; color: var(--songList-color);"> ${onlyHere}</sup>`;
  }
  
  if (!route) return;

  // Handle login hash
  if (location.hash.startsWith('#login?')) {
    location.hash = location.hash.split('?').slice(1).join('?');
  } else if (location.hash.startsWith('#login')) {
    location.hash = '#';
  }
  
  // Remove loading state
  setTimeout(() => {
    document.body.classList.remove('loading');
  }, 20);
  
  updateInstallNotice(); // logging out cleared its classes (#126)

  // Load additional data
  loadRecentSongs();
  initializeSongbooksList();
  loadUsersObject();
}

function setLogoutState() {
  window.loggedin = false;
  
  // Reset document classes
  document.documentElement.className = '';
  
  // Update location hash
  location.hash = '#login';
  
  // Clear user and roles
  window.user = '';
  window.roles = '';
  window.church = null;
  sessionPwd = null;
  
  // Remove loggedin state from localStorage
  localStorage.removeItem('loggedin');
  
  // Update title display
  const titleLink = document.getElementById('title').querySelector('a');
  if (titleLink) {
    titleLink.textContent = 'yCanta';
  }
  
  // Hide dialog
  const dialog = document.getElementById('dialog');
  if (dialog) {
    dialog.style.display = 'none';
  }
  if (document.getElementById('playerDock')?.hidden === false) closePlayer();

  // Clear all users display
  const allUsers = document.getElementById('all_users');
  if (allUsers) {
    allUsers.innerHTML = '';
  }
  
  // Close admin settings
  const adminSettings = document.getElementById('adminSettings');
  if (adminSettings) {
    adminSettings.classList.add('closed');
  }
}

// A user field ("u-name") as the name, '' when it's missing or odd (a bad record mustn't break a list)
const userName = by => (typeof by === 'string' ? by.slice(2) : '');

// Build list rows one record at a time, leaving out (and noting in the console) any record that can't be
// shown, so one bad record doesn't stop a whole list from loading
function rowsFrom(records, toRow) {
  const rows = [];
  for (const record of records) {
    try {
      rows.push(toRow(record));
    } catch (err) {
      console.warn('Left a record out of the list (it has missing or odd fields):', record?.id || record?.doc?._id, err);
    }
  }
  return rows;
}

// A song's search text for the song lists, folded (foldForSearch), kept per song until it changes: All Songs is
// listed again on every synced change, and folding every song's words each time would slow that down.
const songFoldedCache = new Map(); // song id -> { rev, text }
function songSearchFolded(doc) {
  const kept = doc._id && doc._rev ? songFoldedCache.get(doc._id) : null;
  if (kept && kept.rev === doc._rev) return kept.text;
  const text = foldForSearch(buildSongSearchText(doc)); // not through songSearchText: one copy per song, not two
  if (doc._id && doc._rev) songFoldedCache.set(doc._id, { rev: doc._rev, text });
  return text;
}

function mapSongbookRowToValue(row) {
  return { 'songbook-id':           row.doc._id,
    'songbook-rev':                 row.doc._rev,
    // what the songbooks list searches, folded (its sort uses it too, so the sort doesn't mind capitals)
    'songbook-title': foldForSearch('t:' + (row.doc.title ?? '(no title)') + '\0'
  + 'addedBy:' + userName(row.doc.addedBy) + '\0'
  + 'editedBy:' + userName(row.doc.editedBy) + '\0'),
    'link': '#'+row.doc._id,
    'name': escapeHtml(row.doc.title ?? '(no title)') // List.js shows it as page code: make it text
  };
}
// A songbook row that isn't a song: a section heading, or a Bible reading (#157)
function isBookExtra(id) {
  return id === 'section' || id === 'reading';
}
function mapSongRowToValue(row) {
  let id, rev, search, status, title, deleted;
  deleted = false;
  if(row.status === undefined){  status = "";}
  else {status = row.status;}
  try { 
    if(row.deleted || row.value.deleted){ deleted = true;}
  }
  catch {}

  if(row.id=="section"){
    id = row.id;
    search = foldForSearch(row.title);
    title = row.title;
  }
  else if(row.id=="reading"){ // a Bible reading (#157): its reference, or "New Reading" in "Add songs"
    id = row.id;
    title = row.ref ?? row.title ?? '';
    search = foldForSearch(row.search ?? title);
  }
  else if(deleted){
    deleted = true;
    id = row.id;
    try {
      rev = row.value.rev;
    }
    catch {
      rev = row.doc._id;
    } 
    status = status;
    title = row.deletedTitle ? `${row.deletedTitle} (deleted)` : "Deleted";
    search = foldForSearch(title); // found by its old title, or "deleted" (a list searches only song-search, not the name shown)
  }
  else {
    id = row.doc._id;
    rev = row.doc._rev;
    title = row.doc.title ?? '(no title)';
    search = songSearchFolded(row.doc); // built from the song, not its saved "search" (#90)
    status = status;
  }
  return { 'song-id':           id,
    'song-rev':                 rev,
    'song-search':              search, // folded already, by each kind of row above (a song's comes from its cache)
    'song-status':              status,
    'song-deleted':             deleted,
    'song-video':               validVideoId(row.video), // picked in the songbook's Edit (#152)
    'link': id === 'reading' ? readingLink(title) : '#'+window.songbook._id+'&'+id, // a reading opens its verses (#157)
    'name': escapeHtml(title), // List.js shows it as page code: make it text (a section's title too)
    'facts': (deleted || isBookExtra(row.id)) ? null : songFacts(row.doc), // for the song filter (#84)
  };
}

function setSongbookInfo(songbook) {
  const titleEl = document.getElementById('songbook_title');
  const contentEl = document.getElementById('songbook_content');
  
  // Reset elements
  titleEl.removeAttribute('contenteditable');
  document.getElementById('sb_buttonsRight')?.remove();
  const searchInput = contentEl.querySelector('.search');
  searchInput.disabled = false; // editSongbook disables the input itself
  searchInput.parentElement.removeAttribute('disabled');
  contentEl.querySelectorAll('.edit-note').forEach(note => note.remove()); // the editor's notes: why search was gone, and a save made elsewhere (#174)
  contentEl.classList.remove('showStatus', 'showComments');
  contentEl.classList.toggle('all-songs', songbook._id === 'sb-allSongs'); // an empty All Songs offers Import (UX audit #18)
  
  // Set status/comment visibility
  if (songbook.showStatus) contentEl.classList.add('showStatus');
  if (songbook.showComments) contentEl.classList.add('showComments');

  //remove disabled-hidden
  document.querySelectorAll('.disabled-hidden').forEach(el => el.classList.remove('disabled-hidden'));
  
  // Update title
  const isSpecial = ['sb-allSongs', 'sb-favoriteSongs', 'sb-bible'].includes(songbook._id);
  const isBible = songbook._id === 'sb-bible'; // read, not presented, exported or edited (#160)
  titleEl.innerHTML = isSpecial ? `<i>${escapeHtml(songbook.title)}</i>` : escapeHtml(songbook.title); // text, not page code
  titleEl.dataset.rev = songbook._rev;
  titleEl.dataset.songbookId = songbook._id;
  
  // Add buttons if not special songbook
  if (!isSpecial) {
    titleEl.closest('.title').insertAdjacentHTML('beforeend', 
      `<span class="buttonsRight" id="sb_buttonsRight">
        <button type="button" class="sb-play" hidden aria-label="Play this songbook" title="Play this songbook's videos, in order" onclick="event.stopPropagation(); playSongbook()" onpointerenter="sayWhatSongbookPlays(this)" onfocus="sayWhatSongbookPlays(this)">${icon('play')}</button>
        <span class="star" role="button" tabindex="0" onkeydown="if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.click(); }" aria-label="Favorite songbook" title="Favorite" onclick="event.stopPropagation(); toggleFavorite('${songbook._id}','fav_sbs')"></span>
        <info role="button" tabindex="0" onkeydown="if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.click(); }" aria-label="Songbook info" title="Info" onclick="event.stopPropagation(); loadInfo(false);"></info>
      </span>`);
  }

  // Update float menu
  const editable = canEdit(songbook);
  // Rebuilt only when it would change: All Songs reloads on every synced change, and a menu replaced
  // under a finger (or a click) loses that tap, as "Add Song" did in the app test
  const floatMenu = document.querySelector('#songList .float-menu');
  const menuKey = `${songbook._id}|${editable}`;
  if (floatMenu.dataset.builtFor !== menuKey) {
    floatMenu.dataset.builtFor = menuKey;
    floatMenu.innerHTML = isBible ? '' : `
      ${songbook._id === 'sb-allSongs' ? '<a data-song-edit="new" class="float-menu-item"><span class="float-menu-icon">' + icon('plus') + '</span>Add Song</a>' : ''}
      ${editable ? `<button data-home onclick="deleteSongbook('${songbook._id}')" class="float-menu-item delete"><span class="float-menu-icon">${icon('trash')}</span>Delete</button>` : ''}
      <button data-songbook-present class="float-menu-item" id="present"><span class="float-menu-icon">${icon('present')}</span>Present</button>
      <a data-songbook-export class="float-menu-item"><span class="float-menu-icon">${icon('export')}</span>Export</a>
      ${editable ? '<a data-songbook-edit class="float-menu-item"><span class="float-menu-icon">' + icon('edit') + '</span>Edit</a>' : ''}
      <span class="float-menu-item float-menu-toggle"><button type="button" class="float-menu-icon" aria-label="Actions" title="Actions: present, export, edit">${icon('plus')}</button></span>`;
  }

  // Handle info dialog
  const dialog = document.getElementById('dialog');
  if (dialog.style.display === "block" && !parseHash('s-') && dialog.dataset.use === "info") {
    loadInfo(false);
  }
  // The float menu was just rebuilt without hrefs (a sync reload doesn't go through the router)
  if (window.songbook && window.song) updateAllLinks();
}

// A songbook's section headings, and the Bible's book headers (#160), stick just under the songbook's title and
// search box, which stick at the top too. They stick at the search box's bottom edge, not the title area's: that
// area fades to see-through below the box, and songs showed through the gap. The height changes with the
// screen's width and the title's length, so it's measured (--section-top in style.css), and again whenever it
// changes.
let songbookHeaderWatch = null;
function measureSongbookHeader() {
  const header = document.getElementById('songbook_header');
  if (!header) return;
  const below = header.querySelector('.search-row')?.getBoundingClientRect().bottom - header.getBoundingClientRect().top;
  const top = Math.round(below || header.offsetHeight);
  if (top > 0) document.getElementById('songbook_content').style.setProperty('--section-top', top + 'px'); // 0: hidden just now
}
function watchSongbookHeader() {
  measureSongbookHeader();
  if (songbookHeaderWatch || !window.ResizeObserver) return;
  const header = document.getElementById('songbook_header');
  songbookHeaderWatch = new ResizeObserver(measureSongbookHeader);
  [header, header.querySelector('.title')].forEach(el => el && songbookHeaderWatch.observe(el)); // the title row can grow on its own
}

function buildSongbookList(songs, target_class='songbook_content', 
                          template='song-item-template', edit=false) {
  const options = {    
    valueNames: [
      { data: ['song-id'] },
      { data: ['song-rev'] },
      { data: ['song-search'] },
      { data: ['song-status'] },
      { data: ['song-deleted'] },
      { data: ['song-video'] }, // the video this row plays when the songbook plays (#152)
      { name: 'link', attr: 'href'},
      'name'
    ],
    // Search the title and the words only. Left out, List.js searched every value: the revision code (typing
    // a number found songs with it in theirs), the status letter, the filter's facts as "[object Object]" (#170)
    // Not 'name' either: it's the title as page code ("&amp;"), and song-search has the title (#160)
    searchColumns: ['song-search'],
    item: template
  };

  const values = rowsFrom(songs, mapSongRowToValue);

  // The church's categories, for the song filter's Category choices, and its usual language (#90)
  Promise.all([db.get('categories'), loadChurchLang()]).then(([categories]) => {
    window.songCategories = categories.categories || [];
    renderSongFilter(edit ? 'adder' : 'book');
  }).catch(err => reportDbError(err, 'load the category filter'));

  // Make the list once, then empty and refill it. Each new List on the same box added another set of
  // search listeners to it, which never went away: every keystroke ran one more search for each songbook
  // opened since the page loaded. (Clearing right before refilling also keeps reloads that overlap, from
  // several sync changes at once, from listing every song several times.)
  if (!edit) {
    BibleList.leave(); // a songbook's own search again, if the Bible was open (#160)
    watchSongbookHeader();
    if (window.songbook_list) {
      window.songbook_list.clear();
      window.songbook_list.add(values);
    } else {
      window.songbook_list = newSearchList(target_class, options, values);
      // A book's sections are headers: one stays above the songs that match under it (#160)
      window.songbook_list.searchHeader = item => item.values()['song-id'] === 'section';
      bindSearchToList(window.songbook_list, '#songbook_content');
      window.songbook_list.on('searchComplete', () => renderSongFilter('book'));
    }
    applySongFilter('book');
    const searchInput = document.querySelector('#songbook_content .search');
    // The search box's words, on the new songs. With none, searching would only draw the whole list again
    // (#170); its count and the open song's marks still need doing, which is what a search's end runs.
    if (searchInput.value || window.songbook_list.searched) searchInput.dispatchEvent(new KeyboardEvent('keyup'));
    else window.songbook_list.trigger('searchComplete');
  } else {
    if (window.songbook_edit_togglesongs_list) {
      window.songbook_edit_togglesongs_list.clear();
      window.songbook_edit_togglesongs_list.add(values);
    } else {
      window.songbook_edit_togglesongs_list = newSearchList(target_class, options, values);
      // "New Section" and "New Reading" stay in the add-song list during a search (issue #82)
      window.songbook_edit_togglesongs_list.searchKeep = item => isBookExtra(item.values()['song-id']);
      bindSearchToList(window.songbook_edit_togglesongs_list, '#songListEdit');
      window.songbook_edit_togglesongs_list.on('searchComplete', () => renderSongFilter('adder'));
    }
    clearSongFilter('adder'); // a new editor starts with everything shown
    document.querySelector('#songbook_edit_togglesongs .search')?.dispatchEvent(new KeyboardEvent('keyup'));
  }
  // "Add songs" rebuilt has no current-song highlight yet. (A book's own list gets it from setSongbookInfo,
  // which loadSongbook always runs right after this, #170.)
  if (edit && window.songbook && window.song) updateAllLinks();
}

// ---- The song filter (#84): a Filter button beside a song list's search box, its panel, and chips
// for what's on. Two lists have one: 'book' (the open songbook's songs) and 'adder' ("Add songs" in the
// songbook editor). Each keeps its own choices for the visit. Filters work together with the search box.
const SONG_FILTER_HAS = [
  ['chords', 'Chords', facts => facts.chords],
  ['video', 'A video', facts => facts.yt > 0],
  ['ccli', 'CCLI number', facts => facts.ccli],
  ['scripture', 'Scripture', facts => facts.scripture],
];
const SONG_FILTER_SORTS = [['title', 'Title'], ['added', 'Recently added'], ['edited', 'Recently edited']];
const NO_CATEGORY = '!c';
const songFilters = {};
const songFilterState = name => songFilters[name] ||= { cat: new Set(), key: new Set(), lang: new Set(), has: new Set(), yt: new Set(), sort: 'title' };
const songFilterList = name => name === 'adder' ? window.songbook_edit_togglesongs_list : window.songbook_list;
const songFilterCount = f => f.cat.size + f.key.size + f.lang.size + f.has.size + f.yt.size;
const songFilterOn = name => { const f = songFilterState(name); return songFilterCount(f) > 0 || f.sort !== 'title'; };
const videoLabel = n => n ? String(n) : 'None';
// Sorting only where there's no order of its own to keep: All Songs, Favorite Songs and "Add songs"
const songFilterSorts = name => name === 'adder' || ['sb-allSongs', 'sb-favoriteSongs'].includes(window.songbook?._id);

// What the filter needs to know about a song, from its doc (null for a deleted one)
function songFacts(doc) {
  if (!doc) return null;
  const list = value => (Array.isArray(value) ? value : []); // a bad record's field may be text, a number or missing
  return {
    cats: list(doc.categories).filter(cat => typeof cat === 'string' && cat),
    key: typeof doc.key === 'string' ? doc.key : '',
    langs: songLangs(doc), // none: the church's usual language (factLangs) (#90)
    chords: list(doc.content).some(chunk => list(chunk?.[1]).some(line => String(line).includes('<c>'))), // stops at the first

    yt: Number(doc.yt) || 0,
    ccli: !!doc.cclis,
    scripture: list(doc.scripture_ref).some(ref => String(ref ?? '').trim()),
    added: Number(doc.added) || 0,
    edited: Number(doc.edited) || 0,
  };
}

// A song's languages for the filter: its own, or the church's usual one (#90)
function factLangs(facts) {
  return facts.langs?.length ? facts.langs : [churchLang()];
}

// Does a song pass the filter? `skip` leaves one group out, to count that group's choices.
function songFilterPasses(f, facts, skip) {
  if (!facts) return false;
  if (skip !== 'cat' && f.cat.size && ![...f.cat].some(c => c === NO_CATEGORY ? !facts.cats.length : facts.cats.includes(c))) return false;
  if (skip !== 'key' && f.key.size && !f.key.has(facts.key)) return false;
  if (skip !== 'lang' && f.lang.size && !factLangs(facts).some(code => f.lang.has(code))) return false;
  if (skip !== 'has' && SONG_FILTER_HAS.some(([id, , test]) => f.has.has(id) && !test(facts))) return false;
  if (skip !== 'yt' && f.yt.size && !f.yt.has(videoLabel(facts.yt))) return false;
  return true;
}

// Apply a list's filter and sort, then redraw its button, chips and (open) panel
function applySongFilter(name) {
  const list = songFilterList(name);
  const f = songFilterState(name);
  if (list) {
    const passes = item => {
      const v = item.values();
      if (isBookExtra(v['song-id'])) return name === 'adder'; // "New Section" and "New Reading" stay; a book's readings hide
      return songFilterPasses(f, v.facts);
    };
    // A book's section stays above the songs the filter keeps under it (#160). Worked out before filtering:
    // List.js clears every row's filter mark before it asks about each row.
    // With no filter on, a section the search found by its own name shows too, as with the search alone.
    const headersOf = (shows, own) => (list.searchHeader ? settleHeaders(list, shows, own) : new Map());
    if (songFilterCount(f)) {
      const headers = headersOf(item => passes(item) && (!list.searched || item.found), () => false);
      list.filter(item => (headers.has(item) ? headers.get(item) : passes(item)));
    } else if (list.filtered) { // (with no filter on before or now, this would only draw the whole list again, #170)
      headersOf(item => !list.searched || item.found, header => list.searched && !!list.headerOwnFound?.has(header));
      list.filter();
    }
    if (songFilterSorts(name)) {
      const key = item => isBookExtra(item.values()['song-id']) ? -Infinity : item.values().facts;
      const byTitle = (a, b) => (isBookExtra(a.values()['song-id']) ? -1 : isBookExtra(b.values()['song-id']) ? 1 : (a.values().name || '').localeCompare(b.values().name || ''));
      const sortFunction = f.sort === 'title' ? byTitle : (a, b) => {
        const ka = key(a), kb = key(b);
        if (ka === -Infinity || kb === -Infinity) return ka === -Infinity ? -1 : 1;
        return ((kb?.[f.sort] || 0) - (ka?.[f.sort] || 0)) || byTitle(a, b);
      };
      // Already in order (All Songs comes by title): sorting would only draw the whole list again (#170).
      // Not in "Add songs": its "New Section" and "New Reading" both sort first, so their order there is
      // whatever the sort leaves, and skipping it swapped them.
      const items = list.items;
      if (name === 'adder' || !items.every((item, i) => i === 0 || sortFunction(items[i - 1], item) <= 0)) list.sort('name', { sortFunction });
    }
  }
  renderSongFilter(name);
  if (name === 'book') highlightText(); // the open song's marks follow the filter (#155)
}

function clearSongFilter(name) {
  const f = songFilterState(name);
  ['cat', 'key', 'lang', 'has', 'yt'].forEach(group => f[group].clear());
  f.sort = 'title';
  f.find = '';
  applySongFilter(name);
}

// The Filter button and × for a list, built once beside its search box
function songFilterControls(name) {
  const nav = document.querySelector(`.song-filter[data-list="${name}"]`);
  if (nav && !nav.dataset.ready) {
    nav.dataset.ready = '1';
    nav.innerHTML = `<button type="button" class="filter-btn" aria-haspopup="dialog" aria-expanded="false" title="Filter songs">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v2.2a2 2 0 0 1-.6 1.4L15 12v7l-6 2v-8.5L4.6 7.6A2 2 0 0 1 4 6.2z"/></svg><span class="filter-label">Filter</span><span class="filter-count"></span></button><button type="button" class="filter-clear" title="Clear filters" aria-label="Clear filters" hidden>&times;</button>`;
    nav.querySelector('.filter-btn').addEventListener('click', () => toggleSongFilterPanel(name));
    nav.querySelector('.filter-clear').addEventListener('click', () => clearSongFilter(name));
  }
  return nav;
}

function renderSongFilter(name) {
  const f = songFilterState(name);
  const count = songFilterCount(f);
  const sorted = songFilterSorts(name) && f.sort !== 'title';
  const nav = songFilterControls(name);
  if (nav) {
    nav.classList.toggle('on', count > 0 || sorted);
    nav.querySelector('.filter-count').textContent = count || '';
    nav.querySelector('.filter-clear').hidden = !(count || sorted);
  }
  // the chips under the search box
  const chips = document.querySelector(`.filter-chips[data-list="${name}"]`);
  if (chips) {
    const hasLabel = id => SONG_FILTER_HAS.find(([h]) => h === id)[1].toLowerCase();
    const items = [
      ...[...f.cat].map(c => ['cat', c, c === NO_CATEGORY ? 'No category' : c]),
      ...[...f.key].map(k => ['key', k, `Key: ${k}`]),
      ...[...f.lang].map(code => ['lang', code, languageName(code).english]),
      ...[...f.has].map(h => ['has', h, `Has ${hasLabel(h)}`]),
      ...[...f.yt].map(n => ['yt', n, n === 'None' ? 'No videos' : `Videos: ${n}`]),
    ];
    if (sorted) items.push(['sort', f.sort, `Sort: ${SONG_FILTER_SORTS.find(([s]) => s === f.sort)[1].toLowerCase()}`]);
    chips.hidden = !items.length;
    chips.innerHTML = items.map(([group, value, label]) =>
      `<button type="button" class="filter-chip sel" data-group="${group}" data-value="${escapeHtml(value)}" title="Remove">${escapeHtml(label)} <span aria-hidden="true">&times;</span></button>`).join('') +
      (items.length > 1 ? '<button type="button" class="filter-clear-all">Clear all</button>' : '');
  }
  const panel = document.getElementById(`filter_panel_${name}`);
  if (panel?.classList.contains('open')) fillSongFilterPanel(name, panel);
}

// The church's categories in the groups its "-----" dividers make: "----- Seasons" starts a group named
// Seasons, a plain "-----" one with no name. Categories songs have that aren't in the list come last.
function songCategoryGroups(songs) {
  const groups = [{ name: '', cats: [] }];
  const seen = new Set();
  for (const raw of window.songCategories || []) {
    const cat = String(raw).trim();
    const divider = cat.match(/^-{3,}\s*(.*)$/);
    if (divider) groups.push({ name: divider[1].trim(), cats: [] });
    else if (cat && !seen.has(cat)) {
      seen.add(cat);
      groups.at(-1).cats.push(cat);
    }
  }
  const missing = [...new Set(songs.flatMap(facts => facts.cats))].filter(cat => !seen.has(cat)).sort((a, b) => a.localeCompare(b));
  if (missing.length) groups.push({ name: 'Not in the category list', cats: missing });
  return groups.filter(group => group.cats.length);
}

// What drawing a list's panel needs: the songs it counts (those the search leaves) and a chip maker
function songFilterContext(name) {
  const f = songFilterState(name);
  const list = songFilterList(name);
  const songs = (list?.items || []).filter(item => !isBookExtra(item.values()['song-id']) && (!list.searched || item.found)).map(item => item.values().facts).filter(Boolean);
  const countWith = (group, test) => songs.filter(facts => songFilterPasses(f, facts, group) && test(facts)).length;
  const chip = (group, value, label, n) => `<button type="button" class="filter-chip${f[group].has(value) ? ' sel' : ''}${n === 0 && !f[group].has(value) ? ' none' : ''}" data-group="${group}" data-value="${escapeHtml(value)}" aria-pressed="${f[group].has(value)}">${escapeHtml(label)} <span class="n">${n}</span></button>`;
  const catChip = cat => chip('cat', cat, cat === NO_CATEGORY ? 'No category' : cat, countWith('cat', facts => cat === NO_CATEGORY ? !facts.cats.length : facts.cats.includes(cat)));
  return { f, list, songs, countWith, chip, catChip };
}

// The Category section below its find box: what the box finds, or the groups (small ones open at first)
function songCategoryBody(name) {
  const { f, songs, catChip } = songFilterContext(name);
  const groups = songCategoryGroups(songs);
  const find = (f.find || '').trim().toLowerCase();
  if (find) {
    const hits = groups.flatMap(group => group.cats).filter(cat => cat.toLowerCase().includes(find));
    return hits.length ? `<div class="filter-options">${hits.map(catChip).join('')}</div>` : '<p class="filter-none">No category has that in its name.</p>';
  }
  f.openGroups ||= new Map();
  return groups.map(group => {
    const chips = `<div class="filter-options">${group.cats.map(catChip).join('')}</div>`;
    if (!group.name) return `<div class="filter-group unnamed">${chips}</div>`;
    const open = f.openGroups.has(group.name) ? f.openGroups.get(group.name) : group.cats.length <= 10;
    const empty = group.cats.filter(cat => !songs.some(facts => facts.cats.includes(cat))).length;
    const picked = group.cats.filter(cat => f.cat.has(cat)).length;
    const about = [group.cats.length, empty && `${empty} with no songs`, picked && `${picked} picked`].filter(Boolean).join(' · ');
    return `<div class="filter-group"><button type="button" class="filter-group-head" data-cat-group="${escapeHtml(group.name)}" aria-expanded="${open}">${escapeHtml(group.name)} <span class="about">${about}</span><span class="arrow" aria-hidden="true">${icon(open ? 'chevron-down' : 'chevron-right')}</span></button>${open ? chips : ''}</div>`;
  }).join('');
}

// The panel's choices, each with how many songs it would leave given the other choices and the search
function fillSongFilterPanel(name, panel) {
  const { f, list, songs, countWith, chip, catChip } = songFilterContext(name);
  const section = (title, html) => html ? `<div class="filter-section"><h4>${title}</h4><div class="filter-options">${html}</div></div>` : '';
  const keys = [...new Set(songs.map(facts => facts.key).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  // Language (#90): only when the songs are in more than one, the church's usual one first
  const langs = [...new Set(songs.flatMap(factLangs))]
    .sort((a, b) => (b === churchLang()) - (a === churchLang()) || languageName(a).english.localeCompare(languageName(b).english));
  const videos = [...new Set(songs.map(facts => videoLabel(facts.yt)))].sort((a, b) => (a === 'None' ? -1 : +a) - (b === 'None' ? -1 : +b));
  const shown = list ? list.visibleItems.filter(item => !isBookExtra(item.values()['song-id'])).length : 0;
  const finding = document.activeElement?.classList.contains('filter-find') && panel.contains(document.activeElement);
  // Category: what's picked and "No category" first, then the find box, then the groups
  const picked = [...f.cat].filter(cat => cat !== NO_CATEGORY);
  const category = `<div class="filter-section"><h4>Category</h4>
      <div class="filter-options">${[...picked, NO_CATEGORY].map(catChip).join('')}</div>
      <input type="search" class="filter-find" placeholder="Find a category" aria-label="Find a category" value="${escapeHtml(f.find || '')}">
      <div class="filter-cat-body">${songCategoryBody(name)}</div></div>`;
  const scrolled = panel.scrollTop; // a redraw (a pick, or a sync change under it) keeps your place
  panel.innerHTML = `<div class="filter-grip" aria-hidden="true"></div>` + category +
    section('Key', keys.map(k => chip('key', k, k, countWith('key', facts => facts.key === k))).join('')) +
    section('Language', langs.length > 1 ? langs.map(code => chip('lang', code, languageName(code).english, countWith('lang', facts => factLangs(facts).includes(code)))).join('') : '') +
    section('Has', SONG_FILTER_HAS.map(([id, label, test]) => chip('has', id, label, countWith('has', test))).join('')) +
    section('Video links', videos.length > 1 ? videos.map(v => chip('yt', v, v, countWith('yt', facts => videoLabel(facts.yt) === v))).join('') : '') +
    (songFilterSorts(name) ? section('Sort', SONG_FILTER_SORTS.map(([id, label]) =>
      `<button type="button" class="filter-chip${f.sort === id ? ' sel' : ''}" data-sort="${id}" aria-pressed="${f.sort === id}">${label}</button>`).join('')) : '') +
    `<div class="filter-actions"><button type="button" class="btn btn-small filter-clear-all"${songFilterCount(f) || f.sort !== 'title' ? '' : ' hidden'}>Clear all</button><button type="button" class="btn btn-small filter-done">Show ${shown} song${shown === 1 ? '' : 's'}</button></div>`;
  panel.scrollTop = scrolled;
  if (finding) { // picking a found category redraws the panel: stay in the box
    const box = panel.querySelector('.filter-find');
    box.focus({ preventScroll: true });
    box.setSelectionRange(box.value.length, box.value.length);
  }
}

function songFilterPanel(name) {
  let panel = document.getElementById(`filter_panel_${name}`);
  if (!panel) {
    panel = document.createElement('div');
    panel.id = `filter_panel_${name}`;
    panel.className = 'filter-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Filter songs');
    // typing in "Find a category" redraws only what's under the box, so the box keeps its focus
    panel.addEventListener('input', e => {
      if (!e.target.classList.contains('filter-find')) return;
      songFilterState(name).find = e.target.value;
      panel.querySelector('.filter-cat-body').innerHTML = songCategoryBody(name);
    });
    panel.addEventListener('click', e => {
      const chip = e.target.closest('.filter-chip');
      const groupHead = e.target.closest('.filter-group-head');
      const f = songFilterState(name);
      if (groupHead) {
        const open = groupHead.getAttribute('aria-expanded') !== 'true';
        f.openGroups.set(groupHead.dataset.catGroup, open);
        panel.querySelector('.filter-cat-body').innerHTML = songCategoryBody(name);
        panel.querySelector(`.filter-group-head[data-cat-group="${CSS.escape(groupHead.dataset.catGroup)}"]`)?.focus({ preventScroll: true });
      } else if (chip?.dataset.sort) {
        f.sort = chip.dataset.sort;
        applySongFilter(name);
      } else if (chip) {
        const set = f[chip.dataset.group];
        set.has(chip.dataset.value) ? set.delete(chip.dataset.value) : set.add(chip.dataset.value);
        applySongFilter(name);
      } else if (e.target.closest('.filter-clear-all')) {
        clearSongFilter(name);
      } else if (e.target.closest('.filter-done')) {
        toggleSongFilterPanel(name, false);
      }
    });
    makeSheetDismissable(panel, () => toggleSongFilterPanel(name, false));
    document.body.append(panel);
  }
  return panel;
}

const songFilterPhone = () => window.matchMedia('(max-width: 39.99rem)').matches;

// A bottom sheet (.sheet, like the song filter on a phone) follows a finger pulled down and closes when let
// go far enough down or flicked, like the columns' pull-down to close; otherwise it springs back. Only from
// the sheet's top: while its content is scrolled down, a pull scrolls it back up instead.
function makeSheetDismissable(sheet, close) {
  let startY = null, startX = 0, startTime = 0, dy = 0, pulling = false;
  sheet.addEventListener('touchstart', e => {
    startY = null;
    if (!sheet.classList.contains('sheet') || e.touches.length > 1 || sheet.scrollTop > 0) return;
    startY = e.touches[0].clientY;
    startX = e.touches[0].clientX;
    startTime = Date.now();
    dy = 0;
    pulling = false;
  }, { passive: true });
  sheet.addEventListener('touchmove', e => {
    if (startY === null) return;
    dy = e.touches[0].clientY - startY;
    const dx = e.touches[0].clientX - startX;
    if (!pulling) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return; // not decided yet
      if (dy <= 0 || Math.abs(dx) > Math.abs(dy)) { startY = null; return; } // a scroll up, or sideways
      pulling = true;
      sheet.style.transition = 'none'; // it follows the finger
    }
    if (e.cancelable) e.preventDefault();
    sheet.style.transform = `translateY(${Math.max(dy, 0)}px)`;
  }, { passive: false });
  const letGo = () => {
    if (startY === null || !pulling) { startY = null; return; }
    startY = null;
    const flicked = dy > 40 && Date.now() - startTime < 250;
    sheet.style.removeProperty('transition'); // slides the rest of the way down, or back up
    sheet.style.removeProperty('transform');
    if (flicked || dy > Math.min(120, sheet.offsetHeight / 3)) close();
  };
  sheet.addEventListener('touchend', letGo);
  sheet.addEventListener('touchcancel', () => { dy = 0; letGo(); });
}

function toggleSongFilterPanel(name, open) {
  const panel = songFilterPanel(name);
  open ??= !panel.classList.contains('open');
  document.querySelectorAll('.filter-panel.open').forEach(other => { if (other !== panel) toggleSongFilterPanel(other.id.replace('filter_panel_', ''), false); });
  const button = document.querySelector(`.song-filter[data-list="${name}"] .filter-btn`);
  let scrim = document.getElementById('filter_scrim');
  if (!scrim) {
    scrim = document.createElement('div');
    scrim.id = 'filter_scrim';
    scrim.addEventListener('click', () => document.querySelectorAll('.filter-panel.open').forEach(p => toggleSongFilterPanel(p.id.replace('filter_panel_', ''), false)));
    document.body.append(scrim);
  }
  button?.setAttribute('aria-expanded', open);
  if (!open) {
    panel.classList.remove('open');
    scrim.classList.remove('open');
    return;
  }
  fillSongFilterPanel(name, panel);
  const phone = songFilterPhone();
  panel.classList.toggle('sheet', phone);
  panel.style.top = panel.style.left = panel.style.width = '';
  if (!phone && button) { // drop down under the button, over the list it filters, as wide as that list's column
    const r = button.getBoundingClientRect();
    const column = (button.closest('.subcolumn') || button.closest('.column'))?.getBoundingClientRect();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const width = Math.min(24 * rem, Math.max(18 * rem, (column?.width || window.innerWidth) - 16), window.innerWidth - 16);
    panel.style.width = `${width}px`;
    panel.style.top = `${r.bottom + 6}px`;
    panel.style.left = `${Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8))}px`;
  }
  scrim.classList.toggle('open', phone);
  requestAnimationFrame(() => panel.classList.add('open'));
  panel.querySelector('.filter-chip, button')?.focus({ preventScroll: true });
}

// Close an open panel: Esc, a click outside it (on desktop), a new screen or a resize
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  document.querySelectorAll('.filter-panel.open').forEach(panel => {
    const name = panel.id.replace('filter_panel_', '');
    toggleSongFilterPanel(name, false);
    document.querySelector(`.song-filter[data-list="${name}"] .filter-btn`)?.focus();
  });
});
document.addEventListener('pointerdown', e => {
  if (e.target.closest('.filter-panel, .filter-btn, #filter_scrim')) return;
  document.querySelectorAll('.filter-panel.open:not(.sheet)').forEach(panel => toggleSongFilterPanel(panel.id.replace('filter_panel_', ''), false));
});
// A new screen closes any panel; a resize only the desktop dropdown (placed by the button), since on phones
// the keyboard opening for "Find a category", or the toolbar hiding, resizes the page under the sheet
window.addEventListener('hashchange', () =>
  document.querySelectorAll('.filter-panel.open').forEach(panel => toggleSongFilterPanel(panel.id.replace('filter_panel_', ''), false)));
window.addEventListener('resize', () =>
  document.querySelectorAll('.filter-panel.open:not(.sheet)').forEach(panel => toggleSongFilterPanel(panel.id.replace('filter_panel_', ''), false)));
// The chips under the search box: × takes one away, "Clear all" takes them all
document.addEventListener('click', e => {
  const row = e.target.closest('.filter-chips[data-list]'); // only the Filter's own chip rows (#90)
  if (!row) return;
  const name = row.dataset.list;
  const chip = e.target.closest('.filter-chip');
  if (chip) {
    const f = songFilterState(name);
    if (chip.dataset.group === 'sort') f.sort = 'title';
    else f[chip.dataset.group].delete(chip.dataset.value);
    applySongFilter(name);
  } else if (e.target.closest('.filter-clear-all')) {
    clearSongFilter(name);
  }
});
function dataxInBookUpdate(song, remove = false) {
   const songId = song.getAttribute('data-song-id');

   // Skip section headers and readings
   if (isBookExtra(songId)) {
     return;
   }

   const songElement = document.querySelector(`#songListEdit li[data-song-id="${songId}"]`);
   if (!songElement) {
     return;
   }

   let currentCount = parseInt(songElement.getAttribute('data-xInBook')) || 0;
   let newCount = remove ? currentCount - 1 : currentCount + 1;

   if (newCount <= 0) {
     songElement.removeAttribute('data-xInBook');
     songElement.removeAttribute('title');
   } else {
     songElement.setAttribute('data-xInBook', newCount);
     songElement.title = newCount === 1 ? 'Already in this songbook' : `In this songbook ${newCount} times`; // what the number means
   }
 }

function editHash(e) {
  e.preventDefault();
  if (e.target.closest('.status-btn')) return; // its own click changes the status (addBookRowButtons)
  const extra = this.getAttribute('data-song-id');
  if (extra === 'reading') { // its verses open on the right, as a song's editor does; its pencil and box still change it
    // not "New Reading" in "Add songs" (a click there adds it), nor a new row whose verses aren't typed yet
    const href = this.querySelector('a')?.getAttribute('href');
    const ref = href ? refFromLink(href.replace(/^.*&r-/, '')) : '';
    if (this.closest('#songbook_edit_togglesongs') || !ref || ref === 'New Reading') return;
    if (!e.target.closest('button, input, textarea')) location.hash = href.replace(/^.*#/, '').replace(window.songbook._id, window.songbook._id + '?edit');
    return;
  }
  if (isBookExtra(extra)) return; // a section: nothing to open (its pencil changes it)
  if(window.innerWidth <= 1150 && !document.body.classList.contains('song') && e.target.closest('#songbook_edit_togglesongs')) {
    return;  //we're not popping open edit song from the add song window.
  }
  if (e.target.closest('button, input, textarea, .commentsContainer')) return; // a row's own buttons (its trash can) and its comments do their own thing
  const href = this.querySelector('a')?.getAttribute('href'); // the row's link, wherever on the row the click was
  if (href) location.hash = href.replace(/^.*#/,'').replace(window.songbook._id, window.songbook._id+'?edit');
}
function bind_songbook_edit(song){
  song.addEventListener('click', editHash, false);
}

// ---- Dragging to reorder, with SortableJS (Sortable.min.js) ----
// The same for every list: with a mouse a drag starts right away; with a finger, after holding still for a
// moment, so a quick swipe is still a scroll.
const SORTABLE_DRAG = {
  // a row picked up (held long enough) until it's let go: the side panels' swipe stays out of the way
  onChoose() { window.sortableHolding = true; },
  onUnchoose() { window.sortableHolding = false; },
  // touch and mouse events, not pointer events: with pointer events, a scroll that the browser takes over
  // leaves SortableJS stuck, and the row scrolled over ignores the next press-and-hold
  supportPointer: false,
  animation: 150,
  delay: 200,              // ms to hold before a finger drags
  delayOnTouchOnly: true,
  touchStartThreshold: 6,  // px a finger can wander while holding; more is a scroll
  fallbackTolerance: 3,
  ghostClass: 'sortable-ghost',
  chosenClass: 'sortable-chosen',
  dragClass: 'sortable-drag',
};
// Chrome on Android opens its link menu ("Open in new tab") on a long press, which takes the finger away
// from the drag. Not while a row is picked up; a tap still opens the song, and a mouse's right-click still
// gets its menu (a mouse never picks a row up by holding).
document.addEventListener('contextmenu', (e) => { if (window.sortableHolding) e.preventDefault(); }, true);
// The dragged row: a short highlight once it lands, and on screen
function landed(row) {
  scrollIntoViewIfNeed(row);
  setTimeout(() => flash(row), 200);
}
// A short highlight that fades: on a song row's pill (its link), the shape it has while dragged; else the box
function flash(row) {
  const pill = row.querySelector(':scope > a') || row;
  pill.classList.add('highlightBg');
  setTimeout(() => pill.classList.remove('highlightBg'), 3000);
}
// While a song is held, the song column (or the empty column, with no song open) is a place to drop it to
// open it. The browser's own drop does this with a mouse (sortable.js); with a finger, where it let go.
function dragViewStart(evt) {
  const id = evt.item.getAttribute('data-song-id');
  window.draggedSongId = id && !isBookExtra(id) ? id : null;
  if (!window.draggedSongId) return;
  document.getElementById(document.body.classList.contains('song') ? 'song' : 'column-filler').classList.add('dropHere');
}
// Was the song let go over the song column, to open it? (The browser's drop said so, or a finger let go there.)
function droppedToOpen(evt) {
  if (window.songDropOpened) return true;
  const e = evt.originalEvent;
  const point = e?.changedTouches?.[0] || (e && /^(pointer|touch)/.test(e.type) ? e : null);
  return !!(point && window.draggedSongId && document.elementFromPoint(point.clientX, point.clientY)?.closest('.dropHere'));
}
// Put a row back where it was picked up: on the way to the song column it may have passed over a list,
// and SortableJS moves a row into whatever list it's over
function putRowBack(evt) {
  evt.item.remove();
  evt.from.insertBefore(evt.item, evt.from.children[evt.oldIndex] || null);
}
function dragViewEnd(evt) {
  if (droppedToOpen(evt) && !window.songDropOpened) openDroppedSong(window.draggedSongId); // a finger's drop
  document.querySelector('.dropHere')?.classList.remove('dropHere');
  window.draggedSongId = null;
  window.songDropOpened = false;
}
function openDroppedSong(songId) {
  location.hash = `${location.hash.replace('#', '').split('&')[0]}&${songId}`;
}
// A song that's open while its row is moved or added in the editor follows it, as it always has
function openMovedSong(row) {
  if (!/&s-/.test(location.hash)) return;
  const href = row.querySelector('a')?.getAttribute('href') || '';
  const hash = href.replace(/^.*#/, '#').replace(window.songbook._id, window.songbook._id + '?edit');
  if (/&s-/.test(hash)) location.hash = hash;
}
// The trash button, and the pencil for a section, on a row in the book being edited. A song's row also gets
// its status as a button in front of its name (UX audit #15): shown while "Song Status" is on, a click moves it
// on, ~ new → ✓ approved → ✗ rejected → ~ new.
function addBookRowButtons(row) {
  if (row.getAttribute('data-song-id') === 'section') add_edit_pencil(row, () => editSection(row));
  if (row.getAttribute('data-song-id') === 'reading') add_edit_pencil(row, () => editReading(row));
  if (!isBookExtra(row.getAttribute('data-song-id')) && !row.querySelector(':scope > .status-btn')) {
    const statusBtn = document.createElement('button');
    statusBtn.type = 'button';
    statusBtn.className = 'status-btn';
    statusBtn.addEventListener('click', e => {
      e.stopPropagation(); // not the row's click, which opens the song
      cycleStatus(row);
    });
    row.prepend(statusBtn);
    labelStatusButton(row);
  }
  addVideoChip(row); // which video it plays when the songbook plays (#152)
  const deleteButton = document.createElement('button');
  deleteButton.innerHTML = icon('trash');
  deleteButton.title = 'Take out of the songbook';
  deleteButton.setAttribute('aria-label', 'Take out of the songbook');
  deleteButton.addEventListener('click', () => {
    dataxInBookUpdate(row, true);
    scaleRemove(row);
  });
  row.appendChild(deleteButton);
}
// A new row for the book, copied from a row in "Add songs" (a click or a drag adds one)
function newBookRow(adderRow) {
  const row = adderRow.cloneNode(true);
  row.removeAttribute('data-xInBook');
  row.classList.remove('sortable-chosen', 'sortable-ghost', 'sortable-drag');
  row.removeAttribute('style');
  bind_songbook_edit(row);
  dataxInBookUpdate(row);
  addBookRowButtons(row);
  row.setAttribute('data-song-status', 'n');
  // a new reading asks for its verses once it's in the book, and comes back out if none are given
  if (row.getAttribute('data-song-id') === 'reading') setTimeout(() => editReading(row, true));
  return row;
}

// A reading opens in the song column, as a song does (#157): its verses in the church's translation, under
// its reference. Its link is #<book>&r-<reference>.
// translation: the Bible to read it in when the link names one (a verse the Bible's search found in the KJV opens
// in the KJV, #160). In the Bible songbook a chip in its header, right of the title, says which is showing and opens
// a menu of the others (#173); anywhere else the heading says which when it isn't the church's.
// Switching a chapter to another translation (or to the next chapter) keeps the one on screen until the new
// verses are ready, and only then swaps them in, so there's no flash of "Loading…" with the buttons gone. If
// they take longer than READING_WAIT_MS (downloading), "Loading…" shows after all, so a tap never looks ignored.
const READING_WAIT_MS = 300;
let readingRuns = 0;

// A chapter's buttons to the chapter before and after float at the bottom while it's read (#173, style.css
// .reading-near). So they don't sit on the verses you're reading, they step away while you scroll down and
// come back as soon as you scroll up, or a moment after you stop. Set up once on the song's column.
const NEAR_BACK_MS = 700;
function floatNear(scroller) {
  if (!scroller || scroller.dataset.floatNear) return;
  scroller.dataset.floatNear = '1';
  let last = scroller.scrollTop, timer = null;
  scroller.addEventListener('scroll', () => {
    const nav = scroller.querySelector('.reading-near');
    const down = scroller.scrollTop - last;
    last = scroller.scrollTop;
    if (!nav) return;
    if (down > 2) nav.classList.add('away');
    else if (down < -2) nav.classList.remove('away');
    clearTimeout(timer);
    timer = setTimeout(() => nav.classList.remove('away'), NEAR_BACK_MS);
  }, { passive: true });
}
async function showReading(ref, translation) {
  const content = document.querySelector('#song .content');
  const mine = ++readingRuns;
  // it exports on its own, as a song does (its verses as a one-reading PDF); nothing to edit or delete here
  document.querySelector('#song .float-menu').innerHTML = `
    <a class="float-menu-item" href="${escapeHtml(readingLink(ref))}?export"><span class="float-menu-icon">${icon('export')}</span>Export</a>
    <span class="float-menu-item float-menu-toggle"><button type="button" class="float-menu-icon" aria-label="Actions" title="Actions: export">${icon('plus')}</button></span>`;
  const shown = content.querySelector('.reading-card'); // a reading already on screen, kept while this one loads
  const card = document.createElement('div');
  card.innerHTML = `
    <section class="song-card reading-card" data-ref="${escapeHtml(ref)}">
      <div class="column_header">
        <div class="title">
          <h3 class="song-title"><a class="title_link">${icon('book')} <span class="reading-ref">${escapeHtml(ref)}</span></a></h3>
          <span class="buttonsRight"><span class="fsButton" role="button" tabindex="0" onkeydown="if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.click(); }" aria-label="Full width" title="Full width" onclick="toggleFullscreen(this)"></span></span>
        </div>
      </div>
      <song><div class="reading-text">Loading…</div></song>
    </section>`;
  const box = card.querySelector('.reading-text');
  const right = card.querySelector('.buttonsRight'); // its header's buttons, kept a hold of: putIn moves them
  // Still this reading's turn: no other reading opened since, and no song took the column (this reading is
  // still on the page, or before it's put in, the one it replaces is)
  let placed = false;
  const stillMine = () => mine === readingRuns && (placed ? box.isConnected : !shown || shown.isConnected);
  const putIn = () => {
    if (placed || !stillMine()) return;
    content.replaceChildren(...card.childNodes);
    placed = true;
    // Another translation of the same verses keeps the place being read; other verses start at the top
    const scroller = content.closest('.subcolumn');
    if (shown && shown.dataset.ref !== ref && scroller) scroller.scrollTop = 0;
  };
  if (shown) setTimeout(putIn, READING_WAIT_MS);
  else putIn();
  window.readingShown = { ref }; // its Export makes the PDF in the translation on screen
  try {
    const church = await churchBible();
    const passage = await Bible.passage(ref, translation || church);
    // another reading (or this one in another translation) opened while these verses loaded: leave it be
    if (!stillMine()) return;
    putIn();
    const t = passage.translation;
    const inBible = window.songbook?._id === 'sb-bible';
    // In the Bible, the chapters before and after this one (#173): buttons under its verses, and the swipe on a
    // phone. Each is a link like any chapter's, in the translation on screen; a search's verses stay listed.
    const near = {};
    if (inBible) {
      const linkTo = other => other && readingLink(other) + (t.id === church ? '' : '?' + t.id);
      near.before = linkTo(BibleList.nearChapter(ref, true));
      near.after = linkTo(BibleList.nearChapter(ref, false));
    }
    window.readingShown = { ref, translation: t.id, near };
    const buttons = inBible && Bible.translations().length > 1;
    if (t.id !== church && !buttons) content.querySelector('.reading-ref').textContent = `${ref} · ${t.id}`;
    const vs = passage.verses;
    const chapters = new Set(vs.map(v => v.book + v.chapter)).size > 1; // then each chapter's first verse says which
    box.innerHTML = vs.map((v, i) => {
      const num = chapters && (i === 0 || v.chapter !== vs[i - 1].chapter) ? `${v.chapter}:${v.verse}` : v.verse;
      return `<p data-book="${v.book}" data-chapter="${v.chapter}" data-verse="${v.verse}"><sup>${num}</sup> ${escapeHtml(v.text)}</p>`;
    }).join('')
      + `<p class="reading-credit">${escapeHtml(t.credit)}</p>`;
    if (near.before || near.after) {
      // its name as the list says it, "John 4"; a book with one chapter is just its name ("Jude", not "Jude 1-25")
      const name = link => escapeHtml(refFromLink(link.replace(/^.*&r-/, '').replace(/\?.*$/, '')).replace(/ 1-\d+$/, ''));
      box.insertAdjacentHTML('beforeend', `<nav class="reading-near" aria-label="Chapters">
        ${near.before ? `<a class="btn reading-before" href="${escapeHtml(near.before)}" title="${name(near.before)}, the chapter before" aria-label="${name(near.before)}, the chapter before">${icon('chevron-right')}</a>` : '<span></span>'}
        ${near.after ? `<a class="btn" href="${escapeHtml(near.after)}" title="${name(near.after)}, the chapter after" aria-label="${name(near.after)}, the chapter after">${icon('chevron-right')}</a>` : ''}
      </nav>`);
      floatNear(content.closest('.subcolumn'));
    }
    if (buttons) {
      // the same chapter in another translation: a chip in the header saying which is showing, "BSB ▾", in reach
      // while a long chapter is read (#173). It opens a menu like a song's versions (db.js openChipMenu); the
      // church's adds nothing to the link.
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'filter-chip reading-translation';
      chip.title = `${t.name}. Read it in another translation`;
      chip.setAttribute('aria-haspopup', 'menu');
      chip.setAttribute('aria-expanded', 'false');
      chip.setAttribute('aria-controls', 'version_menu');
      chip.innerHTML = `${escapeHtml(t.id)}<span class="chevron" aria-hidden="true"></span>`;
      chip.onclick = () => {
        if (versionMenu?.pill === chip) { closeVersionMenu(true); return; }
        openChipMenu(chip, {
          label: 'Translation',
          fill: menu => {
            menu.innerHTML = Bible.translations().map(other => `<button type="button" role="menuitemradio" tabindex="-1"
                aria-checked="${other.id === t.id}" data-version="${escapeHtml(other.id)}">
                <span class="am-icon" aria-hidden="true">${other.id === t.id ? icon('check') : ''}</span>${escapeHtml(other.id)} · ${escapeHtml(other.name)}</button>`).join('');
          },
          pick: id => {
            BibleList.pick(id === church ? null : id); // and the next chapter opens in it too
            location.hash = readingLink(ref) + (id === church ? '' : '?' + id);
          },
        });
      };
      right.prepend(chip); // before full width
    }
    // ▶ Listen, before the chip, when the church listens along with a recording that reads these verses (#173)
    const place = ({ book, chapter, verse }) => ({ book, chapter, verse });
    window.readingShown.first = vs.length ? place(vs[0]) : null;
    window.readingShown.last = vs.length ? place(vs.at(-1)) : null;
    window.readingShown.inBible = inBible;
    showListen(right);
    listenAlong(window.readingShown); // a recording playing comes along to this chapter
    highlightText(); // the search box's words, marked in the verses as in a song
  } catch (err) {
    if (!stillMine()) return;
    putIn();
    box.textContent = navigator.onLine ? (err.message || String(err)) : "These verses aren't saved on this device yet. Connect to the internet to load them.";
  }
}
// A verse found by the Bible's search (#160) opens its whole chapter, scrolled to that verse and lit for a moment.
// Only the reading's own scroller moves: scrollIntoView also moved the page, which slid the columns on a phone.
function showVerse(verse) {
  const p = document.querySelector(`#song .reading-text p[data-verse="${Number(verse)}"]`);
  if (!p) return;
  centerVerse(p);
  p.classList.add('verse-picked');
  setTimeout(() => p.classList.remove('verse-picked'), 2500);
}
// A verse in the middle of the reading's own scroller (smooth: glide there, as listening moves from verse to verse)
function centerVerse(p, smooth) {
  let scroller = p.parentElement;
  while (scroller && scroller !== document.body
    && !(scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) {
    scroller = scroller.parentElement;
  }
  if (!scroller || scroller === document.body) return;
  const top = p.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
  scroller.scrollTo({ top: top - (scroller.clientHeight - p.offsetHeight) / 2, behavior: smooth ? 'smooth' : 'instant' });
}

// ---- Listening along with a recorded reading (#173, recordings.js) ----
// A church that turned on a recording in Admin gets ▶ Listen in a chapter's header (or a songbook reading's),
// before the translation chip. It plays the reading in the player from where these verses start ("Chapter 3"),
// and while it plays the verse being read is lit and kept in view. Scrolling yourself stops that, and "Follow
// along" at the bottom starts it again. In the Bible, when the reader goes on to the next chapter the page turns
// too, if you're still on the chapter being read, and at the end of a day's video the player goes on into the next
// day's. It works the other way as well: open another chapter (its arrows, a swipe, the list) and the reader goes
// there with you, and a tap on a verse moves the reader to it. A songbook's reading stops at its last verse, and
// opening the Bible to look something up doesn't take it away. More than one recording on: Listen opens a menu.
const listen = { following: true, at: '', stopAfter: null, timer: null };

// The Listen button for the reading on screen (window.readingShown), put before the header's other buttons
async function showListen(right) {
  const run = showListen.runs = (showListen.runs || 0) + 1; // asked again meanwhile (a setting changed): the newer one draws it
  right.querySelector('.reading-listen')?.remove();
  const shown = window.readingShown;
  const ids = window.churchRecordingIds || await churchRecordings();
  if (!ids.length || !shown?.first || window.readingShown !== shown) return;
  const found = [];
  for (const id of ids) {
    try {
      const rec = await Recordings.get(id);
      const { book, chapter, verse } = shown.first;
      if (rec && await Recordings.start(id, book, chapter, verse)) found.push(rec);
    } catch (err) {} // offline, or a recording that's gone: no button for it
  }
  if (!found.length || run !== showListen.runs || window.readingShown !== shown || !right.isConnected) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'filter-chip reading-listen';
  button.innerHTML = `${icon('play')} Listen`;
  if (found.length === 1) {
    button.title = `Listen: ${found[0].name}, read by ${found[0].by}`;
    button.onclick = () => listenTo(found[0].id);
  } else {
    button.title = 'Listen to a recording of it';
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', 'version_menu');
    button.onclick = () => {
      if (versionMenu?.pill === button) { closeVersionMenu(true); return; }
      openChipMenu(button, {
        label: 'Recording',
        fill: menu => {
          menu.innerHTML = found.map(rec => `<button type="button" role="menuitem" tabindex="-1" data-version="${escapeHtml(rec.id)}">
              <span class="am-icon" aria-hidden="true">${icon('play')}</span>${escapeHtml(rec.name)} · ${escapeHtml(rec.by)}</button>`).join('');
        },
        pick: id => listenTo(id),
      });
    };
  }
  right.prepend(button);
}
// A recording turned on or off in Admin: the reading on screen gets its Listen button, or loses it
function refreshListen() {
  const right = document.querySelector('#song .reading-card .buttonsRight');
  if (right && window.readingShown?.first) showListen(right);
}

// A chapter's name as the Bible list writes it ("Psalm 23", "Jude"), and its address there
function chapterName(book, chapter) {
  const b = Bible.books().find(x => x.id === book);
  return b ? BibleList.chapterRef(b, chapter).replace(/ 1-\d+$/, '') : `${book} ${chapter}`;
}
function chapterLink(book, chapter) {
  const b = Bible.books().find(x => x.id === book);
  return `#${BibleList.ID}&r-${refInLink(BibleList.chapterRef(b, chapter))}`;
}

// ▶ Listen: the reading on screen, in the player. A chapter read across two days' videos goes on in the next one.
async function listenTo(id) {
  const shown = window.readingShown;
  const { book, chapter, verse } = shown.first;
  const end = shown.inBible ? lastVerse(book, chapter) : `${shown.last.book} ${shown.last.chapter}:${shown.last.verse}`;
  let items;
  try {
    items = await recordingItems(id, await Recordings.start(id, book, chapter, verse), end, location.hash);
  } catch (err) {
    notyf.error("Couldn't load the recording. Check the internet and try again.");
    return;
  }
  if (!items) return;
  // a songbook's reading stops after its last verse; a chapter of the Bible plays on
  listen.stopAfter = shown.inBible ? null : end;
  listen.following = true;
  listen.at = '';
  logData('bible-listen', `${id} ${book} ${chapter}:${verse}`); // analytics: which chapters people listen to
  playSongNow(items, true);
  listen.timer ||= setInterval(followListen, 250);
}
// A chapter's last verse, "JHN 3:36"
function lastVerse(book, chapter) {
  return `${book} ${chapter}:${Bible.books().find(b => b.id === book).verses[chapter - 1]}`;
}
// The player's list for a recording from one spot on (from: Recordings.start or find): that video, and the next
// day's too when the reading's last verse (end, "JHN 3:36") isn't in it. Null if the recording doesn't read it.
// A tap on the player's title opens hash: the songbook's reading it was started from, or else the chapter.
// Each item knows if it's the Bible's (⏮ ⏭ go by chapter) or a songbook's reading (begin and end: its first and
// last verses, so ⏮ starts it over and it stops after its end).
async function recordingItems(id, from, end, hash, begin) {
  const rec = await Recordings.get(id);
  if (!rec || !from) return null;
  const group = ++playerGroup;
  const [book, cv] = from.video.refs[from.i].split(' ');
  const chapter = Number(cv.split(':')[0]);
  const inBible = isBibleHash(hash);
  const item = ({ video, at }) => ({
    id: video.v, start: at, recording: id, group, book: rec.name, inBible, begin: begin || from.video.refs[from.i], end,
    songTitle: chapterName(book, chapter), songHash: hash || chapterLink(book, chapter),
    title: `${video.title}, read by ${rec.by}`, words: `${rec.by} ${video.title}`, found: false, canEdit: false,
  });
  const items = [item(from)];
  if (!from.video.refs.includes(end)) { // the reading ends in the next day's video
    const next = await Recordings.after(id, from.video.v);
    if (next) items.push(item(next));
  }
  return items;
}
// No address, or one in the Bible: a chapter of the Bible, not a songbook's reading
function isBibleHash(hash) {
  return !hash || hash.startsWith(`#${BibleList.ID}&`);
}

// The recording in the player, while it's open: its item in the list, or null (a song playing, or none)
function listeningItem() {
  const item = queueItem();
  return item?.recording && !document.getElementById('playerDock').hidden && window.player?.getPlayerState ? item : null;
}
// Moves the reader to a spot (from: Recordings.start or find) and keeps playing, or stays paused if it was.
// The page follows along again from there. The reading it's for: the Bible (no hash), or a songbook's (hash: its
// address there; begin and end: its first and last verses, and it stops after end).
async function moveListen(from, { end, hash = null, begin } = {}) {
  const item = listeningItem();
  if (!item || !from) return;
  const state = window.player.getPlayerState(); // 1 playing, 2 paused, 3 loading more of it
  const ref = from.video.refs[from.i];
  const [book, cv] = ref.split(' ');
  const [chapter, verse] = cv.split(':').map(Number);
  listen.stopAfter = hash ? end : null; // a songbook's reading stops after its last verse (again, if it already did)
  listen.following = true;
  listen.at = '';
  if (from.video.v === item.id && [1, 2, 3].includes(state)) {
    window.player.seekTo(from.at, true); // the same video: just a jump (a paused one stays paused)
    // the recording in the list now stands for this reading: how ⏮ ⏭ go (its next day's video too), and the title
    // and link of the one that's on (a next day's video waiting in Up next keeps its own chapter's)
    const reading = { inBible: isBibleHash(hash), begin: begin || ref, end, ...(hash ? { songHash: hash } : {}) };
    playerQueue.items.forEach(other => { if (other.group === item.group) Object.assign(other, reading); });
    Object.assign(item, { songTitle: chapterName(book, chapter), songHash: hash || chapterLink(book, chapter) });
    showPlayerQueue();
  } else {
    // another day's video (or one that hasn't started yet): it takes the recording's place in the list
    const items = await recordingItems(item.recording, from, end, hash, begin);
    if (!items || listeningItem() !== item) return; // closed, or something else put on, meanwhile
    playSongNow(items, state === 1 || state === 3);
  }
  showListenVerse({ book, chapter, verse }); // lit now, even while paused
}
// In the Bible the reader reads on into the next day's video: once a day's video plays, the next day's is put
// after it in the list, so the player goes on to it when this one ends (and the page turns with it). Not with
// songs lined up after it in Up next: they play when this day's video ends.
async function listenOnward(item) {
  if (!item.inBible) return;
  const at = playerQueue.items.indexOf(item);
  if (linedUpAfter(item) >= 0) { // songs lined up since: a next day put in already makes way for them
    if (playerQueue.items[at + 1]?.nextDay && playerQueue.items[at + 1].group === item.group) {
      playerQueue.items.splice(at + 1, 1);
      showPlayerQueue();
    }
    return;
  }
  if (item.onward) return;
  item.onward = true; // asked once
  if (playerQueue.items[at + 1]?.group === item.group) return; // already there (a chapter read over two days)
  let added;
  try {
    const next = await Recordings.after(item.recording, item.id);
    [added] = (next && await recordingItems(item.recording, next, next.video.refs.at(-1))) || [];
  } catch (err) {
    item.onward = false; // offline: asked again
    return;
  }
  const now = playerQueue.items.indexOf(item);
  if (!added || now < 0 || playerQueue.items[now + 1]?.group === item.group) return; // gone meanwhile, or put there
  added.group = item.group; // one recording: moving the reader or Listen again takes both out together
  added.nextDay = true; // put in only to read on: it makes way for songs lined up later
  playerQueue.items.splice(now + 1, 0, added);
  showPlayerQueue();
}
// In the Bible, another chapter opened while a recording of the Bible plays (its arrows, a swipe, the list): the
// reader goes there too, from the chapter's start. Not when the page turned because the reader got there first,
// and not a songbook's reading that's playing (looking something up in the Bible doesn't take it away).
async function listenAlong(shown) {
  const item = listeningItem();
  if (!item?.inBible || !shown?.inBible || !shown.first) return;
  const { book, chapter } = shown.first;
  const at = Recordings.verseAt(item.recording, item.id, window.player.getCurrentTime());
  const reading = at ? `${at.book} ${at.chapter}` : item.songTitle === chapterName(book, chapter) && `${book} ${chapter}`;
  if (reading === `${book} ${chapter}`) return;
  let from;
  try {
    from = await Recordings.start(item.recording, book, chapter, 1);
  } catch (err) { return; } // offline: the reader stays where it was
  if (window.readingShown !== shown) return; // already on to another chapter
  moveListen(from, { end: lastVerse(book, chapter) });
}
// The chapter of the Bible on screen, { book, chapter }, or null (a song open, or a songbook's reading)
function bibleChapterShown() {
  const shown = window.readingShown;
  if (!shown?.inBible || !shown.first || !location.hash.startsWith(`#${BibleList.ID}&r-`)) return null;
  return shown.first;
}
// The chapter before or after one (step -1 or 1), { book, chapter }, going on into the next book; null past the ends
function stepChapter(book, chapter, step) {
  const books = Bible.books();
  const n = books.findIndex(b => b.id === book);
  if (chapter + step >= 1 && chapter + step <= books[n].chapters) return { book, chapter: chapter + step };
  const other = books[n + step];
  return other ? { book: other.id, chapter: step > 0 ? 1 : other.chapters } : null;
}
// ⏮ ⏭ while a recording is on. In the Bible they go by chapter: ⏭ to the next one, and ⏮ back to the start of
// this one, or to the chapter before when this one has only just started (the first few seconds). The page turns
// too when it's on the chapter being read, like the chapter arrows. But with songs lined up after it in Up next,
// ⏭ goes on to them, as for any video. A songbook's reading: ⏮ starts it over, and ⏭ goes on to what's next in
// the list, as for a song. A paused reader stays paused.
// True when this took care of the button.
function listenStep(step) {
  const item = listeningItem();
  if (!item || (!item.inBible && step > 0)) return false;
  if (step > 0) {
    let after = linedUpAfter(item);
    if (after >= 0) {
      // to the first song lined up. The recording's videos after this one, not played, are taken out, so ⏮ from the
      // song comes back to this one, not to a day nobody heard.
      for (let i = after - 1, at = playerQueue.items.indexOf(item); i > at; i--) {
        if (playerQueue.items[i].group === item.group) { playerQueue.items.splice(i, 1); after--; }
      }
      playQueueAt(after, true);
      return true;
    }
  }
  listenStepTo(item, step);
  return true;
}
// Where something lined up after a recording starts (a song in Up next, not the recording's own next day), or -1
function linedUpAfter(item) {
  const items = playerQueue.items;
  for (let i = items.indexOf(item) + 1; i > 0 && i < items.length; i++) {
    if (items[i].group !== item.group && playable(items[i])) return i;
  }
  return -1;
}
async function listenStepTo(item, step) {
  const id = item.recording;
  try {
    if (!item.inBible) { // a songbook's reading, from its first verse again, stopping after its last
      const [book, cv] = item.begin.split(' ');
      const [chapter, verse] = cv.split(':').map(Number);
      moveListen(await Recordings.start(id, book, chapter, verse), { end: item.end, hash: item.songHash, begin: item.begin });
      return;
    }
    const seconds = window.player.getCurrentTime();
    const here = Recordings.chapterAt(id, item.id, seconds);
    if (!here) return;
    const start = await Recordings.start(id, here.book, here.chapter, 1);
    const into = start?.video.v === item.id ? seconds - start.at : Infinity; // seconds since it started
    const to = step < 0 && into > 3 ? here : stepChapter(here.book, here.chapter, step);
    if (!to) return; // before Genesis 1, or after Revelation 22
    const from = to === here ? start : await Recordings.start(id, to.book, to.chapter, 1);
    if (!from) {
      notyf.info(`The recording doesn't read ${chapterName(to.book, to.chapter)}.`);
      return;
    }
    if (listeningItem() !== item) return; // closed, or something else put on, meanwhile
    const shown = bibleChapterShown();
    if (to !== here && shown?.book === here.book && shown?.chapter === here.chapter) {
      // the page turns, and listenAlong (when the chapter is on screen) has the reader start it
      const translation = location.hash.match(/\?(\w+)$/)?.[1];
      location.hash = chapterLink(to.book, to.chapter) + (translation ? '?' + translation : '');
      return;
    }
    moveListen(from, { end: lastVerse(to.book, to.chapter) });
  } catch (err) {} // offline: the reader stays where it was
}
// A tap on a verse while a recording is on: the reader goes to that verse. Not a tap that ends selecting words
// to copy, or one on a link or button.
document.addEventListener('click', async event => {
  const p = event.target.closest?.('#song .reading-text p[data-verse]');
  const item = p && listeningItem();
  if (!item || event.target.closest('a, button') || String(window.getSelection?.() || '').trim()) return;
  const { book, chapter, verse } = p.dataset;
  let from;
  try {
    from = await Recordings.find(item.recording, `${book} ${chapter}:${verse}`, item.id);
  } catch (err) { return; }
  if (!from) {
    notyf.info(`The recording doesn't read ${chapterName(book, Number(chapter))}:${verse}.`);
    return;
  }
  // the reading tapped in: a songbook's (it stops after its last verse, again if it already did), or the Bible's
  const shown = window.readingShown;
  const ref = v => `${v.book} ${v.chapter}:${v.verse}`;
  moveListen(from, shown?.inBible || !shown?.first ? { end: lastVerse(book, Number(chapter)) }
    : { end: ref(shown.last), hash: location.hash, begin: ref(shown.first) });
});

// Four times a second while a recording plays: the verse being read, lit and in view
function followListen() {
  const item = queueItem();
  const dock = document.getElementById('playerDock');
  document.documentElement.classList.toggle('listening', !!listeningItem()); // verses can be tapped (a pointer)
  if (!playerQueue.items.some(other => other.recording)) { // the player closed, or no recording in it now: stop asking
    clearInterval(listen.timer);
    listen.timer = null;
    return;
  }
  if (!item?.recording || dock.hidden || window.player?.getPlayerState?.() !== 1) return;
  if (window.player.getVideoData?.().video_id !== item.id) return; // the next video still loading
  listenOnward(item);
  const at = Recordings.verseAt(item.recording, item.id, window.player.getCurrentTime());
  if (!at) return;
  const key = `${at.book} ${at.chapter}:${at.verse}`;
  if (key !== listen.at) {
    const before = listen.at;
    listen.at = key;
    if (listen.stopAfter) {
      // a songbook's reading is over: the player stops there, ready to go on if ▶ is pressed again
      if (before === listen.stopAfter) {
        listen.stopAfter = null;
        window.player.pauseVideo();
        return;
      }
      // moved past its end some other way (YouTube's own bar): it plays on from there, as the Bible
      const last = Recordings.place(item.recording, item.id, listen.stopAfter);
      if (last >= 0 && at.i > last) listen.stopAfter = null;
    }
    // In the Bible the player's title says the chapter being read, and a tap on it opens that chapter. A
    // songbook's reading keeps its own (a tap opens it in the songbook), even once it plays on past its end.
    if (!item.inBible) return showListenVerse(at);
    const name = chapterName(at.book, at.chapter);
    if (item.songTitle !== name) {
      item.songTitle = name;
      item.songHash = chapterLink(at.book, at.chapter);
      showPlayerQueue();
    }
    // In the Bible, on the chapter just finished: the page turns with the reader, in the translation on screen.
    // Not while a song is open instead.
    const shown = bibleChapterShown();
    const [bookBefore, cvBefore] = before.split(' ');
    const chapterBefore = Number(cvBefore?.split(':')[0]);
    if (listen.following && shown && before && (at.book !== bookBefore || at.chapter !== chapterBefore)
      && shown.book === bookBefore && shown.chapter === chapterBefore) {
      const translation = location.hash.match(/\?(\w+)$/)?.[1];
      location.hash = chapterLink(at.book, at.chapter) + (translation ? '?' + translation : '');
      return; // lit once the chapter is on screen
    }
  }
  showListenVerse(at);
}
// The verse being read lit (only that one), and in view while following along
function showListenVerse(at) {
  const box = document.querySelector('#song .reading-text');
  if (!box) return;
  const p = box.querySelector(`p[data-book="${at.book}"][data-chapter="${at.chapter}"][data-verse="${at.verse}"]`);
  box.querySelectorAll('p.verse-reading').forEach(other => { if (other !== p) other.classList.remove('verse-reading'); });
  showFollowButton(box, !!p && !listen.following);
  if (!p || p.classList.contains('verse-reading')) return;
  p.classList.add('verse-reading');
  if (listen.following) centerVerse(p, true); // a scroll of ours: only a finger, the wheel or a key stops following
}
// "Follow along", at the bottom with the chapter arrows: shown while listening once you've scrolled away
function showFollowButton(box, show) {
  let button = box.querySelector('.listen-follow');
  if (!button && !show) return;
  if (!button) {
    let nav = box.querySelector('.reading-near');
    if (!nav) { // a songbook's reading has no chapter arrows: the button gets the same floating row to itself
      box.insertAdjacentHTML('beforeend', '<nav class="reading-near" aria-label="Listening"><span></span></nav>');
      nav = box.querySelector('.reading-near');
      floatNear(box.closest('.subcolumn'));
    }
    nav.firstElementChild.insertAdjacentHTML('afterend',
      `<button type="button" class="btn btn-small listen-follow" onclick="followAlong()">${icon('play')} Follow along</button>`);
    if (nav.children.length < 3) nav.insertAdjacentHTML('beforeend', '<span></span>'); // keeps it in the middle
    button = box.querySelector('.listen-follow');
  }
  button.hidden = !show;
}
function followAlong() {
  listen.following = true;
  const p = document.querySelector('#song .reading-text p.verse-reading');
  document.querySelector('#song .listen-follow')?.setAttribute('hidden', '');
  if (p) centerVerse(p, true);
}
// Scrolling the reading yourself (a finger, the mouse wheel, the keys) stops following along
['wheel', 'touchmove', 'keydown'].forEach(type => document.addEventListener(type, event => {
  if (!listen.timer || !listen.following) return;
  if (type === 'keydown' && !['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) return;
  if (!event.target.closest?.('#song')) return;
  listen.following = false;
}, { passive: true }));
function readingLink(ref) {
  return '#' + window.songbook._id + '&r-' + refInLink(ref);
}
// A reference as a link writes it (#173): spaces as underscores, and : , ; as they are, so the address reads
// like the reference: #sb-bible&r-John_3:16. Anything else is coded as usual (an & or a ? would split the link).
function refInLink(ref) {
  return encodeURIComponent(String(ref).trim()).replace(/%20/g, '_').replace(/%3A/gi, ':').replace(/%2C/gi, ',').replace(/%3B/gi, ';');
}
// ...and back: the reference a link names
function refFromLink(text) {
  return decodeURIComponent(String(text).replace(/_/g, ' ')).trim();
}
// Which rows' links are the open reading's (or song's: the swipe finds its place this way too, #173), to light
// them: the page's own link, or when no row has exactly that, the same reading with something else after its ?,
// like a translation picked or a verse found (#160).
// links: the list's row links. Gives a test for one link.
function openReadingMatch(links) {
  const plain = link => decodeURIComponent(link || '').replace(/_/g, ' '); // a space typed in the address is the same reference
  const open = plain(location.hash);
  const bare = link => link.replace(/\?[^&]*$/, '');
  const exact = links.some(link => plain(link) === open);
  return link => (exact ? plain(link) === open : bare(plain(link)) === bare(open));
}

// A row's name typed in a box in the row, in the songbook editor: a section's title (the pencil), or a
// reading's verses (#157). Under the box, check(text) says what it will be, or what's wrong:
// { value, hint } can be kept, { problem } can't, { hint } alone is nothing yet. Enter (or clicking away)
// keeps a good one with keep(value); Esc, or clicking away from a bad or empty one, leaves the row as it was,
// or takes a new one back out.
// suggest (optional) adds choices under the box: suggest(input, use) gives { el, update(text), keydown(e) },
// where use(text) puts a choice in the box. keydown returns true when it used the key.
function editRowInline(row, { isNew = false, placeholder = '', check, keep, suggest }) {
  const link = row.querySelector('a');
  const open = row.querySelector('.row-input');
  if (open) return open.focus();
  const input = document.createElement('input');
  input.className = 'row-input';
  input.placeholder = placeholder;
  input.value = isNew ? '' : link.textContent;
  const hint = document.createElement('div');
  hint.className = 'row-hint';
  link.style.display = 'none'; // (the list's styles show a hidden link)
  link.after(input);
  row.append(hint);
  let result = {};
  const update = () => {
    result = check(input.value.trim());
    hint.classList.toggle('problem', !!result.problem);
    hint.textContent = result.problem || result.hint || '';
    hint.style.display = hint.textContent ? '' : 'none';
    choices?.update(input.value.trim());
  };
  const choices = suggest?.(input, text => {
    input.value = text;
    update();
    input.focus();
  });
  if (choices) row.append(choices.el);
  let done = false;
  const finish = keepIt => {
    if (done) return;
    done = true;
    input.remove();
    hint.remove();
    choices?.el.remove();
    link.style.display = '';
    if (keepIt) keep(result.value);
    else if (isNew) scaleRemove(row);
  };
  input.addEventListener('input', update);
  input.addEventListener('keydown', e => {
    e.stopPropagation(); // the list's own keys stay out of the typing
    if (choices?.keydown(e)) return;
    if (e.key === 'Enter') { e.preventDefault(); if (result.value) finish(true); }
    if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  });
  input.addEventListener('click', e => e.stopPropagation()); // not the row's click
  input.addEventListener('blur', () => finish(!!result.value));
  update();
  input.focus();
  input.select();
}
function editSection(row) {
  const link = row.querySelector('a');
  editRowInline(row, {
    placeholder: 'Section name',
    check: text => text ? { value: text } : { problem: 'A section needs a name.' },
    keep: name => { link.textContent = name; },
  });
}
// Words typed in a reading's box, to find a verse by (#160), not a reference being typed: no numbers (those
// make a reference: "John 3"), a few letters at least, and not just a book's name ("John ", "Psalm"), which is
// the start of a reference. Otherwise a list of verses with "john" in them would pop up under the box, push
// the rows below it down, then vanish once the chapter is typed.
const readingBook = text => !/\d/.test(text) && Bible.startsWithBook(text);
const readingWords = text => !/\d/.test(text) && text.replace(/[^\p{L}]/gu, '').length >= 3 && !readingBook(text);

// The verses a reading's words find, listed under its box to pick from, looked up the way the Bible's list
// searches (BibleList.verses). Picking one puts its reference in the box ("Psalm 23:2"), where it can be
// made longer ("Psalm 23:1-6") before it's kept. ↑ and ↓ move through them, and Enter picks one (the first,
// if the arrows haven't moved).
const READING_CHOICES = 8;
function readingChoices(input, use) {
  const el = document.createElement('div');
  el.className = 'lang-suggest reading-suggest';
  el.id = `reading_suggest_${Date.now()}`;
  el.setAttribute('role', 'listbox');
  el.setAttribute('aria-label', 'Verses found');
  el.hidden = true;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-controls', el.id);
  input.setAttribute('aria-expanded', 'false');
  let timer = null, runs = 0, active = -1, preparing = false;
  const choices = () => [...el.querySelectorAll('[data-ref]')];
  const setActive = n => {
    const all = choices();
    active = n >= 0 && n < all.length ? n : -1;
    all.forEach((choice, i) => choice.classList.toggle('active', i === active));
    if (active >= 0) { input.setAttribute('aria-activedescendant', all[active].id); all[active].scrollIntoView({ block: 'nearest' }); }
    else input.removeAttribute('aria-activedescendant');
  };
  const show = html => {
    el.innerHTML = html;
    el.hidden = !html;
    input.setAttribute('aria-expanded', String(!el.hidden));
    setActive(-1);
  };
  const shorten = text => (text.length > 90 ? text.slice(0, 90).replace(/\s+\S*$/, '') + '…' : text);
  async function find(text, mine) {
    // The first time on a device the whole Bible downloads (about 12 MB): how far along, so it never looks stuck
    const waiting = () => {
      const percent = BibleList.progress();
      return `<span class="row-hint">${percent === null ? 'Looking through the Bible…' : `Getting the Bible ready to search… ${percent}%`}</span>`;
    };
    show(waiting());
    const ticker = setInterval(() => { if (mine === runs) el.innerHTML = waiting(); }, 300);
    let result;
    try {
      result = await BibleList.verses(text, READING_CHOICES);
    } catch (err) {
      clearInterval(ticker);
      if (mine === runs) show(`<span class="row-hint">${navigator.onLine ? "The Bible couldn't load for searching."
        : 'Finding verses by their words needs the Bible on this device first. Connect to the internet once to load it.'}</span>`);
      return;
    }
    clearInterval(ticker);
    if (mine !== runs) return; // more was typed meanwhile
    const { list, total } = result;
    show(list.map((verse, i) => `<button type="button" role="option" tabindex="-1" id="${el.id}_${i}" data-ref="${escapeHtml(verse.ref)}">`
        + `<span><b>${escapeHtml(verse.ref)}</b>${verse.from ? ` <small>${escapeHtml(verse.from)}</small>` : ''} `
        + `<span class="reading-suggest-words">${escapeHtml(shorten(verse.text))}</span></span></button>`).join('')
      + (!total ? '<span class="row-hint">No verse has that. Check the spelling, or try fewer words.</span>'
        : total > list.length ? `<span class="row-hint">${total - list.length} more verses. Add a word to narrow it down.</span>` : ''));
  }
  el.addEventListener('mousedown', e => e.preventDefault()); // the box keeps the focus (and stays open)
  el.addEventListener('click', e => {
    const choice = e.target.closest('[data-ref]');
    if (choice) use(choice.dataset.ref);
  });
  return {
    el,
    update(text) {
      clearTimeout(timer);
      const mine = ++runs;
      if (!readingWords(text)) return show('');
      // Only now, once words are typed, does the whole Bible start loading (about 12 MB the first time on a
      // device). Someone typing "Psalm 23" never needs it, so just opening the box doesn't download it.
      if (!preparing) { preparing = true; BibleList.prepare(); }
      timer = setTimeout(() => find(text, mine), 250); // a pause in typing first, as in the Bible's list
    },
    keydown(e) {
      const count = choices().length;
      if (!count || el.hidden) return false;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const down = e.key === 'ArrowDown';
        setActive(active < 0 ? (down ? 0 : count - 1) : (active + (down ? 1 : -1) + count) % count); // round and round
        return true;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        use(choices()[Math.max(active, 0)].dataset.ref);
        return true;
      }
      return false;
    },
  };
}

// A reading's verses: "ps 95:1-7" is kept as "Psalm 95:1–7"
async function editReading(row, isNew = false) {
  const link = row.querySelector('a');
  try {
    await Bible.ready();
  } catch (err) {
    notyf.error("The Bible list didn't load. Connect to the internet once, then try again.");
    if (isNew) row.remove();
    return;
  }
  editRowInline(row, {
    isNew,
    placeholder: 'Like Psalm 95:1-7, or words from a verse',
    check: text => {
      if (!text) return { hint: 'Type the verses for this reading, or words from one to find it.' };
      const found = Bible.parse(text);
      if (!found.error) return { value: found.label, hint: `Reading: ${found.label}` };
      // a book's name, or a word that starts one ("judge", "son"): it may be words to search, so say both ways on
      if (readingBook(text)) return { hint: 'Now the chapter and verses, like John 3:16, or more words to find a verse.' };
      return readingWords(text) ? { hint: 'Pick a verse below, or type a reference like John 3:16.' } : { problem: found.error };
    },
    suggest: readingChoices,
    keep: label => {
      link.textContent = label;
      link.setAttribute('href', readingLink(label));
      row.setAttribute('data-song-search', foldForSearch(label));
    },
  });
}
// The songbook editor: the book's songs reorder; a song dragged in from "Add songs" is added (that list
// keeps its own, in order); a song dragged from the book back to "Add songs" comes out of the book.
// Made once per list; they only drag while the book is being edited.
function makeSongbookSortable() {
  const book = document.querySelector('#songbook_content ul.list');
  const adder = document.querySelector('#songbook_edit_togglesongs ul.list');
  const notEditing = (evt) => !window.songbookEditing || !!evt.target.closest('button, input, textarea, .commentsContainer'); // buttons still click, a reading's box and the comments still type
  const changed = () => window.songbook_list?.reIndex();
  if (book && !Sortable.get(book)) {
    Sortable.create(book, {
      ...SORTABLE_DRAG,
      group: { name: 'book', pull: true, put: ['adder'] },
      filter: notEditing,
      preventOnFilter: false,
      onStart: dragViewStart,
      onEnd: dragViewEnd,
      onUpdate(evt) { // moved within the book
        if (droppedToOpen(evt)) return putRowBack(evt);
        changed();
        landed(evt.item);
        openMovedSong(evt.item);
      },
      onAdd(evt) { // dragged in from "Add songs": a new row where it was dropped, and the original goes back
        const original = evt.item;
        const spot = document.createTextNode('');
        original.before(spot);
        if (evt.clone) evt.clone.replaceWith(original); // SortableJS's stand-in, in "Add songs"
        original.classList.remove('sortable-chosen', 'sortable-ghost', 'sortable-drag');
        if (droppedToOpen(evt)) return spot.remove(); // it was only passing over the book
        const row = newBookRow(original); // after the original is back, so its "in the book" count goes up
        spot.replaceWith(row);
        changed();
        landed(row);
        openMovedSong(row);
      },
    });
  }
  if (adder && !Sortable.get(adder)) {
    Sortable.create(adder, {
      ...SORTABLE_DRAG,
      group: { name: 'adder', pull: 'clone', put: ['book'] },
      sort: false, // it stays in title order
      filter: notEditing,
      preventOnFilter: false,
      onStart: dragViewStart,
      onEnd: dragViewEnd,
      onAdd(evt) { // a song dragged back from the book: it comes out of the book
        if (droppedToOpen(evt)) return putRowBack(evt); // it was only passing over this list
        evt.item.remove(); // first, so the count below is on this list's own row, not the dropped one
        dataxInBookUpdate(evt.item, true);
        changed();
      },
    });
  }
}
// The song editor: a song's chunks reorder by dragging their box (or the grip), not the text in it, so a
// click in the text still puts the cursor there. (This also takes care of #123, Firefox's cursor.)
function makeChunksSortable(songElement) {
  Sortable.create(songElement, {
    ...SORTABLE_DRAG,
    draggable: '.wrap',
    filter: 'chunk, select',
    preventOnFilter: false,
    onStart() { // no dropping the chunk into some text while it moves
      songElement.querySelectorAll('.wrap [contenteditable="true"]').forEach(el => {
        el.classList.add('contenteditable-disabled');
        el.removeAttribute('contenteditable');
      });
    },
    onEnd(evt) {
      songElement.querySelectorAll('.wrap .contenteditable-disabled').forEach(chunk => {
        chunk.classList.remove('contenteditable-disabled');
        chunk.setAttribute('contenteditable', 'true');
      });
      if (evt.oldIndex !== evt.newIndex) {
        landed(evt.item);
        scheduleMusicMarks(); // the parts' order changes how they fit the music (#175)
      }
    },
  });
}
// The ✏️ on a section's or a reading's row: edit() opens its box
function add_edit_pencil(song, edit) {
  const editBtn = document.createElement('button');
  editBtn.className = 'edit_pencil';
  editBtn.innerHTML = icon('edit');
  editBtn.title = 'Edit';
  editBtn.setAttribute('aria-label', 'Edit');
  editBtn.addEventListener('click', () => edit());

  // Insert button after the link
  const link = song.querySelector('a');
  if (link) {
    link.insertAdjacentElement('afterend', editBtn);
  }
}
function cycleStatus(el) {
  const status = el.getAttribute('data-song-status');
  
  switch(status) {
    case 'n':
      el.setAttribute('data-song-status', 'a');
      break;
    case 'a':
      el.setAttribute('data-song-status', 'r');
      break;
    case 'r':
      el.setAttribute('data-song-status', 'n');
      break;
    default:
      el.setAttribute('data-song-status', 'n');
  }
  labelStatusButton(el);
}
// What a row's status button says it is now and what a click makes it (its mark is drawn by style.css)
const STATUS_NAMES = { n: 'New', a: 'Approved', r: 'Rejected' };
const STATUS_NEXT = { n: 'a', a: 'r', r: 'n' };
function labelStatusButton(row) {
  const btn = row.querySelector(':scope > .status-btn');
  if (!btn) return;
  const now = STATUS_NAMES[row.getAttribute('data-song-status')] ? row.getAttribute('data-song-status') : 'n';
  btn.title = `Status: ${STATUS_NAMES[now]}. Click for ${STATUS_NAMES[STATUS_NEXT[now]]}.`;
  btn.setAttribute('aria-label', btn.title);
}
function cancelSongbook(el) {
  if (window.songbookEditing) {
    window.songbookEditing = false; // Reset editing state first
    const confirmed = confirmWhenEditing(); // Then check for confirmation
    if (!confirmed) {
      // A new songbook that was never saved has nowhere to go back to: show the songbooks list (#149)
      const isNew = window.songbook._id === 'sb-new-songbook';
      window.songbook._id = '';
      window.location.hash = isNew ? '#songbooks' : el.getAttribute('href'); // a button has no .href property
      window.songEditing = false;
    } else {
      window.songbookEditing = true; // Restore editing state if not confirmed
    }
  }
}
// Reset: start an edit over from what's saved, in place. It used to reload the whole app, which also threw
// away any other edit that was open and made you wait for sign-in and sync again.
async function okToStartOver(what) {
  const dialog = new TaskDialog('Start over?');
  const go = await dialog.run({
    text: `Throw away your changes to this ${what} and start over from what's saved?`,
    submit: 'Start over', cancel: 'Keep editing', danger: true,
    action: () => true,
  });
  if (go === null) return false;
  dialog.close();
  return true;
}
async function resetSongbook() {
  if (!window.songbookEditing || !await okToStartOver('songbook')) return;
  await loadSongbook(window.songbook._id, true); // the saved book, and its rows, switches and title as saved
  await editSongbook();
}
async function resetSongEdit() {
  if (!window.songEditing) return;
  if (songEditChanged() && !await okToStartOver('song')) return; // nothing changed: just start over
  closeChunkPreview();
  document.getElementById('song-edit')?.classList.remove('sidebar-open');
  await editSong(); // loads the saved song (or a blank new one) and builds the editor again
}

async function editSongbook() {
  // Create and append edit buttons
  const createEditButtons = () => {
    const buttons = document.createElement('div');
    buttons.className = 'edit_buttons save-bar';
    // Reset off at the left, away from the others; Cancel, then Save at the right, as in the app's dialogs
    buttons.innerHTML = `
      <button data-songbook data-reset class="btn" title="Throw away your changes and start this songbook's edit over" onclick="resetSongbook()">Reset</button>
      <button data-songbook data-cancel class="btn" onclick="cancelSongbook(this);">Cancel</button>
      <button data-songbook data-save class="btn" onclick="saveSongbookFromEditor();">Save</button>`;
    const buttonsClone = buttons.cloneNode(true); // Create a deep copy
    document.getElementById('songbook_content').prepend(buttons);
    document.getElementById('songbook_content').append(buttonsClone);
  };

  // Enable editing for the songbook title
  const enableTitleEditing = () => {
    const titleElement = document.getElementById('songbook_title');
    titleElement.setAttribute('contenteditable', 'true');
  };

  // Disable search input and navigation
  const disableSearchAndNav = () => {
    const searchInput = document.querySelector('#songbook_content .search');
    // Clear any search first: List.js only keeps matching songs in the DOM, and saveSongbook saves what's there
    searchInput.value = '';
    searchInput.dispatchEvent(new KeyboardEvent('keyup'));
    searchInput.parentElement.classList.add('disabled-hidden');
    searchInput.disabled = true;
    // and any filter, for the same reason (#84)
    clearSongFilter('book');
    document.querySelectorAll('#songbook_content .song-filter, #songbook_content .filter-chips, #songbook_content .search-tips').forEach(el => el.classList.add('disabled-hidden'));
    // say why the search went away (UX audit #25)
    if (!document.querySelector('#songbook_header .edit-search-note')) {
      searchInput.parentElement.insertAdjacentHTML('afterend', '<p class="edit-note edit-search-note">While you edit, the book shows all its songs, so all of them are saved. To find songs to add, search in Add songs.</p>');
    }
  };

  // Add status and comments toggle buttons
  const addStatusAndCommentsToggle = () => {
    const header = document.getElementById('songbook_header');
    const toggleButtons = document.createElement('span');
    toggleButtons.className = 'edit_buttons';
    toggleButtons.innerHTML = `
      <label id="showStatusID" class="switch"><input type="checkbox" id="statusON" ${window.songbook.showStatus ? 'checked' : ''}
        onchange="document.getElementById('songbook_content').classList.toggle('showStatus', this.checked); window.songbook.showStatus = this.checked"><span class="switch-track" aria-hidden="true"></span>Song Status</label>
      <label class="switch"><input type="checkbox" id="commentsON" ${window.songbook.showComments ? 'checked' : ''}
        onchange="document.getElementById('songbook_content').classList.toggle('showComments', this.checked); window.songbook.showComments = this.checked"><span class="switch-track" aria-hidden="true"></span>Comments</label>`;
    header.appendChild(toggleButtons);
  };

  // Load all songs into the song adder
  async function loadSongsIntoAdder() {
    let result;
    try {
      result = await db.allDocs({
        include_docs: true,
        startkey: 's-',
        endkey: 's-\ufff0'
      });
    } catch (err) {
      reportDbError(err, 'load the songs you can add'); // the rest of the editor still works
      return;
    }

    const songs = result.rows.sort((a, b) => String(a.doc?.title ?? '').localeCompare(String(b.doc?.title ?? ''))); // a bad record's title may be a number
    songs.unshift({ id: 'section', title: 'New Section', search: 'new section' },
      { id: 'reading', title: 'New Reading', search: 'new reading bible scripture verses' }); // #157

    buildSongbookList(songs, 'songbook_edit_togglesongs', 'song-item-template-edit', true);
  }

  // Bind events to the songbook list
  const bindSongbookListEvents = () => {
    const songList = document.querySelectorAll('#songList #songbook_content ul li');
    songList.forEach((song) => {
      bind_songbook_edit(song);
      dataxInBookUpdate(song);
      addBookRowButtons(song);
    });

    document.querySelectorAll('#songList #songbook_edit_togglesongs ul li').forEach(bindAdderSong);
  };

  // Main logic
  createEditButtons();
  enableTitleEditing();
  disableSearchAndNav();
  addStatusAndCommentsToggle();
  await loadSongsIntoAdder();
  bindSongbookListEvents();
  makeSongbookSortable(); // drag to reorder, to add from "Add songs" and to take out
  await loadSongbookComments(); // read and add them while editing too; the Comments switch shows or hides them
}

// One song in the songbook editor's "Add songs" list: clicking it adds a copy to the end of the book
function bindAdderSong(song) {
  bind_songbook_edit(song);
  song.addEventListener('click', () => {
    const copySong = newBookRow(song);
    document.querySelector('#songbook_content .list').appendChild(copySong);
    scrollIntoViewIfNeed(copySong);
    flash(copySong);
  });
}

// A song that shows up while the songbook editor is open (restored or added, maybe on another device):
// put it in "Add songs" in the list's order (title, unless the filter sorts it), after New Section
function addToSongAdder(values) {
  const adder = window.songbook_edit_togglesongs_list;
  const [item] = adder.add(values);
  applySongFilter('adder'); // a new item isn't filtered or sorted yet
  if (item?.elm) bindAdderSong(item.elm);
}

// ---- How a song shows: Words, Chords or Music (#175) ----
// One switch under the song's title. The choice is kept on this device for this person (like dark mode), so it
// follows them from song to song. Each device keeps its own: someone may like Music on a laptop and Words on a
// phone. It is not saved in their profile, so a pick never changes the profile record that syncs (#175).
// Someone who never picked on this device sees Words.
const SONG_SHOW_MODES = ['words', 'chords', 'music'];
const songShowKey = () => (window.user?._id || '') + 'showSongAs';
function songShowChoice() {
  let saved = null;
  try { saved = localStorage.getItem(songShowKey()); } catch (err) {} // the browser keeps nothing: Words
  return SONG_SHOW_MODES.includes(saved) ? saved : 'words';
}
function saveSongShow(mode) {
  try { localStorage.setItem(songShowKey(), mode); } catch (err) {} // the browser keeps nothing: shown, not kept
}

// The switch's markup, put first in an open song's <song> by loadSong (db.js)
function songShowRowHtml() {
  return `<div class="song-show-row"><span class="seg song-show" role="group" aria-label="Show this song as">`
    + `<button type="button" data-show="words" aria-pressed="false">Words</button>`
    + `<button type="button" data-show="chords" aria-pressed="false">Chords</button>`
    + `<button type="button" data-show="music" aria-pressed="false">${icon('music')} Music</button>`
    + `</span></div><p class="song-show-note" hidden></p>`;
}

// Is this song being edited? loadSong runs for the editor before the page says so (editSong calls it first),
// so the address is checked too. The editor shows plain words and chords, whatever was picked.
function songInEditor() {
  return !!window.songEditing || !!document.getElementById('song')?.classList.contains('edit')
    || location.hash.slice(1).split('&').some(piece => piece.startsWith('s-') && /\?edit\b/.test(piece));
}

// Show the open song as words, chords or music. save: the person picked it, so keep it on this device.
// A pick the song can't honor still shows something useful: Chords on a song with no chords shows Words,
// and Music on a song with no music shows chords (or words) with one quiet line saying so, so someone going
// through a set never lands on a blank page. What they picked stays saved either way.
function applySongShow(mode, { save = false } = {}) {
  const songColumn = document.getElementById('song');
  const row = songColumn?.querySelector('.song-show');
  if (!row) return;
  if (songInEditor()) { // the editor never draws music, and hides the switch
    songColumn.classList.remove('music');
    clearSongMusic();
    return;
  }
  if (!SONG_SHOW_MODES.includes(mode)) mode = 'words';
  const hasChords = !!row.closest('song')?.querySelector('c');
  const hasMusic = !!(window.Music?.has && window.Music.has(window.song));
  let showing = mode === 'chords' && !hasChords ? 'words' : mode;
  let note = '';
  if (mode === 'music' && !hasMusic) {
    showing = hasChords ? 'chords' : 'words';
    note = `No music for this song. Showing ${showing}.`;
  } else if (mode === 'music' && !window.Music.supports(window.Music.langOf(window.song))) {
    showing = hasChords ? 'chords' : 'words'; // Hindi, Arabic and the rest: words for now (#175)
    note = `${window.Music.SAY.language} Showing ${showing}.`;
  }
  songColumn.classList.toggle('nochords', showing === 'words');
  songColumn.classList.toggle('music', showing === 'music');
  const picked = mode === 'chords' && !hasChords ? 'words' : mode; // the button that looks pressed
  row.querySelectorAll('button[data-show]').forEach(button => {
    button.setAttribute('aria-pressed', button.dataset.show === picked);
    if (button.dataset.show === 'chords') { // not disabled: a disabled button can't show its note or be reached by Tab
      button.setAttribute('aria-disabled', !hasChords);
      button.title = hasChords ? '' : 'This song has no chords';
    }
  });
  songShowNote(note);
  if (showing === 'music') drawSongMusic(); // the words stay until the music is drawn
  else clearSongMusic();
  if (save) saveSongShow(mode);
}

// The quiet line under the switch: why the song shows the way it does ('' hides it)
function songShowNote(text) {
  const noteEl = document.querySelector('#song .song-show-note');
  if (noteEl) { noteEl.textContent = text; noteEl.hidden = !text; }
}

// ---- Sheet music in the song column (#175) ----
// Music, picked with the switch, draws the song's sheet music where its words were. The parts the music has are
// drawn once, verses stacked under the notes the way a hymnal does it, and their words are hidden. A part the
// music can't show any more (its words changed too much since the music was added) stays as words, with a quiet
// line saying the music needs fixing. A part the music simply doesn't have (a bridge the file leaves out) just
// stays as words: nothing needs fixing, so nothing is said. Comments stay as they are. Leftover parts show their
// chords: someone who picked Music is playing along. Only the open song draws music; a card beside it (an old
// version, or the song in another language) keeps words or chords.
//
// Drawing takes a moment (OpenSheetMusicDisplay is fetched the first time, music-libs/), so the words stay
// until the music is ready, and a song or choice picked in the meantime wins (the token). The drawing is made
// again when the column gets 20 or more pixels wider or narrower, when dark mode changes (the notes take the
// text's color) and when a key is picked (bindKeyAndShow calls applySongShow).
const songMusic = { token: 0, width: 0, color: '', key: '', timer: 0, watching: false, waiting: false };

// The open song's card (the one with the switch), not a card beside it
function songMainCard() {
  return document.querySelector('#song .song-show')?.closest('.song-card') || null;
}

// How big the notes are drawn: smaller in a narrow column, so a phone gets a bar or two on each line with the
// words under the notes about as big as the song's own (0.6, #175), OSMD's own size (1) in a column 800 pixels
// wide or more, and sizes in between for widths in between.
function songMusicZoom(width) {
  return Math.round(Math.min(1, Math.max(0.6, width / 800)) * 100) / 100;
}

async function drawSongMusic() {
  const token = ++songMusic.token;
  const song = window.song;
  const songEl = songMainCard()?.querySelector('song');
  if (!songEl || !window.Music) return;
  const key = document.querySelector('#keyToggle .key-name')?.textContent.trim() || song.key || '';
  const stale = () => token !== songMusic.token || window.song !== song || !songEl.isConnected || songInEditor();
  let view = songEl.querySelector(':scope > .music-view');
  const firstTime = !view?.querySelector('svg');
  // "Loading the music…" only when it takes a while, and not while an earlier drawing is still showing
  const loading = firstTime ? setTimeout(() => { if (!stale()) songShowNote('Loading the music…'); }, 250) : 0;
  try {
    const result = await Music.page(song, { key });
    if (stale()) return;
    if (!result.xml) { // nothing of the song fits its music now
      songMusicFallback(result.problem && Music.SAY[result.problem] ? Music.SAY[result.problem]
        : 'The music for this song needs fixing (its words changed).');
      return;
    }
    const chunks = [...songEl.querySelectorAll(':scope > chunk')];
    const first = chunks[Math.min(...result.covered)];
    if (!view) {
      view = document.createElement('div');
      view.className = 'music-view';
    }
    if (first && view.nextElementSibling !== first) first.before(view); // where the first part drawn was
    else if (!view.isConnected) songEl.querySelector('copyright')?.before(view);
    const width = view.clientWidth;
    if (width < 120) { // the column is closed or still opening: draw once it has room (watchSongMusic)
      songMusic.waiting = true;
      watchSongMusic();
      return;
    }
    songMusic.waiting = false;
    const color = getComputedStyle(view).color;
    // A new drawing is made out of sight over the old one, then takes its place, so the song doesn't jump
    const drawing = document.createElement('div');
    drawing.className = 'music-drawing';
    if (!firstTime) drawing.style.cssText = 'position:absolute;left:0;right:0;top:0;visibility:hidden';
    view.appendChild(drawing);
    try {
      await Music.draw(drawing, result.xml, { zoom: songMusicZoom(width), color });
    } catch (err) {
      drawing.remove();
      throw err;
    }
    if (stale()) { drawing.remove(); return; }
    view.querySelectorAll(':scope > .music-drawing').forEach(el => { if (el !== drawing) el.remove(); });
    drawing.removeAttribute('style');
    Object.assign(songMusic, { width, color, key });
    // The parts drawn hide as words; a part left out because its words changed says so
    chunks.forEach((chunk, i) => chunk.classList.toggle('in-music', result.covered.includes(i)));
    // A hidden verse isn't counted by the page's verse numbers (2html.css), so a verse left as words says its own
    // number, the one the music gives it too: verse 3 stays "3)", not "1)"
    let verses = 0;
    chunks.forEach(chunk => {
      if (chunk.getAttribute('type') !== 'verse') return;
      chunk.style.counterSet = `verse_n ${verses}`;
      verses++;
    });
    songEl.querySelectorAll(':scope > .music-note').forEach(el => el.remove());
    result.left.forEach(({ index, reason }) => {
      if (reason === 'not-in-file' || !chunks[index]) return;
      const note = document.createElement('p');
      note.className = 'music-note';
      note.textContent = 'The music for this part needs fixing (its words changed).';
      chunks[index].after(note);
    });
    songShowNote('');
    watchSongMusic();
  } catch (err) {
    if (stale()) return;
    console.error("Couldn't draw the song's music:", err);
    songMusicFallback(err?.code === 'offline' ? Music.SAY.offline : (err?.message || Music.SAY.unreadable));
  } finally {
    clearTimeout(loading);
  }
}

// The music can't be drawn (no internet the first time, a file that can't be read, words that changed too
// much): show the chords (or words) instead, with a line saying why. The choice stays Music.
function songMusicFallback(why) {
  clearSongMusic();
  const songColumn = document.getElementById('song');
  const hasChords = !!songMainCard()?.querySelector('song c');
  songColumn.classList.remove('music');
  songColumn.classList.toggle('nochords', !hasChords);
  songShowNote(`${why} Showing ${hasChords ? 'chords' : 'words'}.`);
}

// Leaving Music: the drawing goes, and the parts it covered show as words again
function clearSongMusic() {
  songMusic.token++;
  Object.assign(songMusic, { width: 0, color: '', key: '', waiting: false });
  document.querySelectorAll('#song .in-music').forEach(el => el.classList.remove('in-music'));
  document.querySelectorAll('#song chunk[style*="counter-set"]').forEach(el => el.style.removeProperty('counter-set'));
  document.querySelectorAll('#song .music-note, #song .music-view').forEach(el => el.remove());
}

// Draw again when the column's width or the text's color changed (set up once; it checks what's showing)
function watchSongMusic() {
  if (songMusic.watching) return;
  songMusic.watching = true;
  const soon = () => {
    clearTimeout(songMusic.timer);
    songMusic.timer = setTimeout(() => {
      const view = songMainCard()?.querySelector('song > .music-view');
      if (!view || !(view.querySelector('svg') || songMusic.waiting) || !document.getElementById('song').classList.contains('music') || songInEditor()) return;
      const width = view.clientWidth;
      if (width < 120) return; // the column is closed (a phone showing the list): draw when it's back
      if (songMusic.waiting || Math.abs(width - songMusic.width) >= 20 || getComputedStyle(view).color !== songMusic.color) drawSongMusic();
    }, 250);
  };
  new ResizeObserver(soon).observe(document.getElementById('song'));
  new MutationObserver(soon).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', soon);
}

// Settings card: "When I open a song, show". The pressed button is the saved choice (updateUser calls this).
function showSongShowSetting() {
  const choice = songShowChoice();
  document.querySelectorAll('#show_song_as button').forEach(button => {
    button.setAttribute('aria-pressed', button.dataset.show === choice);
  });
}
function setSongShowSetting(mode) {
  saveSongShow(mode);
  showSongShowSetting();
  applySongShow(mode); // a song left open follows at once
}

// Under an open song: the Words, Chords, Music switch, and the Key button, which opens and closes the key
// list. Picking a key closes the list; if the song is showing words, it shows chords for this song only
// (the key is only worth picking to see chords or music), without changing what's saved (#143, #175).
function bindKeyAndShow() {
  const container = document.getElementById('keyToggleContainer');
  const keyButton = document.getElementById('keyToggle');
  if (!container || !keyButton) return;
  const songColumn = document.getElementById('song');
  const showRow = songColumn.querySelector('.song-show');
  showRow?.addEventListener('click', event => {
    const button = event.target.closest('button[data-show]');
    if (!button || button.getAttribute('aria-disabled') === 'true') return;
    applySongShow(button.dataset.show, { save: true });
  });
  applySongShow(songShowChoice());
  // The key list is one stop for Tab, and none while it's closed (#68): its picked key, or the first
  const keyLinks = () => [...container.querySelectorAll('.transpose-keys a')];
  const tabStop = () => container.querySelector('.transpose-keys a.selected') || keyLinks()[0];
  const setStop = link => keyLinks().forEach(a => { a.tabIndex = a === link ? 0 : -1; });
  const setOpen = open => {
    container.classList.toggle('active', open);
    keyButton.setAttribute('aria-expanded', open);
    setStop(open ? tabStop() : null);
    // the list opens over the song: keep it inside the song's right edge (on a phone the row can sit
    // beside the author, too far right for the whole list)
    const list = container.querySelector('.transpose-keys');
    if (open && list) {
      // (worked out from sizes: the list animates, so where it is right now may be where it was)
      const edge = songColumn.getBoundingClientRect().left + songColumn.clientWidth - 8;
      const over = Math.max(0, container.getBoundingClientRect().left + list.offsetWidth - edge);
      list.style.left = -over + 'px';
      // The button row's tab (#keyToggleFilter) starts at the list's left before any shift. Where an edge
      // of the list lines up with the tab, a rounded corner would leave a notch: round each top corner
      // only as far as the list reaches past the tab.
      const tabWidth = document.getElementById('keyToggleFilter').offsetWidth;
      const round = px => Math.round(Math.min(Math.max(px, 0), remToPx(1))) + 'px';
      list.style.borderTopLeftRadius = round(over);
      list.style.borderTopRightRadius = round(list.offsetWidth - over - tabWidth);
    }
  };
  // a tap anywhere else closes the open list, since it covers part of the song
  if (!window.keyListClosesOutside) {
    window.keyListClosesOutside = true;
    document.addEventListener('pointerdown', e => {
      const open = document.querySelector('#keyToggleContainer.active');
      if (open && !open.contains(e.target)) document.getElementById('keyToggle')?.click();
    }, true);
  }
  keyButton.addEventListener('click', event => {
    const open = !container.classList.contains('active');
    setOpen(open);
    if (open && event.detail === 0) tabStop()?.focus({ preventScroll: true }); // opened from the keyboard
  });
  // After a key is picked, keyboard users go back to the Key button; a tap or click leaves no focus ring
  let byKeyboard = false;
  container.addEventListener('keydown', () => { byKeyboard = true; });
  container.addEventListener('pointerdown', () => { byKeyboard = false; });
  Transposer(keyButton, {
    onPick: name => {
      keyButton.querySelector('.key-name').textContent = name;
      setOpen(false);
      const showing = showRow?.querySelector('[aria-pressed="true"]')?.dataset.show || 'words';
      applySongShow(showing === 'words' ? 'chords' : showing); // not saved: only this song, for now
      if (byKeyboard) keyButton.focus({ preventScroll: true });
      else document.activeElement?.blur();
    },
  });
  setStop(null); // the list starts closed
  // In the open list: arrows move through the keys (up and down by row), Home and End, a letter jumps to
  // the next key starting with it (D, D#, Db, D ...), Esc closes it (#68). Enter or Space picks.
  container.querySelector('.transpose-keys')?.addEventListener('keydown', e => {
    const links = keyLinks();
    const current = links.indexOf(document.activeElement);
    if (current < 0) return;
    let next = null;
    const rowStep = dir => { // the nearest key in the row above or below
      const here = links[current].getBoundingClientRect();
      const row = links.filter(a => dir > 0 ? a.getBoundingClientRect().top > here.top + 4 : a.getBoundingClientRect().top < here.top - 4);
      const rowTop = dir > 0 ? Math.min(...row.map(a => a.getBoundingClientRect().top)) : Math.max(...row.map(a => a.getBoundingClientRect().top));
      const inRow = row.filter(a => Math.abs(a.getBoundingClientRect().top - rowTop) < 4);
      return inRow.sort((a, b) => Math.abs(a.getBoundingClientRect().left - here.left) - Math.abs(b.getBoundingClientRect().left - here.left))[0] || null;
    };
    if (e.key === 'ArrowRight') next = links[Math.min(links.length - 1, current + 1)];
    else if (e.key === 'ArrowLeft') next = links[Math.max(0, current - 1)];
    else if (e.key === 'ArrowDown') next = rowStep(1);
    else if (e.key === 'ArrowUp') next = rowStep(-1);
    else if (e.key === 'Home') next = links[0];
    else if (e.key === 'End') next = links.at(-1);
    else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      keyButton.focus({ preventScroll: true });
      return;
    } else if (/^[a-g]$/i.test(e.key)) {
      const matches = links.filter(a => a.textContent[0].toLowerCase() === e.key.toLowerCase());
      next = matches[(matches.indexOf(links[current]) + 1) % matches.length];
    }
    if (!next) return;
    e.preventDefault();
    setStop(next);
    next.focus({ preventScroll: true });
  });
}

// ---- The song editor's language row (#90): one field. "Language:", then a box like a text box with the
// song's languages in it as chips (× takes one off) and the typing after them. What you can add drops down
// under the box: those already used in the church first, and as you type, any language the browser has a
// name for whose name has what's typed. With none picked, the box says what the song counts as: the church's
// usual language, or what its letters show.
function langChip(code) {
  return `<button type="button" class="filter-chip sel lang-chip" data-lang="${escapeHtml(code)}" title="Take off" aria-label="Take off ${escapeHtml(languageName(code).english)}">${escapeHtml(languageName(code).label)} <span aria-hidden="true">&times;</span></button>`;
}
// The languages the church's songs are in, most used first (the church's usual one counts every song with none)
async function churchUsedLangs() {
  const counts = new Map([[churchLang(), 0]]);
  const rows = (await db.allDocs({ startkey: 's-', endkey: 's-￿', include_docs: true })).rows;
  rows.forEach(row => {
    if (!row.doc || row.doc._deleted) return;
    const langs = songLangs(row.doc);
    (langs.length ? langs : [churchLang()]).forEach(code => counts.set(code, (counts.get(code) || 0) + 1));
  });
  return [...counts].sort((a, b) => b[1] - a[1]).map(([code]) => code);
}
// The languages to offer for what's typed: the church's first, then the rest by name. Without anything
// typed, only the church's. A name matches anywhere, without accents: "span", "espan" and "es" find Spanish.
function langMatches(typedText, used, have) {
  const typed = stripAccents(typedText.trim()).toLowerCase();
  const rest = knownLanguageCodes().filter(code => !used.includes(code))
    .sort((a, b) => languageName(a).english.localeCompare(languageName(b).english));
  const has = code => {
    const n = languageName(code);
    return code === typed || [n.english, n.own].some(name => name && stripAccents(name).toLowerCase().includes(typed));
  };
  const starts = code => code === typed || [languageName(code).english, languageName(code).own].some(name => name && stripAccents(name).toLowerCase().startsWith(typed));
  const found = (typed ? [...used, ...rest].filter(has) : used).filter(code => !have.includes(code));
  return [...found.filter(starts), ...found.filter(code => !starts(code))]; // "fr": French before Afrikaans
}
// The code a typed name stands for exactly: "Spanish (Español)", "spanish", "español" or "es"
function langFromText(text) {
  const typed = stripAccents(text.trim()).toLowerCase();
  if (!typed) return null;
  return knownLanguageCodes().find(code => {
    const n = languageName(code);
    return [n.label, n.english, n.own, code].some(name => name && stripAccents(name).toLowerCase() === typed);
  }) || null;
}
function addLangRow(songElement, doc) {
  const categories = songElement.querySelector('categories');
  if (!categories || songElement.querySelector('.lang-row')) return;
  const listId = `lang_suggest_${Date.now()}`;
  categories.insertAdjacentHTML('afterend', `<div class="lang-row">
      <span class="lang-label">Language:</span>
      <div class="lang-field">
        <div class="lang-box">${savedLangs(doc).map(langChip).join('')}<input type="text" class="lang-add" aria-label="Add a language"
          role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${listId}" autocomplete="off" enterkeyhint="done"></div>
        <div class="lang-suggest" id="${listId}" role="listbox" aria-label="Languages to add" hidden></div>
      </div>
    </div>`);
  const row = songElement.querySelector('.lang-row');
  const chips = row.querySelector('.lang-box');
  const box = row.querySelector('.lang-add');
  const suggest = row.querySelector('.lang-suggest');
  let used = [churchLang()];
  let active = -1; // the choice the arrow keys are on
  const picked = () => [...chips.querySelectorAll('[data-lang]')].map(chip => chip.dataset.lang);
  // The box's hint: with none picked, what the song counts as; with some, that more can be added. The box is
  // as wide as its hint or what's typed.
  const showHint = () => {
    const seen = scriptLangs(doc);
    box.placeholder = picked().length ? 'Add'
      : seen.length ? `${seen.map(code => languageName(code).english).join(', ')} (from its letters)`
      : `${languageName(churchLang()).english} (usual)`;
    box.size = Math.max(4, (box.value || box.placeholder).length + 1);
  };
  const choices = () => [...suggest.querySelectorAll('[data-add]')];
  const setActive = n => { // -1: none
    const all = choices();
    active = n >= 0 && n < all.length ? n : -1;
    all.forEach((choice, i) => choice.classList.toggle('active', i === active));
    if (active >= 0) { box.setAttribute('aria-activedescendant', all[active].id); all[active].scrollIntoView({ block: 'nearest' }); }
    else box.removeAttribute('aria-activedescendant');
  };
  const closeSuggest = () => { suggest.hidden = true; box.setAttribute('aria-expanded', 'false'); setActive(-1); };
  const showSuggest = () => {
    const found = langMatches(box.value, used, picked()).slice(0, 12);
    suggest.innerHTML = found.map(code => `<button type="button" role="option" tabindex="-1" id="${listId}_${escapeHtml(code)}" data-add="${escapeHtml(code)}"><span class="am-icon" aria-hidden="true">+</span>${escapeHtml(languageName(code).label)}</button>`).join('')
      || (box.value.trim() ? '<span class="row-hint">No language has that name.</span>' : '');
    suggest.hidden = !suggest.innerHTML;
    box.setAttribute('aria-expanded', String(!suggest.hidden));
    setActive(-1);
  };
  const add = code => {
    if (!code) return false;
    if (!picked().includes(code)) box.insertAdjacentHTML('beforebegin', langChip(code));
    box.value = '';
    showHint();
    showSuggest();
    return true;
  };
  box.addEventListener('focus', showSuggest);
  box.addEventListener('input', () => { showHint(); showSuggest(); });
  box.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== box) closeSuggest(); }, 150));
  box.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (!suggest.hidden) { e.stopPropagation(); closeSuggest(); } return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (suggest.hidden) showSuggest();
      const count = choices().length, down = e.key === 'ArrowDown';
      if (count) setActive(active < 0 ? (down ? 0 : count - 1) : (active + (down ? 1 : -1) + count) % count); // round and round
      return;
    }
    if (e.key === 'Backspace' && !box.value && picked().length) { // takes off the last language, as in other boxes like this
      chips.querySelectorAll('[data-lang]')[picked().length - 1].remove();
      showHint(); showSuggest();
      return;
    }
    if (e.key !== 'Enter') return;
    e.preventDefault(); // Enter adds the choice the arrows are on, the language named, or the first one offered
    if (active >= 0) { add(choices()[active].dataset.add); return; }
    if (!box.value.trim()) return;
    if (!add(langFromText(box.value) || langMatches(box.value, used, picked())[0])) notyf.error(`No language is called "${box.value.trim()}".`, 'red');
  });
  suggest.addEventListener('mousedown', e => e.preventDefault()); // the box keeps the focus
  suggest.addEventListener('click', e => {
    const choice = e.target.closest('[data-add]');
    if (choice) add(choice.dataset.add);
    box.focus();
  });
  chips.addEventListener('click', e => {
    const chip = e.target.closest('[data-lang]');
    if (chip) { chip.remove(); showHint(); }
    box.focus(); // a click on the box, not on a chip, goes to the typing too
  });
  showHint();
  // the church's languages first, once its songs have been counted (in the background)
  churchUsedLangs().then(found => {
    used = found;
    if (document.activeElement === box) showSuggest();
  }).catch(err => console.error("Couldn't count the church's languages:", err));
}

// ---- Sheet music in the song editor (#175) ----
// A song's music is a compressed MusicXML file (.mxl) kept in the song's `music` field (music.js reads it). The
// editor's Music row, under Language, adds one, gives the saved file back (Download, to fix it in MuseScore),
// replaces it, or takes it off. Under the row, a report says which parts of the song were found in the music and
// which can't be, and while the words are typed each part gets a short note when its words no longer fit the notes.
// The notes sit beside the part's text, never in it, and Save leaves them out (prepSaveSong).
//
// A picked file waits here, not in the song, until this editor's own Save. It belongs to this edit of this song
// only: Cancel, Reset or leaving the editor throws it away, and nothing else that saves songs (an import, say)
// can pick it up, because prepSaveSong hands it to saveSong itself.
//   window.songEditMusic: null, {songId, music: {mxl, name, added, addedBy}}, or {songId, remove: true}
window.songEditMusic = null;
// The music this edit has now: a file picked here, none when it's being taken off, else the song's saved music
function editorMusic() {
  const pending = window.songEditMusic;
  if (pending && pending.songId === window.song?._id) return pending.remove ? null : pending.music;
  return window.Music?.has(window.song) ? window.song.music : null;
}
// For songEditState: what this edit changed about the music, if anything, so leaving asks first
function editorMusicState() {
  const pending = window.songEditMusic;
  if (!pending) return '';
  return pending.remove ? 'remove' : `${pending.music.name}|${pending.music.mxl.length}|${pending.music.added}`;
}
// Leaving the editor throws a picked file away (Save has used it by then; Cancel and a confirmed leave both get here)
window.addEventListener('hashchange', () => setTimeout(() => { if (!window.songEditing) window.songEditMusic = null; }, 0));

function addMusicRow(songElement) {
  if (!window.Music || songElement.querySelector('.music-row')) return;
  const after = songElement.querySelector('.lang-row') || songElement.querySelector('categories');
  if (!after) return;
  after.insertAdjacentHTML('afterend', `<div class="music-row">
      <span class="music-label">Music:</span>
      <span class="music-name" hidden></span>
      <span class="music-buttons"></span>
      <input type="file" class="music-file" accept=".mxl,.musicxml,.xml" hidden>
    </div>
    <div class="ref-note music-report" role="status" hidden></div>`);
  const row = songElement.querySelector('.music-row');
  const file = row.querySelector('.music-file');
  row.addEventListener('click', e => {
    const button = e.target.closest('[data-music]');
    if (!button) return;
    if (button.dataset.music === 'pick') file.click();
    else if (button.dataset.music === 'download') downloadEditorMusic();
    else if (button.dataset.music === 'remove') removeEditorMusic();
  });
  file.addEventListener('change', () => {
    const picked = file.files[0];
    file.value = ''; // so the same file can be picked again
    if (picked) pickEditorMusic(picked);
  });
  // Parts added, joined, taken out or dragged into a new order, and languages added or taken off, change the fit
  const song = songElement.querySelector('song');
  if (song) new MutationObserver(scheduleMusicMarks).observe(song, { childList: true });
  const langs = songElement.querySelector('.lang-row .lang-box');
  if (langs) new MutationObserver(scheduleMusicMarks).observe(langs, { childList: true });
  drawMusicRow();
}
// The Music row as it is now: the file's name and Download, Replace and Remove, or Add music
function drawMusicRow() {
  const row = document.querySelector('#song .music-row');
  if (!row) return;
  const music = editorMusic();
  const name = row.querySelector('.music-name');
  name.textContent = music ? music.name : ''; // anyone who edits the song names the file: always shown as text, never as page code
  name.hidden = !music;
  row.querySelector('.music-buttons').innerHTML = music
    ? '<button type="button" class="btn btn-tiny" data-music="download" title="Save this music file, to open it in MuseScore">Download</button>'
      + '<button type="button" class="btn btn-tiny" data-music="pick" title="Pick another music file in its place">Replace</button>'
      + '<button type="button" class="btn btn-tiny" data-music="remove" title="Take the music off this song">Remove</button>'
    : '<button type="button" class="btn btn-tiny" data-music="pick" title="Add the song\'s sheet music: a MusicXML file (.mxl) from MuseScore or another music program">Add music</button>';
  refreshMusicMarks();
}
async function pickEditorMusic(file) {
  const songId = window.song?._id;
  let made;
  try {
    made = await Music.fromFile(file);
  } catch (err) {
    showError(err?.message || "This music file couldn't be used.");
    return;
  }
  if (!window.songEditing || window.song?._id !== songId) return; // the editor closed while the file was read
  // The save rules want a name of 200 letters or less, without < or > (database/validate.js)
  let name = String(made.name || '').replace(/[<>]/g, '').trim() || 'music.mxl';
  if (name.length > 200) name = name.slice(0, 196) + '.mxl';
  window.songEditMusic = { songId, music: { mxl: made.mxl, name, added: Date.now(), addedBy: window.user?._id } };
  drawMusicRow();
}
function removeEditorMusic() {
  window.songEditMusic = window.Music?.has(window.song) ? { songId: window.song._id, remove: true } : null; // a file only picked here just goes
  drawMusicRow();
}
// The music file as it was picked or saved, under its own name
function downloadEditorMusic() {
  const music = editorMusic();
  if (!music) return;
  let bytes;
  try {
    const text = atob(music.mxl);
    bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  } catch (err) {
    showError("This music file couldn't be downloaded: it's damaged.");
    return;
  }
  download(bytes, musicDownloadName(music.name), 'application/vnd.recordare.musicxml');
}
// The name the music is downloaded under (#175): its saved name without anything a file name can't hold, and
// always ending in .mxl, which is what the file is. A name like "hymn.pdf.exe" can't pass it off as something else.
function musicDownloadName(name) {
  // dots and spaces at either end go, again after the old ending is taken off and after a long name is cut
  // short, so the name never ends in "..mxl" or " .mxl"
  const tidy = text => text.replace(/^[\s.]+|[\s.]+$/g, '');
  const base = tidy(String(name || '').replace(/[\u0000-\u001f\u007f\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' '));
  return (tidy(tidy(base.replace(/\.(mxl|musicxml|xml)$/i, '')).slice(0, 196)) || 'music') + '.mxl';
}
// The song's parts as they are in the editor now, the way Save will keep them: [[{type}, [line HTML…]]…]
function currentEditorContent() {
  const holder = document.createElement('template');
  return [...document.querySelectorAll('#song .song-card song > .wrap')].map(wrap => {
    const chunk = wrap.querySelector('chunk');
    holder.innerHTML = chunk ? editedChunkLines(chunk) : '';
    const lines = [...holder.content.querySelectorAll('line')].map(line => line.innerHTML.replace(/\n/g, '')).filter(html => html.trim());
    return [{ type: (wrap.querySelector('select[name="types"]')?.value || chunk?.getAttribute('type') || 'verse').toLowerCase() }, lines];
  });
}
// The notes for one part of the song, from Music's fit: [{text, problem}]. Nothing when it fits as it is.
function musicPartNotes(part, content) {
  if (part.status === 'comment' || part.reason === 'empty') return [];
  if (part.reason === 'not-in-file') return [{ text: 'Not in the music: this part will show as words.', problem: true }];
  const lineSays = line => `Line ${line.index + 1}: ${String(line.say || '').replace(/: shows as words$/, '')}.`;
  if (part.status === 'words') {
    const bad = part.lines.filter(line => line.level === 'bad');
    return [...bad.map(line => ({ text: lineSays(line), problem: true })),
      { text: bad.length ? 'So this part will show as words, not music.'
        : "This part's lines don't line up with the music (a line was added or taken out), so it will show as words.", problem: true }];
  }
  const notes = [];
  if (part.borrowedFrom != null) notes.push({ text: `Not in the music: sung to the music of ${Music.partName(content, part.borrowedFrom)}.` });
  part.lines.filter(line => line.level === 'warn').forEach(line => notes.push({ text: lineSays(line) }));
  return notes;
}
// While words are typed: check again once the typing stops for a moment
let musicMarksTimer = null;
function scheduleMusicMarks() {
  clearTimeout(musicMarksTimer);
  if (!window.songEditing || !editorMusic()) return;
  musicMarksTimer = setTimeout(refreshMusicMarks, 400);
}
document.addEventListener('input', e => {
  if (e.target.closest?.('#song chunk.pre')) scheduleMusicMarks();
});
document.addEventListener('change', e => { // a part's type
  if (e.target.matches?.('#song .wrap > select[name="types"]')) scheduleMusicMarks();
});
// The report under the Music row, and each part's note, from Music.check on the words as they are now
let musicMarksRun = 0;
async function refreshMusicMarks() {
  clearTimeout(musicMarksTimer);
  const card = document.querySelector('#song .song-card');
  const report = card?.querySelector('.music-report');
  if (!report) return;
  const run = ++musicMarksRun;
  const music = editorMusic();
  const pending = window.songEditMusic?.songId === window.song?._id ? window.songEditMusic : null;
  const clearNotes = () => card.querySelectorAll('.music-fit').forEach(note => note.remove());
  if (!music) {
    clearNotes();
    report.hidden = !pending?.remove;
    report.textContent = pending?.remove ? 'The music comes off this song when you save.' : '';
    return;
  }
  const content = currentEditorContent();
  const langs = [...card.querySelectorAll('.lang-row [data-lang]')].map(chip => chip.dataset.lang);
  const song = { ...window.song, content, music };
  if (pending) song._id = `${window.song._id}~picked${pending.music.added}`; // a picked file is read on its own, not mixed up with the saved one
  if (langs.length) song.langs = langs;
  else delete song.langs; // the church's usual language (or what the letters show)
  let result;
  try {
    result = await Music.check(song, content);
  } catch (err) {
    console.error("Couldn't check the music against the words:", err);
    result = { problem: 'unreadable', summary: [Music.SAY.unreadable], fit: null, placed: [], cantPlace: [], notInMusic: [] };
  }
  if (run !== musicMarksRun || !card.isConnected) return; // a newer check has started, or the editor closed
  // The report: Placed, Couldn't place (in red), Not in the music, in the order Music.check says them
  const kinds = [];
  if (!result.problem) {
    if (result.placed.length) kinds.push('');
    if (result.cantPlace.length) kinds.push('problem');
    if (result.notInMusic.length) kinds.push('');
  }
  const lines = [];
  if (pending) lines.push(['', 'Not saved yet: the music is added to the song when you save.']);
  result.summary.forEach((text, i) => lines.push([result.problem ? 'problem' : kinds[i] || '', text]));
  if (!result.problem && !result.summary.length) lines.push(['problem', "The song has no words to find in the music yet, so it shows as words."]);
  report.innerHTML = lines.map(([kind, text]) => `<div${kind ? ` class="${kind}"` : ''}>${escapeHtml(text)}</div>`).join('');
  report.hidden = false;
  // Each part's notes, under its words
  clearNotes();
  if (!result.fit || result.problem) return;
  const wraps = [...card.querySelectorAll('song > .wrap')];
  result.fit.parts.forEach((part, i) => {
    if (!wraps[i]) return;
    musicPartNotes(part, content).forEach(note => {
      const p = document.createElement('p');
      p.className = 'row-hint music-fit' + (note.problem ? ' problem' : '');
      p.textContent = note.text;
      wraps[i].append(p);
    });
  });
}

async function editSong() {
  window.songEditMusic = null; // a file picked in an earlier edit (or before a Reset) isn't this edit's
  await loadSong(window.song._id);
  if (window.song._deleted) { // a deleted song is restored, not edited (#69); this only happens with a typed ?edit link
    notyf.error('This song was deleted. Restore it to edit it.', 'red');
    window.location.hash = window.location.hash.replace(/\?edit\b(?!.*\?edit)/, ''); // the song's (last) one
    return;
  }

  // Create and add edit buttons
  const buttonsHTML = `
    <div class="edit_buttons save-bar">
      <button data-song data-reset class="btn" title="Throw away your changes and start this song's edit over" onclick="resetSongEdit()">Reset</button>
      <a ${window.song._id === 's-new-song' ? 'data-songbook' : 'data-song'} data-cancel class="btn"
              onclick="window.songEditing=false; window.songEditMusic=null; delete window.song; window.location.hash=this.getAttribute('href');">Cancel</a>
      <button data-song data-save class="btn" onclick="prepSaveSong(this)">Save</button>
    </div>`; // Reset off at the left, away from the others; Cancel, then Save at the right, as in the app's dialogs
  
  const songElement = document.querySelector('#song .song-card'); // the card: the buttons go above its header and below the song

  songElement.insertAdjacentHTML('afterbegin', buttonsHTML);
  songElement.insertAdjacentHTML('beforeend', buttonsHTML);

  // Process chunks
  const chunks = Array.from(songElement.getElementsByTagName('chunk'));
  chunks.forEach(chunk => {
    const content = Array.from(chunk.getElementsByTagName('line'))
      .map(line => is_chord_line(line.innerHTML) ? expand_chord(line.innerHTML) : line.innerHTML)
      .join('\n');
    
    chunk.innerHTML = content;
    chunk.classList.add('pre');
    setChunkDir(chunk);
    isolateRtlChords(chunk);

    // Create wrapper and select element
    const wrapper = document.createElement('div');
    wrapper.className = 'wrap';
    
    const select = document.createElement('select');
    select.name = 'types';
    select.size = 1;
    select.innerHTML = `
      <option value="verse">Verse</option>
      <option value="chorus">Chorus</option>
      <optgroup label="Misc">
        <option value="pre-chorus">Pre-Chorus</option>
        <option value="final chorus">Final Chorus</option>
        <option value="bridge">Bridge</option>
        <option value="ending">Ending</option>
        <option value="no label">No Label</option>
        <option value="indented no label">Indented No Label</option>
        <option value="comment">Comment</option>
      </optgroup>`;
    
    select.value = chunk.getAttribute('type').toLowerCase();
    wrapper.appendChild(select);
    // how this part will look in a presentation (#156)
    wrapper.insertAdjacentHTML('beforeend', `<button type="button" class="btn btn-tiny chunk-preview" onclick="previewChunk(this)"
      title="See how this part will show in a presentation">Preview</button>`);
    // something to hold to drag the chunk, easy to find with a finger (the whole box works too)
    const grip = document.createElement('span');
    grip.className = 'drag-grip';
    grip.title = 'Drag to move';
    grip.setAttribute('aria-hidden', 'true');
    grip.innerHTML = icon('drag');
    wrapper.appendChild(grip);
    chunk.parentNode.insertBefore(wrapper, chunk);
    wrapper.appendChild(chunk);
  });
  makeChunksSortable(songElement.querySelector("song")); // drag the chunks to reorder them (they are <song>'s children)

  // Update metadata fields
  const updateField = (selector, joinChar = ', ') => {
    const elements = Array.from(songElement.querySelectorAll(selector));
    return elements.map(el => el.textContent).join(joinChar);
  };

  songElement.querySelector('authors').textContent = updateField('author');
  songElement.querySelector('scripture_ref').textContent = updateField('scrip_ref');

  //categories
  const songCategories = songElement.querySelector('categories');
  songCategories.textContent = updateField('cat');
  songCategories.classList.add('contenteditable-disabled');
  songCategories.tabIndex = 0;

  // its languages (#90), under its categories
  await loadChurchLang();
  addLangRow(songElement, window.song);
  addMusicRow(songElement); // its sheet music (#175), under its languages

  songCategories.addEventListener('click', function() {
    const songEdit = document.getElementById('song-edit');
    songEdit.classList.toggle('sidebar-open');

    setTimeout(() => {
      const searchElement = songEdit.querySelector('.search');
      if (searchElement) {
        searchElement.focus();
      }
    }, 400);
  });

  // Handle CCLI
  const cclisElement = songElement.querySelector('cclis'); // Find the cclis element.

  if (cclisElement) {
    const cclisText = cclisElement.textContent.replace('CCLI Song #: ', '').trim(); // Extract CCLI text.

    const wrapper = document.createElement('div'); // Create wrapper div.
    wrapper.className = 'ccli-row'; // one line, centered (style.css)

    const checkbox = document.createElement('input'); // Create checkbox.
    checkbox.type = 'checkbox';
    checkbox.id = 'ccli-checkbox';
    checkbox.checked = !!cclisText; // Set checkbox state.

    const label = document.createElement('label'); // Create label.
    label.textContent = 'CCLI: ';
    label.htmlFor = 'ccli-checkbox'; // Associate label with checkbox.

    // Insert wrapper before the original cclisElement.
    cclisElement.parentNode.insertBefore(wrapper, cclisElement);

    wrapper.append(label, checkbox, cclisElement); // Add label, checkbox, and cclis to wrapper.

    cclisElement.textContent = isNaN(cclisText) ? '' : cclisText; // Update CCLI text.
    cclisElement.style.display = checkbox.checked ? 'inline-block' : 'none'; // Set CCLI display.

    checkbox.onchange = () => cclisElement.style.display = checkbox.checked ? 'inline-block' : 'none'; // Add checkbox change handler.
  }

  // Load categories
  try {
    const categories = await db.get('categories');
    // search: the name folded for searching (foldForSearch), the only thing searched
    const options = { valueNames: ['name', { data: ['search'] }], searchColumns: ['search'], item: 'category-template' };
    const seen = new Set();
    const values = categories.categories
      .filter(cat => !seen.has(cat) && seen.add(cat))
      .map(cat => ({ name: escapeHtml(cat), search: foldForSearch(cat) })); // shown as page code by List.js: make it text
    // One list, emptied and refilled each time a song is edited (a new List each time added search
    // listeners that never went away, and kept categories since taken off the church's list)
    if (window.categories_list) {
      window.categories_list.clear();
      window.categories_list.add(values);
    } else {
      window.categories_list = newSearchList('categories', options, values);
      bindSearchToList(window.categories_list, '#categories');
    }
    document.querySelector('#categories .search')?.dispatchEvent(new KeyboardEvent('keyup'));

    // Set checkboxes based on current categories
    const currentCategories = songElement.querySelector('categories').textContent.split(',').map(c => c.trim());
    document.querySelectorAll('#categories [type="checkbox"]').forEach(checkbox => {
      checkbox.checked = currentCategories.includes(checkbox.nextElementSibling.textContent.trim());
    });
  } catch (err) {
    console.error('Error loading categories:', err);
  }

  window.songEditing = true;
  updateAllLinks();

  const elements = songElement.querySelectorAll('.song-title .title_link, authors, scripture_ref, introduction, key, chunk, copyright, cclis');
  convertChunksToEditable(elements);

  // How the editor works, which nothing else shows (UX audit #14); not part of the song (prepSaveSong drops it)
  const firstPart = songElement.querySelector('.wrap');
  if (firstPart && !songElement.querySelector('.edit-hint')) {
    firstPart.insertAdjacentHTML('beforebegin', '<p class="edit-hint">Put chords on their own line above the words, lined up with spaces. '
      + 'Press Enter twice to start a new part; Backspace at the start of a part joins it to the one above. Drag a part to move it. '
      + '<a href="#" contenteditable="false" onclick="openHelp(\'songs\'); return false;">More in Help</a></p>');
  }
  window.songEditSnapshot = songEditState(); // leaving without a change doesn't ask
}
// A part in Arabic (or another right-to-left language) reads right to left in the editor too (#90), as it does when
// the song is read: its first line of words decides, the way lineDir does for a line. Its chord lines then line up
// from the right, so a chord sits over the word it belongs to (the first letter of a line is on the right). Only
// how it looks: the saved words are the same.
function setChunkDir(chunk) {
  const words = chunk.textContent.split('\n').find(line => line.trim() && !isChord(line));
  if (words && lineDir(words) === 'rtl') chunk.dir = 'rtl';
  else chunk.removeAttribute('dir');
}
// In a right-to-left part, the browser keeps a chord line's chords together as one left-to-right group ("G    D" with
// G on the left), since spaces between two Latin letters go their way. Each chord in its own <span dir="ltr"> stands
// alone, so the first chord is on the right, over the first word. The spans are only for showing: saving takes tags
// out (editedChunkLines), and the words are the same. Done when the editor opens and when a part is left, not while
// typing (it would move the cursor).
function isolateRtlChords(chunk) {
  if (chunk.dir !== 'rtl') return;
  const lines = chunk.innerHTML.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p)>/gi, '\n').replace(/<[^>]+>/g, '').split('\n');
  const html = lines.map(line => (isChord(line) ? line.replace(/\S+/g, chord => `<span dir="ltr">${chord}</span>`) : line)).join('\n');
  if (html !== chunk.innerHTML) chunk.innerHTML = html;
}
// as it's typed: a new part, or words typed into an empty one
document.addEventListener('input', e => {
  const chunk = e.target.closest?.('#song chunk.pre');
  if (chunk) setChunkDir(chunk);
});
document.addEventListener('focusout', e => {
  const chunk = e.target.closest?.('#song chunk.pre');
  if (chunk) isolateRtlChords(chunk);
});
// What the song editor holds, to tell whether anything changed before warning about leaving
function songEditState() {
  const card = document.querySelector('#song .song-card');
  if (!card) return '';
  return JSON.stringify([
    [...card.querySelectorAll('.song-title .title_link, authors, scripture_ref, introduction, key, chunk, copyright, cclis')].map(el => el.textContent),
    [...card.querySelectorAll('.wrap select')].map(select => select.value),
    [...document.querySelectorAll('#categories [type="checkbox"]')].map(box => box.checked),
    !!document.getElementById('ccli-checkbox')?.checked,
    [...card.querySelectorAll('.lang-row [data-lang]')].map(chip => chip.dataset.lang), // #90
    editorMusicState(), // a music file picked, or Remove (#175)
  ]);
}
function songEditChanged() { return !window.songEditSnapshot || songEditState() !== window.songEditSnapshot; }
// The song editor's scripture references (#157). While they're typed, a note under the box says how they'll
// be written, and which ones the Bible doesn't know and why. When the box is left, each one it knows is
// written the usual way ("ps 95:1,2" -> "Psalm 95:1, 2"), so they look alike, sort right in the PDF's index
// and show with r in a presentation. One it doesn't know stays as typed, and its note stays.
async function tidySongRefs(field, typing = false) {
  try {
    await Bible.ready();
  } catch (err) {
    return; // offline before the Bible list ever loaded: they stay as typed
  }
  const problems = [];
  const refs = joinScriptureRefs(field.textContent.split(',')).filter(Boolean).map(ref => {
    const found = Bible.parse(ref, Infinity); // a song can cite a long passage
    if (found.error) problems.push(`${ref}: ${found.error}`);
    return found.error ? ref : found.label.replace(/–/g, '-'); // a plain hyphen, as people type it to search
  });
  const text = refs.join(', ');
  const changes = text !== field.textContent.trim();
  if (changes && !typing) field.textContent = text;
  let note = field.nextElementSibling?.classList.contains('ref-note') ? field.nextElementSibling : null;
  if (!problems.length && !(typing && changes && text)) return note?.remove();
  if (!note) {
    note = document.createElement('div');
    note.className = 'ref-note';
    field.after(note);
  }
  note.innerHTML = (typing && changes && text ? `<span>Will show as: ${escapeHtml(text)}</span> ` : '')
    + problems.map(p => `<span class="problem">${escapeHtml(p)}</span>`).join(' ');
}
document.addEventListener('focusout', e => {
  if (window.songEditing && e.target.matches?.('#song scripture_ref.toTextarea')) tidySongRefs(e.target);
});
document.addEventListener('input', e => {
  if (window.songEditing && e.target.matches?.('#song scripture_ref.toTextarea')) tidySongRefs(e.target, true);
});

// The songbook editor's Save button. A failed save keeps the editor open and says why (#1).
async function saveSongbookFromEditor() {
  try {
    await saveSongbook(parseHash('sb-'));
    clearStickyError('save the songbook'); // an earlier failed try's message
  } catch (err) {
    window.songbookEditing = true;
    // Someone saved this songbook while it was open here (#174): ask before this save replaces theirs. It used to
    // say "Reload and try again", and a reload throws away the changes made here.
    if (err?.status === 409 || err?.name === 'conflict') {
      if (!await okToSaveOver()) return; // keep editing, changes and all
      const titleEl = document.getElementById('songbook_title');
      try {
        titleEl.dataset.rev = (await db.get(titleEl.dataset.songbookId))._rev; // save over the newest version
      } catch (getErr) {
        reportDbError(getErr, 'save the songbook', { stay: true });
        return;
      }
      return saveSongbookFromEditor();
    }
    reportDbError(err, 'save the songbook', { stay: true }); // the editor stays open with the changes
  }
}
// Asked when Save finds a newer version of the songbook than the one the edit started from (#174)
async function okToSaveOver() {
  const dialog = new TaskDialog('Save over their changes?');
  const go = await dialog.run({
    text: "This songbook was saved by someone else while you were editing. Save yours in its place? Theirs is kept in Old versions (in the songbook's Info), so it isn't lost.",
    submit: 'Save mine', cancel: 'Keep editing',
    action: () => true,
  });
  if (go === null) return false;
  dialog.close();
  return true;
}
// Someone saved the songbook that is open in Edit here (#174), on another device or in another tab. A sync
// reloads a songbook you are only looking at, but here that would throw away your changes, so the editor stays
// as it is and a note under the title says what happened. Save asks before it replaces their version, and
// Reset starts over from it.
function songbookChangedWhileEditing(doc) {
  const who = doc.editedBy === window.user?._id ? 'You' : escapeHtml(personName(doc.editedBy));
  const where = doc.editedBy === window.user?._id ? ' on another device or tab' : '';
  const text = `${who} saved this songbook${where} while you were editing. Your changes here are kept. Save asks before it replaces that version, and Reset starts over from it.`;
  let note = document.querySelector('#songbook_content .edit-changed-note');
  if (!note) {
    // on its own line under the search row (the note on why search is gone sits in that row)
    const row = document.querySelector('#songbook_content .search')?.closest('.search-row');
    row?.insertAdjacentHTML('afterend', '<p class="edit-note edit-changed-note" role="status"></p>');
    note = document.querySelector('#songbook_content .edit-changed-note');
  }
  if (note) note.innerHTML = text;
  notyf.info(`${who} saved this songbook. Your changes are kept.`, 'var(--songList-color)');
}

// A part being edited, as the song keeps it: <line>s, a chord line folded into the line under it as <c>s.
// Save and the part's preview (#156) both read it this way.
function editedChunkLines(chunk) {
  // Use innerHTML (not textContent) so &lt; and &amp; stay escaped like the old .html() did.
  // Browsers may turn typed newlines into <br> or <div>, so turn those back into \n first.
  const lines = chunk.innerHTML
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .split('\n');
  let prevIsChord = false;
  let content = '';

  lines.forEach((line, index) => {
    if (prevIsChord) {
      content += `<line>${combine(lines[index - 1], line)}</line>`;
      prevIsChord = false;
    } else if (isChord(line)) {
      prevIsChord = true;
    } else if (line.length > 0) { //we have a line
      content += `<line>${line}</line>`;
    }
  });
  // a chord line at the very end has no words under it: keep it as a line of its own, never drop it
  if (prevIsChord && lines[lines.length - 1].trim()) content += `<line>${lines[lines.length - 1]}</line>`;
  return content;
}

// ---- A part's presentation preview, while a song is edited (#156). A part's Preview button opens a floating
// window (index.html #chunkPreview) that drags like the Info window. It shows the part being edited as a
// presentation shows it: presentation.html's own styles in a frame the shape of the screen, the text fitted
// the way presentation.js fits it. It follows the part you click or type in, and changes as you type. A menu
// picks the screen's shape and a switch the chords. The shape, the chords and where it was left are kept
// for next time (on this device). It closes when the editor does.
const PREVIEW_RATIOS = [['16:9', 16 / 9], ['16:10', 16 / 10], ['4:3', 4 / 3]];
const PREVIEW_WIDTH = 1280; // the frame's own width: the text sizes match a big screen's, then it's shrunk to fit
let presentationStyles; // presentation.html's <style>, read once
let previewedChunk = null; // the part the preview shows
let previewTimer;

function previewSetting(name, fallback) {
  try { return localStorage.getItem('chunkPreview.' + name) ?? fallback; } catch { return fallback; }
}
function keepPreviewSetting(name, value) {
  try { localStorage.setItem('chunkPreview.' + name, value); } catch {}
}

// What presentation.js shows for one part (its build_chunk): the title, authors, scripture and key on a
// song's first part, a verse's number, and the copyright on its last. Comments aren't shown, so they
// don't count as first or last, and they're not numbered.
function previewSlideHtml(card, chunk) {
  const parts = [...card.querySelectorAll('song > .wrap > chunk')].filter(c => c.getAttribute('type') !== 'comment');
  const at = parts.indexOf(chunk);
  const type = chunk.getAttribute('type') || 'verse';
  const text = sel => escapeHtml(card.querySelector(sel)?.textContent.trim() || '');
  let html = '';
  if (at === 0) {
    html += `<stitle>${text('.song-title')}</stitle><author>${text('authors')}</author>`
          + `<scripture_ref>${text('scripture_ref')}</scripture_ref><key>${text('key')}</key>`;
  }
  html += `<chunk type="${escapeHtml(type)}">`;
  if (type === 'verse') html += `<span>${parts.slice(0, at).filter(c => c.getAttribute('type') === 'verse').length + 1}:</span>`;
  html += editedChunkLines(chunk).replace(/<line>([\s\S]*?)<\/line>/g, (all, line) => `<line dir="${lineDir(line)}">${line}</line>`) + '</chunk>'; // as presented: Arabic right to left (#90)
  if (at === parts.length - 1) html += `<copyright>${text('copyright')}</copyright>`;
  return html;
}

// presentation.js scaleText: the biggest text size (in steps) that fits the screen
function fitPreviewSlide(win) {
  const slide = win.document.getElementById('cur_slide');
  const content = slide.querySelector('.content');
  // against the slide's own box, as presentation.js overflows() does (a phone's screen can be a fraction of
  // a pixel, and the window's size rounds the other way), and each right-to-left line on its own (#90): one
  // that's too long reaches past the LEFT edge, which the slide's scrollWidth never counts
  const tooBig = () => slide.scrollWidth > slide.clientWidth || slide.scrollHeight > slide.clientHeight
    || [...slide.querySelectorAll('[dir="rtl"]')].some(el => el.scrollWidth > el.clientWidth);
  let small = 50, big = 1500, percent = (big + small) / 2;
  while (big - small > 10) {
    content.style.fontSize = percent + '%';
    if (tooBig()) big = percent;
    else small = percent;
    percent = (big + small) / 2;
  }
  content.style.fontSize = (percent - 10) + '%';
  if (tooBig()) content.style.fontSize = small + '%';
}

// The frame (a big screen's size) shrunk to the window's width
function scalePreviewFrame() {
  const screen = document.querySelector('#chunkPreview .slide-preview');
  if (screen.clientWidth) screen.querySelector('iframe').style.transform = `scale(${screen.clientWidth / PREVIEW_WIDTH})`;
}

// A part's Preview button: open the window (filled once with presentation.html's look) on that part
async function previewChunk(button) {
  const win = document.getElementById('chunkPreview');
  const frame = win.querySelector('iframe');
  previewedChunk = button.closest('.wrap').querySelector('chunk');
  if (!frame.dataset.ready) {
    if (presentationStyles === undefined) {
      try {
        const page = await (await fetch('presentation.html')).text();
        presentationStyles = new DOMParser().parseFromString(page, 'text/html').querySelector('style')?.textContent || '';
      } catch {
        notyf.error("Couldn't load the presentation's look. Try again when you're online.", 'red');
        return;
      }
    }
    win.querySelector('[name="ratio"]').innerHTML = PREVIEW_RATIOS.map(([label]) => `<option>${label}</option>`).join('');
    win.hidden = false; // the frame is measured, so it's shown before it's filled
    const loaded = new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
    frame.srcdoc = `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>${presentationStyles}</style>
      <style>#statusbar, #slides::before, #slides::after { display: none; }</style></head>
      <body class="presentation"><div id="slides"><div id="cur_slide" class="slide"><div class="content"></div></div></div></body></html>`;
    await loaded;
    frame.dataset.ready = '1';
    new ResizeObserver(scalePreviewFrame).observe(win.querySelector('.slide-preview'));
  }
  const opening = win.hidden || !win.dataset.placed;
  // a size it was dragged to before, in rem so it grows with the Text size setting (the CSS keeps it on screen)
  const width = Number(previewSetting('widthRem', 0));
  win.style.width = width ? width + 'rem' : '';
  win.querySelector('[name="ratio"]').value = previewSetting('ratio', '16:9');
  win.querySelector('[name="chords"]').checked = previewSetting('chords', 'false') === 'true';
  win.hidden = false;
  drawChunkPreview();
  if (win.offsetHeight > innerHeight - 16) { // a size from a taller screen (or a wider shape): fit this one
    const fit = previewWidthForHeight(win, innerHeight - 16);
    win.style.width = Math.max(parseFloat(getComputedStyle(win).minWidth) || 0, fit) + 'px';
  }
  if (opening) { // where it was left, else the bottom right corner (out of the way on a phone); on screen either way
    win.dataset.placed = '1';
    let place = null;
    try { place = JSON.parse(previewSetting('place', 'null')); } catch {}
    const maxX = innerWidth - win.offsetWidth - 8, maxY = innerHeight - win.offsetHeight - 8;
    const [x, y] = Array.isArray(place) ? place : [maxX - 8, maxY - 8];
    win.style.transform = `translate3d(${Math.max(8, Math.min(maxX, x))}px, ${Math.max(8, Math.min(maxY, y))}px, 0)`;
  }
}

// Draw the part again: after typing, another part picked, the shape or the chords changed
function drawChunkPreview() {
  const win = document.getElementById('chunkPreview');
  if (win.hidden) return;
  const chunk = previewedChunk;
  if (!chunk?.isConnected || !window.songEditing) { // the editor closed (saved, cancelled, another page)
    closeChunkPreview();
    return;
  }
  const frame = win.querySelector('iframe');
  const doc = frame.contentDocument;
  if (!doc?.getElementById('cur_slide')) return; // still loading
  const shape = PREVIEW_RATIOS.find(([label]) => label === win.querySelector('[name="ratio"]').value)?.[1] || 16 / 9;
  win.querySelector('.slide-preview').style.aspectRatio = shape;
  frame.style.width = PREVIEW_WIDTH + 'px';
  frame.style.height = Math.round(PREVIEW_WIDTH / shape) + 'px';
  scalePreviewFrame();

  const card = chunk.closest('.song-card');
  const all = [...card.querySelectorAll('song > .wrap > chunk')];
  const typeName = chunk.closest('.wrap').querySelector('select')?.selectedOptions[0]?.text || '';
  win.querySelector('.preview-part').textContent = `${typeName} (${all.indexOf(chunk) + 1} of ${all.length})`;
  all.forEach(c => c.closest('.wrap').classList.toggle('previewed', c === chunk));
  doc.body.className = 'presentation' + (win.querySelector('[name="chords"]').checked ? '' : ' nochords');
  const content = doc.querySelector('#cur_slide .content');
  if (chunk.getAttribute('type') === 'comment') {
    content.innerHTML = `<p style="font-family: sans-serif; color: var(--light-text-color)">A comment doesn't show in a presentation.</p>`;
    content.style.fontSize = '400%';
  } else {
    content.innerHTML = previewSlideHtml(card, chunk);
    fitPreviewSlide(frame.contentWindow);
  }
}

// How wide the preview can be and still be no taller than `height`: its slide grows with its width, in the
// slide's shape, and the rest (title bar, choices, padding) stays the same
function previewWidthForHeight(win, height) {
  const slide = win.querySelector('.slide-preview');
  if (!slide?.offsetWidth) return Infinity;
  const shape = slide.offsetHeight / slide.offsetWidth;
  const sides = win.offsetWidth - slide.offsetWidth, rest = win.offsetHeight - slide.offsetHeight;
  return Math.max(0, (height - rest) / shape + sides);
}

// The corner grip: drag it to make the preview wider or narrower (its height follows the screen's shape).
// The top left corner stays put; the size is kept for next time on this device.
document.querySelector('#chunkPreview .preview-resize')?.addEventListener('pointerdown', e => {
  const win = document.getElementById('chunkPreview'), grip = e.currentTarget;
  const startX = e.clientX, startWidth = win.offsetWidth, { left, top } = win.getBoundingClientRect();
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const least = parseFloat(getComputedStyle(win).minWidth) || 14 * rem; // the CSS's min-width
  const most = Math.min(innerWidth - left - 8, previewWidthForHeight(win, innerHeight - top - 8));
  e.preventDefault();
  grip.setPointerCapture(e.pointerId);
  const move = ev => {
    const px = Math.max(least, Math.min(most, startWidth + ev.clientX - startX));
    win.style.width = (px / rem).toFixed(2) + 'rem';
  };
  const end = () => {
    grip.removeEventListener('pointermove', move);
    keepPreviewSetting('widthRem', (win.offsetWidth / rem).toFixed(2));
  };
  grip.addEventListener('pointermove', move);
  grip.addEventListener('pointerup', end, { once: true });
  grip.addEventListener('pointercancel', end, { once: true });
});

function closeChunkPreview() {
  document.getElementById('chunkPreview').hidden = true;
  document.querySelectorAll('#song .wrap.previewed').forEach(wrap => wrap.classList.remove('previewed'));
  previewedChunk = null;
}

// It follows the part you click or type in, and keeps up with your typing (a moment after you stop)
document.addEventListener('focusin', e => {
  const chunk = e.target.closest?.('#song song > .wrap > chunk');
  if (chunk && chunk !== previewedChunk && !document.getElementById('chunkPreview').hidden) {
    previewedChunk = chunk;
    drawChunkPreview();
  }
});
document.addEventListener('input', e => {
  if (!e.target.closest?.('#song')) return;
  clearTimeout(previewTimer);
  previewTimer = setTimeout(drawChunkPreview, 150);
});
document.addEventListener('change', e => { // a part's type (bindToSongEdit has put it on the part by now)
  if (e.target.matches?.('#song .wrap > select[name="types"]')) drawChunkPreview();
});
window.addEventListener('hashchange', () => setTimeout(drawChunkPreview, 0)); // closes it once the editor has

async function prepSaveSong() {
  if (!document.querySelector('#song .song-card .song-title')?.textContent.trim()) {
    showError('Give the song a title before you save.');
    return;
  }
  else{
    window.songEditing=false;
  }
  // Save from a copy of the editor, so a failed save leaves the editor and its edits in place (#1)
  const editor = document.querySelector('#song .song-card'); // the card: its header holds the title
  const songElement = editor.cloneNode(true);
  songElement.querySelectorAll('.edit-hint').forEach(hint => hint.remove()); // the editor's how-to, not the song
  // the music row, its report and the notes on each part (#175) aren't the song either
  songElement.querySelectorAll('.music-row, .music-report, .music-fit').forEach(el => el.remove());
  const ccliCheckbox = document.getElementById('ccli-checkbox');
  const ccliElement = songElement.querySelector('cclis');

  // Hide the editor while saving; a successful save loads the saved song in its place
  editor.style.display = 'none';

  // Process chunks
  songElement.querySelectorAll('chunk').forEach(chunk => { chunk.innerHTML = editedChunkLines(chunk); });

  // Handle CCLI checkbox
  if (ccliCheckbox?.checked && ccliElement) {
    if (!ccliElement.textContent.trim()) {
      ccliElement.textContent = 'on';
    }
  } else if (ccliElement) {
    ccliElement.textContent = '';
  }

  // Save the song, with a music file picked or removed in this edit of it (#175)
  const openSong = window.song;
  const musicChange = window.songEditMusic?.songId === openSong._id ? window.songEditMusic : null;
  try {
    delete window.song;
    await saveSong(openSong._id, songElement, true, { music: musicChange });
    window.songEditMusic = null;
    clearStickyError('save the song'); // an earlier failed try's message
  } catch (error) {
    // Back to the editor, edits intact
    window.song = openSong;
    window.songEditing = true;
    editor.style.display = '';
    reportDbError(error, 'save the song', { stay: true }); // the editor stays open with the changes
  }
}
// The export preview's viewer window, once its app has started up (pdf.js says so with initializedPromise).
// Throws if the viewer didn't load (offline, not saved on this device) or doesn't start in time.
async function exportViewerReady(frame, timeoutMs = 20000) {
  const started = Date.now();
  for (;;) {
    const app = frame.contentWindow.PDFViewerApplication; // a page that failed to load can't be read: throws
    if (app?.initializedPromise) {
      await app.initializedPromise;
      return frame.contentWindow;
    }
    if (Date.now() - started > timeoutMs) throw new Error('The PDF viewer did not start');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}

async function prepExport() {
  // Reset progress bar
  const progressBar = document.getElementById('pdf_progress');
  const progressText = document.getElementById('pdf_progress_text');
  progressBar.style.width = '0%';
  progressText.textContent = '0%';
  // A book opened for export doesn't keep the last book's font warning (#161)
  window.exportFontsMissing = null;
  // No PDF yet: the big Download button waits, and the Preview's is empty
  document.getElementById('exportDownload').innerHTML = '<button type="button" class="btn export-download" disabled>' + icon('download') + ' Download PDF</button>';
  document.getElementById('downloadPDF').innerHTML = '';
  exportInfo();
  await loadExcludeChips(); // before a Format is applied, so an old "Needs,Duplicate" reads as the Work to do group

  // The Music row (#175) only shows when something in the export has sheet music
  const ob = window.exportObject;
  const docs = Array.isArray(ob?.songs) ? ob.songs.map(song => song.doc) : [ob];
  document.getElementById('export_music_row').hidden = !docs.some(doc => window.Music?.has(doc));
  exportMusicNote(null);

  // Trigger chords display change
  const chordsDisplay = document.getElementById('display_chords');
  chordsDisplay.dispatchEvent(new Event('change', { bubbles: true }));

  // Reset PDF viewer
  const pdfViewer = document.getElementById('pdf');
  // The frame keeps the last viewer until this one has loaded: remember when it has
  window.exportViewerLoaded = new Promise(resolve => pdfViewer.addEventListener('load', resolve, { once: true }));
  pdfViewer.src = "pdfjs-2.8.335-dist/web/viewer.html?file=";

  // Initialize web worker if not already created
  if (typeof window.pdfFormatter === 'undefined') {
    window.pdfFormatter = await new Worker('pdfformatter.js');

    pdfFormatter.onmessage = async function(e) {
      if (e.data[0] === 'pdf') {
        // Two Download buttons: the big one at the top of the form, and the Preview's (handy in full width)
        const link = (cls, label) => `<a class="btn ${cls}" href="${escapeHtml(e.data[1])}" target="_blank" download="${escapeHtml(window.exportObject.title)}.pdf">${label}</a>`;
        document.getElementById('exportDownload').innerHTML = link('export-download', icon('download') + ' Download PDF');
        document.getElementById('downloadPDF').innerHTML = link('', 'Download ' + icon('download'));
        exportInfo(e.data[2]);

        // Hand the PDF to the new viewer once it has started up: from the offline copy the PDF can be ready
        // first, and a viewer given it too early showed nothing. Offline on a device that hasn't saved the
        // viewer yet it can't open at all: say so, and the Download button still works.
        try {
          await window.exportViewerLoaded;
          (await exportViewerReady(pdfViewer)).yourMethod(e.data[1]);
        } catch (err) {
          console.warn("The export preview couldn't open:", err);
          notyf.error("The preview can't open offline on this device yet. Use Download to see the PDF.");
        }
        console.log('Message received from worker');
        logData('exported', `${window.exportObject._id}: ${JSON.stringify(read_config_form())}`);
      } else if (e.data[0] === 'progress') {
        progressBar.style.width = e.data[1];
        progressText.textContent = e.data[1];
      } else if (e.data[0] === 'script-fonts') { // Hindi or Arabic fonts that couldn't load for this export (#161)
        window.exportFontsMissing = e.data[1];
        exportScriptNote();
      } else if (e.data[0] === 'music-width') { // the PDF maker asks for the songs' sheet music (#175)
        drawPdfMusic(e.data[1], e.data[2], e.data[3], e.data[4]);
      } else if (e.data[0] === 'music-missing' || e.data[0] === 'music-narrow') { // it prints them as words, and why
        if (e.data[1] === pdfMusic.run) exportMusicNote(e.data[0]);
      }
    };
    // The PDF maker couldn't start, or stopped on an error. On an old device it can't load at all (its PDF library
    // needs Safari 15.4 or newer): say so, instead of leaving the export waiting with no PDF.
    pdfFormatter.onerror = function(e) {
      console.warn('The PDF maker stopped:', e.message);
      notyf.error("The PDF couldn't be made. If this keeps happening, update this device's browser, or try another device.");
    };
  }

  await loadExportSetups();
}

// The export setups: the Format menu and the Save buttons. Saving or deleting a setup refreshes just
// these (it used to run all of prepExport, which also blanked the preview).
async function loadExportSetups() {
  try {
    const result = await db.allDocs({
      include_docs: true,
      startkey: `cfg-${window.exportObject._id}`,
      endkey: `cfg-${window.exportObject._id}\ufff0`,
    });

    const userIdCfg = `cfg-${window.exportObject._id}${window.user._id}`;
    const cfgButtons = document.getElementById('cfg_buttons');
    cfgButtons.innerHTML = '';

    // The menu's order: your Default, your other setups, other people's, then the built-in ones. The first is
    // what an export starts with (#146, #131).
    let myDefault = '', mine = '', others = '';
    result.rows.forEach(row => {
      const option = label => `<option value="${escapeHtml(JSON.stringify(row.doc.cfg))}">${label}</option>`;
      if (row.doc._id === userIdCfg) {
        myDefault = option(`Your ${escapeHtml(row.doc.name || 'Default')}`);
      } else if (row.doc._id.startsWith(userIdCfg + ':')) { // a named one (saveExport adds ':' and the name)
        // The whole button saves (it used to be only its label); the × deletes. saveExport lights up the
        // new button once the list is rebuilt, since this one is replaced then (#131).
        cfgButtons.insertAdjacentHTML('beforeend', `
          <button class="btn" data-save-name="${escapeHtml(row.doc.name || 'Default')}" onclick="saveExport(this.dataset.saveName);">
            Save as ${escapeHtml(row.doc.name || 'Default')}<span class="export_close" title="Delete this format"
              onclick="event.stopPropagation(); deleteExportCfg(${escapeHtml(JSON.stringify(row.doc._id))});">×</span>
          </button>`);
        mine += option(`Your ${escapeHtml(row.doc.name || 'Default')}`);
      } else {
        const userId = row.doc._id.match(/u-[^:]*/)?.[0]; // up to the ':' of a named setup
        others += option(`${escapeHtml(window.users?.[userId] || userId?.slice(2) || 'Someone')}'s ${escapeHtml(row.doc.name || 'Default')}`);
      }
    });
    let innerHTML = myDefault + mine + others;

    // Add default button
    cfgButtons.insertAdjacentHTML('afterbegin', `
      <button class="btn export-default" data-save-name="" onclick="saveExport('');">Save as Default</button>`);

    // Add predefined options
    const opts = window.export.def_configs;
    for (const opt in opts) {
      innerHTML += `<option value="${escapeHtml(JSON.stringify(opts[opt]))}">${opt}</option>`;
    }
    innerHTML += `<option value='[]'>Custom</option>`;

    // Update format select
    const formatSelect = document.getElementById('format');
    formatSelect.innerHTML = innerHTML;

    // Trigger font face change
    document.getElementById('font_face').dispatchEvent(new Event('change', { bubbles: true }));

    // Handle status visibility
    const exportContainer = document.getElementById('export');
    if (window.songbook.showStatus) {
      exportContainer.classList.add('showStatus');
    } else {
      exportContainer.classList.remove('showStatus');
    }

  } catch (error) {
    reportDbError(error, 'load the export setups');
  }
}
// An export that's just been opened starts with the first setup in the menu: your Default if you saved one,
// else 1-column (#146). (It used to start with the form's built-in values, which match no setup: "Custom".)
function applyFirstExportSetup() {
  const formatSelect = document.getElementById('format');
  if (!formatSelect.options.length) return;
  formatSelect.selectedIndex = 0;
  formatSelect.dispatchEvent(new Event('change', { bubbles: true }));
}
// ---- The export form's controls (UX audit #17). The form's own fields are what a Format saves; these only
// stand in for them, so saved Formats, Copy and Paste are the same as before.
//   .seg[data-for]      a row of buttons for one select or number box: data-values "value=Label|…"; data-other
//                       adds a button that shows the field itself, for any other value; data-custom names the
//                       table of numbers a preset's "Custom" shows
//   select.font-select  the font menus, with plain names
//   #cat_exclude_chips  the categories, to tap in or out of the index's hidden "Leave out" list
const EXPORT_FONTS = [
  ['Times (serif)', [['Times-Roman', 'Times'], ['Times-Bold', 'Times Bold'], ['Times-Italic', 'Times Italic'], ['Times-BoldItalic', 'Times Bold Italic']]],
  ['Helvetica (plain)', [['Helvetica', 'Helvetica'], ['Helvetica-Bold', 'Helvetica Bold'], ['Helvetica-Oblique', 'Helvetica Italic'], ['Helvetica-BoldOblique', 'Helvetica Bold Italic']]],
  ['Courier (typewriter)', [['Courier', 'Courier'], ['Courier-Bold', 'Courier Bold'], ['Courier-Oblique', 'Courier Italic'], ['Courier-BoldOblique', 'Courier Bold Italic']]],
];
function setupExportForm() {
  const form = document.getElementById('export_form');
  if (!form) return;
  // Symbol and ZapfDingbats aren't fonts for words: kept, unlisted, so an old Format that has one still loads
  const fontOptions = EXPORT_FONTS.map(([group, fonts]) => `<optgroup label="${group}">`
      + fonts.map(([value, label]) => `<option value="${value}">${label}</option>`).join('') + '</optgroup>').join('')
    + '<option value="Symbol" hidden>Symbol</option><option value="ZapfDingbats" hidden>ZapfDingbats</option>';
  form.querySelectorAll('select.font-select').forEach(select => {
    select.innerHTML = fontOptions;
    select.value = select.id === 'index_first_line_font' ? 'Times-Italic' : 'Times-Roman';
  });

  form.querySelectorAll('.seg[data-for]').forEach(seg => {
    const field = document.getElementById(seg.dataset.for);
    const choices = seg.dataset.values.split('|').map(pair => pair.split('='));
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', seg.closest('.export-row')?.querySelector('.export-name')?.textContent || '');
    seg.innerHTML = choices.map(([value, label]) => `<button type="button" data-value="${escapeHtml(value)}">${escapeHtml(label)}</button>`).join('')
      + (seg.dataset.other ? `<button type="button" data-other>${escapeHtml(seg.dataset.other)} ${icon('chevron-down')}</button>` : '')
      + (seg.dataset.custom ? '<button type="button" data-custom>Custom ' + icon('chevron-down') + '</button>' : '');
    seg.addEventListener('click', e => {
      const button = e.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-other')) {
        seg.classList.add('other-open');
        syncExportForm();
        field.focus();
        return;
      }
      if (button.hasAttribute('data-custom')) {
        // shows the numbers; the menu turns to Custom by itself once one of them is changed
        seg.classList.toggle('custom-open');
        syncExportForm();
        return;
      }
      seg.classList.remove('other-open');
      field.value = button.dataset.value;
      field.dispatchEvent(new Event('change', { bubbles: true })); // the form's change handler syncs
    });
  });

  document.getElementById('cat_exclude_chips').addEventListener('click', e => {
    const chip = e.target.closest('button[data-cat]');
    if (!chip) return;
    const out = excludedCategories();
    const at = out.indexOf(chip.dataset.cat);
    if (at < 0) out.push(chip.dataset.cat);
    else out.splice(at, 1);
    const input = document.getElementById('index_cat_exclude');
    input.value = out.join(',');
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
const excludedCategories = () => document.getElementById('index_cat_exclude').value.split(',').map(c => c.trim()).filter(Boolean);
const excludeChip = cat => `<button type="button" class="export-chip" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`;
// The church's categories as chips, under the list's own headings ("----- Seasons" starts a group, #84). Also
// finds the "Work to do" group the index leaves out by default: the categories under a heading with "work to
// do" in it, or with no such heading, any starting with "Needs", and Duplicate.
async function loadExcludeChips() {
  let list = [];
  try {
    list = (await db.get('categories')).categories || [];
  } catch (err) {
    if (err.status !== 404) console.warn("Couldn't read the categories for the export:", err);
  }
  const groups = [{ heading: '', cats: [] }], seen = new Set();
  list.forEach(raw => {
    const cat = String(raw).trim();
    const divider = cat.match(/^-{3,}\s*(.*)$/);
    if (divider) groups.push({ heading: divider[1].trim(), cats: [] });
    else if (cat && !seen.has(cat)) { seen.add(cat); groups[groups.length - 1].cats.push(cat); }
  });
  const work = groups.find(g => /work to do/i.test(g.heading))?.cats
    || [...seen].filter(cat => /^needs\b/i.test(cat) || /^duplicates?$/i.test(cat));
  window.exportWorkGroup = work;
  document.getElementById('cat_exclude_chips').innerHTML = groups.filter(g => g.cats.length).map(g => `<div class="export-chip-group">
      ${g.heading ? `<small class="export-chip-heading">${escapeHtml(g.heading)}</small>` : ''}
      <div class="export-chips">${g.cats.map(excludeChip).join('')}</div></div>`).join('');
  const input = document.getElementById('index_cat_exclude');
  input.value = exportSettingValue(input, input.value); // the page's own starting value is the old default too
  syncExportForm();
}
// The line under Download: what's in the PDF ("Sunday Songs · 24 songs · 31 pages"). The page count comes with
// each new PDF; until then it's left off.
function exportInfo(pages) {
  const ob = window.exportObject;
  if (!ob) return;
  // (one song's export just says its title and pages: "1 song" goes without saying)
  const songs = Array.isArray(ob.songs) ? ob.songs.filter(s => !s.reading && !isBookExtra(s.id || s._id)).length : null;
  const parts = [ob.title, songs !== null && `${songs} ${songs === 1 ? 'song' : 'songs'}`];
  if (pages) parts.push(`${pages} ${pages === 1 ? 'page' : 'pages'}`);
  document.getElementById('export_info').textContent = parts.filter(Boolean).join(' · ');
  exportScriptNote();
}
// The PDF prints Hindi (Devanagari) and Arabic letters with fonts of their own (#161), which pdfformatter.js loads
// when a book has those letters. Offline, on a device that never saved them, they can't load, and those letters
// come out as the wrong symbols: then the export says which songs have them. The PDF maker says which fonts were
// missing for this export (exportFontsMissing, set by its 'script-fonts' message).
function exportScriptNote() {
  const note = document.getElementById('export_script_note');
  const ob = window.exportObject;
  if (!note || !ob) return;
  const docs = Array.isArray(ob.songs) ? ob.songs.map(song => song.doc).filter(Boolean) : [ob];
  // only the songs whose letters lost their font: Arabic songs when the Arabic font is missing, Hindi for Hindi
  const missing = window.exportFontsMissing || [];
  const lost = [missing.some(name => /Arabic/.test(name)) && 'ar', missing.some(name => /Devanagari/.test(name)) && 'hi'];
  const found = docs.filter(doc => scriptLangs(doc).some(lang => lost.includes(lang)));
  note.hidden = !found.length;
  if (!found.length) return;
  const names = found.slice(0, 3).map(doc => `"${doc.title}"`).join(', ') + (found.length > 3 ? ` and ${found.length - 3} more` : '');
  note.textContent = `${found.length === 1 ? '1 song has' : `${found.length} songs have`} Hindi or Arabic letters (${names}). `
    + "Their fonts couldn't load, so those letters come out as the wrong symbols. Export again once you're online.";
}
// Brings the stand-ins in line with the fields: after a click, a Format, Paste, or any change
function syncExportForm() {
  const form = document.getElementById('export_form');
  const value = id => document.getElementById(id).value;
  form.querySelectorAll('.seg[data-for]').forEach(seg => {
    const field = document.getElementById(seg.dataset.for);
    let matched = false;
    seg.querySelectorAll('button[data-value]').forEach(button => {
      const on = button.dataset.value === String(field.value);
      button.setAttribute('aria-pressed', String(on));
      if (on) matched = true;
    });
    if (seg.dataset.other) {
      seg.querySelector('[data-other]').setAttribute('aria-pressed', String(!matched));
      seg.classList.toggle('show-field', !matched || seg.classList.contains('other-open'));
    }
    if (seg.dataset.custom) {
      const custom = field.value === 'custom';
      seg.querySelector('[data-custom]').setAttribute('aria-pressed', String(custom));
      document.getElementById(seg.dataset.custom).hidden = !custom && !seg.classList.contains('custom-open');
    }
  });

  form.classList.toggle('paper-phone', value('paper_size') === 'PHONE');
  const booklet = value('page_layout').includes('booklet'); // left and right margins are inside and outside
  form.querySelectorAll('[data-booklet]').forEach(span => {
    span.dataset.plain ??= span.textContent;
    span.textContent = booklet ? span.dataset.booklet : span.dataset.plain;
  });

  // (a name in the list that isn't a category gets no chip: it matches nothing, and stays as it was saved)
  const chips = document.getElementById('cat_exclude_chips');
  const out = excludedCategories();
  const shownOut = [...chips.querySelectorAll('[data-cat]')].filter(chip => {
    const left = out.includes(chip.dataset.cat);
    chip.setAttribute('aria-pressed', String(left));
    return left;
  }).map(chip => chip.dataset.cat);
  // the whole Work to do group says so; a few say their names; more say how many
  const work = window.exportWorkGroup || [];
  const isWork = work.length && shownOut.length === work.length && work.every(cat => shownOut.includes(cat));
  document.getElementById('cat_exclude_summary').textContent = 'Leaving out: ' + (isWork ? '"Work to do" categories'
    : shownOut.length > 3 ? `${shownOut.slice(0, 2).join(', ')} and ${shownOut.length - 2} more`
    : shownOut.join(', ') || 'none');
  // rows that do nothing until an index is on
  const catIndex = value('display_cat_index') !== 'no-index';
  document.getElementById('cat_exclude_row').hidden = !catIndex;
  document.getElementById('index_sizes_row').hidden = !catIndex
    && value('display_index') === 'no-index' && value('display_scrip_index') === 'no-index';

  document.getElementById('first_line_row').hidden = value('display_index') === 'no-index';

  // Each folded card's line says what's set inside it, with small drawings, so it can be checked without
  // opening it (parts are HTML: anything typed in the form is escaped)
  const say = (id, parts) => { document.getElementById(id + '_summary').innerHTML = parts.filter(Boolean).join(' · '); };
  const preset = id => value(id) === 'custom' ? 'Custom' : value(id)[0].toUpperCase() + value(id).slice(1);

  // Words & titles: the sample title in the chosen font, as the PDF will set it
  const font = document.getElementById('font_face');
  const face = value('font_face');
  const family = /^Helvetica/.test(face) ? 'Helvetica, Arial, sans-serif' : /^Courier/.test(face) ? '"Courier New", Courier, monospace' : '"Times New Roman", Times, serif';
  const title = value('songtitle_format').replace('${num}', '1') + 'Arise' + (value('scripture_location') === 'in-title' ? ' (Jude 1)' : '');
  say('export_words', [
    `<span class="font-sample" style="font-family: ${family}; font-weight: ${/Bold/.test(face) ? 'bold' : 'normal'}; font-style: ${/Italic|Oblique/.test(face) ? 'italic' : 'normal'}">${escapeHtml(title.trim())}</span>`,
    escapeHtml(font.options[font.selectedIndex]?.textContent || face),
    value('scripture_location') === 'under-title' && 'Scripture under it',
    !document.body.classList.contains('song') && { no: 'Book title in column 1', span: 'Book title across the top', page: 'Title page' }[value('hide_booktitle')],
    value('ccli').trim() ? `CCLI ${escapeHtml(value('ccli').trim())}` : 'No CCLI',
  ]);

  // Page & printing: a drawing of the paper (one sheet, a sheet with its back, or an open booklet with its
  // fold), with the margins dashed and the columns; then the words, with the margins' size
  const layoutName = value('page_layout'); // (booklet, from above, is any of the booklet ones)
  const wide = value('paper_orientation') === 'landscape' && value('paper_size') !== 'PHONE';
  const [pw, ph] = booklet ? [13, 18] : wide ? [22, 17] : [17, 22]; // a booklet's page is half a sheet
  const m = { narrow: 1.8, normal: 2.6, wide: 3.8, phone: 1.4 }[value('margin')] ?? 2.6;
  const cols = Math.max(1, Math.min(6, parseInt(value('columns'), 10) || 1));
  const page = (x, y) => `<rect x="${x + .5}" y="${y + .5}" width="${pw - 1}" height="${ph - 1}" rx="1.2"/>`
    + `<rect class="page-icon-margin" x="${x + m}" y="${y + m}" width="${pw - 2 * m}" height="${ph - 2 * m}"/>`
    + Array.from({ length: cols - 1 }, (_, i) => {
      const cx = (x + m + (i + 1) * (pw - 2 * m) / cols).toFixed(1);
      return `<line x1="${cx}" y1="${y + m}" x2="${cx}" y2="${y + ph - m}"/>`;
    }).join('');
  let drawing, w, h;
  if (booklet) { // two pages side by side, joined at the fold
    [w, h] = [pw * 2, ph];
    drawing = page(0, 0) + page(pw, 0) + `<line class="page-icon-fold" x1="${pw}" y1="0" x2="${pw}" y2="${ph}"/>`;
  } else if (layoutName === 'double-sided') { // the back sheet peeking out behind
    [w, h] = [pw + 3, ph + 3];
    drawing = `<rect class="page-icon-back" x="3.5" y=".5" width="${pw - 1}" height="${ph - 1}" rx="1.2"/>` + page(0, 3);
  } else {
    [w, h] = [pw, ph];
    drawing = page(0, 0);
  }
  const edges = ['paper_margin_top', 'paper_margin_bottom', 'paper_margin_left', 'paper_margin_right'].map(id => parseFloat(value(id)) || 0);
  const [lo, hi] = [Math.min(...edges), Math.max(...edges)];
  const layout = { 'single-sided': 'One side', 'double-sided': 'Both sides', booklet: 'Booklet', 'adobe-booklet': 'Booklet (Adobe)' };
  const binding = parseFloat(value('paper_margin_gutter')) || 0;
  say('export_page', [
    `<svg class="page-icon" aria-hidden="true" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${drawing}</svg>${layout[layoutName]}`,
    `${preset('margin')} margins (${lo === hi ? `${lo}"` : `${lo}–${hi}"`})`,
    binding && `Binding ${binding}"`,
  ]);

  // Index: a badge for each list that's on, and where it goes
  const where = { 'on-new-page': 'own page', 'no-page-break': 'after the songs' };
  const lists = [['display_index', 'A–Z'], ['display_cat_index', 'Category'], ['display_scrip_index', 'Scripture']]
    .filter(([id]) => value(id) !== 'no-index')
    .map(([id, name]) => `<span class="sum-badge" title="${name} index: ${where[value(id)]}">${name}</span>`);
  say('export_index', lists.length ? [lists.join(' '), `${preset('index')} size`] : ['None']);

  const marks = [['print_a', icon('check')], ['print_n', icon('tilde')], ['print_r', icon('close')]].filter(([id]) => document.getElementById(id).checked).map(([, mark]) => mark);
  say('export_status', [marks.length ? `Only ${marks.join(' ')}` : 'Every song']);
}
function export_form_summary_update() {
  // Helper function to get element value
  const getValue = (id) => {
    const el = document.getElementById(id);
    return el.type === 'checkbox' ? el.checked : el.value;
  };

  // Helper function to compare arrays
  const arraysEqual = (a, b) => {
    if (a.length !== b.length) return false;
    return a.every((val, i) => val === b[i]);
  };
  const arraysOfObjectsEqual = (a, b) => {
    if (a.length !== b.length) return false;

    // Use every() to check all objects
    return a.every((objA, i) => {
      const objB = b[i];
      // Check if the name and value strings are strictly equal (an old saved true/false read as the form shows it)
      const element = document.getElementById(objB.name);
      return objA.name === objB.name &&
        (element ? exportSettingValue(element, objA.value) === exportSettingValue(element, objB.value) : objA.value === objB.value);
    });
  };

  // Which margin preset the numbers match
  const margins = [
    parseFloat(document.getElementById('paper_margin_top').value),
    parseFloat(document.getElementById('paper_margin_right').value),
    parseFloat(document.getElementById('paper_margin_bottom').value),
    parseFloat(document.getElementById('paper_margin_left').value),
    parseFloat(document.getElementById('column_gutter').value),
    parseFloat(document.getElementById('paper_margin_gutter').value)
  ];
  
  const marginName = Object.entries(window.export.margins).find(([name, values]) => 
    arraysEqual(values, margins)
  )?.[0] || 'custom';

  document.getElementById('margin').value = marginName;

  // Which text size preset the numbers match
  const textValues = window.export.text.default.map(item => ({
    name: item.name,
    value: getValue(item.name)
  }));

  const textName = Object.entries(window.export.text).find(([name, values]) => 
    arraysOfObjectsEqual(values, textValues)
  )?.[0] || 'custom';


  document.getElementById('text').value = textName;

  // Which index size preset the numbers match (not the categories left out: the presets carry a list, but a
  // tapped category isn't a size)
  const indexSizes = list => list.filter(item => item.name !== 'index_cat_exclude');
  const indexValues = indexSizes(window.export.index.default).map(item => ({
    name: item.name,
    value: getValue(item.name)
  }));

  const indexName = Object.entries(window.export.index).find(([name, values]) =>
    arraysOfObjectsEqual(indexSizes(values), indexValues)
  )?.[0] || 'custom';

  document.getElementById('index').value = indexName;

  // Which Format it all matches, after the presets above (a Format lists "text", "margin" and "index": with
  // them read first, changed sizes still showed the Format they no longer matched)
  const formatSelect = document.getElementById('format');
  formatSelect.value = JSON.stringify([]);
  for (const option of formatSelect.options) {
    const values = JSON.parse(option.value);
    if (values.length === 0) continue;

    const opts = values.map(item => ({
      name: item.name,
      value: getValue(item.name)
    }));
    if (arraysOfObjectsEqual(opts, values)) {
      formatSelect.value = option.value;
      break; // first match wins, so "Your Default" shows ahead of a built-in preset
    }
  }

  syncExportForm(); // the button rows, the tables and the "More options" summary

  // Auto refresh
  if (document.getElementById('auto_refresh').checked) {
    clearTimeout(window.exportTimeout);
    window.exportTimeout = setTimeout(generatePdf, 200);
  }
}
function read_config_form(){
  // Like jQuery serializeArray: checked boxes read 'on', unchecked and disabled fields are left out.
  // pdfformatter.js tests for 'on', so serializeForm's true/false values won't do here.
  let new_opts = {};
  for(let [name, value] of new FormData(document.getElementById('export_form'))) {
    new_opts[name] = value;
  }
  return new_opts;
}
// The link of the row before or after the open one in the songbook's list, as the list shows it now (#173): a
// song, a reading, a chapter of the Bible or a verse its search found. Rows are found by their links, not their
// ids, since a reading has no id of its own: it's a line in a songbook, and a chapter of the Bible isn't saved
// anywhere. Its link is all it has. A song's link ends in its id, so songs go just as they did before.
// Section headings and notes are skipped (nothing to open). null at either end.
// It starts from the open row, which is already lit (updateAllLinks), and steps to the one beside it, so a
// list of 1,400 songs is no slower than a list of 10.
function neighborLink(before) {
  let li = document.querySelector('#songbook_content ul.list > li.song-highlight');
  while (li && (li = before ? li.previousElementSibling : li.nextElementSibling)) {
    if (li.dataset.songId === 'section') continue;
    const link = li.querySelector('a')?.getAttribute('href');
    if (link) return link;
  }
  return null;
}
// The id of the songbook before or after the open one in the Songbooks list, as the list shows it now. null
// at either end.
function neighborRow(listSel, idKey, currentId, before) {
  const ids = [...document.querySelectorAll(`${listSel} > li`)].map(li => li.dataset[idKey]).filter(id => id && !isBookExtra(id));
  const at = ids.indexOf(currentId);
  if (at < 0) return null;
  return ids[before ? at - 1 : at + 1] || null;
}

// Touch gestures on a phone. The side panels (Song Categories, "Add songs", the export Preview) open and
// close with a sideways swipe or a tap on their tab ('right'); the columns pull down to close, slide out the
// column behind, or swipe to the next song ('top').
// A touch is either a scroll or a swipe, decided by its first few pixels of movement. Once it goes up or
// down it's a scroll and nothing here moves, so scrolling a list never opens or closes a panel. Nothing is
// moved until a touch is known to be a swipe, and everything moved is put back if it's cancelled.
const isPhone = () => window.matchMedia('(max-width: 39.99rem)').matches; // the phone layout in style.css
// The first song opened on a phone says the swipe is there (UX audit #15): once per device, then never again
function swipeHintOnce() {
  if (!isPhone()) return;
  try {
    if (localStorage.getItem('yCantaSwipeHint')) return;
    localStorage.setItem('yCantaSwipeHint', '1');
  } catch (err) { return; } // a private window: no way to say "once", so don't say it every time
  setTimeout(() => notyf.open({
    type: 'info',
    duration: 6000,
    background: 'var(--song-color)',
    message: 'Tip: swipe sideways on a song for the next or previous one. Help, in the menu under your name, has more.',
  }), 800);
}
function makeDraggable(dragEl, dragAction, dragSide='right') {
  const DECIDE = 10;    // px of movement before a touch counts as a scroll or a swipe
  const SIDEWAYS = 1.5; // a swipe goes at least this much more sideways than up or down
  let armed = false;    // this touch may become a swipe
  let axis = null;      // 'x' sideways, 'y' up or down, null not decided yet
  let startx = 0, starty = 0, baseX = 0, baseY = 0;
  let active = null, slideoutEl = null, row = null;
  let dragTop = false, slideout = false, slideback = false, navigate = false;

  const at = el => { const m = new DOMMatrixReadOnly(getComputedStyle(el).transform); return [m.m41, m.m42]; };

  // the swipe has begun: things follow the finger with no animation
  function begin() {
    // a side panel shows in full while it's dragged, not just its tab (style.css)
    if (dragSide === 'right') dragEl.classList.add('sidebar-dragging');
    if (dragSide === 'right' || dragTop) {
      dragEl.style.transition = 'all 0s';
      if (dragTop && active) active.style.transition = 'all 0s';
    } else if (slideout) {
      slideoutEl.style.transition = 'all 0s';
    } else if (slideback) {
      dragEl.style.transition = 'all 0s';
    } else if (navigate) {
      row.style.transition = 'transform 0s';
    }
  }
  // put back everything the swipe moved, so the page's own layout takes over again
  function putBack() {
    if (dragSide === 'right') dragEl.classList.remove('sidebar-dragging');
    if (dragSide === 'right' || dragTop) {
      dragEl.style.removeProperty('transform');
      dragEl.style.removeProperty('transition');
      if (dragTop && active) {
        active.style.removeProperty('transform');
        active.style.removeProperty('transition');
      }
    } else if (slideout) {
      slideoutEl.removeAttribute('style');
    } else if (slideback) {
      dragEl.removeAttribute('style');
      dragEl.classList.add('slidout');
    } else if (navigate) {
      row.removeAttribute('style');
    }
  }

  dragEl.addEventListener('touchstart', function(e) {
    armed = false;
    axis = null;
    dragTop = slideout = slideback = navigate = false;
    if (!isPhone() || e.touches.length > 1) return; // not the phone layout, or a pinch
    const touch = e.changedTouches[0];
    startx = touch.clientX;
    starty = touch.clientY;

    if (dragSide === 'right') {
      const inUse = (window.songEditing && e.target.closest('#song')) ||
                    (window.songbookEditing && e.target.closest('#songList')) ||
                    e.target.closest('#export');
      // a closed panel swipes open from its tab (all that shows of it); an open one from anywhere on it
      if (!inUse || (!dragEl.classList.contains('sidebar-open') && !e.target.closest('.sidebar-tab'))) return;
      baseX = at(dragEl)[0];
      armed = true;
      return;
    }

    // 'top': not over a side panel (it has its own swipe)
    if (e.target.closest('.sidebar')) return;
    const editing = window.songEditing || window.songbookEditing;
    active = document.getElementsByClassName('active')[0];
    if (active === dragEl) active = null;
    slideoutEl = (!document.body.classList.contains('song') && document.body.classList.contains('export') ?
                  dragEl.previousElementSibling.previousElementSibling : dragEl.previousElementSibling);
    row = dragEl.getElementsByClassName('row')[0];
    [baseX, baseY] = at(dragEl);
    if (starty < remToPx(7.5)) {
      dragTop = true; // pull down to close, editing too (leaving an editor asks about unsaved changes)
    } else if (editing) {
      return; // the sideways gestures aren't used while editing
    } else if (dragEl.classList.contains('slidout')) {
      slideback = true;
    } else if (startx < window.innerWidth / 5) {
      slideout = true;
    } else if (window.innerWidth * .25 < startx && startx < window.innerWidth * .75 && row &&
               (document.body.classList.contains('song') ? dragEl.id === 'song' :
                 dragEl.id === 'songList' && document.body.classList.contains('songList') && !document.body.classList.contains('export'))) {
      navigate = true; // a song: to the next or previous song; a songbook's list: to the next or previous songbook
    } else {
      return;
    }
    armed = true;
  }, {passive: true});

  dragEl.addEventListener('touchmove', function(e) {
    if (!armed) return;
    if (e.touches.length > 1 || window.sortableHolding) { // a pinch, or a row being dragged: not a swipe
      if (axis) putBack();
      armed = false;
      return;
    }
    const touch = e.changedTouches[0];
    const dx = touch.clientX - startx;
    const dy = touch.clientY - starty;

    if (!axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < DECIDE) return;
      axis = Math.abs(dx) > SIDEWAYS * Math.abs(dy) ? 'x' : 'y';
      // a pull-down goes down; everything else here goes sideways. Anything else is a scroll: let it be.
      if (axis !== (dragTop ? 'y' : 'x')) {
        armed = false;
        return;
      }
      begin();
    }
    if (e.cancelable) e.preventDefault(); // it's a swipe: the page doesn't scroll along with it

    const dist = baseX + dx;
    if (dragSide === 'right') {
      dragEl.style.transform = 'translate3d(' + Math.min(Math.max(dist, 0), dragEl.offsetWidth) + 'px, 0, 0)';
    } else if (dragTop) {
      const disty = Math.max(baseY + dy, 0);
      dragEl.style.transform = 'translate3d(0,' + disty + 'px, 0)';
      if (active) {
        active.style.transform = 'translate3d(0, calc(' + disty + 'px + 4rem), 0)';
      }
    } else if (slideout) {
      if (dist > 25) {
        slideoutEl.style.transform = 'translate3d(' + -(dist - 25) * 4 + 'px, 0, 0)';
      }
    } else if (slideback) {
      if (dist < -25) {
        dragEl.classList.remove('slidout');
        dragEl.style.transform = 'translate3d(' + (dist + 25) * 4 + 'px, 8rem, 0)';
        dragEl.style.width = 'min(80%, 300px)';
        dragEl.style.height = 'calc(var(--screen-height) - 8rem)'; // as .slidout in style.css
        dragEl.style['z-index'] = dist < -100 ? '2' : '7';
      }
    } else if (navigate) {
      if (Math.abs(dist) > 50) {
        row.style.transform = 'translate3d(' + dist + 'px, 0, 0)';
        row.style.opacity = '0.5';
      }
    }
  }, false);

  dragEl.addEventListener('touchend', function(e) {
    const swiped = armed && axis;
    armed = false;
    if (!swiped) return; // a tap or a scroll: nothing was moved
    const touch = e.changedTouches[0];
    const dx = touch.clientX - startx;
    const dy = touch.clientY - starty;

    if (dragSide === 'right') {
      // open with a swipe left and close with a swipe right, a quarter of the panel's width or more
      const open = dragEl.classList.contains('sidebar-open');
      const far = Math.max(50, dragEl.offsetWidth / 4);
      if ((!open && dx < -far) || (open && dx > far)) {
        dragAction(dragEl);
        if (e.cancelable) e.preventDefault();
      }
      putBack();
    } else if (slideback) {
      if (dx < -100) {
        if (e.cancelable) e.preventDefault();
        dragEl.removeAttribute('style'); // stays slid back
      } else {
        putBack();
      }
    } else if (slideout) {
      if (dx > 100) {
        if (e.cancelable) e.preventDefault();
        slideoutEl.classList.add('slidout');
      }
      slideoutEl.removeAttribute('style');
    } else if (navigate) {
      if (Math.abs(dx) > 100) {
        if (e.cancelable) e.preventDefault();
        // a swipe right goes back (the one before), a swipe left goes on (the one after); past either end, up
        const back = dx > 0;
        const songView = dragEl.id === 'song';
        // a song or a reading: the next row's own link; in the Bible, the next chapter, the same as its buttons,
        // whatever a search lists (#173); a songbook: the next songbook
        const bibleNear = songView && window.songbook?._id === 'sb-bible' && window.readingShown?.near;
        const neighbor = bibleNear ? (back ? bibleNear.before : bibleNear.after)
                       : songView ? neighborLink(back)
                       : neighborRow('#songbooks_container ul.list', 'songbookId', window.songbook._id, back);
        if (neighbor) {
          row.style.transform = back ? 'translate3d(-100%, 0, 0)' : 'translate3d(100%, 0, 0)';
          location.hash = songView ? neighbor : '#' + neighbor;
        } else {
          location.hash = songView ? '#' + formatSbID(window.songbook._id) : '#songbooks';
        }
      }
      setTimeout(() => row.removeAttribute('style'), 30);
    } else if (dragTop) {
      if (dy > 200) { // pulled down far enough: close this column
        dragAction();
        if (e.cancelable) e.preventDefault();
        // right after the move (and its "are you sure?" when editing): it slides on to the new page, or, when
        // the move was cancelled to keep editing, back to where it was
        setTimeout(putBack, 0);
        return;
      }
      putBack();
    }
  }, false);

  // the browser took the touch over (or a call, an alert): put everything back
  dragEl.addEventListener('touchcancel', function() {
    if (armed && axis) putBack();
    armed = false;
  }, false);
}

window.addEventListener('load', function() {
  // For side panels that toggle open/closed
  makeDraggable(document.getElementById('song-edit'), function(el) {
    el.classList.toggle('sidebar-open');
  });
  makeDraggable(document.getElementById('songListEdit'), function(el) {
    el.classList.toggle('sidebar-open');
  });
  makeDraggable(document.getElementById('exportPreview'), function(el) {
    el.classList.toggle('sidebar-open');
  });

  // For main panels that navigate on drag
  makeDraggable(document.getElementById('songbookList'), function() {
    window.location.hash = '';
  }, 'top');
  makeDraggable(document.getElementById('songList'), function() {
    window.location.hash = '#songbooks';
  }, 'top');
  makeDraggable(document.getElementById('song'), function() {
    window.location.hash = '#' + formatSbID(window.songbook._id);
  }, 'top');
  makeDraggable(document.getElementById('export'), closeExport, 'top');
}, false);

// The export's band (index.html): make the PDF again, or leave the export for the page it was opened from.
// Each PDF asked for gets a run number, so sheet music drawn for an older one can't land in a newer one (#175).
function generatePdf() {
  pdfMusic.run += 1;
  pdfMusic.object = window.exportObject;
  exportMusicNote(null);
  pdfFormatter.postMessage([exportForPdf(window.exportObject), read_config_form(), pdfMusic.run]);
}

// ---- Sheet music in the PDF (#175) ----
// With "Music: Show", the PDF maker (pdfformatter.js, a worker that can't draw music) asks this page for the
// sheet music of the songs that have it, at its column's width and the book's word size. Each song is drawn by
// Music.pdf (music.js) into one SVG per line of music, one song at a time so the page stays usable, and only the
// drawings go back. The PDF maker never gets the music files themselves (exportForPdf takes them out).
const pdfMusic = { run: 0, object: null }; // the newest PDF asked for, and the export it was asked for

// The export as the PDF maker gets it: a song's music file (big, and the PDF maker can't use it) becomes just
// "music: true", so it knows which songs have some. The export itself keeps it (the JSON download needs it).
function exportForPdf(ob) {
  const withoutFile = doc => (doc?.music ? { ...doc, music: true } : doc);
  if (Array.isArray(ob?.songs)) return { ...ob, songs: ob.songs.map(song => (song.doc?.music ? { ...song, doc: withoutFile(song.doc) } : song)) };
  return withoutFile(ob);
}

// The PDF maker's question: draw these songs' music (list: places in the export's songs, -1 for a song exported
// on its own) at this width in points and this size. The answer always goes back, even on a problem, since the
// PDF maker waits for it: {place: {covered, systems}} (a song left out prints as words), or null when a newer
// PDF has been asked for meanwhile (then the PDF maker drops this one).
async function drawPdfMusic(run, width, zoom, list) {
  let answer = {};
  const progress = document.getElementById('pdf_progress_text');
  try {
    if (run !== pdfMusic.run || !window.Music) return;
    const ob = pdfMusic.object;
    for (let n = 0; n < list.length; n++) {
      if (run !== pdfMusic.run) return;
      const doc = list[n] < 0 ? ob : ob?.songs?.[list[n]]?.doc;
      if (!Music.has(doc)) continue;
      progress.textContent = `Music ${n + 1} of ${list.length}`;
      try {
        const drawn = await Music.pdf(doc, width, { zoom });
        if (drawn.systems.length) answer[list[n]] = { covered: drawn.covered, systems: drawn.systems };
      } catch (err) {
        if (err.code === 'offline') { // the drawing library can't load: every song prints as words
          if (run === pdfMusic.run) exportMusicNote('music-missing');
          answer = {};
          return;
        }
        console.warn(`The music for "${doc.title}" couldn't be drawn for the PDF:`, err);
      }
      await new Promise(resolve => setTimeout(resolve, 0)); // a moment for the page between songs
    }
  } finally {
    pdfFormatter.postMessage(['music', run, run === pdfMusic.run ? answer : null]);
  }
}

// The line under Download when songs with music print as words (#175): null hides it
function exportMusicNote(why) {
  const note = document.getElementById('export_music_note');
  if (!note) return;
  note.hidden = !why;
  note.textContent = why === 'music-narrow'
    ? 'The columns are too narrow for sheet music, so the songs print as words. Fewer columns or smaller text makes room.'
    : "The sheet music needs the internet the first time it's printed, so the songs print as words. Export again once you're online.";
}
function closeExport() {
  window.location.hash = window.location.hash.replace('?export', '');
}


function bindSearch(element, search_prefix) {
  document.body.addEventListener('click', function(event) {
    // Check if clicked element matches selector and we're not in edit/export modes
    const target = event.target.closest(element); // the click may land on a <mark> inside it
    if (target) {
      if (window.songEditing || window.songbookEditing || document.body.classList.contains('export')) {
        return;
      }
      
      // Get search input and set value
      const searchInput = document.querySelector('#songbook_content .search');
      if (searchInput) {
        searchInput.value = `"${search_prefix + target.textContent}"`;
        
        // Trigger keyup event
        const keyupEvent = new KeyboardEvent('keyup', {
          bubbles: true,
          cancelable: true
        });
        searchInput.dispatchEvent(keyupEvent);
      }
    }
  });
}

function confirmWhenEditing(oldHashList, newHashList) {
  // Early return if not editing
  if (!window.songEditing && !window.songbookEditing) {
    return false;
  }

  const confirmMessages = [];
  const changes = [];

  // Check song editing state
  if (window.songEditing) {
    const songTitle = document.querySelector('#song .song-title a')?.textContent || 'Current Song';
    // No oldHashList means a direct call (e.g. logout), so always ask, if anything changed
    if (!oldHashList || oldHashList[1]?.[1] === 'edit') {
      if (songEditChanged()) {
        confirmMessages.push('songEditing');
        changes.push(`Song: ${songTitle}`);
      } else { // nothing changed: just leave the editor, as a confirmed leave does
        window.songEditing = false;
        window.song._id = '';
      }
    }
  }

  // Check songbook editing state
  if (window.songbookEditing) {
    const songbookTitle = document.getElementById('songbook_title')?.textContent || 'Current Songbook';
    if (!oldHashList || (oldHashList[0]?.[1] === 'edit' &&
        oldHashList[0].join() !== newHashList?.[0]?.join())) {
      confirmMessages.push('songbookEditing');
      changes.push(`Songbook: ${songbookTitle}`);
    }
  }

  // If there are changes to confirm
  if (confirmMessages.length > 0) {
    const message = `If you leave this page, you will lose your changes to:\n- ${changes.join('\n- ')}`;
    
    if (confirm(message)) {
      // User confirmed - reset editing states
      confirmMessages.forEach(state => {
        window[state] = false;
        if (state === 'songEditing') {
          window.song._id = '';
        } else if (state === 'songbookEditing') {
          window.songbook._id = '';
        }
      });
      return false;
    } else {
      // User cancelled - reset column styles and return true to prevent navigation
      document.querySelectorAll('.column').forEach(column => {
        column.removeAttribute('style');
      });
      return true;
    }
  }
  return false;
}

//fun little function for counting syllables.  Need to create breaks in the line instead... if we were to use this for Chord positioning.
function count(word) {
  word = word.toLowerCase(); 
  word = word.replace(/(?:[^laeiouy]|ed|[^laeiouy]e)$/, ''); 
  word = word.replace(/^y/, ''); 
  //return word.match(/[aeiouy]{1,2}/g).length; 
  var syl = word.match(/[aeiouy]{1,2}/g);
  console.log(syl);
  if(syl) {
    //console.log(syl);
    return syl.length;
  }
}

async function songInSongbooks(song_id){
  let result = await db.allDocs({
    include_docs: true,
    startkey: 'sb-',
    endkey: 'sb-\ufff0',
  });
  return result.rows.filter(sb => sb.doc.songrefs.map(ref => ref.id).indexOf(song_id) > -1);  
}

// Define a function to format the date with desired format
function formatDate(date) {
  return new Date(date).toLocaleTimeString(undefined, {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// The song's languages for its Info (#90): saved, seen from its letters, or the church's usual one
function songLangInfo(doc) {
  const saved = savedLangs(doc);
  const seen = saved.length ? [] : scriptLangs(doc);
  const names = codes => codes.map(code => escapeHtml(languageName(code).label)).join(', ');
  const line = saved.length ? names(saved)
    : seen.length ? `${names(seen)} (from its letters)`
    : `${names([churchLang()])} (the church's usual)`;
  return `<small class="song-langs">Language: ${line}</small><br>`;
}
// The Info window (#dialog) is round on every screen (Carl's design) and never taller than 80% of the screen
// (style.css). On a short screen, such as a phone on its side, its words scroll. They get what's left of that 80%
// after the window's padding, the heading, the title and the room kept for the × at the bottom (the CSS alone
// left out the heading and title, so the words ran under the × and out of the window, #90). That keeps the
// scrolling words in the window's middle, clear of its curved top and bottom, with nothing under the ×.
// Measured again when the words change (versions fill in later) and when the screen turns.
let infoWindowWatched = false;
function fitInfoWindow() {
  const dialog = document.getElementById('dialog');
  if (!dialog) return;
  const content = dialog.querySelector('.content');
  if (!infoWindowWatched) {
    infoWindowWatched = true;
    new MutationObserver(fitInfoWindow).observe(content, { childList: true, subtree: true, characterData: true });
    window.addEventListener('resize', fitInfoWindow);
  }
  if (dialog.style.display === 'none') return;
  const px = (el, prop) => parseFloat(getComputedStyle(el)[prop]) || 0;
  const around = px(dialog, 'paddingTop') + px(dialog, 'paddingBottom') + px(dialog, 'borderTopWidth') + px(dialog, 'borderBottomWidth')
    + dialog.querySelector('h5').offsetHeight + dialog.querySelector('.title').offsetHeight + px(content, 'marginBottom');
  content.style.maxHeight = `${Math.max(48, Math.floor(window.innerHeight * 0.8 - around))}px`;
}

async function loadInfo(song = true) {
  const dialog = document.getElementById('dialog');
  dialog.setAttribute('data-use', 'info');

  // Helper function to create info content
  // Church admins can change who it belongs to (#120); not a deleted song, or All Songs and Favorite Songs
  const doc = song ? window.song : window.songbook;
  const ownerButton = window.church?.admin && doc?._rev && !doc._deleted
    ? ` <button class="btn btn-tiny" onclick="changeOwner(${song})" title="Change who it belongs to">Change</button>` : '';
  const createInfoContent = (title, addedBy, addedDate, editedBy, editedDate, extraContent = '') => {
    return `
      <small>Added by: ${escapeHtml(addedBy || '')}${ownerButton}<br>${formatDate(addedDate)}</small><br>
      <small>Edited by: ${editedBy}<br>${formatDate(editedDate)}</small><br>
      ${extraContent}`;
  };

  // Helper function to show dialog
  const showDialog = (title, content) => {
    dialog.querySelector('h5').textContent = song ? 'Song' : 'Songbook';
    dialog.querySelector('.title').textContent = title;
    dialog.querySelector('.content').innerHTML = content;
    if (dialog.style.display === 'none') {
      dialog.style.display = 'block'; // to measure what its words may have
      fitInfoWindow();
      slideDown(dialog);
    } else fitInfoWindow();
  };

  if (song) {
    // Song info
    const songId = window.song._id;
    // The kept old versions (#138) and older revisions on this device, newest first. The list asks the
    // server, so the window opens first and the arrows fill in when it answers.
    const versionControls = ({ list, complete }) => {
      const revs = list.map(version => version.rev);
      const revNum = Math.max(0, revs.indexOf(window.song_rev));
      return `
      <div style="display: flex; align-items: center; justify-content: space-between;">
        <button onclick="prevSongRev();" style="width:1.75rem" 
          ${revNum !== revs.length - 1 ? 'class="btn btn-tiny"' : ''}>
          ${revNum !== revs.length - 1 ? '<<' : ''}
        </button>
        <small>Edit ${revs.length - revNum} / ${revs.length}${complete ? '' : '<br>(connect to see all)'}</small>
        <button onclick="nextSongRev();" style="width:1.75rem" 
          ${revNum !== 0 ? 'class="btn btn-tiny"' : 'class="btn-tiny"'}>
          ${revNum !== 0 ? '>>' : ''}
        </button>
      </div>`;
    };
    const versions = window.song._versions;
    const revisionControls = `<div class="song-versions">${versions ? versionControls(versions) : '<small>Looking for old versions…</small>'}</div>
      <button class="btn btn-tiny" onclick="showHistory(window.song._id, window.song.title)">Old versions</button>`;

    // Get songbooks containing this song
    let songbooks = [];
    let songbooksFailed = false;
    try {
      songbooks = await songInSongbooks(songId);
    } catch (err) {
      reportDbError(err, 'check which songbooks use this song');
      songbooksFailed = true;
    }
    let songbookContent = '<div class="left"><br><b>Used in:</b><br>';

    if (songbooksFailed) {
      songbookContent += "Couldn't check";
    } else if (songbooks.length > 0) {
      songbookContent += songbooks.map(sb => 
        `<a href="#${escapeHtml(sb.doc._id)}&${escapeHtml(window.song._id)}">${escapeHtml(sb.doc.title)}</a>`
      ).join('<br>');
    } else {
      songbookContent += 'Not used in any songbook';
    }
    songbookContent += '</div>';

    // Show dialog with song info
    showDialog(
      window.song.title,
      createInfoContent(
        window.song.title,
        window.users[window.song.addedBy] || window.song.addedBy?.replace(/^u-/, ''),
        window.song.added,
        window.users[window.song.editedBy] || window.song.editedBy.slice(2),
        window.song.edited,
        songLangInfo(window.song) + revisionControls + songbookContent
          + (window.song._rev ? '<div class="left version-info"><br><b>Versions:</b><br><small>Looking…</small></div>' : '') // #90
      )
    );
    fillVersionInfo();
    if (!versions) {
      const song = window.song;
      const found = await songVersions();
      const box = dialog.querySelector('.song-versions');
      if (box && window.song === song) box.innerHTML = versionControls(found); // still this song's info
    }
  } else {
    // Songbook info
    const revisionInfo = window.songbook._rev
      ? `<button class="btn btn-tiny" onclick="showHistory(window.songbook._id, window.songbook.title)">Old versions</button>`
      : ''; // All Songs and Favorite Songs aren't saved, so they have none

    // Show dialog with songbook info
    showDialog(
      window.songbook.title,
      createInfoContent(
        window.songbook.title,
        window.users[window.songbook.addedBy] || window.songbook.addedBy?.replace(/^u-/, ''),
        window.songbook.added,
        window.users[window.songbook.editedBy] || window.songbook.editedBy?.replace(/^u-/, ''),
        window.songbook.edited,
        revisionInfo
      )
    );
  }
}

// Step through window.song._versions (see songVersions in db.js)
function stepSongRev(step) {
  const list = window.song?._versions?.list || [];
  const next = list[list.findIndex(version => version.rev === window.song_rev) + step];
  if (next) loadSong(window.song._id, next.rev).catch(() => {}); // already reported
}
function prevSongRev() { stepSongRev(1); }
function nextSongRev() { stepSongRev(-1); }

// The video player (#140) lives in its own box (#playerDock in index.html), apart from the Info window, so
// both can be open, and it keeps playing while you move between songs. It has three looks: a floating
// window ('dialog'), a pill beside the floating button ('pill'), and a tab tucked on the screen's edge
// ('tab'). Only CSS changes between them: YouTube's iframe is never moved, so it never reloads.
function setPlayerLook(look, side) {
  const dock = document.getElementById('playerDock');
  if (look === 'tab') {
    // the tab sits at the height the window was flung from
    if (dock.dataset.look === 'dialog') {
      const y = new DOMMatrixReadOnly(getComputedStyle(dock).transform).m42;
      dock.style.setProperty('--tab-y', Math.min(Math.max(y, remToPx(.5)), window.innerHeight - remToPx(7.5)) + 'px');
    }
    dock.dataset.side = side || dock.dataset.side || 'right';
  }
  // While the pill rises into place, the video keeps the window's size and is only drawn smaller (a CSS
  // scale). Once it's there (data-landed) it takes the pill's real size: one resize, not one per step,
  // which was slow on a phone, and YouTube shows its small player instead of a shrunken copy of the big one.
  clearTimeout(dock.landTimer);
  delete dock.dataset.landed;
  const frame = dock.querySelector('.player-video iframe');
  if (dock.dataset.look === 'dialog' && look !== 'dialog' && frame) {
    const r = frame.getBoundingClientRect();
    if (r.height) {
      dock.style.setProperty('--video-w', r.width + 'px');
      dock.style.setProperty('--video-h', r.height + 'px');
      dock.style.setProperty('--video-scale', remToPx(3) / r.height); // to the pill's height (3rem)
    }
  }
  // the pill's width is measured first, so it shows up at its width instead of easing to it
  if (look === 'pill') placePill(true);
  dock.dataset.look = look;
  if (look === 'pill') dock.landTimer = setTimeout(() => { dock.dataset.landed = ''; }, 200); // after the .18s rise
  if (look === 'dialog') {
    // back on screen: where it was, pulled in from any edge it was flung past
    const m = new DOMMatrixReadOnly(getComputedStyle(dock).transform);
    const w = dock.offsetWidth, h = dock.offsetHeight;
    const gap = remToPx(.5);
    const x = Math.min(Math.max(m.m41, gap), window.innerWidth - w - gap);
    const y = Math.min(Math.max(m.m42, gap), window.innerHeight - h - gap);
    dock.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }
}

// The pill spans the page and stops short of the floating button showing at the bottom right, if there is
// one. Its width changes from page to page (a round "+", or a labeled button like "Add SB" or "Close"), so
// it's measured each time. ahead: measured just before the player turns into the pill.
function placePill(ahead = false) {
  const dock = document.getElementById('playerDock');
  if (!dock || dock.hidden || (dock.dataset.look !== 'pill' && !ahead)) return;
  let left = window.innerWidth;
  document.querySelectorAll('.float-menu > :last-child').forEach(button => {
    const r = button.getBoundingClientRect();
    if (!r.width || r.left < 0 || r.right > window.innerWidth + 1 || r.bottom < window.innerHeight - 100 || r.top >= window.innerHeight) return;
    // only the one on top: other pages' buttons can sit at the same spot, hidden under this page (the
    // pill itself may be over it, from the page before)
    const onTop = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).find(el => !dock.contains(el));
    if (!button.contains(onTop)) return;
    left = Math.min(left, r.left);
  });
  // With no button it spans the page like the rest of its content (1rem in from each side), clear of a
  // scrollbar if the page shows one (phones don't)
  let scrollbar = 0;
  for (let el = document.elementsFromPoint(window.innerWidth / 2, window.innerHeight / 2).find(e => !dock.contains(e)); el; el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) { scrollbar = el.offsetWidth - el.clientWidth; break; }
  }
  const edge = remToPx(1) + scrollbar;
  dock.style.setProperty('--pill-right', (left < window.innerWidth ? Math.max(edge, window.innerWidth - left + remToPx(.5)) : edge) + 'px');
}
window.addEventListener('resize', placePill);
// on a page change, only once the columns have slid into place: measured during the slide, the new page's
// button isn't there yet and the pill would stretch, then shrink back
window.addEventListener('hashchange', () => { setTimeout(placePill, 450); setTimeout(placePill, 900); });

// the floating player came to rest after a drag: flung more than half off a side, it tucks into a tab there
function playerDockSettled(x) {
  const dock = document.getElementById('playerDock');
  if (dock.dataset.look !== 'dialog') return;
  const w = dock.offsetWidth;
  if (x < -w / 2) setPlayerLook('tab', 'left');
  else if (x > window.innerWidth - w / 2) setPlayerLook('tab', 'right');
}
// a fling that would carry it more than half off a side tucks it into the tab right away
function playerDockFlung(x) {
  const dock = document.getElementById('playerDock');
  const w = dock.offsetWidth;
  if (x < -w / 2 || x > window.innerWidth - w / 2) {
    playerDockSettled(x);
    return true;
  }
  return false;
}

// ✕ stops it, and the list is gone: it was for listening now (#152)
function closePlayer() {
  pauseVideo();
  // stop too: a pause that comes while a video is still starting up can be ignored, and it would play on with the
  // window gone
  try { window.player?.stopVideo?.(); } catch (error) { /* not ready yet: nothing is playing */ }
  const dock = document.getElementById('playerDock');
  dock.hidden = true;
  playerQueue.items = [];
  playerQueue.index = 0;
  playerQueue.closes++; // a search still running for the list just closed adds nothing when it comes back
  dock.querySelector('.player-search').hidden = true;
  dock.querySelector('.player-next').open = false; // the next list starts folded shut
}

// a sideways swipe on the pill tucks it into a tab on that side, low on the screen
(() => {
  const dock = document.getElementById('playerDock');
  if (!dock) return;
  let startX = null, startY = 0;
  dock.addEventListener('touchstart', e => {
    startX = dock.dataset.look === 'pill' ? e.touches[0].clientX : null;
    startY = e.touches[0].clientY;
  }, { passive: true });
  dock.addEventListener('touchend', e => {
    if (startX === null) return;
    const dx = e.changedTouches[0].clientX - startX, dy = e.changedTouches[0].clientY - startY;
    startX = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) {
      dock.style.setProperty('--tab-y', (window.innerHeight - remToPx(11)) + 'px');
      setPlayerLook('tab', dx > 0 ? 'right' : 'left');
    }
  });
})();

// The tab drags up and down its side. Pulled out toward the middle (4rem or more), it opens as the window
// where it's let go; pulled less, it slides back to its edge. A tap still presses its buttons.
(() => {
  const dock = document.getElementById('playerDock');
  if (!dock) return;
  let start = null, moved = false;
  const pulled = e => Math.max(0, (e.clientX - start.x) * (dock.dataset.side === 'left' ? 1 : -1)); // toward the middle
  dock.addEventListener('pointerdown', e => {
    if (dock.dataset.look !== 'tab' || !e.isPrimary) return;
    start = { x: e.clientX, y: e.clientY, top: dock.getBoundingClientRect().top, id: e.pointerId };
    moved = false;
  });
  // on the whole window, so a quick mouse that's already off the tab still drags it
  window.addEventListener('pointermove', e => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!moved && Math.hypot(dx, dy) < remToPx(.5)) return; // a tap that wobbles is still a tap
    moved = true;
    const gap = remToPx(.5);
    dock.style.setProperty('--tab-y', Math.min(Math.max(start.top + dy, gap), window.innerHeight - dock.offsetHeight - gap) + 'px');
    dock.style.translate = (dock.dataset.side === 'left' ? 1 : -1) * pulled(e) + 'px 0';
  });
  const end = e => {
    if (!start || e.pointerId !== start.id) return;
    const out = moved && e.type === 'pointerup' && pulled(e) >= remToPx(4);
    start = null;
    dock.style.translate = '';
    if (moved) setTimeout(() => { moved = false; }, 0); // after the click this drag may make
    if (!out) return;
    // the window opens centered on where the finger let go (setPlayerLook keeps it on the screen)
    setPlayerLook('dialog');
    dock.style.transform = `translate3d(${e.clientX - dock.offsetWidth / 2}px, ${e.clientY - dock.offsetHeight / 3}px, 0)`;
    setPlayerLook('dialog');
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  // a drag that ends over one of its buttons doesn't press it
  dock.addEventListener('click', e => {
    if (!moved) return;
    moved = false;
    e.stopPropagation();
    e.preventDefault();
  }, true);
})();

// A song's own YouTube links, from the song itself (#152: a song in a songbook or in Up next isn't the one on
// screen, so it can't go by window.youtube_links). Each video once, in the order they're written.
function songLinkIds(doc) {
  // its words and comments, and its introduction and copyright, where some churches put the link (an old song may
  // keep its words as one piece of text)
  const text = JSON.stringify([doc?.content ?? '', doc?.introduction ?? '', doc?.copyright ?? '']);
  // A song's lines are saved as page code, so a typed & is kept as &amp; (in ?app=desktop&v=…). "videoseries"
  // (in a playlist's embed link) is eleven letters long but not a video. Capitals don't matter in the address.
  // The privacy-mode embed (youtube-nocookie.com/embed/…), a live video's link (youtube.com/live/…) and the old
  // youtube.com/v/… are found too.
  const ids = [...text.matchAll(/youtu(?:\.be\/|be(?:-nocookie)?\.com\/(?:watch\?(?:[^\s"&]*&(?:amp;)?)*v=|embed\/|shorts\/|live\/|v\/))(?!videoseries)([-\w]{11})/gi)].map(m => m[1]);
  return [...new Set(ids)];
}

// The words a YouTube search sends for a song (#152): its title without notes in brackets ("(CH 642)"), its
// first author only, and "lyrics". All the authors, word for word ("Dallan Forgaill (6th century) ..."), found
// hymn-history talks and sheet music more than videos a group can sing along to.
function songSearchWords(song, lyrics = true) {
  // Brackets inside brackets go too ("A (b (c) d) e" is "A e"): the innermost pair goes first, again and again.
  // A bracket that never closes takes the rest with it, and a stray closing one is dropped. This is only the
  // starting words: what someone types in a search box goes to YouTube as it is.
  const plain = text => {
    let words = String(text ?? ''), before;
    do {
      before = words;
      words = words.replace(/\([^()[\]]*\)|\[[^()[\]]*\]/g, ' ');
    } while (words !== before);
    return words.replace(/[([].*$/, ' ').replace(/[)\]]/g, ' ').replace(/\s+/g, ' ').trim();
  };
  const authors = Array.isArray(song?.authors) ? song.authors : String(song?.authors ?? '').split(/[;\n]/); // old imports keep one string (a comma may be "Wesley, Charles")
  const author = authors.map(plain).find(Boolean) || '';
  const title = plain(song?.title);
  // a song with no title or author words gives none: "lyrics" alone would spend a search on random videos
  if (!title && !author) return '';
  return [title, author, lyrics ? 'lyrics' : ''].filter(Boolean).join(' ');
}
// The language YouTube should favor for a song: its own first language, else the church's usual one (#90)
function songSearchLang(song) {
  return songLangs(song)[0] || churchLang();
}

// A YouTube search (#151), done by the analytics Apps Script (analytics-backend/Youtube.gs), which keeps the
// answers a month and counts the day's searches. Here answers are kept for the visit too, so asking again is free.
// Gives back [{ videoId, title }].
const youtubeSearches = {};
const youtubeAsking = {}; // searches on their way
// a search that couldn't reach the script (offline, a broken answer) says so in plain words, not "Failed to fetch"
const plainSearchError = err => (err instanceof TypeError || err instanceof SyntaxError ? new Error("Couldn't reach YouTube search. Try again later.") : err);
async function searchYouTube(words, lang, button) {
  if (!String(words || '').trim()) throw new Error("This song has no title to search YouTube for.");
  const key = `${words.toLowerCase()}|${lang || ''}`;
  if (youtubeSearches[key]) return youtubeSearches[key];
  // a second tap while the first is still asking gets the same answer: one search, not two from the day's 90
  if (youtubeAsking[key]) return youtubeAsking[key].catch(err => { throw plainSearchError(err); });
  if (!navigator.onLine) throw new Error("You're offline, so YouTube can't be searched.");
  button?.classList.add('searching');
  youtubeAsking[key] = (async () => {
    const response = await fetch(window.analyticsURL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // no CORS preflight, which Apps Script can't answer
      body: JSON.stringify({ action: 'search', query: words, lang }),
    });
    const answer = await response.json();
    if (answer.error) throw new Error(answer.error);
    const results = (answer.results || []).filter(result => /^[-\w]{11}$/.test(result.videoId));
    if (!results.length) throw new Error('YouTube found no videos for that.');
    results.forEach(result => { videoTitles[result.videoId] ||= Promise.resolve(result.title); });
    return youtubeSearches[key] = results;
  })();
  try {
    return await youtubeAsking[key];
  } catch (err) {
    throw plainSearchError(err);
  } finally {
    delete youtubeAsking[key]; // a failed search can be tried again
    button?.classList.remove('searching');
  }
}

// A song's videos: its own links; or, for a song with none, the top results of a YouTube search (#151). found:
// they came from the search (the player says so, as YouTube's rules want, and offers Keep this video).
async function songVideoIds(song, button) {
  const own = songLinkIds(song);
  if (own.length) return { ids: own, found: false };
  const results = (await searchYouTube(songSearchWords(song), songSearchLang(song), button)).slice(0, 5);
  return { ids: results.map(result => result.videoId), found: true };
}

// A video's title, for the ones a song saves only as a link: YouTube's oEmbed answers any page, with no key and
// no daily limit. Kept for the visit. An empty title if it can't be had (offline, or the video is gone).
// At most 4 are asked at once, so a long songbook doesn't send YouTube 60 requests together; the rest wait their
// turn. One that fails for want of a connection is tried again once the browser is back online, not on every redraw.
const videoTitles = {};
const titleAsk = { running: 0, waiting: [], retry: new Set() };
function videoTitle(id) {
  return videoTitles[id] ||= new Promise(resolve => {
    titleAsk.waiting.push(() => fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`)
      .then(response => (response.ok ? response.json() : {}))
      .then(answer => String(answer.title || ''))
      .catch(() => { titleAsk.retry.add(id); return ''; }) // no connection: asked again when it's back
      .then(resolve));
    askNextTitles();
  });
}
function askNextTitles() {
  while (titleAsk.running < 4 && titleAsk.waiting.length) {
    titleAsk.running++;
    titleAsk.waiting.shift()().finally(() => { titleAsk.running--; askNextTitles(); });
  }
}
window.addEventListener('online', () => {
  if (!titleAsk.retry.size) return;
  titleAsk.retry.forEach(id => delete videoTitles[id]);
  titleAsk.retry.clear();
  if (!document.getElementById('playerDock')?.hidden) showPlayerQueue(); // the list asks for them again
});

// ---- The player's list: the song that's on, and Up next (#152) ----
// yCanta keeps the list and loads one video at a time, rather than handing YouTube a playlist: once a video had
// played, a new playlist (loadPlaylist/cuePlaylist) often kept showing the old video, or failed ("invalid parameter").
// Each video in it is { id (YouTube's), title, songId, songTitle, songHash (the address that opens the song),
// words (the song's title and first author, for Search more, and for Open in YouTube when there's no video), lang,
// found (from a YouTube search), canEdit (the song), group (the videos added together, one song's), book (the songbook being played),
// none (a songbook's song that's listed and skipped), skip (why: "No video", "Rejected", "Deleted"), broken (YouTube
// can't play it here), retried (tried a second time after YouTube's error 5), and for a Bible recording's chapter
// (#173, recordingItems) start (the second it starts at), recording (the recording's id), inBible, begin and end }.
// index: the one on. Before it: the ones played (⏮ goes back to them). After it: Up next.
// Closing the player empties it: it's for listening now, not a saved list.
// closes: how many times the player was closed (a search that took a while checks it wasn't closed meanwhile).
// started: whether the video on was asked to play, or only made ready. startWhenReady: a video asked to play
// before YouTube's player was ready; it plays once it is.
// choices: how many times someone picked what plays (a ▶, a songbook's ▶, Listen, a tap in Up next, ⏮ ⏭), so a
// song's ▶ whose search comes back late doesn't push aside something picked after it.
const playerQueue = { items: [], index: 0, loop: false, closes: 0, choices: 0, started: false, startWhenReady: false };
let playerGroup = 0;
const queueItem = () => playerQueue.items[playerQueue.index];
// broken: YouTube said it can't play here (taken down, private, not allowed on other sites)
const playable = item => !!(item && item.id && !item.none && !item.broken);

// A song's videos, as items for the list. hash: the address that opens the song (in the songbook it was played from)
function songQueueItems(song, ids, { found = false, hash = '', book = '' } = {}) {
  const group = ++playerGroup;
  const base = {
    // the address without "?edit": tapping the player's title opens the song to read, not an editor again
    songId: song._id, songTitle: String(song.title || '(no title)'), songHash: hash.replace(/\?[^&]*/g, '') || `#sb-allSongs&${song._id}`,
    words: songSearchWords(song, false), lang: songSearchLang(song), canEdit: canEdit(song), group, book,
  };
  return ids.map(id => ({ ...base, id, found, title: '' }));
}

// The player on screen, as the floating window. It's made the first time: YouTube's code loads only then.
function openPlayer() {
  const dock = document.getElementById('playerDock');
  if (dock.hidden) {
    dock.hidden = false;
    // a fresh start: the floating window, at the top middle like the Info window
    dock.dataset.look = 'dialog';
    dock.style.transform = `translate3d(calc(50vw - 50%), 4rem, 0)`;
  }
  setPlayerLook('dialog');
  // window.player is the page's <div id="player"> until YouTube's player takes its place: only that one has getPlayerState
  if (window.player?.getPlayerState || window.playerStarting) return;
  window.playerStarting = true; // a second ▶ while YouTube's code loads doesn't make a second player
  // If YouTube's code only half loads (a weak connection), the player never gets ready. After a while we give up,
  // so the next ▶ tries again instead of waiting forever.
  const tries = openPlayer.tries = (openPlayer.tries || 0) + 1;
  const giveUp = () => {
    if (!window.playerStarting || openPlayer.tries !== tries) return;
    window.playerStarting = false;
    document.getElementById('yt_script')?.remove();
    if (!window.YT?.Player) window.YT = undefined; // YouTube's code only loads again once its half-made YT is gone
    // a player that never got ready: put back the empty spot it takes, for the next one
    const spot = document.getElementById('player');
    if (spot && spot.tagName !== 'DIV') spot.replaceWith(Object.assign(document.createElement('div'), { id: 'player' }));
    window.player = undefined;
    notyf.error("Couldn't load YouTube's player. Check the internet and try again.");
  };
  setTimeout(giveUp, 20000);
  const make = () => {
    window.player = new YT.Player('player', {
      height: '',
      width: '100%',
      host: 'http://www.youtube-nocookie.com',
      playerVars: { 'autoplay': 0, 'controls': 1 },
      events: {
        'onReady': onPlayerReady,
        'onStateChange': onPlayerStateChange,
        'onError': onPlayerError,
      }
    });
  };
  if (window.YT?.Player) return make();
  const script = document.createElement('script');
  script.id = 'yt_script';
  script.src = "https://www.youtube.com/iframe_api";
  script.onload = () => {
    const ready = () => {
      if (!window.playerStarting || openPlayer.tries !== tries) return; // given up
      window.YT?.Player ? make() : setTimeout(ready, 100);
    };
    ready();
  };
  script.onerror = () => {
    window.playerStarting = false;
    script.remove();
    notyf.error("Couldn't load YouTube's player. Check the internet and try again.");
  };
  document.head.appendChild(script);
}

// ▶ under a song's title: this song, now. Up next stays as it was.
async function loadSongPlayer(event) {
  const song = window.song, hash = location.hash; // as when ▶ was pressed, even if a search takes a moment
  const dock = document.getElementById('playerDock');
  // already on: just show the player, and if its video has ended, play it again from the start
  if (!dock.hidden && queueItem()?.songId === song._id) {
    openPlayer();
    if (window.player?.getPlayerState?.() === 0) {
      playerQueue.choices++;
      playQueueAt(playerQueue.index, true);
    }
    return;
  }
  const closes = playerQueue.closes, choice = ++playerQueue.choices;
  let videos;
  try {
    videos = await songVideoIds(song, event?.currentTarget);
  } catch (err) {
    logData('video-search', `${song._id}: ${err.message}`); // analytics: searches that found nothing too
    notyf.error(escapeHtml(err.message));
    return;
  }
  if (playerQueue.closes !== closes) return; // the player was closed while YouTube was searched: it stays closed
  if (playerQueue.choices !== choice) return; // something else was picked to play meanwhile: that one stays on
  logData(videos.found ? 'video-search' : 'video-play', song._id); // analytics: which songs people listen to
  playSongNow(songQueueItems(song, videos.ids, { found: videos.found, hash }));
}

// Play these now (a song's ▶, or Listen in a songbook's video picker), in place of the rest of the song that's
// on. The ones played before it and Up next stay. With the player closed, they're the whole list.
// start: play it right away (Listen's tap). Otherwise it plays straight on only if a video was playing; if not,
// it waits for ▶ in the player, as a song's ▶ always has.
function playSongNow(items, start = false) {
  const dock = document.getElementById('playerDock');
  const wasPlaying = start || (!dock.hidden && window.player?.getPlayerState?.() === 1);
  if (dock.hidden || !playerQueue.items.length) {
    playerQueue.items = items;
    playerQueue.index = 0;
  } else {
    const at = playerQueue.index, group = queueItem()?.group;
    let end = at;
    while (end < playerQueue.items.length && playerQueue.items[end].group === group) end++;
    playerQueue.items.splice(at, end - at, ...items);
  }
  openPlayer();
  playQueueAt(playerQueue.index, wasPlaying);
}

// "+ Up next" under a song's title, while the player is open: the song goes at the end of the list. All of its
// own videos (take out the ones you don't want), or, for a song with none, YouTube's top result.
async function addSongToQueue(event) {
  const song = window.song, hash = location.hash;
  const dock = document.getElementById('playerDock');
  if (dock.hidden || !playerQueue.items.length) return loadSongPlayer(event); // nothing on: it just plays
  if (event?.currentTarget?.classList.contains('searching')) return; // a second tap while the first searches
  // already waiting in Up next (a quick second tap, or a song added before): not twice
  if (playerQueue.items.slice(playerQueue.index + 1).some(item => item.songId === song._id && !item.none)) {
    notyf.success(`Already in Up next: ${escapeHtml(song.title || 'this song')}`);
    return;
  }
  const closes = playerQueue.closes;
  let ids = songLinkIds(song), found = false;
  if (!ids.length) {
    try {
      ids = [(await searchYouTube(songSearchWords(song), songSearchLang(song), event?.currentTarget))[0].videoId];
      found = true;
    } catch (err) {
      notyf.error(escapeHtml(err.message));
      return;
    }
  }
  if (playerQueue.closes !== closes) return; // the player was closed while YouTube was searched
  const at = playerQueue.items.length;
  const atEnd = nextPlayable(playerQueue.index, 1, false) < 0; // nothing left to play (skipped songs don't count)
  playerQueue.items.push(...songQueueItems(song, ids, { found, hash }));
  logData('video-queue', song._id);
  // the list had played to its end: this one starts (the tap is the go-ahead)
  if ((window.player?.getPlayerState?.() === 0 || queueItem()?.broken) && atEnd) { // ended, or stopped on one that can't play
    playQueueAt(nextPlayable(at - 1, 1, false), true);
  } else {
    showPlayerQueue();
  }
  notyf.success(`Added to Up next: ${escapeHtml(song.title)}`);
}

// The video at index on screen: playing it (start) or ready to play
function playQueueAt(index, start) {
  const items = playerQueue.items;
  if (!items.length) return;
  playerQueue.index = Math.min(Math.max(index, 0), items.length - 1);
  const item = queueItem();
  playerQueue.started = !!start;
  playerQueue.jumpedAt = Date.now(); // an "ended" from the video before, arriving just after this, is ignored
  if (!window.player?.cueVideoById) playerQueue.startWhenReady = !!start; // YouTube's player is still loading
  else if (playable(item)) {
    // a Bible recording's chapter starts part way into its video (#173)
    const video = item.start ? { videoId: item.id, startSeconds: item.start } : item.id;
    if (start) window.player.loadVideoById(video);
    else window.player.cueVideoById(video);
  }
  showPlayerQueue();
}
// The next video that can play after i (step 1) or before it (step -1), or -1. Past the list's end it goes
// around to the other end only when wrap is on. A songbook's song with no video is passed over.
function nextPlayable(i, step, wrap) {
  const items = playerQueue.items, n = items.length;
  for (let k = 1; k <= n; k++) {
    const raw = i + step * k;
    if ((raw < 0 || raw >= n) && !wrap) return -1;
    const j = ((raw % n) + n) % n;
    if (playable(items[j])) return j;
  }
  return -1;
}
// ⏭ goes around from the end of the list to its start; a video that ends goes on to the next only up to the end,
// unless 🔁 is on. ⏮ on the first video starts it again from the beginning, as most players do.
// A Bible recording goes by chapter instead (listenStep, #173).
function playerPrev() {
  playerQueue.choices++;
  if (listenStep(-1)) return;
  const j = nextPlayable(playerQueue.index, -1, false);
  if (j >= 0) return playQueueAt(j, true);
  if (!playable(queueItem()) || !window.player?.seekTo) return;
  window.player.seekTo(0, true);
  window.player.playVideo();
}
function playerNext() { playerQueue.choices++; if (listenStep(1)) return; const j = nextPlayable(playerQueue.index, 1, true); if (j >= 0) playQueueAt(j, true); }

// What the player shows for the video that's on, and Up next
function showPlayerQueue() {
  const dock = document.getElementById('playerDock');
  const { items, index } = playerQueue;
  const item = queueItem();
  // the count leaves out the songs that are skipped (no video, rejected, deleted): "2/4", not "3/5"
  const count = dock.querySelector('.player-count');
  const counted = items.filter(other => !other.none);
  if (count) count.textContent = counted.length > 1 ? `${counted.indexOf(item) + 1}/${counted.length}` : '';
  // "Playing <songbook>" while the songbook's songs are in the list, even when Listen or a song's ▶ is on in between
  const book = item?.book || items.find(other => other.book)?.book;
  dock.querySelector('.player-head').textContent = book ? `Playing ${book}` : 'Playing';
  dock.querySelector('.player-title').textContent = item?.songTitle || '';
  // the video's title: from the search or YouTube's oEmbed (known before it plays), else from YouTube once it's loaded
  const fromYouTube = window.player?.getVideoData?.();
  const title = item?.title || (item && fromYouTube?.video_id === item.id ? fromYouTube.title : '') || '';
  // two places: under the video in the window, beside the song's title in the pill
  dock.querySelectorAll('.player-video-title').forEach(el => { el.textContent = title; });
  if (item && !item.title && playable(item)) videoTitle(item.id).then(found => { if (found && !item.title) { item.title = found; showPlayerQueue(); } });
  dock.classList.toggle('found', !!item?.found); // "Results from YouTube", and Keep for those who can edit
  dock.classList.toggle('can-keep', !!(item?.found && item.canEdit));
  const open = dock.querySelector('.player-youtube');
  if (open) open.href = youTubeLink(item);
  // A Bible recording (#173) has no "Search more": other videos of a day's reading aren't what you're after
  const more = dock.querySelector('.player-more [onclick="toggleSearchMore()"]');
  if (more) more.hidden = !!item?.recording;
  if (item?.recording) dock.querySelector('.player-search').hidden = true;
  // ...and its ⏮ ⏭ go by chapter in the Bible (listenStep), ⏭ only until a song is lined up after it
  const byChapter = !!(item?.recording && item.inBible);
  dock.querySelectorAll('[onclick="playerPrev()"]').forEach(b => { b.ariaLabel = byChapter ? 'Previous chapter' : 'Previous video'; });
  dock.querySelectorAll('[onclick="playerNext()"]').forEach(b => { b.ariaLabel = byChapter && linedUpAfter(item) < 0 ? 'Next chapter' : 'Next video'; });
  drawUpNext();
}

// "Open in YouTube": the video that's on, on YouTube's own site. at: the second to start from, or 0 for the
// start (a Bible recording's chapter starts part way in). A video that can't play in yCanta still opens: many
// are only kept off other sites, and play fine on YouTube. With no video at all (a song that's skipped), it
// searches YouTube for the song instead.
function youTubeLink(item, at = 0) {
  if (!item?.id || item.none) return 'https://www.youtube.com/results?search_query=' + encodeURIComponent(item?.words || '');
  const second = Math.floor(at || item.start || 0);
  return `https://www.youtube.com/watch?v=${encodeURIComponent(item.id)}${second > 0 ? `&t=${second}s` : ''}`;
}
// A tap on "Open in YouTube": the link picks up where the video is right now, and the video here pauses so the
// two don't play at once. The time is only used if YouTube's player has this video in it.
function openInYouTube(link) {
  const item = queueItem();
  let at = 0;
  try {
    if (window.player?.getVideoData?.()?.video_id === item?.id) at = window.player.getCurrentTime();
  } catch (error) {
    console.log(error);
  }
  link.href = youTubeLink(item, at);
  pauseVideo();
}

// What Up next holds right now (which one is on, and the videos after it, in order), to tell if rows drawn
// earlier still match it
function upNextKey() {
  const { items, index } = playerQueue;
  return `${index}:${items.slice(index + 1).map(item => item.id || '-').join(',')}`;
}
// Up next, in the window: each video after the one that's on, with its song's name. A tap plays it, ✕ takes it
// out, and a drag (with a finger, after holding a moment) moves it.
function drawUpNext() {
  const fold = document.querySelector('#playerDock .player-next');
  if (!fold) return;
  // not while a finger or the mouse is on a row (a row moving under it would take the tap), nor while one is
  // being dragged: it's drawn when let go
  if (window.sortableHolding || drawUpNext.pressed) {
    drawUpNext.skipped = true;
    return;
  }
  drawUpNext.skipped = false;
  const { items, index } = playerQueue;
  const next = items.slice(index + 1);
  fold.hidden = !next.length;
  fold.querySelector('.export-more-summary').textContent = `${next.length} ${next.length === 1 ? 'video' : 'videos'}`;
  const list = fold.querySelector('.player-next-list');
  list.dataset.drawn = upNextKey(); // what the rows show: a tap or drag first checks the list is still that
  delete list.dataset.stale;
  // A song that's skipped (no video, rejected, deleted) and a video YouTube can't play here are grey, and say why
  const html = next.map(item => `<li${item.none || item.broken ? ' class="none"' : ''}>
      <span class="player-next-text" role="button" tabindex="0" title="${item.none ? `${item.skip || 'No video'}: it will be skipped` : item.broken ? "This video can't play here" : 'Play this now'}">
        <span>${escapeHtml(item.none ? item.songTitle : item.title || 'A video of this song')}</span>
        <small>${item.none ? `${escapeHtml(item.skip || 'No video')}, skipped` : escapeHtml(item.songTitle) + (item.broken ? ", can't play here" : item.found ? ', from YouTube' : '')}</small>
      </span>
      <button type="button" class="player-next-x" aria-label="Take it out of Up next" title="Take it out of Up next">${icon('close')}</button>
    </li>`).join('');
  // Drawn again only when something in it changed, not on every pause or buffering, so someone moving through the
  // rows with the keyboard keeps their place. If it does change, the row they were on keeps the focus.
  if (html !== list.drawnHtml) {
    const rows = [...list.children], focused = rows.findIndex(row => row.contains(document.activeElement));
    list.innerHTML = list.drawnHtml = html;
    if (focused >= 0) (list.children[Math.min(focused, list.children.length - 1)]?.querySelector('.player-next-text') || fold.querySelector('summary'))?.focus();
  }
  next.filter(item => playable(item) && !item.title).forEach(item => videoTitle(item.id).then(found => {
    if (!found || item.title) return;
    item.title = found;
    clearTimeout(drawUpNext.later);
    drawUpNext.later = setTimeout(drawUpNext, 50); // many titles come back together: draw once
  }));
  if (!Sortable.get(list)) {
    Sortable.create(list, {
      ...SORTABLE_DRAG,
      filter: '.player-next-x',
      preventOnFilter: false,
      // While a row is held the list isn't redrawn, so a video ending or Search more's results can change the list
      // under it. Then the rows on screen are old: the drop or tap is ignored and the list is drawn as it is now.
      // (Sortable lets go of the row before it ends the drag, so the redraw waits until the drag's end has looked.)
      onUnchoose() {
        window.sortableHolding = false;
        if (list.dataset.drawn !== upNextKey()) {
          list.dataset.stale = 'yes';
          setTimeout(drawUpNext);
        }
      },
      onEnd(evt) {
        list.drawnHtml = ''; // the drag moved rows on screen: they're drawn again from the list
        releasePress(); // a drag is over: the list is drawn as it is now
        drawUpNext.movedAt = Date.now(); // the click a drag ends with doesn't play the row
        if (list.dataset.stale || list.dataset.drawn !== upNextKey()) return drawUpNext();
        const from = playerQueue.index + 1 + evt.oldIndex, to = playerQueue.index + 1 + evt.newIndex;
        if (from !== to) playerQueue.items.splice(to, 0, ...playerQueue.items.splice(from, 1));
        drawUpNext();
      },
    });
    list.addEventListener('click', event => {
      releasePress(); // the tap's click is here: the list may be drawn again once it has looked
      const row = event.target.closest('li');
      if (!row || Date.now() - (drawUpNext.movedAt || 0) < 300) return;
      if (list.dataset.stale || list.dataset.drawn !== upNextKey()) return drawUpNext(); // old rows: show the list as it is now
      const at = playerQueue.index + 1 + [...list.children].indexOf(row);
      if (event.target.closest('.player-next-x')) {
        playerQueue.items.splice(at, 1);
        showPlayerQueue();
      } else if (playable(playerQueue.items[at])) {
        playerQueue.choices++;
        playQueueAt(at, true);
      } else { // a grey row: say why a tap doesn't play it
        const item = playerQueue.items[at];
        notyf.error(item?.broken ? `This video can't play here: ${escapeHtml(item.songTitle)}` : `${escapeHtml(item?.skip || 'No video')}: "${escapeHtml(item?.songTitle || '')}" is skipped.`);
      }
    });
    // On a phone the tap's click comes a little after the finger lifts, so the list stays as it is until that
    // click (or, for a press that never makes one, a moment later)
    const releasePress = () => {
      clearTimeout(drawUpNext.letGoLater);
      if (!drawUpNext.pressed) return;
      drawUpNext.pressed = false;
      setTimeout(() => { if (drawUpNext.skipped) drawUpNext(); }); // after the click has had its turn
    };
    list.addEventListener('pointerdown', () => {
      clearTimeout(drawUpNext.letGoLater);
      drawUpNext.pressed = true;
    });
    const letGo = () => {
      if (!drawUpNext.pressed) return;
      clearTimeout(drawUpNext.letGoLater);
      drawUpNext.letGoLater = setTimeout(releasePress, 400);
    };
    document.addEventListener('pointerup', letGo, true);
    document.addEventListener('pointercancel', letGo, true);
    // a mouse let go outside the browser window sends no pointerup here: it's over once the mouse comes back with
    // no button down, or the window loses the focus
    document.addEventListener('pointermove', event => { if (event.pointerType === 'mouse' && !event.buttons) letGo(); }, true);
    window.addEventListener('blur', letGo);
    list.addEventListener('keydown', event => {
      if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('.player-next-text')) {
        event.preventDefault();
        event.target.click();
      }
    });
  }
}

// Search more (in the window): YouTube's results for the words in the box (the song's title and first author,
// and "lyrics"), which can be changed. The new ones go right after the song that's on.
function toggleSearchMore() {
  const form = document.querySelector('#playerDock .player-search');
  const item = queueItem();
  form.hidden = !form.hidden;
  if (form.hidden) return;
  form.forItem = item; // the search is for this song, even if the next one starts before Search is pressed
  form.elements.words.value = item?.words ? `${item.words} lyrics` : ''; // a song with no title starts empty, not "lyrics"
  form.elements.words.focus();
}
async function searchMoreVideos(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const item = form.forItem || queueItem();
  const words = form.elements.words.value.trim();
  if (!item || !words) return;
  if (!playerQueue.items.includes(item)) { // its song was taken out of the list: no search spent on it
    notyf.error('That song is not in the list anymore.');
    form.hidden = true;
    return;
  }
  const button = form.querySelector('button');
  const closes = playerQueue.closes;
  let results;
  button.disabled = true;
  button.textContent = 'Searching…';
  try {
    results = await searchYouTube(words, item.lang);
  } catch (err) {
    notyf.error(escapeHtml(err.message));
    return;
  } finally {
    button.disabled = false;
    button.textContent = 'Search';
  }
  if (playerQueue.closes !== closes) return; // the player was closed meanwhile
  logData('video-search', `${item.songId} more`);
  const items = playerQueue.items;
  const have = new Set(items.filter(other => other.group === item.group).map(other => other.id));
  const fresh = results.filter(result => !have.has(result.videoId));
  if (!fresh.length) {
    notyf.success('No new videos: those are in the list already.');
    return;
  }
  // after that song's videos, wherever they are now (another video may have started during the search). If its
  // song has already played, they go after the song that's on now, not in the middle of it.
  const groupEnd = (at, group) => { while (at + 1 < items.length && items[at + 1].group === group) at++; return at; };
  let end = items.indexOf(item);
  if (end < 0) return; // its song was taken out of the list meanwhile
  end = groupEnd(end, item.group);
  if (end < playerQueue.index) end = groupEnd(playerQueue.index, queueItem().group);
  // the list had played to its end (or stopped on a video that can't play): the first new one starts
  const ended = nextPlayable(playerQueue.index, 1, false) < 0 && (window.player?.getPlayerState?.() === 0 || queueItem()?.broken);
  items.splice(end + 1, 0, ...fresh.map(result => ({ ...item, id: result.videoId, title: result.title, found: true, none: false, broken: false, retried: false })));
  form.hidden = true;
  document.querySelector('#playerDock .player-next').open = true;
  if (ended) playQueueAt(end + 1, true);
  else showPlayerQueue();
  notyf.success(`${fresh.length} ${fresh.length === 1 ? 'video' : 'videos'} from YouTube are next.`);
}

function onPlayerReady(event) {
  window.playerStarting = false;
  // the list as it is now (it may have changed while YouTube's code loaded): its video ready to play, or playing
  // when it was asked to play (a songbook's ▶, Listen)
  const start = playerQueue.startWhenReady;
  playerQueue.startWhenReady = false;
  playQueueAt(playerQueue.index, start);
}

// A video YouTube can't play here: it's passed over, so a songbook with one dead link plays on to its next song
// instead of stopping there.
function onPlayerError(event) {
  const item = queueItem();
  if (!item || item.broken) return;
  const failed = event?.target?.getVideoData?.()?.video_id;
  if (failed && failed !== item.id) return; // the video before, failing just as another one was picked
  // YouTube's error 5 is a general player error, sometimes only for a moment: the video is tried once more first
  if (event?.data === 5 && !item.retried) {
    item.retried = true;
    playQueueAt(playerQueue.index, playerQueue.started);
    return;
  }
  item.broken = true;
  notyf.error(`This video can't play here: ${escapeHtml(item.songTitle)}`);
  const next = nextPlayable(playerQueue.index, 1, playerQueue.loop);
  if (next >= 0) playQueueAt(next, playerQueue.started);
  else showPlayerQueue();
}

function onPlayerStateChange(event){
  if (event.target !== window.player) return; // an old player that was given up on and put away
  const state = window.player.getPlayerState();
  // playing, or loading to play (YouTube's own ▶ too): if it then fails, the next one plays on
  if (state === 1 || state === 3) playerQueue.started = true;
  // a video ended: on to the next in the list; after the last, back to the first only when repeating. An "ended"
  // that comes just after ⏭ or a tap in Up next is the video before's, late: it doesn't skip the new one.
  if (state === 0 && Date.now() - (playerQueue.jumpedAt || 0) < 1000) return;
  if (state === 0) {
    const next = nextPlayable(playerQueue.index, 1, playerQueue.loop);
    if (next >= 0) return playQueueAt(next, true);
  }
  showPlayerQueue();
  // every play button of the player (the window's and the tab's) shows play or pause
  const playing = state === 1;
  document.querySelectorAll('#playerDock .player-play').forEach(button => { button.innerHTML = icon(playing ? 'pause' : 'play'); });
  document.getElementById('playerDock').classList.toggle('playing', playing);
}

// 🔁: the list starts over after its last video (a single video plays again)
function toggleLoop(){
  playerQueue.loop = !playerQueue.loop;
  document.getElementById('loop')?.classList.toggle('looping', playerQueue.loop);
}

// the title in the player opens the song that's playing
function openPlayingSong() {
  const hash = queueItem()?.songHash;
  if (hash && location.hash !== hash) location.hash = hash;
}

// "Keep this video" (the player, on found videos): the song gets the playing video as a comment line, the
// way links are written in songs, so it plays that from now on without a search
async function keepFoundVideo() {
  const item = queueItem();
  if (!playable(item)) return;
  try {
    const doc = await db.get(item.songId);
    if (!canEdit(doc)) throw new Error("You're not allowed to change this song.");
    if (!Array.isArray(doc.content)) throw new Error("This song can't take a link here. Add it in the editor.");
    doc.content.push([{ type: 'comment' }, ['https://www.youtube.com/watch?v=' + item.id]]);
    await saveWithHistory(savedByMe(doc));
    logData('video-keep', `${doc._id} ${item.id}`);
    playerQueue.items.forEach(other => { if (other.songId === item.songId && other.id === item.id) other.found = false; });
    showPlayerQueue();
    refreshVideoChips(doc._id); // a songbook being edited counts its new link right away
    notyf.success('Kept: this song now plays that video.');
  } catch (err) {
    notyf.error(escapeHtml(err.message || String(err)));
  }
}

// A YouTube video id as a song or a songbook row keeps it: 11 letters, numbers, - or _. Anything else gives ''.
function validVideoId(id) {
  return typeof id === 'string' && /^[-\w]{11}$/.test(id) ? id : '';
}

// ---- A songbook's Play (#152) ----
// ▶ in a songbook's title plays the songbook in its order, one video for each song: the one picked for its row in
// Edit, else the song's first saved video. Never a YouTube search: a search's top result can be a poor pick, and a
// list made ahead should play what someone chose. A song with neither shows in Up next as skipped.
// The songbook's ▶ shows only when there is something to play: a row with a picked video, or a song with a saved
// link. It starts hidden; songs: the songbook's song records, as it opens.
function showSongbookPlay(songs) {
  const button = document.querySelector('#sb_buttonsRight .sb-play');
  if (!button) return;
  const picked = (window.songbook?.songrefs || []).some(ref => validVideoId(ref?.video));
  button.hidden = !(picked || songs.some(doc => doc && !doc._deleted && songLinkIds(doc).length));
}

// While the songbook is being edited, ▶ plays the picks as last saved, not the ones on screen: its tooltip says so
function sayWhatSongbookPlays(button) {
  button.title = window.songbookEditing ? "Play this songbook's videos, in order. Plays the saved picks: Save to hear new ones"
    : "Play this songbook's videos, in order";
}

async function playSongbook() {
  const book = window.songbook;
  if (!book?.songrefs) return;
  const refs = book.songrefs.filter(ref => ref && !isBookExtra(ref.id));
  const closes = playerQueue.closes, choice = playerQueue.choices;
  let rows;
  const gone = new Map(); // a deleted song (in the Trash): its old title, so Up next can name it
  try {
    rows = (await db.allDocs({ include_docs: true, keys: refs.map(ref => ref.id) })).rows;
    await Promise.all(rows.filter(row => !row.doc && row.value?.deleted).map(async row => gone.set(row.key, await deletedTitle(row.key, row.value.rev).catch(() => ''))));
  } catch (err) {
    reportDbError(err, "read the songbook's songs");
    return;
  }
  // while its songs were read, the player was closed or something else was picked to play: that stays
  if (playerQueue.closes !== closes || playerQueue.choices !== choice) return;
  // Every row is listed: a song with no video, a rejected one (✕ in Edit) and a deleted one show in Up next as
  // skipped, and say why. A song that isn't on this device at all (not synced here) is left out, as the songbook's
  // list leaves it out.
  const items = refs.map((ref, i) => {
    const doc = rows[i]?.doc;
    if (!doc && !rows[i]?.value?.deleted) return null;
    if (!doc) {
      return { id: '', none: true, skip: 'Deleted', songId: ref.id, songTitle: gone.get(ref.id) || 'A deleted song',
        songHash: `#${book._id}&${ref.id}`, words: '', lang: '', canEdit: false, group: ++playerGroup, book: book.title, found: false, title: '' };
    }
    const id = validVideoId(ref.video) || songLinkIds(doc)[0] || '';
    const [item] = songQueueItems(doc, [id], { hash: `#${book._id}&${doc._id}`, book: book.title });
    if (ref.status === 'r') Object.assign(item, { none: true, skip: 'Rejected' });
    else if (!id) Object.assign(item, { none: true, skip: 'No video' });
    return item;
  }).filter(Boolean);
  let first = items.findIndex(playable);
  if (first < 0) {
    notyf.error("No song in this songbook has a video yet. Edit the songbook to find one for each song.");
    return; // nothing to play: a song's ▶ still searching plays when it comes back
  }
  // Skipped songs at the top would be passed before the first one plays, out of sight: they're listed right after
  // it instead, so Up next shows them as skipped like the rest
  if (first > 0) {
    items.splice(1, 0, ...items.splice(0, first));
    first = 0;
  }
  playerQueue.choices++; // a song's ▶ still searching doesn't take over from the songbook
  logData('songbook-play', book._id);
  playerQueue.items = items;
  playerQueue.index = first;
  openPlayer();
  playQueueAt(first, true); // the tap on ▶ is the go-ahead (a player still loading starts it ready to play)
  document.querySelector('#playerDock .player-next').open = true; // what's coming
  showPlayerQueue();
}

// ---- Picking a songbook row's video, in Edit (#152) ----
// Each song row in the songbook's Edit gets a small button beside its trash: ▶ and how many videos the song has
// saved, a search (a song with none saved), or a pin once a video is picked for this row. It opens the song's saved videos and YouTube's results, each with
// Listen (it plays in the player, beside the editor) and a circle to pick it. The pick is kept on the row and saved
// with the songbook's Save. It's this songbook's choice: the song itself doesn't change.
function addVideoChip(row) {
  if (isBookExtra(row.dataset.songId) || row.dataset.songDeleted === 'true' || row.querySelector(':scope > .video-chip')) return;
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'video-chip';
  chip.addEventListener('click', event => {
    event.stopPropagation(); // not the row's click, which opens the song
    pickRowVideo(row);
  });
  row.appendChild(chip);
  showVideoChip(row);
}
async function showVideoChip(row) {
  const chip = row.querySelector(':scope > .video-chip');
  if (!chip) return;
  const say = (html, words) => {
    chip.innerHTML = html;
    chip.title = words;
    chip.setAttribute('aria-label', words);
  };
  chip.classList.toggle('picked', !!validVideoId(row.dataset.songVideo));
  if (chip.classList.contains('picked')) return say(icon('pin'), 'A video is picked for this song in this songbook. Change it');
  let count = 0;
  try {
    count = songLinkIds(await db.get(row.dataset.songId)).length;
  } catch (err) { /* a song that can't be read: offer a search */ }
  // small, beside the trash: the icon and how many, with the words for a mouse's hover and a screen reader
  if (count) say(`${icon('play')}${count}`, `${count} ${count === 1 ? 'video' : 'videos'} saved: pick which one plays when the songbook plays`);
  else say(icon('search'), 'No video saved for this song: find one on YouTube for this songbook');
}
// A song's saved videos changed (Keep, or a save that came in by sync): its rows in the songbook being edited show
// the new count
function refreshVideoChips(songId) {
  document.querySelectorAll('#songbook_content li[data-song-id]').forEach(row => {
    if (row.dataset.songId === songId) showVideoChip(row);
  });
}

async function pickRowVideo(row) {
  let song;
  try {
    song = await db.get(row.dataset.songId);
  } catch (err) {
    reportDbError(err, 'read the song');
    return;
  }
  const own = songLinkIds(song);
  const picked = validVideoId(row.dataset.songVideo);
  // a songbook not saved yet has no address of its own: the player's song title then opens it in All Songs
  const hash = window.songbook?._id === 'sb-new-songbook' ? '' : `#${window.songbook?._id}&${song._id}`;
  const shown = new Set(own);
  const choice = (id, label, note = '') => `<li><label><input type="radio" name="video" value="${id}"${picked === id ? ' checked' : ''}>
      <span class="video-pick-name"${id ? ` data-video="${id}"` : ''}>${escapeHtml(label)}</span>${note ? ` <small>${escapeHtml(note)}</small>` : ''}</label>
      ${id ? `<button type="button" class="btn btn-tiny" data-listen="${id}">${icon('play')} Listen</button>` : ''}</li>`;
  const dialog = new TaskDialog(song.title ? `Video for "${song.title}"` : 'Video for this song', { movable: true });
  const choosing = dialog.run({
    html: `<p>Pick the video this song plays when "${escapeHtml(window.songbook?.title || 'this songbook')}" plays.
      Listen plays it in the player, beside the songbook. The song itself doesn't change.</p>
      <ul class="backup-list video-pick">
        ${choice('', own.length ? 'Its first saved video' : 'None: skipped when the songbook plays', own.length ? 'the usual' : '')}
        ${picked && !own.includes(picked) ? choice(picked, 'The video picked before') : ''}
        ${own.map((id, i) => choice(id, `Saved video ${i + 1}`)).join('')}
      </ul>
      <p class="video-pick-source"><small>Results from YouTube &middot; <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener">Terms</a> &middot; <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Privacy</a></small></p>
      <div class="video-pick-words">
        <input type="search" name="words" aria-label="Words to search YouTube for" value="${escapeHtml(songSearchWords(song))}" autocomplete="off" autocapitalize="off" spellcheck="false">
        <button type="button" class="btn btn-tiny" data-search>${icon('search')} Search YouTube</button>
      </div>
      <ul class="backup-list video-pick" data-found></ul>`,
    submit: 'Use this video',
    action: values => validVideoId(values.video), // '': the usual one
  });
  if (picked) shown.add(picked);
  const body = dialog.body;
  // the saved videos' titles, from YouTube (they're kept only as links)
  const nameVideos = () => body.querySelectorAll('.video-pick-name[data-video]').forEach(el => {
    if (el.dataset.named) return;
    el.dataset.named = 'yes';
    videoTitle(el.dataset.video).then(title => { if (title) el.textContent = title; });
  });
  nameVideos();
  const words = body.querySelector('[name="words"]');
  const searchButton = body.querySelector('[data-search]');
  const search = async () => {
    // a second Enter while it's searching waits for the same answer, quietly
    if (!words.value.trim() || searchButton.disabled) return;
    searchButton.disabled = true;
    try {
      const results = await searchYouTube(words.value.trim(), songSearchLang(song));
      const fresh = results.filter(result => !shown.has(result.videoId));
      fresh.forEach(result => shown.add(result.videoId));
      body.querySelector('[data-found]').insertAdjacentHTML('beforeend', fresh.map(result => choice(result.videoId, result.title, 'from YouTube')).join(''));
      if (!fresh.length) notyf.success('No new videos for those words.');
    } catch (err) {
      dialog.showError(err);
    } finally {
      searchButton.disabled = false;
    }
  };
  searchButton.addEventListener('click', search);
  words.addEventListener('keydown', event => {
    // Esc in the box clears its words first, as search boxes do; Esc in an empty box closes the window
    if (event.key === 'Escape' && words.value) {
      event.preventDefault();
      words.value = '';
      return;
    }
    if (event.key !== 'Enter') return;
    event.preventDefault(); // Enter searches; it doesn't pick yet
    search();
  });
  // the button says what it does: "Its first saved video" takes this row's pick away, back to the usual one
  const useButton = dialog.buttons.querySelector('[type="submit"]');
  const nameUseButton = () => {
    const chosen = body.querySelector('input[name="video"]:checked');
    useButton.textContent = chosen && !chosen.value && own.length ? 'Use the usual one' : 'Use this video';
  };
  body.addEventListener('change', nameUseButton);
  nameUseButton();
  body.addEventListener('click', event => {
    const listen = event.target.closest('[data-listen]');
    if (!listen) return;
    const id = listen.dataset.listen;
    playerQueue.choices++;
    playSongNow(songQueueItems(song, [id], { hash, found: !own.includes(id) }), true); // the tap is the go-ahead
  });
  if (!own.length) search(); // a song with no saved video: YouTube's results right away (one search, kept a month)
  const id = await choosing;
  dialog.close();
  if (id === null) return; // cancelled
  // The window doesn't block the page, so the edit may have ended (Save, Cancel, Reset) or the song been taken
  // out while it was open: then the row is gone, and the pick would be lost without a word.
  if (!window.songbookEditing) {
    notyf.error(`The songbook's edit ended before you picked, so the video wasn't kept. Edit it again to pick one for "${escapeHtml(song.title || '')}".`);
    return;
  }
  if (!row.isConnected) {
    notyf.error(`"${escapeHtml(song.title || 'That song')}" left the songbook, so its pick wasn't saved.`);
    return;
  }
  row.dataset.songVideo = id;
  showVideoChip(row);
}

function makeUserNameDraggable() {
  const container = document.getElementById('username_d').parentElement;
  const dragItem = container.parentElement;

  let isDragging = false;
  let startY = 0;
  let currentY = 0;
  let yOffset = 0;

  // Event handlers
  const handleDragStart = (e) => {
    yOffset = 0;
    isDragging = false;
    startY = getClientY(e);
    dragItem.style.transition = 'none';
  };

  const handleDragEnd = () => {
    if (Math.abs(yOffset) > 30) {
      window.location.hash = '#';
    }
    dragItem.style.removeProperty('transition');
    dragItem.style.removeProperty('transform');
  };

  const handleDrag = (e) => {
    if (!window.location.hash) return;
    e.preventDefault();

    currentY = getClientY(e) - startY;
    yOffset = currentY;

    if (!isDragging && Math.abs(yOffset) > 10) {
      isDragging = true;
    }

    if (isDragging) {
      setTranslate(currentY, dragItem);
    }
  };

  // Helper functions
  const getClientY = (e) => {
    return e.touches ? e.touches[0].clientY : e.clientY;
  };

  const setTranslate = (yPos, element) => {
    element.style.transform = `translate3d(0px, ${yPos}px, 0)`;
  };

  // Add event listeners
  container.addEventListener('touchstart', handleDragStart, { passive: false });
  container.addEventListener('touchend', handleDragEnd, { passive: false });
  container.addEventListener('touchmove', handleDrag, { passive: false });
}
makeUserNameDraggable();

function pauseVideo() {
  try {
    window.player.pauseVideo();
  } catch(error) {
    console.log(error);
  }
}

function playVideo() {
  try {
    window.player.playVideo();
  } catch(error) {
    console.log(error);
  }
}

function toggleVideo() {
  if (!window.player?.getPlayerState) return; // YouTube's player is still loading
  if (queueItem()?.broken) return notyf.error(`This video can't play here: ${escapeHtml(queueItem().songTitle)}`);
  switch(window.player.getPlayerState()){
    case 1:  // playing 
      pauseVideo();
      break;
    case -1: // unstarted
    case 0:  // ended
    case 2:  // paused
    case 5:  // queued
      playVideo();
      break;
  }
}

// Keep the video playing even when it goes into the background
let hidden, visibilityChange; 
if (typeof document.hidden !== "undefined") {  
  hidden = "hidden";
  visibilityChange = "visibilitychange";
} else if (typeof document.msHidden !== "undefined") {
  hidden = "msHidden";
  visibilityChange = "msvisibilitychange";
} else if (typeof document.webkitHidden !== "undefined") {
  hidden = "webkitHidden";
  visibilityChange = "webkitvisibilitychange";
}

function handleVisibilityChange() {
  // If the player is closed, do absolutely nothing
  if (document.getElementById('playerDock')?.hidden !== false) {
    return;
  }

  // If the tab becomes hidden while a video is playing, keep it playing (but never start a paused one)
  if (document[hidden]) {
    try {
      if (window.player && typeof window.player.getPlayerState === 'function' && window.player.getPlayerState() === 1) {
        setTimeout(() => window.player.playVideo(), 300);
      }
    } catch (error) {
      console.error('Error maintaining background playback:', error);
    }
  }
}

if (typeof document.addEventListener !== "undefined" && visibilityChange) {
  document.addEventListener(visibilityChange, handleVisibilityChange, false);
} else {
  console.log("Your browser doesn't support playing music in background");
}


/* crc32.js (C) 2014-present SheetJS -- http://sheetjs.com */
/* vim: set ts=2: */
/*exported CRC32 */
var CRC32;
(function (factory) {
  /*jshint ignore:start */
  /*eslint-disable */
  if(typeof DO_NOT_EXPORT_CRC === 'undefined') {
    if('object' === typeof exports) {
      factory(exports);
    } else if ('function' === typeof define && define.amd) {
      define(function () {
        var module = {};
        factory(module);
        return module;
      });
    } else {
      factory(CRC32 = {});
    }
  } else {
    factory(CRC32 = {});
  }
  /*eslint-enable */
  /*jshint ignore:end */
}(function(CRC32) {
CRC32.version = '1.2.0';
/* see perf/crc32table.js */
/*global Int32Array */
function signed_crc_table() {
  var c = 0, table = new Array(256);

  for(var n =0; n != 256; ++n){
    c = n;
    c = ((c&1) ? (-306674912 ^ (c >>> 1)) : (c >>> 1));
    c = ((c&1) ? (-306674912 ^ (c >>> 1)) : (c >>> 1));
    c = ((c&1) ? (-306674912 ^ (c >>> 1)) : (c >>> 1));
    c = ((c&1) ? (-306674912 ^ (c >>> 1)) : (c >>> 1));
    c = ((c&1) ? (-306674912 ^ (c >>> 1)) : (c >>> 1));
    c = ((c&1) ? (-306674912 ^ (c >>> 1)) : (c >>> 1));
    c = ((c&1) ? (-306674912 ^ (c >>> 1)) : (c >>> 1));
    c = ((c&1) ? (-306674912 ^ (c >>> 1)) : (c >>> 1));
    table[n] = c;
  }

  return typeof Int32Array !== 'undefined' ? new Int32Array(table) : table;
}

var T = signed_crc_table();

//got rid of functions for buffering and bit strings that used to be here.

function crc32_str(str, seed) {
  var C = seed ^ -1;
  for(var i = 0, L=str.length, c, d; i < L;) {
    c = str.charCodeAt(i++);
    if(c < 0x80) {
      C = (C>>>8) ^ T[(C ^ c)&0xFF];
    } else if(c < 0x800) {
      C = (C>>>8) ^ T[(C ^ (192|((c>>6)&31)))&0xFF];
      C = (C>>>8) ^ T[(C ^ (128|(c&63)))&0xFF];
    } else if(c >= 0xD800 && c < 0xE000) {
      c = (c&1023)+64; d = str.charCodeAt(i++)&1023;
      C = (C>>>8) ^ T[(C ^ (240|((c>>8)&7)))&0xFF];
      C = (C>>>8) ^ T[(C ^ (128|((c>>2)&63)))&0xFF];
      C = (C>>>8) ^ T[(C ^ (128|((d>>6)&15)|((c&3)<<4)))&0xFF];
      C = (C>>>8) ^ T[(C ^ (128|(d&63)))&0xFF];
    } else {
      C = (C>>>8) ^ T[(C ^ (224|((c>>12)&15)))&0xFF];
      C = (C>>>8) ^ T[(C ^ (128|((c>>6)&63)))&0xFF];
      C = (C>>>8) ^ T[(C ^ (128|(c&63)))&0xFF];
    }
  }
  return C ^ -1;
}
CRC32.table = T;
// $FlowIgnore
CRC32.str = crc32_str;
}));

//https://stackoverflow.com/questions/13405129/javascript-create-and-save-file
function download(data, filename, type) {
  var file = new Blob([data], {type: type});
  if (window.navigator.msSaveOrOpenBlob) {// IE10+
    window.navigator.msSaveOrOpenBlob(file, filename);
  }
  else { // Others
    var a = document.createElement("a"), 
        url = URL.createObjectURL(file);
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function() {
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);  
    }, 0); 
  }
}

class Tooltip {
  constructor() {
    this.tooltip = null;
    this.currentTarget = null;
    this.init();
  }

  init() {
    // Add event listeners to all elements with rel="tooltip"
    // A mouse opens the bubble on hover. A phone has no hover, so a tap opens it, and a tap here or anywhere else closes it.
    document.querySelectorAll('[rel="tooltip"]').forEach(el => {
      el.addEventListener('pointerdown', e => { this.lastPointer = e.pointerType; });
      el.addEventListener('pointerenter', e => { if (e.pointerType == 'mouse') this.showTooltip(e); });
      el.addEventListener('pointerleave', e => { if (e.pointerType == 'mouse') this.hideTooltip(); });
      el.addEventListener('click', e => {
        const opened = this.currentTarget == el;
        this.hideTooltip();
        if (this.lastPointer && this.lastPointer != 'mouse' && !opened) this.showTooltip(e);
      });
    });
    document.addEventListener('pointerdown', e => {
      if (this.tooltip && !this.currentTarget?.contains(e.target)) this.hideTooltip();
    }, true);
  }

  showTooltip(e) {
    const target = e.currentTarget;
    const tip = target.getAttribute('title');
    
    if (!tip) return;

    // Remove title to prevent native tooltip
    target.removeAttribute('title');
    
    // Create tooltip element
    this.tooltip = document.createElement('div');
    this.tooltip.id = 'tooltip';
    this.tooltip.textContent = tip;
    if (tip.includes('\n')) this.tooltip.classList.add('long'); // a tip in paragraphs (search tips) reads left to right
    document.body.appendChild(this.tooltip);

    // Position tooltip
    this.positionTooltip(target);
    this.currentTarget = target;

    // Add window resize listener
    window.addEventListener('resize', this.handleResize.bind(this));
  }

  positionTooltip(target) {
    const rect = target.getBoundingClientRect();
    let posLeft = rect.left + (target.offsetWidth / 2) - (this.tooltip.offsetWidth / 2);
    let posTop = rect.top - this.tooltip.offsetHeight - 20;

    // Handle left edge
    if (posLeft < 0) {
      posLeft = rect.left + (target.offsetWidth / 2) - 20;
      this.tooltip.classList.add('left');
    } else {
      this.tooltip.classList.remove('left');
    }

    // Handle right edge
    if (posLeft + this.tooltip.offsetWidth > window.innerWidth) {
      posLeft = rect.left - this.tooltip.offsetWidth + (target.offsetWidth / 2) + 20;
      this.tooltip.classList.add('right');
    } else {
      this.tooltip.classList.remove('right');
    }

    // Handle top edge
    if (posTop < 0) {
      posTop = rect.top + target.offsetHeight + 20; // below, leaving room for the arrow
      this.tooltip.classList.add('top');
    } else {
      this.tooltip.classList.remove('top');
    }

    // On a narrow phone, keep the whole bubble on screen, with its arrow still under the icon
    const room = window.innerWidth - this.tooltip.offsetWidth - 8;
    if (posLeft < 8 || posLeft > room) {
      posLeft = Math.max(8, Math.min(posLeft, room));
      this.tooltip.classList.add('clamped');
      this.tooltip.style.setProperty('--arrow-x', `${rect.left + target.offsetWidth / 2 - posLeft - 10}px`);
    }

    // Apply styles
    this.tooltip.style.left = `${posLeft}px`;
    this.tooltip.style.top = `${posTop}px`;
    this.tooltip.style.opacity = '1';
  }

  handleResize() {
    if (this.tooltip && this.currentTarget) {
      this.positionTooltip(this.currentTarget);
    }
  }

  hideTooltip() {
    if (this.tooltip) {
      // Restore title attribute
      if (this.currentTarget) {
        const tip = this.tooltip.textContent;
        this.currentTarget.setAttribute('title', tip);
      }

      // Remove tooltip
      this.tooltip.remove();
      this.tooltip = null;
      this.currentTarget = null;

      // Remove resize listener
      window.removeEventListener('resize', this.handleResize);
    }
  }
}

// Initialize tooltips when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  new Tooltip();
});

function scrollIntoViewIfNeed(el, partiallyVisible = true, behavior = "smooth") {
  if (!el) return; // e.g. a deleted song open from All Songs has no list item
  try {
    const rect = el.getBoundingClientRect();
    const isVisible = partiallyVisible
      ? rect.top < window.innerHeight && rect.bottom >= 0 // Partially visible
      : rect.top >= 0 && rect.bottom <= window.innerHeight; // Completely visible

    if (!isVisible) {
      el.scrollIntoView({
        behavior: behavior,
        block: "center",
      });
    }
  } catch (err) {
    console.error('Error scrolling into view if needed:', err);
  }
}

function remToPx(rem) {    
    return rem * parseFloat(getComputedStyle(document.documentElement).fontSize);
}

// The phone's status bar (and an installed app's title bar) takes the color of what will be at the top of the
// screen once a move ends. It's known from the page being opened and the screen's size, so it's set the moment
// the page changes, with nothing read from the page. (It used to look at the corner pixel: 50 times a second
// until v22, then after each slide, which was late and made the browser work out the page's look mid-slide.
// #142 may have come from that too.)
// What's at the top follows style.css: a phone ("max-width: 39.99rem") stacks the cards as layers and the layer
// just above the open page shows at the top; a phone on its side ("max-height: 31.25rem") puts them side by side
// with the header folded away, so the songbook list is at the left edge; a wide screen has the page header.
const barColors = {}; // the four colors it can be, read once, and again when dark mode changes
const phoneLayers = window.matchMedia('(max-width: 39.99rem)');
const phoneOnItsSide = window.matchMedia('(max-height: 31.25rem) and (min-width: 40rem)');
function readBarColors() {
  const style = getComputedStyle(document.documentElement);
  for (const name of ['background', 'songbookList', 'songList', 'song']) barColors[name] = style.getPropertyValue(`--${name}-color`).trim();
}
function setBarColor() {
  if (!document.body) return;
  if (!barColors.background) readBarColors();
  const page = document.body.classList;
  let top = 'background';
  if (!page.contains('present')) { // a presentation covers the whole screen
    if (phoneLayers.matches) {
      if (page.contains('export')) top = page.contains('song') ? 'song' : 'songList';
      else if (page.contains('song')) top = 'songList';
      else if (page.contains('songList')) top = 'songbookList';
    } else if (phoneOnItsSide.matches) { // a song's export starts at the song; anything else at the songbook list
      if (page.contains('export') && page.contains('song')) top = 'song';
      else if (['songList', 'song', 'export'].some(c => page.contains(c))) top = 'songbookList';
    }
  }
  const meta = document.querySelector('meta[name=theme-color]');
  if (barColors[top] && meta && meta.getAttribute('content') !== barColors[top]) meta.setAttribute('content', barColors[top]);
}
let darkLook = null; // the Dark / Light setting is a class on <html>; other classes there don't change the colors
new MutationObserver(() => {
  const look = ['dark', 'light'].filter(c => document.documentElement.classList.contains(c)).join();
  if (look === darkLook) return;
  darkLook = look;
  readBarColors();
  setBarColor();
}).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { readBarColors(); setBarColor(); }); // the phone's own, on "System"
phoneLayers.addEventListener('change', setBarColor);
phoneOnItsSide.addEventListener('change', setBarColor);
document.addEventListener('DOMContentLoaded', () => {
  new MutationObserver(setBarColor).observe(document.body, { attributes: true, attributeFilter: ['class'] }); // which page is open
  setBarColor();
});
setBarColor();
function capEachWord(toCapitalize, dividingChar = " ") {
  return toCapitalize.split(dividingChar).map(word => word[0].toUpperCase()+word.substr(1)).join(" ");
}
function getBasicAuthHeader(username, password) {
  const bytes = new TextEncoder().encode(username + ':' + password); // UTF-8, so any character works
  return 'Basic ' + window.btoa(String.fromCharCode(...bytes));
}
function requestAccess() {
  let selectEl = document.getElementById('db_select');
  const picked = selectEl.options[selectEl.selectedIndex] || {};
  // only a church on a server is worth naming (not "New songs on this device", the demo, or a server address)
  let db_name = /\(remote\)$/.test(picked.value || '') ? picked.text : '';
  let emailLink = `mailto:${'info.ycanta'}@${'gmail.com'}?subject=${encodeURIComponent('Requesting yCanta access' + (db_name ? ' to ' + db_name : ''))}&body=${encodeURIComponent("My name is: \n\nMy church is: " + (db_name || '') + '\n')}`;
  window.open(emailLink,'_blank');
}

// Vanilla JS slideToggle helper
function slideToggle(element, duration = 400) {
  if (window.getComputedStyle(element).display === 'none') {
    return slideDown(element, duration);
  } else {
    return slideUp(element, duration);
  }
}

function slideUp(element, duration = 400) {
  element.style.height = element.offsetHeight + 'px';
  element.style.transition = `height ${duration}ms ease-out`;
  element.style.overflow = 'hidden';
  
  setTimeout(() => {
    element.style.height = '0';
  }, 10);
  
  return new Promise(resolve => {
    setTimeout(() => {
      element.style.display = 'none';
      element.style.height = '';
      element.style.transition = '';
      element.style.overflow = ''; // jQuery restored overflow after sliding too
      resolve();
    }, duration);
  });
}

function slideDown(element, duration = 400) {
  element.style.display = 'block';
  element.style.height = ''; // measure the real height, not an inline height: 0
  const height = element.offsetHeight;
  element.style.height = '0';
  element.style.transition = `height ${duration}ms ease-out`;
  element.style.overflow = 'hidden';
  
  setTimeout(() => {
    element.style.height = height + 'px';
  }, 10);
  
  return new Promise(resolve => {
    setTimeout(() => {
      element.style.height = '';
      element.style.transition = '';
      element.style.overflow = ''; // jQuery restored overflow after sliding too
      resolve();
    }, duration);
  });
}
