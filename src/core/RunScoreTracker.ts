import {
  SCORE_HIT_CHIP,
  SCORE_KILL_BY_TYPE,
  SCORE_RHYTHM_QUALITY_MULT,
  SCORE_RHYTHM_TICK,
  SCORE_TIME_BONUS_BASE,
  SCORE_TIME_BONUS_INTERVAL_SEC,
  SCORE_TIME_BONUS_RAMP,
  type ShotQuality,
} from '../config/ScoreConfig';
import type { EnemyType, RhythmResult } from '../types';

export interface RunScoreSnapshot {
  total: number;
  kills: number;
  perfects: number;
  goods: number;
  misses: number;
  survivalSec: number;
}

/** Tracks run score from rhythm, combat, and survival time. */
export class RunScoreTracker {
  total = 0;
  kills = 0;
  perfects = 0;
  goods = 0;
  misses = 0;
  private timeIntervalsAwarded = 0;

  reset(): void {
    this.total = 0;
    this.kills = 0;
    this.perfects = 0;
    this.goods = 0;
    this.misses = 0;
    this.timeIntervalsAwarded = 0;
  }

  registerRhythm(result: RhythmResult): number {
    if (result === 'perfect') this.perfects++;
    else if (result === 'good') this.goods++;
    else this.misses++;

    const points = SCORE_RHYTHM_TICK[result];
    if (points > 0) this.total += points;
    return points;
  }

  /** Combat points scaled by the live combo multiplier. */
  addCombat(points: number, comboMult: number): number {
    const earned = Math.max(0, Math.round(points * Math.max(1, comboMult)));
    this.total += earned;
    return earned;
  }

  awardHit(quality: ShotQuality, comboMult: number): number {
    const base = Math.round(SCORE_HIT_CHIP * SCORE_RHYTHM_QUALITY_MULT[quality]);
    return this.addCombat(base, comboMult);
  }

  awardKill(type: EnemyType, quality: ShotQuality, comboMult: number): number {
    this.kills++;
    const base = Math.round(SCORE_KILL_BY_TYPE[type] * SCORE_RHYTHM_QUALITY_MULT[quality]);
    return this.addCombat(base, comboMult);
  }

  /** Survival drip — not combo-scaled. Returns points added this tick. */
  tickSurvival(elapsedSec: number): number {
    const intervals = Math.floor(elapsedSec / SCORE_TIME_BONUS_INTERVAL_SEC);
    let added = 0;
    while (this.timeIntervalsAwarded < intervals) {
      const bonus = Math.round(SCORE_TIME_BONUS_BASE * SCORE_TIME_BONUS_RAMP ** this.timeIntervalsAwarded);
      this.total += bonus;
      added += bonus;
      this.timeIntervalsAwarded++;
    }
    return added;
  }

  snapshot(survivalSec: number): RunScoreSnapshot {
    return {
      total: this.total,
      kills: this.kills,
      perfects: this.perfects,
      goods: this.goods,
      misses: this.misses,
      survivalSec,
    };
  }
}
