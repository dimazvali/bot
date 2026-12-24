// The city minimap: the grid laid out along the avenue (it does not turn with the camera). Unknown cells
// stay dark, explored ones dim; landmarks, exits, the pack, officers the pack can see and the camera's
// view are drawn on top. A tap pans the camera there. The base is one pixel per cell on an offscreen
// canvas, scaled up to the screen canvas so labels stay sharp.
import type { Kit } from './assets';
import type { Cell } from './data';
import type { Fog } from './fog';

const PALETTE: Record<string, [number, number, number]> = {
  floor: [216, 190, 155], park: [133, 163, 103], street: [137, 150, 161], avenue: [54, 85, 104],
  wall: [147, 92, 66], explored: [60, 83, 96], unknown: [13, 32, 43],
};

export interface MiniActor { cell: Cell; color: string; size?: number }

export class Minimap {
  private ctx: CanvasRenderingContext2D;
  private base: HTMLCanvasElement;
  private bctx: CanvasRenderingContext2D;
  private img: ImageData;
  private types: Uint8Array;
  private w: number;
  private h: number;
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
    this.types = new Uint8Array(this.w * this.h);
    ['park', 'street', 'avenue'].forEach((name, k) => { for (const i of L.surface?.[name] ?? []) this.types[i] = k + 1; });
    let drag = false;
    const pick = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      onPick([Math.floor(((e.clientX - r.left) * this.w) / r.width), Math.floor(((e.clientY - r.top) * this.h) / r.height)]);
    };
    canvas.addEventListener('pointerdown', (e) => { drag = true; canvas.setPointerCapture(e.pointerId); pick(e); e.stopPropagation(); });
    canvas.addEventListener('pointermove', (e) => { if (drag) pick(e); });
    canvas.addEventListener('pointerup', () => { drag = false; });
    canvas.addEventListener('pointercancel', () => { drag = false; });
    this.paintBase();
  }

  /** Repaint the terrain under the fog (after the fog changed). */
  paintBase() {
    const grid = this.kit.level.grid, d = this.img.data, f = this.fog;
    const names = ['floor', 'park', 'street', 'avenue'];
    for (let i = 0; i < this.w * this.h; i++) {
      const s = f ? f.values[i] : 2;
      const wall = grid[Math.floor(i / this.w)][i % this.w];
      const c = s === 0 ? PALETTE.unknown : s === 1 && wall ? PALETTE.explored : wall ? PALETTE.wall : PALETTE[names[this.types[i]]];
      const dim = s === 1 ? 0.55 : 1;
      const j = i * 4;
      d[j] = c[0] * dim; d[j + 1] = c[1] * dim; d[j + 2] = c[2] * dim; d[j + 3] = 255;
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
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.base, 0, 0, cw, ch);
    g.setTransform(k, 0, 0, k, 0, 0);
    const px = 1 / k; // one screen pixel, in cells
    for (const e of exits) {
      g.fillStyle = e.open ? '#64f4b4' : '#db95f5';
      for (const [x, z] of e.cells) g.fillRect(x - 3, z - 3, 7, 7);
    }
    // Landmarks are the real city: shown even in the fog, so the pack knows where to head. Only the
    // one picked in the list is labelled (there is no room for twelve names).
    g.font = `600 ${10 * dpr * px}px "M PLUS Rounded 1c", system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    for (const l of this.kit.level.landmarks ?? []) {
      const [x, z] = l.cell;
      g.fillStyle = 'rgba(255,245,217,.75)';
      g.beginPath();
      g.arc(x + 0.5, z + 0.5, 2.2 * dpr * px, 0, Math.PI * 2);
      g.fill();
      if (l.id !== this.highlight) continue;
      g.fillStyle = '#fff5d9';
      g.textAlign = x < this.w * 0.15 ? 'left' : x > this.w * 0.85 ? 'right' : 'center';
      g.fillText(l.label, x + 0.5, z - 3 * dpr * px);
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
