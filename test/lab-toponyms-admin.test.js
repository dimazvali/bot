'use strict';
var test = require('node:test');
var assert = require('node:assert');
var A = require('../lib/lab-toponyms-admin');

function base() {
  return {
    places: [['მგლის საწოლი', null, null, 'peak', 42, 41, ['Волчья постель', "Wolf's Bed"]], ['მგლიანი', null, null, 'village', 44, 42, 0],
      ['მარცხენა', null, null, 'village', 43, 42, 0]],
    deck: [{ ka: 'მგელი', ru: 'волк', en: 'wolf', hits: [0, 1] }, { ka: 'ცხენი', ru: 'конь', en: 'horse', hits: [2] }],
    land: [], rivers: [],
  };
}

test('no edits: the served data equals the base', function () {
  assert.deepStrictEqual(A.applyEdits(base(), A.emptyEdits()), base());
});

test('a gloss edit replaces, adds or removes a translation without touching the base', function () {
  var b = base(), e = A.emptyEdits();
  e.glosses['მგლის საწოლი'] = ['Волчье логово', "Wolf's Den"];
  e.glosses['მგლიანი'] = ['Волчье', 'Wolfish'];
  var out = A.applyEdits(b, e);
  assert.deepStrictEqual(out.places[0][6], ['Волчье логово', "Wolf's Den"]);
  assert.deepStrictEqual(out.places[1][6], ['Волчье', 'Wolfish']);
  assert.deepStrictEqual(b.places[0][6], ['Волчья постель', "Wolf's Bed"]);
  e.glosses['მგლის საწოლი'] = null;
  assert.strictEqual(A.applyEdits(b, e).places[0][6], 0);
});

test('an excluded place leaves its word; a word with no places left leaves the deck', function () {
  var e = A.emptyEdits();
  e.excludes['მგელი|მგლიანი'] = true;
  e.excludes['ცხენი|მარცხენა'] = true;
  var out = A.applyEdits(base(), e);
  assert.deepStrictEqual(out.deck.map(function (w) { return w.ka; }), ['მგელი']);
  assert.deepStrictEqual(out.deck[0].hits, [0]);
});

test('cleanGloss: both empty removes; one side only is refused; text is trimmed and capped', function () {
  assert.deepStrictEqual(A.cleanGloss({ ru: ' ', en: '' }), { gloss: null });
  assert.strictEqual(A.cleanGloss({ ru: 'Волчье', en: '' }).error, 'both');
  assert.deepStrictEqual(A.cleanGloss({ ru: ' Волчье  логово ', en: "Wolf's Den" }), { gloss: ['Волчье логово', "Wolf's Den"] });
  assert.strictEqual(A.cleanGloss({ ru: 'x'.repeat(300), en: 'y' }).gloss[0].length, 120);
});

test('wordPlaces lists the base places of a word with the served gloss and the exclusion flag', function () {
  var e = A.emptyEdits();
  e.excludes['მგელი|მგლიანი'] = true;
  e.glosses['მგლიანი'] = ['Волчье', 'Wolfish'];
  var rows = A.wordPlaces(base(), e, 'მგელი');
  assert.deepStrictEqual(rows.map(function (r) { return [r.ka, r.excluded, r.gloss && r.gloss[0], r.baseGloss && r.baseGloss[0]]; }),
    [['მგლის საწოლი', false, 'Волчья постель', 'Волчья постель'], ['მგლიანი', true, 'Волчье', undefined]]);
  assert.strictEqual(A.wordPlaces(base(), e, 'nope'), null);
});
