import {
  VEHICLE_DISPLAY_WIDTH,
  VEHICLE_SPAWN_MAX_DIST,
  VEHICLE_SPAWN_MIN_DIST,
} from '../config/GameConfig';
import type { Enemy } from '../entities/Enemy';

const VEHICLE_SEPARATION = VEHICLE_DISPLAY_WIDTH * 0.92;

/** Pick a spawn point away from the player and other idle vehicles. */
export function pickVehicleSpawnNearPlayer(
  playerX: number,
  playerY: number,
  enemies: readonly Enemy[],
  minDist = VEHICLE_SPAWN_MIN_DIST,
  maxDist = VEHICLE_SPAWN_MAX_DIST,
): { x: number; y: number } | null {
  for (let attempt = 0; attempt < 28; attempt++) {
    const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
    const dist = Phaser.Math.FloatBetween(minDist, maxDist);
    const x = playerX + Math.cos(angle) * dist;
    const y = playerY + Math.sin(angle) * dist;
    if (!isClearVehicleSpot(x, y, playerX, playerY, enemies, minDist * 0.85)) continue;
    return { x, y };
  }
  return null;
}

function isClearVehicleSpot(
  x: number,
  y: number,
  playerX: number,
  playerY: number,
  enemies: readonly Enemy[],
  minPlayerDist: number,
): boolean {
  if (Phaser.Math.Distance.Between(x, y, playerX, playerY) < minPlayerDist) return false;
  for (const enemy of enemies) {
    if (!enemy.active || enemy.enemyType !== 'vehicle') continue;
    if (Phaser.Math.Distance.Between(x, y, enemy.x, enemy.y) < VEHICLE_SEPARATION) return false;
  }
  return true;
}

/** Nudge a freshly spawned vehicle out of overlap with other solid vehicles. */
export function separateVehicleFromOthers(vehicle: Enemy, enemies: readonly Enemy[]): void {
  if (!vehicle.active || vehicle.enemyType !== 'vehicle') return;

  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const other of enemies) {
      if (other === vehicle || !other.active || other.enemyType !== 'vehicle') continue;

      const dx = vehicle.x - other.x;
      const dy = vehicle.y - other.y;
      let dist = Math.hypot(dx, dy);
      if (dist >= VEHICLE_SEPARATION) continue;

      moved = true;
      if (dist < 1) {
        const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
        vehicle.x += Math.cos(angle) * VEHICLE_SEPARATION;
        vehicle.y += Math.sin(angle) * VEHICLE_SEPARATION;
      } else {
        const push = (VEHICLE_SEPARATION - dist) / dist;
        vehicle.x += dx * push;
        vehicle.y += dy * push;
      }
    }
    if (!moved) break;
  }

  const body = vehicle.body as Phaser.Physics.Arcade.Body | null;
  body?.updateFromGameObject();
}

/** Keep a freshly spawned vehicle from overlapping the player hitbox. */
export function separateVehicleFromPlayer(
  vehicle: Enemy,
  playerX: number,
  playerY: number,
): void {
  if (!vehicle.active || vehicle.enemyType !== 'vehicle') return;

  const minSep = VEHICLE_DISPLAY_WIDTH * 0.55;
  const dx = vehicle.x - playerX;
  const dy = vehicle.y - playerY;
  const dist = Math.hypot(dx, dy);
  if (dist >= minSep) return;

  if (dist < 1) {
    const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
    vehicle.x = playerX + Math.cos(angle) * minSep;
    vehicle.y = playerY + Math.sin(angle) * minSep;
  } else {
    const push = (minSep - dist) / dist;
    vehicle.x += dx * push;
    vehicle.y += dy * push;
  }

  const body = vehicle.body as Phaser.Physics.Arcade.Body | null;
  body?.updateFromGameObject();
}
