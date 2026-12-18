'use strict';
// Firestore layer of home.dimazvali.com: calendars, guests, chores and their dated occurrences.
// Queries filter on a single field and narrow down in memory, so no composite indexes are needed.
// Access rules live in lib/home-access.js; callers check them before calling anything here.
var crypto = require('crypto');
var schedule = require('./home-schedule');

var _db = null;
function init(db) { _db = db; }

function calendars() { return _db.collection('homeCalendars'); }
function members() { return _db.collection('homeMembers'); }
function tasks() { return _db.collection('homeTasks'); }
function occurrences() { return _db.collection('homeOccurrences'); }
function photos() { return _db.collection('homePhotos'); } // the pictures themselves, see lib/home-photos.js

var LIMITS = { calendars: 50, members: 30, tasks: 100, name: 80, title: 120, note: 1000, photos: 6 };
// The owner hears about a done chore this long after the last change to it: time to take it back or
// to add a photo, so one message carries everything.
var REPORT_DELAY = 2 * 60000;
var REPEATS = ['once', 'daily', 'weekly'];

// A mistake the user can fix; routes show its message as is.
function inputError(message) {
  var e = new Error(message);
  e.input = true;
  return e;
}

function withId(doc) { return doc.exists ? Object.assign({ id: doc.id }, doc.data()) : null; }
function isId(id) { return typeof id === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(id); }

async function getDoc(col, id) { return isId(id) ? withId(await col.doc(id).get()) : null; }

async function findBy(col, field, value) {
  var snap = await col.where(field, '==', value).get();
  return snap.docs.map(withId);
}

// ops: [(batch) => void]; Firestore allows 500 writes per batch
async function commitAll(ops) {
  for (var i = 0; i < ops.length; i += 400) {
    var batch = _db.batch();
    ops.slice(i, i + 400).forEach(function(op) { op(batch); });
    await batch.commit();
  }
}

function text(v, max) { return String(v == null ? '' : v).trim().slice(0, max); }
function newToken() { return crypto.randomBytes(16).toString('hex'); }

// ---------------- calendars ----------------
function cleanCalendar(input) {
  var cal = { name: text(input.name, LIMITS.name), startDate: input.startDate, endDate: input.endDate, tz: input.tz };
  if (!cal.name) throw inputError('Напишите название, например «Отпуск в январе».');
  if (!schedule.isValidDate(cal.startDate) || !schedule.isValidDate(cal.endDate)) throw inputError('Укажите даты начала и конца.');
  if (cal.endDate < cal.startDate) throw inputError('Конец не может быть раньше начала.');
  if (schedule.daysBetween(cal.startDate, cal.endDate) >= schedule.MAX_DAYS) throw inputError('Период не может быть длиннее 366 дней.');
  if (!schedule.isValidTz(cal.tz)) throw inputError('Выберите часовой пояс из списка.');
  return cal;
}

async function createCalendar(ownerId, input, now) {
  var cal = cleanCalendar(input);
  now = now || Date.now();
  if (cal.endDate < schedule.localDate(now, cal.tz)) throw inputError('Этот период уже закончился.');
  if ((await findBy(calendars(), 'ownerId', ownerId)).length >= LIMITS.calendars) throw inputError('Слишком много календарей. Удалите старые.');
  var ref = await calendars().add(Object.assign(cal, { ownerId: ownerId, inviteToken: newToken(), notifyDone: true, createdAt: now }));
  return getCalendar(ref.id);
}

function getCalendar(id) { return getDoc(calendars(), id); }

async function getByInvite(token) {
  if (!/^[a-f0-9]{32}$/.test(String(token || ''))) return null;
  return (await findBy(calendars(), 'inviteToken', token))[0] || null;
}

// → [{ ...calendar, role }], the latest period first
async function listForUser(uid) {
  var owned = await findBy(calendars(), 'ownerId', uid);
  var mine = await findBy(members(), 'uid', uid);
  var joined = (await Promise.all(mine.map(function(m) { return getCalendar(m.calendarId); }))).filter(Boolean);
  return owned.map(function(c) { return Object.assign(c, { role: 'owner' }); })
    .concat(joined.map(function(c) { return Object.assign(c, { role: 'guest' }); }))
    .sort(function(a, b) { return a.startDate < b.startDate ? 1 : -1; });
}

