// Passers-by in the city missions: ten base figures (models/people) and a look generator, ported from
// the People kit (src/people.mjs). A look recolours the figure's vertex colours, switches its details
// and bakes its own walking tempo into a copy of the base GLB; the base bytes are never changed.

export type Slot = 'skin' | 'hair' | 'top' | 'accent' | 'pants' | 'leather';

export interface Person {
  id: string;
  colors: Record<Slot, string>;
  options: Record<string, boolean>;
  height: number;
  width: number;
  /** Seconds of one walking cycle at tempo 1. */
  period: number;
  file: string;
}

export interface Look {
  id: string;
  colors: Record<Slot, string>;
  options: Record<string, boolean>;
  height: number;
  width: number;
  tempo: number;
}

const PALETTE: Record<Slot, string[]> = {
  skin: 'f5cea6 ebb68a e0a477 cd8b62 b5744e 9a5e43 844b35 613729'.split(' '),
  hair: '251e26 372027 512e23 713c2a a5532f cc894a d9b884 927c75 b9afa4 e0d6ca'.split(' '),
  top: '195864 087980 317794 24405b 536e5a 7c9b66 b8393f 873043 c4562c d79732 eaba55 f4d9b5 e7897f 8968ac 604765 444052'.split(' '),
  accent: 'fed56b e74c39 f5edcb 36b6ad 314669 984466 f28947 c9dc85'.split(' '),
  pants: '21354d 3f6083 648091 4f4b5c 2b262f 4d654e 613541 55382e 91735b c6ae87'.split(' '),
  leather: '603124 995133 382630 2c4347 773439 b97e4c 201e29'.split(' '),
};

/** Cells covered by one walking cycle: the figure is scaled along +Z by its width. */
export const stride = (look: Look) => 1.144 * look.width;

function random(seed: string) {
  let n = 2166136261;
  for (const c of seed) n = Math.imul(n ^ (c.codePointAt(0) as number), 16777619) >>> 0;
  return () => { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 4294967296; };
}

/** The same seed always gives the same look. */
export function variant(p: Person, seed: string): Look {
  const r = random(p.id + '|' + seed);
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)];
  const scale = (a: number, b: number) => +(a + r() * (b - a)).toFixed(3);
  const c = Object.fromEntries((Object.keys(PALETTE) as Slot[]).map((k) => [k, pick(PALETTE[k])])) as Record<Slot, string>;
  if (p.id === 'paper' || p.id === 'market') c.hair = pick(PALETTE.hair.slice(6));
  if (parseInt(c.top.slice(0, 2), 16) > 190) c.accent = pick(['304461', '275d5c', '7a3747', '4c3058']);
  const eye = pick([0, 0, 0, 1, 2]);
  return {
    id: p.id, colors: c,
    options: { Specs: eye === 1, Shades: eye === 2, Detail: r() < 0.55 },
    height: scale(p.height * 0.925, p.height * 1.072),
    width: scale(p.width * 0.87, p.width * 1.13),
    tempo: scale(0.84, 1.18),
  };
}

/** sRGB hex → linear 8-bit, as COLOR_0 stores it. */
function rgb(s: string) {
  return [0, 2, 4].map((i) => {
    const t = parseInt(s.slice(i, i + 2), 16) / 255;
    return Math.round(255 * (t <= 0.04045 ? t / 12.92 : ((t + 0.055) / 1.055) ** 2.4));
  });
}

interface GltfJson {
  nodes: { name: string; mesh?: number; scale?: number[]; extras?: { paint?: [Slot, number, number][] } }[];
  meshes: { primitives: { attributes: Record<string, number> }[] }[];
  accessors: { bufferView: number; count: number; max?: number[] }[];
  bufferViews: { byteOffset?: number }[];
  animations: { name: string; samplers: { input: number }[] }[];
}

/** A new GLB for this look, made from a copy of the base figure's bytes. */
export function bake(base: ArrayBuffer, look: Look): ArrayBuffer {
  const a = new Uint8Array(base);
  const size = new DataView(base).getUint32(12, true);
  const g = JSON.parse(new TextDecoder().decode(a.subarray(20, 20 + size))) as GltfJson & Record<string, unknown>;
  if (g.nodes[0].name !== look.id) throw new Error('Model / look mismatch: ' + look.id);
  const chunk = new Uint8Array(a.subarray(20 + size));
  g.nodes[0].scale = [look.width, look.height, look.width];
  for (const n of g.nodes) {
    if (n.name in look.options) n.scale = Array(3).fill(look.options[n.name] ? 1 : 0.00001);
    if (!n.extras?.paint?.length || n.mesh === undefined) continue;
    const ac = g.accessors[g.meshes[n.mesh].primitives[0].attributes.COLOR_0];
    const start = 8 + (g.bufferViews[ac.bufferView].byteOffset ?? 0);
    for (const [slot, i, count] of n.extras.paint) {
      const color = rgb(look.colors[slot]);
      for (let j = i; j < i + count; j++) chunk.set(color, start + 4 * j);
    }
  }
  // the look's own cadence goes into the Walk timeline, once
  const walk = g.animations.find((c) => c.name === 'Walk');
  for (const id of new Set(walk?.samplers.map((s) => s.input) ?? [])) {
    const ac = g.accessors[id];
    const time = new DataView(chunk.buffer, 8 + (g.bufferViews[ac.bufferView].byteOffset ?? 0));
    for (let j = 0; j < ac.count; j++) time.setFloat32(4 * j, time.getFloat32(4 * j, true) / look.tempo, true);
    ac.max = [time.getFloat32(4 * (ac.count - 1), true)];
  }
  const text = new TextEncoder().encode(JSON.stringify(g));
  const len = (text.length + 3) & ~3;
  const out = new Uint8Array(len + 20 + chunk.length);
  const v = new DataView(out.buffer);
  out.set(a.subarray(0, 20));
  v.setUint32(8, out.length, true);
  v.setUint32(12, len, true);
  out.fill(32, 20, 20 + len);
  out.set(text, 20);
  out.set(chunk, 20 + len);
  return out.buffer;
}
