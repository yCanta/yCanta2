// The Bible in the Songbooks list (#160): a book you can read, not one you edit. It opens in the songbook column
// like any songbook, with a header for each book of the Bible and its chapters under it, one row each, as a
// songbook lists its songs. A chapter opens in the song column, as a reading in a songbook does (showReading).
//
// Its search box looks through every word of the Bible, in all three translations, so a half-remembered phrase
// finds the passage. The rules are the song search's: no quotes means the whole text is one phrase; quoted
// pieces and the other words must each match, in any order (searchTerms, searchFinds). Each verse found shows
// under its book's header, so a header never goes missing above what matched.
//
// Searching needs the whole Bible on the device: opening the Bible starts loading every book of the three
// translations (about 4 MB each; sw.js keeps them offline after that) and folds their text once, the way song
// lists fold a song's words (foldForSearch), so it's usually ready before a search is typed. After that a search
// is a quick look through plain lists.
//
// An admin can hide the Bible's row in the Songbooks list (the Admin panel). Readings in songbooks and
// presentations use the Bible either way.
const BibleList = (() => {
  const ID = 'sb-bible';
  const MAX_SHOWN = 200; // verses shown for one search; a common word finds thousands
  const WAIT_MS = 250; // a pause in typing before searching, so a phone isn't searching on every letter
  const index = new Map(); // translation id -> the promise of { text, folded, at } (each a list, one spot per verse)
  let chapterRows = null; // the list's rows with no search: the books' headers and their chapters
  let timer = null;
  let runs = 0; // each search's number: a slow one that finishes after a newer one leaves the list alone
  let tipsBefore = null; // the search box's own tips and placeholder, put back on leaving the Bible
  let picked = null; // a translation picked with a chapter's buttons, for the next chapters opened (null: the church's)
  let opens = 0; // each opening's number: one still waiting for the book list gives up if the Bible is opened again

  const box = () => document.querySelector('#songbook_content .search');
  const tips = () => document.querySelector('#songbook_content .search-tips');
  const listEl = () => document.querySelector('#songbook_content .list');
  const BIBLE_TIPS = 'Search looks through every word of the Bible, in all three translations. Capital letters and accents don\'t matter.\n\n'
    + 'No quotes: what you type is found as one phrase, like in the beginning.\n\n'
    + 'With quotes, every quoted phrase and every other word must match, in any order. "living water" well finds verses with both.\n\n'
    + 'Type a reference, like John 3:16, to go straight to it.';

  // A row for the songbook list, in the shape buildSongbookList gives its rows
  const row = (id, link, name) => ({ 'song-id': id, 'song-rev': '', 'song-search': '', 'song-status': '', 'song-deleted': false, link, name, facts: null });
  const header = book => row('section', `#${ID}&section`, escapeHtml(book.name));
  const note = text => row('section', `#${ID}&section`, `<span class="bible-note">${escapeHtml(text)}</span>`);
  const readingHash = ref => `#${ID}&r-${refInLink(ref)}`;

  // A chapter as a reading's reference: "Psalm 23", "John 3". A book with one chapter is all its verses, since
  // "Jude 1" means its first verse.
  function chapterRef(book, chapter) {
    if (book.chapters === 1) return `${book.name} 1-${book.verses[0]}`;
    return `${book.name === 'Psalms' ? 'Psalm' : book.name} ${chapter}`;
  }

  // The chapter before or after the one a reference is in, as a reference ("John 4" after "John 3:16"), going
  // on into the next book ("Acts 1" after "John 21"): the chapter buttons and the swipe in the Bible (#173).
  // null before Genesis 1, after Revelation 22, or when the reference isn't one.
  function nearChapter(ref, before) {
    const part = Bible.parse(ref).parts?.[0];
    const books = Bible.books();
    let b = part ? books.findIndex(book => book.id === part.book.id) : -1;
    if (b < 0) return null;
    let chapter = part.chapter + (before ? -1 : 1);
    if (chapter < 1) {
      if (--b < 0) return null;
      chapter = books[b].chapters;
    } else if (chapter > books[b].chapters) {
      if (++b >= books.length) return null;
      chapter = 1;
    }
    return chapterRef(books[b], chapter);
  }

  function chapters() {
    if (!Bible.books().length) return []; // not loaded yet: nothing to keep
    return chapterRows ||= Bible.books().flatMap(book => [header(book),
      ...book.verses.map((_, i) => row('reading', readingHash(chapterRef(book, i + 1)), `<span class="bible-ch">Chapter ${i + 1}</span>`))]);
  }

  // Put these rows in the list. Another songbook's search or filter doesn't apply here, so both are let go.
  function show(values) {
    const list = window.songbook_list;
    list.clear();
    if (list.filtered) list.filter();
    if (list.searched) list.search();
    list.add(values);
    measureSongbookHeader(); // the title area is laid out by now: where the book headers stick
    if (window.song) updateAllLinks(); // light the open chapter
  }

  function setCount(text) {
    const count = document.querySelector('#songbook_content .search + span');
    if (count) count.dataset.numberVisible = text;
  }

  // Open the Bible in the songbook column (loadSongbook comes here for #sb-bible)
  async function open() {
    // The book list first: until it's here there's nothing to list or search, and a search run before it came
    // would have kept an empty Bible. If it can't load (offline, never loaded), the open songbook stays as it was.
    const mine = ++opens;
    await Bible.ready();
    // Another songbook picked while the book list came (a slow first load): that one stays, the Bible doesn't
    // take over its list. The link no longer starts with the Bible's, or the Bible was opened again since. (Not
    // checked by a songbook reloading meanwhile: a sync on a first load can reload All Songs while the link
    // still asks for the Bible.)
    if (mine !== opens || !location.hash.startsWith('#' + ID)) return;
    window.songbook = { _id: ID, title: 'Bible', _rev: '', songrefs: [] };
    if (!window.songbook_list) buildSongbookList([]); // makes the list the first time
    window.songbook_list.searchOwn = search;
    document.getElementById('songbook_content').classList.add('bible-list');
    if (!tipsBefore) tipsBefore = { placeholder: box().placeholder, title: tips()?.title };
    showReadiness();
    if (tips()) tips().title = BIBLE_TIPS;
    setSongbookInfo(window.songbook);
    if (box().value.trim()) search(box().value);
    else {
      show(chapters());
      setCount('');
    }
    prepare();
  }

  // The translations to search, the church's first
  const inOrder = church => [church, ...Bible.translations().map(t => t.id).filter(id => id !== church)];

  // Get the text ready to search now, while the list is looked at (or a reading's box is open), so a search is
  // usually quick by the time one is typed. One that can't load (offline) is tried again at the search.
  function prepare() {
    Bible.ready().then(churchBible).then(church => inOrder(church).forEach(id => load(id).catch(() => {}))).catch(() => {});
  }

  // The open chapter's button (or verse) in view, when it's out of sight: opened from a link, or coming back
  // to the Bible, the list would start at Genesis. Called once the chapter is open (the router), since opening
  // it changes the columns' widths. Only the list scrolls: scrollIntoView moved the whole page too.
  // While a search's verses are listed they stay just as they are, wherever a chapter button goes (#173); clearing
  // the search brings the open chapter into view then.
  function showOpen() {
    if (searchTerms(box()?.value || '').length) return;
    // found by its link, as updateAllLinks lights it (which happens after this, at the end of the route)
    const items = window.songbook_list?.items || [];
    const isOpen = openReadingMatch(items.map(item => item.values().link));
    const open = items.find(item => isOpen(item.values().link))?.elm;
    const scroller = open?.closest('.subcolumn');
    if (!open || !scroller) return;
    const top = open.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    const header = document.getElementById('songbook_header').offsetHeight;
    if (top < header || top > scroller.clientHeight - open.offsetHeight) scroller.scrollTop += top - scroller.clientHeight / 2;
  }

  // Another songbook is opening: its list searches its own way again (buildSongbookList comes here)
  function leave() {
    if (window.songbook_list) window.songbook_list.searchOwn = null;
    document.getElementById('songbook_content')?.classList.remove('bible-list');
    if (tipsBefore) {
      box().placeholder = tipsBefore.placeholder;
      if (tips()) tips().title = tipsBefore.title;
      tipsBefore = null;
    }
    clearTimeout(timer);
    runs++;
  }

  // The search box changed (newSearchList's listener calls this instead of the list's own search)
  function search(text) {
    clearTimeout(timer);
    const mine = ++runs;
    if (!searchTerms(text).length) {
      show(chapters());
      setCount('');
      if (location.hash.includes('&r-')) showOpen(); // the chapter being read, in view and lit (#173)
      highlightText();
      return;
    }
    timer = setTimeout(() => find(text, mine), WAIT_MS);
  }

  // The first search's download, counted for its "Getting the Bible ready" note: books fetched so far of each
  // translation still loading. Kept here, not in one search, so the count goes on while more is typed.
  const loadingNow = new Map(); // translation id -> { done, of, over } (over: finished, or failed)
  const LOADING = 'Getting the Bible ready to search…';
  // How far along the loading is, as a percent (null: nothing loading). A reading's box shows it too.
  function progress() {
    let done = 0, of = 0;
    loadingNow.forEach(p => { done += p.done; of += p.of; });
    return of ? Math.round(100 * done / of) : null;
  }
  function showProgress() {
    const el = listEl()?.querySelector('.bible-note.bible-loading');
    const percent = progress();
    if (el && percent !== null) el.textContent = `${LOADING} ${percent}%`;
    showReadiness();
  }

  // The search box's placeholder says how the loading is going, from the moment the Bible opens, not only once
  // a search is typed: on a slow connection it can take a while, and nothing else on screen would say so. The
  // placeholder changes in place, so nothing on the page moves. Once something is typed it's hidden, and the
  // list's own "Getting the Bible ready" note counts instead.
  const failed = new Set(); // translations whose loading failed, until it's tried again
  function showReadiness() {
    if (!tipsBefore || !box()) return; // the Bible isn't open: the box is another songbook's
    const percent = progress();
    // short, to fit a phone's box (a search tries a failed part again, and says if it still can't)
    box().placeholder = percent !== null ? `Search the Bible (loading ${percent}%)`
      : failed.size ? "Search the Bible (part didn't load)"
      : 'Search the Bible';
  }

  // Books are fetched a few at a time, in the order asked (the church's translation first). All 198 at once
  // shared a slow connection so thinly that none finished until nearly all did, and the count sat still.
  const AT_ONCE = 8;
  let fetching = 0;
  const waiting = [];
  function fewAtATime(job) {
    return new Promise((resolve, reject) => {
      const run = () => {
        fetching++;
        job().then(resolve, reject).finally(() => {
          fetching--;
          waiting.shift()?.();
        });
      };
      if (fetching < AT_ONCE) run();
      else waiting.push(run);
    });
  }

  // One translation's verses in plain lists, loaded and folded once. at[i] says where verse i is, as one number:
  // its book's place in the list, chapter and verse (book * 1000000 + chapter * 1000 + verse), which also sorts.
  function load(id) {
    if (!index.has(id)) {
      if (!Bible.books().length) return Promise.reject(new Error('The Bible is still loading.')); // nothing to keep yet
      const progress = { done: 0, of: Bible.books().length };
      loadingNow.set(id, progress);
      failed.delete(id); // tried again
      showReadiness();
      // Each book is folded as it comes, so the work is done in small pieces and the page stays smooth to scroll
      // while it loads (all at once, it held the page still for a moment, longer on a phone)
      const loading = Promise.all(Bible.books().map((book, b) => fewAtATime(() => Bible.chapters(id, book.id)).then(bookChapters => {
        const text = [], folded = [], at = [];
        bookChapters.forEach((verses, c) => verses.forEach((words, v) => {
          if (!words) return;
          text.push(words);
          folded.push(foldForSearch(words));
          at.push(b * 1000000 + (c + 1) * 1000 + v + 1);
        }));
        progress.done++;
        showProgress();
        return { text, folded, at };
      })))
        .then(books => ({ // the books in order, one list each
          text: books.flatMap(book => book.text),
          folded: books.flatMap(book => book.folded),
          at: books.flatMap(book => book.at),
        }));
      loading.catch(() => { index.delete(id); failed.add(id); }) // a failed download is tried again next time
        .finally(() => {
          // A translation that's done stays counted until all are, so the percent never goes back down
          progress.over = true;
          if ([...loadingNow.values()].every(p => p.over)) loadingNow.clear();
          showReadiness();
        });
      index.set(id, loading);
    }
    return index.get(id);
  }

  // Each verse found once: in the church's translation if it matches there, else the first other one that
  // does. found: verse's place -> { text, from } (from: the translation, if not the church's); places: in
  // Bible order.
  function matches(terms, loaded, church) {
    const found = new Map();
    loaded.forEach(({ ix, id }) => {
      const { folded } = ix;
      for (let i = 0; i < folded.length; i++) {
        if (searchFinds(terms, folded[i]) && !found.has(ix.at[i])) found.set(ix.at[i], { text: ix.text[i], from: id === church ? '' : id });
      }
    });
    return { found, places: [...found.keys()].sort((a, b) => a - b) };
  }

  // The verses some words find, for a reading's box in the songbook editor (editReading): the first few, each
  // with its reference ("Psalm 23:2"), and how many there are in all. The same search as the Bible's list.
  async function verses(text, limit) {
    const terms = searchTerms(text);
    if (!terms.length) return { list: [], total: 0, missing: [] };
    await Bible.ready();
    const church = await churchBible();
    const ids = inOrder(church);
    const settled = await Promise.allSettled(ids.map(id => load(id)));
    const loaded = settled.map((s, n) => (s.status === 'fulfilled' ? { ix: s.value, id: ids[n] } : null)).filter(Boolean);
    if (!loaded.length) throw settled[0].reason;
    const { found, places } = matches(terms, loaded, church);
    const books = Bible.books();
    const list = places.slice(0, limit).map(place => {
      const book = books[Math.floor(place / 1000000)];
      const ref = Bible.parse(`${book.name} ${Math.floor(place / 1000) % 1000}:${place % 1000}`);
      return { ref: ref.label, ...found.get(place) };
    });
    return { list, total: places.length, missing: ids.filter((id, n) => settled[n].status === 'rejected') };
  }

  async function find(text, mine) {
    const terms = searchTerms(text);
    const church = await churchBible();
    if (mine !== runs) return; // a newer search, or the Bible was left, while that was read
    const ids = inOrder(church);
    // The first search loads the whole Bible: say how far along it is. (Its class isn't plain "loading": the app
    // has an older style by that name that hides whatever has it, which left this note an empty bar.)
    const loading = ids.some(id => !index.has(id)) || loadingNow.size;
    ids.forEach(id => load(id).catch(() => {})); // started (or already there) before the note counts them
    if (loading) {
      show([row('section', `#${ID}&section`, `<span class="bible-note bible-loading">${LOADING}</span>`)]);
      showProgress();
    }
    // Whatever translations load are searched: one that can't (offline, not on this device yet) doesn't stop
    // the others, and a note says it was left out
    const settled = await Promise.allSettled(ids.map(id => load(id)));
    if (mine !== runs) return;
    const loaded = settled.map((s, n) => (s.status === 'fulfilled' ? { ix: s.value, id: ids[n] } : null)).filter(Boolean);
    const missing = ids.filter((id, n) => settled[n].status === 'rejected');
    if (!loaded.length) {
      const err = settled[0].reason;
      show([note(navigator.onLine ? `The Bible couldn't load for searching (${err?.message || err}).`
        : 'Searching the Bible needs it on this device first. Connect to the internet once to load it.')]);
      setCount('');
      return;
    }

    const { found, places } = matches(terms, loaded, church);

    const books = Bible.books();
    const values = [];
    if (missing.length) values.push(note(`Not searched: ${missing.join(', ')} (${navigator.onLine ? "it didn't load" : "not on this device yet"}).`));
    // A reference typed ("John 3:16") gets a row that goes straight to it, above any verses found
    const ref = Bible.startsWithBook(text) && Bible.parse(text);
    if (ref && !ref.error) values.push(row('reading', readingHash(ref.label), `${escapeHtml(ref.label)}`));
    let lastBook = -1;
    places.slice(0, MAX_SHOWN).forEach(place => {
      const b = Math.floor(place / 1000000), c = Math.floor(place / 1000) % 1000, v = place % 1000;
      const book = books[b];
      if (b !== lastBook) values.push(header(book));
      lastBook = b;
      const hit = found.get(place);
      const where = book.chapters === 1 ? `${v}` : `${c}:${v}`;
      // its chapter opens at this verse, in the translation it was found in (so its words are there to mark)
      values.push(row('reading', `${readingHash(chapterRef(book, c))}?v${v}${hit.from ? '.' + hit.from : ''}`,
        `<span class="bible-hit"><b>${where}</b> ${escapeHtml(hit.text)}${hit.from ? ` <small>${escapeHtml(hit.from)}</small>` : ''}</span>`));
    });
    if (!places.length && !(ref && !ref.error)) values.push(note('No verse has that. Check the spelling, or try fewer words.'));
    else if (places.length > MAX_SHOWN) values.push(note(`${places.length - MAX_SHOWN} more verses. Add a word to narrow it down.`));
    show(values);
    setCount(String(places.length));
    // The words found, marked in the verses (as the open song's are)
    new Mark(listEl()).mark(searchPieces(text), {
      exclude: ['b', 'small'],
      ignorePunctuation: ":;.,-–—‒_(){}[]!'\"+=".split(''),
      separateWordSearch: false,
    });
    highlightText(); // and in the open chapter
  }

  return { ID, open, leave, search, showOpen, prepare, verses, progress, nearChapter, chapterRef, pick(id) { picked = id; }, get picked() { return picked; } };
})();
window.BibleList = BibleList; // a top-level const isn't on window by itself: the presentation, in a frame, finds verses with it
