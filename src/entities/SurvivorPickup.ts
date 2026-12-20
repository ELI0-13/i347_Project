import { COLORS } from '../config/GameConfig';
import type { UpgradeDefinition } from '../systems/UpgradeRegistry';
import { upgradeTextureKey } from '../utils/TextureFactory';
import {
  STANDARD_PICKUP_SIZE,
  UPGRADE_PICKUP_SIZE,
  createPickupGlow,
  destroyPickupGlow,
  pickupLabelStyle,
  setPickupHitbox,
  syncPickupGlow,
  type PickupGlow,
} from '../utils/PickupGlow';

export type SurvivorPickupKind = 'heal' | 'xp' | 'upgrade' | 'magnet' | 'shield';

const LABEL_OFFSET = 32;

const KIND_STYLE: Record<SurvivorPickupKind, { color: number; label: string; size: number }> = {
  heal: { color: COLORS.neonPink, label: 'HEAL', size: STANDARD_PICKUP_SIZE },
  xp: { color: COLORS.neonYellow, label: 'XP', size: STANDARD_PICKUP_SIZE },
  upgrade: { color: COLORS.neonCyan, label: 'UPGRADE', size: UPGRADE_PICKUP_SIZE },
  magnet: { color: COLORS.perfect, label: 'MAGNET', size: STANDARD_PICKUP_SIZE },
  shield: { color: COLORS.neonCyan, label: 'SHIELD', size: STANDARD_PICKUP_SIZE },
};

export class SurvivorPickup extends Phaser.Physics.Arcade.Sprite {
  readonly kind: SurvivorPickupKind;
  readonly xpValue: number;
  upgradeDef?: UpgradeDefinition;
  private collected = false;
  private readonly spawnTime: number;
  private readonly lifetimeMs: number;
  private label?: Phaser.GameObjects.Text;
  private bobTween?: Phaser.Tweens.Tween;
  private pickupGlow?: PickupGlow;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    kind: SurvivorPickupKind,
    options: {
      xpValue?: number;
      upgradeDef?: UpgradeDefinition;
      lifetimeMs?: number;
    } = {},
  ) {
    super(scene, x, y, upgradeTextureKey(scene));
    this.kind = kind;
    this.xpValue = options.xpValue ?? 0;
    this.upgradeDef = options.upgradeDef;
    this.spawnTime = scene.time.now;
    this.lifetimeMs = options.lifetimeMs ?? 22000;

    scene.add.existing(this);
    scene.physics.add.existing(this);

    const style = kind === 'upgrade' && options.upgradeDef
      ? { color: options.upgradeDef.color, label: options.upgradeDef.name, size: UPGRADE_PICKUP_SIZE }
      : KIND_STYLE[kind];

    this.setDepth(8);
    this.setDisplaySize(style.size, style.size);
    setPickupHitbox(this, style.size);
    this.setTint(style.color);
    this.setAlpha(1);

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setImmovable(true);

    this.label = scene.add
      .text(x, y - LABEL_OFFSET, style.label, pickupLabelStyle(style.color))
      .setOrigin(0.5)
      .setDepth(10);

    this.pickupGlow = createPickupGlow(scene, x, y, style.color, style.size);

    // Bob on Y only — scaling display size desyncs the Arcade circle from the sprite.
    this.bobTween = scene.tweens.add({
      targets: this,
      y: y - 8,
      duration: 650,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    if (kind === 'magnet') {
      scene.tweens.add({
        targets: this,
        angle: 360,
        duration: 1800,
        repeat: -1,
      });
    }
  }

  tick(now: number): void {
    if (this.collected || !this.active) return;

    const remaining = this.lifetimeMs - (now - this.spawnTime);
    if (remaining <= 0) {
      this.expire();
      return;
    }

    if (this.label?.active) {
      this.label.setPosition(this.x, this.y - LABEL_OFFSET);
    }

    syncPickupGlow(this.pickupGlow, this.x, this.y);

    if (remaining < 3500) {
      const fadeAlpha = remaining < 1200 ? 0.35 : 0.7;
      this.setAlpha(fadeAlpha);
      this.label?.setAlpha(fadeAlpha);
      this.pickupGlow?.halo.setAlpha(fadeAlpha * 0.45);
      this.pickupGlow?.outerRing.setAlpha(fadeAlpha * 0.3);
    }
  }

  canCollect(): boolean {
    return !this.collected && this.active;
  }

  private destroyVisuals(): void {
    destroyPickupGlow(this.pickupGlow);
    this.pickupGlow = undefined;
    this.label?.destroy();
  }

  collect(): void {
    if (!this.canCollect()) return;
    this.collected = true;
    this.bobTween?.stop();
    (this.body as Phaser.Physics.Arcade.Body)?.setVelocity(0, 0);
    this.destroyVisuals();
    this.destroy();
  }

  expire(): void {
    if (!this.active || this.collected) return;
    this.collected = true;
    this.bobTween?.stop();
    this.destroyVisuals();
    this.destroy();
  }
}
