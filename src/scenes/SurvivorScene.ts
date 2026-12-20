import { BeatEnvironment } from '../core/BeatEnvironment';
import { AudioManager } from '../core/AudioManager';
import { BeatSystem } from '../core/BeatSystem';
import { EffectsManager } from '../core/EffectsManager';
import { RhythmGate } from '../core/RhythmGate';
import { SfxManager } from '../core/SfxManager';
import { MetronomeManager } from '../core/MetronomeManager';
import { MusicRotator } from '../core/MusicRotator';
import { alignRhythmAfterInitialCountdown, syncBeatToPlayback } from '../core/RhythmSync';
import { RapidFireController } from '../core/RapidFireController';
import { Crosshair } from '../core/Crosshair';
import { bindPauseKey } from '../core/ControlBindings';
import { GAME_WIDTH, GAME_HEIGHT, GRENADE_DAMAGE, COLORS, SURVIVOR_PICKUP_RECYCLE_DIST, SURVIVOR_SHIELD_DURATION_MS, MORTAR_MIN_DIFFICULTY, MORTAR_HANDLER_SPAWN_MIN_DIST, MORTAR_HANDLER_SPAWN_MAX_DIST, MORTAR_HANDLER_RESPAWN_BEATS, CEO_SPAWN_INTERVAL_MS, CEO_SPAWN_MIN_DIST, CEO_SPAWN_MAX_DIST, VEHICLE_SPAWN_INTERVAL_MS, VEHICLE_SPAWN_MIN_DIFFICULTY, VEHICLE_SPAWN_MIN_DIST, VEHICLE_SPAWN_MAX_DIST, MELEE_MAX_SCORED_TARGETS } from '../config/GameConfig';
import { goToScene, clearTransition } from '../core/SceneTransition';
import { GAMEPLAY_BANNER_Y } from '../ui/UiChrome';
import { Bullet } from '../entities/Bullet';
import { Enemy } from '../entities/Enemy';
import { EnemyBullet } from '../entities/EnemyBullet';
import { Player } from '../entities/Player';
import { RailIonTrail } from '../entities/RailIonTrail';
import { XpOrb } from '../entities/XpOrb';
import { Grenade } from '../entities/Grenade';
import { SurvivorTurret, type TurretStats } from '../entities/SurvivorTurret';
import { SurvivorScarecrow } from '../entities/SurvivorScarecrow';
import { AlliedMortarBeacon } from '../entities/AlliedMortarBeacon';
import { AlliedMortarStrike } from '../entities/AlliedMortarStrike';
import { PlayerUpgrades } from '../systems/PlayerUpgrades';
import { damageEnemyWithBullet, resolveBulletAfterKill } from '../systems/EnemyCombat';
import { survivorEnemyHealth, survivorAiSmartness } from '../systems/SurvivorEnemyHealth';
import type { WaveFormationConfig } from '../systems/SurvivorWaveFormations';
import { SurvivorProgression, xpForEnemyType } from '../systems/SurvivorProgression';
import { SurvivorSpawner } from '../systems/SurvivorSpawner';
import { SurvivorWaveDirector } from '../systems/SurvivorWaveDirector';
import { MortarSpawner } from '../systems/MortarSpawner';
import { MortarStrike } from '../entities/MortarStrike';
import { SurvivorPickup } from '../entities/SurvivorPickup';
import { SurvivorPickupSpawner } from '../systems/SurvivorPickupSpawner';
import { applySurvivorMetaToUpgrades } from '../systems/SurvivorMetaBonuses';
import { SurvivorMetaPerks } from '../systems/SurvivorMetaPerks';
import {
  buildCoinProgressSegments,
  depositSurvivorRunCoins,
  getFractionalSkillCoins,
  grantSkillCoins,
  previewRunCoinDeposit,
  canUnlockSurvivorSkill,
} from '../systems/SurvivorSkillTreeStore';
import {
  SURVIVOR_SKILL_NODES,
  getSurvivorSkillNode,
} from '../config/SurvivorSkillTreeConfig';
import { SurvivorCoinProgressBar } from '../ui/SurvivorCoinProgressBar';
import { SongRegistry } from '../systems/SongRegistry';
import type { EnemyType, LevelEnemySpawn } from '../types';
import { DiscoFloor } from '../world/DiscoFloor';
import { setupGrenadeWorldCollisions, setupBulletWorldCollisions } from '../systems/BulletWorldCollision';
import { setupVehicleCollisions } from '../systems/VehicleCollision';
import { pickVehicleSpawnNearPlayer, separateVehicleFromOthers, separateVehicleFromPlayer } from '../systems/VehicleSpawn';
import { applyMaterialDelay, getSettings, isGoreEnabled, type GameSettings } from '../core/GameSettings';
import { getDifficultyLabel, getSurvivorDifficultyBaseMaxHealth, getSurvivorXpMult } from '../core/DifficultyConfig';
import { CrtPostFx } from '../core/CrtPostFx';
import { BorderSpectrogram } from '../core/BorderSpectrogram';
import { TranceFxController } from '../core/TranceFxController';
import { syncTranceFxCache } from '../core/TranceFx';
import {
  applyHudScale,
  getGameplayHudLayout,
  HUD_BASE_MARGIN,
  type GameplayHudLayout,
  hudBottom,
  hudLeft,
  hudRight,
  hudTop,
  registerHudInsetTarget,
  clearHudInsetTargets,
  tickGameplayHudLayout,
} from '../core/GameplayHudInset';
import { ComboHud } from '../ui/ComboHud';
import { GameplayScoreSystem } from '../core/GameplayScoreSystem';
import { formatScore, type ShotQuality } from '../config/ScoreConfig';
import { updateAbilityCooldownHud, layoutAbilityHudStack, ABILITY_HUD_BASE_FROM_BOTTOM } from '../ui/AbilityCooldownHud';
import { KILL_STREAK_THRESHOLD } from '../config/SurvivorMetaPerkConfig';
import type { AdminConsole } from '../ui/AdminConsole';
import { createAdminConsole } from '../ui/createAdminConsole.enabled';
import { findMeleeTargets } from '../systems/MeleeCombat';
import { applyMeleeBulletDeflect, getDeflectDamageMult } from '../systems/MeleeDeflect';
import { cosmeticBloomFromStreak } from '../systems/CosmeticBloom';
import type { EliteRuleId } from '../systems/EliteRules';
import type { MeleeSwingEvent } from '../entities/Player';
import { generateTextures, bulletTextureKey } from '../utils/TextureFactory';
import { UpgradeChoicePanel } from '../ui/UpgradeChoicePanel';
import { DifficultyToast } from '../ui/DifficultyToast';
import { CeoChenipanAmbience } from '../core/CeoChenipanAmbience';
import { CheersHypeLoop } from '../core/CheersHypeLoop';
import { OffScreenDirectionIndicator, CEO_OFFSCREEN_STYLE } from '../ui/OffScreenDirectionIndicator';
import { GamePauseController } from '../core/GamePauseController';
import type { UpgradeId } from '../systems/UpgradeRegistry';
import { pickRandomSurvivorUpgrades, ALL_UPGRADE_POOL, getUpgradeDef } from '../systems/UpgradeRegistry';
import { dominantArchetype, getArchetypeLabel } from '../systems/UpgradeArchetypes';
import { computeSurvivorHeat, type SurvivorHeatSnapshot } from '../systems/SurvivorHeat';
import { getWeeklyChallenge } from '../systems/WeeklyChallenge';
import { getDailySpotlight } from '../systems/DailySpotlight';
import { triggerVehicleExplosion } from '../systems/VehicleExplosion';
import { refreshAdminAccess } from '../systems/AdminAccessService';
import {
  formatSubmitRankMessage,
  formatWeekSubmitRankMessage,
  submitLeaderboardScore,
} from '../systems/LeaderboardService';

interface SurvivorSceneData {
  songId?: string;
  rotateSongs?: boolean;
  weekly?: boolean;
  daily?: boolean;
  challengeBans?: UpgradeId[];
}

const MAX_XP_ORBS = 160;

export class SurvivorScene extends Phaser.Scene {
  private player!: Player;
  private enemyGroup!: Phaser.Physics.Arcade.Group;
  private xpGroup!: Phaser.Physics.Arcade.Group;
  private pickupGroup!: Phaser.Physics.Arcade.Group;
  private enemies: Enemy[] = [];
  private railIonTrails: RailIonTrail[] = [];
  private xpOrbs: XpOrb[] = [];
  private pickups: SurvivorPickup[] = [];
  private walls!: Phaser.Physics.Arcade.StaticGroup;
  private glass!: Phaser.Physics.Arcade.StaticGroup;
  private bullets!: Phaser.Physics.Arcade.Group;
  private enemyBullets!: Phaser.Physics.Arcade.Group;
  private grenades!: Phaser.Physics.Arcade.Group;
  private beatSystem!: BeatSystem;
  private beatEnvironment!: BeatEnvironment;
  private tranceFx!: TranceFxController;
  private rhythmGate!: RhythmGate;
  private effects!: EffectsManager;
  private sfx!: SfxManager;
  private metronome!: MetronomeManager;
  private audioManager!: AudioManager;
  private flatFloor!: DiscoFloor;
  private spawner!: SurvivorSpawner;
  private waveDirector!: SurvivorWaveDirector;
  private mortarSpawner!: MortarSpawner;
  private mortarStrikes: MortarStrike[] = [];
  private mortarHandler?: Enemy;
  private mortarHandlerRespawnBeats = 0;
  private ceoEnemy?: Enemy;
  private ceoSpawnTimer = CEO_SPAWN_INTERVAL_MS;
  private vehicleEnemy?: Enemy;
  private vehicleSpawnTimer = VEHICLE_SPAWN_INTERVAL_MS;
  private ceoChenipan!: CeoChenipanAmbience;
  private cheersHype!: CheersHypeLoop;
  private ceoOffScreenIndicator!: OffScreenDirectionIndicator;
  private offScreenIndicator!: OffScreenDirectionIndicator;
  private pickupSpawner!: SurvivorPickupSpawner;
  private progression = new SurvivorProgression();
  private upgrades = new PlayerUpgrades();
  private upgradePanel!: UpgradeChoicePanel;
  private pendingLevelUps = 0;
  private gameplayPaused = false;
  private kills = 0;
  private runTimerStarted = false;
  private hudText?: Phaser.GameObjects.Text;
  private xpBarBg?: Phaser.GameObjects.Rectangle;
  private xpBarFill?: Phaser.GameObjects.Rectangle;
  private levelText?: Phaser.GameObjects.Text;
  private lifePipBg: Phaser.GameObjects.Rectangle[] = [];
  private lifePipFill: Phaser.GameObjects.Rectangle[] = [];
  private grenadeHud?: Phaser.GameObjects.Text;
  private dashHud?: Phaser.GameObjects.Text;
  private vampiricHud?: Phaser.GameObjects.Text;
  private rapidFireHud?: Phaser.GameObjects.Text;
  private regenShieldHud?: Phaser.GameObjects.Text;
  private medicHud?: Phaser.GameObjects.Text;
  private bulletTimeHud?: Phaser.GameObjects.Text;
  private killStreakHud?: Phaser.GameObjects.Text;
  private readonly rapidFire = new RapidFireController();
  private readonly metaPerks = new SurvivorMetaPerks();
  private adminConsole: AdminConsole | null = null;
  private adminDeferLevelUp = false;
  private adminSuspended = false;
  private adminDeferRhythmSync = false;
  private adminPendingRapidFire = false;
  private adminDeferPlaybackResync = false;
  private livesLabel?: Phaser.GameObjects.Text;
  private controlsHint?: Phaser.GameObjects.Text;
  private readonly hudMargin = HUD_BASE_MARGIN;
  private gameOver = false;
  private deathReplayActive = false;
  private coinProgressBar?: SurvivorCoinProgressBar;
  private leavingRun = false;
  private baseBeatWindow = 100;
  private crosshair!: Crosshair;
  private comboHud!: ComboHud;
  private scoreSystem!: GameplayScoreSystem;
  private borderSpectrogram?: BorderSpectrogram;
  private pauseController!: GamePauseController;
  private songId!: string;
  private rotateSongs = false;
  private musicRotator!: MusicRotator;
  private runId = 0;
  private heat: SurvivorHeatSnapshot = computeSurvivorHeat();
  private difficultyToast?: DifficultyToast;
  private lastThreatBucket = -1;
  private weeklyMode = false;
  private dailyMode = false;
  private challengeBans: UpgradeId[] = [];
  private turrets: SurvivorTurret[] = [];
  private scarecrows: SurvivorScarecrow[] = [];
  private scarecrowGroup!: Phaser.Physics.Arcade.Group;
  private mortarBeacons: AlliedMortarBeacon[] = [];
  private alliedStrikes: AlliedMortarStrike[] = [];
  private downbeatCounter = 0;
  private turretSpawnTimer = 12000;
  private scarecrowSpawnTimer = 14000;
  private mortarBeaconSpawnTimer = 16000;
  private auraRing?: Phaser.GameObjects.Arc;
  private shieldRing?: Phaser.GameObjects.Arc;
  private shieldRingFill?: Phaser.GameObjects.Arc;
  private lastShieldBlockFx = 0;
  private aliveEnemyCount = 0;
  private compactTimer = 0;
  private activeEnemyCache: Enemy[] = [];
  private activeEnemyCacheFrame = -1;
  private unbindPauseKey?: () => void;
  private readonly escHandler = () => {
    if (this.leavingRun) return;
    if (this.upgradePanel?.isActive()) return;
    if (this.pauseController?.isKeyBindListening()) return;
    if (this.gameOver) {
      this.returnToMenu();
      return;
    }
    if (this.deathReplayActive) return;
    if (this.pauseController?.handleEscape()) return;
  };

  constructor() {
    super({ key: 'SurvivorScene' });
  }

  init(data: SurvivorSceneData = {}): void {
    clearTransition(this);
    this.gameOver = false;
    this.deathReplayActive = false;
    this.leavingRun = false;
    this.gameplayPaused = false;
    this.pendingLevelUps = 0;
    this.kills = 0;
    this.enemies = [];
    this.railIonTrails.forEach((t) => t.destroy());
    this.railIonTrails = [];
    this.xpOrbs = [];
    this.pickups = [];
    this.turrets = [];
    this.scarecrows = [];
    this.mortarBeacons = [];
    this.alliedStrikes = [];
    this.mortarStrikes = [];
    this.mortarHandler = undefined;
    this.mortarHandlerRespawnBeats = 0;
    this.ceoEnemy = undefined;
    this.ceoSpawnTimer = CEO_SPAWN_INTERVAL_MS;
    this.vehicleEnemy = undefined;
    this.vehicleSpawnTimer = VEHICLE_SPAWN_INTERVAL_MS;
    this.ceoChenipan?.stop();
    this.downbeatCounter = 0;
    this.turretSpawnTimer = 12000;
    this.scarecrowSpawnTimer = 14000;
    this.mortarBeaconSpawnTimer = 16000;
    this.aliveEnemyCount = 0;
    this.compactTimer = 0;
    this.activeEnemyCacheFrame = -1;
    this.activeEnemyCache = [];
    this.runTimerStarted = false;
    this.progression.reset();
    this.upgrades = new PlayerUpgrades();
    this.lifePipBg = [];
    this.lifePipFill = [];
    this.rotateSongs = data.rotateSongs ?? false;
    this.weeklyMode = Boolean(data.weekly);
    this.dailyMode = Boolean(data.daily);
    this.challengeBans = data.challengeBans ?? [];
    this.heat = computeSurvivorHeat();
    this.lastThreatBucket = -1;

    if (this.weeklyMode) {
      const challenge = getWeeklyChallenge();
      this.songId = data.songId ?? challenge.songId;
      if (this.challengeBans.length === 0) {
        this.challengeBans = challenge.bannedUpgradeIds;
      }
    } else if (this.dailyMode) {
      this.songId = data.songId ?? getDailySpotlight().song.id;
    } else {
      this.songId = data.songId ?? Phaser.Utils.Array.GetRandom(SongRegistry.getAll()).id;
    }
  }

