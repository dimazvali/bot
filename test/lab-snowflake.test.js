// /lab/snowflake/: the crystal model, the Nakaya habits, the atmosphere profile and the interface texts.
var test = require('node:test');
var assert = require('node:assert');
var F = require('../public/lab/snowflake/sim.js');
var I = require('../public/lab/snowflake/i18n.js');

test('the model keeps the six-fold symmetry of the lattice and grows', function () {
  var N = 121, s = new F.Sim(N, 3), p = F.params(-15, 0.14, 0), m = N >> 1;
  s.reset(p.rho);
  for (var t = 0; t < 600; t++) s.step(p);
  assert.ok(s.radius > 10, 'grew to ' + s.radius);
  for (var j = 0; j < N; j++) for (var i = 0; i < N; i++) {
    var q = i - m, r = j - m;
    assert.strictEqual(s.a[j * N + i], s.a[(m - r) * N + m - q], 'point symmetry at ' + q + ',' + r);
    var q2 = -r, r2 = q + r;   // a turn by 60°
    if (Math.abs(q2) <= m && Math.abs(r2) <= m) assert.strictEqual(s.a[j * N + i], s.a[(r2 + m) * N + q2 + m], '60° at ' + q + ',' + r);
  }
});

test('melting eats the crystal from the outside', function () {
  var N = 101, s = new F.Sim(N, 3), p = F.params(-15, 0.1, 0);
  s.reset(p.rho);
  for (var t = 0; t < 1500; t++) s.step(p);
  var before = s.mass(), melt = F.params(3, 0, 0);
  assert.ok(melt.erode > 0 && F.params(-15, -0.2, 0).erode > 0 && !p.erode);
  for (t = 0; t < 300; t++) s.step(melt);
  assert.ok(s.mass() < before, s.mass() + ' < ' + before);
});

test('habits follow the Nakaya diagram', function () {
  var cases = [[-2, 0.03, 'plate'], [-4.5, 0.1, 'needle'], [-7, 0.02, 'column'], [-7, 0.15, 'hollow'], [-11, 0.03, 'plate'],
    [-15, 0.08, 'stellar'], [-15, 0.15, 'dendrite'], [-15, 0.25, 'fern'], [-20, 0.08, 'sectored'], [-25, 0.05, 'bullet'],
    [-28, 0.2, 'mixed'], [2, 0.1, 'melt'], [-15, 0.001, 'none']];
  cases.forEach(function (c) { assert.strictEqual(F.habit(c[0], c[1]), c[2], c[0] + ' °C, ' + c[1]); });
  // branching rises with vapour, and is easiest near −15 °C
  assert.ok(F.branching(-15, 0.2) > F.branching(-15, 0.08));
  assert.ok(F.branching(-15, 0.12) > F.branching(-2, 0.12) && F.branching(-15, 0.12) > F.branching(-25, 0.12));
  assert.ok(F.plateRate(-15) > F.plateRate(-6) && F.axisRate(-6) > F.axisRate(-15));
});

test('supersaturation over ice from humidity', function () {
  assert.strictEqual(F.sWater(5), 0);
  assert.ok(Math.abs(F.sWater(-15) - 0.157) < 0.01, 'water saturation at −15 °C is ~16 % over ice');
  assert.ok(Math.abs(F.sFromRH(10, 80) + 0.2) < 1e-9, 'above 0 °C over water');
  assert.ok(Math.abs(F.sFromRH(-30, 100)) < 1e-9, 'below −23 °C the models report it over ice');
  assert.ok(F.sFromRH(-10, 100) > 0, 'a mixed cloud at −10 °C is supersaturated over ice');
});

