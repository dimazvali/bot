// WebAudio: the yard loop on its own quiet channel, short sounds on another, one master mute.
// Nothing starts until the player's first action (browsers require a gesture anyway).
import type { AudioManifest } from './data';

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private ambience!: GainNode;
  private sfx!: GainNode;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private yard: AudioBufferSourceNode | null = null;
  private loops = new Map<string, { src: AudioBufferSourceNode; gain: GainNode }>();
  muted = false;

  constructor(private base: string, private manifest: AudioManifest) {
    try { this.muted = localStorage.getItem('dogs.muted') === '1'; } catch { /* private mode */ }
  }

  /** Call from a user gesture. Creates the context and starts the yard once per page. */
  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(this.ctx.destination);
      this.ambience = this.ctx.createGain();
      this.ambience.gain.value = 0;
      this.ambience.connect(this.master);
      this.sfx = this.ctx.createGain();
      this.sfx.connect(this.master);
      this.startYard();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private load(name: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(name);
    if (!p && this.ctx) {
      const m = this.manifest[name];
      const ctx = this.ctx;
      // The long loop is WAV (gapless); the short sounds are fine as MP3.
      const url = this.base + (m.loop ? m.wav : m.mp3);
      p = fetch(url).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).catch(() => null);
      this.buffers.set(name, p);
    }
    return p ?? Promise.resolve(null);
  }

  private async startYard() {
    if (this.yard || !this.ctx) return;
    const buf = await this.load('yard');
    if (!buf || this.yard || !this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(this.ambience);
    src.start();
    this.yard = src;
    // Start as a quiet bed and rise to the manifest's level.
    const g = this.manifest.yard.gain;
    const t = this.ctx.currentTime;
    this.ambience.gain.setValueAtTime(0, t);
    this.ambience.gain.linearRampToValueAtTime(g * 0.35, t + 2);
    this.ambience.gain.linearRampToValueAtTime(g, t + 12);
  }

  async play(name: string) {
    if (!this.ctx || !this.manifest[name]) return;
    const buf = await this.load(name);
    if (!buf || !this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = this.manifest[name].gain;
    src.connect(g).connect(this.sfx);
    src.start();
  }

  /** Paws during a move: one looping source for the whole path, never restarted per cell. */
  async startLoop(name: string) {
    if (!this.ctx || this.loops.has(name)) return;
    const buf = await this.load(name);
    if (!buf || !this.ctx || this.loops.has(name)) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = this.ctx.createGain();
    gain.gain.value = this.manifest[name].gain;
    src.connect(gain).connect(this.sfx);
    src.start();
    this.loops.set(name, { src, gain });
  }

  stopLoop(name: string) {
    const l = this.loops.get(name);
    if (!l || !this.ctx) return;
    this.loops.delete(name);
    const t = this.ctx.currentTime;
    l.gain.gain.setValueAtTime(l.gain.gain.value, t);
    l.gain.gain.linearRampToValueAtTime(0, t + 0.12);
    l.src.stop(t + 0.15);
  }

  stopAllLoops() { for (const k of [...this.loops.keys()]) this.stopLoop(k); }

  setMuted(m: boolean) {
    this.muted = m;
    try { localStorage.setItem('dogs.muted', m ? '1' : '0'); } catch { /* ignore */ }
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05);
  }
}
