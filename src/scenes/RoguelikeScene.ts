import { BeatEnvironment } from '../core/BeatEnvironment';
import { AudioManager } from '../core/AudioManager';
import { BeatSystem } from '../core/BeatSystem';
import { EffectsManager } from '../core/EffectsManager';
import { MusicRotator } from '../core/MusicRotator';
import { alignRhythmAfterInitialCountdown, syncBeatToPlayback } from '../core/RhythmSync';
import { RapidFireController } from '../core/RapidFireController';
import { RhythmGate } from '../core/RhythmGate';
import { SfxManager } from '../core/SfxManager';
import { CheersHypeLoop } from '../core/CheersHypeLoop';
import { MetronomeManager } from '../core/MetronomeManager';
import { Crosshair } from '../core/Crosshair';
import { showFlatlineTitle } from '../ui/FlatlineTitle';
import { bindPauseKey } from '../core/ControlBindings';
import { goToScene, clearTransition } from '../core/SceneTransition';
import { Bullet } from '../entities/Bullet';
import { Enemy } from '../entities/Enemy';
import { EnemyBullet } from '../entities/EnemyBullet';
import { Player } from '../entities/Player';
import { RailIonTrail } from '../entities/RailIonTrail';
import { UpgradePickup } from '../entities/UpgradePickup';
import { PlayerUpgrades } from '../systems/PlayerUpgrades';
import { pickRoguelikeUpgrade, ALL_UPGRADE_POOL, type UpgradeId } from '../systems/UpgradeRegistry';
import { SongRegistry } from '../systems/SongRegistry';
import type { EnemyType, LevelEnemySpawn } from '../types';
import { ChunkWorld } from '../world/ChunkWorld';
import { setupBulletWorldCollisions, setupGrenadeWorldCollisions } from '../systems/BulletWorldCollision';
import { Grenade } from '../entities/Grenade';
import { applyMaterialDelay, getSettings, isGoreEnabled, type GameSettings } from '../core/GameSettings';
import { scaleSurvivorDifficulty } from '../core/DifficultyConfig';
import {
  formatSubmitRankMessage,
  submitLeaderboardScore,
} from '../systems/LeaderboardService';
import { CrtPostFx } from '../core/CrtPostFx';
import { BorderSpectrogram } from '../core/BorderSpectrogram';
import { TranceFxController } from '../core/TranceFxController';
import { syncTranceFxCache } from '../core/TranceFx';
import {
  applyHudScale,
  HUD_BASE_MARGIN,
  type GameplayHudLayout,
  hudBottom,
  hudLeft,
  hudRight,
  registerHudInsetTarget,
  clearHudInsetTargets,
  tickGameplayHudLayout,
} from '../core/GameplayHudInset';
import { ComboHud } from '../ui/ComboHud';
import { GameplayScoreSystem } from '../core/GameplayScoreSystem';
import { formatScore } from '../config/ScoreConfig';
import { updateAbilityCooldownHud } from '../ui/AbilityCooldownHud';
import type { AdminConsole } from '../ui/AdminConsole';
import { createAdminConsole } from '../ui/createAdminConsole.enabled';
import { GamePauseController } from '../core/GamePauseController';
import { findMeleeTargets } from '../systems/MeleeCombat';
import { applyMeleeBulletDeflect, getDeflectDamageMult } from '../systems/MeleeDeflect';
import { cosmeticBloomFromStreak } from '../systems/CosmeticBloom';
import type { MeleeSwingEvent } from '../entities/Player';
import { GRENADE_DAMAGE, MELEE_MAX_SCORED_TARGETS } from '../config/GameConfig';
import { damageEnemyWithBullet, resolveBulletAfterKill } from '../systems/EnemyCombat';
import { triggerVehicleExplosion } from '../systems/VehicleExplosion';
import { setupVehicleCollisions } from '../systems/VehicleCollision';
import { pickVehicleSpawnNearPlayer, separateVehicleFromOthers, separateVehicleFromPlayer } from '../systems/VehicleSpawn';
import { generateTextures } from '../utils/TextureFactory';

const TILE_SIZE = 32;
const MAX_ENEMIES = 35;
/** Beyond this distance from the player, entities are recycled for respawn near the player */
const RECYCLE_DISTANCE = 960;
const RECYCLE_INTERVAL_MS = 350;
const MAX_PICKUPS = 6;

