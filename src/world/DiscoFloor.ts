import type { BeatEvent } from '../types';
import { COLORS } from '../config/GameConfig';
import { beatPulse01, getTranceFxRuntime } from '../core/TranceFx';

const TILE_SIZE = 32;
const CHUNK_RADIUS = 18;
/** Only tiles near the player get beat flash (rest stay dim — saves work off-screen). */
const BEAT_FLASH_TILE_RADIUS = 15;

/** Tiles per section — panels flash together instead of the whole floor at once. */
const SECTION_TILES = 4;
/** ~1/N sections flash on a subdivided beat; pattern rotates with beatIndex. */
const SECTIONS_PER_FLASH = 3;
/** ~1/N sections on a downbeat (broader pulse, still not the entire floor). */
const DOWNBEAT_SECTIONS_PER_FLASH = 2;

/** Resting tiles stay dark; beat flashes use full neon (LED dance-floor look). */
const REST_COLOR_MIX = 0.24;
const BEAT_FLASH_MIX = 0.5;
const TRIM_COLOR_MIX = 0.5;

/** Classic dance-floor palette — hot pinks, cyans, ambers, purples, etc. */
const DISCO_PALETTE = [
  COLORS.neonPink,
  COLORS.neonYellow,
  COLORS.neonCyan,
  COLORS.enemyShooter,
  COLORS.enemyRunner,
  COLORS.perfect,
  0x0066ff,
  COLORS.miss,
  0xff88cc,
  0x44ffaa,
] as const;

interface DiscoTile {
  rect: Phaser.GameObjects.Rectangle;
  col: number;
  row: number;
  paletteSlot: number;
}

function mixColor(neon: number, mix: number, base = COLORS.bg): number {
  const nr = (neon >> 16) & 0xff;
  const ng = (neon >> 8) & 0xff;
  const nb = neon & 0xff;
  const br = (base >> 16) & 0xff;
  const bg = (base >> 8) & 0xff;
  const bb = base & 0xff;
  const r = Math.round(nr * mix + br * (1 - mix));
  const g = Math.round(ng * mix + bg * (1 - mix));
  const b = Math.round(nb * mix + bb * (1 - mix));
  return (r << 16) | (g << 8) | b;
}

function sectionCoords(col: number, row: number): { secCol: number; secRow: number } {
  return {
    secCol: Math.floor(col / SECTION_TILES),
    secRow: Math.floor(row / SECTION_TILES),
  };
}

/** Whether this tile's panel is part of the current beat's flash wave. */
function isSectionFlashing(
  col: number,
  row: number,
  beatIndex: number,
  isDownbeat: boolean,
): boolean {
  const { secCol, secRow } = sectionCoords(col, row);
  const spread = isDownbeat ? DOWNBEAT_SECTIONS_PER_FLASH : SECTIONS_PER_FLASH;
  return (secCol + secRow + beatIndex) % spread === 0;
}

/**
 * Infinite checkerboard of colored squares that cycle on the beat (survivor arena).
 * Resting state is dim; only a rotating subset of floor sections flash each beat.
 */
export class DiscoFloor {
  private scene: Phaser.Scene;
  private tiles = new Map<string, DiscoTile>();
  private settleTimer?: Phaser.Time.TimerEvent;
  private focusCol = Number.NaN;
  private focusRow = Number.NaN;
  private breathActive = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  /** Continuous soft scale breathe (Trance world breath) — only near the player. */
  updateBreath(phase: number, px: number, py: number): void {
    const trance = getTranceFxRuntime();
    if (!trance.worldBreath) {
      if (this.breathActive) {
        this.resetBreathScale();
        this.breathActive = false;
      }
      return;
    }
    this.breathActive = true;
    const pulse = beatPulse01(phase);
    const scale = 1 + pulse * 0.018 * trance.intensity;
    const fCol = Math.floor(px / TILE_SIZE);
    const fRow = Math.floor(py / TILE_SIZE);
    for (const tile of this.tiles.values()) {
      if (!tile.rect.active) continue;
      const near =
        Math.abs(tile.col - fCol) <= BEAT_FLASH_TILE_RADIUS
        && Math.abs(tile.row - fRow) <= BEAT_FLASH_TILE_RADIUS;
      if (!near) continue;
      // Don't fight an active beat flash — settleTimer owns flash scale.
      if (this.settleTimer) continue;
      tile.rect.setScale(scale);
    }
  }

  private resetBreathScale(): void {
    for (const tile of this.tiles.values()) {
      if (tile.rect.active) tile.rect.setScale(1);
    }
  }

