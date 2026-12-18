'use strict';
var test = require('node:test');
var assert = require('node:assert/strict');
var path = require('path');
var express = require('express');
var sharp = require('sharp');
var data = require('../lib/home-data');
var users = require('../lib/home-users');
var photos = require('../lib/home-photos');
var makeFakeDb = require('./helpers/fake-firestore');

function picture(w, h) { return sharp({ create: { width: w || 2000, height: h || 1500, channels: 3, background: '#c84' } }).jpeg().toBuffer(); }

async function serve(t) {
  var db = makeFakeDb();
  data.init(db);
  users.init(db);
  photos.init(db);
  var develop = process.env.develop;
  process.env.develop = 'true';
  var app = express();
  app.set('views', path.join(__dirname, '..', 'views'));
  app.set('view engine', 'pug');
  app.use(require('cookie-parser')('secret'));
  app.use(express.json());
  app.get('/test-as/:uid', function(req, res) { users.setSession(res, { id: req.params.uid }); res.send('ok'); });
  app.use(require('../routes/home-account'));
  app.use(require('../routes/home-pages'));
  var server = app.listen(0);
  var base = 'http://localhost:' + server.address().port;
  t.after(function() { server.close(); if (develop === undefined) delete process.env.develop; else process.env.develop = develop; });
  db._store.homeUsers = {
    own: { name: 'Ольга', email: 'o@example.com', lang: 'ru' },
    anna: { name: 'Анна', email: 'a@example.com', lang: 'ru' },
    boris: { name: 'Борис', email: 'b@example.com', lang: 'ru' },
    stranger: { name: 'Чужой', email: 's@example.com', lang: 'ru' },
  };
  var today = new Date().toISOString().slice(0, 10);
  var cal = await data.createCalendar('own', { name: 'Дом', startDate: today, endDate: today, tz: 'UTC' });
  await data.join(cal.id, 'anna');
  await data.join(cal.id, 'boris');
  await data.createTask(cal, { title: 'Кот', startDate: today, time: '23:59', repeat: 'once' });
  async function session(uid) { return (await fetch(base + '/test-as/' + uid)).headers.get('set-cookie').split(';')[0]; }
  function ask(url, cookie, opts) {
    return fetch(base + url, Object.assign({ redirect: 'manual' }, opts, { headers: Object.assign({ cookie: cookie || '', origin: base, Accept: 'application/json' }, opts && opts.headers) }));
  }
  return { db: db, cal: cal, occ: (await data.listOccurrences(cal.id))[0], ask: ask, session: session };
}

function upload(s, cookie, body) {
  return s.ask('/api/c/' + s.cal.id + '/o/' + s.occ.id + '/photos', cookie, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: body });
}

test('a participant adds a photo; it is shrunk and shown only to people of the calendar', async function(t) {
  var s = await serve(t);
  var anna = await s.session('anna');
  assert.equal((await upload(s, anna, 'not a picture')).status, 400);
  assert.equal((await upload(s, await s.session('stranger'), await picture())).status, 404);
  var r = await upload(s, anna, await picture());
  assert.equal(r.status, 200);
  var p = (await r.json()).occs[0].photos[0];
  assert.equal(p.uid, 'anna');
  var stored = s.db._store.homePhotos[p.id];
  assert.ok(stored.image.length + stored.thumb.length < 950000);
  var meta = await sharp(stored.image).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height], ['webp', 1600, 1200]);
  var full = await s.ask('/photo/' + p.id + '/full', await s.session('boris'));
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('content-type'), 'image/webp');
  assert.equal((await sharp(Buffer.from(await (await s.ask('/photo/' + p.id + '/thumb', anna)).arrayBuffer())).metadata()).width, 240);
  assert.equal((await s.ask('/photo/' + p.id + '/full', await s.session('stranger'))).status, 404);
  assert.equal((await s.ask('/photo/' + p.id + '/full', '')).status, 404);
  // the owner is told later, see test/home-reminders.test.js
  assert.equal(typeof (await data.getOccurrence(s.occ.id)).reportAt, 'number');
});

test('the owner can switch the reports off in the settings, and they are on for a new calendar', async function(t) {
  var s = await serve(t);
  var own = await s.session('own');
  var page = await (await s.ask('/c/' + s.cal.id, own, { headers: { Accept: 'text/html' } })).text();
  assert.match(page, /id="s-notify"/);
  assert.match(page, /"notifyDone":true/);
  var body = { name: 'Дом', startDate: s.cal.startDate, endDate: s.cal.endDate, tz: 'UTC' };
  var r = await s.ask('/api/c/' + s.cal.id + '/settings', own, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await r.json()).cal.notifyDone, false);
  // a guest's page has no settings and no such field
  assert.doesNotMatch(await (await s.ask('/c/' + s.cal.id, await s.session('anna'), { headers: { Accept: 'text/html' } })).text(), /notifyDone/);
});

test('a photo is removed by its author or the owner, and goes with the chore', async function(t) {
  var s = await serve(t);
  var anna = await s.session('anna');
  var id = (await (await upload(s, anna, await picture(400, 300))).json()).occs[0].photos[0].id;
  var del = function(cookie) { return s.ask('/api/c/' + s.cal.id + '/o/' + s.occ.id + '/photos/' + id + '/delete', cookie, { method: 'POST' }); };
  assert.equal((await del(await s.session('boris'))).status, 400);
  assert.equal((await del(await s.session('own'))).status, 200);
  assert.equal(s.db._store.homePhotos[id], undefined);
  assert.deepEqual((await data.getOccurrence(s.occ.id)).photos, []);

  var again = (await (await upload(s, anna, await picture(400, 300))).json()).occs[0].photos[0].id;
  await data.deleteOccurrence(await data.getOccurrence(s.occ.id), 'one');
  assert.equal(s.db._store.homePhotos[again], undefined);
});

test('at most six photos, and none for a chore of a later day', async function(t) {
  var s = await serve(t);
  var occ = await data.getOccurrence(s.occ.id);
  for (var i = 0; i < 6; i++) occ = await photos.add(occ, 'anna', await picture(200, 200), 'UTC');
  await assert.rejects(photos.add(occ, 'anna', await picture(200, 200), 'UTC'), /6 фото/);
  assert.equal(Object.keys(s.db._store.homePhotos).length, 6);
  var tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  await data.updateCalendar(s.cal.id, Object.assign({}, s.cal, { endDate: tomorrow }));
  var later = await data.createTask(Object.assign({}, s.cal, { endDate: tomorrow }), { title: 'Цветы', startDate: tomorrow, time: '10:00', repeat: 'once' });
  var future = (await data.listOccurrences(s.cal.id)).find(function(o) { return o.taskId === later.id; });
  await assert.rejects(photos.add(future, 'anna', await picture(200, 200), 'UTC'), /в день дела/);
  assert.equal(Object.keys(s.db._store.homePhotos).length, 6);
});
