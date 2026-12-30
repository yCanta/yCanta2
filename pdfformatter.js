/*jshint esversion: 6 */
// pdfkit 0.21 (see README.md). Its browser build already holds the PDF's own fonts (Times, Helvetica, Courier),
// so they need no setup here. pdfkit says it needs Safari 16 or newer; it loads on Safari 15.4 and up. On an older
// device this file stops here, and the export page says the PDF couldn't be made (pdfFormatter.onerror in lib.js).
importScripts('pdfkit.standalone.js');

function expand_chord(line){
  let old_line = line.split(/(<c>.*?<\/c>)/)
  line = '';
  let chord_line = '';
  old_line.forEach(function(item){
    if(item.includes('<c>')){
      chord_line += item.replace('<c>','').replace('</c>','');
    }
    else{
      line += item;
      if(line.length > chord_line.length) {
        chord_line += ' '.repeat(line.length - chord_line.length);
      }
    }
  });

  // The chord line and the line of words line up like a grid: each chord sits
  // over the spot it hits. Trimming the words left a chord at the end of the
  // line ("...stormy seas <c>Am</c>") sitting past the last word with nothing
  // under it, so the words are kept long enough for the last chord: trimmed,
  // then padded out to where the last chord starts.
  let last_chord = chord_line.search(/\S+\s*$/);
  let words = line.trimEnd();
  if (last_chord > words.length) {
    words += ' '.repeat(last_chord - words.length);
  }
  var expanded_line = chord_line + '\n' + words;
  return expanded_line;
}

var doc;
var inch = 72;

// Each export waits for the one before it. Loading the Hindi and Arabic fonts takes a moment, and a second export
// asked for meanwhile (a quick change of settings) could otherwise finish first, then be replaced by the older one.
// Only the newest export is made: one still waiting, or still looking for the fewest pages, when a newer one is
// asked for (a quick change of settings) is dropped (#180). Auto can take a few seconds on a big songbook.
let last_export = Promise.resolve();
let newest_export = 0;
onmessage = function(e) {
  console.log('Message received from main script');
  const run = ++newest_export;
  last_export = last_export.then(async function() {
    if(run != newest_export) return;
    // fonts for Hindi and Arabic letters, if the book has any (#161); the export page hears which couldn't load
    const missing = await load_script_fonts(e.data[0]);
    postMessage(['script-fonts', missing]);
    let form = e.data[1];
    let fit = null;
    if(read_config(form, e.data[0]).AUTO_FIT) {
      [form, fit] = await auto_fit(e.data[0], form, run);
      if(!form) return; // a newer export came in
    }
    postMessage(['fit', fit]); // what Auto picked, for the line under Download (none: Auto is off)
    format(e.data[0], read_config(form, e.data[0]));
  }).catch(function(err) {
    // an export that fails doesn't stop the next one; the export page hears of it through the worker's error
    setTimeout(function() { throw err; });
  });
}

function* range(start, end) {
  yield start;
  if (start === end) return;
  yield* range(start + 1, end);
}
function hash(string) { 
  var hash = 0; 
  if (string.length == 0) return hash; 
  for (let i = 0; i < string.length; i++) { 
    let char = string.charCodeAt(i); 
    hash = ((hash << 5) - hash) + char; 
    hash = hash & hash; 
  } 
  return hash; 
} 

var INDENT_NO_LABEL       = 'indented no label';
var VARIABLE_INDENT       = ['verse', 'no label', INDENT_NO_LABEL, 'introduction'];
var SCRIPTURE_IN_TITLE    = 'in-title';
var SCRIPTURE_UNDER_TITLE = 'under-title';
var INDEX_ON_NEW_PAGE     = 'on-new-page';
var INDEX_NO_PAGE_BREAK   = 'no-page-break';
var INDEX_OFF             = 'no-index';
var BIBLE_BOOK_ORDER_DICT = {'gen':1,'genesis':1,'ex':2,'exod':2,'exodus':2,'lev':3,'leviticus':3,'num':4,'numbers':4,'deut':5,'deuteronomy':5,'josh':6,'joshua':6,'judg':7,'judges':7,'ruth':8,'1 sam':9,'1 samuel':9,'2 sam':10,'2 samuel':10,'1 kings':11,'2 kings':12,'1 chr':13,'1 chron':13,'1 chronicles':13,'2 chr':14,'2 chron':14,'2 chronicles':14,'i sam':9,'i samuel':9,'ii sam':10,'ii samuel':10,'i kings':11,'ii kings':12,'i chron':13,'i chronicles':13,'ii chron':14,'ii chronicles':14,'ezra':15,'neh':16,'nehemiah':16,'esth':17,'esther':17,'job':18,'ps':19,'psalm':19,'psalms':19,'prov':20,'proverbs':20,'eccles':21,'ecclesiastes':21,'song of sol':22,'song of solomon':22,'isa':23,'is':23,'isaiah':23,'jer':24,'jeremiah':24,'lam':25,'lamentations':25,'ezek':26,'ezekiel':26,'dan':27,'daniel':27,'hos':28,'hosea':28,'joel':29,'amos':30,'obad':31,'obadiah':31,'jon':32,'jonah':32,'mic':33,'micah':33,'nah':34,'nahum':34,'hab':35,'habakkuk':35,'zeph':36,'zephaniah':36,'hag':37,'haggai':37,'zech':38,'zechariah':38,'mal':39,'malachi':39,'matt':40,'mt':40,'matthew':40,'mk':41,'mark':41,'lk':42,'luke':42,'jn':43,'john':43,'act':44,'acts':44,'rom':45,'romans':45,'1 cor':46,'1 corinthians':46,'i cor':46,'i corinthians':46,'2 cor':47,'2 corinthians':47,'ii cor':47,'ii corinthians':47,'gal':48,'galatians':48,'eph':49,'ephesians':49,'phil':50,'philippians':50,'col':51,'colossians':51,'1 thess':52,'1 thessalonians':52,'i thess':52,'i thessalonians':52,'2 thess':53,'2 thessalonians':53,'ii thess':53,'ii thessalonians':53,'1 tim':54,'1 timothy':54,'2 tim':55,'2 timothy':55,'i tim':54,'i timothy':54,'ii tim':55,'ii timothy':55,'tit':56,'titus':56,'philem':57,'philemon':57,'heb':58,'hebrews':58,'jas':59,'james':59,'1 pet':60,'1 peter':60,'2 pet':61,'2 peter':61,'1 john':62,'2 john':63,'3 john':64,'i pet':60,'i peter':60,'ii pet':61,'ii peter':61,'i john':62,'ii john':63,'iii john':64,'jude':65,'rev':66,'revelation':66};

/*================
// our data objects
// ================*/
class Songbook {
  constructor(title, ccli=''){
    this.title = title;
    this.ccli = ccli;
    this.songs = [];
    this.scrip_index = new ScripIndex(); // list of IndexEntry's
    this.index = new Index();            // list of IndexEntry's
    this.cat_index = new CatIndex();     // list of CatIndexEntry's
    this.height = 0;
    this.height_after = 0;
  }
}

// Blank space at the top of a column: with the songbook's title across the top of the first page, each of that
// page's other columns starts below the title (paginate)
class TitleSpacer {
  constructor(height) {
    this.height = height;
    this.height_after = 0;
  }
}

class Index extends Array {
  constructor() {
    super();
    this.height = 0;
    this.height_after = 0;
  }
}

class ScripIndex extends Array {
  constructor() {
    super();
    this.height = 0;
    this.height_after = 0;
  }
}

class CatIndex extends Array {
  constructor() {
    super();
    this.height = 0;
    this.height_after = 0;
  }
}

class Category {
  constructor(category, height){
    this.category = category;
    this.height = height;
    this.height_after = 0;
  }
}

class IndexEntry {
  constructor(song, index_text, is_song_title){
    this.song = song;
    this.index_text = index_text.trim();
    this.is_song_title = is_song_title;
    this.height = 0;
    this.height_after = 0;
  }
}

class CatIndexEntry {
  //Same as above, could probably be changed to an extend the above.
  constructor(song, index_text, is_song_title){
    this.song = song;
    this.index_text = index_text.trim();
    this.is_song_title = is_song_title;
    this.height = 0;
    this.height_after = 0;
  } 
}

class Song {
  constructor(title, author, copyright='', ccli='', scripture_ref='', key='', introduction=null, categories=null){
    this.title = title.trim();
    this.author = author.trim();
    this.copyright = copyright.trim();
    this.ccli = ccli;
    this.scripture_ref = scripture_ref.trim();
    this.key = key.trim();
    if (this.key){
      this.key = 'Key: ' + this.key;
    }
    this.introduction = introduction;
    this.categories = categories || [];

    this.chunks = [];
    this.num = null;  // song number in songbook
    this.height = 0;
    this.height_after = 0;
  }
}

class Chunk {
  constructor(type){
    this.type = type;
    this.lines = [];
    this.num = null; // verse number if this.type == 'verse' else null
    this.height = 0;
    this.height_after = 0;
  }

  has_chords() {
    return this.lines.filter(l => Object.keys(l.chords).length).length !== 0;
  }
}

class Line {
  constructor(text, chords){
    this.text = text;
    this.chords = chords;
    this.height = 0;
    this.height_after = 0;
  }
}

/*=============
// Begin helper functions
//
//==============*/
function sort_scrip_index(scrip_ref){ 
  var x = scrip_ref.trim().replace('.','').split(/\s(?=\d)/); // [book, chapter:verse, ...] (a limit of 1 lost the chapter)
  let book_number;
  let chapter_number;
  let verse_number;
  
  // get the book number XX
  try {
    book_number = String(BIBLE_BOOK_ORDER_DICT[x[0]] ?? 99); // a book it doesn't know goes last
  }
  catch(error) {
    book_number = '99';
  }
  book_number = book_number.padStart(2,'0');
  
  // get chapter number YYY: its first number only ("1-2" is 1; the rest would make the key a wrong number)
  chapter_number = (x[1] || '').match(/^\d+/)?.[0] || '000';
  chapter_number = chapter_number.length < 4 ? chapter_number.padStart(3,'0') : '999';

  // get verse number ZZZ: the first one after the colon
  verse_number = (x[1] || '').match(/^\d+:(\d+)/)?.[1] || '000';
  verse_number = verse_number.length < 4 ? verse_number.padStart(3,'0') : '000';
 
  return book_number + chapter_number + verse_number;
}

//Parse song_object
function parse_song(song_object){  //json song object
  let title = song_object.title;
  if (title == '') {  // if not found title is null
    title = 'Untitled';
  }

  let author = song_object.authors;
  author = author.join(', ');
  
  let categories = song_object.categories;

  let ccli = song_object.cclis;

  let copyright = song_object.copyright;

  let scripture_ref = song_object.scripture_ref;
  scripture_ref = scripture_ref.join(', ');

  let key = song_object.key;

  let intro = song_object.introduction;
  
  //could sub some of these directly for song.____
  let song = new Song(title, author, copyright, ccli, scripture_ref, key, intro.trim(), categories);

  // parse song chunks
  let verse_num = 1;
  for(let chunk_ob of song_object.content) {
    let type = chunk_ob[0].type;
    let chunk = new Chunk(type);
    
    // skip comment chunks
    if (chunk.type == 'comment') {
      continue;
    }
    // increment verse count
    else if (chunk.type == 'verse') {
      chunk.num = verse_num;
      verse_num += 1;
    }

    // parse lines and chords in chunk
    for(let line of chunk_ob[1]) {
      let text = line;
      let chords = {};
      let tmp_line = expand_chord(line).split('\n');

      //parse chords and rest of line text
      //split line by <c> and </c>

      // Each run of letters on the chord line is one chord, over that spot in
      // the line of words. Finding where each chord starts and stops, instead
      // of looking for the space after it, keeps a chord at the end of a line
      // ("...stormy seas <c>Am</c>"): there is no space after that one, so it
      // used to be dropped and never printed.
      let tmp_chord = tmp_line[0];
      for(const chord of tmp_chord.matchAll(/\S+/g)) {
        chords[chord.index] = chord[0];
      }
      text = tmp_line[1];

      // done parsing line -- add it
      line = new Line(text, chords);
      
      chunk.lines.push(line);
    }

    // done parsing chunk -- add it
    song.chunks.push(chunk);
  }
  return song;
}


function parse(export_object, cfg) {

  // check if we are parsing a song and not a songbook
  if (export_object._id.startsWith('s-')) {
    let song = parse_song(export_object);
    song.num = 1;
    if (export_object.reading) { // a Bible reading on its own (#157): no number, its verses wrap
      song.reading = true;
      song.num = '';
    }
    return song;
  }


  // Ok we are doing a songbook
  // ==========================

  // parse songbook information
  let title = export_object.title;

  let songbook = new Songbook(title);
  // the songbook's sections ("— Hymns —", #180), in order: song.section counts them, 1 for the first. Each prints as a
  // heading before its first song (calc_heights).
  songbook.section_titles = (export_object.songrefs || []).filter(ref => ref && ref.id === 'section').map(ref => String(ref.title || '').trim());

  let song_num = 1;

  // iterate through all songs in the songbook
  for(let i = 0; i < export_object.songs.length; i++) {
    // index.html now puts the status on each song; an older cached index.html left it on songrefs
    let status = export_object.songs[i].status ?? export_object.songrefs[i]?.status;
    let reading = !!export_object.songs[i].reading; // a Bible reading (#157): always printed, no number, not in the indexes
    if(!reading && cfg.SONGS_TO_PRINT.indexOf(status)==-1){
      continue;
    }

    let song = parse_song(export_object.songs[i].doc);
    if (song.chunks.length == 0) {  // only comments, which aren't printed
      continue;
    }
    // where it is in the songbook's own list, and which of its sections ("— Hymns —") it's under (#180): moving
    // songs to fill gaps keeps each in its section, and a new order can be saved back to the songbook
    song.ref = export_object.songs[i].ref;
    song.section = export_object.songs[i].section || 0;
    if (reading) {
      song.reading = true;
      song.num = '';
      songbook.songs.push(song);
      continue;
    }
    song.num = song_num;
    song_num += 1;

    // done parsing song -- add it
    songbook.songs.push(song);

    // generate index entries for this song
    if(cfg.DISPLAY_INDEX != INDEX_OFF){
      songbook.index.push(new IndexEntry(song, song.title, true));
    }
    for(let cat of song.categories){  // an entry for each category in the song
      let exclude = false;
      for(let exc of cfg.INDEX_CAT_EXCLUDE){
        if(exc.indexOf(cat) != -1) { // cat matches exclusion
          exclude = true;
          break;
        }
      }
      if(!exclude){
        if(songbook.cat_index[cat]==undefined){
          songbook.cat_index[cat] = new CatIndex();
        }
        songbook.cat_index[cat].push(new CatIndexEntry(song, song.title, true));
      }
    }
    // add entries for scripture ref
    if(song.scripture_ref && cfg.DISPLAY_SCRIP_INDEX != INDEX_OFF){
      let scripture_refs = song.scripture_ref.split(/[,;]\s(?=[A-Za-z])/);
      for(let scripture_ref of scripture_refs){
        songbook.scrip_index.push(new IndexEntry(song, scripture_ref, true));
      }
    }
    // add some first line index entries
    if(cfg.INCLUDE_FIRST_LINE && cfg.DISPLAY_INDEX != INDEX_OFF){
      let first_verse = true;
      for(let chunk of song.chunks){
        // if this is a chorus chunk or a first verse chunk AND the first line is not the same as the song title
        if((chunk.type == 'chorus' || ((('verse', 'no label', INDENT_NO_LABEL).indexOf(chunk.type) > -1) && first_verse)) && 
          (chunk.lines.length > 0) && (chunk.lines[0].text.replace(/[^A-Za-z]/, '').toLowerCase() != song.title.replace(/[^A-Za-z]/, '').toLowerCase())) {
          songbook.index.push(new IndexEntry(song, chunk.lines[0].text, false));
          // TODO? at the moment, not including first line entries in cat index

          // don't do any more verse index entries -- we aren't on the first verse anymore
          if(('verse', 'no label', INDENT_NO_LABEL).indexOf(chunk.type)){
            first_verse = false;
          }
        }
      }
    } // done with index
  }
  // done parsing songbook -- return
  return songbook;
}


