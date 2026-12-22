// /lab/hamsi/ ("Хамса идёт"): the same battleship as /lab/prospect/, in a 6×6×6 block of the Black Sea.
// Rules are /lab/prospect/rules.js (theme 'sea'), two-player rooms are the prospect rooms on the server.
// The difference is the picture: a toy sea where a boat sails over the column and drops a net, and only
// then the catch is counted. The other side's casts are shown by their boat too.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const R = window.ProspectRules, I18N = window.PROSPECT_I18N, ORES = window.PROSPECT_ORES;
const N = R.N;
const API = '/lab/prospect/api/';
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s) => document.querySelector(s);

// ---------- language ----------
let lang = (() => {
  const q = new URLSearchParams(location.search).get('lang');
  if (I18N[q]) { try { localStorage.setItem('lab-lang', q); } catch (e) {} return q; }
  try { const s = localStorage.getItem('lab-lang'); if (I18N[s]) return s; } catch (e) {}
  return I18N[document.documentElement.lang] ? document.documentElement.lang : 'ru';
})();
const T = (k, ...a) => { const v = I18N[lang][k]; return typeof v === 'function' ? v(...a) : v; };
const oreT = (o) => ORES[o][lang];

function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = T(el.dataset.t); });
  document.querySelectorAll('#langs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.l === lang)));
  if (S.mode !== 'menu') render();
}
$('#langs').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  lang = b.dataset.l;
  try { localStorage.setItem('lab-lang', lang); } catch (e) {}
  const u = new URL(location.href); u.searchParams.set('lang', lang); history.replaceState(null, '', u);
  applyLang();
});

// ---------- game state ----------
// mode: menu | solo | duo; phase: wait | place | play | over
const S = {
  mode: 'menu', theme: 'sea', phase: null, level: 'easy', fleet: null, myDeps: null, sel: 0,
  kn: null,          // what I know of their ground (R.makeKnowledge)
  against: [],       // their drills into my ground, in order
  turn: false, winner: null, oppDeps: null,
  view: 'mine', z: 0, aim: null, card: null, flash: '', warn: '',
  // solo
  theirBoard: null, myBoard: null, aiKn: null, aiTimer: 0, rng: Math.random,
  // duo
  room: null, token: null, v: 0, oppJoined: false, oppReady: false, oppHere: true, ready: false,
  again: false, oppAgain: false, net: true,
  // the picture lags the game: their casts are shown one by one, S.shown of S.against so far;
  // busy while a net is in the water (no drilling), casting while mine is (the server's answer waits)
  shown: 0, busy: false, casting: false, fresh: false,
};
const shownAgainst = () => S.against.slice(0, S.shown);

// each view keeps its own horizon: the computer drilling deep in my ground must not move where I drill in theirs
const zBy = { theirs: 0, mine: 0 };
function setView(v, z) {
  zBy[S.view] = S.z;
  S.view = v;
  S.z = z != null ? z : zBy[v];
}
const sunkOres = () => S.kn ? S.kn.sunk.map((d) => d.ore) : [];
function myHits() {   // cells of my ground they struck → ore
  const m = {}; shownAgainst().forEach((s) => { if (s.res === 'hit') m[s.i] = s.ore; }); return m;
}

// ---------- the scene: a toy sea ----------
// The water is a 6×6×6 block: x → three's x, y → three's z, layer z → down from the surface at y = 0.
// Toon materials with ink outlines (OutlineEffect). Everything bobs, so frames run continuously, except
// with reduced motion, where only casts and camera moves are drawn.
const stage = $('#stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setClearColor(0x000000, 0);
stage.appendChild(renderer.domElement);
const outline = new OutlineEffect(renderer, { defaultThickness: 0.006, defaultColor: [0.11, 0.17, 0.31] });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
camera.position.set(10.5, 5, 12.5);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.enablePan = false;
controls.minDistance = 10; controls.maxDistance = 26;
controls.maxPolarAngle = Math.PI * 0.58;
controls.autoRotate = !REDUCED; controls.autoRotateSpeed = 0.6;

scene.add(new THREE.HemisphereLight(0xffffff, 0x7fb6d3, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(5, 12, 7); scene.add(sun);

// a three-step toon ramp
const ramp = (() => {
  const d = new Uint8Array([90, 170, 255]);
  const t = new THREE.DataTexture(d, 3, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
})();
const toon = (color, extra) => new THREE.MeshToonMaterial(Object.assign({ color, gradientMap: ramp }, extra || {}));
// in the water: sorted after the water's tinted slabs, so its colours stay juicy
const wet = (color, extra) => toon(color, Object.assign({ transparent: true }, extra || {}));
const onTop = (o, order) => { o.traverse((m) => { m.renderOrder = order || 2; }); return o; };

// ---------- models: public/lab/hamsi/models/<key>.glb, vertex-coloured, 1 unit = a cell, +Y up, fish nose +X.
// Until they load (and if they fail) the shapes drawn in code below stand in. Their materials become toon ones,
// without the ink outline.
const ASSET = {};
const MODELS = ['hamsi', 'stavrida', 'sprat', 'whiting', 'bonito', 'bluefish', 'mnemio', 'mullet', 'turbot', 'boat', 'net', 'cloud', 'rocks', 'weed'];
const TEAM = { mine: '#d94729', them: '#2f6fd6' };
function prepAsset(key, root) {
  const dry = key === 'boat' || key === 'cloud' || key === 'rocks' || key === 'weed';
  root.traverse((o) => {
    if (!o.isMesh) return;
    const old = o.material;
    o.material = (dry ? toon : wet)(old.name === 'team' ? TEAM.mine : old.color, { vertexColors: !!o.geometry.getAttribute('color') });
    o.material.name = old.name;
    noOutline(o.material);   // the models carry their own detail; ink outlines stay on the shapes drawn in code
    old.dispose();
  });
  return root;
}
const gltf = new GLTFLoader();
const assetsReady = Promise.all(MODELS.map((k) => gltf.loadAsync('/lab/hamsi/models/' + k + '.glb')
  .then((g) => { ASSET[k] = prepAsset(k, g.scene); }).catch(() => {})));
const noOutline = (m) => { m.userData.outlineParameters = { visible: false }; return m; };

const center = (i) => { const [x, y, z] = R.xyz(i); return new THREE.Vector3(x - 2.5, -z - 0.5, y - 2.5); };
const LAYER = ['#3fd6e0', '#2bb8d8', '#1f96c9', '#1777b4', '#11599b', '#0b3f73'];

// the water: six tinted slabs, the seabed, the dead sulphide layer under it
for (let z = 0; z < N; z++) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(6, 1, 6), noOutline(new THREE.MeshBasicMaterial({ color: LAYER[z], transparent: true, opacity: 0.13, depthWrite: false })));
  m.position.y = -z - 0.5; scene.add(m);
}
const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(6, 6, 6)), new THREE.LineBasicMaterial({ color: 0x1d2b4f }));
edges.position.y = -3; scene.add(edges);
const sand = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.35, 6.4), toon('#f3d28e')); sand.position.y = -6.18; scene.add(sand);
const dead = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.7, 6.4), toon('#3b2a5c')); dead.position.y = -6.7; scene.add(dead);
// pebbles on the sand (rocks and weed once the models are in)
const decor = new THREE.Group(); scene.add(decor);
{
  const rnd = R.mulberry32(3);
  for (let k = 0; k < 14; k++) {
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.08 + rnd() * 0.1, 8, 6), toon(rnd() < 0.5 ? '#c9a46b' : '#e8bfae'));
    p.scale.y = 0.5; p.position.set(rnd() * 6 - 3, -6.0, rnd() * 6 - 3); decor.add(p);
  }
}
// the surface: a wavy sheet
const waveGeo = new THREE.PlaneGeometry(7, 7, 28, 28).rotateX(-Math.PI / 2);
const wave0 = waveGeo.attributes.position.array.slice();
const surface = new THREE.Mesh(waveGeo, noOutline(toon('#7ff0f4', { transparent: true, opacity: 0.55, depthWrite: false })));
surface.position.y = 0.02; scene.add(surface);
// clouds
const clouds = new THREE.Group(); scene.add(clouds);
for (let k = 0; k < 4; k++) {
  const c = new THREE.Group();
  [[0, 0, 0, 0.55], [0.55, -0.1, 0.1, 0.4], [-0.5, -0.12, 0, 0.38], [0.15, 0.25, 0, 0.36]].forEach(([x, y, z, r]) => {
    const b = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), toon('#ffffff')); b.position.set(x, y, z); c.add(b);
  });
  c.position.set(-7 + k * 4.8, 3.2 + (k % 2) * 0.9, -6 - (k % 3)); c.userData.speed = 0.15 + k * 0.04; clouds.add(c);
}

