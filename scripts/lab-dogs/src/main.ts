// Bark & Order. Glue between the rules (rules.ts), the scene (stage.ts, city.ts), the fog of war
// (fog.ts), the interface (hud.ts, minimap.ts) and the sounds (audio.ts).
// Missions: ?m=rustaveli is the big OSM map with fog and autosave; otherwise the Sololaki yard.
import { loadKit, MISSIONS, type Kit, type Mission } from './assets';
import type { Cell } from './data';
import { Hud, type ActionView, type ActionId } from './hud';
import { DIRS, World, cellKey, manhattan, sameCell, type DogId, type GameEvent, type State } from './rules';
import { Sound } from './audio';
import { Stage, TIMES, type TimeOfDay } from './stage';
import { Fog, type FogSave } from './fog';
import { Minimap } from './minimap';
import { FOOD, NEWS, pick } from './flavor';
import { PICKUP, cornerId } from './rules';
import { Corners, markedBoards, reportStart } from './corners';
import { pinned } from './pinned';
import { t, agent, localizeKit, localizeDom, LANG } from './i18n';

const BASE = new URL('./', import.meta.url).href;
const WALK_DUR = 0.26;
const RUN_DUR = 0.13;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

interface Pending { kind: 'walk' | 'run'; target: Cell; path: Cell[] }
interface Save { v: 1; level: string; state: State; fog: FogSave | null }

class Game {
  private world: World;
  private state: State;
  private stage: Stage;
  private hud: Hud;
  private sound: Sound;
  private fog: Fog | null = null;
  private minimap: Minimap | null = null;
  private selected: DogId | null = 'bublik';
  private mode: 'walk' | 'run' = 'walk';
  private pending: Pending | null = null;
  private hover: Cell | null = null;
  private busy = false;
  /** Bumped on restart so an animation still playing stops applying its events. */
  private epoch = 0;
  /** Where actors are drawn while events are being replayed (the state is already final). */
  private shownGuards: Record<string, { cell: Cell; facing: [number, number] }> = {};
  /** Passers-by as shown (they move in the patrol phase, like the officers). */
  private shownWalkers: Record<string, { cell: Cell; facing: [number, number] }> = {};
  private walkerIds = new Set<string>();
  private shownDogs: Partial<Record<DogId, Cell>> = {};
  private readonly city: boolean;
  private readonly guardDur: number;
  private readonly levelId: string;
  private readonly saveKey: string;
  private toastTimer = 0;
  private corners: Corners | null = null;
  /** City: the plane trees by cell (each is a message board), and the boards that have marks. */
  private trees = new Map<string, Cell>();
  private marked: Record<string, number> = {};
  private minimapQueued = false;

  constructor(private kit: Kit) {
    this.city = kit.mission.kind === 'city';
    this.guardDur = this.city ? 0.2 : 0.34;
    this.levelId = kit.level.id ?? kit.mission.id;
    this.saveKey = 'dogs.save.' + this.levelId;
    this.world = new World(kit.level, kit.rules);
    this.state = this.newGame();
    // Sight goes 10 cells (~25 m) into a seen building, so it shows as a building, not a strip of facade.
    if (kit.rules.fog) this.fog = new Fog(kit.level, kit.rules.fog, { wallDepth: 10 });
    this.stage = new Stage($('stage'), kit, this.fog);
    this.placeGuards();
    this.sound = new Sound(BASE, kit.audio);
    this.hud = new Hud(kit, {
      selectDog: (id) => this.select(id),
      action: (id) => this.onAction(id),
      endTurn: () => void this.endTurn(),
      restart: () => {
        // A city game runs for many rounds and is saved: ask before throwing it away.
        if (this.city && this.state.phase === 'dogs' && this.state.round > 1 && !window.confirm(t('confirmRestart'))) return;
        this.restart();
      },
      cycleTime: () => this.nextTime(),
      toggleSound: () => { this.sound.unlock(); this.sound.setMuted(!this.sound.muted); this.hud.setSound(this.sound.muted); },
    });
    this.hud.setSound(this.sound.muted);
    let time: TimeOfDay = 'day';
    try { const t = localStorage.getItem('dogs.time') as TimeOfDay; if (TIMES.includes(t)) time = t; } catch { /* ignore */ }
    this.setTime(time, false);
    if (this.city) {
      for (const it of kit.level.instances) if (it.model === 'plane_tree') {
        const c: Cell = [Math.floor(it.position[0]), Math.floor(it.position[2])];
        this.trees.set(c[0] + ',' + c[1], c);
      }
      this.setupCityHud();
    } else {
      // the yard's trees are boards too: each fills a rect, every cell of it stands for the tree (its first cell)
      for (const it of kit.level.instances) if (it.model === 'tree' && it.rect) {
        const [x0, z0, w, h] = it.rect, c: Cell = [x0, z0];
        for (let z = z0; z < z0 + h; z++) for (let x = x0; x < x0 + w; x++) this.trees.set(x + ',' + z, c);
      }
    }
    this.syncShown();
    this.bindInput();
  }

  async start() {
    await this.stage.loadMarkers();
    const restored = this.restore();
    reportStart(this.kit.mission.id, LANG, restored);
    this.updateFog();
    if (this.stage.city) await this.stage.city.preload(this.packCells(), 1);
    this.hud.ready();
    this.refresh();
    if (this.trees.size) void markedBoards().then((m) => { this.marked = m; this.drawPickups(); this.refresh(); });
    if (restored) this.toast(t('resumed', { n: this.state.round }));
    else if (!this.hud.helpSeen()) this.hud.showHelp(true);
    await sleep(400);
    this.stage.frameCells(this.packCells(), this.stage.playZoom(), 1.4);
  }

