import { BULLET_SPEED, MELEE_ARC, MELEE_RANGE } from '../config/GameConfig';
import type { EffectsManager } from '../core/EffectsManager';
import type { Bullet } from '../entities/Bullet';
import type { MeleeSwingEvent } from '../entities/Player';
import type { PlayerUpgrades } from './PlayerUpgrades';
import { findMeleeDeflectBullets } from './MeleeCombat';
import { bulletTextureKey } from '../utils/TextureFactory';

export interface MeleeDeflectContext {
  scene: Phaser.Scene;
  upgrades?: PlayerUpgrades;
  effects: EffectsManager;
  playerX: number;
  playerY: number;
  swing: MeleeSwingEvent;
  enemyBullets: Phaser.Physics.Arcade.Group;
  playerBullets: Phaser.Physics.Arcade.Group;
  /** Extra damage multiplier from swing combo / scene rules (default 1). */
  damageScale?: number;
}

/** Convert on-tempo blade hits that catch enemy rounds into player bullets aimed at shooters. */
export function applyMeleeBulletDeflect(ctx: MeleeDeflectContext): number {
  const upgrades = ctx.upgrades;
  const arcMult = upgrades?.meleeDeflectArcMult ?? 1;
  const damageMult = upgrades?.meleeDeflectDamageMult ?? 1;
  const arc = MELEE_ARC * arcMult;
  const range = (ctx.swing.range || MELEE_RANGE) * 1.05;
  const candidates = findMeleeDeflectBullets(
    ctx.enemyBullets.getChildren(),
    ctx.playerX,
    ctx.playerY,
    ctx.swing.angle,
    range,
    arc,
  );
  if (candidates.length === 0) return 0;

  const onBeat = true;
  const quality = ctx.swing.quality === 'perfect' ? 'perfect' : 'good';
  const speed = BULLET_SPEED * 1.15 * (upgrades?.bulletSpeedMult ?? 1);
  let deflected = 0;

  for (const enemyBullet of candidates) {
    if (!enemyBullet.active) continue;
    const bx = enemyBullet.x;
    const by = enemyBullet.y;
    const source = enemyBullet.sourceEnemy;
    const angle = source?.active
      ? Phaser.Math.Angle.Between(bx, by, source.x, source.y)
      : enemyBullet.rotation + Math.PI;

    enemyBullet.deactivate();
    ctx.effects.meleeDeflect(bx, by, angle);

    const bullet = ctx.playerBullets.get(bx, by, bulletTextureKey(ctx.scene)) as Bullet | null;
    if (!bullet) {
      deflected++;
      continue;
    }

    bullet.setPosition(bx, by);
    bullet.fire(angle, speed, onBeat, {
      shotQuality: quality,
      pierce: upgrades?.pierceCount ?? 0,
      lifetimeMult: 0.85 * (upgrades?.bulletLifetimeMult ?? 1),
      sizeMult: upgrades?.bulletSizeMult ?? 1,
      homingStrength: source?.active ? 0.85 : 0,
    });
    bullet.deflectDamageMult = damageMult * (ctx.damageScale ?? 1);

    deflected++;
  }

  return deflected;
}

export function getDeflectDamageMult(bullet: Bullet): number {
  return bullet.deflectDamageMult > 0 ? bullet.deflectDamageMult : 1;
}