// the current layer: a lit frame and the plane clicks land on
const slabFrame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(6.06, 1, 6.06)), new THREE.LineBasicMaterial({ color: 0xffd23f }));
scene.add(slabFrame);
const slabGlow = new THREE.Mesh(new THREE.BoxGeometry(6, 1, 6), noOutline(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, depthWrite: false })));
scene.add(slabGlow);
const gridLines = (() => {
  const pts = [];
  for (let k = 0; k <= N; k++) { pts.push(k - 3, 0, -3, k - 3, 0, 3, -3, 0, k - 3, 3, 0, k - 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }));
})();
scene.add(gridLines);
const pickPlane = new THREE.Mesh(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ visible: false }));
scene.add(pickPlane);
const aimBox = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.98, 0.98), noOutline(new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.35, depthWrite: false })));
aimBox.visible = false; scene.add(aimBox);

// ---------- fish ----------
const SHAPES = {   // body half-sizes along x (nose to tail), y, z; how many fish fill a cell
  slim: { s: [0.2, 0.06, 0.05], n: 3 }, small: { s: [0.14, 0.05, 0.04], n: 4 }, mid: { s: [0.24, 0.1, 0.06], n: 2 },
  big: { s: [0.36, 0.14, 0.1], n: 1 }, flat: { s: [0.3, 0.05, 0.24], n: 1 }, jelly: { s: [0.2, 0.32, 0.2], n: 1 },
};
const eyeW = wet('#ffffff'), eyeB = wet('#1d2b4f');
function makeFish(ore) {
  if (ASSET[ore]) {   // a clone shares geometry and materials with the loaded model
    const g = ASSET[ore].clone();
    const tail = g.getObjectByName('tail'); if (tail) g.userData.tail = tail;
    if (ORES[ore].shape === 'jelly') { g.userData.jelly = true; g.rotation.z = Math.PI / 2; }   // a comb jelly hangs mouth up
    return g;
  }
  const o = ORES[ore], sh = SHAPES[o.shape] || SHAPES.mid, g = new THREE.Group();
  if (o.shape === 'jelly') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), wet(o.color, { opacity: 0.8 }));
    body.scale.set(...sh.s); g.add(body);
    for (let k = 0; k < 4; k++) {   // comb rows
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.012, 4, 20, Math.PI), noOutline(new THREE.MeshBasicMaterial({ color: 0xffffff })));
      r.rotation.y = k * Math.PI / 4; r.scale.y = 1.55; g.add(r);
    }
    g.userData.jelly = true; return g;
  }
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), wet(o.color));
  body.scale.set(...sh.s); g.add(body);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(sh.s[1] * 1.1, sh.s[0] * 0.7, 4).rotateZ(Math.PI / 2), wet(o.color));
  const pivot = new THREE.Group(); pivot.position.x = -sh.s[0] * 0.92; tail.position.x = -sh.s[0] * 0.3; tail.scale.z = 0.35; pivot.add(tail); g.add(pivot);
  g.userData.tail = pivot;
  const eyeY = o.shape === 'flat' ? sh.s[1] * 0.9 : sh.s[1] * 0.25;
  [-1, 1].forEach((side) => {
    if (o.shape === 'flat' && side < 0) return;
    const e = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.03, sh.s[1] * 0.32), 8, 6), eyeW);
    e.position.set(sh.s[0] * 0.55, eyeY, o.shape === 'flat' ? 0.06 : side * sh.s[2] * 0.8); g.add(e);
    const p = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.016, sh.s[1] * 0.17), 6, 4), eyeB);
    p.position.copy(e.position).add(new THREE.Vector3(0.02, o.shape === 'flat' ? 0.02 : 0, o.shape === 'flat' ? 0 : side * 0.02)); g.add(p);
  });
  if (o.shape === 'flat') { body.geometry = new THREE.SphereGeometry(1, 16, 8); }
  return g;
}
// a cell of a school: a few fish swimming along the school's axis
function school(ore, i, axis, phase) {
  const g = new THREE.Group(), sh = SHAPES[ORES[ore].shape] || SHAPES.mid, rnd = R.mulberry32(i * 7 + 1);
  for (let k = 0; k < sh.n; k++) {
    const f = makeFish(ore);
    const spread = sh.n > 1 ? 0.28 : 0;
    f.position.set((rnd() - 0.5) * spread, (rnd() - 0.5) * spread, (rnd() - 0.5) * spread);
    if (!f.userData.jelly) {
      if (axis === 1) f.rotation.y = -Math.PI / 2;
      // a stack (axis 2): fish one under another, still swimming level
    }
    f.userData.phase = phase + k * 1.3 + rnd() * 2;
    g.add(f); swimmers.push(f);
  }
  g.position.copy(center(i));
  return onTop(g);
}
const swimmers = [], bubbles = [], rings = [];
const marks = new THREE.Group(); scene.add(marks);
// a caught cell: just the frame of the net around it, so the fish inside stay visible
const netBoxMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
const netBoxGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.9, 0.9, 0.9));
const bubbleMat = noOutline(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }));
const ringMat = noOutline(new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true }));
const voidMat = noOutline(new THREE.MeshBasicMaterial({ color: 0x1d2b4f, transparent: true, opacity: 0.35, depthWrite: false }));
const ghostMat = noOutline(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false }));

