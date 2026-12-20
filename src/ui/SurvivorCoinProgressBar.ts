import type { CoinProgressSegment } from '../systems/SurvivorSkillTreeStore';

const FONT = 'Courier New';
const BAR_W = 220;
const BAR_H = 10;
const BAR_PAD = 1;
const SEGMENT_MS = 520;
const PAUSE_ON_COIN_MS = 280;
const COIN_EPS = 1e-6;

const FILL_COLORS = [0xffd166, 0x00f5d4, 0xff006e, 0x9b5de5, 0xff6b35, 0x88ff44];

export interface SurvivorCoinProgressBarOptions {
  scene: Phaser.Scene;
  x: number;
  y: number;
  fractionalBefore: number;
  deposit: number;
  segments: CoinProgressSegment[];
  depth?: number;
  onComplete?: (coinsBanked: number) => void;
}

export class SurvivorCoinProgressBar {
  private scene: Phaser.Scene;
  private root: Phaser.GameObjects.Container;
  private fill: Phaser.GameObjects.Rectangle;
  private bankedText: Phaser.GameObjects.Text;
  private segments: CoinProgressSegment[];
  private deposit: number;
  private colorIndex = 0;
  private coinsBanked = 0;
  private onComplete?: (coinsBanked: number) => void;
  private activeTween?: Phaser.Tweens.Tween;
  private startTimer?: Phaser.Time.TimerEvent;

  constructor(options: SurvivorCoinProgressBarOptions) {
    this.scene = options.scene;
    this.segments = options.segments;
    this.deposit = options.deposit;
    this.onComplete = options.onComplete;

    const depth = options.depth ?? 401;
    const barLeft = -BAR_W / 2;
    const innerW = BAR_W - BAR_PAD * 2;

    this.root = this.scene.add.container(options.x, options.y).setDepth(depth).setScrollFactor(0);

    this.root.add(
      this.scene.add
        .text(0, -16, 'NEXT SKILL COIN', {
          fontFamily: FONT,
          fontSize: '10px',
          color: '#666677',
        })
        .setOrigin(0.5, 0),
    );

    const banked = Math.floor(options.fractionalBefore);
    this.root.add(
      this.scene.add
        .text(barLeft, -2, banked > 0 ? `◆ ${banked}` : '', {
          fontFamily: FONT,
          fontSize: '9px',
          color: '#ffd166',
        })
        .setOrigin(0, 0.5),
    );

    this.root.add(
      this.scene.add
        .rectangle(0, 0, BAR_W, BAR_H, 0x1a1a28, 1)
        .setStrokeStyle(1, 0x444455, 0.9),
    );

    const startPartial = this.segments[0]?.from ?? 0;
    this.fill = this.scene.add
      .rectangle(barLeft + BAR_PAD, 0, this.partialToWidth(startPartial, innerW), BAR_H - 2, FILL_COLORS[0], 1)
      .setOrigin(0, 0.5);
    this.root.add(this.fill);

    const endBanked = Math.floor(options.fractionalBefore + options.deposit);
    this.root.add(
      this.scene.add
        .text(barLeft + BAR_W + 6, 0, endBanked > banked ? `◆ ${endBanked}` : '◆', {
          fontFamily: FONT,
          fontSize: '9px',
          color: '#888899',
        })
        .setOrigin(0, 0.5),
    );

    this.bankedText = this.scene.add
      .text(0, 18, this.depositLabel(options.deposit), {
        fontFamily: FONT,
        fontSize: '10px',
        color: '#ffd166',
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0);
    this.root.add(this.bankedText);

    const hasMotion =
      options.deposit > COIN_EPS &&
      this.segments.some((s) => Math.abs(s.to - s.from) > COIN_EPS);

    if (hasMotion) {
      this.startTimer = this.scene.time.delayedCall(400, () => this.playSegment(0));
    } else {
      this.startTimer = this.scene.time.delayedCall(100, () => this.onComplete?.(0));
    }
  }

  destroy(): void {
    this.startTimer?.remove(false);
    this.activeTween?.stop();
    this.root.destroy(true);
  }

  private depositLabel(deposit: number): string {
    if (deposit > COIN_EPS) return `+${deposit.toFixed(1)} this run`;
    return 'Level up in runs to earn coins';
  }

  private partialToWidth(partial: number, innerW: number): number {
    const clamped = Phaser.Math.Clamp(partial, 0, 1);
    if (clamped <= COIN_EPS) return 0;
    return Math.max(2, innerW * clamped);
  }

  private setFillWidth(partial: number, color: number): void {
    const innerW = BAR_W - BAR_PAD * 2;
    this.fill.setFillStyle(color, 1);
    this.fill.width = this.partialToWidth(partial, innerW);
    this.fill.setVisible(partial > COIN_EPS);
  }

  private playSegment(index: number): void {
    const segment = this.segments[index];
    if (!segment) {
      this.finish();
      return;
    }

    const color = FILL_COLORS[this.colorIndex % FILL_COLORS.length];
    this.setFillWidth(segment.from, color);

    if (Math.abs(segment.to - segment.from) < COIN_EPS) {
      if (index + 1 < this.segments.length) {
        this.playSegment(index + 1);
      } else {
        this.finish();
      }
      return;
    }

    const fillState = { t: segment.from };
    this.activeTween = this.scene.tweens.add({
      targets: fillState,
      t: segment.to,
      duration: Math.max(160, SEGMENT_MS * (segment.to - segment.from)),
      ease: 'Cubic.easeOut',
      onUpdate: () => this.setFillWidth(fillState.t, color),
      onComplete: () => {
        if (segment.completesCoin) {
          this.coinsBanked++;
          this.bankedText.setText(
            `◆ COIN BANKED${this.coinsBanked > 1 ? `  (${this.coinsBanked} total)` : ''}`,
          );
          this.scene.tweens.add({
            targets: this.bankedText,
            scaleX: 1.12,
            scaleY: 1.12,
            duration: 120,
            yoyo: true,
            ease: 'Sine.easeOut',
          });
          this.colorIndex++;
          this.scene.time.delayedCall(PAUSE_ON_COIN_MS, () => {
            this.setFillWidth(0, FILL_COLORS[this.colorIndex % FILL_COLORS.length]);
            this.playSegment(index + 1);
          });
          return;
        }

        if (index + 1 < this.segments.length) {
          this.playSegment(index + 1);
        } else {
          this.finish();
        }
      },
    });
  }

  private finish(): void {
    if (this.coinsBanked > 0) {
      this.bankedText.setText(
        `+${this.coinsBanked} skill coin${this.coinsBanked === 1 ? '' : 's'} banked`,
      );
    } else if (this.deposit > COIN_EPS) {
      this.bankedText.setText(`+${this.deposit.toFixed(1)} toward next coin`);
    }
    this.onComplete?.(this.coinsBanked);
  }
}
