// Loads the kit: two manifests, the level, the rules, one GLB per model key (cached) and the SVG icons.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { AudioManifest, Level, ModelManifest, Rules } from './data';

export const ICONS = ['alert', 'ap', 'bark', 'end_turn', 'exit', 'eye', 'help', 'lock', 'restart', 'run', 'sniff', 'walk'] as const;
export type IconName = (typeof ICONS)[number];

export interface Kit {
  level: Level;
  rules: Rules;
  models: ModelManifest;
  audio: AudioManifest;
  gltf: Map<string, GLTF>;
  icons: Record<IconName, string>;
}

async function json<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ': ' + r.status);
  return r.json() as Promise<T>;
}

async function text(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ': ' + r.status);
  return r.text();
}

export async function loadKit(base: string, onProgress: (done: number, total: number) => void): Promise<Kit> {
  const [level, rules, models, audio] = await Promise.all([
    json<Level>(base + 'design/sololaki.json'),
    json<Rules>(base + 'design/rules.json'),
    json<ModelManifest>(base + 'models.json'),
    json<AudioManifest>(base + 'audio.json'),
  ]);
  // Only the models this level uses.
  const keys = [...new Set([...level.instances.map((i) => i.model), ...level.actors.map((a) => a.model)])];
  const loader = new GLTFLoader();
  const gltf = new Map<string, GLTF>();
  let done = 0;
  const total = keys.length + ICONS.length;
  const tick = () => onProgress(++done, total);
  const iconList = await Promise.all(ICONS.map(async (n) => { const t = await text(base + 'ui/' + n + '.svg'); tick(); return [n, t] as const; }));
  await Promise.all(keys.map(async (k) => {
    const m = models[k];
    if (!m) throw new Error('models.json has no ' + k);
    const g = await loader.loadAsync(base + m.file);
    g.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true; }
    });
    gltf.set(k, g);
    tick();
  }));
  return { level, rules, models, audio, gltf, icons: Object.fromEntries(iconList) as Record<IconName, string> };
}
