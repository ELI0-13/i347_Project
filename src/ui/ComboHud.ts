/** Displays perfect streak and combo multiplier during gameplay. */
import {
  applyHudScale,
  HUD_BASE_MARGIN,
  type GameplayHudLayout,
  hudRight,
  hudTop,
  registerHudInsetTarget,
} from '../core/GameplayHudInset';

export class ComboHud {
  private scene: Phaser.Scene;
  private text?: Phaser.GameObjects.Text;
  private readonly baseMargin = HUD_BASE_MARGIN;
  /** Sits below ScoreHud SCORE / value / ×MULT. */
  private readonly baseY = 86;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  create(): void {
    const { width } = this.scene.scale;
    this.text = this.scene.add
      .text(width - this.baseMargin, this.baseY, '', {
        fontFamily: 'Courier New',
        fontSize: '13px',
        color: '#00ff88',
        fontStyle: 'bold',
      })
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(102)
      .setAlpha(0);

    registerHudInsetTarget(this.scene, {
      applyLayout: (layout) => this.applyHudLayout(layout),
    });
  }

  private applyHudLayout(layout: GameplayHudLayout): void {
    if (!this.text) return;
    const { width } = this.scene.scale;
    this.text.setPosition(
      hudRight(width - this.baseMargin, layout.padSide, this.scene),
      hudTop(this.baseY, layout.padTop, this.scene),
    );
    applyHudScale(this.text, layout);
  }

  update(perfectStreak: number, multiplier: number): void {
    if (!this.text) return;

    if (perfectStreak <= 0 || multiplier <= 1) {
      this.text.setAlpha(0);
      return;
    }

    const color = multiplier >= 3 ? '#ffee00' : multiplier >= 2 ? '#00f5d4' : '#00ff88';
    this.text
      .setText(`${perfectStreak} PERFECT`)
      .setColor(color)
      .setAlpha(1);
  }

  setHudVisible(visible: boolean): void {
    if (!this.text) return;
    if (!visible) this.text.setAlpha(0);
  }

  destroy(): void {
    this.text?.destroy();
    this.text = undefined;
  }
}
