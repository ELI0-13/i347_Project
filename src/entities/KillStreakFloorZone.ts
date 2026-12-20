/** Pulsing floor telegraph for kill streak impact areas. */
export class KillStreakFloorZone {
  private readonly fill: Phaser.GameObjects.Arc;
  private readonly ring: Phaser.GameObjects.Arc;
  private readonly marker: Phaser.GameObjects.Arc;
  private readonly cross: Phaser.GameObjects.Graphics;
  private readonly zoneRadius: number;
  private readonly color: number;
  private active = true;

  constructor(
    private readonly scene: Phaser.Scene,
    x: number,
    y: number,
    radius: number,
    color: number,
  ) {
    this.zoneRadius = radius;
    this.color = color;
    this.fill = scene.add
      .circle(x, y, radius, color, 0.1)
      .setDepth(2);
    this.ring = scene.add
      .circle(x, y, radius, color, 0)
      .setStrokeStyle(2, color, 0.5)
      .setDepth(3);
    this.marker = scene.add
      .circle(x, y, 5, color, 0.75)
      .setDepth(4)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.cross = scene.add.graphics().setDepth(4);
    this.redrawCross(x, y);
  }

  setPosition(x: number, y: number): void {
    if (!this.active) return;
    this.fill.setPosition(x, y);
    this.ring.setPosition(x, y);
    this.marker.setPosition(x, y);
    this.redrawCross(x, y);
  }

  pulse(urgency: number): void {
    if (!this.active) return;
    const u = Phaser.Math.Clamp(urgency, 0, 1);
    const strokeW = 2 + Math.round(u * 3);
    const strokeA = 0.35 + u * 0.55;
    const fillA = 0.08 + u * 0.2;
    this.ring.setStrokeStyle(strokeW, this.color, strokeA);
    this.fill.setFillStyle(this.color, fillA);
    this.marker.setAlpha(0.45 + u * 0.55);

    this.scene.tweens.add({
      targets: [this.ring, this.fill],
      scaleX: 1.06 + u * 0.08,
      scaleY: 1.06 + u * 0.08,
      duration: 90,
      yoyo: true,
      ease: 'Sine.easeOut',
      onComplete: () => {
        if (!this.active) return;
        this.ring.setScale(1);
        this.fill.setScale(1);
      },
    });
  }

  flashImpact(): void {
    if (!this.active) return;
    this.fill.setFillStyle(this.color, 0.45);
    this.ring.setStrokeStyle(4, this.color, 1);
    this.scene.tweens.add({
      targets: [this.fill, this.ring, this.marker, this.cross],
      alpha: 0,
      duration: 320,
      ease: 'Cubic.easeOut',
      onComplete: () => this.destroy(),
    });
  }

  destroy(): void {
    if (!this.active) return;
    this.active = false;
    this.scene.tweens.killTweensOf([this.ring, this.fill, this.marker, this.cross]);
    this.fill.destroy();
    this.ring.destroy();
    this.marker.destroy();
    this.cross.destroy();
  }

  private redrawCross(x: number, y: number): void {
    const g = this.cross;
    g.clear();
    g.lineStyle(1, this.color, 0.45);
    const arm = this.zoneRadius * 0.35;
    g.lineBetween(x - arm, y, x + arm, y);
    g.lineBetween(x, y - arm, x, y + arm);
  }
}
