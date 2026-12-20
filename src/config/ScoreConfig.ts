import type { EnemyType, RhythmResult } from '../types';

export type ShotQuality = 'perfect' | 'good' | 'offbeat';

/** Base points per enemy kill before rhythm + combo multipliers. */
export const SCORE_KILL_BY_TYPE: Record<EnemyType, number> = {
  guard: 120,
  patrol: 100,
  chase: 100,
  runner: 160,
  shooter: 220,
  tank: 380,
  mortar_handler: 520,
  ceo: 850,
  vehicle: 640,
};

export const SCORE_HIT_CHIP = 40;

export const SCORE_RHYTHM_QUALITY_MULT: Record<ShotQuality, number> = {
  perfect: 1.65,
  good: 1.2,
  offbeat: 0.75,
};

/** Small bonus when the player lands a rhythm input (not combo-scaled). */
export const SCORE_RHYTHM_TICK: Record<RhythmResult, number> = {
  perfect: 35,
  good: 14,
  miss: 0,
};

export const SCORE_TIME_BONUS_INTERVAL_SEC = 8;
export const SCORE_TIME_BONUS_BASE = 130;
export const SCORE_TIME_BONUS_RAMP = 1.06;

export function formatScore(n: number): string {
  return Math.max(0, Math.round(n)).toLocaleString('en-US');
}
