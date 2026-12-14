'use strict';
var test = require('node:test');
var assert = require('node:assert/strict');
var data = require('../lib/home-data');
var access = require('../lib/home-access');
var s = require('../lib/home-schedule');
var makeFakeDb = require('./helpers/fake-firestore');

var TZ = 'Asia/Tbilisi';
var NOW = s.localToUtc('2026-12-20', '12:00', TZ);
var ANNA = { id: 'anna', name: 'Анна' };

async function setup(over) {
  var db = makeFakeDb();
  data.init(db);
  var cal = await data.createCalendar('owner', Object.assign({ name: 'Отпуск', startDate: '2026-12-20', endDate: '2026-12-26', tz: TZ }, over), NOW);
  await data.join(cal.id, 'anna', NOW);
  await data.join(cal.id, 'boris', NOW + 1);
  return { db: db, cal: cal };
}
function cat(over) { return Object.assign({ title: 'Покормить кота', note: '', startDate: '2026-12-20', time: '19:00', repeat: 'daily' }, over); }
function at(list, date) { return list.find(function(o) { return o.date === date; }); }

test('calendar input is validated', async function() {
  data.init(makeFakeDb());
  var ok = { name: 'A', startDate: '2026-12-20', endDate: '2026-12-21', tz: TZ };
  var bad = [{ name: ' ' }, { endDate: '2026-12-19' }, { endDate: '2028-01-01' }, { tz: 'Nope/Zone' }, { startDate: 'x' }, { startDate: '2026-11-01', endDate: '2026-11-02' }];
  for (var b of bad) await assert.rejects(data.createCalendar('o', Object.assign({}, ok, b), NOW), { input: true });
});

test('access: owner, guest, stranger', async function() {
  var t = await setup();
  assert.equal((await access.load(t.cal.id, 'owner')).role, 'owner');
  assert.equal((await access.load(t.cal.id, 'anna')).role, 'guest');
  assert.equal(await access.load(t.cal.id, 'stranger'), null);
  assert.equal(await access.load('missing', 'owner'), null);
  assert.equal(await access.load('../x', 'owner'), null);
  assert.equal(access.can('guest', 'complete'), true);
  assert.equal(access.can('guest', 'edit'), false);
  assert.equal(access.can('owner', 'edit'), true);
  assert.equal(access.can(null, 'view'), false);
});

test('a daily chore gets an occurrence per day, without the ones already due', async function() {
  var t = await setup();
  await data.createTask(t.cal, cat({ time: '08:00' }), NOW);
  var occ = await data.listOccurrences(t.cal.id);
  assert.equal(occ.length, 6);
  assert.equal(occ[0].date, '2026-12-21');
  assert.equal(occ[0].nextStep, 'due');
  assert.equal(occ[0].nextNotifyAt, occ[0].dueAt);
});

test('a chore entirely in the past or outside the period is refused and leaves nothing behind', async function() {
  var t = await setup();
  await assert.rejects(data.createTask(t.cal, cat({ repeat: 'once', time: '08:00' }), NOW), { input: true });
  await assert.rejects(data.createTask(t.cal, cat({ startDate: '2026-12-27' }), NOW), { input: true });
  await assert.rejects(data.createTask(t.cal, cat({ assigneeId: 'stranger' }), NOW), { input: true });
  assert.equal((await data.listTasks(t.cal.id)).length, 0);
});

test('assigning one date, then all remaining ones', async function() {
  var t = await setup();
  var task = await data.createTask(t.cal, cat(), NOW);
  var occ = await data.listOccurrences(t.cal.id);
  await data.assign(at(occ, '2026-12-21'), 'anna', false);
  await data.assign(at(occ, '2026-12-23'), 'boris', true);
  var who = (await data.listOccurrences(t.cal.id)).map(function(o) { return o.assigneeId; });
  assert.deepEqual(who, [null, 'anna', null, 'boris', 'boris', 'boris', 'boris']);
  assert.equal((await data.getTask(task.id)).assigneeId, 'boris');
  await assert.rejects(data.assign(occ[0], 'stranger', false), { input: true });
});

test('extending the period adds dates with the default assignee, shortening removes open ones', async function() {
  var t = await setup();
  await data.createTask(t.cal, cat(), NOW);
  await data.assign((await data.listOccurrences(t.cal.id))[0], 'anna', true);
  await data.updateCalendar(t.cal.id, Object.assign({}, t.cal, { endDate: '2026-12-28' }), NOW);
  var occ = await data.listOccurrences(t.cal.id);
  assert.equal(occ.length, 9);
  assert.equal(at(occ, '2026-12-28').assigneeId, 'anna');
  await data.updateCalendar(t.cal.id, Object.assign({}, t.cal, { endDate: '2026-12-22' }), NOW);
  assert.equal((await data.listOccurrences(t.cal.id)).length, 3);
});

