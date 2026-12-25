// The DOM interface: top bar, portraits with AP pips at the bottom, actions on the right, dialogs.
import type { Kit, IconName, MissionId } from './assets';
import type { DogId, State } from './rules';
import { DOG_IDS } from './rules';
import { t, LANG } from './i18n';

/** The order missions are offered in after a win. */
const MISSION_ORDER: MissionId[] = ['sololaki', 'lisi', 'rustaveli'];
/** Missions won on this device, a JSON array in localStorage. */
const DONE_KEY = 'dogs-done';
function doneMissions(): MissionId[] {
  try {
    const v = JSON.parse(localStorage.getItem(DONE_KEY) || '[]');
    return Array.isArray(v) ? v.filter((m): m is MissionId => (MISSION_ORDER as string[]).includes(m)) : [];
  } catch { return []; }
}

export type ActionId = 'walk' | 'run' | 'special' | 'tree';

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
        `<span class="pips">${'<i></i>'.repeat(kit.rules.apPerDog)}</span><span class="free">${t('free')}</span></span>`;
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
    this.bindPopups();
  }

  /** Phone pop-ups: the mission list and the settings menu. Menu items press the desktop buttons. */
  private bindPopups() {
    const close = () => document.querySelectorAll<HTMLElement>('[data-pop]').forEach((b) => {
      b.setAttribute('aria-expanded', 'false');
      $('#' + b.dataset.pop).hidden = true;
    });
    document.querySelectorAll<HTMLElement>('[data-pop]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const pop = $('#' + b.dataset.pop), open = pop.hidden;
      close();
      pop.hidden = !open;
      b.setAttribute('aria-expanded', String(open));
    }));
    document.querySelectorAll<HTMLElement>('[data-proxy]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (b.dataset.close !== undefined) close();
      $(b.dataset.proxy as string).click();
    }));
    document.addEventListener('pointerdown', (e) => {
      if (!(e.target as HTMLElement).closest('.pop,[data-pop]')) close();
    });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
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
      // Food can lift AP above the usual count: add pips for the extra.
      const pips = b.querySelector('.pips') as HTMLElement, want = Math.max(this.kit.rules.apPerDog, d.ap);
      if (pips.children.length !== want) pips.innerHTML = '<i></i>'.repeat(want);
      pips.querySelectorAll('i').forEach((p, i) => p.classList.toggle('on', i < d.ap));
      b.classList.toggle('covered', !!d.cover && d.cover >= s.round);
      b.title = d.rescued ? t('free') : `${d.ap} ${t('ap')}`;
    }
    const panel = $('#actions');
    const dog = selected ? s.dogs.find((d) => d.id === selected) : null;
    panel.hidden = !dog || dog.rescued || actions.length === 0;
    if (dog && !dog.rescued) {
      const r = this.kit.rules.dogs[dog.id];
      $('#sel-name').textContent = r.label;
      $('#sel-ap').textContent = `${dog.ap} ${t('ap')}`;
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
    b.setAttribute('aria-label', t(muted ? 'soundOn' : 'soundOff'));
    b.setAttribute('aria-pressed', String(!muted));
    $('#m-sound').textContent = t(muted ? 'off' : 'on');
  }

  setTime(time: 'morning' | 'day' | 'evening') {
    const b = $('#time');
    b.dataset.time = time;
    const label = t(time);
    b.title = t('timeTitle', { label });
    b.setAttribute('aria-label', t('timeAria', { label }));
    $('#m-time').textContent = label.toLowerCase();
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

  /** The ending: the result, again / share, and the other missions to go on with. On a win the mission is
   *  remembered as done (✓ in the list) and the first one not done yet, in MISSION_ORDER, is offered as next. */
  end(outcome: 'escape' | 'capture' | 'timeout' | null, s?: State) {
    const el = $('#end');
    el.hidden = !outcome;
    if (!outcome) return;
    el.dataset.outcome = outcome;
    const id = this.kit.mission.id, max = this.kit.rules.rounds, n = s?.round ?? max;
    const saved = s ? s.dogs.filter((d) => d.rescued).length : 0;
    $('#end-title').textContent = t(outcome === 'escape' ? 'endEscape' : outcome === 'capture' ? 'endCapture' : 'endTimeout');
    $('#end-text').textContent = this.kit.rules.ui[outcome];
    $('#end-score').textContent = outcome === 'escape' ? t('scoreEscape', { n, max }) : t('scoreLost', { saved, n, max });

    const done = doneMissions();
    if (outcome === 'escape' && !done.includes(id)) {
      done.push(id);
      try { localStorage.setItem(DONE_KEY, JSON.stringify(done)); } catch { /* storage off */ }
    }
    const next = outcome === 'escape'
      ? MISSION_ORDER.slice(MISSION_ORDER.indexOf(id) + 1).concat(MISSION_ORDER).find((m) => m !== id && !done.includes(m))
      : undefined;
    document.querySelectorAll<HTMLAnchorElement>('#end-missions a').forEach((a) => {
      const m = a.dataset.missionTab as MissionId;
      a.classList.toggle('next', m === next);
      (a.querySelector('.badge') as HTMLElement).textContent = m === next ? t('next') : done.includes(m) ? t('done') : '';
    });

    const share = $('#share') as HTMLButtonElement;
    share.onclick = () => {
      const u = new URL(location.pathname, location.origin);
      if (id !== 'sololaki') u.searchParams.set('m', id);
      u.searchParams.set('lang', LANG); // the preview in the sharer's language (the bare address is English)
      const mission = t(({ sololaki: 'stageSololaki', lisi: 'stageLisi', rustaveli: 'stageRustaveli' } as const)[id]);
      const text = outcome === 'escape' ? t('shareWin', { mission, n, max }) : t('shareLost', { mission });
      const data = { title: 'Bark & Order', text, url: u.toString() };
      if (navigator.share && (!navigator.canShare || navigator.canShare(data))) { navigator.share(data).catch(() => { /* closed */ }); return; }
      navigator.clipboard?.writeText(`${text} ${data.url}`).then(() => {
        $('#share-label').textContent = t('copied');
        setTimeout(() => { $('#share-label').textContent = t('share'); }, 2500);
      }, () => { /* no clipboard: nothing to do */ });
    };
  }

  loading(done: number, total: number) {
    const el = $('#loading-bar');
    if (el) el.style.width = Math.round((done / total) * 100) + '%';
  }

  ready() { $('#loading').hidden = true; }
}
