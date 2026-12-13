'use strict';
// Once a minute: find occurrences whose next reminder is due, move each to its following step, send.
var cron = require('node-cron');
var data = require('./home-data');
var users = require('./home-users');
var notify = require('./home-notify');

var ORIGIN = process.env.HOME_BASE_URL || 'https://home.dimazvali.com';
var LEAD = {
  due: 'Пора: ',
  m15: 'Ещё не сделано: ',
  h1: 'Прошёл час, дело ждёт: ',
  evening: 'Не забудьте до конца дня: ',
};

function shortDate(date) {
  return new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'));
}

function chore(step, occ, cal) {
  return {
    title: LEAD[step] + occ.title,
    text: ['Срок: ' + shortDate(occ.date) + ', ' + occ.time, occ.note, cal.name].filter(Boolean).join('\n'),
    url: ORIGIN + '/c/' + cal.id + '/o/' + occ.id,
    occId: occ.id,
  };
}

// people: { uid: name }
function summary(cal, occs, people) {
  return {
    title: occs.length === 1 ? 'Осталось невыполненным: ' + occs[0].title : 'Остались невыполненными дела: ' + occs.length,
    text: cal.name + '\n' + occs.map(function(o) {
      return '• ' + o.title + ', ' + shortDate(o.date) + ' ' + o.time + ' (' + (people[o.assigneeId] || 'не назначено') + ')';
    }).join('\n'),
    url: ORIGIN + '/c/' + cal.id,
  };
}

// The assignee; without one every guest; without guests the owner.
async function recipients(cal, occ) {
  if (occ.assigneeId) return [occ.assigneeId];
  var guests = await data.listMembers(cal.id);
  return guests.length ? guests.map(function(m) { return m.uid; }) : [cal.ownerId];
}

// One person's failure never stops the rest.
async function deliver(uid, msg) {
  try {
    var user = await users.getUserById(uid);
    if (user) await notify.notifyUser(user, msg);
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
      for (var uid of await recipients(cal, claim.occ)) await deliver(uid, chore(claim.step, claim.occ, cal));
    } catch (e) { console.error('[home-reminders]', o.id, e.message); }
  }
  for (var id of Object.keys(missed)) {
    var people = {};
    for (var m of missed[id]) {
      if (m.assigneeId && !(m.assigneeId in people)) people[m.assigneeId] = ((await users.getUserById(m.assigneeId)) || {}).name;
    }
    await deliver(cals[id].ownerId, summary(cals[id], missed[id], people));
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
