import { COLORS } from '../config/GameConfig';

const FONT = 'Courier New';
const PANEL_W = 258;
const PANEL_H = 62;
const PAD_X = 14;
const NAME_COLORS = [
  '#ffd166',
  '#00f5d4',
  '#ff006e',
  '#00ff88',
  '#ff6ec7',
  '#9b5de5',
];

/** Right-aligned “last week’s winner” callout with beat-synced pulse. */
export class MenuLastWeekWinnerBadge {
  private scene: Phaser.Scene;
  private root: Phaser.GameObjects.Container;
  private glow: Phaser.GameObjects.Rectangle;
  private bg: Phaser.GameObjects.Rectangle;
  private accent: Phaser.GameObjects.Rectangle;
  private labelText: Phaser.GameObjects.Text;
  private nameShadow: Phaser.GameObjects.Text;
  private nameText: Phaser.GameObjects.Text;
  private hasWinner = false;
  private colorIndex = 0;
  private baseX: number;
  private baseY: number;

  constructor(scene: Phaser.Scene, x: number, y: number, depth = 50) {
    this.scene = scene;
    this.baseX = x;
    this.baseY = y;

    this.root = scene.add.container(x, y).setDepth(depth);

    const cx = -PANEL_W / 2;
    this.glow = scene.add
      .rectangle(cx, 0, PANEL_W + 10, PANEL_H + 10, COLORS.neonPink, 0.05)
      .setOrigin(0.5);
    this.bg = scene.add
      .rectangle(cx, 0, PANEL_W, PANEL_H, 0x101018, 0.94)
      .setOrigin(0.5)
      .setStrokeStyle(1.5, COLORS.neonCyan, 0.5);
    this.accent = scene.add
      .rectangle(-PANEL_W + PAD_X, -PANEL_H / 2 + 7, PANEL_W - PAD_X * 2, 2, COLORS.neonYellow, 0.9)
      .setOrigin(0, 0.5);

    this.labelText = scene.add
      .text(-PANEL_W + PAD_X, -8, "◆  LAST WEEK'S WINNER", {
        fontFamily: FONT,
        fontSize: '10px',
        color: '#7788aa',
        fontStyle: 'bold',
      })
      .setOrigin(0, 0.5);

    this.nameShadow = scene.add
      .text(-PANEL_W + PAD_X + 2, 15, '…', {
        fontFamily: FONT,
        fontSize: '22px',
        color: '#ff006e',
        fontStyle: 'bold',
      })
      .setOrigin(0, 0.5)
      .setAlpha(0.28);

    this.nameText = scene.add
      .text(-PANEL_W + PAD_X, 13, '…', {
        fontFamily: FONT,
        fontSize: '22px',
        color: '#ffd166',
        fontStyle: 'bold',
      })
      .setOrigin(0, 0.5);

    this.root.add([
      this.glow,
      this.bg,
      this.accent,
      this.labelText,
      this.nameShadow,
      this.nameText,
    ]);
  }

  setWinner(displayName: string | null): void {
    this.hasWinner = Boolean(displayName);
    const label = displayName ? `"${displayName}"` : '—';
    this.nameText.setText(label);
    this.nameShadow.setText(label);
    this.nameText.setColor(this.hasWinner ? NAME_COLORS[0] : '#555566');
    this.nameShadow.setAlpha(this.hasWinner ? 0.32 : 0.12);
    this.accent.setFillStyle(this.hasWinner ? COLORS.neonYellow : COLORS.uiDim, this.hasWinner ? 0.9 : 0.35);
    this.bg.setStrokeStyle(1.5, this.hasWinner ? COLORS.neonCyan : COLORS.uiDim, this.hasWinner ? 0.55 : 0.25);
  }

  pulseOnBeat(): void {
    if (!this.root.active) return;

    this.scene.tweens.killTweensOf(this.root);
    this.scene.tweens.killTweensOf(this.nameText);
    this.scene.tweens.killTweensOf(this.glow);
    this.scene.tweens.killTweensOf(this.accent);

    this.root.setPosition(this.baseX, this.baseY);
    this.root.setScale(1);
    this.nameText.setScale(1);

    if (this.hasWinner) {
      const color = NAME_COLORS[this.colorIndex % NAME_COLORS.length];
      this.colorIndex++;
      this.nameText.setColor(color);
      this.nameShadow.setColor(color);
    }

    this.scene.tweens.add({
      targets: this.root,
      scaleX: 1.045,
      scaleY: 1.045,
      y: this.baseY - 2,
      duration: 88,
      yoyo: true,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        this.root.setPosition(this.baseX, this.baseY);
        this.root.setScale(1);
      },
    });

    this.scene.tweens.add({
      targets: this.nameText,
      scaleX: 1.1,
      scaleY: 1.1,
      duration: 88,
      yoyo: true,
      ease: 'Back.easeOut',
      onComplete: () => this.nameText.setScale(1),
    });

    this.scene.tweens.add({
      targets: this.glow,
      alpha: this.hasWinner ? 0.22 : 0.08,
      duration: 100,
      yoyo: true,
      ease: 'Sine.easeOut',
      onComplete: () => this.glow.setAlpha(this.hasWinner ? 0.07 : 0.04),
    });

    this.scene.tweens.add({
      targets: this.accent,
      scaleX: 1.04,
      alpha: 1,
      duration: 90,
      yoyo: true,
      ease: 'Sine.easeOut',
      onComplete: () => {
        this.accent.setScale(1);
        this.accent.setAlpha(this.hasWinner ? 0.9 : 0.35);
      },
    });
  }

  setVisible(visible: boolean): void {
    this.root.setVisible(visible);
  }

  destroy(): void {
    this.scene.tweens.killTweensOf(this.root);
    this.scene.tweens.killTweensOf(this.nameText);
    this.scene.tweens.killTweensOf(this.glow);
    this.scene.tweens.killTweensOf(this.accent);
    this.root.destroy(true);
  }
}
