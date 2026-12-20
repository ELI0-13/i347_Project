import type { BeatEnvironment } from '../core/BeatEnvironment';

const TILE_SIZE = 32;
const CHUNK_RADIUS = 20;

/** Checkerboard floor tiles around the player — no walls. */
export class InfiniteFlatFloor {
  private beatEnvironment: BeatEnvironment;
  private tiles = new Map<string, Phaser.GameObjects.Image>();

  constructor(beatEnvironment: BeatEnvironment) {
    this.beatEnvironment = beatEnvironment;
  }

  updateAround(px: number, py: number): void {
    const centerCol = Math.floor(px / TILE_SIZE);
    const centerRow = Math.floor(py / TILE_SIZE);
    const keep = new Set<string>();

    for (let row = centerRow - CHUNK_RADIUS; row <= centerRow + CHUNK_RADIUS; row++) {
      for (let col = centerCol - CHUNK_RADIUS; col <= centerCol + CHUNK_RADIUS; col++) {
        const key = `${col},${row}`;
        keep.add(key);
        if (this.tiles.has(key)) continue;

        const x = col * TILE_SIZE + TILE_SIZE / 2;
        const y = row * TILE_SIZE + TILE_SIZE / 2;
        const alt = (row + col) % 2 === 1;
        const tile = this.beatEnvironment.addFloorTile(x, y, TILE_SIZE, alt);
        this.tiles.set(key, tile);
      }
    }

    for (const [key, img] of this.tiles) {
      if (keep.has(key)) continue;
      img.destroy();
      this.tiles.delete(key);
    }
  }

  destroy(): void {
    for (const img of this.tiles.values()) img.destroy();
    this.tiles.clear();
  }
}