function clearMarks() {
  marks.children.slice().forEach((o) => marks.remove(o));
  swimmers.length = 0; bubbles.length = 0; rings.length = 0;
}
function addMiss(i, halo) {
  const p = center(i);
  for (let k = 0; k < 3; k++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.05 + k * 0.025, 8, 6), bubbleMat);
    b.position.copy(p).add(new THREE.Vector3((k - 1) * 0.12, 0, (k % 2) * 0.1)); b.userData.base = b.position.y; b.userData.phase = i + k;
    marks.add(onTop(b, 3)); bubbles.push(b);
  }
  if (halo) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 6, 24).rotateX(Math.PI / 2), ringMat);
    r.position.copy(p); r.userData.phase = i; marks.add(onTop(r, 3)); rings.push(r);
  }
}
function addNet(i) { const m = new THREE.LineSegments(netBoxGeo, netBoxMat); m.position.copy(center(i)); marks.add(onTop(m, 3)); }

function draw3D() {
  clearMarks();
  const z = S.z, theirs = S.view === 'theirs';
  if (theirs) {
    const kn = S.kn;
    if (kn) {
      const sunkDeps = kn.sunk;
      kn.shots.forEach((s) => {
        if (s.res === 'miss') { addMiss(s.i, s.halo); return; }
        const d = sunkDeps.find((d) => d.ore === s.ore);
        marks.add(school(s.ore, s.i, d ? d.axis : 0, s.i)); addNet(s.i);
      });
      if (S.phase === 'over' && S.oppDeps) {
        S.oppDeps.forEach((d) => R.cellsOf(d).forEach((i) => { if (!kn.shot[i]) marks.add(school(d.ore, i, d.axis, i)); }));
      }
      if (S.phase === 'play' && S.voids) {
        for (let k = 0; k < N * N; k++) {
          const i = k + N * N * z;
          if (S.voids[i] && !kn.shot[i]) { const v = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.04, 0.92), voidMat); v.position.copy(center(i)).add(new THREE.Vector3(0, 0.46, 0)); marks.add(v); }
        }
      }
    }
  } else if (S.mode === 'menu') {   // the menu: a school of anchovy and a jelly, for the look
    [0, 1, 2, 3, 4].forEach((x) => marks.add(school('hamsi', R.idx(x, 2, 1), 0, x)));
    marks.add(school('mnemio', R.idx(4, 4, 3), 2, 0), school('mullet', R.idx(1, 4, 5), 0, 1));
  } else {
    const hits = {}; shownAgainst().forEach((s) => { if (s.res === 'hit') hits[s.i] = 1; else addMiss(s.i, s.halo); });
    (S.myDeps || []).forEach((d, k) => {
      R.cellsOf(d).forEach((i) => { marks.add(school(d.ore, i, d.axis, k * 3)); if (hits[i]) addNet(i); });
      if ((S.phase === 'place' || S.phase === 'wait') && !S.ready && k === S.sel) {
        const cs = R.cellsOf(d), a = center(cs[0]), b = center(cs[cs.length - 1]);
        const size = [1, 1, 1]; size[[0, 2, 1][d.axis]] = cs.length;
        const sel = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(...size)), new THREE.LineBasicMaterial({ color: 0xff4f3f }));
        sel.position.copy(a).add(b).multiplyScalar(0.5); marks.add(sel);
      }
    });
  }
  const y = -z - 0.5;
  slabFrame.position.y = y; slabGlow.position.y = y; gridLines.position.y = y + 0.5;
  pickPlane.position.y = y + 0.5; pickPlane.updateMatrixWorld();
  boats.mine.visible = theirs || S.mode === 'menu';
  boats.them.visible = !theirs && S.mode !== 'menu';
  drawAim();
}
function drawAim() {
  if (S.aim == null || S.mode === 'menu' || S.busy) { aimBox.visible = false; return; }
  aimBox.visible = true; aimBox.position.copy(center(S.aim));
}

// ---------- boats and the net ----------
function makeBoat(hullColor) {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-0.62, 0); shape.lineTo(0.5, 0); shape.quadraticCurveTo(0.85, 0.05, 0.95, 0.42); shape.lineTo(-0.78, 0.42); shape.lineTo(-0.62, 0);
  const hull = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.56, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }), toon(hullColor));
  hull.position.z = -0.28; g.add(hull);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.07, 0.7), toon('#ffffff')); stripe.position.set(0.08, 0.36, 0); g.add(stripe);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.05, 0.6), toon('#f3d28e')); deck.position.set(0.06, 0.45, 0); g.add(deck);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.44), toon('#ffffff')); cabin.position.set(-0.4, 0.66, 0); g.add(cabin);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.52), toon(hullColor)); roof.position.set(-0.4, 0.87, 0); g.add(roof);
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 0.3), toon('#2bb8d8')); win.position.set(-0.18, 0.7, 0); g.add(win);
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 10), toon('#1d2b4f')); pipe.position.set(-0.52, 1.02, 0); g.add(pipe);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), toon('#ffd23f')); mast.position.set(0.25, 0.9, 0); g.add(mast);
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.75, 6), toon('#ffd23f')); boom.rotation.z = -1.0; boom.position.set(0.55, 1.15, 0); g.add(boom);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.01), toon('#ff4f3f')); flag.position.set(0.36, 1.3, 0); g.add(flag);
  g.userData.tip = new THREE.Vector3(0.86, 1.36, 0);   // the boom's end, where the rope hangs from
  return g;
}
const boats = { mine: makeBoat('#ff4f3f'), them: makeBoat('#3b7dff') };
Object.values(boats).forEach((b) => { b.position.set(-1.0, 0, 3.6); scene.add(b); b.userData.home = b.position.clone(); });
boats.them.visible = false;
const net = new THREE.Group();
{
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.75, 10, 4, true), noOutline(new THREE.MeshBasicMaterial({ color: 0x1d2b4f, wireframe: true, transparent: true })));
  cone.rotation.x = Math.PI; net.add(cone);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 6, 20).rotateX(Math.PI / 2), wet('#ff4f3f')); rim.position.y = 0.37; net.add(rim);
  [0, 1, 2, 3, 4, 5].forEach((k) => {   // floats on the rim
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), wet(k % 2 ? '#ffffff' : '#ffd23f'));
    f.position.set(Math.cos(k * Math.PI / 3) * 0.42, 0.37, Math.sin(k * Math.PI / 3) * 0.42); net.add(f);
  });
  onTop(net, 4);
}
net.visible = false; scene.add(net);
// where the rope ties on above the net's origin, and how high over a cell's centre the origin stops
let netRope = 0.37, netStop = 0.1;
const ropeGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
const rope = new THREE.Line(ropeGeo, new THREE.LineBasicMaterial({ color: 0x1d2b4f, transparent: true })); rope.renderOrder = 4; rope.visible = false; scene.add(rope);

