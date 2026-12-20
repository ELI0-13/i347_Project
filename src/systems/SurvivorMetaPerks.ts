import Phaser from 'phaser';
import type { Enemy } from '../entities/Enemy';
import type { BeatEvent, EnemyType } from '../types';
import type { Player } from '../entities/Player';
import type { AudioManager } from '../core/AudioManager';
import type { BeatSystem } from '../core/BeatSystem';
import type { EffectsManager } from '../core/EffectsManager';
import type { RapidFireController } from '../core/RapidFireController';
import type { RhythmGate } from '../core/RhythmGate';
import { PauseAwareDeadline } from '../core/PauseAwareDeadline';
import { applyRhythmDifficulty } from '../core/DifficultyConfig';
import { getSettings, loadSettings } from '../core/GameSettings';
import { getKeyBindings } from '../core/ControlBindings';
import {
  BULLET_TIME_COOLDOWN_MS,
  BULLET_TIME_DURATION_MS,
  BULLET_TIME_PHYSICS_SCALE,
  BULLET_TIME_PLAYBACK_RATE,
  BULLET_TIME_PLAYER_SPEED_RATIO,
  KILL_STREAK_THRESHOLD,
  KILL_STREAK_COUNTDOWN_BEATS,
  KILL_STREAK_COOLDOWN_MS,
  KILL_STREAK_COUNTING_RESUME_BEATS,
  KILL_STREAK_MORTAR_MIN_STRIKES,
  KILL_STREAK_MORTAR_MAX_STRIKES,
  KILL_STREAK_GUNSHIP_DOWNBEATS,
  KILL_STREAK_GUNSHIP_SHOTS_PER_BEAT,
  REGEN_SHIELD_RECHARGE_MS,
} from '../config/SurvivorMetaPerkConfig';
import { KillStreakFloorZone } from '../entities/KillStreakFloorZone';
import { GAMEPLAY_BANNER_Y } from '../ui/UiChrome';
import { computeSurvivorMetaPerks, type SurvivorMetaPerkFlags } from './SurvivorMetaBonuses';
import type { PlayerUpgrades } from './PlayerUpgrades';
import type { ShotQuality } from '../config/ScoreConfig';

export type KillStreakType = 'nuke' | 'mortar_rain' | 'gunship' | 'care_package';

const KILL_STREAK_LABELS: Record<KillStreakType, string> = {
  nuke: 'TACTICAL NUKE',
  mortar_rain: 'MORTAR RAIN',
  gunship: 'GUNSHIP',
  care_package: 'CARE PACKAGE',
};

const KILL_STREAK_COUNTDOWN_INTROS: Record<KillStreakType, string> = {
  nuke: 'NUKE INCOMING IN',
  mortar_rain: 'MORTAR RAIN IN',
  gunship: 'GUNSHIP IN',
  care_package: 'CARE PACKAGE IN',
};

const STREAK_BANNER_DEPTH = 560;

const KILL_STREAK_COLORS: Record<KillStreakType, number> = {
  nuke: 0xff4422,
  mortar_rain: 0xff6b35,
  gunship: 0xffee00,
  care_package: 0x66ff99,
};

interface StreakImpactPlan {
  x: number;
  y: number;
  radius: number;
  followPlayer: boolean;
}

export interface SurvivorMetaPerksHost {
  scene: Phaser.Scene;
  player: Player;
  upgrades: PlayerUpgrades;
  beatSystem: BeatSystem;
  rhythmGate: RhythmGate;
  audioManager: AudioManager;
  effects: EffectsManager;
  rapidFire: RapidFireController;
  getBaseBeatWindowMs: () => number;
  getActiveEnemies: () => Enemy[];
  onEnemyKilled: (x: number, y: number, type: EnemyType, scoreQuality?: ShotQuality) => void;
  applyEnemyDeathFx: (x: number, y: number, type: EnemyType) => void;
  spawnAlliedMortarStrike: (x: number, y: number, blastRadius: number, fuseBeats: number) => void;
  spawnXpOrbsFromKill: (x: number, y: number, amount: number) => void;
  fireKillStreakBullet: (angle: number, speed: number) => void;
  isGameplayActive: () => boolean;
  isStreakRunActive: () => boolean;
  onStreakSequenceIdle: () => void;
}

