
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

punctuation = /[^a-zA-Z0-9\s:-]/g;

var tappedTwice = false;
const MAX_SEARCH_RESULTS = 5;
  
last_search_results = [];
current_song = 0;
secondary_windows = [];
presentation_key_map = {
  'h'         : [ function() {if(! isSearching()) toggleHelp();},
                  "Show/hide help and key bindings for presentation mode"],
  '?'         : [ function() {if(! isSearching()) toggleHelp();},
                  "Show/hide help and key bindings for presentation mode"],
  'C'         : [ function() {if(! isSearching()) toggleChords();},
                  "Toggle Chords on/off"   ],
  'w'         : [ function() {if(! isSearching()) toggleWholeSong();},
                  "Show the whole song, or one part at a time (#51)" ],
  'j'         : [ function() {if(! isSearching() && sharing) toggleJoin();},
                  "While sharing: show or hide the QR code on the screens (#51)" ],
  'g'         : [ function() {if(! isSearching()) toggleGrid();},
                  "Show a grid of the song's parts, or one part at a time (#51)" ],
  'v'         : [ function() {if(! isSearching()) cycleLanguage();},
                  "A second language under each part (a follower: its own language) (#90)" ],
  //'p'         : [ togglePresentation, "Enter/exit fullscreen presentation mode"   ],
  'F11'       : [ function(){}, "Enter/exit fullscreen presentation mode"   ],
  'Escape'    : [ escapeAction      , "Close search or help; twice to leave the presentation"   ],
      
  't'         : [ function() {if(! isSearching() && !isFollower()) blankScreen('t');},
                  "Take the words off the screen and the mirrors (the screen or its background stays); again to bring them back" ],
  'f'         : [ function() {if(! isSearching() && !isFollower()) blankScreen('t');},
                  "The same as t, for a while: take the words off (it was White text before #169)" ],

  'Enter'     : [ function() {if(isSearching()) searchResult(1); else if((isFollower() || sharing) && !amDriving()) goLive();},
                  "When in search mode show the first search result; following along, go back to live" ],
  '1'         : [ function() {numberHit(1);},
                  "Show the first search result/verse depending on mode"          ],
  '2'         : [ function() {numberHit(2);},
                  "Show the second search result/verse depending on mode"         ],
  '3'         : [ function() {numberHit(3);},
                  "Show the third search result/verse depending on mode"          ],
  '4'         : [ function() {numberHit(4);},
                  "Show the fourth search result/verse depending on mode"         ],
  '5'         : [ function() {numberHit(5);},
                  "Show the fith search result/verse depending on mode"           ],
  '6'         : [ function() {numberHit(6);},
                  "Show the sixth verse"                ],
  '7'         : [ function() {numberHit(7);},
                  "Show the seventh verse"              ],
  '8'         : [ function() {numberHit(8);},
                  "Show the eighth verse"               ],
  '9'         : [ function() {numberHit(9);},
                  "Show the ninth verse"                ],
  '0'         : [ function() {numberHit(10);},
                  "Show the tenth verse"                ],

  'ArrowRight': [ nextChunk         , "Go to the next verse/chunk"                ],
  'ArrowDown' : [ nextChunk         , "Go to the next verse/chunk"                ],
  '>'         : [ function() {if(! isSearching()) nextChunk();},
                  "Go to the next verse/chorus if a search is not in progress"    ],
  '.'         : [ function() {if(! isSearching()) nextChunk();},
                  "Go to the next verse/chorus if a search is not in progress"    ],
  ' '         : [ function() {if(! isSearching()) spaceNext();},
                  "Go to the part people sing next; start the song again when it is finished" ],

  'PageDown'  : [ nextSong,           "Go to the next song"                       ],

  'ArrowLeft' : [ prevChunk         , "Go to the previous verse/chorus"           ],
  'ArrowUp'   : [ prevChunk         , "Go to the previous verse/chorus"           ],
  '<'         : [ function (){if(! isSearching()) prevChunk();}, 
                  "Go to the previous verse/chorus if a search is not in progress"],
  ','         : [ function (){if(! isSearching()) prevChunk();},
                  "Go to the previous verse/chorus if a search is not in progress"],

  'c'         : [ function (){if(! isSearching()) gotoChorus();},
                  "Go to the chorus of the current song if a search is not in progress"],  
  'b'         : [ function (){if(! isSearching()) gotoBridge();},
                  "Go to the bridge of the current song if a search is not in progress"],  
  'e'         : [ function (){if(! isSearching()) gotoEnding();},
                  "Go to the ending of the current song if a search is not in progress"],  
  'PageUp'    : [ prevSong,           "Go to the previous song"                   ],

  'Home'      : [ function (){if(! isSearching()) firstSong();},
                  "Go to the first song in the songbook"      ],
  'End'       : [ function (){if(! isSearching()) lastSong();}, 
                  "Go to the last song in the songbook"       ],

  's'         : [ function() {if(! isSearching()) beginSearch();},
                  "Begin a search if a search is not in progress" ],
  'r'         : [ function() {if(! isSearching()) showSongRefs();},
                  "Show the verses of the song's scripture references (#157)" ],
  'l'         : [ function() {if(! isSearching()) toggleReport();},
                  "Show the list of what's been presented (#158)" ],
  '/'         : [ function() {if(! isSearching()) beginSearch();},
                  "Begin a search if a search is not in progress" ],
  'B'         : [ function() {if(! isSearching() && !isFollower()) blankScreen('B');},
                  "Cover the screen and the mirrors in black, the style's B color (#169)" ],
  'W'         : [ function() {if(! isSearching() && !isFollower()) blankScreen('W');},
                  "Cover the screen and the mirrors in white, the style's W color (#169)" ],
}


// Ready once the songs are set up; live.html waits for this before handing over what it hears (#51)
let markPresentationReady;
window.presentationReady = new Promise(resolve => { markPresentationReady = resolve; });

document.addEventListener('DOMContentLoaded', function() {
    // The whole page as it starts, with its songs (#53): what "Download" saves and what a mirrored
    // window is made from, so neither needs the site
    window.presentationSource = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;
    // this page's own errors go to the app's error reports (analytics.js logError), when it's in the app
    try {
      const host = window.parent !== window && typeof window.parent.logError === 'function' ? window.parent : null;
      if (host) window.addEventListener('error', event => host.logError('present', event.error || event.message));
    } catch (err) { /* not in the app */ }
    if (document.getElementById('data').getAttribute('data') === 'mirror') return startMirror();
    // the style (#169): this device's changes and the built-in now, the church's as soon as it's read
    loadStylePrefs();
    applyStyle();
    if (isFollower()) setupFollower(); // following a shared presentation in live.html (#51)
    else { setupMenuButton(); loadPictures(); loadChurchStyles(); }
    document.getElementById('slides').addEventListener('click', pickPart);

    document.querySelectorAll('stitle').forEach(el => el.addEventListener('click', toggleSongVisible));

    document.addEventListener('keydown', processKey);
    document.getElementById('searchinput').addEventListener('beforeinput', processKey);

    document.getElementById('searchbox').addEventListener('blur', endSearch);
    document.querySelector('#searchbox input').value = '';
  
    makeDraggable();

    //toggleHelp();
    //var lib = JsonUrl('lzma'); // JsonUrl is added to the window object
    //lib.decompress($('footer').attr('data')).then(output => {console.log(output)});

    if(!window.songbook) {
      let myString = document.querySelector('footer').getAttribute('data');
      if(myString == undefined) {
        //alert("Couldn't load presentation");
      }
      else {     
        window.songbook = JSON.parse(myString);
      }
    }
    // Bible verses (#157): the book files are beside the app, which sent their address
    if (typeof Bible !== 'undefined' && window.songbook && window.songbook.bible) {
      Bible.setBase(window.songbook.bible.base);
      Bible.ready().catch(err => console.error('Bible:', err));
    }
    //PREPROCESS THE SONGBOOK OBJECT
    setTimeout(function(){
      // a follower's songs came from the server, so they're cleaned first (#51)
      window.songbook.songs = presentableItems(isFollower() ? liveSongs(window.songbook.songs) : window.songbook.songs);

      //Put default song (none yet: a follower waiting for the set)
      if (window.songbook.songs.length) {
        window.songbook.song_index = window.songbook.songs.length - 1;
        current_song = window.songbook.songs[window.songbook.song_index];
        current_song.chunk_index = current_song.doc.content.length - 1;
      }
      
      document.querySelector('#cur_slide .content').innerHTML = '<div style="width: calc(100% - 2rem);position: absolute; top: 40%;"><div style="width: 100%;text-align: center"><h1>Presenting</h1><h2><i id="pres_title">Lorem Ipsum</i></h2></div></div></div>';
      document.getElementById('pres_title').textContent = window.songbook.title; // text, not page code
      window.document.title = "yCanta2: Presenting " + window.songbook.title;
      phoneView(); // a phone held upright starts on the whole song (#103)
      markPresentationReady();
    },300);
});

// Comments aren't shown, and a song with nothing else is left out
function presentableSongs(songs) {
  return songs.filter(song => {
    song.doc.content = song.doc.content.filter(chunk => chunk[0].type !== 'comment');
    if (Array.isArray(song.versions)) { // its versions in other languages (#90), the same way
      song.versions.forEach(version => { version.doc.content = version.doc.content.filter(chunk => chunk[0].type !== 'comment'); });
      song.versions = song.versions.filter(version => version.doc.content.length);
    }
    return song.doc.content.length != 0;
  });
}

// The main page sends the book again when the book or one of its songs changes while it's presented (#147).
// The screen stays on the same song and verse. A song taken out of the book leaves the screen at the same
// place in the book, on the first verse of the song that's there now.
function updateSongbook(json) {
  setTimeout(publishLive); // once the book is updated, followers get it too (#51)
  const data = JSON.parse(json);
  const songs = presentableItems(data.songs);
  if (!window.songbook || !songs.length) return;
  window.songbook.title = data.title;
  window.songbook.langNames = data.langNames; // (#90)
  window.document.title = "yCanta2: Presenting " + data.title;

  const titleSlide = document.getElementById('pres_title');
  // passages put in during the presentation (#157) stay, after the same song as before
  window.songbook.songs.forEach((song, i) => {
    if (!song.passage || song.reading) return;
    const after = i > 0 ? window.songbook.songs[i - 1].id : null;
    const found = after === null ? -1 : songs.findIndex(other => other.id === after);
    songs.splice(after === null ? 0 : found === -1 ? songs.length : found + 1, 0, song);
  });
  if (current_song && current_song.passage && !current_song.reading) { // on a typed passage: stay on it
    window.songbook.songs = songs;
    window.songbook.song_index = songs.indexOf(current_song);
    return;
  }
  const oldIndex = window.songbook.song_index;
  const oldId = current_song && current_song.id;
  const oldChunk = current_song ? current_song.chunk_index : 0;
  window.songbook.songs = songs;

  if (titleSlide || !current_song) { // still on the "Presenting" screen: next goes to the first song, as at the start
    if (titleSlide) titleSlide.textContent = data.title;
    window.songbook.song_index = songs.length - 1;
    current_song = songs[window.songbook.song_index];
    current_song.chunk_index = current_song.doc.content.length - 1;
    return;
  }
  // the same place if the song is still there (a song can be in a book twice), else the first copy of it
  let index = songs[oldIndex] && songs[oldIndex].id === oldId ? oldIndex : songs.findIndex(song => song.id === oldId);
  const sameSong = index !== -1;
  if (!sameSong) index = Math.min(oldIndex, songs.length - 1);
  window.songbook.song_index = index;
  current_song = songs[index];
  current_song.chunk_index = sameSong ? Math.min(oldChunk, current_song.doc.content.length - 1) : 0;
  if (inPresentation() && !isSearching()) showChunk();
}

function escapeText(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// The few of yCanta's icons (#95) a presentation shows. Drawn right here, not taken from icons.svg, because a
// presentation can be downloaded and opened as one file with nothing beside it. Same drawings as icons.svg.
const PRES_ICONS = {
  book: '<path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  search: '<circle cx="11" cy="11" r="6" fill="currentColor" fill-opacity=".12"/><path stroke-width="3" d="M16 16l4 4"/>',
  next: '<path d="M9 6l6 6-6 6"/>', // the app's chevron-right (icons.svg)
  down: '<path d="M6 9l6 6 6-6"/>', // chevron-down: Minimize, as in the app
  up: '<path d="M6 15l6-6 6 6"/>', // chevron-up: open it again
  swap: '<path d="M4 8h16l-4-4M20 16H4l4 4"/>', // arrows both ways: the docked panel to the other side
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3"/>', // the app's (icons.svg)
};
function presIcon(name) {
  return '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"'
    + ' stroke-linecap="round" stroke-linejoin="round">' + PRES_ICONS[name] + '</svg>';
}

// ---- Bible verses on screen (#157). bible.js finds the verses; here they become a passage that's shown like
// a song: its title (the reference) on the first slide, the translation's credit on the last, and each
// slide as many whole verses as fit at a readable size. A passage goes in after the song on screen and stays
// in the order until the presentation closes. Typed in the search box ("John 3:16-18", "Ps 23"), or the
// song's own scripture references with r.
const BIBLE_SMALLEST = 1 / 16; // a slide's text is never smaller than this much of the screen's height
let passageCount = 0;

function bibleTranslation() {
  return (window.songbook && window.songbook.bible && window.songbook.bible.translation) || 'BSB';
}

// The reference in the search box, if it is one: { text, label, translation }. Not after "s:": that searches
// the songs' scripture references, as it always has, and its numbers pick a song. Not after "v:" either: that
// finds verses by their words (searchVerses).
function bibleRefIn(text) {
  if (typeof Bible === 'undefined' || /^\s*[sv]\s*:/i.test(text)) return null;
  const found = Bible.parse(text);
  if (found.error) return null;
  // A verse picked from a v: search that only matched in another translation shows in that one, while the box
  // still names its chapter (made longer, "Psalm 23:1-6", it stays in it)
  const part = found.parts[0];
  const picked = versePicked && part.book.id === versePicked.book && part.chapter === versePicked.chapter ? versePicked.translation : null;
  return { text, label: found.label, translation: picked || bibleTranslation() };
}

// Is a reference being typed, so a number goes on it instead of picking a search result? A book's name and
// then a space ("John ", "1 Jn 4:"). Not a book's name alone: plenty of words searched for are one too ("he",
// "is", "song", "mark"), and their number picks a result. Not "s:" (see bibleRefIn).
function typingReference() {
  const text = document.querySelector('#searchbox input').value;
  if (typeof Bible === 'undefined' || !Bible.startsWithBook(text)) return false;
  return /\s$|\d/.test(text.replace(/^\s*\d\s*/, '')); // (not the 1 of "1 John")
}

// Show a passage: put it in after the song on screen (or in place of a passage on screen) and go to it
async function showPassage(refText, translation = bibleTranslation()) {
  let passage;
  try {
    passage = await Bible.passage(refText, translation);
  } catch (err) {
    // offline, the same plain words as the song page, not "Failed to fetch" (UX audit #23)
    showBibleProblem(navigator.onLine ? (err.message || String(err)) : "These verses aren't saved on this device yet. Connect to the internet to load them.");
    return;
  }
  if (!passage.verses.length) {
    showBibleProblem("Those verses aren't in this translation.");
    return;
  }
  if (!inPresentation()) { // picked on the "Presenting" slide: the presentation starts here (and is measured as one)
    hideHelp();
    document.body.classList.add('presentation');
  }
  const item = passageItem('bible-' + (++passageCount), passage);
  const songs = window.songbook.songs;
  const onTitleSlide = !!document.getElementById('pres_title') || !current_song;
  let at = onTitleSlide ? 0 : window.songbook.song_index + 1;
  const typedOnScreen = !onTitleSlide && current_song && current_song.passage && !current_song.reading;
  if (typedOnScreen) at = window.songbook.song_index; // a typed passage replaces a typed passage (not a book's reading)
  if (typedOnScreen) songs.splice(at, 1);
  songs.splice(at, 0, item);
  window.songbook.song_index = at;
  current_song = item;
  current_song.chunk_index = 0;
  showChunk('passage');
}

// A passage shown like a song: the reference as its title, the translation's credit as its copyright, its
// slides packed for this screen. Its title is what the search box finds.
function passageItem(id, passage, reading = false) {
  const item = {
    id,
    passage,
    reading, // one of the book's readings, not typed during the presentation
    doc: { title: escapeText(passage.label), authors: [''], scripture_ref: [''], key: '', search: 't:' + passage.label,
      copyright: escapeText(passage.translation.credit), content: [] },
  };
  packPassage(item);
  return item;
}

// The book's readings come from the main page as verses (it has the Bible files): they become passages here
function presentableItems(songs) {
  return presentableSongs(songs.map(song => (song.reading ? passageItem(song.id, song.passage, true) : song)));
}

function showBibleProblem(message) {
  beginSearch();
  const results = document.getElementById('searchresults');
  results.innerHTML = '<div class="match">' + escapeText(message) + '</div>';
}

// One verse on a slide: its number small, its text (poetry keeps its lines)
function verseLine(v, showChapter) {
  return '<line><vn>' + (showChapter ? v.chapter + ':' : '') + v.verse + '</vn> ' + escapeText(v.text) + '</line>';
}

// The passage's slides: as many whole verses on each as fit at a readable size on this screen
function packPassage(item) {
  const verses = item.passage.verses;
  const multiChapter = new Set(verses.map(v => v.book + v.chapter)).size > 1;
  const lines = verses.map((v, i) => verseLine(v, multiChapter && (i === 0 || v.chapter !== verses[i - 1].chapter)));
  const smallest = window.innerHeight * BIBLE_SMALLEST;
  const content = [];
  let i = 0;
  while (i < lines.length) {
    let n = 1;
    while (i + n < lines.length && fittedSize(item, lines.slice(i, i + n + 1), i === 0, i + n + 1 === lines.length) >= smallest) n++;
    content.push([{ type: 'bible' }, lines.slice(i, i + n)]);
    i += n;
  }
  item.doc.content = content;
  item.packedFor = window.innerWidth + 'x' + window.innerHeight;
}

// A slide's words reach past its edges. Measured against the slide's own box, not window.innerWidth/Height:
// on a phone the screen can be a fraction of a pixel (Chrome on Android, 889.7 tall), and the window's size
// rounds down (889) while the slide's rounds up (890), so every size looked too big and the words came out
// at the smallest size. The slide's box rounds the same way as what's in it.
// A line read right to left (#90) that's too long reaches past the slide's LEFT edge, which the slide's own
// scrollWidth never counts (it grows only to the right): each such line is checked on its own.
function overflows(slide) {
  return slide.scrollWidth > slide.clientWidth || slide.scrollHeight > slide.clientHeight
    || [...slide.querySelectorAll('[dir="rtl"]')].some(el => el.scrollWidth > el.clientWidth);
}

// How big a slide's verse text would be (px), fitted to the screen the way scaleText fits a slide
function fittedSize(item, lines, first, last) {
  let slide = document.getElementById('measure_slide');
  if (!slide) {
    slide = document.createElement('div');
    slide.id = 'measure_slide';
    slide.className = 'slide';
    slide.style.visibility = 'hidden';
    slide.style.zIndex = '-1';
    slide.innerHTML = '<div class="content"></div>';
    document.getElementById('slides').appendChild(slide);
  }
  const content = slide.querySelector('.content');
  content.innerHTML = (first ? '<stitle>' + item.doc.title + '</stitle>' : '')
    + '<chunk type="bible">' + lines.join('') + '</chunk>'
    + (last ? '<copyright>' + item.doc.copyright + '</copyright>' : '');
  const fits = () => !overflows(slide);
  let small = 50, big = 1500, percent = (big + small) / 2;
  while (big - small > 10) {
    content.style.fontSize = percent + '%';
    if (fits()) small = percent; else big = percent;
    percent = (big + small) / 2;
  }
  content.style.fontSize = (percent - 10) + '%';
  return parseFloat(getComputedStyle(content.querySelector('line')).fontSize) || 0;
}

// The screen changed size (full screen, another window, a phone turned): the passages are packed again for
// it, staying on the verse that was first on screen, and the slide on screen is fitted again. Once, a moment
// after the size settles (a turn sends several resizes, and orientationchange too), and only when the slide's
// box really changed since it was last fitted: a slide just drawn for the new size isn't fitted twice.
function refitForSize() {
  clearTimeout(window.repackTimer);
  window.repackTimer = setTimeout(() => {
    const size = window.innerWidth + 'x' + window.innerHeight;
    let shown = false;
    (window.songbook && window.songbook.songs || []).filter(song => song.passage && song.packedFor !== size).forEach(item => {
      const firstLine = item === current_song ? item.doc.content[item.chunk_index][1][0] : null;
      packPassage(item);
      if (firstLine) {
        const verseNumber = firstLine.replace(/<vn>(?:\d+:)?(\d+)<\/vn>.*/, '$1');
        item.chunk_index = Math.max(0, item.doc.content.findIndex(chunk => chunk[1].some(line => line.replace(/<vn>(?:\d+:)?(\d+)<\/vn>.*/, '$1') === verseNumber)));
        if (inPresentation() && !isSearching()) { showChunk('passage'); shown = true; }
      }
    });
    if (!shown && inPresentation() && slideBoxSize() !== fittedFor) scaleText();
  }, 250);
}
window.addEventListener('resize', refitForSize);
window.addEventListener('orientationchange', refitForSize);
// The size of the box the slide's words are fitted to, and the size they were last fitted for
let fittedFor = '';
function slideBoxSize() {
  const slide = document.getElementById('cur_slide');
  return slide ? slide.clientWidth + 'x' + slide.clientHeight : '';
}

// r: the song on screen's own scripture references, as a passage
function showSongRefs() {
  if (!inPresentation() || !current_song || current_song.passage) return;
  const refs = (current_song.doc.scripture_ref || []).map(ref => String(ref).replace(/&amp;/g, '&')).filter(ref => ref.trim());
  if (!refs.length) return;
  showPassage(refs.join('; '));
}

// ---- What was presented (#158): each song's and passage's time on screen, and which of its slides were
// shown. One counts when it was on screen REPORT_SECONDS in all and REPORT_SHARE of its slides were shown,
// so a wrong song flicked past doesn't count and a song sung only in part does. The presenter can tick or
// untick any of them in the list (l, or the help's button). When the presentation closes, the main window
// gets the list: it offers to show it and logs it.
const REPORT_SECONDS = 45;
const REPORT_SHARE = 0.3;
const presented = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), start: null, items: new Map(), onScreen: null, sent: false,
  used: new Set() }; // which features were used, for analytics: 'whole song', 'grid', 'mirror', 'shared'...
function noteUse(what) { presented.used.add(what); }
// What was used, as a short list for analytics: the features used along the way, plus the pictures in use
// and their motion as the presentation ends
function usedList() {
  const list = [...presented.used];
  // the backgrounds on this screen and the open mirrors
  const shown = new Set([screenBg || '', ...openMirrors().map(win => { try { return mirrorBackground(win); } catch (err) { return ''; } })]);
  const pictures = { back: 'background', still: 'still picture', front: 'front picture' };
  if (shown.has('picture')) Object.keys(pictures).forEach(which => { if (pictureBlobs[which]) list.push(pictures[which]); });
  shown.forEach(choice => { if (ART[choice]) list.push('drawing ' + choice); });
  if ([...shown].some(choice => choice)) list.push('motion ' + ['off', 'gentle', 'lively'][motionLevel]);
  return list;
}

function plainText(html) {
  // a template's contents are inert: no picture loads and no code runs while the text is read (a div would
  // run an <img onerror>, even off the page)
  const el = document.createElement('template');
  el.innerHTML = String(html ?? '');
  return el.content.textContent;
}

// The slide on screen changed (showChunk): the last one's time is added up, and this one's starts
function trackSlide() {
  const now = Date.now();
  stopTracking(now);
  if (!inPresentation() || !current_song || !current_song.doc) return;
  const key = current_song.passage ? 'bible:' + current_song.passage.label : current_song.id;
  let item = presented.items.get(key);
  if (!item) {
    const ccli = String(current_song.doc.cclis ?? '').trim();
    item = {
      id: key,
      kind: current_song.passage ? 'passage' : 'song',
      title: plainText(current_song.doc.title),
      ccli: current_song.passage ? current_song.passage.translation.id : (/^\d+$/.test(ccli) ? ccli : ''),
      ms: 0, shown: new Set(), first: now, pick: null,
    };
    presented.items.set(key, item);
  }
  item.total = current_song.doc.content.length; // (a passage is packed again when the screen changes size)
  item.shown.add(current_song.chunk_index);
  presented.start = presented.start || now;
  presented.onScreen = { item, since: now };
  renderReport();
}
function stopTracking(now = Date.now()) {
  if (!presented.onScreen) return;
  presented.onScreen.item.ms += now - presented.onScreen.since;
  presented.onScreen = null;
}

// The list so far, in the order they were first shown: { id, book, start, end, items: [{ id, kind, title,
// ccli, seconds, shown, total, auto, counted }] }. auto: it passed the rule; counted: what the presenter left
// ticked (the rule unless they changed it).
function presentationReport() {
  const now = Date.now();
  const live = presented.onScreen;
  const items = [...presented.items.values()].sort((a, b) => a.first - b.first).map(item => {
    const seconds = Math.round((item.ms + (live && live.item === item ? now - live.since : 0)) / 1000);
    const shown = Math.min(item.shown.size, item.total);
    const auto = seconds >= REPORT_SECONDS && shown / item.total >= REPORT_SHARE;
    return { id: item.id, kind: item.kind, title: item.title, ccli: item.ccli, seconds, shown, total: item.total,
      auto, counted: item.pick ?? auto };
  });
  return { id: presented.id, book: window.songbook ? plainText(window.songbook.title) : '', start: presented.start, end: now, items, used: usedList() };
}

