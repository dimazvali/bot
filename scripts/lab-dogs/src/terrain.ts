// Ground height of a level with relief (Lisi): heights[z][x] are given at cell corners, (rows + 1) × (columns + 1),
// in world units. Levels without heights are flat at 0.
import type { Cell, Level } from './data';

export class Terrain {
  /** Corners per row and per column. */
  readonly w: number;
  readonly h: number;
  /** Row-major corner heights, or null for a flat level. */
  readonly data: Float32Array | null;

  constructor(level: Level) {
    this.w = level.columns + 1;
    this.h = level.rows + 1;
    this.data = level.heights ? Float32Array.from(level.heights.flat()) : null;
  }

  private corner(x: number, z: number) {
    const d = this.data as Float32Array;
    return d[Math.min(this.h - 1, Math.max(0, z)) * this.w + Math.min(this.w - 1, Math.max(0, x))];
  }

  /** Height at a world point (x, z), bilinear between the corners. */
  at(x: number, z: number) {
    if (!this.data) return 0;
    const cx = Math.min(this.w - 1.0001, Math.max(0, x)), cz = Math.min(this.h - 1.0001, Math.max(0, z));
    const i = Math.floor(cx), j = Math.floor(cz), fx = cx - i, fz = cz - j;
    const a = this.corner(i, j), b = this.corner(i + 1, j), c = this.corner(i, j + 1), d = this.corner(i + 1, j + 1);
    return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
  }

  /** A cell as a plane: height at its centre and the slopes along x and z (for overlays that lie on it). */
  plane(c: Cell) {
    if (!this.data) return { y: 0, sx: 0, sz: 0 };
    const a = this.corner(c[0], c[1]), b = this.corner(c[0] + 1, c[1]), d = this.corner(c[0], c[1] + 1), e = this.corner(c[0] + 1, c[1] + 1);
    return { y: (a + b + d + e) / 4, sx: (b - a + e - d) / 2, sz: (d - a + e - b) / 2 };
  }
}