// Wall-clock times survive a change of zone; see syncOps for what is recomputed.
async function updateCalendar(id, input, now) {
  now = now || Date.now();
  var patch = cleanCalendar(input);
  // a checkbox of the settings form: sent as "on" when ticked, not sent at all otherwise
  patch.notifyDone = input.notifyDone === 'on' || input.notifyDone === true;
  var cal = Object.assign({}, await getCalendar(id), patch);
  var all = await listTasks(id);
  var occs = await listOccurrences(id);
  var ops = [function(b) { b.update(calendars().doc(id), patch); }];
  all.forEach(function(task) {
    ops = ops.concat(syncOps(cal, task, occs.filter(function(o) { return o.taskId === task.id; }), now));
  });
  await commitAll(ops);
  return cal;
}

async function rotateInvite(id) {
  var token = newToken();
  await calendars().doc(id).update({ inviteToken: token });
  return token;
}

async function deleteCalendar(id) {
  var cols = [photos(), occurrences(), tasks(), members()];
  var ops = [];
  for (var i = 0; i < cols.length; i++) {
    (await findBy(cols[i], 'calendarId', id)).forEach(function(d) {
      ops.push(function(b) { b.delete(this.doc(d.id)); }.bind(cols[i]));
    });
  }
  await commitAll(ops);
  await calendars().doc(id).delete();
}

// ---------------- guests ----------------
function memberId(calendarId, uid) { return calendarId + '_' + uid; }
function getMember(calendarId, uid) { return getDoc(members(), memberId(calendarId, uid)); }

// A chore can go to any guest or to the owner.
async function checkAssignee(calendarId, uid) {
  if (await getMember(calendarId, uid)) return;
  var cal = await getCalendar(calendarId);
  if (!cal || cal.ownerId !== uid) throw inputError('Этого человека больше нет в календаре.');
}

async function listMembers(calendarId) {
  var list = await findBy(members(), 'calendarId', calendarId);
  return list.sort(function(a, b) { return a.joinedAt - b.joinedAt; });
}

async function join(calendarId, uid, now) {
  if (await getMember(calendarId, uid)) return;
  if ((await listMembers(calendarId)).length >= LIMITS.members) throw inputError('В этом календаре уже максимум участников.');
  await members().doc(memberId(calendarId, uid)).set({ calendarId: calendarId, uid: uid, joinedAt: now || Date.now() });
}

async function removeMember(calendarId, uid) {
  var ops = [function(b) { b.delete(members().doc(memberId(calendarId, uid))); }];
  (await listTasks(calendarId)).forEach(function(t) {
    if (t.assigneeId === uid) ops.push(function(b) { b.update(tasks().doc(t.id), { assigneeId: null }); });
  });
  (await listOccurrences(calendarId)).forEach(function(o) {
    if (o.assigneeId === uid && o.status === 'open') ops.push(function(b) { b.update(occurrences().doc(o.id), { assigneeId: null }); });
  });
  await commitAll(ops);
}

// No calendars and no memberships: such an account can give its sign-in method away.
async function isUserIdle(uid) {
  var found = await Promise.all([findBy(calendars(), 'ownerId', uid), findBy(members(), 'uid', uid)]);
  return !found[0].length && !found[1].length;
}

// ---------------- chores ----------------
function cleanTask(cal, input) {
  var task = {
    title: text(input.title, LIMITS.title), note: text(input.note, LIMITS.note),
    startDate: input.startDate, time: input.time, repeat: input.repeat,
  };
  if (!task.title) throw inputError('Напишите, что нужно сделать.');
  if (!schedule.isValidDate(task.startDate)) throw inputError('Укажите дату.');
  if (task.startDate < cal.startDate || task.startDate > cal.endDate) throw inputError('Дата должна попадать в период календаря.');
  if (!schedule.isValidTime(task.time)) throw inputError('Укажите время, к которому нужно успеть.');
  if (REPEATS.indexOf(task.repeat) === -1) throw inputError('Выберите, как часто повторять.');
  return task;
}

function listTasks(calendarId) { return findBy(tasks(), 'calendarId', calendarId); }
function getTask(id) { return getDoc(tasks(), id); }

