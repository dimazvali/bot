// /lab/books/: the data hangs together, every text exists in three languages, the numbers in the head are current.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '../public/lab/books');
const D = JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
const G = JSON.parse(fs.readFileSync(path.join(dir, 'geo.json'), 'utf8'));
const T = require('../public/lab/books/i18n');
const page = require('../lib/lab-books-page');

test('every edition points at an existing writer, city, language and catalogue', () => {
    D.books.forEach(b => {
        assert.ok(D.authors[b[0]] && D.langs[b[3]] !== undefined && D.src[b[5]] && typeof b[4] === 'string', JSON.stringify(b));
        [].concat(b[1]).forEach(c => assert.ok(D.cities[c], JSON.stringify(b)));
        assert.ok(b[2] === 0 || (b[2] >= 1600 && b[2] <= 2026), 'year ' + JSON.stringify(b));
    });
    // a few BnF records have no title; the page says so instead of leaving a blank
    assert.ok(D.books.filter(b => !b[4]).length < 20);
});

test('writers: unique slug, three names, a birthplace, at least one edition', () => {
    assert.strictEqual(new Set(D.authors.map(a => a[0])).size, D.authors.length);
    const has = new Set(D.books.map(b => b[0]));
    D.authors.forEach((a, i) => {
        assert.ok(a[1] && a[2] && /[ა-ჰ]/.test(a[3]), a.join());
        assert.ok(/[а-яё]/i.test(a[1]), a[1]);
        assert.ok(D.births[a[6]] && has.has(i), a[0]);
    });
});

test('places: three names and sane coordinates', () => {
    D.cities.concat(D.births).forEach(c => assert.ok(c[0] && c[1] && c[2] && Math.abs(c[3]) < 80 && Math.abs(c[4]) <= 180 && (c[3] || c[4]), c.join()));
    const tb = D.cities[0];
    assert.strictEqual(tb[1], 'Tbilisi');
    assert.ok(G.land.length > 50 && G.georgia.length >= 1);
});

test('i18n: the same keys in three languages; Georgian names for every language of the data', () => {
    const keys = l => Object.keys(T[l]).filter(k => k !== 'langs').sort();
    assert.deepStrictEqual(keys('en'), keys('ru'));
    assert.deepStrictEqual(keys('ka'), keys('ru'));
    assert.strictEqual(T.en.about.length, T.ru.about.length);
    assert.strictEqual(T.ka.about.length, T.ru.about.length);
    new Set(D.langs.join('+').split('+').filter(Boolean)).forEach(l => assert.ok(T.ka.langs[l], l));
    assert.strictEqual(T.ru.eds(21), '21 издание');
    assert.strictEqual(T.ru.eds(12), '12 изданий');
});

test('head: the counts in the descriptions match the data', () => {
    const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    ['ru', 'en', 'ka'].forEach(l => {
        const desc = /name="description" content="([^"]*)"/.exec(page.render(html, l))[1].replace(/(\d),(\d)/g, '$1$2');
        [D.authors.length, D.cities.length, D.books.length].forEach(n => assert.ok(desc.includes(String(n)), l + ' ' + n));
    });
});
