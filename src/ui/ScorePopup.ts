import { formatScore, type ShotQuality } from '../config/ScoreConfig';

const QUALITY_COLORS: Record<ShotQuality, string> = {
  perfect: '#00ff88',
  good: '#ffcc44',
  offbeat: '#aab0c4',
};

/** Floating +points text at world positions. */
export class ScorePopup {
  private scene: Phaser.Scene;
  private popIndex = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  showCombat(
    x: number,
    y: number,
    points: number,
    comboMult: number,
    quality: ShotQuality,
    killed = false,
  ): void {
    if (points <= 0) return;

    const mult = comboMult > 1.001 ? comboMult : 1;
    const color = QUALITY_COLORS[quality];
    const prefix = killed ? '+' : '+';
    const multSuffix = mult > 1 ? ` x${mult.toFixed(2)}` : '';
    const text = `${prefix}${formatScore(points)}${multSuffix}`;

    const offset = (this.popIndex % 3 - 1) * 10;
    this.popIndex++;

    const fontSize = killed ? (quality === 'perfect' ? '20px' : '17px') : '14px';
    const label = this.scene.add.text(x + offset, y - 18, text, {
      fontFamily: 'Courier New',
      fontSize,
      color,
      fontStyle: 'bold',
    })
      .setOrigin(0.5)
      .setDepth(260)
      .setStroke('#0a0a12', 4);

    if (quality === 'perfect') {
      label.setShadow(0, 0, '#00ff88', 8, true, true);
    }

    label.setScale(0.6);
    this.scene.tweens.add({
      targets: label,
      scale: killed ? 1.15 : 1,
      duration: 120,
      ease: 'Back.easeOut',
    });
    this.scene.tweens.add({
      targets: label,
      y: label.y - (killed ? 42 : 28),
      alpha: 0,
      duration: killed ? 780 : 620,
      ease: 'Cubic.easeOut',
      delay: 80,
      onComplete: () => label.destroy(),
    });
  }

  showRhythm(x: number, y: number, points: number, perfect: boolean): void {
    if (points <= 0) return;

    const label = this.scene.add.text(x, y - 30, `+${points}`, {
      fontFamily: 'Courier New',
      fontSize: perfect ? '15px' : '12px',
      color: perfect ? '#00ff88' : '#ffaa44',
      fontStyle: 'bold',
    })
      .setOrigin(0.5)
      .setDepth(255)
      .setStroke('#0a0a12', 3)
      .setAlpha(0.9);

    this.scene.tweens.add({
      targets: label,
      y: label.y - 20,
      alpha: 0,
      duration: 520,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy(),
    });
  }

  showTimeBonus(x: number, y: number, points: number): void {
    if (points <= 0) return;

    const label = this.scene.add.text(x, y, `+${formatScore(points)} TIME`, {
      fontFamily: 'Courier New',
      fontSize: '13px',
      color: '#88ddff',
      fontStyle: 'bold',
    })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(210)
      .setStroke('#0a1020', 3);

    this.scene.tweens.add({
      targets: label,
      y: y - 18,
      alpha: 0,
      duration: 900,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy(),
    });
  }
}
