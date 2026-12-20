import type { BeatEnvironment } from '../core/BeatEnvironment';
import { COLORS } from '../config/GameConfig';
import { wallTextureKey } from '../utils/TextureFactory';

export const DUEL_ARENA_W = 1280;
export const DUEL_ARENA_H = 720;
const TILE = 32;
const MARGIN = 48;

export const DUEL_LEFT_SPAWN = { x: MARGIN + 120, y: DUEL_ARENA_H / 2 };
export const DUEL_RIGHT_SPAWN = { x: DUEL_ARENA_W - MARGIN - 120, y: DUEL_ARENA_H / 2 };

/** Axis-aligned cover blocks inside the playable area (center x/y, size in px). */
const COVER_BLOCKS: { x: number; y: number; w: number; h: number }[] = [
  { x: DUEL_ARENA_W / 2, y: DUEL_ARENA_H / 2 - 80, w: TILE * 2, h: TILE * 3 },
  { x: DUEL_ARENA_W / 2, y: DUEL_ARENA_H / 2 + 80, w: TILE * 2, h: TILE * 3 },
  { x: DUEL_ARENA_W / 2 - 200, y: DUEL_ARENA_H / 2, w: TILE * 4, h: TILE },
  { x: DUEL_ARENA_W / 2 + 200, y: DUEL_ARENA_H / 2, w: TILE * 4, h: TILE },
];

function addWallRect(
  scene: Phaser.Scene,
  walls: Phaser.Physics.Arcade.StaticGroup,
  beatEnvironment: BeatEnvironment,
  cx: number,
  cy: number,
  w: number,
  h: number,
): void {
  const wall = walls.create(cx, cy, wallTextureKey(scene)) as Phaser.Physics.Arcade.Sprite;
  wall.setDisplaySize(w, h);
  wall.setTint(COLORS.wall);
  wall.refreshBody();
  beatEnvironment.registerWall(wall);
}

function fillWallStrip(
  scene: Phaser.Scene,
  walls: Phaser.Physics.Arcade.StaticGroup,
  beatEnvironment: BeatEnvironment,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): void {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);

  for (let x = minX; x <= maxX; x += TILE) {
    for (let y = minY; y <= maxY; y += TILE) {
      addWallRect(scene, walls, beatEnvironment, x, y, TILE, TILE);
    }
  }
}

/** Fixed square duel arena — disco floor is handled separately; walls are hand-placed. */
export function buildDuelArena(
  scene: Phaser.Scene,
  walls: Phaser.Physics.Arcade.StaticGroup,
  beatEnvironment: BeatEnvironment,
): void {
  const left = MARGIN;
  const right = DUEL_ARENA_W - MARGIN;
  const top = MARGIN;
  const bottom = DUEL_ARENA_H - MARGIN;

  fillWallStrip(scene, walls, beatEnvironment, left, top, right, top);
  fillWallStrip(scene, walls, beatEnvironment, left, bottom, right, bottom);
  fillWallStrip(scene, walls, beatEnvironment, left, top + TILE, left, bottom - TILE);
  fillWallStrip(scene, walls, beatEnvironment, right, top + TILE, right, bottom - TILE);

  for (const block of COVER_BLOCKS) {
    addWallRect(scene, walls, beatEnvironment, block.x, block.y, block.w, block.h);
  }
}

export function getDuelPlayBounds(): Phaser.Geom.Rectangle {
  return new Phaser.Geom.Rectangle(
    MARGIN + TILE,
    MARGIN + TILE,
    DUEL_ARENA_W - (MARGIN + TILE) * 2,
    DUEL_ARENA_H - (MARGIN + TILE) * 2,
  );
}
