'use strict';
// Candidates for the CRM from OpenStreetMap (Overpass API, free, no key).
var fs = require('fs');
var os = require('os');
var path = require('path');
var axios = require('axios');
var crm = require('./photo-crm');

// Public servers answer 502/504 for minutes at a time, so both are tried several times.
var ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
var RETRY_WAITS = [0, 10000, 30000, 60000];
var CITIES = {
  tbilisi: { label: 'Тбилиси', wikidata: 'Q994' },
  batumi: { label: 'Батуми', wikidata: 'Q25475' },
  kutaisi: { label: 'Кутаиси', wikidata: 'Q172415' },
};
var TYPES = { restaurant: 'ресторан', cafe: 'кафе', bar: 'бар', pub: 'паб' };
var CACHE_MS = 12 * 3600 * 1000;
var DISTRICT_MAX_KM = 3;
// Signs that say only what the place is: same name does not mean same chain.
var GENERIC = ['cafe', 'café', 'bar', 'pub', 'restaurant', 'coffee', 'bakery', 'khinkali', 'khachapuri', 'shawarma',
  'კაფე', 'ბარი', 'რესტორანი', 'სახინკლე', 'ხინკალი', 'ხაჭაპური', 'საცხობი', 'შაურმა', 'სასადილო',
  'кафе', 'бар', 'ресторан', 'хинкальная', 'столовая'];

