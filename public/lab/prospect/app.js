// /lab/prospect/ ("Разведка недр"): battleship in a 6×6×6 block of rock. The rules are in rules.js
// (shared with the server), texts in i18n.js. Solo games run here against the computer; two-player games
// run on the server (lib/lab-prospect.js) and this page polls it, so the other's ground never reaches it.
//
// The scene: x → three's x, y → three's z, depth z → down. Only the horizon being looked at is drawn as
// rock; the rest of the block is an outline with what the drills found floating in it. A headlamp — the
// one light that matters — follows the aimed cell.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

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
// a theme may override any interface text (window.PROSPECT_THEMES[theme][lang])
const THEMES = window.PROSPECT_THEMES || {};
const T = (k, ...a) => {
  const th = THEMES[S.theme] && THEMES[S.theme][lang];
  const v = th && k in th ? th[k] : I18N[lang][k];
  return typeof v === 'function' ? v(...a) : v;
};
const oreT = (o) => ORES[o][lang];

function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = T(el.dataset.t); });
  document.querySelectorAll('#langs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.l === lang)));
  document.body.dataset.theme = S.theme;
  if (typeof renderTheme === 'function') renderTheme();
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
  mode: 'menu', theme: (() => { try { return R.themeOf(localStorage.getItem('prospect-theme')); } catch (e) { return 'georgia'; } })(), phase: null, level: 'easy', fleet: null, myDeps: null, sel: 0,
  kn: null,          // what I know of their ground (R.makeKnowledge)
  against: [],       // their drills into my ground, in order
  turn: false, winner: null, oppDeps: null,
  view: 'mine', z: 0, aim: null, card: null, flash: '', warn: '',
  // solo
  theirBoard: null, myBoard: null, aiKn: null, aiTimer: 0, rng: Math.random,
  // duo
  room: null, token: null, v: 0, oppJoined: false, oppReady: false, oppHere: true, ready: false,
  again: false, oppAgain: false, net: true,
};

// each view keeps its own horizon: the computer drilling deep in my ground must not move where I drill in theirs
const zBy = { theirs: 0, mine: 0 };
function setView(v, z) {
  zBy[S.view] = S.z;
  S.view = v;
  S.z = z != null ? z : zBy[v];
}
const sunkOres = () => S.kn ? S.kn.sunk.map((d) => d.ore) : [];
function myHits() {   // cells of my ground they struck → ore
  const m = {}; S.against.forEach((s) => { if (s.res === 'hit') m[s.i] = s.ore; }); return m;
}

// ---------- the scene ----------
const stage = $('#stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
stage.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x121b25);
scene.fog = new THREE.Fog(0x121b25, 18, 34);
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
camera.position.set(10.5, 7.5, 12);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.enablePan = false;
controls.minDistance = 9; controls.maxDistance = 26;
controls.maxPolarAngle = Math.PI * 0.62;
controls.autoRotate = !REDUCED; controls.autoRotateSpeed = 0.5;

scene.add(new THREE.HemisphereLight(0x5d7391, 0x0a0f15, 0.9));
const moon = new THREE.DirectionalLight(0x8fa6c4, 0.35); moon.position.set(-6, 10, -4); scene.add(moon);
const lamp = new THREE.SpotLight(0xffc27a, 140, 34, 0.42, 0.75, 1.6);
scene.add(lamp, lamp.target);
const lampTarget = new THREE.Vector3(0, 2.5, 0);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.75, 0.55, 0.78);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const center = (i) => { const [x, y, z] = R.xyz(i); return new THREE.Vector3(x - 2.5, 2.5 - z, y - 2.5); };
const slabY = (z) => 2.5 - z;

// the block outline and the surface grid
const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(6, 6, 6)),
  new THREE.LineBasicMaterial({ color: 0x4b5f74, transparent: true, opacity: 0.55 }));
