import type { SongDefinition } from '../types';
import { SongRegistry } from '../systems/SongRegistry';
import { applyMaterialDelay, getSettings } from './GameSettings';
import { applyRhythmDifficulty } from './DifficultyConfig';
import type { AudioManager } from '../core/AudioManager';
import type { BeatSystem } from '../core/BeatSystem';
import type { RhythmGate } from '../core/RhythmGate';
import { schedulePlaybackResync } from '../core/RhythmSync';
import type { PlayerUpgrades } from '../systems/PlayerUpgrades';

const WARN_BEFORE_MS = 4000;

export class MusicRotator {
  private scene: Phaser.Scene;
  private songs: SongDefinition[];
  private index = 0;
  private current?: SongDefinition;
  private warned = false;
  private active = true;
  private resyncToken = 0;
  private onBpmShift?: (from: SongDefinition, to: SongDefinition) => void;
  private getSubdivisions: () => number = () => 1;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.songs = Phaser.Utils.Array.Shuffle([...SongRegistry.getAll()]);
  }

  get currentSong(): SongDefinition | undefined {
    return this.current;
  }

  setOnBpmShift(cb: (from: SongDefinition, to: SongDefinition) => void): void {
    this.onBpmShift = cb;
  }

  setRhythmSubdivisions(getter: () => number): void {
    this.getSubdivisions = getter;
  }

  cancel(): void {
    this.active = false;
    this.resyncToken++;
  }

  async start(
    audio: AudioManager,
    beatSystem: BeatSystem,
    rhythmGate: RhythmGate,
    upgrades: PlayerUpgrades,
  ): Promise<number> {
    this.active = true;
    this.index = 0;
    return this.playCurrent(audio, beatSystem, rhythmGate, upgrades, false);
  }

  private async playCurrent(
    audio: AudioManager,
    beatSystem: BeatSystem,
    rhythmGate: RhythmGate,
    upgrades: PlayerUpgrades,
    isTransition: boolean,
  ): Promise<number> {
    if (!this.active) return audio.getStartTimeMs() || this.scene.time.now;

    this.current = this.songs[this.index];
    this.warned = false;
    const song = this.current;
    const rhythmSong = applyMaterialDelay(song, getSettings().materialDelayMs);

    if (isTransition) {
      beatSystem.stop();
    }

    const result = await audio.playSong(song, {
      loop: false,
      onComplete: () => {
        if (!this.active) return;
        this.advance(audio, beatSystem, rhythmGate, upgrades);
      },
    });

    if (!this.active) return result.startMs;

    const nowMs = this.scene.time.now;
    beatSystem.applySong(rhythmSong);
    if (isTransition) {
      const token = ++this.resyncToken;
      beatSystem.beginFromPlayback(audio.getPlaybackMs(), nowMs);
      upgrades.syncBeatSystem(beatSystem, song.beatWindowMs, nowMs, false);
      schedulePlaybackResync(this.scene, beatSystem, audio, () =>
        this.active && this.resyncToken === token && this.current === song && audio.isMusicPlaying(),
      );
    } else {
      upgrades.syncBeatSystem(beatSystem, song.beatWindowMs, undefined, false);
      // Wall-clock start keeps the opening countdown steady; playback lock runs after countdown.
      beatSystem.start(result.startMs, nowMs);
    }
    applyRhythmDifficulty(
      beatSystem,
      rhythmGate,
      song.beatWindowMs,
      upgrades.beatWindowBonus,
      upgrades.perfectWindowBonus,
      this.getSubdivisions(),
      getSettings(),
      nowMs,
      upgrades.effectiveShootSubdivisions(this.getSubdivisions()),
      upgrades.hasSmg,
      upgrades.hasRailgun,
    );

    return result.startMs;
  }

  update(audio: AudioManager): void {
    if (!this.current || this.warned) return;
    const remaining = audio.getRemainingMs();
    if (remaining <= WARN_BEFORE_MS && remaining > 0) {
      this.warned = true;
      const next = this.songs[(this.index + 1) % this.songs.length];
      this.onBpmShift?.(this.current, next);
      this.showBpmWarning(this.current, next);
    }
  }

  private showBpmWarning(from: SongDefinition, to: SongDefinition): void {
    const { width, height } = this.scene.scale;
    const banner = this.scene.add
      .rectangle(width / 2, height / 2 - 60, width, 56, 0x000000, 0.85)
      .setScrollFactor(0)
      .setDepth(500);

    const text = this.scene.add
      .text(
        width / 2,
        height / 2 - 60,
        `⚠ BPM SHIFT INCOMING\n${from.bpm} → ${to.bpm}  •  ${to.name.toUpperCase()}`,
        {
          fontFamily: 'Courier New',
          fontSize: '16px',
          color: '#ffea00',
          align: 'center',
          fontStyle: 'bold',
        },
      )
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(501);

    this.scene.tweens.add({
      targets: [banner, text],
      alpha: 0,
      duration: 3500,
      delay: 500,
      onComplete: () => {
        banner.destroy();
        text.destroy();
      },
    });

    this.scene.cameras.main.flash(200, 255, 234, 0, false);
  }

  private advance(
    audio: AudioManager,
    beatSystem: BeatSystem,
    rhythmGate: RhythmGate,
    upgrades: PlayerUpgrades,
  ): void {
    if (!this.active) return;
    const prev = this.current!;
    this.index = (this.index + 1) % this.songs.length;
    void this.playCurrent(audio, beatSystem, rhythmGate, upgrades, true).then(() => {
      if (!this.active) return;
      if (this.current) this.onBpmShift?.(prev, this.current);
    });
  }
}
