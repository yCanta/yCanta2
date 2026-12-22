// ---- Help (UX audit: the Help page). An overlay over the screen you're on: a card on a computer, a sheet the
// height of the screen on a phone. Esc, the × or the phone's Back closes it. Opened from the home page, the
// song editor's how-to line, a presentation's Help & Settings, or ? anywhere outside a box you type in.
//   openHelp()            the first section
//   openHelp('keys')      a section by its id

const HELP_SECTIONS = [
  { id: 'start', title: 'Getting started', items: [
    ['What yCanta does', `<p>yCanta keeps your church's songs in one place. Find a song by its words, put songbooks together for a
      service, print them as a PDF, and show the words on a screen.</p>`],
    ['The demo or your church', `<p>The demo has sample songs on this device only, so it's safe to try anything. Your church's
      songs come from its server: your church admin adds you and gives you a name and password.</p>`],
    ['Without internet', `<p>Once you've signed in with "Keep me logged in", yCanta works with no internet. Changes you make
      wait on this device and go to the server when you're back online. A yellow strip at the bottom shows when you're offline.</p>`],
    ['Your menu', `<p>Your name at the top right opens a menu: this Help, My Profile, Settings (light or dark mode, text
      size, importing songs), Categories, the Trash, and Logout. Each one opens its card on the home page. Editors also
      see Song tools: Find versions, and Find Spanish songs to tag the songs in Spanish.</p>`],
  ]},
  { id: 'songs', title: 'Songs', items: [
    ['Typing a song', `<p>Open a song and choose Edit (in its menu button). Put chords on their own line, above the words they
      go with, lined up with spaces:</p>
      <pre>   G          C        G
Amazing grace, how sweet the sound</pre>
      <p>Press Enter twice to start a new part. Backspace at the start of a part joins it to the one above. Each part has a
      type (verse, chorus, bridge…) you can change. Drag a part to move it: with a finger, hold it still for a moment first.</p>`],
    ['Words, Chords or Music', `<p>Under a song's title, one switch picks how it shows: <b>Words</b> for singing,
      <b>Chords</b> for guitar, and <b>Music</b> for sheet music. What you pick stays as you go from song to song. Each
      device remembers its own pick, so your phone can show Words while a laptop shows Music. You start on Words. Settings has the same choice, "When I open a song, show".</p>
      <p>The Key button beside it changes the key. Picking a key while a song shows Words shows its chords, for that song
      only; your choice doesn't change. A song with no chords greys out Chords.</p>
      <p><b>Music</b> shows the song's sheet music where its words were, with the song's own words and chords under and
      over the notes. Verses sung to the same notes are drawn once, stacked under them like a hymnal. The music follows
      the key you pick, dark mode, and the width of your screen. A part the music doesn't have shows as words, with its
      chords. A part whose words changed too much to fit the notes shows as words too, with a short line: "The music for
      this part needs fixing (its words changed)." Someone who can edit the song can fix it (see Adding sheet music).</p>
      <p>When the music can't be shown, you see the chords (or words) with a short line saying why: the song has no
      music; the music shows for English and Spanish songs for now; or the music needs the internet the first time it's
      opened on a phone or computer (after that it works offline).</p>`],
    ['Adding sheet music', `<p>A song can carry its sheet music. In MuseScore (or another music program), use File, Export,
      and pick MusicXML (.mxl). Then edit the song: under Language, <b>Add music</b> picks the file. The music is added when
      you save the song. <b>Download</b> gives the file back, to fix it in MuseScore; <b>Replace</b> picks another file in its
      place; <b>Remove</b> takes the music off when you save. Old versions of a song keep its words, and only the name
      of its music file: making an old version the current one keeps the song's music as it is now.</p>
      <p>yCanta's words win. The music file keeps the words it was made with, but yCanta puts the song's own words and
      chords under the notes, and refits them when you change a word. Under the Music line, a short report says which
      parts of the song were found in the music. While you type, a note under a part says how its words fit: a line with
      one or two syllables more or less than the notes still fits (a note is split, or a syllable is held over two notes),
      and a verse the music doesn't have is sung to the notes of the first verse with as many lines. A note in red means that part will show as
      words instead: a line is three or more syllables off, a line was added or taken out, or the part isn't in the
      music at all. No note means it fits as it is.</p>
      <p>Music shows for songs in English and Spanish, for now.</p>`],
    ['Finding a song', `<p>Search looks at a whole song: its title, words, author, scripture, category and more. Capital
      letters and accents don't matter.</p>
      <p>No quotes: what you type is found as one phrase, like <b>amazing grace</b>. With quotes, it works like Gmail search:
      every quoted phrase and every other word must match, in any order. <b>"amazing grace" chains</b> finds songs with both.
      There is no OR.</p>
      <p>To look in one place, start with <b>t:</b> title, <b>a:</b> author, <b>s:</b> scripture, <b>k:</b> key,
      <b>c:</b> category, <b>cp:</b> copyright or <b>i:</b> introduction. These match the start, so <b>a:charles</b> finds
      Charles Wesley. <b>a:!a</b>, <b>k:!k</b> and <b>c:!c</b> find songs with no author, key or category.</p>
      <p>Clicking a song's author, key, category or scripture searches for it. For simpler filtering by category, key and
      more, use Filter.</p>
      <p>In a songbook with sections, a section's heading stays above the songs found under it, for a search or a
      filter, and stays at the top while you scroll through its songs.</p>`],
    ['Deleting', `<p>Delete moves a song to the Trash, and a note offers Undo for a few seconds. Later, put it back from the
      Trash in Settings.</p>`],
    ['Categories', `<p>Categories (in your menu) lists your church's categories in order. Editors press Edit to change it:
      drag ${icon('drag')} to move a row, type to rename one, and ${icon('trash')} to take one off the list (songs keep it).
      Enter adds a new row under the one you're in. A group heading starts a new group, or a plain line if it has no name.</p>
      <p>If you renamed a category, Save asks before it saves anything. It lists each rename, old name then new, and how many
      songs have the old name. "Change 8 songs too" (with your number) renames it on those songs as well, "Only the list"
      leaves the songs as they are, and Cancel saves nothing and goes back, so you can fix a name first.</p>`],
  ]},
  { id: 'books', title: 'Songbooks', items: [
    ['Making a songbook', `<p>On Songbooks, press + Add songbook. Then Edit it (in its menu button) and open "Add songs" to
      pick songs. "New Section" adds a heading, and "New Reading" a Bible passage. Type its reference, like Psalm 95:1-7,
      or words you remember from a verse and pick it from the verses found (then you can make it longer, like Psalm 23:1-6).</p>
      <p>The Songbooks list starts with All Songs, Favorite Songs and the Bible. Then come your favorite songbooks, then the
      rest, each in A to Z order without minding capitals.</p>`],
    ['The Bible', `<p>"Bible" in the Songbooks list opens the whole Bible: pick a chapter under its book. Its search box looks
      through every word of the Bible, in all three translations, so a phrase you half remember finds the verse. It uses the
      same rules as song search, and each verse shows under its book. Click a verse to read its chapter, in the translation
      it was found in. The chip at the top right of a chapter (BSB ▾) switches between the BSB, WEB and KJV, the next chapters
      you open stay in the one you picked, and Export prints the one on screen. The arrows at the bottom of a chapter go
      to the chapter before or after it (so does a swipe on a phone). They float there while you read, step out of the
      way while you scroll down, and come back when you scroll up or stop. The verses a search found stay listed, and when you clear
      the search the list shows the chapter you're on.
      Type a reference, like John 3:16, to go straight to it. Opening the Bible gets it ready to search; the very first
      time on a device it loads the whole Bible, so a search right away may take a moment. The search box shows how far
      along that is, and says if part of it didn't load (a search tries it again).
      A church admin can hide the Bible from the Songbooks list in the Admin panel; readings in songbooks still work.
      To hear a chapter read aloud, see Listening to the Bible.</p>`],
    ['Order and removing', `<p>While editing, drag songs to put them in order (with a finger, hold a moment first). Drag a song
      back into "Add songs", or use its ${icon('trash')}, to take it out of the book. Cancel puts everything back as it was.</p>
      <p>If someone saves the same songbook while you are editing it, your changes stay, and a note says so. When you Save,
      you choose whether yours replaces theirs. Theirs is kept in Old versions (in the songbook's Info), so nothing is
      lost. Reset starts your edit over from their version.</p>`],
    ['Status', `<p>Turn on "Song Status" while editing to mark each song ${icon('check')} approved, ${icon('tilde')} new or ${icon('close')} rejected: click the round
      button in front of a song's name to change it. Export can print only the ones you pick.</p>`],
  ]},
  { id: 'listen', title: 'Listening', items: [
    ['Playing a song', `<p>The ${icon('play')} under a song's title plays its videos in a window you can move around. A song
      with no video saved plays the top YouTube results for it, and says so. If you can edit the song, "Keep this video"
      saves the one playing in the song. ${icon('chevron-down')} Minimize shrinks the player to a bar at the bottom, and it
      keeps playing while you look at other songs.</p>`],
    ['Up next', `<p>While something plays, each song has "${icon('plus')} Up next". It adds that song's saved videos to the end
      of the list, or the top YouTube result if it has none, so you can line up songs as you find them. Open "Up next" in
      the player to see what's coming: ${icon('close')} takes one out, a drag moves it, and a tap plays it. A grey one is
      skipped, and a tap on it says why. Closing the player clears the list.</p>`],
    ['Other videos', `<p>"Search more" looks on YouTube for more videos of the song playing, with words you can change, and
      puts them next in line (not while a Bible recording plays). "Open in YouTube" opens the video playing on YouTube's own
      site, from where it is now, and pauses it here.</p>`],
    ['Playing a songbook', `<p>The ${icon('play')} beside a songbook's ${icon('star')} plays it from the top, in the songbook's
      order. Each song plays the video picked for it in this songbook, or else its first saved video. A song with neither
      is skipped, and so is a song marked ${icon('close')} rejected or one that was deleted: Up next says so. A songbook
      never plays a search result on its own, so its ${icon('play')} only shows once at least one of its songs has a
      video.</p>
      <p>To pick, Edit the songbook. The small button beside a song's ${icon('trash')} shows how many videos it has
      (${icon('search')} if none). It lists them, and you can search YouTube for more. Listen plays one while you keep
      editing; pick one and Save (the songbook's ${icon('play')} plays the saved picks). A ${icon('pin')} marks a song with a
      picked video. The pick belongs to this songbook only:
      the song itself doesn't change, and a song listed twice can play two different videos.</p>`],
    ['Listening to the Bible', `<p>If your church has a Bible recording turned on, a chapter has "${icon('play')} Listen" at the
      top right, before the translation chip. It plays someone reading that chapter aloud, starting at its first verse. The
      verse being read is lit up and kept on screen, and when the chapter ends the page turns to the next one. It keeps
      going from one day's reading into the next, unless you've lined up songs in Up next: they play when the day's
      reading ends. Scroll yourself and the page stops following; "${icon('play')} Follow
      along" at the bottom picks it up again. Tap a verse to have the reader go to it. Go to another chapter (its
      arrows, a swipe, or the list) and the reader comes along, from its start; a paused reader stays paused. The
      player's ${icon('next')} goes to the next chapter (or, with songs lined up in Up next, on to them), and
      ${icon('prev')} back to the start of this one (tap it again right away for the chapter before). A reading in a
      songbook has Listen too, and stops after its last verse; there ${icon('prev')} starts it over, and looking
      something up in the Bible meanwhile doesn't move it. Listen isn't in presentations.</p>
      <p>The recording reads its own translation, so a word here and there may not match the one on screen. A church admin
      picks which recordings to show under Bible in the Admin panel; they're off until turned on.</p>`],
  ]},
  { id: 'present', title: 'Presenting', items: [
    ['Starting', `<p>Open a songbook and choose Present (in its menu button). The words fill the screen. Press Space for the
      part people sing next, and h or the Menu button for Help & Settings. Esc twice, or ${icon('close')} Leave, goes back.</p>`],
    ['A second screen', `<p>In Help & Settings, "Open a mirror" opens a second window. Drag it to the projector and press F11
      for full screen. Set its look there, so the room never sees a panel.</p>`],
    ['Phones and tablets', `<p>"Share with other devices" shows a code and a QR code, and "Copy link" puts the link on the
      clipboard to paste in a group chat. Phones and tablets that open it follow along, and leaders signed in on their
      own device can be handed the screens.</p>`],
    ['Views', `<p><b>w</b> shows the whole song, <b>g</b> a grid of every song's parts (click a part to show it), and
      <b>t</b> a black background. The thin bar at the bottom is the song, one piece per part; the bright piece is on
      screen.</p>`],
    ['Two languages', `<p>When a song has versions in other languages (linked in its Info), <b>v</b> or "Second language" in
      Help & Settings shows each part in a second language under it, smaller. Parts match by name: Verse 2 with Verse 2.
      People following on a phone can pick their own language there.</p>`],
    ['Sheet music', `<p>When a song has sheet music, <b>m</b> or "Music" in Help & Settings (there when the book has music) shows the music in place of the
      words: one part at a time, with that part's words under the notes. Space and the other keys work the same. A part too
      long for one screen goes over two or more; Space shows the rest before the next part. <b>w</b> shows the whole song's
      music, and a mirror shows what the main screen shows. A mirror can show the music while the main screen shows words:
      then each part fits on one screen there, so Space always moves on. A part the music doesn't have shows as words. Music starts off
      in each presentation, and phones following along see the words.</p>`],
    ['Bible verses', `<p>Press <b>s</b> and type a reference, like John 3:16-18, then Enter to show it. To find a verse by
      its words, start with <b>v:</b>, like <b>v: still waters</b>: the verses that have them are listed, using the same
      rules as song search. Pick one with its number or Enter, and its reference goes in the box. You can make it longer,
      like Psalm 23:1-6, then Enter shows it. The first time on a device the whole Bible loads, which takes a moment.</p>`],
    ['CCLI', `<p>When a presentation ends, a note lists what was on screen long enough to count for your CCLI report. Open it
      to copy the list.</p>`],
  ]},
  { id: 'print', title: 'Printing', items: [
    ['Making a PDF', `<p>Open a songbook or song and choose Export (in its menu button). Pick a Format, change anything you
      like, and press Generate PDF. The Preview shows the pages.</p>`],
    ['Saving a setup', `<p>"+ Save as a new format" keeps these settings under a name, to pick from the Format menu later.
      Copy and Paste share them with someone else.</p>`],
    ['A file for another yCanta', `<p>"JSON file" saves the songs as a file another yCanta can import (Settings, Import).</p>`],
    ['Hindi and Arabic songs', `<p>Songs in Hindi or Arabic print in a font made for those letters. Arabic lines read right to
      left and line up on the right, with each chord over the start of its word.</p>`],
    ['Sheet music', `<p>When songs in the book have sheet music, the export has a Music choice. <b>Show</b> prints each song's
      music where its words were, with the song's own words and chords under the notes, as big as the book's words.
      Parts the music doesn't have print as words. A page never breaks in the middle of a line of music. Hide (the usual)
      prints words only. The first time needs the internet; very narrow columns print words, and say so.</p>`],
  ]},
  { id: 'keys', title: 'Keys & gestures', items: [
    ['Anywhere', `<p><kbd>?</kbd> opens this Help. <kbd>Esc</kbd> closes it.</p>`],
    ['In a list', `<p><kbd>↓</kbd> from the search box goes to the first result; <kbd>↑</kbd> <kbd>↓</kbd> move;
      <kbd>Home</kbd> <kbd>End</kbd> go to the ends; <kbd>Enter</kbd> opens; <kbd>Esc</kbd> goes back to the search box.</p>`],
    ['Presenting', `<p><kbd>Space</kbd> the part people sing next; when the song is finished, start it again · <kbd>→</kbd> <kbd>←</kbd> next or back a part ·
      <kbd>PgDn</kbd> <kbd>PgUp</kbd> next or previous song · <kbd>1</kbd>–<kbd>9</kbd> that verse · <kbd>c</kbd> the
      chorus · <kbd>b</kbd> <kbd>e</kbd> the bridge or the ending · <kbd>s</kbd> search (or a Bible verse) ·
      <kbd>w</kbd> whole song · <kbd>g</kbd> grid · <kbd>v</kbd> a second language · <kbd>C</kbd> chords · <kbd>m</kbd> sheet music · <kbd>t</kbd> black background ·
      <kbd>f</kbd> white text · <kbd>h</kbd> Help & Settings · <kbd>Esc</kbd> twice to leave. Help & Settings lists them all.</p>`],
    ['On a phone', `<p>Swipe sideways on a song or a reading for the next or previous one in the list; in the Bible, for the
      next or previous chapter. Pull a column down to close it. Swipe in from
      the left edge to see the column behind. Swipe a side panel ("Add songs", Categories, Preview) to open or close it, or
      tap its tab. Hold a row or a part still for a moment, then drag it. In a presentation, tap once for the Menu and
      double-tap to search.</p>`],
  ]},
];

