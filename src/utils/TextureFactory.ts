import { COLORS, VEHICLE_DISPLAY_HEIGHT, VEHICLE_DISPLAY_WIDTH } from '../config/GameConfig';
import { kenneyAssetsReady } from './KenneyLoader';

/** Car-shaped procedural enemy — always used for vehicle type */
export function ensureVehicleTexture(scene: Phaser.Scene): void {
  const key = 'enemy_vehicle';
  if (scene.textures.exists(key)) return;

  const w = VEHICLE_DISPLAY_WIDTH;
  const h = VEHICLE_DISPLAY_HEIGHT;
  const padX = 10;
  const padY = 12;
  const bodyW = w - padX * 2;
  const bodyH = h - padY * 2;
  const g = scene.make.graphics({ x: 0, y: 0 });
  g.clear();
  g.fillStyle(COLORS.enemyVehicle);
  g.fillRoundedRect(padX, padY, bodyW, bodyH, 10);
  g.fillStyle(COLORS.enemyVehicleCab);
  g.fillRoundedRect(padX + bodyW * 0.42, padY + 5, bodyW * 0.5, bodyH - 10, 8);
  g.fillStyle(0x99ccff, 0.75);
  g.fillRect(padX + bodyW * 0.58, padY + 10, bodyW * 0.2, bodyH * 0.32);
  g.fillStyle(0xaa2222, 0.9);
  g.fillRect(padX + 8, padY + bodyH * 0.28, 7, bodyH * 0.18);
  g.fillRect(padX + 8, padY + bodyH * 0.54, 7, bodyH * 0.18);
  g.lineStyle(5, 0xff4444, 0.85);
  g.strokeRoundedRect(padX, padY, bodyW, bodyH, 10);
  g.generateTexture(key, w, h);
  g.destroy();
}

/** Fallback procedural textures when Kenney assets are not loaded */
export function generateTextures(scene: Phaser.Scene): void {
  ensureVehicleTexture(scene);

  if (kenneyAssetsReady(scene)) return;

  const g = scene.make.graphics({ x: 0, y: 0 });

  g.clear();
  g.fillStyle(COLORS.player);
  g.fillCircle(12, 12, 10);
  g.fillStyle(COLORS.playerOutline);
  g.fillRect(16, 8, 6, 4);
  g.generateTexture('player', 24, 24);

  g.clear();
  g.fillStyle(COLORS.enemy);
  g.fillRect(4, 4, 16, 16);
  g.generateTexture('enemy', 24, 24);

  g.clear();
  g.fillStyle(COLORS.enemyShooter);
  g.fillTriangle(12, 2, 22, 12, 12, 22);
  g.generateTexture('enemy_shooter', 24, 24);

  g.clear();
  g.fillStyle(COLORS.enemyRunner);
  g.fillRect(6, 8, 12, 8);
  g.generateTexture('enemy_runner', 24, 24);

  g.clear();
  g.fillStyle(COLORS.enemyTank);
  g.fillRect(2, 2, 20, 20);
  g.generateTexture('enemy_tank', 24, 24);

  g.clear();
  g.fillStyle(0x2a1510);
  g.fillRect(6, 34, 36, 8);
  g.fillStyle(0x441811);
  g.fillTriangle(10, 34, 24, 16, 38, 34);
  g.fillStyle(COLORS.enemyMortar);
  g.lineStyle(6, 0xcc4422, 1);
  g.lineBetween(22, 18, 40, 4);
  g.fillStyle(COLORS.enemyAlert);
  g.fillCircle(40, 4, 6);
  g.fillStyle(0xffcc88);
  g.fillRect(14, 22, 8, 10);
  g.fillStyle(0xff5533);
  g.fillCircle(18, 20, 5);
  g.lineStyle(2, 0xff8866, 0.8);
  g.strokeCircle(24, 24, 14);
  g.generateTexture('enemy_mortar', 48, 48);

  g.clear();
  g.fillStyle(0x2a1038);
  g.fillCircle(24, 26, 16);
  g.fillStyle(COLORS.enemyCeo);
  g.fillCircle(24, 22, 12);
  g.fillStyle(0xffffff);
  g.fillCircle(20, 20, 3);
  g.fillCircle(28, 20, 3);
  g.fillStyle(0x9933cc);
  g.fillRect(18, 26, 12, 4);
  g.lineStyle(2, 0xe8a0ff, 0.9);
  g.strokeCircle(24, 24, 17);
  g.generateTexture('enemy_ceo', 48, 48);

  g.clear();
  g.fillStyle(COLORS.bullet);
  g.fillCircle(4, 4, 3);
  g.generateTexture('bullet', 8, 8);

  g.clear();
  g.fillStyle(COLORS.enemyBullet);
  g.fillCircle(4, 4, 4);
  g.generateTexture('enemy_bullet', 8, 8);

  g.clear();
  g.fillStyle(COLORS.floor);
  g.fillRect(0, 0, 32, 32);
  g.generateTexture('floor', 32, 32);

  g.clear();
  g.fillStyle(COLORS.wall);
  g.fillRect(0, 0, 32, 32);
  g.generateTexture('wall', 32, 32);

  g.clear();
  g.fillStyle(0x88ccff);
  g.fillRect(2, 2, 28, 28);
  g.lineStyle(2, 0xaaddff, 0.9);
  g.strokeRect(4, 4, 24, 24);
  g.generateTexture('glass', 32, 32);

  g.clear();
  g.fillStyle(0x446633);
  g.fillCircle(8, 8, 7);
  g.fillStyle(0x88ff44);
  g.fillRect(6, 2, 4, 3);
  g.generateTexture('grenade', 16, 16);

  g.destroy();
}

export function floorTextureKey(scene: Phaser.Scene, alt = false): string {
  if (kenneyAssetsReady(scene)) {
    return alt ? 'kenney_floor_alt' : 'kenney_floor';
  }
  return 'floor';
}

export function wallTextureKey(scene: Phaser.Scene): string {
  return kenneyAssetsReady(scene) ? 'kenney_wall' : 'wall';
}

export function glassTextureKey(scene: Phaser.Scene): string {
  return kenneyAssetsReady(scene) ? 'kenney_glass' : 'glass';
}

export function bulletTextureKey(scene: Phaser.Scene): string {
  return kenneyAssetsReady(scene) ? 'kenney_bullet' : 'bullet';
}

export function enemyBulletTextureKey(scene: Phaser.Scene): string {
  return kenneyAssetsReady(scene) ? 'kenney_enemy_bullet' : 'enemy_bullet';
}

export function upgradeTextureKey(scene: Phaser.Scene): string {
  return kenneyAssetsReady(scene) ? 'kenney_upgrade' : 'bullet';
}

export function grenadeTextureKey(scene: Phaser.Scene): string {
  return kenneyAssetsReady(scene) ? 'kenney_grenade' : 'grenade';
}