async function listOccurrences(calendarId) {
  var list = await findBy(occurrences(), 'calendarId', calendarId);
  return list.sort(function(a, b) { return a.dueAt - b.dueAt || (a.title < b.title ? -1 : 1); });
}

function getOccurrence(id) { return getDoc(occurrences(), id); }

// The reminder an open occurrence waits for, counted from `now`: steps already behind are not sent.
function waiting(date, dueAt, tz, now) {
  var next = schedule.firstAfter(schedule.buildSteps(date, dueAt, tz), now);
  return { nextStep: next ? next.step : null, nextNotifyAt: next ? next.at : null };
}

// Writes that bring the open future occurrences of a task in line with the task and the calendar.
// Done and already due ones are history and stay as they are, and so do ones with photos.
function syncOps(cal, task, existing, now) {
  var ops = [];
  var byDate = {};
  existing.forEach(function(o) { byDate[o.date] = o; });
  var dates = schedule.taskDates(task, cal);
  existing.forEach(function(o) {
    if (o.status === 'open' && o.dueAt > now && dates.indexOf(o.date) === -1 && !(o.photos || []).length) {
      ops.push(function(b) { b.delete(occurrences().doc(o.id)); });
    }
  });
  dates.forEach(function(date) {
    var old = byDate[date];
    if (old && (old.status !== 'open' || old.dueAt <= now)) return;
    var dueAt = schedule.localToUtc(date, task.time, cal.tz);
    if (!old && dueAt <= now) return;
    var patch = Object.assign({ title: task.title, note: task.note, time: task.time, dueAt: dueAt }, waiting(date, dueAt, cal.tz, now));
    var ref = occurrences().doc(task.id + '_' + date);
    if (old) ops.push(function(b) { b.update(ref, patch); });
    else ops.push(function(b) {
      b.set(ref, Object.assign({ calendarId: cal.id, taskId: task.id, date: date, status: 'open', assigneeId: task.assigneeId || null }, patch));
    });
  });
  return ops;
}

async function createTask(cal, input, now) {
  now = now || Date.now();
  var task = Object.assign(cleanTask(cal, input), { calendarId: cal.id, assigneeId: null, skipDates: [], endDate: null, createdAt: now });
  if ((await listTasks(cal.id)).length >= LIMITS.tasks) throw inputError('В календаре уже 100 дел, это максимум.');
  if (input.assigneeId) {
    await checkAssignee(cal.id, input.assigneeId);
    task.assigneeId = input.assigneeId;
  }
  var ref = tasks().doc(crypto.randomBytes(10).toString('hex'));
  task.id = ref.id;
  var ops = syncOps(cal, task, [], now);
  if (!ops.length) throw inputError('Это время уже прошло. Выберите более позднее.');
  var stored = Object.assign({}, task);
  delete stored.id;
  await commitAll([function(b) { b.set(ref, stored); }].concat(ops));
  return task;
}

async function updateTask(cal, taskId, input, now) {
  now = now || Date.now();
  var task = await getTask(taskId);
  if (!task || task.calendarId !== cal.id) return null;
  // an old start date may lie outside a period that was shortened later; only a changed one is checked
  var sameStart = input.startDate === task.startDate;
  var patch = cleanTask(sameStart ? { startDate: task.startDate, endDate: task.startDate } : cal, input);
  var next = Object.assign({}, task, patch);
  var existing = await findBy(occurrences(), 'taskId', taskId);
  await commitAll([function(b) { b.update(tasks().doc(taskId), patch); }].concat(syncOps(cal, next, existing, now)));
  return next;
}

// all: also every later open occurrence, and the default for ones that appear if the period grows
async function assign(occ, uid, all) {
  uid = uid || null;
  if (uid) await checkAssignee(occ.calendarId, uid);
  if (!all) return occurrences().doc(occ.id).update({ assigneeId: uid });
  var ops = [function(b) { b.update(tasks().doc(occ.taskId), { assigneeId: uid }); }];
  (await findBy(occurrences(), 'taskId', occ.taskId)).forEach(function(o) {
    if (o.status === 'open' && o.date >= occ.date) ops.push(function(b) { b.update(occurrences().doc(o.id), { assigneeId: uid }); });
  });
  await commitAll(ops);
}

