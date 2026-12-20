import { effectiveVolume, getSettings, isLazyLoadAudioEnabled } from './GameSettings';
import {
  findCachedMenuSong,
  getMenuBootSongId,
  pickRandomCachedMenuSong,
} from '../systems/AudioLoadCatalog';
import { BackgroundAudioLoader } from '../systems/BackgroundAudioLoader';
import { SongRegistry } from '../systems/SongRegistry';
import type { SongDefinition } from '../types';

export interface MenuAmbienceOptions {
  onBeat: () => void;
  onPreviewChange?: () => void;
}

/** Menu background music + beat clock for card pulsing. */
export class MenuAmbience {
  private scene: Phaser.Scene;
  private song: SongDefinition;
  private music?: Phaser.Sound.BaseSound;
  private previewMusic?: Phaser.Sound.BaseSound;
  private previewSongId: string | null = null;
  private beatEvent?: Phaser.Time.TimerEvent;
  private readonly onBeat: () => void;
  private readonly onPreviewChange?: () => void;

  constructor(scene: Phaser.Scene, options: MenuAmbienceOptions) {
    this.scene = scene;
    this.onBeat = options.onBeat;
    this.onPreviewChange = options.onPreviewChange;
    this.song = this.resolveAmbientSong();
  }

  private resolveAmbientSong(): SongDefinition {
    const fallback: SongDefinition = {
      id: 'fallback',
      name: 'Flatlined',
      bpm: 120,
      audioFile: '',
      beatWindowMs: 80,
    };

    if (isLazyLoadAudioEnabled() && !BackgroundAudioLoader.isMenuLibraryReady()) {
      const cached = findCachedMenuSong(this.scene);
      if (cached) return cached;

      const bootId = getMenuBootSongId();
      if (bootId) {
        try {
          return SongRegistry.get(bootId);
        } catch {
          // fall through
        }
      }
    }

    const randomCached = pickRandomCachedMenuSong(this.scene);
    if (randomCached) return randomCached;

    const cached = findCachedMenuSong(this.scene);
    if (cached) return cached;

    const songs = SongRegistry.getAll();
    if (songs.length === 0) return fallback;
    return Phaser.Utils.Array.GetRandom(songs);
  }

  getSong(): SongDefinition {
    return this.song;
  }

  getPreviewSongId(): string | null {
    return this.previewSongId;
  }

  getNowPlayingLabel(): string {
    if (this.previewSongId) {
      try {
        const preview = SongRegistry.get(this.previewSongId);
        return `▶  ${preview.name}  ·  ${preview.bpm} BPM`;
      } catch {
        return `▶  Preview`;
      }
    }

    const playingId = this.getPlayingAmbientSongId();
    if (playingId) {
      try {
        const playing = SongRegistry.get(playingId);
        return `♪  ${playing.name}  ·  ${playing.bpm} BPM`;
      } catch {
        // fall through to tracked song metadata
      }
    }

    return `♪  ${this.song.name}  ·  ${this.song.bpm} BPM`;
  }

  /** Swap ambient track while browsing the SURVIVE song list. */
  previewSong(songId: string | null): void {
    if (songId === this.previewSongId) return;

    this.stopPreview();

    if (!songId) {
      this.previewSongId = null;
      this.music?.resume();
      this.restartBeatClock(this.song.bpm);
      this.onPreviewChange?.();
      return;
    }

    let preview: SongDefinition;
    try {
      preview = SongRegistry.get(songId);
    } catch {
      return;
    }

    const key = `song_${songId}`;
    if (!this.scene.cache.audio.exists(key)) return;

    this.previewSongId = songId;
    if (this.music?.isPlaying) this.music.pause();

    const settings = getSettings();
    const volume = effectiveVolume(settings.musicVolume, settings) * 0.55;
    this.previewMusic = this.scene.sound.add(key, { loop: true, volume });
    this.previewMusic.play();
    this.restartBeatClock(preview.bpm);
    this.onPreviewChange?.();
  }

  start(): void {
    this.stop();
    this.previewSongId = null;
    this.song = this.resolveAmbientSong();
    this.playAmbientMusic();
    this.restartBeatClock(this.song.bpm);
    this.onPreviewChange?.();
  }

