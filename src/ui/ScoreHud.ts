import { formatScore } from '../config/ScoreConfig';
import {
  applyHudScale,
  HUD_BASE_MARGIN,
  type GameplayHudLayout,
  hudRight,
  hudTop,
  registerHudInsetTarget,
} from '../core/GameplayHudInset';

/** Top-right run score with live combo multiplier badge. */
export class ScoreHud {
  private scene: Phaser.Scene;
  private label?: Phaser.GameObjects.Text;
  private value?: Phaser.GameObjects.Text;
  private mult?: Phaser.GameObjects.Text;
  private displayedTotal = 0;
  private readonly baseMargin = HUD_BASE_MARGIN;
  private readonly baseY = 18;
  private readonly valueOffsetY = 14;
  private readonly multOffsetY = 46;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  create(): void {
    const { width } = this.scene.scale;
    const x = width - this.baseMargin;

    this.label = this.scene.add
      .text(x, this.baseY, 'SCORE', {
        fontFamily: 'Courier New',
        fontSize: '10px',
        color: '#666677',
        fontStyle: 'bold',
      })
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(103);

    this.value = this.scene.add
      .text(x, this.baseY + this.valueOffsetY, '0', {
        fontFamily: 'Courier New',
        fontSize: '22px',
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(103);

    this.mult = this.scene.add
      .text(x, this.baseY + this.multOffsetY, '', {
        fontFamily: 'Courier New',
        fontSize: '12px',
        color: '#00f5d4',
        fontStyle: 'bold',
      })
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(103)
      .setAlpha(0);

    registerHudInsetTarget(this.scene, {
      applyLayout: (layout) => this.applyHudLayout(layout),
    });
  }

  private applyHudLayout(layout: GameplayHudLayout): void {
    const { width } = this.scene.scale;
    const x = hudRight(width - this.baseMargin, layout.padSide, this.scene);
    const y = hudTop(this.baseY, layout.padTop, this.scene);

    this.label?.setPosition(x, y);
    this.value?.setPosition(x, y + this.valueOffsetY);
    this.mult?.setPosition(x, y + this.multOffsetY);

    for (const obj of [this.label, this.value, this.mult]) {
      if (obj) applyHudScale(obj, layout);
    }
  }

  update(total: number, comboMult: number, animate = true): void {
    if (!this.value || !this.mult) return;

    const target = Math.max(0, Math.round(total));
    if (animate && target !== this.displayedTotal) {
      this.scene.tweens.killTweensOf(this.value);
      const from = this.displayedTotal;
      const counter = { n: from };
      this.scene.tweens.add({
        targets: counter,
        n: target,
        duration: Math.min(280, 80 + (target - from) * 0.4),
        ease: 'Cubic.easeOut',
        onUpdate: () => {
          this.value?.setText(formatScore(Math.round(counter.n)));
        },
        onComplete: () => {
          this.displayedTotal = target;
          this.value?.setText(formatScore(target));
        },
      });
      this.value.setScale(1);
      this.scene.tweens.add({
        targets: this.value,
        scale: 1.08,
        duration: 90,
        yoyo: true,
        ease: 'Sine.easeOut',
      });
    } else {
      this.displayedTotal = target;
      this.value.setText(formatScore(target));
    }

    if (comboMult > 1.001) {
      const color = comboMult >= 3 ? '#ffee00' : comboMult >= 2 ? '#00f5d4' : '#00ff88';
      this.mult
        .setText(`×${comboMult.toFixed(2)} MULT`)
        .setColor(color)
        .setAlpha(1);
    } else {
      this.mult.setAlpha(0);
    }
  }

  setHudVisible(visible: boolean): void {
    const alpha = visible ? 1 : 0;
    this.label?.setAlpha(alpha);
    this.value?.setAlpha(alpha);
    if (!visible) {
      this.mult?.setAlpha(0);
    } else if (this.mult && this.mult.text) {
      this.mult.setAlpha(1);
    }
  }

  destroy(): void {
    this.label?.destroy();
    this.value?.destroy();
    this.mult?.destroy();
    this.label = undefined;
    this.value = undefined;
    this.mult = undefined;
  }
}
