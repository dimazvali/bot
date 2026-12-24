'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var A = require('../lib/lab-index-admin');
var page = require('../lib/lab-index-page');

var HTML = fs.readFileSync(path.join(__dirname, '../public/lab/index.html'), 'utf8');
var IDS = page.PROJECTS.map(A.id);
var titles = function (html) { return (html.match(/<h3>[^<]*/g) || []).map(function (s) { return s.slice(4); }); };
var ru = function (id) { return page.PROJECTS.find(function (p) { return A.id(p) === id; }).ru.title; };

test('clean keeps only known ids and valid values', function () {
  var s = A.clean({
    projects: { snow: { hidden: true, mine: 4, born: '2026-12-01' }, books: { mine: 9, born: '2026-13-01', hidden: 'yes' }, nope: { mine: 3 } },
    order: ['snow', 'nope', 'snow', 'books', 7], def: 'views',
  }, IDS);
  assert.deepStrictEqual(s, { projects: { snow: { hidden: true, mine: 4, born: '2026-12-01' } }, order: ['snow', 'books'], def: 'views' });
});

test('clean: no order, no "top" default; junk gives the empty state', function () {
  assert.strictEqual(A.clean({ def: 'top' }, IDS).def, 'new');
  assert.deepStrictEqual(A.clean(null, IDS), A.empty());
  assert.deepStrictEqual(A.clean({ def: 'zzz', order: 'x', projects: 5 }, IDS), A.empty());
});

test('no state: the page is as before, newest first, no "my pick" link', function () {
  var out = page.render(HTML, 'ru', false);
  assert.strictEqual(titles(out)[0], ru(IDS[0]));
  assert.strictEqual(titles(out).length, IDS.length);
  assert.ok(out.indexOf('sort=top') < 0 && out.indexOf('по-моему') < 0);
});

test('hidden cards drop out of the list and the count', function () {
  var s = A.clean({ projects: { snow: { hidden: true } } }, IDS);
  var out = page.render(HTML, 'ru', false, null, s);
  assert.ok(titles(out).indexOf(ru('snow')) < 0);
  assert.strictEqual(titles(out).length, IDS.length - 1);
  assert.ok(out.indexOf((IDS.length - 1) + ' проект') > 0);
});

test('my order is the default when set so; unplaced projects come first', function () {
  var s = A.clean({ order: ['books', 'snow'], def: 'top' }, IDS);
  var t = titles(page.render(HTML, 'ru', false, null, s));
  var rest = IDS.filter(function (k) { return k !== 'books' && k !== 'snow'; });
  assert.strictEqual(t[0], ru(rest[0]));
  assert.deepStrictEqual(t.slice(-2), [ru('books'), ru('snow')]);
  // the default sort's link is the bare page, the others carry ?sort=
  var out = page.render(HTML, 'en', true, null, s);
  assert.ok(/<a href="\/lab\/\?lang=en" rel="nofollow" aria-current="true">my pick<\/a>/.test(out));
  assert.ok(out.indexOf('href="/lab/?sort=new&amp;lang=en"') > 0);
});

test('ratings: shown as dots and ordering the "mine" sort; a changed date is shown', function () {
  var s = A.clean({ projects: { books: { mine: 5, born: '2026-12-18' }, snow: { mine: 2 } } }, IDS);
  var out = page.render(HTML, 'ru', false, 'mine', s);
  assert.deepStrictEqual(titles(out).slice(0, 2), [ru('books'), ru('snow')]);
  assert.ok(out.indexOf('aria-label="моя оценка: 5 из 5"') > 0);
  assert.ok(out.indexOf('<time datetime="2026-12-18">18 дек 2026</time>') > 0);
  // ?sort=top without an order falls back to the default
  assert.strictEqual(titles(page.render(HTML, 'ru', false, 'top', s))[0], ru(IDS[0]));
});
