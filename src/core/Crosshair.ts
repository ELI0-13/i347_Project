import { COLORS } from '../config/GameConfig';
import type { BeatSystem } from './BeatSystem';
import {
  getCosmeticLoadout,
  getCrosshairCosmeticColors,
  type CosmeticCrosshairId,
} from '../systems/CosmeticStore';

/** Screen-space crosshair; hides the OS cursor while active and pulses on the beat grid. */
export class Crosshair {
  private scene: Phaser.Scene;
  private beatSystem?: BeatSystem;
  private gfx: Phaser.GameObjects.Graphics;
  private destroyed = false;
  private combatActive = true;
  private beatFlash = 0;
  private lastPulseSubbeat = -1;
  private stickyAimX?: number;
  private stickyAimY?: number;
  private style: CosmeticCrosshairId = getCosmeticLoadout().crosshair;

  constructor(scene: Phaser.Scene, beatSystem?: BeatSystem) {
    this.scene = scene;
    this.beatSystem = beatSystem;
    this.gfx = scene.add.graphics().setScrollFactor(0).setDepth(1000);
    scene.input.setDefaultCursor('none');
  }

  attachBeatSystem(beatSystem: BeatSystem): void {
    this.beatSystem = beatSystem;
  }

  /** Sharp accent on each beat tick — stronger on downbeats. */
  pulseOnBeat(isDownbeat: boolean): void {
    this.beatFlash = isDownbeat ? 1 : 0.72;
  }

  update(
    nowMs?: number,
    aimWorld?: { x: number; y: number } | null,
    rhythmSubdivisions = 1,
    jammed = false,
  ): void {
    if (this.destroyed) return;

    let x: number;
    let y: number;
    if (aimWorld) {
      this.gfx.setScrollFactor(1);
      const delta = this.scene.game.loop.delta || 16;
      const blend = 1 - Math.exp(-0.028 * delta);
      if (this.stickyAimX === undefined || this.stickyAimY === undefined) {
        this.stickyAimX = aimWorld.x;
        this.stickyAimY = aimWorld.y;
      } else {
        this.stickyAimX += (aimWorld.x - this.stickyAimX) * blend;
        this.stickyAimY += (aimWorld.y - this.stickyAimY) * blend;
      }
      x = this.stickyAimX;
      y = this.stickyAimY;
    } else {
      this.gfx.setScrollFactor(0);
      this.stickyAimX = undefined;
      this.stickyAimY = undefined;
      ({ x, y } = this.scene.input.activePointer);
    }

    const g = this.gfx;
    g.clear();

    if (!this.combatActive) return;

    this.beatFlash = Math.max(0, this.beatFlash - 0.11);

    let pulse = 0;
    if (this.beatSystem?.isRunning && !this.beatSystem.isPaused) {
      const elapsed = this.beatSystem.getElapsedMs(nowMs ?? this.scene.time.now);
      const subs = Math.max(1, rhythmSubdivisions);
      const interval = 60000 / this.beatSystem.effectiveBpm / subs;
      const subIndex = Math.floor(elapsed / interval);
      if (subIndex !== this.lastPulseSubbeat) {
        this.lastPulseSubbeat = subIndex;
        const isDownbeat = subIndex % subs === 0;
        this.beatFlash = Math.max(this.beatFlash, isDownbeat ? 1 : 0.72);
      }
      const phase = (elapsed % interval) / interval;
      const proximity = 1 - phase;
      pulse = proximity * proximity;
    }

    const beatPulse = Math.max(pulse, this.beatFlash);
    const lockedOn = aimWorld !== undefined && aimWorld !== null;
    const scale = 1 + 0.34 * beatPulse + (lockedOn ? 0.08 : 0);

    if (jammed) {
      this.drawJammed(g, x, y, scale, nowMs ?? this.scene.time.now, beatPulse);
      return;
    }

    this.style = getCosmeticLoadout().crosshair;
    const palette = getCrosshairCosmeticColors();
    const accent = this.beatFlash > 0.35
      ? palette.pulse
      : lockedOn
        ? 0xffea00
        : palette.primary;
    const lineAlpha = 0.72 + 0.28 * beatPulse;

    if (this.style === 'ring') {
      this.drawRingStyle(g, x, y, scale, accent, lineAlpha, beatPulse);
      return;
    }
    if (this.style === 'plus') {
      this.drawPlusStyle(g, x, y, scale, accent, lineAlpha, beatPulse);
      return;
    }

    const radius = 7 * scale;
    const gap = 5 * scale;
    const arm = 14 * scale;
    const ringRadius = radius + 4 + beatPulse * 7;
    const ringAlpha = 0.12 + 0.5 * beatPulse;

    g.lineStyle(2, accent, ringAlpha);
    g.strokeCircle(x, y, ringRadius);

    g.lineStyle(2, accent, lineAlpha);
    g.strokeCircle(x, y, radius);
    g.lineBetween(x - arm, y, x - gap, y);
    g.lineBetween(x + gap, y, x + arm, y);
    g.lineBetween(x, y - arm, x, y - gap);
    g.lineBetween(x, y + gap, x, y + arm);

    g.fillStyle(this.beatFlash > 0.4 ? palette.pulse : palette.primary, 0.85 + 0.15 * beatPulse);
    g.fillCircle(x, y, 2 + beatPulse * 1.2);
  }

