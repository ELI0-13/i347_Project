import type { Enemy } from '../entities/Enemy';

function isSolidVehicle(obj: unknown): boolean {
  const enemy = obj as Enemy;
  return enemy.active && enemy.enemyType === 'vehicle' && !enemy.isVehicleCharging();
}

function isVehiclePair(a: unknown, b: unknown): boolean {
  const ea = a as Enemy;
  const eb = b as Enemy;
  return ea.active && eb.active && ea.enemyType === 'vehicle' && eb.enemyType === 'vehicle';
}

/** Solid body for vehicles — blocks movement but does not deal contact damage. */
export function setupVehicleCollisions(
  scene: Phaser.Scene,
  player: Phaser.Physics.Arcade.Sprite,
  enemyGroup: Phaser.Physics.Arcade.Group,
): void {
  scene.physics.add.collider(
    player,
    enemyGroup,
    undefined,
    (_player, enemy) => isSolidVehicle(enemy),
  );

  scene.physics.add.collider(
    enemyGroup,
    enemyGroup,
    undefined,
    (a, b) => {
      // Two idle vehicles both use immovable bodies — overlapping pairs freeze physics.
      if (isVehiclePair(a, b)) return false;
      return isSolidVehicle(a) || isSolidVehicle(b);
    },
  );
}