// tweens: tween(ms, k => …) → a promise; all run inside tick()
const tweens = [];
const ease = (k) => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
function tween(ms, fn) { return new Promise((res) => tweens.push({ t0: performance.now(), ms: REDUCED ? ms * 0.4 : ms, fn, res })); }
const wait = (ms) => new Promise((r) => setTimeout(r, REDUCED ? ms * 0.4 : ms));
// a cast at cell i: the boat sails over the column, the net drops to the layer. Returns when the net is down.
let castBoat = null;
async function cast(who, i) {
  const boat = boats[who]; castBoat = boat;
  const c = center(i);
  const from = boat.position.clone(), to = new THREE.Vector3(c.x - boat.userData.tip.x, 0, c.z);
  await tween(650, (k) => { boat.position.lerpVectors(from, to, ease(k)); });
  net.visible = rope.visible = true;
  const top = boat.position.clone().add(boat.userData.tip);
  await tween(Math.max(350, 160 * (-c.y)), (k) => { net.position.set(top.x, top.y + (c.y + netStop - top.y) * ease(k), top.z); });
  await wait(180);
}
async function haul() {
  if (!castBoat) return;
  const top = castBoat.position.clone().add(castBoat.userData.tip), y0 = net.position.y;
  await tween(420, (k) => { net.position.y = y0 + (top.y - y0) * ease(k); });
  net.visible = rope.visible = false; castBoat = null;
}

// the models are in: boats, net, clouds and the seabed take them; fish take them at the next draw
function useAssets() {
  if (ASSET.boat) Object.entries(boats).forEach(([who, b]) => {
    const m = ASSET.boat.clone();
    m.traverse((o) => { if (o.isMesh && o.material.name === 'team') { o.material = o.material.clone(); o.material.color.set(TEAM[who]); } });
    b.clear(); b.add(m);
    b.userData.tip = m.getObjectByName('boomTip').position.clone();
  });
  if (ASSET.net) { net.clear(); net.add(onTop(ASSET.net.clone(), 4)); netRope = 0; netStop = 0.55; }
  if (ASSET.cloud) clouds.children.forEach((c, k) => { c.clear(); const m = ASSET.cloud.clone(); m.rotation.y = k * 0.9; c.add(m); c.scale.setScalar(2.1 + (k % 2) * 0.5); });
  if (ASSET.rocks || ASSET.weed) {
    decor.clear();
    const rnd = R.mulberry32(3);
    if (ASSET.rocks) for (let k = 0; k < 7; k++) {
      const m = ASSET.rocks.clone(); m.scale.setScalar(0.35 + rnd() * 0.3); m.rotation.y = rnd() * 6.3;
      m.position.set(rnd() * 5.6 - 2.8, -6.0, rnd() * 5.6 - 2.8); decor.add(m);
    }
    // weed on the sand's rim, outside the cells, so it never hides a fish
    if (ASSET.weed) [[-3.05, -2.6], [3.05, -1.2], [-1.8, 3.05], [3.05, 2.7], [-3.05, 1.4]].forEach(([x, z], k) => {
      const m = ASSET.weed.clone(); m.scale.setScalar(0.55 + 0.1 * (k % 3)); m.rotation.y = x > 0 || x < -3 ? Math.PI / 2 : 0;
      m.position.set(x, -6.0, z); decor.add(m);
    });
  }
}

// portraits of the fish for the list: each model drawn once, three-quarter view, into a small picture
const ICON = {};
function makeIcons() {
  const W = 222, H = 147;   // 3× the bubble, so it stays sharp on dense screens
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1); r.setSize(W, H, false); r.setClearColor(0x000000, 0);
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xffffff, 0x7fb6d3, 1.8));
  const l = new THREE.DirectionalLight(0xffffff, 2.2); l.position.set(2, 4, 5); sc.add(l);
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.01, 20), tv = Math.tan(THREE.MathUtils.degToRad(15));
  Object.keys(ORES).forEach((ore) => {
    if (!ASSET[ore]) return;
    const m = ASSET[ore].clone();
    if (ORES[ore].shape === 'flat') m.rotation.x = 1.05;          // a turbot is seen from above
    else m.rotation.y = -0.25;                                   // the others turned a little toward us
    const holder = new THREE.Group(); holder.add(m); sc.add(holder);
    const box = new THREE.Box3().setFromObject(holder), c = box.getCenter(new THREE.Vector3()), d = box.getSize(new THREE.Vector3());
    m.position.sub(c);
    // fit width and height into the frame, with a little air
    cam.position.set(0, 0, Math.max(d.x / 2 / (tv * W / H), d.y / 2 / tv) * 1.1 + d.z / 2);
    cam.lookAt(0, 0, 0);
    r.render(sc, cam);
    ICON[ore] = r.domElement.toDataURL('image/png');
    sc.remove(holder);
  });
  r.dispose(); r.forceContextLoss();
}

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 0.6 ? 58 : w / h < 0.9 ? 46 : 36;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);
const markDirty = () => {};

const t0 = performance.now(), tgtGoal = new THREE.Vector3();
function tick(now) {
  requestAnimationFrame(tick);
  const t = (now - t0) / 1000;
  for (let k = tweens.length - 1; k >= 0; k--) {
    const tw = tweens[k], p = Math.min(1, (now - tw.t0) / tw.ms);
    tw.fn(p);
    if (p >= 1) { tweens.splice(k, 1); tw.res(); }
  }
  tgtGoal.set(0, S.mode === 'menu' ? (camera.aspect < 0.9 ? -8 : -2) : -1.6 - S.z * 0.45, 0);
  controls.target.lerp(tgtGoal, 0.08);
  controls.update();
  const still = REDUCED;
  if (!still) {
    const a = waveGeo.attributes.position.array;
    for (let k = 0; k < a.length; k += 3) a[k + 1] = Math.sin(wave0[k] * 1.3 + t * 1.6) * 0.06 + Math.cos(wave0[k + 2] * 1.1 + t * 1.2) * 0.05;
    waveGeo.attributes.position.needsUpdate = true;
    Object.values(boats).forEach((b, n) => { b.position.y = Math.sin(t * 1.8 + n) * 0.05; b.rotation.z = Math.sin(t * 1.3 + n) * 0.05; b.rotation.x = Math.cos(t * 1.1 + n) * 0.04; });
    swimmers.forEach((f) => {
      const p = f.userData.phase;
      if (f.userData.jelly) { f.position.y = Math.sin(t * 1.2 + p) * 0.06; f.scale.setScalar(1 + Math.sin(t * 2.4 + p) * 0.05); }
      else { if (f.userData.tail) f.userData.tail.rotation.y = Math.sin(t * 9 + p) * 0.5; f.position.y += Math.sin(t * 2 + p) * 0.0015; }
    });
    bubbles.forEach((b) => { b.position.y = b.userData.base + ((t * 0.35 + b.userData.phase * 0.3) % 0.6) - 0.2; });
    rings.forEach((r) => { const s = 1 + 0.18 * Math.sin(t * 4 + r.userData.phase); r.scale.set(s, 1, s); });
    clouds.children.forEach((c) => { c.position.x += c.userData.speed * 0.01; if (c.position.x > 9) c.position.x = -9; });
  }
  if (rope.visible && castBoat) {
    const top = castBoat.position.clone().add(castBoat.userData.tip);
    const a = ropeGeo.attributes.position.array; a[0] = top.x; a[1] = top.y; a[2] = top.z; a[3] = net.position.x; a[4] = net.position.y + netRope; a[5] = net.position.z;
    ropeGeo.attributes.position.needsUpdate = true;
  }
  outline.render(scene, camera);
}
requestAnimationFrame(tick);

