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

interface PropBatch { mesh: THREE.InstancedMesh; items: { m: THREE.Matrix4; cell: Cell }[]; crown: boolean }

interface Sector {
  key: string;
  items: Instance[];
  state: 'idle' | 'loading' | 'ready';
  group: THREE.Group;
  props: PropBatch[];
}

export class CityScenery {
  private sectors = new Map<string, Sector>();
  private fogMaterials = new Map<THREE.Material, THREE.Material>();
  private last = '';
  /** Dogs and aimed cells: plane-tree crowns near them are left out so the pack stays in view. */
  clearCells: Cell[] = [];
  onSectorReady: (() => void) | null = null;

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
    for (const s of this.sectors.values()) s.group.visible = s.state === 'ready' && shown.has(s);
  }

  /** Load everything around a set of cells right away (the start, a restored save). */
  async preload(cells: Cell[], margin = 1) {
    const xs = cells.map((c) => c[0]), zs = cells.map((c) => c[1]);
    const list = this.sectorsIn(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), margin);
    await Promise.all(list.map((s) => (s.state === 'idle' ? this.load(s) : Promise.resolve())));
    this.last = '';
  }

  private fogMaterial(src: THREE.Material) {
    if (!this.shader) return src;
    let m = this.fogMaterials.get(src);
    if (!m) { m = this.shader.material(src); this.fogMaterials.set(src, m); }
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
        const mats = items.map((it) => new THREE.Matrix4()
          .makeRotationY((it.yawDeg * Math.PI) / 180)
          .scale(new THREE.Vector3().setScalar(it.scale ?? 1))
          .setPosition(it.position[0], it.position[1], it.position[2])
          .multiply(src.matrixWorld));
        const material = ground ? this.fogMaterial(src.material as THREE.Material) : (src.material as THREE.Material);
        const mesh = new THREE.InstancedMesh(src.geometry, material, items.length);
        mats.forEach((m, i) => mesh.setMatrixAt(i, m));
        mesh.computeBoundingSphere();
        mesh.castShadow = !items[0].terrain;
        if (ground && this.shader) mesh.customDepthMaterial = this.shader.depthMaterial();
        mesh.receiveShadow = true;
        s.group.add(mesh);
        if (!ground) {
          mesh.setColorAt(0, WHITE);
          s.props.push({ mesh, items: items.map((it, i) => ({ m: mats[i], cell: [Math.floor(it.position[0]), Math.floor(it.position[2])] as Cell })), crown: src.name === 'Crown' });
        }
      });
    }
    s.state = 'ready';
    this.refreshSector(s);
    this.last = '';
    this.onSectorReady?.();
  }

  /** After the fog moved: re-pick which props show, and how bright. */
  syncFog() {
    for (const s of this.sectors.values()) if (s.state === 'ready') this.refreshSector(s);
  }

  private refreshSector(s: Sector) {
    for (const b of s.props) {
      let n = 0;
      for (const it of b.items) {
        const light = this.fog ? this.fog.read(it.cell[0], it.cell[1]) : 2;
        if (!light) continue;
        if (b.crown && this.clearCells.some((c) => Math.abs(c[0] - it.cell[0]) <= 2 && Math.abs(c[1] - it.cell[1]) <= 2)) continue;
        b.mesh.setMatrixAt(n, it.m);
        b.mesh.setColorAt(n, light === 2 ? WHITE : DIM);
        n++;
      }
      b.mesh.count = n;
      b.mesh.visible = n > 0;
      b.mesh.instanceMatrix.needsUpdate = true;
      if (b.mesh.instanceColor) b.mesh.instanceColor.needsUpdate = true;
    }
  }

  /** How many sectors are still loading (for a small indicator). */
  loading() { let n = 0; for (const s of this.sectors.values()) if (s.state === 'loading') n++; return n; }
}
