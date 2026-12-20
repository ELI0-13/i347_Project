import type { RhythmResult } from '../types';
import { COMBO_MULT_CAP, COMBO_PERFECTS_PER_STEP } from '../config/GameConfig';

/** Perfect-hit streak → damage multiplier for on-beat attacks. */
export class ComboTracker {
  perfectStreak = 0;

  get multiplier(): number {
    const steps = Math.floor(this.perfectStreak / COMBO_PERFECTS_PER_STEP);
    return Math.min(COMBO_MULT_CAP, 1 + steps * 0.25);
  }

  register(result: RhythmResult): boolean {
    if (result === 'perfect') {
      this.perfectStreak++;
      return true;
    }
    if (result === 'miss') {
      this.perfectStreak = 0;
      return true;
    }
    return false;
  }

  break(): void {
    this.perfectStreak = 0;
  }
}