  private drawPlusStyle(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    scale: number,
    accent: number,
    lineAlpha: number,
    beatPulse: number,
  ): void {
    const arm = 16 * scale;
    const gap = 3 * scale;
    g.lineStyle(3, accent, lineAlpha);
    g.lineBetween(x - arm, y, x - gap, y);
    g.lineBetween(x + gap, y, x + arm, y);
    g.lineBetween(x, y - arm, x, y - gap);
    g.lineBetween(x, y + gap, x, y + arm);
    g.fillStyle(accent, 0.9);
    g.fillCircle(x, y, 2.5 + beatPulse);
  }

  private drawRingStyle(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    scale: number,
    accent: number,
    lineAlpha: number,
    beatPulse: number,
  ): void {
    g.lineStyle(2, accent, lineAlpha * 0.55);
    g.strokeCircle(x, y, 14 * scale + beatPulse * 4);
    g.lineStyle(2, accent, lineAlpha);
    g.strokeCircle(x, y, 7 * scale);
    g.fillStyle(accent, 0.85);
    g.fillCircle(x, y, 2);
  }

  /** Broken reticle + warning pulse while the gun is jammed and needs a rhythm reload. */
  private drawJammed(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    scale: number,
    nowMs: number,
    beatPulse: number,
  ): void {
    const warnPulse = 0.55 + 0.45 * Math.sin(nowMs * 0.009);
    const color = COLORS.miss;
    const radius = 7 * scale;
    const gap = 5 * scale;
    const arm = 14 * scale;
    const outerR = radius + 6 * scale + warnPulse * 3;
    const lineAlpha = 0.62 + 0.38 * warnPulse;
    const ringAlpha = 0.22 + 0.45 * warnPulse + beatPulse * 0.2;

    g.lineStyle(2, color, ringAlpha);
    g.beginPath();
    g.arc(x, y, outerR, -0.6, 1.95);
    g.strokePath();
    g.beginPath();
    g.arc(x, y, outerR, 2.65, 4.55);
    g.strokePath();

    g.lineStyle(2, color, lineAlpha);
    g.beginPath();
    g.arc(x, y, radius, 0.85, 2.45);
    g.strokePath();

    const jog = 1.5 * scale;
    g.lineBetween(x - arm, y + jog, x - gap, y + jog);
    g.lineBetween(x + gap + jog, y - jog, x + arm * 0.55, y - jog);
    g.lineBetween(x - jog, y - arm, x - jog, y - gap - jog);
    g.lineBetween(x + jog, y + gap, x + jog, y + arm * 0.6);

    const slash = 5 * scale;
    g.lineStyle(2, color, 0.55 + 0.35 * warnPulse);
    g.lineBetween(x - slash, y - slash, x + slash, y + slash);
    g.lineBetween(x + slash, y - slash, x - slash, y + slash);

    g.fillStyle(color, 0.35 + 0.45 * warnPulse);
    g.fillCircle(x, y, 2.2 * scale);
  }

  /** Hide the reticle during menus (upgrade, pause). Does not change the OS cursor. */
  setCombatActive(active: boolean): void {
    if (this.destroyed) return;
    this.combatActive = active;
    if (!active) {
      this.beatFlash = 0;
      this.lastPulseSubbeat = -1;
      this.stickyAimX = undefined;
      this.stickyAimY = undefined;
      this.gfx.clear();
    } else {
      this.scene.input.setDefaultCursor('none');
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.gfx.destroy();
  }

  /** Restore OS cursor when leaving gameplay */
  static restoreCursor(scene: Phaser.Scene): void {
    try {
      scene.input.setDefaultCursor('default');
    } catch {
      // Scene may already be torn down
    }
  }

  /** Static broken reticle for death / flatline screens (not tied to the pointer). */
  static drawBroken(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    scale = 1,
  ): void {
    const color = COLORS.miss;
    const radius = 7 * scale;
    const gap = 5 * scale;
    const arm = 14 * scale;
    const outerR = radius + 8 * scale;

    g.lineStyle(2, color, 0.32);
    g.beginPath();
    g.arc(x, y, outerR, -0.55, 2.05);
    g.strokePath();
    g.beginPath();
    g.arc(x, y, outerR, 2.75, 4.65);
    g.strokePath();

    g.lineStyle(2, color, 0.5);
    g.beginPath();
    g.arc(x, y, radius, 0.95, 2.35);
    g.strokePath();

    g.lineStyle(2, color, 0.82);
    g.lineBetween(x - arm, y + 1 * scale, x - gap, y + 1 * scale);
    g.lineBetween(x + gap + 2 * scale, y - 3 * scale, x + arm * 0.52, y - 3 * scale);
    g.lineBetween(x + arm * 0.6, y - 1 * scale, x + arm * 0.82, y + 4 * scale);

    g.lineBetween(x - 1 * scale, y - arm, x - 1 * scale, y - gap - 2 * scale);
    g.lineBetween(x + 2 * scale, y - gap + 1 * scale, x + 2 * scale, y - arm * 0.38);

    g.lineBetween(x, y + gap, x - 3 * scale, y + arm);
    g.lineBetween(x + 1 * scale, y + gap + 2 * scale, x + 4 * scale, y + arm * 0.72);

    g.lineStyle(1, color, 0.38);
    g.lineBetween(x - 5 * scale, y - 7 * scale, x + 6 * scale, y + 6 * scale);

    g.fillStyle(color, 0.45);
    g.fillCircle(x + 3 * scale, y - 2 * scale, 2 * scale);
  }
}
