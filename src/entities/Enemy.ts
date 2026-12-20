import {
  COLORS,
  ENEMY_RUNNER_SPEED,
  ENEMY_SHOOT_COOLDOWN_MS,
  ENEMY_SHOOT_RANGE,
  ENEMY_SPEED,
  ENEMY_TANK_SPEED,
  ENEMY_VISION_RANGE,
  CEO_FLEE_DURATION_MS,
  CEO_FLEE_MAX_DIST,
  CEO_FLEE_MIN_DIST,
  MORTAR_HANDLER_BASE_HP,
  TANK_HIT_POINTS,
  VEHICLE_BASE_HP,
  VEHICLE_BODY_LENGTH,
  VEHICLE_BODY_WIDTH,
  VEHICLE_CHARGE_DAMAGE,
  VEHICLE_CHARGE_DISTANCE,
  VEHICLE_CHARGE_SPEED_MAX,
  VEHICLE_CHARGE_SPEED_MIN,
  VEHICLE_DISPLAY_HEIGHT,
  VEHICLE_DISPLAY_WIDTH,
  VEHICLE_HORN_COUNT,
} from '../config/GameConfig';
import { CHARACTER_DISPLAY_SIZE, KENNEY, getEnemyFrame } from '../config/KenneyAssets';
import type { BeatSystem } from '../core/BeatSystem';
import { effectiveVolume, getSettings } from '../core/GameSettings';
import { getTranceFxRuntime } from '../core/TranceFx';
import type { WaveFormationConfig } from '../systems/SurvivorWaveFormations';
import type { DamageContext, EliteRuleId } from '../systems/EliteRules';
import { ELITE_RULE_LABEL } from '../systems/EliteRules';
import type { BeatEvent, LevelEnemySpawn, EnemyType } from '../types';
import { kenneyAssetsReady } from '../utils/KenneyLoader';
import { enemyBulletTextureKey, ensureVehicleTexture } from '../utils/TextureFactory';
import { EnemyBullet } from './EnemyBullet';

export const VEHICLE_HORN_SFX_KEY = 'sfx_misc_horn';

/** Fraction of full speed applied as one beat-step */
const BEAT_STEP_FACTOR = 0.88;
const SHOOTER_MIN_RANGE = 130;
/** Procedural car art faces left at rotation 0; flip so the hood leads the charge. */
const VEHICLE_SPRITE_ANGLE_OFFSET = Math.PI;
const SHOOTER_IDEAL_RANGE = 215;
const MORTAR_HANDLER_DISPLAY_SCALE = 1.8;
const CEO_DISPLAY_SCALE = 1.65;

type VehiclePhase = 'idle' | 'telegraph' | 'charge' | 'recover';

export class Enemy extends Phaser.Physics.Arcade.Sprite {
  private behavior: EnemyType;
  private eliteRule: EliteRuleId = 'none';
  private patrolPath: { x: number; y: number }[];
  private patrolIndex = 0;
  private alert = false;
  private alwaysAggressive = false;
  private target?: Phaser.Physics.Arcade.Sprite;
  private enemyBullets?: Phaser.Physics.Arcade.Group;
  private beatSystem?: BeatSystem;
  private shootCooldown = 0;
  private moveSpeed: number;
  private globalSpeedMult = 1;
  private baseScaleX: number;
  private baseScaleY: number;
  private beatMoveUntil = 0;
  private slowUntil = 0;
  private slowMult = 1;
  /** Per-enemy strafe/flank preference — stable from spawn position */
  private readonly flankSign: number;
  private strafePhase = 0;
  /** 0 = dumb direct chase, 1 = full tactical movement (Survivor scales over time) */
  private aiSmartness = 1;
  private waveFormation?: WaveFormationConfig & { startMs: number; untilMs: number };
  health = 1;
  maxHealth = 1;
  onKilled?: () => void;
  onDamaged?: () => void;
  private bleeding = false;
  private lastTrailX = Number.NaN;
  private lastTrailY = Number.NaN;
  private fleeing = false;
  private fleeTween?: Phaser.Tweens.Tween;
  private vehiclePhase: VehiclePhase = 'idle';
  private chargeAngle = 0;
  private chargeTraveled = 0;
  private chargeHitTargets = new Set<Enemy | 'player'>();
  private warningZone?: Phaser.GameObjects.Graphics;
  private warningAlpha = 0.35;
  private warningFlashTween?: Phaser.Tweens.Tween;
  private vehicleRecoverTimer?: Phaser.Time.TimerEvent;
  private vehicleChargeSpeed = 520;
  private vehicleHornsPlayed = 0;
  private isGameplaySuspended?: () => boolean;
  private trainingDummy = false;
  /** Shooter fires only on musical downbeats */
  private downbeatOnlyShots = false;
  /** Chase/runner lunges hard every 4th downbeat */
  private barChargeEnabled = false;
  private downbeatCounter = 0;
  private static readonly VEHICLE_PLAYER_HIT_PAD = 8;
  private static readonly VEHICLE_ENEMY_HIT_PAD = 10;

