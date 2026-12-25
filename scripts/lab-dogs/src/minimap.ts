// The city minimap: the grid laid out along the avenue (it does not turn with the camera). Unknown cells
// stay dark, explored ones dim; landmarks, exits, the pack, officers the pack can see and the camera's
// view are drawn on top. A tap pans the camera there. The base is one pixel per cell on an offscreen
// canvas, scaled up to the screen canvas so labels stay sharp.
import type { Kit } from './assets';
import type { Cell } from './data';
import type { Fog } from './fog';

const PALETTE: Record<string, [number, number, number]> = {
  floor: [216, 190, 155], park: [133, 163, 103], street: [137, 150, 161], avenue: [54, 85, 104],
  water: [62, 128, 158], wall: [147, 92, 66], explored: [60, 83, 96], unknown: [13, 32, 43],
};

export interface MiniActor { cell: Cell; color: string; size?: number }

export class Minimap {
  private ctx: CanvasRenderingContext2D;
  private base: HTMLCanvasElement;
  private bctx: CanvasRenderingContext2D;
  private img: ImageData;
  private px: Uint32Array;
  /** RGBA of every cell when visible and when explored; unknown is one colour. */
  private lit: Uint32Array;
  private dim: Uint32Array;
  private w: number;
  private h: number;
  private unknown = ((255 << 24) | (PALETTE.unknown[2] << 16) | (PALETTE.unknown[1] << 8) | PALETTE.unknown[0]) >>> 0;
  /** Drawn turned 180°, so it agrees with a camera that looks against the grid (the default view of
   *  the avenue does: screen-right is world −x there). */
  flipped = false;
  /** Id of the landmark to label. */
  highlight: string | null = null;

  constructor(private canvas: HTMLCanvasElement, private kit: Kit, private fog: Fog | null, onPick: (c: Cell) => void) {
    const L = kit.level;
    this.w = L.columns;
    this.h = L.rows;
    this.base = document.createElement('canvas');
    this.base.width = this.w;
    this.base.height = this.h;
    this.bctx = this.base.getContext('2d') as CanvasRenderingContext2D;
    this.ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    this.img = this.bctx.createImageData(this.w, this.h);
    this.px = new Uint32Array(this.img.data.buffer);
    const n = this.w * this.h, types = new Uint8Array(n), names = ['floor', 'park', 'street', 'avenue', 'water'];
    // water (Lisi) is drawn as water, not as a wall, although the dogs cannot cross it
    ['park', 'street', 'avenue', 'water'].forEach((name, k) => { for (const i of L.surface?.[name] ?? []) types[i] = k + 1; });
    const rgba = (c: number[], k = 1) => ((255 << 24) | (Math.round(c[2] * k) << 16) | (Math.round(c[1] * k) << 8) | Math.round(c[0] * k)) >>> 0;
    this.lit = new Uint32Array(n);
    this.dim = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      const wall = L.grid[Math.floor(i / this.w)][i % this.w];
      const solid = wall && names[types[i]] !== 'water';
      this.lit[i] = rgba(solid ? PALETTE.wall : PALETTE[names[types[i]]]);
      this.dim[i] = rgba(solid ? PALETTE.explored : PALETTE[names[types[i]]], 0.55);
    }
    let drag = false;
    const pick = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      const x = Math.floor(((e.clientX - r.left) * this.w) / r.width), z = Math.floor(((e.clientY - r.top) * this.h) / r.height);
      onPick(this.flipped ? [this.w - 1 - x, this.h - 1 - z] : [x, z]);
    };
    canvas.addEventListener('pointerdown', (e) => { drag = true; canvas.setPointerCapture(e.pointerId); pick(e); e.stopPropagation(); });
    canvas.addEventListener('pointermove', (e) => { if (drag) pick(e); });
    canvas.addEventListener('pointerup', () => { drag = false; });
    canvas.addEventListener('pointercancel', () => { drag = false; });
    this.paintBase();
  }

  /** Repaint the terrain under the fog (after the fog changed). */
  paintBase() {
    const v = this.fog?.values, px = this.px, unknown = this.unknown;
    for (let i = 0; i < px.length; i++) {
      const s = v ? v[i] : 2;
      px[i] = s === 2 ? this.lit[i] : s === 1 ? this.dim[i] : unknown;
    }
    this.bctx.putImageData(this.img, 0, 0);
  }

  draw(actors: MiniActor[], exits: { cells: Cell[]; open: boolean }[], view: [number, number][]) {
    const cv = this.canvas, g = this.ctx;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(cv.clientWidth * dpr), ch = Math.round(cv.clientHeight * dpr);
    if (!cw || !ch) return;
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    const k = cw / this.w; // screen pixels per cell
    const f = this.flipped ? -1 : 1, ox = this.flipped ? cw : 0, oy = this.flipped ? ch : 0;
    g.setTransform(f, 0, 0, f, ox, oy);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.base, 0, 0, cw, ch);
    g.setTransform(f * k, 0, 0, f * k, ox, oy);
    const px = 1 / k; // one screen pixel, in cells
    for (const e of exits) {
      g.fillStyle = e.open ? '#64f4b4' : '#db95f5';
      for (const [x, z] of e.cells) g.fillRect(x - 3, z - 3, 7, 7);
    }
    // Landmarks are the real city: shown even in the fog, so the pack knows where to head. Only the
    // one picked in the list is labelled (there is no room for twelve names).
    for (const l of this.kit.level.landmarks ?? []) {
      const [x, z] = l.cell;
      g.fillStyle = 'rgba(255,245,217,.75)';
      g.beginPath();
      g.arc(x + 0.5, z + 0.5, 2.2 * dpr * px, 0, Math.PI * 2);
      g.fill();
    }
    // The label is drawn in screen space, so it stays upright when the map is turned.
    const label = this.kit.level.landmarks?.find((l) => l.id === this.highlight);
    if (label) {
      const sx = ox + f * (label.cell[0] + 0.5) * k, sy = oy + f * (label.cell[1] + 0.5) * k;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.font = `600 ${10 * dpr}px "M PLUS Rounded 1c", system-ui, sans-serif`;
      g.textBaseline = 'bottom';
      g.textAlign = sx < cw * 0.15 ? 'left' : sx > cw * 0.85 ? 'right' : 'center';
      g.fillStyle = '#fff5d9';
      g.fillText(label.label, sx, sy - 3 * dpr);
      g.setTransform(f * k, 0, 0, f * k, ox, oy);
    }
    for (const a of actors) {
      const s = a.size ?? 9;
      g.fillStyle = a.color;
      g.strokeStyle = 'rgba(15,43,47,.9)';
      g.lineWidth = dpr * px;
      g.beginPath();
      g.arc(a.cell[0] + 0.5, a.cell[1] + 0.5, s / 2, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    if (view.length === 4) {
      g.strokeStyle = '#fff7d7';
      g.lineWidth = 1.5 * dpr * px;
      g.beginPath();
      view.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z)));
      g.closePath();
      g.stroke();
    }
  }
}
