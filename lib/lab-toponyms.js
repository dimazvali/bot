// /lab/toponyms/ ("Что в имени"): visitors' notes — a wrong match, a better translation of a name, a place
// the word is missing. Validated against data.json (the word must be in the deck, the place among its
// hits), stored in Firestore for review; routes/dimazvali.js sends the row to Telegram.
var cleanText = require('./lab-streets').cleanText;

var KINDS = ['error', 'gloss', 'missing'];
var TEXT_MAX = 500;
var COLLECTION = 'lab_toponyms_suggestions';

// opts: { data (public/lab/toponyms/data.json), db (Firestore), now() → ms }
function create(opts) {
  var data = opts.data, db = opts.db, now = opts.now || Date.now;
  var words = new Map(data.deck.map(function (e) { return [e.ka, e]; }));

  async function suggest(body) {
    body = body || {};
    var kind = String(body.kind || '');
    if (KINDS.indexOf(kind) < 0) return { error: 'kind' };
    var word = words.get(String(body.word || ''));
    if (!word) return { error: 'word' };
    // a place is named for an error (optional: the error may be about the whole card) and for a translation
    var place = null;
    if (kind !== 'missing' && body.place) {
      var name = String(body.place);
      place = word.hits.map(function (i) { return data.places[i]; }).find(function (p) { return p[0] === name; });
      if (!place) return { error: 'place' };
    }
    if (kind === 'gloss' && !place) return { error: 'place' };
    var text = cleanText(body.text, TEXT_MAX);
    if (text.length < 3) return { error: 'empty' };
    var row = {
      kind: kind, word: word.ka, wordRu: word.ru, wordEn: word.en,
      place: place ? place[0] : null, currentGloss: place && place[6] ? place[6] : null,
      text: text, contact: cleanText(body.contact, 100) || null,
      lang: ['ru', 'en', 'ka'].indexOf(body.lang) >= 0 ? body.lang : null,
      status: 'new', createdAt: new Date(now()),
    };
    await db.collection(COLLECTION).add(row);
    return { ok: true, row: row };
  }

  return { suggest: suggest };
}

module.exports = { create: create, KINDS: KINDS, COLLECTION: COLLECTION };
