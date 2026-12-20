import { connectToMasterBus, MasterGlueCompressor } from './MasterGlueCompressor';
import { resumeCustomContext, safeCloseAudioContext } from './AudioUnlock';
import type { BeatEvent } from '../types';
import type { BeatSystem } from './BeatSystem';
import { effectiveVolume, getSettings, type GameSettings } from './GameSettings';

/** Background beat clicks during gameplay — synced to BeatSystem (BPM / subdivisions). */
export class MetronomeManager {
  private beatSystem: BeatSystem;
  private ctx?: AudioContext;
  private volume = 0;
  private scene?: Phaser.Scene;
  private muted = false;

  constructor(beatSystem: BeatSystem) {
    this.beatSystem = beatSystem;
    this.beatSystem.onBeat((event) => this.onBeat(event));
  }

  refreshVolume(settings?: GameSettings): void {
    const s = settings ?? getSettings();
    this.volume = effectiveVolume(s.metronomeVolume, s);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  start(scene: Phaser.Scene): void {
    this.scene = scene;
    this.refreshVolume();
    if (this.volume > 0) {
      void this.ensureContext();
    }
  }

  private onBeat(event: BeatEvent): void {
    if (this.muted || this.volume <= 0) return;
    this.playClick(event.isDownbeat);
  }

  private ensureContext(): AudioContext {
    if (this.scene) {
      const shared = MasterGlueCompressor.getContext(this.scene);
      if (shared) {
        if (shared.state === 'suspended') {
          resumeCustomContext(this.scene, shared);
        }
        this.ctx = shared;
        return shared;
      }
    }

    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioContext();
    }
    if (this.ctx.state === 'suspended' && this.scene) {
      resumeCustomContext(this.scene, this.ctx);
    }
    return this.ctx;
  }

  private playClick(isDownbeat: boolean): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    connectToMasterBus(this.scene, gain, ctx);
    osc.frequency.value = isDownbeat ? 880 : 440;
    const peak = 0.18 * this.volume;
    gain.gain.setValueAtTime(peak, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.start(t);
    osc.stop(t + 0.05);
  }

  destroy(): void {
    if (this.scene) {
      safeCloseAudioContext(this.scene, this.ctx);
    }
    this.ctx = undefined;
  }
}