  /** Start menu music once the lazy-boot track lands in cache (no-op if already playing). */
  ensurePlaying(): void {
    if (this.previewSongId) return;

    if (!isLazyLoadAudioEnabled() || BackgroundAudioLoader.isMenuLibraryReady()) {
      const random = pickRandomCachedMenuSong(this.scene);
      if (random) {
        this.song = random;
      }
    } else {
      const cached = findCachedMenuSong(this.scene);
      if (cached && cached.id !== this.song.id) {
        this.song = cached;
      }
    }

    if (this.music?.isPlaying) {
      this.onPreviewChange?.();
      return;
    }

    this.playAmbientMusic();
    if (!this.beatEvent) {
      this.restartBeatClock(this.song.bpm);
    }
    this.onPreviewChange?.();
  }

  /** Swap from the boot track to a random cached song once deferred audio finishes. */
  onDeferredAudioLibraryReady(): void {
    if (this.previewSongId) return;
    if (!isLazyLoadAudioEnabled() || !BackgroundAudioLoader.isMenuLibraryReady()) return;

    const next = pickRandomCachedMenuSong(this.scene);
    if (!next) return;

    this.song = next;
    this.music?.stop();
    this.music?.destroy();
    this.music = undefined;
    this.playAmbientMusic();
    this.restartBeatClock(this.song.bpm);
    this.onPreviewChange?.();
  }

  private playAmbientMusic(): void {
    const key = `song_${this.song.id}`;
    const settings = getSettings();
    const volume = effectiveVolume(settings.musicVolume, settings) * 0.55;

    if (!this.scene.cache.audio.exists(key)) return;

    if (this.music) {
      const currentKey = (this.music as Phaser.Sound.WebAudioSound).key;
      if (currentKey !== key) {
        this.music.stop();
        this.music.destroy();
        this.music = undefined;
      }
    }

    if (this.music) {
      (this.music as Phaser.Sound.WebAudioSound).setVolume(volume);
      if (!this.music.isPlaying) {
        this.music.play();
      }
      return;
    }

    this.music = this.scene.sound.add(key, { loop: true, volume });
    this.music.play();
  }

  private getPlayingAmbientSongId(): string | null {
    const key = this.music?.key;
    if (!key?.startsWith('song_')) return null;
    return key.slice('song_'.length);
  }

  pause(): void {
    if (this.music?.isPlaying) this.music.pause();
    if (this.previewMusic?.isPlaying) this.previewMusic.pause();
    if (this.beatEvent) this.beatEvent.paused = true;
  }

  resume(): void {
    if (this.previewSongId) {
      if (this.previewMusic && !this.previewMusic.isPlaying) this.previewMusic.resume();
    } else if (this.music && !this.music.isPlaying) {
      this.music.resume();
    }
    if (this.beatEvent) this.beatEvent.paused = false;
  }

  stop(): void {
    this.stopPreview();
    this.previewSongId = null;
    this.beatEvent?.remove(false);
    this.beatEvent = undefined;
    this.music?.stop();
    this.music?.destroy();
    this.music = undefined;
  }

  refreshVolume(): void {
    const settings = getSettings();
    const volume = effectiveVolume(settings.musicVolume, settings) * 0.55;
    if (this.previewMusic) {
      (this.previewMusic as Phaser.Sound.WebAudioSound).setVolume(volume);
    }
    if (this.music) {
      (this.music as Phaser.Sound.WebAudioSound).setVolume(volume);
    }
  }

  private stopPreview(): void {
    this.previewMusic?.stop();
    this.previewMusic?.destroy();
    this.previewMusic = undefined;
  }

  private restartBeatClock(bpm: number): void {
    this.beatEvent?.remove(false);
    const beatMs = 60000 / Math.max(40, bpm);
    this.beatEvent = this.scene.time.addEvent({
      delay: beatMs,
      loop: true,
      callback: () => this.onBeat(),
    });
    this.scene.time.delayedCall(120, () => this.onBeat());
  }
}
