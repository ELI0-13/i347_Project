import type { BeatEnvironment } from '../core/BeatEnvironment';
import type { EffectsManager } from '../core/EffectsManager';
import { TILE_GLASS, TILE_WALL } from '../config/MapTiles';
import { glassTextureKey, wallTextureKey } from '../utils/TextureFactory';

export interface MapTileBuildResult {
  floors: Phaser.GameObjects.Image[];
  walls: Phaser.Physics.Arcade.Sprite[];
}

export interface MapTileBuildOptions {
  floorTileset?: string;
  floorFrames?: number[][];
  wallTileset?: string;
}

export function buildMapTiles(
  scene: Phaser.Scene,
  map: number[][],
  tileSize: number,
  beatEnvironment: BeatEnvironment,
  walls: Phaser.Physics.Arcade.StaticGroup,
  glass: Phaser.Physics.Arcade.StaticGroup,
  originCol = 0,
  originRow = 0,
  options?: MapTileBuildOptions,
): MapTileBuildResult {
  const floors: Phaser.GameObjects.Image[] = [];
  const builtWalls: Phaser.Physics.Arcade.Sprite[] = [];

  map.forEach((row, rowIdx) => {
    row.forEach((cell, colIdx) => {
      const worldCol = originCol + colIdx;
      const worldRow = originRow + rowIdx;
      const x = worldCol * tileSize + tileSize / 2;
      const y = worldRow * tileSize + tileSize / 2;

      if (cell === TILE_WALL) {
        const wallKey = options?.wallTileset ?? wallTextureKey(scene);
        const wallFrame = options?.wallTileset ? 0 : undefined;
        const wall = walls.create(x, y, wallKey, wallFrame) as Phaser.Physics.Arcade.Sprite;
        wall.setDisplaySize(tileSize, tileSize);
        wall.refreshBody();
        beatEnvironment.registerWall(wall);
        builtWalls.push(wall);
      } else if (cell === TILE_GLASS) {
        const pane = glass.create(x, y, glassTextureKey(scene)) as Phaser.Physics.Arcade.Sprite;
        pane.setDisplaySize(tileSize, tileSize);
        pane.setAlpha(0.82);
        pane.setDepth(3);
        pane.setData('mapRow', worldRow);
        pane.setData('mapCol', worldCol);
        pane.refreshBody();
      } else {
        const customFrame = options?.floorTileset
          ? options.floorFrames?.[rowIdx]?.[colIdx]
          : undefined;
        if (options?.floorTileset && customFrame !== undefined) {
          const tile = scene.add.image(x, y, options.floorTileset, customFrame);
          floors.push(beatEnvironment.registerFloorTile(tile, tileSize));
        } else {
          floors.push(
            beatEnvironment.addFloorTile(x, y, tileSize, (worldRow + worldCol) % 2 === 1),
          );
        }
      }
    });
  });

  return { floors, walls: builtWalls };
}

export function breakGlassPane(
  pane: Phaser.Physics.Arcade.Sprite,
  effects: EffectsManager,
  bullet?: { canPierceWalls: boolean; pierceLeft?: number; deactivate: () => void },
  onClear?: (col: number, row: number) => void,
): void {
  const row = pane.getData('mapRow') as number | undefined;
  const col = pane.getData('mapCol') as number | undefined;
  if (row !== undefined && col !== undefined) {
    onClear?.(col, row);
  }
  effects.glassShatter(pane.x, pane.y);
  pane.destroy();

  if (bullet && !bullet.canPierceWalls && (bullet.pierceLeft ?? 0) <= 0) {
    bullet.deactivate();
  }
}
