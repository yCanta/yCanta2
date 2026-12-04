// One-click yCanta TEST INSTANCE. This is for trying the app by hand against a throwaway local
// CouchDB. It is NOT a setup script for a real church: it makes public test users, public passwords,
// deletes and recreates a database, and must never be pointed at a live server.
//
//   node tests/test-instance.mjs                 fresh test_church, seeded from Public Domain.json
//   node tests/test-instance.mjs --reuse         keep the last test database (edits survive restarts)
//
// It starts a local static file server for the app, a local accounts helper, and CouchDB when it can
// (a container runtime or a native binary). Everything listens on 127.0.0.1 only.
//
// The database name is fixed so --reuse can find it. The users are the local test users from
// database/lib.mjs: alice (church admin), eddie (editor), vera/vic/leo (members), olly (not on the
// church list), and maker (the accounts helper). Their passwords are local-test-<name>.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadHelper } from '../accounts-backend/local-shim.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ADMIN_PASS_FILE = join(ROOT, 'database', '.admin-pass');
const STATE_FILE = join(ROOT, 'database', '.test-instance.json');
const PUBLIC_DOMAIN = join(ROOT, 'Public Domain.json');
const TEST_LOGIN = join(ROOT, 'test-login.html');

const DEFAULT_DB = 'test_church';
const DEFAULT_APP_PORT = 8765;
const DEFAULT_HELPER_PORT = 8790;
const DEFAULT_COUCH = 'http://127.0.0.1:5984';

const USERS = [
  ['alice', 'church admin', []],
  ['eddie', 'editor', []],
  ['vera', 'member', []],
  ['vic', 'member', []],
  ['leo', 'member (old editor tag no longer counts)', [`${DEFAULT_DB}-editor`]],
  ['olly', 'CouchDB user, not on the church list', []],
  ['maker', 'accounts helper (only when the helper runs)', []],
];

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.xml': 'text/xml',
};

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const ok = status => status >= 200 && status < 300;

// What this run started, so Ctrl-C can put it back. Null means "nothing of ours to stop".
let couchToStop = null;
const pw = name => 'local-test-' + name;
const isLocalHost = host => host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';

function parseArgs(argv) {
  const out = {
    fresh: false, reuse: false, couch: DEFAULT_COUCH, db: null,
    appPort: DEFAULT_APP_PORT, helperPort: DEFAULT_HELPER_PORT,
    helper: true, browser: true, allowRemote: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => {
      if (i + 1 >= argv.length) throw new Error(`${arg} needs a value`);
      return argv[++i];
    };
    if (arg === '--fresh') out.fresh = true;
    else if (arg === '--reuse' || arg === '--last') out.reuse = true;
    else if (arg === '--couch') out.couch = value();
    else if (arg.startsWith('--couch=')) out.couch = arg.slice('--couch='.length);
    else if (arg === '--db') out.db = value();
    else if (arg.startsWith('--db=')) out.db = arg.slice('--db='.length);
    else if (arg === '--app-port') out.appPort = Number(value());
    else if (arg.startsWith('--app-port=')) out.appPort = Number(arg.slice('--app-port='.length));
    else if (arg === '--helper-port') out.helperPort = Number(value());
    else if (arg.startsWith('--helper-port=')) out.helperPort = Number(arg.slice('--helper-port='.length));
    else if (arg === '--no-helper') out.helper = false;
    else if (arg === '--no-browser') out.browser = false;
    else if (arg === '--allow-remote') out.allowRemote = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else throw new Error(`Unknown option: ${arg}`);
  }
  if (out.fresh && out.reuse) throw new Error('Use either --fresh or --reuse, not both.');
  if (!out.fresh && !out.reuse) out.fresh = true; // fresh is the default
  if (!Number.isInteger(out.appPort) || out.appPort < 1 || out.appPort > 65535) throw new Error('--app-port must be a port number.');
  if (!Number.isInteger(out.helperPort) || out.helperPort < 1 || out.helperPort > 65535) throw new Error('--helper-port must be a port number.');
  return out;
}

