// Rustaveli: the big OSM map. Fog (ported from the kit's own test), passages, exits and speed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import levelJson from '../../../public/lab/dogs/rustaveli/design/rustaveli.json';
import rulesJson from '../../../public/lab/dogs/rustaveli/design/rules-rustaveli.json';
import type { Cell, FogRules, Level, Rules } from '../src/data';
import { World, DIRS, cornerId, PERK_EVERY, WALKER } from '../src/rules';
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
  const nin = Math.min(...DIRS.map((d) => dist.get(world.idx([world.niniko![0] + d[0], world.niniko![1] + d[1]])) ?? Infinity));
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

test('start: officers are scattered along their own patrols, away from the pack, facing both ways', () => {
  let seed = 7;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let westward = 0, eastward = 0;
  for (let run = 0; run < 5; run++) {
    const s = world.initialState(rng);
    const cells = new Set<string>();
    for (const g of s.guards) {
      const route = level.patrols[g.id];
      assert.ok(route.some((c) => c[0] === g.cell[0] && c[1] === g.cell[1]), g.id + ' starts on its patrol');
      assert.deepEqual(route[(g.wp + route.length - 1) % route.length], g.cell, g.id + ' walks to the next waypoint');
      for (const d of s.dogs) {
        assert.ok(Math.abs(d.cell[0] - g.cell[0]) + Math.abs(d.cell[1] - g.cell[1]) >= 14, g.id + ' starts away from the pack');
        assert.ok(!world.sees(g.cell, g.facing, d.cell), g.id + ' does not see a dog at the start');
      }
      cells.add(g.cell.join(','));
      if (g.facing[0] < 0) westward++;
      if (g.facing[0] > 0) eastward++;
    }
    assert.equal(cells.size, s.guards.length, 'no two officers on one cell');
  }
  assert.ok(westward > 10 && eastward > 10, `both directions (west ${westward}, east ${eastward})`);
  assert.deepEqual(world.initialState().guards.map((g) => g.cell), level.patrols && Object.keys(level.patrols).sort().map((id) => level.actors.find((a) => a.id === id)!.cell), 'without rng: the level as drawn');
});

test('pickups: laid out along the avenue, and food, a passer-by and scent news do what they say', () => {
  let seed = 11;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const s = world.initialState(rng);
  const list = s.pickups ?? [];
  const count = (k: string) => list.filter((p) => p.kind === k).length;
  assert.ok(count('food') >= 12 && count('friend') >= 6 && count('news') >= 12, `enough of each (${count('food')}/${count('friend')}/${count('news')})`);
  for (const p of list) {
    assert.equal(level.grid[p.cell[1]][p.cell[0]], 0, 'on open floor');
    assert.ok(s.dogs.every((d) => Math.abs(d.cell[0] - p.cell[0]) + Math.abs(d.cell[1] - p.cell[1]) > 8), 'not at the start');
  }
  assert.ok(list.filter((p) => p.kind === 'news').every((p) => !p.found), 'news starts hidden');
  assert.equal(world.initialState().pickups, undefined, 'the yard has none');

  // Put one of each right next to Bublik (open floor east of him) and walk over them.
  const b = world.dog(s, 'bublik');
  const [f, fr] = [list.find((p) => p.kind === 'food')!, list.find((p) => p.kind === 'friend')!];
  const path = world.dogReach(s, 'bublik');
  const two = [...path.values()].find((p) => p.length === 2)!;
  f.cell = [...two[0]] as Cell;
  fr.cell = [...two[1]] as Cell;
  const ap = b.ap;
  const ev = world.walk(s, 'bublik', two[1])!;
  assert.ok(ev.some((e) => e.t === 'pickup' && e.kind === 'food') && ev.some((e) => e.t === 'pickup' && e.kind === 'friend'));
  assert.equal(b.ap, ap - 2 + 2, 'two steps paid, two AP of food back');
  assert.equal(b.cover, s.round, 'covered for this round');
  assert.ok(f.taken && fr.taken);

  // Sniffing finds the news around Bublik.
  const n = list.find((p) => p.kind === 'news')!;
  n.cell = [b.cell[0] + 3, b.cell[1]] as Cell;
  world.special(s, 'bublik');
  assert.ok(n.found, 'the nose finds the news');
});

test('scent corners are message boards: the same cells and first marks in every game, food moves', () => {
  const world = new World(level, rules);
  const game = (s0: number) => {
    let seed = s0;
    return world.initialState(() => ((seed = (seed * 16807) % 2147483647) / 2147483647)).pickups!;
  };
  const a = game(7), b = game(424242);
  const corners = (p: typeof a) => p.filter((x) => x.kind === 'news').map((x) => cornerId(x.cell) + ':' + x.text);
  assert.equal(corners(a).length, 14);
  assert.equal(new Set(corners(a)).size, 14, 'distinct corners');
  assert.deepEqual(corners(a), corners(b));
  assert.ok(corners(a).every((c) => /^r-\d{1,3}-\d{1,3}:\d+$/.test(c)));
  const food = (p: typeof a) => p.filter((x) => x.kind === 'food').map((x) => cornerId(x.cell)).join();
  assert.notEqual(food(a), food(b));
});

