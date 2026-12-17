const test = require('node:test');
const assert = require('node:assert');
const sharp = require('sharp');
const F = require('../public/lab/snow/flake');
const L = require('../public/lab/snow/letter');

const WISHES = ['Ура!', 'С Новым годом!', 'Пусть в новом году всё получится с первого раза, а не с пятого', 'Happy New Year, dear friend! See you in Tbilisi in 2027',
    'გილოცავთ ახალ წელს! ჯანმრთელობას და სიხარულს გისურვებთ', 'Тепла, снега и мандаринов 🍊', 'Ёлка, GIN & tonic, 100% ЩАСТЬЯ', 'С НОВЫМ ГОДОМ!', 'УРА, снег! ß Ω ЁЛКИ-палки ❤️'].map((t) => Array.from(t).slice(0, F.MAX_CHARS).join(''));

// the flake as the page draws it (same polygons), rasterised by sharp
function svg(msg, R, W, H, bg = '#2a46a8', paper = '#fbfbf7') {
    const fl = F.cut(msg), polys = F.sheet(fl.shape);
    fl.cells.forEach((_, i) => polys.push(...F.cutPolys(fl, i)));
    const d = polys.map((p) => 'M' + p.map((q) => (W / 2 + q[0] * R).toFixed(2) + ' ' + (H / 2 + q[1] * R).toFixed(2)).join('L') + 'Z').join('');
    return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="${bg}"/><path d="${d}" fill="${paper}" fill-rule="evenodd"/></svg>`);
}
async function pixels(img) {
    const { data, info } = await sharp(img).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
}

test('text survives the link, paper included', () => {
    WISHES.forEach((t, i) => assert.deepStrictEqual(F.fromCode(F.toCode(F.encode(t, i % 3))), { text: F.clean(t), paper: i % 3 }));
});

test('a damaged or foreign link is refused', () => {
    const code = F.toCode(F.encode('С Новым годом!', 0));
    assert.strictEqual(F.fromCode(code.slice(0, -3)), null);
    assert.strictEqual(F.fromCode((code[0] === 'A' ? 'B' : 'A') + code.slice(1)), null);
    ['', 'x', '<script>', 'how-it-works'].forEach((c) => assert.strictEqual(F.fromCode(c), null));
});

test('ordinary wishes of the full length fit the sheet', () => {
    WISHES.forEach((t) => assert.ok(F.cut(F.encode(t)), `${F.encode(t).bits.length} bits: ${t}`));
});

test('the tips of the rays are the widest points (the reader measures the flake by them)', () => {
    F.SHAPES.forEach((s) => s.edge.slice(1).forEach(([x, y]) => {
        assert.ok(y <= x / Math.sqrt(3) + 1e-9, 'inside the wedge');
        assert.ok(x * Math.sqrt(3) / 2 + y / 2 < .864 && x < .99);
    }));
});

test('every shape is read back from a picture', async () => {
    const seen = new Set();
    for (let i = 0; seen.size < F.SHAPES.length && i < 200; i++) {
        const msg = F.encode('Снежинка номер ' + i), shape = F.cut(msg).shape;
        if (seen.has(shape)) continue;
        seen.add(shape);
        assert.strictEqual(F.read(await pixels(svg(msg, 400, 900, 900)))?.text, msg.text, 'shape ' + shape);
    }
    assert.strictEqual(seen.size, F.SHAPES.length);
});

test('read back after a messenger: resized, recompressed', async () => {
    for (const t of WISHES) {
        const jpg = await sharp(svg(F.encode(t, 1), 590, 1280, 1440)).resize({ height: 1280 }).jpeg({ quality: 70 }).toBuffer();
        assert.strictEqual(F.read(await pixels(jpg))?.text, F.clean(t), t);
    }
});

test('read back from a screenshot of a light chat', async () => {
    const pic = await sharp(svg(F.encode(WISHES[2]), 330, 700, 800)).png().toBuffer();
    const shot = await sharp({ create: { width: 1300, height: 1000, channels: 3, background: '#ffffff' } }).composite([{ input: pic, left: 400, top: 120 }]).jpeg({ quality: 80 }).toBuffer();
    assert.strictEqual(F.read(await pixels(shot))?.text, F.clean(WISHES[2]));
});

test('another paper or the beams keep the shape', () => {
    WISHES.forEach((t) => assert.strictEqual(new Set([0, 1, 2, 3].map((p) => F.cut(F.encode(t, p)).shape)).size, 1));
});

test('the beams are read back too: glow, resize, recompression', async () => {
    const R = 566, path = (p, close) => 'M' + p.map((q) => (640 + q[0] * R).toFixed(2) + ' ' + (588 + q[1] * R).toFixed(2)).join('L') + (close ? 'Z' : '');
    for (const t of WISHES) {
        const msg = F.encode(t, 3), fl = F.cut(msg), rays = ['', ''];
        fl.cells.forEach((_, i) => F.cutPolys(fl, i).forEach((p) => { rays[fl.bits[i]] += path([p[0], p[2]]); }));
        const g = `<path d="${F.sheet(fl.shape).map((p) => path(p, true)).join('')}" stroke="#b9ccff" stroke-width="${R / 150}"/><path d="${rays[0]}" stroke="#647ac0" stroke-width="${R / fl.K * .11}"/><path d="${rays[1]}" stroke="#fff" stroke-width="${R / fl.K * .3}"/>`;
        const pic = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="1280" fill="none" stroke-linejoin="round"><filter id="b"><feGaussianBlur stdDeviation="11"/></filter><rect width="100%" height="100%" fill="#0d1650"/><g filter="url(#b)">${g}</g>${g}</svg>`;
        const jpg = await sharp(Buffer.from(pic)).resize({ height: 1100 }).jpeg({ quality: 70 }).toBuffer();
        assert.deepStrictEqual(F.read(await pixels(jpg)), { text: F.clean(t), paper: 3 }, t);
    }
});

