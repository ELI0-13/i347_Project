import { COMBO_SPECTRUM_MIN_STREAK } from '../core/BorderSpectrogram';
import { CHEERS_LOUD_STREAK, CHEERS_MIN_PERFECT_STREAK } from '../config/GameConfig';
import { TRANCE_UNLOCK } from '../core/TranceFx';
import {
  getCompressionDetailText,
  getEqBandDetailText,
  isEqBandRow,
} from '../core/AudioProcessingConfig';
import { formatKeyCode, getKeyBindings, rowIdToBindableAction } from '../core/ControlBindings';
import { getDifficultyDetailText, type Difficulty } from '../core/DifficultyConfig';
import { getGoreLifespanDetailText, type GoreLifespan } from '../core/GoreLifespanConfig';
import { getFpsCapDetailText, type FpsCap } from '../core/PerformanceConfig';
import type { GameSettings } from '../core/GameSettings';
export type SettingsTabId = 'audio' | 'processing' | 'graphics' | 'controls' | 'gameplay';

export type SettingRowId =
  | 'master'
  | 'music'
  | 'sfx'
  | 'gunsound'
  | 'metronome'
  | 'delay'
  | 'crt'
  | 'spectrogram'
  | 'trance_color'
  | 'trance_breath'
  | 'trance_crt'
  | 'trance_enemy'
  | 'trance_bass'
  | 'trance_sidechain'
  | 'trance_ladder'
  | 'trance_grid_hits'
  | 'potato_preset'
  | 'reduced_effects'
  | 'fps_cap'
  | 'lazy_audio'
  | 'gore_lifespan'
  | 'difficulty'
  | 'ceo_spawn'
  | 'cheer_hype'
  | 'gore'
  | 'compression'
  | 'eq_low'
  | 'eq_low_mid'
  | 'eq_mid'
  | 'eq_high_mid'
  | 'eq_high'
  | 'quicksetup'
  | 'import'
  | 'controls_move_up'
  | 'controls_move_down'
  | 'controls_move_left'
  | 'controls_move_right'
  | 'controls_aim'
  | 'controls_shoot'
  | 'controls_shoot_alt'
  | 'controls_melee'
  | 'controls_grenade'
  | 'controls_reload'
  | 'controls_medic'
  | 'controls_bullet_time'
  | 'controls_dash'
  | 'controls_pause';

export type SettingRowKind = 'setting' | 'action' | 'info' | 'binding';

export interface SettingRowDef {
  id: SettingRowId;
  label: string;
  tab: SettingsTabId;
  kind: SettingRowKind;
}

export interface SettingsTabDef {
  id: SettingsTabId;
  label: string;
}

export const SETTINGS_TABS: SettingsTabDef[] = [
  { id: 'audio', label: 'AUDIO' },
  { id: 'processing', label: 'PROCESSING' },
  { id: 'graphics', label: 'GRAPHICS' },
  { id: 'controls', label: 'CONTROLS' },
  { id: 'gameplay', label: 'GAMEPLAY' },
];

/** In-run pause menu — no gameplay tab (difficulty is chosen before the run). */
export const PAUSE_SETTINGS_TABS: SettingsTabDef[] = SETTINGS_TABS.filter(
  (tab) => tab.id !== 'gameplay',
);

const PAUSE_EXCLUDED_ROWS = new Set<SettingRowId>(['import', 'difficulty', 'ceo_spawn']);