  updateAround(px: number, py: number): void {
    const centerCol = Math.floor(px / TILE_SIZE);
    const centerRow = Math.floor(py / TILE_SIZE);
    if (centerCol === this.focusCol && centerRow === this.focusRow && this.tiles.size > 0) return;
    this.focusCol = centerCol;
    this.focusRow = centerRow;
    const keep = new Set<string>();

    for (let row = centerRow - CHUNK_RADIUS; row <= centerRow + CHUNK_RADIUS; row++) {
      for (let col = centerCol - CHUNK_RADIUS; col <= centerCol + CHUNK_RADIUS; col++) {
        const key = `${col},${row}`;
        keep.add(key);
        if (this.tiles.has(key)) continue;

        const x = col * TILE_SIZE + TILE_SIZE / 2;
        const y = row * TILE_SIZE + TILE_SIZE / 2;
        const checker = (row + col) % 2;
        const paletteSlot = (col + row + checker * 3) % DISCO_PALETTE.length;
        const neon = DISCO_PALETTE[paletteSlot];

        const rect = this.scene.add
          .rectangle(x, y, TILE_SIZE - 2, TILE_SIZE - 2, mixColor(neon, REST_COLOR_MIX), 1)
          .setDepth(-2)
          .setStrokeStyle(1, mixColor(neon, TRIM_COLOR_MIX), 0.55);

        this.tiles.set(key, { rect, col, row, paletteSlot });
      }
    }

    for (const [key, tile] of this.tiles) {
      if (keep.has(key)) continue;
      tile.rect.destroy();
      this.tiles.delete(key);
    }
  }

  onBeat(event: BeatEvent, px?: number, py?: number): void {
    const trance = getTranceFxRuntime();
    const flashBoost = trance.colorPhase ? 1 : 0.55;
    const step = event.isDownbeat ? 2 : 1;
    const flashMs = event.isDownbeat ? 110 : 70;
    const fCol = px != null ? Math.floor(px / TILE_SIZE) : this.focusCol;
    const fRow = py != null ? Math.floor(py / TILE_SIZE) : this.focusRow;

    this.settleTimer?.remove(false);

    for (const tile of this.tiles.values()) {
      if (!tile.rect.active) continue;

      const nearPlayer =
        !Number.isFinite(fCol) ||
        (Math.abs(tile.col - fCol) <= BEAT_FLASH_TILE_RADIUS &&
          Math.abs(tile.row - fRow) <= BEAT_FLASH_TILE_RADIUS);

      const neon = DISCO_PALETTE[tile.paletteSlot];

      if (!nearPlayer) {
        tile.rect.setFillStyle(mixColor(neon, REST_COLOR_MIX));
        tile.rect.setStrokeStyle(1, mixColor(neon, TRIM_COLOR_MIX), 0.55);
        tile.rect.setScale(1);
        continue;
      }

      const shouldFlash = isSectionFlashing(tile.col, tile.row, event.beatIndex, event.isDownbeat);

      if (!shouldFlash) {
        if (event.isDownbeat && (tile.col + tile.row + event.beatIndex) % 6 === 0) {
          tile.paletteSlot = (tile.paletteSlot + 1) % DISCO_PALETTE.length;
        }
        const restNeon = DISCO_PALETTE[tile.paletteSlot];
        tile.rect.setFillStyle(mixColor(restNeon, REST_COLOR_MIX));
        tile.rect.setStrokeStyle(1, mixColor(restNeon, TRIM_COLOR_MIX), 0.55);
        tile.rect.setScale(1);
        continue;
      }

      tile.paletteSlot = (tile.paletteSlot + step + tile.col + tile.row) % DISCO_PALETTE.length;
      const flashNeon = DISCO_PALETTE[tile.paletteSlot];
      const accentNeon = DISCO_PALETTE[(tile.paletteSlot + 1) % DISCO_PALETTE.length];

      if (event.isDownbeat) {
        tile.rect.setFillStyle(mixColor(flashNeon, (BEAT_FLASH_MIX + 0.12) * flashBoost));
        tile.rect.setStrokeStyle(2, mixColor(accentNeon, TRIM_COLOR_MIX + 0.2), 0.65);
        tile.rect.setScale(1.04);
      } else {
        tile.rect.setFillStyle(mixColor(flashNeon, BEAT_FLASH_MIX * flashBoost));
        tile.rect.setStrokeStyle(1, mixColor(accentNeon, TRIM_COLOR_MIX + 0.1), 0.7);
        tile.rect.setScale(1.02);
      }
    }

    this.settleTimer = this.scene.time.delayedCall(flashMs, () => this.settleTiles(fCol, fRow));
  }

  private settleTiles(fCol?: number, fRow?: number): void {
    this.settleTimer = undefined;
    for (const tile of this.tiles.values()) {
      if (!tile.rect.active) continue;
      const nearPlayer =
        fCol == null ||
        fRow == null ||
        (Math.abs(tile.col - fCol) <= BEAT_FLASH_TILE_RADIUS &&
          Math.abs(tile.row - fRow) <= BEAT_FLASH_TILE_RADIUS);
      if (!nearPlayer) continue;
      const neon = DISCO_PALETTE[tile.paletteSlot];
      tile.rect.setFillStyle(mixColor(neon, REST_COLOR_MIX));
      tile.rect.setScale(1);
      tile.rect.setStrokeStyle(1, mixColor(neon, TRIM_COLOR_MIX), 0.55);
    }
  }

  destroy(): void {
    this.settleTimer?.remove(false);
    for (const tile of this.tiles.values()) tile.rect.destroy();
    this.tiles.clear();
  }
}