test('fog: the debug reveal shows everything but saves and restores the real fog', () => {
  const toy = { id: 'test', columns: 12, rows: 12, grid: Array.from({ length: 12 }, () => Array(12).fill(0)) };
  const f = new Fog(toy, { radii: { bublik: 2 }, boost: 0 });
  const b = { id: 'bublik', cell: [2, 2] as Cell };
  f.update([b]);
  const before = f.save();
  f.revealAll(true);
  assert.ok(f.visible([11, 11]) && f.revealed);
  f.update([{ ...b, cell: [9, 9] as Cell }]);
  assert.ok(f.visible([0, 11]), 'stays open while the dogs move');
  assert.deepEqual(f.save(), before, 'the save keeps the real fog');
  f.revealAll(false);
  f.update([b]);
  assert.ok(!f.explored([11, 11]) && f.visible([2, 2]));
});

const seededRng = (s0: number) => { let seed = s0; return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); };

test('finds along the way out: about one every two rounds of walking, close to the shortest route', () => {
  const world = new World(level, rules);
  const route = world.routeOut();
  assert.ok(route.length > 500, `a long way (${route.length})`);
  const s = world.initialState(seededRng(5));
  const perks = (s.pickups ?? []).filter((p) => p.kind !== 'news');
  const near = perks.filter((p) => route.some((c) => Math.abs(c[0] - p.cell[0]) <= 5 && Math.abs(c[1] - p.cell[1]) <= 5));
  assert.ok(near.length >= Math.floor(route.length / PERK_EVERY) * 0.9, `${near.length} near the route of ${route.length}`);
});

test('passers-by stroll their stretches, and a dog stopped beside one is not noticed', () => {
  const world = new World(level, rules);
  const s = world.initialState(seededRng(9));
  const walkers = s.walkers ?? [];
  assert.ok(walkers.length >= Math.floor(world.routeOut().length / WALKER.every) * 0.8, `enough passers-by (${walkers.length})`);
  const road = new Set([...(level.surface?.avenue ?? []), ...(level.surface?.street ?? [])]);
  for (const w of walkers) {
    assert.ok(w.route.length >= WALKER.minRoute && w.route.every((c) => level.grid[c[1]][c[0]] === 0));
    assert.ok(w.route.every((c) => !road.has(c[1] * level.columns + c[0])), 'passers-by keep off the carriageway');
    assert.deepEqual(w.cell, w.route[w.i]);
  }
  // put a dog next to a passer-by, right in front of an officer who would otherwise see it
  const w = walkers[0], g = s.guards[0];
  const dog = s.dogs[0];
  dog.cell = [w.cell[0] + 1, w.cell[1]] as Cell;
  g.cell = [dog.cell[0] + 3, dog.cell[1]] as Cell;
  g.facing = [-1, 0];
  g.memory = null;
  s.guards = [g];
  const before = w.route.map((c) => c.join()).indexOf(w.cell.join());
  const ev = world.patrolPhase(s);
  assert.ok(ev.some((e) => e.t === 'cover' && e.dog === dog.id), 'covered');
  assert.ok(!ev.some((e) => e.t === 'spot'), 'not spotted');
  assert.notEqual(w.route.map((c) => c.join()).indexOf(w.cell.join()), before, 'the passer-by walked on');
});

test('an officer who spots a dog radios the others nearby, who go and look', () => {
  const world = new World(level, rules);
  const s = world.initialState();
  const [a, b, far] = s.guards;
  const dog = s.dogs[0];
  for (const d of s.dogs.slice(1)) d.rescued = true; // one dog, so nobody is caught before the others move
  s.walkers = [];
  a.cell = [dog.cell[0] + 7, dog.cell[1]] as Cell; a.facing = [-1, 0];
  b.cell = [dog.cell[0] + 4, dog.cell[1] + 10] as Cell; b.facing = [1, 0];
  far.cell = [dog.cell[0] + 60, dog.cell[1]] as Cell;
  for (const g of s.guards) g.memory = null;
  s.guards = [a, b, far];
  const ev = world.patrolPhase(s);
  const radio = ev.find((e) => e.t === 'radio') as Extract<(typeof ev)[number], { t: 'radio' }> | undefined;
  assert.ok(radio && radio.guard === a.id, 'radioed');
  assert.ok(radio!.to.includes(b.id) && !radio!.to.includes(far.id), 'only those in range');
  assert.ok(ev.some((e) => e.t === 'guardTurn' && e.guard === b.id && e.mode === 'search'), 'the other goes and looks');
});