  create(): void {
    if (this.physics) {
      this.physics.resume();
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);
    generateTextures(this);
    clearHudInsetTargets(this);

    this.heat = computeSurvivorHeat();

    this.physics.world.setBounds(-500000, -500000, 1000000, 1000000);

    this.walls = this.physics.add.staticGroup();
    this.glass = this.physics.add.staticGroup();
    this.beatEnvironment = new BeatEnvironment(this);
    this.beatEnvironment.create(GAME_WIDTH * 4, GAME_HEIGHT * 4, 1.2);
    this.beatEnvironment.setAmbientScale(0.35);
    this.tranceFx = new TranceFxController(this);
    this.tranceFx.create();
    this.flatFloor = new DiscoFloor(this);
    this.difficultyToast = new DifficultyToast(this);

    this.bullets = this.physics.add.group({ classType: Bullet, maxSize: 100, runChildUpdate: false });
    this.enemyBullets = this.physics.add.group({ classType: EnemyBullet, maxSize: 100, runChildUpdate: false });
    this.grenades = this.physics.add.group({ classType: Grenade, maxSize: 8, runChildUpdate: false });
    this.enemyGroup = this.physics.add.group();
    this.xpGroup = this.physics.add.group();
    this.pickupGroup = this.physics.add.group();
    this.scarecrowGroup = this.physics.add.group();

    const registrySong = this.rotateSongs
      ? Phaser.Utils.Array.GetRandom(SongRegistry.getAll())
      : SongRegistry.get(this.songId);
    const song = applyMaterialDelay(registrySong, getSettings().materialDelayMs);
    this.baseBeatWindow = song.beatWindowMs;
    this.beatSystem = new BeatSystem(song);
    this.beatSystem.setSectionChangeListener((section) => {
      this.difficultyToast?.show(
        `BPM ${section.bpm}${section.label ? ` · ${section.label}` : ''}`,
        COLORS.neonCyan,
        `sec-${section.startMs}`,
      );
    });
    this.rhythmGate = new RhythmGate(this);
    this.rhythmGate.createUI(song.bpm, song.beatWindowMs);
    this.audioManager = new AudioManager(this);
    this.musicRotator = new MusicRotator(this);
    if (this.rotateSongs) {
      this.musicRotator.setOnBpmShift((_from, to) => {
        this.baseBeatWindow = to.beatWindowMs;
        this.rapidFire.forceEnd(this.time.now);
      });
    }
    this.musicRotator.setRhythmSubdivisions(() => this.rapidFire.effectiveSubdivisions());
    this.rapidFire.configure({
      beatSystem: this.beatSystem,
      rhythmGate: this.rhythmGate,
      audio: this.audioManager,
      upgrades: this.upgrades,
      getBaseBeatWindowMs: () => this.getActiveBeatWindow(),
    });
    this.syncRhythmSettings();

    applySurvivorMetaToUpgrades(this.upgrades);

    this.effects = new EffectsManager(this);
    this.sfx = new SfxManager(this);
    this.sfx.refreshVolume();
    this.ceoChenipan = new CeoChenipanAmbience(this);
    this.cheersHype = new CheersHypeLoop(this);
    this.cheersHype.setBeatSystem(this.beatSystem);
    this.crosshair = new Crosshair(this, this.beatSystem);
    this.metronome = new MetronomeManager(this.beatSystem);
    this.metronome.start(this);

    const runId = this.runId;

    this.player = new Player(
      this, 0, 0,
      this.beatSystem, this.rhythmGate, this.effects, this.sfx, this.bullets,
    );
    this.player.setUpgrades(this.upgrades, { preserveHealth: true });
    this.player.onDeath = () => this.beginDeathReplay();
    this.player.onKill = () => {
      this.kills++;
      this.metaPerks.onPlayerKill();
      this.updateHud();
    };
    this.player.onHealthChanged = () => this.updateLifeBar();
    this.player.onDamaged = () => {
      this.metaPerks.onPlayerDamaged();
      this.flashLostLifePip();
    };
    this.player.onShieldBlock = () => {
      const now = this.time.now;
      if (now - this.lastShieldBlockFx < 220) return;
      this.lastShieldBlockFx = now;
      this.effects.shieldBlock(this.player.x, this.player.y);
      this.pulseShieldRing();
    };
    this.player.onMeleeSwing = (swing) => this.handleMeleeSwing(swing);
    this.player.onComboChanged = () => this.syncComboHud();
    this.scoreSystem = new GameplayScoreSystem(this, () => this.player.getComboMultiplier());
    this.scoreSystem.create();
    this.scoreSystem.setScoringActiveCheck(() => this.isScoringActive());
    this.player.onRhythmHit = (result) => {
      this.scoreSystem.onRhythmHit(result, this.player.x, this.player.y);
    };
    this.player.onPerfectShot = () => {
      if (this.metaPerks.isBulletTimeActive) return;
      if (this.rapidFire.tryActivate(this.time.now)) {
        this.updateAbilityHud();
      }
    };
    this.player.onRailIonTrail = (payload) => {
      this.railIonTrails.push(
        new RailIonTrail(
          this,
          payload.x,
          payload.y,
          payload.angle,
          payload.length,
          payload.damage,
          payload.durationMs,
          undefined,
          payload.onBeat,
        ),
      );
    };
    this.player.isRapidFireActive = () => this.rapidFire.isActive;

    this.player.configureGrenades(this.grenades, (x, y, radius) => {
      this.handleGrenadeExplosion(x, y, radius);
    });
    this.player.setEnemyAimTargets(() => this.enemies);

    this.metaPerks.configure({
      scene: this,
      player: this.player,
      upgrades: this.upgrades,
      beatSystem: this.beatSystem,
      rhythmGate: this.rhythmGate,
      audioManager: this.audioManager,
      effects: this.effects,
      rapidFire: this.rapidFire,
      getBaseBeatWindowMs: () => this.getActiveBeatWindow(),
      getActiveEnemies: () => this.getActiveEnemies(),
      onEnemyKilled: (x, y, type, quality) => this.onEnemyKilled(x, y, type, quality),
      applyEnemyDeathFx: (x, y, type) => this.applyEnemyDeathFx(x, y, type),
      spawnAlliedMortarStrike: (x, y, r, beats) => this.spawnAlliedMortarStrike(x, y, r, beats),
      spawnXpOrbsFromKill: (x, y, amount) => this.spawnXpOrbsFromKill(x, y, amount),
      fireKillStreakBullet: (angle, speed) => this.fireKillStreakBullet(angle, speed),
      isGameplayActive: () => this.isScoringActive(),
      isStreakRunActive: () => !this.gameOver && !this.leavingRun,
      onStreakSequenceIdle: () => this.tryShowLevelUp(),
    });

    this.pauseController = new GamePauseController({
      scene: this,
      beatSystem: this.beatSystem,
      audioManager: this.audioManager,
      onLeave: () => this.returnToMenu(),
      onCountdownStart: () => {
        if (this.rotateSongs) {
          void this.musicRotator.start(
            this.audioManager,
            this.beatSystem,
            this.rhythmGate,
            this.upgrades,
          );
        } else {
          this.startRunRhythm(runId, song);
        }
      },
      onInitialRhythmSync: () => {
        alignRhythmAfterInitialCountdown(this, this.beatSystem, this.audioManager);
      },
      onGameplayResume: () => {
        if (!this.runTimerStarted) {
          this.runTimerStarted = true;
          this.spawner.reset();
          this.waveDirector.reset();
          this.ceoSpawnTimer = CEO_SPAWN_INTERVAL_MS;
        }
        this.resetEnemyMovement();
        this.resumeAbilityCooldowns();
        this.metaPerks.refreshKeyBindings();
        this.crosshair.setCombatActive(true);
        if (this.ceoEnemy?.active) this.ceoChenipan.start();
      },
      onPauseMenuOpen: () => {
        this.crosshair.setCombatActive(false);
        this.ceoChenipan.stop();
        this.pauseAbilityCooldowns();
        Enemy.stopAllVehicleHorns(this.enemies);
      },
      applyLiveSettings: (changedId, settings) => this.applyPauseSettings(changedId, settings),
      setGameplayHudVisible: (visible) => this.setGameplayOverlayVisible(visible),
      onBeatSyncActiveChange: (active) => {
        this.metronome.setMuted(active);
        if (active) {
          this.audioManager.pause();
        }
      },
      canPause: () =>
        !this.gameOver &&
        !this.leavingRun &&
        !this.gameplayPaused &&
        !this.upgradePanel.isActive() &&
        !this.adminConsole?.isOpen(),
      getPlayer: () => this.player,
    });

    this.adminConsole = this.setupAdminConsole();
    void refreshAdminAccess();

    this.beatSystem.onBeat((event) => {
      if (!this.pauseController || this.isGameplayBlocked()) return;
      if (runId !== this.runId || this.gameOver) return;

      for (const strike of this.alliedStrikes) {
        if (strike.active) strike.onBeat(event);
      }

      if (this.isLevelUpFrozen()) return;

      this.rhythmGate.pulseOnBeat(event.isDownbeat);
      this.crosshair.pulseOnBeat(event.isDownbeat);
      syncTranceFxCache(this.player.getPerfectStreak());
      this.beatEnvironment.onBeat(event);
      this.flatFloor.onBeat(event, this.player.x, this.player.y);
      this.tranceFx.onBeat(event.isDownbeat);
      for (const enemy of this.enemies) {
        if (!enemy.active) continue;
        if (this.rapidFire.isActive && !event.isDownbeat) continue;
        enemy.onBeat(event);
      }
      for (const turret of this.turrets) {
        if (turret.active) turret.onBeat();
      }
      for (const beacon of this.mortarBeacons) {
        if (beacon.active) {
          beacon.onBeat(
            () => this.getActiveEnemies(),
            (x, y, blastRadius, fuseBeats) => this.spawnAlliedMortarStrike(x, y, blastRadius, fuseBeats),
          );
        }
      }
      this.syncEnemyAggro();
      for (const strike of this.mortarStrikes) {
        if (strike.active) strike.onBeat(event);
      }
      this.mortarSpawner.onBeat(event);
      if (event.isDownbeat) {
        this.tryMaintainMortarHandler();
      }
      if (this.upgrades.auraDamage) {
        this.applyNeonAura();
        this.pulseAuraRing();
      }
      if (this.player.hasActiveShield) {
        this.pulseBeatShield();
      }
      if (event.isDownbeat) {
        this.downbeatCounter++;
        if (this.upgrades.pulseRingLevel > 0) this.applyPulseRing();
        if (this.upgrades.beatBarrageLevel > 0 && this.downbeatCounter % 4 === 0) {
          this.fireBeatBarrage();
        }
      }
    });

    this.upgradePanel = new UpgradeChoicePanel(
      this,
      {
        onPick: (id) => this.applyUpgradeChoice(id),
      },
      (count, excludeMaxed, getLevel, playerLevel, options) => {
        const bannedIds = [
          ...(options?.bannedIds ?? []),
          ...(this.weeklyMode ? this.challengeBans : []),
        ];
        return pickRandomSurvivorUpgrades(
          count,
          excludeMaxed,
          getLevel ?? (() => 0),
          playerLevel ?? this.progression.level,
          { bannedIds },
        );
      },
      (id) => this.upgrades.getLevel(id),
    );
    this.upgradePanel.resetRunHelpers();

    this.spawner = new SurvivorSpawner(
      () => ({ x: this.player.x, y: this.player.y }),
      () => this.aliveEnemyCount,
      (spawn) => this.spawnEnemy(spawn),
      () => this.heat.spawnIntervalMult,
    );

    this.waveDirector = new SurvivorWaveDirector({
      scene: this,
      getPlayerPos: () => ({ x: this.player.x, y: this.player.y }),
      getDifficulty: () => this.spawner.getDifficulty(),
      getAliveCount: () => this.aliveEnemyCount,
      getMaxAlive: () => this.spawner.getMaxAlive(),
      getFullSmartness: () => survivorAiSmartness(this.spawner.getDifficulty()),
      canSpawn: () =>
        !this.gameOver &&
        !this.deathReplayActive &&
        !this.leavingRun &&
        !this.gameplayPaused &&
        !(this.pauseController?.isCountdownActive() ?? true) &&
        !(this.pauseController?.isPausedMenu() ?? false) &&
        !this.adminConsole?.isOpen(),
      onSpawn: (spawn) => this.spawnWaveEnemy(spawn),
      onAnnounce: (title, subtitle, accent) => this.announceWave(title, subtitle, accent),
      onEliteReward: (label) => {
        this.announceWave(label, 'Bonus level-up', 0xffea00);
        this.pendingLevelUps += 1;
        this.tryShowLevelUp();
      },
      getEliteChanceBonus: () => this.heat.eliteChanceBonus,
    });

    this.mortarSpawner = new MortarSpawner(
      this,
      () => ({ x: this.player.x, y: this.player.y }),
      () => this.spawner.getDifficulty(),
      () => this.mortarStrikes.filter((s) => s.active).length,
      (strike) => this.registerMortarStrike(strike),
    );

    this.offScreenIndicator = new OffScreenDirectionIndicator(this);
    this.offScreenIndicator.track(() => {
      if (this.mortarHandler?.active) {
        return { x: this.mortarHandler.x, y: this.mortarHandler.y };
      }
      return undefined;
    });

    this.ceoOffScreenIndicator = new OffScreenDirectionIndicator(this, CEO_OFFSCREEN_STYLE);
    this.ceoOffScreenIndicator.track(() => {
      if (this.ceoEnemy?.active) {
        return { x: this.ceoEnemy.x, y: this.ceoEnemy.y };
      }
      return undefined;
    });

    this.pickupSpawner = new SurvivorPickupSpawner(
      this,
      () => ({ x: this.player.x, y: this.player.y }),
      () => this.player.health / Math.max(1, this.player.maxHealth),
      () => this.spawner.getDifficulty(),
      () => this.progression.level,
      (id) => this.upgrades.isMaxed(id),
      (id) => this.upgrades.getLevel(id),
      () => this.upgrades.pickupSpawnIntervalMult,
      () => this.upgrades.pickupKindBonus,
      () => this.pickups.filter((p) => p.active).length,
      (pickup) => this.registerPickup(pickup),
    );

    this.flatFloor.updateAround(0, 0);
    this.setupPhysics();

    this.cameras.main.setZoom(1.2);
    this.cameras.main.startFollow(this.player, true, 0.12, 0.12);
    CrtPostFx.syncCamera(this.cameras.main, this.game);

    this.comboHud = new ComboHud(this);
    this.comboHud.create();
    this.syncComboHud();

    this.borderSpectrogram = new BorderSpectrogram(this);

    this.createHud();
    this.syncSurvivorPlayerHealth(true);
    const startingShieldMs = this.upgrades.metaStartingShieldMs;
    if (startingShieldMs > 0) {
      this.player.grantShield(startingShieldMs);
    }
    this.syncAuraRing();
    this.unbindPauseKey = bindPauseKey(this, this.escHandler);
    this.player.setCombatInputEnabled(false);
    this.pauseController.beginInitialCountdown();
  }

