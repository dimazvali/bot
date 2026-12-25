// The rules of the first mission, with no rendering: grid, line of sight, paths, dog actions and the
// patrol phase. Every mutation returns a list of events that the scene replays as animation.
import type { Cell, Level, Rules } from './data';

export const DOG_IDS = ['bublik', 'nana', 'gela'] as const;
export type DogId = (typeof DOG_IDS)[number];

/** Neighbour order fixed by the rules: north, east, south, west. */
export const DIRS: Cell[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export interface Dog {
  id: DogId; cell: Cell; ap: number; rescued: boolean; exit: string | null;
  /** A kind passer-by covers the dog: officers do not notice it while round <= cover. */
  cover?: number;
}

/** Things lying about the city (city missions only): food (+2 AP), a kind passer-by (cover for the
 *  coming patrol phase), and scent news on corners and fences (+1 AP and a line of gossip). News is
 *  hidden until Bublik sniffs nearby or a dog steps on it by chance. */
export type PickupKind = 'food' | 'friend' | 'news';
export interface Pickup { id: number; kind: PickupKind; cell: Cell; taken: boolean; found: boolean; text: number }

export const PICKUP = { foodAp: 2, newsAp: 1, sniffRadius: 10 };

/** Finds along the shortest way from the start to an exit: one every this many cells of it (about every
 *  two rounds of a dog's walk), food twice as often as a kind passer-by. */
export const PERK_EVERY = 12;

/** Passers-by (city missions): they stroll back and forth along a stretch of pavement, `steps` cells a round.
 *  A dog that ends its turn right next to one (sides or corners) goes unnoticed by the officers that round. */
export const WALKER = { steps: 2, every: 22, minRoute: 6, maxRoute: 14 };

export interface Walker { id: string; cell: Cell; route: Cell[]; i: number; dir: 1 | -1 }

/** A scent corner's id on the server, where players leave their own marks: the same cell in every game. */
/** A message board's id on the server: r- on Rustaveli, l- on Lisi, then the cell. */
export const cornerId = (c: Cell, level?: string) => `${level === 'lisi' ? 'l' : 'r'}-${c[0]}-${c[1]}`;

/** A small seeded generator: the corners stand in the same places for everyone. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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
  pickups?: Pickup[];
  walkers?: Walker[];
}

export type GameEvent =
  | { t: 'move'; actor: string; cell: Cell; run: boolean; hop?: boolean }
  | { t: 'spot'; guard: string; dog: DogId; cell: Cell; first: boolean }
  | { t: 'radio'; guard: string; to: string[]; cell: Cell }
  | { t: 'cover'; dog: DogId; by: string }
  | { t: 'rescue'; dog: DogId; exit: string }
  | { t: 'noise'; cell: Cell; radius: number; by: string }
  | { t: 'ability'; dog: DogId; kind: 'sniff' | 'help' | 'bark' }
  | { t: 'door' }
  | { t: 'pickup'; dog: DogId; id: number; kind: PickupKind; text: number }
  | { t: 'guardTurn'; guard: string; mode: GuardMode }
  | { t: 'capture'; guard: string; dog: DogId }
  | { t: 'round'; round: number }
  | { t: 'over'; outcome: Outcome };

export type GuardMode = 'chase' | 'search' | 'noise' | 'patrol';
/** Why a special cannot be used: the dog is out, the door is already open, too far from Niniko,
 *  already used this round, not enough AP. */
export type BlockReason = 'gone' | 'open' | 'far' | 'used' | 'ap' | 'none';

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
  /** Niniko, whom Nana calls to open a door; Lisi has none. */
  readonly niniko: Cell | null;
  /** Underground passages by linear index of either end: the other end. */
  private links = new Map<number, Cell>();
  readonly linkCost: number;

  constructor(level: Level, rules: Rules) {
    this.level = level;
    this.rules = rules;
    this.cols = level.columns;
    this.rows = level.rows;
    this.patrols = level.patrols;
    for (const e of level.exits) for (const c of e.cells) this.exitByCell.set(key(c), e.id);
    this.doorCells = level.exits.filter((e) => rules.exitRules[e.id] === 'requiresHelp').flatMap((e) => e.cells);
    this.niniko = level.actors.find((a) => a.id === 'niniko')?.cell ?? null;
    this.linkCost = rules.linkCost ?? 2;
    for (const l of level.links ?? []) {
      this.links.set(this.idx(l.cells[0]), l.cells[1]);
      this.links.set(this.idx(l.cells[1]), l.cells[0]);
    }
  }

  idx(c: Cell) { return c[1] * this.cols + c[0]; }
  linkAt(c: Cell) { return this.links.get(this.idx(c)) ?? null; }

  /** Cells taken by actors, by linear index. */
  private occupancy(s: State) {
    const m = new Map<number, string>();
    for (const d of s.dogs) if (!d.rescued) m.set(this.idx(d.cell), d.id);
    for (const g of s.guards) m.set(this.idx(g.cell), g.id);
    for (const p of s.props) m.set(this.idx(p.cell), p.id);
    return m;
  }

  /** AP a walking path costs: one per step, the passage price for a hop through a link. */
  pathCost(from: Cell, path: Cell[]) {
    let cost = 0, prev = from;
    for (const c of path) { cost += manhattan(prev, c) === 1 ? this.rules.actions.walk.cost : this.linkCost; prev = c; }
    return cost;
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

  /** The starting state. With rng, every officer starts at a random point of its own patrol, walking
   *  either way along it (patrols are round trips), but never within 14 cells of a dog nor seeing one. */
  initialState(rng?: () => number): State {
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
      ...(rng ? { pickups: this.scatterPickups(rng) } : {}),
      ...(rng ? { walkers: this.scatterWalkers(rng) } : {}),
      guards: rng ? this.scatterGuards(guardIds, rng) : guardIds.map((id) => {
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

  /** Lay out the pickups: the map is cut into bands across the avenue; each band gets a bowl of food,
   *  every other one a passer-by, and one scent corner on a floor cell beside a wall (a corner or fence).
   *  The corners are the players' message boards, so they come from a fixed seed and stand in the same
   *  places in every game, each with its own first mark (text = band); food and passers-by are random.
   *  Nothing within 8 cells of the pack's start, on an exit or on a link. */
  private scatterPickups(rng: () => number): Pickup[] {
    const dogs = DOG_IDS.map((id) => (this.level.actors.find((a) => a.id === id) as { cell: Cell }).cell);
    const busy = new Set<string>(this.level.actors.map((a) => key(a.cell)));
    const ok = (c: Cell) => this.tile(c) === 0 && !this.exitAt(c) && !this.linkAt(c) && !busy.has(key(c))
      && dogs.every((d) => manhattan(d, c) > 8);
    const byWall = (c: Cell) => DIRS.filter((d) => {
      const n: Cell = [c[0] + d[0], c[1] + d[1]];
      return this.inside(n) && this.tile(n) === 2;
    }).length;
    const out: Pickup[] = [];
    const bands = 14, width = this.cols / bands;
    const place = (kind: PickupKind, band: number, want: (c: Cell) => boolean, r: () => number, text: number) => {
      for (let tries = 0; tries < 400; tries++) {
        const c: Cell = [Math.floor((band + r()) * width), Math.floor(r() * this.rows)];
        if (!ok(c) || !want(c)) continue;
        busy.add(key(c));
        out.push({ id: out.length, kind, cell: c, taken: false, found: false, text });
        return;
      }
    };
    const fixed = seeded(1913);
    for (let b = 0; b < bands; b++) place('news', b, (c) => byWall(c) >= 1, fixed, b);
    for (let b = 0; b < bands; b++) {
      place('food', b, () => true, rng, Math.floor(rng() * 1000));
      if (b % 2 === 1) place('friend', b, () => true, rng, Math.floor(rng() * 1000));
    }
    // and along the shortest way out, close to it, so a pack that keeps moving meets one every two rounds or so
    const route = this.routeOut();
    for (let i = PERK_EVERY, n = 0; i < route.length - 4; i += PERK_EVERY, n++) {
      const p = route[i];
      for (let tries = 0; tries < 60; tries++) {
        const c: Cell = [p[0] + Math.floor(rng() * 11) - 5, p[1] + Math.floor(rng() * 11) - 5];
        if (!ok(c) || manhattan(c, p) < 2) continue;
        busy.add(key(c));
        out.push({ id: out.length, kind: n % 3 === 2 ? 'friend' : 'food', cell: c, taken: false, found: false, text: Math.floor(rng() * 1000) });
        break;
      }
    }
    return out;
  }

  private route: Cell[] | null = null;

  /** The shortest way on foot from the pack's start to the nearest exit (links left out). */
  routeOut(): Cell[] {
    if (this.route) return this.route;
    const start = (this.level.actors.find((a) => a.id === 'bublik') as { cell: Cell }).cell;
    const prev = new Int32Array(this.cols * this.rows).fill(-1);
    const s0 = this.idx(start);
    prev[s0] = s0;
    const queue = [s0];
    let end = -1;
    for (let q = 0; q < queue.length && end < 0; q++) {
      const k = queue[q], c: Cell = [k % this.cols, Math.floor(k / this.cols)];
      if (this.exitAt(c)) { end = k; break; }
      for (const d of DIRS) {
        const n: Cell = [c[0] + d[0], c[1] + d[1]];
        if (this.tile(n) !== 0) continue;
        const m = this.idx(n);
        if (prev[m] >= 0) continue;
        prev[m] = k;
        queue.push(m);
      }
    }
    const path: Cell[] = [];
    for (let k = end; k >= 0 && k !== s0; k = prev[k]) path.push([k % this.cols, Math.floor(k / this.cols)]);
    return (this.route = path.reverse());
  }

  /** Passers-by along the way out: each strolls a stretch of floor of its own, starting somewhere on it. */
  private scatterWalkers(rng: () => number): Walker[] {
    const route = this.routeOut();
    const dogs = DOG_IDS.map((id) => (this.level.actors.find((a) => a.id === id) as { cell: Cell }).cell);
    const busy = new Set<string>(this.level.actors.map((a) => key(a.cell)));
    const out: Walker[] = [];
    for (let i = WALKER.every; i < route.length - 4; i += WALKER.every) {
      const p = route[i];
      for (let tries = 0; tries < 40; tries++) {
        const a: Cell = [p[0] + Math.floor(rng() * 9) - 4, p[1] + Math.floor(rng() * 9) - 4];
        if (!this.pavement(a) || this.exitAt(a) || busy.has(key(a)) || dogs.some((d) => manhattan(d, a) < 10)) continue;
        const stretch = this.stroll(a, WALKER.minRoute + Math.floor(rng() * (WALKER.maxRoute - WALKER.minRoute + 1)), rng);
        if (stretch.length < WALKER.minRoute) continue;
        const at = Math.floor(rng() * stretch.length);
        busy.add(key(a));
        out.push({ id: 'w' + out.length, cell: [...stretch[at]] as Cell, route: stretch, i: at, dir: rng() < 0.5 ? 1 : -1 });
        break;
      }
    }
    return out;
  }

  /** Open floor off the carriageway (the level's avenue and street surfaces): where people walk. */
  private pavement(c: Cell) {
    if (this.tile(c) !== 0) return false;
    this.roadway ??= new Set([...(this.level.surface?.avenue ?? []), ...(this.level.surface?.street ?? [])]);
    return !this.roadway.has(this.idx(c));
  }
  private roadway: Set<number> | null = null;

  /** A walk of about `len` cells from a over pavement (no exits, no links), heading one way. */
  private stroll(a: Cell, len: number, rng: () => number): Cell[] {
    const path: Cell[] = [a];
    const seen = new Set([key(a)]);
    let d = DIRS[Math.floor(rng() * 4)];
    while (path.length < len) {
      const c = path[path.length - 1];
      const options = [d, ...DIRS.filter((x) => x !== d)].filter((x) => {
        const n: Cell = [c[0] + x[0], c[1] + x[1]];
        return this.pavement(n) && !this.exitAt(n) && !this.linkAt(n) && !seen.has(key(n));
      });
      if (!options.length) break;
      d = rng() < 0.8 ? options[0] : options[Math.floor(rng() * options.length)];
      const n: Cell = [c[0] + d[0], c[1] + d[1]];
      seen.add(key(n));
      path.push(n);
    }
    return path;
  }

  /** The passer-by right next to this cell, if any. */
  walkerNear(s: State, c: Cell) {
    return s.walkers?.find((w) => Math.abs(w.cell[0] - c[0]) <= 1 && Math.abs(w.cell[1] - c[1]) <= 1) ?? null;
  }

  /** An officer who spots a dog radios its cell to the others in range; they go and look. */
  private radio(s: State, from: Guard, dog: DogId, cell: Cell, ev: GameEvent[]) {
    const r = this.rules.guards.radio;
    if (!r) return;
    const to: string[] = [];
    for (const g of s.guards) {
      if (g === from || manhattan(g.cell, cell) > r || (g.memory && g.memory.validFor >= s.round + 1)) continue;
      g.memory = { cell: [...cell] as Cell, dog, validFor: s.round + this.rules.guards.memoryRounds };
      to.push(g.id);
    }
    if (to.length) ev.push({ t: 'radio', guard: from.id, to, cell: [...cell] as Cell });
  }

  private pickupAt(s: State, c: Cell) { return s.pickups?.find((p) => !p.taken && sameCell(p.cell, c)) ?? null; }

  private take(s: State, dog: Dog, p: Pickup, ev: GameEvent[]) {
    p.taken = true;
    p.found = true;
    if (p.kind === 'food') dog.ap += PICKUP.foodAp;
    if (p.kind === 'news') dog.ap += PICKUP.newsAp;
    if (p.kind === 'friend') dog.cover = s.round;
    ev.push({ t: 'pickup', dog: dog.id, id: p.id, kind: p.kind, text: p.text });
  }

  /** Is this dog in plain view of officers (not covered by a passer-by)? */
  private exposed(s: State, d: Dog) { return !(d.cover !== undefined && d.cover >= s.round); }

  private scatterGuards(ids: string[], rng: () => number): Guard[] {
    const dogs = DOG_IDS.map((id) => (this.level.actors.find((a) => a.id === id) as { cell: Cell }).cell);
    const taken = new Set<string>();
    const at = (route: Cell[], i: number) => {
      const cell = route[i], next = route[(i + 1) % route.length];
      return { cell, facing: [Math.sign(next[0] - cell[0]), Math.sign(next[1] - cell[1])] as [number, number] };
    };
    return ids.map((id) => {
      const route = this.patrols[id];
      let pick = 0;
      for (let tries = 0; tries < 40; tries++) {
        const i = Math.floor(rng() * route.length), { cell, facing } = at(route, i);
        if (taken.has(key(cell)) || dogs.some((d) => manhattan(d, cell) < 14 || this.sees(cell, facing, d))) continue;
        pick = i;
        break;
      }
      const { cell, facing } = at(route, pick);
      taken.add(key(cell));
      return { id, cell: [...cell] as Cell, facing, wp: (pick + 1) % route.length, memory: null };
    });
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
   * Walking paths for a dog within its AP: steps cost 1, an underground passage costs linkCost.
   * An open exit ends a path (the dog is rescued there), so it is never walked through.
   * Cheapest first; ties keep the N, E, S, W order.
   */
  dogReach(s: State, dogId: DogId): Map<string, Cell[]> {
    const dog = this.dog(s, dogId);
    const paths = new Map<string, Cell[]>();
    if (dog.rescued) return paths;
    const occ = this.occupancy(s);
    const free = (c: Cell) => this.tile(c) === 0 && (!occ.has(this.idx(c)) || occ.get(this.idx(c)) === dogId);
    const walkCost = this.rules.actions.walk.cost;
    const best = new Map<number, number>([[this.idx(dog.cell), 0]]);
    const route = new Map<number, Cell[]>([[this.idx(dog.cell), []]]);
    const buckets: Cell[][] = Array.from({ length: dog.ap + 1 }, () => []);
    buckets[0].push(dog.cell);
    for (let cost = 0; cost <= dog.ap; cost++) {
      for (let i = 0; i < buckets[cost].length; i++) {
        const c = buckets[cost][i];
        const k = this.idx(c);
        if (best.get(k) !== cost) continue;
        if (cost > 0 && this.openExitAt(s, c)) continue;
        const base = route.get(k) as Cell[];
        const next: [Cell, number][] = DIRS.map((d) => [[c[0] + d[0], c[1] + d[1]] as Cell, walkCost]);
        const hop = this.linkAt(c);
        if (hop) next.push([hop, this.linkCost]);
        for (const [n, step] of next) {
          const nc = cost + step;
          if (nc > dog.ap || !free(n)) continue;
          const nk = this.idx(n);
          if (best.has(nk) && (best.get(nk) as number) <= nc) continue;
          best.set(nk, nc);
          route.set(nk, [...base, n]);
          buckets[nc].push(n);
        }
      }
    }
    for (const [k, p] of route) if (p.length) paths.set(key([k % this.cols, Math.floor(k / this.cols)]), p);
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
    if (!this.exposed(s, dog)) return;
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
      const hop = manhattan(dog.cell, c) > 1;
      dog.cell = [...c] as Cell;
      ev.push({ t: 'move', actor: dog.id, cell: [...c] as Cell, run, ...(hop ? { hop } : {}) });
      const p = this.pickupAt(s, c);
      if (p) this.take(s, dog, p, ev);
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
    dog.ap -= this.pathCost(dog.cell, path);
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

  /** Why a dog's special is unavailable (a code the interface puts into words), or null if it can be used now. */
  specialBlock(s: State, dogId: DogId): BlockReason | null {
    if (!this.canAct(s, dogId)) return 'gone';
    const kind = this.rules.dogs[dogId].special;
    const a = this.rules.actions[kind];
    const dog = this.dog(s, dogId);
    if (kind === 'help') {
      if (!this.niniko) return 'none';
      if (s.doorOpen || s.helpUsed) return 'open';
      if (manhattan(dog.cell, this.niniko) > (a.range ?? 1)) return 'far';
    } else if (s.usedThisRound.includes(dogId)) return 'used';
    if (dog.ap < a.cost) return 'ap';
    return null;
  }

  special(s: State, dogId: DogId): GameEvent[] | null {
    if (this.specialBlock(s, dogId)) return null;
    const kind = this.rules.dogs[dogId].special;
    const a = this.rules.actions[kind];
    const dog = this.dog(s, dogId);
    dog.ap -= a.cost;
    const ev: GameEvent[] = [{ t: 'ability', dog: dogId, kind }];
    if (kind === 'sniff') {
      s.usedThisRound.push(dogId);
      s.forecast = true;
      // Bublik's nose also finds the scent news around him.
      for (const p of s.pickups ?? []) if (p.kind === 'news' && dist2(p.cell, dog.cell) <= PICKUP.sniffRadius ** 2) p.found = true;
    }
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

  /**
   * Next step from a guard towards target: BFS N,E,S,W through a window around both; unreachable →
   * towards the nearest reachable cell (straight-line distance, then BFS order).
   */
  guardStep(s: State, g: Guard, target: Cell): Cell | null {
    const occ = this.occupancy(s);
    const pad = 12;
    const x0 = Math.max(0, Math.min(g.cell[0], target[0]) - pad), x1 = Math.min(this.cols - 1, Math.max(g.cell[0], target[0]) + pad);
    const z0 = Math.max(0, Math.min(g.cell[1], target[1]) - pad), z1 = Math.min(this.rows - 1, Math.max(g.cell[1], target[1]) + pad);
    const w = x1 - x0 + 1, h = z1 - z0 + 1;
    const local = (x: number, z: number) => (z - z0) * w + (x - x0);
    const prev = new Int32Array(w * h).fill(-2);
    const order = new Int32Array(w * h);
    let head = 0, tail = 0;
    const start = local(g.cell[0], g.cell[1]);
    prev[start] = -1;
    order[tail++] = start;
    const goal = target[0] >= x0 && target[0] <= x1 && target[1] >= z0 && target[1] <= z1 ? local(target[0], target[1]) : -1;
    const grid = this.level.grid;
    while (head < tail) {
      const k = order[head++];
      if (k === goal) break;
      const cx = (k % w) + x0, cz = Math.floor(k / w) + z0;
      for (const d of DIRS) {
        const nx = cx + d[0], nz = cz + d[1];
        if (nx < x0 || nx > x1 || nz < z0 || nz > z1) continue;
        const n = local(nx, nz);
        if (prev[n] !== -2 || grid[nz][nx] !== 0) continue;
        const o = occ.get(nz * this.cols + nx);
        if (o !== undefined && o !== g.id) continue;
        prev[n] = k;
        order[tail++] = n;
      }
    }
    let end = goal >= 0 && prev[goal] !== -2 ? goal : -1;
    if (end < 0) {
      let bestD = dist2(g.cell, target);
      end = start;
      for (let i = 0; i < tail; i++) { // BFS order already breaks ties by distance, then N,E,S,W
        const k = order[i];
        const d = dist2([(k % w) + x0, Math.floor(k / w) + z0], target);
        if (d < bestD) { bestD = d; end = k; }
      }
    }
    if (end === start) return null;
    let k = end;
    while (prev[k] !== start) k = prev[k];
    return [(k % w) + x0, Math.floor(k / w) + z0];
  }

  private visibleDog(s: State, g: Guard): Dog | null {
    const seen = this.activeDogs(s).filter((d) => this.exposed(s, d) && this.sees(g.cell, g.facing, d.cell));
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
    // a dog that stopped right next to a passer-by is not noticed this round
    for (const d of this.activeDogs(s)) {
      const w = this.walkerNear(s, d.cell);
      if (w && this.exposed(s, d)) { d.cover = s.round; ev.push({ t: 'cover', dog: d.id, by: w.id }); }
    }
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
        g.memory = { cell: [...vis.cell] as Cell, dog: vis.id, validFor: s.round + G.memoryRounds };
        ev.push({ t: 'spot', guard: g.id, dog: vis.id, cell: [...vis.cell] as Cell, first });
        if (first) this.radio(s, g, vis.id, vis.cell, ev);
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
          g.memory = { cell: [...seen.cell] as Cell, dog: seen.id, validFor: s.round + G.memoryRounds };
          if (first) this.radio(s, g, seen.id, seen.cell, ev);
          mode = 'chase'; target = seen.cell; budget = Math.max(budget, G.chaseSteps);
        }
      }
    }

    // The passers-by stroll on, back and forth along their stretches.
    for (const w of s.walkers ?? []) {
      for (let k = 0; k < WALKER.steps; k++) {
        if (w.i + w.dir < 0 || w.i + w.dir >= w.route.length) w.dir = w.dir === 1 ? -1 : 1;
        w.i += w.dir;
        w.cell = [...w.route[w.i]] as Cell;
        ev.push({ t: 'move', actor: w.id, cell: [...w.cell] as Cell, run: false });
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
