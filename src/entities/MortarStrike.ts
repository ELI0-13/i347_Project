import {
  COLORS,
  MORTAR_BLAST_RADIUS,
  MORTAR_FUSE_BEATS,
} from '../config/GameConfig';
import type { BeatEvent } from '../types';

/** Beat-synced danger zone — pulses each beat and detonates after the fuse expires. */
export class MortarStrike {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  private ring: Phaser.GameObjects.Arc;
  private fill: Phaser.GameObjects.Arc;
  private marker: Phaser.GameObjects.Arc;
  private readonly fuseBeats: number;
  private beatsRemaining: number;
  active = true;
  onExplode?: (x: number, y: number, radius: number) => void;

  constructor(
    private scene: Phaser.Scene,
    x: number,
    y: number,
    radius: number = MORTAR_BLAST_RADIUS,
    fuseBeats: number = MORTAR_FUSE_BEATS,
  ) {
    this.x = x;
    this.y = y;
    this.radius = radius;
    this.fuseBeats = fuseBeats;
    this.beatsRemaining = fuseBeats;

    this.fill = scene.add
      .circle(x, y, radius, COLORS.enemyAlert, 0.07)
      .setDepth(3);
    this.ring = scene.add
      .circle(x, y, radius, COLORS.enemyAlert, 0)
      .setStrokeStyle(2, COLORS.enemyAlert, 0.4)
      .setDepth(4);
    this.marker = scene.add
      .circle(x, y, 4, COLORS.enemyAlert, 0.65)
      .setDepth(5)
      .setBlendMode(Phaser.BlendModes.ADD);

    this.flashSpawn();
  }

  onBeat(_event: BeatEvent): void {
    if (!this.active) return;

    this.pulse();
    this.beatsRemaining--;
    if (this.beatsRemaining <= 0) {
      this.detonate();
    }
  }

  private flashSpawn(): void {
    this.ring.setStrokeStyle(3, COLORS.enemyAlert, 0.75);
    this.scene.tweens.add({
      targets: this.ring,
      alpha: 0.85,
      duration: 120,
      yoyo: true,
      onComplete: () => {
        if (this.active) this.ring.setAlpha(1);
      },
    });
  }

  private pulse(): void {
    const urgency = 1 - this.beatsRemaining / this.fuseBeats;
    const strokeAlpha = 0.35 + urgency * 0.55;
    const strokeWidth = 2 + Math.round(urgency * 2);

    this.ring.setStrokeStyle(strokeWidth, COLORS.enemyAlert, strokeAlpha);
    this.fill.setFillStyle(COLORS.enemyAlert, 0.07 + urgency * 0.14);
    this.marker.setScale(1 + urgency * 0.35);

    this.scene.tweens.add({
      targets: [this.ring, this.fill],
      scaleX: 1.1,
      scaleY: 1.1,
      duration: 70,
      yoyo: true,
      ease: 'Sine.easeOut',
      onComplete: () => {
        if (!this.active) return;
        this.ring.setScale(1);
        this.fill.setScale(1);
      },
    });

    this.scene.tweens.add({
      targets: this.marker,
      alpha: 0.35 + urgency * 0.45,
      duration: 70,
      yoyo: true,
      ease: 'Sine.easeOut',
    });
  }

  private detonate(): void {
    if (!this.active) return;
    this.active = false;
    const { x, y, radius } = this;
    this.destroyVisuals();
    this.onExplode?.(x, y, radius);
  }

  destroy(): void {
    this.active = false;
    this.destroyVisuals();
  }

  private destroyVisuals(): void {
    this.ring?.destroy();
    this.fill?.destroy();
    this.marker?.destroy();
  }
}