  private time: TimeOfDay = 'day';

  private setTime(t: TimeOfDay, animate = true) {
    this.time = t;
    this.stage.setTimeOfDay(t, animate ? 0.9 : 0);
    this.hud.setTime(t);
    try { localStorage.setItem('dogs.time', t); } catch { /* ignore */ }
  }

  private nextTime() { this.setTime(TIMES[(TIMES.indexOf(this.time) + 1) % TIMES.length]); }

  /** Test hook: screen point of a cell, and a snapshot of the state. */
  debug() {
    return {
      cell: (x: number, z: number) => this.stage.cellScreen([x, z]), state: () => this.state, busy: () => this.busy,
      fog: (x: number, z: number) => (this.fog ? this.fog.read(x, z) : 2),
    };
  }

  /** A fresh game. In the city the officers are scattered along their patrols each time; the yard
   *  is a set puzzle and always starts the same. */
  private newGame() { return this.world.initialState(this.city ? Math.random : undefined); }

  /** Put the officer models where the state has them (after a new game or a reset). */
  private placeGuards() {
    for (const g of this.state.guards) this.stage.place(g.id, g.cell, g.facing);
    // passers-by: a model for each one this game has; any left over from the last game go away
    const now = new Set((this.state.walkers ?? []).map((w) => w.id));
    for (const id of this.walkerIds) if (!now.has(id)) this.stage.setGone(id, true);
    (this.state.walkers ?? []).forEach((w, i) => {
      this.stage.addWalker(w.id, w.cell, i);
      this.stage.setGone(w.id, false);
      this.stage.place(w.id, w.cell);
      this.walkerIds.add(w.id);
    });
  }

  private packCells() { return this.world.activeDogs(this.state).map((d) => d.cell); }

  private syncShown() {
    this.shownGuards = {};
    for (const g of this.state.guards) this.shownGuards[g.id] = { cell: [...g.cell] as Cell, facing: [...g.facing] as [number, number] };
    this.shownDogs = {};
    for (const d of this.world.activeDogs(this.state)) this.shownDogs[d.id] = [...d.cell] as Cell;
    this.shownWalkers = {};
    for (const w of this.state.walkers ?? []) this.shownWalkers[w.id] = { cell: [...w.cell] as Cell, facing: [0, 1] };
  }

  // ---------- fog of war ----------

  private seen(c: Cell) { return !this.fog || this.fog.visible(c); }

  private boost() { return this.state.forecast ? (this.kit.rules.actions.sniff.boost ?? this.kit.rules.fog?.boost ?? 0) : 0; }

  /** Recompute what the pack sees from where the dogs are drawn; hide whoever is out of sight. */
  private fogDogs() { return (Object.entries(this.shownDogs) as [DogId, Cell][]).map(([id, cell]) => ({ id, cell })); }

  private updateFog() {
    // crowns are cleared around where the dogs are now, before the scenery is refreshed below
    if (this.stage.city) this.stage.city.clearCells = Object.values(this.shownDogs) as Cell[];
    if (this.fog) {
      this.fog.update(this.fogDogs(), this.boost());
      this.stage.syncFog();
      this.minimap?.paintBase();
    }
    this.syncFogActors();
  }

  private syncFogActors() {
    for (const [id, g] of Object.entries(this.shownGuards)) this.stage.setFogHidden(id, !this.seen(g.cell));
    for (const p of this.state.props) this.stage.setFogHidden(p.id, !this.seen(p.cell));
    const pack = Object.values(this.shownDogs) as Cell[];
    for (const [id, w] of Object.entries(this.shownWalkers)) {
      this.stage.setFogHidden(id, !this.seen(w.cell));
      // a passer-by looks down at a dog standing right by them (that dog is covered)
      this.stage.setRest(id, pack.some((c) => Math.max(Math.abs(c[0] - w.cell[0]), Math.abs(c[1] - w.cell[1])) <= 1) ? 'LookDown' : 'Idle');
    }
    this.drawBadges();
    if (this.stage.city) this.stage.city.clearCells = Object.values(this.shownDogs) as Cell[];
    this.drawPickups();
    this.drawMinimap();
  }

  /** Cells the selected dog can walk to this turn (for the markers over passers-by). */
  private badgeReach: Cell[] = [];

