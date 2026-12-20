import { PERFECT_WINDOW_MS, SMG_BEAT_WINDOW_PENALTY_MS, SMG_PERFECT_WINDOW_PENALTY_MS, SMG_RELOAD_MISS_STREAK_REDUCTION, RAILGUN_BEAT_WINDOW_PENALTY_MS, RAILGUN_PERFECT_WINDOW_PENALTY_MS, SURVIVOR_PLAYER_MAX_HEALTH } from '../config/GameConfig';
import type { BeatSystem } from './BeatSystem';
import type { GameSettings } from './GameSettings';
import { getSettings } from './GameSettings';
import type { RhythmGate } from './RhythmGate';

export type Difficulty = 'newbie' | 'easy' | 'medium' | 'hard';

export interface DifficultyModifiers {
  beatWindowBonusMs: number;
  perfectWindowBonusMs: number;
  enemyRampMult: number;
  enemyHealthBonus: number;
  spawnIntervalMult: number;
  aiSmartnessMult: number;
  waveIntensityMult: number;
  /** Consecutive off-beat shots before the gun jams (medium = 3). */
  reloadMissStreak: number;
  /** Survivor starting max HP offset from medium baseline (+1 per rank easier, −1 harder). */
  survivorBaseHpOffset: number;
  /** Survivor in-run XP and end-of-run skill coin multiplier (medium = 1). */
  survivorXpMult: number;
}

const DIFFICULTY_ORDER: Difficulty[] = ['newbie', 'easy', 'medium', 'hard'];

export { DIFFICULTY_ORDER };

export const DIFFICULTY_MODIFIERS: Record<Difficulty, DifficultyModifiers> = {
  newbie: {
    beatWindowBonusMs: 35,
    perfectWindowBonusMs: 18,
    enemyRampMult: 0.55,
    enemyHealthBonus: -2,
    spawnIntervalMult: 1.6,
    aiSmartnessMult: 0.5,
    waveIntensityMult: 0.65,
    reloadMissStreak: 5,
    survivorBaseHpOffset: 2,
    survivorXpMult: 0.7,
  },
  easy: {
    beatWindowBonusMs: 20,
    perfectWindowBonusMs: 10,
    enemyRampMult: 0.72,
    enemyHealthBonus: -1,
    spawnIntervalMult: 1.35,
    aiSmartnessMult: 0.65,
    waveIntensityMult: 0.8,
    reloadMissStreak: 4,
    survivorBaseHpOffset: 1,
    survivorXpMult: 0.85,
  },
  medium: {
    beatWindowBonusMs: 0,
    perfectWindowBonusMs: 0,
    enemyRampMult: 1,
    enemyHealthBonus: 0,
    spawnIntervalMult: 1,
    aiSmartnessMult: 1,
    waveIntensityMult: 1,
    reloadMissStreak: 3,
    survivorBaseHpOffset: 0,
    survivorXpMult: 1,
  },
  hard: {
    beatWindowBonusMs: -15,
    perfectWindowBonusMs: -8,
    enemyRampMult: 1.4,
    enemyHealthBonus: 1,
    spawnIntervalMult: 0.75,
    aiSmartnessMult: 1.35,
    waveIntensityMult: 1.25,
    reloadMissStreak: 2,
    survivorBaseHpOffset: -1,
    survivorXpMult: 1.25,
  },
};

export function getDifficultyModifiers(settings?: GameSettings): DifficultyModifiers {
  const difficulty = (settings ?? getSettings()).difficulty ?? 'medium';
  return DIFFICULTY_MODIFIERS[difficulty];
}

/** Survivor in-run XP and end-of-run skill coin multiplier (medium = 1). */
export function getSurvivorXpMult(settings?: GameSettings): number {
  return getDifficultyModifiers(settings).survivorXpMult;
}