function usage() {
  console.log(`yCanta test instance (development only)

  node tests/test-instance.mjs [options]

  --fresh            delete and recreate the test database (default)
  --reuse, --last    keep the last test database, so edits survive a restart
  --db <name>        database name (default ${DEFAULT_DB})
  --couch <url>      CouchDB address (default ${DEFAULT_COUCH})
  --app-port <n>     app file server port (default ${DEFAULT_APP_PORT})
  --helper-port <n>  accounts helper port (default ${DEFAULT_HELPER_PORT})
  --no-helper        don't start the accounts helper
  --no-browser       print the URL instead of opening it
  --allow-remote     allow a CouchDB that is not on localhost (strongly discouraged)

It refuses to touch a CouchDB that is not on localhost unless --allow-remote is given.
Never use this script with real data or expose it to a network.`);
}

function readState() {
  try { return JSON.parse(readFileSync(STATE_FILE, 'utf8')); } catch { return null; }
}
function writeState(state) {
  mkdirSync(dirname(STATE_FILE), { recursive: true });
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2) + '\n');
}

function readAdminPass() {
  if (process.env.COUCH_ADMIN_PASS) return process.env.COUCH_ADMIN_PASS.trim();
  try { return readFileSync(ADMIN_PASS_FILE, 'utf8').trim(); } catch { return null; }
}
function makeAdminPass() {
  return randomBytes(18).toString('hex');
}

function hasCommand(name) {
  const res = spawnSync(process.platform === 'win32' ? 'where' : 'which', [name], { stdio: 'ignore' });
  return res.status === 0;
}

function containerExists(runtime, name) {
  const args = runtime === 'podman' ? ['container', 'exists', name] : ['inspect', name];
  return spawnSync(runtime, args, { stdio: 'ignore' }).status === 0;
}

function startContainer(port, adminName, adminPass) {
  const runtime = ['podman', 'docker'].find(hasCommand);
  if (!runtime) return false;
  const name = `ycanta-test-couch-${port}`;
  const volume = `ycanta-test-couch-data-${port}`;
  const existed = containerExists(runtime, name);
  console.log(`  starting CouchDB with ${runtime} (${name}) ...`);
  if (existed) {
    const started = spawnSync(runtime, ['start', name], { encoding: 'utf8' });
    if (started.status !== 0) {
      console.error(`  could not start the existing ${name}: ${started.stderr || started.stdout}`);
      return false;
    }
  } else {
    const made = spawnSync(runtime, [
      'run', '-d', '--name', name, '--restart', 'unless-stopped',
      '-p', `127.0.0.1:${port}:5984`,
      '-e', `COUCHDB_USER=${adminName}`,
      '-e', `COUCHDB_PASSWORD=${adminPass}`,
      '-v', `${volume}:/opt/couchdb/data`,
      'couchdb:3.3.3',
    ], { encoding: 'utf8' });
    if (made.status !== 0) {
      console.error(`  could not start CouchDB: ${made.stderr || made.stdout}`);
      return false;
    }
  }
  return { runtime, name, created: !existed };
}

function nativeCouch() {
  const candidates = process.platform === 'win32' ? [
    'C:\\Program Files\\Apache Software Foundation\\CouchDB\\bin\\couchdb.exe',
    'C:\\CouchDB\\bin\\couchdb.exe',
  ] : process.platform === 'darwin' ? [
    '/Applications/Apache CouchDB.app/Contents/Resources/couchdb/bin/couchdb',
    '/usr/local/bin/couchdb',
    '/opt/homebrew/bin/couchdb',
  ] : [
    '/opt/couchdb/bin/couchdb',
    '/usr/bin/couchdb',
    '/usr/local/bin/couchdb',
  ];
  return candidates.find(existsSync) || null;
}

function startNativeCouch() {
  const bin = nativeCouch();
  if (!bin) return false;
  console.log(`  starting native CouchDB (${bin}) ...`);
  const child = spawn(bin, [], { detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
  return { child };
}

async function couchUp(couchUrl) {
  try {
    const res = await fetch(couchUrl + '/');
    return res.ok;
  } catch { return false; }
}

async function waitForCouch(couchUrl, ms = 60000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await couchUp(couchUrl)) return true;
    await sleep(500);
  }
  return false;
}

