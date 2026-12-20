import type { BeatSystem } from './BeatSystem';
import type { BeatEvent } from '../types';
import { CHEERS_LOUD_STREAK, CHEERS_MIN_PERFECT_STREAK } from '../config/GameConfig';
import { effectiveVolume, getSettings, isCheerHypeEnabled } from './GameSettings';

export const CHEERS_SFX_KEY = 'sfx_misc_cheers';
export const CLAP_SFX_KEY = 'sfx_misc_clap';

const BASE_VOLUME = 0.78;
/** Crowd loop sits +2 dB vs clap layer */
const CROWD_CLOSER_TO_CLAP_LINEAR = Math.pow(10, 2 / 20);
const CLAP_VOLUME = 0.58;
/** Whole cheer system (crowd + claps) */
const EFFECT_ATTENUATION_LINEAR = Math.pow(10, -3 / 20);
const STREAK_LOUD_BOOST_LINEAR = Math.pow(10, 2 / 20);
const LOOP_CROSSFADE_SEC = 0.55;

interface CheerLayer {
  sound: Phaser.Sound.WebAudioSound;
  envelope: number;
  outgoing: boolean;
}

/** Crowd cheer on long perfect streak — crossfaded loop + beat-synced pump + claps. */
export class CheersHypeLoop {
  private scene: Phaser.Scene;
  private beatSystem?: BeatSystem;
  private readonly layers: CheerLayer[] = [];
  private loopTimer?: Phaser.Time.TimerEvent;
  private clipDurationSec = 0;
  private engineRunning = false;

  private perfectStreak = 0;
  private wantStreak = false;
  private menuPaused = false;
  private fade = 0;
  private readonly fadeSpeed = 2.8;
  private beatClapHandler?: (event: BeatEvent) => void;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  setBeatSystem(beatSystem: BeatSystem): void {
    this.beatSystem = beatSystem;
  }

  syncStreak(perfectStreak: number): void {
    this.perfectStreak = perfectStreak;
    this.wantStreak = perfectStreak >= CHEERS_MIN_PERFECT_STREAK;
  }

  setMenuPaused(paused: boolean): void {
    this.menuPaused = paused;
  }

  update(nowMs: number, deltaSec: number): void {
    if (!isCheerHypeEnabled()) {
      if (this.engineRunning || this.fade > 0) this.stopPlayback();
      this.fade = 0;
      return;
    }

    const targetFade = this.wantStreak && !this.menuPaused ? 1 : 0;

    if (this.fade < targetFade) {
      this.fade = Math.min(targetFade, this.fade + this.fadeSpeed * deltaSec);
    } else if (this.fade > targetFade) {
      this.fade = Math.max(targetFade, this.fade - this.fadeSpeed * deltaSec);
    }

    if (this.fade <= 0.001) {
      this.stopPlayback();
      return;
    }

    if (!this.engineRunning) {
      this.startPlayback();
    }

    this.advanceLayerEnvelopes(deltaSec);
    this.applyLayerVolumes(nowMs);
  }

  destroy(): void {
    this.stopPlayback();
    this.fade = 0;
    this.wantStreak = false;
    this.perfectStreak = 0;
  }

  /** -3 dB base; +2 dB more from 25 perfects onward */
  private getEffectGainLinear(): number {
    let gain = EFFECT_ATTENUATION_LINEAR;
    if (this.perfectStreak >= CHEERS_LOUD_STREAK) {
      gain *= STREAK_LOUD_BOOST_LINEAR;
    }
    return gain;
  }

  private startPlayback(): void {
    if (!this.scene.cache.audio.exists(CHEERS_SFX_KEY)) {
      console.warn('Cheers hype: audio not loaded —', CHEERS_SFX_KEY);
      return;
    }

    this.stopPlayback();
    this.clipDurationSec = this.probeClipDuration();
    this.engineRunning = true;
    this.bindBeatClaps();
    this.spawnIncomingLayer();
    this.scheduleLoopChain();
  }

  private probeClipDuration(): number {
    const probe = this.scene.sound.add(CHEERS_SFX_KEY, { volume: 0 }) as Phaser.Sound.WebAudioSound;
    const duration = probe.duration;
    probe.destroy();
    return duration > 0.25 ? duration : 4;
  }

