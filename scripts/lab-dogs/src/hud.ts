// The DOM interface: top bar, portraits with AP pips at the bottom, actions on the right, dialogs.
import type { Kit, IconName } from './assets';
import type { DogId, State } from './rules';
import { DOG_IDS } from './rules';

export type ActionId = 'walk' | 'run' | 'special';

export interface ActionView {
  id: ActionId;
  icon: IconName;
  label: string;
  cost: string;
  active: boolean;
  disabled: boolean;
  note: string;
}

export interface HudHandlers {
  selectDog(id: DogId): void;
  action(id: ActionId): void;
  endTurn(): void;
  restart(): void;
  toggleSound(): void;
  cycleTime(): void;
}

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;

export class Hud {
  private portraits = new Map<DogId, HTMLButtonElement>();

  constructor(private kit: Kit, private h: HudHandlers) {
    const icon = (n: IconName) => kit.icons[n];
    document.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => {
      el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon as IconName));
    });
    $('#goal').textContent = kit.rules.ui.goal;
    $('#end-turn-label').textContent = kit.rules.ui.end_turn;
    $('#restart-label').textContent = kit.rules.ui.restart;

    const bar = $('#pack');
    for (const id of DOG_IDS) {
      const d = kit.rules.dogs[id];
      const b = document.createElement('button');
      b.className = 'dog';
      b.style.setProperty('--dog', d.color);
      b.setAttribute('aria-label', d.label);
      b.innerHTML = `<img src="${d.portrait}" alt="" width="384" height="384"><span class="meta"><span class="dog-name">${d.label}</span>` +
        `<span class="pips">${'<i></i>'.repeat(kit.rules.apPerDog)}</span><span class="free">на свободе</span></span>`;
      b.addEventListener('click', () => h.selectDog(id));
      bar.appendChild(b);
      this.portraits.set(id, b);
    }
    $('#end-turn').addEventListener('click', () => h.endTurn());
    $('#sound').addEventListener('click', () => h.toggleSound());
    $('#time').addEventListener('click', () => h.cycleTime());
    $('#restart').addEventListener('click', () => h.restart());
    $('#again').addEventListener('click', () => h.restart());
    $('#help').addEventListener('click', () => this.showHelp(true));
    $('#help-close').addEventListener('click', () => this.showHelp(false));
    $('#help-dialog').addEventListener('click', (e) => { if (e.target === e.currentTarget) this.showHelp(false); });
  }

  showHelp(on: boolean) {
    $('#help-dialog').hidden = !on;
    try { localStorage.setItem('dogs.helpSeen', '1'); } catch { /* ignore */ }
  }

  helpSeen() { try { return localStorage.getItem('dogs.helpSeen') === '1'; } catch { return false; } }

  update(s: State, selected: DogId | null, busy: boolean, actions: ActionView[], hint: string, danger: boolean) {
    const rescued = s.dogs.filter((d) => d.rescued).length;
    $('#saved').textContent = `${rescued}/${s.dogs.length}`;
    $('#round').textContent = `${Math.min(s.round, this.kit.rules.rounds)}/${this.kit.rules.rounds}`;
    $('#round-box').classList.toggle('late', s.round >= this.kit.rules.rounds - 1);
    for (const d of s.dogs) {
      const b = this.portraits.get(d.id) as HTMLButtonElement;
      b.classList.toggle('sel', d.id === selected);
      b.classList.toggle('rescued', d.rescued);
      b.disabled = d.rescued;
      b.querySelectorAll('.pips i').forEach((p, i) => p.classList.toggle('on', i < d.ap));
      b.title = d.rescued ? 'на свободе' : `${d.ap} ОД`;
    }
    const panel = $('#actions');
    const dog = selected ? s.dogs.find((d) => d.id === selected) : null;
    panel.hidden = !dog || dog.rescued || actions.length === 0;
    if (dog && !dog.rescued) {
      const r = this.kit.rules.dogs[dog.id];
      $('#sel-name').textContent = r.label;
      $('#sel-ap').textContent = `${dog.ap} ОД`;
      panel.style.setProperty('--dog', r.color);
      const list = $('#action-list');
      list.innerHTML = '';
      for (const a of actions) {
        const b = document.createElement('button');
        b.className = 'act' + (a.active ? ' on' : '');
        b.disabled = a.disabled || busy;
        b.innerHTML = `${this.kit.icons[a.icon]}<span class="act-label">${a.label}</span><span class="act-cost">${a.cost}</span>` +
          (a.note ? `<span class="act-note">${a.note}</span>` : '');
        b.addEventListener('click', () => this.h.action(a.id));
        list.appendChild(b);
      }
    }
    const hintEl = $('#hint');
    hintEl.innerHTML = hint;
    hintEl.classList.toggle('danger', danger);
    hintEl.hidden = !hint;
    ($('#end-turn') as HTMLButtonElement).disabled = busy || s.phase !== 'dogs';
  }

  setSound(muted: boolean) {
    const b = $('#sound');
    b.classList.toggle('off', muted);
    b.setAttribute('aria-label', muted ? 'Включить звук' : 'Выключить звук');
    b.setAttribute('aria-pressed', String(!muted));
  }

  setTime(t: 'morning' | 'day' | 'evening') {
    const b = $('#time');
    b.dataset.time = t;
    const label = { morning: 'Утро', day: 'День', evening: 'Вечер' }[t];
    b.title = `${label} — нажми, чтобы сменить время суток (L)`;
    b.setAttribute('aria-label', `Время суток: ${label}`);
  }

  banner(text: string | null) {
    const el = $('#banner');
    el.textContent = text ?? '';
    el.classList.toggle('show', !!text);
  }

  /** A short label floating at a screen point: path cost next to the target cell. */
  tag(text: string | null, at?: { x: number; y: number }, danger = false) {
    const el = $('#tag');
    if (!text || !at) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = text;
    el.classList.toggle('danger', danger);
    el.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px) translate(-50%, -130%)`;
  }

  end(outcome: 'escape' | 'capture' | 'timeout' | null) {
    const el = $('#end');
    el.hidden = !outcome;
    if (!outcome) return;
    el.dataset.outcome = outcome;
    $('#end-title').textContent = outcome === 'escape' ? 'Свобода!' : outcome === 'capture' ? 'Поймали' : 'Не успели';
    $('#end-text').textContent = this.kit.rules.ui[outcome];
  }

  loading(done: number, total: number) {
    const el = $('#loading-bar');
    if (el) el.style.width = Math.round((done / total) * 100) + '%';
  }

  ready() { $('#loading').hidden = true; }
}