function norm(s) { return String(s || '').toLowerCase().replace(/["'«»“”„’`.]/g, '').replace(/\s+/g, ' ').trim(); }

function query(wikidata) {
  return '[out:json][timeout:90];area["wikidata"="' + wikidata + '"]["boundary"]->.a;'
    + 'nwr["amenity"~"^(' + Object.keys(TYPES).join('|') + ')$"]["name"](area.a);out meta center;'
    + 'node["place"~"^(suburb|neighbourhood|quarter)$"]["name"](area.a);out;';
}

function km(a, b) {
  var dy = (a.lat - b.lat) * 111.2;
  var dx = (a.lon - b.lon) * 111.2 * Math.cos(a.lat * Math.PI / 180);
  return Math.sqrt(dx * dx + dy * dy);
}

function nearestDistrict(pos, places) {
  var best = null;
  var bestKm = DISTRICT_MAX_KM;
  places.forEach(function(p) { var d = km(pos, p); if (d < bestKm) { bestKm = d; best = p; } });
  return best ? best.tags['name:ru'] || best.tags['name:en'] || best.tags.name : '';
}

function safe(fn, v) { try { return fn(v); } catch (e) { return ''; } }

// Overpass elements → venues, one per chain. mappedAt is when the place got on the map (first version only):
// a hint that it is new, not its opening date.
function toVenues(elements, cityLabel) {
  var places = elements.filter(function(e) { return e.tags && e.tags.place && !e.tags.amenity; });
  var byKey = {};
  var out = [];
  elements.forEach(function(e) {
    var t = e.tags || {};
    var pos = e.center || e;
    if (!TYPES[t.amenity] || !t.name || pos.lat == null) return;
    var osmId = e.type + '/' + e.id;
    var mappedAt = e.version === 1 ? String(e.timestamp || '').slice(0, 10) : '';
    // some branches of a chain carry the brand tag and some only the name: either one joins them
    var keys = [t['brand:wikidata'], GENERIC.indexOf(norm(t.name)) === -1 ? norm(t.name) : ''].filter(Boolean)
      .map(function(k) { return 'k:' + k; });
    var latin = t['name:en'] || t.int_name || '';
    var opened = t.opening_date || t.start_date || '';
    var v = {
      osmId: osmId, osmIds: [osmId],
      name: latin && norm(latin) !== norm(t.name) ? latin + ' (' + t.name + ')' : t.name,
      type: TYPES[t.amenity], city: cityLabel, district: nearestDistrict(pos, places),
      website: safe(crm.parseWebsite, t.website || t['contact:website']),
      instagram: safe(crm.parseInstagram, t['contact:instagram'] || t.instagram),
      openingDate: crm.isDate(opened) ? opened : '',
      cuisine: (t.cuisine || '').split(';').map(function(c) { return c.trim().replace(/_/g, ' '); }).filter(Boolean).join(', '),
      contact: [t['contact:phone'] || t.phone || t['contact:mobile'], t['contact:email'] || t.email].filter(Boolean).join(', '),
      mappedAt: mappedAt, branches: 1,
    };
    var first = keys.map(function(k) { return byKey[k]; }).find(Boolean);
    keys.forEach(function(k) { if (!byKey[k]) byKey[k] = first || v; });
    if (!first) { out.push(v); return; }
    first.branches++;
    first.osmIds.push(osmId);
    ['website', 'instagram', 'cuisine', 'contact'].forEach(function(k) { if (!first[k]) first[k] = v[k]; });
    // a chain counts as new by its latest branch
    ['mappedAt', 'openingDate'].forEach(function(k) { if (v[k] > first[k]) first[k] = v[k]; });
  });
  return out;
}

async function request(q) {
  var lastError;
  for (var i = 0; i < RETRY_WAITS.length * ENDPOINTS.length; i++) {
    if (i && i % ENDPOINTS.length === 0) await new Promise(function(r) { setTimeout(r, RETRY_WAITS[i / ENDPOINTS.length]); });
    try {
      var res = await axios.post(ENDPOINTS[i % ENDPOINTS.length], 'data=' + encodeURIComponent(q), {
        timeout: 100000, headers: { 'User-Agent': 'venue-finder/1.0', 'Content-Type': 'application/x-www-form-urlencoded' },
      });
      var els = res.data && res.data.elements;
      // Overpass reports a timeout as 200 with a remark and partial data
      if (!els || !els.length || res.data.remark) throw new Error((res.data && res.data.remark) || 'пустой ответ');
      return els;
    } catch (e) { lastError = e; }
  }
  throw new Error('OpenStreetMap не отвечает: ' + lastError.message);
}

function cacheFile(city) { return path.join(os.tmpdir(), 'photo-crm-osm-' + city + '.json'); }

var _cache = {}; // city → { at, venues }
var _loading = {}; // city → promise

function cached(city) {
  if (!_cache[city]) {
    try {
      var saved = JSON.parse(fs.readFileSync(cacheFile(city), 'utf8'));
      if (saved.at && Array.isArray(saved.venues)) _cache[city] = saved;
    } catch (e) { /* not saved yet */ }
  }
  return _cache[city] || null;
}

function refresh(city) {
  if (!_loading[city]) {
    _loading[city] = request(query(CITIES[city].wikidata)).then(function(els) {
      _cache[city] = { at: Date.now(), venues: toVenues(els, CITIES[city].label) };
      fs.writeFile(cacheFile(city), JSON.stringify(_cache[city]), function(e) { if (e) console.error('[photo-crm] map cache', e.message); });
      return _cache[city].venues;
    }).finally(function() { delete _loading[city]; });
  }
  return _loading[city];
}

function isCity(city) { return Object.prototype.hasOwnProperty.call(CITIES, city); }

// Fresh data, however long it takes.
async function loadCity(city) {
  if (!isCity(city)) throw new Error('Неизвестный город: ' + city);
  var hit = cached(city);
  return hit && Date.now() - hit.at < CACHE_MS ? hit.venues : refresh(city);
}

// For a page: the last copy at once (an old one is refreshed behind it); without any copy waits up to waitMs.
// → { venues, at }, venues is null while the map is still loading
async function peekCity(city, waitMs) {
  if (!isCity(city)) throw new Error('Неизвестный город: ' + city);
  var hit = cached(city);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit;
  var loading = refresh(city);
  if (hit) {
    loading.catch(function(e) { console.error('[photo-crm] map refresh', e.message); });
    return hit;
  }
  var timer;
  var venues = await Promise.race([loading, new Promise(function(r) { timer = setTimeout(r, waitMs, null); })])
    .finally(function() { clearTimeout(timer); });
  loading.catch(function() {}); // reported by the next peek
  return { venues: venues, at: Date.now() };
}

// Marks venues that are in the CRM already: by OSM id, or by name within the city for the ones typed in by hand.
function markSaved(found, saved) {
  var ids = {};
  var names = {};
  saved.forEach(function(v) {
    (v.osmIds || []).forEach(function(id) { ids[id] = v.id; });
    names[norm(v.city) + '|' + norm(v.name)] = v.id;
  });
  return found.map(function(f) {
    var id = f.osmIds.map(function(x) { return ids[x]; }).find(Boolean) || names[norm(f.city) + '|' + norm(f.name)] || null;
    return Object.assign({}, f, { crmId: id });
  });
}

// filter: { q, district, only: ''|'new'|'instagram'|'chains', newDays }. Newest on the map first, then the reachable ones.
function search(found, filter, today) {
  var q = norm(filter.q);
  var since = crm.addDays(today || crm.todayStr(), -(filter.newDays || 60));
  function reach(v) { return (v.instagram ? 2 : 0) + (v.contact || v.website ? 1 : 0); }
  function fresh(v) { return v.mappedAt >= since || v.openingDate >= since; }
  return found
    .filter(function(v) { return !v.crmId; })
    .filter(function(v) { return !filter.district || v.district === filter.district; })
    .filter(function(v) {
      if (filter.only === 'new') return fresh(v);
      if (filter.only === 'instagram') return !!v.instagram;
      if (filter.only === 'chains') return v.branches > 1;
      return true;
    })
    .filter(function(v) { return !q || norm([v.name, v.cuisine, v.type, v.district].join(' ')).indexOf(q) !== -1; })
    .sort(function(a, b) {
      return fresh(b) - fresh(a) || reach(b) - reach(a) || b.branches - a.branches || a.name.localeCompare(b.name, 'ru');
    });
}

// found venue → createVenue() input
function toCrmInput(v) {
  return Object.assign({}, v, {
    status: 'new',
    notes: [v.type, v.mappedAt && 'на карте OSM с ' + v.mappedAt, 'https://www.openstreetmap.org/' + v.osmId].filter(Boolean).join(' · '),
  });
}

module.exports = { CITIES: CITIES, toVenues: toVenues, loadCity: loadCity, peekCity: peekCity, markSaved: markSaved, search: search, toCrmInput: toCrmInput };
