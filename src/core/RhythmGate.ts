import { COLORS, PERFECT_WINDOW_MS, RAILGUN_MAX_CHARGE_BARS } from '../config/GameConfig';
import {
  applyHudScale,
  type GameplayHudLayout,
  hudCenterOffsetX,
  hudTop,
  registerHudInsetTarget,
} from './GameplayHudInset';
import type { RhythmResult } from '../types';

const BAR_WIDTH = 420;
const BAR_HEIGHT = 14;
const MARKER_SIZE = 18;
/** Distance from top of screen to bar center */
const BAR_TOP_OFFSET = 44;

function formatBpmLabel(
  bpm: number,
  subdivisions: number,
  nightcore = false,
  dualOffBeat = false,
  railgunMode = false,
): string {
  if (railgunMode) {
    const core = nightcore ? `${bpm} BPM · NIGHTCORE` : `${bpm} BPM`;
    return `${core} · RAILGUN`;
  }
  if (dualOffBeat) {
    const core = nightcore ? `${bpm} BPM · NIGHTCORE` : `${bpm} BPM`;
    return `${core} · SMG`;
  }
  const core = nightcore ? `${bpm} BPM · NIGHTCORE` : `${bpm} BPM`;
  if (subdivisions <= 1) return core;
  if (subdivisions === 2) return `${core} · ½-beat shots`;
  if (subdivisions === 4) return `${core} · ¼-beat shots`;
  return `${core} · ÷${subdivisions} grid`;
}

/**
 * Rhythm cue HUD at the top of the screen — moving marker shows time until next beat,
 * with a highlighted zone on the right where on-beat clicks register.
 */
export class RhythmGate {
  private scene: Phaser.Scene;
  private container?: Phaser.GameObjects.Container;
  private beatMarker?: Phaser.GameObjects.Rectangle;
  private sweetZone?: Phaser.GameObjects.Rectangle;
  private perfectZone?: Phaser.GameObjects.Rectangle;
  private beatTicks: Phaser.GameObjects.Rectangle[] = [];
  private feedbackText?: Phaser.GameObjects.Text;
  private bpmLabel?: Phaser.GameObjects.Text;
  private hintText?: Phaser.GameObjects.Text;
  private baseHintText = '◆ PERFECT (inner)  ·  GOOD (outer) →';
  private beatWindowMs = 80;
  private perfectWindowMs = PERFECT_WINDOW_MS;
  private beatIntervalMs = 500;
  private quarterIntervalMs = 500;
  private dualShootWindows = false;
  private railgunMode = false;
  private railgunCharge = 0;
  private railgunMaxBars = RAILGUN_MAX_CHARGE_BARS;
  private railgunChargeLabel?: Phaser.GameObjects.Text;
  private lastRailgunTier = 0;
  private offBeatSweetZone?: Phaser.GameObjects.Rectangle;
  private offBeatPerfectZone?: Phaser.GameObjects.Rectangle;
  private barY = BAR_TOP_OFFSET;
  private trackBg?: Phaser.GameObjects.Rectangle;
  private track?: Phaser.GameObjects.Rectangle;
  private trackReadyPulse?: Phaser.Tweens.Tween;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  configure(
    bpm: number,
    beatWindowMs: number,
    subdivisions = 1,
    perfectWindowMs = PERFECT_WINDOW_MS,
    nightcore = false,
    shootSubdivisions = 1,
    hasRailgun = false,
  ): void {
    this.quarterIntervalMs = 60000 / bpm;
    this.beatIntervalMs = this.quarterIntervalMs / subdivisions;
    this.beatWindowMs = beatWindowMs;
    this.perfectWindowMs = perfectWindowMs;
    this.railgunMode = hasRailgun;
    this.dualShootWindows = !hasRailgun && Math.max(1, shootSubdivisions) >= 2 && subdivisions === 1;

    this.bpmLabel?.setText(
      formatBpmLabel(
        Math.round(bpm),
        subdivisions,
        nightcore,
        this.dualShootWindows,
        this.railgunMode,
      ),
    );
    if (nightcore) {
      this.bpmLabel?.setColor('#ffee00');
    } else if (this.railgunMode) {
      this.bpmLabel?.setColor('#88ccff');
    } else if (this.dualShootWindows) {
      this.bpmLabel?.setColor('#ff88aa');
    } else {
      this.bpmLabel?.setColor('#00f5d4');
    }

    this.hintText?.setText(
      this.railgunMode
        ? `HOLD up to ${this.railgunMaxBars} bars · RELEASE on beat`
        : this.dualShootWindows
          ? '◆ DOWNBEAT (right) · ◆ SMG (center) — two shots per beat'
          : '◆ PERFECT (inner)  ·  GOOD (outer) →',
    );
    this.baseHintText = this.hintText?.text ?? this.baseHintText;
    if (this.railgunMode) {
      this.hintText?.setColor('#88aacc');
      this.hintText?.setFontSize('9px');
    } else {
      this.hintText?.setColor('#666677');
      this.hintText?.setFontSize('9px');
    }

    this.offBeatSweetZone?.setVisible(this.dualShootWindows);
    this.offBeatPerfectZone?.setVisible(this.dualShootWindows);
    if (!this.railgunMode) {
      this.setRailgunCharge(0);
    } else {
      this.setRailgunCharge(this.railgunCharge);
    }
    this.updateBeatTicks();
    this.updateZones();
  }