export interface MetaPerkHudSnapshot {
  regenShieldReady: boolean;
  regenShieldRechargeMs: number;
  medicUsed: boolean;
  bulletTimeActive: boolean;
  bulletTimeCooldownMs: number;
  bulletTimeDurationMs: number;
  killStreakProgress: number;
  killStreakThreshold: number;
  killStreakCooldownMs: number;
  lastStreakLabel: string;
  lastStreakFlashUntil: number;
}

/** Survivor meta apex perks: medic syringe, kill streaks, bullet time, regen shield. */
export class SurvivorMetaPerks {
  private host?: SurvivorMetaPerksHost;
  private flags: SurvivorMetaPerkFlags = {
    hasMedicSyringe: false,
    hasKillStreaks: false,
    hasBulletTime: false,
    hasRegenShield: false,
  };

  private medicKey?: Phaser.Input.Keyboard.Key;
  private bulletTimeKey?: Phaser.Input.Keyboard.Key;
  private medicUsed = false;

  private regenShieldReady = false;
  private readonly regenShieldRecharge = new PauseAwareDeadline();

  private streakCountingEnabled = true;
  private killStreakCount = 0;
  private lastStreakLabel = '';
  private lastStreakFlashUntil = 0;

  private readonly killStreakCooldown = new PauseAwareDeadline();
  private bulletTimeActive = false;
  private readonly bulletTimeCooldown = new PauseAwareDeadline();
  private bulletTimeEndAt = 0;
  private streakAnnounceBg?: Phaser.GameObjects.Rectangle;
  private streakAnnounceTitle?: Phaser.GameObjects.Text;
  private streakAnnounceCountdown?: Phaser.GameObjects.Text;
  private readonly pendingStreakTimers: Phaser.Time.TimerEvent[] = [];
  private streakBeatHandler?: (event: BeatEvent) => void;
  private gunshipBeatHandler?: (event: BeatEvent) => void;
  private countingResumeBeatHandler?: (event: BeatEvent) => void;
  private activeStreakType?: KillStreakType;
  private streakCountdownBeats = 0;
  private gunshipBeatsRemaining = 0;
  private gunshipShotCounter = 0;
  private countingResumeBeatsRemaining = 0;
  private streakImpactZones: KillStreakFloorZone[] = [];
  private streakImpactPlans: StreakImpactPlan[] = [];
  private pendingMortarTargets: { x: number; y: number }[] = [];

  configure(host: SurvivorMetaPerksHost): void {
    this.host = host;
    this.flags = computeSurvivorMetaPerks();
    this.refreshKeyBindings();
    this.resetRunState();

    const { player } = host;
    player.onPreDamageBlock = () => this.tryBlockRegenShield();
    player.getMoveSpeedMult = () => this.getPlayerMoveMult();
    player.getBulletSpeedMult = () => this.getBulletSpeedMult();
  }

  resetRunState(): void {
    this.medicUsed = false;
    this.killStreakCount = 0;
    this.lastStreakLabel = '';
    this.lastStreakFlashUntil = 0;
    this.regenShieldReady = this.flags.hasRegenShield;
    this.regenShieldRecharge.clear();
    this.endBulletTime(0, false);
    this.bulletTimeCooldown.clear();
    this.killStreakCooldown.clear();
    this.clearStreakImpactZones();
    this.clearMortarRainTargets();
    this.clearStreakAnnouncements();
    this.clearStreakBeatHandlers();
    this.streakCountingEnabled = true;
    this.applyPhysicsScale(1);
  }

  reconcileRhythm(nowMs: number): void {
    if (this.bulletTimeActive) {
      this.syncRhythm(nowMs);
    }
  }

  get isBulletTimeActive(): boolean {
    return this.bulletTimeActive;
  }

  forceStop(nowMs: number): void {
    this.clearStreakImpactZones();
    this.clearStreakAnnouncements();
    this.clearStreakBeatHandlers();
    if (this.bulletTimeActive) {
      this.endBulletTime(nowMs, false);
    }
    this.streakCountingEnabled = true;
  }

  destroy(): void {
    this.bulletTimeActive = false;
    this.bulletTimeEndAt = 0;
    this.applyPhysicsScale(1);
    this.clearStreakImpactZones();
    this.clearStreakAnnouncements();
    this.clearStreakBeatHandlers();
    if (this.host) {
      this.host.player.onPreDamageBlock = undefined;
      this.host.player.getMoveSpeedMult = undefined;
      this.host.player.getBulletSpeedMult = undefined;
    }
    this.host = undefined;
  }

