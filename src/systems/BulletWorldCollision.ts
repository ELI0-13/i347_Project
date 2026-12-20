import type { Bullet } from '../entities/Bullet';
import type { EnemyBullet } from '../entities/EnemyBullet';
import type { Grenade } from '../entities/Grenade';
import type { EffectsManager } from '../core/EffectsManager';
import { breakGlassPane } from '../world/MapBuilder';

export interface BulletWorldCollisionOptions {
  scene: Phaser.Scene;
  bullets: Phaser.Physics.Arcade.Group;
  enemyBullets: Phaser.Physics.Arcade.Group;
  walls: Phaser.Physics.Arcade.StaticGroup;
  glass: Phaser.Physics.Arcade.StaticGroup;
  effects: EffectsManager;
  onClearGlassTile?: (col: number, row: number) => void;
}

export interface GrenadeWorldCollisionOptions {
  scene: Phaser.Scene;
  grenades: Phaser.Physics.Arcade.Group;
  walls: Phaser.Physics.Arcade.StaticGroup;
  glass: Phaser.Physics.Arcade.StaticGroup;
  effects: EffectsManager;
  onClearGlassTile?: (col: number, row: number) => void;
}

/** Bullets vs walls/glass; enemy bullets vs walls/glass */
export function setupBulletWorldCollisions(opts: BulletWorldCollisionOptions): void {
  const { scene, bullets, enemyBullets, walls, glass, effects, onClearGlassTile } = opts;

  // processCallback false = skip separation entirely (true wall pierce / laser pass-through).
  scene.physics.add.collider(
    bullets,
    walls,
    (bulletObj) => {
      (bulletObj as Bullet).deactivate();
    },
    (bulletObj) => {
      const bullet = bulletObj as Bullet;
      return bullet.active && !bullet.canPierceWalls;
    },
  );

  scene.physics.add.collider(bullets, glass, (bulletObj, glassObj) => {
    breakGlassPane(
      glassObj as Phaser.Physics.Arcade.Sprite,
      effects,
      bulletObj as Bullet,
      onClearGlassTile,
    );
  });

  scene.physics.add.collider(enemyBullets, walls, (bulletObj) => {
    (bulletObj as EnemyBullet).deactivate();
  });

  scene.physics.add.collider(enemyBullets, glass, (bulletObj, glassObj) => {
    breakGlassPane(glassObj as Phaser.Physics.Arcade.Sprite, effects, undefined, onClearGlassTile);
    (bulletObj as EnemyBullet).deactivate();
  });
}

export function setupGrenadeWorldCollisions(opts: GrenadeWorldCollisionOptions): void {
  const { scene, grenades, walls, glass, effects, onClearGlassTile } = opts;

  scene.physics.add.collider(grenades, walls, (grenadeObj) => {
    (grenadeObj as Grenade).detonate();
  });

  scene.physics.add.collider(grenades, glass, (grenadeObj, glassObj) => {
    breakGlassPane(glassObj as Phaser.Physics.Arcade.Sprite, effects, undefined, onClearGlassTile);
    (grenadeObj as Grenade).detonate();
  });
}
