'use strict';
var test = require('node:test');
var assert = require('node:assert/strict');
var path = require('path');
var express = require('express');
var sharp = require('sharp');
var axios = require('axios');
var data = require('../lib/home-data');
var users = require('../lib/home-users');
var bot = require('../lib/home-bot');
var avatars = require('../lib/home-avatars');
var og = require('../lib/home-og');
var makeFakeDb = require('./helpers/fake-firestore');

function picture(color) { return sharp({ create: { width: 600, height: 400, channels: 3, background: color } }).jpeg().toBuffer(); }

async function setup(t, api) {
  var db = makeFakeDb();
  data.init(db);
  users.init(db);
  avatars.init(db);
  await bot.init({ token: 'SECRET', name: 'home_bot', api: api || async function() { return {}; } });
  t.after(function() { return bot.init({ token: null }); });
  return db;
}

async function serve(t) {
  var db = await setup(t);
  var develop = process.env.develop;
  process.env.develop = 'true';
  var app = express();
  app.set('views', path.join(__dirname, '..', 'views'));
  app.set('view engine', 'pug');
  app.use(require('cookie-parser')('secret'));
  app.get('/test-as/:uid', function(req, res) { users.setSession(res, { id: req.params.uid }); res.send('ok'); });
  app.use(require('../routes/home-account'));
  app.use(require('../routes/home-pages'));
  var server = app.listen(0);
  var base = 'http://localhost:' + server.address().port;
  t.after(function() { server.close(); if (develop === undefined) delete process.env.develop; else process.env.develop = develop; });
  return {
    db: db,
    ask: function(url, cookie, opts) { return fetch(base + url, Object.assign({ redirect: 'manual' }, opts, { headers: Object.assign({ cookie: cookie || '', origin: base, 'accept-language': 'ru' }, opts && opts.headers) })); },
    session: async function(uid) { return (await fetch(base + '/test-as/' + uid)).headers.get('set-cookie').split(';')[0]; },
  };
}

test('the Telegram picture is taken once, at a fitting size; none is remembered too', async function(t) {
  var calls = [];
  var real = axios.get;
  t.after(function() { axios.get = real; });
  axios.get = async function(url) { calls.push(url); return { data: await picture('#f00') }; };
  await setup(t, async function(method, p) {
    calls.push(method + (p.file_id || ''));
    if (method === 'getUserProfilePhotos') return { photos: p.user_id === 1 ? [[{ width: 160, file_id: 'S' }, { width: 320, file_id: 'M' }, { width: 640, file_id: 'L' }]] : [] };
    return { file_path: 'photos/1.jpg' };
  });
  var anna = await users.login({ kind: 'telegram', id: '1', name: 'Анна' });
  await avatars.find(anna);
  assert.deepEqual(calls, ['getUserProfilePhotos', 'getFileM', 'https://api.telegram.org/file/botSECRET/photos/1.jpg']);
  anna = await users.getUserById(anna.id);
  var meta = await sharp(await avatars.read(anna.id, anna.avatar)).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height], ['webp', 256, 256]);
  assert.doesNotMatch(JSON.stringify(avatars.view(anna)), /SECRET|telegram/);
  var boris = await users.login({ kind: 'telegram', id: '2', name: 'Борис' });
  await avatars.find(boris);
  assert.equal((await users.getUserById(boris.id)).avatar, null);
  var before = calls.length;
  await avatars.find(await users.getUserById(anna.id));
  await avatars.find(await users.getUserById(boris.id));
  assert.equal(calls.length, before);
});

test('a removed picture does not come back by itself', async function(t) {
  await setup(t, async function() { throw new Error('must not ask'); });
  var u = await users.login({ kind: 'telegram', id: '1', name: 'Анна' });
  await avatars.save(u.id, await picture('#0f0'));
  var version = (await users.getUserById(u.id)).avatar;
  await avatars.remove(u.id);
  u = await users.getUserById(u.id);
  await avatars.find(u, true);
  assert.equal((await users.getUserById(u.id)).avatar, false);
  assert.equal(await avatars.read(u.id, version), null);
  assert.deepEqual([avatars.view(u).url, avatars.view(u).letter], [null, 'А']);
});

test('uploading: only pictures, only for oneself, shown only to people who are signed in', async function(t) {
  var s = await serve(t);
  s.db._store.homeUsers = { anna: { name: 'Анна', email: 'a@example.com', avatar: null, lang: 'ru' } };
  var me = await s.session('anna');
  var json = { 'Content-Type': 'image/jpeg', Accept: 'application/json' };
  assert.equal((await s.ask('/me/avatar', me, { method: 'POST', headers: json, body: 'not a picture' })).status, 400);
  assert.equal((await s.ask('/me/avatar', '', { method: 'POST', headers: json, body: await picture('#00f') })).status, 401);
  assert.equal((await s.ask('/me/avatar', me, { method: 'POST', headers: Object.assign({}, json, { origin: 'https://evil.example' }), body: await picture('#00f') })).status, 403);
  assert.equal((await s.ask('/me/avatar', me, { method: 'POST', headers: json, body: await picture('#00f') })).status, 200);
  var url = /<img class="face" src="([^"]+)"/.exec(await (await s.ask('/me', me)).text())[1];
  var r = await s.ask(url, me);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('cache-control'), /private.*immutable/);
  assert.equal((await s.ask(url, '')).status, 404);
  assert.equal((await s.ask('/avatar/anna/000000000000', me)).status, 404);
});

test('the description of the service is open to people who are signed in', async function(t) {
  var s = await serve(t);
  s.db._store.homeUsers = { anna: { name: 'Анна', email: 'a@example.com', avatar: null, lang: 'ru' } };
  var r = await s.ask('/about', await s.session('anna'));
  var html = await r.text();
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-home-guest'), null); // it would empty the saved pages
  assert.match(html, /Уезжаете из дома/);
  assert.match(html, /class="btn" href="\/new"/);
  assert.equal((await s.ask('/about')).headers.get('location'), '/');
});

test('an invitation has a picture of its own, a calendar address gives nothing away', async function(t) {
  var s = await serve(t);
  s.db._store.homeUsers = { anna: { name: 'Анна', email: 'a@example.com', avatar: null, lang: 'ru' } };
  var day = new Date().toISOString().slice(0, 10);
  var cal = await data.createCalendar('anna', { name: 'Дача <у> моря', startDate: day, endDate: day, tz: 'UTC' });
  async function image() { return /property="og:image" content="https:\/\/home\.dimazvali\.com([^"]+)"/.exec(await (await s.ask('/join/' + cal.inviteToken)).text())[1]; }
  var first = await image();
  var r = await s.ask(first);
  assert.equal(r.headers.get('content-type'), 'image/jpeg');
  var meta = await sharp(Buffer.from(await r.arrayBuffer())).metadata();
  assert.deepEqual([meta.width, meta.height], [1200, 630]);
  await data.updateCalendar(cal.id, { name: 'Другое', startDate: day, endDate: day, tz: 'UTC' });
  assert.notEqual(await image(), first);
  await data.rotateInvite(cal.id);
  assert.equal((await s.ask(first)).status, 404);
  assert.match((await s.ask('/c/' + cal.id)).headers.get('location'), /^\/login/);
});

test('a name of emoji only still makes a picture', async function() {
  assert.ok((await og.image({ name: '🏔️🐈', period: '1 мая' }, 'en')).length > 10000);
});