function helpOverlay() {
  let dialog = document.getElementById('helpOverlay');
  if (dialog) return dialog;
  const tabs = HELP_SECTIONS.map(s => `<button type="button" class="help-tab" data-section="${s.id}">${escapeHtml(s.title)}</button>`).join('');
  const sections = HELP_SECTIONS.map(s => `<section class="help-section" data-section="${s.id}"><h3>${escapeHtml(s.title)}</h3>`
    + s.items.map(([title, html]) => `<div class="help-item"><h4>${escapeHtml(title)}</h4>${html}</div>`).join('') + '</section>').join('');
  document.body.insertAdjacentHTML('beforeend', `<dialog id="helpOverlay" aria-labelledby="helpOverlayTitle">
      <div class="help-top">
        <h2 id="helpOverlayTitle">Help</h2>
        <input type="search" class="help-find" placeholder="Find in help" aria-label="Find in help">
        <button type="button" class="help-x close-x" aria-label="Close" title="Close (Esc)">${icon('close')}</button>
      </div>
      <nav class="help-tabs" aria-label="Help sections">${tabs}</nav>
      <div class="help-body">${sections}<p class="help-none" hidden>Nothing in Help matches that.</p></div>
    </dialog>`);
  dialog = document.getElementById('helpOverlay');
  dialog.querySelector('.help-x').addEventListener('click', () => closeHelp());
  dialog.addEventListener('click', e => { if (e.target === dialog) closeHelp(); }); // a click outside the card
  dialog.addEventListener('close', () => { if (history.state?.ycHelp) history.back(); }); // Esc closes it too
  dialog.querySelector('.help-tabs').addEventListener('click', e => {
    const tab = e.target.closest('.help-tab');
    if (tab) showHelpSection(tab.dataset.section);
  });
  dialog.querySelector('.help-find').addEventListener('input', e => findInHelp(e.target.value));
  return dialog;
}