// ---------- picking ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function cellAt(ev) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObject(pickPlane)[0];
  if (!hit) return null;
  const x = Math.floor(hit.point.x + 3), y = Math.floor(hit.point.z + 3);
  if (x < 0 || y < 0 || x >= N || y >= N) return null;
  return R.idx(x, y, S.z);
}
let down = null;
renderer.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, type: e.pointerType }; controls.autoRotate = false; });
renderer.domElement.addEventListener('pointermove', (e) => {
  if (S.mode === 'menu' || e.pointerType !== 'mouse' || e.buttons) return;
  const c = cellAt(e);
  if (c !== S.aim) { S.aim = c; drawAim(); renderGrid(); }
});
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!down || S.mode === 'menu') return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6; down = null;
  if (moved) return;
  const c = cellAt(e); if (c == null) return;
  act(c, e.pointerType !== 'mouse');
});

// A click on a cell: in placement it moves the chosen deposit there; in play it drills. On touch the first
// tap only aims, a second tap on the same cell drills.
function act(i, touch) {
  if (S.view === 'mine' && (S.phase === 'place' || S.phase === 'wait') && !S.ready) { placeAt(i); return; }
  if (S.view !== 'theirs' || !canDrill()) { S.aim = i; drawAim(); renderGrid(); return; }
  if (touch && S.aim !== i) { S.aim = i; drawAim(); renderGrid(); renderActions(); return; }
  S.aim = i; drill(i);
}
const canDrill = () => S.phase === 'play' && S.turn && S.view === 'theirs' && !S.busy;

// ---------- placement ----------
function placeAt(i) {
  const d = S.myDeps[S.sel];
  const m = R.moveTo(d, i);
  const deps = S.myDeps.slice(); deps[S.sel] = m;
  if (!R.validLayout(S.fleet, deps)) { S.warn = T('badPlace'); render(); return; }
  S.myDeps = deps; S.warn = '';
  // a thing keeps to its depth: if it settled on another horizon, follow it there
  const zs = R.cellsOf(m).map((c) => R.xyz(c)[2]);
  if (!zs.includes(S.z)) S.z = zs[0];
  if (S.mode === 'duo') post('place', { deps, ready: false });
  render();
}
function setAxis(a) {
  const d = S.myDeps[S.sel], cs = R.cellsOf(d);
  const deps = S.myDeps.slice(); deps[S.sel] = R.moveTo(d, cs[0], a);
  if (!R.validLayout(S.fleet, deps)) { S.warn = T('badPlace'); render(); return; }
  S.myDeps = deps; S.warn = '';
  const [, , z] = R.xyz(R.cellsOf(deps[S.sel])[0]); S.z = z;
  if (S.mode === 'duo') post('place', { deps, ready: false });
  render();
}
function shuffle() {
  S.myDeps = R.randomLayout(S.fleet, S.rng); S.warn = '';
  if (S.mode === 'duo') post('place', { deps: S.myDeps, ready: false });
  render();
}

// ---------- solo ----------
function startSolo() {
  clearTimeout(S.aiTimer);
  Object.assign(S, {
    mode: 'solo', phase: 'place', fleet: R.pickFleet(S.rng, S.theme), sel: 0, against: [], winner: null, oppDeps: null,
    view: 'mine', z: 0, aim: null, card: null, flash: '', warn: '', ready: false, turn: false, shown: 0, busy: false,
  });
  zBy.theirs = zBy.mine = 0;
  S.myDeps = R.randomLayout(S.fleet, S.rng);
  S.kn = R.makeKnowledge(S.fleet);
  enterGame();
}
function soloReady() {
  S.theirBoard = R.makeBoard(R.randomLayout(S.fleet, S.rng));
  S.myBoard = R.makeBoard(S.myDeps);
  S.aiKn = R.makeKnowledge(S.fleet);
  S.phase = 'play'; S.turn = true; zBy.theirs = zBy.mine = 0; setView('theirs', 0); S.aim = null; S.flash = '';
  render();
}
function soloDrill(i) {
  const r = R.fire(S.theirBoard, i); if (!r) return null;
  learnMine(r);
  if (r.done) { S.phase = 'over'; S.winner = 'me'; S.oppDeps = S.theirBoard.deps; }
  else if (r.res === 'miss') S.turn = false;
  render();
  return r;
}
function aiTurn() {
  S.aiTimer = setTimeout(async () => {
    if (S.mode !== 'solo' || S.phase !== 'play') return;
    const i = R.choose(S.aiKn, S.rng, S.level);
    const r = R.fire(S.myBoard, i);
    R.learn(S.aiKn, r);
    S.against.push(r);
    const board = S.myBoard;
    await playAgainst();
    if (S.mode !== 'solo' || S.myBoard !== board) return;   // left or restarted meanwhile
    if (r.done) { S.phase = 'over'; S.winner = 'them'; S.oppDeps = S.theirBoard.deps; render(); return; }
    if (r.res === 'hit') aiTurn();
    else { S.turn = true; render(); backToTheirs(); }
  }, 450 + Math.random() * 300);
}
// their casts, shown in order: their boat sails over my sea, the net drops, the catch shows, the net comes up
let playing = null;
function playAgainst() {
  if (playing) return playing;
  playing = (async () => {
    while (S.shown < S.against.length) {
      const s = S.against[S.shown], list = S.against;
      S.busy = true; setView('mine', R.xyz(s.i)[2]); S.aim = null; render();
      await cast('them', s.i);
      if (S.against !== list && S.mode !== 'solo') break;   // a new round replaced the list
      S.shown++; S.aim = s.i; S.flash = themSays(s); wake(s.i); render();
      await haul();
    }
    S.busy = false; playing = null; render();
  })();
  return playing;
}
function backToTheirs() {
  setTimeout(() => { if (S.turn && S.phase === 'play' && S.view === 'mine' && !S.busy) { setView('theirs'); S.aim = null; render(); } }, 800);
}

