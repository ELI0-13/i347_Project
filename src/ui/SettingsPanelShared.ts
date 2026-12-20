import { cycleGunSoundPack, getGunSoundPackLabel } from '../config/GunSfx';
import {
  adjustEqBandGains,
  cycleCompressionPreset,
  eqRowIdToBandIndex,
  formatEqBandDb,
  getCompressionPresetLabel,
  isEqBandRow,
} from '../core/AudioProcessingConfig';
import { BorderSpectrogram } from '../core/BorderSpectrogram';
import { cycleDifficulty, getDifficultyLabel } from '../core/DifficultyConfig';
import { cycleGoreLifespan, getGoreLifespanLabel } from '../core/GoreLifespanConfig';
import { cycleFpsCap, getFpsCapLabel } from '../core/PerformanceConfig';
import { MasterGlueCompressor } from '../core/MasterGlueCompressor';
import type { GameSettings } from '../core/GameSettings';
import {
  getControlsInfoValue,
  getSettingDetailText,
  isVolumeSliderRow,
  type SettingRowDef,
  type SettingRowId,
} from './SettingsTabConfig';

export interface SettingRowDisplayExtras {
  calibratorRunning?: boolean;
  quickSetupReady?: boolean;
}

export function getSettingRowValue(
  rowId: SettingRowId,
  settings: GameSettings,
  extras: SettingRowDisplayExtras = {},
): string {
  switch (rowId) {
    case 'master':
      return `${Math.round(settings.masterVolume * 100)}%`;
    case 'music':
      return `${Math.round(settings.musicVolume * 100)}%`;
    case 'sfx':
      return `${Math.round(settings.sfxVolume * 100)}%`;
    case 'gunsound':
      return getGunSoundPackLabel(settings.gunSoundPack);
    case 'metronome':
      return `${Math.round(settings.metronomeVolume * 100)}%`;
    case 'delay':
      return `${settings.materialDelayMs >= 0 ? '+' : ''}${settings.materialDelayMs} ms`;
    case 'crt':
      return settings.crtScanlinesEnabled ? 'ON' : 'OFF';
    case 'spectrogram':
      return settings.comboSpectrumEnabled ? 'ON' : 'OFF';
    case 'trance_color':
      return settings.tranceColorPhaseEnabled ? 'ON' : 'OFF';
    case 'trance_breath':
      return settings.tranceWorldBreathEnabled ? 'ON' : 'OFF';
    case 'trance_crt':
      return settings.tranceCrtBreatheEnabled ? 'ON' : 'OFF';
    case 'trance_enemy':
      return settings.tranceEnemyPulseEnabled ? 'ON' : 'OFF';
    case 'trance_bass':
      return settings.tranceBassBloomEnabled ? 'ON' : 'OFF';
    case 'trance_sidechain':
      return settings.tranceSidechainEnabled ? 'ON' : 'OFF';
    case 'trance_ladder':
      return settings.tranceHypnosisLadderEnabled ? 'ON' : 'OFF';
    case 'trance_grid_hits':
      return settings.tranceGridHitsEnabled ? 'ON' : 'OFF';
    case 'potato_preset':
      return 'APPLY';
    case 'reduced_effects':
      return settings.reducedEffectsEnabled ? 'ON' : 'OFF';
    case 'fps_cap':
      return getFpsCapLabel(settings.fpsCap);
    case 'lazy_audio':
      return settings.lazyLoadAudio ? 'ON' : 'OFF';
    case 'gore_lifespan':
      return getGoreLifespanLabel(settings.goreLifespan);
    case 'difficulty':
      return getDifficultyLabel(settings.difficulty);
    case 'ceo_spawn':
      return settings.ceoSpawnEnabled ? 'ON' : 'OFF';
    case 'cheer_hype':
      return settings.cheerHypeEnabled ? 'ON' : 'OFF';
    case 'gore':
      return settings.goreEnabled ? 'ON' : 'OFF';
    case 'compression':
      return getCompressionPresetLabel(settings.compressionPreset);
    case 'quicksetup':
      return extras.calibratorRunning ? 'RUNNING…' : 'READY';
    case 'import':
      return 'OPEN';
    default:
      if (isEqBandRow(rowId)) {
        return formatEqBandDb(settings.eqBandDb[eqRowIdToBandIndex(rowId)]);
      }
      return getControlsInfoValue(rowId, settings);
  }
}