// short, 24 characters, all three alphabets
const NOTES = ['Ура!', 'С Новым годом!', 'гамарджоба, генацвале!!!', 'Happy New Year to you!!!', 'გილოცავთ ახალ წელს, გენო', 'Тепла и мандаринов в 2027'.slice(0, 24)];
function letterSvg(msg, size) {
    const R = size * .4469, c = size / 2, d = (p) => 'M' + p.map((q) => (c + q[0] * R).toFixed(2) + ' ' + (c + q[1] * R).toFixed(2)).join('L');
    const W = [3, 1.9, 1.3].map((w) => w * R / L.HALF);
    return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" fill="none" stroke="#fff" stroke-linecap="round"><rect width="100%" height="100%" fill="#3d0e1c" stroke="none"/><rect x="${c - R}" y="${c - R}" width="${2 * R}" height="${2 * R}" stroke="#dcb774" stroke-width="${R / 150}"/>`
        + L.cut(msg).curls.map((k) => `<path d="${d(k.pts)}" stroke="${['#f3dfb4', '#dcb774', '#c4955a'][k.lv]}" stroke-width="${W[k.lv]}"/>`).join('') + L.base.map((p) => `<path d="${d(p)}" stroke-width="${6.6 * R / L.HALF}"/>`).join('') + '</svg>');
}

