import { COLORS, GAME_WIDTH } from '../config/GameConfig';
import { GAMEPLAY_BANNER_Y, UI_CHROME } from './UiChrome';

const FONT = 'Courier New';
const DEPTH = 310;

/**
 * Short HUD toast explaining why Survive is ramping (BPM, density, new threats).
 */
export class DifficultyToast {
  private scene: Phaser.Scene;
  private text?: Phaser.GameObjects.Text;
  private bg?: Phaser.GameObjects.Rectangle;
  private hideTimer?: Phaser.Time.TimerEvent;
  private lastKey = '';

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  show(message: string, accent: number = COLORS.neonYellow, key?: string): void {
    if (key && key === this.lastKey) return;
    if (key) this.lastKey = key;

    this.hideTimer?.remove(false);
    this.text?.destroy();
    this.bg?.destroy();

    const cx = GAME_WIDTH / 2;
    const cy = GAMEPLAY_BANNER_Y;
    this.bg = this.scene.add
      .rectangle(cx, cy, Math.min(520, 40 + message.length * 8), 28, UI_CHROME.panelFill, 0.82)
      .setStrokeStyle(1, accent, 0.7)
      .setScrollFactor(0)
      .setDepth(DEPTH);

    this.text = this.scene.add
      .text(cx, cy, message, {
        fontFamily: FONT,
        fontSize: '12px',
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(DEPTH + 1);

    this.hideTimer = this.scene.time.delayedCall(2800, () => {
      this.text?.destroy();
      this.bg?.destroy();
      this.text = undefined;
      this.bg = undefined;
    });
  }

  destroy(): void {
    this.hideTimer?.remove(false);
    this.text?.destroy();
    this.bg?.destroy();
  }
}