/** Survivor run starting max HP — medium is baseline; ±1 per difficulty rank (min 1). */
export function getSurvivorDifficultyBaseMaxHealth(settings?: GameSettings): number {
  const offset = getDifficultyModifiers(settings).survivorBaseHpOffset;
  return Math.max(1, SURVIVOR_PLAYER_MAX_HEALTH + offset);
}

export function getReloadMissStreak(
  settings?: GameSettings,
  hasSmg = false,
  mercyBonus = 0,
): number {
  const base = getDifficultyModifiers(settings).reloadMissStreak;
  const withMercy = base + Math.max(0, mercyBonus);
  if (!hasSmg) return withMercy;
  return Math.max(1, withMercy - SMG_RELOAD_MISS_STREAK_REDUCTION);
}

export function getSmgRhythmPenalties(hasSmg: boolean): { beatWindowMs: number; perfectWindowMs: number } {
  if (!hasSmg) {
    return { beatWindowMs: 0, perfectWindowMs: 0 };
  }
  return {
    beatWindowMs: SMG_BEAT_WINDOW_PENALTY_MS,
    perfectWindowMs: SMG_PERFECT_WINDOW_PENALTY_MS,
  };
}

export function getRailgunRhythmPenalties(hasRailgun: boolean): { beatWindowMs: number; perfectWindowMs: number } {
  if (!hasRailgun) {
    return { beatWindowMs: 0, perfectWindowMs: 0 };
  }
  return {
    beatWindowMs: RAILGUN_BEAT_WINDOW_PENALTY_MS,
    perfectWindowMs: RAILGUN_PERFECT_WINDOW_PENALTY_MS,
  };
}

/** Combined timing penalties — railgun and SMG are mutually exclusive in normal play. */
export function getWeaponRhythmPenalties(
  hasSmg: boolean,
  hasRailgun: boolean,
): { beatWindowMs: number; perfectWindowMs: number } {
  if (hasRailgun) return getRailgunRhythmPenalties(true);
  return getSmgRhythmPenalties(hasSmg);
}

export function getDifficultyLabel(difficulty: Difficulty): string {
  switch (difficulty) {
    case 'newbie':
      return 'NEWBIE';
    case 'easy':
      return 'EASY';
    case 'hard':
      return 'HARD';
    default:
      return 'MEDIUM';
  }
}

export function cycleDifficulty(current: Difficulty, delta: number): Difficulty {
  const index = DIFFICULTY_ORDER.indexOf(current);
  const next = (index + delta + DIFFICULTY_ORDER.length) % DIFFICULTY_ORDER.length;
  return DIFFICULTY_ORDER[next];
}

export function getEffectiveBeatWindowMs(
  baseBeatWindowMs: number,
  upgradeBonusMs = 0,
  settings?: GameSettings,
): number {
  const mods = getDifficultyModifiers(settings);
  return Math.max(45, baseBeatWindowMs + upgradeBonusMs + mods.beatWindowBonusMs);
}

export function getEffectivePerfectWindowMs(
  upgradeBonusMs = 0,
  settings?: GameSettings,
): number {
  const mods = getDifficultyModifiers(settings);
  return Math.max(18, PERFECT_WINDOW_MS + upgradeBonusMs + mods.perfectWindowBonusMs);
}

/** Scale time-based survivor danger (1 = run start). */
export function scaleSurvivorDifficulty(raw: number, settings?: GameSettings): number {
  const mods = getDifficultyModifiers(settings);
  return 1 + (raw - 1) * mods.enemyRampMult;
}

