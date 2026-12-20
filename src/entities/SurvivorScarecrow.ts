import { COLORS } from '../config/GameConfig';
import { upgradeTextureKey } from '../utils/TextureFactory';

export interface ScarecrowStats {
  maxHealth: number;
  tauntRadius: number;
}

export class SurvivorScarecrow extends Phaser.Physics.Arcade.Sprite {
  readonly tauntRadius: number;
  health: number;
  maxHealth: number;
  onDestroyed?: () => void;
  private hitCooldownUntil = 0;
  private aura?: Phaser.GameObjects.Arc;
  private label?: Phaser.GameObjects.Text;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    stats: ScarecrowStats,
  ) {
    super(scene, x, y, upgradeTextureKey(scene));
    this.maxHealth = stats.maxHealth;
    this.health = stats.maxHealth;
    this.tauntRadius = stats.tauntRadius;

    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setDepth(7);
    this.setDisplaySize(30, 30);
    this.setCircle(14);
    this.setTint(0xffcc66);
    this.setAlpha(0.95);

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setImmovable(true);

    this.aura = scene.add
      .circle(x, y, this.tauntRadius, COLORS.neonYellow, 0.04)
      .setStrokeStyle(2, COLORS.neonYellow, 0.35)
      .setDepth(2);

    this.label = scene.add
      .text(x, y - 28, 'DECOY', {
        fontFamily: 'Courier New',
        fontSize: '8px',
        color: '#ffeeaa',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(8);

    scene.tweens.add({
      targets: this,
      angle: { from: -4, to: 4 },
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  applyStats(stats: ScarecrowStats): void {
    this.maxHealth = stats.maxHealth;
    this.health = Math.min(this.health, this.maxHealth);
    this.aura?.setRadius(stats.tauntRadius);
  }

  tick(): void {
    if (!this.active) return;
    this.aura?.setPosition(this.x, this.y);
    this.label?.setPosition(this.x, this.y - 28);
  }

  takeHit(amount = 1): void {
    if (!this.active) return;
    const now = this.scene.time.now;
    if (now < this.hitCooldownUntil) return;
    this.hitCooldownUntil = now + 380;

    this.health -= amount;
    this.scene.tweens.add({
      targets: this,
      alpha: 0.45,
      duration: 60,
      yoyo: true,
    });

    if (this.health <= 0) {
      this.onDestroyed?.();
      this.destroy();
    }
  }

  destroy(fromScene?: boolean): void {
    this.aura?.destroy();
    this.label?.destroy();
    super.destroy(fromScene);
  }
}
