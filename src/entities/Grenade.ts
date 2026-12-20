import {
  COLORS,
  GRENADE_FUSE_MS,
  GRENADE_THROW_SPEED,
} from '../config/GameConfig';
import { grenadeTextureKey } from '../utils/TextureFactory';

export class Grenade extends Phaser.Physics.Arcade.Sprite {
  private fuseTimer?: Phaser.Time.TimerEvent;
  private detonated = false;
  blastRadius = 72;
  onExplode?: (x: number, y: number, radius: number) => void;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, grenadeTextureKey(scene));
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setDepth(6);
    this.setCircle(6);
    this.setBounce(0.35);
    this.setDrag(120);
  }

  deactivate(): void {
    this.fuseTimer?.remove(false);
    this.fuseTimer = undefined;
    this.setActive(false);
    this.setVisible(false);
    this.setVelocity(0, 0);
    this.detonated = false;
    if (this.body) this.body.enable = false;
  }

  throw(
    x: number,
    y: number,
    angle: number,
    speed: number = GRENADE_THROW_SPEED,
    radius: number,
    fuseMs: number = GRENADE_FUSE_MS,
  ): void {
    if (this.body) this.body.enable = true;
    this.detonated = false;
    this.blastRadius = radius;
    this.setActive(true);
    this.setVisible(true);
    this.setPosition(x, y);
    this.setTint(COLORS.neonYellow);
    this.setRotation(angle + Math.PI / 2);

    this.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);

    this.fuseTimer?.remove(false);
    this.fuseTimer = this.scene.time.delayedCall(fuseMs, () => this.detonate());
  }

  detonate(): void {
    if (this.detonated || !this.active) return;
    this.detonated = true;

    const { x, y } = this;
    const radius = this.blastRadius;
    this.deactivate();
    this.onExplode?.(x, y, radius);
  }
}
