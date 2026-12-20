import { COLORS } from '../config/GameConfig';
import type { BeatEvent } from '../types';

const ALLY_COLOR = COLORS.neonCyan;

/** Friendly mortar telegraph — damages enemies only when it detonates. */
export class AlliedMortarStrike {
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
    radius: number,
    fuseBeats: number,
  ) {
    this.x = x;
    this.y = y;
    this.radius = radius;
    this.fuseBeats = fuseBeats;
    this.beatsRemaining = fuseBeats;

    this.fill = scene.add
      .circle(x, y, radius, ALLY_COLOR, 0.08)
      .setDepth(3);
    this.ring = scene.add
      .circle(x, y, radius, ALLY_COLOR, 0)
      .setStrokeStyle(2, ALLY_COLOR, 0.55)
      .setDepth(4);
    this.marker = scene.add
      .circle(x, y, 4, COLORS.perfect, 0.7)
      .setDepth(5)
      .setBlendMode(Phaser.BlendModes.ADD);
  }

  onBeat(_event: BeatEvent): void {
    if (!this.active) return;

    this.pulse();
    this.beatsRemaining--;
    if (this.beatsRemaining <= 0) {
      this.detonate();
    }
  }

  private pulse(): void {
    const urgency = 1 - this.beatsRemaining / this.fuseBeats;
    this.ring.setStrokeStyle(2 + Math.round(urgency * 2), ALLY_COLOR, 0.4 + urgency * 0.5);
    this.fill.setFillStyle(ALLY_COLOR, 0.08 + urgency * 0.12);

    this.scene.tweens.add({
      targets: [this.ring, this.fill],
      scaleX: 1.08,
      scaleY: 1.08,
      duration: 70,
      yoyo: true,
      ease: 'Sine.easeOut',
      onComplete: () => {
        if (!this.active) return;
        this.ring.setScale(1);
        this.fill.setScale(1);
      },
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
