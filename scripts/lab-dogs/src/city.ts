// City scenery (Rustaveli): instances are grouped into 32 × 32 sectors and loaded only when the camera
// comes near, with a margin of two sectors for tall buildings. In each sector, each mesh of each model
// becomes one InstancedMesh. Ground tiles and merged buildings go through the fog shader; trees,
// lamps, benches and cars are dimmed when explored and hidden when unknown, per instance.
import * as THREE from 'three';
import type { Kit } from './assets';
import type { Cell, Instance } from './data';
import type { Fog } from './fog';
import type { FogShader } from './fogShader';

const SECTOR = 32;
const WHITE = new THREE.Color(1, 1, 1);
const DIM = new THREE.Color(0.125, 0.201, 0.29);

// Plane trees are all one model; each gets its own size, height and crown colour, picked from its cell so
// every player sees the same avenue: from dark summer green to the rust of late autumn.
const CROWN_TINTS = ['#ffffff', '#b8e08a', '#8fbf6a', '#ffd27a', '#ff9f5a', '#d9d08c', '#9ccf7a', '#ffe9a8'].map((c) => new THREE.Color(c));
const hash = (x: number, z: number, k: number) => {
  const v = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Props of one mesh; `shown` is the cell of each instance drawn now (instance i ↔ shown[i]), for picking trees. */
interface PropBatch { mesh: THREE.InstancedMesh; items: { m: THREE.Matrix4; cell: Cell; lit: THREE.Color; dim: THREE.Color }[]; crown: boolean; tree: boolean; shown: Cell[] }

interface Sector {
  key: string;
  items: Instance[];
  state: 'idle' | 'loading' | 'ready';
  group: THREE.Group;
  props: PropBatch[];
}

/** A plane tree's own size and height (a few are young and small, a few old and tall). */
function treeScale(it: Instance) {
  const x = Math.floor(it.position[0]), z = Math.floor(it.position[2]);
  const size = (it.scale ?? 1) * (0.78 + 0.5 * hash(x, z, 1));
  return new THREE.Vector3(size, size * (0.85 + 0.35 * hash(x, z, 2)), size);
}

export class CityScenery {
  private sectors = new Map<string, Sector>();
  private fogMaterials = new Map<THREE.Material, THREE.Material>();
  private crownMaterials = new Map<THREE.Material, THREE.Material>();
  private last = '';
  /** Dogs and aimed cells: plane-tree crowns near them are left out so the pack stays in view. */
  clearCells: Cell[] = [];

  constructor(scene: THREE.Scene, private kit: Kit, private fog: Fog | null, private shader: FogShader | null) {
    for (const it of kit.level.instances) {
      const key = Math.floor(it.position[0] / SECTOR) + ',' + Math.floor(it.position[2] / SECTOR);
      let s = this.sectors.get(key);
      if (!s) {
        s = { key, items: [], state: 'idle', group: new THREE.Group(), props: [] };
        s.group.visible = false;
        this.sectors.set(key, s);
        scene.add(s.group);
      }
      s.items.push(it);
    }
  }

  private sectorsIn(x0: number, z0: number, x1: number, z1: number, margin: number) {
    const out: Sector[] = [];
    const a = Math.floor(x0 / SECTOR) - margin, b = Math.floor(x1 / SECTOR) + margin;
    const c = Math.floor(z0 / SECTOR) - margin, d = Math.floor(z1 / SECTOR) + margin;
    for (let sz = c; sz <= d; sz++) for (let sx = a; sx <= b; sx++) {
      const s = this.sectors.get(sx + ',' + sz);
      if (s) out.push(s);
    }
    return out;
  }

  /** Show the sectors around what the camera sees, load the ones about to come into view. */
  update(view: { x0: number; z0: number; x1: number; z1: number }) {
    const sig = [view.x0, view.z0, view.x1, view.z1].map((v) => Math.floor(v / 8)).join(',');
    if (sig === this.last) return;
    this.last = sig;
    const shown = new Set(this.sectorsIn(view.x0, view.z0, view.x1, view.z1, 1));
    for (const s of this.sectorsIn(view.x0, view.z0, view.x1, view.z1, 2)) if (s.state === 'idle') void this.load(s);
    for (const s of this.sectors.values()) {
      const show = s.state === 'ready' && shown.has(s);
      if (show && !s.group.visible) this.refreshSector(s); // hidden sectors skip fog syncs, catch up here
      s.group.visible = show;
    }
  }

  /** Load everything around a set of cells right away (the start, a restored save). */
  async preload(cells: Cell[], margin = 1) {
    const xs = cells.map((c) => c[0]), zs = cells.map((c) => c[1]);
    const list = this.sectorsIn(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), margin);
    await Promise.all(list.map((s) => (s.state === 'idle' ? this.load(s) : Promise.resolve())));
    this.last = '';
  }

  private fogMaterial(src: THREE.Material, ground = false) {
    if (!this.shader) return src;
    const cache = ground ? this.groundMaterials : this.fogMaterials;
    let m = cache.get(src);
    if (!m) { m = this.shader.material(src, ground); cache.set(src, m); }
    return m;
  }
  private groundMaterials = new Map<THREE.Material, THREE.Material>();

  /** Tree crowns get the see-through holes too, so a crown hanging over a dog never hides it. */
  private crownMaterial(src: THREE.Material) {
    if (!this.shader) return src;
    let m = this.crownMaterials.get(src);
    if (!m) { m = this.shader.holesMaterial(src); this.crownMaterials.set(src, m); }
    return m;
  }

  private async load(s: Sector) {
    s.state = 'loading';
    const byModel = new Map<string, Instance[]>();
    for (const it of s.items) {
      let l = byModel.get(it.model);
      if (!l) { l = []; byModel.set(it.model, l); }
      l.push(it);
    }
    const loaded = await Promise.all([...byModel.keys()].map((k) => this.kit.loadModel(k).then((g) => [k, g] as const).catch(() => null)));
    for (const entry of loaded) {
      if (!entry) continue;
      const [k, g] = entry;
      const items = byModel.get(k) as Instance[];
      const root = g.scene;
      root.updateMatrixWorld(true);
      // Tiles, blocks, sites and stairs (models/city) go through the fog shader; props are hidden per instance.
      const ground = !!(items[0].terrain || items[0].urban || this.kit.models[k]?.file.startsWith('models/city/'));
      root.traverse((o) => {
        const src = o as THREE.Mesh;
        if (!src.isMesh) return;
        const tree = k === 'plane_tree';
        const mats = items.map((it) => new THREE.Matrix4()
          .makeRotationY((it.yawDeg * Math.PI) / 180)
          .scale(tree ? treeScale(it) : new THREE.Vector3().setScalar(it.scale ?? 1))
          .setPosition(it.position[0], it.position[1], it.position[2])
          .multiply(src.matrixWorld));
        // relief tiles (Lisi) are the ground itself: darkened by the fog, never cut
        const material = ground ? this.fogMaterial(src.material as THREE.Material, !!items[0].terrain && !!this.kit.level.heights)
          : src.name === 'Crown' ? this.crownMaterial(src.material as THREE.Material) : (src.material as THREE.Material);
        const mesh = new THREE.InstancedMesh(src.geometry, material, items.length);
        mats.forEach((m, i) => mesh.setMatrixAt(i, m));
        mesh.computeBoundingSphere();
        mesh.castShadow = !items[0].terrain;
        if (ground && this.shader) mesh.customDepthMaterial = this.shader.depthMaterial();
        mesh.receiveShadow = true;
        s.group.add(mesh);
        if (!ground) {
          mesh.setColorAt(0, WHITE);
          const crown = src.name === 'Crown';
          s.props.push({ mesh, crown, tree, shown: [], items: items.map((it, i) => {
            const cell: Cell = [Math.floor(it.position[0]), Math.floor(it.position[2])];
            const lit = tree && crown ? CROWN_TINTS[Math.floor(hash(cell[0], cell[1], 3) * CROWN_TINTS.length)] : WHITE;
            return { m: mats[i], cell, lit, dim: DIM.clone().multiply(lit) };
          }) });
        }
      });
    }
    s.state = 'ready';
    this.refreshSector(s);
    this.last = '';
  }

  /** After the fog moved: re-pick which props show, and how bright (sectors on screen only). */
  syncFog() {
    for (const s of this.sectors.values()) if (s.group.visible) this.refreshSector(s);
  }

  /** The plane tree whose trunk is under this ray (as drawn now), if any: the crown is left out, so a tap
   *  on the ground beneath it is a move. */
  treeAt(ray: THREE.Raycaster): Cell | null {
    let best: { d: number; cell: Cell } | null = null;
    const hits: THREE.Intersection[] = [];
    for (const s of this.sectors.values()) {
      if (!s.group.visible) continue;
      for (const b of s.props) {
        if (!b.tree || b.crown || !b.mesh.visible) continue;
        hits.length = 0;
        b.mesh.raycast(ray, hits);
        for (const h of hits) {
          const cell = h.instanceId === undefined ? undefined : b.shown[h.instanceId];
          if (cell && (!best || h.distance < best.d)) best = { d: h.distance, cell };
        }
      }
    }
    return best?.cell ?? null;
  }

  private refreshSector(s: Sector) {
    for (const b of s.props) {
      let n = 0;
      b.shown.length = 0;
      for (const it of b.items) {
        const light = this.fog ? this.fog.read(it.cell[0], it.cell[1]) : 2;
        if (!light) continue;
        if (b.crown && this.clearCells.some((c) => Math.abs(c[0] - it.cell[0]) <= 2 && Math.abs(c[1] - it.cell[1]) <= 2)) continue;
        b.mesh.setMatrixAt(n, it.m);
        b.mesh.setColorAt(n, light === 2 ? it.lit : it.dim);
        b.shown[n++] = it.cell;
      }
      b.mesh.count = n;
      b.mesh.visible = n > 0;
      b.mesh.instanceMatrix.needsUpdate = true;
      if (b.mesh.instanceColor) b.mesh.instanceColor.needsUpdate = true;
    }
  }
}