  private startRunRhythm(runId: number, song: ReturnType<typeof SongRegistry.get>): void {
    void this.audioManager.playSong(song, { loop: true }).then((result) => {
      if (runId !== this.runId) return;
      this.beatSystem.start(result.startMs, this.time.now);
      this.syncRhythmSettings();
    });
  }

  private resetEnemyMovement(): void {
    for (const enemy of this.enemies) {
      if (enemy.active) enemy.resetBeatMovement();
    }
  }

  private getActiveBeatWindow(): number {
    if (this.rotateSongs) {
      return this.musicRotator?.currentSong?.beatWindowMs ?? this.baseBeatWindow;
    }
    return this.baseBeatWindow;
  }

  private syncRhythmSettings(resyncPlayback = false): void {
    this.rapidFire.syncRhythm(this.time.now);
    this.metaPerks.reconcileRhythm(this.time.now);
    if (resyncPlayback) {
      syncBeatToPlayback(this.beatSystem, this.audioManager, this.time.now);
    }
  }

  private applyPauseSettings(changedId?: string, settings?: GameSettings): void {
    const s = settings ?? getSettings();
    this.sfx.refreshVolume(s);
    this.ceoChenipan?.refreshVolume();
    this.metronome.refreshVolume(s);
    this.audioManager.refreshVolume(s);
    CrtPostFx.syncCamera(this.cameras.main, this.game);
    BorderSpectrogram.syncScene(this);
    if (changedId === 'delay') {
      const base = this.rotateSongs && this.musicRotator?.currentSong
        ? SongRegistry.get(this.musicRotator.currentSong.id)
        : SongRegistry.get(this.songId);
      this.beatSystem.setOffsetMs(
        (base.offsetMs ?? 0) + s.materialDelayMs,
        this.time.now,
      );
    }
    if (changedId === 'difficulty') {
      this.syncRhythmSettings(true);
      this.syncSurvivorPlayerHealth();
    }
    if (changedId === 'gore' && !isGoreEnabled()) {
      this.effects.fadeAllBloodStains();
    }
  }

  private setGameplayOverlayVisible(visible: boolean): void {
    this.rhythmGate.setHudVisible(visible);
    this.comboHud?.setHudVisible(visible);
    this.scoreSystem?.setHudVisible(visible);
    this.borderSpectrogram?.setSuppressed(!visible);
    this.levelText?.setVisible(visible);
    this.xpBarBg?.setVisible(visible);
    this.xpBarFill?.setVisible(visible);
    this.livesLabel?.setVisible(visible);
    if (visible) {
      this.updateLifeBar();
    } else {
      for (const pip of this.lifePipBg) pip.setVisible(false);
      for (const pip of this.lifePipFill) pip.setVisible(false);
    }
    this.hudText?.setVisible(visible);
    this.controlsHint?.setVisible(visible);
    if (visible) {
      this.updateAbilityHud();
    } else {
      this.grenadeHud?.setVisible(false);
      this.dashHud?.setVisible(false);
      this.vampiricHud?.setVisible(false);
      this.rapidFireHud?.setVisible(false);
      this.regenShieldHud?.setVisible(false);
      this.medicHud?.setVisible(false);
      this.bulletTimeHud?.setVisible(false);
      this.killStreakHud?.setVisible(false);
    }
  }

  private onShutdown(): void {
    this.runId++;
    this.leavingRun = false;
    this.unbindPauseKey?.();
    this.unbindPauseKey = undefined;
    this.beatSystem?.stop();
    this.musicRotator?.cancel();
    this.rapidFire.reset();
    this.metaPerks.destroy();
    this.mortarSpawner?.stop();
    this.waveDirector?.stop();
    this.destroyDeployables();
    this.mortarHandler = undefined;
    this.ceoEnemy = undefined;
    this.vehicleEnemy = undefined;
    this.ceoChenipan?.stop();
    this.ceoChenipan?.destroy();
    this.cheersHype?.destroy();
    this.offScreenIndicator?.destroy();
    this.ceoOffScreenIndicator?.destroy();
    this.crosshair?.destroy();
    this.metronome?.destroy();
    this.audioManager?.stop();
    this.upgradePanel?.hide();
    this.flatFloor?.destroy();
    this.tranceFx?.destroy();
    this.difficultyToast?.destroy();
    this.difficultyToast = undefined;
    this.auraRing?.destroy();
    this.shieldRing?.destroy();
    this.shieldRingFill?.destroy();
    this.comboHud?.destroy();
    this.scoreSystem?.destroy();
    this.borderSpectrogram?.destroy();
    this.borderSpectrogram = undefined;
    this.pauseController?.destroy();
    this.adminConsole?.destroy();
    CrtPostFx.clearCamera(this.cameras.main);
    this.sfx?.destroy();
  }

  private restartRun(): void {
    if (this.leavingRun) return;
    this.leavingRun = true;
    if (this.rotateSongs) {
      goToScene(this, 'SurvivorScene', { rotateSongs: true });
      return;
    }
    const data: SurvivorSceneData = { songId: this.songId };
    if (this.weeklyMode) {
      data.weekly = true;
      data.challengeBans = this.challengeBans;
    }
    if (this.dailyMode) data.daily = true;
    goToScene(this, 'SurvivorScene', data);
  }

  private returnToMenu(): void {
    if (this.leavingRun) return;
    this.leavingRun = true;
    goToScene(this, 'MenuScene');
  }

  private setupPhysics(): void {
    setupBulletWorldCollisions({
      scene: this,
      bullets: this.bullets,
      enemyBullets: this.enemyBullets,
      walls: this.walls,
      glass: this.glass,
      effects: this.effects,
    });

    setupGrenadeWorldCollisions({
      scene: this,
      grenades: this.grenades,
      walls: this.walls,
      glass: this.glass,
      effects: this.effects,
    });

    setupVehicleCollisions(this, this.player, this.enemyGroup);

    this.physics.add.overlap(
      this.bullets,
      this.enemyGroup,
      (b, e) => this.handleBulletEnemy(b as Bullet, e as Enemy),
      (b, e) => {
        const bullet = b as Bullet;
        const enemy = e as Enemy;
        if (!bullet.active || !enemy.active || this.gameOver || this.isLevelUpFrozen()) return false;
        if (bullet.isRailLaser) return bullet.overlapsEnemyAsBeam(enemy);
        return true;
      },
      this,
    );

    this.physics.add.overlap(
      this.player,
      this.enemyGroup,
      () => {
        if (this.player.takeDamage(1) && this.player.active && this.upgrades.thornsLevel > 0) {
          this.applyThornsPulse();
        }
      },
      (_p, e) => {
        const enemy = e as Enemy;
        if (!enemy.active || this.gameOver || this.deathReplayActive || this.isLevelUpFrozen() || !this.player.active) return false;
        if (this.player.isDying) return false;
        if (enemy.enemyType === 'vehicle') return false;
        return true;
      },
      this,
    );

    this.physics.add.overlap(
      this.player,
      this.enemyBullets,
      (_p, b) => {
        (b as EnemyBullet).deactivate();
        this.player.takeDamage(1);
      },
      (_p, b) =>
        (b as EnemyBullet).active
        && !this.gameOver
        && !this.deathReplayActive
        && !this.isLevelUpFrozen()
        && this.player.active
        && !this.player.isDying,
      this,
    );

    this.physics.add.overlap(
      this.player,
      this.xpGroup,
      (_p, orb) => this.collectOrb(orb as XpOrb),
      (_p, orb) => {
        const o = orb as XpOrb;
        return o.canCollect() && !this.gameOver && !this.isLevelUpFrozen();
      },
      this,
    );

    this.physics.add.overlap(
      this.scarecrowGroup,
      this.enemyGroup,
      (s) => {
        (s as SurvivorScarecrow).takeHit(1);
      },
      (s, e) => {
        const scarecrow = s as SurvivorScarecrow;
        return scarecrow.active && (e as Enemy).active && !this.gameOver && !this.isLevelUpFrozen();
      },
      this,
    );

    this.physics.add.overlap(
      this.scarecrowGroup,
      this.enemyBullets,
      (s, b) => {
        (b as EnemyBullet).deactivate();
        (s as SurvivorScarecrow).takeHit(1);
      },
      (s, b) => (s as SurvivorScarecrow).active && (b as EnemyBullet).active && !this.gameOver,
      this,
    );

    this.physics.add.overlap(
      this.player,
      this.pickupGroup,
      (_p, pk) => this.collectPickup(pk as SurvivorPickup),
      (_p, pk) => {
        const pickup = pk as SurvivorPickup;
        return pickup.canCollect() && !this.gameOver && !this.isLevelUpFrozen();
      },
      this,
    );
  }

  private collectOrb(orb: XpOrb): void {
    if (!orb.canCollect() || this.gameplayPaused) return;
    const value = Math.round(orb.xpValue * this.xpGainMult);
    orb.collect();
    this.collectXp(value);
  }

  /** Drop stale orb refs and return how many are still in the world. */
  private pruneXpOrbs(): number {
    if (this.xpOrbs.length > 48) {
      this.xpOrbs = this.xpOrbs.filter((o) => o.active);
    }
    let active = 0;
    for (const orb of this.xpOrbs) {
      if (orb.active) active++;
    }
    return active;
  }

  private getActiveEnemies(): Enemy[] {
    if (this.activeEnemyCacheFrame === this.game.loop.frame) return this.activeEnemyCache;
    this.activeEnemyCacheFrame = this.game.loop.frame;
    this.activeEnemyCache.length = 0;
    for (const enemy of this.enemies) {
      if (enemy.active) this.activeEnemyCache.push(enemy);
    }
    return this.activeEnemyCache;
  }

  private compactEntityLists(): void {
    if (this.enemies.length > this.aliveEnemyCount + 32) {
      this.enemies = this.enemies.filter((e) => e.active);
    }
    this.pruneXpOrbs();
    this.compactMortarStrikes();
    this.compactPickups();
    if (this.alliedStrikes.length > 8) {
      this.alliedStrikes = this.alliedStrikes.filter((s) => s.active);
    }
    this.activeEnemyCacheFrame = -1;
  }

  private syncEnemyAiSmartness(): void {
    const smartness = survivorAiSmartness(this.spawner.getDifficulty());
    for (const enemy of this.enemies) {
      if (!enemy.active || enemy.hasActiveWaveFormation()) continue;
      enemy.setAiSmartness(smartness);
    }
  }

  private syncComboHud(): void {
    this.comboHud?.update(this.player.getPerfectStreak(), this.player.getComboMultiplier());
    this.cheersHype?.syncStreak(this.player.getPerfectStreak());
    this.scoreSystem?.syncComboOnly();
  }

  private tickCheersHype(time: number, delta: number): void {
    if (!this.player) return;
    this.cheersHype.syncStreak(this.player.getPerfectStreak());
    this.cheersHype.setMenuPaused(
      this.pauseController.isPausedMenu() || (this.adminConsole?.isOpen() ?? false),
    );
    this.cheersHype.update(time, delta / 1000);
  }

  private handleMeleeSwing(swing: MeleeSwingEvent): void {
    if (this.gameOver || this.gameplayPaused) return;

    const deflected = applyMeleeBulletDeflect({
      scene: this,
      upgrades: this.upgrades,
      effects: this.effects,
      playerX: this.player.x,
      playerY: this.player.y,
      swing,
      enemyBullets: this.enemyBullets,
      playerBullets: this.bullets,
    });
    if (deflected > 0) {
      this.cameras.main.shake(55, 0.004);
      this.effects.hitStop(swing.quality === 'perfect' ? 28 : 18);
    }

    const targets = findMeleeTargets(
      this.getActiveEnemies(),
      this.player.x,
      this.player.y,
      swing.angle,
      swing.range,
    );
    let kills = 0;

    for (let i = 0; i < targets.length; i++) {
      const enemy = targets[i];
      const scores = i < MELEE_MAX_SCORED_TARGETS;
      const ex = enemy.x;
      const ey = enemy.y;
      const type = enemy.enemyType;
      if (enemy.takeDamage(swing.damage, { source: 'melee', onBeat: true })) {
        this.applyEnemyDeathFx(ex, ey, type);
        this.onEnemyKilled(ex, ey, type, swing.quality, scores);
        kills++;
      } else {
        this.effects.enemyPulseHit(ex, ey);
        if (scores) this.scoreSystem.awardHit(ex, ey, swing.quality);
        if (this.upgrades.frostSlowLevel > 0 && enemy.active) {
          const slow = Math.max(0.35, 1 - this.upgrades.frostSlowLevel * 0.12);
          enemy.applySlow(slow, this.beatSystem.beatIntervalMs);
        }
      }
    }

    if (kills > 0) {
      this.effects.hitStop(swing.quality === 'perfect' ? 45 : 30);
      this.cameras.main.shake(100, 0.006);
    }
  }

  private tryMaintainMortarHandler(): void {
    const diff = this.spawner.getDifficulty();
    if (diff < MORTAR_MIN_DIFFICULTY) return;

    if (this.mortarHandler?.active) return;

    if (this.mortarHandler && !this.mortarHandler.active) {
      this.mortarHandler = undefined;
    }

    if (this.mortarHandlerRespawnBeats > 0) {
      this.mortarHandlerRespawnBeats--;
      return;
    }

    if (this.spawnMortarHandler()) {
      this.mortarSpawner.setArmed(true);
      this.mortarSpawner.reset();
    }
  }

  private spawnMortarHandler(): boolean {
    const pos = this.pickMortarHandlerSpawn();
    if (!pos) return false;

    const enemy = new Enemy(this, { x: pos.x, y: pos.y, type: 'mortar_handler' } as LevelEnemySpawn & {
      x: number;
      y: number;
    });
    enemy.setTarget(this.player);
    if (this.scarecrows.some((s) => s.active)) this.syncEnemyAggro();
    enemy.setBeatSystem(this.beatSystem);
    enemy.setEnemyBullets(this.enemyBullets);
    const diff = this.spawner.getDifficulty();
    enemy.initHealth(survivorEnemyHealth('mortar_handler', diff, this.heat.enemyHealthMult));
    enemy.setGlobalSpeedMult(this.upgrades.enemySpeedMult * (1 + diff * 0.04));
    enemy.setAlwaysAggressive(true);
    enemy.setAiSmartness(0.55);
    this.enemyGroup.add(enemy);
    this.enemies.push(enemy);
    this.aliveEnemyCount++;
    this.mortarHandler = enemy;
    enemy.setAlpha(0);
    enemy.engageImmediately();
    this.tweens.add({ targets: enemy, alpha: 1, duration: 260 });
    this.effects.enemyPulseHit(enemy.x, enemy.y);
    return true;
  }