class PageMapping{
  constructor(page=null, startx=null, starty=null, endx=null, endy=null){
    //assert page is not null and startx is not null and starty is not null and endx is not null and endy is not null
    this.page = page;
    this.startx = startx;
    this.starty = starty;
    this.endx = endx;
    this.endy = endy;
  }
}

class PageLayout{
  //"""Interface required for objects doing page layout and ordering"""
  constructor(options) {
    //pass
  }

  get_page_width() {
    //'''Returns the width of each page (not piece of paper) based on the options passed to __init__'''
   // pass
  }

  get_page_height() {
    //'''Returns the height of each page (not piece of paper) based on the options passed to __init__'''
    //pass
  }

  page_order(pages) {
    //'''Returns a list of lists -- each inner list maps 0..n virtual pages to the physical paper'''
    //pass
  }

  previous_page_visible(previous_pages) {
    //'''Returns True or False -- looks at previous_pages to determine if the chorus needs to be duplicated'''
    //pass
  }
}

var page_layouts = [];
function register_page_layout(name, klass) {
  if(page_layouts.indexOf(name)!=-1) {
    console.log('ERROR!!!');
  }
  page_layouts[name] = klass;
}

class PageLayoutSimple {
  constructor(options) {
    this.cfg = options;
  }

  get_page_width() {
    return this.cfg.PAPER_WIDTH - (this.cfg.PAPER_MARGIN_RIGHT + this.cfg.PAPER_MARGIN_LEFT
                                  +this.cfg.PAGE_MARGIN_RIGHT  + this.cfg.PAGE_MARGIN_LEFT);
  }

  get_page_height() {
    return this.cfg.PAPER_HEIGHT - (this.cfg.PAPER_MARGIN_TOP + this.cfg.PAPER_MARGIN_BOTTOM
                                   +this.cfg.PAGE_MARGIN_TOP  + this.cfg.PAGE_MARGIN_BOTTOM);
  }

  page_order(pages) {
    let cfg = this.cfg;
    // helper function
    function _make_mapping(p) {
      return PageMapping(
          p,                                                                  //p
          cfg.PAPER_MARGIN_LEFT+cfg.PAGE_MARGIN_LEFT,                         //sx
          cfg.PAPER_MARGIN_TOP+cfg.PAGE_MARGIN_TOP,                           //sy
          cfg.PAPER_WIDTH-(cfg.PAPER_MARGIN_RIGHT+cfg.PAGE_MARGIN_RIGHT),     //ex
          cfg.PAPER_HEIGHT-(cfg.PAPER_MARGIN_BOTTOM+cfg.PAGE_MARGIN_BOTTOM)); //ey
    }

    return pages.map(p => _make_mapping(p));
  }

  previous_page_visible(previous_pages){
    return false;
  }
}

//register_page_layout('simple', PageLayoutSimple)

class PageLayoutColumn {
  constructor(options) {
    this.cfg = options;
  }

  get_page_width(margin=1) {
    let ret = (this.cfg.PAPER_WIDTH - (this.cfg.PAPER_MARGIN_RIGHT + this.cfg.PAPER_MARGIN_LEFT + this.cfg.COLUMN_GUTTER*(this.cfg.COLUMNS-1))) / this.cfg.COLUMNS;
    if (margin) {
      ret = ret - (this.cfg.PAGE_MARGIN_RIGHT + this.cfg.PAGE_MARGIN_LEFT);
    }
    return ret;
  }

  get_page_height() {
    return this.cfg.PAPER_HEIGHT - (this.cfg.PAPER_MARGIN_TOP + this.cfg.PAPER_MARGIN_BOTTOM
                                   +this.cfg.PAGE_MARGIN_TOP  + this.cfg.PAGE_MARGIN_BOTTOM);
  }

  page_order(pages) {
    let ret = [];
    let curent_paper_page = [];
    
    for(let p of pages) {
      let sx=this.cfg.PAPER_MARGIN_LEFT+this.cfg.PAGE_MARGIN_LEFT + (curent_paper_page.length)*(this.get_page_width(0)+this.cfg.COLUMN_GUTTER);
      let sy=this.cfg.PAPER_MARGIN_TOP+this.cfg.PAGE_MARGIN_TOP;
      let ex=sx + this.get_page_width(1); // margin=1 so margins not included in calc
      let ey=this.cfg.PAPER_HEIGHT-(this.cfg.PAPER_MARGIN_BOTTOM + this.cfg.PAGE_MARGIN_BOTTOM);

      curent_paper_page.push(new PageMapping(p, sx, sy, ex, ey));
      
      if(curent_paper_page.length >= this.cfg.COLUMNS) {
        ret.push(curent_paper_page);
        curent_paper_page = [];
      }
    }

    if(curent_paper_page.length > 0) {
      ret.push(curent_paper_page);
    }

    return ret;
  }

  previous_page_visible(previous_pages) {
    // if the previous_pages just completed the last column on the previous physical page
    if(previous_pages.length % this.cfg.COLUMNS == 0) {
      return false;
    }

    return true;
  }

  // Whether column n (counting from 0) is seen together with the column before it, with no page turn between
  // them (#180). Keeping a song whole uses it. Printed on one side, that's the columns of one side of the paper.
  same_view(n) {
    return n % this.cfg.COLUMNS != 0;
  }
}

// Printed on both sides and read like a book, the back of one sheet faces the front of the next: pages 2 and 3 are
// seen together, then 4 and 5, and so on (#180). (A booklet works out its own, PageLayoutBooklet.)
function facing_pages_view(cfg, n) {
  if (n % cfg.COLUMNS != 0) return true; // the same page
  const page = n / cfg.COLUMNS;          // the page column n starts, counting from 0
  return page > 0 && page % 2 == 0;
}

//register_page_layout('column', PageLayoutColumn)


function shift_mappings(mappings, right=0) {
  //'''Helper function to shift pagemappings left-right'''
  for(let map of mappings) {
    map.startx += right;
    map.endx   += right;
  }

  return mappings;
}

class PageLayoutColumn1Sided extends PageLayoutColumn {
  constructor(options) {
    super(options);

    // save old width and apply binder
    this.old_width = this.cfg.PAPER_WIDTH;
    this.cfg.PAPER_WIDTH = this.old_width - this.cfg.PAPER_MARGIN_GUTTER;
  }

  page_order(pages) {
    pages = PageLayoutColumn.prototype.page_order.call(this, pages);
    for(let pg of pages) {
      shift_mappings(pg, this.cfg.PAPER_MARGIN_GUTTER);
    }

    // return page size to normal
    this.cfg.PAPER_WIDTH = this.old_width;

    return pages;
  }
}

register_page_layout('single-sided', PageLayoutColumn1Sided);


class PageLayoutColumn2Sided extends PageLayoutColumn {
  constructor(options) {
    super(options);

    // save old width and apply binder
    this.old_width = this.cfg.PAPER_WIDTH;
    this.cfg.PAPER_WIDTH = this.old_width - this.cfg.PAPER_MARGIN_GUTTER;
  }

  page_order(pages) {
    pages = PageLayoutColumn.prototype.page_order.call(this, pages);
    for(const [i, pg] of Object.entries(pages)) {
      if(i % 2 == 0) {  // every other page must be shifted since we are printing double sided
        shift_mappings(pg, this.cfg.PAPER_MARGIN_GUTTER);
      }
    }

    // return page size to normal
    this.cfg.PAPER_WIDTH = this.old_width;

    return pages;
  }

  same_view(n) {
    return facing_pages_view(this.cfg, n);
  }
}

register_page_layout('double-sided', PageLayoutColumn2Sided);


class PageLayoutBooklet extends PageLayoutColumn {
  constructor(options) {
    super(options); // call super

    // mess with paper size -- make it half size with new height being old width and new width being 1/2 old height
    // we won't keep this messed up size, but it is needs to be messed up prior to the formatting stage
    this.old_width = this.cfg.PAPER_WIDTH;
    this.old_height = this.cfg.PAPER_HEIGHT;
    this.cfg.PAPER_HEIGHT = this.old_width;
    this.cfg.PAPER_WIDTH = (this.old_height - this.cfg.PAPER_MARGIN_GUTTER) / 2.0;
  }

  page_order(pages) {
    // first run through our parent (column layout) page order algorithm
    pages = PageLayoutColumn.prototype.page_order.call(this, pages);
    
    // now pages is a list of lists of PageMappings -- we need to map 4 of the inner lists onto each sheet of paper
    let paper_pages = [];
    // page mapping in booklet is: page4 and page1 on one side of a sheet of paper and page2 and page3 on the otherside
    //
    //  (outside sheet)      (inside sheet)
    // +---------------+    +---------------+
    // |       |       |    |       |       |
    // | Page4 | Page1 |    | Page2 | Page3 |
    // |       |       |    |       |       |
    // +---------------+    +---------------+
    // 

    let page1 = [];
    let page2 = [];
    let page3 = [];
    let page4 = [];

    // process pages in groups of 4
    for(let i = 0; i < pages.length; i += 4) {  // the range() above has no step, so it can't do this
      if ((i+0) < pages.length) {  // page 1 on physical paper
        page1 = shift_mappings(pages[i+0], this.cfg.PAPER_WIDTH + this.cfg.PAPER_MARGIN_GUTTER);  // shift right (include binder)
      }
      if ((i+1) < pages.length) {  // page 2 on physical paper
        page2 = pages[i+1];                                                   // no shift
      }
      if ((i+2) < pages.length) {  // page 3 on physical paper
        page3 = shift_mappings(pages[i+2], this.cfg.PAPER_WIDTH + this.cfg.PAPER_MARGIN_GUTTER);  // shift right (include binder)
      }
      if ((i+3) < pages.length) {  // page 4 on physical paper
        page4 = pages[i+3];                                                   // no shift

        // all 4 pages have now been found and shifted as needed
        // each is a list of page mappings, so join the lists (Python's page4+page1)
        paper_pages.push(page4.concat(page1));  // 4 and 1 on same page
        paper_pages.push(page2.concat(page3));  // 2 and 3 on following page
        
        // discard saved pages -- they are now in page list
        page1 = [];
        page2 = [];
        page3 = [];
        page4 = [];
      }
    }

    // add any pages that were defined but not added (adds only done in the loop when page 4 is reached)
    if (page1.length) {
      paper_pages.push(page1);
    }
    if (page2.length || page3.length) {
      paper_pages.push(page2.concat(page3));
    }

    // set the paper sizes back to normal (but flipped 90 degrees)
    this.cfg.PAPER_WIDTH = this.old_height;
    this.cfg.PAPER_HEIGHT = this.old_width;

    return paper_pages;
  }

  previous_page_visible(previous_pages) {
    // base our decision on what parent PageLayoutColumn would do
    let crosses_pages =  PageLayoutColumn.prototype.previous_page_visible.call(this, previous_pages);

    // but we have page 2 and page 3 opening across from each other
    // and page 4 and 1 open across from each other when the little booklets go together
    // ... so in one case we can see previous page even when columns say we shouldn't
    let physical_pages = Math.floor(previous_pages.length / this.cfg.COLUMNS);      // this.cfg.COLUMNS per page


    // if this is page 2 or 4 now, then prev. page is visible
    if (physical_pages % 4 == 2 || physical_pages % 4 == 0){
      return true; 
    }
    
    // default -- do parent's decision
    return crosses_pages;
  }

  same_view(n) {
    return n > 0 && this.previous_page_visible({ length: n }); // (it only counts the columns before)
  }
}

register_page_layout('booklet', PageLayoutBooklet);


class PageLayoutAdobeBooklet extends PageLayoutColumn {
  constructor(options) {
    super(options); // call super

    // mess with paper size -- make it half size with new height being old width and new width being 1/2 old height
    let old_width = this.cfg.PAPER_WIDTH;
    let old_height = this.cfg.PAPER_HEIGHT;
    this.cfg.PAPER_HEIGHT = old_width;
    this.cfg.PAPER_WIDTH = old_height / 2.0;
  }

  // Adobe Reader puts the pages into a booklet in this order, so they face each other as in a book
  same_view(n) {
    return facing_pages_view(this.cfg, n);
  }
}

register_page_layout('adobe-booklet', PageLayoutAdobeBooklet);

/*================
// Hindi and Arabic letters (#161)
// ================*/
// The PDF's own fonts (Times, Helvetica, Courier) only have Latin letters: Hindi (Devanagari) and Arabic came out as
// the wrong symbols. Text with those letters is now drawn a piece at a time, each piece in a font that has its
// letters: the Noto fonts in fonts/, loaded only when a book has such letters (load_script_fonts). Text without them
// goes the old way, so an English book prints just as it did.
//
// Arabic reads right to left. pdfkit joins the letters of one word right, but gets a whole line wrong (the words come
// out in the wrong order, or lose their spaces), so the pieces are put in order here, the way a browser shows them:
// - The text is cut into pieces: a run of Arabic letters, a run of Hindi letters, a run of other letters (English),
//   a number (with any : . , / - inside it, so "28:6" stays whole), or one other mark (a space, a bracket).
// - A line reads right to left when its first letter is Arabic, the same rule the song view uses (lineDir in lib.js).
// - A number goes the way of the letters before it. A space or a mark goes the way of the pieces on both sides of it
//   when they agree, else the line's way.
// - Pieces that go the same way stay together. In a right-to-left line those groups go right to left, and English
//   words inside keep their own left-to-right order. A bracket in a right-to-left group faces the other way.
var SCRIPT_FONTS = {
  arabic:     { regular: 'NotoNaskhArabic-Regular',    bold: 'NotoNaskhArabic-Bold' },
  devanagari: { regular: 'NotoSansDevanagari-Regular', bold: 'NotoSansDevanagari-Bold' },
};
var SCRIPT_LETTER = /[\p{Script=Arabic}\p{Script=Devanagari}]/u; // text with one of these goes the new way
var SCRIPT_TEXT = {
  arabic: /\p{Script_Extensions=Arabic}/u,
  devanagari: /\p{Script_Extensions=Devanagari}/u,
};
var SCRIPT_FONT_DATA = {}; // a font's name: its file, once loaded
var MIRRORED = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', '«': '»', '»': '«' };
// The pieces, in the order they're tried: a number (Western, Arabic or Hindi digits), Arabic letters and their marks,
// Hindi letters and their marks, other letters, then any one other character
var SCRIPT_PIECE = /(\p{Nd}+(?:[.,:\/٫٬-]\p{Nd}+)*)|(\p{scx=Arabic}[\p{scx=Arabic}\p{M}‌‍]*)|(\p{scx=Devanagari}[\p{scx=Devanagari}\p{M}‌‍]*)|(\p{L}[\p{L}\p{M}]*)|([\s\S])/gu;

