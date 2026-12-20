import type { GameSettings } from './GameSettings';
import { getSettings, isReducedEffectsEnabled } from './GameSettings';
import { AudioSpectrumTap } from './AudioSpectrumTap';

/** Perfect-streak unlocks when hypnosis ladder is ON (matches combo spectrum / cheers vibe). */
export const TRANCE_UNLOCK = {
  colorPhase: 0,
  worldBreath: 0,
  enemyPulse: 10,
  crtBreathe: 15,
  sidechain: 15,
  bassBloom: 20,
  gridHits: 0,
} as const;

export type TranceLayer = keyof typeof TRANCE_UNLOCK;

export interface TranceFxRuntime {
  colorPhase: boolean;
  worldBreath: boolean;
  crtBreathe: boolean;
  enemyPulse: boolean;
  bassBloom: boolean;
  sidechain: boolean;
  gridHits: boolean;
  /** 0–1 global intensity (ladder soft-ramp + reduced FX). */
  intensity: number;
  streak: number;
}

const DEFAULT_RUNTIME: TranceFxRuntime = {
  colorPhase: true,
  worldBreath: true,
  crtBreathe: true,
  enemyPulse: true,
  bassBloom: true,
  sidechain: true,
  gridHits: true,
  intensity: 1,
  streak: 0,
};

let cached: TranceFxRuntime = { ...DEFAULT_RUNTIME };

function layerUnlocked(
  layer: TranceLayer,
  streak: number,
  ladderEnabled: boolean,
): boolean {
  if (!ladderEnabled) return true;
  return streak >= TRANCE_UNLOCK[layer];
}

/** Soft 0–1 ramp toward full strength once a layer unlocks (ladder mode). */
function ladderSoft(streak: number, unlockAt: number, ladderEnabled: boolean): number {
  if (!ladderEnabled) return 1;
  if (streak < unlockAt) return 0;
  const span = 8;
  return Phaser.Math.Clamp((streak - unlockAt) / span, 0, 1);
}

export function buildTranceFxRuntime(
  settings: GameSettings,
  perfectStreak: number,
): TranceFxRuntime {
  const ladder = settings.tranceHypnosisLadderEnabled;
  const reduced = isReducedEffectsEnabled(settings) ? 0.55 : 1;
  const peak = ladderSoft(perfectStreak, 0, ladder);
  const intensity = Phaser.Math.Clamp(
    (ladder ? 0.35 + peak * 0.65 : 1) * reduced,
    0,
    1,
  );

  const on = (enabled: boolean, layer: TranceLayer): boolean =>
    enabled && layerUnlocked(layer, perfectStreak, ladder);

  return {
    colorPhase: on(settings.tranceColorPhaseEnabled, 'colorPhase'),
    worldBreath: on(settings.tranceWorldBreathEnabled, 'worldBreath'),
    crtBreathe: on(settings.tranceCrtBreatheEnabled, 'crtBreathe'),
    enemyPulse: on(settings.tranceEnemyPulseEnabled, 'enemyPulse'),
    bassBloom: on(settings.tranceBassBloomEnabled, 'bassBloom'),
    sidechain: on(settings.tranceSidechainEnabled, 'sidechain'),
    gridHits: on(settings.tranceGridHitsEnabled, 'gridHits'),
    intensity,
    streak: perfectStreak,
  };
}

/** Call once per frame (or on settings change) from gameplay scenes. */
export function syncTranceFxCache(perfectStreak: number, settings?: GameSettings): TranceFxRuntime {
  cached = buildTranceFxRuntime(settings ?? getSettings(), perfectStreak);
  return cached;
}

export function getTranceFxRuntime(): TranceFxRuntime {
  return cached;
}

/** Mean of the lowest FFT bins (kick / sub) — 0–1. */
export function sampleBassEnergy(scene: Phaser.Scene): number {
  const data = AudioSpectrumTap.getFrequencyData(scene);
  if (!data || data.length === 0) return 0;
  const bins = Math.min(12, data.length);
  let sum = 0;
  for (let i = 0; i < bins; i++) sum += data[i];
  return Phaser.Math.Clamp(sum / (bins * 255), 0, 1);
}

/** Beat-phase pulse 0–1 (1 on the beat, 0 halfway). */
export function beatPulse01(phase: number): number {
  return (Math.cos(phase * Math.PI * 2) + 1) * 0.5;
}