const ROW_DEFS: SettingRowDef[] = [
  { id: 'master', label: 'MASTER VOLUME', tab: 'audio', kind: 'setting' },
  { id: 'music', label: 'MUSIC VOLUME', tab: 'audio', kind: 'setting' },
  { id: 'sfx', label: 'SFX VOLUME', tab: 'audio', kind: 'setting' },
  { id: 'metronome', label: 'METRONOME VOLUME', tab: 'audio', kind: 'setting' },
  { id: 'gunsound', label: 'GUN SOUNDS', tab: 'audio', kind: 'setting' },
  { id: 'delay', label: 'MATERIAL DELAY', tab: 'audio', kind: 'setting' },
  { id: 'quicksetup', label: 'QUICK SETUP (sync)', tab: 'audio', kind: 'action' },
  { id: 'import', label: 'IMPORT MUSIC', tab: 'audio', kind: 'action' },
  { id: 'compression', label: 'GLUE COMPRESSOR', tab: 'processing', kind: 'setting' },
  { id: 'eq_low', label: 'EQ LOW', tab: 'processing', kind: 'setting' },
  { id: 'eq_low_mid', label: 'EQ LOW-MID', tab: 'processing', kind: 'setting' },
  { id: 'eq_mid', label: 'EQ MID', tab: 'processing', kind: 'setting' },
  { id: 'eq_high_mid', label: 'EQ HIGH-MID', tab: 'processing', kind: 'setting' },
  { id: 'eq_high', label: 'EQ HIGH', tab: 'processing', kind: 'setting' },
  { id: 'crt', label: 'CRT SCANLINES', tab: 'graphics', kind: 'setting' },
  { id: 'spectrogram', label: 'COMBO SPECTRUM', tab: 'graphics', kind: 'setting' },
  { id: 'trance_ladder', label: 'HYPNOSIS LADDER', tab: 'graphics', kind: 'setting' },
  { id: 'trance_color', label: 'COLOR PHASE', tab: 'graphics', kind: 'setting' },
  { id: 'trance_breath', label: 'WORLD BREATH', tab: 'graphics', kind: 'setting' },
  { id: 'trance_crt', label: 'CRT BREATHE', tab: 'graphics', kind: 'setting' },
  { id: 'trance_enemy', label: 'ENEMY PULSE', tab: 'graphics', kind: 'setting' },
  { id: 'trance_bass', label: 'BASS BLOOM', tab: 'graphics', kind: 'setting' },
  { id: 'trance_sidechain', label: 'SIDECHAIN DIM', tab: 'graphics', kind: 'setting' },
  { id: 'trance_grid_hits', label: 'GRID HITS', tab: 'graphics', kind: 'setting' },
  { id: 'potato_preset', label: 'POTATO MODE', tab: 'graphics', kind: 'action' },
  { id: 'reduced_effects', label: 'REDUCED EFFECTS', tab: 'graphics', kind: 'setting' },
  { id: 'fps_cap', label: 'FPS LIMIT', tab: 'graphics', kind: 'setting' },
  { id: 'lazy_audio', label: 'LAZY AUDIO LOAD', tab: 'graphics', kind: 'setting' },
  { id: 'gore_lifespan', label: 'GORE LIFESPAN', tab: 'graphics', kind: 'setting' },
  { id: 'difficulty', label: 'DIFFICULTY', tab: 'gameplay', kind: 'setting' },
  { id: 'ceo_spawn', label: 'CEO SPAWN', tab: 'gameplay', kind: 'setting' },
  { id: 'cheer_hype', label: 'CHEER HYPE', tab: 'gameplay', kind: 'setting' },
  { id: 'gore', label: 'GORE', tab: 'gameplay', kind: 'setting' },
  { id: 'controls_move_up', label: 'MOVE UP', tab: 'controls', kind: 'binding' },
  { id: 'controls_move_down', label: 'MOVE DOWN', tab: 'controls', kind: 'binding' },
  { id: 'controls_move_left', label: 'MOVE LEFT', tab: 'controls', kind: 'binding' },
  { id: 'controls_move_right', label: 'MOVE RIGHT', tab: 'controls', kind: 'binding' },
  { id: 'controls_melee', label: 'MELEE KEY', tab: 'controls', kind: 'binding' },
  { id: 'controls_dash', label: 'DASH KEY', tab: 'controls', kind: 'binding' },
  { id: 'controls_pause', label: 'PAUSE KEY', tab: 'controls', kind: 'binding' },
  { id: 'controls_shoot', label: 'SHOOT', tab: 'controls', kind: 'binding' },
  { id: 'controls_shoot_alt', label: 'SHOOT ALT', tab: 'controls', kind: 'binding' },
  { id: 'controls_grenade', label: 'GRENADE', tab: 'controls', kind: 'binding' },
  { id: 'controls_reload', label: 'RELOAD', tab: 'controls', kind: 'binding' },
  { id: 'controls_medic', label: 'MEDIC SYRINGE', tab: 'controls', kind: 'binding' },
  { id: 'controls_bullet_time', label: 'CHRONO', tab: 'controls', kind: 'binding' },
  { id: 'controls_aim', label: 'AIM', tab: 'controls', kind: 'info' },
];

export function getMenuSettingsTabRows(tabId: SettingsTabId): SettingRowDef[] {
  return ROW_DEFS.filter((row) => row.tab === tabId);
}