export function getDifficultyDetailText(difficulty: Difficulty): string {
  const m = DIFFICULTY_MODIFIERS[difficulty];
  const beatSign = m.beatWindowBonusMs >= 0 ? '+' : '';
  const perfectSign = m.perfectWindowBonusMs >= 0 ? '+' : '';
  const rampPct = Math.round(m.enemyRampMult * 100);
  const wavePct = Math.round(m.waveIntensityMult * 100);
  const aiPct = Math.round(m.aiSmartnessMult * 100);

  const survivorHp = Math.max(1, SURVIVOR_PLAYER_MAX_HEALTH + m.survivorBaseHpOffset);
  const xpPct = Math.round(m.survivorXpMult * 100);

  if (difficulty === 'newbie') {
    return [
      'Gentlest timing windows and slowest enemy escalation.',
      'Fewer enemies per wave, weaker AI, and less bonus HP scaling.',
      `Survivor: ${survivorHp} max HP (medium = ${SURVIVOR_PLAYER_MAX_HEALTH}).`,
      `XP & skill coins: ${xpPct}% of medium.`,
      `Gun jams after ${m.reloadMissStreak} off-beat or spammed shots in a row.`,
      'Best for learning beats, movement, and combat basics.',
    ].join('\n');
  }

  if (difficulty === 'medium') {
    return [
      'Standard timing windows and enemy escalation.',
      'Baseline wave size, AI, and enemy HP scaling.',
      `Survivor: ${survivorHp} max HP.`,
      'XP & skill coins: baseline rewards.',
      `Gun jams after ${m.reloadMissStreak} off-beat or spammed shots in a row.`,
    ].join('\n');
  }

  const lines = [
    `Timing: ${beatSign}${m.beatWindowBonusMs}ms good window, ${perfectSign}${m.perfectWindowBonusMs}ms perfect window`,
    `Survivor: ${survivorHp} max HP (medium = ${SURVIVOR_PLAYER_MAX_HEALTH}).`,
    `XP & skill coins: ${xpPct}% of medium.`,
    `Gun jam: ${m.reloadMissStreak} off-beat or spammed shots in a row`,
    `Enemy ramp: ${rampPct}% speed · Waves: ${wavePct}% size · AI: ${aiPct}% aggression`,
  ];

  if (m.enemyHealthBonus !== 0) {
    lines.push(
      m.enemyHealthBonus > 0
        ? 'Enemies gain +1 bonus HP from scaling'
        : 'Reduced bonus HP from scaling',
    );
  }

  if (m.spawnIntervalMult !== 1) {
    const spawnPct = Math.round(m.spawnIntervalMult * 100);
    lines.push(`Spawn pacing: ${spawnPct}% (${spawnPct > 100 ? 'slower' : 'faster'} ambient spawns)`);
  }

  return lines.join('\n');
}

export function applyRhythmDifficulty(
  beatSystem: BeatSystem,
  rhythmGate: RhythmGate,
  baseBeatWindowMs: number,
  upgradeBeatBonus: number,
  upgradePerfectBonus: number,
  subdivisions: number,
  settings?: GameSettings,
  nowMs?: number,
  shootSubdivisions = 1,
  hasSmg = false,
  hasRailgun = false,
): void {
  const prevInterval = beatSystem.beatIntervalMs;
  const weaponPen = getWeaponRhythmPenalties(hasSmg, hasRailgun);
  const beatWindow = Math.max(
    45,
    getEffectiveBeatWindowMs(baseBeatWindowMs, upgradeBeatBonus, settings) - weaponPen.beatWindowMs,
  );
  const perfectWindow = Math.max(
    18,
    getEffectivePerfectWindowMs(upgradePerfectBonus, settings) - weaponPen.perfectWindowMs,
  );
  const mods = getDifficultyModifiers(settings);
  beatSystem.setSubdivisions(subdivisions);
  beatSystem.setBeatWindow(beatWindow);
  beatSystem.setPerfectWindowBonus(upgradePerfectBonus + mods.perfectWindowBonusMs);
  rhythmGate.configure(
    beatSystem.effectiveBpm,
    beatWindow,
    subdivisions,
    perfectWindow,
    beatSystem.tempoMultValue > 1.01,
    shootSubdivisions,
    hasRailgun,
  );
  if (nowMs !== undefined) {
    // Coarser grid (e.g. rapid fire ending) — reset index so beats don't stall for seconds.
    const gridCoarsened = beatSystem.beatIntervalMs > prevInterval;
    beatSystem.resyncGrid(nowMs, gridCoarsened);
  }
}
