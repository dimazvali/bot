'use strict';
var test = require('node:test');
var assert = require('node:assert/strict');
var data = require('../lib/home-data');
var users = require('../lib/home-users');
var bot = require('../lib/home-bot');
var mailer = require('../lib/home-mailer');
var reminders = require('../lib/home-reminders');
var s = require('../lib/home-schedule');
var makeFakeDb = require('./helpers/fake-firestore');

var TZ = 'Asia/Tbilisi';
var MIN = 60000;
var NOW = s.localToUtc('2026-12-20', '07:00', TZ);
var DUE = s.localToUtc('2026-12-20', '08:00', TZ);

// Telegram and mail are replaced at the edge: everything in between is the real code.
async function setup(t, opts) {
  opts = opts || {};
  var db = makeFakeDb();
  data.init(db);
  users.init(db);
  var tg = [];
  var mail = [];
  await bot.init({ token: 'T', name: 'home_bot', api: async function(method, p) {
    if (opts.tgError && method === 'sendMessage') throw opts.tgError;
    tg.push(Object.assign({ method: method }, p));
    return {};
  } });
  mailer.sendReminder = async function(to, msg) { mail.push({ to: to, msg: msg }); return true; };
  var owner = await users.login({ kind: 'email', email: 'owner@example.com' }, NOW);
  var anna = await users.login({ kind: 'telegram', id: '1', name: 'Анна' }, NOW);
  var boris = await users.login({ kind: 'telegram', id: '2', name: 'Борис' }, NOW);
  var cal = await data.createCalendar(owner.id, { name: 'Отпуск', startDate: '2026-12-20', endDate: '2026-12-26', tz: TZ }, NOW);
  if (!opts.noGuests) { await data.join(cal.id, anna.id, NOW); await data.join(cal.id, boris.id, NOW + 1); }
  await data.createTask(cal, { title: 'Кот <3', note: 'Корм слева', startDate: '2026-12-20', time: '08:00', repeat: 'once', assigneeId: opts.noGuests || opts.unassigned ? null : anna.id }, NOW);
  return { db: db, tg: tg, mail: mail, owner: owner, anna: anna, boris: boris, cal: cal, occ: (await data.listOccurrences(cal.id))[0] };
}

test('the assignee hears at the deadline, +15, +60 and 21:00, the owner next morning', async function(t) {
  var x = await setup(t);
  for (var now = NOW; now <= DUE + 30 * 60 * MIN; now += MIN) await reminders.tick(now);
  assert.deepEqual(x.tg.map(function(m) { return m.chat_id; }), ['1', '1', '1', '1']);
  assert.match(x.tg[0].text, /^<b>Пора: Кот &lt;3<\/b>/);
  assert.match(x.tg[3].text, /конца дня/);
  assert.equal(x.mail.length, 1);
  assert.equal(x.mail[0].to, 'owner@example.com');
  assert.match(x.mail[0].msg.text, /Кот <3, 20 декабря 08:00 \(Анна\)/);
});

test('simultaneous ticks do not send twice, and downtime sends only the latest step', async function(t) {
  var x = await setup(t);
  await Promise.all([reminders.tick(DUE + 90 * MIN), reminders.tick(DUE + 90 * MIN)]);
  assert.equal(x.tg.length, 1);
  assert.match(x.tg[0].text, /Прошёл час/);
});

test('a done chore stays silent', async function(t) {
  var x = await setup(t);
  await data.setDone(x.occ.id, true, x.anna, TZ, NOW);
  await reminders.tick(DUE + 48 * 60 * MIN);
  assert.equal(x.tg.length + x.mail.length, 0);
});

test('unassigned: every guest; nobody joined: the owner', async function(t) {
  var x = await setup(t, { unassigned: true });
  await reminders.tick(DUE);
  assert.deepEqual(x.tg.map(function(m) { return m.chat_id; }).sort(), ['1', '2']);
  var y = await setup(t, { noGuests: true });
  await reminders.tick(DUE);
  assert.equal(y.mail[0].to, 'owner@example.com');
});

test('a blocked bot falls back to email and is remembered; writing to the bot restores it', async function(t) {
  var blocked = new Error('403');
  blocked.response = { status: 403 };
  var x = await setup(t, { tgError: blocked });
  await users.link(x.anna.id, { kind: 'email', email: 'anna@example.com' }, async function() { return false; });
  await reminders.tick(DUE);
  assert.equal(x.mail[0].to, 'anna@example.com');
  assert.equal((await users.getUserById(x.anna.id)).tgBlocked, true);
  await bot.handleUpdate({ message: { chat: { id: 1, type: 'private' }, from: { id: 1 }, text: 'привет' } });
  assert.equal((await users.getUserById(x.anna.id)).tgBlocked, false);
});