  private spawnIncomingLayer(): void {
    const sound = this.scene.sound.add(CHEERS_SFX_KEY, {
      loop: false,
      volume: 0,
    }) as Phaser.Sound.WebAudioSound;

    sound.play();
    this.layers.push({ sound, envelope: 0, outgoing: false });
  }

  private scheduleLoopChain(): void {
    this.loopTimer?.remove(false);

    const overlapMs = Math.max(80, (this.clipDurationSec - LOOP_CROSSFADE_SEC) * 1000);
    this.loopTimer = this.scene.time.addEvent({
      delay: overlapMs,
      loop: true,
      callback: () => {
        if (!this.engineRunning || this.fade <= 0) return;

        for (const layer of this.layers) {
          if (!layer.outgoing) layer.outgoing = true;
        }
        this.spawnIncomingLayer();
      },
    });
  }

  private advanceLayerEnvelopes(deltaSec: number): void {
    const rate = 1 / LOOP_CROSSFADE_SEC;

    for (const layer of this.layers) {
      if (layer.outgoing) {
        layer.envelope = Math.max(0, layer.envelope - rate * deltaSec);
      } else {
        layer.envelope = Math.min(1, layer.envelope + rate * deltaSec);
      }
    }

    for (let i = this.layers.length - 1; i >= 0; i--) {
      const layer = this.layers[i];
      if (layer.outgoing && layer.envelope <= 0.001) {
        layer.sound.stop();
        layer.sound.destroy();
        this.layers.splice(i, 1);
      }
    }
  }

  private getBeatPulse(nowMs: number): number {
    if (!this.beatSystem?.isRunning || this.beatSystem.isPaused) return 1;

    const phase = this.beatSystem.getBeatPhase(this.beatSystem.getElapsedMs(nowMs));
    const onBeat = (Math.cos(phase * Math.PI * 2) + 1) * 0.5;
    const tight = onBeat ** 2.4;
    return 0.38 + 0.62 * tight;
  }

  private getCrowdGain(nowMs: number): number {
    const settings = getSettings();
    const raw =
      effectiveVolume(BASE_VOLUME, settings)
      * this.fade
      * this.getBeatPulse(nowMs)
      * CROWD_CLOSER_TO_CLAP_LINEAR
      * this.getEffectGainLinear();
    return Math.min(1, raw);
  }

  private getClapGain(): number {
    const raw = effectiveVolume(CLAP_VOLUME, getSettings()) * this.fade * this.getEffectGainLinear();
    return Math.min(1, raw);
  }

  private applyLayerVolumes(nowMs: number): void {
    const master = this.getCrowdGain(nowMs);
    for (const layer of this.layers) {
      if (!layer.sound.isPlaying) continue;
      layer.sound.setVolume(Math.min(1, master * layer.envelope));
    }
  }

  private bindBeatClaps(): void {
    if (!this.beatSystem || this.beatClapHandler) return;

    this.beatClapHandler = () => {
      if (!this.engineRunning || this.fade < 0.12) return;
      this.playClapOnBeat();
    };
    this.beatSystem.onBeat(this.beatClapHandler);
  }

  private unbindBeatClaps(): void {
    if (this.beatSystem && this.beatClapHandler) {
      this.beatSystem.offBeat(this.beatClapHandler);
    }
    this.beatClapHandler = undefined;
  }

  private playClapOnBeat(): void {
    if (!this.scene.cache.audio.exists(CLAP_SFX_KEY)) return;

    const vol = this.getClapGain();
    if (vol <= 0.02) return;

    this.scene.sound.play(CLAP_SFX_KEY, {
      volume: vol,
      detune: Phaser.Math.Between(-40, 40),
    });
  }

  private stopPlayback(): void {
    this.engineRunning = false;
    this.unbindBeatClaps();
    this.loopTimer?.remove(false);
    this.loopTimer = undefined;

    for (const layer of this.layers) {
      layer.sound.stop();
      layer.sound.destroy();
    }
    this.layers.length = 0;
  }
}