// Loads the fonts a book needs, before it's laid out. Says which ones couldn't load (offline, on a device that never
// saved them): those letters print as the wrong symbols, as before, and the export page says so.
async function load_script_fonts(export_object) {
  const text = JSON.stringify(export_object);
  const wanted = [];
  for (const [script, fonts] of Object.entries(SCRIPT_FONTS)) {
    if (SCRIPT_TEXT[script].test(text)) wanted.push(fonts.regular, fonts.bold);
  }
  await Promise.all(wanted.filter(name => !SCRIPT_FONT_DATA[name]).map(async name => {
    try {
      const response = await fetch('fonts/' + name + '.ttf');
      if (response.ok) SCRIPT_FONT_DATA[name] = await response.arrayBuffer();
    } catch (err) {} // offline: left out
  }));
  return wanted.filter(name => !SCRIPT_FONT_DATA[name]);
}

// Each PDF document needs the fonts handed to it
function register_script_fonts(doc) {
  for (const [name, data] of Object.entries(SCRIPT_FONT_DATA)) {
    doc.registerFont(name, data);
  }
}

function has_script_letters(text) {
  return SCRIPT_LETTER.test(text);
}

// Whether text reads right to left: its first letter is Arabic
function reads_rtl(text) {
  const first = String(text).match(/\p{L}/u);
  return !!first && /\p{Script=Arabic}/u.test(first[0]);
}

// The font for a piece in a script: the Noto font (bold for a bold font), if it loaded; else the export's font
function script_font(script, font) {
  const name = /Bold/.test(font) ? SCRIPT_FONTS[script].bold : SCRIPT_FONTS[script].regular;
  return SCRIPT_FONT_DATA[name] ? name : font;
}

// Lays out a line with Hindi or Arabic letters: where each piece goes, left to right on the page, measured from the
// line's left end. Gives the pieces, the whole width, and whether the line reads right to left. rtl: true for a line
// with no letters to go by that still reads right to left (a line of only chords in an Arabic part).
function script_layout(doc, text, font, size, rtl_line=false) {
  const pieces = [];
  for (const m of text.matchAll(SCRIPT_PIECE)) {
    const [all, number, arabic, hindi, letters] = m;
    const piece = { text: all, start: m.index, end: m.index + all.length, font: font };
    if (number) {
      piece.kind = 'number';
      if (SCRIPT_TEXT.arabic.test(all)) piece.font = script_font('arabic', font);
      else if (SCRIPT_TEXT.devanagari.test(all)) piece.font = script_font('devanagari', font);
    }
    else if (arabic) { piece.kind = 'R'; piece.font = script_font('arabic', font); }
    else if (hindi) { piece.kind = 'L'; piece.font = script_font('devanagari', font); }
    else if (letters) piece.kind = 'L';
    else piece.kind = 'mark';
    pieces.push(piece);
  }
  const rtl = reads_rtl(text) || (rtl_line && !/\p{L}/u.test(text));
  const line_dir = rtl ? 'R' : 'L';

  // a number goes the way of the letters before it, or of English letters right after it ("2x" in "(2x)" stays
  // together, as a browser shows it)
  let last_letters = line_dir;
  pieces.forEach((p, i) => {
    if (p.kind == 'R' || p.kind == 'L') { p.dir = p.kind; last_letters = p.kind; }
    else if (p.kind == 'number') p.dir = (pieces[i + 1] && pieces[i + 1].kind == 'L') ? 'L' : last_letters;
  });
  // a space or a mark goes the way of the pieces on both sides, when they agree. (Two passes, one each way, so a
  // long line doesn't look back along itself for every space.)
  const way_before = [];
  let way = line_dir;
  pieces.forEach((p, i) => { way_before[i] = way; if (p.kind != 'mark') way = p.dir; });
  way = line_dir;
  for (let i = pieces.length - 1; i >= 0; i--) {
    const p = pieces[i];
    if (p.kind == 'mark') p.dir = (way == way_before[i]) ? way : line_dir;
    else way = p.dir;
  }

  // measure each piece; in a right-to-left group, a bracket faces the other way
  for (const p of pieces) {
    p.draw = (p.kind == 'mark' && p.dir == 'R') ? (MIRRORED[p.text] || p.text) : p.text;
    p.width = doc.font(p.font).fontSize(size).widthOfString(p.draw);
  }

  // put the pieces in order across the page
  const groups = [];
  for (const p of pieces) {
    if (groups.length && groups[groups.length - 1].dir == p.dir) groups[groups.length - 1].pieces.push(p);
    else groups.push({ dir: p.dir, pieces: [p] });
  }
  if (rtl) groups.reverse();
  let x = 0;
  for (const group of groups) {
    for (const p of (group.dir == 'R' ? group.pieces.slice().reverse() : group.pieces)) {
      p.x = x;
      x += p.width;
    }
  }
  return { pieces: pieces, width: x, rtl: rtl, size: size };
}

// Where a letter of the line starts on the page, from the line's left end. In Arabic letters, or a space between
// them, that's its right side. For a chord, which sits over the letter it starts at. Past the end of the line: the
// end, on the left in Arabic.
function script_char_x(doc, layout, index) {
  const p = layout.pieces.find(p => p.start <= index && index < p.end);
  if (!p) return { x: layout.rtl ? 0 : layout.width, rtl: layout.rtl };
  const before = p.draw.slice(0, index - p.start);
  const w = before ? doc.font(p.font).fontSize(layout.size).widthOfString(before) : 0;
  const right_side = p.dir == 'R' && p.kind != 'number';
  return right_side ? { x: p.x + p.width - w, rtl: true } : { x: p.x + w, rtl: false };
}

// Draws a line with Hindi or Arabic letters at x (its left end), or, given right_edge, ending there when it reads
// right to left. Every piece sits on the same baseline the export's font would.
// rtl: true puts it on the right whatever it says (a line under an Arabic song's title).
// rtl_line: a line with no letters in an Arabic part, such as "(2)": it reads right to left, as its chords do.
function draw_script_text(doc, font, size, text, x, y, right_edge=null, rtl=null, rtl_line=false) {
  const layout = script_layout(doc, text, font, size, rtl_line);
  if ((rtl ?? layout.rtl) && right_edge != null) x = right_edge - layout.width;
  doc.font(font).fontSize(size);
  const baseline = y + doc._font.ascender / 1000 * size;
  for (const p of layout.pieces) {
    if (/^\s+$/u.test(p.draw)) continue;
    if (p.font == font) {
      doc.font(font).fontSize(size).text(p.draw, x + p.x, y, { lineBreak: false });
    }
    else {
      doc.font(p.font).fontSize(size).text(p.draw, x + p.x, baseline, { lineBreak: false, baseline: 'alphabetic' });
    }
  }
  return layout;
}

function myStringWidth(text, font, size, doc=null) {
  if(doc == null) {
    doc = new PDFDocument();
  }
  if(has_script_letters(text)) {
    return script_layout(doc, text, font, size).width;
  }

  doc.font(font);
  doc.fontSize(size);

  let s = doc.widthOfString(text);
  //let s = stringWidth(text, font, size);  //PDFFUNCTION!!!!!!!!!
  return s;
}

function word_wrap(text, width, font, size, hanging_indent=0, doc) {
  let Line_object;
  let orig_text;
  let chords;
  if(text instanceof Line){
    Line_object = true;
    orig_text = text;   // save original line object
    chords = Object.assign({}, text.chords);  // a copy, so the line keeps its own chords
    text = text.text;
  }
  else{
    Line_object = false;
  }

  if(text.trim() == ''){
    // A line of just chords (an intro riff, say) still prints its chords: with
    // nothing to wrap, the line goes out as it is.
    if(Line_object && Object.keys(chords).length) return [orig_text];
    return [];
  }
  //""" Returns a list of strings that will fit inside width """
  let out = [];
  text = text.split(' ');
  while(text.length > 0) {
    let num_words = text.length;

    while((num_words > 1) && (myStringWidth(text.slice(0, num_words).join(' '), font, size, doc) > width)) {
      num_words = num_words - 1; // try again minus one word
    }
    
    // num_words is now the most that can fit this line
    let new_text = text.splice(0, num_words).join(' ');

    let new_chords = {};

    if(Line_object) {
      // A chord at the end of the words sits at the length of the words, not
      // short of it: "<=" keeps it on this line instead of pushing it to the
      // next one (where a last line has nothing left to hold it, and the chord
      // would be lost).
      for(let item of Object.keys(chords)){
        if(item <= new_text.length){
          new_chords[item] = chords[item];
          delete chords[item];
        }
      }
      // The words can end in a space now (a chord at the end of the line sits
      // on one), and a space wrapped onto a line of its own is a blank line on
      // the page: only add a line that has words or chords on it.
      if(new_text.trim() != '' || Object.keys(new_chords).length) {
        out.push(new Line(new_text,new_chords));
      }
      for(let item of Object.keys(chords)){
        chords[item - (new_text.length+1)] = chords[item];
        delete chords[item];
      }
    }
    else {  //normal text
      out.push(new_text);
    }

    // we just added the first line
    if(out.length == 1) {
      width -= hanging_indent;
    }
  }

  return out;
}

// rtl_part: the line is in an Arabic part, so a line of only chords goes right to left too (#161)
function print_chords(doc, cfg=null, font_size=null, y_offset=null, x_offset=null, page_mapping=null, line=null, right_edge=null, rtl_part=false) {
  //assert null not in (doc, cfg, font_size, y_offset, x_offset, page_mapping, line)

  // The chords print at the export's chord size. A long line the export shrinks to fit shrinks its chords as much.
  const chord_size = font_size * (cfg.SONGCHORD_SIZE / cfg.SONGLINE_SIZE);
  const offsets = Object.keys(line.chords).map(Number).sort((a, b) => a - b);
  const chords = []; // each chord: where it starts on the chord line, its width, and where it goes over the words

  // A line with Hindi or Arabic letters (#161): each chord over the letter it starts at, as print_line lays the line
  // out. In a word that reads right to left that's the word's right side, so the chord ends there. A line of only
  // chords in an Arabic part reads right to left too: the first chord at the right end, the next ones to its left.
  if(has_script_letters(line.text) || (rtl_part && !/\p{L}/u.test(line.text))) {
    const layout = script_layout(doc, line.text, cfg.FONT_FACE, font_size, rtl_part);
    const line_x = layout.rtl ? (right_edge ?? page_mapping.endx) - layout.width : page_mapping.startx + x_offset;
    for(const char_offset of offsets) {
      const at = script_char_x(doc, layout, char_offset);
      const chord = line.chords[char_offset];
      const width = doc.font(cfg.FONT_FACE).fontSize(chord_size).widthOfString(chord);
      chords.push({ chord, char_offset, width, rtl: at.rtl, x: line_x + (at.rtl ? at.x - width : at.x) });
    }
  }
  else {
    for(const char_offset of offsets) {
      const words_x = myStringWidth(line.text.slice(0, char_offset), cfg.FONT_FACE, font_size, doc);
      const chord = line.chords[char_offset];
      // (measuring the words leaves the font at their size: the chord is measured at its own)
      const width = doc.font(cfg.FONT_FACE).fontSize(chord_size).widthOfString(chord);
      chords.push({ chord, char_offset, width, rtl: false, x: page_mapping.startx + x_offset + words_x });
    }
  }

  // Chords past the end of the words (#161), or on a line with no words at all ("Am  G   E" for an intro). The words
  // are filled out with spaces to reach them, and a space is much narrower than a chord, so chords set over those
  // spaces ran into each other ("GD"). Past the end of the words, each chord keeps at least as much room after the
  // chord before it as the chord line had between them: the spaces typed there (at least one), at the chord's size.
  // Chords over the words stay over their letters. If that room would push a chord past the column's edge (a long
  // intro line), the line's chords keep the places they had before instead, close together but all on the page.
  doc.font(cfg.FONT_FACE).fontSize(chord_size);
  const words_end = line.text.trimEnd().length;
  const column_right = right_edge ?? page_mapping.endx, column_left = page_mapping.startx;
  const spaced = chords.map(c => c.x);
  let fits = true;
  chords.forEach((c, i) => {
    const before = chords[i - 1];
    if(!before || c.char_offset < words_end || before.rtl != c.rtl) return;
    const room = doc.widthOfString(' '.repeat(Math.max(1, c.char_offset - (before.char_offset + before.chord.length))));
    if(c.rtl) spaced[i] = Math.min(c.x, spaced[i - 1] - room - c.width); // to the left, in Arabic
    else spaced[i] = Math.max(c.x, spaced[i - 1] + before.width + room);
    if(spaced[i] != c.x && (spaced[i] < column_left || spaced[i] + c.width > column_right)) fits = false;
  });

  chords.forEach((c, i) => {
    doc.text(c.chord, fits ? spaced[i] : c.x, page_mapping.starty + y_offset, { lineBreak: false });
  });
  return y_offset + cfg.SONGCHORD_SIZE + cfg.SONGCHORD_SPACE;
}


// right_edge: where a line in Arabic ends (it lines up on the right, as Arabic does), for a song's lines and titles.
// rtl: true puts the line there whatever it says, for the lines of an Arabic song's heading (its author and key, its
// copyright), which can be in English. An index entry has neither: it keeps its place on the left, with its words in
// right-to-left order. rtl_line: a line with no letters in an Arabic part, such as "(2)", which reads right to left
// like the part, so it lines up with its chords.
function print_line(doc, font_face=null, font_size=null, y_offset=null, x_offset=0, line_space=null, page_mapping=null, line=null, right_edge=null, rtl=null, rtl_line=false) {
  //assert null not in (pdf, font_face, font_size, y_offset, line_space, page_mapping, line)

//DBG  // rect around text
//DBG  pdf.setStrokeColor('blue')
//DBG  pdf.rect(page_mapping.startx+x_offset, page_mapping.starty-y_offset,
//DBG      pdf.stringWidth(line, font_face, font_size), font_size, fill=False)
//DBG  // rect for line space
//DBG  pdf.setStrokeColor('green')
//DBG  pdf.setFillColor('green')
//DBG  pdf.rect(page_mapping.startx+x_offset, page_mapping.starty-(y_offset + line_space),
//DBG      pdf.stringWidth(line, font_face, font_size), line_space, fill=True)
//DBG  // big rect around everything
//DBG  pdf.setStrokeColor('red')
//DBG  pdf.rect(page_mapping.startx+x_offset, page_mapping.starty-(y_offset + line_space),
//DBG      pdf.stringWidth(line, font_face, font_size), font_size+line_space)
//DBG  // reset
//DBG  pdf.setStrokeColor('black')
//DBG  pdf.setFillColor('black')

  if(has_script_letters(line) || rtl_line) { // Hindi or Arabic letters (#161)
    draw_script_text(doc, font_face, font_size, line, page_mapping.startx+x_offset, page_mapping.starty + y_offset, right_edge, rtl || rtl_line || null, rtl_line);
  }
  else {
    doc.font(font_face).fontSize(font_size);
    let x = page_mapping.startx+x_offset;
    if(rtl && right_edge != null) { // English in an Arabic song's heading (#161)
      x = right_edge - doc.widthOfString(line);
    }
    doc.text(line, x, page_mapping.starty + y_offset, { lineBreak: false });
  }

  y_offset += font_size;
  return y_offset + line_space;
}