  /** City markers: over a passer-by a dog stands by (friend) or can reach this turn (available);
   *  over a dog the patrols won't notice (unseen: standing by a passer-by). */
  private drawBadges() {
    if (!this.city) return;
    const near = (a: Cell, b: Cell) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) <= 1;
    const pack = Object.values(this.shownDogs) as Cell[];
    const walkers = Object.entries(this.shownWalkers);
    for (const [id, w] of walkers) {
      const covering = pack.some((c) => near(c, w.cell));
      const open = !covering && this.badgeReach.some((c) => near(c, w.cell));
      this.stage.setBadge(id, covering ? 'friend' : open ? 'available' : null);
    }
    for (const d of this.state.dogs) {
      const c = this.shownDogs[d.id];
      const unseen = !!c && ((d.cover !== undefined && d.cover >= this.state.round) || walkers.some(([, w]) => near(c, w.cell)));
      this.stage.setBadge(d.id, unseen ? 'unseen' : null);
    }
  }

  /** Redraw the minimap at the next frame (callers fire often; one draw per frame is enough). */
  private drawMinimap() {
    if (!this.minimap || this.minimapQueued) return;
    this.minimapQueued = true;
    requestAnimationFrame(() => { this.minimapQueued = false; this.paintMinimap(); });
  }

  private paintMinimap() {
    if (!this.minimap) return;
    const actors = [];
    for (const g of Object.values(this.shownGuards)) if (this.seen(g.cell)) actors.push({ cell: g.cell, color: '#f25537', size: 6 });
    for (const [id, c] of Object.entries(this.shownDogs) as [DogId, Cell][]) actors.push({ cell: c, color: this.kit.rules.dogs[id].color, size: 8 });
    const exits = this.kit.level.exits.map((e) => ({ cells: e.cells, open: !!this.world.openExitAt(this.state, e.cells[0]) }));
    this.minimap.flipped = this.stage.mapFlipped;
    this.minimap.draw(actors, exits, this.stage.corners);
  }

  // ---------- city interface ----------

  private setupCityHud() {
    const box = $('city');
    box.hidden = false;
    // debugging (localhost or ?debug=1): a button that lifts the fog off the whole map and puts it back
    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) || new URLSearchParams(location.search).has('debug')) {
      const b = $('debug-fog');
      b.hidden = false;
      b.addEventListener('click', () => {
        if (!this.fog) return;
        this.fog.revealAll(!this.fog.revealed);
        b.textContent = this.fog.revealed ? 'Вернуть туман' : 'Открыть весь экран';
        b.setAttribute('aria-pressed', String(this.fog.revealed));
        this.updateFog();
        this.refresh();
      });
    }
    this.minimap = new Minimap($<HTMLCanvasElement>('minimap'), this.kit, this.fog, (c) => {
      this.stage.frameCells([c], this.stage.zoom, 0.35);
    });
    const sel = $<HTMLSelectElement>('goto');
    sel.add(new Option(t('toPack'), 'pack'));
    for (const l of this.kit.level.landmarks ?? []) sel.add(new Option(l.label, l.id));
    sel.addEventListener('change', () => {
      const l = this.kit.level.landmarks?.find((x) => x.id === sel.value);
      if (l) {
        this.stage.frameCells([l.cell], Math.max(0.35, this.stage.playZoom() * 0.55), 0.9);
        if (this.fog && !this.fog.explored(l.cell)) this.toast(t('fogged', { place: l.label }));
      } else this.stage.frameCells(this.packCells(), this.stage.playZoom(), 0.7);
      if (this.minimap) this.minimap.highlight = l?.id ?? null;
      this.drawMinimap();
      sel.value = '';
      sel.blur();
    });
    $('turn-left').addEventListener('click', () => this.stage.turn(-45));
    $('turn-right').addEventListener('click', () => this.stage.turn(45));
    $('attribution').hidden = false;
    // Keep the view rectangle on the minimap current while the camera moves.
    this.stage.onView = () => this.drawMinimap();
  }

  /** A short message; with an action, a button after the text (the toast then waits longer). */
  private toast(text: string, ms = 5000, action?: { label: string; run: () => void }) {
    const el = $('toast');
    el.textContent = text;
    if (action) {
      const b = document.createElement('button');
      b.className = 'toast-btn';
      b.textContent = action.label;
      b.addEventListener('click', () => { el.hidden = true; action.run(); });
      el.append(' ', b);
    }
    el.hidden = false;
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { el.hidden = true; }, ms);
  }

  /** A scent corner's board: its old mark, the players' marks, a form. Titled by the nearest landmark. */
  private openCorner(cell: Cell, line: string) {
    void this.board().open(cornerId(cell, this.levelId), t('cornerTitle', { place: this.placeNear(cell) }), line);
  }

  private board() {
    return this.corners ??= new Corners((id, n) => { this.marked[id] = n; this.drawPickups(); this.refresh(); });
  }

  /** The nearest landmark's name, for a board's title. */
  private placeNear(cell: Cell) {
    const lm = this.kit.level.landmarks ?? [];
    return lm.reduce<(typeof lm)[number] | null>((best, l) => (!best || manhattan(l.cell, cell) < manhattan(best.cell, cell) ? l : best), null)?.label ?? '';
  }

  /** A plane tree drawn under the pointer, out of the fog (each one is a message board). */
  private treeAt(x: number, y: number): Cell | null {
    const tree = this.stage.pickTree(x, y);
    return tree && this.seen(tree) ? tree : null;
  }

  /** A tap on a tree: its board if a dog stands right by it, else a nudge to come closer. */
  private tapTree(tree: Cell) {
    const near = (Object.values(this.shownDogs) as Cell[]).some((c) => Math.max(Math.abs(c[0] - tree[0]), Math.abs(c[1] - tree[1])) <= 1);
    if (near) this.openTree(tree);
    else this.toast(t('treeFar'), 3500);
  }

  private openTree(tree: Cell) {
    void this.board().open(cornerId(tree, this.levelId), this.city ? t('treeTitle', { place: this.placeNear(tree) }) : t('treeTitleYard'), null);
  }

  /** How many marks a tree's board has: players' and the pinned one. */
  private marks(tree: Cell) {
    const id = cornerId(tree, this.levelId);
    return (this.marked[id] ?? 0) + (pinned(id) ? 1 : 0);
  }

  /** A plane tree right next to this cell (sides or corners), if any. */
  private treeNear(c: Cell): Cell | null {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const tree = this.trees.get(c[0] + dx + ',' + (c[1] + dz));
      if (tree && (dx || dz)) return tree;
    }
    return null;
  }

  /** Pickups the pack can see; scent news only once found (by Bublik's nose or by stepping on it). */
  private drawPickups() {
    const list: { id: number; kind: string; cell: Cell; label?: string }[] = (this.state.pickups ?? []).filter((p) => !p.taken && (p.kind !== 'news' || p.found) && this.seen(p.cell));
    // a sign over every tree someone has marked
    const mine = cornerId([0, 0], this.levelId).slice(0, 2);
    for (const id of Object.keys(this.marked)) {
      if (!id.startsWith(mine)) continue; // boards of the other city mission
      const tree = this.trees.get(id.slice(2).replace('-', ','));
      if (tree && this.seen(tree) && !pinned(id)) list.push({ id: 100000 + tree[0] * 1000 + tree[1], kind: 'marked', cell: tree, label: String(this.marked[id]) });
    }
    // pinned boards show from afar, counting the pinned mark
    for (const tree of new Set(this.trees.values())) {
      const id = cornerId(tree, this.levelId);
      if (pinned(id) && this.seen(tree)) list.push({ id: 100000 + tree[0] * 1000 + tree[1], kind: 'marked', cell: tree, label: String(this.marks(tree)) });
    }
    // the mark sign on the trunk of every tree a dog stands by: tap it to read and leave marks
    const signs = new Set<string>();
    for (const c of Object.values(this.shownDogs) as Cell[]) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const tree = this.trees.get(c[0] + dx + ',' + (c[1] + dz));
      if (!tree || signs.has(tree[0] + ',' + tree[1])) continue;
      signs.add(tree[0] + ',' + tree[1]);
      list.push({ id: -1 - (tree[0] * 1000 + tree[1]), kind: 'treeMark', cell: tree });
    }
    this.stage.setPickups(list);
  }

  // ---------- autosave ----------

  private clearSave() {
    try { localStorage.removeItem(this.saveKey); } catch { /* storage off */ }
  }

  private save() {
    if (this.state.phase !== 'dogs') { this.clearSave(); return; }
    try {
      const data: Save = { v: 1, level: this.levelId, state: this.state, fog: this.fog ? this.fog.save() : null };
      localStorage.setItem(this.saveKey, JSON.stringify(data));
    } catch { /* storage full or off: play on without saving */ }
  }

  private restore(): boolean {
    let data: Save | null = null;
    try { data = JSON.parse(localStorage.getItem(this.saveKey) ?? 'null'); } catch { data = null; }
    if (!data || data.v !== 1 || data.level !== this.levelId || data.state?.phase !== 'dogs'
      || data.state.guards?.length !== this.state.guards.length) return false;
    try {
      // a game saved before the finds were scattered gets this game's finds and corners
      if (this.city && !data.state.pickups) data.state.pickups = this.state.pickups;
      // saves from before the kind-passer-by find was dropped
      if (data.state.pickups) data.state.pickups = data.state.pickups.filter((p) => (p.kind as string) !== 'friend');
      if (this.city && !data.state.walkers) data.state.walkers = this.state.walkers;
      this.state = data.state;
      this.syncShown();
      if (this.fog && data.fog) this.fog.restore(data.fog, this.fogDogs(), this.boost());
      for (const d of this.state.dogs) { this.stage.place(d.id, d.cell); this.stage.setGone(d.id, d.rescued); }
      this.placeGuards();
      this.stage.setDoorLocked(!this.state.doorOpen);
      this.selected = this.world.activeDogs(this.state)[0]?.id ?? null;
      return true;
    } catch {
      this.state = this.newGame();
      this.placeGuards();
      this.fog?.reset();
      this.syncShown();
      return false;
    }
  }

  // ---------- input ----------

  private bindInput() {
    const el = this.stage.renderer.domElement;
    let down: { x: number; y: number; t: number; id: number } | null = null;
    let pointers = 0;
    el.addEventListener('pointerdown', (e) => {
      pointers++;
      this.sound.unlock();
      down = pointers === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId } : null;
    });
    const up = (e: PointerEvent) => {
      pointers = Math.max(0, pointers - 1);
      if (!down || down.id !== e.pointerId) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const quick = performance.now() - down.t < 600;
      down = null;
      if (moved < 8 && quick && e.button === 0) this.tap(e.clientX, e.clientY);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', () => { pointers = Math.max(0, pointers - 1); down = null; });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || this.busy) return;
      el.style.cursor = this.treeAt(e.clientX, e.clientY) ? 'pointer' : '';
      const { cell } = this.stage.pick(e.clientX, e.clientY, []);
      if ((cell && this.hover && sameCell(cell, this.hover)) || (!cell && !this.hover)) return;
      this.hover = cell;
      this.drawHover();
    });
    el.addEventListener('pointerleave', () => { this.hover = null; this.drawHover(); });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).closest?.('input,textarea,select')) return;
      this.sound.unlock();
      if (e.key === 'Escape') {
        const help = $('help-dialog');
        if (!help.hidden) { this.hud.showHelp(false); return; }
        if (this.pending) this.pending = null;
        else if (this.mode === 'run') this.mode = 'walk';
        else this.selected = null;
        this.refresh();
      } else if (['1', '2', '3'].includes(e.key)) {
        const d = this.state.dogs[Number(e.key) - 1];
        if (d && !d.rescued) this.select(d.id);
      } else if (e.key === 'Enter' && this.pending) void this.confirm();
      else if ('lLдДლ'.includes(e.key)) this.nextTime();
      else if (this.city && 'qQйЙქ'.includes(e.key)) this.stage.turn(-45);
      else if (this.city && 'eEуУე'.includes(e.key)) this.stage.turn(45);
    });
  }

  private tap(x: number, y: number) {
    if (this.busy || this.state.phase !== 'dogs') return;
    const dogIds = this.world.activeDogs(this.state).map((d) => d.id);
    const { cell, actor } = this.stage.pick(x, y, dogIds);
    // A tap on another dog selects it; on the selected dog it cancels the pending path.
    if (actor && actor !== this.selected && (!this.pending || !cell || !sameCell(cell, this.pending.target))) {
      this.select(actor as DogId);
      return;
    }
    if (this.pending && cell && sameCell(cell, this.pending.target)) { void this.confirm(); return; }
    // a tap on a plane tree opens its board (the aimed path, if any, stays)
    const tree = this.treeAt(x, y);
    if (tree) { this.tapTree(tree); return; }
    if (!cell || !this.selected) { this.pending = null; this.refresh(); return; }
    const own = this.world.dog(this.state, this.selected);
    if (sameCell(cell, own.cell)) { this.pending = null; this.refresh(); return; }
    const path = this.mode === 'run'
      ? this.world.dogRuns(this.state, this.selected).find((p) => sameCell(p[p.length - 1], cell))
      : this.world.dogReach(this.state, this.selected).get(cellKey(cell));
    this.pending = path ? { kind: this.mode, target: cell, path } : null;
    this.refresh();
  }

  private select(id: DogId) {
    if (this.busy) return;
    const d = this.world.dog(this.state, id);
    if (d.rescued) return;
    if (this.selected !== id) { this.pending = null; this.mode = 'walk'; }
    this.selected = id;
    if (this.city && !this.stage.inCenter(d.cell, 0.7)) this.stage.frameCells([d.cell], this.stage.zoom, 0.5);
    this.refresh();
  }

  private onAction(id: ActionId) {
    if (this.busy || !this.selected) return;
    this.sound.unlock();
    if (id === 'walk' || id === 'run') {
      this.mode = id;
      this.pending = null;
      this.refresh();
      return;
    }
    if (id === 'tree') {
      const dog = this.state.dogs.find((d) => d.id === this.selected);
      const tree = dog && this.treeNear(dog.cell);
      if (tree) this.openTree(tree);
      return;
    }
    void this.special();
  }

  // ---------- turns ----------

  private async confirm() {
    if (!this.pending || !this.selected || this.busy) return;
    const p = this.pending;
    const ev = p.kind === 'run'
      ? this.world.dash(this.state, this.selected, p.target)
      : this.world.walk(this.state, this.selected, p.target);
    this.pending = null;
    if (!ev) { this.refresh(); return; }
    this.mode = 'walk';
    await this.playEvents(ev);
    this.afterAction();
  }

  private async special() {
    if (!this.selected || this.world.specialBlock(this.state, this.selected)) return;
    const ev = this.world.special(this.state, this.selected);
    if (!ev) return;
    this.pending = null;
    await this.playEvents(ev);
    this.updateFog(); // the sniff widens Bublik's sight
    this.afterAction();
  }

  private afterAction() {
    this.save();
    if (this.state.phase !== 'dogs') return;
    const active = this.world.activeDogs(this.state);
    const cur = this.selected ? this.world.dog(this.state, this.selected) : null;
    if (!cur || cur.rescued || cur.ap === 0) {
      const next = active.find((d) => d.ap > 0);
      this.selected = next ? next.id : (active[0]?.id ?? null);
      this.mode = 'walk';
    }
    this.refresh();
    // No AP left anywhere: the patrols move on their own.
    if (active.every((d) => d.ap === 0)) void this.endTurn(600);
  }

  private async endTurn(delay = 0) {
    if (this.busy || this.state.phase !== 'dogs') return;
    this.busy = true;
    this.pending = null;
    this.refresh();
    if (delay) await sleep(delay);
    const epoch = this.epoch;
    void this.sound.play('end_turn');
    this.hud.banner(t('patrolTurn'));
    this.syncShown();
    const ev = this.world.patrolPhase(this.state);
    await this.playEvents(ev, true);
    if (epoch !== this.epoch) return;
    this.hud.banner(null);
    this.stage.clearNoise();
    for (const g of this.state.guards) this.stage.alert(g.id, false);
    this.busy = false;
    this.syncShown();
    this.updateFog(); // the sniff's boost ends with the patrol phase
    if (this.state.phase === 'dogs') {
      const active = this.world.activeDogs(this.state);
      if (!this.selected || !active.some((d) => d.id === this.selected)) this.selected = active[0]?.id ?? null;
      this.mode = 'walk';
    }
    this.save();
    this.refresh();
  }

  private restart() {
    this.epoch++;
    this.busy = false;
    this.sound.stopAllLoops();
    this.clearSave();
    reportStart(this.kit.mission.id, LANG, false);
    this.state = this.newGame();
    this.selected = 'bublik';
    this.mode = 'walk';
    this.pending = null;
    this.stage.resetActors();
    this.placeGuards();
    this.stage.setDoorLocked(true);
    this.stage.setMemories([]);
    this.hud.banner(null);
    this.hud.end(null);
    this.fog?.reset();
    this.syncShown();
    this.updateFog();
    this.refresh();
    this.stage.frameCells(this.packCells(), this.stage.playZoom(), 0.9);
  }

  // ---------- replay ----------

  private async playEvents(ev: GameEvent[], patrol = false) {
    const epoch = this.epoch;
    this.busy = true;
    this.clearPreview();
    let walking: string | null = null;
    const stopWalking = () => {
      if (!walking) return;
      this.stage.idle(walking);
      if (walking in this.kit.rules.dogs) this.sound.stopLoop('paws');
      walking = null;
    };
    for (let i = 0; i < ev.length; i++) {
      if (epoch !== this.epoch) return;
      const e = ev[i];
      if (e.t !== 'move' || e.actor !== walking) stopWalking();
      switch (e.t) {
        case 'move': {
          const isDog = e.actor in this.kit.rules.dogs;
          if (isDog) {
            if (walking !== e.actor) { walking = e.actor; void this.sound.startLoop('paws'); }
            if (e.hop) { stopWalking(); await this.stage.hop(e.actor, e.cell); }
            else await this.stage.step(e.actor, e.cell, e.run, e.run ? RUN_DUR : WALK_DUR);
            this.shownDogs[e.actor as DogId] = e.cell;
            this.updateFog();
            if (this.city && !this.stage.inCenter(e.cell, 0.55)) this.stage.frameCells([e.cell], this.stage.zoom, 0.5);
            break;
          }
          const g = this.shownGuards[e.actor] ?? this.shownWalkers[e.actor];
          if (!g) break;
          const from = g.cell;
          g.facing = [e.cell[0] - from[0], e.cell[1] - from[1]];
          g.cell = e.cell;
          // Only what the pack can see is animated; the rest moves in the fog at once.
          if (this.seen(from) || this.seen(e.cell)) {
            walking = e.actor;
            this.stage.setFogHidden(e.actor, false);
            await this.stage.step(e.actor, e.cell, e.run, e.run ? this.guardDur * 0.75 : this.guardDur);
          } else this.stage.place(e.actor, e.cell, g.facing);
          this.stage.setFogHidden(e.actor, !this.seen(e.cell));
          this.drawCones();
          break;
        }
        case 'spot': {
          const g = this.shownGuards[e.guard];
          if (g && !this.seen(g.cell)) break;
          this.stage.alert(e.guard, true);
          if (e.first) void this.sound.play('alert');
          if (patrol) await sleep(280);
          break;
        }
        case 'rescue':
          if (e.dog === 'bublik') void this.sound.play('bublik');
          await this.stage.vanish(e.dog);
          delete this.shownDogs[e.dog];
          this.updateFog();
          break;
        case 'noise':
          this.stage.noise(e.cell, e.radius, e.by === 'gela' ? '#ffe16d' : '#fff5d9');
          break;
        case 'ability': {
          const a = this.kit.rules.actions[e.kind];
          const clip = a.clip ?? 'Bark';
          const anim = this.stage.playOnce(e.dog, clip);
          if (a.audio) void this.sound.play(a.audio);
          if (e.kind === 'help' && this.world.niniko) this.stage.face('niniko', this.dirTo(this.world.niniko, this.world.doorCells[0]), 0.4);
          await anim;
          break;
        }
        case 'radio': {
          // only told when the caller or someone called is in view
          const shown = [e.guard, ...e.to].some((id) => { const g = this.shownGuards[id]; return g && this.seen(g.cell); });
          if (shown) { this.toast(t('radio', { n: e.to.length })); for (const id of e.to) this.stage.alert(id, true); }
          break;
        }
        case 'cover': {
          const name = this.kit.rules.dogs[e.dog].label;
          this.toast(t('coverWalker', { name }));
          break;
        }
        case 'pickup': {
          const name = this.kit.rules.dogs[e.dog].label, she = e.dog === 'nana';
          if (e.kind === 'food') { void this.sound.play(e.dog); this.toast(t(she ? 'foodF' : 'food', { name: agent(e.dog, name), what: pick(FOOD, e.text), n: PICKUP.foodAp })); }
          if (e.kind === 'news') {
            void this.sound.play('sniff');
            const line = pick(NEWS, e.text), cell = this.state.pickups?.find((p) => p.id === e.id)?.cell;
            this.toast(t(she ? 'newsF' : 'news', { name: agent(e.dog, name), line, n: PICKUP.newsAp }), 12000,
              cell && { label: t('cornerOpen'), run: () => this.openCorner(cell, line) });
          }
          this.drawPickups();
          break;
        }
        case 'door':
          this.stage.setDoorLocked(false);
          if (this.city) this.toast(t('laneOpened'));
          break;
        case 'guardTurn': {
          const g = this.shownGuards[e.guard];
          if (g && this.seen(g.cell)) await sleep(this.city ? 60 : 140);
          break;
        }
        case 'capture': {
          const g = this.shownGuards[e.guard];
          const d = this.world.dog(this.state, e.dog);
          this.stage.setFogHidden(e.guard, false);
          if (this.city) this.stage.frameCells([d.cell], this.stage.zoom, 0.4);
          if (g) await this.stage.face(e.guard, this.dirTo(g.cell, d.cell), 0.2);
          this.stage.alert(e.guard, true);
          void this.sound.play('alert');
          void this.sound.play(e.dog);
          await this.stage.playOnce(e.dog, 'Bark');
          break;
        }
        case 'round':
          break;
        case 'over':
          stopWalking();
          await sleep(350);
          if (epoch !== this.epoch) return;
          this.clearSave();
          this.hud.end(e.outcome, this.state);
          break;
      }
    }
    stopWalking();
    if (epoch === this.epoch && !patrol) this.busy = false;
  }

  private dirTo(from: Cell, to: Cell): [number, number] {
    const dx = to[0] - from[0], dz = to[1] - from[1];
    const l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  }

  // ---------- drawing ----------

  private clearPreview() {
    for (const n of ['reach', 'path', 'pathDanger', 'runDest', 'target', 'hover', 'forecastView', 'forecastPath'] as const) this.stage.setCells(n, []);
    this.stage.selectRing(null);
    this.hud.tag(null);
    this.stage.focusCells = [];
  }

  /** Officers the pack can see. */
  private seenGuards() { return Object.entries(this.shownGuards).filter(([, g]) => this.seen(g.cell)); }

  private viewSet() {
    const seen = new Map<string, Cell>();
    for (const [, g] of this.seenGuards())
      for (const c of this.world.viewCells(g.cell, g.facing)) if (this.seen(c)) seen.set(cellKey(c), c);
    return seen;
  }

  /** Draw the officers' view and capture cells; returns the view, for the path preview. */
  private drawCones() {
    const view = this.viewSet();
    this.stage.setCells('view', [...view.values()]);
    const cap: Cell[] = [];
    for (const [, g] of this.seenGuards())
      for (const d of DIRS) {
        const c: Cell = [g.cell[0] + d[0], g.cell[1] + d[1]];
        if (this.world.inside(c) && this.world.tile(c) === 0 && this.seen(c)) cap.push(c);
      }
    this.stage.setCells('capture', cap);
    return view;
  }

  private drawExits() {
    const open: Cell[] = [], locked: Cell[] = [];
    for (const e of this.kit.level.exits) for (const c of e.cells) (this.world.openExitAt(this.state, c) ? open : locked).push(c);
    this.stage.setCells('exitOpen', open);
    this.stage.setCells('exitLocked', locked);
  }

  private drawHover() {
    const h = this.hover;
    const show = h && !this.busy && this.state.phase === 'dogs' && this.world.tile(h) === 0;
    this.stage.setCells('hover', show ? [h as Cell] : []);
  }

  private refresh() {
    const s = this.state;
    this.drawExits();
    const view = this.drawCones();
    this.stage.setMemories(s.guards.filter((g) => g.memory && g.memory.validFor >= s.round && this.seen(g.memory.cell)).map((g) => (g.memory as { cell: Cell }).cell));
    this.drawHover();
    this.drawMinimap();
    const dog = this.selected && s.phase === 'dogs' ? this.world.dog(s, this.selected) : null;
    let hint = '';
    let danger = false;
    const actions: ActionView[] = [];

    if (dog && !dog.rescued && !this.busy) {
      const color = this.kit.rules.dogs[dog.id].color;
      this.stage.selectRing(dog.id, color);
      const reach = this.world.dogReach(s, dog.id);
      this.badgeReach = [...reach.values()].map((p) => p[p.length - 1]);
      const runs = this.world.dogRuns(s, dog.id);
      if (this.mode === 'walk') {
        this.stage.setCells('reach', [...reach.values()].map((p) => p[p.length - 1]));
        this.stage.setCells('runDest', []);
      } else {
        this.stage.setCells('reach', []);
        this.stage.setCells('runDest', runs.map((p) => p[p.length - 1]), color);
      }
      if (this.pending) {
        const p = this.pending;
        const seen = p.path.filter((c) => view.has(cellKey(c)));
        const exit = this.world.openExitAt(s, p.target);
        const nearGuard = this.seenGuards().some(([, g]) => manhattan(g.cell, p.target) === 1);
        const hops = p.path.filter((c, i) => manhattan(i ? p.path[i - 1] : dog.cell, c) > 1).length;
        this.stage.setCells('path', p.path, color);
        this.stage.setCells('pathDanger', seen);
        this.stage.setCells('target', [p.target], exit ? '#8df0a0' : '#ffffff');
        this.stage.focusCells = [p.target];
        const cost = p.kind === 'run' ? this.kit.rules.actions.run.cost : this.world.pathCost(dog.cell, p.path);
        let tag = `<b>${cost} ${t('ap')}</b>`;
        if (p.kind === 'run') tag += t('tagNoise');
        if (hops) tag += t('tagLink');
        if (exit) tag += t('tagExit');
        if (seen.length) tag += t('tagSeen', { n: seen.length });
        if (nearGuard) tag += t('tagNear');
        else if (this.world.walkerNear(s, p.target)) tag += t('tagWalker');
        danger = seen.length > 0 || nearGuard;
        this.hud.tag(tag, this.stage.cellScreen(p.target, 0.3), danger);
        hint = t('hintConfirm');
      } else {
        this.stage.setCells('path', []);
        this.stage.setCells('pathDanger', []);
        this.stage.setCells('target', []);
        // Nana needs to see Niniko: keep the crown above her out of the way.
        this.stage.focusCells = dog.id === 'nana' && !s.doorOpen && this.world.niniko ? [this.world.niniko] : [];
        this.hud.tag(null);
        hint = t(this.mode === 'run' ? 'hintRun' : 'hintWalk');
        if (this.city && this.world.linkAt(dog.cell) && this.mode === 'walk') hint += t('hintLink');
        if (dog.ap === 0) hint = t('hintNoAp');
        if (dog.cover !== undefined && dog.cover >= s.round) hint = t('hintCover') + hint;
        else if (this.world.walkerNear(s, dog.cell)) hint = t('hintWalker') + hint;
      }
      if (dog.id === 'nana' && !s.doorOpen) {
        const block = this.world.specialBlock(s, 'nana');
        if (block === 'far') hint += `<br><span class="hint-lock">${this.kit.icons.lock}${this.kit.rules.ui.locked}</span>`;
      }

      const R = this.kit.rules;
      actions.push({ id: 'walk', icon: 'walk', label: R.actions.walk.label, cost: t('walkCost'), active: this.mode === 'walk',
        disabled: reach.size === 0, note: '' });
      actions.push({ id: 'run', icon: 'run', label: R.actions.run.label, cost: `${R.actions.run.cost} ${t('ap')}`, active: this.mode === 'run',
        disabled: runs.length === 0, note: t(runs.length ? 'runNote' : dog.ap < R.actions.run.cost ? 'block_ap' : 'noRoad') });
      const kind = R.dogs[dog.id].special;
      const sa = R.actions[kind];
      const block = this.world.specialBlock(s, dog.id);
      const notes = { sniff: t(this.fog ? 'noteSniffFog' : 'noteSniff'), help: t(this.city ? 'noteHelpCity' : 'noteHelp'), bark: t('noteBark') };
      actions.push({ id: 'special', icon: kind, label: sa.label, cost: `${sa.cost} ${t('ap')}`, active: false,
        disabled: !!block, note: block ? t(`block_${block}`) : notes[kind] + t(sa.usesPerMission ? 'oncePerGame' : 'oncePerRound') });
      const tree = this.trees.size ? this.treeNear(dog.cell) : null;
      if (tree) {
        const n = this.marks(tree);
        actions.push({ id: 'tree', icon: 'walk', label: t('treeAction'), cost: `0 ${t('ap')}`, active: false, disabled: false,
          note: n ? t('treeNoteMarked', { n }) : t('treeNote') });
      }
    } else {
      this.clearPreview();
      this.badgeReach = [];
      if (!this.busy && s.phase === 'dogs') hint = t('hintPick');
    }
    this.drawBadges();

    // Bublik's forecast: refreshed after every change until the patrols move. With fog, only for what the pack sees.
    if (s.forecast && s.phase === 'dogs' && !this.busy) {
      const f = this.world.forecast(s);
      const onlySeen = !!this.fog && this.kit.rules.actions.sniff.forecastVisibleOnly !== false;
      const known = (id: string) => !onlySeen || this.seen(this.shownGuards[id]?.cell ?? [-1, -1]);
      const clip = (cells: Cell[]) => (onlySeen ? cells.filter((c) => this.seen(c)) : cells);
      this.stage.setCells('forecastView', clip(f.views.filter((v) => known(v.id)).flatMap((v) => v.cells)));
      this.stage.setCells('forecastPath', clip(Object.entries(f.paths).filter(([id]) => known(id)).flatMap(([, p]) => p)));
      if (f.capture && known(f.capture.guard)) { hint = t('sniffCapture', { name: this.kit.rules.dogs[f.capture.dog].label }) + hint; danger = true; }
      else hint = t('sniffInfo') + hint;
    } else {
      this.stage.setCells('forecastView', []);
      this.stage.setCells('forecastPath', []);
    }
    this.hud.update(s, s.phase === 'dogs' ? this.selected : null, this.busy, actions, hint, danger);
  }
}

