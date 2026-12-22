var test = require('node:test');
var assert = require('node:assert');
var R = require('../public/lab/prospect/rules.js');
var rooms = require('../lib/lab-prospect.js');

test('random layouts are valid, lie the way their ores allow and never touch', function () {
  var rng = R.mulberry32(7);
  for (var n = 0; n < 300; n++) {
    var fleet = R.pickFleet(rng), deps = R.randomLayout(fleet, rng);
    assert.ok(R.validLayout(fleet, deps));
    deps.forEach(function (d) { assert.ok(R.axesOf(d.ore).indexOf(d.axis) >= 0); });
  }
});

test('validLayout refuses touching, overlapping, wrong lie, out of block', function () {
  var fleet = ['mn', 'cu', 'coal', 'as', 'au'];
  var ok = [
    { ore: 'mn', axis: 0, x: 0, y: 0, z: 0 }, { ore: 'cu', axis: 2, x: 0, y: 2, z: 0 },
    { ore: 'coal', axis: 1, x: 5, y: 2, z: 5 }, { ore: 'as', axis: 2, x: 3, y: 4, z: 0 }, { ore: 'au', axis: 2, x: 0, y: 5, z: 4 },
  ];
  assert.ok(R.validLayout(fleet, ok));
  var touch = JSON.parse(JSON.stringify(ok)); touch[1].y = 1;               // corner-adjacent to mn
  assert.ok(!R.validLayout(fleet, touch));
  var lie = JSON.parse(JSON.stringify(ok)); lie[0].axis = 2;                // manganese is a flat seam
  assert.ok(!R.validLayout(fleet, lie));
  var out = JSON.parse(JSON.stringify(ok)); out[0].x = 2;                   // 5 cells from x=2 stick out
  assert.ok(!R.validLayout(fleet, out));
  assert.ok(!R.validLayout(fleet, ok.slice(0, 4)));
});

test('fire: miss with halo, hit, sunk, done', function () {
  var deps = [{ ore: 'au', axis: 2, x: 0, y: 0, z: 0 }];
  var b = R.makeBoard(deps);
  var m = R.fire(b, R.idx(1, 0, 0));
  assert.deepStrictEqual([m.res, m.halo], ['miss', true]);
  assert.strictEqual(R.fire(b, R.idx(3, 3, 3)).halo, false);
  assert.strictEqual(R.fire(b, R.idx(1, 0, 0)), null);
  var h = R.fire(b, R.idx(0, 0, 0));
  assert.deepStrictEqual([h.res, h.ore, !!h.sunk, h.done], ['hit', 'au', false, false]);
  var s = R.fire(b, R.idx(0, 0, 1));
  assert.ok(s.sunk && s.done);
});

test('moveTo keeps a deposit inside the block', function () {
  var d = R.moveTo({ ore: 'mn', axis: 0 }, R.idx(5, 2, 3));
  assert.deepStrictEqual([d.x, d.y, d.z], [1, 2, 3]);
});

function play(level, seed) {
  var rng = R.mulberry32(seed), fleet = R.pickFleet(rng), b = R.makeBoard(R.randomLayout(fleet, rng));
  var kn = R.makeKnowledge(fleet), n = 0;
  for (;;) {
    var i = R.choose(kn, rng, level), r = R.fire(b, i);
    assert.ok(r, 'the computer never drills the same cell twice');
    R.learn(kn, r); n++;
    if (r.done) return n;
  }
}

test('the computer finishes every game, the hard one faster than the easy one', function () {
  var hard = 0, easy = 0, G = 30;
  for (var g = 0; g < G; g++) { hard += play('hard', g + 1); easy += play('easy', g + 1); }
  hard /= G; easy /= G;
  assert.ok(hard < easy, 'hard ' + hard + ' < easy ' + easy);
  assert.ok(hard < 110, 'hard averages ' + hard + ' drills');
});

