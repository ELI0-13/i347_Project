/** Tile cell values in level maps */
export const TILE_FLOOR = 0;
export const TILE_WALL = 1;
export const TILE_GLASS = 2;

export function isBlockingTile(cell: number): boolean {
  return cell === TILE_WALL || cell === TILE_GLASS;
}
