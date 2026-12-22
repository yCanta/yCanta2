// Bump this on every release. A new service worker reloads every file at once; without it, files
// refresh one at a time and a browser can keep running old scripts next to a new index.html.
const CACHE_VERSION = 'v33';
const CACHE = `cache-and-update-${CACHE_VERSION}`;
// The Bible's book files (#157) are kept in a cache of their own, which a new release leaves alone: a church
// that has used a book keeps it offline through updates. The text never changes; if bible/build.mjs ever
// makes different book files, change this name so devices fetch them again. (The list of books is fetched
// again with each release: precacheBibleList.)
const BIBLE_CACHE = 'bible-v1';
// The sheet music libraries in music-libs/ (#175: OpenSheetMusicDisplay, svg-to-pdfkit, Hyphenopoly) are big and
// only needed by songs with music, so they aren't saved at install. Each is fetched the first time it's needed and
// kept here, in a cache a new release leaves alone, like the Bible's. Their file names carry their version, so a
// new version is a new file: if music-libs/ ever changes a file without changing its name, change this name.
const MUSIC_CACHE = 'music-v1';

var prefetchedURLs = [
  './', // the start page, so an offline launch works
  'pouchdb.min.js',
  'pouchdb.memory.min.js',
  'pouchdb.upsert.min.js',
  'analytics.js',
  'pdfkit.standalone.js',
  'db.js',
  'lib.js',
  'help.js',
  'sw.js',
  'myTransposer.js',
  'music.js', // sheet music (#175); the libraries it loads are kept in MUSIC_CACHE when first used
  'toTextarea.js',
  'list.min.js',
  'import.js',
  'jszip.min.js',
  'mark.min.js',
  'notyf.min.js',
  'pdfformatter.js',
  'pouchdb.authentication.min.js',
  'index.html',
  'presentation.html',
  'presentation.js',
  'live.js',
  'live.html',
  'qrcode.min.js',
  'bible.js',
  'bible-list.js',
  'recordings.js', // the recordings to listen along with (#173); their timing files are fetched when used
  'sortable.js',
  'Sortable.min.js',
  'notyf.min.css',
  'style.css',
  'icons.svg', // yCanta's own icons (#95)
  'myTransposer.css',
  '2html.css',
  'apple-touch-icon.png',
  'browserconfig.xml',
  'favicon-mask.png',
  'favicon.png',
  'icon.png',
  'icon512.png',
  'manifest.webmanifest',
  'mstile-150x150.png',
  'safari-pinned-tab.svg'
];

