const test = require('node:test');
const assert = require('node:assert');
const sharp = require('sharp');
const F = require('../public/lab/snow/flake');
const L = require('../public/lab/snow/letter');
const P = require('../public/lab/snow/paws');

const WISHES = ['Ура!', 'Тёплого подъезда каждому псу', 'Пусть в новом году всё получится с первого раза, а не с пятого', 'Happy New Year, dear friend! See you in Tbilisi in 2027',
    'გილოცავთ ახალ წელს! ჯანმრთელობას და სიხარულს გისურვებთ', 'Косточку каждому 🐕', 'Ёлка, GIN & tonic, 100% ЩАСТЬЯ', 'УРА, снег! ß Ω ЁЛКИ-палки ❤️'].map((t) => Array.from(t).slice(0, F.MAX_CHARS).join(''));

// the trail as the page draws it: same outlines, same colours
function svg(msg, size) {
    const R = size * .4469, c = size / 2, d = (p) => 'M' + p.map((q) => (c + q[0] * R).toFixed(2) + ' ' + (c + q[1] * R).toFixed(2)).join('L') + 'Z';
    const trail = P.cut(msg), k = P.DOG_SIZE * R;
    return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="100%" height="100%" fill="#123a35"/><circle cx="${c}" cy="${c}" r="${R}" fill="#eef1f3"/>`
        + P.LAYERS.map((l, k) => `<path fill="${l.fill}" d="${trail.prints.map((_, i) => P.polys(trail, i, k).map(d).join('')).join('')}"/>`).join('') + `<g transform="translate(${c} ${c}) scale(${k})" stroke-linecap="round">`
        + P.DOG.map((s) => `<path d="${s.d}" fill="${s.fill || 'none'}" stroke="${s.stroke || 'none'}" stroke-width="${s.w || 0}"/>`).join('') + '</g></svg>');
}
async function pixels(img) {
    const { data, info } = await sharp(img).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
}

test('paws: the link keeps the style, long wishes fit', () => {
    WISHES.forEach((t) => {
        const msg = F.encode(t, 5);
        assert.deepStrictEqual(F.fromCode(F.toCode(msg)), { text: F.clean(t), paper: 5 });
        assert.ok(P.cut(msg), `${msg.bits.length} bits: ${t}`);
    });
    assert.strictEqual(P.cut({ bits: '1'.repeat(P.MAX + 1) }), null);
});

test('paws: prints stay on the snow, off the dog and off each other, whatever the stride', () => {
    for (let n = P.MIN; n <= P.MAX; n += 7) ['10', '01', '1', '0', '1100', '0110', '10010111'].forEach((beat) => {
        const trail = P.cut({ bits: beat.repeat(n).slice(0, n) }), all = trail.prints.map((_, i) => P.polys(trail, i).flat());
        all.flat().forEach((q) => { const r = Math.hypot(...q); assert.ok(r < .98 && r > .23, `${n} prints: ${r}`); });
        all.forEach((a, i) => all.slice(i + 1).forEach((b, j) => {
            const p = trail.prints[i], o = trail.prints[i + 1 + j];
            if (Math.hypot(o.x - p.x, o.y - p.y) > 1.2 * p.s) return;
            let gap = 9;
            for (const q of a) for (const z of b) { const e = z[0] - q[0], f = z[1] - q[1]; if (e * e + f * f < gap) gap = e * e + f * f; }
            gap = Math.sqrt(gap);
            assert.ok(gap > p.s * .02, `${n} prints, ${beat}: ${i} and ${i + 1 + j}, gap ${gap / p.s}`);
        }));
    });
});

test('paws are read back from a picture, a messenger and a small screenshot', async () => {
    for (const t of WISHES) {
        const msg = F.encode(t, 5), big = svg(msg, 1280), want = { text: F.clean(t), paper: 5 };
        assert.deepStrictEqual(P.read(await pixels(big)), want, 'clean: ' + t);
        assert.deepStrictEqual(P.read(await pixels(await sharp(big).resize({ height: 1000 }).jpeg({ quality: 70 }).toBuffer())), want, 'jpeg: ' + t);
        const small = await sharp(big).resize({ height: 620 }).png().toBuffer();
        const shot = await sharp({ create: { width: 900, height: 1000, channels: 3, background: '#ffffff' } }).composite([{ input: small, left: 133, top: 171 }]).jpeg({ quality: 80 }).toBuffer();
        assert.deepStrictEqual(P.read(await pixels(shot)), want, 'screenshot: ' + t);
    }
});

test('the readers do not take one style for another', async () => {
    const px = await pixels(svg(F.encode(WISHES[1], 5), 900));
    assert.strictEqual(L.read(px), null);
    assert.strictEqual(F.read(px), null);
    assert.strictEqual(P.read(await pixels(await sharp({ create: { width: 400, height: 400, channels: 3, background: '#88aaff' } }).png().toBuffer())), null);
    const moon = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><rect width="100%" height="100%"/><circle cx="400" cy="400" r="330" fill="#eee"/><circle cx="330" cy="300" r="90" fill="#888"/></svg>');
    assert.strictEqual(P.read(await pixels(moon)), null);
});

test('the preview of a trail', () => {
    const page = require('../lib/lab-snow-page'), html = '<html lang="ru"><!--META--><!--/META-->';
    const sent = page.render(html, 'ru', { s: 'paws', l: 'en' }), look = page.render(html, 'en', { style: 'paws' });
    assert.match(sent, /og:title" content="Someone sent you a trail of paw prints"[\s\S]*og-paws.jpg/);
    assert.match(look, /og:title" content="A message in paw prints"[\s\S]*og-paws.jpg/);
    assert.ok(require('fs').existsSync(require('path').join(__dirname, '../public/lab/snow/og-paws.jpg')));
});
