// Recorded Bible readings to listen along with (#173): YouTube playlists of someone reading the Bible aloud, and
// for each of their videos the second each verse starts (made once from the videos' captions by
// recordings/build.mjs). A chapter starts its reading in the player, and the verse being read is lit.
// recordings/recordings.json lists them, with who read them and a link to the reader's channel. Each church picks which
// ones it uses in the Admin panel's Bible card (db.js churchRecordings); all are off until it does.
// The files are fetched the first time a church that uses one opens a chapter, and kept like the app's other
// files (sw.js), so a fix to the timings reaches everyone. They're small: one recording of the whole Bible is
// about 200 KB.
const Recordings = (() => {
  let list = null;      // the promise of recordings/recordings.json
  const timings = {};   // a recording's id -> the promise of its videos, each with its verses in order
  const loaded = {};    // ...and once they're in

  function all() {
    return (list ??= fetch('recordings/recordings.json')
      .then(r => { if (!r.ok) throw new Error(`Couldn't load the recordings (${r.status})`); return r.json(); })
      .catch(err => { list = null; throw err; })); // tried again next time (offline now, say)
  }

  // A recording's videos, each { v (YouTube's id), title, day, runs ([first verse, how many] for each stretch
  // read in a row), t (the seconds each verse starts), refs (each verse as "GEN 1:1", in the same order, made
  // here) }, and which video reads each chapter.
  // The file names only each run's first verse: its verses go on one after another from there, in the Bible's order.
  function load(id) {
    return (timings[id] ??= Promise.all([fetch(`recordings/${encodeURIComponent(id)}.json`), Bible.ready()])
      .then(([r]) => { if (!r.ok) throw new Error(`Couldn't load the recording (${r.status})`); return r.json(); })
      .then(file => {
        const books = Bible.books();
        const index = Object.fromEntries(books.map((b, i) => [b.id, i]));
        const chapters = {}; // "JHN 3" -> the video reading the most of it
        file.videos.forEach((video, n) => {
          video.n = n;
          video.refs = video.runs.flatMap(([from, count]) => {
            let [book, cv] = from.split(' ');
            let [c, v] = cv.split(':').map(Number);
            return Array.from({ length: count }, () => {
              const ref = `${book} ${c}:${v}`;
              const b = books[index[book]];
              if (v < b.verses[c - 1]) v++;
              else if (c < b.chapters) { c++; v = 1; }
              else { book = books[index[book] + 1]?.id; c = 1; v = 1; }
              return ref;
            });
          });
          // A chapter read across two videos (a day ending part way through it) starts in the one with more of it;
          // the same, the earlier one
          const counts = {};
          video.refs.forEach(ref => { const ch = ref.split(':')[0]; counts[ch] = (counts[ch] || 0) + 1; });
          Object.entries(counts).forEach(([ch, count]) => {
            if (!chapters[ch] || count > chapters[ch].count) chapters[ch] = { video, count };
          });
        });
        return (loaded[id] = { ...file, chapters });
      })
      .catch(err => { delete timings[id]; throw err; }));
  }

  // Where to start listening to a passage that starts at book chapter:verse: { video, at (seconds), i (its
  // verse's place in video.refs) }, or null when the recording doesn't read it. Its first verse, in the video
  // reading most of its chapter, or else in the other one: a chapter split over two days starts in the day that
  // reads its first verses (the player goes on into the next day's). For a verse 1 that's where the reader says
  // "Chapter 3". A verse the reader left out: the chapter's first verse that's read.
  async function start(id, book, chapter, verse) {
    const rec = await load(id);
    const video = rec.chapters[`${book} ${chapter}`]?.video;
    if (!video) return null;
    const ref = `${book} ${chapter}:${verse}`;
    for (const other of [video, ...rec.videos]) {
      const i = other.refs.indexOf(ref);
      if (i >= 0) return { video: other, at: other.t[i], i };
    }
    const i = video.refs.findIndex(other => other.startsWith(`${book} ${chapter}:`));
    return { video, at: video.t[i], i };
  }

  // The verse being read at a second of a video: { book, chapter, verse, i }, or null before its first verse.
  // Only from a recording already loaded (it's asked many times a second while one plays).
  function verseAt(id, videoId, seconds) {
    const rec = loaded[id];
    const video = rec?.videos.find(x => x.v === videoId);
    if (!video) return null;
    let lo = 0, hi = video.t.length - 1, found = -1;
    while (lo <= hi) { // the last verse that started by then
      const mid = (lo + hi) >> 1;
      if (video.t[mid] <= seconds) { found = mid; lo = mid + 1; } else hi = mid - 1;
    }
    if (found < 0) return null;
    const [book, cv] = video.refs[found].split(' ');
    const [chapter, verse] = cv.split(':').map(Number);
    return { book, chapter, verse, i: found, last: found === video.t.length - 1 };
  }

  // The chapter being read at a second of a video, for ⏮ ⏭: { book, chapter }. Before the video's first verse
  // (the day's opening words), its first chapter. Only from a recording already loaded.
  function chapterAt(id, videoId, seconds) {
    const video = loaded[id]?.videos.find(x => x.v === videoId);
    if (!video) return null;
    const [book, cv] = video.refs[verseAt(id, videoId, seconds)?.i ?? 0].split(' ');
    return { book, chapter: Number(cv.split(':')[0]) };
  }

  // A verse's place in a video's verses ("JHN 3:18"), or -1 when that video doesn't read it. Only from a recording
  // already loaded.
  function place(id, videoId, ref) {
    return loaded[id]?.videos.find(x => x.v === videoId)?.refs.indexOf(ref) ?? -1;
  }

  // The video after this one, for a chapter that goes on in the next day's reading: { video, at, i } at the next
  // verse, or null
  async function after(id, videoId) {
    const rec = await load(id);
    const video = rec.videos.find(x => x.v === videoId);
    if (!video) return null;
    const lastRef = video.refs.at(-1);
    // the next day starts again at a verse this one read: pick up there from the verse after it
    for (const other of rec.videos) {
      const i = other.refs.indexOf(lastRef);
      if (other !== video && i >= 0 && i + 1 < other.refs.length) return { video: other, at: other.t[i + 1], i: i + 1 };
    }
    const [book, cv] = lastRef.split(' ');
    const [c, v] = cv.split(':').map(Number);
    for (const ref of [`${book} ${c}:${v + 1}`, `${book} ${c + 1}:1`]) {
      for (const other of rec.videos) {
        const i = other.refs.indexOf(ref);
        if (i >= 0) return { video: other, at: other.t[i], i };
      }
    }
    return null;
  }

  // Where a recording reads one verse ("JHN 3:16"), for a verse tapped while listening: { video, at, i }. In the
  // video playing (videoId) if it reads that verse, else the first one that does. Null if none does: a verse the
  // reader left out, or one the matching found no time for.
  async function find(id, ref, videoId) {
    const rec = await load(id);
    const videos = [rec.videos.find(x => x.v === videoId), ...rec.videos].filter(Boolean);
    for (const video of videos) {
      const i = video.refs.indexOf(ref);
      if (i >= 0) return { video, at: video.t[i], i };
    }
    return null;
  }

  return {
    list: all,
    get: async id => (await all()).find(r => r.id === id) || null,
    load,
    start, verseAt, chapterAt, place, after, find,
  };
})();
