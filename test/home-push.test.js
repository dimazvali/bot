'use strict';
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('crypto');
var express = require('express');
var path = require('path');
var webpush = require('web-push');
var data = require('../lib/home-data');
var users = require('../lib/home-users');
var bot = require('../lib/home-bot');
var mailer = require('../lib/home-mailer');
var push = require('../lib/home-push');
var notify = require('../lib/home-notify');
var makeFakeDb = require('./helpers/fake-firestore');

var KEYS = webpush.generateVAPIDKeys();
var MSG = { lang: 'en', title: 'It’s time: Cat', text: 'Due', url: 'https://home.dimazvali.com/c/C1/o/O1', occId: 'O1' };

function browser(name, host) {
  var ecdh = crypto.createECDH('prime256v1');
  return {
    endpoint: 'https://' + (host || 'fcm.googleapis.com') + '/fcm/send/' + name,
    keys: { p256dh: ecdh.generateKeys('base64url'), auth: crypto.randomBytes(16).toString('base64url') },
  };
}

async function setup(t, answer) {
  var x = { db: makeFakeDb(), sent: [], tg: [], mail: [] };
  data.init(x.db);
  users.init(x.db);
  push.init({ db: x.db, publicKey: KEYS.publicKey, privateKey: KEYS.privateKey, send: async function(sub, payload, opts) {
    if (answer) await answer(sub);
    webpush.generateRequestDetails(sub, payload, opts); // the real library accepts the keys and the options
    x.sent.push({ to: sub.endpoint.split('/').pop(), msg: JSON.parse(payload) });
  } });
  await bot.init({ token: 'T', name: 'home_bot', api: async function(method, p) { if (method === 'sendMessage') x.tg.push(p); return {}; } });
  var real = mailer.sendReminder;
  mailer.sendReminder = async function(to) { x.mail.push(to); return true; };
  t.after(function() { mailer.sendReminder = real; push.init({ db: x.db }); return bot.init({ token: null }); });
  x.user = async function(id) { return users.getUserById(id); };
  return x;
}

test('push goes along with Telegram, email only when nothing else took the message', async function(t) {
  var down = false;
  var x = await setup(t, async function() { if (down) throw Object.assign(new Error('x'), { statusCode: 500 }); });
  var u = await users.login({ kind: 'email', email: 'a@example.com' });
  await notify.notifyUser(await x.user(u.id), MSG);
  assert.deepEqual([x.sent.length, x.mail.length], [0, 1]);
  await push.subscribe(u.id, browser('phone'));
  await push.subscribe(u.id, browser('laptop'));
  await notify.notifyUser(await x.user(u.id), MSG);
  assert.deepEqual([x.sent.map(function(s) { return s.to; }), x.mail.length], [['phone', 'laptop'], 1]);
  assert.deepEqual(x.sent[0].msg, { title: MSG.title, body: 'Due', path: '/c/C1/o/O1', lang: 'en', tag: 'O1', occId: 'O1', done: '✅ Done' });
  down = true;
  await notify.notifyUser(await x.user(u.id), MSG);
  assert.equal(x.mail.length, 2);
  assert.equal((await x.user(u.id)).pushDevices, 2); // a failure of the service is not a reason to forget the device
  down = false;
  await users.link(u.id, { kind: 'telegram', id: '5', name: 'A' }, async function() { return false; });
  await notify.notifyUser(await x.user(u.id), MSG);
  assert.deepEqual([x.tg.length, x.sent.length, x.mail.length], [1, 4, 2]);
});

test('a device that is gone is forgotten', async function(t) {
  var x = await setup(t, async function(sub) { if (/old$/.test(sub.endpoint)) throw Object.assign(new Error('gone'), { statusCode: 410 }); });
  var u = await users.login({ kind: 'telegram', id: '1', name: 'A' });
  await push.subscribe(u.id, browser('old'));
  assert.equal(notify.reachable(await x.user(u.id)), true);
  assert.equal(await push.send(await x.user(u.id), MSG), false);
  assert.equal((await x.user(u.id)).pushDevices, 0);
});