export function getPauseSettingsTabRows(tabId: SettingsTabId): SettingRowDef[] {
  return ROW_DEFS.filter((row) => row.tab === tabId && !PAUSE_EXCLUDED_ROWS.has(row.id));
}

export function isAdjustableRow(rowId: SettingRowId): boolean {
  const def = ROW_DEFS.find((row) => row.id === rowId);
  return def?.kind === 'setting';
}

export function isBindingRow(rowId: SettingRowId): boolean {
  const def = ROW_DEFS.find((row) => row.id === rowId);
  return def?.kind === 'binding';
}

const VOLUME_SLIDER_ROW_IDS = new Set<SettingRowId>([
  'master',
  'music',
  'sfx',
  'metronome',
]);

export function isVolumeSliderRow(rowId: SettingRowId): boolean {
  return VOLUME_SLIDER_ROW_IDS.has(rowId);
}

export function getControlsInfoValue(rowId: SettingRowId, settings?: GameSettings): string {
  const action = rowIdToBindableAction(rowId);
  if (action) {
    return formatKeyCode(getKeyBindings(settings)[action]);
  }
  switch (rowId) {
    case 'controls_aim':
      return 'Mouse';
    default:
      return '';
  }
}

export function getSettingDetailText(
  rowId: SettingRowId,
  extras?: {
    calibratorStatus?: string;
    calibratorRunning?: boolean;
    difficulty?: Difficulty;
    compressionPreset?: GameSettings['compressionPreset'];
    goreLifespan?: GoreLifespan;
    fpsCap?: FpsCap;
  },
): string {
  switch (rowId) {
    case 'master':
      return 'Overall loudness for music, SFX, and metronome. Drag the slider or use ←→ — hear a preview of the full mix.';
    case 'music':
      return 'Music channel level (× master). Drag the slider or use ←→ to adjust — hear a preview.';
    case 'sfx':
      return 'SFX channel level (× master). Drag the slider or use ←→ to preview.';
    case 'gunsound':
      return 'On-beat shot feedback. RETRO = synth blips. GUN / MASUTA / SYNTHWAVE / KSHMR / LILI = sampled hits. ←→ to cycle & preview.';
    case 'metronome':
      return 'Metronome channel level (× master). Drag the slider or use ←→ to preview. 0% = mute.';
    case 'delay':
      return 'Material delay shifts rhythm/audio timing. Positive = you hear beats late (TV/Bluetooth lag).';
    case 'crt':
      return 'Retro CRT scanlines, vignette, and subtle chromatic aberration on gameplay. ←→ or ENTER to toggle.';
    case 'spectrogram':
      return `Border spectrum fades in at ${COMBO_SPECTRUM_MIN_STREAK}+ perfect hits in a row. ←→ or ENTER to disable this effect.`;
    case 'trance_color':
      return 'Bar-synced color drift on the arena. ←→ or ENTER to toggle.';
    case 'trance_breath':
      return 'Floor / world gently breathes with the beat phase. ←→ or ENTER to toggle.';
    case 'trance_crt':
      return 'CRT vignette inhales with the beat and bass (needs CRT ON). ←→ or ENTER to toggle.';
    case 'trance_enemy':
      return `Enemies silhouette-pulse on the grid${TRANCE_UNLOCK.enemyPulse > 0 ? ` (ladder unlock ${TRANCE_UNLOCK.enemyPulse}+)` : ''}. ←→ or ENTER to toggle.`;
    case 'trance_bass':
      return `Soft glow under you follows kick energy${TRANCE_UNLOCK.bassBloom > 0 ? ` (ladder unlock ${TRANCE_UNLOCK.bassBloom}+)` : ''}. ←→ or ENTER to toggle.`;
    case 'trance_sidechain':
      return `Brief screen dim on kicks — visual ducking${TRANCE_UNLOCK.sidechain > 0 ? ` (ladder unlock ${TRANCE_UNLOCK.sidechain}+)` : ''}. ←→ or ENTER to toggle.`;
    case 'trance_ladder':
      return `When ON, beat FX unlock / ramp with perfect streak (enemy ${TRANCE_UNLOCK.enemyPulse}+, CRT/sidechain ${TRANCE_UNLOCK.crtBreathe}+, bloom ${TRANCE_UNLOCK.bassBloom}+). OFF = all enabled layers always full.`;
    case 'trance_grid_hits':
      return 'On-beat muzzle / trails / gore bloom harder; offbeat stays dry. ←→ or ENTER to toggle.';
    case 'potato_preset':
      return 'CLICK VALUE or ENTER — Apply low-spec preset: CRT/spectrum/beat FX/gore off, reduced effects, 30 FPS, lighter audio.';
    case 'reduced_effects':
      return 'Fewer particles, muzzle flashes, and camera shake/flash. ←→ or ENTER to toggle.';
    case 'fps_cap':
      if (extras?.fpsCap) {
        return getFpsCapDetailText(extras.fpsCap);
      }
      return '←→ to cycle frame cap — 60 FPS, 30 FPS, or OFF (monitor refresh).';
    case 'lazy_audio':
      return 'Boot loads only menu + combat essentials; remaining tracks load in the menu. ←→ or ENTER to toggle. Applies on next launch.';
    case 'gore_lifespan':
      if (extras?.goreLifespan) {
        return getGoreLifespanDetailText(extras.goreLifespan);
      }
      return '←→ to cycle blood stain lifespan — LOW, STD, LONG, or NEVER (performance).';
    case 'difficulty':
      if (extras?.difficulty) {
        return getDifficultyDetailText(extras.difficulty);
      }
      return '←→ to change difficulty (NEWBIE → EASY → MEDIUM → HARD). Affects timing windows, enemy pressure, and wave intensity.';
    case 'ceo_spawn':
      return 'Survivor only — the purple CEO easter egg. ←→ or ENTER to toggle.';
    case 'cheer_hype':
      return `Crowd cheer + beat claps at ${CHEERS_MIN_PERFECT_STREAK}+ perfects (+2 dB louder at ${CHEERS_LOUD_STREAK}+). ←→ or ENTER to toggle.`;
    case 'gore':
      return 'Blood pools, hit spray, and wounded trails. ←→ or ENTER to toggle off for a cleaner look.';
    case 'quicksetup':
      if (extras?.calibratorRunning) return extras.calibratorStatus ?? '';
      return 'CLICK VALUE or press ENTER / SPACE — metronome starts immediately; click again when ready to tap along.';
    case 'import':
      return 'Import FLAC, WAV, or MP3 with a BPM. Added to Survivor & Rogue lists.';
    case 'compression':
      if (extras?.compressionPreset) {
        return getCompressionDetailText(extras.compressionPreset);
      }
      return '←→ to cycle master glue compression — BYPASS, SOFT, STANDARD, or STRONG.';
    case 'eq_low':
    case 'eq_low_mid':
    case 'eq_mid':
    case 'eq_high_mid':
    case 'eq_high':
      if (isEqBandRow(rowId)) {
        return getEqBandDetailText(rowId);
      }
      return 'Personal master EQ band. ←→ to adjust.';
    case 'controls_move_up':
      return 'Move up. Arrow keys always work too. ENTER to rebind for AZERTY / other layouts.';
    case 'controls_move_down':
      return 'Move down. Arrow keys always work too. ENTER to rebind.';
    case 'controls_move_left':
      return 'Move left. Arrow keys always work too. ENTER to rebind.';
    case 'controls_move_right':
      return 'Move right. Arrow keys always work too. ENTER to rebind.';
    case 'controls_aim':
      return 'Aim with the mouse. God Eye locks the reticle — use SHOOT ALT for keyboard-only play.';
    case 'controls_shoot':
      return 'Fire on the beat. ENTER or click to rebind — keyboard key or mouse button (LMB/RMB/MMB).';
    case 'controls_shoot_alt':
      return 'Second shoot key (default L). Great with God Eye for keyboard-only runs. ENTER to rebind.';
    case 'controls_melee':
      return 'Melee strike on a half-beat window. ENTER or click to rebind — keyboard key or mouse button.';
    case 'controls_grenade':
      return 'Throw a grenade on downbeat cooldown. ENTER or click to rebind — keyboard key or mouse button.';
    case 'controls_reload':
      return 'Rhythm reload after too many missed shots in a row — tolerance depends on difficulty. ENTER to rebind.';
    case 'controls_medic':
      return 'Survivor MEDIC apex — full heal once per run. ENTER to rebind (default Q).';
    case 'controls_bullet_time':
      return 'Survivor CHRONO apex — slow the world except you. ENTER to rebind (default SHIFT).';
    case 'controls_dash':
      return 'Quick dash with brief invulnerability. ENTER to rebind the key.';
    case 'controls_pause':
      return 'Opens the in-game settings menu. ENTER to rebind the pause key.';
    default:
      return '';
  }
}
