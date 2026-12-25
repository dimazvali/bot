// The yard in three.js: scene from the level JSON, one animated container per actor, cell overlays,
// markers, camera and picking. Knows nothing about the rules beyond cells and facings.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Kit, IconName } from './assets';
import type { Cell } from './data';
import { CityScenery } from './city';
import type { Fog } from './fog';
import { FogShader } from './fogShader';
import { bake, stride, variant } from './people';
import { Terrain } from './terrain';

/** Height of the cell overlays: just above the yard floor; in the city above the road tiles, whose
 *  asphalt and markings reach 0.042. */
const GROUND_Y = 0.025;
const CITY_GROUND_Y = 0.05;
/** Over relief the overlays lie on each cell's own slope, a little higher (the tiles are triangles). */
const RELIEF_GROUND_Y = 0.09;
const TARGET = new THREE.Vector3(11, 2.1, 11);
const OFFSET = new THREE.Vector3(16, 21, 22);
const VIEW_H = 34;
const VIEW_W = 42;

export type TimeOfDay = 'morning' | 'day' | 'evening';
export const TIMES: TimeOfDay[] = ['morning', 'day', 'evening'];

interface LightPreset {
  sun: string; sunI: number;
  /** Direction towards the sun from the yard: x east, y up, z south. */
  from: [number, number, number];
  sky: string; ground: string; hemiI: number;
  bg: string; exposure: number;
}

const LIGHTS: Record<TimeOfDay, LightPreset> = {
  // Low sun from the east: soft peach light, long shadows to the west, cool blue fill.
  morning: { sun: '#ffd2c2', sunI: 2.2, from: [14, 5, -3], sky: '#9cc4f4', ground: '#b9a4b4', hemiI: 1.45, bg: '#2b4c63', exposure: 1.06 },
  // The kit's light: warm from [9,6,3] (south-east), shadows to the north-west.
  day: { sun: '#ffe6c4', sunI: 3.0, from: [9, 6, 3], sky: '#c4dcf0', ground: '#9a7c62', hemiI: 1.2, bg: '#163a3f', exposure: 1.05 },
  // Low orange sun from the south-west lights the north façades; violet fill in the shadows.
  evening: { sun: '#ff9550', sunI: 3.6, from: [-6, 3.2, 10], sky: '#7a74c0', ground: '#b4664e', hemiI: 0.95, bg: '#27304a', exposure: 1.12 },
};

export type LayerName =
  | 'reach' | 'view' | 'capture' | 'path' | 'pathDanger' | 'runDest' | 'exitOpen' | 'exitLocked'
  | 'forecastView' | 'forecastPath' | 'hover' | 'target';

interface ActorView {
  id: string;
  root: THREE.Group;
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  current: THREE.AnimationAction | null;
  yaw: number;
  home: { cell: Cell; yaw: number };
  height: number;
  /** Rescued: gone for good until a restart. */
  gone: boolean;
  /** Out of the pack's sight (fog of war). */
  fogHidden: boolean;
  /** Passers-by: the clip played when standing (Idle, or LookDown at a dog), and cells per walk cycle. */
  rest?: string;
  stride?: number;
}

interface Tween { t: number; dur: number; step: (k: number) => void; done: () => void }

const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
/** Layers of a move (where it can go, the path, its end) that also show faintly through houses in the city. */
const GHOSTED = new Set<string>(['reach', 'path', 'pathDanger', 'runDest', 'target', 'hover']);

/** Ground height at a world point: 0 on flat levels, the relief on Lisi (set by the Stage). */
let groundAt = (_x: number, _z: number) => 0;
const center = (c: Cell, y = 0) => new THREE.Vector3(c[0] + 0.5, y + groundAt(c[0] + 0.5, c[1] + 0.5), c[1] + 0.5);
export const yawOf = (f: [number, number]) => Math.atan2(f[0], f[1]);

/** A bone, for the food marker (the kit has no such icon). */
/** Food finds are drawn as one of these (ui/items), picked by the find's id. */
const FOOD_ICONS = ['bone', 'sausages', 'food', 'water'];
/** Markers over actors and finds (ui/items, pins anchored at their bottom tip). */
const ITEM_ICONS = [...FOOD_ICONS, 'friend', 'available', 'unseen'];

function loadImage(src: string) {
  const img = new Image();
  img.src = src;
  return img.decode().then(() => img);
}

function svgTexture(svg: string, fg: string, bg: string | null, size = 128): Promise<THREE.Texture> {
  const coloured = svg.replace(/currentColor/g, fg);
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(coloured);
  return img.decode().then(() => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d') as CanvasRenderingContext2D;
    if (bg) {
      g.fillStyle = bg;
      g.beginPath(); g.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2); g.fill();
      g.lineWidth = 6; g.strokeStyle = fg; g.stroke();
    }
    const pad = bg ? size * 0.22 : 0;
    g.drawImage(img, pad, pad, size - 2 * pad, size - 2 * pad);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}

