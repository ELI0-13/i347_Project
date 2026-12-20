import { MELEE_ARC, MELEE_RANGE } from '../config/GameConfig';
import type { Enemy } from '../entities/Enemy';
import type { EnemyBullet } from '../entities/EnemyBullet';

export function findMeleeTargets(
  enemies: Enemy[],
  px: number,
  py: number,
  angle: number,
  range = MELEE_RANGE,
  arc = MELEE_ARC,
): Enemy[] {
  const halfArc = arc * 0.5;
  const hits: Enemy[] = [];

  for (const enemy of enemies) {
    if (!enemy.active) continue;
    const dist = Phaser.Math.Distance.Between(px, py, enemy.x, enemy.y);
    if (dist > range + 12) continue;

    const toEnemy = Phaser.Math.Angle.Between(px, py, enemy.x, enemy.y);
    const diff = Phaser.Math.Angle.Wrap(toEnemy - angle);
    if (Math.abs(diff) <= halfArc) {
      hits.push(enemy);
    }
  }

  hits.sort(
    (a, b) =>
      Phaser.Math.Distance.Between(px, py, a.x, a.y)
      - Phaser.Math.Distance.Between(px, py, b.x, b.y),
  );
  return hits;
}

/** Enemy bullets inside the melee arc — candidates for on-tempo blade deflect. */
export function findMeleeDeflectBullets(
  bullets: Iterable<Phaser.GameObjects.GameObject>,
  px: number,
  py: number,
  angle: number,
  range = MELEE_RANGE,
  arc = MELEE_ARC,
): EnemyBullet[] {
  const halfArc = arc * 0.55;
  const hits: EnemyBullet[] = [];

  for (const child of bullets) {
    const bullet = child as EnemyBullet;
    if (!bullet.active) continue;
    const dist = Phaser.Math.Distance.Between(px, py, bullet.x, bullet.y);
    if (dist > range + 18) continue;

    const toBullet = Phaser.Math.Angle.Between(px, py, bullet.x, bullet.y);
    const diff = Phaser.Math.Angle.Wrap(toBullet - angle);
    if (Math.abs(diff) <= halfArc) {
      hits.push(bullet);
    }
  }

  return hits;
}
