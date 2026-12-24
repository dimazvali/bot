// Rustaveli: the big OSM map. Fog (ported from the kit's own test), passages, exits and speed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import levelJson from '../../../public/lab/dogs/rustaveli/design/rustaveli.json';
import rulesJson from '../../../public/lab/dogs/rustaveli/design/rules-rustaveli.json';
import type { Cell, FogRules, Level, Rules } from '../src/data';
import { World, DIRS } from '../src/rules';
import { Fog, clearRay } from '../src/fog';

const level = levelJson as unknown as Level;
const rules = rulesJson as unknown as Rules;
const world = new World(level, rules);

test('fog: visibility, occlusion, memory, boost, save, reset (the kit\'s own checks)', () => {
  const toy = { id: 'test', columns: 12, rows: 12, grid: Array.from({ length: 12 }, () => Array(12).fill(0)) };
  let f = new Fog(toy, { radii: { bublik: 4, nana: 2 }, boost: 2 });
  const b = { id: 'bublik', cell: [2, 3] as Cell }, n = { id: 'nana', cell: [9, 9] as Cell, rescued: false };
  toy.grid[3][3] = 2;
  f.update([b, n]);
  assert.ok(f.visible([3, 3]) && !f.visible([4, 3]) && f.visible([9, 9]));
  toy.grid[4][2] = 2;
  assert.ok(!clearRay(toy.grid, 2, 3, 3, 4));
  toy.grid[3][3] = 1;
  f.update([b]);
  assert.ok(f.visible([4, 3]) && f.read(9, 9) === 1);
  assert.ok(!f.visible([8, 3]));
  f.update([b], 2);
  assert.ok(f.visible([8, 3]));
  const saved = f.save();
  f.reset();
  assert.ok(!f.read(8, 3));
  f.restore(saved, [n]);
  assert.equal(f.read(8, 3), 1);
  n.rescued = true;
  f.update([n]);
  assert.ok(!f.values.includes(2));
  f = new Fog(level, rules.fog as FogRules);
  f.update(level.actors.slice(0, 3));
  assert.ok(level.actors.filter((a) => f.visible(a.cell)).length < level.actors.length, 'some actors hide in the fog');
  for (let i = 0; i < 15000; i++) {
    const p: Cell = [i % 256, (i * 73) % 96], q: Cell = [(i * 19 + 13) % 256, (i * 23 + 7) % 96];
    assert.equal(clearRay(level.grid, p[0], p[1], q[0], q[1]), clearRay(level.grid, q[0], q[1], p[0], p[1]));
  }
});

test('fog: sight goes a few cells into a seen building, not through to the floor behind it', () => {
  // A 30-wide, 3-deep row of wall cells with open floor on both sides; the dog stands below it.
  const toy = { id: 'walls', columns: 40, rows: 12, grid: Array.from({ length: 12 }, () => Array(40).fill(0)) };
  for (let z = 4; z <= 6; z++) for (let x = 5; x < 35; x++) toy.grid[z][x] = 2;
  const dog = { id: 'bublik', cell: [20, 8] as Cell };
  const kit = new Fog(toy, { radii: { bublik: 5 }, boost: 0 });
  kit.update([dog]);
  assert.ok(kit.visible([20, 6]) && !kit.visible([20, 5]), 'kit rules: only the facade row');
  const f = new Fog(toy, { radii: { bublik: 5 }, boost: 0 }, { wallDepth: 10 });
  f.update([dog]);
  assert.ok(f.visible([20, 4]) && f.visible([20, 5]), 'the whole depth of the building');
  assert.ok(f.visible([10, 4]) && !f.visible([3, 4]), 'along the wall up to the depth limit, not beyond the building');
  assert.ok(!f.visible([20, 2]), 'the floor behind the building stays hidden');
  f.update([{ id: 'bublik', cell: [39, 11] as Cell }]); // more than 5 cells from every wall cell
  assert.equal(f.read(20, 4), 1, 'out of sight it stays explored');
});

test('start: three dogs, 23 officers on their routes, Niniko at Parliament, the lane locked', () => {
  const s = world.initialState();
  assert.equal(s.guards.length, 23);
  assert.equal(s.round, 1);
  for (const a of [...s.dogs, ...s.guards, ...s.props]) assert.equal(world.tile(a.cell), 0, a.id);
  assert.equal(world.openExitAt(s, [660, 157]), null);
  assert.equal(world.openExitAt(s, [698, 145]), 'square');
  assert.equal(rules.rounds, 132);
});

test('an underground passage is one hop for 2 AP, both ways', () => {
  const s = world.initialState();
  const bublik = world.dog(s, 'bublik');
  bublik.cell = [97, 122];
  const path = world.dogReach(s, 'bublik').get('98,132');
  assert.deepEqual(path, [[98, 132]]);
  const ev = world.walk(s, 'bublik', [98, 132])!;
  assert.ok(ev.some((e) => e.t === 'move' && e.hop));
  assert.equal(bublik.ap, 4);
  assert.ok(world.dogReach(s, 'bublik').get('97,122'), 'and back');
});

/** Steps from the start to every cell, passages included. */
function stepsFrom(start: Cell) {
  const dist = new Map<number, number>([[world.idx(start), 0]]);
  let q: Cell[] = [start];
  while (q.length) {
    const next: Cell[] = [];
    for (const c of q) {
      const around: Cell[] = DIRS.map((d) => [c[0] + d[0], c[1] + d[1]] as Cell);
      const hop = world.linkAt(c);
      if (hop) around.push(hop);
      for (const n of around) {
        if (world.tile(n) !== 0 || dist.has(world.idx(n))) continue;
        dist.set(world.idx(n), (dist.get(world.idx(c)) as number) + 1);
        next.push(n);
      }
    }
    q = next;
  }
  return dist;
}

test('every exit and Niniko can be reached from the metro, well inside 132 rounds', () => {
  const s = world.initialState();
  const dist = stepsFrom(world.dog(s, 'bublik').cell);
  for (const e of level.exits) {
    const d = Math.min(...e.cells.map((c) => dist.get(world.idx(c)) ?? Infinity));
    assert.ok(d < rules.rounds * rules.apPerDog, e.id + ' at ' + d);
  }
  const nin = Math.min(...DIRS.map((d) => dist.get(world.idx([world.niniko[0] + d[0], world.niniko[1] + d[1]])) ?? Infinity));
  assert.ok(nin < Infinity, 'a cell next to Niniko');
});

test('a patrol phase of 23 officers is quick, and they keep to their routes', () => {
  const s = world.initialState();
  const t0 = performance.now();
  for (let i = 0; i < 10; i++) world.patrolPhase(s);
  const ms = (performance.now() - t0) / 10;
  assert.ok(ms < 60, `patrol phase took ${ms.toFixed(1)} ms`);
  const g = s.guards.find((x) => x.id === 'guardA')!;
  assert.ok(level.patrols.guardA.some((c) => c[0] === g.cell[0] && c[1] === g.cell[1]), 'guardA is still on its route');
  assert.equal(s.round, 11);
  const t1 = performance.now();
  world.forecast(s);
  world.dogReach(s, 'bublik');
  assert.ok(performance.now() - t1 < 80, 'forecast and reach are fast enough for every tap');
});