// The PDF viewer for export previews: saved in a second step, so the app still installs if it can't be
// (about 3MB). Without it, an export made offline can't be previewed, only downloaded. The PDF's Hindi and
// Arabic fonts are saved in this step too (at the end of the list).
var viewerURLs = [
  'pdfjs-2.8.335-dist/web/viewer.html',
  'pdfjs-2.8.335-dist/web/viewer.js',
  'pdfjs-2.8.335-dist/web/viewer.css',
  'pdfjs-2.8.335-dist/web/locale/locale.properties',
  'pdfjs-2.8.335-dist/web/locale/en-US/viewer.properties',
  'pdfjs-2.8.335-dist/build/pdf.js',
  'pdfjs-2.8.335-dist/build/pdf.worker.js',
  'pdfjs-2.8.335-dist/build/pdf.sandbox.js',
  'pdfjs-2.8.335-dist/web/images/annotation-check.svg',
  'pdfjs-2.8.335-dist/web/images/annotation-comment.svg',
  'pdfjs-2.8.335-dist/web/images/annotation-help.svg',
  'pdfjs-2.8.335-dist/web/images/annotation-insert.svg',
  'pdfjs-2.8.335-dist/web/images/annotation-key.svg',
  'pdfjs-2.8.335-dist/web/images/annotation-newparagraph.svg',
  'pdfjs-2.8.335-dist/web/images/annotation-noicon.svg',
  'pdfjs-2.8.335-dist/web/images/annotation-note.svg',
  'pdfjs-2.8.335-dist/web/images/annotation-paragraph.svg',
  'pdfjs-2.8.335-dist/web/images/findbarButton-next.svg',
  'pdfjs-2.8.335-dist/web/images/findbarButton-previous.svg',
  'pdfjs-2.8.335-dist/web/images/grab.cur',
  'pdfjs-2.8.335-dist/web/images/grabbing.cur',
  'pdfjs-2.8.335-dist/web/images/loading-dark.svg',
  'pdfjs-2.8.335-dist/web/images/loading-icon.gif',
  'pdfjs-2.8.335-dist/web/images/loading.svg',
  'pdfjs-2.8.335-dist/web/images/secondaryToolbarButton-documentProperties.svg',
  'pdfjs-2.8.335-dist/web/images/secondaryToolbarButton-firstPage.svg',
  'pdfjs-2.8.335-dist/web/images/secondaryToolbarButton-handTool.svg',
  'pdfjs-2.8.335-dist/web/images/secondaryToolbarButton-lastPage.svg',
  'pdfjs-2.8.335-dist/web/images/secondaryToolbarButton-rotateCcw.svg',
  'pdfjs-2.8.335-dist/web/images/secondaryToolbarButton-rotateCw.svg',
  'pdfjs-2.8.335-dist/web/images/secondaryToolbarButton-scrollHorizontal.svg',
  'pdfjs-2.8.335-dist/web/images/secondaryToolbarButton-scrollVertical.svg',
  'pdfjs-2.8.335-dist/web/images/secondaryToolbarButton-scrollWrapped.svg',
  'pdfjs-2.8.335-dist/web/images/secondaryToolbarButton-selectTool.svg',
  'pdfjs-2.8.335-dist/web/images/secondaryToolbarButton-spreadEven.svg',
  'pdfjs-2.8.335-dist/web/images/secondaryToolbarButton-spreadNone.svg',
  'pdfjs-2.8.335-dist/web/images/secondaryToolbarButton-spreadOdd.svg',
  'pdfjs-2.8.335-dist/web/images/shadow.png',
  'pdfjs-2.8.335-dist/web/images/toolbarButton-bookmark.svg',
  'pdfjs-2.8.335-dist/web/images/toolbarButton-currentOutlineItem.svg',
  'pdfjs-2.8.335-dist/web/images/toolbarButton-download.svg',
  'pdfjs-2.8.335-dist/web/images/toolbarButton-menuArrow.svg',
  'pdfjs-2.8.335-dist/web/images/toolbarButton-openFile.svg',
  'pdfjs-2.8.335-dist/web/images/toolbarButton-pageDown.svg',
  'pdfjs-2.8.335-dist/web/images/toolbarButton-pageUp.svg',
  'pdfjs-2.8.335-dist/web/images/toolbarButton-presentationMode.svg',
  'pdfjs-2.8.335-dist/web/images/toolbarButton-print.svg',
  'pdfjs-2.8.335-dist/web/images/toolbarButton-search.svg',
  'pdfjs-2.8.335-dist/web/images/toolbarButton-secondaryToolbarToggle.svg',
  'pdfjs-2.8.335-dist/web/images/toolbarButton-sidebarToggle.svg',
  'pdfjs-2.8.335-dist/web/images/toolbarButton-viewAttachments.svg',
  'pdfjs-2.8.335-dist/web/images/toolbarButton-viewLayers.svg',
  'pdfjs-2.8.335-dist/web/images/toolbarButton-viewOutline.svg',
  'pdfjs-2.8.335-dist/web/images/toolbarButton-viewThumbnail.svg',
  'pdfjs-2.8.335-dist/web/images/toolbarButton-zoomIn.svg',
  'pdfjs-2.8.335-dist/web/images/toolbarButton-zoomOut.svg',
  'pdfjs-2.8.335-dist/web/images/treeitem-collapsed.svg',
  'pdfjs-2.8.335-dist/web/images/treeitem-expanded.svg',
  // The fonts for Hindi and Arabic letters in a PDF (#161), about 680KB. The PDF maker only opens them for a book
  // that has those letters, but they're saved here with the viewer so such a book can be exported offline too.
  'fonts/NotoNaskhArabic-Regular.ttf',
  'fonts/NotoNaskhArabic-Bold.ttf',
  'fonts/NotoSansDevanagari-Regular.ttf',
  'fonts/NotoSansDevanagari-Bold.ttf',
];

self.addEventListener('install', function(evt) {
  console.log(`Service worker installing (version: ${CACHE_VERSION})`);
  self.skipWaiting(); // Immediately activate new SW
  evt.waitUntil(precache().then(() => Promise.all([precacheViewer(), precacheBibleList()])));
});

