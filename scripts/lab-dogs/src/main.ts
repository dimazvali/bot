// Bark & Order — the first mission. Glue between the rules (rules.ts), the yard (stage.ts),
// the interface (hud.ts) and the sounds (audio.ts).
import { loadKit, type Kit } from './assets';
import type { Cell } from './data';
import { Hud, type ActionView, type ActionId } from './hud';
import { DIRS, World, cellKey, manhattan, sameCell, type DogId, type GameEvent, type State } from './rules';
import { Sound } from './audio';
import { Stage, TIMES, type TimeOfDay } from './stage';

const BASE = new URL('./', import.meta.url).href;
const WALK_DUR = 0.26;
const RUN_DUR = 0.13;
const GUARD_DUR = 0.34;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Pending { kind: 'walk' | 'run'; target: Cell; path: Cell[] }

class Game {
  private world: World;
  private state: State;
  private stage: Stage;
  private hud: Hud;
  private sound: Sound;
  private selected: DogId | null = 'bublik';
  private mode: 'walk' | 'run' = 'walk';
  private pending: Pending | null = null;
  private hover: Cell | null = null;
  private busy = false;
  /** Bumped on restart so an animation still playing stops applying its events. */
  private epoch = 0;
  /** Where the guards are drawn while the patrol phase is being replayed. */
  private shownGuards: Record<string, { cell: Cell; facing: [number, number] }> = {};

  constructor(private kit: Kit) {
    this.world = new World(kit.level, kit.rules);
    this.state = this.world.initialState();
    this.stage = new Stage(document.getElementById('stage') as HTMLElement, kit);
    this.sound = new Sound(BASE, kit.audio);
    this.hud = new Hud(kit, {
      selectDog: (id) => this.select(id),
      action: (id) => this.onAction(id),
      endTurn: () => void this.endTurn(),
      restart: () => this.restart(),
      cycleTime: () => this.nextTime(),
      toggleSound: () => { this.sound.unlock(); this.sound.setMuted(!this.sound.muted); this.hud.setSound(this.sound.muted); },
    });
    this.hud.setSound(this.sound.muted);
    let time: TimeOfDay = 'day';
    try { const t = localStorage.getItem('dogs.time') as TimeOfDay; if (TIMES.includes(t)) time = t; } catch { /* ignore */ }
    this.setTime(time, false);
    this.syncGuards();
    this.bindInput();
  }

  async start() {
    await this.stage.loadMarkers();
    this.hud.ready();
    this.refresh();
    if (!this.hud.helpSeen()) this.hud.showHelp(true);
    await sleep(500);
    this.stage.frameCells(this.packCells(), this.stage.playZoom(), 1.6);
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
    return { cell: (x: number, z: number) => this.stage.cellScreen([x, z]), state: () => this.state, busy: () => this.busy };
  }

  private packCells() { return this.world.activeDogs(this.state).map((d) => d.cell); }

