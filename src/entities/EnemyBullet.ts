import {
  ENEMY_BULLET_LIFETIME_MS,
  ENEMY_BULLET_SPEED,
  COLORS,
} from '../config/GameConfig';
import { enemyBulletTextureKey } from '../utils/TextureFactory';
import type { Enemy } from './Enemy';

export class EnemyBullet extends Phaser.Physics.Arcade.Sprite {
  private lifetimeTimer?: Phaser.Time.TimerEvent;
  /** Shooter that fired this round — used for blade deflect returns. */
  sourceEnemy?: Enemy;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, enemyBulletTextureKey(scene));
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setDepth(5);
    this.setCircle(4);
    if (scene.textures.exists(enemyBulletTextureKey(scene))) {
      this.setDisplaySize(14, 14);
    }
    this.setActive(false);
    this.setVisible(false);
    if (this.body) this.body.enable = false;
  }

  fire(x: number, y: number, angle: number, source?: Enemy): void {
    this.sourceEnemy = source;
    this.setPosition(x, y);
    if (this.body) this.body.enable = true;
    this.setActive(true);
    this.setVisible(true);
    this.setTint(COLORS.enemyBullet);
    this.setAlpha(1);

    this.setVelocity(
      Math.cos(angle) * ENEMY_BULLET_SPEED,
      Math.sin(angle) * ENEMY_BULLET_SPEED,
    );
    this.setRotation(angle);

    this.lifetimeTimer?.remove(false);
    this.lifetimeTimer = this.scene.time.delayedCall(
      ENEMY_BULLET_LIFETIME_MS,
      () => this.deactivate(),
    );
  }

  deactivate(): void {
    this.setActive(false);
    this.setVisible(false);
    this.setVelocity(0, 0);
    this.sourceEnemy = undefined;
    this.lifetimeTimer?.remove(false);
    if (this.body) this.body.enable = false;
  }
}