  setRailgunMaxBars(maxBars: number): void {
    this.railgunMaxBars = Math.max(1, Math.floor(maxBars));
    if (this.railgunMode) {
      this.hintText?.setText(`HOLD up to ${this.railgunMaxBars} bars · RELEASE on beat`);
      this.baseHintText = this.hintText?.text ?? this.baseHintText;
    }
  }

  /** 0–maxBars hold charge — tints the tempo track and shows ×N power tier. */
  setRailgunCharge(charge: number): void {
    this.railgunCharge = Phaser.Math.Clamp(charge, 0, this.railgunMaxBars);
    if (!this.railgunMode || !this.track) {
      this.stopTrackReadyPulse();
      this.resetTrackChrome();
      this.railgunChargeLabel?.setVisible(false);
      this.lastRailgunTier = 0;
      return;
    }

    const t = this.railgunCharge / this.railgunMaxBars;
    const tier = Math.floor(this.railgunCharge);
    const ready = this.railgunCharge >= 1;
    const maxed = this.railgunCharge >= this.railgunMaxBars;

    // Dark → cyan → bright white-hot as bars stack.
    const r = Math.round(0x0d + (maxed ? 0xaa : 0x55 - 0x0d) * t + (maxed ? 40 : 0));
    const g = Math.round(0x0d + (maxed ? 0xee : 0xaa - 0x0d) * t);
    const b = Math.round(0x18 + (0xff - 0x18) * Math.min(1, t * 1.15));
    const color = (Math.min(255, r) << 16) | (Math.min(255, g) << 8) | Math.min(255, b);
    this.track.setFillStyle(color, ready ? (maxed ? 1 : 0.75 + t * 0.25) : 0.45 + t * 0.4);

    if (this.trackBg) {
      const stroke = maxed ? 0xffffff : ready ? 0x88ccff : t > 0.02 ? 0x5588aa : COLORS.wallHighlight;
      this.trackBg.setStrokeStyle(ready ? (maxed ? 3 : 2.5) : 2, stroke, ready ? 1 : t > 0.02 ? 0.95 : 0.8);
    }

    if (this.railgunChargeLabel) {
      if (ready) {
        const pips = '▮'.repeat(tier) + '▯'.repeat(Math.max(0, this.railgunMaxBars - tier));
        this.railgunChargeLabel.setText(`${pips}  ×${tier}`);
        this.railgunChargeLabel.setColor(maxed ? '#ffffff' : tier >= 2 ? '#cceeff' : '#88ccff');
        this.railgunChargeLabel.setVisible(true);
      } else {
        this.railgunChargeLabel.setVisible(false);
        this.lastRailgunTier = 0;
      }
    }

    if (tier > this.lastRailgunTier && tier >= 1) {
      this.pulseRailgunTier(tier);
      this.lastRailgunTier = tier;
    } else if (tier < this.lastRailgunTier) {
      this.lastRailgunTier = tier;
    }

    if (ready) this.startTrackReadyPulse(maxed ? 180 : 280);
    else this.stopTrackReadyPulse();
  }

