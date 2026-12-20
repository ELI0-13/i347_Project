import type { SongDefinition } from '../types';
import { effectiveVolume, getSettings, type GameSettings } from './GameSettings';

export interface PlaySongOptions {
  loop?: boolean;
  onComplete?: () => void;
}

export interface PlaySongResult {
  startMs: number;
  durationMs: number;
}

/**
 * Manages song playback and keeps BeatSystem in sync.
 * Falls back to a procedural metronome click if audio file is missing.
 */
export class AudioManager {
  private scene: Phaser.Scene;
  private music?: Phaser.Sound.BaseSound;
  private metronomeCtx?: AudioContext;
  private metronomeInterval?: ReturnType<typeof setInterval>;
  private metronomeStopTimer?: ReturnType<typeof setTimeout>;
  private usingMetronome = false;
  private songStartMs = 0;
  private durationMs = 120000;
  private songComplete = false;
  private onComplete?: () => void;
  private musicPaused = false;
  private playbackRate = 1;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  async playSong(song: SongDefinition, options: PlaySongOptions = {}): Promise<PlaySongResult> {
    this.stop();

    const loop = options.loop ?? true;
    this.onComplete = options.onComplete;
    this.songComplete = false;
    this.durationMs = song.durationMs ?? 120000;

    const key = `song_${song.id}`;
    this.stopOtherInstances(key);
    const settings = getSettings();
    const musicVolume = effectiveVolume(settings.musicVolume, settings);
    if (this.scene.cache.audio.exists(key)) {
      this.music = this.scene.sound.add(key, { loop, volume: musicVolume });
      const webSound = this.music as Phaser.Sound.WebAudioSound;
      if (webSound.duration && webSound.duration > 0) {
        this.durationMs = webSound.duration * 1000;
      }
      if (!loop) {
        this.music.once('complete', () => this.markComplete());
      }
      this.music.play();
      if ('seek' in webSound) {
        webSound.seek = 0;
      }
      this.songStartMs = this.scene.time.now;
      return { startMs: this.songStartMs, durationMs: this.durationMs };
    }

    this.usingMetronome = true;
    this.songStartMs = this.scene.time.now;
    this.startMetronome(song.bpm, song.offsetMs ?? 0, loop);
    return { startMs: this.songStartMs, durationMs: this.durationMs };
  }

  private startMetronome(bpm: number, offsetMs: number, loop: boolean): void {
    this.metronomeCtx = new AudioContext();
    const intervalMs = 60000 / bpm;

    setTimeout(() => {
      this.metronomeInterval = setInterval(() => {
        /* timing tick only — gameplay MetronomeManager plays audible clicks */
      }, intervalMs);

      if (!loop) {
        this.metronomeStopTimer = setTimeout(() => {
          this.markComplete();
        }, this.durationMs);
      }
    }, offsetMs);
  }

  private markComplete(): void {
    if (this.songComplete) return;
    this.songComplete = true;
    this.onComplete?.();
  }

  getPlaybackMs(): number {
    if (this.usingMetronome) {
      return this.scene.time.now - this.songStartMs;
    }
    if (this.music && 'seek' in this.music) {
      return ((this.music as Phaser.Sound.WebAudioSound).seek ?? 0) * 1000;
    }
    return this.scene.time.now - this.songStartMs;
  }

  getDurationMs(): number {
    return this.durationMs;
  }

  getProgress(): number {
    return Phaser.Math.Clamp(this.getPlaybackMs() / this.durationMs, 0, 1);
  }

  getRemainingMs(): number {
    return Math.max(0, this.durationMs - this.getPlaybackMs());
  }

  isComplete(): boolean {
    if (this.songComplete) return true;
    if (!this.usingMetronome && this.music && !this.music.isPlaying && this.getPlaybackMs() > 500) {
      return true;
    }
    if (this.getPlaybackMs() >= this.durationMs) {
      return true;
    }
    return false;
  }

  getStartTimeMs(): number {
    return this.songStartMs;
  }

  isMusicPlaying(): boolean {
    return !this.usingMetronome && Boolean(this.music?.isPlaying);
  }

  pause(): void {
    if (this.musicPaused) return;
    this.musicPaused = true;
    if (this.music?.isPlaying) {
      this.music.pause();
    }
  }

  resume(): void {
    if (!this.musicPaused) return;
    this.musicPaused = false;
    if (this.music && !this.music.isPlaying) {
      this.music.resume();
    }
    this.setPlaybackRate(this.playbackRate);
  }

  refreshVolume(settings?: GameSettings): void {
    if (!this.music || !('setVolume' in this.music)) return;
    const s = settings ?? getSettings();
    (this.music as Phaser.Sound.WebAudioSound).setVolume(
      effectiveVolume(s.musicVolume, s),
    );
  }

  setPlaybackRate(rate: number): void {
    this.playbackRate = Phaser.Math.Clamp(rate, 0.5, 2);
    if (this.usingMetronome || !this.music) return;
    const web = this.music as Phaser.Sound.WebAudioSound;
    if ('setRate' in web) {
      web.setRate(this.playbackRate);
    }
    if ('setDetune' in web) {
      // Extra pitch lift on top of rate — classic nightcore shimmer
      web.setDetune(Math.round((this.playbackRate - 1) * 900));
    }
  }

  getPlaybackRate(): number {
    return this.playbackRate;
  }

  /** Stop stray instances (e.g. menu preview) so gameplay always starts at 0:00. */
  private stopOtherInstances(key: string): void {
    const manager = this.scene.sound as Phaser.Sound.BaseSoundManager & {
      sounds?: Phaser.Sound.BaseSound[];
    };
    const sounds = manager.sounds;
    if (!sounds) return;

    for (const sound of [...sounds]) {
      if (sound.key === key) {
        sound.stop();
        sound.destroy();
      }
    }
  }

  stop(): void {
    this.music?.stop();
    this.music?.destroy();
    this.music = undefined;

    if (this.metronomeInterval) {
      clearInterval(this.metronomeInterval);
      this.metronomeInterval = undefined;
    }
    if (this.metronomeStopTimer) {
      clearTimeout(this.metronomeStopTimer);
      this.metronomeStopTimer = undefined;
    }
    if (this.metronomeCtx) {
      void this.metronomeCtx.close();
      this.metronomeCtx = undefined;
    }
    this.usingMetronome = false;
    this.songComplete = false;
    this.onComplete = undefined;
    this.musicPaused = false;
    this.playbackRate = 1;
  }
}