// A guest takes a chore nobody is assigned to. all: also every later free date; dates that already
// belong to somebody are never touched. Two people pressing at once: the second one gets an error.
async function take(occ, uid, all) {
  await checkAssignee(occ.calendarId, uid);
  var ref = occurrences().doc(occ.id);
  await _db.runTransaction(async function(tx) {
    var fresh = withId(await tx.get(ref));
    if (!fresh) throw inputError('Этого дела больше нет, обновите страницу.');
    if (fresh.status !== 'open') throw inputError('Это дело уже сделано.');
    if (fresh.assigneeId && fresh.assigneeId !== uid) throw inputError('Это дело уже взял кто-то другой.');
    tx.update(ref, { assigneeId: uid });
  });
  if (!all) return;
  var task = await getTask(occ.taskId);
  var ops = [];
  // the default for dates that appear if the period grows
  if (task && !task.assigneeId) ops.push(function(b) { b.update(tasks().doc(task.id), { assigneeId: uid }); });
  (await findBy(occurrences(), 'taskId', occ.taskId)).forEach(function(o) {
    if (o.status === 'open' && !o.assigneeId && o.date > occ.date) ops.push(function(b) { b.update(occurrences().doc(o.id), { assigneeId: uid }); });
  });
  await commitAll(ops);
}

// → the occurrence after the change, or null when it no longer exists. Repeating a click changes
// nothing: the first person who marked the chore stays its author. A chore of a later day cannot be done.
function setDone(occId, done, user, tz, now) {
  now = now || Date.now();
  if (!isId(occId)) return Promise.resolve(null);
  var ref = occurrences().doc(occId);
  return _db.runTransaction(async function(tx) {
    var occ = withId(await tx.get(ref));
    if (!occ || (occ.status === 'done') === !!done) return occ;
    // earlier on its own day is fine, the day before is not: tomorrow's cat is not fed yet
    if (done && occ.date > schedule.localDate(now, tz)) throw inputError('Это дело на другой день. Отметить его можно будет в тот день.');
    // the report to the owner goes out later, see claimReport; taken back before that, nothing goes out
    var patch = done
      ? { status: 'done', doneBy: user.id, doneByName: user.name, doneAt: now, nextStep: null, nextNotifyAt: null, reportAt: now + REPORT_DELAY }
      : Object.assign({ status: 'open', doneBy: null, doneByName: null, doneAt: null, reportedDone: false }, waiting(occ.date, occ.dueAt, tz, now));
    tx.update(ref, patch);
    return Object.assign(occ, patch);
  });
}

// scope 'one': this date only; 'following': this date and every later one
async function deleteOccurrence(occ, scope) {
  var task = await getTask(occ.taskId);
  var siblings = await findBy(occurrences(), 'taskId', occ.taskId);
  var gone = siblings.filter(function(o) {
    return o.id === occ.id || (scope === 'following' && o.status === 'open' && o.date > occ.date);
  });
  var ops = gone.map(function(o) { return function(b) { b.delete(occurrences().doc(o.id)); }; });
  gone.forEach(function(o) {
    (o.photos || []).forEach(function(p) { ops.push(function(b) { b.delete(photos().doc(p.id)); }); });
  });
  if (task) {
    if (gone.length === siblings.length) ops.push(function(b) { b.delete(tasks().doc(task.id)); });
    else {
      // remembered on the task, otherwise the next edit would bring the dates back
      var patch = scope === 'following'
        ? { endDate: schedule.addDays(occ.date, -1) }
        : { skipDates: (task.skipDates || []).concat(occ.date) };
      ops.push(function(b) { b.update(tasks().doc(task.id), patch); });
    }
  }
  await commitAll(ops);
}

// ---------------- reminders ----------------
async function listNotifiable(now) {
  var snap = await occurrences().where('nextNotifyAt', '<=', now).get();
  return snap.docs.map(withId);
}

// Moves the occurrence to its next step before anything is sent, so a step never goes out twice.
// → { step, occ } or null when there is nothing to send any more
function claimStep(occId, tz, now) {
  var ref = occurrences().doc(occId);
  return _db.runTransaction(async function(tx) {
    var occ = withId(await tx.get(ref));
    if (!occ || typeof occ.nextNotifyAt !== 'number' || occ.nextNotifyAt > now) return null;
    if (occ.status !== 'open') {
      tx.update(ref, { nextStep: null, nextNotifyAt: null });
      return null;
    }
    var r = schedule.fireAt(schedule.buildSteps(occ.date, occ.dueAt, tz), occ.nextStep, now);
    tx.update(ref, { nextStep: r.next ? r.next.step : null, nextNotifyAt: r.next ? r.next.at : null });
    return r.fire ? { step: r.fire, occ: occ } : null;
  });
}