test('one summary per calendar, however many chores were missed', async function(t) {
  var x = await setup(t);
  await data.createTask(x.cal, { title: 'Цветы', startDate: '2026-12-20', time: '10:00', repeat: 'once' }, NOW);
  await reminders.tick(s.localToUtc('2026-12-21', '09:00', TZ));
  assert.equal(x.mail.length, 1);
  assert.match(x.mail[0].msg.title, /дела: 2/);
  assert.match(x.mail[0].msg.text, /Цветы.*не назначено/);
});

// The owner reads Telegram here: the report never goes by mail.
async function withTgOwner(x, opts) {
  var owner = await users.login({ kind: 'telegram', id: '9', name: 'Хозяйка' }, NOW);
  var cal = await data.createCalendar(owner.id, { name: 'Дача', startDate: '2026-12-20', endDate: '2026-12-26', tz: TZ }, NOW);
  await data.join(cal.id, x.anna.id, NOW);
  if (opts && opts.quiet) cal = await data.updateCalendar(cal.id, Object.assign({}, cal, { notifyDone: false }), NOW);
  await data.createTask(cal, { title: 'Цветы', startDate: '2026-12-20', time: '20:00', repeat: 'once', assigneeId: x.anna.id }, NOW);
  return { owner: owner, cal: cal, occ: (await data.listOccurrences(cal.id))[0] };
}
function toOwner(x) { return x.tg.filter(function(m) { return m.chat_id === '9'; }); }

test('the owner hears about a done chore once, two minutes later, together with its photo', async function(t) {
  var photos = require('../lib/home-photos');
  var sharp = require('sharp');
  var x = await setup(t);
  photos.init(x.db);
  var y = await withTgOwner(x);
  var at = NOW + 10 * MIN;
  await data.setDone(y.occ.id, true, x.anna, TZ, at);
  await photos.add(await data.getOccurrence(y.occ.id), x.anna.id, await sharp({ create: { width: 900, height: 600, channels: 3, background: '#3a5' } }).jpeg().toBuffer(), TZ, at + MIN);
  await reminders.tick(at + 2 * MIN);
  assert.equal(toOwner(x).length, 0); // the photo moved the report on
  await reminders.tick(at + 3 * MIN);
  await reminders.tick(at + 10 * MIN);
  var sent = toOwner(x);
  assert.deepEqual(sent.map(function(m) { return m.method; }), ['sendPhoto']);
  assert.ok(Buffer.isBuffer(sent[0].photo));
  assert.match(sent[0].caption, /^<b>Сделано: Цветы<\/b>\nВыполнено: Анна, 07:10\nФото: 1\nДача$/);
  assert.deepEqual(sent[0].reply_markup.inline_keyboard[0].map(function(b) { return b.text; }), ['Открыть']);
  assert.equal(x.mail.length, 0);
});

test('no report when the mark is taken back in time, when the owner did it, or when it is switched off', async function(t) {
  var x = await setup(t);
  var y = await withTgOwner(x);
  await data.setDone(y.occ.id, true, x.anna, TZ, NOW);
  await data.setDone(y.occ.id, false, x.anna, TZ, NOW + MIN);
  await reminders.tick(NOW + 5 * MIN);
  await data.setDone(y.occ.id, true, y.owner, TZ, NOW + 6 * MIN);
  await reminders.tick(NOW + 10 * MIN);
  assert.equal(toOwner(x).length, 0);
  var z = await withTgOwner(x, { quiet: true });
  await data.setDone(z.occ.id, true, x.anna, TZ, NOW);
  await reminders.tick(NOW + 5 * MIN);
  assert.equal(toOwner(x).length, 0);
  assert.equal((await data.getOccurrence(z.occ.id)).reportAt, null);
});

function press(data, id, name) {
  return { callback_query: { id: 'q', data: data, from: { id: id, first_name: name }, message: { message_id: 5, chat: { id: id } } } };
}

test('the Telegram button marks the chore for participants only', async function(t) {
  var x = await setup(t);
  await users.login({ kind: 'telegram', id: '99', name: 'Чужой' }, NOW);
  await bot.handleUpdate(press('done:' + x.occ.id, 99, 'Чужой'));
  assert.equal((await data.getOccurrence(x.occ.id)).status, 'open');
  // the bot reads the clock: the evening before it refuses, on the day it agrees
  t.mock.timers.enable({ apis: ['Date'], now: s.localToUtc('2026-12-19', '23:00', TZ) });
  await bot.handleUpdate(press('done:' + x.occ.id, 2, 'Борис'));
  assert.equal((await data.getOccurrence(x.occ.id)).status, 'open');
  assert.match(x.tg[x.tg.length - 1].text, /на другой день/);
  t.mock.timers.setTime(DUE);
  await bot.handleUpdate(press('done:' + x.occ.id, 2, 'Борис'));
  var occ = await data.getOccurrence(x.occ.id);
  assert.deepEqual([occ.status, occ.doneByName], ['done', 'Борис']);
  assert.match(x.tg[x.tg.length - 1].text, /Выполнено: Борис/);
});

