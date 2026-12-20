import { GAME_HEIGHT, GAME_WIDTH } from '../config/GameConfig';

/** Frequency bars per screen edge. */
export const SPECTROGRAM_BARS_PER_EDGE = 72;

/** Max bar length pointing inward from the outer edge. */
export const SPECTROGRAM_MAX_BAR_LEN = 34;

const GAMEPLAY_SCENE_KEYS = new Set(['SurvivorScene', 'GameScene', 'RoguelikeScene']);

export function usesSpectrogramGameplayInset(scene: Phaser.Scene): boolean {
  return GAMEPLAY_SCENE_KEYS.has(scene.scene.key);
}

/**
 * Full-screen overlay camera (zoom 1) for border spectrogram art only.
 * Gameplay cameras use zoom != 1, which breaks scrollFactor-0 border gfx on the main camera.
 * HUD stays on the main camera so it keeps zoom, shake, and other camera-driven motion.
 */
export class SpectrogramFrame {
  private scene: Phaser.Scene;
  private overlayCam?: Phaser.Cameras.Scene2D.Camera;
  private root?: Phaser.GameObjects.GameObject;
  private onAdded?: (obj: Phaser.GameObjects.GameObject) => void;
  private active = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  sync(root: Phaser.GameObjects.GameObject, wantFrame: boolean): void {
    this.root = root;

    if (wantFrame) {
      this.apply();
    } else if (this.active) {
      this.clear();
    }
  }

  isActive(): boolean {
    return this.active;
  }

  ensureReady(wantFrame: boolean): void {
    if (!this.active && this.root && wantFrame) {
      this.apply();
    }
  }

  destroy(): void {
    this.clear();
    this.root = undefined;
  }

  private getMainCamera(): Phaser.Cameras.Scene2D.Camera | null {
    if (!this.scene?.cameras) return null;
    return this.scene.cameras.main ?? null;
  }

  private apply(): void {
    if (!this.root) return;

    const mainCam = this.getMainCamera();
    if (!mainCam) return;

    if (!this.overlayCam) {
      const { width: w, height: h } = this.scene.scale;

      this.overlayCam = this.scene.cameras.add(0, 0, w, h);
      this.overlayCam.setScroll(0, 0);
      this.overlayCam.setZoom(1);
      this.overlayCam.transparent = true;

      mainCam.ignore(this.root);
      this.ignoreAllExceptRoot();

      this.onAdded = (obj: Phaser.GameObjects.GameObject) => {
        if (obj !== this.root && this.overlayCam) {
          this.overlayCam.ignore(obj);
        }
      };
      this.scene.events.on(Phaser.Scenes.Events.ADDED_TO_SCENE, this.onAdded);
    }

    this.active = true;
    this.layout();
  }

  private clear(): void {
    if (this.onAdded && this.scene?.events) {
      this.scene.events.off(Phaser.Scenes.Events.ADDED_TO_SCENE, this.onAdded);
      this.onAdded = undefined;
    }

    if (this.overlayCam && this.scene?.cameras) {
      const cam = this.overlayCam;
      this.overlayCam = undefined;
      try {
        // Must remove from the manager — a bare destroy() leaves a dead camera in the list
        // and input hit-testing will call getWorldPoint on its null matrix.
        this.scene.cameras.remove(cam, true);
      } catch {
        // Scene may already be shutting down.
      }
    }

    this.active = false;
  }

  private layout(): void {
    if (!this.active || !this.overlayCam) return;

    const w = this.scene.scale.width || GAME_WIDTH;
    const h = this.scene.scale.height || GAME_HEIGHT;
    this.overlayCam.setViewport(0, 0, w, h);
  }

  private ignoreAllExceptRoot(): void {
    if (!this.overlayCam || !this.root) return;
    for (const child of this.scene.children.list) {
      if (child !== this.root) {
        this.overlayCam.ignore(child);
      }
    }
  }
}