// One section at a time; a search shows what matches in every section
function showHelpSection(id) {
  const dialog = helpOverlay();
  const find = dialog.querySelector('.help-find');
  if (find.value) { find.value = ''; findInHelp(''); }
  dialog.querySelectorAll('.help-section').forEach(s => { s.hidden = s.dataset.section !== id; });
  dialog.querySelectorAll('.help-tab').forEach(t => t.setAttribute('aria-current', t.dataset.section === id ? 'true' : 'false'));
  // on a phone the tabs scroll sideways: keep the one picked in view
  requestAnimationFrame(() => dialog.querySelector('.help-tab[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  dialog.querySelector('.help-body').scrollTop = 0;
}
function findInHelp(text) {
  const dialog = helpOverlay();
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const current = dialog.querySelector('.help-tab[aria-current="true"]')?.dataset.section;
  let any = false;
  dialog.querySelectorAll('.help-section').forEach(section => {
    let shown = 0;
    section.querySelectorAll('.help-item').forEach(item => {
      const match = !words.length || words.every(w => item.textContent.toLowerCase().includes(w));
      item.hidden = !match;
      if (match) shown++;
    });
    section.hidden = words.length ? !shown : section.dataset.section !== current;
    if (shown) any = true;
  });
  dialog.querySelector('.help-none').hidden = !words.length || any;
}

function openHelp(section = 'start') {
  const dialog = helpOverlay();
  showHelpSection(HELP_SECTIONS.some(s => s.id === section) ? section : 'start');
  if (!dialog.open) {
    dialog.showModal();
    history.pushState({ ycHelp: true }, ''); // the phone's Back closes it (popstate below), not the page
  }
  dialog.querySelector('.help-body').focus?.();
}
function closeHelp() {
  const dialog = document.getElementById('helpOverlay');
  if (dialog?.open) dialog.close(); // its close handler steps back past the history entry openHelp added
}
window.addEventListener('popstate', () => {
  const dialog = document.getElementById('helpOverlay');
  if (dialog?.open && !history.state?.ycHelp) dialog.close(); // Back: already off the entry, so close doesn't step back again
});
// ? anywhere outside a box you type in (a presentation has its own h and ? for its panel)
document.addEventListener('keydown', e => {
  if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
  if (document.body.classList.contains('present') || document.querySelector('dialog[open]')) return;
  e.preventDefault();
  openHelp('keys');
});
