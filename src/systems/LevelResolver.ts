import type { LevelDefinition, LevelEnemySpawn, ResolvedLevelDefinition } from '../types';
import { generateFacilityMap, tileToPixel } from '../utils/MapGenerator';

function resolvePoint(
  point: { x?: number; y?: number; col?: number; row?: number },
  tileSize: number,
): { x: number; y: number } {
  if (point.col !== undefined && point.row !== undefined) {
    return tileToPixel(point.col, point.row, tileSize);
  }
  return { x: point.x ?? 0, y: point.y ?? 0 };
}

function resolveSpawn(
  spawn: LevelEnemySpawn,
  tileSize: number,
): LevelEnemySpawn & { x: number; y: number } {
  const { x, y } = resolvePoint(spawn, tileSize);
  const patrolPath = spawn.patrolPath?.map((p) => resolvePoint(p, tileSize));
  return { ...spawn, x, y, patrolPath };
}

export function resolveLevel(level: LevelDefinition): ResolvedLevelDefinition {
  const tileSize = level.tileSize;
  let map = level.map;
  let width = level.width;
  let height = level.height;

  if (level.generate) {
    const { cols, rows, seed = 42 } = level.generate;
    map = generateFacilityMap(cols, rows, seed);
    width = cols * tileSize;
    height = rows * tileSize;
  }

  if (!map) {
    throw new Error(`Level ${level.id} has no map or generate config`);
  }

  if (!width || !height) {
    width = map[0].length * tileSize;
    height = map.length * tileSize;
  }

  const playerSpawn = resolvePoint(level.playerSpawn, tileSize);
  const enemies = level.enemies.map((e) => resolveSpawn(e, tileSize));

  return {
    id: level.id,
    name: level.name,
    songId: level.songId,
    tileSize,
    width,
    height,
    map,
    playerSpawn,
    enemies,
    exit: level.exit,
    floorTileset: level.floorTileset,
    floorFrames: level.floorFrames,
    wallTileset: level.wallTileset,
  };
}