self.addEventListener('fetch', function(evt) {
  // Skip caching for non-GET requests (e.g., PouchDB syncs)
  if (evt.request.method !== 'GET') {
    return evt.respondWith(fetch(evt.request));
  }
  // Only cache the app's own files. Database requests (cross-origin, or /couch/ on this host)
  // must hit the network, or ignoreSearch would hand sync stale _changes results.
  // The server save rules (/database/validate.js) must be fresh too, or "Install or update the save
  // rules" would install an old copy.
  const url = new URL(evt.request.url);
  if (url.origin !== self.location.origin || url.pathname.includes('/couch/') || url.pathname.includes('/database/')) {
    return;
  }

  // A Bible file: from its own cache if it's there, else fetched once and kept (never checked again). Kept only
  // if it's whole: one cut off on the way (it happened through githack, #160) would stay broken for good.
  // The page gets it as it comes in, and it's checked and kept after: held back until the whole file was in,
  // the page saw nothing for so long on a slow connection that it gave up on a book still downloading
  // (bible.js download).
  if (/\/bible\/[^?]*\.json$/.test(url.pathname)) {
    // Matched exactly: the app never adds a ?... to a Bible file's address, and ignoring one made each lookup
    // look through every file kept (about 2.7 seconds for the whole Bible on a fast computer; exact, 0.1)
    return evt.respondWith(caches.open(BIBLE_CACHE).then(cache => cache.match(evt.request).then(kept => {
      if (kept) return kept;
      return fetch(evt.request).then(response => {
        if (response.ok) {
          evt.waitUntil(response.clone().text().then(text => {
            JSON.parse(text); // not kept if it's cut off: the page sees it's broken, and it's fetched again next time
            return cache.put(evt.request, new Response(text, {headers: {'Content-Type': 'application/json'}}));
          }).catch(() => {})); // a full disk: shown now, just not kept
        }
        return response;
      });
    })));
  }

  // A sheet music library (#175): from its own cache if it's there, else fetched and kept (never checked again:
  // a new version has a new name). Kept only if it came whole: as long as the server said it was, and never empty.
  if (url.pathname.includes('/music-libs/')) {
    return evt.respondWith(caches.open(MUSIC_CACHE).then(cache => cache.match(evt.request, {ignoreSearch: true}).then(kept => {
      if (kept) return kept;
      return fetch(evt.request).then(response => {
        if (response.ok) {
          evt.waitUntil(response.clone().arrayBuffer().then(body => {
            // The length the server gave, when it sent the file as it is (a compressed one's length is of the
            // compressed copy, so it can't be compared)
            const packed = (response.headers.get('Content-Encoding') || 'identity') !== 'identity';
            const said = packed ? 0 : Number(response.headers.get('Content-Length'));
            if (!body.byteLength || (said && said !== body.byteLength)) return; // cut off on the way: fetched again next time
            return cache.put(evt.request, new Response(body, {headers: {'Content-Type': response.headers.get('Content-Type') || ''}}));
          }).catch(() => {})); // a full disk: used now, just not kept
        }
        return response;
      });
    })));
  }

  evt.respondWith(
    fromCache(evt.request).catch(() => fetch(evt.request))
  );
  evt.waitUntil(update(evt.request));
});

function precache() {
  return caches.open(CACHE).then(function(cache) {
    // Force a network reload to bypass browser cache for new file structures
    return cache.addAll(prefetchedURLs.map(url => new Request(url, {cache: 'reload'})));
  });
}

// The Bible's list of books and of translations (#160), so the Bible in the Songbooks list opens offline on a
// device that never read from it. Fetched fresh with each release, since a new build can change them (the
// books' text files never do), and kept only if whole. One that fails is fetched the next time it's used online.
function precacheBibleList() {
  return caches.open(BIBLE_CACHE).then(function(cache) {
    return Promise.all(['bible/books.json', 'bible/translations.json'].map(async function(url) {
      try {
        const response = await fetch(new Request(url, {cache: 'reload'}));
        if (!response.ok) return;
        JSON.parse(await response.clone().text());
        await cache.put(url, response);
      } catch (err) {} // offline, cut off, or a full disk: left for later
    }));
  });
}

// Each viewer file on its own: one that fails is fetched (and kept) the next time it's used online
function precacheViewer() {
  return caches.open(CACHE).then(function(cache) {
    return Promise.all(viewerURLs.map(function(url) {
      return cache.add(new Request(url, {cache: 'reload'})).catch(function() {});
    }));
  });
}

function fromCache(request) {
  return caches.open(CACHE).then(function(cache) {
    return cache.match(request, {ignoreSearch: true}).then(function(matching) {
      return matching || Promise.reject('no-match');
    });
  });
}

function update(request) {
  if (request.method !== 'GET') return Promise.resolve();
  
  return caches.open(CACHE).then(function(cache) {
    return fetch(request).then(function(response) {
      // ✅ FIX: Clone the response so it can be consumed by cache.put AND the network layer safely
      if (response.ok) {
        return cache.put(request, response.clone()).then(() => response);
      }
      return response;
    }).catch(() => {
      // If network fetch fails, suppress error to keep using the cache seamlessly
    });
  });
}

// Clean up old caches and claim clients
self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys().then(function(cacheNames) {
      return Promise.all(
        cacheNames.map(function(cacheName) {
          // Dynamic Fix: Clears out ANY old cache that doesn't match our current cache name
          if (cacheName !== CACHE && cacheName !== BIBLE_CACHE && cacheName !== MUSIC_CACHE) { // the Bible's books and the music libraries stay (see BIBLE_CACHE, MUSIC_CACHE)
            console.log(`Deleting old cache: ${cacheName}`);
            return caches.delete(cacheName);
          }
        })
      ).then(() => {
        console.log('Claiming clients for new service worker');
        return self.clients.claim();
      });
    })
  );
});