test('the preview follows the style and the language of the sender, and junk is ignored', () => {
    const page = require('../lib/lab-snow-page'), html = '<html lang="ru"><!--META--><!--/META-->';
    const ka = page.render(html, 'en', { s: 'letter', l: 'ka' });
    assert.match(ka, /<html lang="en">/);
    assert.match(ka, /og:title" content="ასო ღ გამოგიგზავნეს"/);
    assert.match(ka, /og:image" content="https:\/\/dimazvali.com\/lab\/snow\/og-letter.jpg"/);
    assert.match(ka, /canonical" href="https:\/\/dimazvali.com\/lab\/snow\/\?lang=en"/);
    assert.match(page.render(html, 'ru', { s: 'beams' }), /Вам прислали снежинку[\s\S]*og-beams.jpg/);
    assert.match(page.render(html, 'en', { s: 'letter' }), /Вам прислали букву ღ/); // no l: an old link from a Russian page
    ['"><script>', ['letter'], 'constructor'].forEach((s) => assert.strictEqual(page.render(html, 'ru', { s, l: s }), page.render(html, 'ru')));
});

test('the writing page in another look has its own preview', () => {
    const page = require('../lib/lab-snow-page'), html = '<html lang="ru"><!--META--><!--/META-->';
    const ka = page.render(html, 'ka', { style: 'letter', lang: 'ka' });
    assert.match(ka, /og:title" content="წერილი ასო ღ-ში"/);
    assert.match(ka, /og-letter.jpg/);
    assert.match(ka, /og:url" content="https:\/\/dimazvali.com\/lab\/snow\/\?lang=ka&amp;style=letter"/);
    assert.match(ka, /canonical" href="https:\/\/dimazvali.com\/lab\/snow\/\?lang=ka"/);
    ['"><script>', ['letter'], 'constructor', 'paper'].forEach((style) => assert.strictEqual(page.render(html, 'ru', { style }), page.render(html, 'ru')));
});

test('holidays: every greeting fits the letter, the dates are right', () => {
    const H = require('../public/lab/snow/holidays');
    H.LIST.forEach((h) => ['ru', 'en', 'ka'].forEach((l) => assert.ok(L.cut(F.encode(h[l][2], 4)), h[l][2])));
    const day = (t) => new Date(t).toISOString().slice(0, 10);
    assert.deepStrictEqual([2024, 2025, 2026, 2027, 2028].map((y) => day(H.easter(y))), ['2024-05-05', '2025-04-20', '2026-04-12', '2027-05-02', '2028-04-16']);
    const names = (iso, n) => H.next(Date.parse(iso), n).map((x) => (x.today ? '*' : '') + x.h.en[0]);
    assert.deepStrictEqual(names('2026-12-16T21:00:00Z', 3), ['*Barbaroba', 'New Year', 'Bedoba']); // already the 17th in Tbilisi
    assert.deepStrictEqual(names('2027-04-16T09:00:00Z', 3), ['Bzoba', 'Easter', 'Saint Andrew’s Day']);
});

test('the letter: the link keeps the style', () => {
    NOTES.forEach((t) => assert.deepStrictEqual(F.fromCode(F.toCode(F.encode(t, 4))), { text: t, paper: 4 }));
});

test('the letter: curls never reach the frame and wind the way the bit says', () => {
    for (let i = 0; i < 300; i++) {
        const bits = Array.from({ length: L.MAX }, () => (Math.random() > .5 ? '1' : '0')).join(''), l = L.cut({ bits });
        l.curls.forEach((c, n) => {
            let area = 0;
            c.pts.forEach((p, k) => { const q = c.pts[(k + 1) % c.pts.length]; area += p[0] * q[1] - q[0] * p[1]; assert.ok(Math.max(Math.abs(p[0]), Math.abs(p[1])) < .97, p.join()); });
            assert.strictEqual(area > 0 ? 1 : -1, l.sides[n]);
        });
    }
    assert.strictEqual(L.cut({ bits: '1'.repeat(L.MAX + 1) }), null);
});

test('the letter is read back from a picture, a messenger and a small screenshot', async () => {
    for (const t of NOTES) {
        const msg = F.encode(t, 4), big = letterSvg(msg, 1280), want = { text: t, paper: 4 };
        assert.deepStrictEqual(L.read(await pixels(big)), want, 'clean: ' + t);
        assert.deepStrictEqual(L.read(await pixels(await sharp(big).resize({ height: 1100 }).jpeg({ quality: 70 }).toBuffer())), want, 'jpeg: ' + t);
        assert.deepStrictEqual(L.read(await pixels(letterSvg(msg, 700))), want, 'small: ' + t);
    }
});

test('a picture without a greeting gives null', async () => {
    assert.strictEqual(F.read(await pixels(await sharp({ create: { width: 400, height: 400, channels: 3, background: '#88aaff' } }).png().toBuffer())), null);
});