test('rooms: two players place, take turns, a strike earns another drill, the end reveals the ground', function () {
  var t = 1000, seq = R.mulberry32(3);
  var s = rooms.create({ now: function () { return t; }, rng: seq });
  var a = s.newRoom();
  assert.strictEqual(s.state(a.code, a.token).phase, 'wait');
  var b = s.join(a.code);
  assert.strictEqual(s.join(a.code).error, 'taken');
  assert.strictEqual(s.state(a.code, 'nope').error, 'token');
  var st = s.state(a.code, a.token);
  assert.strictEqual(st.phase, 'place');
  assert.strictEqual(s.place(a.code, a.token, [{ ore: 'x' }], true).error, 'layout');
  assert.ok(s.place(a.code, a.token, st.deps, true).ok);
  assert.strictEqual(s.state(a.code, a.token).phase, 'place');
  assert.ok(s.place(b.code, b.token, null, true).ok);
  st = s.state(a.code, a.token);
  assert.strictEqual(st.phase, 'play');
  assert.strictEqual(st.theirs.length, 0);
  assert.strictEqual(s.state(a.code, a.token, st.v).same, true);

  var p = [a, b], guard = 0;
  while (s.state(a.code, a.token).phase === 'play' && guard++ < 1000) {
    var who = s.state(a.code, a.token).turn ? 0 : 1, me = p[who];
    var other = p[1 - who];
    assert.strictEqual(s.fire(a.code, other.token, 0).error === 'turn' || s.state(a.code, other.token).turn === false, true);
    var opp = s.state(a.code, other.token).deps;   // test only: aim straight at the other's ore
    var drilled = new Set(s.state(a.code, me.token).theirs.map(function (x) { return x.i; }));
    var target = [].concat.apply([], opp.map(R.cellsOf)).find(function (i) { return !drilled.has(i); });
    var r = s.fire(a.code, me.token, target);
    assert.strictEqual(r.shot.res, 'hit');
    assert.strictEqual(s.state(a.code, me.token).turn === true || r.shot.done === true, true);
  }
  st = s.state(a.code, a.token);
  assert.strictEqual(st.phase, 'over');
  assert.ok(st.oppDeps.length === 5);
  s.again(a.code, a.token); s.again(b.code, b.token);
  assert.strictEqual(s.state(a.code, a.token).phase, 'place');
});

test('rooms: idle rooms are swept', function () {
  var t = 0, s = rooms.create({ now: function () { return t; } });
  var a = s.newRoom();
  t += 13 * 3600 * 1000;
  s.newRoom();
  assert.strictEqual(s.state(a.code, a.token).error, 'room');
});

test('knownEmpty never marks a cell that holds ore, and rules out a fair share of the block', function () {
  var marked = 0, drills = 0;
  for (var g = 0; g < 200; g++) {
    var rng = R.mulberry32(1000 + g), fleet = R.pickFleet(rng), b = R.makeBoard(R.randomLayout(fleet, rng));
    var kn = R.makeKnowledge(fleet);
    for (var n = 0; n < 60; n++) {
      var i = R.choose(kn, rng, g % 2 ? 'hard' : 'easy'), r = R.fire(b, i);
      R.learn(kn, r);
      var empty = R.knownEmpty(kn);
      for (var c = 0; c < R.CELLS; c++) if (empty[c]) assert.ok(b.owner[c] < 0, 'game ' + g + ', cell ' + c + ' holds ore');
      if (r.done) break;
    }
    for (c = 0; c < R.CELLS; c++) if (empty[c] && !kn.shot[c]) marked++;
    drills += kn.shots.length;
  }
  assert.ok(marked / 200 > 10, 'about ' + (marked / 200).toFixed(1) + ' cells ruled out per game');
});

test('knownEmpty: a vein struck once rules out the cells beside it, a seam the cells above and below', function () {
  var kn = R.makeKnowledge(['mn', 'cu', 'coal', 'as', 'au']);
  R.learn(kn, { i: R.idx(2, 2, 2), res: 'hit', ore: 'au' });
  var e = R.knownEmpty(kn);
  assert.ok(e[R.idx(3, 2, 2)] && e[R.idx(2, 1, 2)], 'beside a vein');
  assert.ok(!e[R.idx(2, 2, 3)] && !e[R.idx(2, 2, 1)], 'below and above stay open');
  assert.ok(e[R.idx(3, 3, 2)] && e[R.idx(3, 3, 3)], 'edges and corners');
  R.learn(kn, { i: R.idx(4, 4, 4), res: 'hit', ore: 'mn' });
  e = R.knownEmpty(kn);
  assert.ok(e[R.idx(4, 4, 5)] && e[R.idx(4, 4, 3)], 'above and below a seam');
  assert.ok(!e[R.idx(5, 4, 4)] && !e[R.idx(4, 3, 4)], 'along a seam stays open');
});