test('a browser belongs to the last person who signed in there', async function(t) {
  var x = await setup(t);
  var a = await users.login({ kind: 'email', email: 'a@example.com' });
  var b = await users.login({ kind: 'email', email: 'b@example.com' });
  var sub = browser('shared');
  assert.equal(await push.subscribe(a.id, sub), 'new');
  assert.equal(await push.subscribe(a.id, sub), 'known');
  assert.equal(await push.subscribe(b.id, sub), 'new');
  assert.deepEqual([(await x.user(a.id)).pushDevices, (await x.user(b.id)).pushDevices], [0, 1]);
  await push.unsubscribe(a.id, sub.endpoint); // not theirs any more
  assert.equal((await x.user(b.id)).pushDevices, 1);
  for (var i = 0; i < 12; i++) await push.subscribe(b.id, browser('n' + i), Date.now() + 1000 + i);
  assert.equal((await x.user(b.id)).pushDevices, 10);
});

test('only addresses of push services are accepted', async function(t) {
  await setup(t);
  var u = await users.login({ kind: 'email', email: 'a@example.com' });
  for (var host of ['web.push.apple.com', 'updates.push.services.mozilla.com', 'wns2-par02p.notify.windows.com', 'jmt17.google.com']) assert.equal(await push.subscribe(u.id, browser('ok', host)), 'new', host);
  var bad = [null, {}, { endpoint: 'x' }, browser('x', 'localhost'), browser('x', '169.254.169.254'), browser('x', 'evilgoogle.com'), browser('x', 'fcm.googleapis.com.evil.example'), browser('x', 'fcm.googleapis.com:8080'),
    Object.assign(browser('x'), { endpoint: 'http://fcm.googleapis.com/x' }), Object.assign(browser('x'), { keys: { p256dh: 'AA', auth: 'AA' } })];
  for (var b of bad) assert.equal(await push.subscribe(u.id, b), 'invalid', JSON.stringify(b));
});

test('the site: turning on sends one greeting, the key is on the page, strangers are refused', async function(t) {
  var x = await setup(t);
  var develop = process.env.develop;
  process.env.develop = 'true';
  var app = express();
  app.set('views', path.join(__dirname, '..', 'views'));
  app.set('view engine', 'pug');
  app.use(require('cookie-parser')('secret'));
  app.get('/test-as/:uid', function(req, res) { users.setSession(res, { id: req.params.uid }); res.send('ok'); });
  app.use(require('../routes/home-account'));
  var server = app.listen(0);
  var base = 'http://localhost:' + server.address().port;
  t.after(function() { server.close(); if (develop === undefined) delete process.env.develop; else process.env.develop = develop; });
  x.db._store.homeUsers = { anna: { name: 'Anna', email: 'a@example.com', avatar: null, lang: 'en' } };
  var cookie = (await fetch(base + '/test-as/anna')).headers.get('set-cookie').split(';')[0];
  function post(url, body, who) { return fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', origin: base, cookie: who || '' }, body: JSON.stringify(body) }); }
  var sub = browser('phone');
  assert.equal((await post('/me/push', sub)).status, 401);
  assert.equal((await post('/me/push', { endpoint: 'https://evil.example' }, cookie)).status, 400);
  assert.equal((await post('/me/push', sub, cookie)).status, 200);
  assert.equal((await post('/me/push', sub, cookie)).status, 200);
  await new Promise(function(r) { setTimeout(r, 50); });
  assert.deepEqual(x.sent.map(function(s) { return s.msg.title; }), ['Notifications are on']);
  assert.ok((await (await fetch(base + '/me', { headers: { cookie: cookie } })).text()).includes('data-key="' + KEYS.publicKey + '"'));
  assert.equal((await post('/me/push/remove', { endpoint: sub.endpoint }, cookie)).status, 200);
  assert.equal((await x.user('anna')).pushDevices, 0);
  push.init({ db: x.db });
  assert.doesNotMatch(await (await fetch(base + '/me', { headers: { cookie: cookie } })).text(), /id="push"/);
});
