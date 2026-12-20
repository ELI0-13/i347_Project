/**
 * Export a Phaser Editor scene (.scene) into a Flatlined story level JSON.
 *
 * Usage:
 *   node scripts/export-phaser-editor-level.mjs scenes/Scene-WoodHouse.scene wood_house
 *
 * After export, edit playerSpawn / enemies in src/data/levels/<id>.json.
 * Tile coords: col = x (left→right), row = y (top→bottom), 0-based, 32px cells.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const [scenePath, levelId = 'wood_house'] = process.argv.slice(2);
if (!scenePath) {
  console.error('Usage: node scripts/export-phaser-editor-level.mjs <scene.scene> [levelId]');
  process.exit(1);
}

const scene = JSON.parse(readFileSync(resolve(scenePath), 'utf8'));
const tilemaps = scene.plainObjects?.filter((obj) => obj.type === 'EditableTilemap') ?? [];
if (tilemaps.length === 0) {
  console.error('No EditableTilemap found in scene file.');
  process.exit(1);
}

const tilemap = tilemaps.reduce((best, current) => {
  const bestArea = best.width * best.height;
  const currentArea = current.width * current.height;
  return currentArea > bestArea ? current : best;
});

const tileSize = tilemap.tileWidth ?? 32;
const width = tilemap.width;
const height = tilemap.height;

const FLOOR_LAYER_NAMES = ['layer-floor', 'layer-Big', 'layer-big'];
const COLLISION_LAYER_NAMES = ['layer-collision', 'layer-col2', 'layer-col'];
const MISC_LAYER_NAMES = ['layer-misc', 'layer-decoration', 'layer-deco'];

function findLayer(names) {
  for (const name of names) {
    const layer = tilemap.layers?.find((entry) => entry.name === name);
    if (layer) return layer;
  }
  return undefined;
}

const floorLayer = findLayer(FLOOR_LAYER_NAMES)
  ?? tilemap.layers?.find((layer) => !COLLISION_LAYER_NAMES.includes(layer.name) && !MISC_LAYER_NAMES.includes(layer.name));
const collisionLayer = findLayer(COLLISION_LAYER_NAMES)
  ?? tilemap.layers?.find((layer) => /col/i.test(layer.name));
const miscLayer = findLayer(MISC_LAYER_NAMES);

if (!floorLayer || !collisionLayer) {
  console.error(`Tilemap ${width}x${height} needs a floor layer (${FLOOR_LAYER_NAMES.join(' / ')}) and collision (${COLLISION_LAYER_NAMES.join(' / ')}).`);
  process.exit(1);
}

const floorGids = JSON.parse(floorLayer.data);
const collisionGids = JSON.parse(collisionLayer.data);
const miscGids = miscLayer ? JSON.parse(miscLayer.data) : null;

const collisionTileset = tilemap.tilesets?.find((ts) => ts.name === 'Collision_Tile');
const collisionFirstGid = collisionTileset
  ? 101
  : Math.max(1, ...collisionGids.filter((gid) => gid > 0));

function toRows(flat, cols) {
  const rows = [];
  for (let row = 0; row < flat.length / cols; row++) {
    rows.push(flat.slice(row * cols, row * cols + cols));
  }
  return rows;
}

const floorRows = toRows(floorGids, width);
const collisionRows = toRows(collisionGids, width);
const miscRows = miscGids ? toRows(miscGids, width) : null;

const map = collisionRows.map((row) =>
  row.map((gid) => (gid >= collisionFirstGid ? 1 : 0)),
);

const floorFrames = floorRows.map((row, rowIdx) =>
  row.map((gid, colIdx) => {
    const miscGid = miscRows?.[rowIdx]?.[colIdx] ?? 0;
    const source = miscGid > 0 && miscGid < collisionFirstGid ? miscGid : gid;
    return source > 0 && source < collisionFirstGid ? source - 1 : 0;
  }),
);

const outPath = resolve(`src/data/levels/${levelId}.json`);
let existing = {};
try {
  existing = JSON.parse(readFileSync(outPath, 'utf8'));
} catch {
  // new level
}

const prevMap = existing.map;
const mapResized = prevMap
  && (prevMap.length !== height || prevMap[0]?.length !== width);

function hasFloor(col, row) {
  return (floorFrames[row]?.[col] ?? 0) > 0;
}

function isWalkable(col, row) {
  return map[row]?.[col] === 0 && hasFloor(col, row);
}

function defaultPlayerSpawn() {
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      if (isWalkable(col, row)) return { col, row };
    }
  }
  return { col: 2, row: 2 };
}

const keptEnemies = (existing.enemies ?? []).filter((spawn) => {
  if (spawn.col === undefined || spawn.row === undefined) return false;
  if (!isWalkable(spawn.col, spawn.row)) return false;
  return spawn.patrolPath?.every((point) => {
    if (point.col === undefined || point.row === undefined) return false;
    return isWalkable(point.col, point.row);
  }) ?? true;
});

const prevSpawn = existing.playerSpawn ?? defaultPlayerSpawn();
const playerSpawn = isWalkable(prevSpawn.col ?? 0, prevSpawn.row ?? 0)
  ? prevSpawn
  : defaultPlayerSpawn();

const output = {
  id: levelId,
  name: existing.name ?? levelId.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
  songId: existing.songId ?? 'samurai',
  tileSize,
  width: 0,
  height: 0,
  floorTileset: 'Floor_Wood_Tileset-Sheet',
  wallTileset: 'Collision_Tile',
  map,
  floorFrames,
  playerSpawn,
  enemies: keptEnemies,
};

writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`);
console.log(`Wrote ${outPath} (${width}x${height} tiles from "${tilemap.label ?? 'tilemap'}")`);
const dropped = (existing.enemies?.length ?? 0) - keptEnemies.length;
if (dropped > 0) {
  console.log(`Dropped ${dropped} enemy spawn(s) outside walkable floor.`);
}
if (!isWalkable(prevSpawn.col ?? 0, prevSpawn.row ?? 0)) {
  console.log(`Moved playerSpawn to col ${playerSpawn.col}, row ${playerSpawn.row}.`);
}
console.log('Edit playerSpawn and enemies in that file — Phaser Editor does not place enemies yet.');