export function applySettingAdjustment(
  settings: GameSettings,
  rowId: SettingRowId,
  delta: number,
  scene?: Phaser.Scene,
): GameSettings {
  const next = { ...settings };

  switch (rowId) {
    case 'master':
      next.masterVolume = Phaser.Math.Clamp(
        Math.round((next.masterVolume + delta * 0.05) * 100) / 100,
        0,
        1,
      );
      break;
    case 'music':
      next.musicVolume = Phaser.Math.Clamp(
        Math.round((next.musicVolume + delta * 0.05) * 100) / 100,
        0,
        1,
      );
      break;
    case 'sfx':
      next.sfxVolume = Phaser.Math.Clamp(
        Math.round((next.sfxVolume + delta * 0.05) * 100) / 100,
        0,
        1,
      );
      break;
    case 'gunsound':
      next.gunSoundPack = cycleGunSoundPack(next.gunSoundPack, delta);
      break;
    case 'metronome':
      next.metronomeVolume = Phaser.Math.Clamp(
        Math.round((next.metronomeVolume + delta * 0.05) * 100) / 100,
        0,
        1,
      );
      break;
    case 'delay':
      next.materialDelayMs = Phaser.Math.Clamp(next.materialDelayMs + delta * 5, -200, 200);
      break;
    case 'crt':
      next.crtScanlinesEnabled = !next.crtScanlinesEnabled;
      break;
    case 'spectrogram':
      next.comboSpectrumEnabled = !next.comboSpectrumEnabled;
      if (scene) BorderSpectrogram.syncScene(scene);
      break;
    case 'trance_color':
      next.tranceColorPhaseEnabled = !next.tranceColorPhaseEnabled;
      break;
    case 'trance_breath':
      next.tranceWorldBreathEnabled = !next.tranceWorldBreathEnabled;
      break;
    case 'trance_crt':
      next.tranceCrtBreatheEnabled = !next.tranceCrtBreatheEnabled;
      break;
    case 'trance_enemy':
      next.tranceEnemyPulseEnabled = !next.tranceEnemyPulseEnabled;
      break;
    case 'trance_bass':
      next.tranceBassBloomEnabled = !next.tranceBassBloomEnabled;
      break;
    case 'trance_sidechain':
      next.tranceSidechainEnabled = !next.tranceSidechainEnabled;
      break;
    case 'trance_ladder':
      next.tranceHypnosisLadderEnabled = !next.tranceHypnosisLadderEnabled;
      break;
    case 'trance_grid_hits':
      next.tranceGridHitsEnabled = !next.tranceGridHitsEnabled;
      break;
    case 'reduced_effects':
      next.reducedEffectsEnabled = !next.reducedEffectsEnabled;
      break;
    case 'fps_cap':
      next.fpsCap = cycleFpsCap(next.fpsCap, delta);
      break;
    case 'lazy_audio':
      next.lazyLoadAudio = !next.lazyLoadAudio;
      break;
    case 'gore_lifespan':
      next.goreLifespan = cycleGoreLifespan(next.goreLifespan, delta);
      break;
    case 'difficulty':
      next.difficulty = cycleDifficulty(next.difficulty, delta);
      break;
    case 'ceo_spawn':
      next.ceoSpawnEnabled = !next.ceoSpawnEnabled;
      break;
    case 'cheer_hype':
      next.cheerHypeEnabled = !next.cheerHypeEnabled;
      break;
    case 'gore':
      next.goreEnabled = !next.goreEnabled;
      break;
    case 'compression':
      next.compressionPreset = cycleCompressionPreset(next.compressionPreset, delta);
      if (scene) MasterGlueCompressor.refresh(scene);
      break;
    default:
      if (isEqBandRow(rowId)) {
        next.eqBandDb = adjustEqBandGains(next.eqBandDb, eqRowIdToBandIndex(rowId), delta);
        if (scene) MasterGlueCompressor.refresh(scene);
      }
      break;
  }

  return next;
}

export function getVolumeSliderLevel(rowId: SettingRowId, settings: GameSettings): number {
  switch (rowId) {
    case 'master':
      return settings.masterVolume;
    case 'music':
      return settings.musicVolume;
    case 'sfx':
      return settings.sfxVolume;
    case 'metronome':
      return settings.metronomeVolume;
    default:
      return 0;
  }
}

export function setVolumeSliderLevel(
  settings: GameSettings,
  rowId: SettingRowId,
  level: number,
): GameSettings {
  const v = Phaser.Math.Clamp(Math.round(level * 100) / 100, 0, 1);
  const next = { ...settings };
  switch (rowId) {
    case 'master':
      next.masterVolume = v;
      break;
    case 'music':
      next.musicVolume = v;
      break;
    case 'sfx':
      next.sfxVolume = v;
      break;
    case 'metronome':
      next.metronomeVolume = v;
      break;
  }
  return next;
}

export function formatSettingRowText(
  row: SettingRowDef,
  value: string,
  selected: boolean,
  selectedMarker: '▶' | '▸' = '▶',
  maxChars?: number,
): string {
  const prefix = selected ? `${selectedMarker} ` : '  ';
  let line: string;
  if (row.kind === 'binding') {
    line = `${prefix}${row.label}  [ ${value} ]`;
  } else {
    line = value ? `${prefix}${row.label}  ${value}` : `${prefix}${row.label}`;
  }
  if (maxChars && line.length > maxChars) {
    return `${line.slice(0, maxChars - 1)}…`;
  }
  return line;
}

