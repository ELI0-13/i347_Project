import { Crosshair } from './Crosshair';
import { CrtPostFx } from './CrtPostFx';

/** Stop tweens and resume physics before leaving a gameplay scene */
export function cleanupGameplayScene(scene: Phaser.Scene): void {
  scene.tweens.killAll();
  if (scene.physics) {
    scene.physics.resume();
  }
  Crosshair.restoreCursor(scene);
  CrtPostFx.clearCamera(scene.cameras?.main);
}

export function goToScene(
  scene: Phaser.Scene,
  key: string,
  data?: object,
): void {
  clearTransition(scene);
  cleanupGameplayScene(scene);
  scene.scene.start(key, data);
}

export function clearTransition(scene: Phaser.Scene): void {
  (scene as Phaser.Scene & { _transitioning?: boolean })._transitioning = false;
}
