var test = require('node:test');
var assert = require('node:assert');
var indexnow = require('../lib/indexnow');
var changes = require('../lib/indexnow-changes');

var MAP = ['https://dimazvali.com/', 'https://dimazvali.com/lab/', 'https://dimazvali.com/lab/ktm-5/', 'https://dimazvali.com/lab/ktm-5/?lang=en',
  'https://dimazvali.com/lab/streets/?lang=ru', 'https://dimazvali.com/lab/streets/spb/?lang=ru', 'https://it.dimazvali.com/',
  'https://it.dimazvali.com/cv', 'https://it.dimazvali.com/cv?lang=en', 'https://it.dimazvali.com/blackout'];

test('requests are split by host, with the key file on that host', function() {
  var b = indexnow.bodies(['https://it.dimazvali.com/cv', 'https://dimazvali.com/lab/', 'https://it.dimazvali.com/', 'https://it.dimazvali.com/cv']);
  assert.deepStrictEqual(b.map(function(x) { return [x.host, x.urlList.length]; }), [['it.dimazvali.com', 2], ['dimazvali.com', 1]]);
  assert.strictEqual(b[1].keyLocation, 'https://dimazvali.com/' + indexnow.KEY + '.txt');
});

test('photo URLs still go out with their English twins', function() {
  assert.deepStrictEqual(indexnow.withEn('/shoot/x'), ['https://photo.dimazvali.com/shoot/x', 'https://photo.dimazvali.com/en/shoot/x']);
});

test('a changed lab project submits its own pages only', function() {
  assert.deepStrictEqual(changes.changedUrls(['public/lab/ktm-5/i18n/en.js', 'lib/lab-ktm5-page.js'], MAP),
    ['https://dimazvali.com/lab/ktm-5/', 'https://dimazvali.com/lab/ktm-5/?lang=en']);
  assert.deepStrictEqual(changes.changedUrls(['lib/lab-streets-page.js'], MAP),
    ['https://dimazvali.com/lab/streets/?lang=ru', 'https://dimazvali.com/lab/streets/spb/?lang=ru']);
});

test('the lab index, the home pages and the CV match exactly', function() {
  assert.deepStrictEqual(changes.changedUrls(['public/lab/index.html'], MAP), ['https://dimazvali.com/lab/']);
  assert.deepStrictEqual(changes.changedUrls(['views/dimazvali/home.pug'], MAP), ['https://dimazvali.com/']);
  assert.deepStrictEqual(changes.changedUrls(['views/it/cv.pug'], MAP), ['https://it.dimazvali.com/cv', 'https://it.dimazvali.com/cv?lang=en']);
});

test('unrelated files and projects hidden from the sitemap submit nothing', function() {
  assert.deepStrictEqual(changes.changedUrls(['routes/eka.js', 'README.md', 'public/lab/wine/index.html', 'lib/lab-unknown-page.js'], MAP), []);
});

test('it projects: published, renamed, hidden, draft, deleted', function() {
  var live = { slug: 'a', published: true, full: true };
  var home = 'https://it.dimazvali.com/';
  assert.deepStrictEqual(changes.projectUrls(null, live), [home + 'a', home]);
  assert.deepStrictEqual(changes.projectUrls(live, Object.assign({}, live, { slug: 'b' })), [home + 'a', home + 'b', home]);
  assert.deepStrictEqual(changes.projectUrls(live, Object.assign({}, live, { published: false })), [home + 'a', home]);
  assert.deepStrictEqual(changes.projectUrls(live, null), [home + 'a', home]);
  assert.deepStrictEqual(changes.projectUrls(null, { slug: 'a', published: false, full: true }), []);
  assert.deepStrictEqual(changes.projectUrls(null, { slug: 'a', published: true, full: false }), [home]);
});

test('sitemap addresses are unescaped', function() {
  assert.deepStrictEqual(changes.sitemapLocs('<url><loc>https://x/?w=wolf&amp;lang=en</loc></url>'), ['https://x/?w=wolf&lang=en']);
});
