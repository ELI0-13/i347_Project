import {
  getQuickSetupBeatIntervalMs,
  getQuickSetupDurationMs,
  QUICK_SETUP_BEAT_COUNT,
  QUICK_SETUP_COUNT_IN_BEATS,
  QUICK_SETUP_ON_BEAT_MS,
  isQuickSetupOnBeat,
} from '../core/QuickSetupConfig';

/** While true, defer song decode / heavy audio work so beat-sync taps stay responsive. */
let heavyAudioWorkBlocked = false;

export function setQuickSetupHeavyAudioBlocked(blocked: boolean): void {
  heavyAudioWorkBlocked = blocked;
}

export function isQuickSetupHeavyAudioBlocked(): boolean {
  return heavyAudioWorkBlocked;
}

export function waitUntilQuickSetupHeavyAudioAllowed(): Promise<void> {
  if (!heavyAudioWorkBlocked) return Promise.resolve();
  return new Promise((resolve) => {
    const tick = () => {
      if (!heavyAudioWorkBlocked) {
        resolve();
        return;
      }
      setTimeout(tick, 50);
    };
    tick();
  });
}

export interface QuickSetupBeatCallbacks {
  onBeat: (beatIndex: number, progress: number) => void;
  onFinish: () => void;
}

/** Snap a wall-clock time to the nearest beat on an existing metronome grid. */
export function snapToBeatGrid(metronomeStartMs: number, nowMs: number): number {
  const interval = getQuickSetupBeatIntervalMs();
  const elapsed = nowMs - metronomeStartMs;
  const beatIndex = Math.round(elapsed / interval);
  return metronomeStartMs + beatIndex * interval;
}

/** Looping preview clicks/flashes while the player listens before registering taps. */
export function startPreviewMetronomeLoop(
  scene: Phaser.Scene,
  onPulse: (beatIndex: number) => void,
): { startMs: number; timer: Phaser.Time.TimerEvent } {
  const startMs = scene.time.now;
  const interval = getQuickSetupBeatIntervalMs();
  let beatIndex = 0;

  onPulse(beatIndex % QUICK_SETUP_BEAT_COUNT);
  beatIndex++;

  const timer = scene.time.addEvent({
    delay: interval,
    loop: true,
    callback: () => {
      onPulse(beatIndex % QUICK_SETUP_BEAT_COUNT);
      beatIndex++;
    },
  });

  return { startMs, timer };
}

/** Twelve calibration beats plus a finish callback aligned to calibratorStartMs. */
export function scheduleCalibrationBeats(
  scene: Phaser.Scene,
  calibratorStartMs: number,
  callbacks: QuickSetupBeatCallbacks,
): Phaser.Time.TimerEvent[] {
  const interval = getQuickSetupBeatIntervalMs();
  const timers: Phaser.Time.TimerEvent[] = [];
  const now = scene.time.now;

  for (let i = 0; i < QUICK_SETUP_BEAT_COUNT; i++) {
    const delay = Math.max(0, calibratorStartMs + i * interval - now);
    timers.push(
      scene.time.delayedCall(delay, () => {
        callbacks.onBeat(i, (i + 1) / QUICK_SETUP_BEAT_COUNT);
      }),
    );
  }

  const finishDelay = Math.max(0, calibratorStartMs + getQuickSetupDurationMs() + 400 - now);
  timers.push(scene.time.delayedCall(finishDelay, () => callbacks.onFinish()));

  return timers;
}

export interface QuickSetupCountInCallbacks {
  onBeat: (beatIndex: number, total: number) => void;
  onComplete: (calibrationStartMs: number) => void;
}

/** Four-beat count-in before tap registration begins. */
export function scheduleCountInBeats(
  scene: Phaser.Scene,
  countInStartMs: number,
  callbacks: QuickSetupCountInCallbacks,
): Phaser.Time.TimerEvent[] {
  const interval = getQuickSetupBeatIntervalMs();
  const timers: Phaser.Time.TimerEvent[] = [];
  const now = scene.time.now;

  for (let i = 0; i < QUICK_SETUP_COUNT_IN_BEATS; i++) {
    const delay = Math.max(0, countInStartMs + i * interval - now);
    timers.push(
      scene.time.delayedCall(delay, () => {
        callbacks.onBeat(i, QUICK_SETUP_COUNT_IN_BEATS);
      }),
    );
  }

  const calibrationStartMs = countInStartMs + QUICK_SETUP_COUNT_IN_BEATS * interval;
  const completeDelay = Math.max(0, calibrationStartMs - now);
  timers.push(
    scene.time.delayedCall(completeDelay, () => {
      callbacks.onComplete(calibrationStartMs);
    }),
  );

  return timers;
}

export function computeTapFeedback(
  nowMs: number,
  calibratorStartMs: number,
): { beatIndex: number; deltaMs: number; onBeat: boolean } {
  const interval = getQuickSetupBeatIntervalMs();
  const elapsed = nowMs - calibratorStartMs;
  const nearestBeat = Math.round(elapsed / interval);
  const beatTime = nearestBeat * interval;
  const deltaMs = elapsed - beatTime;
  const beatIndex = Phaser.Math.Clamp(nearestBeat, 0, QUICK_SETUP_BEAT_COUNT - 1);
  return { beatIndex, deltaMs, onBeat: isQuickSetupOnBeat(deltaMs) };
}

export { QUICK_SETUP_ON_BEAT_MS };
