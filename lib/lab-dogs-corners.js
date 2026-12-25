// /lab/dogs/ (Bark & Order): the scent corners on Rustaveli are message boards. A player introduces themselves
// once (a name; the server gives back a token the browser keeps) and can then leave short marks on any corner
// their dog has sniffed, and on every plane tree (the board id is the tree's cell). Every board shows all its marks.
// The marks live in the app's memory and are served from there; each one is also written to Firestore
// (one document per mark, lab_dogs_marks) before it shows, and the memory is filled from Firestore at the first
// request after a restart. Authors live apart (lab_dogs_authors), keyed by a hash of their token, so the name on
// a mark is the one given at introduction. routes/dimazvali.js serves the API and sends every new mark to
// Telegram; it.dimazvali.com/admin/dogs lists and deletes them.
var crypto = require('crypto');
var cleanText = require('./lab-streets').cleanText;

var MARKS = 'lab_dogs_marks';
var AUTHORS = 'lab_dogs_authors';
var TEXT_MAX = 280;
var NAME_MAX = 32;

// <map>-<x>-<z>: a cell of a city map, as cornerId() in scripts/lab-dogs/src/rules.ts
// (r: Rustaveli, 736 × 224; l: Lisi, 448 × 184; s: the Sololaki yard, 24 × 24, its two trees)
var MAPS = { r: [736, 224], l: [448, 184], s: [24, 24] };
function validId(id) {
  var m = /^([rls])-(\d{1,3})-(\d{1,3})$/.exec(String(id || ''));
  return !!m && +m[2] < MAPS[m[1]][0] && +m[3] < MAPS[m[1]][1];
}
// no links, handles or domains: the marks are for gossip, not for ads
var LINK = /(https?:|www\.|t\.me|\b[\w-]+\.(com|ru|ge|net|org|io|me|xyz|top|info|site|online|shop|app|ly)\b|@\w{3,})/i;
function hash(token) { return crypto.createHash('sha256').update(String(token)).digest('hex'); }
function cleanName(s) { return cleanText(String(s || '').replace(/\s+/g, ' '), NAME_MAX); }
function shown(m) { return { id: m.id, name: m.name, text: m.text, at: m.at }; }

// opts: { db (Firestore), now() → ms }
function create(opts) {
  var db = opts.db, now = opts.now || Date.now;
  var corners = new Map(); // corner id → marks, oldest first
  var authors = new Map(); // token hash → name
  var loading = null;

  // fill the memory from Firestore once; if that fails, the next request tries again
  function ready() {
    if (!loading) {
      loading = db.collection(MARKS).get().then(function (snap) {
        corners.clear();
        snap.docs.forEach(function (d) {
          var m = d.data();
          if (!m || !validId(m.corner)) return;
          if (!corners.has(m.corner)) corners.set(m.corner, []);
          corners.get(m.corner).push({ id: d.id, corner: m.corner, name: m.name, author: m.author, text: m.text, at: m.at });
        });
        corners.forEach(function (list) { list.sort(function (a, b) { return a.at - b.at; }); });
      }).catch(function (e) { loading = null; throw e; });
    }
    return loading;
  }

  async function authorName(h) {
    if (authors.has(h)) return authors.get(h);
    var doc = await db.collection(AUTHORS).doc(h).get();
    var name = doc.exists ? doc.data().name : null;
    if (name) authors.set(h, name);
    return name;
  }

  async function hello(body) {
    var name = cleanName((body || {}).name);
    if (Array.from(name).length < 2) return { error: 'name' };
    if (LINK.test(name)) return { error: 'link' };
    var token = crypto.randomBytes(18).toString('base64url');
    var h = hash(token);
    await db.collection(AUTHORS).doc(h).set({ name: name, createdAt: new Date(now()) });
    authors.set(h, name);
    return { ok: true, token: token, name: name };
  }

  async function list(id) {
    if (!validId(id)) return { error: 'corner' };
    await ready();
    return { ok: true, marks: (corners.get(id) || []).map(shown) };
  }

  async function post(body) {
    body = body || {};
    var id = String(body.corner || '');
    if (!validId(id)) return { error: 'corner' };
    if (typeof body.token !== 'string' || body.token.length < 16 || body.token.length > 64) return { error: 'token' };
    var text = cleanText(body.text, TEXT_MAX);
    if (Array.from(text).length < 2) return { error: 'empty' };
    if (LINK.test(text)) return { error: 'link' };
    var author = hash(body.token);
    var name = await authorName(author);
    if (!name) return { error: 'token' };
    await ready();
    var mark = { id: crypto.randomBytes(6).toString('hex'), corner: id, name: name, author: author, text: text, at: now() };
    await db.collection(MARKS).doc(mark.id).set(mark); // the backup first: a mark shows only once it is safe
    if (!corners.has(id)) corners.set(id, []);
    corners.get(id).push(mark);
    return { ok: true, mark: mark, marks: corners.get(id).map(shown) };
  }

  // which boards have marks, and how many: the game puts a sign over those trees
  async function counts() {
    await ready();
    var out = {};
    corners.forEach(function (list, id) { if (list.length) out[id] = list.length; });
    return { ok: true, counts: out };
  }

  // the admin page: every corner's marks, newest first
  async function recent() {
    await ready();
    var out = [];
    corners.forEach(function (list) { out.push.apply(out, list); });
    return out.slice().sort(function (a, b) { return b.at - a.at; });
  }

  async function remove(id, markId) {
    if (!validId(id)) return { error: 'corner' };
    await ready();
    await db.collection(MARKS).doc(String(markId)).delete();
    var list = corners.get(id);
    if (list) corners.set(id, list.filter(function (m) { return m.id !== markId; }));
    return { ok: true };
  }

  return { hello: hello, list: list, counts: counts, post: post, recent: recent, remove: remove, ready: ready };
}

// one store per process: the game's API and the admin page share the same memory
var shared = null;
function store(db) { return shared || (shared = create({ db: db })); }

module.exports = { create: create, store: store, validId: validId, TEXT_MAX: TEXT_MAX, NAME_MAX: NAME_MAX, MARKS: MARKS, AUTHORS: AUTHORS };