export class RoguelikeScene extends Phaser.Scene {
  private player!: Player;
  private enemyGroup!: Phaser.Physics.Arcade.Group;
  private pickupGroup!: Phaser.Physics.Arcade.Group;
  private enemies: Enemy[] = [];
  private railIonTrails: RailIonTrail[] = [];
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
  private cheersHype!: CheersHypeLoop;
  private metronome!: MetronomeManager;
  private audioManager!: AudioManager;
  private musicRotator!: MusicRotator;
  private chunkWorld!: ChunkWorld;
  private upgrades = new PlayerUpgrades();
  private kills = 0;
  private difficulty = 1;
  private hudText?: Phaser.GameObjects.Text;
  private upgradeHud?: Phaser.GameObjects.Text;
  private grenadeHud?: Phaser.GameObjects.Text;
  private dashHud?: Phaser.GameObjects.Text;
  private vampiricHud?: Phaser.GameObjects.Text;
  private rapidFireHud?: Phaser.GameObjects.Text;
  private readonly rapidFire = new RapidFireController();
  private adminConsole: AdminConsole | null = null;
  private adminSuspended = false;
  private adminDeferRhythmSync = false;
  private adminPendingRapidFire = false;
  private adminDeferPlaybackResync = false;
  private modeLabel?: Phaser.GameObjects.Text;
  private controlsHint?: Phaser.GameObjects.Text;
  private readonly hudMargin = HUD_BASE_MARGIN;
  private gameOver = false;
  private isRestarting = false;
  private leavingToMenu = false;
  private spawnCooldown = 0;
  private recycleTimer = 0;
  private baseBeatWindow = 100;
  private crosshair!: Crosshair;
  private comboHud!: ComboHud;
  private scoreSystem!: GameplayScoreSystem;
  private borderSpectrogram?: BorderSpectrogram;
  private pauseController!: GamePauseController;
  private runId = 0;
  private unbindPauseKey?: () => void;
  private readonly escHandler = () => {
    if (this.pauseController?.isKeyBindListening()) return;
    if (this.pauseController?.handleEscape()) return;
    if (this.gameOver || this.leavingToMenu) this.returnToMenu();
  };

  constructor() {
    super({ key: 'RoguelikeScene' });
  }

  init(): void {
    clearTransition(this);
    this.gameOver = false;
    this.isRestarting = false;
    this.leavingToMenu = false;
    this.kills = 0;
    this.difficulty = 1;
    this.enemies = [];
    this.railIonTrails.forEach((t) => t.destroy());
    this.railIonTrails = [];
    this.spawnCooldown = 0;
    this.recycleTimer = 0;
    this.upgrades = new PlayerUpgrades();
  }

  create(): void {
    this.physics.resume();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);

    generateTextures(this);
    clearHudInsetTargets(this);

    this.physics.world.setBounds(-100000, -100000, 200000, 200000);

    this.walls = this.physics.add.staticGroup();
    this.glass = this.physics.add.staticGroup();
    this.beatEnvironment = new BeatEnvironment(this);
    this.beatEnvironment.create(200000, 200000, 1.2);
    this.beatEnvironment.setAmbientScale(0.45);
    this.beatEnvironment.configurePulse({
      downbeatOnly: true,
      floorScale: false,
      overlayWash: true,
      cameraZoom: true,
    });
    this.tranceFx = new TranceFxController(this);
    this.tranceFx.create();

    this.chunkWorld = new ChunkWorld(this, TILE_SIZE, this.walls, this.glass, this.beatEnvironment);

    this.bullets = this.physics.add.group({ classType: Bullet, maxSize: 80, runChildUpdate: false });
    this.enemyBullets = this.physics.add.group({ classType: EnemyBullet, maxSize: 80, runChildUpdate: false });
    this.grenades = this.physics.add.group({ classType: Grenade, maxSize: 8, runChildUpdate: false });
    this.enemyGroup = this.physics.add.group();
    this.pickupGroup = this.physics.add.group();

    const startSong = Phaser.Utils.Array.GetRandom(SongRegistry.getAll());

    this.beatSystem = new BeatSystem(
      applyMaterialDelay(startSong, getSettings().materialDelayMs),
    );
    this.rhythmGate = new RhythmGate(this);
    this.baseBeatWindow = startSong.beatWindowMs;
    this.rhythmGate.createUI(startSong.bpm, startSong.beatWindowMs);

    this.effects = new EffectsManager(this);
    this.sfx = new SfxManager(this);
    this.sfx.refreshVolume();
    this.cheersHype = new CheersHypeLoop(this);
    this.cheersHype.setBeatSystem(this.beatSystem);
    this.crosshair = new Crosshair(this, this.beatSystem);
    this.metronome = new MetronomeManager(this.beatSystem);
    this.metronome.start(this);
    this.audioManager = new AudioManager(this);
    this.musicRotator = new MusicRotator(this);
    this.musicRotator.setOnBpmShift((_from, to) => {
      this.baseBeatWindow = to.beatWindowMs;
      this.rapidFire.forceEnd(this.time.now);
    });
    this.musicRotator.setRhythmSubdivisions(() => this.rapidFire.effectiveSubdivisions());
    this.rapidFire.configure({
      beatSystem: this.beatSystem,
      rhythmGate: this.rhythmGate,
      audio: this.audioManager,
      upgrades: this.upgrades,
      getBaseBeatWindowMs: () => this.baseBeatWindow,
    });
    this.syncRhythmSettings();
    this.upgrades.syncBeatSystem(this.beatSystem, this.baseBeatWindow, this.time.now, false);

    const runId = this.runId;

    this.beatSystem.onBeat((event) => {
      if (!this.pauseController || this.isGameplayBlocked()) return;
      if (runId !== this.runId || this.gameOver) return;
      this.rhythmGate.pulseOnBeat(event.isDownbeat);
      this.crosshair.pulseOnBeat(event.isDownbeat);
      syncTranceFxCache(this.player.getPerfectStreak());
      this.beatEnvironment.onBeat(event);
      this.tranceFx.onBeat(event.isDownbeat);
      for (const enemy of this.enemies) {
        if (!enemy.active) continue;
        if (this.rapidFire.isActive && !event.isDownbeat) continue;
        enemy.onBeat(event);
      }
      if (event.isDownbeat) this.trySpawnEnemy();
      if (this.upgrades.auraDamage) this.applyNeonAura();
    });

