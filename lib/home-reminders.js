'use strict';
// Once a minute: find occurrences whose next reminder is due, move each to its following step, send.
var cron = require('node-cron');
var data = require('./home-data');
var users = require('./home-users');
var notify = require('./home-notify');
var i18n = require('./home-i18n');
var schedule = require('./home-schedule');
var photos = require('./home-photos');

var ORIGIN = process.env.HOME_BASE_URL || 'https://home.dimazvali.com';
var LEAD = {
  due: 'Пора: {title}',
  m15: 'Ещё не сделано: {title}',
  h1: 'Прошёл час, дело ждёт: {title}',
  evening: 'Не забудьте до конца дня: {title}',
};

function shortDate(date, tr) {
  return new Intl.DateTimeFormat(tr.locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'));
}

function chore(step, occ, cal, tr) {
  return {
    lang: tr.lang,
    title: tr(LEAD[step], { title: occ.title }),
    text: [tr('Срок: {date}, {time}', { date: shortDate(occ.date, tr), time: occ.time }), occ.note, cal.name].filter(Boolean).join('\n'),
    url: ORIGIN + '/c/' + cal.id + '/o/' + occ.id,
    occId: occ.id,
  };
}

// people: { uid: name }
function summary(cal, occs, people, tr) {
  return {
    lang: tr.lang,
    title: occs.length === 1 ? tr('Осталось невыполненным: {title}', { title: occs[0].title }) : tr('Остались невыполненными дела: {n}', { n: occs.length }),
    text: cal.name + '\n' + occs.map(function(o) {
      return '• ' + o.title + ', ' + shortDate(o.date, tr) + ' ' + o.time + ' (' + (people[o.assigneeId] || tr('не назначено')) + ')';
    }).join('\n'),
    url: ORIGIN + '/c/' + cal.id,
  };
}

// To the owner, about what the others did: done, photos added, or both. names: of the people who added photos
function report(r, cal, names, tr) {
  var o = r.occ;
  var lines = [];
  if (r.done) lines.push(tr('Выполнено: {name}, {time}', { name: o.doneByName || '', time: schedule.localTime(o.doneAt, cal.tz) }));
  if (r.photos.length) lines.push(tr('Фото: {n}', { n: r.photos.length }) + (r.done && names.join() === o.doneByName ? '' : ' (' + names.join(', ') + ')'));
  lines.push(cal.name);
  return {
    lang: tr.lang,
    title: tr(r.done ? 'Сделано: {title}' : 'Фото к делу: {title}', { title: o.title }),
    text: lines.join('\n'),
    url: ORIGIN + '/c/' + cal.id + '/o/' + o.id,
  };
}

// The owner's own marks and photos are not news to them.
async function sendReport(occId, cal, now) {
  var r = await data.claimReport(occId, now);
  if (!r) return;
  r.done = r.done && r.occ.doneBy !== cal.ownerId;
  r.photos = r.photos.filter(function(p) { return p.uid !== cal.ownerId; });
  if ((!r.done && !r.photos.length) || cal.notifyDone === false) return;
  var owner = await users.getUserById(cal.ownerId);
  if (!owner) return;
  var names = [];
  for (var p of r.photos) {
    var name = ((await users.getUserById(p.uid)) || {}).name || '';
    if (names.indexOf(name) === -1) names.push(name);
  }
  var msg = report(r, cal, names, i18n.translator(owner.lang));
  msg.photos = await photos.jpegs(r.photos.slice(0, 10).map(function(p) { return p.id; }));
  // a letter for every fed cat would be too much: the morning summary covers the chores left undone
  await notify.notifyUser(owner, msg, { mail: false });
}

// The assignee; without one every guest; without guests the owner.
async function recipients(cal, occ) {
  if (occ.assigneeId) return [occ.assigneeId];
  var guests = await data.listMembers(cal.id);
  return guests.length ? guests.map(function(m) { return m.uid; }) : [cal.ownerId];
}

// write(tr) → the message in the language of the person. One person's failure never stops the rest.
async function deliver(uid, write) {
  try {
    var user = await users.getUserById(uid);
    if (user) await notify.notifyUser(user, write(i18n.translator(user.lang)));
  } catch (e) { console.error('[home-reminders] send:', e.message); }
}

async function tick(now) {
  var waiting = await data.listNotifiable(now);
  var cals = {};
  var missed = {};
  for (var o of waiting) {
    try {
      if (!(o.calendarId in cals)) cals[o.calendarId] = await data.getCalendar(o.calendarId);
      var cal = cals[o.calendarId];
      if (!cal) { await data.dropReminder(o.id); continue; }
      var claim = await data.claimStep(o.id, cal.tz, now);
      if (!claim) continue;
      if (claim.step === 'owner') { (missed[cal.id] = missed[cal.id] || []).push(claim.occ); continue; }
      for (var uid of await recipients(cal, claim.occ)) await deliver(uid, chore.bind(null, claim.step, claim.occ, cal));
    } catch (e) { console.error('[home-reminders]', o.id, e.message); }
  }
  for (var id of Object.keys(missed)) {
    var people = {};
    for (var m of missed[id]) {
      if (m.assigneeId && !(m.assigneeId in people)) people[m.assigneeId] = ((await users.getUserById(m.assigneeId)) || {}).name;
    }
    await deliver(cals[id].ownerId, summary.bind(null, cals[id], missed[id], people));
  }
  for (var r of await data.listReportable(now)) {
    try {
      if (!(r.calendarId in cals)) cals[r.calendarId] = await data.getCalendar(r.calendarId);
      if (!cals[r.calendarId]) { await data.dropReport(r.id); continue; }
      await sendReport(r.id, cals[r.calendarId], now);
    } catch (e) { console.error('[home-reminders] report', r.id, e.message); }
  }
}

var _running = false;
function start() {
  cron.schedule('* * * * *', async function() {
    if (_running) return;
    _running = true;
    try { await tick(Date.now()); } catch (e) { console.error('[home-reminders] tick:', e.message); }
    _running = false;
  });
  cron.schedule('40 4 * * *', function() {
    users.cleanupTokens().catch(function(e) { console.error('[home-reminders] tokens:', e.message); });
  });
}

module.exports = { tick: tick, start: start };