  private pulseRailgunTier(tier: number): void {
    if (!this.railgunChargeLabel) return;
    this.railgunChargeLabel.setScale(1.35);
    this.scene.tweens.add({
      targets: this.railgunChargeLabel,
      scale: 1,
      duration: 180,
      ease: 'Back.easeOut',
    });
    // Brief pop so crossing a bar is obvious without extra HUD chrome.
    const pop = this.scene.add
      .text(this.railgunChargeLabel.x, this.railgunChargeLabel.y - 10, `×${tier}`, {
        fontFamily: 'Courier New',
        fontSize: tier >= 3 ? '18px' : '15px',
        color: tier >= 3 ? '#ffffff' : '#a8e7ff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(110)
      .setAlpha(0.95);
    this.scene.tweens.add({
      targets: pop,
      y: pop.y - 16,
      alpha: 0,
      duration: 420,
      ease: 'Quad.easeOut',
      onComplete: () => pop.destroy(),
    });
  }

  private resetTrackChrome(): void {
    this.track?.setFillStyle(0x0d0d18, 1);
    this.trackBg?.setStrokeStyle(2, COLORS.wallHighlight, 0.8);
  }

  private startTrackReadyPulse(duration = 280): void {
    if (this.trackReadyPulse || !this.track) return;
    this.trackReadyPulse = this.scene.tweens.add({
      targets: this.track,
      alpha: { from: 1, to: 0.65 },
      duration,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  private stopTrackReadyPulse(): void {
    this.trackReadyPulse?.stop();
    this.trackReadyPulse = undefined;
    this.track?.setAlpha(1);
  }

  createUI(bpm: number, beatWindowMs: number, perfectWindowMs = PERFECT_WINDOW_MS): void {
    this.quarterIntervalMs = 60000 / bpm;
    this.beatIntervalMs = this.quarterIntervalMs;
    this.beatWindowMs = beatWindowMs;
    this.perfectWindowMs = perfectWindowMs;

    const { width } = this.scene.scale;
    this.barY = BAR_TOP_OFFSET;
    const barX = width / 2 - BAR_WIDTH / 2;

    this.container = this.scene.add.container(0, 0).setDepth(100).setScrollFactor(0);

    this.trackBg = this.scene.add.rectangle(
      width / 2,
      this.barY,
      BAR_WIDTH + 8,
      BAR_HEIGHT + 8,
      COLORS.wall,
      0.9,
    );
    this.trackBg.setStrokeStyle(2, COLORS.wallHighlight, 0.8);

    this.track = this.scene.add.rectangle(
      width / 2,
      this.barY,
      BAR_WIDTH,
      BAR_HEIGHT,
      0x0d0d18,
      1,
    );

    this.sweetZone = this.scene.add.rectangle(
      barX + BAR_WIDTH,
      this.barY,
      0,
      BAR_HEIGHT,
      COLORS.neonCyan,
      0.3,
    );
    this.sweetZone.setOrigin(1, 0.5);

    this.perfectZone = this.scene.add.rectangle(
      barX + BAR_WIDTH,
      this.barY,
      0,
      BAR_HEIGHT + 4,
      COLORS.perfect,
      0.5,
    );
    this.perfectZone.setOrigin(1, 0.5);
    this.perfectZone.setStrokeStyle(2, COLORS.neonYellow, 0.75);

    const centerX = barX + BAR_WIDTH / 2;
    this.offBeatSweetZone = this.scene.add.rectangle(
      centerX,
      this.barY,
      0,
      BAR_HEIGHT,
      COLORS.neonPink,
      0.3,
    );
    this.offBeatSweetZone.setOrigin(1, 0.5);

    this.offBeatPerfectZone = this.scene.add.rectangle(
      centerX,
      this.barY,
      0,
      BAR_HEIGHT + 4,
      COLORS.perfect,
      0.5,
    );
    this.offBeatPerfectZone.setOrigin(1, 0.5);
    this.offBeatPerfectZone.setStrokeStyle(2, COLORS.neonPink, 0.75);
    this.offBeatSweetZone.setVisible(false);
    this.offBeatPerfectZone.setVisible(false);

    for (let i = 0; i <= 4; i++) {
      const tick = this.scene.add.rectangle(
        barX + (BAR_WIDTH / 4) * i,
        this.barY,
        i % 4 === 0 ? 3 : 1,
        i % 4 === 0 ? BAR_HEIGHT + 4 : BAR_HEIGHT - 2,
        i % 4 === 0 ? COLORS.neonPink : COLORS.uiDim,
        i % 4 === 0 ? 0.9 : 0.4,
      );
      this.beatTicks.push(tick);
    }

    this.beatMarker = this.scene.add.rectangle(
      barX,
      this.barY,
      4,
      BAR_HEIGHT + 6,
      COLORS.neonYellow,
      1,
    );
    this.beatMarker.setOrigin(0.5, 0.5);

    const markerGlow = this.scene.add.rectangle(
      barX,
      this.barY,
      MARKER_SIZE,
      MARKER_SIZE,
      COLORS.neonYellow,
      0.15,
    );
    markerGlow.setOrigin(0.5, 0.5);

    this.bpmLabel = this.scene.add.text(width / 2, this.barY - 20, `${bpm} BPM`, {
      fontFamily: 'Courier New',
      fontSize: '11px',
      color: '#00f5d4',
    }).setOrigin(0.5);

    this.hintText = this.scene.add.text(width / 2, this.barY + 18, '◆ PERFECT (inner)  ·  GOOD (outer) →', {
      fontFamily: 'Courier New',
      fontSize: '9px',
      color: '#666677',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(100);

    this.railgunChargeLabel = this.scene.add.text(width / 2, this.barY + 30, '', {
      fontFamily: 'Courier New',
      fontSize: '11px',
      color: '#88ccff',
      fontStyle: 'bold',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(100).setVisible(false);

    this.feedbackText = this.scene.add.text(width / 2, this.barY + 44, '', {
      fontFamily: 'Courier New',
      fontSize: '16px',
      color: '#ffffff',
      fontStyle: 'bold',
    }).setOrigin(0.5).setAlpha(0);

    this.container.add([
      this.trackBg,
      this.track!,
      this.sweetZone,
      this.perfectZone,
      this.offBeatSweetZone,
      this.offBeatPerfectZone,
      ...this.beatTicks,
      markerGlow,
      this.beatMarker,
      this.bpmLabel,
      this.feedbackText,
    ]);

    this.updateZones();
    registerHudInsetTarget(this.scene, {
      applyLayout: (layout) => this.applyHudLayout(layout),
    });
  }

  private applyHudLayout(layout: GameplayHudLayout): void {
    const scale = layout.scale;
    const safeTop = hudTop(this.barY, layout.padTop, this.scene);
    const offsetX = hudCenterOffsetX(this.scene, scale);
    const offsetY = safeTop - this.barY * scale;

    this.container?.setScale(scale);
    this.container?.setPosition(offsetX, offsetY);

    if (this.hintText) {
      this.hintText.setPosition(
        this.scene.scale.width / 2,
        hudTop(this.barY + 18, layout.padTop, this.scene),
      );
      applyHudScale(this.hintText, layout);
    }
    if (this.railgunChargeLabel) {
      this.railgunChargeLabel.setPosition(
        this.scene.scale.width / 2,
        hudTop(this.barY + 30, layout.padTop, this.scene),
      );
      applyHudScale(this.railgunChargeLabel, layout);
    }
  }

  private updateBeatTicks(): void {
    for (let i = 0; i < this.beatTicks.length; i++) {
      const tick = this.beatTicks[i];
      const isDownbeat = i === 0 || i === 4;
      const isOffBeat = this.dualShootWindows && i === 2;
      const major = isDownbeat || isOffBeat;
      tick.setDisplaySize(
        major ? 3 : 1,
        major ? BAR_HEIGHT + 4 : BAR_HEIGHT - 2,
      );
      if (isOffBeat) {
        tick.setFillStyle(COLORS.neonPink, 0.95);
      } else if (isDownbeat) {
        tick.setFillStyle(COLORS.neonPink, 0.9);
      } else {
        tick.setFillStyle(COLORS.uiDim, 0.4);
      }
    }
  }

  private updateZones(): void {
    if (!this.sweetZone || !this.perfectZone) return;
    const { width } = this.scene.scale;
    const barX = width / 2 - BAR_WIDTH / 2;
    const centerX = barX + BAR_WIDTH / 2;

    if (this.dualShootWindows) {
      const halfBarInterval = this.quarterIntervalMs / 2;
      const goodWidth = (this.beatWindowMs / halfBarInterval) * (BAR_WIDTH / 2);
      const perfectWidth = (this.perfectWindowMs / halfBarInterval) * (BAR_WIDTH / 2);
      const slotWidth = Math.max(goodWidth, 12);
      const slotPerfect = Math.max(perfectWidth, 8);

      this.sweetZone.width = slotWidth;
      this.sweetZone.x = barX + BAR_WIDTH;
      this.perfectZone.width = slotPerfect;
      this.perfectZone.x = barX + BAR_WIDTH;

      if (this.offBeatSweetZone && this.offBeatPerfectZone) {
        this.offBeatSweetZone.width = slotWidth;
        this.offBeatSweetZone.x = centerX;
        this.offBeatPerfectZone.width = slotPerfect;
        this.offBeatPerfectZone.x = centerX;
      }
      return;
    }

    const interval = this.railgunMode ? this.quarterIntervalMs : this.beatIntervalMs;
    const goodWidth = (this.beatWindowMs / interval) * BAR_WIDTH;
    const perfectWidth = (this.perfectWindowMs / interval) * BAR_WIDTH;
    // Railgun reads as a thinner notch on the right edge.
    const minGood = this.railgunMode ? 8 : 12;
    const minPerfect = this.railgunMode ? 5 : 8;
    this.sweetZone.width = Math.max(goodWidth, minGood);
    this.sweetZone.x = barX + BAR_WIDTH;
    this.perfectZone.width = Math.max(perfectWidth, minPerfect);
    this.perfectZone.x = barX + BAR_WIDTH;
    if (this.railgunMode) {
      this.sweetZone.setFillStyle(0x88ccff, 0.28);
    }
  }

  updateBeatBar(phase: number, msToNextBeat: number): void {
    if (!this.beatMarker || !this.sweetZone || !this.perfectZone) return;

    const { width } = this.scene.scale;
    const barX = width / 2 - BAR_WIDTH / 2;
    const markerX = barX + phase * BAR_WIDTH;
    this.beatMarker.x = markerX;

    if (this.dualShootWindows) {
      const msToOffBeat = phase <= 0.5
        ? (0.5 - phase) * this.quarterIntervalMs
        : (1.5 - phase) * this.quarterIntervalMs;
      const msToDownbeat = msToNextBeat;

      const inGoodDown = msToDownbeat <= this.beatWindowMs;
      const inPerfectDown = msToDownbeat <= this.perfectWindowMs;
      const inGoodOff = msToOffBeat <= this.beatWindowMs;
      const inPerfectOff = msToOffBeat <= this.perfectWindowMs;
      const inGood = inGoodDown || inGoodOff;
      const inPerfect = inPerfectDown || inPerfectOff;

      this.sweetZone.setFillStyle(
        inGoodDown ? COLORS.good : COLORS.neonCyan,
        inGoodDown ? 0.45 : 0.18,
      );
      this.perfectZone.setFillStyle(
        COLORS.perfect,
        inPerfectDown ? 0.9 : 0.22,
      );
      this.perfectZone.setStrokeStyle(
        2,
        inPerfectDown ? COLORS.neonYellow : COLORS.perfect,
        inPerfectDown ? 1 : 0.4,
      );

      this.offBeatSweetZone?.setFillStyle(
        inGoodOff ? COLORS.good : COLORS.neonPink,
        inGoodOff ? 0.45 : 0.18,
      );
      this.offBeatPerfectZone?.setFillStyle(
        COLORS.perfect,
        inPerfectOff ? 0.9 : 0.22,
      );
      this.offBeatPerfectZone?.setStrokeStyle(
        2,
        inPerfectOff ? COLORS.neonPink : COLORS.perfect,
        inPerfectOff ? 1 : 0.4,
      );

      const markerColor = inPerfect
        ? COLORS.perfect
        : inGood
          ? COLORS.good
          : COLORS.neonYellow;
      this.beatMarker.setFillStyle(markerColor, 1);
      this.beatMarker.setScale(1, inPerfect ? 1.5 : inGood ? 1.25 : 1);
      return;
    }

    const inGood = msToNextBeat <= this.beatWindowMs;
    const inPerfect = msToNextBeat <= this.perfectWindowMs;

    this.sweetZone.setFillStyle(
      inGood ? COLORS.good : COLORS.neonCyan,
      inGood ? 0.4 : 0.22,
    );
    this.perfectZone.setFillStyle(
      inPerfect ? COLORS.perfect : COLORS.perfect,
      inPerfect ? 0.9 : 0.28,
    );
    this.perfectZone.setStrokeStyle(2, inPerfect ? COLORS.neonYellow : COLORS.perfect, inPerfect ? 1 : 0.45);

    const markerColor = inPerfect ? COLORS.perfect : inGood ? COLORS.good : COLORS.neonYellow;
    this.beatMarker.setFillStyle(markerColor, 1);
    this.beatMarker.setScale(1, inPerfect ? 1.5 : inGood ? 1.25 : 1);
  }

  showFeedback(result: RhythmResult, action: 'shot' | 'melee' | 'reload' = 'shot'): void {
    if (!this.feedbackText) return;

    const labels: Record<RhythmResult, string> = {
      perfect:
        action === 'melee' ? '◆ MELEE!' : action === 'reload' ? '◆ RELOADED' : '◆ PERFECT',
      good: action === 'melee' ? '▸ MELEE' : action === 'reload' ? '▸ RELOADED' : '▸ GOOD',
      miss: action === 'melee' ? '✕ WHIFF' : action === 'reload' ? '✕ RELOAD MISS' : '✕ OFF BEAT',
    };
    const colors: Record<RhythmResult, string> = {
      perfect: '#00ff88',
      good: '#ffaa00',
      miss: '#ff3355',
    };

    this.feedbackText
      .setText(labels[result])
      .setColor(colors[result])
      .setAlpha(1)
      .setScale(result === 'perfect' ? 1.3 : 1);

    this.scene.tweens.add({
      targets: this.feedbackText,
      alpha: 0,
      scale: 1,
      duration: 500,
      ease: 'Power2',
    });
  }

  showJammedFeedback(): void {
    if (!this.feedbackText) return;
    this.feedbackText
      .setText('⚠ EMPTY — RELOAD ON BEAT')
      .setColor('#ff5577')
      .setAlpha(1)
      .setScale(1.1);
    this.scene.tweens.add({
      targets: this.feedbackText,
      alpha: 0,
      scale: 1,
      duration: 420,
      ease: 'Power2',
    });
  }

  showTooFastFeedback(): void {
    if (!this.feedbackText) return;
    this.feedbackText
      .setText('✕ TOO FAST')
      .setColor('#ff3355')
      .setAlpha(1)
      .setScale(1.05);
    this.scene.tweens.add({
      targets: this.feedbackText,
      alpha: 0,
      scale: 1,
      duration: 420,
      ease: 'Power2',
    });
  }

  showMeleeStrainFeedback(): void {
    if (!this.feedbackText) return;
    this.feedbackText
      .setText('⚠ MELEE STRAIN — −1 HP')
      .setColor('#ff5577')
      .setAlpha(1)
      .setScale(1.12);
    this.scene.tweens.add({
      targets: this.feedbackText,
      alpha: 0,
      scale: 1,
      duration: 520,
      ease: 'Power2',
    });
  }

  setReloadJammed(jammed: boolean): void {
    if (!this.hintText) return;
    if (jammed) {
      this.hintText.setText('⚠ GUN EMPTY — hit RELOAD on GOOD / PERFECT timing');
      this.hintText.setColor('#ff5577');
    } else {
      this.hintText.setText(this.baseHintText);
      this.hintText.setColor('#666677');
    }
  }

  pulseOnBeat(isDownbeat: boolean): void {
    if (!this.beatMarker) return;
    this.beatMarker.setFillStyle(
      isDownbeat ? COLORS.neonPink : COLORS.neonCyan,
      1,
    );
    this.scene.time.delayedCall(60, () => {
      this.beatMarker?.setFillStyle(COLORS.neonYellow, 1);
    });
  }

  setHudVisible(visible: boolean): void {
    this.container?.setVisible(visible);
    this.hintText?.setVisible(visible);
    if (!visible) this.railgunChargeLabel?.setVisible(false);
  }
}
