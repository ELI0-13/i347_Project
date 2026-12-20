import type { Enemy } from '../entities/Enemy';

/** Keep the same foe briefly so aim does not jitter while strafing. */
export const AUTO_AIM_LOCK_MS = 340;

/** Drop lock only if another foe is dramatically closer. */
const LOCK_BREAK_RANGE_RATIO = 1.42;

const LEAD_ITERATIONS = 4;

export interface AutoAimResolveParams {
  enemies: readonly Enemy[];
  fromX: number;
  fromY: number;
  playerVx: number;
  playerVy: number;
  bulletSpeed: number;
  lockedEnemy?: Enemy | null;
  lockUntilMs?: number;
  nowMs: number;
}

export interface AutoAimResult {
  x: number;
  y: number;
  enemy: Enemy;
  lockUntilMs: number;
}

function enemyVelocity(enemy: Enemy): { vx: number; vy: number } {
  const body = enemy.body as Phaser.Physics.Arcade.Body | undefined;
  return { vx: body?.velocity.x ?? 0, vy: body?.velocity.y ?? 0 };
}

function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

/** Nearest living enemy to a world point. */
export function findClosestEnemy(
  enemies: readonly Enemy[],
  fromX: number,
  fromY: number,
): Enemy | null {
  let best: Enemy | null = null;
  let bestDistSq = Infinity;

  for (const enemy of enemies) {
    if (!enemy.active) continue;
    const dSq = distSq(fromX, fromY, enemy.x, enemy.y);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = enemy;
    }
  }

  return best;
}

/** World position of the nearest active enemy, or null if none. */
export function findClosestEnemyWorld(
  enemies: readonly Enemy[],
  fromX: number,
  fromY: number,
): { x: number; y: number } | null {
  const enemy = findClosestEnemy(enemies, fromX, fromY);
  if (!enemy) return null;
  return { x: enemy.x, y: enemy.y };
}

function pickLockedEnemy(
  enemies: readonly Enemy[],
  fromX: number,
  fromY: number,
  lockedEnemy: Enemy | null | undefined,
  lockUntilMs: number,
  nowMs: number,
): Enemy | null {
  const closest = findClosestEnemy(enemies, fromX, fromY);
  if (!closest) return null;

  if (
    lockedEnemy?.active
    && nowMs < lockUntilMs
  ) {
    const lockedDistSq = distSq(fromX, fromY, lockedEnemy.x, lockedEnemy.y);
    const closestDistSq = distSq(fromX, fromY, closest.x, closest.y);
    if (lockedDistSq <= closestDistSq * LOCK_BREAK_RANGE_RATIO * LOCK_BREAK_RANGE_RATIO) {
      return lockedEnemy;
    }
  }

  return closest;
}

/** Lead moving targets using relative velocity (enemy minus player). */
export function predictAimPoint(
  fromX: number,
  fromY: number,
  enemy: Enemy,
  bulletSpeed: number,
  playerVx: number,
  playerVy: number,
): { x: number; y: number } {
  const { vx: evx, vy: evy } = enemyVelocity(enemy);
  const relVx = evx - playerVx;
  const relVy = evy - playerVy;

  let aimX = enemy.x;
  let aimY = enemy.y;

  for (let i = 0; i < LEAD_ITERATIONS; i++) {
    const dx = aimX - fromX;
    const dy = aimY - fromY;
    const dist = Math.hypot(dx, dy) || 1;
    const travelTime = dist / bulletSpeed;
    aimX = enemy.x + relVx * travelTime;
    aimY = enemy.y + relVy * travelTime;
  }

  return { x: aimX, y: aimY };
}

/** God Eye aim — sticky target + predictive lead for strafing players. */
export function resolveAutoAimTarget(params: AutoAimResolveParams): AutoAimResult | null {
  const enemy = pickLockedEnemy(
    params.enemies,
    params.fromX,
    params.fromY,
    params.lockedEnemy,
    params.lockUntilMs ?? 0,
    params.nowMs,
  );
  if (!enemy) return null;

  const point = predictAimPoint(
    params.fromX,
    params.fromY,
    enemy,
    params.bulletSpeed,
    params.playerVx,
    params.playerVy,
  );

  return {
    ...point,
    enemy,
    lockUntilMs: params.nowMs + AUTO_AIM_LOCK_MS,
  };
}