scene.add(frame);
const surface = new THREE.GridHelper(6, 6, 0x3a4c5e, 0x2a3a4a); surface.position.y = 3.001; scene.add(surface);
// horizon ticks on the four vertical edges
{
  const pts = [];
  for (let z = 1; z < N; z++) for (const [x, y] of [[-3, -3], [3, -3], [3, 3], [-3, 3]]) {
    pts.push(x, 3 - z, y, x + (x < 0 ? -0.25 : 0.25), 3 - z, y);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x4b5f74 })));
}

// the slab: 36 rock blocks of the current horizon
const rockGeo = new THREE.BoxGeometry(0.92, 0.92, 0.92);
const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0.05 });
const slab = new THREE.InstancedMesh(rockGeo, rockMat, N * N);
const rockColors = [];
{ const rnd = R.mulberry32(11); for (let k = 0; k < N * N; k++) { const c = new THREE.Color().setHSL(0.58 + rnd() * 0.04, 0.12 + rnd() * 0.06, 0.2 + rnd() * 0.07); rockColors.push(c); slab.setColorAt(k, c); } }
// rock that surely holds no ore: shrunk and dimmed, so the eye skips it
const voidColor = new THREE.Color(0x0e151c);
scene.add(slab);
const slabEdge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(6.04, 1, 6.04)),
  new THREE.LineBasicMaterial({ color: 0xffb03a, transparent: true, opacity: 0.7 }));
scene.add(slabEdge);
const pickPlane = new THREE.Mesh(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ visible: false }));
scene.add(pickPlane);
const aimBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xffb03a }));
aimBox.visible = false; scene.add(aimBox);

// markers, rebuilt on each render
const marks = new THREE.Group(); scene.add(marks);
const geo = {
  ring: new THREE.TorusGeometry(0.2, 0.025, 6, 24).rotateX(Math.PI / 2),
  ember: new THREE.SphereGeometry(0.09, 12, 8),
  gem: new THREE.OctahedronGeometry(0.3),
  shard: new THREE.OctahedronGeometry(0.16),
};
const mat = {
  ring: new THREE.MeshBasicMaterial({ color: 0x5a6c7e }),
  ember: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb03a).multiplyScalar(2.2) }),
  bore: new THREE.LineBasicMaterial({ color: 0xffb03a, transparent: true, opacity: 0.16 }),
};
const oreMats = {};
function oreMat(o, kind) {
  const key = o + kind;
  if (!oreMats[key]) {
    const c = new THREE.Color(ORES[o].color);
    oreMats[key] = kind === 'gem'
      ? new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.6, roughness: 0.3, metalness: 0.4, flatShading: true })
      : kind === 'body'
        ? new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.18, transparent: true, opacity: 0.42, roughness: 0.6, depthWrite: false })
        : new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.8 });
  }
  return oreMats[key];
}
function depBody(d, kindBody) {
  const cs = R.cellsOf(d), a = center(cs[0]), b = center(cs[cs.length - 1]);
  const size = [1, 1, 1]; size[[0, 2, 1][d.axis]] = cs.length;
  const g = new THREE.BoxGeometry(size[0] * 0.96, size[1] * 0.96, size[2] * 0.96);
  const m = new THREE.Mesh(g, oreMat(d.ore, kindBody));
  m.position.copy(a).add(b).multiplyScalar(0.5);
  const e = new THREE.LineSegments(new THREE.EdgesGeometry(g), oreMat(d.ore, 'edge'));
  e.position.copy(m.position);
  return [m, e];
}
const pulsing = [];
function clearMarks() {
  marks.children.slice().forEach((o) => { marks.remove(o); if (o.geometry && !Object.values(geo).includes(o.geometry)) o.geometry.dispose(); });
  pulsing.length = 0;
}

