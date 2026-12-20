import type { SongDefinition } from '../types';
import type { CompressionPreset, EqBandGains } from './AudioProcessingConfig';
import { DEFAULT_EQ_BAND_DB, resolveCompressionPreset, resolveEqBandDb } from './AudioProcessingConfig';
import type { KeyBindings } from './ControlBindings';
import type { GunSoundPack } from '../config/GunSfx';
import { GUN_SOUND_PACK_ORDER } from '../config/GunSfx';
import type { Difficulty } from './DifficultyConfig';
import { DIFFICULTY_ORDER } from './DifficultyConfig';
import type { GoreLifespan } from './GoreLifespanConfig';
import { resolveGoreLifespan } from './GoreLifespanConfig';
import type { FpsCap } from './PerformanceConfig';
import { applyPotatoPreset, resolveFpsCap } from './PerformanceConfig';

export type { CompressionPreset, EqBandGains } from './AudioProcessingConfig';

export type { GunSoundPack } from '../config/GunSfx';
export type { Difficulty } from './DifficultyConfig';
export type { GoreLifespan } from './GoreLifespanConfig';

export interface GameSettings {
  /** 0–1 global volume multiplier for all game audio */
  masterVolume: number;
  /** 0–1 music channel (× master) */
  musicVolume: number;
  /** 0–1 SFX channel (× master) */
  sfxVolume: number;
  /** 0–1 metronome channel (× master) */
  metronomeVolume: number;
  /** Extra audio/rhythm offset (ms) — TV/speaker/Bluetooth lag */
  materialDelayMs: number;
  /** CRT scanline + vignette post-processing */
  crtScanlinesEnabled: boolean;
  /** Border spectrum reward on 25+ perfect streak (disable to turn off the effect) */
  comboSpectrumEnabled: boolean;
  /** Trance: continuous bar-synced color drift */
  tranceColorPhaseEnabled: boolean;
  /** Trance: world / floor breathing with the beat phase */
  tranceWorldBreathEnabled: boolean;
  /** Trance: CRT vignette breathe with beat / bass */
  tranceCrtBreatheEnabled: boolean;
  /** Trance: enemies pulse / silhouette on the beat */
  tranceEnemyPulseEnabled: boolean;
  /** Trance: soft bass glow under the player */
  tranceBassBloomEnabled: boolean;
  /** Trance: brief dim on kicks (visual sidechain) */
  tranceSidechainEnabled: boolean;
  /** Trance: unlock / ramp layers with perfect streak */
  tranceHypnosisLadderEnabled: boolean;
  /** Trance: amplify on-beat hits, dry offbeat cosmetics */
  tranceGridHitsEnabled: boolean;
  /** On-beat shot feedback: procedural retro vs sampled gun hits */
  gunSoundPack: GunSoundPack;
  /** Combat pacing and timing tolerance */
  difficulty: Difficulty;
  /** Survivor — periodic CEO easter-egg enemy */
  ceoSpawnEnabled: boolean;
  /** Crowd cheer + clap hype on long perfect streaks */
  cheerHypeEnabled: boolean;
  /** Blood pools, trails, and hit gore */
  goreEnabled: boolean;
  /** How long ground blood persists before fading */
  goreLifespan: GoreLifespan;
  /** Fewer particles, flashes, and camera punch */
  reducedEffectsEnabled: boolean;
  /** Game-loop frame cap */
  fpsCap: FpsCap;
  /** Boot only essential audio; load the rest in the menu background */
  lazyLoadAudio: boolean;
  /** Master-bus glue compression preset */
  compressionPreset: CompressionPreset;
  /** Personal master EQ per band in dB (−12…+12) */
  eqBandDb: EqBandGains;
  /** Rebindable keyboard actions (Phaser key codes). */
  keyBindings?: Partial<KeyBindings>;
  /** User chose "Do not show again" on the photosensitivity warning. */
  skipPhotosensitivityWarning: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  masterVolume: 0.25,
  musicVolume: 0.5,
  sfxVolume: 0.5,
  metronomeVolume: 0.6,
  materialDelayMs: 0,
  crtScanlinesEnabled: true,
  comboSpectrumEnabled: true,
  tranceColorPhaseEnabled: true,
  tranceWorldBreathEnabled: true,
  tranceCrtBreatheEnabled: true,
  tranceEnemyPulseEnabled: true,
  tranceBassBloomEnabled: true,
  tranceSidechainEnabled: true,
  tranceHypnosisLadderEnabled: true,
  tranceGridHitsEnabled: true,
  gunSoundPack: 'gun',
  difficulty: 'medium',
  ceoSpawnEnabled: true,
  cheerHypeEnabled: true,
  goreEnabled: true,
  goreLifespan: 'standard',
  reducedEffectsEnabled: false,
  fpsCap: '60',
  lazyLoadAudio: true,
  compressionPreset: 'standard',
  eqBandDb: [...DEFAULT_EQ_BAND_DB],
  skipPhotosensitivityWarning: false,
};

