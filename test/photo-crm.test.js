'use strict';
var test = require('node:test');
var assert = require('node:assert/strict');
var makeFakeDb = require('./helpers/fake-firestore.js');
var crm = require('../lib/photo-crm.js');
var finder = require('../lib/photo-crm-finder.js');
var site = require('../lib/photo-crm-site.js');
var reminders = require('../lib/photo-crm-reminders.js');

var TODAY = '2026-12-17';

test('score: every sign and the date boundaries', function() {
  function total(v) { return crm.score(v, TODAY).total; }
  assert.equal(total({}), 0);
  assert.equal(total({ openingDate: '2026-12-18' }), 40);
  assert.equal(total({ openingSoon: true }), 40);
  assert.equal(total({ openingSoon: true, openingDate: TODAY }), 30); // opened: the checkbox no longer counts
  assert.equal(total({ openingDate: '2026-11-18' }), 30);
  assert.equal(total({ openingDate: '2026-11-17' }), 0);
  assert.equal(total({ newMenuAt: '2026-12-01' }), 25);
  assert.equal(total({ newMenuAt: '2026-10-01' }), 0);
  assert.equal(total({ photoQuality: 'weak', socialActivity: 'active', branches: 2, hasPhotographer: true }), 20);
});

test('clean normalises links and rejects bad input', function() {
  var v = crm.clean({ name: ' A ', website: 'a.ge', instagram: 'https://www.instagram.com/a.b_c/?hl=en', status: 'constructor' });
  assert.equal(v.name, 'A');
  assert.equal(v.website, 'https://a.ge/');
  assert.equal(v.instagram, 'a.b_c');
  assert.equal(v.status, 'new');
  assert.equal(crm.parseInstagram('@abc'), 'abc');
  assert.throws(function() { crm.clean({ name: '' }); }, /название/);
  assert.throws(function() { crm.clean({ name: 'A', website: 'javascript://x' }); }, /http/);
  assert.throws(function() { crm.clean({ name: 'A', instagram: 'https://evil.com/x' }); }, /Instagram/);
  assert.throws(function() { crm.clean({ name: 'A', nextContact: '2026-02-31' }); }, /дата/);
});

test('logContact moves dates, status and notes; rank finds due ones and hides refusals', async function() {
  crm.init(makeFakeDb());
  var id = await crm.createVenue({ name: 'A', notes: 'old' });
  await crm.logContact(id, { note: 'написал в директ', nextDays: '7', today: TODAY });
  var v = await crm.getVenue(id);
  assert.equal(v.status, 'contacted');
  assert.equal(v.lastContact, TODAY);
  assert.equal(v.nextContact, '2026-12-24');
  assert.equal(v.notes, TODAY + ': написал в директ\nold');
  await crm.createVenue({ name: 'B', status: 'refused', nextContact: TODAY });
  await crm.createVenue({ name: 'C', photoQuality: 'weak' });
  var all = await crm.listVenues();
  assert.deepEqual(crm.rank(all, {}, TODAY).map(function(x) { return x.name; }), ['C', 'A']);
  assert.deepEqual(crm.rank(all, { due: true }, '2026-12-24').map(function(x) { return x.name; }), ['A']);
  assert.equal(crm.rank(all, { due: true }, '2026-12-23').length, 0);
  assert.equal(crm.rank(all, { status: 'all' }, TODAY).length, 3);
});

function el(id, tags, over) {
  return Object.assign({ type: 'node', id: id, lat: 41.71, lon: 44.75, version: 1, timestamp: '2026-12-15T10:00:00Z',
    tags: Object.assign({ amenity: 'cafe' }, tags) }, over);
}