function draw3D() {
  clearMarks();
  const z = S.z, theirs = S.view === 'theirs';
  const busy = new Set();   // cells of this horizon with something to show instead of rock
  const bores = [];
  const addShot = (s, mine) => {
    const p = center(s.i);
    const [, , sz] = R.xyz(s.i);
    const dim = sz !== z;
    if (sz === z) busy.add(s.i);
    if (s.res === 'miss') {
      const r = new THREE.Mesh(geo.ring, mat.ring); r.position.copy(p); r.position.y -= 0.0; marks.add(r);
      if (s.halo) { const e = new THREE.Mesh(geo.ember, mat.ember); e.position.copy(p); marks.add(e); pulsing.push(e); }
    } else {
      const g = new THREE.Mesh(dim ? geo.shard : geo.gem, oreMat(s.ore, 'gem')); g.position.copy(p);
      g.rotation.y = (s.i * 0.7) % Math.PI; marks.add(g);
    }
    bores.push(p.x, 3, p.z, p.x, p.y + 0.5, p.z);
  };
  if (theirs) {
    (S.kn ? S.kn.shots : []).forEach((s) => addShot(s));
    (S.kn ? S.kn.sunk : []).forEach((d) => marks.add(...depBody(d, 'body')));
    if (S.phase === 'over' && S.oppDeps) {
      S.oppDeps.filter((d) => !sunkOres().includes(d.ore)).forEach((d) => {
        const [m, e] = depBody(d, 'body'); m.material = m.material.clone(); m.material.opacity = 0.16; marks.add(m, e);
      });
    }
  } else {
    (S.myDeps || []).forEach((d, k) => {
      const parts = depBody(d, 'body'); marks.add(...parts);
      if (S.phase !== 'play' && S.phase !== 'over' && k === S.sel) { parts[1].material = new THREE.LineBasicMaterial({ color: 0xffffff }); }
      R.cellsOf(d).forEach((i) => { if (R.xyz(i)[2] === z) busy.add(i); });
    });
    S.against.forEach((s) => addShot(s, true));
  }
  if (bores.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(bores, 3));
    marks.add(new THREE.LineSegments(g, mat.bore));
  }
  // the slab
  const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const voids = theirs && S.phase !== 'over' ? S.voids : null;
  for (let k = 0; k < N * N; k++) {
    const i = k + N * N * z, p = center(i), v = voids && voids[i];
    if (busy.has(i)) slab.setMatrixAt(k, zero);
    else if (v) { m4.makeScale(0.96, 0.06, 0.96).setPosition(p.x, p.y + 0.43, p.z); slab.setMatrixAt(k, m4); }
    else { m4.makeTranslation(p.x, p.y, p.z); slab.setMatrixAt(k, m4); }
    slab.setColorAt(k, v ? voidColor : rockColors[k]);
  }
  slab.instanceMatrix.needsUpdate = true;
  slab.instanceColor.needsUpdate = true;
  slabEdge.position.y = slabY(z);
  pickPlane.position.y = slabY(z) + 0.5;
  pickPlane.updateMatrixWorld();
  drawAim();
}
function drawAim() {
  markDirty();
  if (S.aim == null || S.mode === 'menu') { aimBox.visible = false; return; }
  aimBox.visible = true; aimBox.position.copy(center(S.aim));
}

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false); composer.setSize(w, h); markDirty();
  bloom.resolution.set(w / 2, h / 2);
  camera.aspect = w / h;
  camera.fov = w / h < 0.6 ? 64 : w / h < 0.9 ? 50 : 38;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);

