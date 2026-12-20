import { COLORS, GAME_WIDTH, MENU_LAYOUT } from '../config/GameConfig';
import {
  BackgroundAudioLoader,
  type AudioLoadProgress,
} from '../systems/BackgroundAudioLoader';

const BAR_Y = MENU_LAYOUT.audioBarY;
const BAR_W = GAME_WIDTH - 80;
const BAR_H = 8;
/** Above menu settings / beat-sync overlay so the bar stays visible. */
const BAR_DEPTH = 1400;

/** Thin progress strip shown in the menu while deferred audio finishes loading. */
export class MenuAudioLoadBar {
  private scene: Phaser.Scene;
  private root?: Phaser.GameObjects.Container;
  private fill?: Phaser.GameObjects.Rectangle;
  private label?: Phaser.GameObjects.Text;
  private unsubscribe?: () => void;
  private visible = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  /** Build UI and listen for background load progress — call before BackgroundAudioLoader.start(). */
  attach(): void {
    if (this.unsubscribe) return;
    this.buildUi();
    this.unsubscribe = BackgroundAudioLoader.subscribe((progress) => {
      this.applyProgress(progress);
    });
  }

  private buildUi(): void {
    if (this.root) return;

    this.root = this.scene.add.container(GAME_WIDTH / 2, BAR_Y).setDepth(BAR_DEPTH);

    const track = this.scene.add
      .rectangle(0, 0, BAR_W, BAR_H, 0x101018, 0.92)
      .setStrokeStyle(1, COLORS.neonCyan, 0.28);

    this.fill = this.scene.add
      .rectangle(-BAR_W / 2, 0, 0, BAR_H - 2, COLORS.neonCyan, 0.85)
      .setOrigin(0, 0.5);

    this.label = this.scene.add
      .text(0, -16, 'Loading audio…', {
        fontFamily: 'Courier New',
        fontSize: '10px',
        color: '#667788',
      })
      .setOrigin(0.5);

    this.root.add([track, this.fill, this.label]);
    this.root.setVisible(false);
  }

  hide(): void {
    if (!this.root) return;
    this.visible = false;
    this.scene.tweens.add({
      targets: this.root,
      alpha: 0,
      duration: 280,
      ease: 'Sine.easeIn',
      onComplete: () => {
        this.root?.setVisible(false);
        this.root?.setAlpha(1);
      },
    });
  }

  destroy(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.root?.destroy(true);
    this.root = undefined;
    this.fill = undefined;
    this.label = undefined;
  }

  private applyProgress(progress: AudioLoadProgress): void {
    if (!this.root || !this.fill || !this.label) return;

    if (progress.complete && progress.total === 0) {
      this.root.setVisible(false);
      this.visible = false;
      return;
    }

    this.root.setVisible(true);
    this.visible = true;

    const width = Math.max(0, BAR_W * progress.fraction);
    this.fill.width = width;
    this.label.setText(
      progress.complete
        ? 'Audio ready'
        : progress.label || `Loading audio… ${Math.round(progress.fraction * 100)}%`,
    );

    if (progress.complete) {
      this.scene.time.delayedCall(700, () => {
        if (this.visible) this.hide();
      });
    }
  }
}
