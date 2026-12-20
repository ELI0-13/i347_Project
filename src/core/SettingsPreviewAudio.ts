import { connectToMasterBus, MasterGlueCompressor } from './MasterGlueCompressor';
import { resumeCustomContext, safeCloseAudioContext } from './AudioUnlock';
import { SongRegistry } from '../systems/SongRegistry';
import { getGunSfxKeys, getGunSfxVolumeScale, isSampledGunSoundPack } from '../config/GunSfx';
import type { GunSoundPack } from '../config/GunSfx';
import { getSettings } from './GameSettings';

/** Plays short samples when adjusting volume sliders in the settings menu. */
export class SettingsPreviewAudio {
  private scene: Phaser.Scene;
  private ctx?: AudioContext;
  private musicSound?: Phaser.Sound.BaseSound;
  private musicStopTimer?: Phaser.Time.TimerEvent;
  private proceduralMusicTimer?: Phaser.Time.TimerEvent;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  previewMusic(volume: number): void {
    if (volume <= 0) {
      this.stopMusicPreview();
      return;
    }

    const song = SongRegistry.getAll()[0];
    const key = `song_${song.id}`;

    if (this.scene.cache.audio.exists(key)) {
      if (this.musicSound?.isPlaying) {
        (this.musicSound as Phaser.Sound.WebAudioSound).setVolume(volume);
        return;
      }
      this.stopMusicPreview();
      this.musicSound = this.scene.sound.add(key, { volume, loop: false });
      this.musicSound.play();
      this.musicStopTimer = this.scene.time.delayedCall(2800, () => this.stopMusicPreview());
      return;
    }
    if (!this.proceduralMusicTimer) {
      this.stopMusicPreview();
      this.playProceduralMusicPad(volume);
      this.proceduralMusicTimer = this.scene.time.delayedCall(2800, () => {
        this.proceduralMusicTimer = undefined;
      });
    }
  }

  previewSfx(volume: number, pack: GunSoundPack = 'retro'): void {
    if (volume <= 0) return;
    if (isSampledGunSoundPack(pack) && this.previewSampledGun('good', volume, pack)) return;
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    this.playNoiseSnap(ctx, t, volume * 0.32, 2600);
    this.playTonePing(ctx, t, 740, 1480, volume * 0.11);
  }

  previewGunSound(pack: GunSoundPack, volume: number): void {
    if (volume <= 0) return;
    if (isSampledGunSoundPack(pack) && this.previewSampledGun('good', volume, pack)) return;
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    this.playNoiseSnap(ctx, t, volume * 0.32, 2600);
    this.playTonePing(ctx, t, 740, 1480, volume * 0.11);
  }

  private previewSampledGun(
    quality: 'good' | 'perfect',
    volume: number,
    pack: GunSoundPack,
  ): boolean {
    const keys = getGunSfxKeys(pack);
    if (!keys) return false;
    const key = quality === 'perfect' ? keys.perfect : keys.good;
    if (!this.scene.cache.audio.exists(key)) return false;
    this.scene.sound.play(key, { volume: Math.min(1, volume * getGunSfxVolumeScale(pack)) });
    return true;
  }

  previewMetronome(volume: number, doubleClick = false): void {
    if (volume <= 0) return;
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    this.playBeatClick(ctx, t, true, volume);
    if (doubleClick) {
      this.playBeatClick(ctx, t + 0.28, false, volume);
    }
  }

  /** Music + SFX + metronome at effective levels (master volume preview). */
  previewMaster(musicVol: number, sfxVol: number, metronomeVol: number): void {
    this.previewMusic(musicVol);
    if (sfxVol > 0) {
      this.previewSfx(sfxVol, getSettings().gunSoundPack);
    }
    if (metronomeVol > 0) {
      const ctx = this.ensureContext();
      const t = ctx.currentTime + 0.15;
      this.playBeatClick(ctx, t, true, metronomeVol);
    }
  }

  stopMusicPreview(): void {
    this.musicStopTimer?.remove(false);
    this.musicStopTimer = undefined;
    this.proceduralMusicTimer?.remove(false);
    this.proceduralMusicTimer = undefined;
    this.musicSound?.stop();
    this.musicSound?.destroy();
    this.musicSound = undefined;
  }

  destroy(): void {
    this.stopMusicPreview();
    safeCloseAudioContext(this.scene, this.ctx);
    this.ctx = undefined;
  }

  private ensureContext(): AudioContext {
    const shared = MasterGlueCompressor.getContext(this.scene);
    if (shared) {
      if (shared.state === 'suspended') {
        resumeCustomContext(this.scene, shared);
      }
      this.ctx = shared;
      return shared;
    }

    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioContext();
    }
    if (this.ctx.state === 'suspended') {
      resumeCustomContext(this.scene, this.ctx);
    }
    return this.ctx;
  }

  private connectOutput(gain: GainNode, ctx: AudioContext): void {
    connectToMasterBus(this.scene, gain, ctx);
  }

  private playProceduralMusicPad(volume: number): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.linearRampToValueAtTime(130, t + 2.5);
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    filter.Q.value = 0.6;
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(volume * 0.22, t + 0.08);
    gain.gain.linearRampToValueAtTime(volume * 0.16, t + 2.2);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 2.8);
    osc.connect(filter);
    filter.connect(gain);
    this.connectOutput(gain, ctx);
    osc.start(t);
    osc.stop(t + 2.85);
  }

  private playBeatClick(
    ctx: AudioContext,
    t: number,
    isDownbeat: boolean,
    volume: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    this.connectOutput(gain, ctx);
    osc.frequency.value = isDownbeat ? 880 : 440;
    const peak = 0.18 * volume;
    gain.gain.setValueAtTime(peak, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.start(t);
    osc.stop(t + 0.05);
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
}