    this.player = new Player(
      this, 256, 256,
      this.beatSystem, this.rhythmGate, this.effects, this.sfx, this.bullets, this.upgrades,
    );
    this.player.onDeath = () => this.showGameOver();
    this.player.onKill = () => { this.kills++; this.updateHud(); };
    this.player.onMeleeSwing = (swing) => this.handleMeleeSwing(swing);
    this.player.onComboChanged = () => this.syncComboHud();
    this.scoreSystem = new GameplayScoreSystem(this, () => this.player.getComboMultiplier());
    this.scoreSystem.create();
    this.scoreSystem.setScoringActiveCheck(() => this.isScoringActive());
    this.player.onRhythmHit = (result) => {
      this.scoreSystem.onRhythmHit(result, this.player.x, this.player.y);
    };
    this.player.onPerfectShot = () => {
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

    this.chunkWorld.updateAround(this.player.x, this.player.y);

    this.setupPhysics();

    this.cameras.main.stopFollow();
    this.cameras.main.setZoom(1.2);
    this.cameras.main.centerOn(this.player.x, this.player.y);
    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);
    CrtPostFx.syncCamera(this.cameras.main, this.game);

    this.comboHud = new ComboHud(this);
    this.comboHud.create();
    this.syncComboHud();

    this.borderSpectrogram = new BorderSpectrogram(this);

    this.createHud();
    this.pauseController = new GamePauseController({
      scene: this,
      beatSystem: this.beatSystem,
      audioManager: this.audioManager,
      onLeave: () => this.returnToMenu(),
      onCountdownStart: () => {
        void this.musicRotator.start(
          this.audioManager,
          this.beatSystem,
          this.rhythmGate,
          this.upgrades,
        );
      },
      onInitialRhythmSync: () => {
        alignRhythmAfterInitialCountdown(this, this.beatSystem, this.audioManager);
      },
      onGameplayResume: () => {
        this.resetEnemyMovement();
        this.trySpawnUpgradePickup();
        this.resumeAbilityCooldowns();
        this.crosshair.setCombatActive(true);
      },
      onPauseMenuOpen: () => {
        this.crosshair.setCombatActive(false);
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
        !this.gameOver && !this.isRestarting && !this.leavingToMenu && !this.adminConsole?.isOpen(),
      getPlayer: () => this.player,
    });
    this.adminConsole = this.setupAdminConsole();
    this.unbindPauseKey = bindPauseKey(this, this.escHandler);
    this.player.setCombatInputEnabled(false);
    this.pauseController.beginInitialCountdown();
  }

  private resetEnemyMovement(): void {
    for (const enemy of this.enemies) {
      if (enemy.active) enemy.resetBeatMovement();
    }
  }

  private isGameplayBlocked(): boolean {
    return this.pauseController.blocksGameplay() || (this.adminConsole?.isOpen() ?? false);
  }

  private isScoringActive(): boolean {
    return !this.gameOver
      && !this.isRestarting
      && !this.leavingToMenu
      && !this.isGameplayBlocked();
  }

  private pauseAbilityCooldowns(): void {
    const now = this.time.now;
    this.player.pauseAbilityCooldowns(now);
    this.rapidFire.pauseCooldowns(now);
  }

  private resumeAbilityCooldowns(): void {
    const now = this.time.now;
    this.player.resumeAbilityCooldowns(now);
    this.rapidFire.resumeCooldowns(now);
  }

