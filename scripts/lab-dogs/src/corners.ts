// Message boards: the scent corners on Rustaveli (with their own old mark), every plane tree, the two Sololaki
// trees (with marks of mine pinned on top, src/pinned.ts). A board
// shows what players have left there (served by lib/lab-dogs-corners.js) and a form to leave a mark. A player introduces themselves once:
// the server answers with a token, kept here in localStorage with the name.
import { t, type StringKey } from './i18n';
import { pinned } from './pinned';

// On a bare localhost the site's routes are mounted under /dimazvali (app.js); elsewhere at the root.
const API = (['localhost', '127.0.0.1'].includes(location.hostname) ? '/dimazvali' : '') + '/lab/dogs/api/';
const AUTHOR_KEY = 'dogs.author';
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

interface Mark { id: string; name: string; text: string; at: number }
interface Author { token: string; name: string }

function author(): Author | null {
  try {
    const a = JSON.parse(localStorage.getItem(AUTHOR_KEY) || 'null') as Author | null;
    return a && typeof a.token === 'string' && typeof a.name === 'string' ? a : null;
  } catch { return null; }
}

async function call(path: string, body?: unknown) {
  const r = await fetch(API + path, body === undefined ? { cache: 'no-store' }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({})) as { error?: string; marks?: Mark[]; token?: string; name?: string };
  if (!r.ok) throw new Error(data.error || 'fail');
  return data;
}

const ERRORS = ['name', 'link', 'empty', 'rate', 'token'];

/** Tell the server a mission started (it sends me a Telegram alert, deduped per device): a random id per device
 *  and the count of starts on it, both in localStorage. Fire and forget. */
export function reportStart(mission: string, lang: string, resumed: boolean) {
  let deviceId = '', plays = 0;
  try {
    deviceId = localStorage.getItem('dogs.device') || '';
    if (!deviceId) { deviceId = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('dogs.device', deviceId); }
    plays = (Number(localStorage.getItem('dogs.plays')) || 0) + (resumed ? 0 : 1);
    localStorage.setItem('dogs.plays', String(plays));
  } catch { /* storage off */ }
  void fetch(API + 'start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
    body: JSON.stringify({ mission, lang, resumed, deviceId, plays }) }).catch(() => { /* offline */ });
}

/** Which boards have marks, and how many (for the signs over trees). */
export async function markedBoards(): Promise<Record<string, number>> {
  try { return ((await call('marked')) as { counts?: Record<string, number> }).counts ?? {}; } catch { return {}; }
}

export class Corners {
  private id = '';
  private sending = false;

  /** onPosted: a mark was left on a board, which now has n marks. */
  constructor(private onPosted: (id: string, n: number) => void = () => {}) {
    $('corner-close').addEventListener('click', () => this.close());
    $('corner-dialog').addEventListener('click', (e) => { if (e.target === e.currentTarget) this.close(); });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.isOpen) this.close(); });
    $('corner-form').addEventListener('submit', (e) => { e.preventDefault(); void this.send(); });
  }

  get isOpen() { return !$('corner-dialog').hidden; }

  /** Open a board: its id on the server, its title and, for a scent corner, its own old mark. */
  async open(id: string, title: string, line: string | null) {
    this.id = id;
    $('corner-title').textContent = title;
    const pin = pinned(id), local = $('corner-local');
    local.textContent = line ?? pin?.text ?? '';
    if (pin) {
      const a = document.createElement('a');
      a.href = pin.href; a.target = '_blank'; a.rel = 'noopener';
      a.className = 'corner-link';
      a.textContent = pin.link + ' →';
      local.append(' ', a);
    }
    (local.parentElement as HTMLElement).hidden = !local.textContent;
    $('corner-marks').replaceChildren();
    $('corner-error').textContent = '';
    this.status(t('cornerLoading'));
    this.who();
    $('corner-dialog').hidden = false;
    try {
      const r = await call('corner?id=' + encodeURIComponent(id));
      if (this.id === id) this.show(r.marks ?? []);
    } catch {
      if (this.id === id) this.status(t('cornerOffline'));
    }
  }

  close() { $('corner-dialog').hidden = true; this.id = ''; }

  private status(text: string) { $('corner-status').textContent = text; }

  /** Whether the form asks for a name or says who is writing. */
  private who() {
    const a = author();
    $('corner-name-row').hidden = !!a;
    $('corner-you').hidden = !a;
    if (a) $('corner-you').textContent = t('cornerYou', { name: a.name });
  }

  private show(marks: Mark[]) {
    const list = $('corner-marks');
    list.replaceChildren(...marks.map((m) => {
      const li = document.createElement('li');
      const b = document.createElement('b');
      b.textContent = m.name;
      const time = document.createElement('time');
      time.dateTime = new Date(m.at).toISOString();
      time.textContent = new Date(m.at).toLocaleDateString(document.documentElement.lang, { day: 'numeric', month: 'short' });
      li.append(b, ' ', time, document.createElement('br'), m.text);
      return li;
    }));
    this.status(marks.length ? '' : t('cornerEmpty'));
    list.scrollTop = list.scrollHeight;
  }

  private async send() {
    if (this.sending || !this.id) return;
    const err = $('corner-error');
    const text = ($('corner-text') as HTMLTextAreaElement).value.trim();
    err.textContent = '';
    this.sending = true;
    try {
      let a = author();
      if (!a) {
        const r = await call('hello', { name: ($('corner-name') as HTMLInputElement).value });
        a = { token: r.token as string, name: r.name as string };
        try { localStorage.setItem(AUTHOR_KEY, JSON.stringify(a)); } catch { /* storage off: introduce again next time */ }
        this.who();
      }
      const r = await call('post', { token: a.token, corner: this.id, text });
      ($('corner-text') as HTMLTextAreaElement).value = '';
      this.show(r.marks ?? []);
      this.onPosted(this.id, (r.marks ?? []).length);
    } catch (e) {
      const code = (e as Error).message;
      if (code === 'token') { try { localStorage.removeItem(AUTHOR_KEY); } catch { /* ignore */ } this.who(); }
      err.textContent = t((ERRORS.includes(code) ? 'cornerErr_' + code : 'cornerErr_fail') as StringKey);
    } finally {
      this.sending = false;
    }
  }
}
