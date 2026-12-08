// Fetch the map layers for /lab/wine ("Путь грузинского вина").
// Usage: node scripts/lab-wine/fetch.js <workdir>
// Writes <workdir>/regions.geojson (Natural Earth admin-1 of Georgia: the mkhare),
// <workdir>/world-10m.json (world-atlas countries, TopoJSON), <workdir>/disputed.geojson (Abkhazia, South Ossetia) and <workdir>/wineries.json
// (Overpass: craft=winery / industrial=winery inside Georgia). Skips whatever is already in <workdir>.
// The figures themselves (harvest, exports…) are hand-checked in figures.js, not fetched.
const fs = require('fs');
const path = require('path');
const dir = process.argv[2];
if (!dir) { console.error('usage: fetch.js <workdir>'); process.exit(1); }
fs.mkdirSync(dir, { recursive: true });
const UA = { 'User-Agent': 'lab-wine/0.1 (research script)' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(url, opts) {
  const r = await fetch(url, { ...opts, headers: { ...UA, ...(opts && opts.headers) } });
  if (!r.ok) throw new Error(url + ' HTTP ' + r.status);
  return r;
}

async function overpass(q) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const r = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST', headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(q),
    }).catch(e => ({ ok: false, status: 'net ' + e.message }));
    if (r.ok) { const t = await r.text(); try { return JSON.parse(t); } catch (e) { console.log('  bad JSON, retry'); } }
    else console.log('  HTTP', r.status, 'retry');
    await sleep(30000 + attempt * 30000);
  }
  throw new Error('overpass failed');
}

async function step(file, what, fn) {
  const f = path.join(dir, file);
  if (fs.existsSync(f)) { console.log(file, 'already there'); return; }
  console.log(what);
  fs.writeFileSync(f, await fn());
}

(async () => {
  // regions from Natural Earth too (admin-1, 1:10m): they share their edges with the country outline below
  await step('regions.geojson', 'Natural Earth: admin-1, Georgia only', async () => {
    const all = await (await get('https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson')).json();
    return JSON.stringify({ type: 'FeatureCollection', features: all.features.filter(f => f.properties.adm0_a3 === 'GEO') });
  });
  // Natural Earth 1:10m: the world (simplified) and the Caucasus close-ups, Georgia's own outline included
  await step('world-10m.json', 'world-atlas: countries 10m', async () =>
    Buffer.from(await (await get('https://cdn.jsdelivr.net/npm/world-atlas@2/countries-10m.json')).arrayBuffer()));
  // Abkhazia and South Ossetia (Natural Earth disputed areas): no wine leaves through the official chain from there,
  // so the page neither highlights them nor sends grapes from them
  await step('disputed.geojson', 'Natural Earth: Abkhazia, South Ossetia', async () => {
    const all = await (await get('https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_disputed_areas.geojson')).json();
    return JSON.stringify({ type: 'FeatureCollection', features: all.features.filter(f => /Ossetia|Abkhaz/i.test(JSON.stringify(f.properties))) });
  });
  await step('wineries.json', 'overpass: wineries', async () => JSON.stringify(await overpass(`[out:json][timeout:180];
area["ISO3166-1"="GE"][admin_level=2]->.g;
(nwr["craft"="winery"](area.g);nwr["industrial"="winery"](area.g););
out center tags;`)));
  console.log('done');
})().catch(e => { console.error(e); process.exit(1); });
