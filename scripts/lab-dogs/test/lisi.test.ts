// Lisi: the lakeside map with relief, between the yard and Rustaveli. The kit's level runs on the game's rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import levelJson from '../../../public/lab/dogs/lisi/design/lisi.json';
import rulesJson from '../../../public/lab/dogs/lisi/design/rules-lisi.json';
import type { Cell, Level, Rules } from '../src/data';
import { World, DIRS, cornerId } from '../src/rules';
import { Terrain } from '../src/terrain';

const level = levelJson as unknown as Level;
const rules = rulesJson as unknown as Rules;
const world = new World(level, rules);

function seededRng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}

test('the pack can walk from the shore to the shelter gate', () => {
  const s = world.initialState();
  const gate = new Set(level.exits.flatMap((e) => e.cells).map((c) => c[0] + ',' + c[1]));
  assert.ok(gate.size > 10, 'the goal circle became exit cells');
  for (const id of ['bublik', 'nana', 'gela'] as const) {
    const start = world.dog(s, id).cell;
    const seen = new Set([start[0] + ',' + start[1]]);
    const queue: Cell[] = [start];
    let found = false;
    for (let q = 0; q < queue.length && !found; q++) {
      for (const d of DIRS) {
        const n: Cell = [queue[q][0] + d[0], queue[q][1] + d[1]];
        const k = n[0] + ',' + n[1];
        if (seen.has(k) || level.grid[n[1]]?.[n[0]] !== 0) continue;
        if (gate.has(k)) { found = true; break; }
        seen.add(k);
        queue.push(n);
      }
    }
    assert.ok(found, `${id} reaches the gate`);
  }
});

test('no Niniko here: Nana has nobody to call, and nothing breaks', () => {
  const s = world.initialState(seededRng(3));
  assert.equal(world.niniko, null);
  assert.equal(world.specialBlock(s, 'nana'), 'none');
  assert.equal(world.special(s, 'nana'), null);
  assert.ok(world.specialBlock(s, 'bublik') === null && world.specialBlock(s, 'gela') === null);
  // a full patrol phase runs: ten officers, passers-by and finds
  assert.equal(s.guards.length, 10);
  assert.ok((s.walkers ?? []).length > 5, 'passers-by');
  assert.ok((s.pickups ?? []).some((p) => p.kind === 'food'), 'food along the way');
  world.patrolPhase(s);
  assert.equal(s.round, 2);
});

test('boards on Lisi have their own ids', () => {
  assert.equal(cornerId([12, 34], 'lisi'), 'l-12-34');
  assert.equal(cornerId([12, 34], 'rustaveli-osm'), 'r-12-34');
});

test('relief: heights between the corners, a cell as a plane', () => {
  const t = new Terrain(level);
  const H = level.heights as number[][];
  assert.equal(H.length, level.rows + 1);
  assert.equal(H[0].length, level.columns + 1);
  assert.ok(Math.abs(t.at(10, 20) - H[20][10]) < 1e-4);
  const mid = t.at(10.5, 20.5), p = t.plane([10, 20]);
  assert.ok(Math.abs(mid - p.y) < 1e-4);
  assert.ok(Math.abs(p.sx - (H[20][11] - H[20][10] + H[21][11] - H[21][10]) / 2) < 1e-4);
  const flat = new Terrain({ ...level, heights: undefined });
  assert.equal(flat.at(10, 20), 0);
});