  private setupAdminConsole(): AdminConsole | null {
    return createAdminConsole({
      scene: this,
      canOpen: () =>
        !this.gameOver &&
        !this.isRestarting &&
        !this.leavingToMenu &&
        !this.pauseController.isCountdownActive() &&
        !this.pauseController.isPausedMenu(),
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
          this.isRestarting ||
          this.leavingToMenu ||
          this.pauseController.isCountdownActive() ||
          this.pauseController.isPausedMenu()
        ) {
          return;
        }
        this.input.keyboard?.resetKeys();
        this.player.setVelocity(0, 0);
        this.player.setCombatInputEnabled(true);
        this.crosshair.setCombatActive(true);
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
        },
        toggleGodMode: () => {
          this.player.setAdminGodMode(!this.player.isAdminGodMode);
          return this.player.isAdminGodMode;
        },
        isGodMode: () => this.player.isAdminGodMode,
        killAllEnemies: () => this.adminKillAllEnemies(),
        spawnEnemy: (type) => this.adminSpawnEnemy(type),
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
          `HP ${this.player.health}/${this.player.maxHealth} · Kills ${this.kills} · Danger ${this.difficulty.toFixed(1)}`,
      },
    });
  }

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
      this.baseBeatWindow,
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

  private applyCheatUpgrade(id: UpgradeId): void {
    this.upgrades.apply(id);
    this.adminDeferRhythmSync = true;
    this.player.maxHealth = this.upgrades.maxHealth;
    this.player.setUpgrades(this.upgrades, { preserveHealth: true });
    for (const enemy of this.enemies) {
      if (enemy.active) {
        enemy.setGlobalSpeedMult(this.upgrades.enemySpeedMult * (1 + this.difficulty * 0.05));
      }
    }
    this.updateHud();
  }

  private adminClearUpgrades(): void {
    this.upgrades = new PlayerUpgrades();
    this.rapidFire.reset();
    this.player.setUpgrades(this.upgrades);
    this.player.maxHealth = this.upgrades.maxHealth;
    this.player.health = this.player.maxHealth;
    for (const enemy of this.enemies) {
      if (enemy.active) enemy.setGlobalSpeedMult(1 + this.difficulty * 0.05);
    }
    this.adminDeferRhythmSync = true;
    this.adminPendingRapidFire = false;
    this.updateHud();
  }

  private adminKillAllEnemies(): void {
    for (const enemy of this.enemies) {
      if (!enemy.active) continue;
      if (enemy.takeDamage(9999)) {
        this.player.notifyKill();
        this.applyEnemyDeathFx(enemy.x, enemy.y, enemy.enemyType);
      }
    }
  }

  private adminSpawnEnemy(type: EnemyType): void {
    if (type === 'vehicle') {
      const pos = pickVehicleSpawnNearPlayer(this.player.x, this.player.y, this.enemies, 160, 300);
      if (pos) {
        this.spawnEnemy({ x: pos.x, y: pos.y, type });
        return;
      }
    }
    const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
    const dist = type === 'vehicle' ? 300 : Phaser.Math.Between(160, 280);
    this.spawnEnemy({
      x: this.player.x + Math.cos(angle) * dist,
      y: this.player.y + Math.sin(angle) * dist,
      type,
    });
  }

  private syncRhythmSettings(resyncPlayback = false): void {
    this.rapidFire.syncRhythm(this.time.now);
    if (resyncPlayback) {
      syncBeatToPlayback(this.beatSystem, this.audioManager, this.time.now);
    }
  }

  private applyPauseSettings(changedId?: string, settings?: GameSettings): void {
    const s = settings ?? getSettings();
    this.sfx.refreshVolume(s);
    this.metronome.refreshVolume(s);
    this.audioManager.refreshVolume(s);
    CrtPostFx.syncCamera(this.cameras.main, this.game);
    BorderSpectrogram.syncScene(this);
    if (changedId === 'delay') {
      const song = this.musicRotator.currentSong;
      if (song) {
        const base = SongRegistry.get(song.id);
        this.beatSystem.setOffsetMs(
          (base.offsetMs ?? 0) + s.materialDelayMs,
          this.time.now,
        );
      }
    }
    if (changedId === 'difficulty') {
      this.syncRhythmSettings(true);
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
    this.modeLabel?.setVisible(visible);
    this.hudText?.setVisible(visible);
    this.upgradeHud?.setVisible(visible);
    this.grenadeHud?.setVisible(visible);
    this.dashHud?.setVisible(visible);
    this.vampiricHud?.setVisible(visible && this.player?.hasVampiric);
    this.rapidFireHud?.setVisible(visible && this.rapidFire.hasUpgrade());
    this.controlsHint?.setVisible(visible);
  }

  private onShutdown(): void {
    this.runId++;
    this.leavingToMenu = false;
    this.musicRotator?.cancel();
    this.rapidFire.reset();
    this.beatSystem?.stop();
    this.unbindPauseKey?.();
    this.unbindPauseKey = undefined;
    this.crosshair?.destroy();
    this.metronome?.destroy();
    this.audioManager?.stop();
    this.sfx?.destroy();
    this.cheersHype?.destroy();
    this.comboHud?.destroy();
    this.scoreSystem?.destroy();
    this.borderSpectrogram?.destroy();
    this.borderSpectrogram = undefined;
    this.tranceFx?.destroy();
    this.pauseController?.destroy();
    this.adminConsole?.destroy();
    CrtPostFx.clearCamera(this.cameras.main);
  }

  private relaunch(): void {
    if (this.isRestarting) return;
    this.isRestarting = true;
    goToScene(this, 'RoguelikeScene');
  }

  private setupPhysics(): void {
    this.physics.add.collider(this.player, this.walls);
    this.physics.add.collider(this.player, this.glass);
    this.physics.add.collider(this.enemyGroup, this.walls);
    this.physics.add.collider(this.enemyGroup, this.glass);

    setupVehicleCollisions(this, this.player, this.enemyGroup);

    setupBulletWorldCollisions({
      scene: this,
      bullets: this.bullets,
      enemyBullets: this.enemyBullets,
      walls: this.walls,
      glass: this.glass,
      effects: this.effects,
      onClearGlassTile: (col, row) => this.chunkWorld.clearTile(col, row),
    });

    setupGrenadeWorldCollisions({
      scene: this,
      grenades: this.grenades,
      walls: this.walls,
      glass: this.glass,
      effects: this.effects,
      onClearGlassTile: (col, row) => this.chunkWorld.clearTile(col, row),
    });

    this.physics.add.overlap(
      this.bullets, this.enemyGroup,
      (b, e) => this.handleBulletEnemy(b as Bullet, e as Enemy),
      (b, e) => {
        const bullet = b as Bullet;
        const enemy = e as Enemy;
        if (!bullet.active || !enemy.active || this.gameOver) return false;
        if (bullet.isRailLaser) return bullet.overlapsEnemyAsBeam(enemy);
        return true;
      },
      this,
    );
    this.physics.add.overlap(
      this.player, this.enemyGroup,
      () => this.player.takeDamage(1),
      (_p, e) => {
        const enemy = e as Enemy;
        if (!enemy.active || this.gameOver || this.player.invulnerable) return false;
        if (enemy.enemyType === 'vehicle') return false;
        return true;
      },
      this,
    );
    this.physics.add.overlap(
      this.player, this.enemyBullets,
      (_p, b) => { (b as EnemyBullet).deactivate(); this.player.takeDamage(1); },
      (_p, b) => (b as EnemyBullet).active && !this.gameOver && !this.player.invulnerable,
      this,
    );
    this.physics.add.overlap(
      this.player, this.pickupGroup,
      (_p, pk) => this.collectPickup(pk as UpgradePickup),
      (_p, pk) => (pk as UpgradePickup).active && !this.gameOver,
      this,
    );
  }

  private collectPickup(pickup: UpgradePickup): void {
    const label = this.upgrades.apply(pickup.upgradeDef.id);
    this.upgrades.syncBeatSystem(
      this.beatSystem,
      this.baseBeatWindow,
      this.time.now,
      this.rapidFire.isActive,
    );
    this.syncRhythmSettings(true);
    this.player.maxHealth = this.upgrades.maxHealth;
    this.player.health = Math.min(this.player.health + 1, this.player.maxHealth);

    this.showUpgradeToast(label, pickup.upgradeDef.color);
    pickup.collect();
    this.updateHud();
  }

  private showUpgradeToast(text: string, color: number): void {
    const { width, height } = this.scale;
    const hex = `#${color.toString(16).padStart(6, '0')}`;
    const toast = this.add.text(width / 2, height / 2 - 100, text, {
      fontFamily: 'Courier New',
      fontSize: '22px',
      color: hex,
      fontStyle: 'bold',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(450);

    this.tweens.add({ targets: toast, alpha: 0, y: toast.y - 40, duration: 1200, onComplete: () => toast.destroy() });
    this.cameras.main.flash(120, (color >> 16) & 255, (color >> 8) & 255, color & 255, false);
  }

  private applyEnemyDeathFx(x: number, y: number, type: EnemyType): void {
    if (type === 'vehicle') {
      this.runVehicleExplosion(x, y);
      return;
    }
    this.effects.enemyKill(x, y, cosmeticBloomFromStreak(this.player.getPerfectStreak()));
  }

  private runVehicleExplosion(x: number, y: number): void {
    triggerVehicleExplosion(x, y, {
      effects: this.effects,
      enemies: this.enemies,
      playExplosionSfx: () => this.sfx.playExplosion(),
      getPlayerHit: () => ({
        x: this.player.x,
        y: this.player.y,
        active: this.player.active && !this.gameOver && !this.player.invulnerable,
      }),
      onPlayerDamaged: () => this.player.takeDamage(1),
      onEnemyKilled: () => this.player.notifyKill(),
      onEnemyDeathFx: (ex, ey, t) => this.applyEnemyDeathFx(ex, ey, t),
    });
  }

  private handleGrenadeExplosion(x: number, y: number, radius: number): void {
    if (this.gameOver) return;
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

    const damage = Math.max(1, Math.round(GRENADE_DAMAGE * this.upgrades.grenadeDamageMult));
    const type = enemy.enemyType;
    if (enemy.takeDamage(damage)) {
      this.scoreSystem.awardKill(enemy.x, enemy.y, type, 'offbeat');
      this.player.notifyKill();
      this.applyEnemyDeathFx(enemy.x, enemy.y, type);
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
      const type = enemy.enemyType;
      if (enemy.takeDamage(dmg)) {
        this.scoreSystem.awardKill(enemy.x, enemy.y, type, 'offbeat');
        this.player.notifyKill();
        this.applyEnemyDeathFx(enemy.x, enemy.y, type);
      }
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
    if (this.gameOver) return;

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

    const targets = findMeleeTargets(this.enemies, this.player.x, this.player.y, swing.angle, swing.range);
    let kills = 0;

    for (let i = 0; i < targets.length; i++) {
      const enemy = targets[i];
      const scores = i < MELEE_MAX_SCORED_TARGETS;
      const type = enemy.enemyType;
      if (enemy.takeDamage(swing.damage, { source: 'melee', onBeat: true })) {
        if (scores) this.scoreSystem.awardKill(enemy.x, enemy.y, type, swing.quality);
        this.player.notifyKill();
        this.applyEnemyDeathFx(enemy.x, enemy.y, type);
        kills++;
      } else {
        this.effects.enemyPulseHit(enemy.x, enemy.y);
        if (scores) this.scoreSystem.awardHit(enemy.x, enemy.y, swing.quality);
      }
    }

    if (kills > 0) {
      this.effects.hitStop(swing.quality === 'perfect' ? 45 : 30);
      this.cameras.main.shake(100, 0.006);
      this.updateHud();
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
          this.scoreSystem.awardKill(ex, ey, type, onBeat ? 'perfect' : 'offbeat');
          this.player.notifyKill();
          this.applyEnemyDeathFx(ex, ey, type);
          this.updateHud();
        }
      }),
    );
  }

  private handleBulletEnemy(bullet: Bullet, enemy: Enemy): void {
    if (!bullet.active || !enemy.active) return;

    let damage = this.upgrades.computeBulletDamage(bullet.wasOnBeat);
    const deflectMult = getDeflectDamageMult(bullet);
    if (bullet.wasOnBeat) {
      damage = Math.max(1, Math.round(damage * this.player.getComboMultiplier() * deflectMult * bullet.damageMult));
    } else {
      damage = Math.max(1, Math.round(damage * deflectMult * bullet.damageMult));
    }
    const quality = bullet.shotQuality;
    const killed = damageEnemyWithBullet(enemy, bullet, damage, this.effects);
    if (!killed) {
      this.scoreSystem.awardHit(enemy.x, enemy.y, quality);
      return;
    }

    const { x, y } = enemy;
    const type = enemy.enemyType;
    if (bullet.explosiveRadius > 0) this.explodeAt(x, y, bullet.explosiveRadius);
    this.scoreSystem.awardKill(x, y, type, quality);
    this.player.notifyKill();
    this.applyEnemyDeathFx(x, y, type);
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
      const type = closest.enemyType;
      if (closest.takeDamage(1)) {
        this.scoreSystem.awardKill(closest.x, closest.y, type, 'offbeat');
        this.player.notifyKill();
        this.applyEnemyDeathFx(closest.x, closest.y, type);
      }
    }
  }

  private applyNeonAura(): void {
    const r = this.upgrades.auraRadius;
    for (const enemy of this.enemies) {
      if (!enemy.active) continue;
      if (Phaser.Math.Distance.Between(this.player.x, this.player.y, enemy.x, enemy.y) <= r) {
        const type = enemy.enemyType;
        if (enemy.takeDamage(1)) {
          this.scoreSystem.awardKill(enemy.x, enemy.y, type, 'offbeat');
          this.player.notifyKill();
          this.applyEnemyDeathFx(enemy.x, enemy.y, type);
        }
      }
    }
  }

  private trySpawnEnemy(): void {
    if (this.gameOver) return;
    const alive = this.enemies.filter((e) => e.active).length;
    if (alive >= MAX_ENEMIES) return;

    const raw = 1 + this.kills * 0.04 + this.chunkWorld.exploredCount * 0.08;
    this.difficulty = scaleSurvivorDifficulty(raw, getSettings());
    if (Math.random() > Math.min(0.35 + this.difficulty * 0.08, 0.92)) return;

    const open = this.chunkWorld.getOpenWorldPositions({ x: this.player.x, y: this.player.y }, 160);
    if (open.length === 0) return;

    const pos = Phaser.Utils.Array.GetRandom(open);
    const type = this.pickEnemyType();
    this.spawnEnemy({ x: pos.x, y: pos.y, type });
  }

  private pickEnemyType(): EnemyType {
    const d = this.difficulty;
    const roll = Math.random();
    if (d < 1.5) return roll < 0.75 ? 'guard' : 'chase';
    if (d < 2.5) {
      if (roll < 0.35) return 'runner';
      if (roll < 0.65) return 'chase';
      return 'shooter';
    }
    if (roll < 0.25) return 'tank';
    if (roll < 0.45) return 'shooter';
    if (roll < 0.65) return 'runner';
    if (d >= 2.8 && roll < 0.658) return 'vehicle';
    return 'chase';
  }

  private spawnEnemy(spawn: LevelEnemySpawn & { x: number; y: number }): void {
    const enemy = new Enemy(this, spawn);
    enemy.setTarget(this.player);
    enemy.setBeatSystem(this.beatSystem);
    enemy.setEnemyBullets(this.enemyBullets);
    enemy.setGameplaySuspendedCheck(() =>
      this.isGameplayBlocked() || this.pauseController.isCountdownActive(),
    );
    enemy.setGlobalSpeedMult(this.upgrades.enemySpeedMult * (1 + this.difficulty * 0.05));
    this.enemyGroup.add(enemy);
    this.enemies.push(enemy);
    if (spawn.type === 'vehicle') {
      separateVehicleFromOthers(enemy, this.enemies);
      separateVehicleFromPlayer(enemy, this.player.x, this.player.y);
    }
    enemy.setAlpha(0);
    this.tweens.add({ targets: enemy, alpha: 1, duration: 250 });
  }

  private updateVehicleChargeCollisions(): void {
    for (const enemy of this.enemies) {
      if (!enemy.active || enemy.enemyType !== 'vehicle') continue;
      enemy.processChargeCollisions(
        this.player,
        this.enemies,
        () => this.player.takeDamage(1),
        (_other, x, y) => {
          this.player.notifyKill();
          this.applyEnemyDeathFx(x, y, _other.enemyType);
        },
      );
    }
  }

  private trySpawnUpgradePickup(): void {
    if (this.gameOver || Math.random() > 0.35) return;
    if (this.countActivePickups() >= MAX_PICKUPS) return;
    const open = this.chunkWorld.getOpenWorldPositions({ x: this.player.x, y: this.player.y }, 100);
    if (open.length === 0) return;

    const pos = Phaser.Utils.Array.GetRandom(open);
    const def = pickRoguelikeUpgrade(
      (id) => this.upgrades.isMaxed(id),
      (id) => this.upgrades.getLevel(id),
    );
    const pickup = new UpgradePickup(this, pos.x, pos.y, def);
    this.pickupGroup.add(pickup);
  }

  private countActivePickups(): number {
    return this.pickupGroup.getChildren().filter((c) => c.active).length;
  }

  private recycleDistantEntities(): void {
    const px = this.player.x;
    const py = this.player.y;

    for (const enemy of this.enemies) {
      if (!enemy.active) continue;
      if (Phaser.Math.Distance.Between(px, py, enemy.x, enemy.y) > RECYCLE_DISTANCE) {
        enemy.recycle();
      }
    }

    for (const child of this.pickupGroup.getChildren()) {
      const pickup = child as UpgradePickup;
      if (!pickup.active) continue;
      if (Phaser.Math.Distance.Between(px, py, pickup.x, pickup.y) > RECYCLE_DISTANCE) {
        pickup.recycle();
      }
    }
  }

  private createHud(): void {
    const { height, width } = this.scale;
    const m = this.hudMargin;

    this.modeLabel = this.add.text(m, height - 88, 'ROGUE MODE — INFINITE', {
      fontFamily: 'Courier New', fontSize: '11px', color: '#ff006e',
    }).setScrollFactor(0).setDepth(200);

    this.hudText = this.add.text(m, height - 70, 'KILLS: 0', {
      fontFamily: 'Courier New', fontSize: '15px', color: '#ffffff',
    }).setScrollFactor(0).setDepth(200);

    this.upgradeHud = this.add.text(m, height - 50, 'UPGRADES: —', {
      fontFamily: 'Courier New', fontSize: '10px', color: '#00f5d4',
    }).setScrollFactor(0).setDepth(200);

    this.grenadeHud = this.add.text(width - m, height - 66, 'FRAG: LOCKED', {
      fontFamily: 'Courier New', fontSize: '10px', color: '#444455',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(200);

    this.dashHud = this.add.text(width - m, height - 82, 'DASH: LOCKED', {
      fontFamily: 'Courier New', fontSize: '10px', color: '#444455',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(200);

    this.vampiricHud = this.add.text(width - m, height - 98, 'VAMP: READY', {
      fontFamily: 'Courier New', fontSize: '10px', color: '#cc4466',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(200).setVisible(false);

    this.rapidFireHud = this.add.text(width - m, height - 114, 'NIGHTCORE: READY', {
      fontFamily: 'Courier New', fontSize: '10px', color: '#ffee00',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(200).setVisible(false);

    this.controlsHint = this.add.text(width - m, height - 30, 'LMB SHOOT  •  F MELEE  •  RMB FRAG  •  SPACE DASH', {
      fontFamily: 'Courier New', fontSize: '9px', color: '#666677',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(200);

    registerHudInsetTarget(this, {
      applyLayout: (layout) => this.applyHudLayout(layout),
    });
  }

  private applyHudLayout(layout: GameplayHudLayout): void {
    const { width, height } = this.scale;
    const m = this.hudMargin;
    const { padSide, padBottom } = layout;

    this.modeLabel?.setPosition(hudLeft(m, padSide, this), hudBottom(height - 88, padBottom, this));
    this.hudText?.setPosition(hudLeft(m, padSide, this), hudBottom(height - 70, padBottom, this));
    this.upgradeHud?.setPosition(hudLeft(m, padSide, this), hudBottom(height - 50, padBottom, this));
    this.grenadeHud?.setPosition(hudRight(width - m, padSide, this), hudBottom(height - 66, padBottom, this));
    this.dashHud?.setPosition(hudRight(width - m, padSide, this), hudBottom(height - 82, padBottom, this));
    this.vampiricHud?.setPosition(hudRight(width - m, padSide, this), hudBottom(height - 98, padBottom, this));
    this.rapidFireHud?.setPosition(hudRight(width - m, padSide, this), hudBottom(height - 114, padBottom, this));
    this.controlsHint?.setPosition(hudRight(width - m, padSide, this), hudBottom(height - 30, padBottom, this));

    const hudObjects = [
      this.modeLabel,
      this.hudText,
      this.upgradeHud,
      this.grenadeHud,
      this.dashHud,
      this.vampiricHud,
      this.rapidFireHud,
      this.controlsHint,
    ];
    for (const obj of hudObjects) {
      if (obj) applyHudScale(obj, layout);
    }
  }

  private updateHud(): void {
    this.hudText?.setText(`KILLS: ${this.kills}  •  DANGER: ${this.difficulty.toFixed(1)}`);
    const active = this.upgrades.getAllActive();
    const summary = active.length === 0
      ? '—'
      : active.map((u) => `${u.id.slice(0, 4).toUpperCase()}${u.level}`).join(' ');
    this.upgradeHud?.setText(`UPGRADES: ${summary}`);
    this.updateAbilityHud();
  }

  private updateAbilityHud(): void {
    if (!this.player?.active) return;
    updateAbilityCooldownHud(this.player, {
      grenade: this.grenadeHud,
      dash: this.dashHud,
      vampiric: this.vampiricHud,
      rapidFire: this.rapidFireHud,
    }, this.time.now, this.rapidFire);
  }

  private showGameOver(): void {
    if (this.gameOver) return;
    this.gameOver = true;
    this.rapidFire.forceEnd(this.time.now);
    this.beatSystem.stop();
    this.audioManager.stop();
    this.crosshair.setCombatActive(false);
    Crosshair.restoreCursor(this);

    this.add.rectangle(this.scale.width / 2, this.scale.height / 2, this.scale.width, this.scale.height, 0x000000, 0.75)
      .setScrollFactor(0).setDepth(400);

    showFlatlineTitle(this, {
      centerX: this.scale.width / 2,
      centerY: this.scale.height / 2 - 72,
    });

    const elapsed = Math.floor(this.beatSystem.getElapsedMs(this.time.now) / 1000);
    const snapshot = this.scoreSystem.getSnapshot(elapsed);

    const scoreText = this.add.text(this.scale.width / 2, this.scale.height / 2 - 10,
      formatScore(snapshot.total), {
        fontFamily: 'Courier New', fontSize: '32px', color: '#ffffff', fontStyle: 'bold',
      }).setOrigin(0.5).setScrollFactor(0).setDepth(401);

    this.add.text(this.scale.width / 2, this.scale.height / 2 - 38, 'FINAL SCORE', {
      fontFamily: 'Courier New', fontSize: '11px', color: '#666677',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(401);

    this.add.text(this.scale.width / 2, this.scale.height / 2 + 28,
      `${this.kills} KILLS  •  ${this.chunkWorld.exploredCount} CHUNKS`, {
        fontFamily: 'Courier New', fontSize: '14px', color: '#00f5d4',
      }).setOrigin(0.5).setScrollFactor(0).setDepth(401);

    this.add.text(this.scale.width / 2, this.scale.height / 2 + 50,
      `PERFECT ${snapshot.perfects}  •  GOOD ${snapshot.goods}  •  MISS ${snapshot.misses}`, {
        fontFamily: 'Courier New', fontSize: '11px', color: '#888899',
      }).setOrigin(0.5).setScrollFactor(0).setDepth(401);

    const rankText = this.add.text(this.scale.width / 2, this.scale.height / 2 + 72, '', {
      fontFamily: 'Courier New', fontSize: '12px', color: '#00ff88',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(401);

    if (this.adminConsole?.hasBeenOpenedThisRun()) {
      rankText.setText('Run invalidated (admin used)');
      rankText.setColor('#ff8866');
    } else {
      void submitLeaderboardScore({
        mode: 'roguelike',
        score: snapshot.total,
        kills: this.kills,
        timeSec: elapsed,
        chunks: this.chunkWorld.exploredCount,
        adminUsed: false,
      }).then((result) => {
        const message = formatSubmitRankMessage(result);
        if (message) rankText.setText(message);
      });
    }

    this.add.text(this.scale.width / 2, this.scale.height / 2 + 102, 'ENTER / SPACE — RETRY   ESC — MENU', {
      fontFamily: 'Courier New', fontSize: '13px', color: '#888899',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(401);

    const retry = () => {
      if (this.isRestarting) return;
      this.relaunch();
    };

    const kb = this.input.keyboard!;
    kb.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER).once('down', retry);
    kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE).once('down', retry);

    const counter = { n: 0 };
    this.tweens.add({
      targets: counter,
      n: snapshot.total,
      duration: 900,
      ease: 'Cubic.easeOut',
      onUpdate: () => scoreText.setText(formatScore(Math.round(counter.n))),
    });
  }

  private returnToMenu(): void {
    if (this.leavingToMenu) return;
    this.leavingToMenu = true;
    goToScene(this, 'MenuScene');
  }

  update(time: number, delta: number): void {
    if (this.gameOver || this.isRestarting || this.leavingToMenu) return;
    this.borderSpectrogram?.updateFromBeatSystem(
      this.beatSystem,
      time,
      delta,
      this.player.getPerfectStreak(),
    );
    this.tickCheersHype(time, delta);
    if (this.pauseController.isPausedMenu() || (this.adminConsole?.isOpen() ?? false)) return;

    this.beatSystem.update(time);
    this.musicRotator.update(this.audioManager);

    const elapsed = this.beatSystem.getElapsedMs(time);
    const phase = this.beatSystem.getBeatPhase(elapsed);
    this.rhythmGate.updateBeatBar(phase, this.beatSystem.getMsToNextBeat(elapsed));
    this.tranceFx.update(phase, delta, this.player.getPerfectStreak(), this.player.x, this.player.y);
    this.beatEnvironment.update(phase, delta);
    tickGameplayHudLayout(this);

    if (this.pauseController.isCountdownActive()) return;

    this.player.update();
    this.crosshair.update(
      time,
      this.player.getAutoAimCrosshairPoint(),
      this.player.getRhythmPulseSubdivisions(),
      this.player.isReloadRequired,
    );
    this.rapidFire.update(time);
    this.updateAbilityHud();
    this.updateRailIonTrails(time);

    this.chunkWorld.updateAround(this.player.x, this.player.y);

    this.recycleTimer -= delta;
    if (this.recycleTimer <= 0) {
      this.recycleDistantEntities();
      this.recycleTimer = RECYCLE_INTERVAL_MS;
    }

    this.spawnCooldown -= delta;
    if (this.spawnCooldown <= 0) {
      this.trySpawnUpgradePickup();
      this.spawnCooldown = 4000;
    }

    for (const enemy of this.enemies) {
      if (enemy.active) enemy.update(time, delta);
    }
    this.effects.tickBleedingTrails(this.enemies);

    for (const child of this.pickupGroup.getChildren()) {
      const pickup = child as UpgradePickup;
      if (pickup.active) pickup.tick();
    }

    this.applyDashStriker();

    this.updateVehicleChargeCollisions();

    let homingBullets = false;
    for (const child of this.bullets.getChildren()) {
      const bullet = child as Bullet;
      if (bullet.active && bullet.homingStrength > 0) {
        homingBullets = true;
        break;
      }
    }
    if (homingBullets) {
      for (const child of this.bullets.getChildren()) {
        const bullet = child as Bullet;
        if (bullet.active && bullet.homingStrength > 0) bullet.tickHoming(this.enemies, delta);
      }
    }

    if (Math.floor(time / 500) !== Math.floor((time - delta) / 500)) {
      this.updateHud();
    }

    this.scoreSystem.updateSurvival(delta);
  }
}