test('a new time zone keeps wall-clock time for future occurrences only', async function() {
  var t = await setup();
  await data.createTask(t.cal, cat({ time: '13:00' }), NOW);
  var first = (await data.listOccurrences(t.cal.id))[0];
  var later = s.localToUtc('2026-12-20', '14:00', TZ);
  await data.updateCalendar(t.cal.id, Object.assign({}, t.cal, { tz: 'Europe/Berlin' }), later);
  var occ = await data.listOccurrences(t.cal.id);
  assert.equal(occ[0].dueAt, first.dueAt, 'already due: untouched');
  assert.equal(occ[1].dueAt, s.localToUtc('2026-12-21', '13:00', 'Europe/Berlin'));
  assert.equal(occ[1].nextNotifyAt, occ[1].dueAt);
});

test('a zone change that makes a chore overdue continues from the next future reminder', async function() {
  var t = await setup({ tz: 'Europe/Berlin' });
  await data.createTask(t.cal, cat({ time: '14:00' }), NOW);
  // 12:00 in Tbilisi is 09:00 in Berlin; in Tokyo it is already 17:00, three hours after the deadline
  await data.updateCalendar(t.cal.id, Object.assign({}, t.cal, { tz: 'Asia/Tokyo' }), NOW);
  var o = (await data.listOccurrences(t.cal.id))[0];
  assert.ok(o.dueAt < NOW);
  assert.equal(o.nextStep, 'evening');
  assert.ok(o.nextNotifyAt > NOW);
});

test('editing a chore changes future dates and keeps done ones and assignees', async function() {
  var t = await setup();
  var task = await data.createTask(t.cal, cat(), NOW);
  var occ = await data.listOccurrences(t.cal.id);
  await data.setDone(at(occ, '2026-12-21').id, true, ANNA, TZ, s.localToUtc('2026-12-21', '08:00', TZ));
  await data.assign(at(occ, '2026-12-22'), 'boris', false);
  await data.updateTask(t.cal, task.id, cat({ title: 'Кот и вода', time: '20:00' }), NOW);
  occ = await data.listOccurrences(t.cal.id);
  assert.equal(at(occ, '2026-12-21').title, 'Покормить кота');
  assert.equal(at(occ, '2026-12-22').title, 'Кот и вода');
  assert.equal(at(occ, '2026-12-22').assigneeId, 'boris');
  assert.equal(at(occ, '2026-12-22').dueAt, s.localToUtc('2026-12-22', '20:00', TZ));
  assert.equal(await data.updateTask({ id: 'other' }, task.id, cat(), NOW), null);
});

test('done is idempotent and can be undone', async function() {
  var t = await setup();
  await data.createTask(t.cal, cat(), NOW);
  var id = (await data.listOccurrences(t.cal.id))[0].id;
  await data.setDone(id, true, ANNA, TZ, NOW);
  var again = await data.setDone(id, true, { id: 'boris', name: 'Борис' }, TZ, NOW + 5);
  assert.equal(again.doneByName, 'Анна');
  assert.equal(again.nextNotifyAt, null);
  var due = again.dueAt;
  var open = await data.setDone(id, false, ANNA, TZ, due + 20 * 60000);
  assert.equal(open.status, 'open');
  assert.equal(open.nextStep, 'h1');
  assert.equal(await data.setDone('missing', true, ANNA, TZ, NOW), null);
});

test('a chore of a later day cannot be done ahead, its own day is counted in the calendar zone', async function() {
  var t = await setup();
  await data.createTask(t.cal, cat(), NOW);
  var id = at(await data.listOccurrences(t.cal.id), '2026-12-21').id;
  // 23:59 at home the day before, though it is already the 21st in Tokyo
  await assert.rejects(data.setDone(id, true, ANNA, TZ, s.localToUtc('2026-12-20', '23:59', TZ)), { input: true });
  assert.equal((await data.getOccurrence(id)).status, 'open');
  // any time of its own day is fine, the deadline does not matter
  var early = s.localToUtc('2026-12-21', '00:01', TZ);
  assert.equal((await data.setDone(id, true, ANNA, TZ, early)).status, 'done');
  // a mark made before this rule existed can still be taken back
  assert.equal((await data.setDone(id, false, ANNA, TZ, NOW)).status, 'open');
});

