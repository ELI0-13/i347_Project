import { connectToMasterBus, MasterGlueCompressor } from './MasterGlueCompressor';
import { resumeCustomContext, safeCloseAudioContext } from './AudioUnlock';
import type { RhythmResult } from '../types';
import { getGunSfxKeys, getGunSfxVolumeScale, isSampledGunSoundPack, type GunSoundPack } from '../config/GunSfx';
import { effectiveVolume, getSettings, type GameSettings } from './GameSettings';

/** Retro procedural SFX, with optional sampled gun hits for on-beat shots. */
export class SfxManager {
  private scene?: Phaser.Scene;
  private ctx?: AudioContext;
  private masterVolume = 1;

  constructor(scene?: Phaser.Scene) {
    this.scene = scene;
  }

  refreshVolume(settings?: GameSettings): void {
    const s = settings ?? getSettings();
    this.masterVolume = effectiveVolume(s.sfxVolume, s);
  }

  private vol(scale: number): number {
    return scale * this.masterVolume;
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

  private connectOutput(gain: GainNode, ctx: AudioContext): void {
    connectToMasterBus(this.scene, gain, ctx);
  }

  /** Crisp on-beat gunshot — punchy noise + rising square blip, or sampled gun hits. */
  playShootOnBeat(quality: Exclude<RhythmResult, 'miss'>): void {
    const settings = getSettings();
    if (isSampledGunSoundPack(settings.gunSoundPack) && this.playSampledGunShot(quality, settings.gunSoundPack)) {
      return;
    }

    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const isPerfect = quality === 'perfect';

    this.playNoiseSnap(ctx, t, this.vol(isPerfect ? 0.38 : 0.24), isPerfect ? 3000 : 2400);
    this.playTonePing(ctx, t, isPerfect ? 988 : 740, isPerfect ? 1976 : 1480, this.vol(isPerfect ? 0.14 : 0.09));

    if (isPerfect) {
      this.playSubThump(ctx, t);
      this.playTonePing(ctx, t + 0.012, 1318, 2636, 0.06);
    }
  }

  private playSampledGunShot(
    quality: Exclude<RhythmResult, 'miss'>,
    pack: GunSoundPack,
  ): boolean {
    if (!this.scene) return false;

    const keys = getGunSfxKeys(pack);
    if (!keys) return false;

    const key = quality === 'perfect' ? keys.perfect : keys.good;
    if (!this.scene.cache.audio.exists(key)) return false;

    this.scene.sound.play(key, {
      volume: Math.min(1, this.masterVolume * getGunSfxVolumeScale(pack)),
    });
    return true;
  }

  /** CEO enemy hit reaction — always uses the Lili gun good sample as a scream. */
  playCeoScream(): void {
    if (!this.scene) return;
    const key = 'sfx_gun_lili_good';
    if (!this.scene.cache.audio.exists(key)) return;
    this.scene.sound.play(key, {
      volume: Math.min(1, this.masterVolume * getGunSfxVolumeScale('lili') * 1.1),
      rate: Phaser.Math.FloatBetween(1.05, 1.28),
      detune: Phaser.Math.Between(-80, 220),
    });
  }

  private playNoiseSnap(
    ctx: AudioContext,
    t: number,
    volume: number,
    filterHz: number,
  ): void {
    const duration = 0.07;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < sampleCount; i++) {
      const decay = Math.exp(-i / (sampleCount * 0.12));
      data[i] = (Math.random() * 2 - 1) * decay;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterHz;
    filter.Q.value = 0.9;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    source.connect(filter);
    filter.connect(gain);
    this.connectOutput(gain, ctx);
    source.start(t);
    source.stop(t + duration);
  }

  private playTonePing(
    ctx: AudioContext,
    t: number,
    startHz: number,
    endHz: number,
    volume: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(startHz, t);
    osc.frequency.exponentialRampToValueAtTime(endHz, t + 0.035);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(gain);
    this.connectOutput(gain, ctx);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  private playSubThump(ctx: AudioContext, t: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(90, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.06);
    gain.gain.setValueAtTime(0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    osc.connect(gain);
    this.connectOutput(gain, ctx);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  destroy(): void {
    if (this.scene) {
      safeCloseAudioContext(this.scene, this.ctx);
    }
    this.ctx = undefined;
  }

  playGrenadeThrow(): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    this.playTonePing(ctx, t, 220, 440, this.vol(0.1));
    this.playNoiseSnap(ctx, t + 0.02, this.vol(0.12), 800);
  }

  playGrenadeDeny(): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    this.playTonePing(ctx, t, 180, 120, this.vol(0.06));
  }

  playExplosion(): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    this.playNoiseSnap(ctx, t, this.vol(0.45), 600);
    this.playSubThump(ctx, t);
    this.playTonePing(ctx, t + 0.04, 120, 60, this.vol(0.12));
  }

  playDash(): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    this.playNoiseSnap(ctx, t, this.vol(0.18), 1800);
    this.playTonePing(ctx, t, 520, 1040, this.vol(0.08));
  }

