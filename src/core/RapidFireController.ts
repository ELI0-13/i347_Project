import { PauseAwareDeadline } from './PauseAwareDeadline';
import {
  RAPID_FIRE_COOLDOWN_MS,
  RAPID_FIRE_PLAYBACK_RATE,
} from '../config/GameConfig';
import { applyRhythmDifficulty } from './DifficultyConfig';
import type { AudioManager } from './AudioManager';
import type { BeatSystem } from './BeatSystem';
import { getSettings } from './GameSettings';
import type { RhythmGate } from './RhythmGate';
import type { PlayerUpgrades } from '../systems/PlayerUpgrades';

export interface RapidFireContext {
  beatSystem: BeatSystem;
  rhythmGate: RhythmGate;
  audio: AudioManager;
  upgrades: PlayerUpgrades;
  getBaseBeatWindowMs: () => number;
}

/** Timed rapid-fire burst with nightcore music speed-up and beat-synced duration. */
export class RapidFireController {
  private ctx?: RapidFireContext;
  private active = false;
  private readonly cooldown = new PauseAwareDeadline();
  private endQuarterBeat = 0;

  configure(ctx: RapidFireContext): void {
    this.ctx = ctx;
  }

  get isActive(): boolean {
    return this.active;
  }

  hasUpgrade(): boolean {
    return (this.ctx?.upgrades.getLevel('rapid_fire') ?? 0) > 0;
  }

  getCooldownRemaining(nowMs: number): number {
    if (!this.hasUpgrade() || this.active) return 0;
    return this.cooldown.remaining(nowMs);
  }

  getDurationRemainingBeats(nowMs: number): number {
    if (!this.active || !this.ctx) return 0;
    const remaining = this.endQuarterBeat - this.ctx.beatSystem.getQuarterBeatIndex(nowMs);
    return Math.max(0, remaining);
  }

  effectiveSubdivisions(): number {
    if (!this.active || !this.ctx) return 1;
    return this.ctx.upgrades.rapidFireSubdivisions;
  }

  /** Starts the burst when off cooldown (perfect on-beat shot). */
  tryActivate(nowMs: number): boolean {
    if (!this.ctx || !this.hasUpgrade() || this.active) return false;
    if (this.cooldown.isActive(nowMs)) return false;
    if (!this.ctx.beatSystem.isRunning || this.ctx.beatSystem.isPaused) return false;
    this.start(nowMs);
    return true;
  }

  update(nowMs: number): void {
    if (!this.active || !this.ctx) return;
    if (this.ctx.beatSystem.getQuarterBeatIndex(nowMs) >= this.endQuarterBeat) {
      this.end(nowMs);
    }
  }

  /** Force-stop (death, scene shutdown, track swap). */
  forceEnd(nowMs: number): void {
    if (!this.active) return;
    this.end(nowMs, false);
  }

  clearCooldown(): void {
    this.cooldown.clear();
  }

  pauseCooldowns(nowMs: number): void {
    this.cooldown.pause(nowMs);
  }

  resumeCooldowns(nowMs: number): void {
    this.cooldown.resume(nowMs);
  }

  reset(): void {
    if (this.active) {
      this.ctx?.audio.setPlaybackRate(1);
      this.ctx?.beatSystem.setTempoMult(1);
    }
    this.active = false;
    this.cooldown.clear();
    this.endQuarterBeat = 0;
  }

  syncRhythm(nowMs?: number): void {
    if (!this.ctx) return;
    const { beatSystem, rhythmGate, upgrades } = this.ctx;
    const baseBeatWindowMs = this.ctx.getBaseBeatWindowMs();
    const beatSubs = this.effectiveSubdivisions();
    beatSystem.setTempoMult(this.active ? RAPID_FIRE_PLAYBACK_RATE : 1, nowMs);
    applyRhythmDifficulty(
      beatSystem,
      rhythmGate,
      baseBeatWindowMs,
      upgrades.beatWindowBonus,
      upgrades.perfectWindowBonus,
      beatSubs,
      getSettings(),
      nowMs,
      upgrades.effectiveShootSubdivisions(beatSubs),
      upgrades.hasSmg,
      upgrades.hasRailgun,
    );
  }

  private start(nowMs: number): void {
    const ctx = this.ctx!;
    this.active = true;

    ctx.audio.setPlaybackRate(RAPID_FIRE_PLAYBACK_RATE);
    this.syncRhythm(nowMs);
    ctx.beatSystem.syncToPlayback(ctx.audio.getPlaybackMs(), nowMs);

    // End target must be set after tempo + playback resync — otherwise the grid
    // jumps backward and the burst appears to last hundreds of "beats".
    this.endQuarterBeat =
      ctx.beatSystem.getQuarterBeatIndex(nowMs) + ctx.upgrades.rapidFireDurationBeats;

    const phaserScene = (ctx.audio as unknown as { scene: Phaser.Scene }).scene;
    phaserScene.cameras.main.flash(120, 255, 238, 0, false);
    phaserScene.cameras.main.shake(80, 0.003);
  }

  private end(nowMs: number, startCooldown = true): void {
    const ctx = this.ctx!;
    this.active = false;
    ctx.audio.setPlaybackRate(1);
    this.syncRhythm(nowMs);
    ctx.beatSystem.syncToPlayback(ctx.audio.getPlaybackMs(), nowMs);
    if (startCooldown) {
      this.cooldown.set(nowMs, RAPID_FIRE_COOLDOWN_MS);
    }
    this.endQuarterBeat = 0;
  }
}
