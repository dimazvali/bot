// Build public/lab/wine/data.json from the files fetch.js left in <workdir>, the figures in figures.js
// and the country outline + rivers already in public/lab/toponyms/data.json (same projection, no refetch).
// Usage: node scripts/lab-wine/build.js <workdir>
const fs = require('fs');
const path = require('path');
const F = require('./figures');
const dir = process.argv[2];
if (!dir) { console.error('usage: build.js <workdir>'); process.exit(1); }
const ROOT = path.join(__dirname, '../..');
const OUT = path.join(ROOT, 'public/lab/wine/data.json');
const read = f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));

// Douglas–Peucker on [lon, lat] pairs, tolerance in degrees (same as scripts/lab-toponyms/build.js)
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let max = 0, idx = -1;
    const [x1, y1] = pts[a], [x2, y2] = pts[b];
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
    for (let i = a + 1; i < b; i++) {
      const d = len ? Math.abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) / len
        : Math.hypot(pts[i][0] - x1, pts[i][1] - y1);
      if (d > max) { max = d; idx = i; }
    }
    if (max > tol) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const r3 = x => Math.round(x * 1000) / 1000;
const r2 = x => Math.round(x * 100) / 100;

// ── Georgia: outline and rivers from the toponyms build ──
const topo = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/lab/toponyms/data.json'), 'utf8'));

// ── regions (mkhare) ──
const RU = {
  'GE-AB': 'Абхазия', 'GE-KA': 'Кахетия', 'GE-KK': 'Квемо-Картли', 'GE-TB': 'Тбилиси', 'GE-MM': 'Мцхета-Мтианети',
  'GE-SJ': 'Самцхе-Джавахети', 'GE-AJ': 'Аджария', 'GE-GU': 'Гурия', 'GE-SK': 'Шида-Картли', 'GE-IM': 'Имерети',
  'GE-RL': 'Рача-Лечхуми', 'GE-SZ': 'Самегрело',
};
const EN = { 'GE-RL': 'Racha-Lechkhumi', 'GE-SZ': 'Samegrelo', 'GE-SJ': 'Samtskhe-Javakheti' };
const regions = read('regions.geojson').features.map(f => {
  const iso = f.properties.iso_3166_2;
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  return {
    iso, name: [RU[iso] || f.properties.name_ru, EN[iso] || f.properties.name],
    rings: polys.map(p => simplify(p[0], 0.004).map(([x, y]) => [r3(x), r3(y)])).filter(r => r.length > 5),
  };
});

