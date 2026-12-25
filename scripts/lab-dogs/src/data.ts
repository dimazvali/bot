// Shapes of the kit's JSON files (design/sololaki.json, design/rules.json, models.json, audio.json).

/** [x, z]: x grows east, z grows south, [0,0] is the north-west cell. */
export type Cell = [number, number];

export interface Instance {
  id: string;
  model: string;
  position: [number, number, number];
  yawDeg: number;
  rect?: [number, number, number, number];
  blocksSight?: boolean;
  /** Uniform scale (city levels). */
  scale?: number;
  /** City levels: ground tiles and merged surrounding buildings, drawn through the fog shader. */
  terrain?: boolean;
  urban?: boolean;
}

/** A two-way underground passage: the dogs hop between its two cells. */
export interface Link { label: string; cells: [Cell, Cell]; cost: number }

export interface Landmark { id: string; label: string; cell: Cell; span: number; az: number }

export interface ActorSpec { id: string; model: string; cell: Cell; yawDeg: number }

export interface Level {
  columns: number;
  rows: number;
  cellMeters: number;
  /** grid[z][x]: 0 free, 1 blocks movement only, 2 blocks movement and sight. */
  grid: number[][];
  instances: Instance[];
  actors: ActorSpec[];
  exits: { id: string; cells: Cell[] }[];
  /** Relief (Lisi): ground height at each cell corner, (rows + 1) × (columns + 1), in world units. */
  heights?: number[][];
  patrols: Record<string, Cell[]>;
  id?: string;
  links?: Link[];
  landmarks?: Landmark[];
  /** Linear indices z × columns + x by surface kind, for the minimap. */
  surface?: Record<string, number[]>;
  attribution?: string;
}

export interface DogRules { label: string; color: string; portrait: string; special: 'sniff' | 'help' | 'bark' }

export interface ActionRules {
  label: string;
  cost: number;
  cells?: number;
  noise?: number;
  clip?: string;
  audio?: string;
  target?: string;
  range?: number;
  usesPerRound?: number;
  usesPerMission?: number;
  forecastRounds?: number;
  /** Sniff: extra fog radius for Bublik until the patrols move. */
  boost?: number;
  /** Sniff: show the forecast only for what the pack can see. */
  forecastVisibleOnly?: boolean;
}

export interface FogRules { radii: Record<string, number>; boost: number }

export interface Rules {
  version: number;
  title: string;
  rounds: number;
  apPerDog: number;
  neighbors: number;
  exitRules: Record<string, 'open' | 'requiresHelp'>;
  dogs: Record<string, DogRules>;
  actions: Record<'walk' | 'run' | 'sniff' | 'help' | 'bark', ActionRules>;
  guards: {
    patrolSteps: number;
    investigateSteps: number;
    chaseSteps: number;
    viewRadius: number;
    viewAngleDeg: number;
    captureManhattan: number;
    memoryRounds: number;
    /** An officer who spots a dog radios the others within this many cells (Manhattan). */
    radio?: number;
  };
  neutralActors: string[];
  fog?: FogRules;
  /** AP for an underground passage. */
  linkCost?: number;
  ui: Record<'select' | 'end_turn' | 'restart' | 'escape' | 'capture' | 'timeout' | 'locked' | 'goal', string>;
}

export type ModelManifest = Record<string, { file: string; triangles: number; clips: Record<string, number> }>;
export type AudioManifest = Record<string, { wav: string; mp3: string; seconds: number; gain: number; loop: boolean }>;
