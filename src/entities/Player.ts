import {
  COLORS,
  BULLET_SPEED,
  PLAYER_MAX_HEALTH,
  GRENADE_BASE_COOLDOWN_BEATS,
  GRENADE_BASE_RADIUS,
  GRENADE_THROW_SPEED,
  DASH_COOLDOWN_MS,
  DASH_SPEED,
  DASH_DURATION_MS,
  SURVIVOR_HIT_INVULN_MS,
  VAMPIRIC_HEAL_COOLDOWN_MS,
  MELEE_HALF_BEAT_SUBDIVISIONS,
  MELEE_BASE_DAMAGE,
  MELEE_RANGE,
  RAILGUN_BULLET_TINT,
  RAILGUN_MAX_CHARGE_BARS,
  RAIL_NIGHTCORE_CHARGE_RATE,
  RAIL_BEAM_HOMING_FRAC,
  clampRailgunBars,
  railgunBeamLengthForBars,
  railgunLaserLengthForBars,
} from '../config/GameConfig';
import { getReloadMissStreak, getWeaponRhythmPenalties } from '../core/DifficultyConfig';
import { PauseAwareDeadline } from '../core/PauseAwareDeadline';
import type { BeatSystem } from '../core/BeatSystem';
import {
  getKeyBindings,
  attachMovementKeys,
  refreshMovementKeys,
  isMouseButtonCode,
  bindingCodeMatchesPointer,
  type MovementKeyGroup,
} from '../core/ControlBindings';
import { loadSettings } from '../core/GameSettings';
import { ComboTracker } from '../core/ComboTracker';
import type { EffectsManager } from '../core/EffectsManager';
import type { RhythmGate } from '../core/RhythmGate';
import type { SfxManager } from '../core/SfxManager';
import type { TutorialInputLocks } from '../config/TutorialConfig';
import type { PlayerUpgrades } from '../systems/PlayerUpgrades';
import type { RhythmResult } from '../types';
import { CHARACTER_DISPLAY_SIZE, KENNEY } from '../config/KenneyAssets';
import { kenneyAssetsReady } from '../utils/KenneyLoader';
import { bulletTextureKey } from '../utils/TextureFactory';
import { aimSpriteAt, getPointerWorld } from '../utils/AimHelper';
import { resolveAutoAimTarget, type AutoAimResult } from '../utils/AutoAim';
import { grenadeTextureKey } from '../utils/TextureFactory';
import { getCosmeticLoadout, getPlayerCosmeticColor, type CosmeticTrailId } from '../systems/CosmeticStore';
import {
  cosmeticBloomFromStreak,
  trailAlphaScale,
  trailScaleBoost,
  trailSpawnIntervalMs,
} from '../systems/CosmeticBloom';
import { Bullet } from './Bullet';
import { Grenade } from './Grenade';
import type { Enemy } from './Enemy';

export interface MeleeSwingEvent {
  angle: number;
  quality: Exclude<RhythmResult, 'miss'>;
  multiplier: number;
  damage: number;
  range: number;
}

export class Player extends Phaser.Physics.Arcade.Sprite {
  private cursors: Phaser.Types.Input.Keyboard.CursorKeys;
  private moveKeys!: MovementKeyGroup;
  private bullets: Phaser.Physics.Arcade.Group;
  private grenades?: Phaser.Physics.Arcade.Group;
  private onGrenadeExplode?: (x: number, y: number, radius: number) => void;
  private lastGrenadeThrowElapsedMs = -1;
  private lastShootBeatIndex = -1;
  private lastMeleeBeatIndex = -1;
  private lastDashAt = -9999;
  private dashUntil = 0;
  private dashVx = 0;
  private dashVy = 0;
  private dashAngle = 0;
  private dashStrikerHit = new Set<Enemy>();
  private hitInvulnUntil = 0;
  private spaceKey!: Phaser.Input.Keyboard.Key;
  private meleeKey?: Phaser.Input.Keyboard.Key;
  private meleeBinding = getKeyBindings(loadSettings()).melee;
  private shootKey?: Phaser.Input.Keyboard.Key;
  private shootAltKey?: Phaser.Input.Keyboard.Key;
  private grenadeKey?: Phaser.Input.Keyboard.Key;
  private reloadKey?: Phaser.Input.Keyboard.Key;
  private shootBinding = getKeyBindings(loadSettings()).shoot;
  private shootAltBinding = getKeyBindings(loadSettings()).shootAlt;
  private grenadeBinding = getKeyBindings(loadSettings()).grenade;
  private railgunHoldStartElapsed = -1;
  private railgunWasArmed = false;
  private railgunHolding = false;
  private railgunLaser?: Phaser.GameObjects.Graphics;
  /** Completed bars locked in for the next rail shot (1–max). */
  private pendingRailgunBars = 1;
  private lastRailgunChargeTier = 0;
  private lastRailgunAutoFireQuarter = -1;
  /** Smoothed aim/charge for the charge laser — kills side flicker. */
  private railgunLaserAim = 0;
  private railgunLaserAimReady = false;
  private railgunLaserDisplayCharge = 0;
  private enemyAimTargets?: () => readonly Enemy[];
  private autoAimLock?: Enemy;
  private autoAimLockUntil = 0;
  private autoAimCacheFrame = -1;
  private autoAimCached?: AutoAimResult | null;
  private beatSystem: BeatSystem;
  private rhythmGate: RhythmGate;
  private effects: EffectsManager;
  private sfx: SfxManager;
  private upgrades?: PlayerUpgrades;
  health = PLAYER_MAX_HEALTH;
  maxHealth = PLAYER_MAX_HEALTH;
  onDeath?: () => void;
  onKill?: () => void;
  onHealthChanged?: () => void;
  onDamaged?: () => void;
  onShieldBlock?: () => void;
  /** Survivor meta regen shield — return true to block damage. */
  onPreDamageBlock?: () => boolean;
  /** Compensates world slow (bullet time). */
  getMoveSpeedMult?: () => number;
  getBulletSpeedMult?: () => number;
  onComboChanged?: () => void;
  onRhythmHit?: (result: RhythmResult) => void;
  onMeleeSwing?: (swing: MeleeSwingEvent) => void;
  /** On-beat shot — may trigger rapid-fire burst. */
  onPerfectShot?: () => void;
  /** Fired when a rhythm-valid shot leaves the barrel (tutorial / stats). */
  onShootFired?: () => void;
  /** Railgun Ion Wake — scene spawns a lingering damage corridor. */
  onRailIonTrail?: (payload: {
    x: number;
    y: number;
    angle: number;
    length: number;
    damage: number;
    durationMs: number;
    onBeat: boolean;
  }) => void;
  /** Network sync — one shot payload per rhythm-valid volley. */
  onNetworkShot?: (payload: {
    x: number;
    y: number;
    angle: number;
    onBeat: boolean;
    vx: number;
    vy: number;
  }) => void;
  /** Scene reports whether Nightcore burst is currently active. */
  isRapidFireActive?: () => boolean;
  onDashUsed?: () => void;
  onGrenadeThrown?: () => void;
  readonly comboTracker = new ComboTracker();
  private combatInputEnabled = true;
  private shieldUntil = 0;
  private adminGodMode = false;
  private consecutiveShootMisses = 0;
  private lastMissMercyAt = -99999;
  private lastTrailSpawnAt = 0;
  private trailStyle: CosmeticTrailId = 'none';
  private consecutiveMeleeMisses = 0;
  /** True during the post-fatal slow-mo sting — still a valid AI target, but immune. */
  private dying = false;
  private needsReload = false;
  private tutorialLocks: TutorialInputLocks | null = null;
  /** PvP duel — tag outgoing bullets for friendly-fire filtering. */
  duelBulletOwner?: 'local' | 'remote';

  setTutorialLocks(locks: TutorialInputLocks | null): void {
    this.tutorialLocks = locks;
  }

  private tutorialAllows(action: keyof TutorialInputLocks): boolean {
    if (!this.tutorialLocks) return true;
    return this.tutorialLocks[action];
  }

  setCombatInputEnabled(enabled: boolean): void {
    this.combatInputEnabled = enabled;
  }

