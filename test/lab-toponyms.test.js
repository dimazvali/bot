'use strict';
var test = require('node:test');
var assert = require('node:assert');
var toponyms = require('../lib/lab-toponyms');

function fakeDb() {
  var rows = [];
  return { rows: rows, collection: function (name) { return { add: async function (d) { rows.push({ col: name, d: d }); } }; } };
}
// two words; place 1 is shared, place 2 belongs to the bear only
var DATA = {
  places: [['მგლის საწოლი', null, null, 'peak', 42, 41, ['Волчья постель', "Wolf's Bed"]], ['მგლიანი', null, null, 'village', 44, 42, 0],
    ['დათვისხევი', null, null, 'river', 43, 42, 0]],
  deck: [{ ka: 'მგელი', ru: 'волк', en: 'wolf', hits: [0, 1] }, { ka: 'დათვი', ru: 'медведь', en: 'bear', hits: [2] }],
};
function make() { var db = fakeDb(); return { db: db, t: toponyms.create({ data: DATA, db: db, now: function () { return 0; } }) }; }

test('stores an error report about a place of the word', async function () {
  var m = make();
  var r = await m.t.suggest({ kind: 'error', word: 'მგელი', place: 'მგლიანი', text: 'не от волка', lang: 'ru' });
  assert.ok(r.ok);
  assert.strictEqual(m.db.rows.length, 1);
  assert.strictEqual(m.db.rows[0].col, 'lab_toponyms_suggestions');
  var d = m.db.rows[0].d;
  assert.strictEqual(d.kind, 'error'); assert.strictEqual(d.word, 'მგელი'); assert.strictEqual(d.wordRu, 'волк');
  assert.strictEqual(d.place, 'მგლიანი'); assert.strictEqual(d.text, 'не от волка'); assert.strictEqual(d.status, 'new');
});

test('a translation suggestion records the current translation', async function () {
  var m = make();
  var r = await m.t.suggest({ kind: 'gloss', word: 'მგელი', place: 'მგლის საწოლი', text: 'Волчье логово', lang: 'en' });
  assert.ok(r.ok);
  assert.deepStrictEqual(r.row.currentGloss, ['Волчья постель', "Wolf's Bed"]);
});

test('a missing place needs no place name', async function () {
  var m = make();
  assert.ok((await m.t.suggest({ kind: 'missing', word: 'დათვი', text: 'Датвиси в Картли' })).ok);
});

test('rejects unknown words, places of another word, bad kinds and empty text', async function () {
  var m = make();
  assert.strictEqual((await m.t.suggest({ kind: 'error', word: 'ცხენი', text: 'xxx' })).error, 'word');
  assert.strictEqual((await m.t.suggest({ kind: 'error', word: 'მგელი', place: 'დათვისხევი', text: 'xxx' })).error, 'place');
  assert.strictEqual((await m.t.suggest({ kind: 'gloss', word: 'მგელი', text: 'xxx' })).error, 'place');
  assert.strictEqual((await m.t.suggest({ kind: 'spam', word: 'მგელი', text: 'xxx' })).error, 'kind');
  assert.strictEqual((await m.t.suggest({ kind: 'error', word: 'მგელი', text: ' a ' })).error, 'empty');
  assert.strictEqual(m.db.rows.length, 0);
});

test('cleans the text and caps the contact', async function () {
  var m = make();
  var r = await m.t.suggest({ kind: 'missing', word: 'მგელი', text: '<b>Мглиани</b>  второе', contact: 'x'.repeat(300) });
  assert.strictEqual(r.row.text, 'bМглиани/b второе');
  assert.strictEqual(r.row.contact.length, 100);
});
