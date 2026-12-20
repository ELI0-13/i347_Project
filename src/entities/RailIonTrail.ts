import { RAIL_ION_HIT_COOLDOWN_MS, RAIL_ION_TICK_MS, RAIL_ION_WIDTH } from '../config/GameConfig';
import type { Enemy } from './Enemy';

/**
 * Lingering ion corridor left by a charged rail shot.
 * Damages enemies that cross the line for a short duration.
 */
export class RailIonTrail {
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly x1: number;
  private readonly y1: number;
  private readonly x2: number;
  private readonly y2: number;
  private readonly width: number;
  private readonly damage: number;
  private readonly expiresAt: number;
  private readonly onBeat: boolean;
  private nextTickAt: number;
  private alive = true;
  private readonly lastHitAt = new WeakMap<object, number>();

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    angle: number,
    length: number,
    damage: number,
    durationMs: number,
    width = RAIL_ION_WIDTH,
    onBeat = false,
  ) {
    this.x1 = x;
    this.y1 = y;
    this.x2 = x + Math.cos(angle) * length;
    this.y2 = y + Math.sin(angle) * length;
    this.width = width;
    this.damage = Math.max(1, Math.round(damage));
    this.expiresAt = scene.time.now + durationMs;
    this.nextTickAt = scene.time.now;
    this.onBeat = onBeat;
    this.gfx = scene.add.graphics().setDepth(3);
    this.redraw(1);
  }

  get active(): boolean {
    return this.alive;
  }

  get wasOnBeat(): boolean {
    return this.onBeat;
  }

  /** Returns false when the trail has expired and been destroyed. */
  update(now: number, enemies: readonly Enemy[], onHit: (enemy: Enemy, damage: number, onBeat: boolean) => void): boolean {
    if (!this.alive) return false;
    if (now >= this.expiresAt) {
      this.destroy();
      return false;
    }

    const alphaLife = Phaser.Math.Clamp((this.expiresAt - now) / 900, 0, 1);
    this.redraw(0.25 + alphaLife * 0.55);

    if (now >= this.nextTickAt) {
      this.nextTickAt = now + RAIL_ION_TICK_MS;
      for (const enemy of enemies) {
        if (!enemy.active) continue;
        if (this.distToSegment(enemy.x, enemy.y) > this.width + 10) continue;
        const prev = this.lastHitAt.get(enemy) ?? -99999;
        if (now - prev < RAIL_ION_HIT_COOLDOWN_MS) continue;
        this.lastHitAt.set(enemy, now);
        onHit(enemy, this.damage, this.onBeat);
      }
    }

    return true;
  }

  private redraw(alpha: number): void {
    this.gfx.clear();
    this.gfx.lineStyle(this.width * 1.6, 0x3388cc, alpha * 0.35);
    this.gfx.beginPath();
    this.gfx.moveTo(this.x1, this.y1);
    this.gfx.lineTo(this.x2, this.y2);
    this.gfx.strokePath();
    this.gfx.lineStyle(Math.max(2, this.width * 0.35), 0xa8e7ff, alpha * 0.85);
    this.gfx.beginPath();
    this.gfx.moveTo(this.x1, this.y1);
    this.gfx.lineTo(this.x2, this.y2);
    this.gfx.strokePath();
  }

  private distToSegment(px: number, py: number): number {
    const dx = this.x2 - this.x1;
    const dy = this.y2 - this.y1;
    const lenSq = dx * dx + dy * dy || 1;
    let t = ((px - this.x1) * dx + (py - this.y1) * dy) / lenSq;
    t = Phaser.Math.Clamp(t, 0, 1);
    const cx = this.x1 + t * dx;
    const cy = this.y1 + t * dy;
    return Math.hypot(px - cx, py - cy);
  }

  destroy(): void {
    if (!this.alive) return;
    this.alive = false;
    this.gfx.destroy();
  }
}
