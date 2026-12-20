import { TILE_FLOOR, TILE_GLASS, TILE_WALL } from '../config/MapTiles';
import type { BeatEnvironment } from '../core/BeatEnvironment';
import { buildMapTiles } from './MapBuilder';
const CHUNK_TILES = 16;
const LOAD_RADIUS = 2;

function chunkSeed(cx: number, cy: number): number {
  return ((cx * 73856093) ^ (cy * 19349663)) >>> 0;
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

export interface ChunkCoord {
  cx: number;
  cy: number;
}

interface LoadedChunk {
  cx: number;
  cy: number;
  map: number[][];
  floors: Phaser.GameObjects.Image[];
  walls: Phaser.Physics.Arcade.Sprite[];
}

export class ChunkWorld {
  private scene: Phaser.Scene;
  private tileSize: number;
  private walls: Phaser.Physics.Arcade.StaticGroup;
  private glass: Phaser.Physics.Arcade.StaticGroup;
  private beatEnvironment: BeatEnvironment;
  private loaded = new Map<string, LoadedChunk>();
  private exploredChunks = new Set<string>();

  readonly chunkTiles = CHUNK_TILES;

  constructor(
    scene: Phaser.Scene,
    tileSize: number,
    walls: Phaser.Physics.Arcade.StaticGroup,
    glass: Phaser.Physics.Arcade.StaticGroup,
    beatEnvironment: BeatEnvironment,
  ) {
    this.scene = scene;
    this.tileSize = tileSize;
    this.walls = walls;
    this.glass = glass;
    this.beatEnvironment = beatEnvironment;
  }

  clearTile(worldCol: number, worldRow: number): void {
    const cx = Math.floor(worldCol / CHUNK_TILES);
    const cy = Math.floor(worldRow / CHUNK_TILES);
    const chunk = this.loaded.get(this.key(cx, cy));
    if (!chunk) return;
    const localCol = ((worldCol % CHUNK_TILES) + CHUNK_TILES) % CHUNK_TILES;
    const localRow = ((worldRow % CHUNK_TILES) + CHUNK_TILES) % CHUNK_TILES;
    if (chunk.map[localRow]?.[localCol] === TILE_GLASS) {
      chunk.map[localRow][localCol] = TILE_FLOOR;
    }
  }

  get exploredCount(): number {
    return this.exploredChunks.size;
  }

  worldToChunk(x: number, y: number): ChunkCoord {
    const ts = this.tileSize;
    const cols = CHUNK_TILES;
    return {
      cx: Math.floor(x / (cols * ts)),
      cy: Math.floor(y / (cols * ts)),
    };
  }

  updateAround(x: number, y: number): void {
    const { cx, cy } = this.worldToChunk(x, y);
    for (let dy = -LOAD_RADIUS; dy <= LOAD_RADIUS; dy++) {
      for (let dx = -LOAD_RADIUS; dx <= LOAD_RADIUS; dx++) {
        this.loadChunk(cx + dx, cy + dy);
      }
    }
    this.unloadDistant(cx, cy);
  }

  getOpenWorldPositions(minDistFrom?: { x: number; y: number }, minDist = 0): { x: number; y: number }[] {
    const open: { x: number; y: number }[] = [];
    const ts = this.tileSize;

    for (const chunk of this.loaded.values()) {
      chunk.map.forEach((row, rowIdx) => {
        row.forEach((cell, colIdx) => {
          if (cell !== TILE_FLOOR) return;
          const x = chunk.cx * CHUNK_TILES * ts + colIdx * ts + ts / 2;
          const y = chunk.cy * CHUNK_TILES * ts + rowIdx * ts + ts / 2;
          if (
            minDistFrom &&
            Phaser.Math.Distance.Between(x, y, minDistFrom.x, minDistFrom.y) < minDist
          ) {
            return;
          }
          open.push({ x, y });
        });
      });
    }
    return open;
  }

  private key(cx: number, cy: number): string {
    return `${cx},${cy}`;
  }

  private loadChunk(cx: number, cy: number): void {
    const k = this.key(cx, cy);
    if (this.loaded.has(k)) return;

    const map = this.generateChunk(cx, cy);
    const built = this.buildChunkTiles(cx, cy, map);
    this.loaded.set(k, { cx, cy, map, floors: built.floors, walls: built.walls });
    this.exploredChunks.add(k);
  }

  private unloadDistant(pcx: number, pcy: number): void {
    const toRemove: string[] = [];
    for (const k of this.loaded.keys()) {
      const chunk = this.loaded.get(k)!;
      if (
        Math.abs(chunk.cx - pcx) > LOAD_RADIUS + 1 ||
        Math.abs(chunk.cy - pcy) > LOAD_RADIUS + 1
      ) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      const chunk = this.loaded.get(k);
      if (!chunk) continue;
      for (const tile of chunk.floors) {
        this.beatEnvironment.removeFloorTile(tile);
        tile.destroy();
      }
      for (const wall of chunk.walls) {
        this.beatEnvironment.removeWall(wall);
        wall.destroy();
      }
      this.loaded.delete(k);
    }
  }

  private generateChunk(cx: number, cy: number): number[][] {
    const S = CHUNK_TILES;
    const rng = seededRandom(chunkSeed(cx, cy));
    const map: number[][] = Array.from({ length: S }, () => Array(S).fill(0));

    for (let row = 1; row < S - 1; row++) {
      for (let col = 1; col < S - 1; col++) {
        if (rng() < 0.11) map[row][col] = TILE_WALL;
      }
    }

    for (let i = 0; i < S; i++) {
      if (i !== 8) {
        map[0][i] = TILE_WALL;
        map[S - 1][i] = TILE_WALL;
        map[i][0] = TILE_WALL;
        map[i][S - 1] = TILE_WALL;
      }
    }

    map[0][8] = TILE_FLOOR;
    map[S - 1][8] = TILE_FLOOR;
    map[8][0] = TILE_FLOOR;
    map[8][S - 1] = TILE_FLOOR;

    if (rng() > 0.5) {
      const hr = 4 + Math.floor(rng() * 3);
      const hc = 4 + Math.floor(rng() * 3);
      for (let row = hr; row < hr + 3 && row < S - 1; row++) {
        for (let col = hc; col < hc + 4 && col < S - 1; col++) {
          map[row][col] = TILE_FLOOR;
        }
      }
    }

    for (let row = 1; row < S - 1; row++) {
      for (let col = 1; col < S - 1; col++) {
        if (map[row][col] !== TILE_WALL) continue;
        const openHoriz =
          map[row][col - 1] === TILE_FLOOR && map[row][col + 1] === TILE_FLOOR;
        const openVert =
          map[row - 1][col] === TILE_FLOOR && map[row + 1][col] === TILE_FLOOR;
        if ((openHoriz || openVert) && rng() < 0.22) {
          map[row][col] = TILE_GLASS;
        }
      }
    }

    return map;
  }

  private buildChunkTiles(cx: number, cy: number, map: number[][]) {
    const originCol = cx * CHUNK_TILES;
    const originRow = cy * CHUNK_TILES;
    return buildMapTiles(
      this.scene,
      map,
      this.tileSize,
      this.beatEnvironment,
      this.walls,
      this.glass,
      originCol,
      originRow,
    );
  }
}
