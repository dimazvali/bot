// A greedy bot: proof that the mission can be won under these rules, and a tripwire for balance edits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import levelJson from '../../../public/lab/dogs/design/sololaki.json';
import rulesJson from '../../../public/lab/dogs/design/rules.json';
import type { Cell, Level, Rules } from '../src/data';
import { World, DIRS, cellKey, cloneState, type State } from '../src/rules';

const world = new World(levelJson as unknown as Level, rulesJson as unknown as Rules);

/** Steps from every cell to the nearest open exit, around walls and props. */
function exitDistance(s: State): Map<string, number> {
  const dist = new Map<string, number>();
  let q: Cell[] = [];
  for (const e of world.level.exits) for (const c of e.cells) if (world.openExitAt(s, c)) { dist.set(cellKey(c), 0); q.push(c); }
  while (q.length) {
    const next: Cell[] = [];
    for (const c of q) for (const d of DIRS) {
      const n: Cell = [c[0] + d[0], c[1] + d[1]];
      if (world.tile(n) !== 0 || dist.has(cellKey(n))) continue;
      dist.set(cellKey(n), (dist.get(cellKey(c)) as number) + 1);
      next.push(n);
    }
    q = next;
  }
  return dist;
}

function seenBy(s: State, c: Cell) { return s.guards.some((g) => world.sees(g.cell, g.facing, c)); }

/** Each dog walks as close to an exit as it can without being seen or caught by the forecast; staying put counts. */
function playRound(s: State) {
  for (const dog of world.activeDogs(s)) {
    if (s.phase !== 'dogs') return;
    const dist = exitDistance(s);
    const here = { path: [] as Cell[], d: dist.get(cellKey(dog.cell)) ?? 99, seen: false };
    const options = [here, ...[...world.dogReach(s, dog.id).entries()]
      .map(([k, path]) => ({ path, d: dist.get(k) ?? 99, seen: path.some((c) => seenBy(s, c)) }))]
      .sort((a, b) => Number(b.d === 0) - Number(a.d === 0) || Number(a.seen) - Number(b.seen) || a.d - b.d || a.path.length - b.path.length);
    for (const o of options) {
      const trial = cloneState(s);
      if (o.path.length) world.walk(trial, dog.id, o.path[o.path.length - 1]);
      if (trial.phase === 'over' || !world.forecast(trial).capture) {
        if (o.path.length) world.walk(s, dog.id, o.path[o.path.length - 1]);
        break;
      }
    }
  }
  world.patrolPhase(s);
}

test('a careful greedy pack gets out of the yard in 10 rounds', () => {
  const s = world.initialState();
  while (s.phase === 'dogs') playRound(s);
  assert.equal(s.outcome, 'escape', `ended with ${s.outcome} on round ${s.round}: ` + JSON.stringify(s.dogs.map((d) => [d.id, d.cell, d.exit])));
});
