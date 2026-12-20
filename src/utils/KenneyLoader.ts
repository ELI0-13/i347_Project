import { resolvePhaserAsset } from '../config/AssetBase';
import { KENNEY, KENNEY_BASE } from '../config/KenneyAssets';

/** Preload Kenney spritesheets and tile images in BootScene */
export function preloadKenneyAssets(scene: Phaser.Scene): void {
  if (scene.textures.exists(KENNEY.atlas)) return;

  scene.load.atlasXML(
    KENNEY.atlas,
    resolvePhaserAsset(KENNEY.atlasImage),
    resolvePhaserAsset(KENNEY.atlasXml),
  );

  scene.load.image(KENNEY.floor, resolvePhaserAsset(`${KENNEY_BASE}/PNG/Tiles/tile_01.png`));
  scene.load.image(KENNEY.floorAlt, resolvePhaserAsset(`${KENNEY_BASE}/PNG/Tiles/tile_02.png`));
  scene.load.image(KENNEY.wall, resolvePhaserAsset(`${KENNEY_BASE}/PNG/Tiles/tile_46.png`));
  scene.load.image(KENNEY.glass, resolvePhaserAsset(`${KENNEY_BASE}/PNG/Tiles/tile_47.png`));

  scene.load.image(KENNEY.bullet, resolvePhaserAsset(`${KENNEY_BASE}/PNG/weapon_gun.png`));
  scene.load.image(KENNEY.enemyBullet, resolvePhaserAsset(`${KENNEY_BASE}/PNG/weapon_silencer.png`));
  scene.load.image(KENNEY.upgrade, resolvePhaserAsset(`${KENNEY_BASE}/PNG/weapon_machine.png`));
  scene.load.image(KENNEY.grenade, resolvePhaserAsset(`${KENNEY_BASE}/PNG/weapon_gun.png`));
}

export function kenneyAssetsReady(scene: Phaser.Scene): boolean {
  return scene.textures.exists(KENNEY.atlas) && scene.textures.exists(KENNEY.floor);
}