async function ensureCouchdb(couchUrl, adminName, adminPass) {
  const url = new URL(couchUrl);
  const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80));
  if (await couchUp(couchUrl)) {
    // If this is the container this script made on an earlier run, it is still ours to stop.
    const runtime = ['podman', 'docker'].find(hasCommand);
    const name = `ycanta-test-couch-${port}`;
    return runtime && containerExists(runtime, name)
      ? { how: 'container', runtime, name, created: false, started: true }
      : { how: 'already running' };
  }
  const container = startContainer(port, adminName, adminPass);
  const native = !container && startNativeCouch();
  const started = container
    ? { how: 'container', runtime: container.runtime, name: container.name, created: container.created, started: true }
    : native ? { how: 'native', child: native.child, started: true } : null;
  if (started) {
    if (await waitForCouch(couchUrl)) return started;
    console.error('  CouchDB did not answer after starting it.');
    stopCouch(started);
  } else {
    console.error('  No CouchDB is running, and no container runtime or CouchDB binary was found.');
    console.error('  Start CouchDB 3.3.3 on ' + couchUrl + ' yourself, then run this again.');
    console.error('  Example with Podman/Docker:');
    console.error(`    podman run -d --name ycanta-test-couch-${port} -p 127.0.0.1:${port}:5984 \\`);
    console.error(`      -e COUCHDB_USER=${adminName} -e COUCHDB_PASSWORD=<password> couchdb:3.3.3`);
  }
  return false;
}

// Put back what this run started: stop the container (and remove it if we made it), or stop the
// native process. The data is left alone, so --reuse still finds the last test database.
function stopCouch(couch) {
  if (!couch || !couch.started || couch.stopped) return;
  couch.stopped = true;
  if (couch.how === 'container') {
    console.log(`  stopping CouchDB container ${couch.name} ...`);
    const stopped = spawnSync(couch.runtime, ['stop', couch.name], { encoding: 'utf8' });
    if (stopped.status !== 0) {
      console.error(`  could not stop ${couch.name}: ${stopped.stderr || stopped.stdout}`);
      return;
    }
    if (!couch.created) {
      console.log(`  stopped ${couch.name} (its data stays for --reuse)`);
      return;
    }
    const removed = spawnSync(couch.runtime, ['rm', couch.name], { encoding: 'utf8' });
    if (removed.status === 0) console.log(`  removed the test container ${couch.name} (its data stays for --reuse)`);
    else console.error(`  could not remove ${couch.name}: ${removed.stderr || removed.stdout}`);
  } else if (couch.how === 'native' && couch.child) {
    try {
      couch.child.kill('SIGTERM');
      console.log('  stopped the CouchDB this script started (its data stays for --reuse)');
    } catch (err) {
      console.error(`  could not stop CouchDB: ${err.message}`);
    }
  }
}

