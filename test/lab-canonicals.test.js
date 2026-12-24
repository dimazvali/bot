// Canonicals of the lab pages must be the very addresses listed in /sitemap.xml: the Russian version lives
// at the bare URL, the others at ?lang=xx.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');

function read(p) { return fs.readFileSync(path.join(__dirname, '..', p), 'utf8'); }
function canonicals(html) { return (html.match(/<link rel="canonical" href="[^"]*">/g) || []).map(function (t) { return /href="([^"]*)"/.exec(t)[1]; }); }
function alternate(html, l) { var m = new RegExp('hreflang="' + l + '" href="([^"]*)"').exec(html); return m && m[1]; }
var ROUTES = read('routes/dimazvali.js');

var PAGES = { 'books': 'lab-books-page', 'harvest': 'lab-harvest-page', 'prospect': 'lab-prospect-page', 'hamsi': 'lab-hamsi-page', 'snowflake': 'lab-snowflake-page', 'ktm-5': 'lab-ktm5-page', 'mountains': 'lab-mountains-page', 'tiflis-1913': 'lab-tiflis-page', 'toponyms': 'lab-toponyms-page' };
Object.keys(PAGES).forEach(function (dir) {
  test(dir + ': canonical and hreflang match the sitemap', function () {
    var page = require('../lib/' + PAGES[dir]);
    var html = read('public/lab/' + dir + '/index.html');
    var api = page.create ? page.create(JSON.parse(read('public/lab/toponyms/data.json'))) : page;
    var sitemap = api.sitemapPaths ? api.sitemapPaths() : null;
    ['ru', 'en', 'ka'].forEach(function (lang) {
      var p = '/lab/' + dir + '/' + (lang === 'ru' ? '' : '?lang=' + lang);
      var out = api.render(html, lang);
      assert.deepStrictEqual(canonicals(out), ['https://dimazvali.com' + p]);
      assert.strictEqual(alternate(out, lang), 'https://dimazvali.com' + p);
      assert.strictEqual(alternate(out, 'x-default'), 'https://dimazvali.com/lab/' + dir + '/');
      assert.ok(sitemap ? sitemap.indexOf(p) >= 0 : ROUTES.indexOf("'" + p + "'") >= 0, p + ' is in the sitemap');
    });
  });
});

test('lab index: canonical, hreflang, sitemap, and the page translated whole', function () {
  var page = require('../lib/lab-index-page');
  var html = read('public/lab/index.html');
  ['ru', 'en', 'ka'].forEach(function (lang) {
    var p = '/lab/' + (lang === 'ru' ? '' : '?lang=' + lang);
    var out = page.render(html, lang, false);
    assert.deepStrictEqual(canonicals(out), ['https://dimazvali.com' + p]);
    assert.strictEqual(alternate(out, lang), 'https://dimazvali.com' + p);
    assert.strictEqual(alternate(out, 'x-default'), 'https://dimazvali.com/lab/');
    assert.ok(ROUTES.indexOf("'" + p + "'") >= 0, p + ' is in the sitemap');
    assert.ok(out.indexOf('<html lang="' + lang + '">') >= 0);
    assert.ok(!/<!--(META|CARDS|LANGS)-->/.test(out), 'every placeholder is filled');
    assert.ok(!/data-t="[A-Za-z0-9]+"><\//.test(out), 'no data-t element left empty');
    assert.strictEqual((out.match(/<a class="item"/g) || []).length, page.PROJECTS.length);
    assert.ok(out.indexOf('aria-current="true">' + lang.toUpperCase() + '<') >= 0);
  });
  var en = page.render(html, 'en', false), ka = page.render(html, 'ka', false);
  assert.ok(en.indexOf('href="/lab/books/?lang=en"') >= 0 && en.indexOf('href="/lab/underground/"') >= 0);
  assert.ok(ka.indexOf('href="/lab/books/?lang=ka"') >= 0 && ka.indexOf('href="/lab/twins/"') >= 0, 'twins has no Georgian');
  assert.ok(!/[а-яё]/i.test(en.slice(en.indexOf('<body'))), 'no Cyrillic in the English body');
  assert.ok(page.render(html, 'ru', true).indexOf('href="/lab/books/?lang=ru"') >= 0, 'a hand-picked Russian travels on');
  assert.ok(page.render(html, 'ru', false).indexOf('href="/lab/books/"') >= 0);
});

test('tv-tower: the English address has its own canonical and head', function () {
  var ru = read('public/lab/tv-tower/index.html');
  var en = require('../lib/lab-tv-tower-page').renderEn(ru);
  assert.deepStrictEqual(canonicals(ru), ['https://dimazvali.com/lab/tv-tower/']);
  assert.deepStrictEqual(canonicals(en), ['https://dimazvali.com/lab/tv-tower/?lang=en']);
  assert.ok(en.indexOf('<html lang="en">') >= 0 && en.indexOf('<title>The Tbilisi TV tower taken apart</title>') >= 0);
  [ru, en].forEach(function (h) {
    assert.strictEqual(alternate(h, 'ru'), 'https://dimazvali.com/lab/tv-tower/');
    assert.strictEqual(alternate(h, 'en'), 'https://dimazvali.com/lab/tv-tower/?lang=en');
  });
});

test('cv: canonical is /cv in Russian and /cv?lang=en in English', function () {
  var pug = read('views/it/cv.pug').split('\n').filter(function (l) { return /rel='(canonical|alternate)'/.test(l); })
    .map(function (l) { return l.trim(); }).join('\n');
  var render = require('pug').compile(pug);
  assert.deepStrictEqual(canonicals(render({ lang: 'ru' }).replace(/\/>/g, '>')), ['https://it.dimazvali.com/cv']);
  assert.deepStrictEqual(canonicals(render({ lang: 'en' }).replace(/\/>/g, '>')), ['https://it.dimazvali.com/cv?lang=en']);
});