const STORAGE_KEY = 'beatdown_settings_v1';
const LAUNCH_KEY = 'beatdown_has_launched_v1';
const BEAT_SYNC_KEY = 'beatdown_beat_sync_v1';

/** True until the player completes the first-run beat sync successfully. */
export function hasCompletedBeatSync(): boolean {
  try {
    if (localStorage.getItem(BEAT_SYNC_KEY) === '1') return true;
    // Legacy flag from builds that only tracked "has launched" once.
    return localStorage.getItem(LAUNCH_KEY) === '1';
  } catch {
    return false;
  }
}

export function markBeatSyncComplete(): void {
  try {
    localStorage.setItem(BEAT_SYNC_KEY, '1');
    localStorage.setItem(LAUNCH_KEY, '1');
  } catch {
    // ignore quota / private mode
  }
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      masterVolume: clamp01(parsed.masterVolume ?? DEFAULT_SETTINGS.masterVolume),
      musicVolume: clamp01(parsed.musicVolume ?? DEFAULT_SETTINGS.musicVolume),
      sfxVolume: clamp01(parsed.sfxVolume ?? DEFAULT_SETTINGS.sfxVolume),
      metronomeVolume: clamp01(parsed.metronomeVolume ?? DEFAULT_SETTINGS.metronomeVolume),
      materialDelayMs: clamp(
        Math.round(parsed.materialDelayMs ?? DEFAULT_SETTINGS.materialDelayMs),
        -200,
        200,
      ),
      crtScanlinesEnabled: parsed.crtScanlinesEnabled ?? DEFAULT_SETTINGS.crtScanlinesEnabled,
      comboSpectrumEnabled: resolveComboSpectrumEnabled(parsed),
      tranceColorPhaseEnabled:
        parsed.tranceColorPhaseEnabled ?? DEFAULT_SETTINGS.tranceColorPhaseEnabled,
      tranceWorldBreathEnabled:
        parsed.tranceWorldBreathEnabled ?? DEFAULT_SETTINGS.tranceWorldBreathEnabled,
      tranceCrtBreatheEnabled:
        parsed.tranceCrtBreatheEnabled ?? DEFAULT_SETTINGS.tranceCrtBreatheEnabled,
      tranceEnemyPulseEnabled:
        parsed.tranceEnemyPulseEnabled ?? DEFAULT_SETTINGS.tranceEnemyPulseEnabled,
      tranceBassBloomEnabled:
        parsed.tranceBassBloomEnabled ?? DEFAULT_SETTINGS.tranceBassBloomEnabled,
      tranceSidechainEnabled:
        parsed.tranceSidechainEnabled ?? DEFAULT_SETTINGS.tranceSidechainEnabled,
      tranceHypnosisLadderEnabled:
        parsed.tranceHypnosisLadderEnabled ?? DEFAULT_SETTINGS.tranceHypnosisLadderEnabled,
      tranceGridHitsEnabled:
        parsed.tranceGridHitsEnabled ?? DEFAULT_SETTINGS.tranceGridHitsEnabled,
      gunSoundPack: resolveGunSoundPack(parsed.gunSoundPack),
      difficulty: resolveDifficulty(parsed.difficulty),
      ceoSpawnEnabled:
        parsed.ceoSpawnEnabled
        ?? (parsed as { liliSpawnEnabled?: boolean }).liliSpawnEnabled
        ?? DEFAULT_SETTINGS.ceoSpawnEnabled,
      cheerHypeEnabled: parsed.cheerHypeEnabled ?? DEFAULT_SETTINGS.cheerHypeEnabled,
      goreEnabled: parsed.goreEnabled ?? DEFAULT_SETTINGS.goreEnabled,
      goreLifespan: resolveGoreLifespan(parsed.goreLifespan),
      reducedEffectsEnabled:
        parsed.reducedEffectsEnabled ?? DEFAULT_SETTINGS.reducedEffectsEnabled,
      fpsCap: resolveFpsCap(parsed.fpsCap),
      lazyLoadAudio: parsed.lazyLoadAudio ?? DEFAULT_SETTINGS.lazyLoadAudio,
      compressionPreset: resolveCompressionPreset(parsed.compressionPreset),
      eqBandDb: resolveEqBandDb(parsed.eqBandDb),
      keyBindings: resolveKeyBindings(parsed.keyBindings),
      skipPhotosensitivityWarning:
        parsed.skipPhotosensitivityWarning ?? DEFAULT_SETTINGS.skipPhotosensitivityWarning,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

export function applyMaterialDelay(song: SongDefinition, materialDelayMs: number): SongDefinition {
  return {
    ...song,
    offsetMs: (song.offsetMs ?? 0) + materialDelayMs,
  };
}

export function getSettings(): GameSettings {
  return loadSettings();
}

export function isComboSpectrumEnabled(settings?: GameSettings): boolean {
  return (settings ?? loadSettings()).comboSpectrumEnabled;
}

export function isCheerHypeEnabled(settings?: GameSettings): boolean {
  return (settings ?? loadSettings()).cheerHypeEnabled;
}

export function isGoreEnabled(settings?: GameSettings): boolean {
  return (settings ?? loadSettings()).goreEnabled;
}

export function isReducedEffectsEnabled(settings?: GameSettings): boolean {
  return (settings ?? loadSettings()).reducedEffectsEnabled;
}

export function isLazyLoadAudioEnabled(settings?: GameSettings): boolean {
  return (settings ?? loadSettings()).lazyLoadAudio;
}

/** Persist lazy-load choice from the pre-boot screen (must run before Phaser starts). */
export function setLazyLoadAudio(enabled: boolean): void {
  saveSettings({ ...loadSettings(), lazyLoadAudio: enabled });
}

export function shouldShowPhotosensitivityWarning(): boolean {
  return !loadSettings().skipPhotosensitivityWarning;
}

export function dismissPhotosensitivityWarning(skipFuture: boolean): void {
  if (!skipFuture) return;
  saveSettings({ ...loadSettings(), skipPhotosensitivityWarning: true });
}

export interface BootStartupOptions {
  lazyLoadAudio: boolean;
  potatoMode: boolean;
  reducedEffectsEnabled: boolean;
  goreEnabled: boolean;
}

/** Apply first-run startup toggles before Phaser boots. */
export function applyBootStartupOptions(options: BootStartupOptions): void {
  let settings = { ...loadSettings(), lazyLoadAudio: options.lazyLoadAudio };
  if (options.potatoMode) {
    settings = applyPotatoPreset(settings);
  } else {
    settings = {
      ...settings,
      reducedEffectsEnabled: options.reducedEffectsEnabled,
      goreEnabled: options.goreEnabled,
    };
  }
  saveSettings(settings);
}

/** Channel volume scaled by global master (what actually reaches the speakers). */
export function effectiveVolume(channelVolume: number, settings?: GameSettings): number {
  const s = settings ?? loadSettings();
  return clamp01(s.masterVolume) * clamp01(channelVolume);
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function resolveComboSpectrumEnabled(parsed: Partial<GameSettings>): boolean {
  if (parsed.comboSpectrumEnabled !== undefined) return parsed.comboSpectrumEnabled;
  return DEFAULT_SETTINGS.comboSpectrumEnabled;
}

function resolveDifficulty(value: unknown): Difficulty {
  if (typeof value === 'string' && (DIFFICULTY_ORDER as string[]).includes(value)) {
    return value as Difficulty;
  }
  return 'medium';
}

function resolveGunSoundPack(value: unknown): GunSoundPack {
  if (typeof value === 'string' && (GUN_SOUND_PACK_ORDER as string[]).includes(value)) {
    return value as GunSoundPack;
  }
  return 'gun';
}

function resolveKeyBindings(value: unknown): Partial<KeyBindings> | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Partial<KeyBindings>;
  const next: Partial<KeyBindings> = {};
  if (typeof raw.melee === 'number') next.melee = raw.melee;
  if (typeof raw.dash === 'number') next.dash = raw.dash;
  if (typeof raw.pause === 'number') next.pause = raw.pause;
  if (typeof raw.shoot === 'number') next.shoot = raw.shoot;
  if (typeof raw.shootAlt === 'number') next.shootAlt = raw.shootAlt;
  if (typeof raw.grenade === 'number') next.grenade = raw.grenade;
  if (typeof raw.reload === 'number') next.reload = raw.reload;
  if (typeof raw.medic === 'number') next.medic = raw.medic;
  if (typeof raw.bulletTime === 'number') next.bulletTime = raw.bulletTime;
  if (typeof raw.moveUp === 'number') next.moveUp = raw.moveUp;
  if (typeof raw.moveDown === 'number') next.moveDown = raw.moveDown;
  if (typeof raw.moveLeft === 'number') next.moveLeft = raw.moveLeft;
  if (typeof raw.moveRight === 'number') next.moveRight = raw.moveRight;
  return Object.keys(next).length > 0 ? next : undefined;
}