  constructor(scene: Phaser.Scene, spawn: LevelEnemySpawn) {
    const type = spawn.type ?? 'guard';
    const useKenney = kenneyAssetsReady(scene) && type !== 'vehicle';

    if (type === 'vehicle') {
      ensureVehicleTexture(scene);
      super(scene, spawn.x!, spawn.y!, 'enemy_vehicle');
    } else if (useKenney) {
      super(scene, spawn.x!, spawn.y!, KENNEY.atlas, getEnemyFrame(type));
      this.setDisplaySize(CHARACTER_DISPLAY_SIZE.width, CHARACTER_DISPLAY_SIZE.height);
    } else {
      super(scene, spawn.x!, spawn.y!, Enemy.textureForType(type));
    }

    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setDepth(8);
    this.behavior = type;
    this.patrolPath = spawn.patrolPath ?? [];
    this.moveSpeed = Enemy.speedForType(type);

    if (type === 'tank') {
      this.setCircle(useKenney ? 16 : 14);
      if (useKenney) this.setDisplaySize(CHARACTER_DISPLAY_SIZE.width * 1.3, CHARACTER_DISPLAY_SIZE.height * 1.3);
      else this.setScale(1.3);
    } else if (type === 'runner') {
      this.setCircle(useKenney ? 10 : 8);
      if (useKenney) this.setDisplaySize(CHARACTER_DISPLAY_SIZE.width * 0.85, CHARACTER_DISPLAY_SIZE.height * 0.85);
      else this.setScale(0.85);
    } else if (type === 'mortar_handler') {
      this.setDepth(9);
      this.setCircle(useKenney ? 24 : 20);
      if (useKenney) {
        this.setDisplaySize(
          CHARACTER_DISPLAY_SIZE.width * MORTAR_HANDLER_DISPLAY_SCALE,
          CHARACTER_DISPLAY_SIZE.height * MORTAR_HANDLER_DISPLAY_SCALE,
        );
      } else {
        this.setScale(MORTAR_HANDLER_DISPLAY_SCALE);
      }
      const body = this.body as Phaser.Physics.Arcade.Body | null;
      body?.setImmovable(true);
    } else if (type === 'ceo') {
      this.setDepth(9);
      this.setCircle(useKenney ? 22 : 18);
      if (useKenney) {
        this.setDisplaySize(
          CHARACTER_DISPLAY_SIZE.width * CEO_DISPLAY_SCALE,
          CHARACTER_DISPLAY_SIZE.height * CEO_DISPLAY_SCALE,
        );
      } else {
        this.setScale(CEO_DISPLAY_SCALE);
      }
      const body = this.body as Phaser.Physics.Arcade.Body | null;
      body?.setImmovable(true);
    } else if (type === 'vehicle') {
      this.setDepth(9);
      this.setOrigin(0.5, 0.5);
      this.setDisplaySize(VEHICLE_DISPLAY_WIDTH, VEHICLE_DISPLAY_HEIGHT);
      const body = this.body as Phaser.Physics.Arcade.Body | null;
      body?.setSize(VEHICLE_BODY_LENGTH, VEHICLE_BODY_WIDTH);
      body?.setOffset(
        (this.displayWidth - VEHICLE_BODY_LENGTH) / 2,
        (this.displayHeight - VEHICLE_BODY_WIDTH) / 2,
      );
      body?.setImmovable(true);
    } else {
      this.setCircle(useKenney ? 14 : 10);
    }

    this.baseScaleX = this.scaleX;
    this.baseScaleY = this.scaleY;
    this.shootCooldown = 0;
    this.flankSign = Math.sin((spawn.x ?? 0) * 0.017 + (spawn.y ?? 0) * 0.023) >= 0 ? 1 : -1;
    if (type === 'vehicle') {
      this.rollVehicleChargeSpeed();
    }
    this.initHealth(Enemy.defaultMaxHealth(type));
  }

  static defaultMaxHealth(type: EnemyType): number {
    if (type === 'tank') return TANK_HIT_POINTS;
    if (type === 'mortar_handler') return MORTAR_HANDLER_BASE_HP;
    if (type === 'ceo') return MORTAR_HANDLER_BASE_HP * 2;
    if (type === 'vehicle') return VEHICLE_BASE_HP;
    return 1;
  }

  initHealth(maxHp: number): void {
    this.maxHealth = maxHp;
    this.health = maxHp;
  }

  /** Returns true if the enemy died from this hit */
  takeDamage(amount: number, ctx?: DamageContext): boolean {
    if (!this.active) return false;

    if (this.eliteRule === 'melee_only' && ctx?.source !== 'melee') {
      this.flashEliteBlock();
      return false;
    }
    if (
      this.eliteRule === 'tempo_shield'
      && ctx?.source === 'bullet'
      && !ctx.onBeat
    ) {
      this.flashEliteBlock();
      return false;
    }

    this.health -= amount;
    this.flashHit();
    if (this.health <= 0) {
      if (this.eliteRule === 'volatile') {
        this.detonateVolatileBurst();
      }
      this.kill();
      return true;
    }
    this.onDamaged?.();
    return false;
  }

  setEliteRule(rule: EliteRuleId): void {
    this.eliteRule = rule;
    if (rule === 'none') return;
    // Readable elite tint by rule
    if (rule === 'melee_only') this.setTint(0xff88aa);
    else if (rule === 'tempo_shield') this.setTint(0x66ddff);
    else if (rule === 'volatile') this.setTint(0xffaa44);
  }

  getEliteRule(): EliteRuleId {
    return this.eliteRule;
  }

  getEliteRuleLabel(): string | undefined {
    if (this.eliteRule === 'none') return undefined;
    return ELITE_RULE_LABEL[this.eliteRule];
  }

  private flashEliteBlock(): void {
    const ring = this.scene.add
      .circle(this.x, this.y, 16, 0xffffff, 0)
      .setStrokeStyle(2, this.eliteRule === 'tempo_shield' ? 0x66ddff : 0xff88aa, 0.9)
      .setDepth(14);
    this.scene.tweens.add({
      targets: ring,
      scale: 1.8,
      alpha: 0,
      duration: 160,
      onComplete: () => ring.destroy(),
    });
    this.setAlpha(0.55);
    this.scene.time.delayedCall(70, () => {
      if (this.active) this.setAlpha(1);
    });
  }