// A section's heading (#180): the book title's font, a third bigger than a song's title (to the half point), so it
// gets smaller with the rest when Auto makes the text smaller
function section_heading_size(cfg) {
  return Math.round(cfg.SONGTITLE_SIZE * 1.3 * 2) / 2;
}

function page_height(p) {
  let h = 0; 
  for(let i of p) {
    h += i.height + i.height_after;
  }
  return h;
}

function paginate(songbook, cfg) {
  /* returns a list of pages: each page is a list of things to show on that page 
      Songbook and Song objects only count for titles and headers - chunks have to be listed separate

      *** calculations MUST be kept in sync with calc_heights and format_page
  */

  function height_of_introduction_plus_first_chunk(chunks) {
    let height = 0;
    for(let c of chunks) {
      height += c.height;
      if(c.type != 'introduction') {
        break;
      }
    }
    return height;
  }

  let USABLE_HEIGHT = cfg.PAPER_HEIGHT - (cfg.PAGE_MARGIN_BOTTOM + cfg.PAGE_MARGIN_TOP + cfg.PAPER_MARGIN_BOTTOM + cfg.PAPER_MARGIN_TOP);
  let pages = [];
  let p;
  let list_of_songs;

  // we may be called with just a song and not a songbook
  if(songbook instanceof Song) {
    list_of_songs = [songbook];
    p = [];
  }
  else {
    list_of_songs = songbook.songs;
    p = [songbook];
    if(cfg.BOOKTITLE_MODE == 'page') { // a title page: the songs start on the next sheet (or booklet page)
      pages.push(p);
      while(pages.length % cfg.COLUMNS != 0) {
        pages.push([]);
      }
      p = [];
    }
  }
  // A heading across the top of a page (the songbook's title, or an index's heading, below): the page's other
  // columns start with a space as tall as it, so they line up under it. span is that page's first column and
  // the heading's height; each new column starts empty unless it's one of that page's other columns.
  let span = (cfg.BOOKTITLE_MODE == 'span' && !(songbook instanceof Song)) ? { start: 0, height: songbook.height } : null;
  const new_page = () => (span && pages.length > span.start && pages.length < span.start + cfg.COLUMNS)
    ? [new TitleSpacer(span.height)] : [];
  const has_content = page => page.some(item => !(item instanceof TitleSpacer)); // a column with only that space is still empty
  // An index on its own page starts a fresh page, and its heading takes the book title's look: across the top
  // when the title is across the top or on its own page (a page with only "Index" on it would waste a page).
  // Otherwise, or an index right after the songs, its heading stays at the top of its column.
  const push_index_heading = (heading, setting) => {
    heading.span = (cfg.BOOKTITLE_MODE == 'span' || cfg.BOOKTITLE_MODE == 'page')
      && setting == INDEX_ON_NEW_PAGE && p.length == 0 && pages.length % cfg.COLUMNS == 0;
    if(heading.span) {
      span = { start: pages.length, height: heading.height };
    }
    p.push(heading);
  };

  let songs_have_been_added = false;

  // Keeping each song whole (#180, "Each song starts": 'whole'). A song can go on to the next column, or onto the
  // page facing this one, but not over a page turn: one that would starts on the next page instead (unless it's
  // too long to fit on any page, then it runs on from here as before). With MOVE_SONGS, before leaving a gap a
  // later song that does fit there is moved up, from no more than that many places on. A Bible reading (#157) moves
  // like a song: people put songs where they want them too, and Move songs is how they say the order can change.
  // Nothing moves out of its section ("— Hymns —", song.section): the PDF doesn't show sections, but the songbook does.
  const keep_whole = cfg.KEEP_WHOLE && !cfg.START_SONG_ON_NEW_PAGE;
  const order = list_of_songs.slice(); // the songs in the order they print
  // the space a heading across the top takes at the top of column col (as new_page() leaves it)
  const spacer_at = col => (span && col > span.start && col < span.start + cfg.COLUMNS) ? span.height : 0;
  // Where a song would end if it started in column col with used points of it filled: the column it ends in. The
  // same steps as the loop below (keep them alike): its title and first part go together, then part by part.
  const end_column = (song, col, used) => {
    if(used + song.height + height_of_introduction_plus_first_chunk(song.chunks) > USABLE_HEIGHT) {
      col++;
      used = spacer_at(col);
    }
    used += song.height + song.height_after;
    for(const chunk of song.chunks) {
      if(used + chunk.height - (chunk.last_chunk ? 0 : cfg.SONGLINE_SPACE) > USABLE_HEIGHT) {
        col++;
        used = spacer_at(col);
      }
      used += chunk.height + chunk.height_after;
    }
    return col;
  };
  // whether a song starting there would end with no page turn
  const fits_in_view = (song, col, used) => {
    const end = end_column(song, col, used);
    for(let c = col + 1; c <= end; c++) {
      if(!cfg.page_layout.same_view(c)) return false;
    }
    return true;
  };
  const song_size = song => song.chunks.reduce((h, c) => h + c.height + c.height_after, song.height);

  for(let i = 0; i < order.length; i++) {
    let song = order[i];
    if(keep_whole && !fits_in_view(song, pages.length, page_height(p))) {
      // the biggest of the next few songs that fits here
      let pick = -1;
      for(let j = i + 1; j < order.length && j - i <= cfg.MOVE_SONGS && order[j].section == song.section; j++) {
        if(fits_in_view(order[j], pages.length, page_height(p)) && (pick < 0 || song_size(order[j]) > song_size(order[pick]))) {
          pick = j;
        }
      }
      if(pick >= 0) {
        song = order.splice(pick, 1)[0];
        order.splice(i, 0, song);
      }
      else {
        // the next page: the first column after this one that starts a new view
        let next = pages.length + 1;
        while(cfg.page_layout.same_view(next)) next++;
        if(fits_in_view(song, next, spacer_at(next))) {
          while(pages.length < next) {
            pages.push(p);
            p = new_page();
          }
        }
      }
    }

    // if cfg says each song on a new page and this isn't the first song in the book
    // or if we can't fit the song header and a non-intro chunk on the page go to the next page
    if(cfg.START_SONG_ON_NEW_PAGE && songs_have_been_added || page_height(p) + song.height + height_of_introduction_plus_first_chunk(song.chunks) > USABLE_HEIGHT) {
      pages.push(p);
      p = new_page(); // new page
      // A "page" here is one column. To start on a new sheet (or booklet page), leave the rest of this one's
      // columns empty (#145).
      if(cfg.START_SONG_ON_NEW_PAGE == 'page' && songs_have_been_added) {
        while(pages.length % cfg.COLUMNS != 0) {
          pages.push([]);
        }
      }
    }

    // song header will fit
    p.push(song);

    // now songs have been added :-)
    songs_have_been_added = true;

    let chorus = [];
    // fit as many chunks as we can
    //for idx,chunk in enumerate(song.chunks):
    for(const [idx, chunk] of Object.entries(song.chunks)) {

      // to maximize space usage we can usually subtract SONGLINE_SPACE because
      // we don't need it at the bottom of a page -- HOWEVER, if the last chunk
      // has copyright info, we can't remove SONGLINE_SPACE because it is not
      // at the bottom of the page
      let songline_correct;
      if(chunk.last_chunk) { // last_chunk only set when there is copyright for the song
        songline_correct = 0;
      }
      else {
        songline_correct = cfg.SONGLINE_SPACE;
      }

      // this chunk doesn't fit -- next page 
      if(page_height(p) + (chunk.height - songline_correct) > USABLE_HEIGHT) {
        pages.push(p);
        p = new_page(); // new page

        // duplicate the chorus on each new page/column/etc if the page layout says it is needed
        // Also ... if there are enough verses left in this song (i.e. > 1) then we want to dupe the chorus AFTER adding the verse
        if(chorus.length != 0 && !cfg.page_layout.previous_page_visible(pages)) {

          // this chunk and at least one more are still to go -- so do chunk, chorus, chunk... end-of-song
          // UNLESS this chunk is a chorus, in which case we want to print any pre-choruses first
          if(idx+1 < song.chunks.length && chunk.type.indexOf('chorus') == -1) {
            p.push(chunk);
            p.push(...chorus); // extend with chorus(es)
          }
          else {  // this is the last chunk in the song -- do chorus, chunk, end-of-song
            p.push(...chorus); // extend with chorus(es)
            p.push(chunk);
          }
        }

        else { // no chorus stuff ... just add it 
          p.push(chunk);
        }
      }

      else { // space for this chunk
        p.push(chunk);
      }
      if(chunk.type.indexOf('chorus') > -1) {
        chorus.push(chunk);
      }
    }
    // done with chunks in song -- on to next song
  }
  // Songs moved to fill gaps print in their new order (lay_out() numbers them again)
  const moved = order.some((song, i) => song !== list_of_songs[i]);
  if(moved) {
    songbook.songs = order;
  }
  // done with all songs in songbook -- add final song page if cat_index starts on next page and len(p) > 0

  if(cfg.DISPLAY_CAT_INDEX == INDEX_ON_NEW_PAGE) {
    // Fresh page if current page has anything on it.
    if(has_content(p)) {
      pages.push(p);
      p = new_page();
    }
    // add pages until previous page not visible so index is not visible from last song 
    while(cfg.page_layout.previous_page_visible(pages)) {
      pages.push(p);
      p = new_page();
    }
  }

  // now do category index pages if we are paginating a songbook
  if((songbook instanceof Songbook) && cfg.DISPLAY_CAT_INDEX != INDEX_OFF) {
    // create a new page if no room on current page
    if(page_height(p) + songbook.cat_index.height > USABLE_HEIGHT) {
      pages.push(p);
      p = new_page();
    }

    // add cat_index title to page
    push_index_heading(songbook.cat_index, cfg.DISPLAY_CAT_INDEX);
    const cat_entries = Object.entries(songbook.cat_index).sort();
    for(let cat of cat_entries) { //!!!!IS THIS SORTED ?
      if(cat[1] instanceof Array) {
        if((page_height(p) + songbook.cat_index.cat_height + cat[1].height) > USABLE_HEIGHT) {  // can't fit category + one index entry
          pages.push(p);
          p = new_page();
        }
        p.push(new Category(cat[0], songbook.cat_index.cat_height));

        // sort cat_index entries then add to page
        let entries = cat[1].sort(function(a, b) {
          var nameA = a.index_text.toLowerCase(); // ignore upper and lowercase
          var nameB = b.index_text.toLowerCase(); // ignore upper and lowercase
          if (nameA < nameB) {
            return -1;
          }
          if (nameA > nameB) {
            return 1;
          }
          // names must be equal
          return 0;
        });

        for(let index_entry of entries) {
          // if there is no room for this entry, then the page is complete and we start a new one
          if ((page_height(p) + index_entry.height) > USABLE_HEIGHT) {
            pages.push(p);
            p = new_page();
          }

          // add the cat_index entry
          p.push(index_entry);
        }
      }
    }
  }
 
  // done with category index -- add last page if scripture index starts on next page and len(p) > 0
  if(cfg.DISPLAY_SCRIP_INDEX == INDEX_ON_NEW_PAGE) { 
    // Fresh page if current page has anything on it.
    if(has_content(p)) {
      pages.push(p);
      p = new_page();
    }
    // add pages until previous index is not visible so index is not visible
    while(cfg.page_layout.previous_page_visible(pages)){
      pages.push(p);
      p = new_page();
    }
  }

  // now do scripture index pages if we are paginating a songbook
  if(songbook instanceof Songbook && cfg.DISPLAY_SCRIP_INDEX != INDEX_OFF) {
    // create a new page if no room on current page
    if(page_height(p) + songbook.index.height > USABLE_HEIGHT) {
      pages.push(p);
      p = new_page();
    }

    // add index title to page
    push_index_heading(songbook.scrip_index, cfg.DISPLAY_SCRIP_INDEX);

    // sort index entries then add to page
    let entries = songbook.scrip_index.sort(function(a,b) {
      let a_num = parseInt(sort_scrip_index(a.index_text.toLowerCase()));
      let b_num = parseInt(sort_scrip_index(b.index_text.toLowerCase()));
      let response = 0;
      if(a_num > b_num){
        response = 1;
      }
      else if(b_num > a_num){
        response = -1;
      }
      return response;
    });

    for(let index_entry of entries) {
      // if there is no room for this entry, then the page is complete and we start a new one
      if ((page_height(p) + index_entry.height) > USABLE_HEIGHT) {
        pages.push(p);
        p = new_page();
      }

      // add the index entry
      p.push(index_entry);
    }
  }

  // done with scripture index -- add final page if index starts on next page and len(p) > 0
  if(cfg.DISPLAY_INDEX == INDEX_ON_NEW_PAGE) {
    // Fresh page if current page has anything on it.
    if(has_content(p)) {
      pages.push(p);
      p = new_page();
    }
    // add pages until previous index is not visible so index is not visible
    while(cfg.page_layout.previous_page_visible(pages)) {
      pages.push(p);
      p = new_page();
    }
  }

  // now do regular index pages if we are paginating a songbook
  if(songbook instanceof Songbook && cfg.DISPLAY_INDEX != INDEX_OFF) {
    // create a new page if no room on current page
    if(page_height(p) + songbook.index.height > USABLE_HEIGHT) {
      pages.push(p);
      p = new_page();
    }

    // add index title to page
    push_index_heading(songbook.index, cfg.DISPLAY_INDEX);

    // sort index entries then add to page
    let entries = songbook.index.sort(function(a,b) { 
      let a_sort = a.index_text.toLowerCase();
      let b_sort = b.index_text.toLowerCase();
      if(a_sort > b_sort){
        return 1;
      }
      else if(b_sort > a_sort) {
        return -1;
      }
      else {
        return 0;
      }
    });


    for(let index_entry of entries) {
      // if there is no room for this entry, then the page is complete and we start a new one
      if((page_height(p) + index_entry.height) > USABLE_HEIGHT) {
        pages.push(p);
        p = new_page();
      }

      // add the index entry
      p.push(index_entry);
    }
  }

  // add final page (index or last song page if index is disabled)
  if(has_content(p)) {
    pages.push(p);
  }

  pages.moved = moved;
  return pages;
}


