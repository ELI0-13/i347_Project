import { effectiveVolume, getSettings } from './GameSettings';

const CHENIPAN_KEY = 'sfx_misc_chenipan';

/** Loops chenipan with pitch/volume wobble while the CEO enemy is alive. */
export class CeoChenipanAmbience {
  private scene: Phaser.Scene;
  private sound?: Phaser.Sound.BaseSound;
  private annoyTimer?: Phaser.Time.TimerEvent;
  private overlapTimer?: Phaser.Time.TimerEvent;
  private active = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  start(): void {
    if (this.active || !this.scene.cache.audio.exists(CHENIPAN_KEY)) return;
    this.stop();

    const volume = effectiveVolume(0.72, getSettings());
    this.sound = this.scene.sound.add(CHENIPAN_KEY, { loop: true, volume });
    this.sound.play();
    this.active = true;

    this.annoyTimer = this.scene.time.addEvent({
      delay: 720,
      loop: true,
      callback: () => this.wobble(),
    });
    this.overlapTimer = this.scene.time.addEvent({
      delay: 2400,
      loop: true,
      callback: () => this.maybeOverlap(),
    });
  }

  refreshVolume(): void {
    if (!this.active || !this.sound) return;
    const web = this.sound as Phaser.Sound.WebAudioSound;
    web.setVolume(effectiveVolume(0.72, getSettings()));
  }

  stop(): void {
    this.active = false;
    this.annoyTimer?.remove(false);
    this.annoyTimer = undefined;
    this.overlapTimer?.remove(false);
    this.overlapTimer = undefined;
    this.sound?.stop();
    this.sound?.destroy();
    this.sound = undefined;
  }

  destroy(): void {
    this.stop();
  }

  private wobble(): void {
    if (!this.sound?.isPlaying) return;
    const web = this.sound as Phaser.Sound.WebAudioSound;
    web.setRate(Phaser.Math.FloatBetween(0.82, 1.38));
    web.setDetune(Phaser.Math.Between(-520, 520));
    const base = effectiveVolume(0.72, getSettings());
    web.setVolume(base * Phaser.Math.FloatBetween(0.9, 1.22));
  }

  private maybeOverlap(): void {
    if (!this.active || Math.random() > 0.55) return;
    const volume = effectiveVolume(0.45, getSettings());
    this.scene.sound.play(CHENIPAN_KEY, {
      volume,
      rate: Phaser.Math.FloatBetween(1.05, 1.45),
      detune: Phaser.Math.Between(-300, 700),
    });
  }
}
