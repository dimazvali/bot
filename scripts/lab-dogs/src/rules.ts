// The rules of the first mission, with no rendering: grid, line of sight, paths, dog actions and the
// patrol phase. Every mutation returns a list of events that the scene replays as animation.
import type { Cell, Level, Rules } from './data';

export const DOG_IDS = ['bublik', 'nana', 'gela'] as const;
export type DogId = (typeof DOG_IDS)[number];

/** Neighbour order fixed by the rules: north, east, south, west. */
export const DIRS: Cell[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export interface Dog { id: DogId; cell: Cell; ap: number; rescued: boolean; exit: string | null }

export interface Memory { cell: Cell; dog: DogId; validFor: number }

export interface Guard {
  id: string;
  cell: Cell;
  /** Unit vector the guard looks along, [dx, dz]. */
  facing: [number, number];
  /** Index into its patrol of the waypoint it walks to. */
  wp: number;
  memory: Memory | null;
}

export interface Noise { id: number; cell: Cell; radius: number; by: string }

export type Outcome = 'escape' | 'capture' | 'timeout';

export interface State {
  round: number;
  phase: 'dogs' | 'over';
  outcome: Outcome | null;
  dogs: Dog[];
  guards: Guard[];
  /** Cells taken by actors that never move (Niniko, the cat). */
  props: { id: string; cell: Cell }[];
  doorOpen: boolean;
  helpUsed: boolean;
  /** Specials used this round, by dog id. */
  usedThisRound: DogId[];
  /** Bublik sniffed this round: the forecast stays on until the patrol phase. */
  forecast: boolean;
  noises: Noise[];
  seq: number;
}

export type GameEvent =
  | { t: 'move'; actor: string; cell: Cell; run: boolean }
  | { t: 'spot'; guard: string; dog: DogId; cell: Cell; first: boolean }
  | { t: 'rescue'; dog: DogId; exit: string }
  | { t: 'noise'; cell: Cell; radius: number; by: string }
  | { t: 'ability'; dog: DogId; kind: 'sniff' | 'help' | 'bark' }
  | { t: 'door' }
  | { t: 'guardTurn'; guard: string; mode: GuardMode }
  | { t: 'capture'; guard: string; dog: DogId }
  | { t: 'round'; round: number }
  | { t: 'over'; outcome: Outcome };

export type GuardMode = 'chase' | 'search' | 'noise' | 'patrol';

const key = (c: Cell) => c[0] + ',' + c[1];
export const sameCell = (a: Cell, b: Cell) => a[0] === b[0] && a[1] === b[1];
export const manhattan = (a: Cell, b: Cell) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
const dist2 = (a: Cell, b: Cell) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

export function facingFromYaw(yawDeg: number): [number, number] {
  const r = (yawDeg * Math.PI) / 180;
  const clean = (v: number) => Math.round(v * 1e9) / 1e9;
  return [clean(Math.sin(r)), clean(Math.cos(r))];
}

/** Static facts about the level, shared by every state of a match. */
export class World {
  readonly level: Level;
  readonly rules: Rules;
  readonly cols: number;
  readonly rows: number;
  private exitByCell = new Map<string, string>();
  readonly doorCells: Cell[];
  readonly patrols: Record<string, Cell[]>;
  readonly niniko: Cell;

  constructor(level: Level, rules: Rules) {
    this.level = level;
    this.rules = rules;
    this.cols = level.columns;
    this.rows = level.rows;
    this.patrols = level.patrols;
    for (const e of level.exits) for (const c of e.cells) this.exitByCell.set(key(c), e.id);
    this.doorCells = level.exits.filter((e) => rules.exitRules[e.id] === 'requiresHelp').flatMap((e) => e.cells);
    const nin = level.actors.find((a) => a.id === 'niniko');
    if (!nin) throw new Error('level has no niniko');
    this.niniko = nin.cell;
  }

  inside(c: Cell) { return c[0] >= 0 && c[1] >= 0 && c[0] < this.cols && c[1] < this.rows; }
  tile(c: Cell) { return this.inside(c) ? this.level.grid[c[1]][c[0]] : 2; }
  opaque(c: Cell) { return this.tile(c) === 2; }
  exitAt(c: Cell) { return this.exitByCell.get(key(c)) ?? null; }

  /** The exit id if this cell rescues a dog right now. */
  openExitAt(s: State, c: Cell) {
    const id = this.exitAt(c);
    if (!id) return null;
    return this.rules.exitRules[id] === 'open' || s.doorOpen ? id : null;
  }

  initialState(): State {
    const lv = this.level;
    const spec = (id: string) => {
      const a = lv.actors.find((x) => x.id === id);
      if (!a) throw new Error('level has no actor ' + id);
      return a;
    };
    const guardIds = Object.keys(lv.patrols).sort();
    return {
      round: 1,
      phase: 'dogs',
      outcome: null,
      dogs: DOG_IDS.map((id) => ({ id, cell: [...spec(id).cell] as Cell, ap: this.rules.apPerDog, rescued: false, exit: null })),
      guards: guardIds.map((id) => {
        const a = spec(id);
        return { id, cell: [...a.cell] as Cell, facing: facingFromYaw(a.yawDeg), wp: 1 % lv.patrols[id].length, memory: null };
      }),
      props: this.rules.neutralActors.map((id) => ({ id, cell: [...spec(id).cell] as Cell })),
      doorOpen: false,
      helpUsed: false,
      usedThisRound: [],
      forecast: false,
      noises: [],
      seq: 0,
    };
  }

  // ---------- sight ----------

  /** Line of sight from cell centre to cell centre. */
  lineOfSight(a: Cell, b: Cell) {
    const ax = a[0] + 0.5, az = a[1] + 0.5, bx = b[0] + 0.5, bz = b[1] + 0.5;
    const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]);
    const z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]);
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) {
        if (!this.opaque([x, z])) continue;
        if ((x === a[0] && z === a[1]) || (x === b[0] && z === b[1])) continue;
        if (segmentCrossesSquare(ax, az, bx, bz, x, z)) return false;
      }
    // Through an exact corner between two closed cells: blocked. In doubled units the centres are odd
    // and lattice corners even, so walk the segment's integer points.
    const dx = 2 * (b[0] - a[0]), dz = 2 * (b[1] - a[1]);
    const g = gcd(Math.abs(dx), Math.abs(dz));
    if (g > 1 && dx !== 0 && dz !== 0) {
      const sx = dx / g, sz = dz / g;
      for (let k = 1; k < g; k++) {
        const px = 2 * a[0] + 1 + k * sx, pz = 2 * a[1] + 1 + k * sz;
        if (px % 2 !== 0 || pz % 2 !== 0) continue;
        const cx = px / 2, cz = pz / 2;
        const sides: [Cell, Cell] = sx * sz > 0 ? [[cx, cz - 1], [cx - 1, cz]] : [[cx - 1, cz - 1], [cx, cz]];
        if (this.opaque(sides[0]) && this.opaque(sides[1])) return false;
      }
    }
    return true;
  }

  /** Is cell c inside this guard's 90° cone, within 7 m, and in line of sight? */
  sees(guardCell: Cell, facing: [number, number], c: Cell) {
    const dx = c[0] - guardCell[0], dz = c[1] - guardCell[1];
    const d2 = dx * dx + dz * dz;
    const r = this.rules.guards.viewRadius;
    if (d2 === 0 || d2 > r * r + 1e-9) return false;
    const half = ((this.rules.guards.viewAngleDeg / 2) * Math.PI) / 180;
    if (facing[0] * dx + facing[1] * dz < Math.sqrt(d2) * Math.cos(half) - 1e-9) return false;
    return this.lineOfSight(guardCell, c);
  }

  /** Every walkable cell a guard sees from where it stands. */
  viewCells(guardCell: Cell, facing: [number, number]): Cell[] {
    const out: Cell[] = [];
    const r = this.rules.guards.viewRadius;
    for (let z = guardCell[1] - r; z <= guardCell[1] + r; z++)
      for (let x = guardCell[0] - r; x <= guardCell[0] + r; x++) {
        const c: Cell = [x, z];
        if (this.inside(c) && this.tile(c) !== 2 && this.sees(guardCell, facing, c)) out.push(c);
      }
    return out;
  }

  // ---------- occupancy and paths ----------

  occupant(s: State, c: Cell): string | null {
    for (const d of s.dogs) if (!d.rescued && sameCell(d.cell, c)) return d.id;
    for (const g of s.guards) if (sameCell(g.cell, c)) return g.id;
    for (const p of s.props) if (sameCell(p.cell, c)) return p.id;
    return null;
  }

  private walkable(s: State, c: Cell, self: string) {
    if (this.tile(c) !== 0) return false;
    const o = this.occupant(s, c);
    return o === null || o === self;
  }

  /**
   * Walking paths for a dog: BFS within its AP. An open exit ends a path (the dog is rescued there),
   * so it is never walked through.
   */
  dogReach(s: State, dogId: DogId): Map<string, Cell[]> {
    const dog = this.dog(s, dogId);
    const paths = new Map<string, Cell[]>();
    if (dog.rescued) return paths;
    const start = dog.cell;
    const maxSteps = Math.floor(dog.ap / this.rules.actions.walk.cost);
    paths.set(key(start), []);
    let frontier: Cell[] = [start];
    for (let step = 1; step <= maxSteps && frontier.length; step++) {
      const next: Cell[] = [];
      for (const c of frontier) {
        if (step > 1 && this.openExitAt(s, c)) continue;
        for (const d of DIRS) {
          const n: Cell = [c[0] + d[0], c[1] + d[1]];
          if (paths.has(key(n)) || !this.walkable(s, n, dogId)) continue;
          paths.set(key(n), [...(paths.get(key(c)) as Cell[]), n]);
          next.push(n);
        }
      }
      frontier = next;
    }
    paths.delete(key(start));
    return paths;
  }

  /** Dash targets: three free cells in a straight line, or fewer if an open exit comes first. */
  dogRuns(s: State, dogId: DogId): Cell[][] {
    const dog = this.dog(s, dogId);
    const run = this.rules.actions.run;
    if (dog.rescued || dog.ap < run.cost) return [];
    const len = run.cells ?? 3;
    const out: Cell[][] = [];
    for (const d of DIRS) {
      const path: Cell[] = [];
      let c = dog.cell;
      for (let i = 0; i < len; i++) {
        c = [c[0] + d[0], c[1] + d[1]];
        if (!this.walkable(s, c, dogId)) break;
        path.push(c);
        if (this.openExitAt(s, c)) break;
      }
      const last = path[path.length - 1];
      if (path.length === len || (last && this.openExitAt(s, last))) out.push(path);
    }
    return out;
  }

  dog(s: State, id: DogId) {
    const d = s.dogs.find((x) => x.id === id);
    if (!d) throw new Error('no dog ' + id);
    return d;
  }

  activeDogs(s: State) { return s.dogs.filter((d) => !d.rescued); }

  // ---------- dog actions ----------

  /** Spot checks for a dog standing on cell c during the dog phase. */
  private spotCheck(s: State, dog: Dog, ev: GameEvent[]) {
    for (const g of s.guards) {
      if (!this.sees(g.cell, g.facing, dog.cell)) continue;
      const first = !g.memory;
      g.memory = { cell: [...dog.cell] as Cell, dog: dog.id, validFor: s.round };
      ev.push({ t: 'spot', guard: g.id, dog: dog.id, cell: [...dog.cell] as Cell, first });
    }
  }

  private rescue(s: State, dog: Dog, exit: string, ev: GameEvent[]) {
    dog.rescued = true;
    dog.exit = exit;
    dog.ap = 0;
    ev.push({ t: 'rescue', dog: dog.id, exit });
    if (this.activeDogs(s).length === 0) this.finish(s, 'escape', ev);
  }

  private finish(s: State, outcome: Outcome, ev: GameEvent[]) {
    s.phase = 'over';
    s.outcome = outcome;
    ev.push({ t: 'over', outcome });
  }

  private walkPath(s: State, dog: Dog, path: Cell[], run: boolean, ev: GameEvent[]) {
    for (const c of path) {
      dog.cell = [...c] as Cell;
      ev.push({ t: 'move', actor: dog.id, cell: [...c] as Cell, run });
      const exit = this.openExitAt(s, c);
      if (exit) { this.rescue(s, dog, exit, ev); return; }
      this.spotCheck(s, dog, ev);
    }
  }

  canAct(s: State, dogId: DogId) {
    const d = this.dog(s, dogId);
    return s.phase === 'dogs' && !d.rescued;
  }

  walk(s: State, dogId: DogId, target: Cell): GameEvent[] | null {
    if (!this.canAct(s, dogId)) return null;
    const path = this.dogReach(s, dogId).get(key(target));
    if (!path) return null;
    const dog = this.dog(s, dogId);
    dog.ap -= path.length * this.rules.actions.walk.cost;
    const ev: GameEvent[] = [];
    this.walkPath(s, dog, path, false, ev);
    return ev;
  }

  dash(s: State, dogId: DogId, target: Cell): GameEvent[] | null {
    if (!this.canAct(s, dogId)) return null;
    const path = this.dogRuns(s, dogId).find((p) => sameCell(p[p.length - 1], target));
    if (!path) return null;
    const dog = this.dog(s, dogId);
    const run = this.rules.actions.run;
    dog.ap -= run.cost;
    const ev: GameEvent[] = [];
    this.walkPath(s, dog, path, true, ev);
    if (run.noise) this.addNoise(s, path[path.length - 1], run.noise, dogId, ev);
    return ev;
  }

  private addNoise(s: State, cell: Cell, radius: number, by: string, ev: GameEvent[]) {
    s.noises.push({ id: ++s.seq, cell: [...cell] as Cell, radius, by });
    ev.push({ t: 'noise', cell: [...cell] as Cell, radius, by });
  }

  /** Why a dog's special is unavailable, or null if it can be used now. */
  specialBlock(s: State, dogId: DogId): string | null {
    if (!this.canAct(s, dogId)) return 'Собака уже не во дворе';
    const kind = this.rules.dogs[dogId].special;
    const a = this.rules.actions[kind];
    const dog = this.dog(s, dogId);
    if (kind === 'help') {
      if (s.doorOpen || s.helpUsed) return 'Подъезд уже открыт';
      if (manhattan(dog.cell, this.niniko) > (a.range ?? 1)) return 'Подойди вплотную к Нинико';
    } else if (s.usedThisRound.includes(dogId)) return 'Уже в этом раунде';
    if (dog.ap < a.cost) return 'Не хватает ОД';
    return null;
  }

  special(s: State, dogId: DogId): GameEvent[] | null {
    if (this.specialBlock(s, dogId)) return null;
    const kind = this.rules.dogs[dogId].special;
    const a = this.rules.actions[kind];
    const dog = this.dog(s, dogId);
    dog.ap -= a.cost;
    const ev: GameEvent[] = [{ t: 'ability', dog: dogId, kind }];
    if (kind === 'sniff') { s.usedThisRound.push(dogId); s.forecast = true; }
    if (kind === 'bark') { s.usedThisRound.push(dogId); this.addNoise(s, dog.cell, a.noise ?? 9, dogId, ev); }
    if (kind === 'help') {
      s.helpUsed = true;
      s.doorOpen = true;
      ev.push({ t: 'door' });
      for (const d of this.activeDogs(s)) {
        const exit = this.openExitAt(s, d.cell);
        if (exit && s.phase === 'dogs') this.rescue(s, d, exit, ev);
      }
    }
    return ev;
  }

  // ---------- patrol phase ----------

  /** Next step from a guard towards target: BFS N,E,S,W; unreachable → towards the nearest reachable cell. */
  guardStep(s: State, g: Guard, target: Cell): Cell | null {
    const prev = new Map<string, string | null>([[key(g.cell), null]]);
    const order: Cell[] = [g.cell];
    for (let i = 0; i < order.length; i++) {
      const c = order[i];
      if (sameCell(c, target)) break;
      for (const d of DIRS) {
        const n: Cell = [c[0] + d[0], c[1] + d[1]];
        if (prev.has(key(n)) || !this.walkable(s, n, g.id)) continue;
        prev.set(key(n), key(c));
        order.push(n);
      }
    }
    let goal: Cell = target;
    if (!prev.has(key(target))) {
      let best = g.cell, bestD = dist2(g.cell, target);
      for (const c of order) { // BFS order already breaks ties by distance, then N,E,S,W
        const d = dist2(c, target);
        if (d < bestD) { best = c; bestD = d; }
      }
      goal = best;
    }
    if (sameCell(goal, g.cell)) return null;
    let k = key(goal);
    while (prev.get(k) !== key(g.cell)) k = prev.get(k) as string;
    const [x, z] = k.split(',').map(Number);
    return [x, z];
  }

  private visibleDog(s: State, g: Guard): Dog | null {
    const seen = this.activeDogs(s).filter((d) => this.sees(g.cell, g.facing, d.cell));
    seen.sort((a, b) => dist2(a.cell, g.cell) - dist2(b.cell, g.cell) || (a.id < b.id ? -1 : 1));
    return seen[0] ?? null;
  }

  private adjacentDog(s: State, g: Guard): Dog | null {
    const near = this.activeDogs(s).filter((d) => manhattan(d.cell, g.cell) <= this.rules.guards.captureManhattan);
    near.sort((a, b) => (a.id < b.id ? -1 : 1));
    return near[0] ?? null;
  }

  private heardNoise(s: State, g: Guard): Noise | null {
    for (let i = s.noises.length - 1; i >= 0; i--) {
      const n = s.noises[i];
      if (manhattan(n.cell, g.cell) <= n.radius) return n;
    }
    return null;
  }

  /** Runs the whole patrol phase on s (A, then B) and starts the next round. */
  patrolPhase(s: State): GameEvent[] {
    const ev: GameEvent[] = [];
    if (s.phase !== 'dogs') return ev;
    const G = this.rules.guards;
    for (const g of s.guards) {
      const caught = this.adjacentDog(s, g);
      if (caught) { ev.push({ t: 'capture', guard: g.id, dog: caught.id }); this.finish(s, 'capture', ev); return ev; }

      let mode: GuardMode;
      let target: Cell;
      let budget: number;
      let heard: Noise | null = null;
      const vis = this.visibleDog(s, g);
      if (vis) {
        mode = 'chase'; target = vis.cell; budget = G.chaseSteps;
        const first = !g.memory;
        g.memory = { cell: [...vis.cell] as Cell, dog: vis.id, validFor: s.round + 1 };
        ev.push({ t: 'spot', guard: g.id, dog: vis.id, cell: [...vis.cell] as Cell, first });
      } else if (g.memory && g.memory.validFor >= s.round) {
        mode = 'search'; target = g.memory.cell; budget = G.chaseSteps;
      } else if ((heard = this.heardNoise(s, g))) {
        mode = 'noise'; target = heard.cell; budget = G.investigateSteps;
      } else {
        mode = 'patrol'; target = this.patrols[g.id][g.wp]; budget = G.patrolSteps;
      }
      ev.push({ t: 'guardTurn', guard: g.id, mode });

      let steps = 0;
      let guardRail = 0;
      while (steps < budget && guardRail++ < 64) {
        if (sameCell(g.cell, target)) {
          if (mode === 'patrol') {
            g.wp = (g.wp + 1) % this.patrols[g.id].length;
            target = this.patrols[g.id][g.wp];
            continue;
          }
          // Reached the spot to check: nothing here. Back to the interrupted waypoint next round.
          if (mode === 'search') g.memory = null;
          break;
        }
        const next = this.guardStep(s, g, target);
        if (!next) break;
        g.facing = [next[0] - g.cell[0], next[1] - g.cell[1]];
        g.cell = next;
        steps++;
        ev.push({ t: 'move', actor: g.id, cell: [...next] as Cell, run: mode === 'chase' });
        const caughtNow = this.adjacentDog(s, g);
        if (caughtNow) { ev.push({ t: 'capture', guard: g.id, dog: caughtNow.id }); this.finish(s, 'capture', ev); return ev; }
        const seen = this.visibleDog(s, g);
        if (seen) {
          const first = !g.memory;
          if (mode !== 'chase' || !sameCell(target, seen.cell)) ev.push({ t: 'spot', guard: g.id, dog: seen.id, cell: [...seen.cell] as Cell, first });
          g.memory = { cell: [...seen.cell] as Cell, dog: seen.id, validFor: s.round + 1 };
          mode = 'chase'; target = seen.cell; budget = Math.max(budget, G.chaseSteps);
        }
      }
    }

    // Noise fades and old memories expire after the patrol phase.
    s.noises = [];
    for (const g of s.guards) if (g.memory && g.memory.validFor <= s.round) g.memory = null;

    if (s.round >= this.rules.rounds) { this.finish(s, 'timeout', ev); return ev; }
    s.round++;
    s.usedThisRound = [];
    s.forecast = false;
    for (const d of this.activeDogs(s)) d.ap = this.rules.apPerDog;
    ev.push({ t: 'round', round: s.round });
    return ev;
  }

  /** What the coming patrol phase will do from this state, without touching it. */
  forecast(s: State) {
    const copy = cloneState(s);
    const ev = this.patrolPhase(copy);
    const paths: Record<string, Cell[]> = {};
    for (const g of s.guards) paths[g.id] = [];
    for (const e of ev) if (e.t === 'move' && paths[e.actor]) paths[e.actor].push(e.cell);
    const capture = ev.find((e) => e.t === 'capture') as Extract<GameEvent, { t: 'capture' }> | undefined;
    // The guards as they would stand: if the round ended, cones come from the copy.
    const views = copy.guards.map((g) => ({ id: g.id, cell: g.cell, facing: g.facing, cells: this.viewCells(g.cell, g.facing) }));
    return { paths, views, capture: capture ?? null };
  }
}

export function cloneState(s: State): State {
  return JSON.parse(JSON.stringify(s));
}

/** Does the segment pass through the open interior of square [x,x+1]×[z,z+1]? */
export function segmentCrossesSquare(ax: number, az: number, bx: number, bz: number, x: number, z: number) {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  const clip = (p: number, q: number) => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  if (!clip(-dx, ax - x) || !clip(dx, x + 1 - ax) || !clip(-dz, az - z) || !clip(dz, z + 1 - az)) return false;
  if (t1 - t0 <= 1e-9) return false;
  const tm = (t0 + t1) / 2, mx = ax + dx * tm, mz = az + dz * tm;
  const e = 1e-9;
  return mx > x + e && mx < x + 1 - e && mz > z + e && mz < z + 1 - e;
}

export { key as cellKey };