  refreshKeyBindings(): void {
    const kb = this.host?.scene.input.keyboard;
    if (!kb) return;
    if (this.medicKey) kb.removeKey(this.medicKey);
    if (this.bulletTimeKey) kb.removeKey(this.bulletTimeKey);
    const bindings = getKeyBindings(loadSettings());
    this.medicKey = kb.addKey(bindings.medic);
    this.bulletTimeKey = kb.addKey(bindings.bulletTime);
  }

  pauseCooldowns(nowMs: number): void {
    this.regenShieldRecharge.pause(nowMs);
    this.bulletTimeCooldown.pause(nowMs);
    this.killStreakCooldown.pause(nowMs);
  }

  resumeCooldowns(nowMs: number): void {
    this.regenShieldRecharge.resume(nowMs);
    this.bulletTimeCooldown.resume(nowMs);
    this.killStreakCooldown.resume(nowMs);
  }

  onPlayerDamaged(): void {
    if (this.flags.hasKillStreaks) {
      this.killStreakCount = 0;
    }
  }

  onPlayerKill(): void {
    if (!this.flags.hasKillStreaks || !this.host || !this.streakCountingEnabled) return;
    const now = this.host.scene.time.now;
    this.killStreakCount++;
    if (this.killStreakCount < KILL_STREAK_THRESHOLD) return;
    if (this.killStreakCooldown.isActive(now)) {
      this.killStreakCount = KILL_STREAK_THRESHOLD;
      return;
    }
    this.killStreakCount = 0;
    const types: KillStreakType[] = ['nuke', 'mortar_rain', 'gunship', 'care_package'];
    const pick = types[Phaser.Math.Between(0, types.length - 1)]!;
    this.activateKillStreak(pick);
  }

  update(nowMs: number): void {
    if (!this.host?.isGameplayActive()) return;

    if (this.flags.hasMedicSyringe && !this.medicUsed && this.medicKey
      && Phaser.Input.Keyboard.JustDown(this.medicKey)) {
      this.useMedicSyringe();
    }

    if (this.flags.hasBulletTime && this.bulletTimeKey
      && Phaser.Input.Keyboard.JustDown(this.bulletTimeKey)) {
      this.tryActivateBulletTime(nowMs);
    }

    if (this.bulletTimeActive && nowMs >= this.bulletTimeEndAt) {
      this.endBulletTime(nowMs);
    }

    if (this.flags.hasRegenShield && !this.regenShieldReady
      && !this.regenShieldRecharge.isActive(nowMs)) {
      this.regenShieldReady = true;
    }
  }

  getHudSnapshot(nowMs: number): MetaPerkHudSnapshot {
    return {
      regenShieldReady: this.regenShieldReady,
      regenShieldRechargeMs: this.regenShieldRecharge.remaining(nowMs),
      medicUsed: this.medicUsed,
      bulletTimeActive: this.bulletTimeActive,
      bulletTimeCooldownMs: this.bulletTimeCooldown.remaining(nowMs),
      bulletTimeDurationMs: this.bulletTimeActive
        ? Math.max(0, this.bulletTimeEndAt - nowMs)
        : 0,
      killStreakProgress: this.killStreakCount,
      killStreakThreshold: KILL_STREAK_THRESHOLD,
      killStreakCooldownMs: this.killStreakCooldown.remaining(nowMs),
      lastStreakLabel: this.lastStreakLabel,
      lastStreakFlashUntil: this.lastStreakFlashUntil,
    };
  }

  get flagsSnapshot(): SurvivorMetaPerkFlags {
    return this.flags;
  }

  /** True while countdown or streak payoff is in progress — blocks level-up overlay. */
  isStreakBlockingOverlays(): boolean {
    return this.streakBeatHandler !== undefined
      || this.gunshipBeatHandler !== undefined;
  }

  private tryNotifyStreakIdle(): void {
    if (!this.isStreakBlockingOverlays()) {
      this.host?.onStreakSequenceIdle();
    }
  }

  private shouldAbortStreak(): boolean {
    const host = this.host;
    return !host || !host.isStreakRunActive();
  }