// Frames are drawn only while something moves: the camera, the lamp, the menu's turn, the embers' pulse
// (those at ~20 fps). A still board costs nothing.
let t0 = performance.now(), dirty = 2, lastPulse = 0;
const markDirty = () => { dirty = 2; };
controls.addEventListener('change', markDirty);
const tgtGoal = new THREE.Vector3();
function tick(now) {
  requestAnimationFrame(tick);
  const t = (now - t0) / 1000;
  tgtGoal.set(0, S.mode === 'menu' ? 0 : slabY(S.z) - 0.5, 0);
  if (controls.target.distanceToSquared(tgtGoal) > 1e-5) { controls.target.lerp(tgtGoal, 0.08); dirty = 2; }
  controls.update();
  const menu = S.mode === 'menu';
  const goal = S.aim != null && !menu ? center(S.aim) : menu && !REDUCED
    ? new THREE.Vector3(Math.sin(t * 0.4) * 2.2, slabY(S.z), Math.cos(t * 0.3) * 2.2) : new THREE.Vector3(0, slabY(S.z), 0);
  if (lampTarget.distanceToSquared(goal) > 1e-4) { lampTarget.lerp(goal, 0.12); dirty = 2; }
  if (!REDUCED && pulsing.length && now - lastPulse > 50) {
    lastPulse = now; dirty = Math.max(dirty, 1);
    pulsing.forEach((e, k) => { e.scale.setScalar(0.8 + 0.35 * Math.sin(t * 3 + k)); });
  }
  if (dirty <= 0 && !(menu && controls.autoRotate)) return;
  dirty--;
  lamp.position.copy(camera.position).add(new THREE.Vector3(0, 1.2, 0));
  lamp.target.position.copy(lampTarget);
  composer.render();
}
requestAnimationFrame(tick);

