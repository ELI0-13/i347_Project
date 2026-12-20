import { BULLET_SPEED, COLORS } from '../config/GameConfig';
import { Bullet } from './Bullet';
import type { Enemy } from './Enemy';
import { bulletTextureKey } from '../utils/TextureFactory';

const LIFESPAN_MS = 9000;
const SHOOT_RANGE = 360;
const FOLLOW_MIN_DIST = 40;
const FOLLOW_MAX_DIST = 118;

export interface TurretStats {
  followSpeed: number;
  shotsPerBeat: number;
  bulletSpeedMult: number;
  bulletSizeMult: number;
}

const DEFAULT_STATS: TurretStats = {
  followSpeed: 0,
  shotsPerBeat: 1,
  bulletSpeedMult: 1,
  bulletSizeMult: 1,
};

export class SurvivorTurret extends Phaser.GameObjects.Container {
  private base: Phaser.GameObjects.Rectangle;
  private barrel: Phaser.GameObjects.Rectangle;
  private spawnTime: number;
  private bullets: Phaser.Physics.Arcade.Group;
  private getEnemies: () => Enemy[];
  private stats: TurretStats = { ...DEFAULT_STATS };

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    bullets: Phaser.Physics.Arcade.Group,
    getEnemies: () => Enemy[],
    stats: TurretStats = DEFAULT_STATS,
  ) {
    super(scene, x, y);
    this.bullets = bullets;
    this.getEnemies = getEnemies;
    this.stats = { ...stats };
    this.spawnTime = scene.time.now;

    this.base = scene.add.rectangle(0, 0, 22, 22, 0x334466, 1).setStrokeStyle(2, COLORS.neonCyan);
    this.barrel = scene.add.rectangle(10, 0, 14, 4, COLORS.neonCyan, 1);
    this.add([this.base, this.barrel]);
    this.setDepth(7);
    scene.add.existing(this);

    scene.tweens.add({
      targets: this,
      alpha: { from: 0.3, to: 1 },
      duration: 200,
    });
  }

  applyStats(stats: TurretStats): void {
    this.stats = { ...stats };
  }

  isExpired(now: number): boolean {
    return now - this.spawnTime >= LIFESPAN_MS;
  }

  tick(delta: number, playerX: number, playerY: number): void {
    const speed = this.stats.followSpeed;
    if (speed <= 0) return;

    const dist = Phaser.Math.Distance.Between(this.x, this.y, playerX, playerY);
    const step = speed * (delta / 1000);

    if (dist > FOLLOW_MAX_DIST) {
      this.moveToward(playerX, playerY, step);
    } else if (dist < FOLLOW_MIN_DIST) {
      this.moveToward(playerX, playerY, -step * 0.55);
    }
  }

  onBeat(): void {
    const shots = Math.max(1, this.stats.shotsPerBeat);
    for (let i = 0; i < shots; i++) {
      if (i === 0) {
        this.shootOnce(this.stats.bulletSpeedMult);
      } else {
        this.scene.time.delayedCall(i * 48, () => {
          if (this.active) this.shootOnce(this.stats.bulletSpeedMult);
        });
      }
    }
  }

  private moveToward(targetX: number, targetY: number, distance: number): void {
    const angle = Phaser.Math.Angle.Between(this.x, this.y, targetX, targetY);
    this.x += Math.cos(angle) * distance;
    this.y += Math.sin(angle) * distance;
  }

  private shootOnce(bulletSpeedMult: number): void {
    const target = this.findTarget();
    if (!target) return;

    const angle = Phaser.Math.Angle.Between(this.x, this.y, target.x, target.y);
    this.setRotation(angle);
    this.barrel.setRotation(angle);

    const bullet = this.bullets.get(this.x, this.y, bulletTextureKey(this.scene)) as Bullet | null;
    if (!bullet) return;

    bullet.fire(angle, BULLET_SPEED * 0.85 * bulletSpeedMult, true, {
      homingStrength: 0.6,
      lifetimeMult: 0.75,
      sizeMult: this.stats.bulletSizeMult,
    });

    this.scene.tweens.add({
      targets: this.barrel,
      scaleX: 1.4,
      duration: 50,
      yoyo: true,
    });
  }

  private findTarget(): Enemy | null {
    let closest: Enemy | null = null;
    let best = SHOOT_RANGE;
    for (const enemy of this.getEnemies()) {
      if (!enemy.active) continue;
      const d = Phaser.Math.Distance.Between(this.x, this.y, enemy.x, enemy.y);
      if (d < best) {
        best = d;
        closest = enemy;
      }
    }
    return closest;
  }

  destroy(fromScene?: boolean): void {
    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      scale: 0.5,
      duration: 120,
      onComplete: () => super.destroy(fromScene),
    });
  }
}
