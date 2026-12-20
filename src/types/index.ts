export type EnemyType =
  | 'guard'
  | 'patrol'
  | 'chase'
  | 'shooter'
  | 'runner'
  | 'tank'
  | 'mortar_handler'
  | 'ceo'
  | 'vehicle';

/** Authored tempo / subdivision shifts within a track (Survive + campaign). */
export interface SongBpmSection {
  /** Elapsed song time when this section becomes active (ms). */
  startMs: number;
  bpm: number;
  beatWindowMs?: number;
  subdivisions?: number;
  label?: string;
}

export interface SongDefinition {
  id: string;
  name: string;
  bpm: number;
  audioFile: string;
  beatWindowMs: number;
  offsetMs?: number;
  subdivisions?: number;
  /** Fallback track length in ms when audio duration is unavailable */
  durationMs?: number;
  /** User-imported track (stored in IndexedDB, not bundled assets) */
  custom?: boolean;
  /** Optional dynamic BPM sections — applied by BeatSystem from playback time */
  sections?: SongBpmSection[];
}

export interface LevelEnemySpawn {
  /** Pixel position (used when col/row omitted) */
  x?: number;
  y?: number;
  /** Tile position — resolved to pixels at load time */
  col?: number;
  row?: number;
  type?: EnemyType;
  patrolPath?: { x: number; y: number; col?: number; row?: number }[];
}

export interface LevelGenerateConfig {
  cols: number;
  rows: number;
  seed?: number;
}

export interface LevelDefinition {
  id: string;
  name: string;
  songId: string;
  tileSize: number;
  width: number;
  height: number;
  /** Static tile map — omit when using `generate` */
  map?: number[][];
  /** Procedurally build a long facility layout */
  generate?: LevelGenerateConfig;
  playerSpawn: { x?: number; y?: number; col?: number; row?: number };
  enemies: LevelEnemySpawn[];
  exit?: { x: number; y: number };
  /** Spritesheet key for custom floor tiles (Phaser Editor tilesets). */
  floorTileset?: string;
  /** Spritesheet frame index per map cell (same size as `map`). */
  floorFrames?: number[][];
  /** Spritesheet key for wall collision visuals. */
  wallTileset?: string;
}

export interface ResolvedLevelDefinition extends Omit<LevelDefinition, 'map' | 'generate' | 'playerSpawn' | 'enemies'> {
  map: number[][];
  playerSpawn: { x: number; y: number };
  enemies: (LevelEnemySpawn & { x: number; y: number })[];
}

export interface BeatEvent {
  beatIndex: number;
  timeMs: number;
  isDownbeat: boolean;
}

export type RhythmResult = 'perfect' | 'good' | 'miss';

export interface RhythmCheckResult {
  result: RhythmResult;
  deltaMs: number;
}