  /** Death nova of enemy rounds — used by VOLATILE elite packs. */
  private detonateVolatileBurst(): void {
    if (!this.enemyBullets) return;
    const count = 8;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const bullet = this.enemyBullets.get(
        0,
        0,
        enemyBulletTextureKey(this.scene),
      ) as EnemyBullet | null;
      if (!bullet) continue;
      bullet.fire(this.x, this.y, angle, this);
    }
  }

  /** Brief shove along the bullet path — skipped while fleeing. */
  applyHitKnockback(fromAngle: number, onBeat = false): void {
    if (!this.active || this.fleeing || !this.body) return;

    let strength = onBeat ? 48 : 34;
    if (this.behavior === 'tank' || this.behavior === 'mortar_handler') {
      strength *= 0.3;
    } else if (this.behavior === 'ceo') {
      strength *= 0.45;
    } else if (this.behavior === 'vehicle') {
      strength *= 0.12;
    }

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.velocity.x += Math.cos(fromAngle) * strength;
    body.velocity.y += Math.sin(fromAngle) * strength;
  }

  markBleeding(): void {
    this.bleeding = true;
  }

  isBleeding(): boolean {
    return this.bleeding;
  }

  /** True when a new trail smear should be painted under this foe. */
  shouldDropBloodTrail(): boolean {
    if (!this.bleeding || !this.active || this.fleeing || !this.body) return false;

    const body = this.body as Phaser.Physics.Arcade.Body;
    const speed = Math.hypot(body.velocity.x, body.velocity.y);
    if (speed < 10) return false;

    if (Number.isNaN(this.lastTrailX)) {
      this.lastTrailX = this.x;
      this.lastTrailY = this.y;
      return false;
    }

    const dist = Phaser.Math.Distance.Between(this.x, this.y, this.lastTrailX, this.lastTrailY);
    if (dist < 15) return false;

    this.lastTrailX = this.x;
    this.lastTrailY = this.y;
    return true;
  }

  fleeFrom(playerX: number, playerY: number): void {
    if (this.behavior !== 'ceo' || !this.active || this.fleeing) return;

    const angle =
      Phaser.Math.Angle.Between(playerX, playerY, this.x, this.y) +
      Phaser.Math.FloatBetween(-0.45, 0.45);
    const dist = Phaser.Math.FloatBetween(CEO_FLEE_MIN_DIST, CEO_FLEE_MAX_DIST);
    const tx = this.x + Math.cos(angle) * dist;
    const ty = this.y + Math.sin(angle) * dist;

    this.fleeing = true;
    this.fleeTween?.stop();
    this.setVelocity(0, 0);
    this.fleeTween = this.scene.tweens.add({
      targets: this,
      x: tx,
      y: ty,
      duration: CEO_FLEE_DURATION_MS,
      ease: 'Cubic.easeOut',
      onUpdate: () => {
        const body = this.body as Phaser.Physics.Arcade.Body | null;
        body?.updateFromGameObject();
      },
      onComplete: () => {
        this.fleeing = false;
        this.fleeTween = undefined;
      },
    });
  }

  isFleeing(): boolean {
    return this.fleeing;
  }

  applySlow(mult: number, durationMs: number): void {
    this.slowMult = mult;
    this.slowUntil = this.scene.time.now + durationMs;
  }

  private flashHit(): void {
    this.setTint(0xffffff);
    this.scene.time.delayedCall(60, () => this.updateTint());
  }

  private effectiveSpeedMult(): number {
    const slow = this.scene.time.now < this.slowUntil ? this.slowMult : 1;
    return this.globalSpeedMult * slow;
  }

  static textureForType(type: EnemyType): string {
    switch (type) {
      case 'shooter': return 'enemy_shooter';
      case 'runner': return 'enemy_runner';
      case 'tank': return 'enemy_tank';
      case 'mortar_handler': return 'enemy_mortar';
      case 'ceo': return 'enemy_ceo';
      case 'vehicle': return 'enemy_vehicle';
      default: return 'enemy';
    }
  }

  static speedForType(type: EnemyType): number {
    switch (type) {
      case 'runner': return ENEMY_RUNNER_SPEED;
      case 'tank': return ENEMY_TANK_SPEED;
      case 'shooter': return ENEMY_SPEED * 0.75;
      case 'mortar_handler': return 0;
      case 'ceo': return 0;
      case 'vehicle': return 0;
      default: return ENEMY_SPEED;
    }
  }

  setTarget(target: Phaser.Physics.Arcade.Sprite): void {
    this.target = target;
  }

  setEnemyBullets(group: Phaser.Physics.Arcade.Group): void {
    this.enemyBullets = group;
  }

  setBeatSystem(beatSystem: BeatSystem): void {
    this.beatSystem = beatSystem;
  }

  /** Pause menu / level-up — cuts vehicle horn so it does not play under overlays. */
  setGameplaySuspendedCheck(fn: () => boolean): void {
    this.isGameplaySuspended = fn;
  }

  /** Tutorial target — stands still and never attacks. */
  setTrainingDummy(enabled: boolean): void {
    this.trainingDummy = enabled;
    this.alert = false;
    this.setVelocity(0, 0);
  }

  /** Stop any in-flight horn (pause menu, level-up, admin freeze). */
  stopVehicleHorn(): void {
    this.scene.sound.stopByKey(VEHICLE_HORN_SFX_KEY);
  }

  static stopAllVehicleHorns(enemies: readonly Enemy[]): void {
    for (const enemy of enemies) {
      if (enemy.active && enemy.enemyType === 'vehicle') {
        enemy.stopVehicleHorn();
        return;
      }
    }
  }

  setGlobalSpeedMult(mult: number): void {
    this.globalSpeedMult = mult;
  }

  /** Survivor / horde modes — always chase and shoot the target, no idle guard behavior */
  setAlwaysAggressive(value: boolean): void {
    this.alwaysAggressive = value;
    if (value) this.alert = true;
  }

  /** 0 = walk straight at the player; 1 = lead shots, flank, strafe */
  setAiSmartness(value: number): void {
    if (this.hasActiveWaveFormation()) return;
    this.aiSmartness = Phaser.Math.Clamp(value, 0, 1);
  }

  hasActiveWaveFormation(): boolean {
    if (!this.waveFormation) return false;
    if (this.scene.time.now >= this.waveFormation.untilMs) {
      this.releaseWaveFormation();
      return false;
    }
    return true;
  }

  applyWaveFormation(config: WaveFormationConfig): void {
    const now = this.scene.time.now;
    this.waveFormation = {
      ...config,
      startMs: now,
      untilMs: now + config.durationMs,
    };
    this.aiSmartness = 0;
  }

  private releaseWaveFormation(): void {
    if (!this.waveFormation) return;
    this.aiSmartness = this.waveFormation.fullSmartness;
    this.waveFormation = undefined;
  }

  private formationRadius(now: number): number {
    const f = this.waveFormation!;
    const shrink = f.radiusShrink ?? 0;
    const minR = f.minRadius ?? 120;
    const elapsedSec = (now - f.startMs) / 1000;
    return Math.max(minR, f.radius - shrink * elapsedSec);
  }

  private applyWaveFormationBeat(event?: BeatEvent): boolean {
    if (!this.hasActiveWaveFormation() || !this.target?.active) return false;
    if (this.behavior === 'mortar_handler') return false;
    if (this.behavior === 'vehicle') return false;

    const f = this.waveFormation!;
    const now = this.scene.time.now;
    let angle: number;
    let speedMult = 0.75;

    switch (f.mode) {
      case 'ring_hold':
      case 'ring_inward': {
        const r = this.formationRadius(now);
        const tx = this.target.x + Math.cos(f.angle) * r;
        const ty = this.target.y + Math.sin(f.angle) * r;
        angle = Phaser.Math.Angle.Between(this.x, this.y, tx, ty);
        const slotDist = Phaser.Math.Distance.Between(this.x, this.y, tx, ty);
        if (slotDist < 18) {
          if (this.behavior === 'shooter') {
            this.faceTarget();
            this.setVelocity(0, 0);
            return true;
          }
          speedMult = f.mode === 'ring_inward' ? 0.55 : 0.35;
          angle = Phaser.Math.Angle.Between(this.x, this.y, this.target.x, this.target.y);
        } else {
          speedMult = f.mode === 'ring_inward' ? 0.88 : 0.72;
          if (this.behavior === 'tank') speedMult *= 0.82;
          if (this.behavior === 'runner') speedMult *= 1.12;
        }
        break;
      }
      case 'charge': {
        angle = Phaser.Math.Angle.Between(this.x, this.y, this.target.x, this.target.y);
        speedMult = this.behavior === 'runner' ? 1.15 : this.behavior === 'tank' ? 0.78 : 0.95;
        if (event?.isDownbeat) speedMult *= 1.08;
        break;
      }
      case 'line_advance': {
        angle = f.advanceAngle ?? Phaser.Math.Angle.Between(this.x, this.y, this.target.x, this.target.y);
        speedMult = this.behavior === 'tank' ? 0.85 : 0.92;
        if (event?.isDownbeat && this.behavior === 'tank') speedMult *= 1.12;
        break;
      }
      case 'hold': {
        const r = this.formationRadius(now);
        const tx = this.target.x + Math.cos(f.angle) * r;
        const ty = this.target.y + Math.sin(f.angle) * r;
        const slotDist = Phaser.Math.Distance.Between(this.x, this.y, tx, ty);
        if (slotDist > 24) {
          angle = Phaser.Math.Angle.Between(this.x, this.y, tx, ty);
          speedMult = 0.5;
          this.applyBeatVelocity(angle, speedMult);
        } else {
          this.faceTarget();
          this.setVelocity(0, 0);
        }
        return true;
      }
      default:
        return false;
    }

    this.applyBeatVelocity(angle, speedMult);
    return true;
  }

  /** First step toward the player right after spawn (don't wait for the next beat). */
  engageImmediately(): void {
    if (!this.active || !this.target?.active) return;
    if (this.behavior === 'ceo' || this.behavior === 'mortar_handler' || this.behavior === 'vehicle') return;
    if (this.applyWaveFormationBeat()) {
      if (this.behavior === 'shooter') this.tryShootOnBeat();
      return;
    }

    const s = this.aiSmartness;

    if (this.behavior === 'shooter') {
      const lead = this.getLeadTarget(0.45);
      const distSq = Phaser.Math.Distance.Squared(this.x, this.y, lead.x, lead.y);
      const angle = Phaser.Math.Angle.Between(this.x, this.y, lead.x, lead.y);
      this.setRotation(angle);
      if (s < 0.15) {
        if (distSq > SHOOTER_IDEAL_RANGE * SHOOTER_IDEAL_RANGE) {
          this.applyBeatVelocity(angle, 0.7);
        } else if (distSq < SHOOTER_MIN_RANGE * SHOOTER_MIN_RANGE) {
          this.applyBeatVelocity(angle + Math.PI, 0.8);
        } else {
          this.setVelocity(0, 0);
        }
        return;
      }
      if (distSq > SHOOTER_IDEAL_RANGE * SHOOTER_IDEAL_RANGE) {
        this.applyBeatVelocity(angle + this.flankSign * 0.25 * s, 0.7);
      } else if (distSq < SHOOTER_MIN_RANGE * SHOOTER_MIN_RANGE) {
        this.applyBeatVelocity(angle + Math.PI, 0.8);
      } else {
        this.applyBeatVelocity(angle + Math.PI / 2 * this.flankSign * s, 0.5);
      }
      return;
    }

    const move = this.computeBeatMove();
    if (move) {
      this.applyBeatVelocity(move.angle, move.speedMult);
      return;
    }

    if (this.alwaysAggressive && this.target) {
      const move = this.computeHuntMove();
      this.applyBeatVelocity(move.angle, move.speedMult);
    }
  }

  setDownbeatOnlyShots(enabled: boolean): this {
    this.downbeatOnlyShots = enabled;
    return this;
  }

  setBarCharge(enabled: boolean): this {
    this.barChargeEnabled = enabled;
    return this;
  }

  get enemyType(): EnemyType {
    return this.behavior;
  }

  /** Called each beat — movement and shooting sync to tempo */
  onBeat(event: BeatEvent): void {
    if (!this.active || !this.target?.active) return;

    if (this.behavior === 'mortar_handler') {
      this.onBeatMortarHandler(event);
      return;
    }

    if (this.behavior === 'ceo') {
      this.onBeatCeo(event);
      return;
    }

    if (this.behavior === 'vehicle') {
      this.onBeatVehicle(event);
      return;
    }

    if (event.isDownbeat) {
      this.downbeatCounter += 1;
      if (this.barChargeEnabled && (this.behavior === 'chase' || this.behavior === 'runner')) {
        if (this.downbeatCounter % 4 === 0) {
          const angle = Phaser.Math.Angle.Between(this.x, this.y, this.target.x, this.target.y);
          this.applyBeatVelocity(angle, 2.4);
          this.setTint(COLORS.neonYellow);
          this.scene.time.delayedCall(120, () => this.updateTint());
        }
      }
    }

    this.pulseScale(event.isDownbeat);

    if (this.behavior === 'shooter') {
      const inFormation = this.applyWaveFormationBeat(event);
      this.tryShootOnBeat(event);
      if (!inFormation) this.onBeatShooterMove(event);
      return;
    }

    if (this.applyWaveFormationBeat(event)) return;

    const move = this.computeBeatMove(event);
    if (move) {
      this.applyBeatVelocity(move.angle, move.speedMult);
    } else {
      this.setVelocity(0, 0);
    }
  }

  private isHunting(): boolean {
    if (this.alwaysAggressive) return true;
    if (!this.alert) return false;
    return (
      this.behavior === 'chase' ||
      this.behavior === 'runner' ||
      this.behavior === 'tank' ||
      this.behavior === 'mortar_handler' ||
      this.behavior === 'guard'
    );
  }

  /** Lead the player based on their current velocity */
  private getLeadTarget(leadFactor = 0.4): { x: number; y: number } {
    if (!this.target) return { x: 0, y: 0 };
    const effectiveLead = leadFactor * this.aiSmartness;
    const body = this.target.body as Phaser.Physics.Arcade.Body | null;
    const beatMs = this.beatSystem?.beatIntervalMs ?? 500;
    const leadSec = (beatMs * effectiveLead) / 1000;
    const vx = body?.velocity.x ?? 0;
    const vy = body?.velocity.y ?? 0;
    return {
      x: this.target.x + vx * leadSec,
      y: this.target.y + vy * leadSec,
    };
  }

  private computeMicroDrift(): { vx: number; vy: number } | null {
    if (this.hasActiveWaveFormation()) return null;
    if (!this.target?.active || this.aiSmartness < 0.08) return null;
    if (this.behavior === 'mortar_handler') return null;
    if (this.behavior === 'ceo') return null;
    if (this.behavior === 'vehicle') return null;

    const engaged = this.behavior === 'shooter'
      ? (this.alert || this.alwaysAggressive)
      : this.isHunting();
    if (!engaged) return null;

    const s = this.aiSmartness;
    const lead = this.getLeadTarget(0.25);
    let angle = Phaser.Math.Angle.Between(this.x, this.y, lead.x, lead.y);

    if (this.behavior === 'runner') {
      angle += this.flankSign * 0.35 * s;
    } else if (this.behavior === 'chase' || this.behavior === 'guard') {
      angle += this.flankSign * 0.22 * s;
    } else if (this.behavior === 'shooter') {
      const dist = Phaser.Math.Distance.Between(this.x, this.y, lead.x, lead.y);
      if (dist < SHOOTER_MIN_RANGE) angle += Math.PI;
      else if (dist <= ENEMY_SHOOT_RANGE) angle += Math.PI / 2 * this.flankSign * s;
    }

    const microSpeed = this.moveSpeed * 0.24 * this.effectiveSpeedMult() * s;
    return {
      vx: Math.cos(angle) * microSpeed,
      vy: Math.sin(angle) * microSpeed,
    };
  }

  /** Between beats — stop drift, update cooldown, face target */
  update(_time: number, delta: number): void {
    if (!this.active || !this.target?.active) return;

    if (this.trainingDummy) {
      this.faceTarget();
      this.setVelocity(0, 0);
      this.updateTint();
      return;
    }

    if (this.behavior === 'mortar_handler') {
      this.alert = true;
      this.updateTint();
      this.faceTarget();
      this.setVelocity(0, 0);
      return;
    }

    if (this.behavior === 'ceo') {
      this.updateTint();
      if (!this.fleeing) {
        this.faceAwayFromTarget();
        this.setVelocity(0, 0);
      }
      return;
    }

    if (this.behavior === 'vehicle') {
      this.updateVehicle(delta);
      return;
    }

    this.shootCooldown = Math.max(0, this.shootCooldown - delta);

    const distSq = Phaser.Math.Distance.Squared(
      this.x,
      this.y,
      this.target.x,
      this.target.y,
    );

    this.alert = this.alwaysAggressive || distSq < ENEMY_VISION_RANGE * ENEMY_VISION_RANGE;
    this.updateTint();
    this.faceTarget();

    if (this.scene.time.now >= this.beatMoveUntil) {
      const drift = this.computeMicroDrift();
      if (drift) this.setVelocity(drift.vx, drift.vy);
      else this.setVelocity(0, 0);
    }
  }

  private pulseScale(isDownbeat: boolean): void {
    const trance = getTranceFxRuntime();
    if (!trance.enemyPulse) return;

    const bump = (isDownbeat ? 1.22 : 1.1) * (0.85 + trance.intensity * 0.15);
    this.scene.tweens.add({
      targets: this,
      scaleX: this.baseScaleX * bump,
      scaleY: this.baseScaleY * bump,
      duration: isDownbeat ? 90 : 60,
      yoyo: true,
      ease: 'Sine.easeOut',
    });

    // Brief silhouette brighten — reads as beat-locked outline without a stroke shader.
    const silhouette = isDownbeat ? 0xffffff : 0xddffff;
    this.setTint(silhouette);
    this.scene.time.delayedCall(isDownbeat ? 70 : 45, () => {
      if (this.active) this.updateTint();
    });
  }

  private onBeatCeo(event: BeatEvent): void {
    if (this.fleeing) return;
    this.pulseScale(event.isDownbeat);
    this.faceAwayFromTarget();
    this.setVelocity(0, 0);
  }

  /** Stationary emplacement — recoil pulse on beat, always faces the player. */
  private onBeatMortarHandler(event: BeatEvent): void {
    this.pulseScale(event.isDownbeat);
    this.faceTarget();
    this.setVelocity(0, 0);
  }

  private computeBeatMove(event?: BeatEvent): { angle: number; speedMult: number } | null {
    if (!this.target) return null;

    if (this.behavior === 'patrol' && this.patrolPath.length > 0) {
      const waypoint = this.patrolPath[this.patrolIndex];
      const dist = Phaser.Math.Distance.Between(this.x, this.y, waypoint.x, waypoint.y);
      if (dist < 10) {
        this.patrolIndex = (this.patrolIndex + 1) % this.patrolPath.length;
        return this.computeBeatMove(event);
      }
      return {
        angle: Phaser.Math.Angle.Between(this.x, this.y, waypoint.x, waypoint.y),
        speedMult: 0.65,
      };
    }

    if (this.behavior === 'guard' && !this.alert && !this.alwaysAggressive) return null;

    if (this.isHunting()) {
      return this.computeHuntMove(event);
    }

    return null;
  }

  private computeHuntMove(event?: BeatEvent): { angle: number; speedMult: number } {
    const s = this.aiSmartness;
    const lead = this.getLeadTarget(0.42);
    const dist = Phaser.Math.Distance.Between(this.x, this.y, lead.x, lead.y);
    let angle = Phaser.Math.Angle.Between(this.x, this.y, lead.x, lead.y);
    let speedMult = 1;

    switch (this.behavior) {
      case 'runner':
        if (s > 0.05) {
          this.strafePhase++;
          angle += this.flankSign * (0.5 + (this.strafePhase % 2) * 0.2) * s;
        }
        speedMult = 1.1 + 0.18 * s;
        if (event?.isDownbeat) speedMult *= 1 + 0.18 * s;
        break;
      case 'tank':
        speedMult = event?.isDownbeat && dist > 70 ? 1.15 + 0.2 * s : 0.82 + 0.08 * (1 - s);
        break;
      case 'chase':
        angle += this.flankSign * 0.48 * s;
        speedMult = 0.95 + 0.13 * s;
        break;
      case 'guard':
        angle += this.flankSign * 0.32 * s;
        speedMult = 0.92 + 0.08 * s;
        break;
      default:
        angle += this.flankSign * 0.38 * s;
        speedMult = 1;
    }

    // Non-tanks back off when crowding the player; runners dive in harder (smart only)
    if (dist < 52) {
      if (this.behavior === 'runner' && s > 0.2) {
        speedMult *= 1.15;
      } else if (this.behavior !== 'tank' && s > 0.15) {
        angle += Math.PI;
        speedMult *= 0.7;
      }
    } else if (dist > 420 && this.behavior !== 'tank') {
      speedMult *= 1 + 0.12 * s;
    }

    if (event?.isDownbeat && this.behavior !== 'runner') {
      speedMult *= 1 + 0.1 * s;
    }

    return { angle, speedMult };
  }

  resetBeatMovement(): void {
    this.beatMoveUntil = 0;
    this.setVelocity(0, 0);
  }

  private applyBeatVelocity(angle: number, speedMult: number): void {
    const speed = this.moveSpeed * speedMult * BEAT_STEP_FACTOR * this.effectiveSpeedMult();
    this.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
    this.setRotation(angle);

    const beatMs = this.beatSystem?.beatIntervalMs ?? 500;
    this.beatMoveUntil = this.scene.time.now + beatMs * 0.82;
  }

  private tryShootOnBeat(event?: BeatEvent): void {
    if (!this.target || this.behavior !== 'shooter') return;
    if (this.downbeatOnlyShots && event && !event.isDownbeat) return;

    const lead = this.getLeadTarget(this.hasActiveWaveFormation() ? 0.15 : 0.55);
    const dist = Phaser.Math.Distance.Between(this.x, this.y, lead.x, lead.y);
    const distSq = dist * dist;
    const shootRangeSq = ENEMY_SHOOT_RANGE * ENEMY_SHOOT_RANGE;
    const aimAngle = Phaser.Math.Angle.Between(this.x, this.y, lead.x, lead.y);
    const inShootBand = distSq <= shootRangeSq && dist >= SHOOTER_MIN_RANGE * 0.85;

    this.setRotation(aimAngle);

    if (inShootBand && this.shootCooldown <= 0) {
      this.setTint(COLORS.neonYellow);
      this.fireAtTarget(aimAngle);
      this.shootCooldown = this.downbeatOnlyShots
        ? ENEMY_SHOOT_COOLDOWN_MS * 0.55
        : ENEMY_SHOOT_COOLDOWN_MS;
      this.scene.time.delayedCall(80, () => this.updateTint());
    }

    if (event?.isDownbeat && inShootBand) {
      this.scene.tweens.add({
        targets: this,
        alpha: 0.6,
        duration: 50,
        yoyo: true,
      });
    }
  }

  private onBeatShooterMove(event: BeatEvent): void {
    if (!this.target) return;

    const s = this.aiSmartness;
    const lead = this.getLeadTarget(0.55);
    const dist = Phaser.Math.Distance.Between(this.x, this.y, lead.x, lead.y);
    const distSq = dist * dist;
    const shootRangeSq = ENEMY_SHOOT_RANGE * ENEMY_SHOOT_RANGE;
    const aimAngle = Phaser.Math.Angle.Between(this.x, this.y, lead.x, lead.y);

    if (s < 0.15) {
      if (dist > ENEMY_SHOOT_RANGE) {
        this.applyBeatVelocity(aimAngle, 0.72);
      } else if (dist < SHOOTER_MIN_RANGE) {
        this.applyBeatVelocity(aimAngle + Math.PI, 0.88);
      } else {
        this.setVelocity(0, 0);
      }
    } else if (distSq > shootRangeSq) {
      this.applyBeatVelocity(aimAngle + this.flankSign * 0.3 * s, 0.72);
    } else if (dist < SHOOTER_MIN_RANGE) {
      this.applyBeatVelocity(aimAngle + Math.PI, 0.88);
    } else {
      this.strafePhase++;
      const strafeDir = (this.strafePhase % 2 === 0 ? 1 : -1) * this.flankSign;
      const strafeAngle = aimAngle + Math.PI / 2 * strafeDir * s;
      const towardIdeal = dist > SHOOTER_IDEAL_RANGE ? 0.25 : dist < SHOOTER_IDEAL_RANGE - 40 ? -0.2 : 0;
      this.applyBeatVelocity(
        strafeAngle + aimAngle * towardIdeal * 0.15 * s,
        (event.isDownbeat ? 0.62 : 0.52) * (0.85 + 0.15 * s),
      );
    }
  }

  private faceAwayFromTarget(): void {
    if (!this.target) return;
    const angle = Phaser.Math.Angle.Between(
      this.target.x,
      this.target.y,
      this.x,
      this.y,
    );
    this.setRotation(angle);
  }

  private faceTarget(): void {
    if (!this.target || this.behavior === 'patrol') return;
    const angle = Phaser.Math.Angle.Between(
      this.x,
      this.y,
      this.target.x,
      this.target.y,
    );
    if (
      this.behavior === 'shooter'
      || this.behavior === 'mortar_handler'
      || this.alert
      || this.alwaysAggressive
    ) {
      this.setRotation(angle);
    } else if (this.behavior === 'vehicle') {
      this.setVehicleFacing(angle);
    }
  }

  private updateTint(): void {
    if (this.behavior === 'mortar_handler') {
      this.setTint(COLORS.enemyMortar);
      return;
    }
    if (this.behavior === 'ceo') {
      this.setTint(COLORS.enemyCeo);
      return;
    }
    if (this.behavior === 'vehicle') {
      const tint = this.vehiclePhase === 'telegraph' && this.vehicleHornsPlayed >= 2
        ? COLORS.enemyAlert
        : this.vehiclePhase === 'charge'
          ? 0xff6644
          : COLORS.enemyVehicle;
      this.setTint(tint);
      return;
    }
    const base = Enemy.baseColor(this.behavior);
    this.setTint(this.alert ? COLORS.enemyAlert : base);
  }

  private static baseColor(type: EnemyType): number {
    switch (type) {
      case 'shooter': return COLORS.enemyShooter;
      case 'runner': return COLORS.enemyRunner;
      case 'tank': return COLORS.enemyTank;
      case 'mortar_handler': return COLORS.enemyMortar;
      case 'ceo': return COLORS.enemyCeo;
      case 'vehicle': return COLORS.enemyVehicle;
      default: return COLORS.enemy;
    }
  }

  private fireAtTarget(angle: number): void {
    if (!this.enemyBullets || !this.active) return;
    const bullet = this.enemyBullets.get(0, 0, enemyBulletTextureKey(this.scene)) as EnemyBullet | null;
    if (!bullet) return;

    const muzzleX = this.x + Math.cos(angle) * 14;
    const muzzleY = this.y + Math.sin(angle) * 14;
    bullet.fire(muzzleX, muzzleY, angle, this);
  }

  isVehicleCharging(): boolean {
    return this.behavior === 'vehicle' && this.vehiclePhase === 'charge';
  }

  private setVehicleFacing(angle: number): void {
    this.setRotation(angle + VEHICLE_SPRITE_ANGLE_OFFSET);
  }

  private rollVehicleChargeSpeed(): void {
    this.vehicleChargeSpeed = Phaser.Math.FloatBetween(VEHICLE_CHARGE_SPEED_MIN, VEHICLE_CHARGE_SPEED_MAX);
  }

  /** Oriented hitbox aligned with the car body during a charge. */
  private pointInVehicleChargeHitbox(px: number, py: number, pad = 0): boolean {
    const dx = px - this.x;
    const dy = py - this.y;
    const cos = Math.cos(-this.chargeAngle);
    const sin = Math.sin(-this.chargeAngle);
    const localX = dx * cos - dy * sin;
    const localY = dx * sin + dy * cos;
    const halfLen = VEHICLE_BODY_LENGTH * 0.5 + pad;
    const halfW = VEHICLE_BODY_WIDTH * 0.5 + pad;
    return Math.abs(localX) <= halfLen && Math.abs(localY) <= halfW;
  }

  /** Ram damage while charging — player overlap and other foes */
  processChargeCollisions(
    player: Phaser.Physics.Arcade.Sprite,
    enemies: Enemy[],
    onPlayerHit: () => void,
    onEnemyKilled: (enemy: Enemy, x: number, y: number) => void,
  ): void {
    if (!this.isVehicleCharging() || !this.active) return;

    if (!this.chargeHitTargets.has('player')) {
      if (this.pointInVehicleChargeHitbox(player.x, player.y, Enemy.VEHICLE_PLAYER_HIT_PAD)) {
        this.chargeHitTargets.add('player');
        onPlayerHit();
      }
    }

    for (const other of enemies) {
      if (other === this || !other.active || this.chargeHitTargets.has(other)) continue;
      const pad = other.behavior === 'vehicle'
        ? VEHICLE_BODY_WIDTH * 0.5
        : Enemy.VEHICLE_ENEMY_HIT_PAD;
      if (!this.pointInVehicleChargeHitbox(other.x, other.y, pad)) continue;

      this.chargeHitTargets.add(other);
      const ox = other.x;
      const oy = other.y;
      if (other.takeDamage(VEHICLE_CHARGE_DAMAGE)) {
        onEnemyKilled(other, ox, oy);
      }
    }
  }

  private onBeatVehicle(event: BeatEvent): void {
    if (this.vehiclePhase === 'charge' || this.vehiclePhase === 'recover') return;

    switch (this.vehiclePhase) {
      case 'idle':
        this.beginVehicleTelegraph();
        this.playVehicleHorn();
        this.vehicleHornsPlayed = 1;
        break;
      case 'telegraph':
        if (this.vehicleHornsPlayed < VEHICLE_HORN_COUNT) {
          this.playVehicleHorn();
          this.vehicleHornsPlayed++;
          if (this.vehicleHornsPlayed === 2) {
            this.showVehicleWarningLine();
          }
          this.flashVehicleWarning(event);
        } else {
          this.beginVehicleCharge();
        }
        break;
      default:
        break;
    }
  }

  private beginVehicleTelegraph(): void {
    if (!this.target?.active) return;
    this.rollVehicleChargeSpeed();
    const lead = this.getLeadTarget(0.6);
    this.chargeAngle = Phaser.Math.Angle.Between(this.x, this.y, lead.x, lead.y);
    this.setVehicleFacing(this.chargeAngle);
    this.setVelocity(0, 0);
    this.vehiclePhase = 'telegraph';
    this.pulseScale(true);
  }

  private beginVehicleCharge(): void {
    this.hideVehicleWarningLine();
    this.vehiclePhase = 'charge';
    this.vehicleHornsPlayed = 0;
    this.chargeTraveled = 0;
    this.chargeHitTargets.clear();

    const body = this.body as Phaser.Physics.Arcade.Body | null;
    body?.setImmovable(false);

    const speed = this.vehicleChargeSpeed * this.effectiveSpeedMult();
    this.setVelocity(Math.cos(this.chargeAngle) * speed, Math.sin(this.chargeAngle) * speed);
    this.setVehicleFacing(this.chargeAngle);
    this.pulseScale(true);
  }

  private endVehicleCharge(): void {
    if (this.vehiclePhase !== 'charge') return;

    this.stopVehicleHorn();
    this.setVelocity(0, 0);
    const body = this.body as Phaser.Physics.Arcade.Body | null;
    body?.setImmovable(true);
    this.vehiclePhase = 'recover';

    this.vehicleRecoverTimer?.remove(false);
    const beatMs = this.beatSystem?.beatIntervalMs ?? 500;
    this.vehicleRecoverTimer = this.scene.time.delayedCall(beatMs, () => {
      if (this.active && this.vehiclePhase === 'recover') {
        this.vehiclePhase = 'idle';
      }
    });
  }

  private updateVehicle(delta: number): void {
    if (!this.target?.active) return;
    this.updateTint();

    if (this.vehiclePhase === 'charge') {
      const body = this.body as Phaser.Physics.Arcade.Body | null;
      if (!body) return;
      const speed = this.vehicleChargeSpeed * this.effectiveSpeedMult();
      this.setVelocity(
        Math.cos(this.chargeAngle) * speed,
        Math.sin(this.chargeAngle) * speed,
      );
      const step = speed * (delta / 1000);
      this.chargeTraveled += step;
      this.setVehicleFacing(this.chargeAngle);

      if (
        this.chargeTraveled >= VEHICLE_CHARGE_DISTANCE
        || (this.chargeTraveled > 40 && (
          body.blocked.up
          || body.blocked.down
          || body.blocked.left
          || body.blocked.right
        ))
      ) {
        this.endVehicleCharge();
      }
      return;
    }

    this.setVelocity(0, 0);

    const body = this.body as Phaser.Physics.Arcade.Body | null;
    body?.updateFromGameObject();

    if (this.vehiclePhase === 'telegraph') {
      this.setVehicleFacing(this.chargeAngle);
      this.redrawVehicleWarningZone(this.warningAlpha);
    } else if (this.vehiclePhase === 'idle') {
      this.faceTarget();
    }
  }

  private playVehicleHorn(): void {
    if (this.isGameplaySuspended?.()) return;
    if (!this.scene.cache.audio.exists(VEHICLE_HORN_SFX_KEY)) return;
    this.scene.sound.play(VEHICLE_HORN_SFX_KEY, {
      volume: effectiveVolume(0.36, getSettings()),
    });
  }

  private redrawVehicleWarningZone(alpha: number): void {
    if (!this.warningZone?.active) return;
    const g = this.warningZone;
    g.setPosition(this.x, this.y);
    g.setRotation(this.chargeAngle);
    g.clear();

    const halfLen = VEHICLE_BODY_LENGTH * 0.5;
    const halfW = VEHICLE_BODY_WIDTH * 0.5;
    const back = -halfLen;
    const length = halfLen + VEHICLE_CHARGE_DISTANCE + halfLen;

    g.fillStyle(0xff1111, alpha * 0.42);
    g.fillRect(back, -halfW, length, halfW * 2);

    g.lineStyle(2, COLORS.enemyAlert, Math.min(1, alpha * 0.95));
    g.strokeRect(back, -halfW, length, halfW * 2);

    this.warningAlpha = alpha;
  }

  private showVehicleWarningLine(): void {
    this.hideVehicleWarningLine();
    const g = this.scene.add.graphics();
    g.setDepth(5);
    this.warningZone = g;
    this.warningAlpha = 0.28;
    this.redrawVehicleWarningZone(this.warningAlpha);
  }

  private hideVehicleWarningLine(): void {
    this.warningFlashTween?.stop();
    this.warningFlashTween = undefined;
    this.warningZone?.destroy();
    this.warningZone = undefined;
  }

  private flashVehicleWarning(event: BeatEvent): void {
    if (!this.warningZone?.active) return;
    const peak = event.isDownbeat ? 0.72 : 0.52;
    this.warningFlashTween?.stop();
    this.redrawVehicleWarningZone(peak);
    const flashTarget = { a: peak };
    this.warningFlashTween = this.scene.tweens.add({
      targets: flashTarget,
      a: 0.14,
      duration: event.isDownbeat ? 160 : 100,
      ease: 'Sine.easeOut',
      onUpdate: () => {
        if (this.warningZone?.active) this.redrawVehicleWarningZone(flashTarget.a);
      },
    });
  }

  kill(): void {
    if (!this.active) return;
    this.deactivateEnemy();
    this.onKilled?.();
  }

  /** Roguelike: remove far-off enemy without scoring a kill so it can respawn near the player */
  recycle(): void {
    if (!this.active) return;
    this.deactivateEnemy();
  }

  private deactivateEnemy(): void {
    this.fleeTween?.stop();
    this.fleeTween = undefined;
    this.fleeing = false;
    this.vehicleRecoverTimer?.remove(false);
    this.vehicleRecoverTimer = undefined;
    this.stopVehicleHorn();
    this.hideVehicleWarningLine();
    this.vehiclePhase = 'idle';
    this.vehicleHornsPlayed = 0;
    this.setActive(false);
    this.setVisible(false);
    this.setVelocity(0, 0);
    if (this.body) this.body.enable = false;
  }
}