// ── Abkhazia and South Ossetia ──
function inRing(p, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const occupied = read('disputed.geojson').features.map(f => ({
  name: f.properties.BRK_NAME,
  rings: (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map(p => simplify(p[0], 0.004).map(([x, y]) => [r3(x), r3(y)])),
}));
const isOccupied = p => occupied.some(o => o.rings.some(r => inRing(p, r)));

// ── wineries ──
const NOT_WINERY = /гостев|guest ?house|wine ?shop|hotel|museum|музей|მუზეუმ/i;
const seenAt = new Set();
const wineries = read('wineries.json').elements.map(e => {
  const t = e.tags || {}, c = e.center || e;
  return { lon: c.lon, lat: c.lat, name: t['name:en'] || t.name || '', ka: t['name:ka'] || (/[Ⴀ-ჿ]/.test(t.name || '') ? t.name : '') };
}).filter(w => w.lon && !NOT_WINERY.test(w.name + ' ' + w.ka) && !isOccupied([w.lon, w.lat]))
  .filter(w => { const k = r2(w.lon) + ',' + r2(w.lat); if (seenAt.has(k)) return false; seenAt.add(k); return true; })
  .map(w => [r3(w.lon), r3(w.lat), w.name === 'Winery' ? '' : w.name]);

// ── world: decode the TopoJSON (world-atlas), keep what falls in a box ──
function decode(file) {
  const w = read(file);
  const [sx, sy] = w.transform.scale, [tx, ty] = w.transform.translate;
  const arcs = w.arcs.map(a => { let x = 0, y = 0; return a.map(([dx, dy]) => { x += dx; y += dy; return [x * sx + tx, y * sy + ty]; }); });
  return { geoms: w.objects.countries.geometries, arc: i => i >= 0 ? arcs[i] : arcs[~i].slice().reverse() };
}
// rings that cross the antimeridian (Russia's Chukotka, Fiji…) would draw a band across the map:
// move their western-hemisphere points past +180 instead
const unwrap = r => {
  const xs = r.map(p => p[0]);
  return Math.max(...xs) - Math.min(...xs) > 180 ? r.map(([x, y]) => [x < 0 ? x + 360 : x, y]) : r;
};
// Sutherland–Hodgman: clip a ring to the box, so a close-up doesn't carry all of Russia
function clip(ring, [x0, y0, x1, y1]) {
  const edges = [[p => p[0] >= x0, (a, b) => cut(a, b, 0, x0)], [p => p[0] <= x1, (a, b) => cut(a, b, 0, x1)],
    [p => p[1] >= y0, (a, b) => cut(a, b, 1, y0)], [p => p[1] <= y1, (a, b) => cut(a, b, 1, y1)]];
  function cut(a, b, ax, v) { const t = (v - a[ax]) / (b[ax] - a[ax]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
  let out = ring;
  for (const [inside, at] of edges) {
    const src = out; out = [];
    for (let i = 0; i < src.length; i++) {
      const a = src[(i + src.length - 1) % src.length], b = src[i];
      if (inside(b)) { if (!inside(a)) out.push(at(a, b)); out.push(b); } else if (inside(a)) out.push(at(a, b));
    }
    if (!out.length) break;
  }
  return out;
}
function countriesIn(file, box, tol, digits, cropped) {
  const { geoms, arc } = decode(file), k = Math.pow(10, digits), out = [];
  const ring = idx => unwrap(idx.flatMap((i, n) => (n ? arc(i).slice(1) : arc(i))));
  const inBox = r => r.some(([x, y]) => x > box[0] && x < box[2] && y > box[1] && y < box[3]);
  for (const g of geoms) {
    const polys = g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : [];
    const rings = polys.map(p => ring(p[0])).filter(inBox).map(r => cropped ? clip(r, box) : r).filter(r => r.length > 3)
      .map(r => simplify(r, tol).map(([x, y]) => [Math.round(x * k) / k, Math.round(y * k) / k])).filter(r => r.length > 3);
    if (rings.length) out.push({ id: +g.id || 0, rings });
  }
  return out;
}
// one source for both scales (Natural Earth 1:10m), so the two never disagree; the page shows one at a time
const countries = countriesIn('world-10m.json', [-130, -12, 160, 75], 0.18, 2);
// the Caucasus up close: neighbours, the Black Sea and Caspian coasts, and Georgia itself
const caucasus = countriesIn('world-10m.json', [36, 37.5, 52, 47.5], 0.004, 3, true);
const geo = caucasus.find(c => c.id === 268);
const land = geo.rings.filter(r => r.length > 8);

const data = {
  generated: new Date().toISOString().slice(0, 10),
  land, caucasus, rivers: topo.rivers.filter(l => l.length > 6),
  regions, occupied, wineries, world: countries,
  figures: { sources: F.SOURCES, harvest: F.harvest, production: F.production, exports: F.exportsTotal,
    countries: F.countries, other: F.other, routes: F.routes, tbilisi: F.TBILISI, poti: F.POTI },
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(data));
console.log('regions', regions.length, '· wineries', wineries.length, '· world', countries.length, '· caucasus', caucasus.length,
  '· other', F.other.usd, 'USD', F.other.litres, 'l', '·', (fs.statSync(OUT).size / 1024).toFixed(0), 'KB');