function calc_heights(songbook, cfg, doc) {
  //"""Calculates heights of songbook pieces -- calculations MUST be kept in sync with format_page and paginate"""
  // calc heights of elements and store in songbook object tree

  // we may be called with just a song even though the variable name suggests otherwise
  let list_of_songs;
  let index;
  let scrip_index;
  let cat_index;
  if(songbook instanceof Song) {
    list_of_songs = [songbook];
    index = [];
    scrip_index = [];
    cat_index = [];
  }
  else {
    list_of_songs = songbook.songs;
    if(!cfg.HIDE_BOOKTITLE){
      songbook.height = cfg.BOOKTITLE_SIZE + cfg.BOOKTITLE_SPACE;
    }
    else {
      songbook.height = 0;
    }

    // category index
    if(cfg.DISPLAY_CAT_INDEX != INDEX_OFF) {
      cat_index = songbook.cat_index;
      songbook.cat_index.height = cfg.INDEX_TITLE_SIZE + cfg.INDEX_TITLE_SPACE;
      songbook.cat_index.cat_height = cfg.INDEX_CAT_SIZE + cfg.INDEX_CAT_SPACE + cfg.INDEX_CAT_B4;
    }
    else {
      cat_index = [];
    }

    // scripture index
    if(cfg.DISPLAY_SCRIP_INDEX != INDEX_OFF) {
      scrip_index = songbook.scrip_index;
      songbook.scrip_index.height = cfg.INDEX_TITLE_SIZE + cfg.INDEX_TITLE_SPACE;
      if(cfg.DISPLAY_SCRIP_INDEX == INDEX_NO_PAGE_BREAK) {  // only add space before if not starting on a new page
        songbook.scrip_index.height += cfg.INDEX_TITLE_B4;
      }
    }
    else {
      scrip_index = []; // make scripture index height calculation loop be empty
    }

    // index
    if(cfg.DISPLAY_INDEX != INDEX_OFF) {
      index = songbook.index;
      songbook.index.height = cfg.INDEX_TITLE_SIZE + cfg.INDEX_TITLE_SPACE;
      if(cfg.DISPLAY_INDEX == INDEX_NO_PAGE_BREAK){  // only add space before if not starting on a new page
        songbook.index.height += cfg.INDEX_TITLE_B4;
      }
    }
    else {
      index = []; // make index height calculation loop be empty
    }
  }
  
  //myStringWdith('8 is copied from format_page - keep them in sync 
  let chunk_width = (cfg.page_layout.get_page_width() - myStringWidth('8)   ', cfg.FONT_FACE, cfg.SONGLINE_SIZE, doc));
  // A section's heading (#180) goes before its first song, as part of that song's heading, so it never sits alone at
  // the bottom of a column. (Songs never move out of their section, but the first song in it can change: paginate
  // measures again after moving songs.) A section with no title, or with no song printed, has no heading.
  const section_titles = songbook instanceof Song ? [] : (songbook.section_titles || []);
  const section_size = section_heading_size(cfg);
  let last_section = 0;
  for(let song of list_of_songs) {
    song.height = 0;
    let song_title;

    song.section_heading = [];
    const section = song.section || 0;
    if(section != last_section && section_titles[section - 1]) {
      song.section_heading = word_wrap(section_titles[section - 1], cfg.page_layout.get_page_width(), cfg.FONT_FACE, section_size, 0, doc);
      song.height += (section_size + cfg.SONGTITLE_SPACE) * song.section_heading.length + cfg.SONGTITLE_SPACE;
    }
    last_section = section;

    if(song.reading) { // a Bible reading: just its reference
      song_title = song.title;
    }
    else if(cfg.SCRIPTURE_LOCATION == SCRIPTURE_IN_TITLE && song.scripture_ref) {
      let num = song.num;
      let title = song.title + '(' + song.scripture_ref + ')';
      song_title = cfg.SONGTITLE_FORMAT.replace('${title}',title).replace('${num}',song.num);
    }
    else {
      let num = song.num;
      let title = song.title;
      song_title = cfg.SONGTITLE_FORMAT.replace('${title}',title).replace('${num}',song.num);
    }

    song.rtl = reads_rtl(song.title); // an Arabic title: the song's heading goes on the right (#161)
    song.num_width = song.reading ? 0 :myStringWidth(cfg.SONGTITLE_FORMAT.replace('${title}','').replace('${num}',song.num), cfg.FONT_FACE, cfg.SONGTITLE_SIZE, doc)*1.5;

    // Word wrap title as needed
    song.title_wrapped = word_wrap(song_title, cfg.page_layout.get_page_width(), cfg.FONT_FACE, cfg.SONGTITLE_SIZE, song.num_width, doc);
    // add to height for each line
    //song.height += sum(cfg.SONGTITLE_SIZE + cfg.SONGTITLE_SPACE for line in song.title_wrapped);
    song.height += (cfg.SONGTITLE_SIZE + cfg.SONGTITLE_SPACE)*song.title_wrapped.length;

    // small text that goes under the title
    let small_text = [];
    if(song.author) {
      small_text.push(song.author);
    }

    if(cfg.SCRIPTURE_LOCATION == SCRIPTURE_UNDER_TITLE && song.scripture_ref) {
      small_text.push(song.scripture_ref);
    }

    if(song.key) {
      small_text.push(song.key);
    }

    // wrap small_text
    small_text = small_text.join(' '.repeat(8));
    song.small_text = word_wrap(small_text, cfg.page_layout.get_page_width(), cfg.FONT_FACE, cfg.SMALL_SIZE, 0, doc);
    // add height of wrapped small_text
    song.height += (cfg.SMALL_SIZE + cfg.SMALL_SPACE)*song.small_text.length;


    // introduction if applicable -- not shown when chords are not shown
    if(song.introduction && cfg.DISPLAY_CHORDS){
      song.height += cfg.SONGCHORD_SIZE + cfg.SONGCHORD_SPACE;
    }
    for(let chunk of song.chunks) {
      chunk.last_chunk = false;  // the real last chunk is set true after loop
      chunk.song_rtl = song.rtl; // an Arabic song's copyright goes on the right, like its title (#161)

      // when word wrapping lines we need to split so chunk.lines is right length.
      // A Bible reading's verses always wrap (#157): a verse is a sentence or more, too long to shrink to fit
      if(cfg.RESIZE_PERCENT == 0 || song.reading) {  // 0 means we are wrapping
        let split_lines = [];
        for(let line of chunk.lines) {
          let split_line = word_wrap(line, chunk_width, cfg.FONT_FACE, cfg.SONGLINE_SIZE, 0, doc); 
          split_lines.push(...split_line);
        }

        chunk.lines = split_lines;
      }

      chunk.height = cfg.SONGCHUNK_B4 + chunk.lines.length * (cfg.SONGLINE_SIZE + cfg.SONGLINE_SPACE);
      if(VARIABLE_INDENT.indexOf(chunk.type) == -1){                     // if not a verse, intro, or  unlabeled chunk, we put
        chunk.height += cfg.SONGLINE_SIZE + cfg.SONGLINE_SPACE;  // Chorus, Pre-Chorus, Bridge, etc on a separate line
      }

      // space for chords
      if(cfg.DISPLAY_CHORDS && chunk.has_chords()){
        chunk.height += chunk.lines.length * (cfg.SONGCHORD_SIZE + cfg.SONGCHORD_SPACE);
      }

      // set height on lines (currently unused?)
      for(let l of chunk.lines) {
        l.height = cfg.SONGLINE_SIZE + cfg.SONGLINE_SPACE;
        if(cfg.DISPLAY_CHORDS && chunk.has_chords()){
          l.height += cfg.SONGCHORD_SIZE + cfg.SONGCHORD_SPACE;
        }
      }
    }

    // after looping through chunks and setting their height, any copyright_footer height is added to the last chunk
    // no copyright_footer if no copyright
    if(song.copyright) {
      let copyright_text = song.copyright + '.';
      if(song.ccli) {
        copyright_text = copyright_text + '  Used By Permission. CCLI License #'+cfg.CCLI;
      }

      song.chunks[song.chunks.length-1].last_chunk = true;  // lets the formatter know to print the copyright_footer
      song.chunks[song.chunks.length-1].copyright_footer = word_wrap(copyright_text, cfg.page_layout.get_page_width(), cfg.FONT_FACE, cfg.COPYRIGHT_SIZE, 0, doc);
      // add space for each line in copyright_footer
      song.chunks[song.chunks.length-1].height += cfg.SONGCHUNK_B4 + (cfg.COPYRIGHT_SIZE + cfg.COPYRIGHT_SPACE)*song.chunks[song.chunks.length-1].copyright_footer.length;
    }

    // end of song -- add SONG_SPACE_AFTER to last chunk (will be after the copyright) if there are chunks in song
    if(song.chunks.length > 0) {
      song.chunks[song.chunks.length-1].height_after = cfg.SONG_SPACE_AFTER;
    }
  }

  // index
  for(let index_entry of index) {
    if(index_entry.is_song_title) {
      index_entry.height = cfg.INDEX_SONG_SIZE + cfg.INDEX_SONG_SPACE;
    }
    else {
      index_entry.height = cfg.INDEX_FIRST_LINE_SIZE + cfg.INDEX_FIRST_LINE_SPACE;
    }
  }

  // scrip index
  for(let index_entry of scrip_index) {
    index_entry.height = cfg.INDEX_SONG_SIZE + cfg.INDEX_SONG_SPACE;
  }

  // cat index
  for(let c of Object.entries(cat_index)) {
    if(c[1] instanceof Array) {
      c[1].height = songbook.cat_index.cat_height;        

      for(let index_entry of cat_index[c[0]]) {
        if(index_entry.is_song_title) {
          index_entry.height = cfg.INDEX_SONG_SIZE + cfg.INDEX_SONG_SPACE;
        }
        else{
          index_entry.height = cfg.INDEX_FIRST_LINE_SIZE + cfg.INDEX_FIRST_LINE_SPACE;
        }
      }
    }
  }
}


