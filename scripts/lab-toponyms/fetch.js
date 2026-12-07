// Fetch named places and natural features of Georgia for /lab/toponyms ("Что в имени").
// Usage: node scripts/lab-toponyms/fetch.js <workdir>
// Writes <workdir>/osm.json (Overpass: settlements, peaks, passes, rivers, lakes, glaciers, springs, caves),
// <workdir>/GE.txt (GeoNames dump, has Georgian-script alternate names), <workdir>/outline.geojson
// (simplified country boundary, OSM relation 28699) and <workdir>/rivers.json (main rivers, for the map).
// Skips whatever is already in <workdir>.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const dir = process.argv[2];
if (!dir) { console.error('usage: fetch.js <workdir>'); process.exit(1); }
fs.mkdirSync(dir, { recursive: true });
const UA = { 'User-Agent': 'lab-toponyms/0.1 (research script)' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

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

async function download(url, file) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(url + ' HTTP ' + r.status);
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
}

(async () => {
  const osmFile = path.join(dir, 'osm.json');
  if (!fs.existsSync(osmFile)) {
    console.log('overpass: features');
    const d = await overpass(`[out:json][timeout:600];
area["ISO3166-1"="GE"][admin_level=2]->.g;
(
  node["place"~"^(city|town|village|hamlet|isolated_dwelling|locality|suburb|quarter|neighbourhood)$"]["name"](area.g);
  node["natural"~"^(peak|volcano|saddle|ridge|valley|gorge|cliff|spring|cave_entrance|rock|hill|glacier|bay|cape)$"]["name"](area.g);
  way["natural"~"^(water|valley|gorge|ridge|glacier|bay|cape)$"]["name"](area.g);
  relation["natural"~"^(water|valley|gorge|ridge|glacier)$"]["name"](area.g);
  way["waterway"~"^(river|stream|waterfall)$"]["name"](area.g);
  node["waterway"="waterfall"]["name"](area.g);
  relation["waterway"="river"]["name"](area.g);
  node["mountain_pass"="yes"]["name"](area.g);
);
out tags center qt;`);
    fs.writeFileSync(osmFile, JSON.stringify(d));
    console.log('  elements', d.elements.length);
  }

  const riversFile = path.join(dir, 'rivers.json');
  if (!fs.existsSync(riversFile)) {
    console.log('overpass: main rivers');
    const d = await overpass(`[out:json][timeout:300];
area["ISO3166-1"="GE"][admin_level=2]->.g;
relation["waterway"="river"]["name"~"^(მტკვარი|რიონი|ენგური|ალაზანი|არაგვი|იორი|ქვირილა|ცხენისწყალი|ჭოროხი|ხრამი|კოდორი|ბზიფი|აჭარისწყალი|თერგი|ლიახვი)$"](area.g);
way(r)["waterway"="river"];
out geom qt;`);
    fs.writeFileSync(riversFile, JSON.stringify(d));
    console.log('  ways', d.elements.length);
  }

  const outlineFile = path.join(dir, 'outline.geojson');
  if (!fs.existsSync(outlineFile)) {
    console.log('outline');
    await download('https://polygons.openstreetmap.fr/get_geojson.py?id=28699&params=0.004000-0.001000-0.001000', outlineFile);
  }

  const gnFile = path.join(dir, 'GE.txt');
  if (!fs.existsSync(gnFile)) {
    console.log('geonames');
    const zip = path.join(dir, 'GE.zip');
    await download('https://download.geonames.org/export/dump/GE.zip', zip);
    // Windows' own tar.exe is bsdtar and reads zip (Git's GNU tar doesn't); elsewhere unzip
    if (process.platform === 'win32') execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', 'GE.zip', 'GE.txt'], { cwd: dir });
    else execFileSync('unzip', ['-o', 'GE.zip', 'GE.txt'], { cwd: dir });
  }
  console.log('done');
})().catch(e => { console.error(e); process.exit(1); });