// ---------- picking in 3D ----------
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
const canDrill = () => S.phase === 'play' && S.turn && S.view === 'theirs';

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
    view: 'mine', z: 0, aim: null, card: null, flash: '', warn: '', ready: false, turn: false,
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
  const r = R.fire(S.theirBoard, i); if (!r) return;
  learnMine(r);
  if (r.done) { S.phase = 'over'; S.winner = 'me'; S.oppDeps = S.theirBoard.deps; render(); return; }
  if (r.res === 'miss') { S.turn = false; render(); aiTurn(); } else render();
}
function aiTurn() {
  S.aiTimer = setTimeout(() => {
    if (S.mode !== 'solo' || S.phase !== 'play') return;
    const i = R.choose(S.aiKn, S.rng, S.level);
    const r = R.fire(S.myBoard, i);
    R.learn(S.aiKn, r);
    S.against.push(r);
    setView('mine', R.xyz(i)[2]); S.aim = i;
    S.flash = themSays(r);
    if (r.done) { S.phase = 'over'; S.winner = 'them'; S.oppDeps = S.theirBoard.deps; render(); wake(i); return; }
    render(); wake(i);
    if (r.res === 'hit') aiTurn();
    else setTimeout(() => { if (S.phase === 'play') { S.turn = true; setView('theirs'); S.aim = null; render(); } }, 900);
  }, 700 + Math.random() * 400);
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
function drill(i) {
  if (!canDrill() || S.kn.shot[i]) return;
  if (S.mode === 'solo') soloDrill(i);
  else {
    S.turn = false;   // until the server answers
    post('fire', { i }).then((res) => {
      if (res && res.shot) { learnMine(res.shot); S.v = -1; }
      poll(true);
    });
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
  const r = await post('new', { theme: S.theme });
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
  Object.assign(S, { mode: 'duo', phase: 'wait', v: 0, view: 'mine', z: 0, aim: null, card: null, flash: '', warn: '', against: [], sel: 0 });
  S.kn = null; zBy.theirs = zBy.mine = 0;
  enterGame();
  poll(true);
}
let pollTimer = 0;
async function poll(now) {
  clearTimeout(pollTimer);
  if (S.mode !== 'duo') return;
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
  const herePrev = S.oppHere;
  S.oppHere = st.oppHere;
  if (st.same) { if (herePrev !== S.oppHere) render(); return; }
  const prevPhase = S.phase, prevAgainst = S.against.length, prevTheirs = S.kn ? S.kn.shots.length : 0;
  const roundChanged = !S.fleet || S.fleet.join() !== st.fleet.join() || (prevPhase === 'over' && st.phase === 'place');
  S.v = st.v; S.phase = st.phase; S.fleet = st.fleet;
  if (st.theme === 'sea') { location.replace('/lab/hamsi/#r=' + S.room); return; }   // a fishing room: played there
  if (st.theme && st.theme !== S.theme) { S.theme = st.theme; applyLang(); }
  S.oppJoined = st.oppJoined; S.oppReady = st.oppReady; S.ready = st.ready;
  if (roundChanged || st.phase !== 'place' && st.phase !== 'wait' || S.ready) S.myDeps = st.deps;
  if (!S.myDeps) S.myDeps = st.deps;
  if (roundChanged) { S.card = null; S.sel = 0; S.flash = ''; zBy.theirs = zBy.mine = 0; S.view = 'mine'; S.z = 0; S.aim = null; }
  S.kn = R.makeKnowledge(S.fleet);
  st.theirs.forEach((s) => R.learn(S.kn, s));
  S.against = st.mine;
  S.turn = !!st.turn;
  S.winner = st.winner || null; S.oppDeps = st.oppDeps || null;
  S.again = !!st.again; S.oppAgain = !!st.oppAgain;
  if (prevPhase !== 'play' && st.phase === 'play') { zBy.theirs = zBy.mine = 0; setView(S.turn ? 'theirs' : 'mine', 0); S.aim = null; }
  if (S.against.length > prevAgainst && S.phase !== 'place') {   // they drilled
    const last = S.against[S.against.length - 1];
    setView('mine', R.xyz(last.i)[2]); S.aim = last.i; S.flash = themSays(last); wake(last.i);
    if (S.turn) setTimeout(() => { if (S.turn && S.phase === 'play' && S.view === 'mine') { setView('theirs'); S.aim = null; render(); } }, 1100);
  } else if (S.kn.shots.length > prevTheirs && S.phase === 'play' && S.turn && S.view === 'mine') {
    setView('theirs');
  }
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
  const s = S.against.find((x) => x.i === i);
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
  [...ladder.querySelectorAll('button')].forEach((b) => {
    const z = Number(b.dataset.z);
    b.setAttribute('aria-pressed', String(z === S.z));
    b.firstChild.textContent = T('depth', z);
    let n = 0;
    if (S.view === 'theirs' && S.kn) S.kn.shots.forEach((s) => { if (s.res === 'hit' && R.xyz(s.i)[2] === z) n++; });
    if (S.view === 'mine') S.against.forEach((s) => { if (s.res === 'hit' && R.xyz(s.i)[2] === z) n++; });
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
    li.innerHTML = '<span class="gem"></span><span class="nm"></span><span class="size">' +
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
  el.innerHTML = '<p class="formula"></p><h4></h4><p class="where"></p><p class="fact"></p>';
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
  if (!lb.hidden) $('#link').value = location.origin + '/lab/prospect/#r=' + S.room;
  // tabs: during placement only my ground exists
  const tabs = $('#views').children;
  const playing = S.phase === 'play' || S.phase === 'over';
  if (!playing) S.view = 'mine';
  [...tabs].forEach((b) => { b.setAttribute('aria-selected', String(b.dataset.v === S.view)); b.disabled = !playing && b.dataset.v === 'theirs'; b.textContent = T(b.dataset.t); });
  $('#legend').hidden = !playing;
  const myN = S.kn ? S.kn.shots.length : 0, thN = S.against.length;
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
  // a lit, untouched slab turning in the dark
  S.z = 0; S.view = 'mine'; S.myDeps = null; S.against = []; S.kn = null;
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
$('#theme').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  S.theme = b.dataset.th;
  try { localStorage.setItem('prospect-theme', S.theme); } catch (e) {}
  applyLang();
});
function renderTheme() { [...$('#theme').children].forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.th === S.theme))); }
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
if (/[?&]debug\b/.test(location.search)) window.__prospect = { S, R, scene, marks };
applyLang();
showMenu();
{
  const code = (location.hash.match(/r=([a-z0-9]{5})/) || [])[1];
  let tok = null; try { tok = code && localStorage.getItem('prospect:' + code); } catch (e) {}
  if (code && tok) { S.room = code; S.token = tok; enterDuo(); }
}
addEventListener('hashchange', () => {
  const code = (location.hash.match(/r=([a-z0-9]{5})/) || [])[1];
  if (code && S.mode === 'menu') showMenu();
});
