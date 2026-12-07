// /lab/toponyms/admin/ — admins' corrections to "Что в имени", kept in Firestore on top of the pipeline's
// data.json (no rebuild or deploy needed):
//   • a translation of a place name: set, changed or removed (keyed by the Georgian name — the same name
//     under several words shares it);
//   • a false friend: a place taken out of one word's list (keyed by word + place).
// Also the queue of visitors' notes (lab_toponyms_suggestions, written by lib/lab-toponyms.js).
var crypto = require('crypto');
var cleanText = require('./lab-streets').cleanText;

var EDITS = 'lab_toponyms_edits';
var SUGGESTIONS = 'lab_toponyms_suggestions';
var GLOSS_MAX = 120;

function emptyEdits() { return { glosses: {}, excludes: {} }; }
function exKey(word, place) { return word + '|' + place; }
function docId(prefix, key) { return prefix + '~' + crypto.createHash('sha1').update(String(key)).digest('hex').slice(0, 24); }

// the data as served: base data with the edits on top (the base is not modified)
function applyEdits(base, edits) {
  var places = base.places.map(function (p) {
    if (!Object.prototype.hasOwnProperty.call(edits.glosses, p[0])) return p;
    var g = edits.glosses[p[0]];
    return p.slice(0, 6).concat([g ? g.slice() : 0]);
  });
  var deck = base.deck.map(function (w) {
    var hits = w.hits.filter(function (i) { return !edits.excludes[exKey(w.ka, base.places[i][0])]; });
    return hits.length === w.hits.length ? w : Object.assign({}, w, { hits: hits });
  }).filter(function (w) { return w.hits.length > 0; });
  return Object.assign({}, base, { places: places, deck: deck });
}

// { ru, en } from the admin form → { gloss: [ru, en] } or { gloss: null } (remove) or { error }
function cleanGloss(body) {
  var ru = cleanText(body && body.ru, GLOSS_MAX).replace(/\s+/g, ' '), en = cleanText(body && body.en, GLOSS_MAX).replace(/\s+/g, ' ');
  if (!ru && !en) return { gloss: null };
  if (!ru || !en) return { error: 'both' };
  return { gloss: [ru, en] };
}

// a word's places for the editor: every base place (excluded ones too), its served and base translation
function wordPlaces(base, edits, wordKa) {
  var w = base.deck.find(function (x) { return x.ka === wordKa; });
  if (!w) return null;
  var seen = {};
  return w.hits.map(function (i) { return base.places[i]; }).filter(function (p) { return !seen[p[0]] && (seen[p[0]] = 1); }).map(function (p) {
    var has = Object.prototype.hasOwnProperty.call(edits.glosses, p[0]);
    return {
      ka: p[0], cat: p[3], lon: p[4], lat: p[5],
      gloss: has ? edits.glosses[p[0]] : p[6] || null,
      baseGloss: p[6] || undefined,
      edited: has,
      excluded: !!edits.excludes[exKey(w.ka, p[0])],
    };
  });
}

function iso(t) { return t && t.toDate ? t.toDate().toISOString() : t || null; }

function create(db) {
  return {
    loadEdits: async function () {
      var out = emptyEdits();
      (await db.collection(EDITS).get()).docs.forEach(function (d) {
        var x = d.data();
        if (x.type === 'gloss') out.glosses[x.place] = x.ru && x.en ? [x.ru, x.en] : null;
        else if (x.type === 'exclude' && x.excluded) out.excludes[exKey(x.word, x.place)] = true;
      });
      return out;
    },
    saveGloss: function (place, gloss, by) {
      return db.collection(EDITS).doc(docId('g', place)).set({
        type: 'gloss', place: place, ru: gloss ? gloss[0] : '', en: gloss ? gloss[1] : '', by: by || null, at: new Date(),
      });
    },
    // back to the pipeline's translation
    resetGloss: function (place) { return db.collection(EDITS).doc(docId('g', place)).delete(); },
    saveExclude: function (word, place, excluded, by) {
      return db.collection(EDITS).doc(docId('x', exKey(word, place))).set({
        type: 'exclude', word: word, place: place, excluded: !!excluded, by: by || null, at: new Date(),
      });
    },
    loadSuggestions: async function (status) {
      var snap = await db.collection(SUGGESTIONS).where('status', '==', status || 'new').get();
      return snap.docs.map(function (d) { var x = d.data(); return Object.assign({ id: d.id }, x, { createdAt: iso(x.createdAt) }); })
        .sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
    },
    setSuggestionStatus: function (id, status, by) {
      return db.collection(SUGGESTIONS).doc(String(id)).update({ status: status, reviewedBy: by || null, reviewedAt: new Date() });
    },
  };
}

module.exports = { create: create, applyEdits: applyEdits, cleanGloss: cleanGloss, wordPlaces: wordPlaces, emptyEdits: emptyEdits,
  exKey: exKey, EDITS: EDITS };