// ---------- shared ----------
function learnMine(r) {   // a result of my drill
  R.learn(S.kn, r);
  S.flash = r.res === 'miss' ? T(r.halo ? 'missHalo' : 'miss') : (r.sunk ? T('sunk') + ': ' + oreT(r.ore).name.toLowerCase() : T('hit') + ' ' + oreT(r.ore).name);
  if (r.res === 'hit') {
    const first = S.kn.hitsOf[r.ore].length === 1;
    if (r.sunk) S.card = { ore: r.ore, fact: 'f2' };
    else if (first) S.card = { ore: r.ore, fact: 'f1' };
    if (r.sunk || first) S.cardFresh = true;
  }
  wake(r.i);
}
function themSays(r) {
  const who = S.mode === 'solo' ? T('comp') : T('them');
  return who + ': ' + (r.res === 'miss' ? T('miss').toLowerCase() : (r.sunk ? T('sunk').toLowerCase() + ' — ' : T('hit').toLowerCase() + ' ') + oreT(r.ore).name.toLowerCase());
}
async function drill(i) {
  if (!canDrill() || S.kn.shot[i]) return;
  S.busy = true; S.aim = i; render();
  if (S.mode === 'solo') {
    const board = S.theirBoard;
    await cast('mine', i);
    if (S.mode !== 'solo' || S.theirBoard !== board) return;
    const r = soloDrill(i);
    await haul();
    S.busy = false; render();
    if (r && r.res === 'miss' && S.phase === 'play') aiTurn();
  } else {
    S.turn = false; S.casting = true;   // until the server answers and the net is down
    const [res] = await Promise.all([post('fire', { i }), cast('mine', i)]);
    if (res && res.shot) { learnMine(res.shot); S.v = -1; }
    S.casting = false; render();
    await haul();
    S.busy = false;
    poll(true);
  }
}
let wakeCell = null;
function wake(i) { wakeCell = i; }

// ---------- two players ----------
async function post(what, body) {
  try {
    const r = await fetch(API + what, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ code: S.room, token: S.token }, body || {})) });
    const j = await r.json(); S.net = true; return j;
  } catch (e) { S.net = false; render(); return null; }
}
async function newDuo() {
  const r = await post('new', { theme: 'sea' });
  if (!r || r.error) { note(T('netErr')); return; }
  saveSeat(r);
  enterDuo();
}
async function joinDuo(code) {
  S.room = code;
  const r = await post('join');
  if (!r || r.error) { note(r && r.error === 'taken' ? T('roomTaken') : T('roomGone')); return; }
  saveSeat(r);
  enterDuo();
}
function saveSeat(r) {
  S.room = r.code; S.token = r.token;
  try { localStorage.setItem('prospect:' + r.code, r.token); } catch (e) {}
  const u = new URL(location.href); u.hash = 'r=' + r.code; history.replaceState(null, '', u);
}
function enterDuo() {
  Object.assign(S, { mode: 'duo', phase: 'wait', v: 0, view: 'mine', z: 0, aim: null, card: null, flash: '', warn: '', against: [], sel: 0, shown: 0, busy: false, casting: false, fresh: true });
  S.kn = null; zBy.theirs = zBy.mine = 0;
  enterGame();
  poll(true);
}
let pollTimer = 0;
async function poll(now) {
  clearTimeout(pollTimer);
  if (S.mode !== 'duo') return;
  if (S.casting) { pollTimer = setTimeout(() => poll(now), 200); return; }
  if (!now) {
    try {
      const r = await fetch(API + 'state?code=' + S.room + '&token=' + S.token + '&since=' + S.v);
      applyState(await r.json()); S.net = true;
    } catch (e) { S.net = false; render(); }
  } else {
    try {
      const r = await fetch(API + 'state?code=' + S.room + '&token=' + S.token + '&since=-1');
      applyState(await r.json()); S.net = true;
    } catch (e) { S.net = false; render(); }
  }
  pollTimer = setTimeout(() => poll(false), document.hidden ? 5000 : 1000);
}
function applyState(st) {
  if (st.error) {
    if (st.error === 'room' || st.error === 'token') { S.mode = 'menu'; showMenu(); note(T('roomGone')); }
    return;
  }
  // a room of the mine game, opened here: it is played there
  if (st.theme && st.theme !== 'sea') { location.replace('/lab/prospect/#r=' + S.room); return; }
  const herePrev = S.oppHere;
  S.oppHere = st.oppHere;
  if (st.same) { if (herePrev !== S.oppHere) render(); return; }
  const prevPhase = S.phase, prevTheirs = S.kn ? S.kn.shots.length : 0;
  const roundChanged = !S.fleet || S.fleet.join() !== st.fleet.join() || (prevPhase === 'over' && st.phase === 'place');
  S.v = st.v; S.phase = st.phase; S.fleet = st.fleet;
  S.oppJoined = st.oppJoined; S.oppReady = st.oppReady; S.ready = st.ready;
  if (roundChanged || st.phase !== 'place' && st.phase !== 'wait' || S.ready) S.myDeps = st.deps;
  if (!S.myDeps) S.myDeps = st.deps;
  if (roundChanged) { S.shown = 0; S.card = null; S.sel = 0; S.flash = ''; zBy.theirs = zBy.mine = 0; S.view = 'mine'; S.z = 0; S.aim = null; }
  S.kn = R.makeKnowledge(S.fleet);
  st.theirs.forEach((s) => R.learn(S.kn, s));
  S.against = st.mine;
  if (S.fresh) { S.shown = S.against.length; S.fresh = false; }   // back in a room: what happened is shown at once
  if (S.shown > S.against.length) S.shown = S.against.length;
  S.turn = !!st.turn;
  S.winner = st.winner || null; S.oppDeps = st.oppDeps || null;
  S.again = !!st.again; S.oppAgain = !!st.oppAgain;
  if (prevPhase !== 'play' && st.phase === 'play') { zBy.theirs = zBy.mine = 0; setView(S.turn ? 'theirs' : 'mine', 0); S.aim = null; }
  if (S.against.length > S.shown && S.phase !== 'place') {   // they cast: show it, then hand the turn back
    render();
    playAgainst().then(() => { if (S.turn) backToTheirs(); });
    return;
  }
  if (S.kn.shots.length > prevTheirs && S.phase === 'play' && S.turn && S.view === 'mine' && !S.busy) setView('theirs');
  render();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.mode === 'duo') poll(false); });

// ---------- DOM ----------
const grid = $('#grid'), ladder = $('#ladder');
for (let k = 0; k < N * N; k++) {
  const b = document.createElement('button'); b.className = 'cell'; b.dataset.k = k; b.setAttribute('role', 'gridcell');
  grid.appendChild(b);
}
for (let z = 0; z < N; z++) {
  const li = document.createElement('li'); const b = document.createElement('button'); b.dataset.z = z;
  b.innerHTML = '<span></span><span class="pips"></span>'; li.appendChild(b); ladder.appendChild(li);
}
grid.addEventListener('click', (e) => {
  const b = e.target.closest('.cell'); if (!b) return;
  const i = Number(b.dataset.k) + N * N * S.z;
  act(i, matchMedia('(pointer: coarse)').matches);
});
grid.addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse') return;
  const b = e.target.closest('.cell'); if (!b) return;
  S.aim = Number(b.dataset.k) + N * N * S.z; drawAim(); renderGrid();
});
ladder.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setZ(Number(b.dataset.z)); });
$('#views').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !b.disabled && b.dataset.v !== S.view) { setView(b.dataset.v); S.aim = null; render(); } });
function setZ(z) {
  z = Math.max(0, Math.min(N - 1, z));
  if (S.aim != null) { const [x, y] = R.xyz(S.aim); S.aim = R.idx(x, y, z); }
  S.z = z; render();
}

