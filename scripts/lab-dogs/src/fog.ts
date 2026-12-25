// Fog of war, ported from the Rustaveli kit's logic/fog.mjs (same rules, typed).
// Values per cell: 0 unknown, 1 explored, 2 visible now. Grid coordinates [x,z], row-major.
// The pack sees in a circle around each dog, through exact cell-to-cell rays; two opaque cells
// sharing a corner close the diagonal.
// Game option on top of the kit (wallDepth): sight goes on into a seen building, through its wall
// cells, a few cells deep. Rays stop at the first wall cell, so otherwise only a strip of facade
// would show and the rest of the building would be cut away. Officers never stand on wall cells,
// so this is purely visual. (Not the whole building: the grid merges a city block into one.)
import type { Cell, FogRules } from './data';

export interface FogMap { id?: string; columns: number; rows: number; grid: number[][] }
export interface FogDog { id: string; cell: Cell; rescued?: boolean }
export interface FogSave { level: string | undefined; w: number; h: number; explored: number[] }

export function clearRay(grid: number[][], x: number, z: number, u: number, v: number) {
  const ax = Math.abs(u - x), az = Math.abs(v - z), sx = Math.sign(u - x), sz = Math.sign(v - z);
  let ix = 0, iz = 0;
  while (x !== u || z !== v) {
    const d = (2 * ix + 1) * az - (2 * iz + 1) * ax;
    if (!d && grid[z][x + sx] === 2 && grid[z + sz][x] === 2) return false;
    if (d <= 0) { x += sx; ix++; }
    if (d >= 0) { z += sz; iz++; }
    if ((x !== u || z !== v) && grid[z][x] === 2) return false;
  }
  return true;
}

export class Fog {
  readonly values: Uint8Array;
  private current: number[] = [];
  private w: number;
  private h: number;
  /** How deep (in cells) sight goes into the walls of a seen building; 0 = kit rules. */
  private wallDepth: number;
  /** Scratch for the wall spread: depth per cell, -1 = untouched (reset after each use). */
  private depth: Int8Array | null = null;
  /** Debug: the whole map shown; the real fog waits here and is what gets saved. */
  private hiddenFog: Uint8Array | null = null;

  constructor(private map: FogMap, private rules: FogRules, opts: { wallDepth?: number } = {}) {
    this.w = map.columns;
    this.h = map.rows;
    this.values = new Uint8Array(this.w * this.h);
    this.wallDepth = Math.min(opts.wallDepth ?? 0, 120);
    if (this.wallDepth > 0) this.depth = new Int8Array(this.w * this.h).fill(-1);
  }

  read(x: number, z: number) { return x < 0 || z < 0 || x >= this.w || z >= this.h ? 0 : this.values[z * this.w + x]; }
  visible(c: Cell) { return this.read(c[0], c[1]) === 2; }
  explored(c: Cell) { return this.read(c[0], c[1]) > 0; }

  /** Debug: show the whole map (on) or put the real fog back (off; call update() after). */
  revealAll(on: boolean) {
    if (on === !!this.hiddenFog) return;
    if (on) { this.hiddenFog = this.values.slice(); this.values.fill(2); }
    else { this.values.set(this.hiddenFog as Uint8Array); this.hiddenFog = null; }
  }

  get revealed() { return !!this.hiddenFog; }

  /** Recompute what the pack sees; what it saw before stays explored. boost widens Bublik's circle. */
  update(dogs: FogDog[], boost = 0) {
    if (this.hiddenFog) return this.values;
    const { values, w, h } = this;
    const grid = this.map.grid;
    for (const k of this.current) values[k] = 1;
    this.current = [];
    for (const d of dogs) {
      const base = this.rules.radii[d.id];
      if (d.rescued || base === undefined) continue;
      const [x, z] = d.cell;
      const r = base + (d.id === 'bublik' ? boost : 0);
      for (let j = Math.max(0, z - r); j <= Math.min(h - 1, z + r); j++)
        for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) {
          const k = j * w + i;
          if (values[k] === 2 || (i - x) ** 2 + (j - z) ** 2 > r * r || !clearRay(grid, x, z, i, j)) continue;
          values[k] = 2;
          this.current.push(k);
        }
    }
    if (this.depth) this.spreadIntoWalls();
    return values;
  }

  /** From every seen wall cell, sight spreads through connected wall cells, up to wallDepth deep. */
  private spreadIntoWalls() {
    const { values, w, h } = this, grid = this.map.grid, depth = this.depth as Int8Array, cur = this.current;
    const queue: number[] = [];
    for (const k of cur) if (grid[Math.floor(k / w)][k % w] === 2) { depth[k] = 0; queue.push(k); }
    for (let q = 0; q < queue.length; q++) {
      const k = queue[q], dk = depth[k];
      if (dk >= this.wallDepth) continue;
      const x = k % w, z = (k - x) / w;
      for (const [nx, nz] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) {
        if (nx < 0 || nz < 0 || nx >= w || nz >= h || grid[nz][nx] !== 2) continue;
        const m = nz * w + nx;
        if (depth[m] !== -1) continue;
        depth[m] = dk + 1;
        queue.push(m);
        if (values[m] !== 2) { values[m] = 2; cur.push(m); }
      }
    }
    for (const k of queue) depth[k] = -1;
  }

  reset() { (this.hiddenFog ?? this.values).fill(0); this.current = []; }

  save(): FogSave {
    const explored: number[] = [];
    const real = this.hiddenFog ?? this.values;
    for (let k = 0; k < real.length; k++) if (real[k] > 0) explored.push(k);
    return { level: this.map.id, w: this.w, h: this.h, explored };
  }

  restore(data: FogSave, dogs: FogDog[], boost = 0) {
    if (data.level !== this.map.id || data.w !== this.w || data.h !== this.h || !Array.isArray(data.explored)
      || data.explored.some((i) => !Number.isInteger(i) || i < 0 || i >= this.values.length)) throw new Error('bad fog save');
    this.reset();
    for (const k of data.explored) this.values[k] = 1;
    return this.update(dogs, boost);
  }
}