function format_page(doc, cfg, page_mapping) {
  const { outline } = doc;

  //"""Format a page onto the PDF -- calculations MUST be kept in sync with calc_heights and paginate"""

  // pick a standard indent that almost every chunk will fit (except for intros and probably verse 10 and greater)
  let STANDARD_LABEL_INDENT_LENGTH = myStringWidth('8)   ', cfg.FONT_FACE, cfg.SONGLINE_SIZE, doc);

  // REMEMBER: we are in the 4th Quadrant (like Math) ... top left is (0,0)
  // ---------
  // | 2 | 1 |
  // ---------
  // | 3 | 4 |
  // ---------
  // PYTHON we were in the 1st quadrant - bottom left was (0,0)
  let y = 0;

  let outline_level = 0;

  // set clip region
  doc.save(); // so we can restore to no clip after this page

  if(cfg.DEBUG_MARGINS) {
    doc.rect(page_mapping.startx, page_mapping.starty,
        page_mapping.endx-page_mapping.startx,page_mapping.endy-page_mapping.starty);
  }

  // A heading across the top (the songbook's title, or an index's heading, paginate), or the title on a page of
  // its own: centered over every column of the page, so it goes before the column's clip below. (From this, the
  // first, column's left edge to the last one's right edge; cfg.PAGE_WIDTH is a column's width as the layout set
  // it, half a sheet for a booklet.) Too wide, it shrinks.
  const first = page_mapping.page[0];
  let heading = null;
  if(first instanceof Songbook && (cfg.BOOKTITLE_MODE == 'span' || cfg.BOOKTITLE_MODE == 'page')) {
    // a title page puts it a third of the way down (a phone's page is only as tall as the title)
    const top = (cfg.BOOKTITLE_MODE == 'page' && !cfg.PHONE) ? (page_mapping.endy - page_mapping.starty) / 3 : 0;
    heading = { text: first.title, font: cfg.FONT_FACE, size: cfg.BOOKTITLE_SIZE, top: top };
  }
  else if(first && first.span) {
    const text = first instanceof CatIndex ? 'Category Index' : first instanceof ScripIndex ? 'Scripture Index' : 'Alphabetical Index';
    heading = { text: text, font: cfg.INDEX_TITLE_FONT, size: cfg.INDEX_TITLE_SIZE, top: 0 };
  }
  if(heading) {
    const span = cfg.COLUMNS * cfg.PAGE_WIDTH + (cfg.COLUMNS - 1) * (cfg.COLUMN_GUTTER + cfg.PAGE_MARGIN_LEFT + cfg.PAGE_MARGIN_RIGHT);
    let size = heading.size;
    while(size > 6 && myStringWidth(heading.text, heading.font, size, doc) > span) {
      size -= 1;
    }
    const x = page_mapping.startx + Math.max(0, (span - myStringWidth(heading.text, heading.font, size, doc)) / 2);
    if(has_script_letters(heading.text)) { // a book title in Hindi or Arabic (#161)
      draw_script_text(doc, heading.font, size, heading.text, x, page_mapping.starty + heading.top);
    }
    else {
      doc.font(heading.font).fontSize(size).text(heading.text, x, page_mapping.starty + heading.top, { lineBreak: false });
    }
  }

  // make a bounding box to keep from printing out of bounds
  doc
  .rect(page_mapping.startx, page_mapping.starty,
      page_mapping.endx-page_mapping.startx,page_mapping.endy-page_mapping.starty)
  .clip();

  // draw page items
  for(let item of page_mapping.page) {
    //if isinstance(item, Songbook):
    if(item instanceof Songbook) {
      // add to outline
      //let key = String(hash(('SONGBOOK ' + item.title)));
      //doc.bookmarkPage(key, left=page_mapping.startx, top=page_mapping.starty-y);
      //outline_level = 0;
      //doc.addOutlineEntry(item.title, key, level=outline_level);
//      outline.addItem(item.title);
      //outline_level = 1;

      // SONGBOOK TITLE
      if(cfg.BOOKTITLE_MODE == 'column') {
        y = print_line(doc, cfg.FONT_FACE, cfg.BOOKTITLE_SIZE, y, 0, cfg.BOOKTITLE_SPACE, page_mapping, item.title, page_mapping.endx);
      }
      else if(cfg.BOOKTITLE_MODE == 'span') { // drawn across the page above: leave its room
        y += item.height;
      }
    }
    // the room the title across the top takes, in the first page's other columns
    else if(item instanceof TitleSpacer) {
      y += item.height;
    }
    // SONG
    else if(item instanceof Song) {
      // add to outline
      //let key = String(hash('SONG(%d): %s' % (item.num, item.title)));
      //doc.bookmarkPage(key, left=page_mapping.startx, top=page_mapping.starty-y);
      //doc.addOutlineEntry(item.title, key, level=outline_level);
//      outline.addItem(item.title);  
      //XXX: here we could add stuff to make index entries linkable

      // A SECTION'S HEADING ("— Hymns —", #180), centered in the column, before the song that starts the section
      // (calc_heights measured it as part of the song's heading)
      for(const line of item.section_heading || []) {
        const size = section_heading_size(cfg);
        const width = myStringWidth(line, cfg.FONT_FACE, size, doc);
        const indent = Math.max(0, (page_mapping.endx - page_mapping.startx - width) / 2);
        y = print_line(doc, cfg.FONT_FACE, size, y, indent, cfg.SONGTITLE_SPACE, page_mapping, line, page_mapping.startx + indent + width);
      }
      if(item.section_heading?.length) y += cfg.SONGTITLE_SPACE;

      // SONG TITLE
      for(const [i, title_line] of Object.entries(item.title_wrapped)) {
      //for i, title_line in enumerate(item.title_wrapped):
        let indent;
        if(i == 0){ // first line
          indent = 0;
        }
        else {
          indent = item.num_width;
        }

        // An Arabic song's heading is on the right (#161): its title, a second line of the title indented from the
        // right, and the author and key under it
        y = print_line(doc, cfg.FONT_FACE, cfg.SONGTITLE_SIZE, y, indent, cfg.SONGTITLE_SPACE, page_mapping, title_line, page_mapping.endx - indent, item.rtl || null);
      }

      // small_text after title
      for(let sm_line of item.small_text) {
        y = print_line(doc, cfg.FONT_FACE, cfg.SMALL_SIZE, y, 0, cfg.SMALL_SPACE, page_mapping, sm_line, page_mapping.endx, item.rtl || null);
      }

      // introduction if applicable -- not shown when chords are not shown
      if(item.introduction && cfg.DISPLAY_CHORDS) {
        y = print_line(doc, cfg.FONT_FACE, cfg.SONGCHORD_SIZE, y, 0, cfg.SONGCHORD_SPACE, page_mapping, item.introduction);
      }
    }

    // VERSE OR CHORUS
    else if( item instanceof Chunk) {
      y += cfg.SONGCHUNK_B4;
      let label;
      // calulate prefix text for the chunk
      if(item.type == 'chorus') {
        label = 'Chorus:';
      }
      else if(item.type == 'verse') {
        label = item.num + ')';
      }
      else if(item.type == 'bridge') {
        label = 'Bridge:';
      }
      else if(item.type == 'pre-chorus') {
        label = 'Pre-Chorus:';
      }
      else if(item.type == 'final chorus') {
        label = 'Final Chorus:';
      }
      else if(item.type == 'ending') {
        label = 'Ending:';
      }
      else if(item.type == 'introduction') {
        label = 'Introduction:';
      }
      else {
        label = '';
      }

      let label_length;
      if(VARIABLE_INDENT.indexOf(item.type) != -1) {  // these chunks are indented by num of chars in label
        label_length = Math.max(myStringWidth(label+'  ', cfg.FONT_FACE, cfg.SONGLINE_SIZE, doc), STANDARD_LABEL_INDENT_LENGTH);
        // type indented no label gets an extra indent
        if(item.type == INDENT_NO_LABEL) {
          label_length *= 2;
        }
      }
      else {                             // everything else gets a standard indent
        label_length = STANDARD_LABEL_INDENT_LENGTH;
      }

      // A part in Arabic (its first line with words reads right to left, #161) is drawn the other way round: the label
      // ("1)", "Chorus:") on the right, and each Arabic line ending just inside it, where an English one starts
      const first_words = item.lines.find(l => /\p{L}/u.test(l.text));
      const rtl_part = !!first_words && reads_rtl(first_words.text);
      const right_edge = page_mapping.endx - (rtl_part ? label_length : 0);
      // A verse number reads right to left there too: "1)" shows as "(1", the way a browser shows it
      if(rtl_part) {
        label = label.replace(/^(\d+)\)$/, '($1');
      }
      const label_page = rtl_part ? { startx: page_mapping.endx - myStringWidth(label, cfg.FONT_FACE, cfg.SONGLINE_SIZE, doc), starty: page_mapping.starty } : page_mapping;

      // print the chunk lines
      if(item.type == 'introduction' && !cfg.DISPLAY_CHORDS) { // introduction is not shown when chords are not shown
        //pass
      }
      else {
        for(const [count, line] of Object.entries(item.lines)) {
        //for count, line in enumerate(item.lines):
          if(count == 0) { // on the first line in the chunk write the label: chorus, 1), 2), 3) ...
            let new_y;
            if(cfg.DISPLAY_CHORDS && item.has_chords() && item.type == 'verse') { //for verses with chords, we move the label down 
              new_y = print_line(doc, cfg.FONT_FACE, cfg.SONGLINE_SIZE, y+cfg.SONGCHORD_SIZE+cfg.SONGCHORD_SPACE, 0, cfg.SONGLINE_SPACE, label_page, label);
            }
            else {
              new_y = print_line(doc, cfg.FONT_FACE, cfg.SONGLINE_SIZE, y, 0, cfg.SONGLINE_SPACE, label_page, label);
            }
            if(VARIABLE_INDENT.indexOf(item.type) == -1) { // standard indent, with chunk body on next line
              y = new_y;                          // so we update y ... in other cases y not updated, so same line used
            }
            //else: ignore new_y and we print on same line below
          }

          // shrink font size, or wrap the line if that lets us fit
          // if resize != 0 we are shrinking, else we wrap
          let font_size = cfg.SONGLINE_SIZE;
          if(cfg.RESIZE_PERCENT == 0) {
            // font size does not change.  
            font_size = font_size;
          }   
          else {
            // reduce font size as much as needed but don't pass x% original
            while ((label_length + myStringWidth(line.text, cfg.FONT_FACE, font_size, doc)) > (page_mapping.endx - page_mapping.startx) && font_size > cfg.SONGLINE_SIZE * cfg.RESIZE_PERCENT) {
              font_size = font_size * 0.99; // reduce 1%
              //print 'reducing from', cfg.SONGLINE_SIZE, 'to', font_size, '%2.2f%%' % (font_size / cfg.SONGLINE_SIZE)
            }
          }
          // we have a font -- lets use it
          //DBG:sav_y = y
          if(cfg.DISPLAY_CHORDS && item.has_chords()) {
            y = print_chords(doc, cfg, font_size, y, label_length, page_mapping, line, right_edge, rtl_part);
          }
          y = print_line(doc, cfg.FONT_FACE, font_size, y, label_length, cfg.SONGLINE_SPACE, page_mapping, line.text, right_edge, null, rtl_part && !/\p{L}/u.test(line.text));
          //DBG:doc.setStrokeColor('green')
          //DBG:doc.rect(page_mapping.startx+label_length, page_mapping.starty-(sav_y),
          //DBG:    doc.stringWidth(line.text, cfg.FONT_FACE, font_size), -line.height)
          //DBG:doc.setStrokeColor('red')
          //DBG:doc.rect(page_mapping.startx+label_length, page_mapping.starty-(sav_y),
          //DBG:    doc.stringWidth(line.text, cfg.FONT_FACE, font_size), sav_y-y)
          //DBG:// reset
          //DBG:doc.setStrokeColor('black')
          //DBG:doc.setFillColor('black')
        }
      }

      if(item.last_chunk) {
        y += cfg.SONGCHUNK_B4;
        for(let line of item.copyright_footer) {
          y = print_line(doc, cfg.FONT_FACE, cfg.COPYRIGHT_SIZE, y, 0, 0, page_mapping, line, page_mapping.endx, item.song_rtl || null);
          y += cfg.COPYRIGHT_SPACE;        // COPYRIGHT SPACE is padding between copyright lines 
        }
      }

      // any parting space
      y += item.height_after;
    }

        //DBG:doc.rect(page_mapping.startx+5, page_mapping.starty - (starty+cfg.SONGLINE_SIZE), 20, starty-y)
    // INDEX
    // (an index heading drawn across the top of its page, above: leave its room)
    else if((item instanceof Index || item instanceof ScripIndex || item instanceof CatIndex) && item.span) {
      y += item.height;
    }
    else if((item instanceof Index) && cfg.DISPLAY_INDEX != INDEX_OFF) { // top-level index which contains index entries
      if(cfg.DISPLAY_INDEX == INDEX_NO_PAGE_BREAK) {
        y += cfg.INDEX_TITLE_B4;  // only add space when index not starting on a new page
      }
      y = print_line(doc, cfg.INDEX_TITLE_FONT, cfg.INDEX_TITLE_SIZE, y, 0, cfg.INDEX_TITLE_SPACE, page_mapping, "Alphabetical Index");
    }

    // SCRIP INDEX
    else if((item instanceof ScripIndex) && cfg.DISPLAY_SCRIP_INDEX != INDEX_OFF) { // top-level scrip_index which contains index entries
      if(cfg.DISPLAY_SCRIP_INDEX == INDEX_NO_PAGE_BREAK) {
        y += cfg.INDEX_TITLE_B4;  // only add space when scrip index not starting on a new page
      }
      y = print_line(doc, cfg.INDEX_TITLE_FONT, cfg.INDEX_TITLE_SIZE, y, 0, cfg.INDEX_TITLE_SPACE, page_mapping, "Scripture Index");
    }
    // CAT INDEX
    else if((item instanceof CatIndex) && cfg.DISPLAY_CAT_INDEX != INDEX_OFF) { // top-level cat_index which contains index entries
      if(cfg.DISPLAY_CAT_INDEX == INDEX_NO_PAGE_BREAK) {
        y += cfg.INDEX_TITLE_B4;  // adding space because cat_index not starting on a new page
      }
      y = print_line(doc, cfg.INDEX_TITLE_FONT, cfg.INDEX_TITLE_SIZE, y, 0, cfg.INDEX_TITLE_SPACE, page_mapping, "Category Index");
    }

    // CAT INDEX Category
    else if((item instanceof Category) && cfg.DISPLAY_CAT_INDEX != INDEX_OFF) { // Category inside cat_index
      y += cfg.INDEX_CAT_B4;  // add space before the category
      y = print_line(doc, cfg.INDEX_CAT_FONT, cfg.INDEX_CAT_SIZE, y, 0, cfg.INDEX_CAT_SPACE, page_mapping, item.category);
    }

    // CAT INDEX ITEM
    else if((item instanceof CatIndexEntry) && cfg.DISPLAY_CAT_INDEX != INDEX_OFF) {
      // print only the song number at this time -- don't save y since we are going to print on the line again
      print_line(doc, cfg.INDEX_SONG_FONT, cfg.INDEX_SONG_SIZE, y, 0, cfg.INDEX_SONG_SPACE, page_mapping, String(item.song.num));
      // now print the index text with a consistent x offset so everything lines up
      y = print_line(doc, cfg.INDEX_SONG_FONT, cfg.INDEX_SONG_SIZE, y, Math.max(cfg.INDEX_SONG_SIZE, cfg.INDEX_FIRST_LINE_SIZE)*2, cfg.INDEX_SONG_SPACE, page_mapping, item.index_text);
    }

    // INDEX ITEMS (after CatIndexEntry because CatIndexEntry is a subclass of IndexEntry)
    else if((item instanceof IndexEntry) && (cfg.DISPLAY_INDEX != INDEX_OFF || cfg.DISPLAY_SCRIP_INDEX != INDEX_OFF)) {
      let LINE_SIZE;
      let LINE_SPACE;
      let FONT;
      if(item.is_song_title) {
        LINE_SIZE = cfg.INDEX_SONG_SIZE;
        LINE_SPACE= cfg.INDEX_SONG_SPACE;
        FONT      = cfg.INDEX_SONG_FONT;
      }
      else {
        LINE_SIZE = cfg.INDEX_FIRST_LINE_SIZE;
        LINE_SPACE= cfg.INDEX_FIRST_LINE_SPACE;
        FONT      = cfg.INDEX_FIRST_LINE_FONT;
      }

      // print only the song number at this time -- don't save y since we are going to print on the line again
      print_line(doc, FONT, LINE_SIZE, y, 0, LINE_SPACE, page_mapping, String(item.song.num));
      // now print the index text with a consistent x offset so everything lines up
      y = print_line(doc, FONT, LINE_SIZE, y, Math.max(cfg.INDEX_SONG_SIZE, cfg.INDEX_FIRST_LINE_SIZE)*2, LINE_SPACE, page_mapping, item.index_text);
    }
  }
  
  // restore original clip settings
  doc.restore();

  // debug -- print page (small page here) rect
  //DBG:print '%d x %d rect at (%d, %d)' % (page_mapping.endx-page_mapping.startx, page_mapping.endy-page_mapping.starty,
  //DBG:    page_mapping.startx, page_mapping.starty)
  //XXX: uncomment last 2 lines to have a border around each page
  //doc.rect(page_mapping.startx, page_mapping.starty,
  //    page_mapping.endx-page_mapping.startx,page_mapping.endy-page_mapping.starty,
  //    fill=0)
  if(page_height(page_mapping.page) != y) {
    //console.log('Page:', doc.getPageNumber(), 'Expected page height:', page_height(page_mapping.page), 'not equal to actual page height:', y);
    //DBG:doc.rect(page_mapping.startx, page_mapping.starty,
    //DBG:    page_mapping.endx-page_mapping.startx,-page_height(page_mapping.page),
    //DBG:    fill=0)
  }
}

// Measures the songbook and puts it on pages. Songs moved to fill gaps (paginate, #180) get numbers in their new
// order; a new number can be wider ("9" to "10") and wrap a long title, so it's measured and laid out once more,
// with the songs staying in that order.
function lay_out(songbook, cfg, doc) {
  calc_heights(songbook, cfg, doc);
  let pages = paginate(songbook, cfg);
  if(pages.moved) {
    let num = 1;
    for(const song of songbook.songs) {
      if(!song.reading) song.num = num++;
    }
    calc_heights(songbook, cfg, doc);
    const move = cfg.MOVE_SONGS;
    cfg.MOVE_SONGS = 0;
    pages = paginate(songbook, cfg);
    pages.moved = true; // (laid out again in the new order, nothing moved this time; the order did change)
    cfg.MOVE_SONGS = move;
  }
  return pages;
}

/*================
// Auto: the fewest pages (#180)
// ================*/
// Auto makes the text and margins smaller, from what the export has set down to its smallest text (the words' size,
// in points; the rest of the text gets smaller with it) and smallest margin, and with columns 'auto' tries 1 to 3
// columns (4 sideways). The rule:
// 1. the fewest pages it can get (with everything at its smallest),
// 2. then the biggest text that still gets that few pages,
// 3. then the widest margins at the sides (and between columns) that still do,
// 4. then the widest margins at the top and bottom that still do,
// 5. then, if two numbers of columns tie, the fewer columns.
// 6. With one column, it then centers it: as narrow as its widest line, the rest split between the side margins.
// The sides and the top and bottom go separately: songs whose lines are short don't need the width, and making the
// side margins smaller for them only left a page that was blank down one side with its words against the other.
// Each try lays the whole book out (not drawn), a fifth of a second for 400 songs, so it doesn't try every mix:
// it halves the choices each time, about a dozen tries in all.
// Gives the export's settings with what it picked, and a few words on what that was; nothing when a newer export
// came in meanwhile.
var AUTO_TEXT_FIELDS = ['booktitle_size', 'booktitle_space', 'songtitle_size', 'songtitle_space', 'small_size',
  'small_space', 'songline_size', 'songline_space', 'songchord_size', 'songchord_space', 'songchunk_b4',
  'song_space_after', 'copyright_size', 'copyright_space_b4', 'index_title_size', 'index_title_space',
  'index_title_b4', 'index_cat_size', 'index_cat_space', 'index_cat_b4', 'index_song_size', 'index_song_space',
  'index_first_line_size', 'index_first_line_space'];
var AUTO_SIDE_FIELDS = ['paper_margin_left', 'paper_margin_right', 'column_gutter'];
var AUTO_END_FIELDS = ['paper_margin_top', 'paper_margin_bottom'];
var AUTO_MARGIN_STEPS = 4; // the margins go from as set (0) to the smallest (4) in quarters
var AUTO_CENTER_SLACK = 6; // points (a twelfth of an inch) a centered column keeps past its widest line