export function getSettingRowDetailText(
  rowId: SettingRowId,
  settings: GameSettings,
  extras?: {
    calibratorStatus?: string;
    calibratorRunning?: boolean;
  },
): string {
  if (rowId === 'quicksetup' && extras?.calibratorRunning) {
    return extras.calibratorStatus ?? '';
  }
  return clampSettingDetailText(
    getSettingDetailText(rowId, {
      calibratorStatus: extras?.calibratorStatus,
      calibratorRunning: extras?.calibratorRunning,
      difficulty: settings.difficulty,
      compressionPreset: settings.compressionPreset,
      goreLifespan: settings.goreLifespan,
      fpsCap: settings.fpsCap,
    }),
  );
}

export type SettingsPanelContext = 'menu' | 'pause';

export function settingsTextWrapWidth(panelW: number): number {
  return panelW - 48;
}

export function clampSettingDetailText(text: string, maxLines = 3): string {
  const lines = text.split('\n').filter((line) => line.length > 0);
  if (lines.length <= maxLines) return lines.join('\n');
  return lines.slice(0, maxLines).join('\n');
}

export function computeSettingsRowGap(
  rowCount: number,
  rowsAreaStart: number,
  rowsAreaEnd: number,
  preferredGap: number,
  minGap = 18,
): number {
  if (rowCount <= 1) return preferredGap;
  const available = rowsAreaEnd - rowsAreaStart;
  return Math.max(minGap, Math.min(preferredGap, Math.floor(available / (rowCount - 1))));
}

export interface SettingsFooterLayout {
  rowsAreaEnd: number;
  detailY: number;
  hintY: number;
  leaveY?: number;
}

/** Footer band inside a settings panel — keeps detail/hint from overlapping rows. */
export function getSettingsFooterLayout(
  panelTop: number,
  panelH: number,
  context: SettingsPanelContext,
): SettingsFooterLayout {
  const panelBottom = panelTop + panelH;
  if (context === 'pause') {
    return {
      rowsAreaEnd: panelBottom - 118,
      detailY: panelBottom - 104,
      leaveY: panelBottom - 72,
      hintY: panelBottom - 26,
    };
  }
  return {
    rowsAreaEnd: panelBottom - 96,
    detailY: panelBottom - 82,
    hintY: panelBottom - 26,
  };
}

export function estimateSettingRowMaxChars(panelW: number, fontSizePx: number): number {
  return Math.max(28, Math.floor((panelW - 40) / (fontSizePx * 0.58)));
}

export function getSettingRowHintText(
  row: SettingRowDef,
  context: SettingsPanelContext,
): string {
  if (row.id === 'import') {
    return context === 'menu'
      ? 'CLICK VALUE or ENTER — Open import   Q / E — Tabs   ESC — Back'
      : 'CLICK VALUE or ENTER — Open import   Q / E — Tabs   ESC — RESUME';
  }
  if (isVolumeSliderRow(row.id)) {
    return context === 'menu'
      ? 'DRAG SLIDER or ←→ / ENTER — Adjust   Q / E — Tabs   RMB — Back'
      : 'DRAG SLIDER or ←→ / ENTER — ADJUST   ↑↓ SELECT   Q / E — TABS   ESC — RESUME';
  }
  if (row.kind === 'binding') {
    const mouseHint =
      row.id === 'controls_shoot' || row.id === 'controls_grenade' || row.id === 'controls_melee'
        ? ' (key or mouse button)'
        : '';
    return context === 'menu'
      ? `CLICK KEYBIND or ENTER — Rebind${mouseHint}   ↑↓ SELECT   Q / E — Tabs   ESC — Cancel`
      : `CLICK KEYBIND or ENTER — Rebind${mouseHint}   ↑↓ SELECT   Q / E — TABS   ESC — RESUME`;
  }
  if (row.kind === 'info') {
    return context === 'menu'
      ? 'Q / E — Tabs   MOUSE — Move   RMB — Back'
      : '↑↓ SELECT   Q / E — TABS   ESC — RESUME';
  }
  if (row.kind === 'action') {
    return context === 'menu'
      ? 'CLICK VALUE or ENTER — Open   Q / E — Tabs   RMB — Back'
      : 'CLICK VALUE or ENTER — OPEN   ↑↓ SELECT   Q / E — TABS   ESC — RESUME';
  }
  return context === 'menu'
    ? 'CLICK VALUE or ←→ / ENTER — Adjust   Q / E — Tabs   RMB — Back'
    : 'CLICK VALUE or ←→ / ENTER — ADJUST   ↑↓ SELECT   Q / E — TABS   ESC — RESUME';
}
