import type { Bullet } from '../entities/Bullet';
import type { Enemy } from '../entities/Enemy';
import type { EffectsManager } from '../core/EffectsManager';
import { isGoreEnabled } from '../core/GameSettings';

function bulletImpactAngle(bullet: Bullet): number {
  const body = bullet.body as Phaser.Physics.Arcade.Body | null;
  if (body && (body.velocity.x !== 0 || body.velocity.y !== 0)) {
    return Math.atan2(body.velocity.y, body.velocity.x);
  }
  return bullet.rotation;
}

/** Apply bullet damage; returns whether the enemy died. Handles ricochet / pierce when they survive. */
export function damageEnemyWithBullet(
  enemy: Enemy,
  bullet: Bullet,
  amount: number,
  effects?: EffectsManager,
): boolean {
  if (bullet.hasHitEnemy(enemy)) return false;
  bullet.markHitEnemy(enemy);

  const hitAngle = bulletImpactAngle(bullet);
  const hitX = enemy.x;
  const hitY = enemy.y;

  const gore = isGoreEnabled();

  if (effects && gore && enemy.enemyType !== 'vehicle') {
    effects.enemyBloodHit(hitX, hitY, hitAngle, bullet.wasOnBeat);
  }
  if (enemy.active && !enemy.isFleeing()) {
    enemy.applyHitKnockback(hitAngle, bullet.wasOnBeat);
  }

  const killed = enemy.takeDamage(amount, {
    source: 'bullet',
    onBeat: bullet.wasOnBeat,
  });
  if (!killed && gore && enemy.enemyType !== 'vehicle') {
    enemy.markBleeding();
  }
  if (killed) return true;

  if (bullet.tryRicochet(enemy)) return false;
  if (bullet.pierceLeft > 0) {
    bullet.pierceLeft--;
    return false;
  }

  bullet.deactivate();
  return false;
}

/** After a killing blow — consume pierce or remove the bullet. */
export function resolveBulletAfterKill(bullet: Bullet): void {
  if (!bullet.registerHit()) return;
  bullet.deactivate();
}
