import type { LevelDefinition, ResolvedLevelDefinition } from '../types';
import { SongRegistry } from './SongRegistry';
import { resolveLevel } from './LevelResolver';

import level01 from '../data/levels/level_01.json';
import level02 from '../data/levels/level_02.json';
import level03 from '../data/levels/level_03.json';
import level04 from '../data/levels/level_04.json';
import level05 from '../data/levels/level_05.json';
import endlessArena from '../data/levels/endless_arena.json';
import woodHouse from '../data/levels/wood_house.json';
import tutorial from '../data/levels/tutorial.json';

const RAW_LEVELS: LevelDefinition[] = [
  level01 as LevelDefinition,
  level02 as LevelDefinition,
  level03 as LevelDefinition,
  level04 as LevelDefinition,
  level05 as LevelDefinition,
  endlessArena as LevelDefinition,
  woodHouse as LevelDefinition,
  tutorial as LevelDefinition,
];

const LEVELS = new Map<string, ResolvedLevelDefinition>(
  RAW_LEVELS.map((l) => [l.id, resolveLevel(l)]),
);

export class LevelLoader {
  static get(id: string): ResolvedLevelDefinition {
    const level = LEVELS.get(id);
    if (!level) throw new Error(`Unknown level: ${id}`);
    return level;
  }

  static getAll(): ResolvedLevelDefinition[] {
    return [...LEVELS.values()];
  }

  static register(level: LevelDefinition): void {
    LEVELS.set(level.id, resolveLevel(level));
  }

  static getSongForLevel(levelId: string) {
    const level = this.get(levelId);
    return SongRegistry.get(level.songId);
  }
}