  playDashDeny(): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    this.playTonePing(ctx, t, 200, 140, this.vol(0.05));
  }

  playMelee(quality: 'perfect' | 'good'): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    if (quality === 'perfect') {
      this.playNoiseSnap(ctx, t, this.vol(0.28), 2200);
      this.playTonePing(ctx, t, 180, 720, this.vol(0.12));
    } else {
      this.playNoiseSnap(ctx, t, this.vol(0.18), 1800);
      this.playTonePing(ctx, t, 140, 420, this.vol(0.08));
    }
  }

  playMeleeDeny(): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    this.playTonePing(ctx, t, 160, 90, this.vol(0.05));
  }

  playReload(): void {
    if (this.scene?.cache.audio.exists('sfx_gun_reload')) {
      this.scene.sound.play('sfx_gun_reload', {
        volume: Math.min(1, this.masterVolume * 0.9),
      });
      return;
    }
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    this.playNoiseSnap(ctx, t, this.vol(0.22), 1200);
    this.playTonePing(ctx, t, 220, 440, this.vol(0.1));
  }

  /** Gun jammed — empty click when firing before a rhythm reload. */
  playJammed(): void {
    if (this.scene?.cache.audio.exists('sfx_gun_jammed')) {
      this.scene.sound.play('sfx_gun_jammed', {
        volume: Math.min(1, this.masterVolume * 0.95),
      });
      return;
    }
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    this.playTonePing(ctx, t, 140, 70, this.vol(0.06));
  }

  playReloadDeny(): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    this.playTonePing(ctx, t, 140, 70, this.vol(0.06));
  }

  /** Player hurt — sampled grunt when available, else procedural thud. */
  playPlayerHurt(fatal = false): void {
    if (this.scene?.cache.audio.exists('sfx_misc_grunt')) {
      this.scene.sound.play('sfx_misc_grunt', {
        volume: Math.min(1, this.masterVolume * (fatal ? 1 : 0.88)),
        rate: fatal ? Phaser.Math.FloatBetween(0.9, 1) : Phaser.Math.FloatBetween(0.95, 1.08),
      });
      return;
    }

    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const vol = this.vol(fatal ? 0.24 : 0.17);
    this.playNoiseSnap(ctx, t, vol, fatal ? 850 : 1150);
    this.playTonePing(ctx, t, fatal ? 200 : 300, fatal ? 100 : 150, vol * 0.65);
    if (fatal) {
      this.playSubThump(ctx, t + 0.025);
    } else {
      this.playTonePing(ctx, t + 0.06, 180, 90, vol * 0.35);
    }
  }

  playPickup(kind: 'heal' | 'xp' | 'upgrade' | 'magnet' | 'shield'): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    if (kind === 'heal') {
      this.playTonePing(ctx, t, 440, 880, this.vol(0.1));
      this.playTonePing(ctx, t + 0.05, 660, 1320, this.vol(0.07));
    } else if (kind === 'xp') {
      this.playTonePing(ctx, t, 740, 1480, this.vol(0.09));
    } else if (kind === 'magnet') {
      this.playTonePing(ctx, t, 520, 1560, this.vol(0.1));
      this.playTonePing(ctx, t + 0.04, 780, 2340, this.vol(0.07));
    } else if (kind === 'shield') {
      this.playTonePing(ctx, t, 660, 1320, this.vol(0.1));
      this.playSubThump(ctx, t + 0.03);
    } else {
      this.playTonePing(ctx, t, 880, 1760, this.vol(0.11));
      this.playSubThump(ctx, t + 0.02);
    }
  }
}