test('toVenues merges chains, keeps generic names apart, finds the district and drops unsafe links', function() {
  var got = finder.toVenues([
    { type: 'node', id: 9, lat: 41.711, lon: 44.751, tags: { place: 'suburb', name: 'ვაკე', 'name:ru': 'Ваке' } },
    el(1, { name: 'ბეღელი', 'name:en': 'Begheli', website: 'javascript:alert(1)', cuisine: 'georgian;pizza' }, { version: 4 }),
    el(2, { name: 'ბეღელი', 'contact:instagram': 'begheli' }),
    el(3, { name: 'Cafe' }), el(4, { name: 'Cafe' }),
    el(5, { name: 'Far', start_date: '2026' }, { lat: 42.5 }),
  ], 'Тбилиси');
  assert.equal(got.length, 4);
  assert.equal(got[0].name, 'Begheli (ბეღელი)');
  assert.equal(got[0].branches, 2);
  assert.equal(got[0].instagram, 'begheli');
  assert.doesNotMatch(got[0].website, /^javascript:/);
  assert.equal(got[0].cuisine, 'georgian, pizza');
  assert.equal(got[0].district, 'Ваке');
  assert.equal(got[0].mappedAt, '2026-12-15');
  assert.equal(got[3].district, '');
  assert.equal(got[3].openingDate, '');
});

test('toVenues joins a chain whose branches are tagged unevenly', function() {
  var got = finder.toVenues([el(1, { name: 'Entrée', 'brand:wikidata': 'Q1' }), el(2, { name: 'Entrée' }),
    el(3, { name: 'ანტრე', 'brand:wikidata': 'Q1' })], 'Тбилиси');
  assert.deepEqual(got.map(function(v) { return v.branches; }), [3]);
});

test('search hides venues already in the CRM, by any branch id or by name', function() {
  var found = finder.toVenues([el(1, { name: 'A' }), el(2, { name: 'A' }), el(3, { name: 'B' }),
    el(4, { name: 'C' }, { version: 2 })], 'Тбилиси');
  var marked = finder.markSaved(found, [{ id: 'x', name: 'renamed', city: 'Тбилиси', osmIds: ['node/2'] }, { id: 'y', name: 'b', city: 'Тбилиси' }]);
  assert.deepEqual(finder.search(marked, {}, TODAY).map(function(v) { return v.name; }), ['C']);
  assert.deepEqual(finder.search(marked, { only: 'new' }, TODAY), []);
});

test('site: contacts are extracted, internal addresses are refused', async function() {
  assert.deepEqual(site.extractContacts('<a href="https://www.instagram.com/p/xyz/">post</a><a href="https://instagram.com/cafe.ge/">i</a>'
    + '<a href="tel:+995%20555">t</a><a href="mailto:hi@cafe.ge?subject=x">m</a>'), { instagram: 'cafe.ge', contact: '+995 555, hi@cafe.ge' });
  ['127.0.0.1', '10.1.1.1', '169.254.169.254', '192.168.0.1', '::1', 'fd00::1', '::ffff:127.0.0.1', '2002:7f00:1::'].forEach(function(ip) {
    assert.equal(site.isPublicIp(ip), false, ip);
  });
  assert.equal(site.isPublicIp('8.8.8.8'), true);
  assert.equal(site.isPublicIp('2a00:1450:4001::1'), true);
  ['http://127.0.0.1/', 'http://0x7f.1/', 'http://[::1]/', 'http://a.ge:8080/', 'file:///etc/passwd'].forEach(function(u) {
    assert.throws(function() { site.assertFetchable(u); }, undefined, u);
  });
  await assert.rejects(site.collect('http://localhost/'), /внутренней сети/);
});

test('reminders: once a day, silent when there is nothing, map news on Mondays only', async function() {
  crm.init(makeFakeDb());
  var sent = [];
  var loads = 0;
  var deps = { send: async function(t) { sent.push(t); }, loadCity: async function(city) {
    loads++;
    if (city === 'batumi') throw new Error('down');
    return finder.toVenues([el(1, { name: 'New <Place>' }, { timestamp: '2026-12-18T10:00:00Z' })], 'Тбилиси');
  } };
  function at(d) { return Object.assign({ now: Date.parse(d + 'T06:00:00Z') }, deps); }
  assert.equal(await reminders.run(at(TODAY)), false);
  await crm.createVenue({ name: 'A & B', nextContact: '2026-12-16' });
  assert.equal(await reminders.run(at(TODAY)), true);
  assert.equal(await reminders.run(at(TODAY)), false);
  assert.equal(loads, 0);
  assert.match(sent[0], /A &amp; B[\s\S]*ждёт с 16\.12/);
  assert.equal(await reminders.run(at('2026-12-21')), true); // Monday
  assert.match(sent[1], /New &lt;Place&gt;/);
  assert.match(sent[1], /Батуми: down/);
});
