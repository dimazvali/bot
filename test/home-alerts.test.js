'use strict';
var test = require('node:test');
var assert = require('node:assert/strict');
var path = require('path');
var express = require('express');
var data = require('../lib/home-data');
var users = require('../lib/home-users');
var bot = require('../lib/home-bot');
var alerts = require('../lib/home-alerts');
var makeFakeDb = require('./helpers/fake-firestore');

var DAY = new Date().toISOString().slice(0, 10);

// The real routes on a fake database; Telegram is replaced at the edge.
async function serve(t, api) {
  data.init(makeFakeDb());
  users.init(makeFakeDb());
  var before = { develop: process.env.develop, chat: process.env.HOME_ADMIN_CHAT_ID };
  process.env.develop = 'true';
  process.env.HOME_ADMIN_CHAT_ID = '42';
  await bot.init({ token: 'T', name: 'home_bot', api: api });
  alerts.init({ on: true });
  var app = express();
  app.set('views', path.join(__dirname, '..', 'views'));
  app.set('view engine', 'pug');
  app.use(require('cookie-parser')('secret'));
  app.use(express.urlencoded({ extended: false }));
  app.get('/test-as/:uid', function(req, res) { users.setSession(res, { id: req.params.uid }); res.send('ok'); });
  app.use(require('../routes/home-account'));
  app.use(require('../routes/home-pages'));
  var server = app.listen(0);
  var base = 'http://localhost:' + server.address().port;
  t.after(function() {
    server.close();
    alerts.init({ on: false });
    if (before.develop === undefined) delete process.env.develop; else process.env.develop = before.develop;
    if (before.chat === undefined) delete process.env.HOME_ADMIN_CHAT_ID; else process.env.HOME_ADMIN_CHAT_ID = before.chat;
  });
  async function post(url, body, cookie) {
    return fetch(base + url, { method: 'POST', redirect: 'manual', body: new URLSearchParams(body), headers: { origin: base, cookie: cookie || '' } });
  }
  return {
    post: post,
    signIn: async function(email) {
      var r = await users.issueEmail(email, {});
      return post('/auth/magic', { token: r.link });
    },
    session: async function(uid) { return (await fetch(base + '/test-as/' + uid)).headers.get('set-cookie').split(';')[0]; },
  };
}

test('a new account is reported once, the next sign-in is not', async function(t) {
  var sent = [];
  var s = await serve(t, async function(method, p) { if (method === 'sendMessage') sent.push(p); return {}; });
  assert.equal((await s.signIn('anna@example.com')).status, 302);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].chat_id, '42');
  assert.match(sent[0].text, /новый пользователь<\/b>\nanna@example\.com\nВход: почта/);
  assert.match(sent[0].reply_markup.inline_keyboard[0][0].url, /\/admin\/users$/);
  await users.login({ kind: 'telegram', id: '1', name: 'Борис' });
  var again = await users.login({ kind: 'email', email: 'anna@example.com' });
  assert.equal(again.isNew, undefined);
});

test('a new calendar is reported with its owner, a rejected form is not', async function(t) {
  var sent = [];
  var s = await serve(t, async function(method, p) { if (method === 'sendMessage') sent.push(p); return {}; });
  var owner = await users.login({ kind: 'telegram', id: '1', name: 'Анна', username: 'anna' });
  var cookie = await s.session(owner.id);
  assert.equal((await s.post('/new', { name: '', startDate: DAY, endDate: DAY, tz: 'UTC' }, cookie)).status, 400);
  assert.equal(sent.length, 0);
  var r = await s.post('/new', { name: 'Отпуск <3', startDate: DAY, endDate: DAY, tz: 'UTC' }, cookie);
  assert.equal(r.status, 302);
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /новый календарь<\/b>\nОтпуск &lt;3\n.*\nВладелец: Анна, @anna$/);
  assert.equal(new URL(sent[0].reply_markup.inline_keyboard[0][0].url).pathname, '/admin' + r.headers.get('location').replace('#guests', ''));
});

test('Telegram being down does not break a sign-in, and a local copy is silent', async function(t) {
  var calls = 0;
  var s = await serve(t, async function() { calls++; throw new Error('down'); });
  var r = await s.signIn('anna@example.com');
  assert.equal(r.status, 302);
  assert.match(String(r.headers.get('set-cookie')), /homeUser=/);
  assert.equal(calls, 1);
  alerts.init({ on: false });
  await s.signIn('boris@example.com');
  assert.equal(calls, 1);
});
