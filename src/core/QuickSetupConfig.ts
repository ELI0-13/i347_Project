export const QUICK_SETUP_BPM = 120;
export const QUICK_SETUP_BEAT_COUNT = 12;
export const QUICK_SETUP_MIN_TAPS = 4;
/** Beats shown before tap registration begins. */
export const QUICK_SETUP_COUNT_IN_BEATS = 4;
/** Tap within this window counts as on-beat (ms). */
export const QUICK_SETUP_ON_BEAT_MS = 35;

export function getQuickSetupBeatIntervalMs(): number {
  return 60000 / QUICK_SETUP_BPM;
}

export function getQuickSetupDurationMs(): number {
  return getQuickSetupBeatIntervalMs() * QUICK_SETUP_BEAT_COUNT;
}

export function isQuickSetupOnBeat(deltaMs: number): boolean {
  return Math.abs(deltaMs) <= QUICK_SETUP_ON_BEAT_MS;
}
