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
}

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
  patrols: Record<string, Cell[]>;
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
}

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
  };
  neutralActors: string[];
  ui: Record<'select' | 'end_turn' | 'restart' | 'escape' | 'capture' | 'timeout' | 'locked' | 'goal', string>;
}

export type ModelManifest = Record<string, { file: string; triangles: number; clips: Record<string, number> }>;
export type AudioManifest = Record<string, { wav: string; mp3: string; seconds: number; gain: number; loop: boolean }>;