function cellState(i) {
  if (S.view === 'theirs') {
    if (!S.kn || !S.kn.shot[i]) {
      if (S.phase === 'over' && S.oppDeps) { const d = S.oppDeps.find((d) => R.cellsOf(d).includes(i)); if (d) return { cls: 'dep', ore: d.ore }; }
      return { cls: S.voids && S.voids[i] && S.phase === 'play' ? 'void' : '' };
    }
    if (S.kn.shot[i] === 1) return { cls: 'miss' + (S.kn.halo[i] === 1 ? ' halo' : '') };
    const ore = S.kn.ore[i];
    return { cls: sunkOres().includes(ore) ? 'hit sunk' : 'hit', ore };
  }
  const s = shownAgainst().find((x) => x.i === i);
  const d = (S.myDeps || []).find((d) => R.cellsOf(d).includes(i));
  if (s && s.res === 'miss') return { cls: 'miss' + (s.halo ? ' halo' : '') };
  if (s) return { cls: 'hit', ore: s.ore };
  if (d) return { cls: 'dep' + ((S.phase === 'place' || S.phase === 'wait') && !S.ready && S.myDeps[S.sel] === d ? ' sel' : ''), ore: d.ore };
  return { cls: '' };
}
function renderGrid() {
  const cells = grid.children;
  for (let k = 0; k < N * N; k++) {
    const i = k + N * N * S.z, st = cellState(i), b = cells[k];
    let cls = 'cell ' + st.cls + (S.aim === i ? ' aim' : '') + (wakeCell === i ? ' wake' : '');
    if (b.className !== cls) b.className = cls;
    if (st.ore) b.style.setProperty('--c', ORES[st.ore].color); else b.style.removeProperty('--c');
    const [x, y] = R.xyz(i);
    b.setAttribute('aria-label', String.fromCharCode(65 + x) + (y + 1) + ', ' + T('depth', S.z) + (st.cls ? ', ' + st.cls.split(' ')[0] : ''));
  }
  wakeCell = null;
}
function renderLadder() {
  grid.style.setProperty('--lay', LAYER[S.z]);
  [...ladder.querySelectorAll('button')].forEach((b) => {
    const z = Number(b.dataset.z);
    b.setAttribute('aria-pressed', String(z === S.z));
    b.firstChild.textContent = T('depth', z);
    let n = 0;
    if (S.view === 'theirs' && S.kn) S.kn.shots.forEach((s) => { if (s.res === 'hit' && R.xyz(s.i)[2] === z) n++; });
    if (S.view === 'mine') shownAgainst().forEach((s) => { if (s.res === 'hit' && R.xyz(s.i)[2] === z) n++; });
    b.lastChild.innerHTML = '<i></i>'.repeat(Math.min(n, 8));
    b.title = T('horizon', z);
  });
}
function lieText(o) {
  const l = R.ORES[o].lie, b = R.ORES[o].band;
  const lie = T(l === 'h' ? 'lieH' : l === 'v' ? 'lieV' : 'lieAny');
  return b ? lie + ', ' + T('band', b[0], b[1]) : lie;
}
function renderOres() {
  const ul = $('#ores ul'), own = S.view === 'mine';
  $('#ores').classList.toggle('own', own);
  const placing = (S.phase === 'place' || S.phase === 'wait') && !S.ready;
  const hitsMine = myHits();
  ul.innerHTML = '';
  (S.fleet || []).forEach((o, k) => {
    const size = R.ORES[o].size, t = oreT(o);
    let found;
    if (own) found = Object.values(hitsMine).filter((x) => x === o).length;
    else found = S.kn && S.kn.hitsOf[o] ? S.kn.hitsOf[o].length : 0;
    const li = document.createElement('li');
    li.style.setProperty('--c', ORES[o].color);
    if (found) li.classList.add('struck');
    if (found === size) li.classList.add('done');
    if (placing && own && k === S.sel) li.classList.add('sel');
    li.innerHTML = '<span class="gem">' + (ICON[o] ? '<img alt="" src="' + ICON[o] + '">' : '') + '</span><span class="nm"></span><span class="size">' +
      Array.from({ length: size }, (_, j) => '<i class="' + (j < found ? 'on' : '') + '"></i>').join('') + '</span><span class="pl"></span><span class="lie"></span>';
    li.querySelector('.nm').textContent = t.name;
    li.querySelector('.pl').textContent = t.place;
    li.querySelector('.lie').textContent = lieText(o);
    if (placing && own) {
      li.style.cursor = 'pointer'; li.tabIndex = 0; li.setAttribute('role', 'button');
      const pick = () => { S.sel = k; S.z = R.xyz(R.cellsOf(S.myDeps[k])[0])[2]; S.warn = ''; render(); };
      li.addEventListener('click', pick);
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    }
    ul.appendChild(li);
  });
}
function renderCard() {
  const el = $('#card');
  if (!S.card) { el.hidden = true; return; }
  const o = ORES[S.card.ore], t = o[lang];
  el.hidden = false;
  el.style.setProperty('--c', o.color);
  el.innerHTML = (ICON[S.card.ore] ? '<img class="pic" alt="" src="' + ICON[S.card.ore] + '">' : '') + '<p class="formula"></p><h4></h4><p class="where"></p><p class="fact"></p>';
  el.querySelector('.formula').textContent = typeof o.mineral === 'object' ? o.mineral[lang] : o.mineral;
  el.querySelector('h4').textContent = t.name;
  el.querySelector('.where').textContent = t.place + ' · ' + lieText(S.card.ore);
  el.querySelector('.fact').textContent = t[S.card.fact];
  if (S.cardFresh && !REDUCED) { el.classList.remove('fresh'); void el.offsetWidth; el.classList.add('fresh'); }
  S.cardFresh = false;
}
function statusText() {
  if (S.phase === 'over') return T(S.winner === 'me' ? 'stWin' : 'stLose');
  if (S.mode === 'duo' && S.phase === 'wait') return T('waitFriend');
  if (S.phase === 'place' || S.phase === 'wait') return S.ready ? T('stWaitReady') : T('stPlace');
  if (S.phase === 'play') return S.turn ? T('stYou') : T(S.mode === 'solo' ? 'stAI' : 'stThem');
  return '';
}
function renderActions() {
  const a = $('#actions'); a.innerHTML = '';
  const btn = (label, fn, ghost) => { const b = document.createElement('button'); b.className = 'btn' + (ghost ? ' ghost' : ''); b.textContent = label; b.addEventListener('click', fn); a.appendChild(b); return b; };
  if ((S.phase === 'place' || S.phase === 'wait') && !S.ready && S.myDeps) {
    const ax = document.createElement('div'); ax.className = 'axes';
    ax.append(T('axis') + ':');
    const d = S.myDeps[S.sel];
    [['axisX', 0], ['axisY', 1], ['axisZ', 2]].forEach(([k, n]) => {
      const b = document.createElement('button'); b.textContent = T(k);
      b.setAttribute('aria-pressed', String(d.axis === n));
      b.disabled = !R.axesOf(d.ore).includes(n);
      b.addEventListener('click', () => setAxis(n)); ax.appendChild(b);
    });
    a.appendChild(ax);
    btn(T('shuffle'), shuffle, true);
    const r = btn(T('ready'), () => {
      if (S.mode === 'solo') soloReady();
      else { S.ready = true; post('place', { deps: S.myDeps, ready: true }).then(() => poll(true)); render(); }
    });
    if (S.mode === 'duo' && !S.oppJoined) r.disabled = false;
    if (S.warn) { const p = document.createElement('p'); p.className = 'warn'; p.textContent = S.warn; a.appendChild(p); }
  } else if (S.phase === 'play' && canDrill() && matchMedia('(pointer: coarse)').matches) {
    const b = btn(T('drill'), () => { if (S.aim != null) drill(S.aim); });
    b.disabled = S.aim == null || !!S.kn.shot[S.aim];
  } else if (S.phase === 'over') {
    if (S.mode === 'solo') btn(T('again'), startSolo);
    else {
      const b = btn(S.again ? T('againWait') : T('again'), () => { S.again = true; post('again').then(() => poll(true)); render(); });
      b.disabled = S.again;
    }
    btn(T('menu'), () => { leaveGame(); }, true);
  }
}
function render() {
  S.voids = S.kn ? R.knownEmpty(S.kn) : null;
  if (S.mode === 'menu') return;
  $('#status').textContent = statusText();
  const sub = $('#sub');
  sub.className = '';
  if (!S.net) { sub.textContent = T('netErr'); sub.className = 'away'; }
  else if (S.mode === 'duo' && S.oppJoined && !S.oppHere && S.phase !== 'over') { sub.textContent = T('oppAway'); sub.className = 'away'; }
  else if ((S.phase === 'place' || S.phase === 'wait') && !S.ready) sub.textContent = T('stPlaceHelp');
  else { sub.textContent = S.flash || ''; if (S.flash) sub.className = 'flash'; }
  // the invite link while waiting for the second player
  const lb = $('#linkbox');
  lb.hidden = !(S.mode === 'duo' && !S.oppJoined);
  if (!lb.hidden) $('#link').value = location.origin + '/lab/hamsi/#r=' + S.room;
  // tabs: during placement only my ground exists
  const tabs = $('#views').children;
  const playing = S.phase === 'play' || S.phase === 'over';
  if (!playing) S.view = 'mine';
  [...tabs].forEach((b) => { b.setAttribute('aria-selected', String(b.dataset.v === S.view)); b.disabled = !playing && b.dataset.v === 'theirs'; b.textContent = T(b.dataset.t); });
  $('#legend').hidden = !playing;
  const myN = S.kn ? S.kn.shots.length : 0, thN = S.shown;
  $('#count').innerHTML = playing ? '<span></span><span></span>' : '';
  if (playing) { $('#count').children[0].textContent = T('you') + ' · ' + T('drills', myN); $('#count').children[1].textContent = (S.mode === 'solo' ? T('comp') : T('them')) + ' · ' + T('drills', thN); }
  grid.classList.toggle('their', S.view === 'theirs');
  renderLadder(); renderGrid(); renderOres(); renderCard(); renderActions();
  draw3D();
}

