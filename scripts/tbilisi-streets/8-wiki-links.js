// Wikipedia article titles (ka/ru/en) for every Wikidata person in a built data.json, so the street
// card can link to Wikipedia in the visitor's language instead of Wikidata.
// Cache: data/<city>-streets/wiki-links.json ({Q: [ka, ru, en] | null}); resumable.
// Patches the data file in place: names[i][10] = [ka, ru, en] titles (or null). 6-build.js reads the
// same cache via --wiki=, so a rebuild keeps the links.
// Usage: node scripts/tbilisi-streets/8-wiki-links.js public/lab/streets/data.json data/tbilisi-streets/wiki-links.json
//        node scripts/tbilisi-streets/8-wiki-links.js public/lab/streets/data-spb.json data/spb-streets/wiki-links.json
'use strict';
const fs = require('fs');
const [dataPath, cachePath] = process.argv.slice(2);
const SITES = ['kawiki', 'ruwiki', 'enwiki'];
const UA = { 'User-Agent': 'street-names-research/0.1 (research script)' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
  const cache = fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, 'utf8')) : {};
  const ids = [...new Set(data.names.map(n => n[8]).filter(Boolean))].filter(q => !(q in cache));
  for (let i = 0; i < ids.length; i += 50) {
    const b = ids.slice(i, i + 50);
    const url = 'https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=sitelinks&sitefilter=' +
      SITES.join('|') + '&ids=' + b.join('|');
    for (let a = 0; a < 6; a++) {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60000) }).catch(e => ({ ok: false, status: e.message, headers: new Map() }));
      if (r.ok) {
        const ents = (await r.json()).entities || {};
        for (const q of b) {
          const sl = (ents[q] && ents[q].sitelinks) || {};
          const t = SITES.map(s => (sl[s] && sl[s].title) || null);
          cache[q] = t.some(Boolean) ? t : null;
        }
        fs.mkdirSync(require('path').dirname(cachePath), { recursive: true });
        fs.writeFileSync(cachePath, JSON.stringify(cache, null, 1));
        console.log('sitelinks', i + b.length, '/', ids.length);
        break;
      }
      console.log('HTTP', r.status);
      await sleep((+(r.headers.get && r.headers.get('retry-after')) || 20) * 1000);
    }
    await sleep(500);
  }
  let n = 0;
  for (const row of data.names) {
    const w = (row[8] && cache[row[8]]) || null;
    while (row.length < 10) row.push(null);
    row[10] = w;
    if (w) n++;
  }
  fs.writeFileSync(dataPath, JSON.stringify(data));
  console.log('DONE', n, 'of', data.names.length, 'names have a Wikipedia link');
})();