  private syncGuards() {
    this.shownGuards = {};
    for (const g of this.state.guards) this.shownGuards[g.id] = { cell: [...g.cell] as Cell, facing: [...g.facing] as [number, number] };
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
      const { cell } = this.stage.pick(e.clientX, e.clientY, []);
      if ((cell && this.hover && sameCell(cell, this.hover)) || (!cell && !this.hover)) return;
      this.hover = cell;
      this.drawHover();
    });
    el.addEventListener('pointerleave', () => { this.hover = null; this.drawHover(); });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).closest?.('input,textarea')) return;
      this.sound.unlock();
      if (e.key === 'Escape') {
        const help = document.getElementById('help-dialog') as HTMLElement;
        if (!help.hidden) { this.hud.showHelp(false); return; }
        if (this.pending) this.pending = null;
        else if (this.mode === 'run') this.mode = 'walk';
        else this.selected = null;
        this.refresh();
      } else if (['1', '2', '3'].includes(e.key)) {
        const d = this.state.dogs[Number(e.key) - 1];
        if (d && !d.rescued) this.select(d.id);
      } else if (e.key === 'Enter' && this.pending) void this.confirm();
      else if (e.key === 'l' || e.key === 'L' || e.key === 'д' || e.key === 'Д') this.nextTime();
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
    if (!cell || !this.selected) { this.pending = null; this.refresh(); return; }
    if (this.pending && sameCell(cell, this.pending.target)) { void this.confirm(); return; }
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
    this.afterAction();
  }

  private afterAction() {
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
    this.hud.banner('Ход патрулей');
    this.syncGuards();
    const ev = this.world.patrolPhase(this.state);
    await this.playEvents(ev, true);
    if (epoch !== this.epoch) return;
    this.hud.banner(null);
    this.stage.clearNoise();
    for (const g of this.state.guards) this.stage.alert(g.id, false);
    this.busy = false;
    this.syncGuards();
    if (this.state.phase === 'dogs') {
      const active = this.world.activeDogs(this.state);
      if (!this.selected || !active.some((d) => d.id === this.selected)) this.selected = active[0]?.id ?? null;
      this.mode = 'walk';
    }
    this.refresh();
  }

  private restart() {
    this.epoch++;
    this.busy = false;
    this.sound.stopAllLoops();
    this.state = this.world.initialState();
    this.selected = 'bublik';
    this.mode = 'walk';
    this.pending = null;
    this.stage.resetActors();
    this.stage.setDoorLocked(true);
    this.stage.setMemories([]);
    this.hud.banner(null);
    this.hud.end(null);
    this.syncGuards();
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
          if (walking !== e.actor) {
            walking = e.actor;
            if (isDog) void this.sound.startLoop('paws');
          }
          const g = this.shownGuards[e.actor];
          if (g) {
            g.facing = [e.cell[0] - g.cell[0], e.cell[1] - g.cell[1]];
            g.cell = e.cell;
          }
          await this.stage.step(e.actor, e.cell, e.run, isDog ? (e.run ? RUN_DUR : WALK_DUR) : e.run ? GUARD_DUR * 0.75 : GUARD_DUR);
          if (g) this.drawCones();
          break;
        }
        case 'spot':
          this.stage.alert(e.guard, true);
          if (e.first) void this.sound.play('alert');
          if (patrol) await sleep(280);
          break;
        case 'rescue':
          if (e.dog === 'bublik') void this.sound.play('bublik');
          await this.stage.vanish(e.dog);
          break;
        case 'noise':
          this.stage.noise(e.cell, e.radius, e.by === 'gela' ? '#ffe16d' : '#fff5d9');
          break;
        case 'ability': {
          const a = this.kit.rules.actions[e.kind];
          const clip = a.clip ?? 'Bark';
          const anim = this.stage.playOnce(e.dog, clip);
          if (a.audio) void this.sound.play(a.audio);
          if (e.kind === 'help') this.stage.face('niniko', this.dirTo(this.world.niniko, this.world.doorCells[0]), 0.4);
          await anim;
          break;
        }
        case 'door':
          this.stage.setDoorLocked(false);
          break;
        case 'guardTurn':
          await sleep(140);
          break;
        case 'capture': {
          const g = this.shownGuards[e.guard];
          const d = this.world.dog(this.state, e.dog);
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
          this.hud.end(e.outcome);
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

  private viewSet() {
    const seen = new Map<string, Cell>();
    for (const g of Object.values(this.shownGuards)) for (const c of this.world.viewCells(g.cell, g.facing)) seen.set(cellKey(c), c);
    return seen;
  }

  private drawCones() {
    this.stage.setCells('view', [...this.viewSet().values()]);
    const cap: Cell[] = [];
    for (const g of Object.values(this.shownGuards))
      for (const d of DIRS) {
        const c: Cell = [g.cell[0] + d[0], g.cell[1] + d[1]];
        if (this.world.inside(c) && this.world.tile(c) === 0) cap.push(c);
      }
    this.stage.setCells('capture', cap);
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
    this.drawCones();
    this.stage.setMemories(s.guards.filter((g) => g.memory && g.memory.validFor >= s.round).map((g) => (g.memory as { cell: Cell }).cell));
    this.drawHover();
    const dog = this.selected && s.phase === 'dogs' ? this.world.dog(s, this.selected) : null;
    let hint = '';
    let danger = false;
    const actions: ActionView[] = [];

    if (dog && !dog.rescued && !this.busy) {
      const color = this.kit.rules.dogs[dog.id].color;
      this.stage.selectRing(dog.id, color);
      const reach = this.world.dogReach(s, dog.id);
      const runs = this.world.dogRuns(s, dog.id);
      if (this.mode === 'walk') {
        this.stage.setCells('reach', [...reach.values()].map((p) => p[p.length - 1]));
        this.stage.setCells('runDest', []);
      } else {
        this.stage.setCells('reach', []);
        this.stage.setCells('runDest', runs.map((p) => p[p.length - 1]), color);
      }
      const view = this.viewSet();
      if (this.pending) {
        const p = this.pending;
        const seen = p.path.filter((c) => view.has(cellKey(c)));
        const exit = this.world.openExitAt(s, p.target);
        const nearGuard = s.guards.some((g) => manhattan(g.cell, p.target) === 1);
        this.stage.setCells('path', p.path, color);
        this.stage.setCells('pathDanger', seen);
        this.stage.setCells('target', [p.target], exit ? '#8df0a0' : '#ffffff');
        this.stage.focusCells = [p.target];
        const cost = p.kind === 'run' ? this.kit.rules.actions.run.cost : p.path.length;
        let tag = `<b>${cost} ОД</b>`;
        if (p.kind === 'run') tag += ' · шум 4';
        if (exit) tag += ' · выход!';
        if (seen.length) tag += ` · на виду: ${seen.length}`;
        if (nearGuard) tag += ' · рядом патруль';
        danger = seen.length > 0 || nearGuard;
        this.hud.tag(tag, this.stage.cellScreen(p.target, 0.3), danger);
        hint = 'Нажми на ту же клетку ещё раз, чтобы идти. Esc — отмена.';
      } else {
        this.stage.setCells('path', []);
        this.stage.setCells('pathDanger', []);
        this.stage.setCells('target', []);
        // Nana needs to see Niniko: keep the crown above her out of the way.
        this.stage.focusCells = dog.id === 'nana' && !s.doorOpen ? [this.world.niniko] : [];
        this.hud.tag(null);
        hint = this.mode === 'run' ? 'Выбери конец рывка: ровно три клетки по прямой.' : 'Нажми на клетку, чтобы проложить путь.';
        if (dog.ap === 0) hint = 'У этой собаки кончились ОД. Выбери другую или заверши ход.';
      }
      if (dog.id === 'nana' && !s.doorOpen) {
        const block = this.world.specialBlock(s, 'nana');
        if (block === 'Подойди вплотную к Нинико') hint += `<br><span class="hint-lock">${this.kit.icons.lock}${this.kit.rules.ui.locked}</span>`;
      }

      const R = this.kit.rules;
      actions.push({ id: 'walk', icon: 'walk', label: R.actions.walk.label, cost: '1 ОД / клетка', active: this.mode === 'walk',
        disabled: reach.size === 0, note: '' });
      actions.push({ id: 'run', icon: 'run', label: R.actions.run.label, cost: `${R.actions.run.cost} ОД`, active: this.mode === 'run',
        disabled: runs.length === 0, note: runs.length ? '3 клетки по прямой, шумно' : dog.ap < R.actions.run.cost ? 'Не хватает ОД' : 'Нет прямой дороги' });
      const kind = R.dogs[dog.id].special;
      const sa = R.actions[kind];
      const block = this.world.specialBlock(s, dog.id);
      const notes = { sniff: 'Прогноз патрулей', help: 'Откроет подъезд', bark: 'Шум на 9 клеток' };
      actions.push({ id: 'special', icon: kind, label: sa.label, cost: `${sa.cost} ОД`, active: false,
        disabled: !!block, note: block ?? notes[kind] + (sa.usesPerMission ? ' · раз за игру' : ' · раз за раунд') });
    } else {
      this.clearPreview();
      if (!this.busy && s.phase === 'dogs') hint = 'Выбери собаку.';
    }

    // Bublik's forecast: refreshed after every change until the patrols move.
    if (s.forecast && s.phase === 'dogs' && !this.busy) {
      const f = this.world.forecast(s);
      this.stage.setCells('forecastView', f.views.flatMap((v) => v.cells));
      this.stage.setCells('forecastPath', Object.values(f.paths).flat());
      if (f.capture) { hint = `<b>Нюх:</b> ${this.kit.rules.dogs[f.capture.dog].label} попадётся, если оставить как есть.<br>` + hint; danger = true; }
      else hint = '<b>Нюх:</b> синим — куда пойдут патрули и куда будут смотреть.<br>' + hint;
    } else {
      this.stage.setCells('forecastView', []);
      this.stage.setCells('forecastPath', []);
    }
    this.hud.update(s, s.phase === 'dogs' ? this.selected : null, this.busy, actions, hint, danger);
  }
}

async function boot() {
  const hudBar = (d: number, t: number) => {
    const el = document.getElementById('loading-bar');
    if (el) el.style.width = Math.round((d / t) * 100) + '%';
  };
  try {
    const kit = await loadKit(BASE, hudBar);
    const game = new Game(kit);
    (window as unknown as { __dogs: unknown }).__dogs = game; // for the e2e script and the console
    await game.start();
  } catch (err) {
    console.error(err);
    const el = document.getElementById('loading-text');
    if (el) el.textContent = 'Не получилось загрузить двор. Обнови страницу.';
  }
}

void boot();
