// Song use: which songs a church actually looks at and uses, counted quietly in the background, so church admins
// can see which songs are used, which are only looked at now and then, and which nobody opens (Admin, Song use).
// Nobody has to log or mark anything.
//
// On each device: a clock runs while a song is open. It only counts time the app is on screen and in front, and
// stops after two minutes without a touch, a click, a key or a scroll, so a song left open behind another window
// doesn't count.
//   - under 5 seconds is a glance (clicking past it in search, or paging through a songbook): not counted
//   - 5 seconds or more: looked at
//   - a minute or more, or doing something with it (playing its video, transposing it, exporting it, starring
//     it, saving an edit): used
//   - presented, and counted for CCLI in that presentation's list (on screen 45 seconds and a third of its slides,
//     or ticked by the presenter; presentation.js): presented, which is used too
// Each person counts once per song per day, however often they open it.
//
// The day's tally waits on the device (localStorage), then goes into one record per person per year:
// "su-<name>-<year>", with songs: { "<song id>": { l: [days looked], u: [days used], p: [days presented] } }, each
// day as the day of the year (1 is January 1st); a used day is in l too, and a presented day in all three. (p is
// left out until a song is presented: records saved before it was added have none.) Only days: no time of day, no
// device. It is kept with analytics on or off: it stays in the church's own database, like "edited by" on a song,
// and never goes to the analytics sheet. Any member could read these records on the server, as they can any record
// in their church's database; the app shows them only to church admins.
// These records are saved straight to the server, never on the device first: two devices of the same person
// saving the same record through the sync could undo each other's days. Saved on the server, a save that
// crosses another one reads it again and adds to it. They don't come down to devices (SYNC_OPTIONS in db.js): each
// save would add another copy to every phone in the church. The Admin page reads them from the server when it's
// opened. Today's tally is saved when the sync catches up, at most every 4 hours: a phone opened once a week
// saves it the next time it's opened. A church that's only on this device
// has no server, and nobody to show it to, so nothing is kept there.
const SongUse = (() => {
  const GLANCE = 5 * 1000;
  const USE = 60 * 1000;
  const IDLE = 2 * 60 * 1000;
  const SAVE_EVERY = 4 * 60 * 60 * 1000; // today's tally is saved at most every 4 hours; a past day's right away
  const RETRY_AFTER = 60 * 60 * 1000; // a save that failed (offline server, or its save rules not updated yet) waits an hour
  const KEEP_UNSAVED = 120; // days: if saving keeps failing, older ones are let go so the tally can't grow forever
  const LOOKED = 1, USED = 2, PRESENTED = 3;

  // ---- The tally on this device ----
  const storeKey = () => `songUse:${window.dbChoice || ''}:${window.user?._id || ''}`;
  function readStore(key = storeKey()) {
    try {
      const store = JSON.parse(localStorage.getItem(key));
      if (store && store.days && typeof store.days === 'object') return store;
    } catch {}
    return { days: {}, saved: 0 };
  }
  function writeStore(store, key = storeKey()) {
    try { localStorage.setItem(key, JSON.stringify(store)); } catch {} // storage full or blocked: it's only a count
  }
  // Note a song at a level for today; a higher level replaces a lower one. Days too old to keep waiting (saving has
  // failed for months) are let go here, so the tally can't grow forever.
  function note(id, level) {
    if (!window.loggedin || !window.user?._id || !window.remoteDb || !isSong(id)) return;
    const store = readStore();
    const day = localDay(); // "2026-12-29", on this device's calendar (lib.js)
    const oldest = localDay(new Date(Date.now() - KEEP_UNSAVED * 86400000));
    Object.keys(store.days).forEach(d => { if (d < oldest) delete store.days[d]; });
    const today = store.days[day] || (store.days[day] = {});
    if ((today[id] || 0) >= level) return;
    today[id] = level;
    writeStore(store);
  }
  const isSong = id => typeof id === 'string' && /^s-/.test(id) && id !== 's-new-song' && id !== 's-reading';

  // ---- The clock for the song that's open ----
  let open = null; // { id, ms, since, lastInput, level }
  let ticker = null;
  const inFront = () => document.visibilityState === 'visible' && document.hasFocus();
  // Time counted so far: what's banked, plus the stretch running now, up to two minutes after the last touch
  function elapsed(now = Date.now()) {
    if (!open) return 0;
    const running = open.since === null ? 0 : Math.max(0, Math.min(now, open.lastInput + IDLE) - open.since);
    return open.ms + running;
  }
  function pause(now = Date.now()) {
    if (!open || open.since === null) return;
    open.ms = elapsed(now);
    open.since = null;
  }
  function resume(now = Date.now()) {
    if (!open || open.since !== null || !inFront()) return;
    open.since = now;
    open.lastInput = now;
  }
  // Note the open song's level once its time reaches the next mark
  function check() {
    if (!open) return;
    const ms = elapsed();
    const level = ms >= USE ? USED : ms >= GLANCE ? LOOKED : 0;
    if (level > open.level) {
      open.level = level;
      note(open.id, level);
    }
  }
  function close() {
    if (!open) return;
    check();
    open = null;
    clearInterval(ticker);
    ticker = null;
  }
  // The song in the page's link, if one is open: "#sb-allSongs&s-123" or "#sb-x&s-123?edit"
  function songInLink() {
    for (const piece of location.hash.replace(/^#/, '').split('&')) {
      let id = piece.split('?')[0];
      try { id = decodeURIComponent(id); } catch {}
      if (isSong(id)) return id;
    }
    return null;
  }
  function follow() {
    const id = songInLink();
    if (open && open.id === id) return;
    close();
    if (!id) return;
    const now = Date.now();
    open = { id, ms: 0, since: inFront() ? now : null, lastInput: now, level: 0 };
    // A check every 10 seconds while a song is open, so a song still open when the app is closed has its time
    ticker = setInterval(check, 10 * 1000);
  }
  // Anything the person does: their touch keeps the clock going, and after a long quiet it starts again
  function touched() {
    if (!open) return;
    const now = Date.now();
    if (open.since === null) {
      resume(now);
    } else if (now - open.lastInput > IDLE) {
      pause(now); // banks the time up to two minutes after the last touch
      open.since = now;
    }
    open.lastInput = now;
  }
  window.addEventListener('hashchange', follow);
  window.addEventListener('load', follow);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') resume(); else { check(); pause(); }
  });
  window.addEventListener('blur', () => { check(); pause(); });
  window.addEventListener('focus', () => resume());
  window.addEventListener('pagehide', () => check());
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(type => document.addEventListener(type, touched, { passive: true, capture: true }));
  document.addEventListener('scroll', touched, { passive: true, capture: true });
  // Changing the key counts as using the song
  document.addEventListener('click', e => {
    if (e.target.closest?.('#song .transpose-keys a') && window.song?._id) used(window.song._id);
  }, true);

  // Doing something with a song counts as using it (called from video play, export, star, edit)
  function used(id) {
    note(id, USED);
  }
  // Presented, and counted for CCLI in that presentation's list (presentationEnded in lib.js)
  function presented(id) {
    note(id, PRESENTED);
  }

  // ---- Saving the tally into this person's record for the year ----
  const dayNumber = day => { // "2026-02-01" is day 32 of 2026
    const [y, m, d] = day.split('-').map(Number);
    return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000) + 1;
  };
  const recordId = (userId, year) => `su-${userId.replace(/^u-/, '')}-${year}`;
  let saving = false;
  // The sync calls this each time it has caught up with the server (setUpSyncHandler in db.js)
  async function save() {
    if (saving || !window.loggedin || !window.user?._id || !window.remoteDb || !navigator.onLine) return;
    check(); // the open song's time so far
    // Who and where, taken now: a sign-out or a switch of church while it saves doesn't move it
    const key = storeKey(), server = window.remoteDb, userId = window.user._id;
    const store = readStore(key);
    const today = localDay();
    const oldest = localDay(new Date(Date.now() - KEEP_UNSAVED * 86400000));
    const days = Object.keys(store.days).filter(day => day >= oldest && Object.keys(store.days[day]).length);
    if (!days.length) return;
    if (Date.now() - (store.failed || 0) < RETRY_AFTER) return;
    if (!days.some(day => day < today) && Date.now() - (store.saved || 0) < SAVE_EVERY) return;

    saving = true;
    const snapshot = Object.fromEntries(days.map(day => [day, { ...store.days[day] }]));
    try {
      for (const year of new Set(days.map(day => day.slice(0, 4)))) {
        // upsert reads the record, adds the days, and tries again if another device saved it in between
        await server.upsert(recordId(userId, year), doc => {
          const songs = doc.songs && typeof doc.songs === 'object' ? doc.songs : {};
          let changed = !doc.songs;
          for (const day of days.filter(day => day.startsWith(year))) {
            const n = dayNumber(day);
            for (const [id, level] of Object.entries(snapshot[day])) {
              const entry = songs[id] || (songs[id] = { l: [], u: [] });
              if (!entry.l.includes(n)) { entry.l.push(n); entry.l.sort((a, b) => a - b); changed = true; }
              if (level >= USED && !entry.u.includes(n)) { entry.u.push(n); entry.u.sort((a, b) => a - b); changed = true; }
              if (level >= PRESENTED) {
                if (!Array.isArray(entry.p)) entry.p = [];
                if (!entry.p.includes(n)) { entry.p.push(n); entry.p.sort((a, b) => a - b); changed = true; }
              }
            }
          }
          return changed ? { ...doc, user: userId, year: Number(year), songs } : false;
        });
      }
      // Take out what was saved; anything noted while it saved stays for next time
      const after = readStore(key);
      for (const [day, songs] of Object.entries(snapshot)) {
        for (const [id, level] of Object.entries(songs)) {
          if (after.days[day] && (after.days[day][id] || 0) <= level) delete after.days[day][id];
        }
        if (after.days[day] && !Object.keys(after.days[day]).length) delete after.days[day];
      }
      after.saved = Date.now();
      delete after.failed;
      writeStore(after, key);
    } catch (err) {
      // Kept for next time, an hour from now. "forbidden" means the server's save rules don't know these records yet.
      console.warn('Could not save song use:', err?.message || err);
      const after = readStore(key);
      after.failed = Date.now();
      writeStore(after, key);
    } finally {
      saving = false;
    }
  }

  // ---- Admin: Song use ----
  // Every song gets one status for the year, from this year's records plus what the church already keeps:
  // its songbooks (who made them and when), and everyone's starred songs.
  const GROUPS = [
    ['a', 'Used a lot', 'Presented on 3 or more days this year, or in a songbook this year and opened by 3 or more people or used by 2 or more people'],
    ['b', 'Used', 'In a songbook this year, or used by someone: open a minute or more, presented, played, transposed, exported, starred or edited'],
    ['c', 'Only looked at', 'Opened this year, but not in a songbook this year and not used'],
    ['d', 'Not this year', 'In an older songbook, opened in an earlier year, or someone\'s favorite'],
    ['e', 'Never', 'Never in a songbook, never opened, and nobody\'s favorite'],
  ];
  let adminRows = null;
  let adminYear = new Date().getFullYear();
  const adminOpen = new Set(); // which groups are open, kept while it redraws
  let adminNeedsOnly = false;

  const yearOf = time => time ? new Date(time).getFullYear() : null;
  const dateOfDay = (year, n) => new Date(year, 0, n);
  const shortDay = (year, n) => dateOfDay(year, n).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  async function readAll(source, prefix) {
    const result = await source.allDocs({ include_docs: true, startkey: prefix, endkey: prefix + '￰' });
    return result.rows.map(row => row.doc).filter(doc => doc && !doc._deleted);
  }

  async function loadAdmin() {
    const box = document.getElementById('song_use');
    const line = document.getElementById('song_use_note');
    if (!box) return;
    if (!window.remoteDb) {
      line.textContent = 'This database is only on this device, so there is no one else\'s use to show.';
      box.innerHTML = '';
      return;
    }
    if (!navigator.onLine) {
      line.textContent = 'Song use needs a connection to the server.';
      return;
    }
    line.textContent = 'Reading…';
    let records, songs, books, profiles;
    try {
      [records, songs, books, profiles] = await Promise.all([
        readAll(remoteDb, 'su-'), readAll(db, 's-'), readAll(db, 'sb-'), churchProfiles()]);
    } catch (err) {
      line.textContent = 'Song use could not be read from the server.';
      console.warn('Song use:', err?.message || err);
      return;
    }
    const year = adminYear;
    const thisYear = records.filter(r => r.year === year);
    const earlier = records.filter(r => r.year < year);
    const stats = new Map();
    const stat = id => stats.get(id) || stats.set(id, { people: new Set(), usedBy: new Set(), presentedOn: new Set(), daySet: new Set(), last: 0, lastBy: '', books: 0, oldBook: false, before: false, favs: 0 }).get(id);
    let firstDay = 0;
    for (const record of thisYear) {
      const who = String(record.user || '').replace(/^u-/, '');
      for (const [id, entry] of Object.entries(record.songs || {})) {
        const s = stat(id);
        const looked = Array.isArray(entry.l) ? entry.l : [];
        if (looked.length) s.people.add(who);
        if (Array.isArray(entry.u) && entry.u.length) s.usedBy.add(who);
        if (Array.isArray(entry.p)) entry.p.forEach(n => s.presentedOn.add(n)); // the days, whoever presented it
        looked.forEach(n => s.daySet.add(n)); // different days, whoever opened it: 3 people on one Sunday is 1 day
        const last = Math.max(0, ...looked);
        if (last > s.last) { s.last = last; s.lastBy = who; }
        const first = Math.min(...looked);
        if (looked.length && (!firstDay || first < firstDay)) firstDay = first;
      }
    }
    for (const record of earlier) for (const id of Object.keys(record.songs || {})) stat(id).before = true;
    for (const book of books) {
      const recent = yearOf(book.added) === year || yearOf(book.edited) === year;
      // each song once per book, even if it's listed twice (a song can be, #152)
      for (const id of new Set((book.songrefs || []).map(ref => ref?.id).filter(isSong))) {
        if (recent) stat(id).books++; else stat(id).oldBook = true;
      }
    }
    for (const profile of profiles.values()) {
      for (const id of Array.isArray(profile.fav_songs) ? profile.fav_songs : []) if (typeof id === 'string') stat(id).favs++;
    }
    adminRows = songs.filter(song => !song.deleted).map(song => {
      const s = stat(song._id);
      const used = s.books > 0 || s.usedBy.size > 0;
      // Presented on 3 days counts as a lot even if one person always presents it: that's a song the church sings.
      // Songbooks weigh less than people opening a song (Carl): being in songbooks alone makes a song used, never used
      // a lot, since a big songbook edited once this year would count every song in it.
      const group = s.presentedOn.size >= 3 || (s.books > 0 && (s.people.size >= 3 || s.usedBy.size >= 2)) ? 'a'
        : used ? 'b'
        : s.people.size ? 'c'
        : s.oldBook || s.before || s.favs ? 'd'
        : 'e';
      const needs = (Array.isArray(song.categories) ? song.categories : []).some(c => /^Needs\b/.test(c));
      // (a bad record's title may be a number, or missing)
      return { id: song._id, title: String(song.title ?? '').trim() || '(no title)', group, needs, ...s, people: s.people.size, usedBy: s.usedBy.size, presented: s.presentedOn.size, days: s.daySet.size };
    });
    const since = firstDay ? ` Opening songs is counted from ${dateOfDay(year, firstDay).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}.` : ' Nothing opened yet this year.';
    const counts = GROUPS.map(([key, label]) => `${adminRows.filter(r => r.group === key).length} ${label.toLowerCase()}`);
    line.textContent = `${adminRows.length} songs in ${year}: ${counts.join(', ')}.${since}`;
    drawAdmin(Array.from(new Set(records.map(r => r.year).concat(new Date().getFullYear()))).filter(Number.isInteger).sort((a, b) => b - a));
  }

  function rowHtml(r) {
    const bits = [];
    if (r.presented) bits.push(`presented ${r.presented} ${r.presented === 1 ? 'day' : 'days'}`);
    if (r.people) bits.push(`${r.people} ${r.people === 1 ? 'person' : 'people'}`);
    if (r.days) bits.push(`${r.days} ${r.days === 1 ? 'day' : 'days'}`);
    if (r.books) bits.push(`${r.books} ${r.books === 1 ? 'songbook' : 'songbooks'}`);
    if (r.favs) bits.push(`${r.favs} ★`);
    if (r.last) bits.push(`last ${shortDay(adminYear, r.last)}, ${typeof personName === 'function' ? personName('u-' + r.lastBy) : r.lastBy}`); // their name, as in the users list
    if (r.needs) bits.push('needs work');
    return `<li><a href="#sb-allSongs&${encodeURI(r.id)}">${escapeHtml(r.title)}</a>${bits.length ? `<small class="export-more-summary">${escapeHtml(bits.join(' · '))}</small>` : ''}</li>`;
  }
  // Most days presented first (the songs the church sings), then most people, most days and most songbooks; the last
  // two groups A-Z
  const order = (a, b) => b.presented - a.presented || b.people - a.people || b.days - a.days || b.books - a.books || a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
  const byTitle = (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });

  function drawAdmin(years) {
    const box = document.getElementById('song_use');
    if (!box || !adminRows) return;
    const rows = adminNeedsOnly ? adminRows.filter(r => r.needs) : adminRows;
    let html = '<div class="people-header">';
    if (years.length > 1) {
      html += `<label>Year <select onchange="SongUse.pickYear(this.value)">${years.map(y => `<option${y === adminYear ? ' selected' : ''}>${y}</option>`).join('')}</select></label>`;
    }
    html += `<label class="switch"><input type="checkbox"${adminNeedsOnly ? ' checked' : ''} onchange="SongUse.needsOnly(this.checked)"><span class="switch-track" aria-hidden="true"></span>Only songs that need work</label></div>`;
    for (const [key, label, rule] of GROUPS) {
      const list = rows.filter(r => r.group === key);
      html += `<details class="export-more" data-group="${key}"${adminOpen.has(key) ? ' open' : ''} ontoggle="SongUse.toggled(this)">
        <summary><span class="export-more-title">${label}: ${list.length}</span> <small class="export-more-summary">${escapeHtml(rule)}</small></summary>
        <ul class="people-list">${adminOpen.has(key) ? groupItems(key, list) : ''}</ul>
      </details>`;
    }
    box.innerHTML = html;
    box.dataset.years = years.join(',');
  }
  function groupItems(key, list) {
    return list.sort(key < 'd' ? order : byTitle).map(rowHtml).join('') || '<li>None</li>';
  }
  // A group's list is only drawn when it's opened: a church can have thousands of songs. Only that group's list is
  // filled or emptied, so the rest of the box stays as it was and the keyboard doesn't lose its place.
  function toggled(details) {
    const key = details.dataset.group;
    if (!adminRows || details.open === adminOpen.has(key)) return;
    if (details.open) adminOpen.add(key); else adminOpen.delete(key);
    const rows = adminNeedsOnly ? adminRows.filter(r => r.needs) : adminRows;
    details.querySelector('ul').innerHTML = details.open ? groupItems(key, rows.filter(r => r.group === key)) : '';
  }
  function pickYear(year) {
    adminYear = Number(year);
    loadAdmin();
  }
  function needsOnly(on) {
    adminNeedsOnly = on;
    drawAdmin(document.getElementById('song_use').dataset.years.split(',').map(Number));
  }

  return { used, presented, save, loadAdmin, toggled, pickYear, needsOnly, recordId, dayNumber };
})();