async function dropReminder(occId) {
  await occurrences().doc(occId).update({ nextStep: null, nextNotifyAt: null });
}

// ---------------- photos and reports to the owner ----------------
// photo: { id, uid } of a picture already saved by lib/home-photos.js. Like marking, only on the day of
// the chore or later. → the occurrence after the change
function attachPhoto(occId, photo, tz, now) {
  now = now || Date.now();
  var ref = occurrences().doc(occId);
  return _db.runTransaction(async function(tx) {
    var occ = withId(await tx.get(ref));
    if (!occ) throw inputError('Этого дела больше нет, обновите страницу.');
    if (occ.date > schedule.localDate(now, tz)) throw inputError('Фото можно будет добавить в день дела.');
    var list = occ.photos || [];
    if (list.length >= LIMITS.photos) throw inputError('У дела уже 6 фото, это максимум.');
    var patch = { photos: list.concat({ id: photo.id, uid: photo.uid, at: now }), reportAt: now + REPORT_DELAY };
    tx.update(ref, patch);
    return Object.assign(occ, patch);
  });
}

async function detachPhoto(occId, photoId) {
  var ref = occurrences().doc(occId);
  await _db.runTransaction(async function(tx) {
    var occ = withId(await tx.get(ref));
    if (occ) tx.update(ref, { photos: (occ.photos || []).filter(function(p) { return p.id !== photoId; }) });
  });
}

async function listReportable(now) {
  var snap = await occurrences().where('reportAt', '<=', now).get();
  return snap.docs.map(withId);
}

// What the owner has not heard about yet, and the mark that they have: a report goes out once.
// → { occ, done: boolean, photos: [{ id, uid }] } or null when the time has not come
function claimReport(occId, now) {
  var ref = occurrences().doc(occId);
  return _db.runTransaction(async function(tx) {
    var occ = withId(await tx.get(ref));
    if (!occ || typeof occ.reportAt !== 'number' || occ.reportAt > now) return null;
    var told = occ.reportedPhotos || [];
    var list = occ.photos || [];
    var done = occ.status === 'done' && !occ.reportedDone;
    tx.update(ref, { reportAt: null, reportedDone: occ.status === 'done', reportedPhotos: list.map(function(p) { return p.id; }) });
    return { occ: occ, done: done, photos: list.filter(function(p) { return told.indexOf(p.id) === -1; }) };
  });
}

async function dropReport(occId) {
  await occurrences().doc(occId).update({ reportAt: null });
}

// ---------------- admin panel ----------------
// Occurrences are left out on purpose: there can be hundreds per chore.
async function listEverything() {
  var snaps = await Promise.all([calendars().get(), members().get(), tasks().get()]);
  return { calendars: snaps[0].docs.map(withId), members: snaps[1].docs.map(withId), tasks: snaps[2].docs.map(withId) };
}

module.exports = {
  init: init,
  listEverything: listEverything,
  createCalendar: createCalendar,
  getCalendar: getCalendar,
  getByInvite: getByInvite,
  listForUser: listForUser,
  updateCalendar: updateCalendar,
  rotateInvite: rotateInvite,
  deleteCalendar: deleteCalendar,
  getMember: getMember,
  listMembers: listMembers,
  join: join,
  removeMember: removeMember,
  isUserIdle: isUserIdle,
  listTasks: listTasks,
  getTask: getTask,
  listOccurrences: listOccurrences,
  getOccurrence: getOccurrence,
  createTask: createTask,
  updateTask: updateTask,
  assign: assign,
  take: take,
  setDone: setDone,
  deleteOccurrence: deleteOccurrence,
  listNotifiable: listNotifiable,
  claimStep: claimStep,
  dropReminder: dropReminder,
  attachPhoto: attachPhoto,
  detachPhoto: detachPhoto,
  listReportable: listReportable,
  claimReport: claimReport,
  dropReport: dropReport,
  LIMITS: LIMITS,
};
