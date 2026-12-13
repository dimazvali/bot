'use strict';
var test = require('node:test');
var assert = require('node:assert/strict');
var s = require('../lib/home-schedule');

function iso(ms) { return new Date(ms).toISOString(); }

test('validation of zones, dates and times', function() {
  assert.equal(s.isValidTz('Asia/Tbilisi'), true);
  assert.equal(s.isValidTz('America/Argentina/Buenos_Aires'), true);
  assert.equal(s.isValidTz('Mars/Base'), false);
  assert.equal(s.isValidTz('+04:00'), false);
  assert.equal(s.isValidTz(undefined), false);
  assert.equal(s.isValidDate('2026-02-28'), true);
  assert.equal(s.isValidDate('2026-02-30'), false);
  assert.equal(s.isValidDate('2026-2-3'), false);
  assert.equal(s.isValidTime('23:59'), true);
  assert.equal(s.isValidTime('24:00'), false);
});

test('localToUtc in fixed and shifting zones', function() {
  assert.equal(iso(s.localToUtc('2026-12-20', '08:00', 'Asia/Tbilisi')), '2026-12-20T04:00:00.000Z');
  assert.equal(iso(s.localToUtc('2026-01-10', '08:00', 'Europe/Berlin')), '2026-01-10T07:00:00.000Z');
  assert.equal(iso(s.localToUtc('2026-07-10', '08:00', 'Europe/Berlin')), '2026-07-10T06:00:00.000Z');
  assert.equal(iso(s.localToUtc('2026-07-10', '00:00', 'America/New_York')), '2026-07-10T04:00:00.000Z');
});

test('a time skipped by the clock change moves forward, east and west of Greenwich', function() {
  assert.equal(s.localTime(s.localToUtc('2026-03-29', '02:30', 'Europe/Berlin'), 'Europe/Berlin'), '03:30');
  assert.equal(s.localTime(s.localToUtc('2026-03-08', '02:30', 'America/New_York'), 'America/New_York'), '03:30');
});

test('a daily chore keeps its wall-clock time across the autumn change', function() {
  ['2026-10-24', '2026-10-25', '2026-10-26'].forEach(function(d) {
    var at = s.localToUtc(d, '09:00', 'Europe/Berlin');
    assert.equal(s.localDate(at, 'Europe/Berlin') + ' ' + s.localTime(at, 'Europe/Berlin'), d + ' 09:00');
  });
});

test('taskDates: once, daily, weekly, both bounds included', function() {
  var cal = { startDate: '2026-12-20', endDate: '2027-01-03' };
  assert.deepEqual(s.taskDates({ startDate: '2026-12-22', repeat: 'once' }, cal), ['2026-12-22']);
  assert.equal(s.taskDates({ startDate: '2026-12-20', repeat: 'daily' }, cal).length, 15);
  assert.deepEqual(s.taskDates({ startDate: '2026-12-20', repeat: 'weekly' }, cal), ['2026-12-20', '2026-12-27', '2027-01-03']);
});

test('taskDates: weekly keeps its weekday when the period starts later; skips and end date apply', function() {
  var cal = { startDate: '2026-12-23', endDate: '2027-01-10' };
  assert.deepEqual(s.taskDates({ startDate: '2026-12-20', repeat: 'weekly' }, cal), ['2026-12-27', '2027-01-03', '2027-01-10']);
  assert.deepEqual(s.taskDates({ startDate: '2026-12-20', repeat: 'weekly', skipDates: ['2027-01-03'] }, cal), ['2026-12-27', '2027-01-10']);
  assert.deepEqual(s.taskDates({ startDate: '2026-12-20', repeat: 'weekly', endDate: '2027-01-02' }, cal), ['2026-12-27']);
  assert.deepEqual(s.taskDates({ startDate: '2026-12-20', repeat: 'once' }, cal), []);
});

function names(date, time, tz) {
  return s.buildSteps(date, s.localToUtc(date, time, tz), tz).map(function(x) { return x.step; });
}

test('steps: the evening one is dropped when it would not come after the hour one', function() {
  var tz = 'Asia/Tbilisi';
  assert.deepEqual(names('2026-12-20', '08:00', tz), ['due', 'm15', 'h1', 'evening', 'owner']);
  assert.deepEqual(names('2026-12-20', '20:00', tz), ['due', 'm15', 'h1', 'owner']);
  assert.deepEqual(names('2026-12-20', '23:30', tz), ['due', 'm15', 'h1', 'owner']);
  var steps = s.buildSteps('2026-12-20', s.localToUtc('2026-12-20', '08:00', tz), tz);
  assert.equal(iso(steps[3].at), '2026-12-20T17:00:00.000Z');
  assert.equal(iso(steps[4].at), '2026-12-21T05:00:00.000Z');
});

test('fireAt sends one step at a time, and only the latest after downtime', function() {
  var tz = 'Asia/Tbilisi';
  var due = s.localToUtc('2026-12-20', '08:00', tz);
  var steps = s.buildSteps('2026-12-20', due, tz);
  var MIN = 60000;
  assert.deepEqual(s.fireAt(steps, 'due', due - 1), { fire: null, next: steps[0] });
  assert.deepEqual(s.fireAt(steps, 'due', due), { fire: 'due', next: steps[1] });
  assert.deepEqual(s.fireAt(steps, 'm15', due + 15 * MIN), { fire: 'm15', next: steps[2] });
  assert.deepEqual(s.fireAt(steps, 'due', due + 120 * MIN), { fire: 'h1', next: steps[3] });
  assert.deepEqual(s.fireAt(steps, 'due', due + 48 * 60 * MIN), { fire: 'owner', next: null });
});
