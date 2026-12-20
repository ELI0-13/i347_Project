import type { AudioManager } from './AudioManager';
import type { BeatSystem } from './BeatSystem';

/** Follow-up resyncs after WebAudio startup — skip 0 ms to avoid replaying countdown beats. */
export const PLAYBACK_RESYNC_DELAYS_MS = [60, 150];

/** Lock the beat grid to live audio playback when rhythm is running. */
export function syncBeatToPlayback(
  beatSystem: BeatSystem,
  audio: AudioManager,
  nowMs: number,
  resetBeatIndex = true,
): void {
  if (!beatSystem.isRunning) return;
  beatSystem.syncToPlayback(audio.getPlaybackMs(), nowMs, resetBeatIndex);
}

/** After the opening countdown — lock grid to audio without disturbing beat ticks mid-countdown. */
export function alignRhythmAfterInitialCountdown(
  scene: Phaser.Scene,
  beatSystem: BeatSystem,
  audio: AudioManager,
): void {
  syncBeatToPlayback(beatSystem, audio, scene.time.now);
  schedulePlaybackResync(scene, beatSystem, audio);
}

export function schedulePlaybackResync(
  scene: Phaser.Scene,
  beatSystem: BeatSystem,
  audio: AudioManager,
  isStillValid?: () => boolean,
): void {
  for (const delay of PLAYBACK_RESYNC_DELAYS_MS) {
    scene.time.delayedCall(delay, () => {
      if (isStillValid && !isStillValid()) return;
      // Skip while beat grid is frozen — resync after resume would fight accumulatedPauseMs.
      if (beatSystem.isPaused) return;
      // Don't reset beat index — avoids replaying/catching up beats during gameplay.
      syncBeatToPlayback(beatSystem, audio, scene.time.now, false);
    });
  }
}