  refreshKeyBindings(): void {
    const kb = this.scene.input.keyboard;
    if (!kb) return;
    const settings = loadSettings();
    const bindings = getKeyBindings(settings);
    kb.removeKey(this.spaceKey);
    if (this.meleeKey) kb.removeKey(this.meleeKey);
    if (this.shootKey) kb.removeKey(this.shootKey);
    if (this.shootAltKey) kb.removeKey(this.shootAltKey);
    if (this.grenadeKey) kb.removeKey(this.grenadeKey);
    if (this.reloadKey) kb.removeKey(this.reloadKey);
    this.moveKeys = refreshMovementKeys(kb, this.moveKeys, settings);
    this.spaceKey = kb.addKey(bindings.dash);
    this.meleeBinding = bindings.melee;
    this.meleeKey = isMouseButtonCode(bindings.melee) ? undefined : kb.addKey(bindings.melee);
    this.shootBinding = bindings.shoot;
    this.shootAltBinding = bindings.shootAlt;
    this.grenadeBinding = bindings.grenade;
    this.shootKey = isMouseButtonCode(bindings.shoot) ? undefined : kb.addKey(bindings.shoot);
    this.shootAltKey = isMouseButtonCode(bindings.shootAlt) ? undefined : kb.addKey(bindings.shootAlt);
    this.grenadeKey = isMouseButtonCode(bindings.grenade) ? undefined : kb.addKey(bindings.grenade);
    this.reloadKey = isMouseButtonCode(bindings.reload) ? undefined : kb.addKey(bindings.reload);
  }

  resetHitInvulnerability(): void {
    this.hitInvulnUntil = 0;
    this.setAlpha(1);
    this.scene.tweens.killTweensOf(this);
  }