  private tryBlockRegenShield(): boolean {
    if (!this.flags.hasRegenShield || !this.regenShieldReady || !this.host) return false;
    this.regenShieldReady = false;
    const now = this.host.scene.time.now;
    this.regenShieldRecharge.set(now, REGEN_SHIELD_RECHARGE_MS);
    this.host.player.onShieldBlock?.();
    return true;
  }

  private useMedicSyringe(): void {
    const host = this.host;
    if (!host || this.medicUsed) return;
    this.medicUsed = true;
    host.player.health = host.player.maxHealth;
    host.player.onHealthChanged?.();
    host.effects.pulseRingWave(host.player.x, host.player.y, 48);
    host.scene.cameras.main.flash(180, 80, 255, 140, false);
  }

  private tryActivateBulletTime(nowMs: number): void {
    const host = this.host;
    if (!host || this.bulletTimeActive) return;
    if (host.rapidFire.isActive) return;
    if (this.bulletTimeCooldown.isActive(nowMs)) return;
    if (!host.beatSystem.isRunning || host.beatSystem.isPaused) return;

    this.bulletTimeActive = true;
    this.bulletTimeEndAt = nowMs + BULLET_TIME_DURATION_MS;
    host.rapidFire.forceEnd(nowMs);
    host.audioManager.setPlaybackRate(BULLET_TIME_PLAYBACK_RATE);
    this.applyPhysicsScale(BULLET_TIME_PHYSICS_SCALE);
    this.syncRhythm(nowMs);
    host.beatSystem.syncToPlayback(host.audioManager.getPlaybackMs(), nowMs);
    host.scene.cameras.main.flash(100, 120, 180, 255, false);
  }

  private endBulletTime(nowMs: number, startCooldown = true): void {
    if (!this.bulletTimeActive && !startCooldown) {
      this.applyPhysicsScale(1);
      return;
    }
    const host = this.host;
    this.bulletTimeActive = false;
    this.bulletTimeEndAt = 0;
    if (host) {
      host.audioManager.setPlaybackRate(1);
      this.syncRhythm(nowMs);
      host.beatSystem.syncToPlayback(host.audioManager.getPlaybackMs(), nowMs);
      if (startCooldown) {
        this.bulletTimeCooldown.set(nowMs, BULLET_TIME_COOLDOWN_MS);
      }
    }
    this.applyPhysicsScale(1);
  }