function pickMission(): Mission {
  const m = new URLSearchParams(location.search).get('m');
  return MISSIONS.find((x) => x.id === m) ?? MISSIONS[0];
}

async function boot() {
  const mission = pickMission();
  document.documentElement.dataset.mission = mission.id;
  document.documentElement.dataset.kind = mission.kind;
  localizeDom(mission.id);
  document.querySelectorAll<HTMLAnchorElement>('[data-mission-tab]').forEach((a) => {
    a.classList.toggle('on', a.dataset.missionTab === mission.id);
    if (a.dataset.missionTab === mission.id) a.setAttribute('aria-current', 'page');
  });
  // The phone's mission switcher shows the current mission's name, as the desktop tab spells it.
  $('mission-name').textContent = document.querySelector(`#missions [data-mission-tab="${mission.id}"]`)?.textContent ?? '';
  const hudBar = (d: number, t: number) => {
    const el = $('loading-bar');
    if (el) el.style.width = Math.round((d / t) * 100) + '%';
  };
  try {
    const kit = await loadKit(BASE, mission, hudBar);
    localizeKit(kit);
    const game = new Game(kit);
    (window as unknown as { __dogs: unknown }).__dogs = game; // for the e2e script and the console
    await game.start();
  } catch (err) {
    console.error(err);
    const el = $('loading-text');
    if (el) el.textContent = t('loadFail');
  }
}

void boot();
