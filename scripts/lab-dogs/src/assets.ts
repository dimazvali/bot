// Loads a mission's kit: manifests, level, rules, icons and the actors' GLBs up front. A yard loads all
// its models at once; a city loads its scenery later, sector by sector (loadModel caches by key).
// Actors, portraits, icons and sounds are shared by all missions and live at the game's root.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { AudioManifest, Level, ModelManifest, Rules } from './data';
import type { Person } from './people';

export const ICONS = ['alert', 'ap', 'bark', 'end_turn', 'exit', 'eye', 'help', 'lock', 'restart', 'run', 'sniff', 'walk'] as const;
export type IconName = (typeof ICONS)[number];

export type MissionId = 'sololaki' | 'lisi' | 'rustaveli';

export interface Mission {
  id: MissionId;
  /** Folder of the mission's own files, relative to the game root. */
  dir: string;
  level: string;
  rules: string;
  kind: 'yard' | 'city';
}

export const MISSIONS: Mission[] = [
  { id: 'sololaki', dir: '', level: 'design/sololaki.json', rules: 'design/rules.json', kind: 'yard' },
  { id: 'lisi', dir: 'lisi/', level: 'design/lisi.json', rules: 'design/rules-lisi.json', kind: 'city' },
  { id: 'rustaveli', dir: 'rustaveli/', level: 'design/rustaveli.json', rules: 'design/rules-rustaveli.json', kind: 'city' },
];

export interface Kit {
  /** The game's root URL (shared actors, portraits, icons). */
  root: string;
  mission: Mission;
  level: Level;
  rules: Rules;
  models: ModelManifest;
  audio: AudioManifest;
  gltf: Map<string, GLTF>;
  icons: Record<IconName, string>;
  loadModel(key: string): Promise<GLTF>;
  /** City: the passers-by figures (models/people at the root), fetched on first use. */
  people(): Promise<People>;
}

export interface People {
  list: Person[];
  bytes: Map<string, ArrayBuffer>;
  parse(glb: ArrayBuffer): Promise<GLTF>;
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

export async function loadKit(root: string, mission: Mission, onProgress: (done: number, total: number) => void): Promise<Kit> {
  const base = root + mission.dir;
  const [level, rules, models, audio] = await Promise.all([
    json<Level>(base + mission.level),
    json<Rules>(base + mission.rules),
    json<ModelManifest>(base + 'models.json'),
    json<AudioManifest>(root + 'audio.json'),
  ]);
  const loader = new GLTFLoader();
  const gltf = new Map<string, GLTF>();
  const pending = new Map<string, Promise<GLTF>>();
  const loadModel = (k: string): Promise<GLTF> => {
    let p = pending.get(k);
    if (p) return p;
    const m = models[k];
    if (!m) return Promise.reject(new Error('models.json has no ' + k));
    // The actors are the same files in every kit: take them from the root.
    const url = (m.file.startsWith('models/actors/') ? root : base) + m.file;
    p = loader.loadAsync(url).then((g) => {
      g.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true; }
      });
      gltf.set(k, g);
      return g;
    });
    pending.set(k, p);
    return p;
  };
  const actorKeys = [...new Set(level.actors.map((a) => a.model))];
  const upFront = mission.kind === 'yard' ? [...new Set([...level.instances.map((i) => i.model), ...actorKeys])] : actorKeys;
  let done = 0;
  const total = upFront.length + ICONS.length;
  const tick = () => onProgress(++done, total);
  const iconList = await Promise.all(ICONS.map(async (n) => { const t = await text(root + 'ui/' + n + '.svg'); tick(); return [n, t] as const; }));
  await Promise.all(upFront.map((k) => loadModel(k).then(tick)));
  let people: Promise<People> | null = null;
  const loadPeople = () => (people ??= (async () => {
    const dir = root + 'models/people/';
    const list = await json<Person[]>(dir + 'people.json');
    const bytes = new Map(await Promise.all(list.map(async (p) => {
      const r = await fetch(dir + p.file);
      if (!r.ok) throw new Error(p.file + ': ' + r.status);
      return [p.id, await r.arrayBuffer()] as const;
    })));
    return { list, bytes, parse: (glb: ArrayBuffer) => loader.parseAsync(glb, '') };
  })());
  return { root, mission, level, rules, models, audio, gltf, icons: Object.fromEntries(iconList) as Record<IconName, string>, loadModel, people: loadPeople };
}
