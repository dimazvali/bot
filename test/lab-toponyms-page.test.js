'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var page = require('../lib/lab-toponyms-page');

var HTML = fs.readFileSync(path.join(__dirname, '../public/lab/toponyms/index.html'), 'utf8');
var DATA = JSON.parse(fs.readFileSync(path.join(__dirname, '../public/lab/toponyms/data.json'), 'utf8'));
var P = page.create(DATA);

function between(html, a, b) { var i = html.indexOf(a); return i < 0 ? null : html.slice(i + a.length, html.indexOf(b, i + a.length)); }

test('word slugs are unique and non-empty', function () {
  var slugs = DATA.deck.map(page.slug);
  assert.ok(slugs.every(Boolean));
  assert.strictEqual(new Set(slugs).size, slugs.length);
});

test('a word page gets its own title, description and canonical in every language', function () {
  ['ru', 'en', 'ka'].forEach(function (lang) {
    var out = P.render(HTML, lang, 'wolf');
    var title = between(out, '<title>', '</title>');
    assert.ok(/волк|wolf|მგელი/i.test(title), lang + ': ' + title);
    var desc = between(out, '<meta name="description" content="', '"');
    assert.ok(desc.length > 40, lang + ' desc');
    var self = 'https://dimazvali.com/lab/toponyms/?w=wolf' + (lang === 'ru' ? '' : '&amp;lang=' + lang);
    assert.ok(out.indexOf('<link rel="canonical" href="' + self + '">') >= 0, lang + ' canonical');
    assert.ok(out.indexOf('hreflang="x-default" href="https://dimazvali.com/lab/toponyms/?w=wolf"') >= 0, lang + ' x-default');
    assert.ok(out.indexOf('<html lang="' + lang + '">') >= 0);
  });
  // a translated name makes it into the description
  assert.ok(between(P.render(HTML, 'ru', 'wolf'), '<meta name="description" content="', '"').indexOf('Волчья постель') >= 0);
});

test('no word or an unknown word gives the page head', function () {
  var plain = P.render(HTML, 'ru', null);
  assert.strictEqual(P.render(HTML, 'ru', 'no-such-word'), plain);
  assert.ok(between(plain, '<title>', '</title>').indexOf('Что в имени') === 0);
});

test('sitemap paths: the page and every word in three languages', function () {
  var paths = P.sitemapPaths();
  assert.strictEqual(paths.length, 3 + DATA.deck.length * 3);
  assert.ok(paths.indexOf('/lab/toponyms/?w=wolf&amp;lang=en') >= 0);
});
