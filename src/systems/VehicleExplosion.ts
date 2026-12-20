import {
  VEHICLE_DEATH_BLAST_RADIUS,
  VEHICLE_DEATH_DAMAGE,
} from '../config/GameConfig';
import type { EffectsManager } from '../core/EffectsManager';
import type { Enemy } from '../entities/Enemy';
import type { EnemyType } from '../types';

export interface VehicleExplosionHooks {
  effects: EffectsManager;
  enemies: readonly Enemy[];
  playExplosionSfx?: () => void;
  getPlayerHit?: () => { x: number; y: number; active: boolean } | null;
  onPlayerDamaged?: () => void;
  onEnemyKilled: (x: number, y: number, type: EnemyType) => void;
  onEnemyDeathFx: (x: number, y: number, type: EnemyType) => void;
}

/** Wreck VFX + radial damage when a vehicle is destroyed. */
export function triggerVehicleExplosion(
  x: number,
  y: number,
  hooks: VehicleExplosionHooks,
  radius = VEHICLE_DEATH_BLAST_RADIUS,
  damage = VEHICLE_DEATH_DAMAGE,
): void {
  hooks.playExplosionSfx?.();
  hooks.effects.vehicleWreck(x, y, radius);

  const player = hooks.getPlayerHit?.();
  if (player?.active && Phaser.Math.Distance.Between(x, y, player.x, player.y) <= radius) {
    hooks.onPlayerDamaged?.();
  }

  const pendingKills: { x: number; y: number; type: EnemyType }[] = [];
  for (const enemy of hooks.enemies) {
    if (!enemy.active) continue;
    if (Phaser.Math.Distance.Between(x, y, enemy.x, enemy.y) > radius) continue;

    const ex = enemy.x;
    const ey = enemy.y;
    const type = enemy.enemyType;
    if (!enemy.takeDamage(damage)) continue;

    pendingKills.push({ x: ex, y: ey, type });
  }

  for (const kill of pendingKills) {
    hooks.onEnemyDeathFx(kill.x, kill.y, kill.type);
    hooks.onEnemyKilled(kill.x, kill.y, kill.type);
  }
}