  private syncRhythm(nowMs: number): void {
    const host = this.host;
    if (!host) return;
    const { beatSystem, rhythmGate, upgrades, rapidFire } = host;
    const beatSubs = rapidFire.effectiveSubdivisions();
    beatSystem.setTempoMult(this.bulletTimeActive ? BULLET_TIME_PLAYBACK_RATE : 1, nowMs);
    applyRhythmDifficulty(
      beatSystem,
      rhythmGate,
      host.getBaseBeatWindowMs(),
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

  private applyPhysicsScale(scale: number): void {
    const world = this.host?.scene?.physics?.world;
    if (!world) return;
    world.timeScale = scale;
  }

  private getPlayerMoveMult(): number {
    if (!this.bulletTimeActive) return 1;
    return BULLET_TIME_PLAYER_SPEED_RATIO / BULLET_TIME_PHYSICS_SCALE;
  }

  private getBulletSpeedMult(): number {
    if (!this.bulletTimeActive) return 1;
    return 1 / BULLET_TIME_PHYSICS_SCALE;
  }

  private activateKillStreak(type: KillStreakType): void {
    const host = this.host;
    if (!host) return;

    this.clearStreakBeatHandlers();
    this.streakImpactPlans = this.planStreakImpacts(type);
    this.showStreakImpactZones(type);
    this.syncFollowImpactZones();
    this.pulseStreakImpactZones(0.2);

    this.streakCountingEnabled = false;
    this.scheduleStreakCountingResumeBeats(KILL_STREAK_COUNTING_RESUME_BEATS);

    this.activeStreakType = type;
    this.streakCountdownBeats = KILL_STREAK_COUNTDOWN_BEATS;

    this.lastStreakLabel = KILL_STREAK_LABELS[type];
    this.lastStreakFlashUntil = host.scene.time.now + 8000;
    host.scene.cameras.main.flash(200, 255, 200, 80, false);
    host.effects.pulseRingWave(host.player.x, host.player.y, 96);

    const intro = KILL_STREAK_COUNTDOWN_INTROS[type];
    this.showStreakAnnouncement(intro, '♪');

    this.streakBeatHandler = (event) => this.onStreakCountdownBeat(event);
    host.beatSystem.onBeat(this.streakBeatHandler);
  }

  private onStreakCountdownBeat(event: BeatEvent): void {
    const host = this.host;
    const type = this.activeStreakType;
    if (!host || !type) return;
    if (this.shouldAbortStreak()) {
      this.abortStreakSequence();
      return;
    }
    if (!host.isGameplayActive()) {
      return;
    }

    const intro = KILL_STREAK_COUNTDOWN_INTROS[type];
    const total = KILL_STREAK_COUNTDOWN_BEATS;
    const urgency = event.isDownbeat
      ? (total - this.streakCountdownBeats + 1) / total
      : 0.35 + (1 - this.streakCountdownBeats / total) * 0.4;

    this.syncFollowImpactZones();
    this.pulseStreakImpactZones(urgency);
    this.tickStreakChaosFx(type, event, urgency);

    if (!event.isDownbeat) return;

    if (this.streakCountdownBeats > 0) {
      this.showStreakAnnouncement(intro, String(this.streakCountdownBeats));
      this.bounceStreakBanner();
      host.scene.cameras.main.shake(120, 0.006 + urgency * 0.006);
      this.streakCountdownBeats--;
      return;
    }

    this.clearStreakCountdownBeatHandler();
    this.showStreakAnnouncement(KILL_STREAK_LABELS[type], 'NOW!');
    this.bounceStreakBanner();
    host.scene.cameras.main.flash(240, 255, 240, 140, false);
    host.scene.cameras.main.shake(180, 0.012);
    this.clearStreakAnnouncements();
    this.executeKillStreak(type);
  }

  private tickStreakChaosFx(type: KillStreakType, event: BeatEvent, urgency: number): void {
    const host = this.host;
    if (!host) return;
    const { player, effects } = host;
    const color = KILL_STREAK_COLORS[type];

    switch (type) {
      case 'nuke':
        if (event.isDownbeat) {
          host.scene.cameras.main.flash(70, 255, 90, 50, false);
          effects.pulseRingWave(player.x, player.y, 120 + urgency * 80);
        }
        break;
      case 'mortar_rain':
        if (this.streakImpactZones.length > 0) {
          const zone = this.streakImpactZones[
            event.beatIndex % this.streakImpactZones.length
          ];
          if (zone) zone.pulse(urgency);
        }
        if (event.isDownbeat) {
          host.scene.cameras.main.flash(50, 255, 120, 40, false);
        }
        break;
      case 'gunship':
        if (event.isDownbeat) {
          host.scene.cameras.main.flash(45, 255, 220, 30, false);
          effects.pulseRingWave(player.x, player.y, 70 + urgency * 40);
        } else {
          effects.enemyPulseHit(
            player.x + Phaser.Math.Between(-20, 20),
            player.y + Phaser.Math.Between(-20, 20),
          );
        }
        break;
      case 'care_package':
        if (event.isDownbeat) {
          effects.magnetBurst(player.x, player.y, 48 + urgency * 32);
          host.scene.cameras.main.flash(40, 120, 255, 60, false);
        }
        break;
    }

    if (event.isDownbeat && type !== 'mortar_rain') {
      host.scene.cameras.main.flash(30, (color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff, false);
    }
  }

  private bounceStreakBanner(): void {
    const host = this.host;
    if (!host || !this.streakAnnounceCountdown) return;
    host.scene.tweens.add({
      targets: [this.streakAnnounceTitle, this.streakAnnounceCountdown],
      scale: { from: 1.28, to: 1 },
      duration: 140,
      ease: 'Back.easeOut',
    });
  }

  private abortStreakSequence(): void {
    this.clearStreakImpactZones();
    this.clearMortarRainTargets();
    this.clearStreakAnnouncements();
    this.clearStreakBeatHandlers();
    this.streakCountingEnabled = true;
    this.activeStreakType = undefined;
    this.tryNotifyStreakIdle();
  }

  private clearStreakCountdownBeatHandler(): void {
    const host = this.host;
    if (host && this.streakBeatHandler) {
      host.beatSystem.offBeat(this.streakBeatHandler);
    }
    this.streakBeatHandler = undefined;
    this.activeStreakType = undefined;
  }

  private clearStreakBeatHandlers(): void {
    const host = this.host;
    if (host) {
      if (this.streakBeatHandler) host.beatSystem.offBeat(this.streakBeatHandler);
      if (this.gunshipBeatHandler) host.beatSystem.offBeat(this.gunshipBeatHandler);
      if (this.countingResumeBeatHandler) host.beatSystem.offBeat(this.countingResumeBeatHandler);
    }
    this.streakBeatHandler = undefined;
    this.gunshipBeatHandler = undefined;
    this.countingResumeBeatHandler = undefined;
    this.activeStreakType = undefined;
    this.gunshipBeatsRemaining = 0;
    this.gunshipShotCounter = 0;
    this.countingResumeBeatsRemaining = 0;
    this.tryNotifyStreakIdle();
  }

  private scheduleStreakCountingResumeBeats(beats: number): void {
    const host = this.host;
    if (!host) return;
    if (this.countingResumeBeatHandler) {
      host.beatSystem.offBeat(this.countingResumeBeatHandler);
    }
    this.countingResumeBeatsRemaining = beats;
    this.countingResumeBeatHandler = (event) => {
      if (!event.isDownbeat) return;
      this.countingResumeBeatsRemaining--;
      if (this.countingResumeBeatsRemaining <= 0) {
        if (this.countingResumeBeatHandler) {
          host.beatSystem.offBeat(this.countingResumeBeatHandler);
        }
        this.countingResumeBeatHandler = undefined;
        this.streakCountingEnabled = true;
      }
    };
    host.beatSystem.onBeat(this.countingResumeBeatHandler);
  }

  private planStreakImpacts(type: KillStreakType): StreakImpactPlan[] {
    const host = this.host!;
    const { player } = host;
    switch (type) {
      case 'nuke':
        return [{ x: player.x, y: player.y, radius: 180, followPlayer: true }];
      case 'gunship':
        return [{ x: player.x, y: player.y, radius: 110, followPlayer: true }];
      case 'care_package':
        return [{ x: player.x, y: player.y, radius: 64, followPlayer: true }];
      case 'mortar_rain': {
        const enemies = host.getActiveEnemies();
        const strikes = Phaser.Math.Clamp(
          Math.max(KILL_STREAK_MORTAR_MIN_STRIKES, enemies.length * 3),
          KILL_STREAK_MORTAR_MIN_STRIKES,
          KILL_STREAK_MORTAR_MAX_STRIKES,
        );
        this.pendingMortarTargets = [];
        for (let i = 0; i < strikes; i++) {
          const enemy = enemies.length > 0 ? enemies[i % enemies.length] : undefined;
          const ring = 50 + (i % 6) * 28;
          const angle = (i / strikes) * Math.PI * 2 + Phaser.Math.FloatBetween(-0.35, 0.35);
          const x = enemy
            ? enemy.x + Math.cos(angle) * ring * 0.45
            : player.x + Math.cos(angle) * ring;
          const y = enemy
            ? enemy.y + Math.sin(angle) * ring * 0.45
            : player.y + Math.sin(angle) * ring;
          this.pendingMortarTargets.push({ x, y });
        }
        return this.pendingMortarTargets.map((t) => ({
          x: t.x,
          y: t.y,
          radius: 56 + Phaser.Math.Between(0, 28),
          followPlayer: false,
        }));
      }
    }
  }

  private showStreakImpactZones(type: KillStreakType): void {
    const host = this.host;
    if (!host) return;
    this.clearStreakImpactZones();
    const color = KILL_STREAK_COLORS[type];
    for (const plan of this.streakImpactPlans) {
      this.streakImpactZones.push(
        new KillStreakFloorZone(host.scene, plan.x, plan.y, plan.radius, color),
      );
    }
  }

  private syncFollowImpactZones(): void {
    const host = this.host;
    if (!host) return;
    const { player } = host;
    for (let i = 0; i < this.streakImpactPlans.length; i++) {
      const plan = this.streakImpactPlans[i];
      const zone = this.streakImpactZones[i];
      if (!plan || !zone) continue;
      if (plan.followPlayer) {
        plan.x = player.x;
        plan.y = player.y;
        zone.setPosition(player.x, player.y);
      }
    }
  }

  private pulseStreakImpactZones(urgency: number): void {
    for (const zone of this.streakImpactZones) {
      zone.pulse(urgency);
    }
  }

  private flashStreakImpactZones(): void {
    for (const zone of this.streakImpactZones) {
      zone.flashImpact();
    }
    this.streakImpactZones = [];
    this.streakImpactPlans = [];
  }

  private clearStreakImpactZones(): void {
    for (const zone of this.streakImpactZones) {
      zone.destroy();
    }
    this.streakImpactZones = [];
    this.streakImpactPlans = [];
  }

  private clearMortarRainTargets(): void {
    this.pendingMortarTargets = [];
  }

  private clearStreakAnnouncements(): void {
    for (const timer of this.pendingStreakTimers) {
      timer.remove();
    }
    this.pendingStreakTimers.length = 0;
    this.streakAnnounceBg?.destroy();
    this.streakAnnounceTitle?.destroy();
    this.streakAnnounceCountdown?.destroy();
    this.streakAnnounceBg = undefined;
    this.streakAnnounceTitle = undefined;
    this.streakAnnounceCountdown = undefined;
  }

  private showStreakAnnouncement(title: string, countdown: string): void {
    const host = this.host;
    if (!host) return;

    const { width } = host.scene.scale;
    const cx = width / 2;
    const cy = GAMEPLAY_BANNER_Y;

    if (!this.streakAnnounceBg) {
      this.streakAnnounceBg = host.scene.add
        .rectangle(cx, cy, width, 64, 0x000000, 0.86)
        .setScrollFactor(0)
        .setDepth(STREAK_BANNER_DEPTH);
      this.streakAnnounceTitle = host.scene.add
        .text(cx, cy - 14, title, {
          fontFamily: 'Courier New',
          fontSize: '20px',
          color: '#ffdd44',
          fontStyle: 'bold',
        })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(STREAK_BANNER_DEPTH + 1);
      this.streakAnnounceCountdown = host.scene.add
        .text(cx, cy + 16, countdown, {
          fontFamily: 'Courier New',
          fontSize: countdown === 'NOW!' ? '22px' : '28px',
          color: countdown === 'NOW!' ? '#ff4466' : '#ffffff',
          fontStyle: 'bold',
        })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(STREAK_BANNER_DEPTH + 1);
      return;
    }

    this.streakAnnounceTitle?.setText(title);
    this.streakAnnounceCountdown?.setText(countdown);
    this.streakAnnounceCountdown?.setFontSize(countdown === 'NOW!' ? 22 : 28);
    this.streakAnnounceCountdown?.setColor(countdown === 'NOW!' ? '#ff4466' : '#ffffff');
    this.streakAnnounceBg?.setAlpha(1);
    this.streakAnnounceTitle?.setAlpha(1);
    this.streakAnnounceCountdown?.setAlpha(1);
    if (this.streakAnnounceBg && this.streakAnnounceTitle && this.streakAnnounceCountdown) {
      host.scene.tweens.killTweensOf([
        this.streakAnnounceBg,
        this.streakAnnounceTitle,
        this.streakAnnounceCountdown,
      ]);
    }
  }

  private executeKillStreak(type: KillStreakType): void {
    const host = this.host;
    if (!host) return;

    const now = host.scene.time.now;
    this.killStreakCooldown.set(now, KILL_STREAK_COOLDOWN_MS);
    const mortarTargets = type === 'mortar_rain'
      ? this.collectMortarRainTargets()
      : [];
    this.flashStreakImpactZones();
    if (type === 'mortar_rain') {
      this.pendingMortarTargets = mortarTargets;
    }
    host.scene.cameras.main.shake(200, 0.006);

    switch (type) {
      case 'nuke':
        this.runNuke();
        break;
      case 'mortar_rain':
        this.runMortarRain();
        break;
      case 'gunship':
        this.runGunship();
        break;
      case 'care_package':
        this.runCarePackage();
        break;
    }
    this.tryNotifyStreakIdle();
  }

  private runNuke(): void {
    const host = this.host!;
    const px = host.player.x;
    const py = host.player.y;
    const victims = [...host.getActiveEnemies()];

    host.effects.explosion(px, py, 280);
    host.effects.pulseRingWave(px, py, 320);
    host.effects.pulseRingWave(px, py, 220);
    host.scene.cameras.main.flash(300, 255, 140, 60, false);
    host.scene.cameras.main.shake(500, 0.028);

    for (const enemy of victims) {
      if (!enemy.active) continue;
      const x = enemy.x;
      const y = enemy.y;
      const type = enemy.enemyType;
      if (enemy.takeDamage(9999)) {
        host.applyEnemyDeathFx(x, y, type);
        host.onEnemyKilled(x, y, type, 'perfect');
      }
    }
  }

  private collectMortarRainTargets(): { x: number; y: number }[] {
    if (this.pendingMortarTargets.length > 0) {
      return [...this.pendingMortarTargets];
    }
    if (this.streakImpactPlans.length > 0) {
      return this.streakImpactPlans.map((plan) => ({ x: plan.x, y: plan.y }));
    }
    const host = this.host;
    if (!host) return [];
    return [{ x: host.player.x, y: host.player.y }];
  }

  private runMortarRain(): void {
    const host = this.host!;
    const targets = this.collectMortarRainTargets();
    const strikes = targets.map((t, i) => ({
      x: t.x,
      y: t.y,
      fuseBeats: 1 + (i % 4),
    }));
    this.clearMortarRainTargets();

    for (let i = 0; i < strikes.length; i++) {
      const t = strikes[i]!;
      const radius = 58 + Phaser.Math.Between(0, 36);
      host.spawnAlliedMortarStrike(t.x, t.y, radius, t.fuseBeats);
      if (i % 3 === 0) {
        host.effects.enemyPulseHit(t.x, t.y);
      }
    }

    host.scene.cameras.main.flash(160, 255, 120, 50, false);
    host.scene.cameras.main.shake(280, 0.012);
    host.effects.pulseRingWave(host.player.x, host.player.y, 140);
  }

  private runGunship(): void {
    const host = this.host!;
    if (this.gunshipBeatHandler) {
      host.beatSystem.offBeat(this.gunshipBeatHandler);
    }

    this.gunshipBeatsRemaining = KILL_STREAK_GUNSHIP_DOWNBEATS;
    this.gunshipShotCounter = 0;
    host.scene.cameras.main.flash(100, 255, 220, 50, false);
    host.effects.pulseRingWave(host.player.x, host.player.y, 90);

    this.gunshipBeatHandler = (event) => {
      if (this.shouldAbortStreak()) {
        if (this.gunshipBeatHandler) {
          host.beatSystem.offBeat(this.gunshipBeatHandler);
        }
        this.gunshipBeatHandler = undefined;
        this.abortStreakSequence();
        return;
      }
      if (!host.isGameplayActive()) return;

      const shotsThisBeat = event.isDownbeat
        ? KILL_STREAK_GUNSHIP_SHOTS_PER_BEAT + 2
        : KILL_STREAK_GUNSHIP_SHOTS_PER_BEAT;
      for (let i = 0; i < shotsThisBeat; i++) {
        const angle = this.gunshipShotCounter * 0.42;
        host.fireKillStreakBullet(angle, 460 + Phaser.Math.Between(-60, 100));
        this.gunshipShotCounter++;
      }

      if (event.isDownbeat) {
        host.effects.enemyPulseHit(host.player.x, host.player.y);
        host.scene.cameras.main.shake(100, 0.005 + (1 - this.gunshipBeatsRemaining / KILL_STREAK_GUNSHIP_DOWNBEATS) * 0.004);
        this.gunshipBeatsRemaining--;
        if (this.gunshipBeatsRemaining <= 0) {
          host.beatSystem.offBeat(this.gunshipBeatHandler!);
          this.gunshipBeatHandler = undefined;
          host.effects.pulseRingWave(host.player.x, host.player.y, 120);
          this.tryNotifyStreakIdle();
        }
      }
    };
    host.beatSystem.onBeat(this.gunshipBeatHandler);
  }

  private runCarePackage(): void {
    const host = this.host!;
    const { player } = host;
    player.health = Math.min(player.maxHealth, player.health + 2);
    player.grantShield(5000);
    player.onHealthChanged?.();
    host.spawnXpOrbsFromKill(player.x, player.y, 6);
    host.effects.magnetBurst(player.x, player.y, 96);
    host.effects.pulseRingWave(player.x, player.y, 88);
    host.scene.cameras.main.flash(200, 100, 255, 120, false);
    host.scene.cameras.main.shake(160, 0.008);
  }
}
