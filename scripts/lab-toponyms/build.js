// Build public/lab/toponyms/data.json from the files fetch.js left in <workdir>.
// Usage: node scripts/lab-toponyms/build.js <workdir> [--review [stem]]
//   --review prints every root's matches (or just the roots whose Georgian word contains [stem]) instead of
//   writing — for tuning roots.js by eye.
// Places: OSM features with a Georgian name, plus GeoNames entries OSM lacks (glaciers, some peaks and passes).
// Duplicates (a river split into dozens of ways, the same village in both sources) are merged by name and
// distance. Only places that some root matches are written.
const fs = require('fs');
const path = require('path');
const ROOTS = require('./roots');
const GLOSSES = require('./glosses');

const dir = process.argv[2];
if (!dir) { console.error('usage: build.js <workdir> [--review [stem]]'); process.exit(1); }
const ri = process.argv.indexOf('--review');
const REVIEW = ri > 0;
const REVIEW_STEM = REVIEW ? process.argv[ri + 1] : null;
const OUT = path.join(__dirname, '../../public/lab/toponyms/data.json');

const GEO = /[ა-ჿ]/;
const FOREIGN = /[A-Za-zЀ-ӿ]/;

// a Georgian name out of "Арцивисмагали / არწივისმაღალი", "ღორჯომი (Ghorjomi)", "შავი კოშკები - Шави Кошкеби"
function georgian(s) {
  if (!s || !GEO.test(s)) return null;
  s = s.replace(/\s*\([^)]*\)/g, '');
  const part = s.split(/\s+[\/–-]\s+|\s*\/\s*/).find(p => GEO.test(p) && !FOREIGN.test(p));
  if (!part) return null;
  const n = part.replace(/["„“”«»]/g, '').replace(/\s+/g, ' ').trim();
  return n.length >= 2 ? n : null;
}

const OSM_CAT = {
  city: 'town', town: 'town', village: 'village', hamlet: 'village', isolated_dwelling: 'village',
  suburb: 'district', quarter: 'district', neighbourhood: 'district', locality: 'locality',
  peak: 'peak', volcano: 'peak', hill: 'peak', rock: 'peak', cliff: 'peak', ridge: 'ridge', cape: 'locality',
  saddle: 'pass', pass: 'pass', river: 'river', stream: 'river', waterfall: 'waterfall',
  water: 'lake', bay: 'lake', glacier: 'glacier', spring: 'spring', cave_entrance: 'cave', valley: 'gorge', gorge: 'gorge',
};
const GN_CAT = {
  PPL: 'village', PPLA: 'town', PPLA2: 'town', PPLA3: 'town', PPLC: 'town', PPLX: 'district', PPLQ: 'locality', PPLL: 'village',
  MT: 'peak', PK: 'peak', HLL: 'peak', MTS: 'ridge', RDGE: 'ridge', PASS: 'pass', STM: 'river', GLCR: 'glacier',
  LK: 'lake', RSV: 'lake', SPNG: 'spring', CAVE: 'cave', VAL: 'gorge', GRGE: 'gorge', FLLS: 'waterfall',
};
// GeoNames writes "მთა შხელდა", "მყინვარი ჩაჩი" where OSM has the bare name
const GN_PREFIX = /^(მთა|მყინვარი|ტბა|მდინარე|ქედი|უღელტეხილი)\s+/;

function osmPlaces() {
  const out = [];
  for (const e of JSON.parse(fs.readFileSync(path.join(dir, 'osm.json'), 'utf8')).elements) {
    const t = e.tags;
    const ka = georgian(t.name) || georgian(t['name:ka']);
    const kind = t.place || t.natural || t.waterway || (t.mountain_pass ? 'pass' : null);
    const cat = OSM_CAT[kind];
    const lat = e.lat != null ? e.lat : e.center && e.center.lat;
    const lon = e.lon != null ? e.lon : e.center && e.center.lon;
    if (!ka || !cat || lat == null) continue;
    out.push({ ka, cat, lat, lon, ru: t['name:ru'] || null, en: t['name:en'] || null, src: 'osm' });
  }
  return out;
}

function geonamesPlaces() {
  const out = [];
  for (const line of fs.readFileSync(path.join(dir, 'GE.txt'), 'utf8').split('\n')) {
    const c = line.split('\t');
    if (c.length < 10) continue;
    const cat = GN_CAT[c[7]];
    const alt = (c[3] || '').split(',').map(georgian).find(Boolean);
    if (!cat || !alt) continue;
    out.push({ ka: alt.replace(GN_PREFIX, ''), cat, lat: +c[4], lon: +c[5], ru: null, en: c[2] || null, src: 'gn' });
  }
  return out;
}

function km(a, b) {
  const dx = (a.lon - b.lon) * 111.3 * Math.cos(a.lat * Math.PI / 180), dy = (a.lat - b.lat) * 111.3;
  return Math.sqrt(dx * dx + dy * dy);
}
const WATER = { river: 1, waterfall: 0 };
// same name close by = same place; rivers are long, so their pieces may be far apart
function merge(list) {
  const byName = new Map();
  const kept = [];
  for (const p of list) {
    const same = byName.get(p.ka) || [];
    const twin = same.find(q => km(p, q) < (WATER[p.cat] && WATER[q.cat] ? 200 : p.src !== q.src ? 6 : 2));
    if (twin) {
      twin.ru = twin.ru || p.ru; twin.en = twin.en || p.en;
      if (twin.cat === 'locality' && p.cat !== 'locality') twin.cat = p.cat;
      continue;
    }
    same.push(p); byName.set(p.ka, same); kept.push(p);
  }
  return kept;
}

// Douglas–Peucker on [lon, lat] pairs, tolerance in degrees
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
      // a closed ring starts and ends on the same point: measure from that point then
      const d = len ? Math.abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) / len
        : Math.hypot(pts[i][0] - x1, pts[i][1] - y1);
      if (d > max) { max = d; idx = i; }
    }
    if (max > tol) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const r3 = x => Math.round(x * 1000) / 1000;

