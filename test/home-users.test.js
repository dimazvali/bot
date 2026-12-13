'use strict';
var test = require('node:test');
var assert = require('node:assert/strict');
var users = require('../lib/home-users');
var makeFakeDb = require('./helpers/fake-firestore');

var T0 = 1800000000000;
var MIN = 60000;
var GOOGLE = { kind: 'google', sub: 'g1', email: 'Anna@Example.com', name: 'Анна', picture: 'p' };
var TG = { kind: 'telegram', id: '42', name: 'Аня', username: 'anna' };
async function yes() { return true; }
async function no() { return false; }
function fresh() { var db = makeFakeDb(); users.init(db); return db; }

test('each way creates an account once and finds it again', async function() {
  fresh();
  for (var id of [GOOGLE, { kind: 'email', email: 'b@example.com' }, TG]) {
    var a = await users.login(id, T0);
    var b = await users.login(id, T0 + 1);
    assert.equal(a.id, b.id);
    assert.equal(b.lastLoginAt, T0 + 1);
  }
});

test('Google and email with the same address are one account', async function() {
  fresh();
  var byEmail = await users.login({ kind: 'email', email: 'anna@example.com' }, T0);
  var byGoogle = await users.login(GOOGLE, T0);
  assert.equal(byGoogle.id, byEmail.id);
  assert.equal(byGoogle.name, 'Анна');
  assert.deepEqual(users.methods(byGoogle), ['google', 'email']);
});

test('email code: works once, only for its request', async function() {
  fresh();
  var r = await users.issueEmail('Anna@Example.com', { next: '/join/x' }, T0);
  assert.match(r.code, /^\d{6}$/);
  var wrong = r.code === '000000' ? '111111' : '000000';
  assert.equal((await users.redeemEmailCode(r.id, wrong, null, T0)).reason, 'code');
  var ok = await users.redeemEmailCode(r.id, r.code.slice(0, 3) + ' ' + r.code.slice(3), null, T0);
  assert.deepEqual([ok.ok, ok.email, ok.next], [true, 'anna@example.com', '/join/x']);
  assert.equal((await users.redeemEmailCode(r.id, r.code, null, T0)).reason, 'expired');
});

test('email link: needs the secret, the request id alone is not enough', async function() {
  fresh();
  var r = await users.issueEmail('a@example.com', {}, T0);
  assert.equal((await users.redeemEmailLink(r.id, null, T0)).ok, false);
  assert.equal((await users.redeemEmailLink(r.id + '.nope', null, T0)).ok, false);
  assert.equal((await users.redeemEmailLink(r.link, null, T0)).ok, true);
});

test('email: expiry, five attempts, sending limits', async function() {
  fresh();
  var r = await users.issueEmail('a@example.com', {}, T0);
  assert.equal((await users.redeemEmailLink(r.link, null, T0 + 16 * MIN)).reason, 'expired');
  for (var i = 0; i < 5; i++) await users.redeemEmailCode(r.id, 'x', null, T0);
  assert.equal((await users.redeemEmailCode(r.id, r.code, null, T0)).reason, 'attempts');
  assert.equal((await users.issueEmail('a@example.com', {}, T0 + 30000)).limited, true);
  for (var n = 1; n < 5; n++) assert.ok((await users.issueEmail('a@example.com', {}, T0 + n * 2 * MIN)).id);
  assert.equal((await users.issueEmail('a@example.com', {}, T0 + 20 * MIN)).limited, true);
  assert.ok((await users.issueEmail('a@example.com', {}, T0 + 90 * MIN)).id);
  assert.equal((await users.issueEmail('not an email', {}, T0)).invalid, true);
});

test('Telegram: pending until confirmed, collected once', async function() {
  fresh();
  var r = await users.issueTelegram({ next: '/c/1' }, T0);
  assert.match(r.checkCode, /^\d\d$/);
  assert.equal((await users.claimTelegram(r.id, null, T0)).status, 'pending');
  assert.equal(await users.confirmTelegram(r.id, { id: 42, first_name: 'Аня', username: 'anna' }, T0), true);
  assert.equal(await users.confirmTelegram(r.id, { id: 43, first_name: 'Чужой' }, T0), false);
  var ok = await users.claimTelegram(r.id, null, T0);
  assert.deepEqual([ok.status, ok.identity.id, ok.identity.name, ok.next], ['ok', '42', 'Аня', '/c/1']);
  assert.equal((await users.claimTelegram(r.id, null, T0)).status, 'expired');
  var late = await users.issueTelegram({}, T0);
  assert.equal(await users.confirmTelegram(late.id, { id: 42 }, T0 + 11 * MIN), false);
});

test('a linking request is finished only by the session that started it', async function() {
  fresh();
  var e = await users.issueEmail('a@example.com', { purpose: 'link', uid: 'me' }, T0);
  assert.equal((await users.redeemEmailLink(e.link, 'other', T0)).reason, 'session');
  assert.equal((await users.redeemEmailLink(e.link, 'me', T0)).ok, true);
  var t = await users.issueTelegram({ purpose: 'link', uid: 'me' }, T0);
  await users.confirmTelegram(t.id, { id: 42 }, T0);
  assert.equal((await users.claimTelegram(t.id, null, T0)).status, 'expired');
  assert.equal((await users.claimTelegram(t.id, 'me', T0)).status, 'ok');
});

test('link: free, taken by a used account, taken by an idle one', async function() {
  fresh();
  var me = await users.login(GOOGLE, T0);
  var linked = await users.link(me.id, TG, no);
  assert.equal(linked.user.tgUserId, '42');
  assert.equal(linked.user.name, 'Анна');

  var other = await users.login({ kind: 'telegram', id: '77', name: 'Б' }, T0);
  assert.equal((await users.link(me.id, { kind: 'telegram', id: '77' }, no)).reason, 'taken');
  assert.ok(await users.getUserById(other.id));
  assert.equal((await users.link(me.id, { kind: 'telegram', id: '77' }, yes)).ok, true);
  assert.equal(await users.getUserById(other.id), null);
});

test('unlink keeps at least one way in, and a removed address does not return', async function() {
  fresh();
  var u = await users.login(GOOGLE, T0);
  assert.equal((await users.unlink(u.id, 'email')).ok, true);
  assert.equal((await users.login(GOOGLE, T0)).email, null);
  assert.equal((await users.unlink(u.id, 'google')).reason, 'last');
  assert.equal((await users.unlink(u.id, 'constructor')).ok, false);
});

test('cleanup removes only old requests', async function() {
  var db = fresh();
  await users.issueTelegram({}, T0);
  await users.issueTelegram({}, T0 + 47 * 60 * MIN);
  await users.cleanupTokens(T0 + 48 * 60 * MIN);
  assert.equal(Object.keys(db._store.homeLoginTokens).length, 1);
});
