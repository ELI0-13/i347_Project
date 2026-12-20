export const UPGRADE_PICKUP_SIZE = 36;
export const STANDARD_PICKUP_SIZE = 32;

/** Matches createPickupGlow outer ring radius (0.72) + a little forgiveness. */
export const PICKUP_OUTER_RING_RADIUS_RATIO = 0.72;
export const PICKUP_HITBOX_RADIUS_RATIO = 0.8;
/** Shift hitbox up (screen space) so it matches glow / label above the icon. */
export const PICKUP_HITBOX_Y_SHIFT_RATIO = 0.28;

export function setPickupHitbox(sprite: Phaser.Physics.Arcade.Sprite, displaySize: number): void {
  const radius = displaySize * PICKUP_HITBOX_RADIUS_RATIO;
  const baseOffset = displaySize / 2 - radius;
  const yShift = displaySize * PICKUP_HITBOX_Y_SHIFT_RATIO;
  sprite.setCircle(radius, baseOffset, baseOffset - yShift);
}

export function pickupColorHex(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

export function pickupLabelStyle(color: number): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    fontFamily: 'Courier New',
    fontSize: '10px',
    color: '#ffffff',
    fontStyle: 'bold',
    stroke: pickupColorHex(color),
    strokeThickness: 3,
    backgroundColor: '#0a0a0fcc',
    padding: { x: 5, y: 2 },
  };
}

export interface PickupGlow {
  halo: Phaser.GameObjects.Arc;
  outerRing: Phaser.GameObjects.Arc;
}

/** Pulsing rings that follow the pickup — visuals only, not part of physics. */
export function createPickupGlow(
  scene: Phaser.Scene,
  x: number,
  y: number,
  color: number,
  size: number,
): PickupGlow {
  const halo = scene.add
    .circle(x, y, size * 0.52, color, 0.18)
    .setStrokeStyle(3, color, 0.95)
    .setDepth(7)
    .setBlendMode(Phaser.BlendModes.ADD);

  const outerRing = scene.add
    .circle(x, y, size * PICKUP_OUTER_RING_RADIUS_RATIO, color, 0)
    .setStrokeStyle(2, color, 0.55)
    .setDepth(6)
    .setBlendMode(Phaser.BlendModes.ADD);

  scene.tweens.add({
    targets: halo,
    scaleX: 1.28,
    scaleY: 1.28,
    alpha: 0.45,
    duration: 520,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  scene.tweens.add({
    targets: outerRing,
    scaleX: 1.55,
    scaleY: 1.55,
    alpha: 0.3,
    duration: 760,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  return { halo, outerRing };
}

export function syncPickupGlow(glow: PickupGlow | undefined, x: number, y: number): void {
  if (!glow) return;
  if (glow.halo.active) glow.halo.setPosition(x, y);
  if (glow.outerRing.active) glow.outerRing.setPosition(x, y);
}

export function destroyPickupGlow(glow: PickupGlow | undefined): void {
  glow?.halo.destroy();
  glow?.outerRing.destroy();
}

// Back-compat aliases for upgrade-specific imports
export const upgradeColorHex = pickupColorHex;
export const upgradeLabelStyle = pickupLabelStyle;
export type UpgradePickupGlow = PickupGlow;
export const createUpgradePickupGlow = createPickupGlow;
export const syncUpgradePickupGlow = syncPickupGlow;
export const destroyUpgradePickupGlow = destroyPickupGlow;
