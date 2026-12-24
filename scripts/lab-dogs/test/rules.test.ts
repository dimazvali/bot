import { test } from 'node:test';
import assert from 'node:assert/strict';
import levelJson from '../../../public/lab/dogs/design/sololaki.json';
import rulesJson from '../../../public/lab/dogs/design/rules.json';
import type { Cell, Level, Rules } from '../src/data';
import { World, cloneState, type State, type DogId } from '../src/rules';

const level = levelJson as unknown as Level;
const rules = rulesJson as unknown as Rules;
const world = () => new World(level, rules);

/** A state with only the given dogs on the board (others rescued), guards placed as asked. */
function setup(w: World, dogs: Partial<Record<DogId, Cell>>, guards: Record<string, { cell: Cell; facing: [number, number] }> = {}): State {
  const s = w.initialState();
  for (const d of s.dogs) {
    const c = dogs[d.id];
    if (c) d.cell = c; else { d.rescued = true; d.exit = 'test'; d.ap = 0; }
  }
  for (const g of s.guards) {
    const o = guards[g.id];
    if (o) { g.cell = o.cell; g.facing = o.facing; } else g.cell = [g.id === 'guardA' ? 23 : 22, 23]; // parked far away
  }
  return s;
}

test('start: three dogs, Niniko, the cat and two officers, all on free cells', () => {
  const w = world();
  const s = w.initialState();
  assert.equal(s.dogs.length, 3);
  assert.equal(s.guards.length, 2);
  assert.deepEqual(s.props.map((p) => p.id).sort(), ['cat', 'niniko']);
  for (const a of [...s.dogs, ...s.guards, ...s.props]) assert.equal(w.tile(a.cell), 0, a.id);
  assert.deepEqual(s.guards.map((g) => g.id), ['guardA', 'guardB']);
  assert.deepEqual(s.guards[1].facing, [-1, 0]);
});

test('one step costs exactly 1 AP; a path costs its length', () => {
  const w = world();
  const s = w.initialState();
  w.walk(s, 'bublik', [10, 19]);
  assert.equal(w.dog(s, 'bublik').ap, 5);
  w.walk(s, 'bublik', [8, 18]);
  assert.equal(w.dog(s, 'bublik').ap, 2);
  assert.equal(w.walk(s, 'bublik', [8, 14]), null, 'out of AP range');
});

test('no dash through the bin; dash costs 2 and makes noise of radius 4', () => {
  const w = world();
  const s = setup(w, { gela: [10, 15] });
  const runs = w.dogRuns(s, 'gela');
  assert.ok(!runs.some((p) => p[0][1] === 14), 'north through the bin');
  const ev = w.dash(s, 'gela', [7, 15]);
  assert.ok(ev);
  assert.equal(w.dog(s, 'gela').ap, 4);
  assert.deepEqual(s.noises.map((n) => [n.cell, n.radius]), [[[7, 15], 4]]);
});

test('seen behind the bench, hidden behind the bin, hidden through a car', () => {
  const w = world();
  assert.ok(w.sees([12, 12], [0, -1], [12, 7]), 'bench (type 1) keeps sight');
  assert.ok(!w.sees([10, 17], [0, -1], [10, 12]), 'bin (type 2) hides');
  assert.ok(!w.sees([16, 16], [0, -1], [16, 11]), 'sedan hides');
  assert.ok(!w.sees([12, 12], [0, 1], [12, 7]), 'behind the back');
  assert.ok(w.sees([12, 12], [0, -1], [12, 5]), '7 m inclusive');
  assert.ok(!w.sees([12, 12], [0, -1], [12, 4]), '8 m is too far');
  assert.ok(w.sees([12, 12], [0, -1], [8, 8]), '45° edge of the cone is inside');
  assert.ok(!w.sees([12, 12], [0, -1], [7, 8]), 'outside 90°');
});

test('a ray through the exact corner between two closed cells is blocked', () => {
  const grid = Array.from({ length: 5 }, () => [0, 0, 0, 0, 0]);
  grid[1][2] = 2; grid[2][1] = 2;
  const tiny: Level = { ...level, columns: 5, rows: 5, grid, exits: [], patrols: {} };
  const w = new World(tiny, rules);
  assert.ok(!w.lineOfSight([0, 0], [3, 3]));
  grid[2][1] = 1;
  assert.ok(w.lineOfSight([0, 0], [3, 3]), 'one closed side is not enough');
  grid[2][1] = 0; grid[1][2] = 0; grid[1][1] = 2;
  assert.ok(!w.lineOfSight([0, 0], [3, 3]));
});

test('every cell passed is checked, a dash included; the last visible cell is remembered', () => {
  const w = world();
  const s = setup(w, { gela: [9, 21] }, { guardA: { cell: [6, 18], facing: [1, 0] } });
  const ev = w.dash(s, 'gela', [9, 18])!;
  assert.equal(ev.filter((e) => e.t === 'spot').length, 3, 'all three dash cells are in the cone');
  assert.deepEqual(s.guards[0].memory?.cell, [9, 18]);
  assert.equal(s.guards[0].memory?.validFor, 1, 'for the coming patrol phase only');
  const s2 = setup(w, { gela: [12, 19] }, { guardA: { cell: [12, 13], facing: [0, 1] } });
  w.walk(s2, 'gela', [11, 19]);
  assert.equal(s2.guards[0].memory, null, 'the vine trellis hides the dog');
});