// keyboard: arrows aim, PgUp/PgDn and 1–6 change the horizon, Enter drills
addEventListener('keydown', (e) => {
  if (S.mode === 'menu' || e.target.closest('input')) return;
  const k = e.key;
  if (/^[1-6]$/.test(k)) { setZ(Number(k) - 1); return; }
  if (k === 'PageUp' || k === '[') { e.preventDefault(); setZ(S.z - 1); return; }
  if (k === 'PageDown' || k === ']') { e.preventDefault(); setZ(S.z + 1); return; }
  const mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
  if (mv && !e.target.closest('.ores li, .langs, .views')) {
    e.preventDefault();
    const [x, y] = S.aim != null ? R.xyz(S.aim) : [2, 2];
    S.aim = R.idx(Math.max(0, Math.min(N - 1, x + mv[0])), Math.max(0, Math.min(N - 1, y + mv[1])), S.z);
    drawAim(); renderGrid(); return;
  }
  if (k === 'Enter' && S.aim != null && !e.target.closest('button')) { e.preventDefault(); act(S.aim, false); }
});

// ---------- menu ----------
function note(text) { const n = $('#introNote'); n.textContent = text; n.hidden = !text; }
function showMenu() {
  clearTimeout(S.aiTimer); clearTimeout(pollTimer);
  document.body.classList.add('menu');
  $('#intro').hidden = false; $('#panel').hidden = true;
  controls.autoRotate = !REDUCED;
  S.aim = null; aimBox.visible = false;
  clearMarks();
  S.z = 1; S.view = 'mine'; S.myDeps = null; S.against = []; S.kn = null;
  draw3D();
  const code = (location.hash.match(/r=([a-z0-9]{5})/) || [])[1];
  $('#chooseJoin').hidden = !code || S.mode !== 'menu';
  $('#chooseNew').hidden = false;
  requestAnimationFrame(resize);
}
function enterGame() {
  document.body.classList.remove('menu');
  $('#intro').hidden = true; $('#panel').hidden = false;
  controls.autoRotate = false;
  note('');
  render();
  requestAnimationFrame(resize);
}
function leaveGame() {
  S.mode = 'menu';
  const u = new URL(location.href); u.hash = ''; history.replaceState(null, '', u.pathname + u.search);
  showMenu();
}
$('#soloBtn').addEventListener('click', startSolo);
$('#duoBtn').addEventListener('click', newDuo);
$('#level').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  S.level = b.dataset.lv;
  [...$('#level').children].forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
});
$('#joinBtn').addEventListener('click', () => { const code = (location.hash.match(/r=([a-z0-9]{5})/) || [])[1]; if (code) joinDuo(code); });
$('#copyBtn').addEventListener('click', async () => {
  const v = $('#link').value;
  try { await navigator.clipboard.writeText(v); } catch (e) { $('#link').select(); document.execCommand('copy'); }
  $('#copyBtn').textContent = T('copied'); setTimeout(() => { $('#copyBtn').textContent = T('copy'); }, 1600);
});
if (navigator.share) {
  $('#shareBtn').hidden = false;
  $('#shareBtn').addEventListener('click', () => navigator.share({ title: T('title'), url: $('#link').value }).catch(() => {}));
}

// ---------- boot ----------
if (/[?&]debug\b/.test(location.search)) window.__hamsi = { S, R, scene, marks, boats, camera, controls };
applyLang();
showMenu();
assetsReady.then(() => { useAssets(); try { makeIcons(); } catch (e) {} if (S.mode === 'menu') draw3D(); else render(); });
{
  const code = (location.hash.match(/r=([a-z0-9]{5})/) || [])[1];
  let tok = null; try { tok = code && localStorage.getItem('prospect:' + code); } catch (e) {}
  if (code && tok) { S.room = code; S.token = tok; enterDuo(); }
}
addEventListener('hashchange', () => {
  const code = (location.hash.match(/r=([a-z0-9]{5})/) || [])[1];
  if (code && S.mode === 'menu') showMenu();
});
