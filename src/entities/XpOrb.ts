import { COLORS } from '../config/GameConfig';
import { setPickupHitbox } from '../utils/PickupGlow';
import { upgradeTextureKey } from '../utils/TextureFactory';

const XP_ORB_SIZE = 16;

const MAGNET_RANGE = 200;
const MAGNET_SPEED = 420;

export class XpOrb extends Phaser.Physics.Arcade.Sprite {
  readonly xpValue: number;
  private collected = false;
  private bobTween?: Phaser.Tweens.Tween;

  constructor(scene: Phaser.Scene, x: number, y: number, xpValue: number) {
    super(scene, x, y, upgradeTextureKey(scene));
    this.xpValue = xpValue;
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setDepth(6);
    this.setDisplaySize(XP_ORB_SIZE, XP_ORB_SIZE);
    setPickupHitbox(this, XP_ORB_SIZE);
    this.setTint(COLORS.perfect);
    this.setAlpha(0.95);

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setImmovable(true);

    this.bobTween = scene.tweens.add({
      targets: this,
      scaleX: 1.15,
      scaleY: 1.15,
      duration: 450,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  /** Pull toward player when in magnet range (physics overlap handles pickup). */
  tickMagnet(playerX: number, playerY: number, rangeMult = 1, speedMult = 1): void {
    if (this.collected || !this.active) return;

    const dist = Phaser.Math.Distance.Between(this.x, this.y, playerX, playerY);
    const body = this.body as Phaser.Physics.Arcade.Body;
    const range = MAGNET_RANGE * rangeMult;

    if (dist <= range) {
      this.bobTween?.pause();
      const angle = Phaser.Math.Angle.Between(this.x, this.y, playerX, playerY);
      body.setVelocity(Math.cos(angle) * MAGNET_SPEED * speedMult, Math.sin(angle) * MAGNET_SPEED * speedMult);
    } else {
      body.setVelocity(0, 0);
      this.bobTween?.resume();
    }
  }

  /** Pull instantly toward a point — used by magnet burst pickups. */
  vacuumTo(targetX: number, targetY: number, onArrive?: () => void): void {
    if (this.collected || !this.active) return;

    this.bobTween?.stop();
    (this.body as Phaser.Physics.Arcade.Body)?.setVelocity(0, 0);

    const dist = Phaser.Math.Distance.Between(this.x, this.y, targetX, targetY);
    const duration = Math.max(120, Math.min(720, dist * 0.55));

    this.scene.tweens.add({
      targets: this,
      x: targetX,
      y: targetY,
      scaleX: 0.6,
      scaleY: 0.6,
      duration,
      ease: 'Cubic.easeIn',
      onComplete: () => onArrive?.(),
    });
  }

  canCollect(): boolean {
    return !this.collected && this.active;
  }

  collect(): void {
    if (!this.active || this.collected) return;
    this.collected = true;
    this.bobTween?.stop();
    (this.body as Phaser.Physics.Arcade.Body)?.setVelocity(0, 0);
    this.destroy();
  }
}