function clockTime(seconds) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
function timeOfDay(ms) {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

// The list as text to paste, counted ones only: "Come, Thou Fount (CCLI 1234)", "Psalm 95:1–7 (BSB)"
function reportText(report) {
  const head = report.book + ', ' + new Date(report.start).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
    + ', ' + timeOfDay(report.start) + ' to ' + timeOfDay(report.end);
  return [head].concat(report.items.filter(it => it.counted)
    .map(it => it.title + (it.ccli ? (it.kind === 'song' ? ' (CCLI ' + it.ccli + ')' : ' (' + it.ccli + ')') : ''))).join('\n');
}

// The list over the slides (l): counted ones, then the ones shown only briefly, each with a box to tick
function toggleReport() {
  if (document.getElementById('report')) return hideReport();
  hideHelp();
  const box = document.createElement('div');
  box.id = 'report';
  box.innerHTML = '<div></div>';
  box.addEventListener('change', e => {
    const item = presented.items.get(e.target.dataset.id);
    if (item) item.pick = e.target.checked;
  });
  box.addEventListener('click', e => {
    if (e.target.closest('[data-close]') || e.target === box) hideReport();
    if (e.target.closest('[data-copy]')) copyReport(e.target.closest('[data-copy]'));
  });
  document.body.prepend(box);
  renderReport();
}
function hideReport() {
  const box = document.getElementById('report');
  if (box) box.remove();
}
function renderReport() {
  const box = document.getElementById('report');
  if (!box) return;
  const report = presentationReport();
  const row = it => '<tr><td><input type="checkbox" data-id="' + escapeText(it.id) + '"' + (it.counted ? ' checked' : '') + '></td>'
    + '<td>' + (it.kind === 'passage' ? presIcon('book') + ' ' : '') + escapeText(it.title) + '</td><td>' + escapeText(it.ccli) + '</td>'
    + '<td>' + clockTime(it.seconds) + '</td><td>' + it.shown + ' of ' + it.total + '</td></tr>';
  const table = items => '<table class="report-list"><tr class="report-head"><td></td><td>Song or scripture</td><td>CCLI #</td><td>On screen</td><td>Slides</td></tr>'
    + items.map(row).join('') + '</table>';
  const counted = report.items.filter(it => it.auto), brief = report.items.filter(it => !it.auto);
  box.firstChild.innerHTML = '<h4>Presentation Stats</h4>'
    + '<p class="report-note">' + escapeText(report.book) + (report.start ? ', ' + timeOfDay(report.start) + ' to ' + timeOfDay(report.end) : '')
    + '. One counts when it was on screen ' + REPORT_SECONDS + ' seconds and ' + Math.round(REPORT_SHARE * 100) + '% of its slides were shown.</p>'
    + (report.items.length ? '' : '<p>Nothing has been shown yet.</p>')
    + (counted.length ? table(counted) : '')
    + (brief.length ? '<p class="report-note">Shown briefly, not counted:</p>' + table(brief) : '')
    + '<p class="report-buttons"><button type="button" class="btn" data-close>Close</button><button type="button" class="btn" data-copy>Copy list</button></p>';
}
async function copyReport(button) {
  const text = reportText(presentationReport());
  try {
    await navigator.clipboard.writeText(text);
  } catch (err) { // the presentation window may not be allowed the clipboard: the old way
    const area = document.createElement('textarea');
    area.value = text;
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  button.textContent = 'Copied';
  setTimeout(() => { button.textContent = 'Copy list'; }, 1500);
}

// The presentation is closing: the main window gets the list, once
function endReport() {
  if (presented.sent || !presented.items.size) return;
  presented.sent = true;
  stopTracking();
  try {
    const host = window.opener || (window.parent !== window ? window.parent : null);
    if (host && typeof host.presentationEnded === 'function') host.presentationEnded(JSON.stringify(presentationReport()));
  } catch (err) {
    console.error('Presentation report:', err);
  }
}
window.addEventListener('pagehide', endReport);

// ---- Mirrored windows and "Download" (#53). Both are made from this page as it started
// (presentationSource), so they work the same in the app and from a saved file, with no site needed.

// A problem with something in Help & Settings, said in red in its own row, under the button or file box that
// failed (one style for errors, UX audit #24: never the browser's alert box). It goes after 10 seconds.
function panelProblem(row, message) {
  if (!row) return;
  let note = row.querySelector('.panel-problem');
  if (!note) {
    note = document.createElement('span');
    note.className = 'help-note panel-problem';
    note.setAttribute('role', 'alert');
    row.appendChild(note);
  }
  note.textContent = message;
  clearTimeout(note.timer);
  note.timer = setTimeout(() => note.remove(), 10000);
}

// A mirrored window: this page in mirror mode, showing whatever slide is on screen here
function openWindow() {
  const win = window.open('', '_blank', 'popup,width=640,height=360');
  if (!win) {
    panelProblem(document.querySelector('#help [onclick="openWindow()"]')?.closest('.screen-row'),
      'Your browser blocked the mirror window. Allow pop-ups for this site (in the address bar), then try again.');
    return;
  }
  const page = new DOMParser().parseFromString(window.presentationSource, 'text/html');
  page.getElementById('data').setAttribute('data', 'mirror');
  win.document.write('<!DOCTYPE html>\n' + page.documentElement.outerHTML);
  win.document.close();
  secondary_windows.push(win);
  noteUse('mirror');
  setTimeout(() => { updateMirror(win); renderMirrors(); }, 300);
}
// The slide on screen here, in a mirrored window
function updateMirror(win) {
  try {
    if (!inPresentation()) return;
    const winDoc = win.document;
    // the part, or the whole song if that window shows whole songs (its own choice, #51)
    const whole = winDoc.body.classList.contains('wholesong');
    winDoc.querySelector('#slides').innerHTML = '<div id="cur_slide" class="slide"><div class="content">'
      + (whole ? wholeSongHtml() : part_slide_html) + '</div></div>';
    winDoc.querySelector('#statusbar').innerHTML = document.getElementById('progress').outerHTML;
    // the main window's style and blank screen (#169), dark or light too
    if (win.styleShown !== styleNow) { win.styleShown = styleNow; win.showStyle(styleNow); }
    win.setBlank(blankNow);
    win.scaleText();
    const card = winDoc.getElementById('joinCard');
    if (card) card.remove();
    if (sharing && joinShown) winDoc.body.insertAdjacentHTML('beforeend', joinCardHtml());
    // where the presentation is, for the mirror's background light and zoom; and its pictures, the first time
    win.mirrorProgress = songPlace();
    if (!win.picturesShown) { win.picturesShown = true; win.mirrorMotion = motionLevel; pictureMirror(win); }
    if (win.startBackdrop) win.startBackdrop();
  } catch(err) {}
}
// This page as a mirror (#51): it shows the slide the window that opened it sends. Its own keys change only
// how this window looks, as in yCanta 1 (chords for the band here, none for the room there). They never move
// the main window. Its style, dark or light, and its blank come from the main window (#169).
function isMirror() { return document.getElementById('data').getAttribute('data') === 'mirror'; }
const mirror_key_map = {
  'C': toggleChords,
  'w': toggleWholeSong,
  'h': toggleHelp,
  '?': toggleHelp,
  'Escape': hideHelp,
};
function startMirror() {
  document.body.classList.add('presentation', 'nomarker'); // a mirror is often the room's screen: no arrow unless asked for
  window.document.title = 'yCanta2: Mirror';
  document.addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('#help') && (e.key == ' ' || e.key == 'Enter')) return;
    if (e.key in mirror_key_map) mirror_key_map[e.key]();
  });
  // moved to the projector or made full screen: the slide is fitted again (refitForSize, as on every screen)
  window.addEventListener('pagehide', () => { try { window.opener.setTimeout(window.opener.renderMirrors, 200); } catch (err) { /* the main window is gone */ } });
}

// ---- Sharing with other devices (#51). The app's live.js talks to the server; this page says what to send
// (the driver) or shows what it hears (a follower, in live.html).

// A part's name for people following along: "Verse 2", "Chorus"
function partName(song, index) {
  if (song.passage) return 'part ' + (index + 1);
  const type = song.doc.content[index][0].type;
  if (type !== 'verse') return type.replace(/(^|[ -])[a-z]/g, letter => letter.toUpperCase());
  return 'Verse ' + song.doc.content.slice(0, index + 1).filter(chunk => chunk[0].type === 'verse').length;
}

