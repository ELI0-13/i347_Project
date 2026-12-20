/** World-space point under the pointer, accounting for camera zoom/scroll and scale mode */
export function getPointerWorld(scene: Phaser.Scene): { x: number; y: number } {
  const pointer = scene.input.activePointer;
  const camera = scene.cameras?.main;
  if (!camera?.scene?.sys) {
    return { x: pointer.worldX, y: pointer.worldY };
  }
  const world = camera.getWorldPoint(pointer.x, pointer.y);
  return { x: world.x, y: world.y };
}

/** Extra rotation applied so the gun sprite aligns with the mouse (radians) */
export const SPRITE_AIM_OFFSET = 0;
export function aimSpriteAt(
  sprite: Phaser.GameObjects.Sprite,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
): number {
  const angle = Phaser.Math.Angle.Between(fromX, fromY, toX, toY);
  sprite.setFlipX(false);
  sprite.setRotation(angle + SPRITE_AIM_OFFSET);
  return angle;
}
