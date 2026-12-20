/** Seeded RNG for reproducible level layouts */
import { TILE_FLOOR, TILE_GLASS, TILE_WALL } from '../config/MapTiles';

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function carveRect(
  map: number[][],
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  for (let row = y; row < y + h && row < map.length; row++) {
    for (let col = x; col < x + w && col < map[0].length; col++) {
      if (row > 0 && row < map.length - 1 && col > 0 && col < map[0].length - 1) {
        map[row][col] = 0;
      }
    }
  }
}

/**
 * Generates a long facility-style map: main corridor with rooms, branches, and cover.
 */
export function generateFacilityMap(
  cols: number,
  rows: number,
  seed = 42,
): number[][] {
  const rng = seededRandom(seed);
  const map: number[][] = Array.from({ length: rows }, () => Array(cols).fill(1));

  const mid = Math.floor(rows / 2);

  for (let c = 1; c < cols - 1; c++) {
    for (let dr = -1; dr <= 1; dr++) {
      map[mid + dr][c] = 0;
    }
  }

  const lower = mid + 6;
  if (lower + 1 < rows - 2) {
    for (let c = 4; c < cols - 4; c++) {
      if (c % 14 !== 0) {
        map[lower][c] = 0;
        map[lower + 1][c] = 0;
      }
    }
    for (let c = 10; c < cols - 6; c += 18) {
      for (let row = mid + 2; row <= lower; row++) {
        map[row][c] = 0;
        map[row][c + 1] = 0;
      }
    }
  }

  for (let c = 6; c < cols - 8; c += 9) {
    const above = rng() > 0.45;
    const roomW = 5 + Math.floor(rng() * 3);
    const roomH = 4 + Math.floor(rng() * 3);
    const roomX = c;
    const roomY = above ? mid - roomH - 3 : mid + 4;

    carveRect(map, roomX, roomY, roomW, roomH);

    const doorRow = above ? roomY + roomH : roomY - 1;
    if (doorRow > 0 && doorRow < rows - 1) {
      map[doorRow][roomX + Math.floor(roomW / 2)] = 0;
    }

    if (rng() > 0.55 && roomW > 4 && roomH > 3) {
      map[roomY + 1][roomX + 2] = TILE_GLASS;
    }
  }

  for (let c = 14; c < cols - 10; c += 16) {
    const choke = Math.floor(rng() * 2);
    map[mid - 1][c + choke] = TILE_GLASS;
    map[mid + 1][c + choke] = TILE_GLASS;
  }

  placeGlassPanels(map, rng);

  carveRect(map, 1, mid - 2, 5, 5);
  carveRect(map, cols - 7, mid - 3, 6, 7);

  return map;
}

function placeGlassPanels(map: number[][], rng: () => number): void {
  const rows = map.length;
  const cols = map[0].length;

  for (let row = 1; row < rows - 1; row++) {
    for (let col = 1; col < cols - 1; col++) {
      if (map[row][col] !== TILE_WALL) continue;

      const openHoriz =
        map[row][col - 1] === TILE_FLOOR && map[row][col + 1] === TILE_FLOOR;
      const openVert =
        map[row - 1][col] === TILE_FLOOR && map[row + 1][col] === TILE_FLOOR;

      if ((openHoriz || openVert) && rng() < 0.28) {
        map[row][col] = TILE_GLASS;
      }
    }
  }
}

export function tileToPixel(
  col: number,
  row: number,
  tileSize: number,
): { x: number; y: number } {
  return {
    x: col * tileSize + tileSize / 2,
    y: row * tileSize + tileSize / 2,
  };
}

export function findOpenTiles(map: number[][]): { col: number; row: number }[] {
  const open: { col: number; row: number }[] = [];
  map.forEach((row, rowIdx) => {
    row.forEach((cell, colIdx) => {
      if (cell === TILE_FLOOR) open.push({ col: colIdx, row: rowIdx });
    });
  });
  return open;
}
