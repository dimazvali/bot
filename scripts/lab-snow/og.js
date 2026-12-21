// Pictures of the four /lab/snow/ styles: node scripts/lab-snow/og.js →
//   public/lab/snow/og-{paper,beams,letter,paws}.jpg — link previews;
//   public/images/snow/tile-{paper,beams,letter,paws}.webp — the same without the ground, for the tile on photo.dimazvali.com.
// One style only: node scripts/lab-snow/og.js paws.
// Drawn with the page's own geometry (flake.js, letter.js, paws.js); the greeting in them is readable, too.
const path = require('path'), sharp = require('sharp');
const dir = path.join(__dirname, '../../public/lab/snow/');
const F = require(dir + 'flake'), L = require(dir + 'letter'), P = require(dir + 'paws');
const W = 1200, H = 630, R = 292, TEXT = 'С Новым годом!';
const d = (p, close, r = R) => 'M' + p.map((q) => (W / 2 + q[0] * r).toFixed(1) + ' ' + (H / 2 + q[1] * r).toFixed(1)).join('L') + (close ? 'Z' : '');
const svg = (body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${body}</svg>`);

function paper() {
    const fl = F.cut(F.encode(TEXT, 0)), polys = F.sheet(fl.shape);
    fl.cells.forEach((_, i) => polys.push(...F.cutPolys(fl, i)));
    return svg(`<rect width="100%" height="100%" fill="#2a46a8"/><path fill="#fbfbf7" fill-rule="evenodd" d="${polys.map((p) => d(p, true)).join('')}"/>`);
}
function beams() {
    const fl = F.cut(F.encode(TEXT, 3)), rays = ['', ''], s = R / fl.K;
    fl.cells.forEach((_, i) => F.cutPolys(fl, i).forEach((p) => { rays[fl.bits[i]] += d([p[0], p[2]]); }));
    const g = `<path d="${F.sheet(fl.shape).map((p) => d(p, true)).join('')}" stroke="#b9ccff" stroke-width="2.4"/><path d="${rays[0]}" stroke="#7a91d8" stroke-width="${s * .11}"/><path d="${rays[1]}" stroke="#fff" stroke-width="${s * .3}"/>`;
    return svg(`<filter id="b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9"/></filter><rect width="100%" height="100%" fill="#0d1650"/><g fill="none" stroke-linejoin="round"><g filter="url(#b)">${g}</g>${g}</g>`);
}
function letter() {
    const l = L.cut(F.encode(TEXT, 4)), u = R / L.HALF, tint = ['#f3dfb4', '#dcb774', '#c4955a'], w = [3, 1.9, 1.5];
    return svg(`<radialGradient id="v" gradientUnits="userSpaceOnUse" cx="600" cy="300" r="680"><stop offset="0" stop-color="#54142a"/><stop offset="1" stop-color="#26070f"/></radialGradient><rect width="100%" height="100%" fill="url(#v)"/>`
        + `<g fill="none" stroke-linecap="round"><rect x="${W / 2 - R}" y="${H / 2 - R}" width="${2 * R}" height="${2 * R}" stroke="#dcb774" stroke-width="2.2"/>`
        + l.curls.map((c) => `<path d="${d(c.pts)}" stroke="${tint[c.lv]}" stroke-width="${w[c.lv] * u}"/>`).join('')
        + L.base.map((p) => `<path d="${d(p)}" stroke="#fbf3e0" stroke-width="${6.6 * u}"/>`).join('') + '</g>');
}
function paws() {
    const tr = P.cut(F.encode(TEXT, 5)), k = P.DOG_SIZE * R;
    return svg(`<rect width="100%" height="100%" fill="#123a35"/><circle cx="${W / 2}" cy="${H / 2}" r="${R}" fill="#eef1f3"/>`
        + P.LAYERS.map((l, k) => `<path fill="${l.fill}" d="${tr.prints.map((_, i) => P.polys(tr, i, k).map((p) => d(p, true)).join('')).join('')}"/>`).join('') + `<g transform="translate(${W / 2} ${H / 2}) scale(${k})" stroke-linecap="round"><ellipse cx="7" cy="7" rx="81" ry="80" fill="#1d3a5c" opacity=".2"/>`
        + P.DOG.map((s) => `<path d="${s.d}" fill="${s.fill || 'none'}" stroke="${s.stroke || 'none'}" stroke-width="${s.w || 0}"/>`).join('') + '</g>');
}
const tiles = path.join(__dirname, '../../public/images/snow/');
require('fs').mkdirSync(tiles, { recursive: true });
// the ground is the only full-size rectangle; the tile is the middle square
function tile(f, name) {
    const bare = f().toString().replace(/<rect width="100%" height="100%"[^>]*\/>/, '');
    return sharp(Buffer.from(bare), { density: 110 }).resize(W, H).extract({ left: (W - H) / 2, top: 0, width: H, height: H }).webp({ quality: 80, alphaQuality: 70 }).toFile(tiles + 'tile-' + name + '.webp');
}
Promise.all(Object.entries({ paper, beams, letter, paws }).filter(([name]) => !process.argv[2] || name === process.argv[2]).map(([name, f]) => tile(f, name).then(() => sharp(f()).jpeg({ quality: 88, chromaSubsampling: '4:4:4' }).toFile(dir + 'og-' + name + '.jpg'))
    .then((i) => console.log(name, i.size)))).catch((e) => { console.error(e); process.exit(1); });
