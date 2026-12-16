const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const dir = path.join(__dirname, '../public/lab/harvest');
const D = JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
const T = require('../public/lab/harvest/i18n');
const page = require('../lib/lab-harvest-page');

function keys(o, p = '') { return Object.entries(o).flatMap(([k, v]) => v && typeof v === 'object' ? keys(v, p + k + '.') : [p + k]).sort(); }

test('the three languages have the same texts', () => {
    assert.deepStrictEqual(keys(T.en), keys(T.ru));
    assert.deepStrictEqual(keys(T.ka), keys(T.ru));
});

test('every thing in the data has a name, a picture, and the map products a note', () => {
    const glyphs = fs.readFileSync(path.join(dir, 'glyphs.js'), 'utf8');
    for (const x of [...D.products, ...D.movers, ...D.self]) {
        assert.ok(T.ru.p[x.id], x.id);
        assert.match(glyphs, new RegExp('^  ' + x.id + ': ', 'm'));
    }
    for (const p of D.products) assert.ok(T.ru.note[p.id], p.id);
});

test('regions add up to the country in every year', () => {
    for (const p of D.products) D.years.forEach((y, i) => {
        const sum = Object.entries(p.s).reduce((s, [r, v]) => r === 'GE' ? s : s + v[i], 0);
        assert.ok(Math.abs(sum - p.s.GE[i]) < .7, p.id + ' ' + y);
    });
});

test('the claims written in the texts hold in the data', () => {
    const s = id => D.products.find(p => p.id === id).s, st = D.story;
    const grapes = s('grapes'), cattle = s('cattle');
    assert.ok(grapes.GE[7] > grapes.GE[0] && cattle.GE[7] < cattle.GE[0]);
    assert.strictEqual(Math.round(grapes.KA[7] / grapes.GE[7] * 100), 85);
    assert.ok(s('maize').KA[7] > s('maize').IM[7] + s('maize').SZ[7]);
    assert.strictEqual(Math.round((1 - cattle.GE[7] / cattle.GE[0]) * 100), 13);
    assert.strictEqual(Math.round((1 - st.cows[7] / st.cows[0]) * 100), 16);
    assert.strictEqual(Math.round((st.perCow[7] / st.perCow[0] - 1) * 100), 15);
    assert.ok(st.porkFarm[7] > 50 && st.porkFarm.slice(0, 7).every(v => v < 50));
    assert.ok(D.self.find(x => x.id === 'vegetables').s[7] < 50);
    for (const [r, v] of Object.entries(s('pigs'))) assert.strictEqual(v[7] > v[0], r === 'KK', r);
    for (const [r, v] of Object.entries(s('bees'))) assert.strictEqual(v[7] > v[0], r === 'AJ', r);
});

test('the head is served in the visitor\'s language', () => {
    const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    for (const l of page.LANGS) {
        const out = page.render(html, l);
        assert.ok(out.includes('<html lang="' + l + '">'));
        assert.ok(out.includes('<link rel="canonical" href="https://dimazvali.com/lab/harvest/' + (l === 'ru' ? '' : '?lang=' + l) + '">'));
        assert.ok(out.includes('/lab/thumbs/harvest.webp'));
        assert.strictEqual(out.match(/<title>/g).length, 1);
    }
});

test('every region and occupied territory is drawn once, its outer ring counter-clockwise', () => {
    const ids = [...Object.keys(D.regions), ...D.occupied.map((_, i) => 'O' + i)];
    assert.deepStrictEqual([...D.order].sort(), ids.sort());
    const area = r => r.reduce((s, a, i) => { const b = r[(i + 1) % r.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
    for (const rings of [...Object.values(D.regions), ...D.occupied]) assert.ok(area(rings[0]) > 0);
    assert.ok(fs.statSync(path.join(dir, 'relief.webp')).size < 300000);
});