// a synthetic Open-Meteo answer: z in metres, T, RH, cloud cover per level
function answer(rows, ground) {
  var h = { time: [1000, 4600] };
  F.LEVELS.forEach(function (l) {
    var r = rows[l] || [null, null, null, 0];
    h['geopotential_height_' + l + 'hPa'] = [r[0], r[0]]; h['temperature_' + l + 'hPa'] = [r[1], r[1]];
    h['relative_humidity_' + l + 'hPa'] = [r[2], r[2]]; h['cloud_cover_' + l + 'hPa'] = [r[3], r[3]];
  });
  return { elevation: ground || 0, utc_offset_seconds: 0, timezone: 'GMT', hourly: h, current: { temperature_2m: 5, relative_humidity_2m: 70 } };
}
var COLUMN = {
  1000: [100, 6, 70, 0], 925: [800, 2, 75, 0], 850: [1500, -3, 85, 40], 700: [3000, -10, 95, 80], 600: [4200, -17, 95, 80],
  500: [5600, -25, 60, 0], 400: [7200, -36, 50, 0], 300: [9200, -48, 90, 30], 250: [10400, -52, 40, 0], 200: [11800, -55, 10, 0],
};

test('the profile: levels above the ground, bottom up, and where the crystal is born', function () {
  var P = F.profile(answer(COLUMN, 300), 1000);
  assert.ok(P.levels.every(function (l) { return l.z > 300; }), 'no levels under the ground');
  assert.ok(P.levels.every(function (l, i) { return !i || l.z > P.levels[i - 1].z; }), 'bottom up');
  var z = F.birth(P).z;
  // the deep cloud at 1.5–4.2 km wins over the thin cirrus at 9 km; the crystal starts where it is −4 °C or colder
  assert.ok(z > 3500 && z < 5000, 'born at ' + z);
  assert.ok(F.at(P, z).T <= -4);
  assert.ok(F.at(P, z).S > 0.02, 'born where there is vapour to grow on');
  assert.ok(F.at(P, 3000).S > 0.1, 'in a mixed cloud the air is near water saturation');
});

test('no cloud, no crystal; a broken answer is an error', function () {
  var dry = {};
  Object.keys(COLUMN).forEach(function (l) { dry[l] = COLUMN[l].slice(0, 3).concat([0]); });
  assert.deepStrictEqual(F.birth(F.profile(answer(dry), 1000)), { z: null, why: 'noCloud' });
  var warm = {};
  // cloud only low down, where it is warmer than −4 °C
  Object.keys(COLUMN).forEach(function (l) { warm[l] = COLUMN[l].slice(0, 3).concat([+l >= 925 ? 60 : 0]); });
  assert.strictEqual(F.birth(F.profile(answer(warm), 1000)).why, 'warm');
  assert.throws(function () { F.profile({ error: true, reason: 'limit' }); }, /limit/);
});

test('the query asks for every level and a day of forecast', function () {
  var u = F.profileQuery(41.7, 44.8);
  F.LEVELS.forEach(function (l) { assert.ok(u.indexOf('temperature_' + l + 'hPa') > 0 && u.indexOf('cloud_cover_' + l + 'hPa') > 0); });
  assert.ok(/forecast_hours=25/.test(u));
  assert.ok(/start_date=2026-12-24&end_date=2026-12-24/.test(F.profileQuery(41.7, 44.8, Date.UTC(2026, 11, 24, 12) / 1000)), 'a shared hour asks for its day');
});

test('texts: the same keys in every language, a name for every habit', function () {
  function keys(o, p) { return Object.keys(o).sort().reduce(function (a, k) { return a.concat(o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? keys(o[k], p + k + '.') : [p + k]); }, []); }
  var ru = keys(I.ru, '');
  ['en', 'ka'].forEach(function (l) { assert.deepStrictEqual(keys(I[l], ''), ru, l); assert.strictEqual(I[l].about.length, I.ru.about.length); });
  var habits = {};
  for (var T = 3; T >= -32; T -= 0.5) for (var S = 0; S <= 0.36; S += 0.01) habits[F.habit(T, S)] = 1;
  Object.keys(habits).concat(['capped', 'dry', 'seed']).forEach(function (h) { ['ru', 'en', 'ka'].forEach(function (l) { assert.ok(I[l].h[h], l + ' ' + h); }); });
  assert.ok(!/[а-яё]/i.test(JSON.stringify(I.en)), 'no Cyrillic in English');
});
