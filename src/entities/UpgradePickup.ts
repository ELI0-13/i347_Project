import type { UpgradeDefinition } from '../systems/UpgradeRegistry';
import { upgradeTextureKey } from '../utils/TextureFactory';
import {
  UPGRADE_PICKUP_SIZE,
  createPickupGlow,
  destroyPickupGlow,
  pickupLabelStyle,
  setPickupHitbox,
  syncPickupGlow,
  type PickupGlow,
} from '../utils/PickupGlow';

const BOB_OFFSET = 8;

export class UpgradePickup extends Phaser.Physics.Arcade.Sprite {
  upgradeDef: UpgradeDefinition;
  private bobTween?: Phaser.Tweens.Tween;
  private pickupGlow?: PickupGlow;

  constructor(scene: Phaser.Scene, x: number, y: number, def: UpgradeDefinition) {
    super(scene, x, y, upgradeTextureKey(scene));
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.upgradeDef = def;
    this.setDepth(8);
    this.setDisplaySize(UPGRADE_PICKUP_SIZE, UPGRADE_PICKUP_SIZE);
    setPickupHitbox(this, UPGRADE_PICKUP_SIZE);
    this.setTint(def.color);
    this.setAlpha(1);

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setImmovable(true);

    this.pickupGlow = createPickupGlow(scene, x, y, def.color, UPGRADE_PICKUP_SIZE);

    this.bobTween = scene.tweens.add({
      targets: this,
      y: y - BOB_OFFSET,
      duration: 650,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    const label = scene.add
      .text(x, y - 34, def.name, pickupLabelStyle(def.color))
      .setOrigin(0.5)
      .setDepth(10);
    this.setData('label', label);
  }

  tick(): void {
    const label = this.getData('label') as Phaser.GameObjects.Text | undefined;
    if (label?.active) {
      label.setPosition(this.x, this.y - 34);
    }
    syncPickupGlow(this.pickupGlow, this.x, this.y);
  }

  collect(): void {
    this.destroyPickup();
  }

  /** Roguelike: despawn when far from player so a new pickup can spawn nearby */
  recycle(): void {
    this.destroyPickup();
  }

  private destroyPickup(): void {
    this.bobTween?.stop();
    destroyPickupGlow(this.pickupGlow);
    this.pickupGlow = undefined;
    const label = this.getData('label') as Phaser.GameObjects.Text | undefined;
    label?.destroy();
    this.destroy();
  }
}
