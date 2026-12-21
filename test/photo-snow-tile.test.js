const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const pug = require('pug');
const tile = require('../lib/photo-snow-tile');
const UI = require('../lib/photo-i18n').UI;

test('shown from 1 December to 14 January by Tbilisi time', () => {
    const on = (s) => tile.inSeason(Date.parse(s));
    assert.deepStrictEqual(['2026-11-30T19:59Z', '2026-11-30T20:01Z', '2026-12-31T23:00Z', '2027-01-14T19:59Z', '2027-01-14T20:01Z', '2027-07-01T00:00Z'].map(on), [false, true, true, true, false, false]);
});

test('every look comes up; short lists get no tile', () => {
    const dec = Date.parse('2026-12-15');
    assert.deepStrictEqual([0, .5, .99].map((r) => tile.pick(50, dec, () => r).kind), tile.KINDS);
    assert.strictEqual(tile.pick(tile.SLOT, dec), null);
    assert.strictEqual(tile.pick(50, Date.parse('2027-03-01')), null);
});

test('the march for the dogs gets the paw prints, the others a snowflake', () => {
    const dec = Date.parse('2026-12-22');
    assert.strictEqual(tile.pick(50, dec, null, 'stray-dogs-march').kind, 'paws');
    ['constructor', 'another-shoot', null].forEach((s) => assert.ok(tile.KINDS.includes(tile.pick(50, dec, null, s).kind)));
    assert.strictEqual(tile.pick(50, Date.parse('2027-03-01'), null, 'stray-dogs-march'), null);
});

test('the card renders in both languages and its pictures exist', () => {
    const dir = path.join(__dirname, '../views/photo-v2');
    ['ru', 'en'].forEach((lang) => tile.KINDS.concat('paws').forEach((kind) => {
        const html = pug.render('include mixins\n+snowCard(kind, lang)', { filename: path.join(dir, 'x.pug'), kind, lang, ui: UI[lang], t: {} });
        assert.match(html, new RegExp('lab/snow/\\?style=' + kind + '&amp;lang=' + lang));
        assert.ok(!/undefined/.test(html), html);
        assert.ok(fs.existsSync(path.join(__dirname, '../public/images/snow/tile-' + kind + '.webp')));
    }));
});
