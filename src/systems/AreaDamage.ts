import type { Enemy } from '../entities/Enemy';

export function damageEnemiesInRadius(
  enemies: Enemy[],
  x: number,
  y: number,
  radius: number,
  onHit: (enemy: Enemy) => void,
): void {
  for (const enemy of enemies) {
    if (!enemy.active) continue;
    if (Phaser.Math.Distance.Between(x, y, enemy.x, enemy.y) <= radius) {
      onHit(enemy);
    }
  }
}