  private readonly pointerDownHandler = (pointer: Phaser.Input.Pointer) => {
    if (!this.combatInputEnabled) return;
    if (isMouseButtonCode(this.shootBinding) && bindingCodeMatchesPointer(this.shootBinding, pointer)) {
      if (this.upgrades?.hasRailgun) {
        this.beginRailgunHold(this.scene.time.now);
        return;
      }
      this.tryShoot(pointer);
      return;
    }
    if (isMouseButtonCode(this.shootAltBinding) && bindingCodeMatchesPointer(this.shootAltBinding, pointer)) {
      if (this.upgrades?.hasRailgun) {
        this.beginRailgunHold(this.scene.time.now);
        return;
      }
      this.tryShoot(pointer);
      return;
    }
    if (isMouseButtonCode(this.meleeBinding) && bindingCodeMatchesPointer(this.meleeBinding, pointer)) {
      this.tryMelee();
      return;
    }
    if (isMouseButtonCode(this.grenadeBinding) && bindingCodeMatchesPointer(this.grenadeBinding, pointer)) {
      this.tryThrowGrenade();
    }
  };

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    beatSystem: BeatSystem,
    rhythmGate: RhythmGate,
    effects: EffectsManager,
    sfx: SfxManager,
    bullets: Phaser.Physics.Arcade.Group,
    upgrades?: PlayerUpgrades,
  ) {
    if (kenneyAssetsReady(scene)) {
      super(scene, x, y, KENNEY.atlas, KENNEY.playerFrame);
      this.setDisplaySize(CHARACTER_DISPLAY_SIZE.width, CHARACTER_DISPLAY_SIZE.height);
    } else {
      super(scene, x, y, 'player');
    }
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setCollideWorldBounds(false);
    this.setDepth(10);
    this.setOrigin(0.5, 0.55);
    this.setCircle(kenneyAssetsReady(scene) ? 14 : 10);
    if (this.body && 'setAllowRotation' in this.body) {
      (this.body as Phaser.Physics.Arcade.Body).setAllowRotation(true);
    }

    this.beatSystem = beatSystem;
    this.rhythmGate = rhythmGate;
    this.effects = effects;
    this.sfx = sfx;
    this.bullets = bullets;
    this.upgrades = upgrades;
    this.applyCosmeticBodyTint();

    if (upgrades) {
      this.maxHealth = upgrades.maxHealth;
      this.health = this.maxHealth;
    }

    const kb = scene.input.keyboard!;
    this.cursors = kb.createCursorKeys();
    this.moveKeys = attachMovementKeys(kb, loadSettings());
    const bindings = getKeyBindings(loadSettings());
    this.spaceKey = kb.addKey(bindings.dash);
    this.meleeBinding = bindings.melee;
    if (!isMouseButtonCode(bindings.melee)) {
      this.meleeKey = kb.addKey(bindings.melee);
    }
    this.shootBinding = bindings.shoot;
    this.shootAltBinding = bindings.shootAlt;
    this.grenadeBinding = bindings.grenade;
    if (!isMouseButtonCode(bindings.shoot)) {
      this.shootKey = kb.addKey(bindings.shoot);
    }
    if (!isMouseButtonCode(bindings.shootAlt)) {
      this.shootAltKey = kb.addKey(bindings.shootAlt);
    }
    if (!isMouseButtonCode(bindings.grenade)) {
      this.grenadeKey = kb.addKey(bindings.grenade);
    }
    if (!isMouseButtonCode(bindings.reload)) {
      this.reloadKey = kb.addKey(bindings.reload);
    }

    scene.input?.on('pointerdown', this.pointerDownHandler);
    scene.input?.mouse?.disableContextMenu();
    scene.events.once('shutdown', () => {
      scene.input?.off('pointerdown', this.pointerDownHandler);
      this.destroyRailgunLaser();
    });
  }

  configureGrenades(
    grenades: Phaser.Physics.Arcade.Group,
    onExplode: (x: number, y: number, radius: number) => void,
  ): void {
    this.grenades = grenades;
    this.onGrenadeExplode = onExplode;
    this.lastGrenadeThrowElapsedMs = -1;

    for (const child of grenades.getChildren()) {
      (child as Grenade).onExplode = onExplode;
    }
  }

  /** Live enemy list for God Eye auto-aim (configured by gameplay scenes). */
  setEnemyAimTargets(provider: () => readonly Enemy[]): void {
    this.enemyAimTargets = provider;
  }

  private resolveAutoAim(): AutoAimResult | null {
    if (!this.upgrades?.hasAutoAim || !this.enemyAimTargets) return null;

    const frame = this.scene.game.loop.frame;
    if (this.autoAimCacheFrame === frame) {
      return this.autoAimCached ?? null;
    }
    this.autoAimCacheFrame = frame;

    const body = this.body as Phaser.Physics.Arcade.Body | undefined;
    const resolved = resolveAutoAimTarget({
      enemies: this.enemyAimTargets(),
      fromX: this.x,
      fromY: this.y,
      playerVx: body?.velocity.x ?? 0,
      playerVy: body?.velocity.y ?? 0,
      bulletSpeed: BULLET_SPEED * (this.upgrades.bulletSpeedMult ?? 1),
      lockedEnemy: this.autoAimLock,
      lockUntilMs: this.autoAimLockUntil,
      nowMs: this.scene.time.now,
    });

    if (!resolved) {
      this.autoAimLock = undefined;
      this.autoAimLockUntil = 0;
      this.autoAimCached = null;
      return null;
    }

    this.autoAimLock = resolved.enemy;
    this.autoAimLockUntil = resolved.lockUntilMs;
    this.autoAimCached = resolved;
    return resolved;
  }

  /** Lead point for shots — ahead of moving targets. */
  getAutoAimWorldPoint(): { x: number; y: number } | null {
    const resolved = this.resolveAutoAim();
    if (!resolved) return null;
    return { x: resolved.x, y: resolved.y };
  }

  /** Enemy center for the crosshair — sticks on the foe visually. */
  getAutoAimCrosshairPoint(): { x: number; y: number } | null {
    const resolved = this.resolveAutoAim();
    if (!resolved) return null;
    return { x: resolved.enemy.x, y: resolved.enemy.y };
  }

  private getAimWorld(): { x: number; y: number } {
    const locked = this.getAutoAimWorldPoint();
    if (locked) return locked;
    return getPointerWorld(this.scene);
  }

  private get dashEnabled(): boolean {
    return !this.upgrades || this.upgrades.hasDashUnlocked;
  }

  private get grenadeEnabled(): boolean {
    return !this.upgrades || this.upgrades.hasGrenadeUnlocked;
  }

  getGrenadeCooldownRemaining(nowMs: number = this.scene.time.now): number {
    if (!this.grenadeEnabled) return 999999;
    const cooldown = this.upgrades?.grenadeCooldownBeats ?? GRENADE_BASE_COOLDOWN_BEATS;
    return this.beatSystem.getGrenadeCooldownRemaining(
      this.lastGrenadeThrowElapsedMs,
      cooldown,
      nowMs,
    );
  }

  getDashCooldownRemaining(nowMs: number = this.scene.time.now): number {
    if (!this.dashEnabled) return 999999;
    const cd = this.upgrades?.dashCooldownMs ?? DASH_COOLDOWN_MS;
    return Math.max(0, cd - (nowMs - this.lastDashAt));
  }

  private get isDashing(): boolean {
    return this.dashUntil > 0 && this.scene.time.now < this.dashUntil;
  }

  get dashing(): boolean {
    return this.isDashing;
  }

  get hasDashUnlocked(): boolean {
    return this.dashEnabled;
  }

  get hasGrenadeUnlocked(): boolean {
    return this.grenadeEnabled;
  }

  /** Enemies already damaged this dash (for dash_striker) */
  markDashStrikerHit(enemy: Enemy): boolean {
    if (this.dashStrikerHit.has(enemy)) return false;
    this.dashStrikerHit.add(enemy);
    return true;
  }

  /** True during dash, shield, or post-hit i-frames — used by collision handlers */
  get invulnerable(): boolean {
    return this.dying || this.isDashing || this.hasActiveShield || this.scene.time.now < this.hitInvulnUntil;
  }

  get isDying(): boolean {
    return this.dying;
  }

  get hasActiveShield(): boolean {
    return this.scene.time.now < this.shieldUntil;
  }

  get shieldRemainingMs(): number {
    return Math.max(0, this.shieldUntil - this.scene.time.now);
  }

  grantShield(durationMs: number): void {
    this.shieldUntil = this.scene.time.now + durationMs;
  }

  setAdminGodMode(enabled: boolean): void {
    this.adminGodMode = enabled;
  }

  get isAdminGodMode(): boolean {
    return this.adminGodMode;
  }

  getComboMultiplier(): number {
    const base = this.comboTracker.multiplier;
    const bonus = this.upgrades?.metaComboMultBonus ?? 0;
    if (bonus <= 0) return base;
    return base + bonus;
  }

  getPerfectStreak(): number {
    return this.comboTracker.perfectStreak;
  }

  private notifyComboChanged(): void {
    this.onComboChanged?.();
  }

  private registerRhythmHit(result: RhythmResult): void {
    this.onRhythmHit?.(result);
    if (this.comboTracker.register(result)) {
      this.notifyComboChanged();
    }
  }

  setUpgrades(upgrades: PlayerUpgrades, options?: { preserveHealth?: boolean }): void {
    this.upgrades = upgrades;
    if (options?.preserveHealth) return;
    this.maxHealth = upgrades.maxHealth;
    this.health = Math.min(this.health, this.maxHealth);
  }

  private vampiricKillProgress = 0;
  private readonly vampiricCooldown = new PauseAwareDeadline();

  resetVampiricProgress(): void {
    this.vampiricKillProgress = 0;
    this.vampiricCooldown.clear();
  }

  pauseAbilityCooldowns(nowMs: number): void {
    this.vampiricCooldown.pause(nowMs);
  }

  resumeAbilityCooldowns(nowMs: number): void {
    this.vampiricCooldown.resume(nowMs);
  }

  getVampiricKillProgress(): number {
    return this.vampiricKillProgress;
  }

  getVampiricKillsRequired(): number {
    return this.upgrades?.vampiricKillsRequired ?? 10;
  }

  get hasVampiric(): boolean {
    return this.upgrades?.hasVampiric ?? false;
  }

  getVampiricCooldownRemaining(nowMs: number = this.scene.time.now): number {
    if (!this.upgrades?.hasVampiric) return 0;
    return this.vampiricCooldown.remaining(nowMs);
  }

  notifyKill(): void {
    this.tryVampiricHeal();
    this.onKill?.();
  }

  private tryVampiricHeal(): void {
    if (!this.upgrades?.hasVampiric || this.health >= this.maxHealth) return;

    const now = this.scene.time.now;
    if (this.vampiricCooldown.isActive(now)) return;

    const required = this.upgrades.vampiricKillsRequired;
    this.vampiricKillProgress++;
    if (this.vampiricKillProgress < required) return;

    this.vampiricKillProgress = 0;
    this.health = Math.min(this.health + 1, this.maxHealth);
    this.vampiricCooldown.set(now, VAMPIRIC_HEAL_COOLDOWN_MS);
    this.onHealthChanged?.();
  }

  get isReloadRequired(): boolean {
    return this.needsReload;
  }

  private beginRailgunHold(now: number): void {
    if (this.railgunHoldStartElapsed >= 0) return;
    this.railgunHoldStartElapsed = this.beatSystem.getElapsedMs(now);
    this.railgunWasArmed = false;
    this.railgunHolding = true;
    this.lastRailgunChargeTier = 0;
  }

  private isShootHeld(): boolean {
    const pointer = this.scene.input.activePointer;
    if (isMouseButtonCode(this.shootBinding) && bindingCodeMatchesPointer(this.shootBinding, pointer)) {
      return true;
    }
    if (isMouseButtonCode(this.shootAltBinding) && bindingCodeMatchesPointer(this.shootAltBinding, pointer)) {
      return true;
    }
    if (this.shootKey?.isDown) return true;
    if (this.shootAltKey?.isDown) return true;
    return false;
  }

  /** One beat-bar sweep = one quarter note at the song BPM. */
  private getRailgunBarMs(): number {
    return 60000 / Math.max(1, this.beatSystem.effectiveBpm);
  }

  /** Continuous 0–maxBars charge while holding. */
  private getRailgunCharge(now: number): number {
    if (this.railgunHoldStartElapsed < 0) return 0;
    const held = this.beatSystem.getElapsedMs(now) - this.railgunHoldStartElapsed;
    const maxBars = this.upgrades?.maxRailgunChargeBars ?? RAILGUN_MAX_CHARGE_BARS;
    // Nightcore already raises effectiveBpm; extra rate makes rail feel bursty with the mode.
    const rate = this.isRapidFireActive?.() ? RAIL_NIGHTCORE_CHARGE_RATE : 1;
    return Phaser.Math.Clamp((held * rate) / this.getRailgunBarMs(), 0, maxBars);
  }

  private clearRailgunHold(): void {
    this.railgunHoldStartElapsed = -1;
    this.railgunWasArmed = false;
    this.railgunHolding = false;
    this.lastRailgunChargeTier = 0;
    this.lastRailgunAutoFireQuarter = -1;
    this.rhythmGate.setRailgunCharge(0);
  }

  private destroyRailgunLaser(): void {
    this.railgunLaser?.destroy();
    this.railgunLaser = undefined;
    this.railgunLaserAimReady = false;
    this.railgunLaserDisplayCharge = 0;
  }

  private updateRailgunLaser(angle: number, charge: number): void {
    if (!this.upgrades?.hasRailgun || !this.active || !this.combatInputEnabled) {
      this.railgunLaser?.setVisible(false);
      this.railgunLaserAimReady = false;
      this.railgunLaserDisplayCharge = 0;
      return;
    }

    const holding = this.railgunHolding || this.railgunHoldStartElapsed >= 0;
    if (!holding) {
      this.railgunLaser?.setVisible(false);
      this.railgunLaserAimReady = false;
      this.railgunLaserDisplayCharge = 0;
      return;
    }

    if (!this.railgunLaser) {
      this.railgunLaser = this.scene.add.graphics().setDepth(9);
    }

    // Smooth aim so tiny pointer/auto-aim jitter doesn't whip the twin rails sideways.
    if (!this.railgunLaserAimReady) {
      this.railgunLaserAim = angle;
      this.railgunLaserAimReady = true;
    } else {
      this.railgunLaserAim = Phaser.Math.Angle.RotateTo(this.railgunLaserAim, angle, 0.28);
    }
    // Ease charge visually — Nightcore auto-pulse resets shouldn't flash the rails.
    const chargeLerp = charge < this.railgunLaserDisplayCharge ? 0.4 : 0.22;
    this.railgunLaserDisplayCharge = Phaser.Math.Linear(
      this.railgunLaserDisplayCharge,
      charge,
      chargeLerp,
    );

    const displayCharge = this.railgunLaserDisplayCharge;
    const drawAngle = this.railgunLaserAim;
    const tier = Math.floor(displayCharge);
    const armed = displayCharge >= 0.98;
    const maxBars = this.upgrades?.maxRailgunChargeBars ?? RAILGUN_MAX_CHARGE_BARS;
    const maxed = displayCharge >= maxBars - 0.02;
    const laserLen = railgunLaserLengthForBars(Math.max(displayCharge, 0.15), maxBars);
    const muzzle = 14;
    const startX = this.x + Math.cos(drawAngle) * muzzle;
    const startY = this.y + Math.sin(drawAngle) * muzzle;
    const endX = startX + Math.cos(drawAngle) * laserLen;
    const endY = startY + Math.sin(drawAngle) * laserLen;
    const perpX = Math.cos(drawAngle + Math.PI / 2);
    const perpY = Math.sin(drawAngle + Math.PI / 2);
    // Gap steps with completed bars only — avoids continuous sideways crawl/flicker.
    const railGap = 2.75 + tier * 1.1;
    const g = this.railgunLaser;
    g.clear();
    g.setVisible(true);

    const railColor = maxed ? 0xaaddff : armed ? 0x66aadd : 0x335577;
    const railAlpha = maxed ? 0.95 : armed ? 0.72 + tier * 0.06 : 0.4 + displayCharge * 0.2;
    const railWidth = 1.15 + tier * 0.3;

    // Stroke each rail separately — Phaser can drop a twin-subpath stroke intermittently.
    const strokeRail = (side: 1 | -1) => {
      g.lineStyle(railWidth, railColor, railAlpha);
      g.beginPath();
      g.moveTo(startX + perpX * railGap * side, startY + perpY * railGap * side);
      g.lineTo(endX + perpX * railGap * side, endY + perpY * railGap * side);
      g.strokePath();
    };
    strokeRail(1);
    strokeRail(-1);

    if (armed) {
      g.lineStyle(1.2 + tier * 0.35, maxed ? 0xffffff : 0xddf6ff, maxed ? 0.95 : 0.55 + tier * 0.12);
      g.beginPath();
      g.moveTo(startX, startY);
      g.lineTo(endX, endY);
      g.strokePath();
    }

    g.fillStyle(maxed ? 0xffffff : armed ? 0xccf0ff : 0x88ccff, maxed ? 1 : armed ? 0.9 : 0.4);
    g.fillCircle(endX, endY, armed ? 1.75 + tier * 0.5 : 1.4);

    if (tier >= 2) {
      g.lineStyle(1, maxed ? 0xffffff : 0x88ccff, 0.55);
      g.strokeCircle(endX, endY, 4 + Math.min(tier, 4));
    }
    if (tier >= 3) {
      g.lineStyle(1.25, 0xffffff, 0.7);
      g.strokeCircle(endX, endY, 8);
    }
  }

  /** Release after at least one full bar — fire only if the release lands on tempo. */
  private tryRailgunRelease(now: number): void {
    if (this.railgunHoldStartElapsed < 0) return;

    const charge = this.getRailgunCharge(now);
    const charged = this.railgunWasArmed || charge >= 1;
    const maxBars = this.upgrades?.maxRailgunChargeBars ?? RAILGUN_MAX_CHARGE_BARS;
    const bars = charged ? clampRailgunBars(charge, maxBars) : 0;
    this.clearRailgunHold();

    if (!charged || bars < 1) {
      this.registerRhythmHit('miss');
      this.applyShootJamPressure('miss');
      this.rhythmGate.showFeedback('miss', 'shot');
      return;
    }

    this.fireRailgunCharged(now, bars, true);
  }

  /**
   * Shared rail fire path.
   * `requireTiming` = player released (must land on beat). Nightcore auto-pulses pass false
   * and only call when already inside a beat window.
   */
  private fireRailgunCharged(now: number, bars: number, requireTiming: boolean): boolean {
    if (this.needsReload) {
      this.sfx.playJammed();
      this.rhythmGate.showJammedFeedback();
      return false;
    }

    const beatIndex = this.getShootBeatIndex(now, 1);
    if (beatIndex === this.lastShootBeatIndex) {
      if (requireTiming) {
        this.registerRhythmHit('miss');
        this.applyShootJamPressure('spam');
      }
      return false;
    }

    const check = this.checkShootRhythm(now, 1);
    if (requireTiming) {
      this.rhythmGate.showFeedback(check.result, 'shot');
      this.registerRhythmHit(check.result);
      this.lastShootBeatIndex = beatIndex;
      if (check.result === 'miss') {
        this.applyShootJamPressure('miss');
        return false;
      }
    } else {
      if (check.result === 'miss') return false;
      this.rhythmGate.showFeedback(check.result, 'shot');
      this.registerRhythmHit(check.result);
      this.lastShootBeatIndex = beatIndex;
    }

    this.consecutiveShootMisses = 0;
    this.softClearJamPressure();
    this.pendingRailgunBars = bars;
    this.fireOnBeat(check.result === 'perfect' ? 'perfect' : 'good');
    this.pendingRailgunBars = 1;
    return true;
  }

  /** Hold up to max bars to charge; release on-beat to fire. Nightcore auto-pulses while held. */
  private updateRailgunHold(now: number): void {
    if (!this.upgrades?.hasRailgun || !this.combatInputEnabled || !this.active || !this.tutorialAllows('shoot')) {
      if (this.railgunHolding) this.clearRailgunHold();
      return;
    }

    const held = this.isShootHeld();
    if (held) {
      if (this.railgunHoldStartElapsed < 0) this.beginRailgunHold(now);
      const charge = this.getRailgunCharge(now);
      if (charge >= 1) this.railgunWasArmed = true;
      this.railgunHolding = true;
      this.rhythmGate.setRailgunMaxBars(this.upgrades?.maxRailgunChargeBars ?? RAILGUN_MAX_CHARGE_BARS);
      this.rhythmGate.setRailgunCharge(charge);

      const tier = Math.floor(charge);
      if (tier > this.lastRailgunChargeTier && tier >= 1) {
        this.lastRailgunChargeTier = tier;
        this.setTint(tier >= 3 ? 0xffffff : 0x88ccff);
        this.scene.time.delayedCall(70, () => this.applyCosmeticBodyTint());
        this.scene.cameras.main.shake(40 + tier * 12, 0.002 + tier * 0.0015);
      }

      // Nightcore + Railgun: hold to charge, auto-fire each downbeat while ≥1 bar is ready.
      if (this.isRapidFireActive?.() && charge >= 1) {
        const q = this.beatSystem.getQuarterBeatIndex(now);
        if (q !== this.lastRailgunAutoFireQuarter) {
          const maxBars = this.upgrades.maxRailgunChargeBars;
          const bars = clampRailgunBars(charge, maxBars);
          if (this.fireRailgunCharged(now, bars, false)) {
            this.lastRailgunAutoFireQuarter = q;
            this.railgunHoldStartElapsed = this.beatSystem.getElapsedMs(now);
            this.railgunWasArmed = false;
            this.lastRailgunChargeTier = 0;
            this.rhythmGate.setRailgunCharge(0);
          }
        }
      }
      return;
    }

    if (this.railgunHolding || this.railgunHoldStartElapsed >= 0) {
      this.tryRailgunRelease(now);
    }
  }

  private tryShoot(_pointer: Phaser.Input.Pointer): void {
    if (!this.active || !this.tutorialAllows('shoot')) return;
    if (this.upgrades?.hasRailgun) {
      this.beginRailgunHold(this.scene.time.now);
      return;
    }

    const now = this.scene.time.now;

    if (this.needsReload) {
      this.sfx.playJammed();
      this.rhythmGate.showJammedFeedback();
      return;
    }

    const shootSubs = this.getShootSubdivisions();
    const beatIndex = this.getShootBeatIndex(now, shootSubs);

    if (beatIndex === this.lastShootBeatIndex) {
      this.registerRhythmHit('miss');
      this.applyShootJamPressure('spam');
      return;
    }

    const check = this.checkShootRhythm(now, shootSubs);
    this.rhythmGate.showFeedback(check.result, 'shot');
    this.registerRhythmHit(check.result);

    if (check.result === 'miss') {
      this.applyShootJamPressure('miss');
      return;
    }

    this.consecutiveShootMisses = 0;
    this.lastShootBeatIndex = beatIndex;
    this.softClearJamPressure();
    this.fireOnBeat(check.result);
  }

  /** Off-beat shots and extra clicks in the same rhythm slot both build toward a jam. */
  private applyShootJamPressure(kind: 'miss' | 'spam'): void {
    this.consecutiveShootMisses++;
    let jammed = this.consecutiveShootMisses >= this.getReloadMissLimit();

    if (jammed && this.upgrades?.hasMissSoftClear) {
      const now = this.scene.time.now;
      if (now - this.lastMissMercyAt > 20000) {
        this.lastMissMercyAt = now;
        this.consecutiveShootMisses = 0;
        jammed = false;
      }
    }

    if (kind === 'spam') {
      this.rhythmGate.showTooFastFeedback();
    }

    if (jammed) {
      this.needsReload = true;
      this.rhythmGate.setReloadJammed(true);
      this.sfx.playJammed();
      this.scene.cameras.main.shake(120, 0.008);
    } else if (kind === 'spam') {
      this.sfx.playReloadDeny();
      this.scene.cameras.main.shake(60, 0.004);
    } else {
      this.scene.cameras.main.shake(80, 0.004);
    }

    this.effects.missFeedback(this.x, this.y);
  }

  private softClearJamPressure(): void {
    if (!this.upgrades?.hasMissSoftClear) return;
    if (this.consecutiveShootMisses <= 0) return;
    this.consecutiveShootMisses = Math.max(0, this.consecutiveShootMisses - 1);
  }

  /** Off-beat / spammed melee builds toward self-damage (multi-HP modes only). */
  private applyMeleeMissPressure(kind: 'miss' | 'spam'): void {
    this.consecutiveMeleeMisses++;
    const strained = this.consecutiveMeleeMisses >= this.getMeleeMissLimit();

    if (kind === 'spam') {
      this.rhythmGate.showTooFastFeedback();
    }

    this.effects.meleeWhiff(this.x, this.y);
    this.sfx.playMeleeDeny();
    this.scene.cameras.main.shake(strained ? 120 : 50, strained ? 0.01 : 0.003);

    if (!strained) return;

    this.consecutiveMeleeMisses = 0;
    if (this.maxHealth <= PLAYER_MAX_HEALTH || this.adminGodMode) return;

    this.takeDamage(1);
    this.rhythmGate.showMeleeStrainFeedback();
  }

  private getMeleeMissLimit(): number {
    // Melee is higher throughput — use the tighter SMG-style jam threshold.
    return getReloadMissStreak(undefined, true);
  }

  private fireOnBeat(quality: 'good' | 'perfect'): void {
    const { x: worldX, y: worldY } = this.getAimWorld();
    const baseAngle = this.aimAt(worldX, worldY);
    this.fireVolley(baseAngle, quality);
    this.onShootFired?.();
    if (quality === 'perfect') {
      this.onPerfectShot?.();
    }
  }

  private getShootBeatIndex(nowMs: number, subdivisions: number): number {
    const elapsed = this.beatSystem.getElapsedMs(nowMs);
    const interval = 60000 / this.beatSystem.effectiveBpm / Math.max(1, subdivisions);
    return Math.floor(elapsed / interval);
  }

  /** Shooting rhythm grid — SMG upgrade and rapid-fire bursts can subdivide finer. */
  getRhythmPulseSubdivisions(): number {
    return this.getShootSubdivisions();
  }

  private getShootSubdivisions(): number {
    if (this.upgrades?.hasRailgun) return 1;
    const upgradeSubs = this.upgrades?.shootSubdivisions ?? 1;
    return Math.max(upgradeSubs, this.beatSystem.subdivisionsValue);
  }

  private checkShootRhythm(nowMs: number, subdivisions: number) {
    const pen = getWeaponRhythmPenalties(
      this.upgrades?.hasSmg ?? false,
      this.upgrades?.hasRailgun ?? false,
    );
    return this.beatSystem.checkInputAtSubdivisions(
      nowMs,
      subdivisions,
      pen.beatWindowMs,
      pen.perfectWindowMs,
    );
  }

  private getReloadMissLimit(): number {
    return getReloadMissStreak(
      undefined,
      this.upgrades?.hasSmg ?? false,
      this.upgrades?.missMercyBonus ?? 0,
    );
  }

  private tryGodEyeAutoShoot(now: number): void {
    if (this.needsReload) return;
    if (this.upgrades?.hasRailgun) return;
    const autoQuality = this.upgrades?.godEyeAutoShootQuality ?? 'none';
    if (autoQuality === 'none' || !this.combatInputEnabled || this.isDashing) return;
    if (!this.getAutoAimWorldPoint()) return;

    const shootSubs = this.getShootSubdivisions();
    const check = this.checkShootRhythm(now, shootSubs);
    if (autoQuality === 'perfect') {
      if (check.result !== 'perfect') return;
    } else if (check.result === 'miss') {
      return;
    }

    const beatIndex = this.getShootBeatIndex(now, shootSubs);
    if (beatIndex === this.lastShootBeatIndex) return;

    this.lastShootBeatIndex = beatIndex;
    this.rhythmGate.showFeedback(check.result, 'shot');
    this.registerRhythmHit(check.result);
    this.fireOnBeat(check.result === 'perfect' ? 'perfect' : 'good');
  }

  private tryMelee(): void {
    if (!this.active || this.isDashing || !this.tutorialAllows('melee')) return;

    const now = this.scene.time.now;
    const beatIndex = this.getShootBeatIndex(now, MELEE_HALF_BEAT_SUBDIVISIONS);

    if (beatIndex === this.lastMeleeBeatIndex) {
      this.registerRhythmHit('miss');
      this.applyMeleeMissPressure('spam');
      return;
    }

    const check = this.beatSystem.checkInputAtSubdivisions(now, MELEE_HALF_BEAT_SUBDIVISIONS);
    this.rhythmGate.showFeedback(check.result, 'melee');
    this.registerRhythmHit(check.result);

    if (check.result === 'miss') {
      this.applyMeleeMissPressure('miss');
      return;
    }

    this.consecutiveMeleeMisses = 0;
    this.lastMeleeBeatIndex = beatIndex;

    const { x: worldX, y: worldY } = this.getAimWorld();
    const angle = this.aimAt(worldX, worldY);
    const multiplier = this.getComboMultiplier();
    const base = MELEE_BASE_DAMAGE * (check.result === 'perfect' ? 1.5 : 1)
      + (this.upgrades?.meleeDamageBonus ?? 0);
    const damage = Math.max(1, Math.round(base * multiplier));
    const range = MELEE_RANGE * (this.upgrades?.meleeRangeMult ?? 1);

    this.sfx.playMelee(check.result);
    this.effects.meleeSwing(this.x, this.y, angle, check.result, multiplier);
    this.scene.cameras.main.shake(check.result === 'perfect' ? 70 : 45, check.result === 'perfect' ? 0.006 : 0.004);

    this.onMeleeSwing?.({
      angle,
      quality: check.result,
      multiplier,
      damage,
      range,
    });
  }

  private tryReload(): void {
    if (!this.active || !this.needsReload) return;

    const now = this.scene.time.now;
    const shootSubs = this.getShootSubdivisions();
    const check = this.checkShootRhythm(now, shootSubs);
    this.rhythmGate.showFeedback(check.result, 'reload');
    this.registerRhythmHit(check.result);

    if (check.result === 'miss') {
      this.effects.missFeedback(this.x, this.y);
      this.sfx.playReloadDeny();
      this.scene.cameras.main.shake(60, 0.003);
      return;
    }

    this.needsReload = false;
    this.consecutiveShootMisses = 0;
    this.rhythmGate.setReloadJammed(false);
    this.sfx.playReload();
    this.scene.cameras.main.shake(50, 0.004);
    this.setTint(COLORS.good);
    this.scene.time.delayedCall(100, () => {
      if (!this.needsReload) this.applyCosmeticBodyTint();
    });
  }

  private tryThrowGrenade(): void {
    if (!this.active || !this.grenades || !this.tutorialAllows('grenade')) return;

    if (!this.grenadeEnabled) {
      this.sfx.playGrenadeDeny();
      this.effects.missFeedback(this.x, this.y - 20);
      return;
    }

    const now = this.scene.time.now;
    if (this.getGrenadeCooldownRemaining(now) > 0) {
      this.sfx.playGrenadeDeny();
      this.effects.missFeedback(this.x, this.y - 20);
      return;
    }

    const { x: worldX, y: worldY } = this.getAimWorld();
    const baseAngle = Phaser.Math.Angle.Between(this.x, this.y, worldX, worldY);
    const radius = this.upgrades?.grenadeRadius ?? GRENADE_BASE_RADIUS;
    const salvo = this.upgrades?.grenadeSalvoCount ?? 1;

    for (let i = 0; i < salvo; i++) {
      const spread = salvo > 1 ? (i - (salvo - 1) / 2) * 0.18 : 0;
      const angle = baseAngle + spread;
      const grenade = this.grenades.get(this.x, this.y, grenadeTextureKey(this.scene)) as Grenade | null;
      if (!grenade) continue;

      grenade.onExplode = this.onGrenadeExplode;
      grenade.throw(this.x, this.y, angle, GRENADE_THROW_SPEED, radius);
    }

    this.lastGrenadeThrowElapsedMs = this.beatSystem.getElapsedMs(now);

    this.sfx.playGrenadeThrow();
    this.effects.bulletTrail(this.x, this.y, baseAngle, true);
    this.scene.cameras.main.shake(60, 0.003);
    this.onGrenadeThrown?.();
  }

  private tryDash(inputVx: number, inputVy: number): void {
    if (!this.active || this.isDashing || !this.tutorialAllows('dash')) return;

    if (!this.dashEnabled) {
      this.sfx.playDashDeny();
      return;
    }

    const now = this.scene.time.now;
    if (this.getDashCooldownRemaining(now) > 0) {
      this.sfx.playDashDeny();
      return;
    }

    let dx = inputVx;
    let dy = inputVy;
    let angle: number;

    if (dx === 0 && dy === 0) {
      const { x: worldX, y: worldY } = this.getAimWorld();
      angle = Phaser.Math.Angle.Between(this.x, this.y, worldX, worldY);
      dx = Math.cos(angle);
      dy = Math.sin(angle);
    } else {
      const len = Math.hypot(dx, dy);
      dx /= len;
      dy /= len;
      angle = Math.atan2(dy, dx);
    }

    const dashSpeed = this.upgrades?.dashSpeed ?? DASH_SPEED;
    const dashDuration = this.upgrades?.dashDurationMs ?? DASH_DURATION_MS;

    this.dashStrikerHit.clear();
    this.lastDashAt = now;
    this.dashUntil = now + dashDuration;
    this.dashAngle = angle;
    this.dashVx = dx * dashSpeed;
    this.dashVy = dy * dashSpeed;
    this.setTint(COLORS.neonCyan);

    this.sfx.playDash();
    this.effects.dashBurst(this.x, this.y, angle);
    this.scene.cameras.main.shake(40, 0.002);
    this.onDashUsed?.();
  }

  private endDash(): void {
    const slashCount = this.upgrades?.dashSlashCount ?? 0;
    const slashAngle = this.dashAngle;

    this.dashUntil = 0;
    this.dashVx = 0;
    this.dashVy = 0;
    this.applyCosmeticBodyTint();

    const ghostMs = this.upgrades?.dashGhostInvulnMs ?? 0;
    if (ghostMs > 0) {
      this.hitInvulnUntil = Math.max(this.hitInvulnUntil, this.scene.time.now + ghostMs);
      this.setAlpha(0.55);
      this.scene.tweens.add({
        targets: this,
        alpha: 1,
        duration: ghostMs,
        ease: 'Sine.easeOut',
      });
    }

    if (slashCount > 0) {
      this.fireDashSlash(slashAngle, slashCount);
    }
  }

  private fireDashSlash(angle: number, count: number): void {
    const speed = BULLET_SPEED * (this.upgrades?.bulletSpeedMult ?? 1) * (this.getBulletSpeedMult?.() ?? 1);
    const spread = Math.PI * 0.75;
    for (let i = 0; i < count; i++) {
      const t = count > 1 ? i / (count - 1) - 0.5 : 0;
      const bullet = this.bullets.get(this.x, this.y, bulletTextureKey(this.scene)) as Bullet | null;
      if (!bullet) continue;
      bullet.fire(angle + Math.PI + t * spread, speed, true, {
        pierce: this.upgrades?.pierceCount ?? 0,
        lifetimeMult: 0.7,
        homingStrength: (this.upgrades?.homingStrength ?? 0) * 0.5,
        ricochet: this.upgrades?.ricochetCount ?? 0,
        sizeMult: this.upgrades?.bulletSizeMult ?? 1,
        waveAmp: this.upgrades?.bulletWaveAmp ?? 0,
        helixAmp: this.upgrades?.bulletHelixAmp ?? 0,
        beatLunge: this.upgrades?.bulletBeatLunge ?? 0,
      });
    }
    this.effects.dashBurst(this.x, this.y, angle + Math.PI);
  }

  private fireVolley(baseAngle: number, result: 'perfect' | 'good'): void {
    const u = this.upgrades;
    const railgun = u?.hasRailgun ?? false;
    // Rail shots are single bolts — shotgun / double-barrel must not fan each fork.
    const pelletCount = railgun ? 1 : (u?.pelletCount ?? 1);
    const spread = railgun ? 0 : (u?.spreadRadians ?? 0.08);
    const parallel = railgun ? 1 : (u?.parallelShots ?? 1);
    const railBars = railgun ? clampRailgunBars(this.pendingRailgunBars, u!.maxRailgunChargeBars) : 1;
    const beamMult = u?.railBeamSpeedMult ?? 1;
    const speed = BULLET_SPEED * (u?.bulletSpeedMult ?? 1) * (this.getBulletSpeedMult?.() ?? 1) * beamMult;
    const lifetimeMult = (u?.bulletLifetimeMult ?? 1) * (u?.railBeamLifetimeMult ?? 1);
    const explosiveRadius = u?.explosiveRadius ?? 0;
    const onBeat = result === 'perfect';
    const canPierceWalls = (u?.hasWallPierce ?? false) || (u?.hasRailBeam ?? false);
    const seeker = Math.max(u?.homingStrength ?? 0, u?.godEyeHomingStrength ?? 0);
    // BoI-style: beam inherits a % of seeker turn instead of zeroing it.
    const homingStrength = u?.hasRailBeam ? seeker * RAIL_BEAM_HOMING_FRAC : seeker;
    const ricochet = u?.hasRailBeam ? 0 : (u?.ricochetCount ?? 0);
    const scatterLevel = railgun ? 0 : (u?.getLevel('scatter_round') ?? 0);
    const pierce = railgun ? u!.pierceForRailgunBars(railBars) : (u?.pierceCount ?? 0);
    const sizeMult = railgun ? u!.bulletSizeMultForRailgunBars(railBars) : (u?.bulletSizeMult ?? 1);
    const damageMult = railgun ? u!.railgunDamageScaleForBars(railBars) : 1;
    const railLaser = u?.hasRailBeam ?? false;
    // Range % from extended mag / meta lifetime — stretches the laser bolt.
    const beamRangeScale = railLaser
      ? Phaser.Math.Clamp(0.55 + (lifetimeMult / Math.max(0.01, u?.railBeamLifetimeMult || 1)) * 0.45, 0.6, 2.3)
      : 1;
    const waveAmp = railLaser ? 0 : (u?.bulletWaveAmp ?? 0);
    const helixAmp = railLaser ? 0 : (u?.bulletHelixAmp ?? 0);
    const beatLunge = railLaser ? 0 : (u?.bulletBeatLunge ?? 0);

    const bulletOpts = {
      pierce,
      lifetimeMult,
      explosiveRadius,
      canPierceWalls,
      homingStrength,
      ricochet,
      shotQuality: result,
      sizeMult,
      waveAmp,
      helixAmp,
      beatLunge,
      ...(railgun
        ? { tint: RAILGUN_BULLET_TINT, damageMult, railLaser, beamRangeScale }
        : {}),
    };

    const aimOffsets = railgun ? (u!.railForkAimOffsets(railBars)) : [0];
    const forked = aimOffsets.length > 1;

    for (const offset of aimOffsets) {
      const angle = baseAngle + offset;
      const isCenter = Math.abs(offset) < 0.001;
      // Split (no center): each rail is equal. Triple: center full, sides slightly weaker.
      const forkScale = !forked ? 1 : isCenter ? 1 : aimOffsets.some((o) => Math.abs(o) < 0.001) ? 0.72 : 0.88;
      const side = Math.sign(offset);
      const perpX = Math.cos(baseAngle + Math.PI / 2) * side * (forked ? 7 : 0);
      const perpY = Math.sin(baseAngle + Math.PI / 2) * side * (forked ? 7 : 0);
      const forkOpts = {
        ...bulletOpts,
        pierce: Math.max(0, Math.floor(pierce * forkScale)),
        sizeMult: sizeMult * (isCenter || !forked ? 1 : 0.9),
        damageMult: damageMult * forkScale,
      };
      this.emitVolley(
        angle,
        speed * (isCenter || !forked ? 1 : 0.96),
        onBeat,
        forkOpts,
        pelletCount,
        spread,
        parallel,
        scatterLevel,
        { x: perpX, y: perpY },
      );
    }

    if (u?.hasAkimbo && !railgun) {
      const mirrorAngle = baseAngle + Math.PI;
      this.emitVolley(
        mirrorAngle,
        speed,
        onBeat,
        bulletOpts,
        pelletCount + u.akimboBonusPellets,
        spread,
        parallel,
        scatterLevel,
      );
    }

    if (railgun && (u!.railIonLevel ?? 0) > 0) {
      const muzzleX = this.x + Math.cos(baseAngle) * 14;
      const muzzleY = this.y + Math.sin(baseAngle) * 14;
      const length = railgunBeamLengthForBars(railBars, u!.maxRailgunChargeBars) * (1.15 + railBars * 0.12);
      const forkCount = Math.max(1, aimOffsets.length);
      const baseDmg = Math.max(
        1,
        Math.round(u!.computeBulletDamage(onBeat) * damageMult * (u!.railIonDamageFrac || 0) / forkCount),
      );
      for (const offset of aimOffsets) {
        const angle = baseAngle + offset;
        this.onRailIonTrail?.({
          x: muzzleX,
          y: muzzleY,
          angle,
          length: length * (Math.abs(offset) < 0.001 ? 1 : 0.85),
          damage: baseDmg,
          durationMs: u!.railIonDurationMs,
          // DoT is off-beat so tempo-shield elites are not free farm.
          onBeat: false,
        });
      }
    }

    this.playShootFeedback(baseAngle, result, aimOffsets);
  }

  private emitVolley(
    baseAngle: number,
    speed: number,
    onBeat: boolean,
    bulletOpts: {
      pierce: number;
      lifetimeMult: number;
      explosiveRadius: number;
      canPierceWalls: boolean;
      homingStrength: number;
      ricochet: number;
      sizeMult?: number;
      waveAmp?: number;
      helixAmp?: number;
      beatLunge?: number;
      duelOwner?: 'local' | 'remote';
      tint?: number;
      shotQuality?: 'perfect' | 'good' | 'offbeat';
      damageMult?: number;
      railLaser?: boolean;
      beamRangeScale?: number;
    },
    pelletCount: number,
    spread: number,
    parallel: number,
    scatterLevel: number,
    spawnOffset?: { x: number; y: number },
  ): void {
    const blendPlayerVelocity = this.upgrades?.hasAutoAim
      ? this.getPlayerVelocity()
      : undefined;
    const ox = spawnOffset?.x ?? 0;
    const oy = spawnOffset?.y ?? 0;

    for (let p = 0; p < parallel; p++) {
      const parallelOffset = parallel > 1 ? (p - 0.5) * 0.12 : 0;
      for (let i = 0; i < pelletCount; i++) {
        const bullet = this.bullets.get(this.x + ox, this.y + oy, bulletTextureKey(this.scene)) as Bullet | null;
        if (!bullet) continue;

        const t = pelletCount > 1 ? i / (pelletCount - 1) - 0.5 : 0;
        const angle = baseAngle + t * spread + parallelOffset;
        bullet.fire(angle, speed, onBeat, { ...bulletOpts, blendPlayerVelocity, duelOwner: this.duelBulletOwner });
      }
    }

    if (scatterLevel > 0) {
      for (let s = 0; s < scatterLevel; s++) {
        const bullet = this.bullets.get(this.x + ox, this.y + oy, bulletTextureKey(this.scene)) as Bullet | null;
        if (!bullet) continue;
        const angle = baseAngle + Phaser.Math.FloatBetween(-0.4, 0.4);
        bullet.fire(angle, speed * 0.9, onBeat, { ...bulletOpts, blendPlayerVelocity, duelOwner: this.duelBulletOwner });
      }
    }
  }

  private getPlayerVelocity(): { x: number; y: number } {
    const body = this.body as Phaser.Physics.Arcade.Body | undefined;
    return { x: body?.velocity.x ?? 0, y: body?.velocity.y ?? 0 };
  }

  private playShootFeedback(angle: number, result: 'perfect' | 'good', forkOffsets: number[] = [0]): void {
    this.sfx.playShootOnBeat(result);

    const railgun = this.upgrades?.hasRailgun ?? false;
    const maxBars = this.upgrades?.maxRailgunChargeBars ?? RAILGUN_MAX_CHARGE_BARS;
    const railBars = railgun ? clampRailgunBars(this.pendingRailgunBars, maxBars) : 1;

    if (railgun) {
      const beamLen = railgunBeamLengthForBars(railBars, maxBars);
      for (const offset of forkOffsets) {
        const a = angle + offset;
        const muzzleX = this.x + Math.cos(a) * 14;
        const muzzleY = this.y + Math.sin(a) * 14;
        const side = Math.abs(offset) > 0.001;
        this.effects.railgunDischarge(
          muzzleX,
          muzzleY,
          a,
          beamLen * (side ? 0.82 : 1),
          result === 'perfect',
          side ? Math.max(1, railBars - 1) : railBars,
        );
        this.effects.bulletTrail(muzzleX, muzzleY, a, true);
      }
      this.effects.shootRecoil(this, angle);
      const body = this.body as Phaser.Physics.Arcade.Body | undefined;
      if (body) {
        const kick = 70 + railBars * 22;
        body.velocity.x -= Math.cos(angle) * kick;
        body.velocity.y -= Math.sin(angle) * kick;
      }
      this.scene.cameras.main.shake(
        (result === 'perfect' ? 100 : 80) + railBars * 18,
        (result === 'perfect' ? 0.01 : 0.008) + railBars * 0.0025,
      );
    } else {
      const muzzleX = this.x + Math.cos(angle) * 14;
      const muzzleY = this.y + Math.sin(angle) * 14;
      this.effects.muzzleFlash(muzzleX, muzzleY, angle, result);
      this.effects.bulletTrail(muzzleX, muzzleY, angle, result === 'perfect');
      this.effects.shootRecoil(this, angle);
      const shakeIntensity = result === 'perfect' ? 0.0025 : 0.002;
      this.scene.cameras.main.shake(50, shakeIntensity);
    }

    this.setTint(
      result === 'perfect'
        ? COLORS.perfect
        : railgun
          ? railBars >= 3
            ? 0xffffff
            : 0x88ccff
          : getPlayerCosmeticColor(),
    );
    this.scene.time.delayedCall(railgun ? 80 + railBars * 20 : 60, () => this.applyCosmeticBodyTint());

    const body = this.body as Phaser.Physics.Arcade.Body | undefined;
    this.onNetworkShot?.({
      x: this.x,
      y: this.y,
      angle,
      onBeat: result === 'perfect',
      vx: body?.velocity.x ?? 0,
      vy: body?.velocity.y ?? 0,
    });
  }

  update(): void {
    if (!this.active) return;
    if (this.dying) {
      this.setVelocity(0, 0);
      return;
    }

    const now = this.scene.time.now;

    if (this.dashUntil > 0 && now >= this.dashUntil) {
      this.endDash();
    }

    if (!this.combatInputEnabled) {
      if (!this.isDashing) this.setVelocity(0, 0);
      const { x: worldX, y: worldY } = this.getAimWorld();
      this.aimAt(worldX, worldY);
      this.railgunLaser?.setVisible(false);
      return;
    }

    let vx = 0;
    let vy = 0;

    if (this.cursors.left.isDown || this.moveKeys.left.isDown) vx -= 1;
    if (this.cursors.right.isDown || this.moveKeys.right.isDown) vx += 1;
    if (this.cursors.up.isDown || this.moveKeys.up.isDown) vy -= 1;
    if (this.cursors.down.isDown || this.moveKeys.down.isDown) vy += 1;

    if (Phaser.Input.Keyboard.JustDown(this.spaceKey)) {
      this.tryDash(vx, vy);
    }

    if (this.meleeKey && Phaser.Input.Keyboard.JustDown(this.meleeKey)) {
      this.tryMelee();
    }

    if (this.shootKey && Phaser.Input.Keyboard.JustDown(this.shootKey)) {
      if (this.upgrades?.hasRailgun) this.beginRailgunHold(this.scene.time.now);
      else this.tryShoot(this.scene.input.activePointer);
    }

    if (this.shootAltKey && Phaser.Input.Keyboard.JustDown(this.shootAltKey)) {
      if (this.upgrades?.hasRailgun) this.beginRailgunHold(this.scene.time.now);
      else this.tryShoot(this.scene.input.activePointer);
    }

    if (this.upgrades?.hasRailgun) {
      this.updateRailgunHold(this.scene.time.now);
    } else {
      this.railgunLaser?.setVisible(false);
    }

    if (this.grenadeKey && Phaser.Input.Keyboard.JustDown(this.grenadeKey)) {
      this.tryThrowGrenade();
    }

    if (this.reloadKey && Phaser.Input.Keyboard.JustDown(this.reloadKey)) {
      this.tryReload();
    }

    if (this.needsReload) {
      this.setTint(0xcc5533);
    }

    if (this.isDashing) {
      this.setVelocity(this.dashVx, this.dashVy);
      const { x: worldX, y: worldY } = this.getAimWorld();
      const dashAngle = this.aimAt(worldX, worldY);
      if (this.upgrades?.hasRailgun) {
        this.updateRailgunLaser(dashAngle, this.getRailgunCharge(now));
      }
      return;
    }

    if (vx !== 0 && vy !== 0) {
      vx *= 0.707;
      vy *= 0.707;
    }

    if (!this.tutorialAllows('move')) {
      vx = 0;
      vy = 0;
    }

    let speed = this.upgrades?.moveSpeed ?? 220;
    speed *= this.getMoveSpeedMult?.() ?? 1;
    if (this.upgrades && this.upgrades.getLevel('berserk') > 0 && this.health < this.maxHealth) {
      speed *= 1.25;
    }

    this.setVelocity(vx * speed, vy * speed);

    this.spawnCosmeticTrail(vx, vy, now);

    const { x: worldX, y: worldY } = this.getAimWorld();
    const aimAngle = this.aimAt(worldX, worldY);
    if (this.upgrades?.hasRailgun) {
      this.updateRailgunLaser(aimAngle, this.getRailgunCharge(now));
    } else {
      this.railgunLaser?.setVisible(false);
    }

    this.tryGodEyeAutoShoot(now);
  }

  private applyCosmeticBodyTint(): void {
    if (!this.active) return;
    if (this.needsReload) return;
    this.setTint(getPlayerCosmeticColor());
  }

  private spawnCosmeticTrail(vx: number, vy: number, now: number): void {
    this.trailStyle = getCosmeticLoadout().trail;
    if (this.trailStyle === 'none') return;
    if (Math.abs(vx) < 0.05 && Math.abs(vy) < 0.05) return;

    const bloom = cosmeticBloomFromStreak(this.comboTracker.perfectStreak);
    // Trails stay faint until a perfect streak builds — full bloom at high streak.
    if (bloom <= 0) return;
    const interval = trailSpawnIntervalMs(bloom);
    if (now - this.lastTrailSpawnAt < interval) return;
    this.lastTrailSpawnAt = now;

    let color: number = COLORS.neonCyan;
    let alpha = 0.35 * trailAlphaScale(bloom);
    if (this.trailStyle === 'ember') {
      color = 0xff6633;
      alpha = 0.4 * trailAlphaScale(bloom);
    } else if (this.trailStyle === 'ghost') {
      color = 0xffffff;
      alpha = 0.22 * trailAlphaScale(bloom);
    } else if (this.trailStyle === 'neon') {
      color = now % 160 < 80 ? COLORS.neonCyan : COLORS.neonPink;
      alpha = 0.38 * trailAlphaScale(bloom);
    }

    const radius = 10 * trailScaleBoost(bloom);
    const ghost = this.scene.add.circle(this.x, this.y, radius, color, alpha).setDepth(this.depth - 1);
    this.scene.tweens.add({
      targets: ghost,
      alpha: 0,
      scale: 0.35,
      duration: 180 + bloom * 120,
      onComplete: () => ghost.destroy(),
    });

    if (bloom > 0.85) {
      const spark = this.scene.add
        .circle(this.x, this.y, 4, color, 0.55)
        .setDepth(this.depth - 1)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: spark,
        alpha: 0,
        scale: 2.2,
        duration: 160,
        onComplete: () => spark.destroy(),
      });
    }
  }

  /** Rotate toward a world point; returns aim angle in radians */
  private aimAt(worldX: number, worldY: number): number {
    return aimSpriteAt(this, this.x, this.y, worldX, worldY);
  }

  /** Stop immediately — duel round end, cut movement without despawning. */
  haltMovement(): void {
    if (!this.active) return;
    this.endDash();
    this.setVelocity(0, 0);
    const body = this.body as Phaser.Physics.Arcade.Body | undefined;
    body?.setVelocity(0, 0);
  }

  die(): void {
    if (!this.active || this.dying) return;
    this.dying = true;
    this.autoAimLock = undefined;
    this.autoAimLockUntil = 0;
    this.endDash();
    this.hitInvulnUntil = Number.POSITIVE_INFINITY;
    this.shieldUntil = 0;
    this.comboTracker.break();
    this.vampiricKillProgress = 0;
    this.vampiricCooldown.clear();
    this.adminGodMode = false;
    this.consecutiveShootMisses = 0;
    this.consecutiveMeleeMisses = 0;
    this.needsReload = false;
    this.rhythmGate.setReloadJammed(false);
    this.combatInputEnabled = false;
    this.setVelocity(0, 0);
    const body = this.body as Phaser.Physics.Arcade.Body | undefined;
    if (body) {
      body.enable = false;
      body.setVelocity(0, 0);
    }
    // Default: fully deactivate. Survivor death sting re-activates via prepareDeathSting().
    this.setActive(false);
    this.setVisible(false);
    this.onDeath?.();
  }

  /** Keep the corpse as a live AI target during the slow-mo death sting. */
  prepareDeathSting(): void {
    this.dying = true;
    this.combatInputEnabled = false;
    this.hitInvulnUntil = Number.POSITIVE_INFINITY;
    this.setActive(true);
    this.setVisible(true);
    this.setAlpha(1);
    this.setVelocity(0, 0);
    const body = this.body as Phaser.Physics.Arcade.Body | undefined;
    if (body) {
      body.enable = false;
      body.setVelocity(0, 0);
    }
  }

  /** Hide/disable after the death sting — Flatline screen takes over. */
  finalizeDeath(): void {
    this.dying = false;
    this.hitInvulnUntil = 0;
    this.setActive(false);
    this.setVisible(false);
    this.setVelocity(0, 0);
    const body = this.body as Phaser.Physics.Arcade.Body | undefined;
    if (body) body.enable = false;
  }

  /** Visual/audio hit reaction (e.g. story mode instant death without takeDamage). */
  playHurtFeedback(fatal = true): void {
    this.effects.playerHurt(this.x, this.y, fatal);
    this.sfx.playPlayerHurt(fatal);
  }

  private applyHurtFeedback(fatal: boolean): void {
    this.playHurtFeedback(fatal);
  }

  /** @returns true if health was actually reduced */
  takeDamage(amount = 1): boolean {
    if (!this.active || this.dying) return false;
    if (this.adminGodMode) return false;
    if (this.onPreDamageBlock?.()) {
      this.onShieldBlock?.();
      return false;
    }
    if (this.hasActiveShield) {
      this.onShieldBlock?.();
      return false;
    }
    if (this.invulnerable) return false;

    const blockChance = this.upgrades?.metaHitBlockChance ?? 0;
    if (blockChance > 0 && Math.random() < blockChance) {
      this.effects.shieldBlock?.(this.x, this.y);
      this.onShieldBlock?.();
      return false;
    }

    this.comboTracker.break();
    this.notifyComboChanged();
    this.health -= amount;
    const fatal = this.health <= 0;
    this.applyHurtFeedback(fatal);
    this.onDamaged?.();
    this.onHealthChanged?.();

    if (fatal) {
      this.die();
      return true;
    }

    if (this.maxHealth > PLAYER_MAX_HEALTH) {
      this.startHitInvulnerability();
    }
    return true;
  }

  private startHitInvulnerability(): void {
    this.hitInvulnUntil = this.scene.time.now + SURVIVOR_HIT_INVULN_MS;
    this.setAlpha(0.45);
    this.scene.tweens.add({
      targets: this,
      alpha: 1,
      duration: SURVIVOR_HIT_INVULN_MS,
      ease: 'Sine.easeOut',
    });
  }

  /** Duel PvP — world sprite position (same on both clients). */
  getDuelNetworkState(): { x: number; y: number; vx: number; vy: number; angle: number } {
    const body = this.body as Phaser.Physics.Arcade.Body;
    return {
      x: this.x,
      y: this.y,
      vx: body.velocity.x,
      vy: body.velocity.y,
      angle: this.rotation,
    };
  }

  applyDuelNetworkState(x: number, y: number, angle: number): void {
    this.setPosition(x, y);
    this.setRotation(angle);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.reset(x, y);
    body.setVelocity(0, 0);
  }
}