// How wide a column the book's lines need, in points, as calc_heights left them (lay_out first). Counts what is
// drawn on one line and never wraps or would get cut off: each line of words with its label's indent and its chords,
// an introduction's chords, the book's title, a section's heading, labels on a line of their own, a title and the author-and-key line when
// they're on one line, and each index's heading, category names and lines.
// Leaves out what wraps like a paragraph (a copyright, a Bible reading): the page count watches those (kept_lines).
// Gives 0 when there is nothing of that kind (a reading on its own). Kept in step with format_page and print_chords.
function widest_line(songbook, cfg, doc) {
  const standard = myStringWidth('8)   ', cfg.FONT_FACE, cfg.SONGLINE_SIZE, doc);
  let widest = 0;
  const widen = w => { if(w > widest) widest = w; };
  const one_song = songbook instanceof Song; // a song or a reading printed on its own: no book title or index
  // the book's title, at its full size (a heading across the top shrinks to fit, and a centered column would make
  // it shrink)
  if(!one_song && !cfg.HIDE_BOOKTITLE) widen(myStringWidth(songbook.title, cfg.FONT_FACE, cfg.BOOKTITLE_SIZE, doc));
  for(const song of one_song ? [songbook] : songbook.songs) {
    // a section's heading on one line (over a song or a reading)
    if(song.section_heading?.length == 1) widen(myStringWidth(song.section_heading[0], cfg.FONT_FACE, section_heading_size(cfg), doc));
    if(song.reading) continue;
    if(song.title_wrapped.length == 1) widen(myStringWidth(song.title_wrapped[0], cfg.FONT_FACE, cfg.SONGTITLE_SIZE, doc));
    if(song.small_text.length == 1) widen(myStringWidth(song.small_text[0], cfg.FONT_FACE, cfg.SMALL_SIZE, doc));
    if(song.introduction && cfg.DISPLAY_CHORDS) widen(myStringWidth(song.introduction, cfg.FONT_FACE, cfg.SONGCHORD_SIZE, doc));
    for(const chunk of song.chunks) {
      if(chunk.type == 'introduction' && !cfg.DISPLAY_CHORDS) continue; // not drawn
      // the label's indent, as format_page works it out
      let indent = standard;
      if(VARIABLE_INDENT.indexOf(chunk.type) != -1) {
        const label = chunk.type == 'verse' ? chunk.num + ')' : chunk.type == 'introduction' ? 'Introduction:' : '';
        indent = Math.max(myStringWidth(label + '  ', cfg.FONT_FACE, cfg.SONGLINE_SIZE, doc), standard);
        if(chunk.type == INDENT_NO_LABEL) indent *= 2;
      }
      else { // "Chorus:", "Final Chorus:" and the rest go on a line of their own
        const label = { 'chorus': 'Chorus:', 'bridge': 'Bridge:', 'pre-chorus': 'Pre-Chorus:', 'final chorus': 'Final Chorus:',
          'ending': 'Ending:' }[chunk.type] || '';
        if(label) widen(myStringWidth(label, cfg.FONT_FACE, cfg.SONGLINE_SIZE, doc));
      }
      const chords_shown = cfg.DISPLAY_CHORDS && chunk.has_chords();
      for(const line of chunk.lines) {
        widen(indent + myStringWidth(line.text, cfg.FONT_FACE, cfg.SONGLINE_SIZE, doc));
        if(!chords_shown || !line.chords) continue;
        // each chord over its letter; past the end of the words, each keeps the room after the one before that
        // the chord line had (print_chords)
        const words_end = line.text.trimEnd().length;
        let before = null;
        for(const offset of Object.keys(line.chords).map(Number).sort((a, b) => a - b)) {
          const chord = line.chords[offset];
          const width = myStringWidth(chord, cfg.FONT_FACE, cfg.SONGCHORD_SIZE, doc);
          let x = myStringWidth(line.text.slice(0, offset), cfg.FONT_FACE, cfg.SONGLINE_SIZE, doc);
          if(before && offset >= words_end) {
            const room = myStringWidth(' '.repeat(Math.max(1, offset - (before.offset + before.chord.length))), cfg.FONT_FACE, cfg.SONGCHORD_SIZE, doc);
            x = Math.max(x, before.x + before.width + room);
          }
          widen(indent + x + width);
          before = { offset: offset, chord: chord, width: width, x: x };
        }
      }
    }
  }
  // the index's lines: the song's number, then its title or first line set in at twice the bigger size
  // (an index line too long for its column is cut off, not wrapped, so each index that's shown counts)
  // (an index's heading and its category names are on lines of their own, never wrapped either)
  if(one_song) return widest;
  const index_lines = [];
  const heading = text => widen(myStringWidth(text, cfg.INDEX_TITLE_FONT, cfg.INDEX_TITLE_SIZE, doc));
  if(cfg.DISPLAY_INDEX != INDEX_OFF) {
    heading('Alphabetical Index');
    index_lines.push(...(songbook.index || []));
  }
  if(cfg.DISPLAY_SCRIP_INDEX != INDEX_OFF) {
    heading('Scripture Index');
    index_lines.push(...(songbook.scrip_index || []));
  }
  if(cfg.DISPLAY_CAT_INDEX != INDEX_OFF) {
    heading('Category Index');
    for(const [category, list] of Object.entries(songbook.cat_index || {})) {
      if(!(list instanceof Array)) continue;
      widen(myStringWidth(category, cfg.INDEX_CAT_FONT, cfg.INDEX_CAT_SIZE, doc));
      index_lines.push(...list);
    }
  }
  const set_in = Math.max(cfg.INDEX_SONG_SIZE, cfg.INDEX_FIRST_LINE_SIZE) * 2;
  for(const entry of index_lines) {
    if(!(entry instanceof IndexEntry) && !(entry instanceof CatIndexEntry)) continue;
    const title = entry.is_song_title || entry instanceof CatIndexEntry;
    widen(set_in + myStringWidth(entry.index_text, title ? cfg.INDEX_SONG_FONT : cfg.INDEX_FIRST_LINE_FONT,
      title ? cfg.INDEX_SONG_SIZE : cfg.INDEX_FIRST_LINE_SIZE, doc));
  }
  return widest;
}

// The lines that must stay as they are when a column is centered: the lines of each title, of the author-and-key
// line under it, and of words. Wrapped again in a narrower column, any of these would change the song, not just its
// margins. A copyright and a Bible reading's verses may wrap again, like any paragraph, as long as the page count
// stays the same: counting them would stop most books with a reading or a long copyright from being centered.
function kept_lines(songbook) {
  let titles = 0, lines = 0;
  for(const song of songbook instanceof Song ? [songbook] : songbook.songs) {
    titles += (song.section_heading || []).length; // a section's heading, over a song or a reading
    if(song.reading) continue;
    titles += song.title_wrapped.length + song.small_text.length;
    for(const chunk of song.chunks) lines += chunk.lines.length;
  }
  return titles + ' title lines, ' + lines + ' lines';
}

async function auto_fit(export_object, form, run) {
  const start = read_config(form, export_object);
  const words = start.SONGLINE_SIZE || 12;
  // the words' sizes to try, half a point apart: as set first, down to the smallest
  const sizes = [];
  for(let size = words; size >= start.MIN_TEXT_SIZE - 0.001; size -= 0.5) sizes.push(size);
  if(!sizes.length) sizes.push(words); // set smaller than the smallest already: it stays as set
  const most = start.PAPER_ORIENTATION == 'landscape' ? 4 : 3;
  const column_choices = start.COLUMNS_AUTO ? [...Array(most).keys()].map(i => i + 1) : [start.COLUMNS];
  const S = AUTO_MARGIN_STEPS;

  // the export's settings with c columns, the words at sizes[s], and the side and top-and-bottom margins steps
  // side and end of the way to the smallest
  const settings = (c, s, side, end) => {
    const out = Object.assign({}, form, { columns: String(c), auto_fit: 'no' });
    const scale = sizes[s] / words;
    for(const name of AUTO_TEXT_FIELDS) {
      if(form[name] !== undefined && form[name] !== '') out[name] = String(Math.round(parseFloat(form[name]) * scale * 10) / 10);
    }
    const shrink = (names, step) => {
      for(const name of names) {
        const set = parseFloat(form[name]) || 0;
        if(set > start.MIN_MARGIN) out[name] = String(Math.round((set - (set - start.MIN_MARGIN) * step / S) * 100) / 100);
      }
    };
    shrink(AUTO_SIDE_FIELDS, side);
    shrink(AUTO_END_FIELDS, end);
    // "Don't shrink" long lines would cut off the end of a line too long for a narrower column: Auto wraps it
    if(String(form.resize_percent) == '100') out.resize_percent = '0';
    return out;
  };
  const tried = {};
  let tries = 0;
  // lays the book out (not drawn) with these settings: how many printed pages, and the book as it was laid out
  const measure = async settings_now => {
    await new Promise(resolve => setTimeout(resolve)); // lets a newer export come in
    if(run != newest_export) throw 'newer';
    postMessage(['fitting', ++tries]);
    const cfg = read_config(settings_now, export_object);
    const doc = new PDFDocument();
    register_script_fonts(doc);
    const book = parse(export_object, cfg);
    const pages = lay_out(book, cfg, doc);
    return { cfg: cfg, doc: doc, book: book, pages: cfg.page_layout.page_order(pages).length };
  };
  const pages_with = async (c, s, side, end) => {
    const key = [c, s, side, end].join('|');
    if(!(key in tried)) tried[key] = (await measure(settings(c, s, side, end))).pages;
    return tried[key];
  };
  // the first of 0..last for which pages_at gives the fewest pages (last always does), halving the choices each try
  const first_that_fits = async (last, pages_at, fewest) => {
    let lo = 0, hi = last;
    while(lo < hi) {
      const mid = (lo + hi) >> 1;
      if(await pages_at(mid) <= fewest) hi = mid; else lo = mid + 1;
    }
    return lo;
  };

  try {
    const smallest = sizes.length - 1;
    let fewest = Infinity;
    for(const c of column_choices) fewest = Math.min(fewest, await pages_with(c, smallest, S, S));
    let pick = null;
    for(const c of column_choices) {
      if(await pages_with(c, smallest, S, S) > fewest) continue;
      const s = await first_that_fits(smallest, s => pages_with(c, s, S, S), fewest);
      const side = await first_that_fits(S, side => pages_with(c, s, side, S), fewest);
      const end = await first_that_fits(S, end => pages_with(c, s, side, end), fewest);
      const better = !pick || s < pick.s || (s == pick.s && (side < pick.side || (side == pick.side && end < pick.end)));
      if(better) pick = { c: c, s: s, side: side, end: end };
    }
    let out = settings(pick.c, pick.s, pick.side, pick.end);
    // the margins as the line under Download says them: "0.5" or "0.5 to 1" (before centering, below)
    const edges = [...AUTO_SIDE_FIELDS.slice(0, 2), ...AUTO_END_FIELDS].map(name => parseFloat(out[name]) || 0);
    const lo = Math.min(...edges), hi = Math.max(...edges);

    // One column: centered on the page (#180). Song lines are short, so one column across a whole page left the
    // words down the left and the right half blank. The column gets as narrow as the widest line it holds, and what
    // that frees goes half to each side margin. If that would wrap a line or add a page (a copyright line, say, wraps
    // again in a narrower column), it frees less: the most, in eighths, that keeps every line and page as it was.
    let centered = false;
    if(pick.c == 1) {
      const at = await measure(out);
      const lines = kept_lines(at.book);
      const widest = widest_line(at.book, at.cfg, at.doc);
      const room = (at.cfg.PAGE_WIDTH - widest - AUTO_CENTER_SLACK) / 2 / inch; // inches a side
      if(widest > 0 && room >= 0.05) { // only readings (all paragraph): nothing to go by, so not centered
        const widen = part => {
          const o = Object.assign({}, out);
          for(const name of ['paper_margin_left', 'paper_margin_right']) {
            o[name] = String(Math.round(((parseFloat(out[name]) || 0) + room * part) * 100) / 100);
          }
          return o;
        };
        const fits = async eighths => {
          const m = await measure(widen(eighths / 8));
          return m.pages <= fewest && kept_lines(m.book) == lines;
        };
        let most = 0;
        if(await fits(8)) most = 8;
        else {
          let a = 0, b = 7; // the most eighths that fit, halving the choices each try
          while(a < b) {
            const mid = (a + b + 1) >> 1;
            if(await fits(mid)) a = mid; else b = mid - 1;
          }
          most = a;
        }
        if(most) {
          out = widen(most / 8);
          centered = true;
        }
      }
    }
    return [out, { columns: pick.c, centered: centered, words: sizes[pick.s], margins: lo == hi ? String(lo) : lo + ' to ' + hi, pages: fewest, tries: tries }];
  }
  catch(err) {
    if(err == 'newer') return [null, null];
    throw err;
  }
}

function format(songbook, cfg) {
  let old_time = new Date();
  if (typeof songbook == 'object') {
    songbook = parse(songbook, cfg);    // parse into objects
  }
  let progress = '0%';
  postMessage(['progress',progress]);

  // calculate the space needed for the songbook pieces, then the list of pages: each page is a list of things to
  // show on that page (Songbook and Song objects only count for titles and headers, chunks are listed separate)
  let doc = new PDFDocument();
  register_script_fonts(doc);
  let pages = lay_out(songbook, cfg, doc);
  // the songbook's new order when songs moved to fill gaps (#180), by their places in its list: the export page
  // offers to save it. Nothing when they didn't.
  if(songbook instanceof Songbook) postMessage(['order', pages.moved ? songbook.songs.map(song => song.ref) : null]);

  let pages_ordered = cfg.page_layout.page_order(pages);

  // pdf object creation must be after the page layout methods are run because the page layout can change the paper size
  
  //pdf = canvas.Canvas(pdf, pagesize=(cfg.PAPER_WIDTH, cfg.PAPER_HEIGHT));
  // The layout can change the paper: a booklet turns it sideways and an Adobe booklet halves it (#130).
  // read_config set PAPER_WIDTH and PAPER_HEIGHT from the chosen size and orientation, so the others are unchanged.
  let options = {size: [cfg.PAPER_WIDTH, cfg.PAPER_HEIGHT], autoFirstPage: false};
  doc = new PDFDocument(options);
  register_script_fonts(doc);
  // The PDF comes out in pieces as it's made; they're gathered here into one file for the export page. (This used
  // to go through blob-stream.js, which refuses the plain pieces pdfkit 0.21 makes, so the PDF never finished.)
  const pdf_pieces = [];
  doc.on('data', piece => pdf_pieces.push(piece));
  doc.on('end', function() {
    console.log(new Date() - old_time);
    console.log('Finished making pdf, posting to main thread');
    const pdf = new Blob(pdf_pieces, {type: 'application/pdf'});
    postMessage(['pdf', URL.createObjectURL(pdf), pages_ordered.length]); // and its page count, for the export's info line
  });

  // set the PDF title
  //pdf.setTitle(songbook.title);
  // Only the title is set: pdfkit already filled in the rest (when it was made, and by what), and since pdfkit 0.21
  // it needs the date to finish the file. Putting in a new list with just the title stopped the export.
  doc.info.Title = songbook.title;

  for(const [i, physical_page] of Object.entries(pages_ordered)) {
    if(cfg.PHONE) {
      // as long as what's on it, plus the margins and a line's space so nothing is cut off (#146)
      const used = Math.max(...physical_page.map(mapping => page_height(mapping.page)), 0);
      const margins = cfg.PAPER_MARGIN_TOP + cfg.PAGE_MARGIN_TOP + cfg.PAPER_MARGIN_BOTTOM + cfg.PAGE_MARGIN_BOTTOM;
      doc.addPage({size: [cfg.PAPER_WIDTH, Math.ceil(used + margins + cfg.SONGLINE_SPACE)]});
    }
    else {
      doc.addPage();
    }
    for(const page_mapping of physical_page) {
      format_page(doc, cfg, page_mapping);
    }
    progress = parseInt(((parseInt(i,10)+1) / pages_ordered.length)*100, 10) +'%';
    postMessage(['progress',progress]);
  }

  // end and return the pdf blob;
  doc.end(); // the 'end' above sends the PDF once its last piece is out
}

