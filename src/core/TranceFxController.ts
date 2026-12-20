import { COLORS } from '../config/GameConfig';
import { CrtPostFx } from './CrtPostFx';
import {
  beatPulse01,
  getTranceFxRuntime,
  sampleBassEnergy,
  syncTranceFxCache,
  type TranceFxRuntime,
} from './TranceFx';

/**
 * Scene-owned trance overlays: bass bloom + kick sidechain dim + CRT breathe drive.
 * Color phase / world breath live in BeatEnvironment; enemy pulse in Enemy; grid hits in EffectsManager.
 */
export class TranceFxController {
  private scene: Phaser.Scene;
  private bloom?: Phaser.GameObjects.Ellipse;
  private sidechain?: Phaser.GameObjects.Rectangle;
  private sidechainKick = 0;
  private smoothedBass = 0;
  private followX = 0;
  private followY = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  create(): void {
    const cam = this.scene.cameras.main;
    const w = cam.width * 4;
    const h = cam.height * 4;

    this.bloom = this.scene.add
      .ellipse(0, 0, 420, 300, COLORS.neonCyan, 0)
      .setDepth(1.5)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScrollFactor(1);

    this.sidechain = this.scene.add
      .rectangle(0, 0, w, h, 0x020208, 0)
      .setDepth(3)
      .setScrollFactor(0)
      .setOrigin(0.5);
  }

  destroy(): void {
    this.bloom?.destroy();
    this.sidechain?.destroy();
    this.bloom = undefined;
    this.sidechain = undefined;
    CrtPostFx.setIntensity(this.scene.cameras.main, 1);
  }

  onBeat(isDownbeat: boolean): void {
    const fx = getTranceFxRuntime();
    if (!fx.sidechain) return;
    const kick = (isDownbeat ? 0.42 : 0.18) * fx.intensity;
    this.sidechainKick = Math.max(this.sidechainKick, kick);
  }

  /**
   * @param phase Beat phase 0–1
   * @param perfectStreak Player perfect streak
   * @param px Player world x (bloom follow)
   * @param py Player world y
   */
  update(phase: number, delta: number, perfectStreak: number, px: number, py: number): TranceFxRuntime {
    const fx = syncTranceFxCache(perfectStreak);
    this.followX = px;
    this.followY = py;

    const pulse = beatPulse01(phase);
    const bassRaw = sampleBassEnergy(this.scene);
    this.smoothedBass = Phaser.Math.Linear(this.smoothedBass, bassRaw, Math.min(1, delta * 0.012));

    this.updateBassBloom(fx, pulse);
    this.updateSidechain(fx, delta);
    this.updateCrtBreathe(fx, pulse);

    return fx;
  }

  private updateBassBloom(fx: TranceFxRuntime, pulse: number): void {
    if (!this.bloom) return;
    if (!fx.bassBloom) {
      this.bloom.setAlpha(0);
      return;
    }
    const energy = this.smoothedBass * 0.75 + pulse * 0.25;
    const alpha = energy * 0.22 * fx.intensity;
    const scale = 0.85 + energy * 0.55;
    this.bloom.setPosition(this.followX, this.followY);
    this.bloom.setScale(scale);
    this.bloom.setAlpha(alpha);
    const tint =
      energy > 0.55 ? COLORS.neonPink : energy > 0.35 ? COLORS.neonCyan : COLORS.perfect;
    this.bloom.setFillStyle(tint, 1);
  }

  private updateSidechain(fx: TranceFxRuntime, delta: number): void {
    if (!this.sidechain) return;
    if (!fx.sidechain) {
      this.sidechain.setAlpha(0);
      this.sidechainKick = 0;
      return;
    }
    this.sidechainKick = Phaser.Math.Linear(this.sidechainKick, 0, Math.min(1, delta * 0.008));
    const cam = this.scene.cameras.main;
    this.sidechain.setPosition(cam.centerX, cam.centerY);
    this.sidechain.setDisplaySize(cam.width * 1.2, cam.height * 1.2);
    this.sidechain.setAlpha(this.sidechainKick);
  }

  private updateCrtBreathe(fx: TranceFxRuntime, pulse: number): void {
    if (!fx.crtBreathe) {
      CrtPostFx.setIntensity(this.scene.cameras.main, 1);
      return;
    }
    const bass = this.smoothedBass;
    const intensity = Phaser.Math.Clamp(
      0.72 + pulse * 0.22 * fx.intensity + bass * 0.18 * fx.intensity,
      0.55,
      1.15,
    );
    CrtPostFx.setIntensity(this.scene.cameras.main, intensity);
  }
}
