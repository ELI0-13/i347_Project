import { RunScoreTracker, type RunScoreSnapshot } from './RunScoreTracker';
import { ScoreHud } from '../ui/ScoreHud';
import { ScorePopup } from '../ui/ScorePopup';
import type { ShotQuality } from '../config/ScoreConfig';
import type { EnemyType, RhythmResult } from '../types';

/** Wires score tracking, HUD, and floating popups for a gameplay scene. */
export class GameplayScoreSystem {
  readonly tracker = new RunScoreTracker();
  private scene: Phaser.Scene;
  private hud: ScoreHud;
  private popup: ScorePopup;
  private getComboMult: () => number;
  private lastHudCombo = 1;
  private survivalElapsedMs = 0;
  private isScoringActive: () => boolean = () => true;

  constructor(scene: Phaser.Scene, getComboMult: () => number) {
    this.scene = scene;
    this.getComboMult = getComboMult;
    this.hud = new ScoreHud(scene);
    this.popup = new ScorePopup(scene);
  }

  /** When false, survival drip and combat awards are ignored (pause menu, level-up, etc.). */
  setScoringActiveCheck(fn: () => boolean): void {
    this.isScoringActive = fn;
  }

  create(): void {
    this.hud.create();
    this.syncHud(false);
  }

  reset(): void {
    this.tracker.reset();
    this.survivalElapsedMs = 0;
    this.syncHud(false);
  }

  getSurvivalSec(): number {
    return Math.floor(this.survivalElapsedMs / 1000);
  }

  private scoringAllowed(): boolean {
    return this.isScoringActive();
  }

  onRhythmHit(result: RhythmResult, playerX: number, playerY: number): void {
    if (!this.scoringAllowed()) return;
    const points = this.tracker.registerRhythm(result);
    if (points > 0) {
      this.popup.showRhythm(playerX, playerY, points, result === 'perfect');
      this.syncHud();
    }
  }

  awardHit(x: number, y: number, quality: ShotQuality): void {
    if (!this.scoringAllowed()) return;
    const mult = this.getComboMult();
    const points = this.tracker.awardHit(quality, mult);
    this.popup.showCombat(x, y, points, mult, quality, false);
    this.syncHud();
  }

  awardKill(x: number, y: number, type: EnemyType, quality: ShotQuality): void {
    if (!this.scoringAllowed()) return;
    const mult = this.getComboMult();
    const points = this.tracker.awardKill(type, quality, mult);
    this.popup.showCombat(x, y, points, mult, quality, true);
    this.syncHud();
  }

  /** Survival drip — only advances while scoring is active. */
  updateSurvival(deltaMs: number): void {
    if (!this.scoringAllowed()) return;
    this.survivalElapsedMs += deltaMs;
    const sec = Math.floor(this.survivalElapsedMs / 1000);
    const added = this.tracker.tickSurvival(sec);
    if (added <= 0) return;
    const { width } = this.scene.scale;
    this.popup.showTimeBonus(width - 120, 72, added);
    this.syncHud();
  }

  syncHud(animate = true): void {
    const mult = this.getComboMult();
    this.hud.update(this.tracker.total, mult, animate);
    this.lastHudCombo = mult;
  }

  syncComboOnly(): void {
    const mult = this.getComboMult();
    if (Math.abs(mult - this.lastHudCombo) > 0.001) {
      this.hud.update(this.tracker.total, mult, false);
      this.lastHudCombo = mult;
    }
  }

  setHudVisible(visible: boolean): void {
    this.hud.setHudVisible(visible);
  }

  destroy(): void {
    this.hud.destroy();
  }

  getSnapshot(survivalSec: number): RunScoreSnapshot {
    return this.tracker.snapshot(survivalSec);
  }
}