test('bot sign-in: Start only asks, the button confirms', async function(t) {
  var x = await setup(t);
  var r = await users.issueTelegram({});
  await bot.handleUpdate({ message: { chat: { id: 5, type: 'private' }, from: { id: 5 }, text: '/start login_' + r.id } });
  assert.match(x.tg[0].text, new RegExp('<b>' + r.checkCode + '</b>'));
  assert.equal((await users.claimTelegram(r.id)).status, 'pending');
  await bot.handleUpdate(press('login:' + r.id, 5, 'Гость'));
  assert.equal((await users.claimTelegram(r.id)).identity.name, 'Гость');
});

test('inside a shared bot: only updates with the secret are trusted, the webhook address is kept', async function(t) {
  var x = await setup(t);
  var calls = [];
  await bot.init({ token: 'T', name: 'big_bot', shared: true, webhook: true, api: async function(method, p) {
    calls.push(Object.assign({ method: method }, p));
    return method === 'getWebhookInfo' ? { url: 'https://big.example/hook' } : {};
  } });
  t.after(function() { return bot.init({ token: null }); });
  var set = calls.find(function(c) { return c.method === 'setWebhook'; });
  assert.deepEqual([set.url, set.secret_token], ['https://big.example/hook', bot.webhookSecret()]);

  // whoever else sets this webhook must keep the secret: without it sign-in by Telegram dies
  assert.deepEqual(bot.hookFor('https://big.example/hook'), { url: 'https://big.example/hook', secret_token: bot.webhookSecret() });

  var settle = function() { return new Promise(function(r) { setTimeout(r, 30); }); };
  var r = await users.issueTelegram({});
  // a forged press must neither sign anybody in nor reach the other bot's handlers
  assert.equal(bot.takeShared(press('login:' + r.id, 1, 'Анна'), undefined), true);
  assert.equal(bot.takeShared(press('login:' + r.id, 1, 'Анна'), 'guess'), true);
  await settle();
  assert.equal((await users.claimTelegram(r.id)).status, 'pending');
  assert.equal(bot.takeShared(press('login:' + r.id, 1, 'Анна'), bot.webhookSecret()), true);
  await settle();
  assert.equal((await users.claimTelegram(r.id)).identity.name, 'Анна');

  // everything else stays with the other bot, but a message means the bot is not blocked any more
  await users.setTgBlocked(x.anna.id, true);
  assert.equal(bot.takeShared(press('tour_1', 1, 'Анна'), bot.webhookSecret()), false);
  assert.equal(bot.takeShared({ message: { chat: { id: 1, type: 'private' }, from: { id: 1 }, text: '/start' } }, bot.webhookSecret()), false);
  await settle();
  assert.equal((await users.getUserById(x.anna.id)).tgBlocked, false);
});

test('everybody is addressed in their own language', async function(t) {
  var x = await setup(t);
  await users.setLang(x.anna.id, 'en');
  await users.setLang(x.owner.id, 'en');
  await reminders.tick(DUE);
  assert.match(x.tg[0].text, /^<b>It’s time: Кот &lt;3<\/b>\nDue: 20 December, 08:00/);
  assert.deepEqual(x.tg[0].reply_markup.inline_keyboard[0].map(function(b) { return b.text; }), ['✅ Done', 'Open']);
  await reminders.tick(s.localToUtc('2026-12-21', '09:00', TZ));
  assert.equal(x.mail[0].msg.title, 'Left undone: Кот <3');
  // signing in: the language of the site wins over the one of the app
  var r = await users.issueTelegram({ lang: 'en' });
  await bot.handleUpdate({ message: { chat: { id: 7, type: 'private' }, from: { id: 7, language_code: 'ru' }, text: '/start login_' + r.id } });
  assert.match(x.tg[x.tg.length - 1].text, /^Sign in to Home Chores\?/);
});

test('nobody sets the webhook of the shared bot past hookFor()', function() {
  var fs = require('fs');
  var path = require('path');
  ['dimazvali.js', 'dimazvali-console.js'].forEach(function(f) {
    fs.readFileSync(path.join(__dirname, '../routes', f), 'utf8').split(/\r?\n/).forEach(function(line) {
      if (/setwebhook/i.test(line) && !/^\s*\/\//.test(line)) assert.match(line, /hookFor\(/, f);
    });
  });
});