function cellTexture(kind: 'hatch' | 'fill' | 'ring' | 'dot' | 'frame', color: string, alpha: number): THREE.Texture {
  const S = 64;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = color;
  g.strokeStyle = color;
  if (kind === 'hatch') {
    g.globalAlpha = alpha * 0.45;
    g.fillRect(2, 2, S - 4, S - 4);
    g.globalAlpha = alpha;
    g.lineWidth = 7;
    for (let i = -S; i < S * 2; i += 16) { g.beginPath(); g.moveTo(i, S); g.lineTo(i + S, 0); g.stroke(); }
  } else if (kind === 'fill') {
    g.globalAlpha = alpha;
    g.beginPath(); g.roundRect(3, 3, S - 6, S - 6, 9); g.fill();
  } else if (kind === 'frame') {
    g.globalAlpha = alpha;
    g.lineWidth = 5;
    g.beginPath(); g.roundRect(5, 5, S - 10, S - 10, 10); g.stroke();
  } else if (kind === 'ring') {
    g.globalAlpha = alpha;
    g.lineWidth = 6;
    g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 8, 0, Math.PI * 2); g.stroke();
  } else {
    g.globalAlpha = alpha;
    g.beginPath(); g.arc(S / 2, S / 2, S * 0.16, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.OrthographicCamera;
  readonly controls: OrbitControls;
  private clock = new THREE.Clock();
  private actors = new Map<string, ActorView>();
  private tweens: Tween[] = [];
  private layers = new Map<LayerName, THREE.InstancedMesh>();
  private crowns: { node: THREE.Object3D; box: THREE.Box3 }[] = [];
  private lockSprites: THREE.Sprite[] = [];
  private alertSprites = new Map<string, THREE.Sprite>();
  private memorySprites: THREE.Sprite[] = [];
  private noiseGroup = new THREE.Group();
  private ring: THREE.Mesh;
  private textures = new Map<string, THREE.Texture>();
  private raycaster = new THREE.Raycaster();
  private cameraTween: { from: THREE.Vector3; to: THREE.Vector3; z0: number; z1: number; t: number; dur: number } | null = null;
  /** Extra cells whose view must stay clear of tree crowns (path target, hover). */
  focusCells: Cell[] = [];
  private hoverCell: Cell | null = null;
  private ghosts = new Map<LayerName, THREE.InstancedMesh>();
  private holePts = Array.from({ length: 6 }, () => new THREE.Vector4());
  private forward = new THREE.Vector3();
  readonly city: CityScenery | null = null;
  private fogShader: FogShader | null = null;
  /** Camera offset from its target; a city view looks down steeper and can turn. */
  private offset = OFFSET.clone();
  private heading = 158;
  private headingTween: { from: number; to: number; t: number; dur: number } | null = null;
  private isCity: boolean;
  private get groundY() { return this.terrain.data ? RELIEF_GROUND_Y : this.isCity ? CITY_GROUND_Y : GROUND_Y; }
  readonly terrain: Terrain;

  /** Where a ray meets the ground: the plane y = 0 on flat levels, the relief found in a few steps otherwise. */
  private hitGround(ray: THREE.Ray, out: THREE.Vector3) {
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    if (!ray.intersectPlane(plane, out)) return null;
    if (!this.terrain.data) return out;
    for (let i = 0; i < 6; i++) {
      plane.constant = -this.terrain.at(out.x, out.z);
      if (!ray.intersectPlane(plane, out)) return null;
    }
    return out;
  }

  constructor(private host: HTMLElement, private kit: Kit, fog: Fog | null = null) {
    this.isCity = kit.mission.kind === 'city';
    this.terrain = new Terrain(kit.level);
    groundAt = (x, z) => this.terrain.at(x, z);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    host.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color('#163a3f');
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, this.isCity ? 400 : 200);
    if (this.isCity) this.offset = this.offsetFor(this.heading);
    const start = this.isCity ? center(kit.level.actors[0].cell, 0.3) : TARGET;
    this.camera.position.copy(start).add(this.offset);
    this.camera.lookAt(start);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(start);
    this.controls.enableRotate = false;
    this.controls.screenSpacePanning = true;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.15;
    this.controls.minZoom = this.isCity ? 0.22 : 0.8;
    this.controls.maxZoom = this.isCity ? 3 : 4.5;
    this.controls.zoomToCursor = true;
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    this.controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.addEventListener('change', () => this.clampTarget());

    this.lights();
    if (fog) this.fogShader = new FogShader(kit.level.columns, kit.level.rows, fog, this.terrain);
    if (this.isCity) this.city = new CityScenery(this.scene, kit, fog, this.fogShader);
    this.buildYard();
    this.buildLayers();
    this.scene.add(this.noiseGroup);

    const ringGeo = new THREE.RingGeometry(0.36, 0.47, 40);
    ringGeo.rotateX(-Math.PI / 2);
    this.ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthTest: false, depthWrite: false }));
    this.ring.renderOrder = 20;
    this.ring.visible = false;
    this.scene.add(this.ring);

    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ---------- setup ----------

  private sun!: THREE.DirectionalLight;
  private hemi!: THREE.HemisphereLight;
  private lightTween: { from: LightPreset; to: LightPreset; t: number; dur: number } | null = null;
  private lightNow: LightPreset = LIGHTS.day;

  private lights() {
    this.hemi = new THREE.HemisphereLight();
    this.sun = new THREE.DirectionalLight();
    this.sun.target.position.copy(TARGET);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    // Wide enough for the long shadows of a low sun.
    sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26; sc.near = 1; sc.far = 120;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.applyLight(LIGHTS.day);
  }

  private applyLight(p: LightPreset) {
    this.lightNow = p;
    this.sun.color.set(p.sun);
    this.sun.intensity = p.sunI;
    // Kept at a fixed distance from what we look at, so the shadow camera always covers it.
    const anchor = this.sunAnchor();
    this.sun.target.position.copy(anchor);
    this.sun.position.copy(anchor).add(new THREE.Vector3(...p.from).normalize().multiplyScalar(this.isCity ? 90 : 40));
    this.hemi.color.set(p.sky);
    this.hemi.groundColor.set(p.ground);
    this.hemi.intensity = p.hemiI;
    (this.scene.background as THREE.Color).set(p.bg);
    this.renderer.toneMappingExposure = p.exposure;
  }

  private sunAnchor() {
    if (!this.isCity || !this.controls) return TARGET;
    const t = this.controls.target;
    return new THREE.Vector3(Math.round(t.x), 0, Math.round(t.z));
  }

  /** In a city the sun and its shadow box follow the camera, sized to what is on screen. */
  private followSun() {
    if (!this.isCity) return;
    const anchor = this.sunAnchor();
    const from = new THREE.Vector3(...this.lightNow.from).normalize().multiplyScalar(90);
    this.sun.target.position.copy(anchor);
    this.sun.position.copy(anchor).add(from);
    const halfH = (this.camera.top - this.camera.bottom) / 2 / this.camera.zoom;
    const r = THREE.MathUtils.clamp(halfH * 1.6, 24, 110);
    const sc = this.sun.shadow.camera;
    if (sc.right !== r) { sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.far = 220; sc.updateProjectionMatrix(); }
  }

  /** Switch the time of day, blending over a moment. */
  setTimeOfDay(name: TimeOfDay, dur = 0.9) {
    const to = LIGHTS[name];
    if (dur <= 0) { this.lightTween = null; this.applyLight(to); return; }
    this.lightTween = { from: { ...this.lightNow }, to, t: 0, dur };
  }

  private stepLight(dt: number) {
    const lt = this.lightTween;
    if (!lt) return;
    lt.t += dt;
    const k = ease(Math.min(1, lt.t / lt.dur));
    const c = (a: string, b: string) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString();
    const n = (a: number, b: number) => a + (b - a) * k;
    const v = (a: number[], b: number[]) => {
      const x = new THREE.Vector3(...a).normalize().lerp(new THREE.Vector3(...b).normalize(), k);
      return [x.x, x.y, x.z] as [number, number, number];
    };
    this.applyLight({
      sun: c(lt.from.sun, lt.to.sun), sunI: n(lt.from.sunI, lt.to.sunI), from: v(lt.from.from, lt.to.from),
      sky: c(lt.from.sky, lt.to.sky), ground: c(lt.from.ground, lt.to.ground), hemiI: n(lt.from.hemiI, lt.to.hemiI),
      bg: c(lt.from.bg, lt.to.bg), exposure: n(lt.from.exposure, lt.to.exposure),
    });
    if (k >= 1) { this.lightTween = null; this.lightNow = lt.to; }
  }

  private buildYard() {
    for (const inst of this.isCity ? [] : this.kit.level.instances) {
      const g = this.kit.gltf.get(inst.model);
      if (!g) continue;
      const o = g.scene.clone(true); // shares geometry and materials with every other copy
      o.position.set(...inst.position);
      o.rotation.y = (inst.yawDeg * Math.PI) / 180;
      if (inst.model === 'paving') o.traverse((m) => { m.renderOrder = 3; (m as THREE.Mesh).castShadow = false; });
      this.scene.add(o);
      o.updateMatrixWorld(true);
      const crown = o.getObjectByName('Crown');
      if (crown) this.crowns.push({ node: crown, box: new THREE.Box3().setFromObject(crown) });
    }
    for (const a of this.kit.level.actors) {
      const g = this.kit.gltf.get(a.model);
      if (!g) continue;
      const model = g.scene.clone(true);
      const root = new THREE.Group();
      root.name = 'actor:' + a.id;
      root.add(model);
      this.scene.add(root);
      // Each actor gets its own mixer rooted at its own copy: the dogs share part names.
      const mixer = new THREE.AnimationMixer(model);
      const actions = new Map<string, THREE.AnimationAction>();
      for (const clip of g.animations) actions.set(clip.name, mixer.clipAction(clip, model));
      const box = new THREE.Box3().setFromObject(model);
      const view: ActorView = {
        id: a.id, root, model, mixer, actions, current: null, yaw: 0,
        home: { cell: [...a.cell] as Cell, yaw: (a.yawDeg * Math.PI) / 180 }, height: box.max.y, gone: false, fogHidden: false,
      };
      this.actors.set(a.id, view);
      const dogColor = this.kit.rules.dogs[a.id]?.color;
      const silhouette = dogColor ?? (a.model === 'officer' ? '#ff5a4e' : null);
      if (silhouette) this.addSilhouette(model, silhouette);
    }
    this.resetActors();
  }

  /** A passer-by. Until their own models arrive they are copies of Niniko, each dressed in a shade of its own.
   *  Placed at `cell`, which also becomes its home for resetActors(). */
  addWalker(id: string, cell: Cell, n: number) {
    const known = this.actors.get(id);
    if (known) { known.home.cell = [...cell] as Cell; return; }
    // The figure arrives a moment later: one of the ten base people, in a look of its own for this n.
    const model = new THREE.Group();
    const root = new THREE.Group();
    root.name = 'walker:' + id;
    root.add(model);
    this.scene.add(root);
    const view: ActorView = {
      id, root, model, mixer: new THREE.AnimationMixer(model), actions: new Map(), current: null, yaw: 0,
      home: { cell: [...cell] as Cell, yaw: 0 }, height: 2, gone: false, fogHidden: false,
    };
    this.actors.set(id, view);
    root.position.copy(center(cell));
    void this.kit.people().then(async (people) => {
      const person = people.list[n % people.list.length];
      const look = variant(person, 'rustaveli.' + n);
      const g = await people.parse(bake(people.bytes.get(person.id) as ArrayBuffer, look));
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = true;
        m.receiveShadow = true;
        // details switched off in this look are scaled to nothing: skip drawing them
        if (m.getWorldScale(new THREE.Vector3()).x < 0.001) m.visible = false;
      });
      // a pale shape where houses or crowns hide them, so a dog can find one to stand by
      this.addSilhouette(g.scene, '#f1e4c6');
      model.add(g.scene);
      for (const clip of g.animations) view.actions.set(clip.name, view.mixer.clipAction(clip, g.scene));
      view.stride = stride(look);
      view.height = new THREE.Box3().setFromObject(g.scene).max.y;
      this.play(view, 'Idle');
      view.mixer.setTime(Math.random() * 3);
    }).catch((err) => console.warn('passer-by', id, err));
  }

  /** A passer-by's standing clip: looks down at a dog right next to it, else idles. Walking goes on. */
  setRest(id: string, clip: 'Idle' | 'LookDown') {
    const a = this.actors.get(id);
    if (!a || a.rest === clip) return;
    a.rest = clip;
    if (a.current !== a.actions.get('Walk')) this.play(a, 'Idle');
  }

  /** A flat copy drawn only where scenery hides the actor (walls, crowns, cars). */
  private addSilhouette(model: THREE.Object3D, color: string) {
    const mat = new THREE.MeshBasicMaterial({ color, depthFunc: THREE.GreaterDepth, depthWrite: false });
    const meshes: THREE.Mesh[] = [];
    model.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    for (const m of meshes) {
      m.renderOrder = 2;
      const s = new THREE.Mesh(m.geometry, mat);
      s.renderOrder = 1;
      s.castShadow = false;
      s.receiveShadow = false;
      s.raycast = () => {};
      m.add(s);
    }
  }

  private buildLayers() {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const spec: [LayerName, THREE.Texture, number][] = [
      ['exitOpen', cellTexture('hatch', '#8df0a0', 0.85), 0],
      ['exitLocked', cellTexture('hatch', '#9aa6ad', 0.7), 0],
      ['reach', cellTexture('fill', '#fff6dc', 0.34), 1],
      ['view', cellTexture('hatch', '#ff4d3d', 0.5), 2],
      ['capture', cellTexture('fill', '#ff2a1a', 0.42), 3],
      ['forecastView', cellTexture('hatch', '#73b6ff', 0.6), 4],
      ['forecastPath', cellTexture('dot', '#73b6ff', 1), 5],
      ['path', cellTexture('fill', '#ffffff', 0.55), 6],
      ['pathDanger', cellTexture('hatch', '#ff2a1a', 0.95), 7],
      ['runDest', cellTexture('ring', '#ffffff', 0.95), 8],
      ['target', cellTexture('frame', '#ffffff', 1), 9],
      ['hover', cellTexture('frame', '#ffffff', 0.5), 10],
    ];
    const n = Math.min(this.kit.level.columns * this.kit.level.rows, 1024);
    this.layerGeo = geo;
    for (const [name, tex, order] of spec) {
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
      const mesh = new THREE.InstancedMesh(geo, mat, n);
      mesh.count = 0;
      mesh.renderOrder = 10 + order;
      mesh.position.y = this.groundY + order * 0.002;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.layers.set(name, mesh);
      // City: the cells a move can go to also show faintly through the houses, so a corner never hides them
      if (this.isCity && GHOSTED.has(name)) {
        const ghost = new THREE.InstancedMesh(geo, mat.clone(), n);
        (ghost.material as THREE.MeshBasicMaterial).opacity = 0.32;
        (ghost.material as THREE.MeshBasicMaterial).depthTest = false;
        ghost.count = 0;
        ghost.renderOrder = 30 + order;
        ghost.position.copy(mesh.position);
        ghost.frustumCulled = false;
        this.scene.add(ghost);
        this.ghosts.set(name, ghost);
      }
    }
  }

  async loadMarkers() {
    const ic = this.kit.icons;
    const tex = async (k: string, icon: IconName, fg: string, bg: string | null) => {
      if (!this.textures.has(k)) this.textures.set(k, await svgTexture(ic[icon], fg, bg));
      return this.textures.get(k) as THREE.Texture;
    };
    const exitTex = await tex('exit', 'exit', '#16343a', '#8df0a0');
    const lockTex = await tex('lock', 'lock', '#fff5d9', '#3b4a50');
    await tex('alert', 'alert', '#fff5d9', '#e8453a');
    await tex('eye', 'eye', '#fff5d9', '#e8453a');
    await tex('news', 'sniff', '#fff5d9', '#3f7f86');
    const items = this.kit.root + 'ui/items/';
    const loader = new THREE.TextureLoader();
    await Promise.all(ITEM_ICONS.filter((k) => !this.textures.has(k)).map(async (k) => {
      const t = await loader.loadAsync(items + k + '.png');
      t.colorSpace = THREE.SRGBColorSpace;
      this.textures.set(k, t);
    }));
    if (!this.textures.has('treeMark')) {
      const img = await loadImage(items + 'tree-mark.svg');
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      (c.getContext('2d') as CanvasRenderingContext2D).drawImage(img, 0, 0, 128, 128);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      this.textures.set('treeMark', t);
    }
    if (!this.bubble) {
      const paw = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(ic.walk.replace(/currentColor/g, '#102938'));
      [this.bubble, this.paw] = await Promise.all([loadImage(items + 'tree-news.svg'), loadImage(paw)]);
    }
    for (const e of this.kit.level.exits) {
      const cx = e.cells.reduce((s, c) => s + c[0] + 0.5, 0) / e.cells.length;
      const cz = e.cells.reduce((s, c) => s + c[1] + 0.5, 0) / e.cells.length;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: exitTex, depthTest: false, toneMapped: false }));
      sp.position.set(cx, this.isCity ? 3.2 : 1.6, cz);
      sp.scale.setScalar(this.isCity ? 2.2 : 1.05);
      sp.renderOrder = 30;
      this.scene.add(sp);
      if (this.kit.rules.exitRules[e.id] === 'requiresHelp') {
        const lock = new THREE.Sprite(new THREE.SpriteMaterial({ map: lockTex, depthTest: false, toneMapped: false }));
        lock.position.set(cx + 0.15, this.isCity ? 5.4 : 2.75, cz);
        lock.scale.setScalar(this.isCity ? 1.7 : 0.85);
        lock.renderOrder = 31;
        this.scene.add(lock);
        this.lockSprites.push(lock);
      }
    }
  }

  // ---------- pickups ----------

  private pickupSprites = new Map<number, THREE.Sprite>();
  private bubble: HTMLImageElement | null = null;
  private paw: HTMLImageElement | null = null;
  private badges = new Map<string, THREE.Sprite>();

  /** The tree bubble (360 × 144, text box 22,18 316 × 84) with a paw and the label. */
  private bubbleTexture(label: string) {
    const c = document.createElement('canvas');
    c.width = 360; c.height = 144;
    const g = c.getContext('2d') as CanvasRenderingContext2D;
    if (this.bubble) g.drawImage(this.bubble, 0, 0, 360, 144);
    g.font = '800 62px Unbounded, system-ui, sans-serif';
    const w = g.measureText(label).width, icon = 64, gap = 14;
    const x = 180 - (icon + gap + w) / 2;
    if (this.paw) g.drawImage(this.paw, x, 28, icon, icon);
    g.fillStyle = '#102938';
    g.textBaseline = 'middle';
    g.fillText(label, x + icon + gap, 62);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  /** A marker over an actor's head (covered, available, unseen…), or none. It moves with the actor. */
  setBadge(id: string, key: string | null) {
    const a = this.actors.get(id);
    let sp = this.badges.get(id);
    if (!a || !key) { if (sp) sp.visible = false; return; }
    if (!sp) {
      sp = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, toneMapped: false }));
      sp.center.set(0.5, 0);
      sp.renderOrder = 28;
      a.root.add(sp);
      this.badges.set(id, sp);
    }
    const map = this.textures.get(key) ?? null;
    if (sp.material.map !== map) { sp.material.map = map; sp.material.needsUpdate = true; }
    const s = this.isCity ? 1.1 : 0.55;
    sp.scale.set(s, s, 1);
    sp.position.set(0, a.height + (this.isCity ? 0.3 : 0.15), 0);
    sp.visible = true;
  }

  /** A tree's trunk at height y: a plane tree stands in its cell; a yard tree fills 2 × 2 cells from this one. */
  private trunk(c: Cell, y: number) {
    const v = center(c, y);
    if (!this.isCity) { v.x += 0.5; v.z += 0.5; }
    return v;
  }

  /** Show these pickups (the ones the pack can see), hide every other. */
  /** Finds on the ground, and a speech bubble with the count over each plane tree with marks (kind 'marked'). */
  setPickups(list: { id: number; kind: string; cell: Cell; label?: string }[]) {
    const keep = new Set<number>();
    for (const p of list) {
      keep.add(p.id);
      let sp = this.pickupSprites.get(p.id);
      if (!sp) {
        const map = p.kind === 'food' ? this.textures.get(FOOD_ICONS[p.id % FOOD_ICONS.length]) : this.textures.get(p.kind);
        sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: map ?? null, depthTest: false, toneMapped: false }));
        sp.userData.kind = p.kind;
        sp.userData.cell = p.cell;
        if (p.kind === 'treeMark') {
          // on the trunk, under the crown (drawn over it)
          sp.position.copy(this.trunk(p.cell, 1.0));
          sp.scale.setScalar(this.isCity ? 1.0 : 0.8);
        } else if (p.kind === 'marked') {
          // over the crown, its tail pointing down at the tree
          sp.center.set(0.5, 0);
          sp.position.copy(this.trunk(p.cell, this.isCity ? 3.4 : 6.9));
          sp.scale.set(2.6, 1.04, 1);
        } else {
          sp.position.copy(center(p.cell, this.isCity ? 1.3 : 0.8));
          sp.scale.setScalar(this.isCity ? 1.3 : 0.65);
        }
        sp.renderOrder = 29;
        sp.userData.y = sp.position.y;
        this.scene.add(sp);
        this.pickupSprites.set(p.id, sp);
      }
      if (p.kind === 'marked' && sp.userData.label !== p.label) {
        const m = sp.material;
        m.map?.dispose();
        m.map = this.bubbleTexture(p.label ?? '');
        m.needsUpdate = true;
        sp.userData.label = p.label;
      }
      sp.visible = true;
    }
    for (const [id, sp] of this.pickupSprites) if (!keep.has(id)) sp.visible = false;
  }

  // ---------- camera ----------

  private resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    // The whole yard fits at zoom 1: 34 m tall, at least 42 m wide.
    const halfH = Math.max(VIEW_H, VIEW_W / aspect) / 2;
    this.camera.left = -halfH * aspect;
    this.camera.right = halfH * aspect;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();
  }

  private clampTarget() {
    const t = this.controls.target;
    const L = this.kit.level;
    const cx = THREE.MathUtils.clamp(t.x, -2, L.columns + 2), cz = THREE.MathUtils.clamp(t.z, -2, L.rows + 2);
    if (cx !== t.x || cz !== t.z) {
      const dx = cx - t.x, dz = cz - t.z;
      t.x = cx; t.z = cz;
      this.camera.position.x += dx; this.camera.position.z += dz;
    }
  }

  private offsetFor(heading: number) {
    const a = (heading * Math.PI) / 180;
    return new THREE.Vector3(Math.sin(a) * 40, 1.85 * 40, Math.cos(a) * 40);
  }

  /** Does the camera look against the grid (screen-right pointing to world −x)? The minimap turns then. */
  get mapFlipped() { return Math.cos((this.heading * Math.PI) / 180) < 0; }

  /** Turn a city view around its target, in steps. */
  turn(deg: number) {
    if (!this.isCity) return;
    const from = this.headingTween ? this.headingTween.to : this.heading;
    this.headingTween = { from: this.heading, to: from + deg, t: 0, dur: 0.45 };
  }

  /** The ground rectangle (in cells) around the view corners. */
  private footprint(corners: [number, number][]) {
    if (!corners.length) { const t = this.controls.target; return { x0: t.x - 20, z0: t.z - 20, x1: t.x + 20, z1: t.z + 20 }; }
    const xs = corners.map((c) => c[0]), zs = corners.map((c) => c[1]);
    return { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
  }

  /** The four ground corners of the view (cached each city frame, for the minimap). */
  corners: [number, number][] = [];
  /** Called when the city view moved by a cell or more. */
  onView: (() => void) | null = null;
  private cornerSig = '';

  private viewCorners() {
    const out: [number, number][] = [];
    const hit = new THREE.Vector3();
    for (const [x, y] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
      this.raycaster.setFromCamera(new THREE.Vector2(x, y), this.camera);
      if (this.hitGround(this.raycaster.ray, hit)) out.push([hit.x, hit.z]);
    }
    return out;
  }

  /** Is a cell inside the middle part of the screen? */
  inCenter(c: Cell, margin = 0.6) {
    const v = center(c, 0.3).project(this.camera);
    return Math.abs(v.x) < margin && Math.abs(v.y) < margin;
  }

  get zoom() { return this.camera.zoom; }

  /** Zoom for play: about 38 m across on a wide screen, 16 m on a phone held upright. */
  playZoom() {
    const aspect = (this.host.clientWidth || 1) / (this.host.clientHeight || 1);
    const widthAt1 = this.camera.right - this.camera.left;
    const want = this.isCity ? THREE.MathUtils.clamp(aspect * 28, 20, 48) : THREE.MathUtils.clamp(aspect * 24, 16, 40);
    return THREE.MathUtils.clamp(widthAt1 / want, 1.1, this.controls.maxZoom);
  }

  /** Smoothly frame a set of cells (the pack), or the whole yard when cells is empty. */
  frameCells(cells: Cell[], zoom: number, dur = 1.1) {
    let to: THREE.Vector3;
    if (cells.length) {
      const x = cells.reduce((s, c) => s + c[0] + 0.5, 0) / cells.length;
      const z = cells.reduce((s, c) => s + c[1] + 0.5, 0) / cells.length;
      to = new THREE.Vector3(x, 0.3 + groundAt(x, z), z);
    } else to = TARGET.clone();
    this.cameraTween = { from: this.controls.target.clone(), to, z0: this.camera.zoom, z1: zoom, t: 0, dur };
  }

  // ---------- actors ----------

  private play(a: ActorView, name: string, timeScale = 1) {
    if (name === 'Idle' && a.rest) name = a.rest;
    const next = a.actions.get(name) ?? a.actions.get('Idle');
    if (!next) return;
    next.timeScale = timeScale;
    if (a.current === next) return;
    next.reset();
    next.setLoop(THREE.LoopRepeat, Infinity);
    next.enabled = true;
    next.play();
    if (a.current) a.current.crossFadeTo(next, 0.18, false);
    a.current = next;
  }

  /** Sniff and Bark play once and blend back into Idle. Resolves when the clip ends. */
  playOnce(id: string, name: string): Promise<void> {
    const a = this.actors.get(id);
    const act = a?.actions.get(name);
    if (!a || !act) return Promise.resolve();
    return new Promise((resolve) => {
      act.reset();
      act.setLoop(THREE.LoopOnce, 1);
      act.clampWhenFinished = true;
      act.enabled = true;
      act.play();
      if (a.current && a.current !== act) a.current.crossFadeTo(act, 0.15, false);
      a.current = act;
      const onEnd = (e: { action: THREE.AnimationAction }) => {
        if (e.action !== act) return;
        a.mixer.removeEventListener('finished', onEnd);
        a.current = act;
        this.play(a, 'Idle');
        resolve();
      };
      a.mixer.addEventListener('finished', onEnd);
    });
  }

  private tween(dur: number, step: (k: number) => void): Promise<void> {
    return new Promise((done) => this.tweens.push({ t: 0, dur, step, done }));
  }

  /** Turn the outer container towards a facing; the clip's local tracks stay untouched. */
  face(id: string, facing: [number, number], dur = 0.15) {
    const a = this.actors.get(id);
    if (!a) return Promise.resolve();
    const from = a.yaw;
    let to = yawOf(facing);
    while (to - from > Math.PI) to -= Math.PI * 2;
    while (to - from < -Math.PI) to += Math.PI * 2;
    return this.tween(dur, (k) => { a.yaw = from + (to - from) * k; a.root.rotation.y = a.yaw; });
  }

  /** One cell of movement with the walk or run clip. */
  async step(id: string, cell: Cell, run: boolean, dur: number, clip?: string) {
    const a = this.actors.get(id);
    if (!a) return;
    const from = a.root.position.clone();
    const to = center(cell);
    const f: [number, number] = [Math.sign(to.x - from.x), Math.sign(to.z - from.z)];
    if (f[0] || f[1]) void this.face(id, f, Math.min(0.12, dur * 0.5));
    // a passer-by's feet keep pace with the ground: one walk cycle per stride
    const walk = a.stride && a.actions.get('Walk');
    if (walk) this.play(a, 'Walk', walk.getClip().duration / (a.stride as number) / dur);
    else this.play(a, clip ?? (run && a.actions.has('Run') ? 'Run' : 'Walk'), run && !a.actions.has('Run') ? 1.5 : 1);
    await this.tween(dur, (k) => { a.root.position.lerpVectors(from, to, k); });
  }

  idle(id: string) { const a = this.actors.get(id); if (a) this.play(a, 'Idle'); }

  private showActor(a: ActorView) { a.root.visible = !a.gone && !a.fogHidden; }

  /** Hide an actor the pack cannot see (model, ring and shadow go with the root). */
  setFogHidden(id: string, hidden: boolean) {
    const a = this.actors.get(id);
    if (!a || a.fogHidden === hidden) return;
    a.fogHidden = hidden;
    this.showActor(a);
  }

  /** Put an actor on a cell at once (unseen patrol moves, a restored save). */
  place(id: string, cell: Cell, facing?: [number, number]) {
    const a = this.actors.get(id);
    if (!a) return;
    a.root.position.copy(center(cell));
    if (facing) this.setFacing(id, facing);
  }

  /** Rescued dogs of a restored save. */
  setGone(id: string, gone: boolean) {
    const a = this.actors.get(id);
    if (!a) return;
    a.gone = gone;
    a.root.scale.setScalar(1);
    this.showActor(a);
  }

  /** Down into an underground passage and up at the other end. */
  async hop(id: string, cell: Cell) {
    const a = this.actors.get(id);
    if (!a) return;
    await this.tween(0.22, (k) => { a.root.scale.setScalar(1 - k); });
    a.root.position.copy(center(cell));
    await this.tween(0.22, (k) => { a.root.scale.setScalar(k); });
  }

  /** A rescued dog trots off and shrinks away. */
  async vanish(id: string) {
    const a = this.actors.get(id);
    if (!a) return;
    await this.tween(0.45, (k) => { a.root.scale.setScalar(1 - ease(k)); });
    a.gone = true;
    this.showActor(a);
  }

  actorScreen(id: string): { x: number; y: number } | null {
    const a = this.actors.get(id);
    if (!a || !a.root.visible) return null;
    return this.toScreen(a.root.position.clone().setY(a.root.position.y + a.height * 0.5));
  }

  toScreen(p: THREE.Vector3) {
    const v = p.clone().project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  cellScreen(c: Cell, y = 0) { return this.toScreen(center(c, y)); }

  /** Back to the level's starting cells and facings. */
  resetActors() {
    for (const a of this.actors.values()) {
      a.gone = false;
      this.showActor(a);
      a.root.scale.setScalar(1);
      a.root.position.copy(center(a.home.cell));
      a.yaw = a.home.yaw;
      a.root.rotation.y = a.yaw;
      a.mixer.stopAllAction();
      a.current = null;
      this.play(a, 'Idle');
      // Out of step, so the pack doesn't breathe in unison.
      a.mixer.setTime(Math.random() * 2);
    }
    this.tweens = [];
    for (const s of this.lockSprites) s.visible = true;
    for (const s of this.alertSprites.values()) s.removeFromParent();
    this.alertSprites.clear();
    this.noiseGroup.clear();
  }

  setFacing(id: string, facing: [number, number]) {
    const a = this.actors.get(id);
    if (a) { a.yaw = yawOf(facing); a.root.rotation.y = a.yaw; }
  }

  /** After the fog changed: scenery texture and props. */
  syncFog() {
    this.fogShader?.sync();
    this.city?.syncFog();
  }

  // ---------- markers ----------

  setDoorLocked(locked: boolean) { for (const s of this.lockSprites) s.visible = locked; }

  /** A "!" over an officer who just spotted a dog. */
  alert(guardId: string, on: boolean) {
    const a = this.actors.get(guardId);
    if (!a) return;
    let s = this.alertSprites.get(guardId);
    if (on && !s) {
      s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.textures.get('alert'), depthTest: false, toneMapped: false }));
      s.scale.setScalar(0.8);
      s.renderOrder = 32;
      this.alertSprites.set(guardId, s);
      this.scene.add(s);
    }
    if (s) s.visible = on;
  }

  /** Eyes on the cells the officers remember. */
  setMemories(cells: Cell[]) {
    for (const s of this.memorySprites) s.removeFromParent();
    this.memorySprites = cells.map((c) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.textures.get('eye'), depthTest: false, toneMapped: false, opacity: 0.9, transparent: true }));
      s.position.copy(center(c, 0.55));
      s.scale.setScalar(0.62);
      s.renderOrder = 29;
      this.scene.add(s);
      return s;
    });
  }

  /** Noise spreads by Manhattan distance, so it is drawn as a diamond. Pulses, then stays faint. */
  noise(cell: Cell, radius: number, color: string) {
    const r = radius + 0.5;
    const pts = [[0, -r], [r, 0], [0, r], [-r, 0], [0, -r]].map(([x, z]) => new THREE.Vector3(x, 0, z));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false, toneMapped: false }));
    line.position.copy(center(cell, 0.06));
    line.renderOrder = 25;
    this.noiseGroup.add(line);
    const mat = line.material as THREE.LineBasicMaterial;
    void this.tween(0.7, (k) => { line.scale.setScalar(0.1 + 0.9 * ease(k)); mat.opacity = 0.95 - 0.55 * k; });
  }

  clearNoise() { this.noiseGroup.clear(); }

  // ---------- overlays ----------

  private layerGeo!: THREE.BufferGeometry;

  setCells(name: LayerName, cells: Cell[], color?: string) {
    if (name === 'hover') this.hoverCell = cells[0] ?? null;
    for (const store of [this.layers, this.ghosts]) {
      let mesh = store.get(name);
      if (!mesh) continue;
      if (cells.length > mesh.instanceMatrix.count) {
        // Grow the layer: a city can show more cells than a yard has.
        const bigger = new THREE.InstancedMesh(this.layerGeo, mesh.material, Math.max(cells.length, mesh.instanceMatrix.count * 2));
        bigger.renderOrder = mesh.renderOrder;
        bigger.position.copy(mesh.position);
        bigger.frustumCulled = false;
        mesh.removeFromParent();
        mesh.dispose();
        this.scene.add(bigger);
        store.set(name, bigger);
        mesh = bigger;
      }
      const m = new THREE.Matrix4(), target = mesh;
      target.count = cells.length;
      cells.forEach((c, i) => {
        // on relief the square lies on the cell's slope: y = centre + sx·x + sz·z
        const p = this.terrain.plane(c);
        m.set(1, 0, 0, c[0] + 0.5, p.sx, 1, p.sz, p.y, 0, 0, 1, c[1] + 0.5, 0, 0, 0, 1);
        target.setMatrixAt(i, m);
      });
      target.instanceMatrix.needsUpdate = true;
      if (color) (target.material as THREE.MeshBasicMaterial).color.set(color);
    }
  }

  selectRing(id: string | null, color = '#ffffff') {
    const a = id ? this.actors.get(id) : null;
    this.ring.visible = !!a && a.root.visible;
    if (a) { (this.ring.material as THREE.MeshBasicMaterial).color.set(color); this.ringOwner = a; }
  }
  private ringOwner: ActorView | null = null;

  // ---------- picking ----------

  /** Ground cell under the pointer, and an actor if the pointer is near one (generous hit area). */
  pick(clientX: number, clientY: number, actorIds: string[]): { cell: Cell | null; actor: string | null } {
    const r = this.aim(clientX, clientY);
    const hit = new THREE.Vector3();
    let cell: Cell | null = null;
    if (this.hitGround(this.raycaster.ray, hit)) {
      const c: Cell = [Math.floor(hit.x), Math.floor(hit.z)];
      if (c[0] >= 0 && c[1] >= 0 && c[0] < this.kit.level.columns && c[1] < this.kit.level.rows) cell = c;
    }
    // One cell in pixels at the current zoom, so the hit area grows when zoomed in.
    const px = (r.height / (this.camera.top - this.camera.bottom)) * this.camera.zoom;
    let actor: string | null = null;
    let best = Math.max(24, px * 0.75);
    for (const id of actorIds) {
      const s = this.actorScreen(id);
      if (!s) continue;
      const d = Math.hypot(s.x - clientX, s.y - clientY);
      if (d < best) { best = d; actor = id; }
    }
    return { cell, actor };
  }

  /** The tree under the pointer: its mark sign on the trunk (generous hit area), or, in the city, the trunk itself. */
  pickTree(clientX: number, clientY: number): Cell | null {
    for (const sp of this.pickupSprites.values()) {
      if (!sp.visible || sp.userData.kind !== 'treeMark') continue;
      const s = this.toScreen(sp.position);
      if (Math.hypot(s.x - clientX, s.y - clientY) < 26) return sp.userData.cell as Cell;
    }
    if (!this.city) return null; // the yard: only by the sign
    this.aim(clientX, clientY);
    return this.city.treeAt(this.raycaster);
  }

  /** Points the raycaster through this screen point; returns the canvas rect. */
  private aim(clientX: number, clientY: number) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), this.camera);
    return r;
  }

  // ---------- frame ----------

  private frame() {
    const dt = Math.min(this.clock.getDelta(), 0.1);
    for (const tw of [...this.tweens]) {
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.step(k);
      if (k >= 1) { this.tweens.splice(this.tweens.indexOf(tw), 1); tw.done(); }
    }
    if (this.cameraTween) {
      const c = this.cameraTween;
      c.t += dt;
      const k = ease(Math.min(1, c.t / c.dur));
      const t = new THREE.Vector3().lerpVectors(c.from, c.to, k);
      this.controls.target.copy(t);
      this.camera.position.copy(t).add(this.offset);
      this.camera.zoom = c.z0 + (c.z1 - c.z0) * k;
      this.camera.updateProjectionMatrix();
      if (c.t >= c.dur) this.cameraTween = null;
    }
    if (this.headingTween) {
      const h = this.headingTween;
      h.t += dt;
      const k = ease(Math.min(1, h.t / h.dur));
      this.heading = h.from + (h.to - h.from) * k;
      this.offset = this.offsetFor(this.heading);
      this.camera.position.copy(this.controls.target).add(this.offset);
      this.camera.lookAt(this.controls.target);
      if (h.t >= h.dur) this.headingTween = null;
    }
    this.stepLight(dt);
    this.followSun();
    for (const [id, sp] of this.pickupSprites) if (sp.visible) sp.position.y = sp.userData.y + Math.sin(this.clock.elapsedTime * 2.4 + id) * 0.12;
    for (const a of this.actors.values()) if (a.root.visible) a.mixer.update(dt);
    for (const [id, s] of this.alertSprites) {
      const a = this.actors.get(id);
      if (a) s.position.set(a.root.position.x, a.height + 0.55 + Math.sin(this.clock.elapsedTime * 6) * 0.05, a.root.position.z);
    }
    if (this.ringOwner && this.ring.visible) {
      const rp = this.ringOwner.root.position;
      this.ring.position.set(rp.x, this.groundY + 0.005 + groundAt(rp.x, rp.z), rp.z);
      this.ring.visible = this.ringOwner.root.visible;
    }
    this.controls.update();
    if (this.city) {
      this.camera.updateMatrixWorld();
      this.corners = this.viewCorners();
      this.city.update(this.footprint(this.corners));
      this.updateHoles();
      const sig = this.corners.map((c) => Math.round(c[0]) + ',' + Math.round(c[1])).join(';');
      if (sig !== this.cornerSig) { this.cornerSig = sig; this.onView?.(); }
    } else this.updateCrowns();
    this.renderer.render(this.scene, this.camera);
  }

  /** City: see-through holes in the houses around the dogs, the aimed cell and the hovered one. */
  private updateHoles() {
    if (!this.fogShader) return;
    const pts: THREE.Vector4[] = [];
    const add = (x: number, y: number, z: number, r: number) => { if (pts.length < this.holePts.length) pts.push(this.holePts[pts.length].set(x, y, z, r)); };
    for (const id of ['bublik', 'nana', 'gela']) {
      const a = this.actors.get(id);
      if (a && a.root.visible) add(a.root.position.x, a.root.position.y + 0.4, a.root.position.z, 0.95);
    }
    for (const c of this.focusCells) add(c[0] + 0.5, 0.3, c[1] + 0.5, 0.8);
    if (this.hoverCell) add(this.hoverCell[0] + 0.5, 0.3, this.hoverCell[1] + 0.5, 0.7);
    this.fogShader.setHoles(pts, this.camera.getWorldDirection(this.forward));
  }

  /** Hide a tree's crown while it covers an actor or a cell the player is aiming at. */
  private updateCrowns() {
    if (!this.crowns.length) return;
    const pts: THREE.Vector3[] = [];
    for (const a of this.actors.values()) if (a.root.visible && !this.kit.rules.neutralActors.includes(a.id)) pts.push(a.root.position.clone().setY(a.root.position.y + a.height * 0.6));
    for (const c of this.focusCells) pts.push(center(c, 0.1));
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const corner = new THREE.Vector3();
    for (const cr of this.crowns) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, nearest = Infinity;
      for (let i = 0; i < 8; i++) {
        corner.set(i & 1 ? cr.box.max.x : cr.box.min.x, i & 2 ? cr.box.max.y : cr.box.min.y, i & 4 ? cr.box.max.z : cr.box.min.z);
        nearest = Math.min(nearest, corner.dot(dir));
        const v = corner.clone().project(this.camera);
        minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
      }
      // The box is generous at its corners: shrink it a little.
      const sx = (maxX - minX) * 0.12, sy = (maxY - minY) * 0.1;
      const covered = pts.some((p) => {
        if (p.dot(dir) < nearest) return false;
        const v = p.clone().project(this.camera);
        return v.x > minX + sx && v.x < maxX - sx && v.y > minY + sy && v.y < maxY - sy;
      });
      cr.node.visible = !covered;
    }
  }
}