test('Gela barks and leaves the cone; the officer goes to check where the bark was', () => {
  const w = world();
  const s = setup(w, { gela: [12, 3] }, { guardB: { cell: [15, 8], facing: [0, 1] } });
  w.special(s, 'gela');
  assert.equal(w.dog(s, 'gela').ap, 5);
  assert.equal(w.specialBlock(s, 'gela'), 'Уже в этом раунде');
  w.walk(s, 'gela', [9, 3]);
  const ev = w.patrolPhase(s);
  assert.ok(ev.some((e) => e.t === 'guardTurn' && e.mode === 'noise'));
  const g = s.guards.find((x) => x.id === 'guardB')!;
  assert.ok(Math.abs(g.cell[0] - 12) + Math.abs(g.cell[1] - 3) < 10, 'walked towards the bark');
  assert.equal(s.noises.length, 0, 'noise fades after the patrol');
  assert.equal(w.specialBlock(s, 'gela'), null, 'bark is back next round');
});

test('Nana next to Niniko opens the door for everyone and rescues dogs already on it', () => {
  const w = world();
  const s = setup(w, { nana: [3, 12], bublik: [0, 3] });
  assert.equal(w.openExitAt(s, [0, 3]), null, 'locked door is plain floor');
  assert.equal(w.specialBlock(s, 'bublik'), null);
  const far = setup(w, { nana: [5, 12] });
  assert.equal(w.specialBlock(far, 'nana'), 'Подойди вплотную к Нинико');
  const ev = w.special(s, 'nana')!;
  assert.ok(s.doorOpen);
  assert.ok(ev.some((e) => e.t === 'rescue' && e.dog === 'bublik' && e.exit === 'door'));
  assert.equal(w.dog(s, 'nana').ap, 4);
  assert.equal(w.specialBlock(s, 'nana'), 'Подъезд уже открыт');
});

test('a rescued dog gets no AP and is no target; the third rescue wins at once, even on turn 10', () => {
  const w = world();
  const s = setup(w, { bublik: [9, 2] }, { guardA: { cell: [9, 5], facing: [0, -1] } });
  s.round = 10;
  const ev = w.walk(s, 'bublik', [9, 1])!;
  assert.ok(!ev.some((e) => e.t === 'rescue'));
  const ev2 = w.walk(s, 'bublik', [9, 0])!;
  assert.ok(ev2.some((e) => e.t === 'rescue'));
  assert.equal(s.outcome, 'escape');
  assert.deepEqual(w.patrolPhase(s), [], 'no patrol after the end');
});

test('capture: a dog next to an officer when it starts or after a step', () => {
  const w = world();
  const s = setup(w, { nana: [12, 14] }, { guardA: { cell: [12, 13], facing: [0, -1] } });
  const ev = w.patrolPhase(s);
  assert.ok(ev.some((e) => e.t === 'capture'), 'adjacent at the start of its move');
  assert.ok(!ev.some((e) => e.t === 'move'));
  // On the patrol from [8,11] to [8,13] the officer turns south and steps next to the dog at [8,14].
  const s2 = setup(w, { nana: [7, 13] }, { guardA: { cell: [8, 11], facing: [1, 0] } });
  const ev2 = w.patrolPhase(s2);
  assert.ok(ev2.some((e) => e.t === 'move') && ev2.some((e) => e.t === 'capture'), 'after a step');
  assert.equal(s2.outcome, 'capture');
});

test('patrol starts towards the second waypoint and keeps walking past a reached one', () => {
  const w = world();
  const s = setup(w, { bublik: [22, 22] }, { guardA: { cell: [8, 11], facing: [0, 1] } });
  w.patrolPhase(s);
  const g = s.guards[0];
  assert.deepEqual(g.cell, [9, 13], 'two steps to [8,13], then one towards [13,13]');
  assert.equal(g.wp, 2);
  assert.deepEqual(g.facing, [1, 0]);
});

test('timeout after the patrol of round 10; forecast leaves the state untouched', () => {
  const w = world();
  const s = setup(w, { bublik: [2, 21] });
  s.round = 10;
  const before = JSON.stringify(s);
  const f = w.forecast(s);
  assert.equal(JSON.stringify(s), before);
  assert.ok(f.paths.guardA);
  const ev = w.patrolPhase(s);
  assert.equal(s.outcome, 'timeout');
  assert.ok(ev.some((e) => e.t === 'over'));
  const s2 = cloneState(w.initialState());
  w.patrolPhase(s2);
  assert.equal(s2.round, 2);
  assert.ok(s2.dogs.every((d) => d.ap === 6));
});