test('under Tbilisi: layouts keep each thing within its depth, the computer finishes, knownEmpty stays sound', function () {
  for (var g = 0; g < 120; g++) {
    var rng = R.mulberry32(5000 + g), fleet = R.pickFleet(rng, 'tbilisi');
    assert.deepStrictEqual(fleet.map(function (o) { return R.ORES[o].size; }), [5, 4, 3, 3, 2]);
    var deps = R.randomLayout(fleet, rng);
    assert.ok(R.validLayout(fleet, deps));
    deps.forEach(function (d) {
      var b = R.band(d.ore);
      R.cellsOf(d).forEach(function (i) { var z = R.xyz(i)[2]; assert.ok(z >= b[0] && z <= b[1], d.ore + ' at horizon ' + z); });
    });
    var board = R.makeBoard(deps), kn = R.makeKnowledge(fleet), n = 0;
    for (;;) {
      var r = R.fire(board, R.choose(kn, rng, g % 2 ? 'hard' : 'easy'));
      assert.ok(r); R.learn(kn, r); n++;
      var e = R.knownEmpty(kn);
      for (var c = 0; c < R.CELLS; c++) if (e[c]) assert.ok(board.owner[c] < 0);
      if (r.done) break;
    }
  }
  var metro = { ore: 'metro', axis: 0, x: 0, y: 0, z: 1 };
  assert.strictEqual(R.cellsOf(metro), null, 'the metro does not run 5 m down');
  assert.strictEqual(R.moveTo(metro, R.idx(0, 0, 0)).z, 3, 'moved up, it sinks back to its band');
});

test('rooms keep their theme; an unknown theme falls back to the ores of Georgia', function () {
  var s = rooms.create();
  var a = s.newRoom('tbilisi');
  assert.strictEqual(a.theme, 'tbilisi');
  assert.strictEqual(R.ORES[s.state(a.code, a.token).fleet[0]].band[0], 3);
  assert.strictEqual(s.newRoom('mars').theme, 'georgia');
});

test('at sea (/lab/hamsi/): schools keep to their depths, the computer finishes, knownEmpty stays sound', function () {
  for (var g = 0; g < 120; g++) {
    var rng = R.mulberry32(9000 + g), fleet = R.pickFleet(rng, 'sea');
    assert.deepStrictEqual(fleet.map(function (o) { return R.ORES[o].size; }), [5, 4, 3, 3, 2]);
    var deps = R.randomLayout(fleet, rng);
    assert.ok(R.validLayout(fleet, deps));
    deps.forEach(function (d) {
      var b = R.band(d.ore);
      R.cellsOf(d).forEach(function (i) { var z = R.xyz(i)[2]; assert.ok(z >= b[0] && z <= b[1], d.ore + ' at layer ' + z); });
    });
    var board = R.makeBoard(deps), kn = R.makeKnowledge(fleet);
    for (;;) {
      var r = R.fire(board, R.choose(kn, rng, g % 2 ? 'hard' : 'easy'));
      assert.ok(r); R.learn(kn, r);
      var e = R.knownEmpty(kn);
      for (var c = 0; c < R.CELLS; c++) if (e[c]) assert.ok(board.owner[c] < 0);
      if (r.done) break;
    }
  }
  assert.strictEqual(R.cellsOf({ ore: 'turbot', axis: 0, x: 0, y: 0, z: 4 }), null, 'turbot lies on the bottom only');
  var s = rooms.create(), a = s.newRoom('sea');
  assert.strictEqual(a.theme, 'sea');
  assert.strictEqual(s.state(a.code, a.token).fleet[0], 'hamsi');
});

test('at sea, schools also stack (fish under fish); turbot only lies flat, the comb jelly only hangs', function () {
  var stacked = {};
  for (var g = 0; g < 300; g++) {
    var rng = R.mulberry32(12000 + g);
    R.randomLayout(R.pickFleet(rng, 'sea'), rng).forEach(function (d) { if (d.axis === 2) stacked[d.ore] = 1; });
  }
  ['hamsi', 'stavrida', 'sprat', 'whiting', 'bonito', 'bluefish', 'mullet'].forEach(function (o) { assert.ok(stacked[o], o + ' never stacked'); });
  assert.deepStrictEqual(R.axesOf('turbot'), [0, 1]);
  assert.deepStrictEqual(R.axesOf('mnemio'), [2]);
  assert.ok(R.cellsOf({ ore: 'hamsi', axis: 2, x: 0, y: 0, z: 0 }), 'a stack of anchovy fits from the surface layer down');
});
