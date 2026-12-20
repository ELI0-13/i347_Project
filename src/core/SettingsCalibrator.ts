/**
 * Quick setup: user taps on metronome beats; we estimate constant input lag vs the grid.
 */
import {
  QUICK_SETUP_BEAT_COUNT,
  QUICK_SETUP_BPM,
  QUICK_SETUP_MIN_TAPS,
  isQuickSetupOnBeat,
} from './QuickSetupConfig';

export interface QuickSetupEstimate {
  delayMs: number;
  /** 0–100 — higher means taps were more consistent. */
  confidence: number;
  onBeatTaps: number;
}

export class SettingsCalibrator {
  private running = false;
  private startMs = 0;
  private beatIntervalMs: number;
  private beatCount: number;
  private tapTimes: number[] = [];

  constructor(bpm = QUICK_SETUP_BPM, beatCount = QUICK_SETUP_BEAT_COUNT) {
    this.beatIntervalMs = 60000 / bpm;
    this.beatCount = beatCount;
  }

  start(nowMs: number): void {
    this.running = true;
    this.startMs = nowMs;
    this.tapTimes = [];
  }

  cancel(): void {
    this.running = false;
    this.tapTimes = [];
  }

  isRunning(): boolean {
    return this.running;
  }

  /** Call when user taps during calibration */
  registerTap(nowMs: number): void {
    if (!this.running) return;
    this.tapTimes.push(nowMs);
  }

  /** Metronome finished — enough beats elapsed */
  isFinished(nowMs: number): boolean {
    if (!this.running) return false;
    return nowMs - this.startMs >= this.beatIntervalMs * this.beatCount;
  }

  private collectTapErrors(): number[] {
    const errors: number[] = [];
    for (const tap of this.tapTimes) {
      const elapsed = tap - this.startMs;
      const nearestBeat = Math.round(elapsed / this.beatIntervalMs);
      const beatTime = nearestBeat * this.beatIntervalMs;
      errors.push(elapsed - beatTime);
    }
    return errors;
  }

  getOnBeatTapCount(): number {
    return this.collectTapErrors().filter((e) => isQuickSetupOnBeat(e)).length;
  }

  /**
   * Positive delay = user taps late (increase materialDelayMs to shift game earlier).
   */
  estimateMaterialDelayMs(): number | null {
    return this.estimate()?.delayMs ?? null;
  }

  estimate(): QuickSetupEstimate | null {
    if (this.tapTimes.length < QUICK_SETUP_MIN_TAPS) return null;

    const errors = this.collectTapErrors();
    const sorted = [...errors].sort((a, b) => a - b);
    const q1 = sorted[Math.floor(sorted.length * 0.25)] ?? 0;
    const q3 = sorted[Math.floor(sorted.length * 0.75)] ?? 0;
    const iqr = q3 - q1;
    const lo = q1 - iqr * 1.5;
    const hi = q3 + iqr * 1.5;
    const trimmed = sorted.filter((e) => e >= lo && e <= hi);
    const pool = trimmed.length >= QUICK_SETUP_MIN_TAPS ? trimmed : sorted;

    const mid = Math.floor(pool.length / 2);
    const median =
      pool.length % 2 === 0 ? (pool[mid - 1] + pool[mid]) / 2 : pool[mid];

    const mean = pool.reduce((a, b) => a + b, 0) / pool.length;
    const variance = pool.reduce((sum, e) => sum + (e - mean) ** 2, 0) / pool.length;
    const stdDev = Math.sqrt(variance);
    const confidence = Math.round(Phaser.Math.Clamp(100 - stdDev * 2.2, 12, 100));

    return {
      delayMs: Phaser.Math.Clamp(Math.round(median), -200, 200),
      confidence,
      onBeatTaps: errors.filter((e) => isQuickSetupOnBeat(e)).length,
    };
  }

  getTapCount(): number {
    return this.tapTimes.length;
  }

  getProgress(nowMs: number): number {
    const elapsed = nowMs - this.startMs;
    return Phaser.Math.Clamp(elapsed / (this.beatIntervalMs * this.beatCount), 0, 1);
  }

  finish(): void {
    this.running = false;
  }
}
