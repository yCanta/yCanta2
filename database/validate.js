function (newDoc, oldDoc, userCtx, secObj) {
  // yCanta: who may save what in one church's database. CouchDB runs this on every save, including sync.
  // The same function goes into every church database, as _design/auth. canEdit() in lib.js mirrors it.
  var name = userCtx.name;
  var roles = userCtx.roles || [];
  var id = newDoc._id;
  var me = 'u-' + name;

  function has(list, value) { return !!list && list.indexOf(value) !== -1; }
  function inGroup(group) { // a {names, roles} list from the church's security settings
    if (!group) return false;
    if (has(group.names, name)) return true;
    for (var i = 0; i < (group.roles || []).length; i++) {
      if (has(roles, group.roles[i])) return true;
    }
    return false;
  }
  function endsWith(text, end) { return text.length >= end.length && text.slice(-end.length) === end; }
  function no(message) { throw({ forbidden: message }); }

  // "All Songs" and "Favorite Songs" are built into the app, never saved
  if (id === 'sb-allSongs' || id === 'sb-favoriteSongs') no('That songbook is built in and can\'t be saved.');

  // A song's sheet music (#175): { mxl, name, added, addedBy }. mxl is the compressed MusicXML file (.mxl, which
  // is a zip, so its base64 text starts "UEs") and name is its file name. Checked for everyone, church admins
  // too, and on deleted songs as well (they still come down to every device): a huge file would slow every phone
  // that syncs this church. The limit matches Music.MAX_MXL in music.js (280000 characters, about 200 KB).
  if (/^s-/.test(id) && newDoc.music !== undefined) {
    var music = newDoc.music;
    if (!music || typeof music !== 'object' || Array.isArray(music)) no("A song's music has to be a music file with its name.");
    if (typeof music.mxl !== 'string' || music.mxl.length > 280000 || music.mxl.length % 4 !== 0 ||
        !/^UEs[A-Za-z0-9+\/]+={0,2}$/.test(music.mxl)) no("A song's music has to be a compressed MusicXML file (.mxl) of 200 KB or less.");
    if (typeof music.name !== 'string' || !music.name || music.name.length > 200 || /[<>]/.test(music.name)) no("A song's music file needs a name of 200 letters or less, without < or >.");
    if (music.added !== undefined && typeof music.added !== 'number') no("When a song's music was added has to be a time.");
    if (music.addedBy !== undefined && typeof music.addedBy !== 'string') no("Who added a song's music has to be a name.");
    // Nothing else rides along inside it, so the size limit above can't be stepped around
    for (var key in music) {
      if (key !== 'mxl' && key !== 'name' && key !== 'added' && key !== 'addedBy') no("A song's music can only have its file, name, and when and by whom it was added.");
    }
  }

  // A kept old version of a song (#138) never carries the music file itself, only what it was (its name, when and
  // by whom it was added, a fingerprint): see keepHistory in db.js. Checked for everyone, like the music above.
  if (id.indexOf('h-') === 0 && newDoc.version && newDoc.version.music && newDoc.version.music.mxl !== undefined) {
    no("An old version keeps what its music file was, not the file itself.");
  }

  // Church admins: server admins, and the church's admins list
  if (has(roles, '_admin') || inGroup(secObj.admins)) return;
  if (!name) no('Please log in to save.');

  // Kept old versions of songs and songbooks (#138): "h-<doc id>|<revision number, 6 digits>-<revision hash>".
  // Anyone can add a copy of a version they replaced; only church admins change or remove one.
  if (id.indexOf('h-') === 0) {
    if (oldDoc || newDoc._deleted) no('Only church admins can change or remove an old version.');
    var rev = /^(\d+)-([0-9a-f]+)$/.exec(newDoc.rev || '');
    if (!rev || typeof newDoc.of !== 'string') no('An old version has to say which doc and revision it is.');
    if (!/^(s|sb)-/.test(newDoc.of)) no('Only songs and songbooks keep old versions.');
    var num = rev[1];
    while (num.length < 6) num = '0' + num;
    if (id !== 'h-' + newDoc.of + '|' + num + '-' + rev[2]) no("An old version's name has to match the doc and revision it is.");
    if (newDoc.replacedBy !== me) no('An old version you add has to list you as the one who replaced it.');
    return;
  }

  // Editors: the church's editors list
  var isEditor = inGroup(secObj.editors);

  // Version groups (#90): "v-<id>", one record for each set of songs that are the same song in another
  // language or length. `songs` lists each song with who added it: { "<song id>": "u-<name>" }.
  // Being in a group counts as part of each song, so the song rule holds: editors link and unlink any song,
  // everyone else only songs they added. (The rule can't read the songs, so it trusts the "who added" the
  // app writes; see README.md.)
  if (id.indexOf('v-') === 0) {
    var after = newDoc._deleted ? {} : newDoc.songs;
    if (!after || typeof after !== 'object' || Array.isArray(after)) no('A version group has to list its songs.');
    var song;
    for (song in after) {
      if (!/^s-/.test(song) || typeof after[song] !== 'string') no('A version group lists songs, each with who added it.');
    }
    if (isEditor) return;
    var was = (oldDoc && !oldDoc._deleted && oldDoc.songs) || {};
    var mine = function (list, key) { return !list.hasOwnProperty(key) || list[key] === me; };
    var changed = function (key) { return after.hasOwnProperty(key) !== was.hasOwnProperty(key) || after[key] !== was[key]; };
    for (song in after) if (changed(song) && !(mine(after, song) && mine(was, song))) no('Only editors can link or unlink a song someone else added.');
    for (song in was) if (changed(song) && !(mine(after, song) && mine(was, song))) no('Only editors can link or unlink a song someone else added.');
    return;
  }

  // Songs and songbooks: editors change any; everyone else only the ones they added
  if (/^(s|sb)-/.test(id)) {
    if (isEditor) return;
    var addedBy = oldDoc ? oldDoc.addedBy : newDoc.addedBy;
    if (addedBy !== me) no('Only editors can change a song or songbook someone else added.');
    if (!newDoc._deleted && newDoc.addedBy !== me) no('A song or songbook you add has to list you as the one who added it.');
    return;
  }

  // Comments: everyone adds their own, and changes or removes only their own (church admins, above, any).
  // A removed comment stays as a cleared stub, so the replies after it still make sense.
  if (id.indexOf('c_') === 0) {
    var cleared = function (c) { return !c.removed || !c.comment; }; // removed means its words are gone too
    // One comment on its own: "c_<book>_<song>|<when>"
    if (id.indexOf('|') !== -1) {
      if ((oldDoc ? oldDoc.user : newDoc.user) !== me) no('Only the person who wrote a comment, or a church admin, can change or remove it.');
      if (newDoc._deleted) no('A comment is removed by clearing it, not deleting it.');
      if (newDoc.user !== me || typeof newDoc.comment !== 'string') no('A comment has to be your own words.');
      if (oldDoc && newDoc.date !== oldDoc.date) no('A comment keeps the time it was written.');
      if (!oldDoc && newDoc.removed) no('A new comment can\'t start out removed.');
      if (!cleared(newDoc)) no('A removed comment has to be cleared.');
      return;
    }
    // An older thread of comments in one record, "c_<book>_<song>" (the app no longer starts these)
    if (newDoc._deleted) no('Only church admins can remove a whole thread of comments.');
    if (!Array.isArray(newDoc.comments)) no('Comments have to be a list.');
    var before = (oldDoc && !oldDoc._deleted && oldDoc.comments) || [];
    var after = newDoc.comments || [];
    if (after.length < before.length) no('A comment is removed by clearing it, not taking it out.');
    for (var i = 0; i < after.length; i++) {
      if (!after[i]) no('A comment can\'t be empty.');
      if (i < before.length) {
        if (JSON.stringify(after[i]) === JSON.stringify(before[i])) continue;
        if (before[i].user !== me) no('Only the person who wrote a comment, or a church admin, can change or remove it.');
        if (after[i].user !== me || after[i].date !== before[i].date || !cleared(after[i])) no('A comment keeps its writer and time, and a removed one is cleared.');
      } else if (after[i].user !== me || after[i].removed) {
        no('A new comment has to be your own.');
      }
    }
    return;
  }

  // Saved export settings: "cfg-<item><user>" or "cfg-<item><user>:<name>"; only their owner.
  // The app strips ":" from <name>, so the owner is whatever comes before the last ":" (unless that ":"
  // is inside the user name itself).
  if (id.indexOf('cfg-') === 0) {
    var cut = id.lastIndexOf(':');
    var unnamed = endsWith(id, me) && (cut === -1 || cut >= id.length - me.length);
    var named = cut !== -1 && endsWith(id.slice(0, cut), me);
    if (unnamed || named) return;
    no('Export settings can only be saved by the person they belong to.');
  }

  // Profiles and favorites: only your own
  if (id.indexOf('u-') === 0) {
    if (id === me) return;
    no('You can only change your own profile.');
  }

  // The category list: editors
  if (id === 'categories') {
    if (isEditor) return;
    no('Only editors can change the category list.');
  }

  no('Only church admins can save this.');
}
