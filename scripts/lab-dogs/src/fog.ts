// Fog of war, ported from the Rustaveli kit's logic/fog.mjs (same rules, typed).
// Values per cell: 0 unknown, 1 explored, 2 visible now. Grid coordinates [x,z], row-major.
// The pack sees in a circle around each dog, through exact cell-to-cell rays; two opaque cells
// sharing a corner close the diagonal.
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

  constructor(private map: FogMap, private rules: FogRules) {
    this.w = map.columns;
    this.h = map.rows;
    this.values = new Uint8Array(this.w * this.h);
  }

  read(x: number, z: number) { return x < 0 || z < 0 || x >= this.w || z >= this.h ? 0 : this.values[z * this.w + x]; }
  visible(c: Cell) { return this.read(c[0], c[1]) === 2; }
  explored(c: Cell) { return this.read(c[0], c[1]) > 0; }

  /** Recompute what the pack sees; what it saw before stays explored. boost widens Bublik's circle. */
  update(dogs: FogDog[], boost = 0) {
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
    return values;
  }

  reset() { this.values.fill(0); this.current = []; }

  save(): FogSave {
    const explored: number[] = [];
    for (let k = 0; k < this.values.length; k++) if (this.values[k] > 0) explored.push(k);
    return { level: this.map.id, w: this.w, h: this.h, explored };
  }

  restore(data: FogSave, dogs: FogDog[], boost = 0) {
    if (data.level !== this.map.id || data.w !== this.w || data.h !== this.h || !Array.isArray(data.explored)
      || data.explored.some((i) => !Number.isInteger(i) || i < 0 || i >= this.values.length)) throw new Error('bad fog save');
    this.reset();
    for (const k of data.explored) this.values[k] = 1;
    return this.update(dogs, boost);
  }

  /** Share of the map the pack has seen, 0..1. */
  seenShare() {
    let n = 0;
    for (let k = 0; k < this.values.length; k++) if (this.values[k]) n++;
    return n / this.values.length;
  }
}
