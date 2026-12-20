import type { GameSettings } from './GameSettings';
import { CrtPostFx } from './CrtPostFx';
import { BorderSpectrogram } from './BorderSpectrogram';
import { MasterGlueCompressor } from './MasterGlueCompressor';
import type { SettingRowId } from '../ui/SettingsTabConfig';

/** In-game frame-rate cap — unlimited follows the display refresh rate. */
export type FpsCap = '60' | '30' | 'unlimited';

export const FPS_CAP_ORDER: FpsCap[] = ['60', '30', 'unlimited'];

export function resolveFpsCap(value: unknown): FpsCap {
  if (typeof value === 'string' && (FPS_CAP_ORDER as string[]).includes(value)) {
    return value as FpsCap;
  }
  return '60';
}

export function getFpsCapLabel(cap: FpsCap): string {
  switch (cap) {
    case '30':
      return '30 FPS';
    case 'unlimited':
      return 'OFF';
    default:
      return '60 FPS';
  }
}

export function cycleFpsCap(current: FpsCap, delta: number): FpsCap {
  const idx = FPS_CAP_ORDER.indexOf(current);
  const next = (idx + delta) % FPS_CAP_ORDER.length;
  return FPS_CAP_ORDER[(next + FPS_CAP_ORDER.length) % FPS_CAP_ORDER.length];
}

export function getFpsCapDetailText(cap: FpsCap): string {
  switch (cap) {
    case '30':
      return 'Caps the game loop at 30 FPS — less CPU/GPU work on weak laptops. ←→ to cycle.';
    case 'unlimited':
      return 'No frame cap — runs at your monitor refresh rate. ←→ to cycle.';
    default:
      return 'Default 60 FPS cap. ←→ to cycle — try 30 FPS if the game feels sluggish.';
  }
}

/** One-click bundle for low-spec machines — updates several existing settings. */
export function applyPotatoPreset(settings: GameSettings): GameSettings {
  return {
    ...settings,
    crtScanlinesEnabled: false,
    comboSpectrumEnabled: false,
    tranceColorPhaseEnabled: false,
    tranceWorldBreathEnabled: false,
    tranceCrtBreatheEnabled: false,
    tranceEnemyPulseEnabled: false,
    tranceBassBloomEnabled: false,
    tranceSidechainEnabled: false,
    tranceHypnosisLadderEnabled: false,
    tranceGridHitsEnabled: false,
    goreEnabled: false,
    goreLifespan: 'short',
    compressionPreset: 'bypass',
    cheerHypeEnabled: false,
    gunSoundPack: 'retro',
    reducedEffectsEnabled: true,
    fpsCap: '30',
    lazyLoadAudio: true,
  };
}

type TimeStepWithLimit = Phaser.Core.TimeStep & { _limitRate: number };

export function applyFpsCapToGame(game: Phaser.Game, cap: FpsCap): void {
  const loop = game.loop as TimeStepWithLimit;
  const limit = cap === '30' ? 30 : cap === '60' ? 60 : 0;
  loop.fpsLimit = limit;
  loop.hasFpsLimit = limit > 0;
  loop._limitRate = limit > 0 ? 1000 / limit : 0;
  loop.targetFps = limit > 0 ? limit : 60;
}

export function applyPerformanceLiveSettings(
  scene: Phaser.Scene,
  settings: GameSettings,
  changedRowId?: SettingRowId,
): void {
  if (!changedRowId || changedRowId === 'fps_cap' || changedRowId === 'potato_preset') {
    applyFpsCapToGame(scene.game, settings.fpsCap);
  }

  if (!changedRowId || changedRowId === 'crt' || changedRowId === 'potato_preset') {
    CrtPostFx.syncCamera(scene.cameras.main, scene.game);
  }

  if (!changedRowId || changedRowId === 'spectrogram' || changedRowId === 'potato_preset') {
    BorderSpectrogram.syncScene(scene);
  }

  if (!changedRowId || changedRowId === 'compression' || changedRowId === 'potato_preset') {
    MasterGlueCompressor.refresh(scene);
  }
}