  private pickMortarHandlerSpawn(): { x: number; y: number } | null {
    const player = this.player;
    for (let attempt = 0; attempt < 20; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Phaser.Math.FloatBetween(MORTAR_HANDLER_SPAWN_MIN_DIST, MORTAR_HANDLER_SPAWN_MAX_DIST);
      const x = player.x + Math.cos(angle) * dist;
      const y = player.y + Math.sin(angle) * dist;
      if (Phaser.Math.Distance.Between(x, y, player.x, player.y) >= MORTAR_HANDLER_SPAWN_MIN_DIST * 0.9) {
        return { x, y };
      }
    }
    return null;
  }

  private onMortarHandlerKilled(): void {
    this.mortarHandler = undefined;
    this.mortarSpawner.setArmed(false);
    this.mortarHandlerRespawnBeats = MORTAR_HANDLER_RESPAWN_BEATS;
    this.offScreenIndicator.hide();
  }

  private trySpawnCeo(delta: number): void {
    if (!getSettings().ceoSpawnEnabled) return;
    if (!this.runTimerStarted || this.gameOver || this.gameplayPaused) return;
    if (this.ceoEnemy?.active) return;

    if (this.ceoEnemy && !this.ceoEnemy.active) {
      this.ceoEnemy = undefined;
    }

    this.ceoSpawnTimer -= delta;
    if (this.ceoSpawnTimer > 0) return;
    this.ceoSpawnTimer = CEO_SPAWN_INTERVAL_MS;
    this.spawnCeo();
  }

  private spawnCeo(): boolean {
    if (this.ceoEnemy?.active) return false;
    const pos = this.pickCeoSpawn();
    if (!pos) return false;

    const enemy = new Enemy(this, { x: pos.x, y: pos.y, type: 'ceo' } as LevelEnemySpawn & {
      x: number;
      y: number;
    });
    enemy.setTarget(this.player);
    if (this.scarecrows.some((s) => s.active)) this.syncEnemyAggro();
    enemy.setBeatSystem(this.beatSystem);
    const diff = this.spawner.getDifficulty();
    enemy.initHealth(survivorEnemyHealth('ceo', diff, this.heat.enemyHealthMult));
    enemy.onDamaged = () => this.onCeoDamaged(enemy);
    this.enemyGroup.add(enemy);
    this.enemies.push(enemy);
    this.aliveEnemyCount++;
    this.ceoEnemy = enemy;
    enemy.setAlpha(0);
    this.tweens.add({ targets: enemy, alpha: 1, duration: 320 });
    this.effects.enemyPulseHit(enemy.x, enemy.y);
    this.ceoChenipan.start();
    return true;
  }

  private pickCeoSpawn(): { x: number; y: number } | null {
    const player = this.player;
    for (let attempt = 0; attempt < 24; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Phaser.Math.FloatBetween(CEO_SPAWN_MIN_DIST, CEO_SPAWN_MAX_DIST);
      const x = player.x + Math.cos(angle) * dist;
      const y = player.y + Math.sin(angle) * dist;
      if (Phaser.Math.Distance.Between(x, y, player.x, player.y) >= CEO_SPAWN_MIN_DIST * 0.85) {
        return { x, y };
      }
    }
    return null;
  }

  private onCeoDamaged(enemy: Enemy): void {
    if (!enemy.active || enemy.enemyType !== 'ceo') return;
    this.sfx.playCeoScream();
    enemy.fleeFrom(this.player.x, this.player.y);
  }

  private onCeoKilled(): void {
    this.ceoEnemy = undefined;
    this.ceoChenipan.stop();
    this.ceoOffScreenIndicator.hide();
    this.ceoSpawnTimer = CEO_SPAWN_INTERVAL_MS;
  }

  private trySpawnVehicle(delta: number): void {
    if (!this.runTimerStarted || this.gameOver || this.gameplayPaused) return;
    if (this.spawner.getDifficulty() < VEHICLE_SPAWN_MIN_DIFFICULTY) return;
    if (this.vehicleEnemy?.active) return;

    if (this.vehicleEnemy && !this.vehicleEnemy.active) {
      this.vehicleEnemy = undefined;
    }

    this.vehicleSpawnTimer -= delta;
    if (this.vehicleSpawnTimer > 0) return;
    this.vehicleSpawnTimer = VEHICLE_SPAWN_INTERVAL_MS;
    if (!this.spawnVehicle()) {
      this.vehicleSpawnTimer = 20000;
    }
  }

  private spawnVehicle(): boolean {
    if (this.vehicleEnemy?.active) return false;
    const pos = this.pickVehicleSpawn();
    if (!pos) return false;

    const enemy = this.spawnEnemy({ x: pos.x, y: pos.y, type: 'vehicle' });
    this.vehicleEnemy = enemy;
    this.effects.enemyPulseHit(enemy.x, enemy.y);
    this.cameras.main.shake(180, 0.008);
    return true;
  }

  private pickVehicleSpawn(): { x: number; y: number } | null {
    const player = this.player;
    for (let attempt = 0; attempt < 24; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Phaser.Math.FloatBetween(VEHICLE_SPAWN_MIN_DIST, VEHICLE_SPAWN_MAX_DIST);
      const x = player.x + Math.cos(angle) * dist;
      const y = player.y + Math.sin(angle) * dist;
      if (Phaser.Math.Distance.Between(x, y, player.x, player.y) >= VEHICLE_SPAWN_MIN_DIST * 0.85) {
        return { x, y };
      }
    }
    return null;
  }

  private updateVehicleChargeCollisions(): void {
    for (const enemy of this.enemies) {
      if (!enemy.active || enemy.enemyType !== 'vehicle') continue;
      enemy.processChargeCollisions(
        this.player,
        this.enemies,
        () => {
          if (this.player.takeDamage(1) && this.player.active && this.upgrades.thornsLevel > 0) {
            this.applyThornsPulse();
          }
        },
        (other, x, y) => {
          this.applyEnemyDeathFx(x, y, other.enemyType);
          this.onEnemyKilled(x, y, other.enemyType);
        },
      );
    }
  }

  private registerMortarStrike(strike: MortarStrike): void {
    strike.onExplode = (x, y, radius) => this.handleMortarExplosion(x, y, radius);
    this.mortarStrikes.push(strike);
  }

  private handleMortarExplosion(x: number, y: number, radius: number): void {
    if (this.gameOver || this.gameplayPaused) return;
    this.sfx.playExplosion();
    this.effects.explosion(x, y, radius);

    if (!this.player.active) return;
    if (Phaser.Math.Distance.Between(x, y, this.player.x, this.player.y) <= radius) {
      this.player.takeDamage(1);
    }
  }

  private compactMortarStrikes(): void {
    if (this.mortarStrikes.length <= 8) return;
    this.mortarStrikes = this.mortarStrikes.filter((s) => s.active);
  }

  private compactPickups(): void {
    if (this.pickups.length <= 8) return;
    this.pickups = this.pickups.filter((p) => p.active);
  }

  private registerPickup(pickup: SurvivorPickup): void {
    this.pickupGroup.add(pickup);
    this.pickups.push(pickup);
  }

  private collectPickup(pickup: SurvivorPickup): void {
    if (!pickup.canCollect() || this.gameplayPaused) return;

    switch (pickup.kind) {
      case 'heal':
        this.sfx.playPickup('heal');
        if (this.player.health < this.player.maxHealth) {
          this.player.health = Math.min(this.player.health + 1, this.player.maxHealth);
          this.player.onHealthChanged?.();
          this.effects.enemyPulseHit(this.player.x, this.player.y);
          this.showUpgradeToast('+1 HP');
        } else {
          this.collectXp(Math.round(8 * this.xpGainMult));
          this.showUpgradeToast('FULL — +XP');
        }
        break;
      case 'xp':
        this.sfx.playPickup('xp');
        this.collectXp(Math.round(pickup.xpValue * this.xpGainMult));
        break;
      case 'upgrade':
        if (pickup.upgradeDef) {
          const label = this.applyUpgradeId(pickup.upgradeDef.id);
          this.sfx.playPickup('upgrade');
          this.showUpgradeToast(label, pickup.upgradeDef.color);
        }
        break;
      case 'magnet':
        this.sfx.playPickup('magnet');
        this.applyMagnetBurst();
        this.showUpgradeToast('MAGNET BURST', COLORS.perfect);
        break;
      case 'shield':
        this.sfx.playPickup('shield');
        this.player.grantShield(SURVIVOR_SHIELD_DURATION_MS);
        this.effects.shieldActivate(this.player.x, this.player.y);
        this.syncShieldRing();
        this.showUpgradeToast('SHIELD', COLORS.neonCyan);
        break;
    }

    pickup.collect();
    this.compactPickups();
  }

  private recycleDistantPickups(): void {
    const px = this.player.x;
    const py = this.player.y;
    for (const pickup of this.pickups) {
      if (!pickup.active) continue;
      if (Phaser.Math.Distance.Between(px, py, pickup.x, pickup.y) > SURVIVOR_PICKUP_RECYCLE_DIST) {
        pickup.expire();
      }
    }
  }

  private updatePickups(now: number): void {
    for (const pickup of this.pickups) {
      if (pickup.active) pickup.tick(now);
    }
    this.recycleDistantPickups();
  }

  private applyMagnetBurst(): void {
    const px = this.player.x;
    const py = this.player.y;
    const activeOrbs = this.xpOrbs.filter((orb) => orb.active && orb.canCollect());

    let burstRadius = 160;
    for (const orb of activeOrbs) {
      const dist = Phaser.Math.Distance.Between(px, py, orb.x, orb.y);
      if (dist > burstRadius) burstRadius = dist;
    }
    this.effects.magnetBurst(px, py, burstRadius + 48);

    for (const orb of activeOrbs) {
      this.effects.magnetOrbTrail(orb.x, orb.y, px, py);
      orb.vacuumTo(px, py, () => {
        if (orb.canCollect()) this.collectOrb(orb);
      });
    }
  }

  private syncShieldRing(): void {
    if (!this.player.hasActiveShield) {
      this.shieldRing?.destroy();
      this.shieldRingFill?.destroy();
      this.shieldRing = undefined;
      this.shieldRingFill = undefined;
      return;
    }

    if (!this.shieldRing) {
      this.shieldRingFill = this.add
        .circle(this.player.x, this.player.y, 26, COLORS.neonCyan, 0.08)
        .setDepth(9)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.shieldRing = this.add
        .circle(this.player.x, this.player.y, 26, COLORS.neonCyan, 0)
        .setStrokeStyle(3, COLORS.neonCyan, 0.55)
        .setDepth(10);
    }
  }

  private updateShieldRing(): void {
    if (!this.player.hasActiveShield) {
      this.syncShieldRing();
      return;
    }

    this.syncShieldRing();
    if (!this.shieldRing) return;

    const remaining = this.player.shieldRemainingMs;
    const frac = Phaser.Math.Clamp(remaining / SURVIVOR_SHIELD_DURATION_MS, 0, 1);
    const radius = 22 + frac * 8;
    const alpha = 0.35 + frac * 0.35;

    this.shieldRing.setPosition(this.player.x, this.player.y).setRadius(radius);
    this.shieldRingFill?.setPosition(this.player.x, this.player.y).setRadius(radius);
    this.shieldRing.setStrokeStyle(3, COLORS.neonCyan, alpha);
    this.shieldRingFill?.setFillStyle(COLORS.neonCyan, 0.05 + frac * 0.07);

    if (remaining < 1500) {
      const blink = Math.sin(this.time.now * 0.02) > 0 ? 1 : 0.35;
      this.shieldRing.setAlpha(blink);
      this.shieldRingFill?.setAlpha(blink);
    } else {
      this.shieldRing.setAlpha(1);
      this.shieldRingFill?.setAlpha(1);
    }
  }

  private pulseBeatShield(): void {
    if (!this.shieldRing?.active) return;
    this.shieldRing.setStrokeStyle(4, COLORS.neonCyan, 0.95);
    this.shieldRingFill?.setFillStyle(COLORS.neonCyan, 0.16);
  }

  private pulseShieldRing(): void {
    if (!this.shieldRing?.active) return;
    this.shieldRing.setStrokeStyle(4, COLORS.neonCyan, 1);
    this.tweens.add({
      targets: [this.shieldRing, this.shieldRingFill],
      scaleX: 1.12,
      scaleY: 1.12,
      duration: 90,
      yoyo: true,
      onComplete: () => {
        this.shieldRing?.setScale(1);
        this.shieldRingFill?.setScale(1);
        this.updateShieldRing();
      },
    });
  }