const places = merge(osmPlaces().concat(geonamesPlaces()));
console.log('places', places.length);

const deck = [];
const used = new Map();
for (const root of ROOTS) {
  const re = new RegExp(root.re), not = root.not ? new RegExp(root.not) : null;
  const hits = places.filter(p => re.test(p.ka) && !(not && not.test(p.ka)));
  if (REVIEW) {
    if (!REVIEW_STEM || root.ka.includes(REVIEW_STEM))
      console.log(`\n${root.ka} ${root.ru} (${hits.length}): ` + hits.map(p => p.ka + ' ·' + p.cat).join(', '));
    continue;
  }
  if (hits.length < 2) { console.log('  skip (fewer than 2):', root.ka, root.ru); continue; }
  const ids = hits.map(p => { if (!used.has(p)) used.set(p, used.size); return used.get(p); });
  deck.push({ ka: root.ka, ru: root.ru, en: root.en, re: root.re, not: root.not || undefined, note: root.note || undefined, hits: ids });
}
if (REVIEW) process.exit(0);

// row: [ka, osm ru, osm/geonames en, category, lon, lat, literal translation [ru, en] or 0]
const placeRows = [...used.keys()].map(p => [p.ka, p.ru, p.en, p.cat, r3(p.lon), r3(p.lat), GLOSSES[p.ka] || 0]);
const unused = Object.keys(GLOSSES).filter(k => !placeRows.some(r => r[0] === k));
if (unused.length) console.log('  glosses matching no place:', unused.join(', '));

const outline = JSON.parse(fs.readFileSync(path.join(dir, 'outline.geojson'), 'utf8'));
const polys = outline.type === 'MultiPolygon' ? outline.coordinates : outline.type === 'Polygon' ? [outline.coordinates]
  : outline.geometries.flatMap(g => g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates]);
const land = polys.map(poly => simplify(poly[0], 0.006).map(([x, y]) => [r3(x), r3(y)])).filter(r => r.length > 8);

const rivers = JSON.parse(fs.readFileSync(path.join(dir, 'rivers.json'), 'utf8')).elements
  .filter(e => e.geometry && e.geometry.length > 1)
  .map(e => simplify(e.geometry.map(g => [g.lon, g.lat]), 0.008).map(([x, y]) => [r3(x), r3(y)]))
  .filter(l => l.length > 1);

const data = { generated: new Date().toISOString().slice(0, 10), places: placeRows, deck, land, rivers };
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(data));
console.log('deck', deck.length, 'places', placeRows.length, 'land pts', land.reduce((s, r) => s + r.length, 0),
  'river lines', rivers.length, 'bytes', fs.statSync(OUT).size);
