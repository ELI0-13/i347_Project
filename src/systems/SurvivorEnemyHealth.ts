import {
  TANK_HIT_POINTS,
  MORTAR_HANDLER_BASE_HP,
  CEO_BASE_HP,
  VEHICLE_BASE_HP,
} from '../config/GameConfig';
import { getDifficultyModifiers } from '../core/DifficultyConfig';
import { getSettings } from '../core/GameSettings';
import type { EnemyType } from '../types';

export function baseEnemyHealth(type: EnemyType): number {
  if (type === 'tank') return TANK_HIT_POINTS;
  if (type === 'mortar_handler') return MORTAR_HANDLER_BASE_HP;
  if (type === 'ceo') return CEO_BASE_HP;
  if (type === 'vehicle') return VEHICLE_BASE_HP;
  return 1;
}

/** Survivor-only: HP rises the longer the run lasts */
export function survivorEnemyHealth(
  type: EnemyType,
  difficulty: number,
  heatHealthMult = 1,
): number {
  const base = baseEnemyHealth(type);
  const bonus = Math.max(0, Math.floor((difficulty - 1) * 1.5));
  const extra = getDifficultyModifiers(getSettings()).enemyHealthBonus;
  return Math.max(1, Math.round((base + bonus + extra) * heatHealthMult));
}

/** Survivor-only: 0 = straight-chase dumb AI, 1 = full flanking / prediction */
export function survivorAiSmartness(difficulty: number): number {
  const mult = getDifficultyModifiers(getSettings()).aiSmartnessMult;
  return Phaser.Math.Clamp(((difficulty - 1) / 2.5) * mult, 0, 1);
}
