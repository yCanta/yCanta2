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
    ['Your information', `<p>While "Send Analytics" is on in Settings, yCanta sends the yCanta team how it gets used: your
      sign-in name and church, when and how long you use it, the pages you open, the songs you play, your kind of device
      and screen, your city (from your internet address), and things like edits and exports. It helps us make yCanta
      better. Turn it off and yCanta stops collecting it. The last thing it sends is that you turned it off.</p>
      <p>Your profile keeps the day you last used yCanta, even with analytics off. Only the day, not the time or the
      device. Like the rest of your profile, it stays with your church's songs, on its server and in its backups, and
      isn't sent to analytics. Your church admins see it next to your name in the Admin panel, so they can tell who
      still uses yCanta.</p>`],
    ['Church admins: song use', `<p>Admin's Song use shows which of your church's songs are used, so you can keep a
      smaller set of songs people know well. yCanta counts it by itself as people open songs: nobody has to mark
      anything. Every song gets one group for the year:</p>
      <ul>
        <li><b>Used a lot:</b> presented on 3 or more days this year, by anyone; or in a songbook this year, and opened
          by 3 or more people or used by 2 or more people.</li>
        <li><b>Used:</b> in a songbook this year, or used by someone: open a minute or more, presented, played,
          transposed, exported, starred or edited.</li>
        <li><b>Only looked at:</b> opened this year, but not in a songbook and not used.</li>
        <li><b>Not this year:</b> in an older songbook, opened in an earlier year, or someone's favorite.</li>
        <li><b>Never:</b> never in a songbook, never opened, and nobody's favorite.</li>
      </ul>
      <p>A song counts as opened after 5 seconds on screen, and each person counts once a day for it, so someone
      clicking past songs, or opening the same one all morning, doesn't tip the numbers. Time behind another window, or
      with nobody touching the screen for 2 minutes, doesn't count. A song counts as presented when it's in a
      presentation's CCLI list at the end (on screen long enough, or ticked by hand). Each song shows how many days it
      was presented, how many people opened it, on how many days, and the last day and who. Songs presented most come
      first. Counting starts the day your church gets this version, so the groups fill in
      over the year. "Only songs that need work" shows just the songs tagged Needs Work and the like.</p>`],
    ['Church admins: the daily email', `<p>Each morning, church admins get an email about what changed in their church since
      the last one, usually the past day: songs added, deleted, put back from the Trash or edited (who saved each one, and
      how many times), and people added, removed or moved to another level. Days with no changes send nothing. It's one
      email to all of the church's admins together, so you see who else got it.</p>
      <p>It goes to the recovery email in My Profile, so add one there to get it. To stop it, open Admin in your menu and
      turn off "Daily email of changes". That only changes it for you, and only in this church.</p>`],
  ]},
  { id: 'songs', title: 'Songs', items: [
    ['Typing a song', `<p>Open a song and choose Edit (in its menu button). Put chords on their own line, above the words they
      go with, lined up with spaces:</p>
      <pre>   G          C        G
Amazing grace, how sweet the sound</pre>
      <p>Press Enter twice to start a new part. Backspace at the start of a part joins it to the one above. Each part has a
      type (verse, chorus, bridge…) you can change. Drag a part to move it: with a finger, hold it still for a moment first.</p>
      <p>Type the chords in the key people sing, and put that key in Key. If guitarists play it with a capo, put the fret in
      Capo, not in the Key: yCanta works out the chords they play.</p>`],
    ['Keys and the capo', `<p>A song's Key button opens its keys: pick one and the chords on screen move to it. A song with a
      key and chords also has capo frets there. Pick one to see the chords a guitarist plays with the capo on that fret; the
      Key then says so, like "D · Capo 3 (F)": D chords, capo on 3, and it sounds in F. Piano goes back to
      the chords as sung. The song's own fret has a ring around it, like its own key. None of this changes the song: it's
      for your screen.</p>
      <p>In Settings, pick what you play: Piano or Guitar. With Guitar, a song with a capo opens with the chords you play with
      the capo on, on each of your devices.</p>
      <p>Opened from a songbook you can edit, a key or fret you pick can be kept for that songbook: press "Keep G for this
      songbook" (with the key you picked) in the list of keys. Everyone who opens the song from that songbook gets it, and
      "Set for this songbook" shows beside the key.</p>`],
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
    ['A key for each song', `<p>A songbook can sing a song in another key than the song's own, or use another capo fret. While
      editing, press Key beside a song's ${icon('trash')} and pick them. Everyone who opens the song from this songbook gets
      that key and fret, and so do the songbook's PDF and its presentation. The song itself doesn't change, and a song listed
      twice can have two keys. Save keeps them, like the rest of the edit.</p>`],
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
      screen.</p>
      <p>With chords showing (<b>C</b>), a song with a capo shows them in the key people sing. <b>K</b>, or "Capo chords" in
      Help & Settings, shows the chords a guitarist plays with the capo on instead. A mirror has its own Capo chords switch,
      so the band's screen can show capo chords while the room sees the words.</p>`],
    ['Two languages', `<p>When a song has versions in other languages (linked in its Info), <b>v</b> or "Second language" in
      Help & Settings shows each part in a second language under it, smaller. Parts match by name: Verse 2 with Verse 2.
      People following on a phone can pick their own language there.</p>`],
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
    ['The fewest pages', `<p>The Auto format, or Auto: Fewest pages on any format, makes the text and margins smaller until
      the songs take the fewest pages, but no smaller than its Smallest words (in points) and Smallest margin. Then it keeps them as big
      as it can for that many pages, the side margins first. Turning Auto on sets Columns to Auto, so it picks how many columns too. With one column, it centers the songs on the page: the column is only as wide as the longest line. The line under Download says what
      it picked. A big songbook takes a few seconds.</p>`],
    ['No page turns in a song', `<p>Set Each song starts to "Where it fits with no page turn". A song can go on to the
      next column, or the page facing it, but starts on the next page before you'd have to turn the page in the middle of
      it. Move songs to fill gaps lets later songs fill the space that leaves, from as many places on as you pick. The
      song numbers follow the new order. Bible readings move the same way, and nothing moves out of its section. The songbook
      keeps its own order unless you press "Save this order to the songbook" under Download. Each section's name prints
      as a heading before its first song. A song too long for one page
      still runs on.</p>`],
    ['Key and capo', `<p>A song prints in the key it shows on screen. Pick another in Key to print it in that key. A songbook
      prints each song in the key the songbook picked for it. When chords print and a song has a capo, Capo picks "Sung key"
      (the chords as sung) or "Guitar chords" (the chords played with the capo on, with a Key line like "D · Capo 3 (F)").
      A note under them says when the PDF's key isn't the one on screen or the song's own. A saved Format keeps the Key and
      Capo you picked. Nothing here changes the song.</p>`],
    ['Saving a setup', `<p>"+ Save as a new format" keeps these settings under a name, to pick from the Format menu later.
      Copy and Paste share them with someone else.</p>`],
    ['A file for another yCanta', `<p>"JSON file" saves the songs as a file another yCanta can import (Settings, Import).</p>`],
    ['Hindi and Arabic songs', `<p>Songs in Hindi or Arabic print in a font made for those letters. Arabic lines read right to
      left and line up on the right, with each chord over the start of its word.</p>`],
  ]},
  { id: 'keys', title: 'Keys & gestures', items: [
    ['Anywhere', `<p><kbd>?</kbd> opens this Help. <kbd>Esc</kbd> closes it.</p>`],
    ['In a list', `<p><kbd>↓</kbd> from the search box goes to the first result; <kbd>↑</kbd> <kbd>↓</kbd> move;
      <kbd>Home</kbd> <kbd>End</kbd> go to the ends; <kbd>Enter</kbd> opens; <kbd>Esc</kbd> goes back to the search box.</p>`],
    ['Presenting', `<p><kbd>Space</kbd> the part people sing next; when the song is finished, start it again · <kbd>→</kbd> <kbd>←</kbd> next or back a part ·
      <kbd>PgDn</kbd> <kbd>PgUp</kbd> next or previous song · <kbd>1</kbd>–<kbd>9</kbd> that verse · <kbd>c</kbd> the
      chorus · <kbd>b</kbd> <kbd>e</kbd> the bridge or the ending · <kbd>s</kbd> search (or a Bible verse) ·
      <kbd>w</kbd> whole song · <kbd>g</kbd> grid · <kbd>v</kbd> a second language · <kbd>C</kbd> chords · <kbd>K</kbd> capo chords · <kbd>t</kbd> black background ·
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