// -- Who drives the screens: the person sharing (the presentation in the app), unless they handed them to a
// signed-in leader following along. Whoever doesn't drive follows; their own moves are their own until they
// go back to live. The driver's Linked switch: off, they look ahead without moving the other screens.
let sharing = false, sharedSignature = '', shareProblem = '', linked = true, leadersHere = [], ownerFollow = null;
// Suggested songs: the person sharing turns them on (off to start); followers see it in the set (liveSuggest)
let suggestionsOn = false, liveSuggest = false, suggestionsHere = [], sugNotes = {};
// The join card (QR code and code) on the screens: the sharer shows it; followers get it with the set
let joinShown = false, liveJoin = false;
let liveNow = null, following = true, liveMoving = false, wasDriving = false;
// After this page hands the screens over, takes them back or gives them back, updates written before that may
// still arrive; they're ignored until one names the new driver (or a few seconds pass, if the write failed)
let expectDriver = null;
function expectDriverTab(tab) {
  const expecting = { tab, until: Date.now() + 5000 };
  expectDriver = expecting;
}
function liveHost() {
  try { return window.parent !== window && window.parent.Live && window.parent.remoteDb ? window.parent : null; }
  catch (err) { return null; }
}
// live.js, in the app or in live.html
function liveApi() {
  try { return window.parent !== window && window.parent.Live ? window.parent.Live : null; }
  catch (err) { return null; }
}
function canShare() { return !isMirror() && !isFollower() && !!liveHost(); }
function myName() { const live = liveApi(); return live ? live.me : null; }
function myTab() { const live = liveApi(); return live ? live.tab : null; }
// The screens follow one page: this one, or another (a leader's tablet, even one signed in as the same person)
function amDriving() {
  if (isFollower()) return !!(liveNow && liveNow.driverTab && liveNow.driverTab === myTab());
  if (!sharing) return true;
  return !liveNow || !liveNow.driverTab || liveNow.driverTab === myTab();
}
// The leader the person sharing handed the screens to, if any
function handedTo() { return !isFollower() && sharing && !amDriving() ? liveNow.driver : null; }
function liveFields() {
  // the second language the screens show (#90): the presenter's, or the one a leader driving was handed
  const lang = isFollower() ? (liveNow && typeof liveNow.secondLang === 'string' ? liveNow.secondLang : '') : secondLang;
  const version = lang ? (isFollower() ? versionIn(current_song, lang, liveNow && liveNow.second) : screenSecond(current_song)) : null;
  return {
    index: window.songbook.song_index, id: current_song.id, part: current_song.chunk_index, cycle: Number(current_song.cycle) || 0,
    title: plainText(current_song.doc.title), partName: partName(current_song, current_song.chunk_index),
    secondLang: lang, second: version ? version.id : '',
  };
}
// What followers get: the songs as shown here. A passage goes as its verses, so each screen fits them its own way.
function liveSet() {
  return {
    title: window.songbook.title,
    bible: window.songbook.bible || null,
    suggest: suggestionsOn,
    join: joinShown,
    art: sharedArt(), // the built-in drawing on the main screen, if any (#133)
    style: sharedStyle(), // the style picked here, before this device's own changes (#169)
    fonts: sharedFonts(), // and the church's font it uses, if any (live.js sends it in a record of its own)
    langNames: window.songbook.langNames || {}, // (#90)
    songs: window.songbook.songs.map(song => {
      if (song.passage) return { id: song.id, passage: song.passage, reading: true };
      const slideDoc = doc => ({ title: doc.title, authors: doc.authors, scripture_ref: doc.scripture_ref, key: doc.key,
        copyright: doc.copyright, content: doc.content });
      const item = { id: song.id, doc: slideDoc(song.doc) };
      // its languages and its versions in others (#90): new fields, so a follower on an older app shows the song as before
      if (songVersions(song).length) {
        item.langs = song.langs || [];
        item.versions = song.versions.map(version => ({ id: version.id, lang: version.lang, doc: slideDoc(version.doc) }));
      }
      return item;
    }),
  };
}
function setSignature() {
  return window.songbook.title + '|' + suggestionsOn + '|' + joinShown + '|' + sharedArt() + '|' + JSON.stringify(sharedStyle()) + '|' + Object.keys(sharedFonts()) + '|' + window.songbook.songs.map(song => song.id + ':' + (song.value ? song.value.rev : '')
    + songVersions(song).map(version => ';' + version.id + ':' + version.rev).join('')).join(',');
}
// While sharing starts: how much of the set has gone up to the server (a big book takes a while)
let shareStarting = null;
async function startShare() {
  const host = liveHost();
  if (!host || sharing || shareStarting) return; // a second click waits for the first
  shareProblem = '';
  shareStarting = { done: 0, total: 0 };
  renderShare();
  host.Live.onProblem = err => { shareProblem = "Other devices may be behind: " + err.message; renderShare(); };
  try {
    host.Live.setServer(host.remoteDb.name);
    const code = await host.Live.start(liveSet(), (done, total) => { shareStarting = { done, total }; renderShare(); });
    shareStarting = null;
    sharing = true;
    noteUse('shared');
    liveNow = null;
    linked = true;
    wasDriving = true;
    following = true;
    sharedSignature = setSignature();
    publishLive();
    setupLiveBar();
    // hear the leaders following along, and the screens' moves while a leader drives
    ownerFollow = await host.Live.follow(code, {
      onNow: followNow,
      onLeaders: list => { leadersHere = list.filter(leader => leader.tab && leader.tab !== myTab()); renderShare(); },
      onSuggestions: followSuggestions,
    });
  } catch (err) {
    shareProblem = "Couldn't start sharing: " + err.message;
  }
  shareStarting = null;
  renderShare();
}
function stopShare() {
  if (!sharing) return;
  sharing = false;
  liveNow = null;
  if (ownerFollow) ownerFollow.stop();
  ownerFollow = null;
  const host = liveHost();
  if (host) host.Live.stop();
  suggestionsHere = [];
  sugAdded = []; // the "Added" notes go with the share
  joinShown = false;
  renderJoin();
  renderShare();
  renderLiveBar();
  renderSuggestions();
}
window.addEventListener('pagehide', stopShare);
// Called after every slide change: if this screen drives, the other screens get the slide, and the songs
// again if they changed (#147)
function publishLive() {
  const live = liveApi();
  if (!live || !(sharing || isFollower())) return;
  if (sharing) { // the songs are the sharer's to send, driving or not
    const signature = setSignature();
    if (signature !== sharedSignature) {
      sharedSignature = signature;
      live.updateSet(liveSet());
    }
  }
  if (!amDriving() || !linked || !current_song || document.getElementById('pres_title')) return; // not driving or linked, or on "Presenting"
  live.publish(liveFields());
}
function setLinked(on) {
  linked = on;
  const box = document.getElementById('chngLinked');
  if (box) box.checked = on;
  if (on) publishLive(); // the other screens catch up to this one
  renderLiveBar();
}
// The person sharing hands the screens to a leader following along, and takes them back
function handOver(name, tab) {
  const live = liveApi();
  if (!live || !sharing || !tab || !current_song || document.getElementById('pres_title')) return;
  live.handOver(name, tab, liveFields());
  expectDriverTab(tab);
  liveNow = { ...(liveNow || {}), ...liveFields(), driver: name, driverTab: tab };
  wasDriving = false;
  following = true;
  renderShare();
  renderLiveBar();
}
function takeBack() {
  const live = liveApi();
  if (!live || !sharing || !current_song) return;
  live.takeBack(liveFields());
  expectDriverTab(myTab());
  liveNow = { ...(liveNow || {}), ...liveFields(), driver: myName(), driverTab: myTab() };
  wasDriving = true;
  following = true;
  setLinked(true);
  renderShare();
}
// A leader gives the screens back
function giveBack() {
  const live = liveApi();
  if (!live || !isFollower() || !amDriving()) return;
  live.giveBack(liveFields());
  expectDriverTab(liveNow.ownerTab);
  liveNow = { ...liveNow, ...liveFields(), driver: liveNow.owner, driverTab: liveNow.ownerTab };
  wasDriving = false;
  following = true;
  renderLiveBar();
}
// The follow-along page, with the server in it (the page may be on another site than the server, like GitHub Pages)
function shareLink(code) {
  const link = new URL('live.html', window.parent.location.href);
  const server = liveHost().Live.server;
  if (server !== new URL('couch/', link.origin + '/').href) link.search = '?server=' + encodeURIComponent(server);
  link.hash = code;
  return link.href;
}
// The follow-along link (with the code in it) on the clipboard, to paste in a group chat. The button says
// "Copied" for a moment. Where the clipboard is refused, the old way: copy from a hidden text box.
async function copyShareLink(button) {
  const link = button.dataset.link, label = button.querySelector('span');
  let copied = false;
  try { await navigator.clipboard.writeText(link); copied = true; } catch (err) {
    const box = document.createElement('textarea');
    box.value = link;
    box.setAttribute('readonly', '');
    box.style.cssText = 'position:fixed;opacity:0';
    document.body.append(box);
    box.select();
    try { copied = document.execCommand('copy'); } catch (err2) { /* no clipboard at all */ }
    box.remove();
  }
  label.textContent = copied ? 'Copied' : "Couldn't copy";
  clearTimeout(button._reset);
  button._reset = setTimeout(() => { label.textContent = 'Copy link'; }, 2000);
}
function renderShare() {
  const box = document.getElementById('share');
  if (!box) return;
  const host = liveHost();
  if (sharing && host && host.Live.code) {
    const link = shareLink(host.Live.code);
    const handed = handedTo();
    box.innerHTML = '<div class="share-unit"><div class="share-qr" title="Scan to follow along">' + qrSvg(link) + '</div>'
      + '<div class="share-info"><div class="share-code" title="The code to type on the other device">' + escapeText(host.Live.code) + '</div>'
      + '<span class="help-note">Scan it, or open <a target="_blank" rel="noopener" href="' + escapeText(link) + '">' + escapeText(link.replace(/[?#].*/, '').replace(/^https?:\/\//, '')) + '</a> and type the code. Each device picks its own look.</span>'
      + '<div class="share-buttons"><button type="button" class="btn" data-link="' + escapeText(link) + '" onclick="copyShareLink(this)" title="To paste in a group chat or a message">'
      + presIcon('copy') + ' <span>Copy link</span></button>'
      + '<button type="button" class="btn btn-stop" onclick="stopShare()">Stop sharing</button></div></div></div>'
      + '<div class="switches stacked">'
      + switchHtml('chngJoin', 'Show the QR code on the screens (j)', joinShown, 'setJoin(this.checked)', 'A card with the QR code and the code, on this screen, the mirrors and the screens following')
      + switchHtml('chngLinked', 'Linked: the other screens follow this one', linked, 'setLinked(this.checked)', 'Off: look ahead here without moving the other screens', !!handed)
      + switchHtml('chngSuggest', 'Let people following suggest songs', suggestionsOn, 'setSuggestions(this.checked)', 'Anyone following can send a song; you and signed-in leaders add it next, at the end, or not now')
      + '</div>';
    if (handed) {
      box.innerHTML += '<p class="share-line">' + escapeText(handed) + (handed === myName() ? ' (another device)' : '') + ' is leading the screens; this one follows. '
        + '<button type="button" class="btn" onclick="takeBack()">Take back</button></p>';
    } else if (leadersHere.length) {
      box.innerHTML += '<p class="share-line">Leaders following: ' + leadersHere.map(leader => '<span class="leader">'
        + escapeText(leader.name) + (leader.name === myName() ? ' (another device)' : '')
        + ' <button type="button" class="btn" data-name="' + escapeText(leader.name) + '" data-tab="' + escapeText(leader.tab)
        + '" onclick="handOver(this.dataset.name, this.dataset.tab)">Let them lead</button></span>').join(' ') + '</p>';
    }
  } else if (shareStarting) {
    // the songs going up: a bar like the export's, so it's clear something is happening
    const { done, total } = shareStarting;
    const percent = total ? Math.round(done / total * 100) : 0;
    box.innerHTML = '<div class="screen-row"><button type="button" class="btn" disabled>Sharing…</button>'
      + '<div class="share-progress" role="progressbar" aria-label="Sending the songs" aria-valuenow="' + percent + '" aria-valuemin="0" aria-valuemax="100">'
      + '<div style="width:' + percent + '%"></div><span>' + (total ? 'Sending the songs… ' + percent + '%' : 'Starting…') + '</span></div></div>';
  } else {
    box.innerHTML = '<div class="screen-row"><button type="button" class="btn" onclick="startShare()">Share with other devices</button>'
      + '<span class="help-note">A TV, tablets or phones follow along with a code. A leader signed in can be handed the screens.</span></div>';
  }
  if (shareProblem) box.insertAdjacentHTML('beforeend', '<p class="share-problem">' + escapeText(shareProblem) + '</p>');
}

// -- Following: a follower in live.html, which hands it the set and each change; or the person sharing while a
// leader drives
function isFollower() {
  const data = document.getElementById('data');
  return !!data && data.getAttribute('data-follow') === '1';
}
// The songs come from the server, where anyone signed in could have written them, so nothing in them is
// page code: text stays text, and a line keeps only its chords
function liveText(html) { return escapeText(plainText(String(html ?? ''))); }
function liveLine(html) {
  const holder = document.createElement('template');
  holder.innerHTML = String(html ?? '');
  return Array.from(holder.content.childNodes, node => node.nodeName === 'C' ? '<c>' + escapeText(node.textContent) + '</c>' : escapeText(node.textContent)).join('');
}
function liveSongs(songs) {
  return (Array.isArray(songs) ? songs : []).map(song => {
    if (song.passage) return { id: String(song.id), passage: song.passage, reading: true };
    const list = value => (Array.isArray(value) ? value : []).map(liveText);
    const cleanDoc = (doc = {}) => ({
      title: liveText(doc.title), authors: list(doc.authors), scripture_ref: list(doc.scripture_ref), key: liveText(doc.key),
      copyright: liveText(doc.copyright),
      content: (Array.isArray(doc.content) ? doc.content : []).map(chunk => [
        { type: String((chunk[0] || {}).type || 'verse').replace(/[^a-z -]/gi, '') },
        (Array.isArray(chunk[1]) ? chunk[1] : []).map(liveLine),
      ]),
    });
    const item = { id: String(song.id), doc: cleanDoc(song.doc || {}) };
    item.doc.search = liveSearchText(item.doc); // so search finds it on this phone too (#103)
    // its versions in other languages (#90): a language is a short code, nothing else
    const code = value => (typeof value === 'string' && /^[a-z]{2,3}$/.test(value) ? value : null);
    if (Array.isArray(song.versions)) {
      item.langs = (Array.isArray(song.langs) ? song.langs : []).map(code).filter(Boolean);
      item.versions = song.versions.filter(version => version && code(version.lang) && version.doc)
        .map(version => ({ id: String(version.id), lang: version.lang, doc: cleanDoc(version.doc) }));
    }
    return item;
  });
}
// What search looks at in a song from the server (#103): the server doesn't send the app's search text, so it's
// built here the same way (lib.js songSearchText): title, authors, scripture, key, then each line of words.
// No chords, markup or punctuation, so it's safe to show in the results and "lords" finds "Lord's".
function liveSearchText(doc) {
  const words = html => String(html ?? '').replace(/<c>.*?<\/c>/gi, '').replace(/<[^>]*>/g, ' ')
    .replace(/&(amp|lt|gt|quot|apos|#39);/g, '').replace(/&[#\w]+;/g, ' ')
    .replace(/[^\p{L}\p{M}\p{N}\s:-]/gu, '').replace(/\s+/g, ' ').trim();
  const lines = new Set();
  doc.content.forEach(([, chunkLines]) => chunkLines.forEach(line => { const text = words(line); if (text) lines.add(text); }));
  const fields = ['t:' + words(doc.title), 'a:' + doc.authors.map(words).join(' a:'),
    's:' + doc.scripture_ref.map(words).join(' s:'), 'k:' + words(doc.key)];
  return fields.map(field => field + '\0').join('') + [...lines].map(line => line + '\n').join('') + '\0';
}
// The languages' names from the server: text, by code (#90)
function liveLangNames(names) {
  const clean = {};
  if (names && typeof names === 'object') Object.keys(names).forEach(code => { if (/^[a-z]{2,3}$/.test(code)) clean[code] = plainText(names[code]); });
  return clean;
}
function followSet(set) {
  liveSuggest = !!set.suggest;
  liveJoin = !!set.join;
  leaderArt = typeof set.art === 'string' ? set.art : ''; // the drawing on the main screen of the person sharing (#133)
  applyArt(followBg === 'same' ? leaderArt : followBg); // or this phone's own choice
  // the church's font it uses: kept before the style, so the style finds it
  if (set.fonts && typeof set.fonts === 'object') {
    for (const [id, data] of Object.entries(set.fonts)) {
      if (/^font-[\w-]+$/.test(id) && typeof data === 'string' && !churchFontData[id]) {
        try { churchFontData[id] = Uint8Array.from(atob(data), ch => ch.charCodeAt(0)).buffer; } catch (err) { /* not a file */ }
      }
    }
  }
  followSharedStyle(set.style); // the style of the person sharing (#169), with this phone's own changes
  ensureFont(styleNow.values.wordFont);
  renderJoin();
  window.songbook.title = liveText(set.title);
  window.songbook.langNames = liveLangNames(set.langNames); // (#90)
  window.document.title = 'yCanta2: ' + plainText(set.title);
  const titleSlide = document.getElementById('pres_title');
  if (titleSlide) titleSlide.textContent = plainText(set.title);
  const here = current_song && current_song.id, herePart = current_song ? current_song.chunk_index || 0 : 0;
  window.songbook.songs = presentableItems(liveSongs(set.songs));
  renderLangRows(); // the languages in the set (#90)
  if (following && liveNow && !amDriving()) return goLive();
  // wandering or driving: stay on the same song and part if it's still there. The list is new objects, so the
  // part is carried over (it used to go back to the first part while the screen still showed the old one, #168).
  const found = window.songbook.songs.findIndex(song => song.id === here);
  const index = Math.max(0, found);
  window.songbook.song_index = index;
  current_song = window.songbook.songs[index];
  if (current_song) current_song.chunk_index = Math.min(found === -1 ? 0 : herePart, current_song.doc.content.length - 1);
  renderLiveBar();
}
function followNow(now) {
  if (expectDriver) {
    if (now && now.driverTab !== expectDriver.tab && Date.now() < expectDriver.until) return; // an older update
    expectDriver = null;
  }
  const songChanged = liveNow && now && liveNow.id !== now.id;
  liveNow = now;
  if (amDriving()) {
    if (!wasDriving) { // just handed the screens: start from what they show
      wasDriving = true;
      const live = liveApi();
      if (isFollower() && live) live.drive(String(now._id).slice(4), now);
      linked = true;
      goLive();
    }
    renderLiveBar();
    renderShare();
    return;
  }
  if (wasDriving) { // the screens were taken back, or given back
    wasDriving = false;
    following = true;
    const live = liveApi();
    if (isFollower() && live) live.stopDriving();
  }
  if (following) goLive();
  else renderLiveBar(songChanged);
  renderShare();
}
// Back to whatever the driver has on screen
function goLive() {
  following = true;
  const songs = window.songbook && window.songbook.songs;
  if (liveNow && songs && songs.length) {
    const index = songs[liveNow.index] && songs[liveNow.index].id === liveNow.id ? liveNow.index : songs.findIndex(song => song.id === liveNow.id);
    if (index !== -1) {
      const previous = current_song, song = songs[index], cycle = Number(liveNow.cycle) || 0;
      const sameSong = previous && previous.id === song.id;
      const freshPass = !sameSong || (Number(previous.cycle) || 0) !== cycle;
      window.songbook.song_index = index;
      current_song = song;
      if (freshPass) {
        current_song.sung = new Set();
        current_song.sungOrder = [];
        last_shown_song = current_song;
      } else if (previous !== song) {
        current_song.sung = previous.sung ? new Set(previous.sung) : new Set();
        current_song.sungOrder = previous.sungOrder ? [...previous.sungOrder] : [];
        last_shown_song = current_song;
      }
      current_song.cycle = cycle;
      current_song.chunk_index = Math.max(0, Math.min(Number(liveNow.part) || 0, current_song.doc.content.length - 1));
      liveMoving = true;
      try { showChunk('live'); } finally { liveMoving = false; }
    }
  }
  renderLiveBar();
}
// A screen that follows and moves on its own stops following until it goes back to live
function noteFollowerMove() {
  renderSuggestButton(); // "Suggest this song" follows the song on screen (#167)
  if (liveMoving) return;
  if ((isFollower() || sharing) && !amDriving() && following) {
    following = false;
    renderLiveBar();
  }
}
function setupFollower() {
  document.body.classList.add('follower');
  setupLiveBar();
  setupSearchButton(); // (#103)
}
function setupLiveBar() {
  if (document.getElementById('liveBar')) return renderLiveBar();
  document.body.insertAdjacentHTML('beforeend', '<div id="liveBar"><button type="button" id="livePill"></button>'
    + '<button type="button" id="liveExtra" hidden></button>'
    + '<button type="button" id="liveSuggest" onclick="openSuggest()" hidden>Suggest a song</button>'
    + '<button type="button" id="liveSettings" onclick="toggleHelp()" title="This screen\'s look, and the keys">?</button></div>');
  renderLiveBar();
}
// The small bar at the top: Live, or where the screens are; Linked or not for whoever drives; Give back / Take back.
// The person sharing sees it only when it says something (a projector shouldn't show it), or on a touch screen.
function renderLiveBar(nudge = false) {
  const bar = document.getElementById('liveBar');
  if (!bar) return;
  const pill = document.getElementById('livePill'), extra = document.getElementById('liveExtra');
  const driving = amDriving();
  const touch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  bar.hidden = !isFollower() && (!sharing || (driving && linked && !touch));
  document.body.classList.toggle('has-livebar', !bar.hidden);
  pill.classList.toggle('wandering', driving ? !linked : !following);
  extra.hidden = true;
  renderSuggestButton();
  renderSuggestions();
  if (driving) {
    pill.textContent = linked ? 'Linked: the screens follow you' : 'Not linked  ·  Link';
    pill.title = linked ? 'Tap to look ahead without moving the other screens' : 'Tap to send what you have to the other screens';
    pill.onclick = () => setLinked(!linked);
    if (isFollower()) { extra.hidden = false; extra.textContent = 'Give back'; extra.onclick = giveBack; }
  } else {
    pill.onclick = () => goLive();
    const who = !isFollower() && liveNow && liveNow.driver ? liveNow.driver + (liveNow.driver === myName() ? ' (another device)' : '') + ' leads' : '';
    if (following) {
      pill.textContent = liveNow ? 'Live' + (who ? ': ' + who : '') : 'Waiting for the first song';
      pill.title = 'Following along. Move on your own any time, then tap here to come back.';
    } else {
      pill.textContent = (liveNow ? 'Now: ' + liveNow.title + ', ' + liveNow.partName : 'Not started') + '  ·  Back to live';
      pill.title = 'Go to what the screens show';
    }
    if (!isFollower() && sharing) { extra.hidden = false; extra.textContent = 'Take back'; extra.onclick = takeBack; }
  }
  if (nudge) { // the screens moved to another song while this one was elsewhere
    pill.classList.remove('nudge');
    void pill.offsetWidth;
    pill.classList.add('nudge');
  }
}

// ---- The join card (#51): a QR code and the code, in a corner of the screens, so people in the room can follow
// along on their phones. The sharer turns it on (j, or the share panel); mirrors and followers show it too.
function qrSvg(text) {
  const make = window.qrcode || (window.parent !== window && window.parent.qrcode);
  if (typeof make !== 'function') return '';
  const qr = make(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}
function setJoin(on) {
  if (!sharing) return;
  joinShown = on;
  const box = document.getElementById('chngJoin');
  if (box) box.checked = on;
  renderJoin();
  publishLive(); // followers get it with the set
  secondary_windows.filter(win => !win.closed).forEach(updateMirror);
}
function toggleJoin() { setJoin(!joinShown); }
// What the card says: here, the sharer's link; on a follower, its own page with the code
function joinCardHtml() {
  let link = '', code = '';
  if (sharing) {
    const host = liveHost();
    code = host && host.Live.code;
    if (code) link = shareLink(code);
  } else if (isFollower() && window.liveCode) {
    code = window.liveCode;
    link = window.parent.location.href.replace(/#.*$/, '') + '#' + code;
  }
  if (!link) return '';
  const page = link.replace(/[?#].*$/, '').replace(/^https?:\/\//, '');
  return '<div id="joinCard"><div class="join-qr">' + qrSvg(link) + '</div><div class="join-text">Follow along on your phone'
    + '<span class="join-code">' + escapeText(code) + '</span><span class="join-page">' + escapeText(page) + '</span></div></div>';
}
function renderJoin() {
  const old = document.getElementById('joinCard');
  if (old) old.remove();
  if ((sharing && joinShown) || (isFollower() && liveJoin)) document.body.insertAdjacentHTML('beforeend', joinCardHtml());
}

// ---- Suggested songs (#51). Anyone following sends one (when the person sharing turned them on); the person
// sharing and signed-in leaders see a small card and answer it once: next, at the end, or not now. A yes from any
// of them is added by the sharer's page, which shows first which song it will add (#168). Saying yes never moves
// the screen.

// A song as the card and the form show it: its title and its first line of words (#167, #168)
function songPreview(doc) {
  let line = '';
  for (const chunk of (doc && doc.content) || []) {
    for (const row of (chunk && chunk[1]) || []) {
      line = plainText(String(row).replace(/<c>.*?<\/c>/gi, '')).replace(/\s+/g, ' ').trim();
      if (line) break;
    }
    if (line) break;
  }
  return { title: plainText((doc && doc.title) || '').trim(), line: line.length > 60 ? line.slice(0, 57).trimEnd() + '…' : line };
}
const previewHtml = p => '<span class="sug-title">' + escapeText(p.title) + '</span>' + (p.line ? '<span class="sug-line">' + escapeText(p.line) + '</span>' : '');

// ---- The leader's side (#168). The sharer's page finds what each suggestion would add in the church's songs: the
// song it was suggested from, or the titles matching the name typed. When that isn't one song, the sharer picks
// one, or finds it with Find it. Next puts it right after the song on screen, At the end after the last song.
const sugPick = {};  // the song the sharer picked for a suggestion, by suggestion id
const sugFound = {}; // what the sharer's page found for a suggestion: { songs: [{ id, title, line }] }, or 'looking'
const sugFind = {};  // the Find it box open on a suggestion: { text }
let sugAdded = [];   // songs added from suggestions, until the sharer is done with the note: { id, title, where, at }
let churchSongs = null; // the church's songs for Find it, read once: [{ id, title, line, key, all }]
async function churchSongList() {
  if (churchSongs) return churchSongs;
  const host = liveHost();
  if (!host || !host.db) return [];
  const rows = (await host.db.allDocs({ startkey: 's-', endkey: 's-￿', include_docs: true })).rows
    .filter(row => row.doc && typeof row.doc.title === 'string' && !row.doc.deleted && Array.isArray(row.doc.content));
  churchSongs = rows.map(row => { const p = songPreview(row.doc); return { id: row.id, ...p, key: sugFold(p.title), all: sugFold(p.title + ' ' + p.line) }; });
  return churchSongs;
}
// Upper and lower case, accents and spacing don't matter, as in the app's search (lib.js stripAccents)
function sugFold(text) {
  const host = liveHost();
  const strip = host && typeof host.stripAccents === 'function' ? host.stripAccents : t => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  return strip(text).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}
async function findSuggested(sug) {
  if (sugFound[sug.id] && sugFound[sug.id] !== 'looking') return sugFound[sug.id];
  const list = await churchSongList();
  let songs = sug.song ? list.filter(song => song.id === sug.song) : [];
  if (!songs.length) {
    const want = sugFold(sug.text);
    const exact = want ? list.filter(song => song.key === want) : [];
    songs = exact.length ? exact : want ? list.filter(song => song.key.includes(want)) : [];
  }
  sugFound[sug.id] = { songs: songs.slice(0, 5), more: songs.length > 5 };
  return sugFound[sug.id];
}
// The song a suggestion adds: the sharer's pick, or the only one found
function sugSong(id) {
  const found = sugFound[id];
  const pick = sugPick[id] && churchSongs && churchSongs.find(song => song.id === sugPick[id]);
  if (pick) return pick;
  return found && found !== 'looking' && found.songs.length === 1 ? found.songs[0] : null;
}
function setSuggestions(on) {
  suggestionsOn = on;
  if (on) noteUse('suggestions on');
  publishLive(); // followers get the change with the set
  renderSuggestions();
}
const sugAdding = new Set(); // yeses this page has started adding, so each is added once
function followSuggestions(list) {
  suggestionsHere = Array.isArray(list) ? list : [];
  renderSuggestions();
  // The sharer's page adds each yes, whoever said it
  if (sharing) suggestionsHere.filter(sug => sug.status === 'yes' && !sugAdding.has(sug.id)).forEach(sug => {
    sugAdding.add(sug.id);
    addSuggested(sug.id);
  });
}
// Who sees the card: the person sharing, and leaders signed in on their own device
function seesSuggestions() {
  return sharing ? suggestionsOn : (isFollower() && liveSuggest && !!myName());
}
function renderSuggestions() {
  let card = document.getElementById('sugCard');
  const open = seesSuggestions() ? suggestionsHere.filter(sug => sug.status !== 'no') : [];
  const added = sharing ? sugAdded : [];
  if (!open.length && !added.length) { if (card) card.hidden = true; sugCardRoom(); return; }
  if (!card) {
    document.body.insertAdjacentHTML('beforeend', '<div id="sugCard" role="status"></div>');
    card = document.getElementById('sugCard');
  }
  card.hidden = false;
  // the sharer's page looks each new one up, then draws the card again
  if (sharing) open.forEach(sug => {
    if (!sugFound[sug.id]) { sugFound[sug.id] = 'looking'; findSuggested(sug).then(renderSuggestions, () => { delete sugFound[sug.id]; }); }
  });
  // typing in a Find it box keeps its place while the card is drawn again
  const typing = document.activeElement && document.activeElement.classList.contains('sug-find') ? document.activeElement : null;
  const typingId = typing && typing.dataset.id, caret = typing && typing.selectionStart;
  // and a song choice keeps the keyboard focus, so the arrows can go on through the list
  const radio = document.activeElement && document.activeElement.type === 'radio' && document.activeElement.closest('#sugCard') ? document.activeElement : null;
  const radioKey = radio && '[data-id="' + CSS.escape(radio.dataset.id) + '"][data-song="' + CSS.escape(radio.dataset.song) + '"]';
  // Next is the main button (the song blue, as in the app's dialogs); escapes are quiet. Next and At the end wait,
  // faded, until the sharer's page knows which song: a leader's phone leaves that to the sharer.
  const button = (label, call, id, cls = '', off = false) => '<button type="button" class="btn' + (cls ? ' ' + cls : '') + '"' + (off ? ' disabled' : '')
    + ' data-id="' + escapeText(id) + '" onclick="' + call + '">' + label + '</button>';
  card.innerHTML = added.map((entry, i) => '<div class="sug"><span class="sug-done">' + (entry.where === 'end' ? 'Added at the end' : 'Added next') + ':</span> '
      + escapeText(entry.title) + '<div class="sug-actions">' + button('Go to it', 'goToAdded(' + i + ')', '') + button('OK', 'doneAdded(' + i + ')', '', 'quiet') + '</div></div>').join('')
    + open.map(sug => {
      let html = '<div class="sug"><span class="sug-song">' + escapeText(sug.text) + '</span>' + (sug.name ? ' from ' + escapeText(sug.name) : '');
      const unresolved = sharing && (sug.status === 'new' || sugNotes[sug.id]);
      const waiting = sharing && !sugSong(sug.id); // no song picked yet
      if (unresolved) html += sugChoiceHtml(sug);
      else if (!sharing && sug.song) { // a leader's phone: the song from the set it was suggested from
        const inSet = window.songbook.songs.find(song => song.id === sug.song && song.doc);
        if (inSet) html += '<div class="sug-adds">' + previewHtml(songPreview(inSet.doc)) + '</div>';
      }
      if (sug.status === 'new') {
        html += '<div class="sug-actions">' + button('Next', "answerSuggestion(this.dataset.id, 'yes', 'next')", sug.id, 'primary', waiting)
          + button('At the end', "answerSuggestion(this.dataset.id, 'yes', 'end')", sug.id, '', waiting)
          + button('Not now', "answerSuggestion(this.dataset.id, 'no')", sug.id, 'quiet') + '</div>';
      } else {
        // A yes is added on its own; the card stays only if it couldn't be (no song picked, or an error)
        html += '<div>Yes from ' + escapeText(sug.by) + (sharing && sugNotes[sug.id] ? '' : sug.where === 'end' ? ', adding it at the end' : ', adding it next') + '</div>';
        if (sharing && sugNotes[sug.id]) html += '<div class="sug-actions">' + button('Add it', 'addSuggested(this.dataset.id)', sug.id, 'primary', waiting)
          + button('Done', 'liveApi().dismiss(this.dataset.id)', sug.id, 'quiet') + '</div>';
      }
      if (sugNotes[sug.id]) html += '<div class="sug-note">' + escapeText(sugNotes[sug.id]) + '</div>';
      return html + '</div>';
    }).join('');
  if (typingId) {
    const again = card.querySelector('.sug-find[data-id="' + CSS.escape(typingId) + '"]');
    if (again) { again.focus(); again.setSelectionRange(caret, caret); }
  }
  if (radioKey) {
    const again = card.querySelector('input' + radioKey);
    if (again) again.focus();
  }
  sugCardRoom();
}
// The language note shares the bottom right corner: it sits above the card while both show
function sugCardRoom() {
  const card = document.getElementById('sugCard');
  const shown = !!card && !card.hidden;
  document.body.classList.toggle('has-sugcard', shown);
  if (shown) document.body.style.setProperty('--sugcard-h', card.offsetHeight + 'px');
}
// On the sharer's card: the song it will add, or a choice of the ones found, and Find it
function sugChoiceHtml(sug) {
  const found = sugFound[sug.id];
  const id = escapeText(sug.id);
  if (!found || found === 'looking') return '<div class="sug-adds">Looking in your songs…</div>';
  const chosen = sugSong(sug.id);
  let html = '';
  if (found.songs.length > 1 && !sugFind[sug.id]) {
    html += '<div class="sug-adds">Which one?</div><div class="sug-picks" role="radiogroup" aria-label="Which song">'
      + found.songs.map(song => sugPickHtml(sug.id, song, chosen && chosen.id === song.id)).join('') + '</div>'
      + (found.more ? '<div class="sug-note">More songs match. Not here? Find it.</div>' : '');
  } else if (chosen) {
    html += '<div class="sug-adds">Adds: ' + previewHtml(chosen) + '</div>';
  } else if (!sugFind[sug.id]) {
    html += '<div class="sug-adds">No song by that name in your songs.</div>';
  }
  if (sugFind[sug.id]) {
    html += '<input class="sug-find" data-id="' + id + '" value="' + escapeText(sugFind[sug.id].text) + '" placeholder="Search your songs" aria-label="Search your songs"'
      + ' oninput="sugFindInput(this)" autocomplete="off"><div class="sug-picks sug-results" role="radiogroup" aria-label="Songs found" data-id="' + id + '">' + sugResultsHtml(sug.id) + '</div>'
      + '<div><button type="button" class="btn quiet" data-id="' + id + '" onclick="closeFindIt(this.dataset.id)">Cancel</button></div>';
  } else {
    html += '<div><button type="button" class="btn quiet" data-id="' + id + '" onclick="openFindIt(this.dataset.id)">' + (chosen && found.songs.length <= 1 ? 'Not this one? Find it' : 'Find it') + '</button></div>';
  }
  return html;
}
// One song to choose: a radio button, filled with the song blue when picked, like the Menu's choices
function sugPickHtml(id, song, on) {
  return '<label class="sug-pick"><input type="radio" name="sugpick-' + escapeText(id) + '" data-id="' + escapeText(id) + '" data-song="' + escapeText(song.id) + '"'
    + (on ? ' checked' : '') + ' onchange="pickSuggested(this.dataset.id, this.dataset.song)">' + previewHtml(song) + '</label>';
}
// Find it: the church's songs whose title or first line has the words typed
function sugResultsHtml(id) {
  const box = sugFind[id];
  const want = box ? sugFold(box.text) : '';
  if (!churchSongs || want.length < 2) return '';
  const words = want.split(' ');
  const hits = churchSongs.filter(song => words.every(word => song.all.includes(word)))
    .sort((a, b) => (b.key.startsWith(want) - a.key.startsWith(want)) || a.title.localeCompare(b.title)).slice(0, 6);
  if (!hits.length) return '<div class="sug-note">Nothing matches. The song may need adding in yCanta first.</div>';
  return hits.map(song => sugPickHtml(id, song, false)).join('');
}
async function openFindIt(id) {
  const sug = suggestionsHere.find(item => item.id === id);
  sugFind[id] = { text: sug ? sug.text : '' };
  await churchSongList();
  renderSuggestions();
  const box = document.querySelector('#sugCard .sug-find[data-id="' + CSS.escape(id) + '"]');
  if (box) { box.focus(); box.select(); }
}
function sugFindInput(input) {
  const id = input.dataset.id;
  if (!sugFind[id]) return;
  sugFind[id].text = input.value;
  const results = document.querySelector('#sugCard .sug-results[data-id="' + CSS.escape(id) + '"]');
  if (results) results.innerHTML = sugResultsHtml(id);
}
function closeFindIt(id) {
  delete sugFind[id];
  renderSuggestions();
}
function pickSuggested(id, songId) {
  sugPick[id] = songId;
  delete sugFind[id];
  if (sugNotes[id]) delete sugNotes[id];
  renderSuggestions();
}
async function answerSuggestion(id, status, where) {
  const live = liveApi();
  if (!live) return;
  // the sharer says which song before saying yes, when the name could be more than one
  if (sharing && status === 'yes' && !sugSong(id)) {
    const found = sugFound[id];
    sugNotes[id] = found && found !== 'looking' && found.songs.length > 1 ? 'Pick which song first.' : 'Find the song first.';
    renderSuggestions();
    return;
  }
  delete sugNotes[id];
  try {
    if (!(await live.answer(id, status, where))) sugNotes[id] = 'Someone answered first.';
  } catch (err) {
    sugNotes[id] = "Couldn't answer: " + err.message;
  }
  renderSuggestions();
}
// The sharer's page adds a yes: right after the song on screen, or after the last song. Saying yes never moves
// the screen; the note on the card has Go to it.
async function addSuggested(id) {
  const sug = suggestionsHere.find(item => item.id === id);
  const host = liveHost();
  if (!sug || !host || !host.db) return;
  delete sugNotes[id]; // trying again
  try {
    const found = await findSuggested(sug);
    const chosen = sugSong(id);
    if (!chosen) {
      sugNotes[id] = found.songs.length ? 'Pick which song, then Add it.' : 'Not in your songs. Find it, or add it in yCanta.';
      renderSuggestions();
      return;
    }
    const doc = await host.db.get(chosen.id);
    const item = presentableItems([{ id: doc._id, key: doc._id, value: { rev: doc._rev }, doc: host.displaySong(doc) }])[0];
    if (!item) { sugNotes[id] = 'That song has nothing to show.'; renderSuggestions(); return; }
    const songs = window.songbook.songs;
    const onTitle = !!document.getElementById('pres_title');
    const at = sug.where === 'end' ? songs.length : onTitle ? 0 : window.songbook.song_index + 1;
    songs.splice(at, 0, item);
    if (onTitle) window.songbook.song_index = songs.length - 1; // the first Next still goes to the first song
    noteUse('suggestion added');
    sugAdded.push({ id: item.id, title: plainText(doc.title), where: sug.where, at });
    delete sugPick[id]; delete sugFound[id]; delete sugFind[id];
    publishLive(); // followers get the new list
    if (inPresentation() && !onTitle) { liveMoving = true; try { showChunk('added'); } finally { liveMoving = false; } } // the arrow and the next song
    renderSuggestions();
    await liveApi().dismiss(id);
  } catch (err) {
    sugNotes[id] = "Couldn't add it: " + err.message;
    renderSuggestions();
  }
}
// The note after a song was added: go to it now, or put the note away
function goToAdded(i) {
  const entry = sugAdded[i];
  if (!entry) return;
  const songs = window.songbook.songs;
  const index = songs[entry.at] && songs[entry.at].id === entry.id ? entry.at : songs.findIndex(song => song.id === entry.id);
  sugAdded.splice(i, 1);
  if (index !== -1) {
    window.songbook.song_index = index;
    current_song = songs[index];
    current_song.chunk_index = 0;
    showChunk('first');
  }
  renderSuggestions();
}
function doneAdded(i) {
  sugAdded.splice(i, 1);
  renderSuggestions();
}

// ---- The follower's side (#167): the Suggest button, and the form. A follower looking at another song in the set
// (away from live) suggests that song; otherwise they type a name.
function suggestableSong() {
  if (!isFollower() || following || !current_song || !current_song.doc || current_song.passage) return null;
  if (liveNow && liveNow.id === current_song.id) return null;
  return current_song;
}
function renderSuggestButton() {
  const button = document.getElementById('liveSuggest');
  if (!button) return;
  button.hidden = !(isFollower() && liveSuggest);
  button.textContent = suggestableSong() ? 'Suggest this song' : 'Suggest a song';
}
let sugPicked = null; // the song the form suggests, when it was opened from one
function openSuggest() {
  let box = document.getElementById('suggestBox');
  if (!box) {
    document.body.insertAdjacentHTML('beforeend', '<div id="suggestBox"><div><h4>Suggest a song</h4>'
      + '<p id="sugIntro"></p>'
      + '<div id="sugPicked" class="sug-adds"></div>'
      + '<p id="sugOtherRow"><button type="button" class="btn" id="sugOther" onclick="suggestOther()">A different song</button></p>'
      + '<input id="sugText" maxlength="120" placeholder="Song name" autocomplete="off">'
      + '<input id="sugName" maxlength="40" placeholder="Your name (if you like)" autocomplete="name">'
      + '<p><button type="button" class="btn" onclick="sendSuggestion()">Send</button><button type="button" class="btn" onclick="closeSuggest()">Cancel</button></p>'
      + '<p id="sugMsg" role="status"></p></div></div>');
    box = document.getElementById('suggestBox');
    box.addEventListener('keydown', e => { if (e.key === 'Enter') sendSuggestion(); if (e.key === 'Escape') closeSuggest(); });
    box.addEventListener('click', e => { if (e.target === box) closeSuggest(); }); // a click outside the form closes it
  }
  const song = suggestableSong();
  sugPicked = song ? song.id : null;
  document.getElementById('sugPicked').innerHTML = song ? previewHtml(songPreview(song.doc)) : '';
  document.getElementById('sugPicked').hidden = !song;
  document.getElementById('sugText').hidden = !!song;
  document.getElementById('sugOtherRow').hidden = !song;
  document.getElementById('sugIntro').textContent = song
    ? 'The leaders see it and can add it next or later.'
    : 'Type its name. Or go to a song in the set and suggest it from there. You can always suggest one out loud too.';
  box.hidden = false;
  document.getElementById('sugMsg').textContent = '';
  document.getElementById(song ? 'sugName' : 'sugText').focus();
}
function suggestOther() {
  sugPicked = null;
  document.getElementById('sugPicked').hidden = true;
  document.getElementById('sugOtherRow').hidden = true;
  document.getElementById('sugText').hidden = false;
  document.getElementById('sugIntro').textContent = 'Type its name. You can always suggest one out loud too.';
  document.getElementById('sugText').focus();
}
function closeSuggest() {
  const box = document.getElementById('suggestBox');
  if (box) box.hidden = true;
}
async function sendSuggestion() {
  const picked = sugPicked && window.songbook.songs.find(song => song.id === sugPicked && song.doc);
  const text = picked ? plainText(picked.doc.title).trim() : document.getElementById('sugText').value.trim();
  const msg = document.getElementById('sugMsg');
  if (!text) { msg.textContent = 'Type a song name first.'; return; }
  try {
    await liveApi().suggest(window.liveCode, text, document.getElementById('sugName').value, picked ? picked.id : undefined);
    document.getElementById('sugText').value = '';
    msg.textContent = 'Sent. Thanks!';
    setTimeout(closeSuggest, 1500);
  } catch (err) {
    msg.textContent = "Couldn't send it: " + err.message;
  }
}

// Download: this presentation as one file, to open offline in any browser or to email
function savePresentation() {
  const title = (window.songbook ? plainText(window.songbook.title) : '') || 'yCanta';
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([withSavedStyle(window.presentationSource)], { type: 'text/html' })); // with its look (#169)
  link.download = title.replace(/[\\/:*?"<>|]+/g, ' ').trim() + ' presentation.html';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

// Help & Settings (h or ?): screens and sharing, this screen's look, backgrounds, and the keys (#51). A mirror's
// panel has only its own look, since its slides come from the main window; a follower's has its look and keys.
function switchHtml(id, label, checked, onchange, title = '', disabled = false) {
  return '<label class="switch"' + (title ? ' title="' + escapeText(title) + '"' : '') + '><input type="checkbox" id="' + id + '"'
    + (checked ? ' checked' : '') + (disabled ? ' disabled' : '') + ' onchange="' + onchange + '"><span class="switch-track"></span>' + label + '</label>';
}
function toggleHelp() {
  if(!document.getElementById('help')) { // help element not created yet -- lets do it
    const mirror = isMirror();
    const follower = isFollower();
    const main = !mirror && !follower;
    const on = name => document.body.classList.contains(name); // set to match the screen as it is now
    let content = '<div id="help"><div>';
    // The top row: the title, Minimize and close, then the tabs. What the panel does (Leave, Help, the stats,
    // Download) is in a row along its bottom (help-foot), Leave apart on the left.
    content += '<div class="help-head"><h3>' + (mirror ? 'This window' : 'Help & Settings') + '</h3>'
      + '<button type="button" class="help-close help-side" onclick="flipDockSide()">' + presIcon('swap') + '</button>'
      + '<button type="button" class="btn help-min" onclick="event.stopPropagation(); minimizeHelp(true)" title="Minimize it to the bottom, to see the screen behind it">'
      + '<span>' + presIcon('down') + ' Minimize</span></button>'
      + '<button type="button" class="help-close" onclick="hideHelp()" aria-label="Close" title="Close (Esc)">' + presIcon('close') + '</button>'
      + '<small class="help-back">Tap to open it again ' + presIcon('up') + '</small>';
    // Tabs (#169): This screen, Style, Sharing, then Keys on the right. Style docks to the side, so the screen shows
    // as its look changes. A mirror's panel has its look and keys; a follower's has no sharing.
    const tabs = [['screen', mirror ? 'Look' : 'This screen'], ...(main || follower ? [['style', 'Style']] : []),
      ...(main ? [['share', 'Sharing']] : []), ['keys', 'Keys']];
    // radios, so a screen reader reads them as one group of choices
    content += '<div class="help-tabs" role="radiogroup" aria-label="Menu">' + tabs.map(([value, label]) =>
      '<label data-label="' + label + '"><input type="radio" name="helpTab" value="' + value + '" onchange="showHelpTab(this.value)">' + label + '</label>').join('') + '</div></div>';

    // This screen first: what it shows sets everything else on it
    content += '<section class="help-tab" data-tab="screen">';
    const view = currentView();
    const choice = (value, label, title) => '<label title="' + title + '"><input type="radio" name="showView" value="' + value + '"'
      + (view === value ? ' checked' : '') + ' onchange="pickView(this.value)">' + label + '</label>';
    content += '<div class="segmented" role="radiogroup" aria-label="Show">' + choice('part', 'One part', 'One part at a time, as big as fits (w and g go back to it)')
      + choice('whole', 'Whole song', 'Every part of the song, the one on screen outlined. Click a part to show it. (w)')
      + (mirror ? '' : choice('grid', 'Grid', 'The whole book, the song on screen open. Click a part to show it. (g)')) + '</div>';
    // said out loud, not only in the choices' hover tips (a touch screen never shows those)
    if (main) content += '<p class="help-note">Whole song and Grid show only here; mirrors and phones keep one part at a time.</p>';
    // Dark screen is part of the style (#169), worked out from the screen and words colors, so the mirrors and
    // the phones following show it too; a mirror's own panel has only what's its own (chords, the arrow)
    content += '<div class="switches">'
      + switchHtml('chngChords', 'Chords', !on('nochords'), 'toggleChords(true)', 'C (capital)')
      + switchHtml('chngMarker', 'Next-part arrow', !on('nomarker'), 'toggleMarker()', 'A small arrow on the part Space goes to')
      + '</div>';
    if (main || follower) content += '<div id="langRows"></div>'; // a second language, or a follower's own (#90): renderLangRows
    content += '</section>';
    // The background is part of the style (#169, Evan's review), so it's under Style: a drawing, the pictures, or
    // nothing. Each mirror picks its own (the Sharing tab), and a phone following can show the leader's
    // drawing or its own.
    let bgHtml = '';
    if (main || follower) {
      const current = follower ? followBg : (screenBg || '');
      const bgOption = (value, label) => '<label><input type="radio" name="screenBg" value="' + value + '"' + (current === value ? ' checked' : '')
        + ' onchange="setBackground(this.value)">' + label + '</label>';
      bgHtml += '<div class="picture-row bg-row"><span>Background</span><span class="segmented">'
        + (follower ? bgOption('same', "Leader's") : '') + bgOption('', 'None') + (main ? bgOption('picture', 'Picture') : '')
        + Object.keys(ART).map(name => bgOption(name, ART[name].label)).join('') + '</span>'
        + '<span class="help-note">' + (main
          ? 'Behind the words. A drawing draws itself in as the song goes on. With one on, words that fill the screen move to the middle so it shows.'
          : 'The person sharing picks one for their screen. This phone can show that, or its own.') + '</span></div>';
    }
    if (main) {
      // each picture: one of the church's (#169), None, or this device's own; Add puts a new one in the church's
      // pictures (a church admin) or on this device (anyone else)
      const picture = (which, label, note) => '<div class="picture-row" id="picture-' + which + '"><span>' + label + '</span>'
        + '<span class="picture-pick"><select class="picture-choice" aria-label="' + label + '" onchange="pickLibraryPicture(\'' + which + '\', this.value)"></select>'
        + '<label class="btn picture-add">Add<input type="file" accept="image/*" hidden onchange="pickPicture(\'' + which + '\', this)"></label>'
        + '<button type="button" class="btn picture-remove" onclick="clearPicture(\'' + which + '\')" hidden>Remove from this device</button></span>'
        + '<span class="help-note">' + note + '</span></div>';
      const motionChoice = (value, label) => '<label><input type="radio" name="motion" value="' + value + '"' + (motionLevel === value ? ' checked' : '')
        + ' onchange="setMotion(this.value)">' + label + '</label>';
      // open to start when a drawing or a picture is in use, so it's easy to see what's on and change it
      const inUse = !!(screenBg || pictureBlobs.back || pictureBlobs.still || pictureBlobs.front);
      bgHtml += '<details id="helpBackgrounds"' + (inUse ? ' open' : '') + '><summary>Pictures and motion</summary>'
        + '<p class="help-note">' + (isChurchAdmin() && appHost() ? 'Pictures you add go in the church\'s pictures, for every device. Saving the style keeps your picks in it.'
          : 'The church\'s pictures, picked here for this device. A picture you add stays on this device; a church admin can add one for everyone.') + '</p>'
        + picture('back', 'Background picture', 'Behind the words. It drifts slowly, and moves left to right as the song goes on.')
        + '<div class="picture-row"><span>Motion</span><span class="segmented">' + motionChoice(0, 'Off') + motionChoice(1, 'Gentle') + motionChoice(2, 'Lively') + '</span>'
        + '<span class="help-note">For the pictures and the drawings, on every screen.</span></div>'
        + '<details class="more"' + (pictureBlobs.still || pictureBlobs.front ? ' open' : '') + '><summary>More</summary>'
        + picture('still', 'Still picture', 'Behind the words; it stays put.')
        + picture('front', 'Front picture', 'Over the words, so use one with see-through parts (a frame, light leaks).')
        + '</details></details>';
    }
    if (main || follower) content += styleSectionHtml(bgHtml); // the words' look and the background (#169)

    if (main) {
      content += '<section class="help-tab" data-tab="share">'
        + '<div class="screen-row"><button type="button" class="btn" onclick="openWindow()">Open a mirror</button>'
        + '<span class="help-note">For a projector or the band: drag it to that screen and press F11. Set its look here, so the room never sees a panel.</span></div>'
        + '<div id="mirrorList"></div>'
        + (canShare() ? '<div id="share"></div>' : '')
        + '</section>';
    }

    // The keys worth knowing, each drawn as a keycap
    const keys = mirror ? [
      [['w'], 'Whole song, or one part'],
      [['C'], 'Chords on or off (capital C)'],
      [['h', '?'], 'This panel'], [['Esc'], 'Close this panel'],
    ] : [
      [['Space'], 'The part people sing next; start the song again when it is finished'],
      [['→', '↓'], 'Next part, as written'],
      [['←', '↑'], 'Back a part'],
      [['PgDn', 'PgUp'], 'Next / previous song'],
      [['Home', 'End'], 'First / last song'],
      [['1–9', '0'], 'That verse (0 is 10)'],
      [['c'], 'The chorus; the final chorus once every verse is sung'],
      [['b', 'e'], 'The bridge / the ending'],
      [['s', '/'], 'Search; then 1–5 or Enter picks one'],
      ...(follower ? [[['Enter'], 'Back to live, after moving on your own']] : [
        [['s'], 'then John 3:16 and Enter: Bible verses'],
        [['r'], "The verses this song's scripture references name"],
      ]),
      [['v'], follower ? 'Language: the same as the screen, then each one there is' : 'Second language: none, then each version of this song in another language'],
      [['w'], 'Whole song, or one part'],
      [['g'], 'Grid, or one part'],
      [['C'], 'Chords on or off (capital C)'],
      ...(follower ? [] : [[['t', 'f'], 'Words off the screen and the mirrors; the screen or its background stays. Again to bring them back'],
        [['B', 'W'], 'Cover the screen and the mirrors in black or white (capital B, W); again to come back']]),
      ...(follower ? [] : [[['j'], 'While sharing: the QR code on the screens'], [['l'], 'Presentation Stats']]),
      [['h', '?'], 'This panel'],
      [['Esc'], 'Close search, this panel, or the stats' + (canLeave() ? '; press it twice to leave' : '')],
    ];
    content += '<section class="help-tab" data-tab="keys" id="helpKeys"><div class="keys">'
      + keys.map(([caps, what]) => '<div><span class="caps">' + caps.map(cap => '<kbd>' + escapeText(cap) + '</kbd>').join('')
        + '</span><span>' + escapeText(what) + '</span></div>').join('')
      + '</div>'
      // What the thin bar at the bottom means (UX audit #27): its colors are the progress bar's own
      + '<p class="bar-legend">The thin bar at the bottom is the song, one piece per part: '
      + [['verse', 'verse'], ['chorus', 'chorus'], ['bridge', 'bridge'], ['ending', 'ending'], ['other', 'other']]
        .map(([cls, label]) => '<span class="swatch ' + cls + '"></span>' + label).join(', ')
      + '. The bright piece is the part on screen, and the small arrow is where Space goes next.</p>'
      + '</section>';
    const foot = (canLeave() ? '<button type="button" class="btn help-leave" onclick="leavePresentation()" title="Back to the songbook (Esc twice)">Leave</button>'
        + '<button type="button" class="btn" onclick="openAppHelp()" title="yCanta\'s Help, on presenting">Help</button>' : '')
      + (main ? '<button type="button" class="btn" onclick="toggleReport()"><span class="help-wide">Presentation </span>Stats</button>' // (#53, #158); just Stats on a phone
        + '<button type="button" class="btn" onclick="savePresentation()" title="Download this presentation as one file, to open offline or email">Download</button>' : '');
    if (foot) content += '<div class="help-foot">' + foot + '</div>';
    content += '</div></div>';
    document.body.insertAdjacentHTML('afterbegin', content);
    const help = document.getElementById('help');
    help.style.display = 'none';
    help.addEventListener('click', e => { if (e.target === help) hideHelp(); }); // a click outside the panel closes it
    help.firstElementChild.addEventListener('click', () => { if (help.classList.contains('minimized')) minimizeHelp(false); });
    help.classList.toggle('dock-left', dockLeft());
    renderShare();
    renderPictures();
    renderStyleBox();
  }
  renderMirrors(); // the mirrors as they are now
  renderLangRows(); // the song on screen's languages (#90)

  // now certain that all is inited. Opening, it starts on This screen, what's wanted mid-service.
  const help = document.getElementById('help');
  if (getComputedStyle(help).display === 'none') {
    help.classList.remove('minimized');
    showHelpTab('screen');
  }
  slideToggle(help, 200);
}
// The Menu's tabs (#169). Style docks the panel to one side with no blur, so the screen itself shows each change.
function showHelpTab(name) {
  const help = document.getElementById('help');
  if (!help) return;
  if (!help.querySelector('.help-tab[data-tab="' + name + '"]')) name = 'screen';
  help.dataset.tab = name;
  help.querySelectorAll('.help-tab').forEach(tab => { tab.hidden = tab.dataset.tab !== name; });
  const radio = help.querySelector('input[name="helpTab"][value="' + name + '"]');
  if (radio) radio.checked = true;
  help.classList.toggle('docked', name === 'style');
  sideLabel(help, dockLeft());
  help.firstElementChild.scrollTop = 0;
}
// Minimize (the app's word and look, lib.js TaskDialog): a bar along the bottom; a tap on it opens the panel again
function minimizeHelp(on) {
  const help = document.getElementById('help');
  if (help) help.classList.toggle('minimized', on);
}
function dockLeft() { try { return localStorage.getItem('yCantaDockLeft') === '1'; } catch (err) { return false; } }
function flipDockSide() {
  const left = !dockLeft();
  try { localStorage.setItem('yCantaDockLeft', left ? '1' : '0'); } catch (err) { /* private window */ }
  const help = document.getElementById('help');
  help.classList.toggle('dock-left', left);
  sideLabel(help, left);
}
function sideLabel(help, left) {
  const button = help.querySelector('.help-side'), label = left ? 'Move to the right side' : 'Move to the left side';
  button.title = label;
  button.setAttribute('aria-label', label);
}

// ---- The Menu button (#51): always there in Whole song and Grid. In One part it's a hint that peeks out: at the
// start (until a couple of seconds after the first move, or 45 seconds), then for a few seconds after the mouse
// moves or the screen is tapped once, so a phone or tablet can always reach the menu.
let menuPeekTimer = null, menuHintAtStart = true;
function setupMenuButton() {
  // Leave (#5 of the UX audit): a way out that needs no keyboard and no browser Back button, in an installed app too
  const leave = canLeave() ? '<button type="button" id="leaveButton" onclick="leavePresentation()" title="Back to the songbook (Esc twice)">' + presIcon('close') + ' Leave</button>' : '';
  document.body.insertAdjacentHTML('beforeend', '<div id="cornerButtons">' + leave
    + '<button type="button" id="menuButton" onclick="toggleHelp()" title="Help & Settings (h)">' + presIcon('menu') + ' Menu</button></div>');
  setupSearchButton(); // its partner in the lower left, shown and hidden with it
  // Next, in the lower right: what Space does (the part people sing next), for a phone or tablet. On a phone a
  // swipe in Whole song changes songs, so this is how a touch screen goes part by part there.
  document.body.insertAdjacentHTML('beforeend', '<button type="button" id="nextButton" onclick="spaceNext()" title="The part people sing next (Space)">'
    + 'Next ' + presIcon('next') + '</button>');
  document.body.classList.toggle('can-leave', !!leave);
  cornerButtons().forEach(b => b.classList.add('start'));
  peekMenu(45000);
  let lastPeek = 0;
  document.addEventListener('mousemove', () => {
    if (menuHintAtStart || Date.now() - lastPeek < 500) return;
    lastPeek = Date.now();
    peekMenu(3000);
  });
  // a single tap that didn't move (a swipe changes the slide; a double tap opens the search)
  let tapAt = null;
  document.addEventListener('touchstart', e => { tapAt = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
  document.addEventListener('touchend', e => {
    const t = e.changedTouches[0];
    if (tapAt && t && Math.abs(t.clientX - tapAt[0]) < 10 && Math.abs(t.clientY - tapAt[1]) < 10) peekMenu(4000);
    tapAt = null;
  }, { passive: true });
}
const cornerButtons = () => ['leaveButton', 'menuButton', 'searchButton', 'nextButton'].map(id => document.getElementById(id)).filter(Boolean);
// The Search button (#103): a phone had only a double tap to open the search. In the lower left, on the same
// terms as the Menu button; always there for people following on their own devices.
function setupSearchButton() {
  if (document.getElementById('searchButton')) return;
  document.body.insertAdjacentHTML('beforeend', '<button type="button" id="searchButton" onclick="beginSearch()" title="Search (s)">'
    + presIcon('search') + ' Search</button>');
}
function peekMenu(ms) {
  const buttons = cornerButtons();
  if (!buttons.length) return;
  buttons.forEach(b => { b.classList.add('peek'); b.classList.remove('fade'); });
  clearTimeout(menuPeekTimer);
  menuPeekTimer = setTimeout(() => {
    buttons.forEach(b => b.classList.add('fade'));
    menuPeekTimer = setTimeout(() => buttons.forEach(b => b.classList.remove('peek', 'fade', 'start')), 800);
  }, ms);
}
// the presentation got going: the start hint fades soon
function menuHintDone() {
  if (!menuHintAtStart) return;
  menuHintAtStart = false;
  peekMenu(2000);
}


function toggleMarker() {
  document.body.classList.toggle('nomarker');
}

// ---- Whole song (#51): any screen can show every part of the song on screen, the one being sung clear and
// the rest faded, and the part Space goes to marked. Handy for leaders on tablets. Moving still goes part by
// part. (yCanta 1 had this as "Song mode".)
let part_slide_html = ''; // the part on screen, as one slide: what a mirror showing parts gets
function wholeSongHtml(song = current_song) {
  if (!song || !song.doc) return '';
  const target = song === current_song ? spaceDestination(song) : null;
  let verse = 0;
  const parts = song.doc.content.map((chunk, i) => shownPart(song, i)); // each in this screen's words, a second language under it (#90)
  const first = parts.length ? parts[0].main.doc : song.doc;
  let html = titleHtml(first.title)
    + '<author>' + first.authors.join(', ') + '</author>'
    + '<key>' + first.key + '</key>';
  song.doc.content.forEach((chunk, i) => {
    const classes = [i === song.chunk_index ? 'current' : '', i === target ? 'space-next' : ''].filter(Boolean).join(' ');
    const mark = classes ? ' class="' + classes + '"' : '';
    html += '<chunk type="' + chunk[0].type + '"' + mark + ' data-part="' + i + '"' + (parts[i].main.lang ? ' lang="' + escapeText(parts[i].main.lang) + '"' : '') + '>';
    if (chunk[0].type === 'verse') html += '<span>' + (++verse) + ':</span>';
    html += linesHtml(parts[i].main.chunk) + secondHtml(parts[i].second, false); // right to left where it's Arabic (#90)
    html += '</chunk>';
  });
  return html + copyrightHtml(song, parts.length ? parts[0].used : []);
}
function currentView() {
  return document.body.classList.contains('gridview') ? 'grid' : document.body.classList.contains('wholesong') ? 'whole' : 'part';
}
// One part, the whole song, or a grid of the song's parts (a mirror: no grid)
function setView(view, auto = false) {
  if (view === 'grid' && isMirror()) view = 'part';
  if (view !== 'part' && !isMirror() && !auto) noteUse(view === 'whole' ? 'whole song' : 'grid');
  document.body.classList.toggle('wholesong', view === 'whole');
  document.body.classList.toggle('gridview', view === 'grid');
  document.querySelectorAll('input[name="showView"]').forEach(box => { box.checked = box.value === view; });
  if (isMirror()) { try { window.opener.updateMirror(window); } catch (err) { /* the main window is gone */ } }
  else if (current_song && !document.getElementById('pres_title')) { liveMoving = true; try { showChunk('view'); } finally { liveMoving = false; } }
}
function toggleWholeSong() { pickView(currentView() === 'whole' ? 'part' : 'whole'); }
function toggleGrid() { pickView(currentView() === 'grid' ? 'part' : 'grid'); }
// A view the person chose (a key or the Menu): it stays, and turning a phone no longer changes it
let viewPicked = false;
function pickView(view) { viewPicked = true; setView(view); }
// On a phone (#103): held upright, the whole song (it scrolls if it's long); turned sideways, one part.
// Until the person picks a view themselves. Tablets and computers start on one part.
function isPhone() {
  return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches) && Math.min(screen.width, screen.height) < 600;
}
function phoneView() {
  if (viewPicked || isMirror() || !isPhone() || currentView() === 'grid') return;
  const view = window.innerHeight > window.innerWidth ? 'whole' : 'part';
  if (view !== currentView()) setView(view, true); // (not counted as a choice in the stats)
}
window.addEventListener('resize', () => { clearTimeout(window.phoneViewTimer); window.phoneViewTimer = setTimeout(phoneView, 300); });

// ---- Grid (#51): the whole book. The song on screen is open, a card for each part: the one on screen outlined,
// a small triangle on the one Space goes to. Every other song is a row that opens to show its parts; clicking a
// part anywhere shows it.
const grid_open = new Set(); // songs opened in the grid, besides the one on screen
function gridHtml() {
  const songs = window.songbook.songs;
  const here = window.songbook.song_index;
  const target = spaceDestination(current_song);
  const nextSong = (here + 1) % songs.length;
  let html = '';
  songs.forEach((song, s) => {
    if (!song || !song.doc) return;
    const onScreen = s === here && !document.getElementById('pres_title');
    // a finished Bible passage opens the next song on its own, to show what comes
    const upNext = target === null && s === nextSong && !document.getElementById('pres_title');
    const open = onScreen || upNext || grid_open.has(s);
    html += '<div class="grid-song' + (onScreen ? ' on-screen' : '') + '">'
      + '<div class="grid-song-head' + (upNext && !song.doc.content.length ? ' space-next' : '') + '" data-open-song="' + s + '">'
      + '<span class="grid-toggle' + (open ? ' open' : '') + '"></span>' + titleHtml(song.doc.title)
      + '<span class="grid-count">' + song.doc.content.length + (song.doc.content.length === 1 ? ' part' : ' parts') + '</span></div>';
    if (open) {
      html += '<div class="grid">' + song.doc.content.map((chunk, i) => '<div class="grid-card'
        + (onScreen && i === song.chunk_index ? ' current' : '') + ((onScreen && i === target) || (upNext && i === 0) ? ' space-next' : '')
        + '" data-song="' + s + '" data-part="' + i + '"><span class="grid-label">' + escapeText(partName(song, i)) + '</span>'
        + linesHtml(shownPart(song, i).main.chunk) + '</div>').join('') + '</div>'; // a follower's own language (#90)
    }
    html += '</div>';
  });
  return html;
}
// Draw the grid. A song that opens slides open and one that closes slides shut, instead of jumping: when Space
// moves on, or a song's row is clicked. (Only from a grid already showing: switching to Grid just draws it.)
const GRID_SLIDE_MS = 250;
function drawGrid(content) {
  const songOf = el => el.querySelector('[data-open-song]')?.dataset.openSong;
  const wasGrid = !!content.querySelector('.grid-song');
  const before = new Map();
  content.querySelectorAll('.grid-song').forEach(el => { const g = el.querySelector(':scope > .grid'); if (g) before.set(songOf(el), g); });
  content.innerHTML = gridHtml();
  const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!wasGrid || calm || !Element.prototype.animate) return false;
  const slide = (grid, open) => {
    const height = grid.offsetHeight + 'px';
    const shut = { height: '0px', opacity: 0, marginTop: '0px', marginBottom: '0px' };
    const full = { height, opacity: 1 };
    grid.style.overflow = 'hidden';
    return grid.animate(open ? [shut, full] : [full, shut], { duration: GRID_SLIDE_MS, easing: 'ease-in-out', fill: open ? 'none' : 'forwards' });
  };
  let moved = false;
  content.querySelectorAll('.grid-song').forEach(el => {
    const s = songOf(el), grid = el.querySelector(':scope > .grid');
    if (grid && !before.has(s)) {
      moved = true;
      slide(grid, true).onfinish = () => grid.style.removeProperty('overflow');
    } else if (!grid && before.has(s)) {
      // the old parts, back for a moment to slide shut: no outline, no marker, not clickable
      const ghost = before.get(s);
      ghost.classList.add('grid-closing');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.querySelectorAll('.current, .space-next').forEach(c => c.classList.remove('current', 'space-next'));
      ghost.querySelectorAll('[data-part]').forEach(c => c.removeAttribute('data-part'));
      el.appendChild(ghost);
      moved = true;
      slide(ghost, false).onfinish = () => ghost.remove();
    }
  });
  return moved; // the caller waits for the slide before scrolling the part on screen into view
}
// After the grid is drawn: the part on screen in view
function scrollGrid() {
  const card = document.querySelector('#cur_slide .grid-card.current') || document.querySelector('#cur_slide .grid-song.on-screen');
  const next = document.querySelector('#cur_slide .grid-card.space-next');
  if (next) next.scrollIntoView({ block: 'nearest' }); // what comes next, then the part on screen (it wins if both don't fit)
  if (card) card.scrollIntoView({ block: 'nearest' });
}
// A click in the whole song or the grid: a part shows that part (on the mirrors and other screens too); a
// song's row in the grid opens or closes it, without changing the screen
function pickPart(event) {
  const target = event.target.closest && event.target.closest('[data-part], [data-open-song]');
  if (!target || !current_song || !inPresentation()) return;
  const songs = window.songbook.songs;
  if (target.dataset.openSong !== undefined) {
    const s = Number(target.dataset.openSong);
    if (s === window.songbook.song_index && !document.getElementById('pres_title')) return; // the song on screen stays open
    if (grid_open.has(s)) grid_open.delete(s); else grid_open.add(s);
    drawGrid(document.querySelector('#cur_slide .content'));
    return;
  }
  const s = target.dataset.song !== undefined ? Number(target.dataset.song) : window.songbook.song_index;
  const part = Number(target.dataset.part);
  if (!songs[s] || !(part >= 0 && part < songs[s].doc.content.length)) return;
  if (s !== window.songbook.song_index) {
    grid_open.delete(s); // it's the song on screen now, open anyway
    window.songbook.song_index = s;
    current_song = songs[s];
  }
  current_song.chunk_index = part;
  // a part clicked in a whole song that scrolls is already in view: it's marked where it is, with no jump
  // (moving with the keys still brings the part to the middle)
  const slide = document.getElementById('cur_slide');
  if (document.body.classList.contains('wholescroll') && slide && s === window.songbook.song_index) keepWholeScroll = slide.scrollTop;
  showChunk('picked');
  keepWholeScroll = null;
}
let keepWholeScroll = null; // pickPart: where a whole song that scrolls stays when a part in it is clicked
function hideHelp() {
  const help = document.getElementById('help'); // only exists once help has been opened
  if (help) help.style.display = 'none';
}
function toggleChords(touch=false) {
  if(isSearching()) {
    return;
  }
  else if(document.body.classList.contains("nochords")){
    document.body.classList.remove("nochords");
    scaleText();
  }
  else {
    document.body.classList.add("nochords");
    scaleText();
  }

  if(!touch){
    const chngChords = document.getElementById('chngChords');
    if (chngChords) chngChords.checked = !chngChords.checked;
  }
}

// Which way a song line reads (#90): right to left when its first letter, not counting chords, is Arabic
// (or Hebrew), else "auto". A copy of lib.js lineDir: this window doesn't load lib.js.
const RTL_LETTER = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;
function lineDir(line) {
  const first = String(line == null ? '' : line).replace(/<c>.*?<\/c>/gi, '').replace(/<[^>]*>/g, '').replace(/&[#\w]+;/g, ' ').match(/\p{L}/u);
  return first && RTL_LETTER.test(first[0]) ? 'rtl' : 'auto';
}

// ---- Two languages on a slide (#90). A song in a version group comes with its versions in other languages
// (song.versions: { id, lang, doc }, from the app's presentationData). The presenter picks a second language
// (v, or the panel): each part then shows that part from the song's version in that language under it,
// smaller. Parts pair by type and number (Verse 2 with Verse 2, the first Chorus with the first Chorus); a part
// with no match shows alone. When a language has several versions (a short and a long English one), the one
// whose parts pair best is used, and the presenter can pick another. Mirrors show what this screen shows.
// A follower picks its own language (kept on that device): the words in that language where the song has it,
// else the screen's. The screens' choice goes in now:CODE (secondLang, second); a follower without this code
// reads neither and shows the main language.
let secondLang = ''; // the presenter's second language, '' for none (for this presentation only)
const secondPicks = new Map(); // song id -> the version picked, when its language has several
let followLang = 'same'; // a follower's own: 'same' as the screen, or a language code
try { const saved = localStorage.getItem('yCantaFollowLang'); if (saved && /^(same|[a-z]{2,3})$/.test(saved)) followLang = saved; } catch (err) { /* private window */ }
function langLabel(code) {
  const names = window.songbook && window.songbook.langNames;
  return (names && typeof names[code] === 'string' && names[code]) || code;
}
const songVersions = song => (song && !song.passage && Array.isArray(song.versions) ? song.versions : []);
// The part of a version that goes with part `index` of the song (-1 if none): the same type, and the same
// number of that type counting from the start
function pairedPart(song, version, index) {
  const chunk = song.doc.content[index];
  if (!chunk || !version) return -1;
  const type = chunk[0].type;
  const n = song.doc.content.slice(0, index + 1).filter(c => c[0].type === type).length;
  let seen = 0;
  return version.doc.content.findIndex(c => c[0].type === type && ++seen === n);
}
function pairCount(song, version) {
  return song.doc.content.filter((chunk, i) => pairedPart(song, version, i) !== -1).length;
}
// The song's version in a language: the one picked if it's one of them, else the one whose parts pair best
function versionIn(song, lang, picked) {
  const found = songVersions(song).filter(version => version.lang === lang);
  if (!found.length) return null;
  return found.find(version => version.id === picked)
    || found.reduce((best, version) => (pairCount(song, version) > pairCount(song, best) ? version : best));
}
// The second language this screen shows with the song: the presenter's own; on a follower, the screens'
function screenSecond(song) {
  if (isFollower()) {
    const lang = liveNow && typeof liveNow.secondLang === 'string' ? liveNow.secondLang : '';
    return lang ? versionIn(song, lang, liveNow.second) : null;
  }
  return secondLang ? versionIn(song, secondLang, secondPicks.get(song.id)) : null;
}
// What part `index` of a song shows on this screen: main { doc, chunk, lang } and second (the same, or null).
// lang is set only for words that aren't the song's own.
function shownPart(song, index) {
  const main = { doc: song.doc, chunk: song.doc.content[index], lang: '' };
  if (!songVersions(song).length) return { main, second: null, used: [] };
  if (isFollower() && followLang !== 'same') { // a follower's own language, in place of the song's
    const version = !(song.langs || []).includes(followLang) && versionIn(song, followLang, liveNow && liveNow.second);
    const p = version ? pairedPart(song, version, index) : -1;
    return { main: p === -1 ? main : { doc: version.doc, chunk: version.doc.content[p], lang: version.lang }, second: null, used: version ? [version] : [] };
  }
  const version = screenSecond(song);
  const p = version ? pairedPart(song, version, index) : -1;
  return { main, second: p === -1 ? null : { doc: version.doc, chunk: version.doc.content[p], lang: version.lang }, used: version ? [version] : [] };
}
// A title, reading right to left when it's Arabic (#90), the same rule as the lines
function titleHtml(title) {
  return '<stitle dir="' + lineDir(title) + '">' + title + '</stitle>';
}
function linesHtml(chunk) {
  return chunk[1].map(line => '<line dir="' + lineDir(line) + '">' + line + '</line>').join(''); // an Arabic line reads right to left (#90)
}
// The second language's words under a part: its title too on the song's first part
function secondHtml(second, withTitle) {
  if (!second) return '';
  return '<div class="second-lang" lang="' + escapeText(second.lang) + '">' + (withTitle ? titleHtml(second.doc.title) : '')
    + linesHtml(second.chunk) + '</div>';
}
// The song's copyright, and its version's when that's different (the last slide)
function copyrightHtml(song, used) {
  const lines = [...new Set([song.doc.copyright, ...used.map(version => version.doc.copyright)].filter(text => String(text || '').trim()))];
  return '<copyright>' + lines.join('\n') + '</copyright>';
}
// The languages there are in this presentation, for the panel: the songs' own (a follower's choice) or only
// their versions' (the presenter's second language)
function setLanguages(withOwn) {
  const codes = new Set();
  (window.songbook && window.songbook.songs || []).forEach(song => {
    if (!songVersions(song).length) return;
    if (withOwn) (song.langs || []).forEach(code => codes.add(code));
    songVersions(song).forEach(version => codes.add(version.lang));
  });
  return [...codes].sort((a, b) => langLabel(a).localeCompare(langLabel(b)));
}
// The presenter picks the second language (and, when it has several, which version of this song)
function setSecondLang(lang, versionId) {
  secondLang = lang || '';
  if (secondLang) { noteUse('second language'); hideLangHint(); }
  if (versionId && current_song) secondPicks.set(current_song.id, versionId);
  renderLangRows();
  if (inPresentation() && current_song && !document.getElementById('pres_title')) { liveMoving = true; try { showChunk('language'); } finally { liveMoving = false; } }
}
// A quiet note the first time a song that's also in other languages comes up (#90): "Also in Arabic, Spanish · v",
// small in the bottom corner for a few seconds, then gone. Only on the presenter's own screen (a mirror, a follower and
// the shared screens never show it), and not while a second language is on. A click on it opens the Menu.
const langHinted = new Set();
let langHintTimer = null;
function hintLanguages() {
  if (!document.getElementById('menuButton') || isFollower() || isMirror() || secondLang) return;
  if (!current_song || document.getElementById('pres_title') || langHinted.has(current_song.id)) return;
  const codes = [...new Set(songVersions(current_song).map(version => version.lang))];
  if (!codes.length) return;
  langHinted.add(current_song.id);
  let hint = document.getElementById('langHint');
  if (!hint) {
    document.body.insertAdjacentHTML('beforeend', '<button type="button" id="langHint" title="Second language (v)"></button>');
    hint = document.getElementById('langHint');
    hint.addEventListener('click', () => { hideLangHint(); toggleHelp(); });
  }
  // the English name only ("Arabic", not "Arabic (العربية)"): it's a short note
  hint.textContent = 'Also in ' + codes.map(code => langLabel(code).replace(/\s*\(.*\)$/, '')).join(', ') + ' · v';
  hint.classList.add('show');
  clearTimeout(langHintTimer);
  langHintTimer = setTimeout(hideLangHint, 6000);
}
function hideLangHint() {
  clearTimeout(langHintTimer);
  const hint = document.getElementById('langHint');
  if (hint) hint.classList.remove('show');
}
// A follower picks the language it shows
function setFollowLang(lang) {
  followLang = lang && /^[a-z]{2,3}$/.test(lang) ? lang : 'same';
  try { localStorage.setItem('yCantaFollowLang', followLang); } catch (err) { /* private window */ }
  renderLangRows();
  if (inPresentation() && current_song && !document.getElementById('pres_title')) { liveMoving = true; try { showChunk('language'); } finally { liveMoving = false; } }
}
// v: the presenter goes through no second language, then each of this song's versions; a follower through the
// screen's choice, then each language
function cycleLanguage() {
  if (isFollower()) {
    const options = ['same', ...setLanguages(true)];
    return setFollowLang(options[(options.indexOf(followLang) + 1) % options.length]);
  }
  if (!current_song || !songVersions(current_song).length || document.getElementById('pres_title')) return; // no versions: nothing to pick
  const options = [null, ...songVersions(current_song)];
  const now = screenSecond(current_song);
  const next = options[(options.indexOf(now) + 1) % options.length];
  setSecondLang(next ? next.lang : '', next && next.id);
}
// The panel's language rows: the presenter's Second language (and Version), or a follower's Language
function renderLangRows() {
  const box = document.getElementById('langRows');
  if (!box) return;
  const follower = isFollower();
  const codes = setLanguages(follower);
  if (!codes.length) { box.innerHTML = ''; return; }
  const radio = (name, value, label, checked, call) => '<label><input type="radio" name="' + name + '" value="' + escapeText(value) + '"'
    + (checked ? ' checked' : '') + ' onchange="' + call + '">' + escapeText(label) + '</label>';
  if (follower) {
    box.innerHTML = '<div class="picture-row bg-row"><span>Language</span><span class="segmented">'
      + radio('followLang', 'same', 'Same as the screen', followLang === 'same', 'setFollowLang(this.value)')
      + codes.map(code => radio('followLang', code, langLabel(code), followLang === code, 'setFollowLang(this.value)')).join('') + '</span>'
      + '<span class="help-note">The words in that language where the song has it, else the screen\'s. Only on this phone. (v)</span></div>';
    return;
  }
  const song = current_song && current_song.doc && !document.getElementById('pres_title') ? current_song : null;
  const here = song ? songVersions(song).filter(version => version.lang === secondLang) : [];
  const shown = song ? screenSecond(song) : null;
  let note = 'Each part in that language under it, smaller, from the song\'s version. A part with no match shows alone. (v)';
  if (secondLang && song && !here.length) note = 'This song has no ' + langLabel(secondLang) + ' version, so it shows alone.';
  box.innerHTML = '<div class="picture-row bg-row"><span>Second language</span><span class="segmented">'
    + radio('secondLang', '', 'None', !secondLang, 'setSecondLang(this.value)')
    + codes.map(code => radio('secondLang', code, langLabel(code), secondLang === code, 'setSecondLang(this.value)')).join('') + '</span>'
    + '<span class="help-note">' + escapeText(note) + '</span></div>'
    + (here.length > 1 ? '<div class="picture-row bg-row"><span>' + escapeText(langLabel(secondLang)) + ' version</span><span class="segmented">'
      + here.map(version => radio('secondPick', version.id, plainText(version.doc.title) + ' (' + pairCount(song, version) + ' of ' + song.doc.content.length + ' parts match)',
        shown === version, 'setSecondLang(secondLang, this.value)')).join('') + '</span></div>' : '');
}

// ---- Verses by their words (#160). "v:" and some words from a verse ("v: still waters") list the verses that
// have them, found by the app's own Bible search (BibleList.verses in bible-list.js, in the app's page around
// this one), with the same rules as the Bible's list. Picking one (its number, Enter for the first, or a click)
// puts its reference in the box, "Psalm 23:2", where it can be made longer, "Psalm 23:1-6", before Enter shows
// it. Only after v:, so song search never waits on the Bible, and nothing shows up late under a song list.
const VERSE_START = /^\s*v\s*:\s*/i;
let versePicked = null; // the chapter of a verse picked from a v: search, and its translation: { book, chapter, translation }
let verseWords = null; // the words last searched, so a key that doesn't change them (Shift) doesn't search again
let verseRuns = 0, verseTimer = null, verseTicker = null;
function appBibleList() {
  try { return window.parent !== window && window.parent.BibleList ? window.parent.BibleList : null; }
  catch (err) { return null; }
}
function stopVerseSearch() {
  clearTimeout(verseTimer);
  clearInterval(verseTicker);
  verseRuns++;
  verseWords = null;
}
function showVerseNote(text) {
  document.getElementById('searchresults').innerHTML = '<div class="count">' + escapeText(text) + '</div>';
}
function searchVerses(words) {
  if (words === verseWords) return;
  stopVerseSearch();
  verseWords = words;
  const mine = verseRuns;
  versePicked = null;
  last_search_results = [];
  const info = document.querySelector('#searchbox > span.info');
  if (info) info.textContent = '';
  const list = appBibleList();
  // (a presentation saved to a file, or a phone following along, has no app around it)
  if (!list) return showVerseNote("Finding verses by their words works only when presenting from the app. A reference, like John 3:16, works here.");
  list.prepare(); // its words, ready to search by the time some are typed
  if (words.replace(/[^\p{L}]/gu, '').length < 3) return showVerseNote('Type some words from a verse after v:');
  verseTimer = setTimeout(async () => { // a pause in typing first, as in the Bible's list
    // The first time on a device the whole Bible downloads: how far along, so it never looks stuck
    const waiting = () => {
      const percent = list.progress();
      showVerseNote(percent === null ? 'Looking through the Bible…' : 'Getting the Bible ready to search… ' + percent + '%');
    };
    waiting();
    verseTicker = setInterval(() => { if (mine === verseRuns) waiting(); }, 300);
    let found;
    try {
      found = await list.verses(words, MAX_SEARCH_RESULTS);
    } catch (err) {
      clearInterval(verseTicker);
      if (mine === verseRuns) showVerseNote(navigator.onLine ? "The Bible couldn't load for searching."
        : 'Finding verses by their words needs the Bible on this device first. Connect to the internet once to load it.');
      return;
    }
    clearInterval(verseTicker);
    if (mine !== verseRuns || !isSearching()) return; // more was typed, or the search closed
    last_search_results = found.list.map(verse => ({ verseRef: verse.ref, from: verse.from }));
    const shorten = text => (text.length > 120 ? text.slice(0, 120).replace(/\s+\S*$/, '') + '…' : text);
    const rows = found.list.map((verse, i) => '<div onclick="javascript:void(searchResult(' + (i + 1) + '));">'
      + '<span class="count">[' + (i + 1) + ']</span> <span class="song">' + escapeText(verse.ref) + '</span>'
      + (verse.from ? ' (' + escapeText(verse.from) + ')' : '') + ': '
      + '<span class="matchline">' + escapeText(shorten(verse.text)) + '</span></div>');
    if (!found.total) rows.push('<div class="count">No verse has that. Check the spelling, or try fewer words.</div>');
    else if (found.total > found.list.length) rows.push('<div class="count">' + (found.total - found.list.length) + ' more verses. Add a word to narrow it down.</div>');
    document.getElementById('searchresults').innerHTML = rows.join('\n');
    if (info) info.textContent = '  showing ' + found.list.length + ' of ' + found.total;
  }, 250);
}
// A verse picked: its reference goes in the box, found there as a reference (Enter shows it)
function pickVerse(hit) {
  const found = Bible.parse(hit.verseRef);
  versePicked = hit.from && !found.error ? { book: found.parts[0].book.id, chapter: found.parts[0].chapter, translation: hit.from } : null;
  stopVerseSearch();
  const input = document.querySelector('#searchbox input');
  input.value = hit.verseRef;
  input.focus();
  searchDatabase();
}

function searchDatabase(){
  const text = document.querySelector('#searchbox input').value.trim();
  if (VERSE_START.test(text)) return searchVerses(text.replace(VERSE_START, ''));
  stopVerseSearch();
  if(text.length < 2) {
    document.getElementById('searchresults').innerHTML = '';
    return;
  }

  // Accents don't matter, as in the app's lists: "cancion" finds "canción" (#90). The song's search text is
  // taken apart (NFD: "ó" is "o" and its accent), and each letter typed may have accents after it in the
  // song. Arabic goes the way Arabic search usually works, the same as the app's lists (lib.js
  // stripAccents): its vowel marks, shadda, sukun, tanween, the small alef, tatweel and hamza or madda over
  // a letter don't matter (so ا also finds أ إ آ, و finds ؤ, ي finds ئ), ا finds ٱ, ه finds ة and ي finds ى.
  // Hindi gets the same light folding as the lists: the nukta dot and the joiners don't matter, ं finds ँ,
  // and short i and u find long ones (ि finds ी, ु finds ू, इ finds ई, उ finds ऊ); every other vowel sign
  // still has to match. Each piece is escaped, so typing ( or [ searches for it instead of throwing.
  const MARKS = '[\\u0300-\\u036f\\u0610-\\u061a\\u0640\\u064b-\\u065f\\u0670\\u06d6-\\u06dc\\u06df-\\u06e8\\u06ea-\\u06ed\\u093c\\u200c\\u200d]*'; // accents, Arabic marks, the Hindi nukta and joiners
  const SAME_LETTER = { // a letter typed finds its other forms
    '\u0627': '[\u0627\u0671]', '\u0647': '[\u0647\u0629]', '\u064a': '[\u064a\u0649]', // Arabic: ا ه ي
    '\u0902': '[\u0902\u0901]', '\u093f': '[\u093f\u0940]', '\u0941': '[\u0941\u0942]', '\u0907': '[\u0907\u0908]', '\u0909': '[\u0909\u090a]', // Hindi: ं ि ु इ उ
  };
  const typed = text.normalize('NFD').replace(new RegExp(MARKS, 'g'), '')
    .replace(/\u0671/g, '\u0627').replace(/\u0629/g, '\u0647').replace(/\u0649/g, '\u064a')
    .replace(/\u0901/g, '\u0902').replace(/\u0940/g, '\u093f').replace(/\u0942/g, '\u0941').replace(/\u0908/g, '\u0907').replace(/\u090a/g, '\u0909');
  const pattern = Array.from(typed).map(ch => (SAME_LETTER[ch] || ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) + MARKS).join('');
  var re = new RegExp('(' + pattern + ')([^\0\n]*)', 'i');
  const searchText = item => (item.searchNFD ??= String((item.doc && item.doc.search) || '').normalize('NFD')); // (a follower's songs: liveSearchText)
  var match_object = []
  var total_matches = 0;
  var matches = window.songbook.songs.filter(function(item) {
      if(total_matches >= MAX_SEARCH_RESULTS){
        return false; // we only show MAX_SEARCH_RESULTS, don't waste time testing regex
      }
      if (!item.doc) return false; // a reading
      var result = re.test(searchText(item));
      if(result == true){  //then test to see if we already have this line in the results
        for(var i=0; i<match_object.length; i++) {
          if(item.id == match_object[i].id){
            result = false;
            break;
          }
        }
        match_object.push(item);
        total_matches += 1;
      }
      return result;
  });

  // A Bible reference ("John 3:16-18", "Ps 23") is the first result: its verses, then the songs that cite it (#157)
  const ref = bibleRefIn(text);
  if (ref) {
    matches = [{ bibleRef: ref.text, translation: ref.translation }].concat(matches.slice(0, MAX_SEARCH_RESULTS - 1));
  }
  last_search_results = matches;     // save for future reference

  // format for display
  var count = 0;

  var textmatches = matches.map(function(item) {
      count += 1;
      if (item.bibleRef) {
        return '<div onclick="javascript:void(searchResult(' + count + '));">'
          + '<span class="count">[' + count + ']</span> '
          + '<span class="song">' + escapeText(ref.label) + '</span>: '
          + '<span class="matchline">' + escapeText((Bible.translations().find(t => t.id === ref.translation) || {}).name || ref.translation)
          + ' (' + escapeText(ref.translation) + ')</span></div>'; // "Berean Standard Bible (BSB)", not just BSB
      }
      const search = searchText(item);
      let m = re.exec(search);
      let matchline_start = Math.max(
          search.substring(0,m.index).lastIndexOf('\n') || 0
        , search.substring(0,m.index).lastIndexOf('\0') || 0);
      let matchline_end = m.index + m[1].length + m[2].length;
      const piece = (from, to) => search.substring(from, to).normalize('NFC'); // put back together: "ó" again

      return ('<div onclick="javascript:void(searchResult('+(count)+'));">'
        + '<span class="count">['+count+']</span> '
        + '<span class="song">' + item.doc.title + '</span>: '
        + '<span class="matchline" dir="auto">' + piece(matchline_start, m.index)
        + '<span class="match">' + piece(m.index, m.index + m[1].length) + '</span>'
        + piece(m.index + m[1].length, matchline_end) + '</span></div>');
  });

  // A reference that's started but not right yet ("John 3:99"): say why, above any songs found
  if (!ref && /\d/.test(text) && typingReference() && typeof Bible !== 'undefined') { // not while the book is being typed
    const problem = Bible.parse(text).error;
    if (problem) textmatches.unshift('<div class="count">' + escapeText(problem) + '</div>');
  }
  document.getElementById('searchresults').innerHTML = textmatches.join('\n');
  const infoSpan = document.querySelector('#searchbox > span.info');
  if(infoSpan) infoSpan.textContent = '  showing ' + textmatches.length + ' of ' + total_matches;

}

// A box someone types into (a textarea, a text or number field, an editable part), other than search's own box,
// whose letters and numbers are the keys that work the search
function isTypingBox(el) {
  if (!el || el.id === 'searchinput') return false;
  if (el.isContentEditable || el.nodeName === 'TEXTAREA' || el.nodeName === 'SELECT') return true;
  return el.nodeName === 'INPUT' && !/^(button|checkbox|radio|range|color|file|submit|reset|image)$/i.test(el.type);
}
function isSearching(){
  const searchbox = document.getElementById('searchbox'); // a mirror has none: its status bar is the main window's
  return !!searchbox && searchbox.style.display != 'none';
}

function beginSearch(touch=false){
  document.getElementById('searchbox').style.display = 'block';
  document.body.classList.add('searching'); // (the Search button steps aside)
  if(!touch){
    document.querySelector('#searchbox input').focus();
  }
  document.querySelector('#searchbox input').value = '';
}

function endSearch(){
  const searchbox = document.getElementById('searchbox');
  searchbox.style.display = 'none';
  document.body.classList.remove('searching');
  searchbox.querySelector('input').value = '';
  document.getElementById('searchresults').innerHTML = '';
  stopVerseSearch();
  versePicked = null;
  last_search_results = [];
  const infoSpan = searchbox.querySelector('span.info');
  if(infoSpan) infoSpan.textContent = '';
}

function searchResult(n){
  if(n > last_search_results.length){
    return;
  }
  if (last_search_results[n - 1].verseRef) return pickVerse(last_search_results[n - 1]); // found with v:
  if (last_search_results[n - 1].bibleRef) {
    showPassage(last_search_results[n - 1].bibleRef, last_search_results[n - 1].translation);
    endSearch();
    return;
  }
  current_song = last_search_results[n - 1];
  for(let i = 0; i < window.songbook.songs.length; i++) {
    if(current_song.id == window.songbook.songs[i].id) {
      window.songbook.song_index = i;
      break;
    }
  }
  current_song = last_search_results[n - 1];
  current_song.chunk_index = 0;
  showChunk('first');
  endSearch();
}

function enterPresentation(){
  hideHelp();
  document.body.classList.add("presentation");

  // find the 'current' node if needed
  if(current_song == 0){
    window.songbook.song_index = 0;
    current_song = window.songbook.songs[window.songbook.song_index];
    current_song.chunk_index = 0;
  }
  showChunk('first');
}
function inPresentation(){ return document.body.classList.contains("presentation"); }
function exitPresentation(){ 
  //$("chunk,author,copyright,key,scripture_ref").css({'display':'none'}); // not visible to start -- toggled as needed
  document.body.classList.remove("presentation");
  document.querySelectorAll('stitle').forEach(el => el.style.display = 'block');
  resetText();
}
function scrollTo(domEl){
  window.scroll(0, domEl.getBoundingClientRect().top + window.scrollY);
}
function toggleSongVisible(evt) {
  if(!inPresentation()){
    const elements = this.parentNode.querySelectorAll('chunk,author,copyright,scripture_ref,copyright');
    elements.forEach(el => {
      slideToggle(el, 400); 
    });
  }
}
function showChunk(name) {
  if(inPresentation()){
    resetText();
    noteSung();

    /*
    depending on chunk name, display and format the chunk
    first, last, 1-9, chorus, ending, bridge

    */
    function build_chunk(chunk, song=null) {
      let content = '';

      if(song == null) {
        song = current_song;
      }
      // the part in the words this screen shows, and a second language under it (#90)
      const shown = shownPart(song, song.chunk_index);
      const doc = shown.main.doc;

      if(song.chunk_index == 0){ //no previous chunk
        // the song's details sit together so calm words can move them to a corner
        content += titleHtml(doc.title) + '<div class="song-info">'
                 + '<author>'+doc.authors.join(', ')+'</author>'
                 + '<scripture_ref>'+doc.scripture_ref.join(', ')+'</scripture_ref>'
                 + '<key>'+doc.key+'</key></div>';
      }

      let verse_number = 1;
      for(let chunk_index = 0; chunk_index < song.chunk_index; chunk_index++) {
        if(song.doc.content[chunk_index][0].type == 'verse') {
          verse_number += 1;
        }
      }
      content += '<chunk type="' + chunk[0].type + '"' + (shown.main.lang ? ' lang="' + escapeText(shown.main.lang) + '"' : '') + '>';
      if(chunk[0].type == 'verse'){
        content += '<span data-verse="'+verse_number+'">'+verse_number+':</span>';
      }
      content += linesHtml(shown.main.chunk);
      content += '</chunk>';
      content += secondHtml(shown.second, song.chunk_index == 0);

      if(song.doc.content.length == song.chunk_index + 1){ //last chunk
        content += copyrightHtml(song, shown.used);
      }
      return content;
    }

    part_slide_html = build_chunk(current_song.doc.content[current_song.chunk_index]);
    const view = currentView();
    const slideContent = document.querySelector('#cur_slide .content');
    if (view === 'grid') setTimeout(scrollGrid, drawGrid(slideContent) ? GRID_SLIDE_MS + 20 : 0);
    else slideContent.innerHTML = view === 'whole' ? wholeSongHtml() : part_slide_html;

    //now add the other chunks.
    let pre_chunk;
    let post_chunk;
    let pre_song =  JSON.parse(JSON.stringify(current_song));
    let post_song =  JSON.parse(JSON.stringify(current_song));
    pre_song.chunk_index  -= 1;
    post_song.chunk_index += 1;

    //default, assume it all works!
    pre_chunk = current_song.doc.content[current_song.chunk_index - 1];
    post_chunk = current_song.doc.content[current_song.chunk_index + 1];

    //now check edge cases
    //beginning of a song - need to change pre_chunk and pre_song
    if(current_song.chunk_index == 0) {
      //previous chunk will be an earlier song
      //if beginning of book move to last song
      if(window.songbook.song_index == 0) {
        pre_song = window.songbook.songs[window.songbook.songs.length - 1];
      }
      //go to previous song
      else {
        pre_song = window.songbook.songs[window.songbook.song_index - 1];
      }
      pre_song.chunk_index = pre_song.doc.content.length - 1;
      pre_chunk = pre_song.doc.content[pre_song.chunk_index];
    }
    //we're at the end of the song - need to change post_chunk and post_song
    if(current_song.chunk_index == current_song.doc.content.length - 1) {
      //post chunk will be the next song
      //if end of the book, move to first song
      if(window.songbook.song_index == window.songbook.songs.length - 1){
        post_song = window.songbook.songs[0];
      }
      //move to next song
      else {
        post_song = window.songbook.songs[window.songbook.song_index + 1];
      }
      post_song.chunk_index = 0;
      post_chunk = post_song.doc.content[0];
    }

    document.querySelector('#pre_slide .content').innerHTML = build_chunk(pre_chunk, pre_song);
    document.querySelector('#post_slide .content').innerHTML = build_chunk(post_chunk, post_song);

    var total = current_song.doc.content.length;
    let progress_text = ''
    const space_target = spaceDestination(); // the part Space goes to gets a small marker (#51)
    for(let chunk_index = 0; chunk_index < total; chunk_index++) {
      progress_text += '<div class="'+current_song.doc.content[chunk_index][0].type.replace(/[^a-z]/g,'');
      if(chunk_index < current_song.chunk_index){
        progress_text += ' before';
      } else if(chunk_index == current_song.chunk_index) {
        progress_text += ' current';
      } else {
        progress_text += ' after';
      }
      if (chunk_index === space_target) progress_text += ' space-next';
      progress_text += '"></div>';
    }
    const progress = document.getElementById('progress');
    progress.innerHTML = progress_text;
    progress.classList.toggle('space-next-song', space_target === null); // a finished Bible passage goes on

    scaleText();
    trackSlide(); // what was presented (#158)

    secondary_windows = secondary_windows.filter(win => !win.closed);
    secondary_windows.forEach(updateMirror);
    renderLangRows(); // this song's versions, in the panel (#90)
    hintLanguages(); // and, the first time, a quiet note that it's in other languages too
    noteFollowerMove(); // (#51)
    publishLive();
    if (name !== 'view' && name !== 'live') menuHintDone();
  }
  else {
    const song = chunk.parentNode;
    song.querySelectorAll('chunk').forEach(el => slideToggle(el, 200));
    scrollTo(chunk.parentNode);
  }
}

// ---- Space goes to the part people sing next (#51): verse, chorus, verse, chorus... The arrow keys still go
// in the order the song is written. Each song keeps track of the parts sung in this pass, in order.
let last_shown_song = null;
function noteSung() {
  if (!current_song || !current_song.doc) return;
  if (last_shown_song !== current_song) {
    current_song.sung = new Set();
    current_song.sungOrder = [];
    current_song.cycle = 0;
    last_shown_song = current_song;
  }
  current_song.sung.add(current_song.chunk_index);
  current_song.sungOrder.push(current_song.chunk_index);
}
const choralType = type => type === 'chorus' || type === 'pre-chorus';
// The chorus that goes with a part: the nearest one written above it (a song can have more than one), else the
// first one; with its pre-chorus if one is written right before it. -1 if the song has none.
function chorusFor(types, here) {
  let chorus = -1;
  for (let i = Math.min(here, types.length - 1); i >= 0 && chorus < 0; i--) if (types[i] === 'chorus') chorus = i;
  if (chorus < 0) chorus = types.indexOf('chorus');
  return chorus > 0 && types[chorus - 1] === 'pre-chorus' ? chorus - 1 : chorus;
}
// The part Space goes to in this pass, or null when the pass is finished
function spaceTarget(song = current_song) {
  if (!song || !song.doc || !Array.isArray(song.doc.content)) return null;
  const types = song.doc.content.map(chunk => chunk[0].type);
  const here = song.chunk_index;
  const next = here + 1 < types.length ? here + 1 : null;
  if (song.passage) return next; // Bible verses: in order
  const sung = song.sung || new Set([here]);
  const order = song.sungOrder || [here];
  // the first part not sung yet after the last verse-like part sung (so a part skipped on purpose stays skipped)
  const nextUnsung = () => {
    let from = 0;
    sung.forEach(i => { if (!choralType(types[i]) && i + 1 > from) from = i + 1; });
    for (let i = from; i < types.length; i++) if (!sung.has(i) && !choralType(types[i])) return i;
    return null;
  };
  const type = types[here];
  if (type === 'verse') {
    if (next !== null && (choralType(types[next]) || types[next] === 'final chorus')) return next; // written right after it
    const chorus = chorusFor(types, here);
    if (chorus < 0 || chorus > here) return next; // no chorus yet
    // As many verses go before each chorus as the song has before its first one (verse, verse, chorus: two),
    // and the chorus comes anyway when no verse follows
    const first = types.findIndex(choralType);
    const perChorus = Math.max(1, types.slice(0, first).filter(t => t === 'verse').length);
    let verses = 0;
    for (let i = order.length - 1; i >= 0 && types[order[i]] === 'verse'; i--) verses++;
    if (verses >= perChorus || next === null || types[next] !== 'verse') return chorus;
    return next;
  }
  if (type === 'pre-chorus') { // its chorus: the next one written after it
    const chorus = types.indexOf('chorus', here);
    return chorus >= 0 ? chorus : next;
  }
  if (type === 'chorus') return nextUnsung();
  if (next !== null && !sung.has(next)) return next; // bridge, ending, final chorus, no label...: as written
  if (type === 'bridge') { const chorus = chorusFor(types, here); if (chorus >= 0) return chorus; } // nothing after the bridge: its chorus
  return nextUnsung();
}
// Where c goes: the chorus that goes with this part (with its pre-chorus), or the final chorus once every verse
// has been sung. -1 if the song has no chorus of any kind.
function chorusTarget(song = current_song) {
  if (!song || !song.doc || !Array.isArray(song.doc.content)) return -1;
  const types = song.doc.content.map(chunk => chunk[0].type);
  const sung = song.sung || new Set([song.chunk_index]);
  const finalChorus = types.indexOf('final chorus');
  const versesDone = types.every((type, i) => type !== 'verse' || sung.has(i));
  if (finalChorus >= 0 && versesDone) return finalChorus;
  const chorus = chorusFor(types, song.chunk_index);
  return chorus >= 0 ? chorus : finalChorus;
}
// Where Space goes next, including the first part when a song starts another pass. A finished Bible passage
// still goes on to the next item.
function spaceDestination(song = current_song) {
  if (!song || !song.doc || !Array.isArray(song.doc.content)) return null;
  const target = spaceTarget(song);
  if (target !== null || song.passage || !song.doc.content.length) return target;
  return 0;
}
function spaceNext() {
  if (!inPresentation() || !current_song || !current_song.doc) return;
  if (document.getElementById('pres_title')) return nextChunk(); // the "Presenting" screen: the first song
  const target = spaceTarget();
  if (target === null) {
    if (current_song.passage || !current_song.doc.content.length) return nextSong();
    return restartSong();
  }
  current_song.chunk_index = target;
  showChunk('space');
}
// Start the same song from the beginning with a fresh record of what has been sung. The cycle number tells
// Live followers to clear their record too: the song id and first part alone look like an ordinary move back.
function restartSong() {
  if (!current_song || !current_song.doc || !current_song.doc.content.length) return;
  current_song.chunk_index = 0;
  current_song.sung = new Set();
  current_song.sungOrder = [];
  current_song.cycle = (Number(current_song.cycle) || 0) + 1;
  last_shown_song = current_song;
  showChunk('space');
}

function firstSong(){
  if(! inPresentation()){ // presentation mode only
    return;
  }
  window.songbook.song_index = 0;
  current_song = window.songbook.songs[window.songbook.song_index];
  current_song.chunk_index = 0;
  showChunk('first_song');
}

function lastSong(){
  if(! inPresentation()){ // presentation mode only
    return;
  }
  window.songbook.song_index = window.songbook.songs.length - 1;
  current_song = window.songbook.songs[window.songbook.song_index];
  current_song.chunk_index = 0;
  showChunk('last_song');
}


function nextSong(){
  if(! inPresentation()){ // presentation mode only
    return;
  }
  for(let i = 0; i <= window.songbook.songs.length; i++) {
    if(window.songbook.songs[i].id == current_song.id) {
      if(i == window.songbook.songs.length - 1) {
        window.songbook.song_index = 0;
        current_song = window.songbook.songs[window.songbook.song_index];
      }
      else {
        window.songbook.song_index = i + 1;
        current_song = window.songbook.songs[window.songbook.song_index];
      }
      break
    }
  }
  current_song.chunk_index = 0;
  showChunk('next_song');
}

function nextChunk(){
  if(! inPresentation()){ // presentation mode only
    return;
  }
  if(current_song.chunk_index == current_song.doc.content.length - 1) {
    nextSong();
  }
  else {
    current_song.chunk_index += 1;
    showChunk('next_chunk');  
  }
}

function prevSong(last=false){
  if(! inPresentation()){ // presentation mode only
    return;
  }
  for(let i = 0; i <= window.songbook.songs.length; i++) {
    if(window.songbook.songs[i].id == current_song.id) {
      if(i == 0) {
        window.songbook.song_index = window.songbook.songs.length - 1;
        current_song = window.songbook.songs[window.songbook.song_index];
      }
      else {
        window.songbook.song_index = i - 1;
        current_song = window.songbook.songs[window.songbook.song_index];
      }
      break
    }
  }
  if(last) {
    current_song.chunk_index = current_song.doc.content.length - 1;
  }
  else {
    current_song.chunk_index = 0;
  }
  showChunk('prev_song');
}

function prevChunk(){
  if(!inPresentation()){ // presentation mode only
    return;
  }
  if(current_song.chunk_index == 0) {
    prevSong(true);
  }
  else {
    current_song.chunk_index -= 1;
    showChunk('prev_chunk');  
  }
}

function gotoChorus(){
  if(! inPresentation()){ // presentation mode only
    return;
  }
  const target = chorusTarget();
  if (target < 0) return; // there is no chorus
  current_song.chunk_index = target;
  showChunk('chorus');
}

function gotoBridge(){
  if(! inPresentation()){ // presentation mode only
    return;
  }  // First we look for a chorus type AFTER the current chunk and take the first one
  for(let i = current_song.chunk_index + 1; i < current_song.doc.content.length; i++){
    if(current_song.doc.content[i][0].type == 'bridge'){
      current_song.chunk_index = i;
      return showChunk('bridge');
    }
    if(i == current_song.doc.content.length - 1) {
      i = 0;
    }
    if(i == current_song.chunk_index) {
      break; // there is no bridge
    }
  }
}

function gotoEnding(){
  if(! inPresentation()){ // presentation mode only
    return;
  }
  for(let i = current_song.chunk_index + 1; i < current_song.doc.content.length; i++){
    if(current_song.doc.content[i][0].type == 'ending'){
      current_song.chunk_index = i;
      return showChunk('ending');
    }
    if(i == current_song.doc.content.length - 1) {
      i = 0;
    }
    if(i == current_song.chunk_index) {
      break; // there is no ending
    }
  }
}

function gotoVerse(num){
  if(! inPresentation()){
    return;
  }
  let verse_count = 0;
  for(let i = 0; i < current_song.doc.content.length; i++){
    if(current_song.doc.content[i][0].type == 'verse'){
      verse_count += 1;
      if(verse_count == num) {
        current_song.chunk_index = i;
        return showChunk('verse');
      }
    }
  }
}

function numberHit(num){
  if(isSearching() && typingReference()){
    return; // the number is part of a reference being typed ("John 3:16"), not a pick
  }
  if(isSearching() & num <= MAX_SEARCH_RESULTS){
    searchResult(num)
  }
  else if(inPresentation()){
    gotoVerse(num)
  }
}


function resetText() {
  const slide = document.querySelector('#cur_slide .content').parentElement;
  slide.style.fontSize = "100%";
}

// Whole song (#103): a long song squeezed onto a phone got too small to read. Below this size the song goes to
// one column that scrolls instead: as big as fits the screen's width, never under the floor, never over the top.
const WHOLE_MIN_PX = 18, WHOLE_MAX_PX = 32;
function fitWholeSong(slide, container) {
  if (parseFloat(getComputedStyle(container).fontSize) >= WHOLE_MIN_PX) return; // it all fits at a readable size
  document.body.classList.add('wholescroll', 'fitting'); // (fitting: lines stay whole while measuring)
  let small = 50, big = 1500;
  while (big - small > 10) {
    const percent = (big + small) / 2;
    container.style.fontSize = percent + '%';
    if (slide.scrollWidth > slide.clientWidth) big = percent; else small = percent;
  }
  container.style.fontSize = small + '%';
  const px = parseFloat(getComputedStyle(container).fontSize);
  const want = Math.min(WHOLE_MAX_PX, Math.max(WHOLE_MIN_PX, px));
  container.style.fontSize = (small * want / px) + '%';
  document.body.classList.remove('fitting'); // with chords off, a line too wide for the screen now wraps
  // a part clicked: the song stays where it was (pickPart)
  if (keepWholeScroll !== null) { slide.scrollTop = keepWholeScroll; return; }
  // the part being sung, in the middle of the screen
  const current = container.querySelector('chunk.current');
  const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (current) current.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
}

function scaleText() {
  // reset font to normal size to start
  resetText();
  document.body.classList.remove('wholescroll'); // (fitWholeSong puts it back when a whole song needs it)
  fittedFor = slideBoxSize(); // (fitted again when this changes: refitForSize)
  if (document.body.classList.contains('gridview')) return; // the grid keeps its size and scrolls (#51)
  if(! inPresentation()){
    // do nothing but reset text to 100%
    return;
  }

  // A set size (the style's, #169): the words are smaller and stop at a set size; and the style may put them in
  // the middle, up and down (not the "Presenting" start screen: it keeps its own look whatever the style)
  const body = document.body, ownLook = body.classList.contains('wholesong') || !!document.getElementById('pres_title');
  const calm = body.classList.contains('calm-words') && !ownLook, middle = body.classList.contains('words-middle') && !ownLook;
  document.querySelectorAll('.slide').forEach(slide => {
    const container = slide.querySelector(".content");
    container.style.marginTop = '';

    var small     = 50;
    var big       = 1500;
    var percent   = (big + small) / 2;

    while(big - small > 10) { // iterate till we get within 10% of ideal
      container.style.fontSize = percent + "%";

      if(overflows(slide)){ // too big
        big = percent;
      }
      else {
        small = percent;
      }

      percent = (big + small) / 2;
    }
    container.style.fontSize = (percent - 10) + "%";


    if(overflows(slide)){ // too big
      container.style.fontSize = small + "%";
    }

    if (slide.id === 'cur_slide' && document.body.classList.contains('wholesong')) fitWholeSong(slide, container);

    if (calm) {
      // a fifth smaller than filling the screen, and a line of words at most a tenth of the screen tall
      // (the style's sizes, #169: calmSize and calmCap, 82% and a tenth of the screen to start)
      const share = (Number(styleNow.values.calmSize) || 82) / 100;
      const cap = window.innerHeight * (Number(styleNow.values.calmCap) || 10) / 100, px = parseFloat(getComputedStyle(container).fontSize) * share;
      container.style.fontSize = (parseFloat(container.style.fontSize) * share * Math.min(1, cap / px)) + '%';
    }
    if (middle) {
      const pad = parseFloat(getComputedStyle(slide).paddingTop) || 0;
      container.style.marginTop = Math.max(0, (slide.clientHeight - container.offsetHeight) / 2 - pad) + 'px';
    }

    //console.log('Ending font', container.css("font-size"));
    //console.log('c:', container_width(), container, 'w:', $(window).width());

  });
}

function togglePresentation() {
  if(isSearching()) {
    return;
  }
  else if(inPresentation()){
    exitPresentation();
  }
  else {
    enterPresentation();
  }
}

// Esc closes what's open. With nothing open it leaves the presentation, but only on a second Esc within a few
// seconds, so one stray key never takes the words off the screen in a service.
let leaveArmedAt = 0;
function escapeAction() {
  const help = document.getElementById('help'), suggest = document.getElementById('suggestBox');
  const open = (help && help.style.display !== 'none') || !!document.getElementById('report') || isSearching()
    || (suggest && !suggest.hidden);
  hideHelp();
  hideReport();
  if(isSearching()){
    endSearch();
  }
  if (open || !canLeave()) return;
  if (Date.now() - leaveArmedAt < 2500) { leavePresentation(); return; }
  leaveArmedAt = Date.now();
  showLeaveHint();
}
// Leaving: back to the songbook in the app. Only a presentation opened in the app's page can (not a mirror, a
// phone following, or a saved file).
function canLeave() {
  try { return window.parent !== window && /\?present/.test(window.parent.location.hash); } catch (err) { return false; }
}
// yCanta's own Help, on presenting: it opens over the presentation in the app's page, which holds it
function openAppHelp() {
  hideHelp();
  try { window.parent.openHelp('present'); } catch (err) { /* not in the app's page */ }
}
function leavePresentation() {
  if (!canLeave()) return;
  window.parent.location.hash = window.parent.location.hash.replace(/\?present.*$/, '');
}
function showLeaveHint() {
  let hint = document.getElementById('leaveHint');
  if (!hint) {
    document.body.insertAdjacentHTML('beforeend', '<div id="leaveHint" role="status">Press Esc again to leave</div>');
    hint = document.getElementById('leaveHint');
  }
  hint.classList.add('show');
  clearTimeout(showLeaveHint.timer);
  showLeaveHint.timer = setTimeout(() => hint.classList.remove('show'), 2500);
}

const MOVE_KEYS = new Set([' ', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'PageDown', 'PageUp', '>', '.', '<', ',', 'Home', 'End', 'c', 'b', 'e',
  '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'Enter']);
const SCROLL_KEYS = new Set([' ', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End']);
function processKey(e){
  if (e.target && e.target.closest && e.target.closest('#suggestBox')) return; // typing a suggestion, not keys
  // a question card is open (Delete, Replace): keys are for it, not the slides behind it (it handles Esc itself)
  if (document.getElementById('askBox')) return;
  if (isTypingBox(e.target) && e.key !== 'Escape') return; // typing in the Menu (custom CSS, a name, a number), not keys
  if (e.target && e.target.classList && e.target.classList.contains('sug-find')) { // Find it on the card (#168)
    if (e.key === 'Escape') closeFindIt(e.target.dataset.id);
    return;
  }
  // the arrows move between the choices on the card or in the Menu (its tabs, the view, the background), not the slides
  if (e.target && e.target.closest && e.target.closest('#sugCard, #help') && e.target.type === 'radio' && /^Arrow/.test(e.key)) return;
  // A held key counts as one press (#51): holding an arrow or Space used to run on through the songs
  if (e.repeat && !isSearching() && MOVE_KEYS.has(e.key)) { e.preventDefault(); return; } 
  //console.log("key: '" + e.key +"'", "originalEvent.key: '" + e.originalEvent.key + "'", e);
  key = e.key;
  // Space or Enter on a box or button in the list or the help works it, and doesn't change the slide
  if ((key == ' ' || key == 'Enter') && e.target.closest && e.target.closest('#report, #help, #sugCard, #askBox')) {
    return;
  }
  if((key == '/' || key == 's') & !isSearching()) {
    e.preventDefault()
  }

  // TODO: workaround breaks firefox which the INPUT field has focus
  // disabling workaround for now, I think it will work as-is on chrome mobile with a bluetooth keyboard
  // mobile needs a bunch of work before it works well for presentations anyways
  //if(e.target.nodeName =='INPUT') {  //workaround for chrome mobile which decided not implement keydown.
  //  console.log('switching to:', e.data);
  //  key = e.data;
  //}

  //console.log("key: '" + key +"'", e);

  // A verse found with v: picked by its number or Enter: its reference goes in the box, and the key isn't
  // typed after it ("Psalm 23:21")
  if (e.type === 'keydown' && isSearching() && last_search_results.some(hit => hit.verseRef)
    && (key === 'Enter' || (/^[1-9]$/.test(key) && Number(key) <= last_search_results.length))) e.preventDefault();

  if(key in presentation_key_map){
  //  console.log("Presentation map function: ", presentation_key_map[key])
    // The key moves the slides, so the browser mustn't also scroll: in Grid, Space scrolled the page down a
    // screen as well as moving to the next part
    if (SCROLL_KEYS.has(key) && !isSearching()) e.preventDefault();
    presentation_key_map[key][0](); // call the right function
  }
  //else {
  //  console.log("Key '"+key+"' not in presentation map");
  //}

  if(isSearching()){ 
    setTimeout(searchDatabase, 10);
  } 
}

function makeDraggable() {
  let startx = 0;
  let starty = 0;
  let dist = 0;
  let disty = 0;
  let width = 0;
  let height = 0;

  document.body.addEventListener('touchstart', function(e) {
    //e.preventDefault();
    // a button (Next tapped twice, say) is a button, not a double tap that opens the search or a swipe
    if (e.target.closest && e.target.closest('button')) { startx = 0; return; }
    var touchobj = e.changedTouches[0]; // reference first touch point (ie: first finger)
    startx = parseInt(touchobj.clientX);
    starty = parseInt(touchobj.clientY);
    width = document.getElementById('cur_slide').offsetWidth; // get x position of touch point relative to left edge of browser
    height = document.getElementById('cur_slide').offsetHeight; // get x position of touch point relative to left edge of browser

    if(!tappedTwice) {
      tappedTwice = true;
      setTimeout( function() { tappedTwice = false; }, 300 );
      return false;
    }
    //action on double tap goes below
    if(tappedTwice) {
      if(isSearching()){
        endSearch();
      }
      else {
        beginSearch(true);
      }
      hideHelp();
    }

  }, {passive: false});

  document.getElementById('slides').addEventListener('touchmove', function(e){
    if (document.body.classList.contains('gridview')) { startx = 0; return; } // the grid scrolls (#51)
    // a whole song that scrolls (#103): up and down scrolls it, side to side still changes the part
    // (not held back until it's clear which way: holding back the first move stops the scroll for good)
    if (document.body.classList.contains('wholescroll')) {
      if (!startx) return;
      const t = e.changedTouches[0], dx = Math.abs(t.clientX - startx), dy = Math.abs(t.clientY - starty);
      if (dx < 8 && dy < 8) return;
      if (dy > dx) { startx = 0; return; }
    }
    e.preventDefault();

    if(startx){
      var touchobj = e.changedTouches[0]; // reference first touch point for this event
      var dist = parseInt(touchobj.clientX) - startx;
      var disty = parseInt(touchobj.clientY) - starty;
      let cur_slide = document.getElementById('cur_slide');
      let pre_slide = document.getElementById('pre_slide');
      let post_slide = document.getElementById('post_slide');

      cur_slide.style.transform = 'translateX('+dist+'px)';
      cur_slide.style.transition = '0s';
      pre_slide.style.transform = 'translateX(calc('+dist+'px - 100%))'; // + 'translateY('+ (25 - dist/16) + '%) rotateZ(-' + (22.5 - dist/16) + 'deg)';
      pre_slide.style.transition = '0s';
      post_slide.style.transform = 'translateX(calc('+dist+'px + 100%))'; // +  'translateY('+ (25 + dist/16) + '%) rotateZ(' + (22.5 + dist/16)+'deg)';
      post_slide.style.transition = '0s';
    }
  }, false);

  document.getElementById('slides').addEventListener('touchend', function(e){
    var touchobj = e.changedTouches[0]; // reference first touch point for this event
    var dist = startx - parseInt(touchobj.clientX);
    var disty = Math.abs(parseInt(touchobj.clientY) - starty);

    // Whole song: a swipe goes to the next or previous song, since every part is on screen already (the keys
    // still go part by part). The song slides off the way it was swiped, and the new one slides in from the
    // other side: from the right for the next song, from the left for the one before.
    if (startx && document.body.classList.contains('wholesong') && Math.abs(dist) > 100) {
      e.preventDefault();
      const dir = dist > 0 ? 1 : -1, slide = document.getElementById('cur_slide');
      slide.style.transition = 'transform .18s ease-in';
      slide.style.transform = 'translateX(' + (-dir * 100) + '%)';
      setTimeout(() => {
        if (dir > 0) nextSong(); else prevSong();
        slide.style.transition = 'none';
        slide.style.transform = 'translateX(' + (dir * 100) + '%)';
        slide.getBoundingClientRect(); // (start the slide-in from there)
        slide.style.transition = 'transform .22s ease-out';
        slide.style.transform = 'translateX(0)';
        setTimeout(() => slide.removeAttribute('style'), 260);
      }, 180);
      return;
    }

    document.querySelectorAll('.slide').forEach(el => el.removeAttribute('style'));
    document.getElementById('cur_slide').style.removeProperty('transition');
    if (!startx) return; // the touch scrolled the grid or a whole song, so it doesn't change the part
    if (document.body.classList.contains('wholesong')) return; // a short swipe: the song goes back in place

    if(dist > 100 ){ //make sure that distance isn't just accidental
      const preSlide = document.getElementById('pre_slide');
      preSlide.parentNode.removeChild(preSlide);
      document.getElementById('cur_slide').id = 'pre_slide';
      document.getElementById('post_slide').id = 'cur_slide';
      const newPostSlide = document.createElement('div');
      newPostSlide.id = 'post_slide';
      newPostSlide.className = 'slide';
      newPostSlide.innerHTML = '<div class="content"></div>';
      document.getElementById('cur_slide').insertAdjacentElement('afterend', newPostSlide);

      nextChunk();
      e.preventDefault(); 
    }
    else if(dist < -100){
      const postSlide = document.getElementById('post_slide');
      postSlide.parentNode.removeChild(postSlide);
      document.getElementById('cur_slide').id = 'post_slide';
      document.getElementById('pre_slide').id = 'cur_slide';
      const newPreSlide = document.createElement('div');
      newPreSlide.id = 'pre_slide';
      newPreSlide.className = 'slide';
      newPreSlide.innerHTML = '<div class="content"></div>';
      document.getElementById('cur_slide').insertAdjacentElement('beforebegin', newPreSlide);

      prevChunk();
      e.preventDefault();
    }
  }, false); 
}

// ---- Backgrounds (#51). A picture is shrunk once to about this screen's size and held as a short file link
// (a giant text copy of it in a style setting made every slide change slow). Pictures are remembered on this
// device. Mirrors show the main window's pictures unless set to none (from the main window's panel).
//   back  the background: drifts slowly all the time, and moves left to right through each song
//   still a picture that stays put
//   front a picture over the words (use one with see-through parts); it moves a little more, for depth
// Progress through the song moves the pictures left to right on a soft spring whose rest point slides slowly
// during each part, so nothing jumps or speeds up at the moment a part changes.
const PICTURES = ['back', 'still', 'front'];
const pictureBlobs = {}, pictureUrls = {};
const pictureDark = {}; // back/still/front: true (dark) or false (light), or null when it can't be read
const pictureDarkCache = new WeakMap(); // each file's answer, once measured
let picturesPick = 0; // the newest choosePictures() wins if an older one is still loading
let motionLevel = 1; // 0 off, 1 gentle, 2 lively: the style's (applyStyle); this device's pick is one of its changes (#169)

function pictureStore(mode, work) {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return resolve(null);
    const open = indexedDB.open('yCantaPresentation', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('pictures');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('pictures', mode);
      const request = work(tx.objectStore('pictures'));
      tx.oncomplete = () => { open.result.close(); resolve(request && request.result); };
      tx.onerror = () => { open.result.close(); reject(tx.error); };
    };
  });
}
// Shrink a picture once to about this screen's size: a full phone photo is far bigger than any screen needs
async function shrinkPicture(file, which) {
  const bitmap = await createImageBitmap(file);
  const most = Math.min(2560, Math.round(Math.max(screen.width, screen.height) * (window.devicePixelRatio || 1) * 1.2));
  const scale = Math.min(1, most / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close && bitmap.close();
  // the front picture keeps its see-through parts
  return new Promise(resolve => canvas.toBlob(resolve, which === 'front' ? 'image/png' : 'image/jpeg', 0.88));
}
// Whether a picture is dark overall: draw it tiny (the downscale is the blur) and average the pixels that are
// not see-through. The answer picks "Usual" word colors, the veil, the corner buttons and the search bar (#169).
async function pictureDarkness(blob) {
  if (!blob) return null;
  if (pictureDarkCache.has(blob)) return pictureDarkCache.get(blob);
  let answer = null;
  try {
    let source;
    try {
      source = await createImageBitmap(blob);
    } catch (err) { // an SVG is not always a bitmap; let an <img> read it
      const url = URL.createObjectURL(blob);
      try {
        source = await new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = url;
        });
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    }
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, 32, 32);
    if (source.close) source.close();
    const data = ctx.getImageData(0, 0, 32, 32).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 16) continue; // see-through parts take the screen color, which the style already covers
      r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
    }
    if (n) {
      const hex = '#' + [r, g, b].map(value => Math.round(value / n).toString(16).padStart(2, '0')).join('');
      answer = readableOn(hex) === '#ffffff'; // white words read better, so the picture is dark
    }
  } catch (err) { answer = null; }
  pictureDarkCache.set(blob, answer);
  return answer;
}
// A picture added under Backgrounds (#169): a church admin's goes in the church's pictures, for every device and
// for the style when they save it; anyone else's stays on this device. An SVG is small and sharp as it is.
async function pickPicture(which, input) {
  const file = input.files && input.files[0];
  if (!file) return;
  const row = input.closest('.picture-row');
  try {
    if (isChurchAdmin() && appHost()) {
      setTweak(which + 'Picture', await addLibraryPicture(which, file), false);
    } else {
      const blob = file.type === 'image/svg+xml' ? new Blob([cleanSvg(await file.text())], { type: 'image/svg+xml' }) : await shrinkPicture(file, which);
      devicePictures[which] = blob;
      pictureStore('readwrite', store => store.put(blob, which)).catch(err => console.error('Backgrounds:', err));
      setTweak(which + 'Picture', '', false); // this device's own
      await choosePictures();
    }
  } catch (err) {
    panelProblem(row, "Couldn't use that picture: " + (err.reason || err.message));
  }
  input.value = '';
  if (!screenBg) setBackground('picture'); // a picture just added shows here, unless a drawing is picked
  await choosePictures(); // measure it before the screen is drawn again
  renderPictures();
}
// One of the church's pictures picked, or None, or this device's own ('')
function pickLibraryPicture(which, value) {
  setTweak(which + 'Picture', value, false);
  renderPictures();
}
// This device's own picture, forgotten
function clearPicture(which) {
  delete devicePictures[which];
  pictureStore('readwrite', store => store.delete(which)).catch(() => {});
  choosePictures();
}
// This device's own pictures, from before styles (#169), when the presentation starts; then the style's
async function loadPictures() {
  try {
    for (const which of PICTURES) {
      const blob = await pictureStore('readonly', store => store.get(which));
      if (blob) devicePictures[which] = blob;
    }
  } catch (err) { /* no storage here (a downloaded file, a private window) */ }
  // a device from before with pictures and no background picked showed its pictures, with the words centered at
  // a set size: it still does (setBackground moves the words to Calm's layout, as with any background)
  if (legacyNoBgChoice && !screenBg && PICTURES.some(which => devicePictures[which])) setBackground('picture');
  legacyNoBgChoice = false;
  await choosePictures();
}
function applyPictures() {
  PICTURES.forEach(which => {
    const had = pictureUrls[which];
    pictureUrls[which] = pictureBlobs[which] ? URL.createObjectURL(pictureBlobs[which]) : '';
    if (had) setTimeout(() => URL.revokeObjectURL(had), 5000); // mirrors switch to the new one first
  });
  if (!isFollower()) showBackground(window, screenBg || '');
  secondary_windows.filter(win => !win.closed).forEach(pictureMirror);
  renderPictures();
}
// A screen's background: the pictures, a drawing, or nothing; on this page or a mirror's
function showBackground(win, choice) {
  const urls = choice === 'picture' ? pictureUrls : {};
  let dark = null;
  if (choice === 'picture') { // the still picture covers the back one; front is over the words, so it doesn't count
    const which = urls.still ? 'still' : urls.back ? 'back' : '';
    if (which && typeof pictureDark[which] === 'boolean') dark = pictureDark[which];
  }
  showPictures(win.document, urls, dark);
  if (win.applyArt) win.applyArt(ART[choice] ? choice : '');
}
function mirrorBackground(win) { return win.mirrorBg === undefined || win.mirrorBg === 'same' ? (screenBg || '') : win.mirrorBg; }
// Put pictures on a page: this one, or a mirror
function showPictures(doc, urls, dark) {
  const set = (id, url) => { const el = doc.getElementById(id); if (el) el.style.backgroundImage = url ? 'url("' + url + '")' : 'none'; };
  set('bdBack', urls.back);
  set('bdStill', urls.still);
  set('bdFrontPic', urls.front);
  const win = doc.defaultView;
  if (win) {
    win.picturesHere = { back: !!urls.back, still: !!urls.still };
    win.pictureDarkNow = typeof dark === 'boolean' ? dark : null; // whether the picture behind the words is dark
  }
  doc.body.classList.toggle('has-front', !!urls.front);
  if (win && win.backdropClass) win.backdropClass();
}
function pictureMirror(win) {
  try { showBackground(win, mirrorBackground(win)); } catch (err) { /* closed */ }
}
// The background layer shows for a picture or a drawing; the motion starts when it does
window.picturesHere = {}; let artShown = '';
function backdropClass() {
  const body = document.body;
  body.classList.toggle('has-backdrop', !!(window.picturesHere.back || window.picturesHere.still || artShown));
  if (styleClasses()) scaleText(); // (the style's classes, #169)
  startBackdrop();
}

// ---- Built-in drawings (#133): line art that draws itself in as the song goes on, over a soft color field.
// The lines glow, and two faint echo lines dance a little around them (with the Motion setting). Drawings
// stay low and at the edges, and fade to a third where the words are. On by choice only (None to start).
// Each is a 160 x 90 picture: c the line color, hi and lo the color field's top and bottom, p the lines in
// the order they draw.
const ART = {
  mountains: { label: 'Mountains', c: '#FAC775', hi: '#1a1410', lo: '#633806',
    p: ['M0 82 L30 60 L46 72 L70 52 L96 76 L118 62 L160 80', 'M136 20 m-8 0 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0', 'M0 87 C40 84 120 90 160 86'] },
  waves: { label: 'Waves', c: '#85B7EB', hi: '#0b1420', lo: '#0C447C',
    p: ['M24 16 m-6 0 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0', 'M0 68 C20 61 40 75 60 68 S100 61 120 68 S150 75 160 68',
      'M0 76 C20 69 40 83 60 76 S100 69 120 76 S150 83 160 76', 'M0 84 C20 77 40 91 60 84 S100 77 120 84 S150 91 160 84'] },
  tree: { label: 'Tree', c: '#97C459', hi: '#0f160b', lo: '#27500A',
    p: ['M0 86 C50 80 110 80 160 86', 'M138 84 L138 56', 'M138 68 L127 58 M138 63 L149 53',
      'M124 54 C116 40 128 28 138 31 C150 25 164 38 154 52 C160 60 146 64 138 58 C131 64 117 62 124 54'] },
  cross: { label: 'Cross', c: '#F0997B', hi: '#1a100c', lo: '#712B13',
    p: ['M0 89 C50 77 110 77 160 89', 'M80 64 L80 84 M73 69 L87 69', 'M80 60 L80 56 M88 63 L92 59 M72 63 L68 59 M90 69 L96 69 M70 69 L64 69'] },
};
const ART_ECHOES = [1.07, 1.15]; // each echo's size around the bottom middle, before it dances
// Each screen's background: '' none, 'picture' (the pictures under Backgrounds), or a drawing. This screen's is
// remembered on the device; each mirror has its own ('same' as this screen, to start); a phone following shows
// the drawing on the main screen of the person sharing, or one of its own.
const bgChoice = value => value === 'picture' || ART[value] ? value : '';
let screenBg = ''; // the style's background (applyStyle): this device's pick is one of its changes (#169)
let followBg = 'same', leaderArt = ''; // a phone following: its own choice, and the leader's drawing
try { const saved = localStorage.getItem('yCantaFollowBackground'); if (saved === '' || ART[saved]) followBg = saved; } catch (err) { /* private window */ }
const sharedArt = () => ART[screenBg] ? screenBg : ''; // what phones following are told
// art: the drawing on this page. x is how much is drawn (0 to 1), pulled toward the song's place by the same
// soft spring as the pictures; a new song fades the lines out, then starts drawing again.
const art = { key: null, x: 0, v: 0, rest: 0, fade: 0, resetting: false, drawn: -1, L: [], T: 1, box: null, ctm: null };
function applyArt(name) {
  name = ART[name] ? name : '';
  const svg = document.getElementById('bdArt');
  if (!svg) return;
  if (name !== artShown) {
    artShown = name;
    document.body.classList.toggle('has-art', !!name);
    if (name) {
      const d = ART[name];
      const paths = d.p.map(s => '<path d="' + s + '"/>').join('');
      svg.setAttribute('viewBox', '0 0 160 90');
      svg.style.background = 'linear-gradient(to bottom, ' + d.hi + ', ' + d.lo + ')';
      svg.innerHTML = '<defs><filter id="artBlur" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur id="artBlurSize" stdDeviation="2"/></filter>'
        + '<filter id="artSoft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur id="artSoftSize" stdDeviation="6"/></filter>'
        + '<mask id="artMask" maskUnits="userSpaceOnUse" x="-2000" y="-2000" width="4160" height="4090">'
        + '<rect x="-2000" y="-2000" width="4160" height="4090" fill="white"/><rect id="artHole" fill="#555" filter="url(#artSoft)" width="0" height="0"/></mask></defs>'
        + '<g mask="url(#artMask)" fill="none" stroke="' + d.c + '" stroke-linecap="round" stroke-linejoin="round">'
        + '<g class="art-echoes">' + ART_ECHOES.map((s, j) => '<g data-s="' + s + '" opacity="' + (.32 - .14 * j) + '">' + paths + '</g>').join('') + '</g>'
        + '<g class="art-glow" filter="url(#artBlur)" opacity=".55">' + paths + '</g>'
        + '<g class="art-main">' + paths + '</g></g>';
      art.L = [...svg.querySelectorAll('.art-main path')].map(p => p.getTotalLength());
      art.T = art.L.reduce((a, b) => a + b, 0) || 1;
      art.drawn = -1;
      art.key = null; // start drawing this song from the beginning
      art.sizeKey = null; // new lines: give them their widths
      artSize();
    } else {
      svg.innerHTML = '';
    }
  }
  backdropClass();
}
// Line widths in screen pixels, whatever the screen; the drawing sits on the bottom, sized to the width on a
// tall screen (a phone) and to the height on a wide one, so nothing important is cut off
function artSize() {
  const svg = document.getElementById('bdArt');
  if (!svg || !artShown) return;
  const fit = window.innerWidth / Math.max(1, window.innerHeight) < 16 / 9 ? 'xMidYMax meet' : 'xMidYMax slice';
  if (svg.getAttribute('preserveAspectRatio') !== fit) svg.setAttribute('preserveAspectRatio', fit);
  if (!svg.getBoundingClientRect().width) return; // hidden: no size yet (it is checked again while showing)
  const ctm = svg.getScreenCTM();
  if (!ctm || !ctm.a) return;
  const sizeKey = ctm.a.toFixed(4) + ',' + ctm.e.toFixed(1) + ',' + ctm.f.toFixed(1);
  art.ctm = ctm;
  if (art.sizeKey === sizeKey) return; // nothing changed: leave the lines (and their glow) as they are
  art.sizeKey = sizeKey;
  const px = Math.max(2.5, window.innerWidth / 480) / ctm.a; // the main line, about 4px on a 1920 screen
  svg.querySelector('.art-main').setAttribute('stroke-width', px.toFixed(3));
  svg.querySelector('.art-glow').setAttribute('stroke-width', (px * 3).toFixed(3));
  svg.querySelector('.art-echoes').setAttribute('stroke-width', (px * .55).toFixed(3));
  svg.querySelector('#artBlurSize').setAttribute('stdDeviation', (px * 1.6).toFixed(3));
  svg.querySelector('#artSoftSize').setAttribute('stdDeviation', (px * 4).toFixed(3));
}
window.addEventListener('resize', () => { clearTimeout(art.sizeTimer); art.sizeTimer = setTimeout(artSize, 150); });
// The box the words take up on screen (padded), or the whole screen for Whole song and Grid
function wordsBox() {
  if (document.body.classList.contains('wholesong') || document.body.classList.contains('gridview')) {
    return { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight };
  }
  const content = document.querySelector('#cur_slide .content');
  if (!content || !content.textContent.trim()) return null;
  // the letters themselves: each line is a full-width block, so measure its text, not its box
  const range = document.createRange(), walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.nodeValue.trim()) continue;
    range.selectNodeContents(node);
    const r = range.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    left = Math.min(left, r.left); top = Math.min(top, r.top); right = Math.max(right, r.right); bottom = Math.max(bottom, r.bottom);
  }
  if (!(right > left)) return null;
  const pad = Math.min(window.innerWidth, window.innerHeight) * .05;
  return { x: left - pad, y: top - pad, w: right - left + pad * 2, h: bottom - top + pad * 2 };
}
// This screen's Background choice in the panel
function setBackground(value) {
  if (isFollower()) {
    followBg = value === 'same' || ART[value] ? value : '';
    try { localStorage.setItem('yCantaFollowBackground', followBg === 'same' ? 'same' : followBg); } catch (err) { /* private window */ }
    document.querySelectorAll('input[name="screenBg"]').forEach(box => { box.checked = box.value === followBg; });
    applyArt(followBg === 'same' ? leaderArt : followBg);
    return;
  }
  // one of this device's changes to the style (#169): applyStyle shows it here, on the mirrors set to Same as
  // main, and to phones following (its drawing). On a style that fills the screen, the words move to Calm's
  // layout so the background shows (as a background did before styles), and back again with None.
  const bg = bgChoice(value), calm = BUILT_IN_STYLES.calm.values, base = resolveStyle(pickedStyle(), {}).values;
  if (bg && styleNow.values.size === 'fill') CALM_LAYOUT.forEach(key => putTweak(key, calm[key]));
  else if (!bg && base.size === 'fill' && CALM_LAYOUT.every(key => stylePrefs.tweaks[key] === calm[key] || base[key] === calm[key])) CALM_LAYOUT.forEach(key => putTweak(key, base[key]));
  setTweak('background', bg);
}
// The panel's Backgrounds section: which pictures are in use
function renderPictures() {
  PICTURES.forEach(which => {
    const row = document.getElementById('picture-' + which);
    if (!row) return;
    // the church's pictures (#169), None, and this device's own if it has one
    const pick = styleNow.values[which + 'Picture'] || '', own = !!devicePictures[which];
    const options = (own ? [['', "This device's own"]] : []).concat([['none', 'None']], libraryPictures.map(pic => [pic.id, pic.name]));
    const value = pick === '' && !own ? 'none' : pick;
    row.querySelector('.picture-choice').innerHTML = options.map(([id, name]) => '<option value="' + escapeText(id) + '"'
      + (id === value ? ' selected' : '') + '>' + escapeText(name) + '</option>').join('');
    row.querySelector('.picture-remove').hidden = !own;
  });
  // pictures load after the panel can be made: open its sections for the ones in use (never closes them)
  const section = document.getElementById('helpBackgrounds');
  if (section && PICTURES.some(which => pictureBlobs[which])) section.open = true;
  const more = section && section.querySelector('details.more');
  if (more && (pictureBlobs.still || pictureBlobs.front)) more.open = true;
}
function setMotion(level) {
  setTweak('motion', Number(level), false); // one of this device's changes to the style (#169): applyStyle shows it everywhere
}

// The motion: drift on its own time, plus a spring that carries the pictures left to right through the song.
//   rest  where the spring wants to be; it slides toward this part's spot at about one part per SETTLE
//   pan   where the pictures are (0 = start of the song, 1 = end), pulled toward rest by a critically damped
//         spring, so it starts and stops softly and never overshoots
const SETTLE = 5; // seconds for the spring to catch up
const PAN_BACK = .04, PAN_FRONT = .06; // how far each picture travels each side of center, as a share of screen width
const motion = { running: false, last: 0, clock: 0, rest: 0, pan: 0, speed: 0, seed: Array.from({ length: 40 }, () => Math.random() * Math.PI * 2) };
const wave = (t, k) => Math.sin(t * .071 + motion.seed[k]) * .5 + Math.sin(t * .113 + motion.seed[k + 1]) * .3 + Math.sin(t * .0237 + motion.seed[k + 2]) * .2;
// How many parts a song has in the order people sing it (Space from the first part to the end)
function sungLength(song) {
  const key = song.id + ':' + song.doc.content.length;
  if (song.sungLengthKey === key) return song.sungLength;
  const walk = { doc: song.doc, passage: song.passage, chunk_index: 0, sung: new Set([0]), sungOrder: [0] };
  let count = 1;
  for (let guard = 0; guard < 80; guard++) {
    const next = spaceTarget(walk);
    if (next === null) break;
    walk.chunk_index = next; walk.sung.add(next); walk.sungOrder.push(next);
    count++;
  }
  song.sungLengthKey = key;
  song.sungLength = count;
  return count;
}
// Where the presentation is in the song, 0 to 1. It never goes back within a pass: going back to the chorus
// is still going on through that pass. It is the larger of the parts shown so far against the parts people
// sing, and where the part is written (so the final chorus key jumps ahead). A mirror is told by its main
// window; a phone following works it out from what it shows.
let progressBest = { key: null, p: 0 };
function songPlace() {
  if (window.mirrorProgress) return window.mirrorProgress;
  if (!current_song || !current_song.doc || !window.songbook || document.getElementById('pres_title')) return { key: 'title', song: 0, step: .25 };
  const key = window.songbook.song_index + ':' + current_song.id + ':' + (Number(current_song.cycle) || 0);
  const parts = current_song.doc.content.length, total = sungLength(current_song);
  const order = current_song.sungOrder && current_song.sungOrder.length ? current_song.sungOrder : [current_song.chunk_index];
  const shown = order.filter((part, i) => i === 0 || part !== order[i - 1]).length;
  let p = Math.min(1, Math.max(total > 1 ? (shown - 1) / (total - 1) : 1, parts > 1 ? current_song.chunk_index / (parts - 1) : 1));
  if (progressBest.key === key) p = Math.max(p, progressBest.p);
  progressBest = { key, p };
  return { key, song: p, step: 1 / Math.max(1, total - 1) };
}
// A soft spring toward a place: the rest point moves at a steady pace for a normal part change; a big jump
// goes faster at first so it is not still drifting back halfway through the next song
function springStep(s, dt, target, step) {
  const gap = target - s.rest;
  const pace = Math.max(step, Math.abs(gap)) / (SETTLE * .9);
  s.rest += Math.sign(gap) * Math.min(Math.abs(gap), pace * dt);
  const w = 4.7 / SETTLE;
  s.v += (w * w * (s.rest - s.x) - 2 * w * s.v) * dt;
  s.x += s.v * dt;
}
const panSpring = { x: 0, v: 0, rest: 0 };
// The drawing: drawn as far as the song has gone (a little at the first part), its echoes dancing, and the
// lines faded where the words are
function artFrame(dt, place, dance, t) {
  const svg = document.getElementById('bdArt');
  if (!svg || !artShown || !art.L.length) return;
  if (!art.ctm) artSize();
  if (place.key !== art.key) { art.key = place.key; art.resetting = true; }
  if (art.resetting) { // a new song: the lines fade out, then draw again from the start
    art.fade -= dt / .6;
    if (art.fade <= 0) { art.fade = 0; art.x = art.v = art.rest = 0; art.resetting = false; }
  } else {
    art.fade = Math.min(1, art.fade + dt / .8);
    for (let i = 0; i < 4; i++) springStep(art, dt / 4, .12 + .88 * place.song, place.step * .88);
  }
  svg.querySelector('[mask]').setAttribute('opacity', art.fade.toFixed(3));
  const lengths = lag => {
    let left = Math.max(0, art.x - lag) * art.T;
    return art.L.map(len => { const n = Math.max(0, Math.min(len, left)); left -= len; return n; });
  };
  if (Math.abs(art.x - art.drawn) > .0004) {
    art.drawn = art.x;
    // a line not started yet is hidden: a round line end on no length still draws a dot
    const draw = (path, len) => {
      path.setAttribute('stroke-dasharray', len.toFixed(2) + ' 9999');
      path.setAttribute('visibility', len > .01 ? 'visible' : 'hidden');
    };
    const now = lengths(0);
    svg.querySelectorAll('.art-main path, .art-glow path').forEach((path, i) => draw(path, now[i % now.length]));
    svg.querySelectorAll('.art-echoes > g').forEach((echo, j) => {
      const behind = lengths(.05 * (j + 1));
      echo.querySelectorAll('path').forEach((path, i) => draw(path, behind[i]));
    });
  }
  // each echo slowly swells, shrinks and sways on its own uneven rhythm; the main line never moves
  svg.querySelectorAll('.art-echoes > g').forEach((echo, j) => {
    const size = 1 + (Number(echo.dataset.s) - 1) * (1 + dance * .35 * wave(t * 5.8, 13 + j * 6));
    const sway = dance * .8 * wave(t * 4.6, 16 + j * 6);
    echo.setAttribute('transform', 'translate(' + (80 + sway).toFixed(2) + ' 90) scale(' + size.toFixed(4) + ') translate(-80 -90)');
  });
}
// The words' box: the dark layer sits on it and the drawing fades under it. Measured a few times a second
// (the words change size with each part) and eased, so nothing jumps when a part changes.
function veilFrame(dt, now) {
  if (!art.measured || now - art.measured > 250) {
    art.measured = now;
    // with the words off (t) or a cover (B/W) there is no words box: the veil fades and the drawing closes its hole
    art.target = document.body.classList.contains('words-off') || document.body.classList.contains('blanked') ? null : wordsBox();
    artSize();
  }
  const target = art.target;
  const veil = document.getElementById('bdVeil');
  const k = 1 - Math.exp(-dt / .35);
  if (target) {
    if (!art.box) art.box = { ...target };
    ['x', 'y', 'w', 'h'].forEach(side => { art.box[side] += (target[side] - art.box[side]) * k; });
  }
  art.veil = (art.veil || 0) + ((target ? 1 : 0) - (art.veil || 0)) * k;
  const b = art.box;
  if (veil && b) {
    const grow = .15; // the veil reaches a little past the words, fading out
    veil.style.width = (b.w * (1 + grow * 2)).toFixed(0) + 'px';
    veil.style.height = (b.h * (1 + grow * 2)).toFixed(0) + 'px';
    veil.style.transform = 'translate(' + (b.x - b.w * grow).toFixed(0) + 'px,' + (b.y - b.h * grow).toFixed(0) + 'px)';
    veil.style.opacity = art.veil.toFixed(3);
  }
  const hole = artShown && document.getElementById('artHole');
  if (hole && b && art.ctm) {
    const inv = art.ctm.inverse();
    const at = (x, y) => new DOMPoint(x, y).matrixTransform(inv);
    const a = at(b.x, b.y), z = at(b.x + b.w, b.y + b.h);
    hole.setAttribute('x', a.x.toFixed(2)); hole.setAttribute('y', a.y.toFixed(2));
    hole.setAttribute('width', Math.max(0, z.x - a.x).toFixed(2)); hole.setAttribute('height', Math.max(0, (z.y - a.y) * art.veil).toFixed(2));
  }
}
function startBackdrop() {
  const on = document.body.classList.contains('has-backdrop') || document.body.classList.contains('has-front');
  if (motion.running || !on || document.hidden) return;
  motion.running = true;
  motion.last = performance.now();
  requestAnimationFrame(backdropFrame);
}
function backdropFrame(now) {
  const on = document.body.classList.contains('has-backdrop') || document.body.classList.contains('has-front');
  if (!on || document.hidden) { motion.running = false; return; }
  const dt = Math.min(.1, (now - motion.last) / 1000);
  motion.last = now;
  const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const chosen = typeof window.mirrorMotion === 'number' ? window.mirrorMotion : motionLevel; // a mirror: its main window's
  const level = calm ? Math.min(chosen, 1) : chosen;
  const amp = level === 0 ? 0 : level === 1 ? (calm ? .4 : 1) : 2.2;
  motion.clock += dt * (level === 2 ? 1.8 : calm ? .5 : 1);
  // Motion Off holds the pictures still in the middle; otherwise the spring carries them through the song
  const place = songPlace();
  for (let i = 0; i < 4; i++) springStep(panSpring, dt / 4, place.song, place.step); // small steps keep the spring smooth on a slow frame
  artFrame(dt, place, level === 0 ? 0 : level === 1 ? (calm ? .5 : 1) : 2, motion.clock);
  veilFrame(dt, now);
  const pan = level === 0 ? 0 : .5 - panSpring.x; // + is left of center: the view travels to the right
  const w = window.innerWidth, t = motion.clock;
  // Scale each picture up just enough that its edges never show: its margin (8% back, 10% front, set in the
  // page's style) has to cover the travel plus the drift
  const fit = (margin, size, travel, drift) => 1 + Math.max(0, travel + drift - margin) / (size / 2);
  const back = document.getElementById('bdBack'), front = document.getElementById('bdFrontPic');
  if (back) back.style.transform = 'translate3d(' + ((pan * 2 * PAN_BACK + wave(t, 0) * .035 * amp) * w).toFixed(1) + 'px,' + (wave(t, 3) * w * .022 * amp).toFixed(1) + 'px,0) scale('
    + (fit(.08, 1.16, PAN_BACK, (.035 + .009) * amp + .005) + wave(t * .5, 6) * .015 * amp).toFixed(4) + ')';
  if (front) front.style.transform = 'translate3d(' + ((pan * 2 * PAN_FRONT + wave(t * 1.3, 1) * .05 * amp) * w).toFixed(1) + 'px,' + (wave(t * 1.3, 4) * w * .035 * amp).toFixed(1) + 'px,0) scale('
    + fit(.1, 1.2, PAN_FRONT, .05 * amp + .005).toFixed(4) + ')';
  requestAnimationFrame(backdropFrame);
}
document.addEventListener('visibilitychange', startBackdrop);

// ---- Mirrors from the main window (#51): each open mirror's look, set here so the room never sees a panel
function openMirrors() { secondary_windows = secondary_windows.filter(win => !win.closed); return secondary_windows; }
function mirrorSet(index, what, value) {
  const win = openMirrors()[index];
  if (!win) return renderMirrors();
  try {
    const body = win.document.body;
    if (what === 'view') win.setView(value);
    else if (what === 'bg') { win.mirrorBg = value; pictureMirror(win); }
    else {
      const cls = { chords: 'nochords', marker: 'nomarker' }[what];
      if (cls) body.classList.toggle(cls, !value);
      win.scaleText();
    }
    const help = win.document.getElementById('help'); // its own panel is made again next time, to match
    if (help) help.remove();
  } catch (err) { /* the mirror closed */ }
  renderMirrors();
}
function renderMirrors() {
  const box = document.getElementById('mirrorList');
  if (!box) return;
  box.innerHTML = openMirrors().map((win, i) => {
    let body;
    try { body = win.document.body.classList; } catch (err) { return ''; }
    const view = body.contains('wholesong') ? 'whole' : 'part';
    const choice = (value, label) => '<label><input type="radio" name="mirrorView' + i + '" value="' + value + '"' + (view === value ? ' checked' : '')
      + ' onchange="mirrorSet(' + i + ', \'view\', this.value)">' + label + '</label>';
    const sw = (what, label, on) => switchHtml('mirror' + i + what, label, on, 'mirrorSet(' + i + ', \'' + what + '\', this.checked)');
    // its own background, or the same as this screen's
    const bg = win.mirrorBg === undefined ? 'same' : win.mirrorBg;
    const bgOption = (value, label) => '<label><input type="radio" name="mirrorBg' + i + '" value="' + value + '"' + (bg === value ? ' checked' : '')
      + ' onchange="mirrorSet(' + i + ', \'bg\', this.value)">' + label + '</label>';
    return '<div class="mirror-row"><div class="mirror-name">Mirror ' + (i + 1)
      + '<button type="button" class="btn" onclick="openMirrors()[' + i + '].close(); setTimeout(renderMirrors, 100)">Close it</button></div>'
      + '<div class="segmented">' + choice('part', 'One part') + choice('whole', 'Whole song') + '</div>'
      + '<div class="switches">' + sw('chords', 'Chords', !body.contains('nochords')) + sw('marker', 'Next-part arrow', !body.contains('nomarker')) + '</div>'
      + '<div class="picture-row bg-row"><span>Background</span><span class="segmented">' + bgOption('same', 'Same as main') + bgOption('', 'None')
      + bgOption('picture', 'Picture') + Object.keys(ART).map(name => bgOption(name, ART[name].label)).join('') + '</span></div></div>';
  }).join('');
}

// ---- Styles (#169, and the rest of #103): how the words look, from presstyle.js. A screen shows the built-in
// style, then the church's style (its records "style-...", the church's pick in its "settings" record), then
// this device's own changes. Mirrors show the main window's. A phone following shows the style of the person
// sharing, with its own changes. A downloaded presentation keeps the style it had when it was saved.
let styleNow = resolveStyle('plain', {}); // what this screen shows: { values, css }
let blankNow = ''; // 't', 'B' or 'W' while blanked (here, so the search colors can ask early)
let churchStyles = [];       // the church's own styles (presstyle.js upgradeStyle)
let churchStyleId = 'plain'; // the church's style: a built-in's name or a style record's id
let stylePrefs = { pick: '', tweaks: {} }; // this device: a style picked here ('' is the church's), and its changes
let followStyle = null;      // a phone following: the style the person sharing uses
let savedStyle = null;       // a downloaded presentation: the style it was saved with
let cssDraft = null;         // a church admin's custom CSS while they write it (kept when the style is saved)
let libraryPictures = [];    // the church's pictures: [{ id, name }]
let libraryFonts = [];       // the church's fonts: [{ id, name }] ("font-..." records with the file attached)
window.churchFontData = {};  // each font's file once read (an ArrayBuffer); a mirror reads its main window's
const libraryBlobs = {};     // and each one's file, once loaded
let legacyNoBgChoice = false; // a device from before styles with no background picked: its pictures show, as before
function appHost() { // the app around the presentation, with the church's database
  try { return window.parent !== window && window.parent.db && typeof window.parent.db.get === 'function' ? window.parent : null; }
  catch (err) { return null; }
}
function isChurchAdmin() { try { const host = appHost(); return !!(host && host.church && host.church.admin); } catch (err) { return false; } }
function stylePrefsKey() {
  if (isFollower()) return 'yCantaStyleFollow';
  let name = '';
  try { name = appHost() ? appHost().db.name : ''; } catch (err) { /* no app */ }
  return 'yCantaStyle' + (name ? ':' + name : '');
}
function loadStylePrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(stylePrefsKey()) || 'null');
    if (saved) stylePrefs = { pick: typeof saved.pick === 'string' ? saved.pick : '', tweaks: cleanValues(upgradeValues(saved.tweaks, Number(saved.v) || 1)) };
    // before styles, this device's background and motion were settings of their own: they become its changes
    if (!saved && !isFollower()) {
      const bg = localStorage.getItem('yCantaBackground'), art = localStorage.getItem('yCantaArt'), motionWas = localStorage.getItem('yCantaMotion');
      if (bg !== null) stylePrefs.tweaks.background = bgChoice(bg);
      else if (ART[art]) stylePrefs.tweaks.background = art;
      else legacyNoBgChoice = true;
      // a background centered the words then: they stay centered
      if (stylePrefs.tweaks.background) CALM_LAYOUT.forEach(key => { stylePrefs.tweaks[key] = BUILT_IN_STYLES.calm.values[key]; });
      if (motionWas !== null) stylePrefs.tweaks.motion = Number(motionWas) || 0;
      stylePrefs.tweaks = cleanValues(stylePrefs.tweaks);
    }
  } catch (err) { /* a private window */ }
  const meta = document.getElementById('savedStyle');
  if (meta && !appHost()) { try { savedStyle = upgradeStyle({ ...JSON.parse(meta.getAttribute('content')), _id: 'saved' }); } catch (err) { /* not readable */ } }
}
function saveStylePrefs() {
  try { localStorage.setItem(stylePrefsKey(), JSON.stringify({ v: STYLE_VERSION, ...stylePrefs })); } catch (err) { /* a private window */ }
}
// The style picked, before this device's changes: a church style or a built-in's name
function pickedStyle() {
  if (isFollower()) return followStyle || 'plain';
  if (savedStyle) return savedStyle;
  // a style this device picked that's since been deleted: the church's style, as the delete card says
  const found = id => churchStyles.find(style => style.id === id) || (BUILT_IN_STYLES[id] ? id : null);
  return (stylePrefs.pick && found(stylePrefs.pick)) || found(churchStyleId) || 'plain';
}
function styleName(style) { return typeof style === 'string' ? BUILT_IN_STYLES[style].name : style.name; }
function styleId(style) { return typeof style === 'string' ? style : style.id; }
function deviceChanged() { return !!stylePrefs.pick || Object.keys(stylePrefs.tweaks).length > 0; }
// Work out this screen's style and show it here, on the mirrors and to the phones following
function applyStyle() {
  if (isMirror()) return; // a mirror shows the main window's (updateMirror)
  const style = resolveStyle(pickedStyle(), stylePrefs.tweaks);
  if (cssDraft !== null) style.css = cssDraft;
  const pictures = PICTURES.map(which => style.values[which + 'Picture']).join('|');
  const picturesBefore = PICTURES.map(which => styleNow.values[which + 'Picture']).join('|');
  showStyle(style);
  if (!isFollower()) {
    const bg = bgChoice(style.values.background);
    if (bg !== screenBg) {
      screenBg = bg;
      document.querySelectorAll('input[name="screenBg"]').forEach(box => { box.checked = box.value === screenBg; });
      showBackground(window, screenBg);
      openMirrors().forEach(pictureMirror); // the mirrors set to Same as main
    }
    if (pictures !== picturesBefore) choosePictures();
  }
  const level = Number(style.values.motion) || 0;
  if (level !== motionLevel) {
    motionLevel = level;
    document.querySelectorAll('input[name="motion"]').forEach(box => { box.checked = Number(box.value) === motionLevel; });
    openMirrors().forEach(win => { try { win.mirrorMotion = motionLevel; } catch (err) { /* closed */ } });
  }
  openMirrors().forEach(win => { try { win.showStyle(styleNow); win.styleShown = styleNow; } catch (err) { /* closed */ } });
  if (sharing) publishLive();
}
// A style on this page: its variables, its classes, its custom CSS (a mirror gets this from the main window)
function showStyle(style) {
  styleNow = style;
  const root = document.documentElement.style;
  for (const [name, value] of Object.entries(styleVariables(style.values))) {
    if (value) root.setProperty(name, value); else root.removeProperty(name);
  }
  const css = cleanCss(style.css);
  let tag = document.getElementById('styleCss');
  if (css && !tag) {
    tag = document.createElement('style');
    tag.id = 'styleCss';
    document.head.append(tag); // after the page's own rules, so it wins
  }
  if (tag) tag.textContent = css;
  styleClasses();
  updateBlank();
  if (inPresentation()) scaleText();
  ensureFont(style.values.wordFont);
}
// The classes that come from the style: the words' size and where they sit, the labels, the title and the song
// info where, and a dark screen. The words' "Usual" color is worked out here from the screen (black or white,
// whichever reads), so changing the screen changes it, and a built-in drawing counts as a dark background.
// True when the words need sizing again.
function styleClasses() {
  const body = document.body, v = styleNow.values, before = body.className;
  body.classList.toggle('calm-words', v.size === 'set');
  body.classList.toggle('words-center', v.across === 'center');
  body.classList.toggle('words-middle', v.upDown === 'middle');
  body.classList.toggle('labels-corner', v.labelPlace === 'corner');
  body.classList.toggle('labels-none', v.labelPlace === 'none');
  body.classList.toggle('title-corner', v.titlePlace === 'corner');
  body.classList.toggle('title-none', v.titlePlace === 'none');
  body.classList.toggle('info-corner', v.infoPlace === 'corner');
  // the screen's color (white unless the style picks one), and the words it needs. A dark built-in drawing or a
  // measured picture decides the words; a picture that can't be read falls back to the screen color. When the
  // words are Usual and would be black, the page's own color is already black: leave the variable alone, so
  // custom CSS can set one.
  const picture = !!(window.picturesHere && (window.picturesHere.back || window.picturesHere.still));
  const background = artShown ? true : picture && typeof window.pictureDarkNow === 'boolean' ? window.pictureDarkNow : null;
  const look = styleColors(v, background);
  if (!v.wordColor) {
    if (look.words === '#000000') document.documentElement.style.removeProperty('--font-color');
    else document.documentElement.style.setProperty('--font-color', look.words);
  }
  body.classList.toggle('dark', look.dark); // buttons, hint
  body.classList.toggle('light-words', look.lightWords); // the veil and the chords
  updateSearchTheme(); // search follows the screen now, and a cover after updateBlank()
  return body.className !== before;
}
// This device's change to one setting: kept only while it differs from the style picked
function putTweak(key, value) {
  const clean = cleanValue(key, value);
  const base = resolveStyle(pickedStyle(), {}).values[key];
  if (clean === undefined || clean === base) delete stylePrefs.tweaks[key];
  else stylePrefs.tweaks[key] = clean;
}
function setTweak(key, value, redraw = true) {
  putTweak(key, value);
  saveStylePrefs();
  applyStyle();
  updateContrastWarn(); // while a color is being dragged, before the controls are made again
  if (redraw) renderStyleControls(); // some settings show only with others
  renderStyleStatus();
}
function pickStyle(id) {
  stylePrefs.pick = id === churchStyleId ? '' : id;
  saveStylePrefs();
  applyStyle();
  renderStyleBox();
}
function backToChurchStyle() {
  stylePrefs = { pick: '', tweaks: {} };
  cssDraft = null;
  saveStylePrefs();
  applyStyle();
  renderStyleBox();
  renderPictures();
}

// The church's styles and pictures, from its database (and again after a church admin saves one)
async function loadChurchStyles() {
  const host = appHost();
  if (!host) return;
  try {
    const settings = await host.db.get('settings').catch(() => ({}));
    const rows = (await host.db.allDocs({ startkey: 'style-', endkey: 'style-￿', include_docs: true })).rows;
    churchStyles = rows.map(row => row.doc).filter(doc => doc && doc.type === 'style').map(upgradeStyle)
      .sort((a, b) => a.name.localeCompare(b.name));
    const pick = settings.presentationStyle;
    churchStyleId = BUILT_IN_STYLES[pick] || churchStyles.some(style => style.id === pick) ? pick : 'plain';
    const pics = (await host.db.allDocs({ startkey: 'bg-', endkey: 'bg-￿', include_docs: true })).rows;
    libraryPictures = pics.map(row => row.doc).filter(doc => doc && doc.type === 'background')
      .map(doc => ({ id: doc._id, name: String(doc.name || 'Picture') })).sort((a, b) => a.name.localeCompare(b.name));
    const fonts = (await host.db.allDocs({ startkey: 'font-', endkey: 'font-￿', include_docs: true })).rows;
    libraryFonts = fonts.map(row => row.doc).filter(doc => doc && doc.type === 'font')
      .map(doc => ({ id: doc._id, name: String(doc.name || 'Font') })).sort((a, b) => a.name.localeCompare(b.name));
    // this device's pick was deleted (here or in Admin): forget it, so it no longer counts as a change here
    if (stylePrefs.pick && !BUILT_IN_STYLES[stylePrefs.pick] && !churchStyles.some(style => style.id === stylePrefs.pick)) {
      stylePrefs.pick = '';
      saveStylePrefs();
    }
  } catch (err) { console.error('Styles:', err); }
  applyStyle();
  renderStyleBox();
  renderPictures();
}
// What phones following are sent: the style picked here, before this device's own changes, and none of the
// church's pictures (a phone following has the built-in drawings only)
function sharedStyle() {
  const style = pickedStyle();
  // a built-in goes with its name, so the phone says "Plain", not "Untitled style"
  if (typeof style === 'string') return { v: STYLE_VERSION, name: styleName(style), basedOn: style, values: {}, css: '' };
  const values = { ...style.values };
  ['background', 'backPicture', 'stillPicture', 'frontPicture'].forEach(key => delete values[key]);
  return { v: STYLE_VERSION, name: style.name, basedOn: style.basedOn, values, css: style.css };
}
// A phone following: the style the person sharing uses
function followSharedStyle(shared) {
  const next = shared && typeof shared === 'object' ? upgradeStyle({ ...shared, _id: 'shared' }) : null;
  if (JSON.stringify(next) === JSON.stringify(followStyle)) return;
  followStyle = next;
  applyStyle();
  renderStyleBox();
}

// ---- Blank screens (#169, one state since Evan's review): t takes the words off (the screen's color, or its
// background, stays); capital B and W cover everything in the style's black and white. One at a time: another
// key changes to it, and the same key again comes back. The mirrors blank with the main window (the room's screen
// is often a mirror). Search still shows.
function blankScreen(which) {
  setBlank(blankNow === which ? '' : which);
  openMirrors().forEach(win => { try { win.setBlank(blankNow); } catch (err) { /* closed */ } });
}
function setBlank(which) {
  blankNow = which;
  updateBlank();
}
function updateBlank() {
  const v = styleNow.values, body = document.body, cover = blankNow === 'B' || blankNow === 'W';
  body.classList.toggle('words-off', blankNow === 't');
  body.classList.toggle('blanked', cover);
  if (cover) document.documentElement.style.setProperty('--blank-color', v['blank' + blankNow] || (blankNow === 'B' ? '#000000' : '#ffffff'));
  updateSearchTheme();
}
// The search bar's colors (#169): over a cover it takes the cover's color, otherwise it follows the screen and
// a dark background (body.dark, from the style, a drawing, or a measured picture). The old t/f dark screen did
// this by changing the screen color; this keeps search readable without a setting. A picture that can't be
// measured falls back to the screen color.
function updateSearchTheme() {
  const body = document.body, v = styleNow.values, cover = blankNow === 'B' || blankNow === 'W';
  let bg, dark;
  if (cover) {
    bg = v['blank' + blankNow] || (blankNow === 'B' ? '#000000' : '#ffffff');
    dark = readableOn(bg) === '#ffffff';
  } else {
    dark = body.classList.contains('dark');
    const screen = v.screenColor || '#ffffff';
    const picture = !!(window.picturesHere && (window.picturesHere.back || window.picturesHere.still));
    const hasBackground = !!artShown || picture;
    // a cover of its own, or a neutral bar over a picture/drawing; otherwise the screen's color
    bg = dark ? (hasBackground ? '#111111' : (readableOn(screen) === '#ffffff' ? screen : '#111111'))
      : (hasBackground ? '#ffffff' : screen);
  }
  const fg = dark ? '#eeeeee' : '#111111', dim = dark ? '#bbbbbb' : '#555555', hit = dark ? '#ff9a9a' : 'crimson';
  // the Menu and the other panels go light or dark with it, so they match what's on the screen, not the app
  document.documentElement.classList.toggle('ui-dark', dark);
  body.style.setProperty('--search-bg', bg);
  body.style.setProperty('--search-fg', fg);
  body.style.setProperty('--search-dim', dim);
  body.style.setProperty('--search-hit', hit);
}

// ---- The church's fonts (#169, Evan's review): a church admin adds a font file (Menu, Style, Change the look,
// Font), and it goes in the church's database ("font-..." records), for every device. Mirrors get it from the
// main window, phones following from the share, and a downloaded presentation keeps it inside.
const FONT_MAX = 1024 * 1024; // a font file's size, at most (woff2 fonts are often 20 to 100 KB)
const SHARE_FONT_MAX = 450 * 1024; // bigger than this, phones following use a font they have (the live server takes 1 MB)
const fontsShown = {}; // id: true once on this page
async function fontFile(id) {
  if (churchFontData[id]) return churchFontData[id];
  try { if (isMirror() && window.opener && window.opener.churchFontData[id]) return (churchFontData[id] = window.opener.churchFontData[id].slice(0)); } catch (err) { /* the main window is gone */ }
  const host = appHost();
  if (!host) return null;
  try { return (churchFontData[id] = await (await host.db.getAttachment(id, 'file')).arrayBuffer()); } catch (err) { return null; }
}
async function ensureFont(id) {
  if (!/^font-[\w-]+$/.test(id || '') || fontsShown[id] || document.querySelector('style[data-font="' + id + '"]')) return;
  fontsShown[id] = true;
  const data = await fontFile(id);
  if (!data) { delete fontsShown[id]; return; } // not here yet (the share brings it), or gone: the next font in the list shows
  try {
    const face = new FontFace(id, data);
    await face.load();
    document.fonts.add(face);
  } catch (err) { console.error('Font:', err); return; }
  if (inPresentation()) scaleText(); // the words fit again in the new font
  if (sharing) publishLive(); // phones following get it now it's read
}
function base64(buffer) {
  const bytes = new Uint8Array(buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
  return btoa(text);
}
const fontText = {}; // each font as text, for the share and a download
function fontAsText(id) {
  if (!churchFontData[id]) return '';
  return fontText[id] || (fontText[id] = base64(churchFontData[id]));
}
// What phones following are sent: the font of the style picked here, if it's one of the church's and not too big
function sharedFonts() {
  const style = pickedStyle(), id = typeof style === 'string' ? '' : style.values.wordFont || '';
  if (!/^font-/.test(id) || !churchFontData[id] || churchFontData[id].byteLength > SHARE_FONT_MAX) return {};
  return { [id]: fontAsText(id) };
}
// Church admins: a font file into the church's fonts, then used here
async function pickFont(input) {
  const file = input.files && input.files[0];
  input.value = '';
  const host = appHost();
  if (!file || !host || !isChurchAdmin()) return;
  styleProblem('');
  if (file.size > FONT_MAX) return styleProblem('That font file is over 1 MB. A .woff2 file of the same font is much smaller.');
  const kind = (file.name.match(/\.(woff2|woff|ttf|otf)$/i) || [])[1];
  if (!kind) return styleProblem('A font file ends in .woff2, .woff, .ttf or .otf.');
  const data = await file.arrayBuffer();
  try { await new FontFace('yCantaFontCheck', data).load(); } catch (err) { return styleProblem("That file isn't a font this browser can read."); }
  const id = 'font-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const name = file.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Font';
  const type = { woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf' }[kind.toLowerCase()];
  try {
    await host.db.put({ _id: id, type: 'font', name, addedBy: host.user ? host.user._id : '', addedAt: new Date().toISOString(),
      _attachments: { file: { content_type: type, data: new Blob([data], { type }) } } });
  } catch (err) {
    return styleProblem("Couldn't add the font: " + (err.reason || err.message || err));
  }
  churchFontData[id] = data;
  libraryFonts.push({ id, name });
  libraryFonts.sort((a, b) => a.name.localeCompare(b.name));
  setTweak('wordFont', id);
  if (data.byteLength > SHARE_FONT_MAX) styleProblem('Added. It is big, so phones following along show a font they have instead; a .woff2 file of it would reach them too.');
}

// ---- The church's pictures (#169): shared by every device, kept in the church's database ("bg-..." records,
// which only church admins can save). A device from before keeps its own pictures for itself.
const devicePictures = {}; // this device's own, from before (or added by someone who isn't a church admin)
async function libraryBlob(id) {
  if (libraryBlobs[id]) return libraryBlobs[id];
  const host = appHost();
  if (!host) return null;
  try { return (libraryBlobs[id] = await host.db.getAttachment(id, 'file')); } catch (err) { return null; }
}
// The pictures this screen shows: each one the style's pick ('' this device's own, if it has one; 'none')
async function choosePictures() {
  const mine = ++picturesPick;
  for (const which of PICTURES) {
    const pick = styleNow.values[which + 'Picture'] || '';
    const blob = pick === 'none' ? null : pick ? await libraryBlob(pick) : devicePictures[which];
    if (mine !== picturesPick) return; // a newer style or picture won while this one loaded
    if (blob) {
      const dark = await pictureDarkness(blob); // so Usual words, the veil and search know what is behind
      if (mine !== picturesPick) return; // a newer style or picture won while this one was measured
      pictureBlobs[which] = blob;
      pictureDark[which] = dark;
    } else {
      delete pictureBlobs[which];
      delete pictureDark[which];
    }
  }
  if (mine === picturesPick) applyPictures();
}
// An SVG made safe to keep: no scripts or links out (as a background picture it can't run them anyway)
function cleanSvg(text) {
  return String(text)
    .replace(/<script[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href\s*=\s*["'])\s*(?!#|data:)[^"']*/gi, '$1#');
}
async function addLibraryPicture(which, file) {
  const host = appHost();
  const blob = file.type === 'image/svg+xml' ? new Blob([cleanSvg(await file.text())], { type: 'image/svg+xml' }) : await shrinkPicture(file, which);
  const id = 'bg-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const name = file.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Picture';
  await host.db.put({ _id: id, type: 'background', name, addedBy: host.user ? host.user._id : '', addedAt: new Date().toISOString(),
    _attachments: { file: { content_type: blob.type || 'image/jpeg', data: blob } } });
  libraryBlobs[id] = blob;
  libraryPictures.push({ id, name });
  libraryPictures.sort((a, b) => a.name.localeCompare(b.name));
  return id;
}

// ---- The Menu's Style section: pick a style, change it on this device, and (church admins) save it for the
// church, with its custom CSS. Made from presstyle.js's list, so a new setting shows here with no more work.
// The Background group has its own rows (bg, from toggleHelp), between the style picked and Change the look.
function styleSectionHtml(bg = '') {
  return '<section id="styleSection" class="help-tab" data-tab="style"><div id="styleBox"></div>' + bg + '<div id="styleMore"></div></section>';
}
function renderStyleBox() {
  const box = document.getElementById('styleBox');
  if (!box) return;
  const follower = isFollower(), picked = pickedStyle(), admin = !follower && isChurchAdmin() && !!appHost();
  let html = '';
  if (follower) {
    html += '<p class="help-note">This phone shows the style of the person sharing' + (followStyle ? ' (' + escapeText(followStyle.name) + ')' : '') + '. Change it here for this phone only.</p>';
  } else if (savedStyle) {
    html += '<p class="help-note">This downloaded presentation keeps the style it was saved with. Change it here for this device only.</p>';
  } else {
    const option = (id, name) => '<option value="' + escapeText(id) + '"' + (id === styleId(picked) ? ' selected' : '') + '>' + escapeText(name)
      + (id === churchStyleId ? ' (the church\'s)' : '') + '</option>';
    html += '<div class="picture-row"><span>Style</span><span><select id="stylePick" onchange="pickStyle(this.value)">'
      + Object.keys(BUILT_IN_STYLES).map(id => option(id, BUILT_IN_STYLES[id].name)).join('')
      + churchStyles.map(style => option(style.id, style.name)).join('') + '</select></span>'
      + '<span class="help-note">' + escapeText(typeof picked === 'string' ? BUILT_IN_STYLES[picked].about : 'One of the church\'s own styles, based on ' + BUILT_IN_STYLES[picked.basedOn].name + '.') + '</span></div>';
  }
  html += '<div id="styleStatus"></div>';
  box.innerHTML = html;
  html = '';
  html += '<details id="styleLook"' + (styleLookOpen ? ' open' : '') + ' ontoggle="styleLookOpen = this.open"><summary>Change the look</summary><div id="styleControls"></div></details>';
  if (admin) {
    // a built-in (Plain, Calm) can't change: its changes are kept as a new style
    html += '<div class="style-admin">' + (typeof picked === 'string' ? ''
        : '<button type="button" class="btn" onclick="saveStyleForChurch(false)">Save for the church</button>')
      + '<button type="button" class="btn" onclick="saveStyleForChurch(true)">Save as a new style</button>'
      + (styleId(picked) !== churchStyleId ? '<button type="button" class="btn" onclick="useForChurch()">Use for the whole church</button>' : '')
      + (typeof picked === 'string' ? '' : '<button type="button" class="btn danger" onclick="deleteChurchStyle()">Delete</button>') + '</div>'
      + '<p class="help-note">Church admins: ' + (typeof picked === 'string'
        ? BUILT_IN_STYLES[picked].name + ' is built in, so Save as a new style keeps these changes as one of the church\'s own.'
        : 'Save for the church keeps these changes in this style for everyone.') + ' Other people\'s changes stay on their own device.</p>'
      + '<details id="styleCssBox"' + (cssDraft !== null ? ' open' : '') + '><summary>Custom CSS</summary>'
      + '<p class="help-note">For anything the settings above don\'t cover. It shows as you type, and is kept when you save the style. '
      + '<b>It can hide the Menu button: press h to open the Menu. If it hides the Menu too, remove it from the style in Admin, Presentation styles.</b></p>'
      + '<textarea id="styleCssText" spellcheck="false" rows="8" oninput="setCssDraft(this.value)">' + escapeText(cssDraft !== null ? cssDraft : (typeof picked === 'string' ? '' : picked.css)) + '</textarea>'
      + '<details class="more"><summary>Parts you can style</summary>' + stylePartsHtml(escapeText) + '</details></details>';
  }
  html += '<p id="styleProblem" class="help-note problem" hidden></p>';
  const more = document.getElementById('styleMore');
  if (more) more.innerHTML = html; else box.insertAdjacentHTML('beforeend', html);
  renderStyleStatus();
  renderStyleControls();
}
let styleLookOpen = false;
const styleGroupsOpen = new Set(); // Change the look's groups open now (Words, Chords...), kept as it redraws
function renderStyleStatus() {
  const box = document.getElementById('styleStatus');
  if (!box) return;
  // church admins: the save sits here too, near the top, so it shows just when there's something to save
  const picked = pickedStyle(), admin = !isFollower() && !savedStyle && isChurchAdmin() && !!appHost();
  const save = !admin ? '' : typeof picked === 'string'
    ? '<button type="button" class="btn" onclick="saveStyleForChurch(true)">Save as a new style</button>'
    : '<button type="button" class="btn" onclick="saveStyleForChurch(false)">Save for the church</button>';
  box.innerHTML = deviceChanged() || cssDraft !== null
    ? '<p class="help-note style-changed">' + (cssDraft !== null ? 'Custom CSS not saved yet. ' : '') + (deviceChanged() ? 'Changed on this device. ' : '')
      + save + '<button type="button" class="btn" onclick="backToChurchStyle()">Back to ' + (isFollower() ? 'theirs' : 'the church style') + '</button></p>'
    : '';
}
function renderStyleControls() {
  const box = document.getElementById('styleControls');
  if (!box) return;
  const v = styleNow.values, base = resolveStyle(pickedStyle(), {}).values;
  const isChanged = s => s.key in stylePrefs.tweaks && v[s.key] !== base[s.key];
  let html = '', group = '';
  for (const s of STYLE_SETTINGS) {
    if (s.group === 'Background') continue; // its own rows, above
    if (s.when && !s.when(v)) continue;
    // each group folds on its own, so the list stays short; "changed" on a group this device changed
    if (s.group !== group) {
      const changedHere = STYLE_SETTINGS.some(other => other.group === s.group && isChanged(other));
      html += (group ? '</details>' : '') + '<details class="style-group" data-group="' + escapeText(s.group) + '"' + (styleGroupsOpen.has(s.group) ? ' open' : '')
        + ' ontoggle="styleGroupsOpen[this.open ? \'add\' : \'delete\'](this.dataset.group)"><summary>' + escapeText(s.group)
        + (changedHere ? ' <span class="style-group-changed">changed</span>' : '') + '</summary>';
      group = s.group;
    }
    const id = 'style-' + s.key, value = v[s.key], changed = isChanged(s);
    let control = '';
    if (s.kind === 'choice') {
      // the fonts: every screen's, then the church's own (a church admin adds one here)
      const choices = s.choices === 'fonts' ? FONTS.concat(libraryFonts.map(font => [font.id, font.name + " (the church's)"]), /^font-/.test(value) && !libraryFonts.some(font => font.id === value) ? [[value, "The church's font"]] : []) : s.choices;
      control = '<select id="' + id + '" onchange="setTweak(\'' + s.key + '\', ' + (typeof s.default === 'number' ? 'Number(this.value)' : 'this.value') + ')">'
        + choices.map(([val, label]) => '<option value="' + escapeText(String(val)) + '"' + (val === value ? ' selected' : '') + '>' + escapeText(label) + '</option>').join('') + '</select>';
      if (s.choices === 'fonts' && isChurchAdmin() && appHost()) {
        control += '<label class="btn picture-add">Add a font<input type="file" accept=".woff2,.woff,.ttf,.otf,font/*" hidden onchange="pickFont(this)"></label>';
      }
    } else if (s.kind === 'number') {
      control = '<input type="range" id="' + id + '" min="' + s.min + '" max="' + s.max + '" step="' + s.step + '" value="' + value + '"'
        + ' oninput="this.nextElementSibling.textContent = this.value + \' ' + escapeText(s.unit) + '\'; setTweak(\'' + s.key + '\', Number(this.value), false)">'
        + '<span class="style-value">' + value + ' ' + escapeText(s.unit) + '</span>';
    } else if (s.kind === 'toggle') {
      control = switchHtml(id, '', !!value, 'setTweak(\'' + s.key + '\', this.checked)');
    } else if (s.kind === 'color') {
      const auto = s.autoLabel ? '<label class="style-auto"><input type="checkbox"' + (value === '' ? ' checked' : '')
        + ' onchange="setTweak(\'' + s.key + '\', this.checked ? \'\' : this.parentElement.previousElementSibling.value)"> ' + escapeText(s.autoLabel) + '</label>' : '';
      control = '<input type="color" id="' + id + '" value="' + escapeText(value || autoColor(s.key)) + '"' + (value === '' && s.autoLabel ? ' disabled' : '')
        + ' oninput="setTweak(\'' + s.key + '\', this.value, false)">' + auto;
    }
    html += '<div class="picture-row style-row' + (changed ? ' style-row-changed' : '') + '"><label for="' + id + '">' + escapeText(s.label) + '</label>'
      + '<span class="picture-pick">' + control + '</span>' + (s.help ? '<span class="help-note">' + escapeText(s.help) + '</span>' : '') + '</div>';
    if (s.key === 'screenColor') html += '<p id="contrastWarn" class="help-note problem" hidden></p>';
  }
  box.innerHTML = html + (group ? '</details>' : '');
  updateContrastWarn();
}
// A warning when someone picks the words' color and it doesn't read on the screen (4.5:1 is the usual "easy to
// read" mark). A background picture covers the screen color, so it doesn't count.
function updateContrastWarn() {
  const p = document.getElementById('contrastWarn');
  if (!p) return;
  const v = styleNow.values, screen = v.screenColor || '#ffffff', both = v.wordColor && !v.background;
  const ratio = both ? contrastRatio(v.wordColor, screen) : 0;
  p.hidden = !both || ratio >= 4.5;
  p.textContent = p.hidden ? '' : 'These colors are hard to read together (contrast ' + ratio.toFixed(1) + ':1).';
}
// The color an automatic color setting shows as now, for its color box
function autoColor(key) {
  // the part on screen: a verse's label is its number, any other part's is drawn before it
  const verse = document.querySelector('#cur_slide span[data-verse]');
  const probe = { wordColor: '#cur_slide line', screenColor: 'body', labelColor: verse ? '#cur_slide span[data-verse]' : '#cur_slide chunk',
    chordColor: '#cur_slide c' }[key];
  const el = probe && document.querySelector(probe);
  if (!el) return '#808080';
  const look = getComputedStyle(el, key === 'labelColor' && !verse ? '::before' : null);
  const color = key === 'screenColor' ? look.backgroundColor : look.color;
  const rgb = color.match(/[\d.]+/g);
  if (!rgb || rgb.length < 3) return '#808080';
  const scale = /^color\(srgb/.test(color) ? 255 : 1; // a mixed gray comes back as color(srgb 0.5 0.5 0.5)
  return '#' + rgb.slice(0, 3).map(n => Math.min(255, Math.round(Number(n) * scale)).toString(16).padStart(2, '0')).join('');
}
function setCssDraft(text) {
  cssDraft = text;
  applyStyle();
  renderStyleStatus();
}
function styleProblem(text) {
  const p = document.getElementById('styleProblem');
  if (!p) return;
  p.textContent = text;
  p.hidden = !text;
}
// A question in the presentation's own card, worded and laid out like the app's (lib.js TaskDialog), which
// can't show here: the presentation covers the app. Resolves with the name typed (when it asks for one), true,
// or null when cancelled (Cancel, Esc, or a click outside the card).
function presAsk({ title, text = '', field = null, submit, danger = false }) {
  document.getElementById('askBox')?.remove();
  document.body.insertAdjacentHTML('beforeend', '<div id="askBox" role="dialog" aria-modal="true" aria-labelledby="askTitle"><div><form>'
    + '<h4 id="askTitle"></h4><p class="ask-text"></p>'
    + (field ? '<label><span></span><input name="answer" maxlength="60" autocomplete="off" spellcheck="false" required></label>' : '')
    + '<div class="ask-buttons"><button type="button" class="btn" data-cancel>Cancel</button>'
    + '<button type="submit" class="btn ' + (danger ? 'danger' : 'primary') + '"></button></div></form></div></div>');
  const box = document.getElementById('askBox'), form = box.querySelector('form'), input = form.elements.answer;
  box.querySelector('h4').textContent = title;
  box.querySelector('.ask-text').textContent = text;
  box.querySelector('[type="submit"]').textContent = submit;
  if (field) {
    form.querySelector('label span').textContent = field.label;
    input.value = field.value || '';
  }
  return new Promise(resolve => {
    const done = value => { box.remove(); resolve(value); };
    form.addEventListener('submit', e => { e.preventDefault(); const name = input ? input.value.trim() : true; if (name) done(name); });
    box.querySelector('[data-cancel]').addEventListener('click', () => done(null));
    box.addEventListener('click', e => { if (e.target === box) done(null); });
    // Esc closes only this card, not the Menu behind it
    box.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); done(null); } });
    if (input) { input.focus(); input.select(); } else box.querySelector('[type="submit"]').focus();
  });
}
// Church admins: this screen's look, kept in a church style for everyone (the one picked, or a new one)
async function saveStyleForChurch(asNew) {
  const host = appHost();
  if (!host || !isChurchAdmin()) return;
  const picked = pickedStyle(), church = typeof picked === 'string' ? null : picked;
  let name = church ? church.name : '', id = church ? church.id : '';
  const everyone = style => style.id === churchStyleId ? ', and every presentation starts in it' : '';
  if (asNew || !church) {
    name = await presAsk({ title: 'Save as a new style', text: "Name this look. It's kept with the church's styles, for every screen.",
      field: { label: 'Name', value: church ? church.name + ' 2' : 'Our style' }, submit: 'Save' });
    if (!name) return;
    name = name.slice(0, 60);
    // the church already has a style by that name: replace it, or stop (two styles with one name can't be told apart)
    const same = churchStyles.find(style => style.name.trim().toLowerCase() === name.toLowerCase());
    if (same && !await presAsk({ title: 'Replace "' + same.name + '"?', submit: 'Replace', danger: true,
      text: 'The church already has a style by that name. This look replaces it for everyone who uses it' + everyone(same) + '.' })) return;
    id = same ? same.id : '';
    if (same) name = same.name;
  } else if (!await presAsk({ title: 'Save over "' + church.name + '"?', submit: 'Save',
    text: 'This look replaces ' + church.name + ' for everyone who uses it' + everyone(church) + ". Other people's own changes stay on their devices." })) return;
  const basedOn = church ? church.basedOn : picked;
  const values = { ...(church ? church.values : {}), ...stylePrefs.tweaks };
  const builtIn = resolveStyle(basedOn, {}).values; // keep only what differs from the built-in it's based on
  for (const key of Object.keys(values)) if (values[key] === builtIn[key]) delete values[key];
  const css = cssDraft !== null ? cssDraft : (church ? church.css : '');
  if (!id) id = 'style-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  try {
    await host.db.upsert(id, doc => ({ ...doc, type: 'style', v: STYLE_VERSION, name, basedOn, values, css,
      updatedBy: host.user ? host.user._id : '', updatedAt: new Date().toISOString() }));
  } catch (err) {
    return styleProblem("Couldn't save the style: " + (err.reason || err.message || err));
  }
  stylePrefs = { pick: id === churchStyleId ? '' : id, tweaks: {} };
  cssDraft = null;
  saveStylePrefs();
  await loadChurchStyles();
}
// Church admins: delete the church style picked, here as in Admin, Presentation styles (db.js deleteStyle)
async function deleteChurchStyle() {
  const host = appHost(), style = pickedStyle();
  if (!host || !isChurchAdmin() || typeof style === 'string') return;
  const isChurch = style.id === churchStyleId;
  if (!await presAsk({ title: 'Delete "' + style.name + '"?', submit: 'Delete', danger: true,
    text: "It's gone for everyone. Presentations that use it go back to " + (isChurch ? 'Plain' : "the church's style") + '.' })) return;
  try {
    await host.db.remove(await host.db.get(style.id));
    if (isChurch) await host.db.upsert('settings', s => s.presentationStyle === style.id ? { ...s, presentationStyle: 'plain' } : false);
  } catch (err) {
    return styleProblem("Couldn't delete the style: " + (err.reason || err.message || err));
  }
  stylePrefs.pick = '';
  saveStylePrefs();
  await loadChurchStyles();
}
async function useForChurch() {
  const host = appHost();
  if (!host || !isChurchAdmin()) return;
  const id = styleId(pickedStyle());
  try {
    await host.db.upsert('settings', doc => ({ ...doc, presentationStyle: id }));
  } catch (err) {
    return styleProblem("Couldn't change the church's style: " + (err.reason || err.message || err));
  }
  churchStyleId = id;
  stylePrefs.pick = '';
  saveStylePrefs();
  renderStyleBox();
}
// Download: the presentation keeps the look it has now
function withSavedStyle(source) {
  const page = new DOMParser().parseFromString(source, 'text/html');
  // a presentation that was itself downloaded has the style it was saved with: this one takes its place
  page.querySelectorAll('meta#savedStyle').forEach(old => old.remove());
  const meta = page.createElement('meta');
  meta.id = 'savedStyle';
  meta.setAttribute('content', JSON.stringify({ v: STYLE_VERSION, name: styleName(pickedStyle()), basedOn: 'plain', values: styleNow.values, css: styleNow.css }));
  page.head.append(meta);
  const font = styleNow.values.wordFont || '';
  if (/^font-/.test(font) && churchFontData[font]) { // the church's font, inside the file, so it shows offline
    // (only once: a downloaded file already has its font, and keeps it when the font can't be read again here)
    page.querySelectorAll('style[data-font]').forEach(old => { if (old.dataset.font === font) old.remove(); });
    const tag = page.createElement('style');
    tag.dataset.font = font;
    tag.textContent = '@font-face { font-family: "' + font + '"; src: url(data:font/woff2;base64,' + fontAsText(font) + '); }';
    page.head.append(tag);
  }
  return '<!DOCTYPE html>\n' + page.documentElement.outerHTML;
}