  private announceWave(title: string, subtitle: string, accent: number = COLORS.neonPink): void {
    const { width } = this.scale;
    const hex = `#${accent.toString(16).padStart(6, '0')}`;
    const cy = GAMEPLAY_BANNER_Y;
    const banner = this.add
      .rectangle(width / 2, cy, width, 48, 0x000000, 0.82)
      .setScrollFactor(0)
      .setDepth(480);

    const titleText = this.add
      .text(width / 2, cy - 10, title, {
        fontFamily: 'Courier New',
        fontSize: '18px',
        color: hex,
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(481);

    const subText = this.add
      .text(width / 2, cy + 12, subtitle, {
        fontFamily: 'Courier New',
        fontSize: '11px',
        color: '#888899',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(481);

    this.tweens.add({
      targets: [banner, titleText, subText],
      alpha: 0,
      duration: 2200,
      delay: 1400,
      onComplete: () => {
        banner.destroy();
        titleText.destroy();
        subText.destroy();
      },
    });

    this.cameras.main.flash(160, (accent >> 16) & 0xff, (accent >> 8) & 0xff, accent & 0xff, false);
  }

  private spawnWaveEnemy(spawn: {
    x: number;
    y: number;
    type: EnemyType;
    formation: WaveFormationConfig;
    eliteRule?: EliteRuleId;
  }): void {
    const enemy = this.spawnEnemy(spawn);
    if (spawn.eliteRule && spawn.eliteRule !== 'none') {
      enemy.setEliteRule(spawn.eliteRule);
    }
    enemy.applyWaveFormation(spawn.formation);
    enemy.engageImmediately();
  }

  private spawnEnemy(spawn: { x: number; y: number; type: EnemyType }): Enemy {
    const enemy = new Enemy(this, spawn as LevelEnemySpawn & { x: number; y: number });
    enemy.setTarget(this.player);
    if (this.scarecrows.some((s) => s.active)) this.syncEnemyAggro();
    enemy.setBeatSystem(this.beatSystem);
    enemy.setEnemyBullets(this.enemyBullets);
    enemy.setGameplaySuspendedCheck(() =>
      this.isLevelUpFrozen()
      || this.isGameplayBlocked()
      || this.pauseController.isCountdownActive(),
    );
    const diff = this.spawner.getDifficulty();
    enemy.initHealth(survivorEnemyHealth(spawn.type, diff, this.heat.enemyHealthMult));
    enemy.setGlobalSpeedMult(this.upgrades.enemySpeedMult * (1 + diff * 0.06));
    enemy.setAlwaysAggressive(true);
    enemy.setAiSmartness(survivorAiSmartness(diff));
    if (spawn.type === 'shooter' && diff > 1.6 && Math.random() < 0.35) {
      enemy.setDownbeatOnlyShots(true);
    }
    if (
      (spawn.type === 'chase' || spawn.type === 'runner') &&
      diff > 1.8 &&
      Math.random() < 0.3
    ) {
      enemy.setBarCharge(true);
    }
    this.enemyGroup.add(enemy);
    this.enemies.push(enemy);
    this.aliveEnemyCount++;
    if (spawn.type === 'vehicle') {
      separateVehicleFromOthers(enemy, this.enemies);
      separateVehicleFromPlayer(enemy, this.player.x, this.player.y);
    }
    enemy.setAlpha(0);
    enemy.engageImmediately();
    this.tweens.add({ targets: enemy, alpha: 1, duration: 200 });
    return enemy;
  }

  private onEnemyKilled(
    x: number,
    y: number,
    type: EnemyType,
    scoreQuality: ShotQuality = 'offbeat',
    awardScore = true,
  ): void {
    if (awardScore) {
      this.scoreSystem.awardKill(x, y, type, scoreQuality);
      this.spawnXpOrbsFromKill(x, y, xpForEnemyType(type));
    }
    this.aliveEnemyCount = Math.max(0, this.aliveEnemyCount - 1);
    this.activeEnemyCacheFrame = -1;
    this.player.notifyKill();
    if (type === 'mortar_handler') {
      this.onMortarHandlerKilled();
    }
    if (type === 'ceo') {
      this.onCeoKilled();
    }
    if (type === 'vehicle') {
      this.vehicleEnemy = undefined;
    }
  }

  private applyEnemyDeathFx(x: number, y: number, type: EnemyType): void {
    if (type === 'vehicle') {
      this.runVehicleExplosion(x, y);
      return;
    }
    const bloom = cosmeticBloomFromStreak(this.player.getPerfectStreak());
    this.effects.enemyKill(x, y, bloom);
  }

  private runVehicleExplosion(x: number, y: number): void {
    triggerVehicleExplosion(x, y, {
      effects: this.effects,
      enemies: this.enemies,
      playExplosionSfx: () => this.sfx.playExplosion(),
      getPlayerHit: () => ({
        x: this.player.x,
        y: this.player.y,
        active: this.player.active && !this.gameOver && !this.isLevelUpFrozen(),
      }),
      onPlayerDamaged: () => {
        if (this.player.takeDamage(1) && this.player.active && this.upgrades.thornsLevel > 0) {
          this.applyThornsPulse();
        }
      },
      onEnemyKilled: (ex, ey, t) => this.onEnemyKilled(ex, ey, t),
      onEnemyDeathFx: (ex, ey, t) => this.applyEnemyDeathFx(ex, ey, t),
    });
  }

  private spawnXpOrbsFromKill(x: number, y: number, value: number): void {
    const mult = this.upgrades.orbDropMult;
    let drops = Math.floor(mult);
    if (Math.random() < mult - drops) drops += 1;
    drops = Math.max(1, drops);

    for (let i = 0; i < drops; i++) {
      const spread = drops > 1 ? 14 : 0;
      const ox = x + Phaser.Math.Between(-spread, spread);
      const oy = y + Phaser.Math.Between(-spread, spread);
      this.spawnXpOrb(ox, oy, value);
    }
  }

  private spawnXpOrb(x: number, y: number, value: number): void {
    const activeCount = this.pruneXpOrbs();
    if (activeCount >= MAX_XP_ORBS) {
      // Cap reached — grant XP directly so kills never silently stop leveling.
      this.collectXp(Math.round(value * this.xpGainMult));
      return;
    }
    const orb = new XpOrb(this, x, y, value);
    this.xpGroup.add(orb);
    this.xpOrbs.push(orb);
  }

  private collectXp(value: number): void {
    const levels = this.progression.addXp(value);
    if (levels > 0) this.pendingLevelUps += levels;
    this.updateHud();
    this.tryShowLevelUp();
  }

  private get xpGainMult(): number {
    return this.upgrades.xpValueMult * getSurvivorXpMult();
  }

  private tryShowLevelUp(): void {
    if (this.pendingLevelUps <= 0 || this.upgradePanel.isActive() || this.gameOver) return;
    if (this.metaPerks.isStreakBlockingOverlays()) return;
    const wasPaused = this.gameplayPaused;
    this.gameplayPaused = true;
    if (!wasPaused) {
      this.pauseAbilityCooldowns();
    }
    this.ceoChenipan.stop();
    if (this.physics) {
      this.physics.pause();
    }
    this.freezeCombatants();
    this.crosshair.setCombatActive(false);
    Crosshair.restoreCursor(this);
    this.player.setCombatInputEnabled(false);
    this.upgradePanel.show(
      this.progression.level,
      (id) => this.upgrades.isMaxed(id),
      (id) => this.upgrades.getLevel(id),
    );
  }

  private isGameplayBlocked(): boolean {
    return this.pauseController.blocksGameplay() || (this.adminConsole?.isOpen() ?? false);
  }

  private isScoringActive(): boolean {
    return this.runTimerStarted
      && !this.gameOver
      && !this.gameplayPaused
      && !this.isGameplayBlocked();
  }

  private pauseAbilityCooldowns(): void {
    const now = this.time.now;
    this.player.pauseAbilityCooldowns(now);
    this.rapidFire.pauseCooldowns(now);
    this.metaPerks.pauseCooldowns(now);
  }

  private resumeAbilityCooldowns(): void {
    const now = this.time.now;
    this.player.resumeAbilityCooldowns(now);
    this.rapidFire.resumeCooldowns(now);
    this.metaPerks.resumeCooldowns(now);
  }

  private setupAdminConsole(): AdminConsole | null {
    return createAdminConsole({
      scene: this,
      canOpen: () =>
        !this.gameOver &&
        !this.leavingRun &&
        !this.pauseController.isCountdownActive() &&
        !this.pauseController.isPausedMenu() &&
        !this.gameplayPaused &&
        !this.upgradePanel.isActive(),
      suspendGameplay: () => {
        if (this.adminSuspended) return;
        const now = this.time.now;
        this.beatSystem.pause(now);
        this.audioManager.pause();
        this.physics.pause();
        Enemy.stopAllVehicleHorns(this.enemies);
        this.player.setVelocity(0, 0);
        this.player.setCombatInputEnabled(false);
        this.input.keyboard?.resetKeys();
        this.crosshair.setCombatActive(false);
        Crosshair.restoreCursor(this);
        this.ceoChenipan.stop();
        this.adminSuspended = true;
        this.pauseAbilityCooldowns();
      },
      resumeGameplay: () => {
        if (this.adminSuspended) {
          const now = this.time.now;
          this.beatSystem.resume(now);
          this.audioManager.resume();
          this.physics.resume();
          this.adminSuspended = false;
          this.resumeAbilityCooldowns();
          this.flushAdminDeferredRhythm(now);
        }

        if (
          this.gameOver ||
          this.leavingRun ||
          this.pauseController.isPausedMenu() ||
          this.gameplayPaused ||
          this.upgradePanel.isActive()
        ) {
          return;
        }
        this.input.keyboard?.resetKeys();
        this.player.refreshKeyBindings();
        this.metaPerks.refreshKeyBindings();
        this.player.setVelocity(0, 0);
        this.player.setCombatInputEnabled(true);
        this.crosshair.setCombatActive(true);
        if (this.ceoEnemy?.active) this.ceoChenipan.start();
        if (this.adminDeferLevelUp) {
          this.adminDeferLevelUp = false;
          this.tryShowLevelUp();
        }
      },
      actions: {
        grantUpgrade: (id) => { this.applyCheatUpgrade(id); },
        getUpgradeLevel: (id) => this.upgrades.getLevel(id),
        isUpgradeMaxed: (id) => this.upgrades.isMaxed(id),
        maxUpgrade: (id) => {
          while (!this.upgrades.isMaxed(id)) this.applyCheatUpgrade(id);
        },
        maxAllUpgrades: () => {
          for (const def of ALL_UPGRADE_POOL) {
            while (!this.upgrades.isMaxed(def.id)) this.applyCheatUpgrade(def.id);
          }
        },
        clearAllUpgrades: () => this.adminClearUpgrades(),
        healFull: () => {
          this.player.health = this.player.maxHealth;
          this.updateLifeBar();
        },
        toggleGodMode: () => {
          this.player.setAdminGodMode(!this.player.isAdminGodMode);
          return this.player.isAdminGodMode;
        },
        isGodMode: () => this.player.isAdminGodMode,
        killAllEnemies: () => this.adminKillAllEnemies(),
        spawnEnemy: (type) => this.adminSpawnEnemy(type),
        addXp: (amount) => {
          const levels = this.progression.addXp(amount);
          this.pendingLevelUps += levels;
          if (levels > 0) this.adminDeferLevelUp = true;
          this.updateHud();
        },
        addSkillCoins: (amount) => grantSkillCoins(amount),
        forceLevelUp: () => {
          const levels = this.progression.addXp(this.progression.xpToNext - this.progression.xp);
          this.pendingLevelUps += levels;
          if (levels > 0) this.adminDeferLevelUp = true;
          this.updateHud();
        },
        triggerRapidFire: () => {
          this.adminPendingRapidFire = true;
        },
        clearRapidFireCooldown: () => {
          this.rapidFire.clearCooldown();
          this.updateAbilityHud();
        },
        resyncRhythm: () => {
          this.adminDeferRhythmSync = true;
          this.adminDeferPlaybackResync = true;
        },
        getStatusSummary: () =>
          `Lv.${this.progression.level} · HP ${this.player.health}/${this.player.maxHealth} · Kills ${this.kills}`,
      },
    });
  }

  private adminClearUpgrades(): void {
    this.upgrades = new PlayerUpgrades();
    this.rapidFire.reset();
    this.destroyDeployables();
    this.player.setUpgrades(this.upgrades);
    this.syncSurvivorPlayerHealth(true);
    this.syncAuraRing();
    this.syncEnemyAiSmartness();
    for (const enemy of this.enemies) {
      if (enemy.active) {
        enemy.setGlobalSpeedMult(this.upgrades.enemySpeedMult * (1 + this.spawner.getDifficulty() * 0.04));
      }
    }
    this.adminDeferRhythmSync = true;
    this.adminPendingRapidFire = false;
    this.updateHud();
  }

  /** Apply rhythm / rapid-fire side effects after admin closes (never while beat is paused). */
  private flushAdminDeferredRhythm(nowMs: number): void {
    const pendingRapid = this.adminPendingRapidFire;
    const pendingSync = this.adminDeferRhythmSync;
    const pendingPlaybackResync = this.adminDeferPlaybackResync;
    this.adminPendingRapidFire = false;
    this.adminDeferRhythmSync = false;
    this.adminDeferPlaybackResync = false;

    if (!pendingSync && !pendingRapid && !pendingPlaybackResync) return;

    this.upgrades.syncBeatSystem(
      this.beatSystem,
      this.getActiveBeatWindow(),
      nowMs,
      this.rapidFire.isActive,
    );
    this.syncRhythmSettings(true);

    if (pendingRapid) {
      this.rapidFire.clearCooldown();
      if (this.rapidFire.tryActivate(nowMs)) {
        syncBeatToPlayback(this.beatSystem, this.audioManager, nowMs);
      }
      this.updateAbilityHud();
    }
  }

  private adminKillAllEnemies(): void {
    for (const enemy of this.enemies) {
      if (!enemy.active) continue;
      if (enemy.takeDamage(9999)) {
        this.applyEnemyDeathFx(enemy.x, enemy.y, enemy.enemyType);
      }
    }
  }

  private adminSpawnEnemy(type: EnemyType): void {
    if (type === 'vehicle') {
      const pos = pickVehicleSpawnNearPlayer(this.player.x, this.player.y, this.enemies, 240, 420);
      if (!pos) {
        const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
        const dist = Phaser.Math.Between(320, 420);
        this.spawnEnemy({
          x: this.player.x + Math.cos(angle) * dist,
          y: this.player.y + Math.sin(angle) * dist,
          type,
        });
        return;
      }
      this.spawnEnemy({ x: pos.x, y: pos.y, type });
      return;
    }

    const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
    const dist = Phaser.Math.Between(280, 420);
    this.spawnEnemy({
      x: this.player.x + Math.cos(angle) * dist,
      y: this.player.y + Math.sin(angle) * dist,
      type,
    });
  }

  private applyCheatUpgrade(id: UpgradeId): void {
    this.upgrades.apply(id);
    this.adminDeferRhythmSync = true;
    this.player.setUpgrades(this.upgrades, { preserveHealth: true });
    this.syncSurvivorPlayerHealth();
    if (id === 'drone_turret' || id === 'turret_swarm') this.spawnDroneTurret();
    if (id === 'drone_turret' || id === 'turret_swarm' || id === 'turret_follow' || id === 'turret_rapid') {
      this.refreshTurretStats();
    }
    if (id === 'scarecrow_decoy' || id === 'scarecrow_bulk' || id === 'scarecrow_wide') {
      if (id === 'scarecrow_decoy') this.spawnScarecrow();
      this.refreshScarecrowStats();
    }
    if (id === 'mortar_beacon' || id === 'mortar_wide' || id === 'mortar_rapid') {
      if (id === 'mortar_beacon') this.spawnMortarBeacon();
      this.refreshMortarBeaconStats();
    }
    this.syncAuraRing();
    this.updateHud();
  }

  private applyUpgradeId(id: UpgradeId): string {
    const label = this.upgrades.apply(id);
    this.upgrades.syncBeatSystem(
      this.beatSystem,
      this.getActiveBeatWindow(),
      this.time.now,
      this.rapidFire.isActive,
    );
    this.syncRhythmSettings(true);
    this.player.setUpgrades(this.upgrades, { preserveHealth: true });
    this.syncSurvivorPlayerHealth();
    this.player.health = Math.min(this.player.health + 1, this.player.maxHealth);
    if (id === 'drone_turret' || id === 'turret_swarm') this.spawnDroneTurret();
    if (id === 'drone_turret' || id === 'turret_swarm' || id === 'turret_follow' || id === 'turret_rapid') {
      this.refreshTurretStats();
    }
    if (id === 'scarecrow_decoy' || id === 'scarecrow_bulk' || id === 'scarecrow_wide') {
      if (id === 'scarecrow_decoy') this.spawnScarecrow();
      this.refreshScarecrowStats();
    }
    if (id === 'mortar_beacon' || id === 'mortar_wide' || id === 'mortar_rapid') {
      if (id === 'mortar_beacon') this.spawnMortarBeacon();
      this.refreshMortarBeaconStats();
    }
    this.syncAuraRing();
    this.updateHud();
    return label;
  }

  private applyUpgradeChoice(id: UpgradeId): void {
    const label = this.applyUpgradeId(id);
    this.showUpgradeToast(label);
    this.pendingLevelUps--;

    if (this.pendingLevelUps > 0) {
      this.time.delayedCall(200, () => this.tryShowLevelUp());
    } else {
      this.gameplayPaused = false;
      this.resumeAbilityCooldowns();
      if (this.physics) {
        this.physics.resume();
      }
      this.crosshair.setCombatActive(true);
      this.player.setCombatInputEnabled(true);
      if (this.ceoEnemy?.active) this.ceoChenipan.start();
    }
  }

  /** Stop drift / beat steps while level-up menu is open. */
  private freezeCombatants(): void {
    Enemy.stopAllVehicleHorns(this.enemies);
    this.player.setVelocity(0, 0);
    for (const enemy of this.enemies) {
      if (!enemy.active) continue;
      enemy.setVelocity(0, 0);
    }
    this.enemyBullets.getChildren().forEach((b) => {
      const bullet = b as EnemyBullet;
      if (bullet.active) bullet.deactivate();
    });
  }

  private isLevelUpFrozen(): boolean {
    return this.gameplayPaused || this.upgradePanel.isActive();
  }

  private showUpgradeToast(text: string, color = 0x00ff88): void {
    const toast = this.add.text(this.scale.width / 2, 100, text, {
      fontFamily: 'Courier New',
      fontSize: '18px',
      color: `#${color.toString(16).padStart(6, '0')}`,
      fontStyle: 'bold',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(450);
    this.tweens.add({ targets: toast, alpha: 0, y: 80, duration: 900, onComplete: () => toast.destroy() });
  }

  private handleGrenadeExplosion(x: number, y: number, radius: number): void {
    if (this.gameOver || this.gameplayPaused) return;
    this.sfx.playExplosion();
    this.effects.explosion(x, y, radius);
    this.explodeAt(x, y, radius);

    const clusters = this.upgrades.grenadeClusterCount;
    for (let i = 0; i < clusters; i++) {
      const angle = (i / Math.max(1, clusters)) * Math.PI * 2 + 0.6;
      const dist = radius * 0.55;
      const cx = x + Math.cos(angle) * dist;
      const cy = y + Math.sin(angle) * dist;
      const subR = radius * 0.42;
      this.effects.explosion(cx, cy, subR);
      this.explodeAt(cx, cy, subR);
    }
  }

  private applyGrenadeHit(enemy: Enemy, gx: number, gy: number, radius: number): void {
    if (!enemy.active) return;
    if (Phaser.Math.Distance.Between(gx, gy, enemy.x, enemy.y) > radius) return;

    const ex = enemy.x;
    const ey = enemy.y;
    const type = enemy.enemyType;
    const damage = Math.max(1, Math.round(GRENADE_DAMAGE * this.upgrades.grenadeDamageMult));

    if (enemy.takeDamage(damage, { source: 'explosion', onBeat: true })) {
      this.applyEnemyDeathFx(ex, ey, type);
      this.onEnemyKilled(ex, ey, type);
    }

    if (this.upgrades.grenadeNapalmLevel > 0 && enemy.active) {
      const slow = Math.max(0.35, 1 - this.upgrades.grenadeNapalmLevel * 0.18);
      enemy.applySlow(slow, this.beatSystem.beatIntervalMs);
    }
  }

  private applyDashStriker(): void {
    const dmg = this.upgrades.dashStrikerDamage;
    if (!this.player.dashing || dmg <= 0) return;

    for (const enemy of this.enemies) {
      if (!enemy.active) continue;
      if (Phaser.Math.Distance.Between(this.player.x, this.player.y, enemy.x, enemy.y) > 24) continue;
      if (!this.player.markDashStrikerHit(enemy)) continue;

      const ex = enemy.x;
      const ey = enemy.y;
      const type = enemy.enemyType;
      if (enemy.takeDamage(dmg, { source: 'melee', onBeat: true })) {
        this.applyEnemyDeathFx(ex, ey, type);
        this.onEnemyKilled(ex, ey, type);
      }
    }
  }

  private updateRailIonTrails(now: number): void {
    if (this.railIonTrails.length === 0) return;
    this.railIonTrails = this.railIonTrails.filter((trail) =>
      trail.update(now, this.enemies, (enemy, damage, onBeat) => {
        if (!enemy.active) return;
        const ex = enemy.x;
        const ey = enemy.y;
        const type = enemy.enemyType;
        if (enemy.takeDamage(damage, { source: 'bullet', onBeat })) {
          this.applyEnemyDeathFx(ex, ey, type);
          this.onEnemyKilled(ex, ey, type, onBeat ? 'perfect' : 'offbeat');
        }
      }),
    );
  }

  private computeBulletDamage(bullet: Bullet): number {
    const base = this.upgrades.computeBulletDamage(bullet.wasOnBeat);
    const deflectMult = getDeflectDamageMult(bullet);
    const chargeMult = bullet.damageMult;
    if (bullet.wasOnBeat) {
      return Math.max(1, Math.round(base * this.player.getComboMultiplier() * deflectMult * chargeMult));
    }
    return Math.max(1, Math.round(base * deflectMult * chargeMult));
  }

  private handleBulletEnemy(bullet: Bullet, enemy: Enemy): void {
    if (!bullet.active || !enemy.active) return;

    const damage = this.computeBulletDamage(bullet);
    const quality = bullet.shotQuality;
    const killed = damageEnemyWithBullet(enemy, bullet, damage, this.effects);

    if (this.upgrades.frostSlowLevel > 0 && enemy.active) {
      const slow = Math.max(0.35, 1 - this.upgrades.frostSlowLevel * 0.12);
      enemy.applySlow(slow, this.beatSystem.beatIntervalMs);
    }

    if (!killed) {
      this.scoreSystem.awardHit(enemy.x, enemy.y, quality);
      return;
    }

    const { x, y } = enemy;
    const enemyType = enemy.enemyType;
    if (bullet.explosiveRadius > 0) this.explodeAt(x, y, bullet.explosiveRadius);
    this.applyEnemyDeathFx(x, y, enemyType);
    this.onEnemyKilled(x, y, enemyType, quality);
    resolveBulletAfterKill(bullet);
    if (this.upgrades.chainRadius > 0) this.chainFrom(x, y);
  }

  private explodeAt(x: number, y: number, radius: number): void {
    for (const enemy of this.enemies) {
      this.applyGrenadeHit(enemy, x, y, radius);
    }
  }

  private chainFrom(x: number, y: number): void {
    const radius = this.upgrades.chainRadius;
    let closest: Enemy | null = null;
    let best = radius;
    for (const enemy of this.enemies) {
      if (!enemy.active) continue;
      const d = Phaser.Math.Distance.Between(x, y, enemy.x, enemy.y);
      if (d < best && d > 8) { best = d; closest = enemy; }
    }
    if (closest) {
      const ex = closest.x;
      const ey = closest.y;
      const type = closest.enemyType;
      if (closest.takeDamage(1)) {
        this.applyEnemyDeathFx(ex, ey, type);
        this.onEnemyKilled(ex, ey, type);
      }
    }
  }

  private applyNeonAura(): void {
    const r = this.upgrades.auraRadius;
    for (const enemy of this.enemies) {
      if (!enemy.active) continue;
      if (Phaser.Math.Distance.Between(this.player.x, this.player.y, enemy.x, enemy.y) <= r) {
        const ex = enemy.x;
        const ey = enemy.y;
        const type = enemy.enemyType;
        this.effects.enemyPulseHit(ex, ey);
        if (enemy.takeDamage(1)) {
          this.applyEnemyDeathFx(ex, ey, type);
          this.onEnemyKilled(ex, ey, type);
        }
      }
    }
  }

  private applyPulseRing(): void {
    const r = 72 + this.upgrades.pulseRingLevel * 36;
    this.effects.pulseRingWave(this.player.x, this.player.y, r);
    for (const enemy of this.enemies) {
      if (!enemy.active) continue;
      if (Phaser.Math.Distance.Between(this.player.x, this.player.y, enemy.x, enemy.y) <= r) {
        const ex = enemy.x;
        const ey = enemy.y;
        const type = enemy.enemyType;
        this.effects.enemyPulseHit(ex, ey);
        if (enemy.takeDamage(this.upgrades.pulseRingLevel)) {
          this.applyEnemyDeathFx(ex, ey, type);
          this.onEnemyKilled(ex, ey, type);
        }
      }
    }
  }

  private syncAuraRing(): void {
    if (!this.upgrades.auraDamage) {
      this.auraRing?.destroy();
      this.auraRing = undefined;
      return;
    }

    const r = this.upgrades.auraRadius;
    if (!this.auraRing) {
      this.auraRing = this.add.circle(this.player.x, this.player.y, r, COLORS.neonPink, 0)
        .setStrokeStyle(2, COLORS.neonPink, 0.28)
        .setDepth(2)
        .setScrollFactor(1);
    } else {
      this.auraRing.setRadius(r);
    }
    this.auraRing.setPosition(this.player.x, this.player.y);
  }

  private pulseAuraRing(): void {
    if (!this.auraRing?.active) return;
    this.auraRing.setStrokeStyle(2, COLORS.neonPink, 0.55);
    this.tweens.add({
      targets: this.auraRing,
      alpha: 0.85,
      duration: 60,
      yoyo: true,
      onComplete: () => {
        this.auraRing?.setStrokeStyle(2, COLORS.neonPink, 0.28);
        this.auraRing?.setAlpha(1);
      },
    });
  }

  private updateAuraRing(): void {
    if (!this.auraRing?.active || !this.upgrades.auraDamage) return;
    this.auraRing.setPosition(this.player.x, this.player.y);
    this.auraRing.setRadius(this.upgrades.auraRadius);
  }

  private applyThornsPulse(): void {
    const r = 80 + this.upgrades.thornsLevel * 25;
    this.effects.explosion(this.player.x, this.player.y, r * 0.35);
    for (const enemy of this.enemies) {
      if (!enemy.active) continue;
      if (Phaser.Math.Distance.Between(this.player.x, this.player.y, enemy.x, enemy.y) <= r) {
        const ex = enemy.x;
        const ey = enemy.y;
        const type = enemy.enemyType;
        if (enemy.takeDamage(1)) {
          this.applyEnemyDeathFx(ex, ey, type);
          this.onEnemyKilled(ex, ey, type);
        }
      }
    }
  }

  private fireKillStreakBullet(angle: number, speed: number): void {
    const bullet = this.bullets.get(this.player.x, this.player.y, bulletTextureKey(this)) as Bullet | null;
    if (!bullet) return;
    bullet.fire(angle, speed, true, {
      pierce: this.upgrades.pierceCount,
      homingStrength: 1.4,
      lifetimeMult: 0.85,
      sizeMult: this.upgrades.bulletSizeMult,
      waveAmp: this.upgrades.bulletWaveAmp,
      helixAmp: this.upgrades.bulletHelixAmp,
      beatLunge: this.upgrades.bulletBeatLunge,
    });
  }

  private fireBeatBarrage(): void {
    const count = 6 + this.upgrades.beatBarrageLevel * 2;
    const speed = 480;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const bullet = this.bullets.get(this.player.x, this.player.y, bulletTextureKey(this)) as Bullet | null;
      if (!bullet) continue;
      bullet.fire(angle, speed, true, {
        homingStrength: 1.2,
        lifetimeMult: 0.9,
        sizeMult: this.upgrades.bulletSizeMult,
        waveAmp: this.upgrades.bulletWaveAmp,
        helixAmp: this.upgrades.bulletHelixAmp,
        beatLunge: this.upgrades.bulletBeatLunge,
      });
    }
    this.effects.dashBurst(this.player.x, this.player.y, 0);
  }

  private getTurretStats(): TurretStats {
    return {
      followSpeed: this.upgrades.turretFollowSpeed,
      shotsPerBeat: this.upgrades.turretShotsPerBeat,
      bulletSpeedMult: this.upgrades.turretBulletSpeedMult,
      bulletSizeMult: this.upgrades.bulletSizeMult,
    };
  }

  private refreshTurretStats(): void {
    const stats = this.getTurretStats();
    for (const turret of this.turrets) {
      if (turret.active) turret.applyStats(stats);
    }
  }

  private spawnDroneTurret(): void {
    const maxTurrets = this.upgrades.maxDroneTurrets;
    if (maxTurrets <= 0) return;

    this.turrets = this.turrets.filter((t) => t.active);
    if (this.turrets.length >= maxTurrets) {
      this.turrets.shift()?.destroy();
    }

    const angle = Math.random() * Math.PI * 2;
    const dist = Phaser.Math.FloatBetween(50, 100);
    const x = this.player.x + Math.cos(angle) * dist;
    const y = this.player.y + Math.sin(angle) * dist;
    const turret = new SurvivorTurret(
      this,
      x,
      y,
      this.bullets,
      () => this.getActiveEnemies(),
      this.getTurretStats(),
    );
    this.turrets.push(turret);
  }

  private updateTurrets(delta: number): void {
    if (this.upgrades.droneTurretLevel <= 0) return;

    this.turretSpawnTimer -= delta;
    if (this.turretSpawnTimer <= 0) {
      this.spawnDroneTurret();
      this.turretSpawnTimer = Math.max(8000, 18000 - this.upgrades.droneTurretLevel * 2500);
    }

    const now = this.time.now;
    for (const turret of this.turrets) {
      if (turret.active) turret.tick(delta, this.player.x, this.player.y);
    }
    this.turrets = this.turrets.filter((t) => {
      if (!t.active || t.isExpired(now)) {
        if (t.active) t.destroy();
        return false;
      }
      return true;
    });
  }

  private destroyDeployables(): void {
    for (const strike of this.mortarStrikes) strike.destroy();
    this.mortarStrikes = [];
    for (const strike of this.alliedStrikes) strike.destroy();
    this.alliedStrikes = [];
    for (const scarecrow of this.scarecrows) scarecrow.destroy();
    this.scarecrows = [];
    for (const beacon of this.mortarBeacons) beacon.destroy();
    this.mortarBeacons = [];
    for (const turret of this.turrets) turret.destroy();
    this.turrets = [];
  }

  private refreshScarecrowStats(): void {
    const stats = this.upgrades.getScarecrowStats();
    for (const scarecrow of this.scarecrows) {
      if (scarecrow.active) scarecrow.applyStats(stats);
    }
  }

  private spawnScarecrow(): void {
    const max = this.upgrades.maxScarecrows;
    if (max <= 0) return;

    this.scarecrows = this.scarecrows.filter((s) => s.active);
    if (this.scarecrows.length >= max) {
      this.scarecrows.shift()?.destroy();
      this.syncEnemyAggro();
    }

    const angle = Math.random() * Math.PI * 2;
    const dist = Phaser.Math.FloatBetween(70, 130);
    const x = this.player.x + Math.cos(angle) * dist;
    const y = this.player.y + Math.sin(angle) * dist;
    const scarecrow = new SurvivorScarecrow(this, x, y, this.upgrades.getScarecrowStats());
    scarecrow.onDestroyed = () => {
      this.scarecrows = this.scarecrows.filter((s) => s !== scarecrow);
      this.syncEnemyAggro();
    };
    this.scarecrowGroup.add(scarecrow);
    this.scarecrows.push(scarecrow);
    this.syncEnemyAggro();
  }

  private updateScarecrows(delta: number): void {
    if (this.upgrades.scarecrowDecoyLevel <= 0) return;

    this.scarecrowSpawnTimer -= delta;
    if (this.scarecrowSpawnTimer <= 0) {
      this.spawnScarecrow();
      this.scarecrowSpawnTimer = Math.max(9000, 20000 - this.upgrades.scarecrowDecoyLevel * 2200);
    }

    for (const scarecrow of this.scarecrows) {
      if (scarecrow.active) scarecrow.tick();
    }
    this.scarecrows = this.scarecrows.filter((s) => s.active);
  }

  private syncEnemyAggro(): void {
    const decoys = this.scarecrows.filter((s) => s.active && s.health > 0);
    for (const enemy of this.getActiveEnemies()) {
      if (!enemy.active) continue;
      enemy.setTarget(this.pickEnemyTarget(enemy, decoys));
    }
  }

  private pickEnemyTarget(
    enemy: Enemy,
    decoys: SurvivorScarecrow[],
  ): Phaser.Physics.Arcade.Sprite {
    let bestDecoy: SurvivorScarecrow | null = null;
    let bestDist = Infinity;
    for (const decoy of decoys) {
      const d = Phaser.Math.Distance.Between(enemy.x, enemy.y, decoy.x, decoy.y);
      if (d <= decoy.tauntRadius && d < bestDist) {
        bestDist = d;
        bestDecoy = decoy;
      }
    }
    return bestDecoy ?? this.player;
  }

  private refreshMortarBeaconStats(): void {
    const stats = this.upgrades.getMortarBeaconStats();
    for (const beacon of this.mortarBeacons) {
      if (beacon.active) beacon.applyStats(stats);
    }
  }

  private spawnMortarBeacon(): void {
    const max = this.upgrades.maxMortarBeacons;
    if (max <= 0) return;

    this.mortarBeacons = this.mortarBeacons.filter((b) => b.active);
    if (this.mortarBeacons.length >= max) {
      this.mortarBeacons.shift()?.destroy();
    }

    const angle = Math.random() * Math.PI * 2;
    const dist = Phaser.Math.FloatBetween(90, 150);
    const x = this.player.x + Math.cos(angle) * dist;
    const y = this.player.y + Math.sin(angle) * dist;
    const beacon = new AlliedMortarBeacon(this, x, y, this.upgrades.getMortarBeaconStats());
    this.mortarBeacons.push(beacon);
  }

  private spawnAlliedMortarStrike(x: number, y: number, blastRadius: number, fuseBeats: number): void {
    const strike = new AlliedMortarStrike(this, x, y, blastRadius, fuseBeats);
    strike.onExplode = (sx, sy, radius) => this.handleAlliedMortarExplosion(sx, sy, radius);
    this.alliedStrikes.push(strike);
  }

  private handleAlliedMortarExplosion(x: number, y: number, radius: number): void {
    if (this.gameOver) return;
    this.effects.explosion(x, y, radius);
    this.effects.pulseRingWave(x, y, radius);
    if (this.gameplayPaused) return;
    for (const enemy of this.getActiveEnemies()) {
      if (!enemy.active) continue;
      if (Phaser.Math.Distance.Between(x, y, enemy.x, enemy.y) > radius) continue;
      if (enemy.takeDamage(1)) {
        this.onEnemyKilled(enemy.x, enemy.y, enemy.enemyType);
      }
    }
  }

  private updateMortarBeacons(delta: number): void {
    if (this.upgrades.mortarBeaconLevel <= 0) return;

    this.mortarBeaconSpawnTimer -= delta;
    if (this.mortarBeaconSpawnTimer <= 0) {
      this.spawnMortarBeacon();
      this.mortarBeaconSpawnTimer = Math.max(10000, 22000 - this.upgrades.mortarBeaconLevel * 2800);
    }

    const now = this.time.now;
    this.mortarBeacons = this.mortarBeacons.filter((beacon) => {
      if (!beacon.active || beacon.isExpired(now)) {
        if (beacon.active) beacon.destroy();
        return false;
      }
      return true;
    });
    if (this.alliedStrikes.length > 48) {
      this.alliedStrikes = this.alliedStrikes.filter((s) => s.active);
    }
  }

  private updateBulletsHoming(delta: number): void {
    const elapsedMs = this.beatSystem.getElapsedMs(this.time.now);
    const beatIntervalMs = this.beatSystem.beatIntervalMs;
    const beatIndex = Math.floor(elapsedMs / Math.max(1, beatIntervalMs));
    const flight = { elapsedMs, beatIntervalMs, beatIndex };

    let needsHoming = false;
    let needsFlight = false;
    for (const child of this.bullets.getChildren()) {
      const bullet = child as Bullet;
      if (!bullet.active) continue;
      if (bullet.homingStrength > 0) needsHoming = true;
      if (bullet.hasBeatMotion) needsFlight = true;
    }
    if (!needsHoming && !needsFlight) return;

    const targets = needsHoming ? this.getActiveEnemies() : [];
    for (const child of this.bullets.getChildren()) {
      const bullet = child as Bullet;
      if (!bullet.active) continue;
      if (needsHoming && bullet.homingStrength > 0) bullet.tickHoming(targets, delta);
      if (needsFlight && bullet.hasBeatMotion) bullet.tickFlight(delta, flight);
    }
  }

  private updateXpOrbs(): void {
    const magnet = this.upgrades.xpMagnetMult;
    const px = this.player.x;
    const py = this.player.y;
    for (const orb of this.xpOrbs) {
      if (!orb.active) continue;
      orb.tickMagnet(px, py, magnet, magnet);
    }
  }

  private createHud(): void {
    const { width, height } = this.scale;
    const m = this.hudMargin;

    this.levelText = this.add.text(m, m, 'LV 1', {
      fontFamily: 'Courier New', fontSize: '20px', color: '#00ff88', fontStyle: 'bold',
    }).setScrollFactor(0).setDepth(200);

    const barX = m;
    const barY = 44;
    const barW = 200;
    this.xpBarBg = this.add.rectangle(barX, barY, barW, 8, 0x2a2a3e, 1)
      .setOrigin(0, 0.5).setScrollFactor(0).setDepth(200);
    this.xpBarFill = this.add.rectangle(barX, barY, 0, 6, 0x00ff88, 1)
      .setOrigin(0, 0.5).setScrollFactor(0).setDepth(201);

    this.livesLabel = this.add.text(m, 62, 'LIVES', {
      fontFamily: 'Courier New', fontSize: '11px', color: '#888899',
    }).setScrollFactor(0).setDepth(200);
    this.buildLifeBar(8);

    this.hudText = this.add.text(m, height - 56, '', {
      fontFamily: 'Courier New', fontSize: '12px', color: '#aaaaaa',
    }).setScrollFactor(0).setDepth(200);

    this.controlsHint = this.add.text(width - m, height - 28, 'LMB SHOOT  •  F MELEE  •  ESC menu', {
      fontFamily: 'Courier New', fontSize: '9px', color: '#666677',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(200);

    this.grenadeHud = this.add.text(width - m, height - ABILITY_HUD_BASE_FROM_BOTTOM, '', {
      fontFamily: 'Courier New', fontSize: '10px', color: '#444455',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(200).setVisible(false);

    this.dashHud = this.add.text(width - m, height - ABILITY_HUD_BASE_FROM_BOTTOM, '', {
      fontFamily: 'Courier New', fontSize: '10px', color: '#444455',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(200).setVisible(false);

    this.vampiricHud = this.add.text(width - m, height - ABILITY_HUD_BASE_FROM_BOTTOM, 'VAMP: READY', {
      fontFamily: 'Courier New', fontSize: '10px', color: '#cc4466',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(200).setVisible(false);

    this.rapidFireHud = this.add.text(width - m, height - ABILITY_HUD_BASE_FROM_BOTTOM, 'NIGHTCORE: READY', {
      fontFamily: 'Courier New', fontSize: '10px', color: '#ffee00',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(200).setVisible(false);

    this.regenShieldHud = this.add.text(width - m, height - ABILITY_HUD_BASE_FROM_BOTTOM, 'AEGIS: READY', {
      fontFamily: 'Courier New', fontSize: '10px', color: '#66ccff',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(200).setVisible(false);

    this.medicHud = this.add.text(width - m, height - ABILITY_HUD_BASE_FROM_BOTTOM, 'MEDIC: READY', {
      fontFamily: 'Courier New', fontSize: '10px', color: '#66ff99',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(200).setVisible(false);

    this.bulletTimeHud = this.add.text(width - m, height - ABILITY_HUD_BASE_FROM_BOTTOM, 'CHRONO: READY', {
      fontFamily: 'Courier New', fontSize: '10px', color: '#88aaff',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(200).setVisible(false);

    this.killStreakHud = this.add.text(width - m, height - ABILITY_HUD_BASE_FROM_BOTTOM, `STREAK: 0/${KILL_STREAK_THRESHOLD}`, {
      fontFamily: 'Courier New', fontSize: '10px', color: '#887744',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(200).setVisible(false);

    registerHudInsetTarget(this, {
      applyLayout: (layout) => this.applyHudLayout(layout),
    });
    this.updateHud();
    this.lastThreatBucket = Math.floor(this.spawner.getDifficulty() * 2);
    if (this.heat.label) {
      this.difficultyToast?.show(this.heat.label, COLORS.neonYellow, 'heat-start');
    }
  }

  private applyHudLayout(layout: GameplayHudLayout): void {
    const { width, height } = this.scale;
    const m = this.hudMargin;
    const barY = 44;
    const livesY = 62;
    const lifeStartX = 70;
    const pipW = 16;
    const gap = 4;
    const { padTop, padSide, padBottom } = layout;

    this.levelText?.setPosition(hudLeft(m, padSide, this), hudTop(m, padTop, this));
    this.xpBarBg?.setPosition(hudLeft(m, padSide, this), hudTop(barY, padTop, this));
    this.xpBarFill?.setPosition(hudLeft(m, padSide, this), hudTop(barY, padTop, this));
    this.livesLabel?.setPosition(hudLeft(m, padSide, this), hudTop(livesY, padTop, this));

    for (let i = 0; i < this.lifePipBg.length; i++) {
      const x = hudLeft(lifeStartX + i * (pipW + gap), padSide, this);
      const y = hudTop(livesY, padTop, this);
      this.lifePipBg[i].setPosition(x, y);
      this.lifePipFill[i].setPosition(x, y);
    }

    this.hudText?.setPosition(hudLeft(m, padSide, this), hudBottom(height - 56, padBottom, this));
    this.controlsHint?.setPosition(hudRight(width - m, padSide, this), hudBottom(height - 28, padBottom, this));
    layoutAbilityHudStack(
      {
        grenade: this.grenadeHud,
        dash: this.dashHud,
        vampiric: this.vampiricHud,
        rapidFire: this.rapidFireHud,
        regenShield: this.regenShieldHud,
        medic: this.medicHud,
        bulletTime: this.bulletTimeHud,
        killStreak: this.killStreakHud,
      },
      hudRight(width - m, padSide, this),
      hudBottom(height - ABILITY_HUD_BASE_FROM_BOTTOM, padBottom, this),
    );

    const hudObjects = [
      this.levelText,
      this.xpBarBg,
      this.xpBarFill,
      this.livesLabel,
      this.hudText,
      this.grenadeHud,
      this.dashHud,
      this.vampiricHud,
      this.rapidFireHud,
      this.regenShieldHud,
      this.medicHud,
      this.bulletTimeHud,
      this.killStreakHud,
      this.controlsHint,
      ...this.lifePipBg,
      ...this.lifePipFill,
    ];
    for (const obj of hudObjects) {
      if (obj) applyHudScale(obj, layout);
    }
  }

  private updateAbilityHud(): void {
    if (!this.player?.active) return;
    updateAbilityCooldownHud(this.player, {
      grenade: this.grenadeHud,
      dash: this.dashHud,
      vampiric: this.vampiricHud,
      rapidFire: this.rapidFireHud,
      regenShield: this.regenShieldHud,
      medic: this.medicHud,
      bulletTime: this.bulletTimeHud,
      killStreak: this.killStreakHud,
    }, this.time.now, this.rapidFire, {
      flags: this.metaPerks.flagsSnapshot,
      hud: this.metaPerks.getHudSnapshot(this.time.now),
    });
    const { width, height } = this.scale;
    const layout = getGameplayHudLayout(this);
    layoutAbilityHudStack(
      {
        grenade: this.grenadeHud,
        dash: this.dashHud,
        vampiric: this.vampiricHud,
        rapidFire: this.rapidFireHud,
        regenShield: this.regenShieldHud,
        medic: this.medicHud,
        bulletTime: this.bulletTimeHud,
        killStreak: this.killStreakHud,
      },
      hudRight(width - this.hudMargin, layout.padSide, this),
      hudBottom(height - ABILITY_HUD_BASE_FROM_BOTTOM, layout.padBottom, this),
    );
  }

  private getRunElapsedSec(): number {
    return this.scoreSystem.getSurvivalSec();
  }

  private updateHud(): void {
    const elapsed = this.getRunElapsedSec();
    const mins = Math.floor(elapsed / 60);
    const secs = elapsed % 60;
    const diff = this.spawner.getDifficulty();
    this.levelText?.setText(`LV ${this.progression.level}`);
    if (this.xpBarFill && this.xpBarBg) {
      this.xpBarFill.width = 200 * this.progression.progress;
    }
    this.hudText?.setText(
      `KILLS ${this.kills}  •  ${mins}:${secs.toString().padStart(2, '0')}  •  THREAT ${diff.toFixed(1)}`,
    );
    const bucket = Math.floor(diff * 2);
    if (this.lastThreatBucket >= 0 && bucket !== this.lastThreatBucket) {
      this.difficultyToast?.show(
        `THREAT ${diff.toFixed(1)} · density↑`,
        COLORS.neonYellow,
        `threat-${bucket}`,
      );
    }
    this.lastThreatBucket = bucket;
    this.updateLifeBar();
    this.updateAbilityHud();
  }

  private getSurvivorMaxHealth(): number {
    return (
      getSurvivorDifficultyBaseMaxHealth() +
      this.upgrades.getLevel('extra_life') +
      this.upgrades.metaBonusMaxHp
    );
  }

  private syncSurvivorPlayerHealth(resetToFull = false): void {
    const max = this.getSurvivorMaxHealth();
    this.player.maxHealth = max;
    if (resetToFull) {
      this.player.health = max;
      this.player.setActive(true);
      this.player.setVisible(true);
      this.player.resetHitInvulnerability();
    } else {
      this.player.health = Phaser.Math.Clamp(this.player.health, 0, max);
    }
    this.updateLifeBar();
  }

  private buildLifeBar(maxSlots: number): void {
    const startX = 70;
    const y = 62;
    const pipW = 16;
    const gap = 4;
    for (let i = 0; i < maxSlots; i++) {
      const x = startX + i * (pipW + gap);
      const bg = this.add
        .rectangle(x, y, pipW, 8, 0x2a2a3e, 1)
        .setOrigin(0, 0.5)
        .setScrollFactor(0)
        .setDepth(200);
      const fill = this.add
        .rectangle(x, y, pipW - 2, 6, 0xff6ec7, 1)
        .setOrigin(0, 0.5)
        .setScrollFactor(0)
        .setDepth(201)
        .setVisible(false);
      this.lifePipBg.push(bg);
      this.lifePipFill.push(fill);
    }
  }

  private updateLifeBar(): void {
    const max = this.player.maxHealth;
    const current = this.player.health;
    for (let i = 0; i < this.lifePipFill.length; i++) {
      const bg = this.lifePipBg[i];
      const fill = this.lifePipFill[i];
      if (!bg || !fill) continue;
      const visible = i < max;
      bg.setVisible(visible);
      fill.setVisible(visible && i < current);
    }
  }

  private flashLostLifePip(): void {
    const idx = this.player.health;
    const bg = this.lifePipBg[idx];
    if (!bg?.visible) return;

    this.tweens.killTweensOf(bg);
    bg.setFillStyle(0xff2244);
    bg.setScale(1, 1);
    this.tweens.add({
      targets: bg,
      scaleX: 1.55,
      scaleY: 1.8,
      duration: 90,
      yoyo: true,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        bg.setFillStyle(0x2a2a3e);
        bg.setScale(1, 1);
      },
    });
  }

  private beginDeathReplay(): void {
    if (this.gameOver || this.deathReplayActive || this.leavingRun) return;
    this.deathReplayActive = true;
    this.player.prepareDeathSting();
    this.player.setCombatInputEnabled(false);
    this.crosshair.setCombatActive(false);
    this.upgradePanel.hide();
    this.spawner.stop();
    this.waveDirector.stop();
    this.pickupSpawner.stop();
    this.mortarSpawner.stop();
    this.rapidFire.forceEnd(this.time.now);
    // Stop bullet-time from fighting our slow-mo, but keep physics running.
    this.metaPerks.forceStop(this.time.now);

    if (this.physics.world.isPaused) {
      this.physics.resume();
    }

    const world = this.physics.world;
    world.timeScale = 0.22;
    this.tweens.timeScale = 0.35;
    this.audioManager.setPlaybackRate(0.55);

    // Keep nearby enemy rounds alive so the sting has motion.
    for (const child of this.enemyBullets.getChildren()) {
      const bullet = child as EnemyBullet;
      if (!bullet.active) continue;
      const dist = Phaser.Math.Distance.Between(bullet.x, bullet.y, this.player.x, this.player.y);
      if (dist > 420) bullet.deactivate();
    }

    this.cameras.main.flash(160, 200, 30, 50, false);
    this.cameras.main.zoomTo(1.48, 500, 'Sine.easeOut', true);

    const cx = this.scale.width / 2;
    const cy = this.scale.height / 2;
    const veil = this.add
      .rectangle(cx, cy, this.scale.width, this.scale.height, 0x120008, 0)
      .setScrollFactor(0)
      .setDepth(385);
    this.tweens.add({
      targets: veil,
      fillAlpha: 0.45,
      duration: 900,
      ease: 'Sine.easeIn',
    });

    const stingLabel = this.add
      .text(cx, cy + 132, 'FLATLINING…', {
        fontFamily: 'Courier New',
        fontSize: '16px',
        color: '#ff5577',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(390)
      .setAlpha(0);
    this.tweens.add({
      targets: stingLabel,
      alpha: 1,
      y: cy + 120,
      duration: 400,
      ease: 'Cubic.easeOut',
    });

    // Wall-clock 1.5s so physics/tween slowdown cannot skip the sting.
    const startedAt = performance.now();
    const finish = () => {
      if (this.leavingRun || this.gameOver) return;
      world.timeScale = 1;
      this.tweens.timeScale = 1;
      this.audioManager.setPlaybackRate(1);
      veil.destroy();
      stingLabel.destroy();
      this.player.finalizeDeath();
      this.showGameOver();
    };

    const poll = () => {
      if (this.leavingRun || this.gameOver) {
        world.timeScale = 1;
        this.tweens.timeScale = 1;
        return;
      }
      if (performance.now() - startedAt >= 1500) {
        finish();
        return;
      }
      this.time.delayedCall(50, poll);
    };
    this.time.delayedCall(50, poll);
  }

  private showGameOver(): void {
    if (this.gameOver) return;
    this.gameOver = true;
    this.deathReplayActive = false;
    this.gameplayPaused = true;
    this.rapidFire.forceEnd(this.time.now);
    this.metaPerks.forceStop(this.time.now);
    if (this.physics) {
      this.physics.pause();
    }
    this.freezeCombatants();
    this.cameras.main.setZoom(1.2);
    this.player.finalizeDeath();
    this.crosshair.setCombatActive(false);
    Crosshair.restoreCursor(this);
    this.player.setCombatInputEnabled(false);
    this.spawner.stop();
    this.waveDirector.stop();
    this.mortarSpawner.stop();
    this.destroyDeployables();
    this.pickupSpawner.stop();
    for (const pickup of this.pickups) pickup.expire();
    this.pickups = [];
    this.difficultyToast?.destroy();
    this.difficultyToast = undefined;
    this.beatSystem.stop();
    this.audioManager.stop();
    this.musicRotator?.cancel();
    this.upgradePanel.hide();

    const elapsed = this.getRunElapsedSec();
    const snapshot = this.scoreSystem.getSnapshot(elapsed);
    const cx = this.scale.width / 2;
    const cy = this.scale.height / 2;
    const depth = 401;
    const difficultyLabel = getDifficultyLabel(getSettings().difficulty);

    const activeUpgrades = this.upgrades
      .getAllActive()
      .sort((a, b) => b.level - a.level)
      .slice(0, 3);
    const buildParts = activeUpgrades.map(
      (u) => `${getUpgradeDef(u.id).name} ${u.level}`,
    );
    const arch = dominantArchetype((id) => this.upgrades.getLevel(id));
    if (arch) buildParts.push(getArchetypeLabel(arch));

    const nextSkillId = SURVIVOR_SKILL_NODES.find((n) => canUnlockSurvivorSkill(n.id))?.id;
    const nextSkill = nextSkillId ? getSurvivorSkillNode(nextSkillId) : undefined;

    const overlay = this.add
      .rectangle(cx, cy, this.scale.width, this.scale.height, 0x000000, 0)
      .setScrollFactor(0)
      .setDepth(400);
    this.tweens.add({
      targets: overlay,
      fillAlpha: 0.82,
      duration: 420,
      ease: 'Cubic.easeOut',
    });

    const root = this.add.container(cx, cy).setScrollFactor(0).setDepth(depth).setAlpha(0);

    const titleHost = this.add.container(0, -112);
    const titleText = this.add
      .text(0, 0, 'Flatlined', {
        fontFamily: 'Courier New',
        fontSize: '34px',
        color: '#ff3355',
        fontStyle: 'bold',
      })
      .setOrigin(0, 0.5);
    const iconSpan = 34 * 1.1;
    const gap = 12;
    const totalWidth = iconSpan + gap + titleText.width;
    const titleLeft = -totalWidth / 2;
    const titleGfx = this.add.graphics();
    Crosshair.drawBroken(titleGfx, titleLeft + iconSpan / 2, 0, 34 / 36);
    titleText.setX(titleLeft + iconSpan + gap);
    titleHost.add([titleGfx, titleText]);
    root.add(titleHost);

    const scoreLabel = this.add
      .text(0, -54, 'FINAL SCORE', {
        fontFamily: 'Courier New',
        fontSize: '11px',
        color: '#666677',
      })
      .setOrigin(0.5);
    const scoreText = this.add
      .text(0, -24, '0', {
        fontFamily: 'Courier New',
        fontSize: '40px',
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    const metaLine = this.add
      .text(0, 16, `${difficultyLabel}   ·   LV ${this.progression.level}   ·   ${this.kills} KILLS   ·   ${elapsed}s`, {
        fontFamily: 'Courier New',
        fontSize: '13px',
        color: '#00f5d4',
      })
      .setOrigin(0.5);

    const rhythmLine = this.add
      .text(0, 38, `PERFECT ${snapshot.perfects}   GOOD ${snapshot.goods}   MISS ${snapshot.misses}`, {
        fontFamily: 'Courier New',
        fontSize: '11px',
        color: '#777788',
      })
      .setOrigin(0.5);

    root.add([scoreLabel, scoreText, metaLine, rhythmLine]);

    let stackY = 62;
    if (buildParts.length > 0) {
      root.add(
        this.add
          .text(0, stackY, buildParts.join('  ·  '), {
            fontFamily: 'Courier New',
            fontSize: '11px',
            color: '#ffd166',
            wordWrap: { width: Math.min(520, this.scale.width - 80) },
            align: 'center',
          })
          .setOrigin(0.5),
      );
      stackY += 22;
    }
    if (nextSkill) {
      root.add(
        this.add
          .text(0, stackY, `NEXT  ·  ${nextSkill.name}  (${nextSkill.cost}◆)`, {
            fontFamily: 'Courier New',
            fontSize: '10px',
            color: '#8899cc',
          })
          .setOrigin(0.5),
      );
      stackY += 22;
    }

    const fractionalBefore = getFractionalSkillCoins();
    const runDeposit = previewRunCoinDeposit(this.progression.level, getSettings());
    this.coinProgressBar?.destroy();
    this.coinProgressBar = new SurvivorCoinProgressBar({
      scene: this,
      x: cx,
      y: cy + stackY + 28,
      fractionalBefore,
      deposit: runDeposit,
      segments: buildCoinProgressSegments(fractionalBefore, runDeposit),
      depth,
      onComplete: () => {
        depositSurvivorRunCoins(this.progression.level, getSettings());
      },
    });

    const rankText = this.add
      .text(0, stackY + 78, '', {
        fontFamily: 'Courier New',
        fontSize: '12px',
        color: '#00ff88',
      })
      .setOrigin(0.5);
    const weekRankText = this.add
      .text(0, stackY + 98, '', {
        fontFamily: 'Courier New',
        fontSize: '11px',
        color: '#77aa99',
      })
      .setOrigin(0.5);
    const prompt = this.add
      .text(0, stackY + 128, 'ENTER / SPACE  RETRY      ESC  MENU', {
        fontFamily: 'Courier New',
        fontSize: '12px',
        color: '#555566',
      })
      .setOrigin(0.5)
      .setAlpha(0);
    root.add([rankText, weekRankText, prompt]);

    this.tweens.add({
      targets: root,
      alpha: 1,
      duration: 480,
      ease: 'Cubic.easeOut',
      delay: 60,
    });
    this.tweens.add({
      targets: prompt,
      alpha: 1,
      duration: 360,
      delay: 680,
      ease: 'Sine.easeOut',
    });

    if (this.adminConsole?.hasBeenOpenedThisRun()) {
      rankText.setText('Run invalidated (admin used)');
      rankText.setColor('#ff8866');
    } else {
      void submitLeaderboardScore({
        mode: 'survivor',
        difficulty: getSettings().difficulty,
        score: snapshot.total,
        kills: this.kills,
        timeSec: elapsed,
        level: this.progression.level,
        adminUsed: false,
      }).then((result) => {
        const message = formatSubmitRankMessage(result);
        if (message) rankText.setText(message);
        const weekMessage = formatWeekSubmitRankMessage(result);
        if (weekMessage) weekRankText.setText(weekMessage);
      });
    }

    const kb = this.input.keyboard!;
    const retry = () => this.restartRun();
    kb.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER).once('down', retry);
    kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE).once('down', retry);

    const counter = { n: 0 };
    this.tweens.add({
      targets: counter,
      n: snapshot.total,
      duration: 1000,
      delay: 180,
      ease: 'Cubic.easeOut',
      onUpdate: () => scoreText.setText(formatScore(Math.round(counter.n))),
    });
  }

  update(time: number, delta: number): void {
    if (this.gameOver || this.leavingRun) return;

    if (this.deathReplayActive) {
      // Keep AI + bullets alive so slow-mo has something to show.
      this.player.update();
      for (const enemy of this.enemies) {
        if (enemy.active) enemy.update(time, delta);
      }
      this.effects.tickBleedingTrails(this.enemies);
      this.flatFloor.updateAround(this.player.x, this.player.y);
      this.cameras.main.startFollow(this.player, true, 0.08, 0.08);
      return;
    }

    this.borderSpectrogram?.updateFromBeatSystem(
      this.beatSystem,
      time,
      delta,
      this.player.getPerfectStreak(),
    );
    this.tickCheersHype(time, delta);
    if (this.pauseController.isPausedMenu() || (this.adminConsole?.isOpen() ?? false)) return;

    this.beatSystem.update(time);
    if (this.rotateSongs) {
      this.musicRotator.update(this.audioManager);
    }

    if (this.pauseController.isCountdownActive()) {
      const elapsed = this.beatSystem.getElapsedMs(time);
      const phase = this.beatSystem.getBeatPhase(elapsed);
      this.rhythmGate.updateBeatBar(phase, this.beatSystem.getMsToNextBeat(elapsed));
      tickGameplayHudLayout(this);
      return;
    }

    if (!this.gameplayPaused) {
      const elapsed = this.beatSystem.getElapsedMs(time);
      const phase = this.beatSystem.getBeatPhase(elapsed);
      this.rhythmGate.updateBeatBar(phase, this.beatSystem.getMsToNextBeat(elapsed));
      this.tranceFx.update(phase, delta, this.player.getPerfectStreak(), this.player.x, this.player.y);
      this.beatEnvironment.update(phase, delta);
      this.flatFloor.updateBreath(phase, this.player.x, this.player.y);
      tickGameplayHudLayout(this);

      this.player.update();
      this.crosshair.update(
        time,
        this.player.getAutoAimCrosshairPoint(),
        this.player.getRhythmPulseSubdivisions(),
        this.player.isReloadRequired,
      );
      this.spawner.update(delta);
      this.waveDirector.update(delta);
      this.pickupSpawner.update(delta);
      this.trySpawnCeo(delta);
      this.trySpawnVehicle(delta);
      this.updateVehicleChargeCollisions();
      this.syncEnemyAiSmartness();
      this.flatFloor.updateAround(this.player.x, this.player.y);
      this.updateAuraRing();
      this.updateShieldRing();
      this.updateXpOrbs();
      this.updateBulletsHoming(delta);
      this.updateRailIonTrails(time);
      this.updateTurrets(delta);
      this.updateScarecrows(delta);
      this.updateMortarBeacons(delta);
      this.updatePickups(time);
      this.offScreenIndicator.update();
      this.ceoOffScreenIndicator.update();

      this.rapidFire.update(time);
      this.metaPerks.update(time);

      this.compactTimer += delta;
      if (this.compactTimer >= 2000) {
        this.compactTimer = 0;
        this.compactEntityLists();
      }

      for (const enemy of this.enemies) {
        if (enemy.active) enemy.update(time, delta);
      }
      this.effects.tickBleedingTrails(this.enemies);

      this.applyDashStriker();

      this.scoreSystem.updateSurvival(delta);

      if (Math.floor(time / 500) !== Math.floor((time - delta) / 500)) {
        this.updateHud();
      } else if (Math.floor(time / 250) !== Math.floor((time - delta) / 250)) {
        this.updateAbilityHud();
      }
    } else if (this.isLevelUpFrozen()) {
      this.freezeCombatants();
    }
  }
}
