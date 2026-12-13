'use strict';
// Pure date logic for home.dimazvali.com: no IO, no "now" taken from the clock.
// Dates are 'YYYY-MM-DD' and times 'HH:MM', both in the calendar's time zone; instants are epoch ms.

var DAY = 24 * 60 * 60 * 1000;
var MIN = 60 * 1000;
var EVENING = '21:00';
var MORNING = '09:00';
var MAX_DAYS = 366;

function isValidTz(tz) {
  if (typeof tz !== 'string' || !(tz === 'UTC' || /^[A-Za-z_]+\/[A-Za-z0-9_+\-\/]+$/.test(tz))) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch (e) { return false; }
}

function isValidDate(d) {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  var t = Date.parse(d + 'T00:00:00Z');
  return !isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
}

function isValidTime(t) {
  return typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
}

function addDays(date, n) {
  return new Date(Date.parse(date + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
}

function daysBetween(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
}

var _formats = {};
function localParts(ms, tz) {
  var f = _formats[tz] || (_formats[tz] = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }));
  var p = {};
  f.formatToParts(new Date(ms)).forEach(function(x) { p[x.type] = x.value; });
  return p;
}

function localDate(ms, tz) {
  var p = localParts(ms, tz);
  return p.year + '-' + p.month + '-' + p.day;
}

function localTime(ms, tz) {
  var p = localParts(ms, tz);
  return p.hour + ':' + p.minute;
}

// Wall clock in tz → instant. A time skipped by the spring clock change (02:30 that never happens)
// moves past the gap, so the chore is never due earlier than written.
function localToUtc(date, time, tz) {
  var wall = Date.parse(date + 'T' + time + ':00Z');
  function offset(ms) {
    var p = localParts(ms, tz);
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - ms;
  }
  var first = wall - offset(wall);
  var second = wall - offset(first);
  if (first === second) return first;
  if (localDate(second, tz) === date && localTime(second, tz) === time) return second;
  return Math.max(first, second);
}

// All dates of a task inside the calendar's period.
// task: { startDate, repeat: once|daily|weekly, endDate?, skipDates? }
function taskDates(task, cal) {
  var last = task.endDate && task.endDate < cal.endDate ? task.endDate : cal.endDate;
  var skip = task.skipDates || [];
  var stride = task.repeat === 'weekly' ? 7 : 1;
  var out = [];
  for (var d = task.startDate; d <= last; d = addDays(d, stride)) {
    if (d >= cal.startDate && skip.indexOf(d) === -1) out.push(d);
    if (task.repeat === 'once') break;
  }
  return out;
}

// Reminder steps of one occurrence, in time order.
function buildSteps(date, dueAt, tz) {
  var steps = [
    { step: 'due', at: dueAt },
    { step: 'm15', at: dueAt + 15 * MIN },
    { step: 'h1', at: dueAt + 60 * MIN },
  ];
  var evening = localToUtc(date, EVENING, tz);
  if (evening > dueAt + 60 * MIN) steps.push({ step: 'evening', at: evening });
  steps.push({ step: 'owner', at: localToUtc(addDays(date, 1), MORNING, tz) });
  return steps;
}

function firstAfter(steps, ms) {
  return steps.find(function(s) { return s.at > ms; }) || null;
}

// What to send now, given the step the occurrence is waiting for. After downtime several steps may
// have passed: only the latest one is sent. → { fire: step|null, next: {step, at}|null }
function fireAt(steps, waitingFor, now) {
  var from = steps.findIndex(function(s) { return s.step === waitingFor; });
  if (from === -1) from = 0;
  var passed = steps.filter(function(s, i) { return i >= from && s.at <= now; });
  return {
    fire: passed.length ? passed[passed.length - 1].step : null,
    next: steps.find(function(s, i) { return i >= from && s.at > now; }) || null,
  };
}

module.exports = {
  MAX_DAYS: MAX_DAYS,
  isValidTz: isValidTz,
  isValidDate: isValidDate,
  isValidTime: isValidTime,
  addDays: addDays,
  daysBetween: daysBetween,
  localDate: localDate,
  localTime: localTime,
  localToUtc: localToUtc,
  taskDates: taskDates,
  buildSteps: buildSteps,
  firstAfter: firstAfter,
  fireAt: fireAt,
};