function couchClient(couchUrl, adminName, adminPass) {
  return async function req(method, path, { body, auth = true } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (auth) headers.Authorization = 'Basic ' + Buffer.from(`${adminName}:${adminPass}`).toString('base64');
    const res = await fetch(couchUrl + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let json = null;
    try { json = await res.json(); } catch { json = null; }
    return { status: res.status, json };
  };
}

async function verifyAdmin(req) {
  const r = await req('GET', '/_all_dbs');
  if (r.status !== 200) {
    throw new Error(`CouchDB refused the admin sign-in (${r.status}). Check COUCH_ADMIN_PASS or database/.admin-pass.`);
  }
}

async function setConfig(req, section, key, value) {
  const r = await req('PUT', `/_node/_local/_config/${section}/${key}`, { body: value });
  if (r.status >= 300) throw new Error(`Couldn't set CouchDB config ${section}/${key} (${r.status}).`);
}

async function setUpCors(req, appPort) {
  await setConfig(req, 'chttpd', 'enable_cors', 'true');
  await setConfig(req, 'cors', 'origins', `http://localhost:${appPort}, http://127.0.0.1:${appPort}`);
  await setConfig(req, 'cors', 'credentials', 'true');
  await setConfig(req, 'cors', 'methods', 'GET, PUT, POST, HEAD, DELETE');
  await setConfig(req, 'cors', 'headers', 'accept, authorization, content-type, origin, referer');
  // Lets _users/_security name the accounts-only helper (maker) without making it a server admin.
  await setConfig(req, 'couchdb', 'users_db_security_editable', 'true');
}

async function freshDb(req, db) {
  await req('DELETE', `/${encodeURIComponent(db)}`);
  const made = await req('PUT', `/${encodeURIComponent(db)}`);
  if (!ok(made.status)) {
    throw new Error(`Couldn't create ${db}: ${JSON.stringify(made.json)}`);
  }
}

async function putIfMissing(req, db, doc) {
  const path = `/${encodeURIComponent(db)}/${encodeURIComponent(doc._id)}`;
  const old = await req('GET', path);
  if (old.status === 200) return false;
  const made = await req('PUT', path, { body: doc });
  if (!ok(made.status)) {
    throw new Error(`Couldn't save ${doc._id}: ${JSON.stringify(made.json)}`);
  }
  return true;
}

async function putDesign(req, db, name, body) {
  const path = `/${encodeURIComponent(db)}/_design/${encodeURIComponent(name)}`;
  const old = await req('GET', path);
  if (old.status === 200) body._rev = old.json._rev;
  const made = await req('PUT', path, { body });
  if (!ok(made.status)) {
    throw new Error(`Couldn't save the ${name} design doc: ${JSON.stringify(made.json)}`);
  }
}

async function makeUser(req, name, roles = []) {
  const id = 'org.couchdb.user:' + name;
  const path = '/_users/' + encodeURIComponent(id);
  const old = await req('GET', path);
  const doc = { _id: id, name, type: 'user', roles, password: pw(name) };
  if (old.status === 200) doc._rev = old.json._rev;
  const made = await req('PUT', path, { body: doc });
  if (!ok(made.status)) {
    throw new Error(`Couldn't create the test user ${name}: ${JSON.stringify(made.json)}`);
  }
}

async function ensureUsersDb(req) {
  // A brand-new CouchDB has no _users database until something makes it.
  const made = await req('PUT', '/_users');
  if (!ok(made.status) && made.status !== 412) {
    throw new Error(`Couldn't make the _users database: ${JSON.stringify(made.json)}`);
  }
}

async function seedUsers(req, db, withHelper) {
  await ensureUsersDb(req);
  for (const [name, , roles] of USERS) {
    if (name === 'maker' && !withHelper) continue;
    await makeUser(req, name, roles);
  }
  const members = ['eddie', 'vera', 'vic', 'leo'];
  if (withHelper) members.push('maker');
  const sec = {
    admins: { names: ['alice'], roles: [] },
    members: { names: members, roles: ['_admin'] },
    editors: { names: ['eddie'], roles: [] },
  };
  const saved = await req('PUT', `/${encodeURIComponent(db)}/_security`, { body: sec });
  if (!ok(saved.status)) {
    throw new Error(`Couldn't set the church security lists: ${JSON.stringify(saved.json)}`);
  }
}

async function setUsersSecurity(req) {
  const r = await req('PUT', '/_users/_security', {
    body: { admins: { names: ['maker'], roles: [] }, members: { names: [], roles: ['_admin'] } },
  });
  if (!ok(r.status)) {
    throw new Error(`Couldn't set _users security: ${JSON.stringify(r.json)}`);
  }
}

async function uploadPublicDomain(req, db) {
  if (!existsSync(PUBLIC_DOMAIN)) throw new Error(`Couldn't find ${PUBLIC_DOMAIN}`);
  const bundle = JSON.parse(readFileSync(PUBLIC_DOMAIN, 'utf8'));
  const songs = Object.values(bundle.songs || {}).map(entry => {
    const doc = { ...entry.value.doc };
    delete doc._rev;
    delete doc._deleted;
    return doc;
  });
  const book = { ...bundle };
  delete book._rev;
  delete book.songs;
  const docs = [...songs, book];
  console.log(`  uploading ${songs.length} songs and the Public Domain songbook ...`);
  for (let i = 0; i < docs.length; i += 50) {
    const batch = docs.slice(i, i + 50);
    const res = await req('POST', `/${encodeURIComponent(db)}/_bulk_docs`, { body: { docs: batch } });
    if (!ok(res.status)) {
      throw new Error(`Couldn't upload songs (${res.status}): ${JSON.stringify(res.json).slice(0, 500)}`);
    }
    const bad = (res.json || []).filter(row => row.error);
    if (bad.length) {
      throw new Error(`CouchDB refused ${bad.length} songs: ${JSON.stringify(bad.slice(0, 3))}`);
    }
  }
}

async function setUpLive(req) {
  const DB = 'ycanta_live';
  const made = await req('PUT', `/${DB}`);
  if (!ok(made.status) && made.status !== 412) {
    throw new Error(`Couldn't make ${DB}: ${JSON.stringify(made.json)}`);
  }
  await req('PUT', `/${DB}/_security`, {
    body: { admins: { names: [], roles: [] }, members: { names: [], roles: [] } },
  });
  await putDesign(req, DB, 'live', {
    validate_doc_update: readFileSync(join(ROOT, 'database', 'live-validate.js'), 'utf8'),
  });
  await req('PUT', `/${DB}/_revs_limit`, { body: 10 });
}

async function seedFresh(req, db, withHelper) {
  console.log(`Seeding a fresh ${db} from Public Domain.json ...`);
  await freshDb(req, db);
  await putDesign(req, db, 'auth', {
    validate_doc_update: readFileSync(join(ROOT, 'database', 'validate.js'), 'utf8'),
  });
  await seedUsers(req, db, withHelper);
  await putIfMissing(req, db, {
    _id: 'categories',
    categories: ['Joy', 'Hope', 'Praise'],
  });
  await uploadPublicDomain(req, db);
  await setUpLive(req);
  if (withHelper) await setUsersSecurity(req);
  console.log(`  seeded ${db}`);
}

async function reuseDb(req, db, withHelper) {
  const info = await req('GET', `/${encodeURIComponent(db)}`);
  if (info.status !== 200) {
    throw new Error(`The last test database ${db} does not exist. Run without --reuse to make it.`);
  }
  console.log(`Keeping the existing ${db} (${info.json.doc_count} docs) ...`);
  await putDesign(req, db, 'auth', {
    validate_doc_update: readFileSync(join(ROOT, 'database', 'validate.js'), 'utf8'),
  });
  await seedUsers(req, db, withHelper);
  await putIfMissing(req, db, {
    _id: 'categories',
    categories: ['Joy', 'Hope', 'Praise'],
  });
  await setUpLive(req);
  if (withHelper) await setUsersSecurity(req);
}

// The app only needs the files at the top of the repo (plus its vendored libraries). Everything else
// is development material, and some of it is secret (database/.admin-pass), so don't serve it.
const NOT_SERVED = ['database', 'backups', 'tests', 'wiki', 'accounts-backend', 'analytics-backend', 'bible', 'node_modules'];
function isServed(rel) {
  const parts = rel.split(/[\\/]+/).filter(Boolean);
  if (parts.some(part => part.startsWith('.'))) return false;
  return !NOT_SERVED.includes(parts[0]);
}

function startFileServer(port) {
  const server = createServer((req, res) => {
    let path = normalize(decodeURIComponent(new URL(req.url, 'http://localhost').pathname)).replace(/^([\\/])+/, '');
    if (!path) path = 'index.html';
    const file = join(ROOT, path);
    const inside = file === ROOT || file.startsWith(ROOT + sep);
    if (!inside || !isServed(path) || !existsSync(file) || statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(readFileSync(file));
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

function startHelper(port, couchUrl, appPort, db) {
  const sentMail = [];
  const helper = loadHelper({
    COUCH_URL: couchUrl + '/',
    MAKER_NAME: 'maker',
    MAKER_PASS: pw('maker'),
    CHURCHES: db,
    APP_URL: `http://localhost:${appPort}/`,
  }, { sentMail });
  const server = createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    if (req.method === 'GET' && req.url === '/mail') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(sentMail));
      return;
    }
    let body = '';
    req.on('data', chunk => (body += chunk));
    req.on('end', () => {
      let out;
      try {
        out = helper.sandbox.doPost({ postData: { contents: body } }).text;
      } catch (err) {
        out = JSON.stringify({ ok: false, error: String(err) });
      }
      res.setHeader('Content-Type', 'application/json');
      res.end(out);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

function writeTestLogin(db, couchUrl, appPort) {
  const name = `${db}(remote)`;
  const couchDbUrl = couchUrl.replace(/\/$/, '') + '/' + encodeURIComponent(db);
  const html = `<!doctype html>
<meta charset="utf-8">
<title>Opening the yCanta test instance</title>
<body>
<p>Opening the yCanta test instance…</p>
<script>
(async () => {
  // Keep any databases this browser already knows; just add (or refresh) the test church.
  let databases = {};
  try { databases = JSON.parse(localStorage.getItem('databases')) || {}; } catch (err) { databases = {}; }
  databases[${JSON.stringify(name)}] = { name: ${JSON.stringify(name)}, type: 'remote', url: ${JSON.stringify(couchDbUrl)} };
  localStorage.setItem('databases', JSON.stringify(databases));
  localStorage.setItem('defaultdbName', ${JSON.stringify(name)});
  localStorage.removeItem('loggedin');
  // Start from the files on disk, not a service worker's old copy of them.
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map(registration => registration.unregister()));
    }
    if (window.caches) {
      const keys = await caches.keys();
      await Promise.all(keys.map(key => caches.delete(key)));
    }
  } catch (err) { /* older browsers: just go on */ }
  location.replace('/#login');
})();
</script>
</body>
`;
  writeFileSync(TEST_LOGIN, html);
}

function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    console.log(`Open this URL in your browser: ${url}`);
  }
}

function printBanner(db, couchUrl, appPort, helperPort, withHelper, adminName, couch) {
  const line = '='.repeat(72);
  console.log('\n' + line);
  console.log('  yCanta TEST INSTANCE — DEVELOPMENT ONLY, NOT FOR PRODUCTION');
  console.log('  Public test passwords. Never expose this to a network.');
  console.log(line);
  console.log(`  App:      http://localhost:${appPort}/test-login.html`);
  console.log(`  CouchDB:  ${couchUrl}`);
  console.log(`  Church:   ${db}(remote)`);
  console.log(`  Login:    alice / ${pw('alice')}   (church admin)`);
  console.log(`            eddie / ${pw('eddie')}   (editor)`);
  console.log(`            vera  / ${pw('vera')}    (member)`);
  console.log(`            vic   / ${pw('vic')}     (member)`);
  console.log(`            leo   / ${pw('leo')}     (member)`);
  console.log(`            olly  / ${pw('olly')}    (not on the church list)`);
  if (withHelper) {
    console.log(`  Helper:   http://localhost:${helperPort}  (maker / ${pw('maker')})`);
    console.log(`  Mail:     http://localhost:${helperPort}/mail`);
  }
  const stops = ['the app'];
  if (withHelper) stops.push('the helper');
  if (couch.started) stops.push('CouchDB');
  const stopList = stops.length > 1 ? `${stops.slice(0, -1).join(', ')} and ${stops[stops.length - 1]}` : stops[0];
  console.log(`  Stop:     press Ctrl-C to stop ${stopList}.`);
  if (couch.started) {
    console.log(couch.how === 'container'
      ? '            CouchDB data stays in its volume, so --reuse works next time.'
      : '            CouchDB data stays on disk, so --reuse works next time.');
  } else {
    console.log('            CouchDB was already running, so it is left alone.');
  }
  console.log(`  Server admin: ${adminName} / <database/.admin-pass or COUCH_ADMIN_PASS>`);
  console.log(line + '\n');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { usage(); return; }

  const couchUrl = args.couch.replace(/\/+$/, '');
  const url = new URL(couchUrl);
  if (!isLocalHost(url.hostname) && !args.allowRemote) {
    throw new Error(`Refusing to use ${couchUrl}: it is not localhost. This script deletes and recreates databases. ` +
      'Use --allow-remote only if you are certain it is a throwaway test server.');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('--couch must be an http:// or https:// URL.');

  const state = readState();
  if (args.reuse) {
    if (!args.db && state?.dbName) args.db = state.dbName;
    if (!args.db) throw new Error('No last test database to reuse. Run without --reuse first, or pass --db.');
  }
  const db = args.db || state?.dbName || DEFAULT_DB;
  // --fresh deletes a database. Keeping "test" in the name makes it much harder to wipe a real church
  // by mistake, even on a local CouchDB that happens to hold one.
  if (!/test/i.test(db)) {
    throw new Error(`Refusing to use the database "${db}": test database names must contain "test".`);
  }

  const adminName = process.env.COUCH_ADMIN_NAME || 'admin';
  let adminPass = readAdminPass();

  console.log('yCanta test instance (development only)');
  if (!(await couchUp(couchUrl))) {
    if (!adminPass) {
      adminPass = makeAdminPass();
      writeFileSync(ADMIN_PASS_FILE, adminPass + '\n');
      console.log('  wrote a new admin password to database/.admin-pass');
    }
  }
  if (!adminPass) {
    throw new Error('No CouchDB admin password. Set COUCH_ADMIN_PASS or create database/.admin-pass.');
  }
  const couch = await ensureCouchdb(couchUrl, adminName, adminPass);
  if (!couch) throw new Error('CouchDB is not available.');
  couchToStop = couch;

  // From here on Ctrl-C also puts CouchDB back the way it was (only if this run started it).
  let appServer = null;
  let helperServer = null;
  const stop = () => {
    if (appServer) appServer.close();
    if (helperServer) helperServer.close();
    stopCouch(couchToStop);
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  const req = couchClient(couchUrl, adminName, adminPass);
  await verifyAdmin(req);
  await setUpCors(req, args.appPort);

  if (args.fresh) await seedFresh(req, db, args.helper);
  else await reuseDb(req, db, args.helper);

  writeTestLogin(db, couchUrl, args.appPort);

  try {
    appServer = await startFileServer(args.appPort);
  } catch (err) {
    if (err.code !== 'EADDRINUSE') throw err;
    const up = await fetch(`http://127.0.0.1:${args.appPort}/index.html`).then(r => r.ok).catch(() => false);
    if (!up) throw new Error(`Port ${args.appPort} is in use by something else. Stop it or use --app-port.`);
    console.log(`  reusing the app server already on port ${args.appPort}`);
  }

  if (args.helper) {
    try {
      helperServer = await startHelper(args.helperPort, couchUrl, args.appPort, db);
    } catch (err) {
      if (err.code !== 'EADDRINUSE') throw err;
      console.log(`  port ${args.helperPort} is already in use; leaving the accounts helper alone`);
      args.helper = false;
    }
  }

  writeState({
    couchUrl,
    dbName: db,
    appPort: args.appPort,
    helperPort: args.helper ? args.helperPort : null,
    helper: args.helper,
    createdAt: state?.dbName === db ? state.createdAt : new Date().toISOString(),
    lastUsedAt: new Date().toISOString(),
    note: 'Development/test only. Never point this at a production server.',
  });

  printBanner(db, couchUrl, args.appPort, args.helperPort, args.helper, adminName, couch);
  const loginUrl = `http://localhost:${args.appPort}/test-login.html`;
  if (args.browser) openBrowser(loginUrl);
  else console.log(`Open ${loginUrl} in your browser.`);
}

main().catch(err => {
  console.error('\nTEST INSTANCE FAILED');
  console.error(err.message || err);
  stopCouch(couchToStop);
  process.exit(1);
});