test('the owner can take a chore too, a stranger cannot get one', async function() {
  var t = await setup();
  await data.createTask(t.cal, cat({ assigneeId: 'owner' }), NOW);
  var occ = await data.listOccurrences(t.cal.id);
  assert.equal(occ[0].assigneeId, 'owner');
  await data.assign(occ[0], 'anna', false);
  await data.assign(occ[1], 'owner', true);
  occ = await data.listOccurrences(t.cal.id);
  assert.deepEqual([occ[0].assigneeId, occ[1].assigneeId, occ[2].assigneeId], ['anna', 'owner', 'owner']);
  await assert.rejects(data.assign(occ[0], 'stranger', false), { input: true });
  await assert.rejects(data.createTask(t.cal, cat({ assigneeId: 'stranger' }), NOW), { input: true });
});

test('taking a free chore: one date or all free ones, never somebody else\'s', async function() {
  var x = await setup();
  await data.createTask(x.cal, cat(), NOW);
  async function list() { return data.listOccurrences(x.cal.id); }
  await data.assign(at(await list(), '2026-12-23'), 'boris', false);
  await data.take(at(await list(), '2026-12-20'), 'anna', false);
  assert.deepEqual((await list()).map(function(o) { return o.assigneeId; }), ['anna', null, null, 'boris', null, null, null]);
  await data.take(at(await list(), '2026-12-21'), 'anna', true);
  assert.deepEqual((await list()).map(function(o) { return o.assigneeId; }), ['anna', 'anna', 'anna', 'boris', 'anna', 'anna', 'anna']);
  await assert.rejects(data.take(at(await list(), '2026-12-23'), 'anna', false), { input: true });
  await assert.rejects(data.take(at(await list(), '2026-12-20'), 'boris', true), { input: true });
  await assert.rejects(data.take(at(await list(), '2026-12-20'), 'stranger', false), { input: true });
  assert.equal(access.can('guest', 'take'), true);
  assert.equal(access.can(null, 'take'), false);
});

test('two guests taking a chore at once: one gets it', async function() {
  var x = await setup();
  await data.createTask(x.cal, cat({ repeat: 'once' }), NOW);
  var occ = (await data.listOccurrences(x.cal.id))[0];
  var r = await Promise.allSettled([data.take(occ, 'anna', true), data.take(occ, 'boris', true)]);
  assert.deepEqual(r.map(function(i) { return i.status; }).sort(), ['fulfilled', 'rejected']);
  await data.setDone(occ.id, true, ANNA, TZ, NOW);
  await assert.rejects(data.take(occ, 'anna', false), { input: true });
});

test('deleted dates do not come back after an edit', async function() {
  var t = await setup();
  var task = await data.createTask(t.cal, cat(), NOW);
  var occ = await data.listOccurrences(t.cal.id);
  await data.deleteOccurrence(at(occ, '2026-12-22'), 'one');
  await data.deleteOccurrence(at(occ, '2026-12-25'), 'following');
  await data.updateTask(t.cal, task.id, cat({ time: '18:00' }), NOW);
  var dates = (await data.listOccurrences(t.cal.id)).map(function(o) { return o.date; });
  assert.deepEqual(dates, ['2026-12-20', '2026-12-21', '2026-12-23', '2026-12-24']);
  await data.deleteOccurrence(at(await data.listOccurrences(t.cal.id), '2026-12-20'), 'following');
  assert.equal(await data.getTask(task.id), null);
});

test('removing a guest unassigns open chores; deleting a calendar removes everything', async function() {
  var t = await setup();
  await data.createTask(t.cal, cat({ assigneeId: 'anna' }), NOW);
  var occ = await data.listOccurrences(t.cal.id);
  assert.equal(occ[0].assigneeId, 'anna');
  await data.setDone(occ[0].id, true, ANNA, TZ, NOW);
  await data.removeMember(t.cal.id, 'anna');
  occ = await data.listOccurrences(t.cal.id);
  assert.equal(occ[0].assigneeId, 'anna');
  assert.equal(occ[1].assigneeId, null);
  assert.equal((await data.listMembers(t.cal.id)).length, 1);
  await data.deleteCalendar(t.cal.id);
  ['homeCalendars', 'homeMembers', 'homeTasks', 'homeOccurrences'].forEach(function(c) {
    assert.deepEqual(Object.keys(t.db._store[c]), [], c);
  });
});

test('invite: joining twice is harmless, a rotated link stops working', async function() {
  var t = await setup();
  await data.join(t.cal.id, 'anna', NOW);
  assert.equal((await data.listMembers(t.cal.id)).length, 2);
  assert.equal((await data.getByInvite(t.cal.inviteToken)).id, t.cal.id);
  var fresh = await data.rotateInvite(t.cal.id);
  assert.equal(await data.getByInvite(t.cal.inviteToken), null);
  assert.equal((await data.getByInvite(fresh)).id, t.cal.id);
  assert.equal((await data.listForUser('anna'))[0].role, 'guest');
  assert.equal(await data.isUserIdle('anna'), false);
  assert.equal(await data.isUserIdle('nobody'), true);
});