function read_config(config_array, export_object = {}) {
  function safe_var(variable, type) {
    if(type == 'string') {
      return String(variable);
    }
    else if(type == 'float') {
      let parsed = parseFloat(variable);
      if(isNaN(parsed)) {
        return 0;
      }
      return parsed;
    }
    else if(type == 'int') {
      let parsed = parseInt(variable, 10);
      if(isNaN(parsed)) {
        return 0;
      }
      return parsed;
    }
    else {
      return 'You missed something!';
    }
  }

  var options = [];
  options.SONGS_TO_PRINT =         ((config_array.print_a == 'on') ? 'a' : '') + 
                                   ((config_array.print_n == 'on') ? 'n' : '') + 
                                   ((config_array.print_r == 'on') ? 'r' : '');
  options.PAPER_SIZE =             safe_var(config_array.paper_size,                 'string');
  options.PAPER_ORIENTATION =      safe_var(config_array.paper_orientation,          'string');  
  options.PAPER_MARGIN_LEFT =      safe_var(config_array.paper_margin_left,          'float');   
  options.PAPER_MARGIN_RIGHT=      safe_var(config_array.paper_margin_right,         'float');         //type="float"           
  options.PAPER_MARGIN_TOP =       safe_var(config_array.paper_margin_top,           'float');           //type="float"           
  options.PAPER_MARGIN_BOTTOM =    safe_var(config_array.paper_margin_bottom,        'float');        //type="float"           

  options.PAGE_LAYOUT_NAME =       safe_var(config_array.page_layout,                'string');                //type="string"          
  options.PAGE_MARGIN_LEFT =       0;//config_array.page_margin_left;           //type="float"           
  options.PAGE_MARGIN_RIGHT =      0;//config_array.page_margin_right;          //type="float"           
  options.PAGE_MARGIN_TOP =        0;//config_array.page_margin_top;            //type="float"           
  options.PAGE_MARGIN_BOTTOM =     0;//config_array.page_margin_bottom;         //type="float"           

  options.PAPER_MARGIN_GUTTER =    safe_var(config_array.paper_margin_gutter,        'float');           

  options.FONT_FACE =              safe_var(config_array.font_face,                  'string');          

  options.CCLI =                   safe_var(config_array.ccli,                       'string');

  // Auto picks the number of columns when columns is 'auto' (#180)
  options.COLUMNS_AUTO =           String(config_array.columns).toLowerCase() == 'auto';
  options.COLUMNS =                safe_var(config_array.columns,                    'int');
  options.COLUMN_GUTTER =          safe_var(config_array.column_gutter,              'float');

  // Sizes and spaces can have halves now (11.5), so Auto can go down by half a point at a time (#180)
  options.BOOKTITLE_SIZE =        safe_var(config_array.booktitle_size,             'float');
  options.BOOKTITLE_SPACE =        safe_var(config_array.booktitle_space,            'float');
  options.HIDE_BOOKTITLE =         safe_var(config_array.hide_booktitle,             'string');

  options.START_SONG_ON_NEW_PAGE = safe_var(config_array.start_song_on_new_page,     'string');
  options.SONGTITLE_FORMAT =       safe_var(config_array.songtitle_format,           'string');
  options.SONGTITLE_SIZE =         safe_var(config_array.songtitle_size,             'float');
  options.SONGTITLE_SPACE =        safe_var(config_array.songtitle_space,            'float');
  options.SONG_SPACE_AFTER =       safe_var(config_array.song_space_after,           'float');
  options.SONGCHUNK_B4 =           safe_var(config_array.songchunk_b4,               'float');
  options.SONGLINE_SIZE =          safe_var(config_array.songline_size,              'float');
  options.SONGLINE_SPACE =         safe_var(config_array.songline_space,             'float');
  options.SONGCHORD_SIZE =         safe_var(config_array.songchord_size,             'float');
  options.SONGCHORD_SPACE =        safe_var(config_array.songchord_space,            'float');
  options.DISPLAY_CHORDS =         safe_var(config_array.display_chords,             'string');

  options.SMALL_SIZE =             safe_var(config_array.small_size,                 'float');
  options.SMALL_SPACE =            safe_var(config_array.small_space,                'float');

  options.SCRIPTURE_LOCATION =     safe_var(config_array.scripture_location,         'string');

  options.COPYRIGHT_SIZE =         safe_var(config_array.copyright_size,             'float');
  options.COPYRIGHT_SPACE =        safe_var(config_array.copyright_space_b4,         'float');

  options.RESIZE_PERCENT =         safe_var(config_array.resize_percent,             'int');

  // Auto (#180): the fewest pages, by making the text and margins smaller, but no smaller than these
  options.AUTO_FIT =               config_array.auto_fit == 'yes';
  options.MIN_TEXT_SIZE =          safe_var(config_array.min_text_size ?? 10,        'float'); // the words' size, in points
  options.MIN_MARGIN =             safe_var(config_array.min_margin ?? 0.5,          'float'); // inches
  // How many places a song may move to fill a gap, when each song is kept whole ('any': as far as it likes)
  options.MOVE_SONGS =             String(config_array.move_songs).toLowerCase() == 'any' ? Infinity : safe_var(config_array.move_songs, 'int');

  options.DISPLAY_CAT_INDEX =      safe_var(config_array.display_cat_index,          'string');
  options.DISPLAY_SCRIP_INDEX =    safe_var(config_array.display_scrip_index,        'string');
  options.DISPLAY_INDEX =          safe_var(config_array.display_index,              'string');
  options.INCLUDE_FIRST_LINE =     ((config_array.include_first_line == 'on') ? true : false);        //type="string"          
  options.INDEX_TITLE_FONT =       safe_var(config_array.index_title_font,           'string');
  options.INDEX_TITLE_B4 =         safe_var(config_array.index_title_b4,             'float');
  options.INDEX_TITLE_SIZE =       safe_var(config_array.index_title_size,           'float');
  options.INDEX_TITLE_SPACE =      safe_var(config_array.index_title_space,          'float');
  options.INDEX_CAT_FONT =         safe_var(config_array.index_cat_font,             'string');
  options.INDEX_CAT_B4 =           safe_var(config_array.index_cat_b4,               'float');
  options.INDEX_CAT_SIZE =         safe_var(config_array.index_cat_size,             'float');
  options.INDEX_CAT_SPACE =        safe_var(config_array.index_cat_space,            'float');
  options.INDEX_CAT_EXCLUDE =      safe_var(config_array.index_cat_exclude,          'string');
  options.INDEX_SONG_FONT =        safe_var(config_array.index_song_font,            'string');
  options.INDEX_SONG_SIZE =        safe_var(config_array.index_song_size,            'float');
  options.INDEX_SONG_SPACE =       safe_var(config_array.index_song_space,           'float');
  options.INDEX_FIRST_LINE_FONT =  safe_var(config_array.index_first_line_font,      'string');
  options.INDEX_FIRST_LINE_SIZE =  safe_var(config_array.index_first_line_size,      'float');
  options.INDEX_FIRST_LINE_SPACE = safe_var(config_array.index_first_line_space,     'float');

  options.DEBUG_MARGINS =          safe_var(config_array.debug_margins,              'string');

  // This runs in a web worker, which has no window: the songbook comes in with the message
  if (options.SONGS_TO_PRINT == '' || !export_object.showStatus) {
    options.SONGS_TO_PRINT = 'anr';
  }
  // A phone page (#146, #39): 4 inches wide and as long as each song, for sharing a song to read on a phone.
  // It's laid out on a very tall sheet (200 inches, the most a PDF page can be), one song to a page, and
  // format() then cuts each page to the length of what's on it.
  options.PHONE = options.PAPER_SIZE == 'PHONE';
  if (options.PHONE) {
    options.PAPER_SIZE = [4 * 72, 200 * 72];
    options.PAPER_ORIENTATION = 'portrait';
  }
  let opts = {size: options.PAPER_SIZE, layout: options.PAPER_ORIENTATION, autoFirstPage: true};
  let doc = new PDFDocument(opts);
  options.PAPER_WIDTH = doc.page.width;
  options.PAPER_HEIGHT = doc.page.height;

  if (options.SONGTITLE_FORMAT) {
    if (options.SONGTITLE_FORMAT == '') {  // special case for when the option field is left blank in HTML
      options.SONGTITLE_FORMAT = '${title}';
    }
    else {
      options.SONGTITLE_FORMAT = options.SONGTITLE_FORMAT + ' ${title}';
    }
  }
  else {
    options.SONGTITLE_FORMAT = '${num}. ${title}';
  }

  // The songbook's title: 'no' at the top of the first column, 'span' across the top of the first page, 'page'
  // on a page of its own, 'yes' left off (the setting was a yes/no "hide", so old Formats still mean the same)
  const titleSetting = String(options.HIDE_BOOKTITLE || 'no').toLowerCase();
  options.HIDE_BOOKTITLE = titleSetting == 'yes';
  options.BOOKTITLE_MODE = options.HIDE_BOOKTITLE ? 'off' : (['span', 'page'].includes(titleSetting) ? titleSetting : 'column');

  // Where each song starts (#145): 'column' the next column, 'page' the next page, false wherever the last song
  // ended. 'on' is the old switch (saved setups still have it), which always meant the next column.
  // 'whole': where the last one ends, but never over a page turn (#180): a song may go on to the next column, or
  // the page facing it, but if it would run over to the next page it starts on that page instead.
  const startSongOn = String(options.START_SONG_ON_NEW_PAGE || '').toLowerCase();
  options.KEEP_WHOLE = startSongOn == 'whole';
  if (startSongOn == 'on' || startSongOn == 'column') {
    options.START_SONG_ON_NEW_PAGE = 'column';
  }
  else if (startSongOn == 'page') {
    options.START_SONG_ON_NEW_PAGE = 'page';
  }
  else {
    options.START_SONG_ON_NEW_PAGE = false;
  }

  if (options.DISPLAY_CHORDS && options.DISPLAY_CHORDS.toLowerCase() == 'yes') {
    options.DISPLAY_CHORDS = true;
  }
  else {
    options.DISPLAY_CHORDS = false;
  }

  if (options.DEBUG_MARGINS && options.DEBUG_MARGINS.toLowerCase() == 'yes') {
    options.DEBUG_MARGINS = true;
  }
  else {
    options.DEBUG_MARGINS = false;
  }

  if (options.DISPLAY_INDEX && options.DISPLAY_INDEX.toLowerCase() == INDEX_ON_NEW_PAGE.toLowerCase()) {
    options.DISPLAY_INDEX = INDEX_ON_NEW_PAGE;
  }
  else if (options.DISPLAY_INDEX && options.DISPLAY_INDEX.toLowerCase() == INDEX_NO_PAGE_BREAK.toLowerCase()) {
    options.DISPLAY_INDEX = INDEX_NO_PAGE_BREAK;
  }
  else {
    options.DISPLAY_INDEX = INDEX_OFF;
  }

  if (options.DISPLAY_SCRIP_INDEX && options.DISPLAY_SCRIP_INDEX.toLowerCase() == INDEX_ON_NEW_PAGE.toLowerCase()) {
    options.DISPLAY_SCRIP_INDEX = INDEX_ON_NEW_PAGE;
  }
  else if (options.DISPLAY_SCRIP_INDEX && options.DISPLAY_SCRIP_INDEX.toLowerCase() == INDEX_NO_PAGE_BREAK.toLowerCase()) {
    options.DISPLAY_SCRIP_INDEX = INDEX_NO_PAGE_BREAK;
  }
  else {
    options.DISPLAY_SCRIP_INDEX = INDEX_OFF;
  }

  if (options.DISPLAY_CAT_INDEX && options.DISPLAY_CAT_INDEX.toLowerCase() == INDEX_ON_NEW_PAGE.toLowerCase()) {
    options.DISPLAY_CAT_INDEX = INDEX_ON_NEW_PAGE;
  }
  else if (options.DISPLAY_CAT_INDEX && options.DISPLAY_CAT_INDEX.toLowerCase() == INDEX_NO_PAGE_BREAK.toLowerCase()) {
    options.DISPLAY_CAT_INDEX = INDEX_NO_PAGE_BREAK;
  }
  else {
    options.DISPLAY_CAT_INDEX = INDEX_OFF;
  }

  if (!options.RESIZE_PERCENT && options.RESIZE_PERCENT != 0) {
    options.RESIZE_PERCENT = 1;
  }
  else{
    options.RESIZE_PERCENT = options.RESIZE_PERCENT / 100.0;
  }

  if (!options.INDEX_CAT_EXCLUDE) {
    options.INDEX_CAT_EXCLUDE = [];
  }
  else {
    options.INDEX_CAT_EXCLUDE = [options.INDEX_CAT_EXCLUDE.split(',').map(c => c.trim())];
  }

  // Margin Conversion from inches to pt
  options.PAPER_MARGIN_LEFT = options.PAPER_MARGIN_LEFT * inch;
  options.PAPER_MARGIN_RIGHT = options.PAPER_MARGIN_RIGHT * inch;
  options.PAPER_MARGIN_TOP = options.PAPER_MARGIN_TOP * inch;
  options.PAPER_MARGIN_BOTTOM = options.PAPER_MARGIN_BOTTOM * inch;

  options.PAGE_MARGIN_LEFT = options.PAGE_MARGIN_LEFT * inch;
  options.PAGE_MARGIN_RIGHT = options.PAGE_MARGIN_RIGHT * inch;
  options.PAGE_MARGIN_TOP = options.PAGE_MARGIN_TOP * inch;
  options.PAGE_MARGIN_BOTTOM = options.PAGE_MARGIN_BOTTOM * inch;

  options.PAPER_MARGIN_GUTTER = options.PAPER_MARGIN_GUTTER * inch;
  options.COLUMN_GUTTER = options.COLUMN_GUTTER * inch;

  if (options.PHONE) { // one column, one song a page, no room left for a binder
    options.COLUMNS = 1;
    options.PAGE_LAYOUT_NAME = 'single-sided';
    options.PAPER_MARGIN_GUTTER = 0;
    options.START_SONG_ON_NEW_PAGE = 'page';
    options.KEEP_WHOLE = false;
    options.AUTO_FIT = false; // each page is as long as its song: there's nothing to fit
  }
  // 'auto' columns with Auto turned off: 2 columns. No number at all: 1. (Auto sets the number itself, auto_fit.)
  if (options.COLUMNS < 1) {
    options.COLUMNS = options.COLUMNS_AUTO && !options.AUTO_FIT ? 2 : 1;
  }

  // page layout init after almost everything so it can play with options as needed
  options.page_layout     = new page_layouts[options.PAGE_LAYOUT_NAME](options); 

  // these go last since they are derived from the layout
  options.PAGE_WIDTH      = options.page_layout.get_page_width();
  options.PAGE_HEIGHT     = options.page_layout.get_page_height();

  if (!options.CCLI || options.CCLI == 'null') {
    options.CCLI          = '__________';
  }
  return options;
}
