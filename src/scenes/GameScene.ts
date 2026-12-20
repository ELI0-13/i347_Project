import { BeatEnvironment } from '../core/BeatEnvironment';
import { AudioManager } from '../core/AudioManager';
import { BeatSystem } from '../core/BeatSystem';
import { EffectsManager } from '../core/EffectsManager';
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
import { EndlessSpawner } from '../systems/EndlessSpawner';
import { LevelLoader } from '../systems/LevelLoader';
import { SongRegistry } from '../systems/SongRegistry';
import { setupBulletWorldCollisions, setupGrenadeWorldCollisions } from '../systems/BulletWorldCollision';
import { damageEnemiesInRadius } from '../systems/AreaDamage';
import { damageEnemyWithBullet, resolveBulletAfterKill } from '../systems/EnemyCombat';
import { triggerVehicleExplosion } from '../systems/VehicleExplosion';
import { setupVehicleCollisions } from '../systems/VehicleCollision';
import { pickVehicleSpawnNearPlayer, separateVehicleFromOthers, separateVehicleFromPlayer } from '../systems/VehicleSpawn';
import { findMeleeTargets } from '../systems/MeleeCombat';
import { applyMeleeBulletDeflect, getDeflectDamageMult } from '../systems/MeleeDeflect';
import { cosmeticBloomFromStreak } from '../systems/CosmeticBloom';
import { GRENADE_DAMAGE, MELEE_MAX_SCORED_TARGETS } from '../config/GameConfig';
import { Grenade } from '../entities/Grenade';
import type { MeleeSwingEvent } from '../entities/Player';
import type { EnemyType, LevelEnemySpawn, SongDefinition } from '../types';
import { buildMapTiles } from '../world/MapBuilder';
import { TILE_FLOOR, TILE_GLASS } from '../config/MapTiles';
import { applyMaterialDelay, getSettings, isGoreEnabled, type GameSettings } from '../core/GameSettings';
import { applyRhythmDifficulty } from '../core/DifficultyConfig';
import { alignRhythmAfterInitialCountdown, syncBeatToPlayback } from '../core/RhythmSync';
import { CrtPostFx } from '../core/CrtPostFx';
import { BorderSpectrogram } from '../core/BorderSpectrogram';
import { TranceFxController } from '../core/TranceFxController';
import { syncTranceFxCache } from '../core/TranceFx';
import {
  applyHudScale,
  HUD_BASE_MARGIN,
  type GameplayHudLayout,
  hudBottom,
  hudCenterX,
  hudLeft,
  hudTop,
  registerHudInsetTarget,
  syncHudInset,
  clearHudInsetTargets,
  tickGameplayHudLayout,
} from '../core/GameplayHudInset';
import { ComboHud } from '../ui/ComboHud';
import { GameplayScoreSystem } from '../core/GameplayScoreSystem';
import { formatScore } from '../config/ScoreConfig';
import type { AdminConsole } from '../ui/AdminConsole';
import { createAdminConsole } from '../ui/createAdminConsole.enabled';
import { GamePauseController } from '../core/GamePauseController';
import { generateTextures } from '../utils/TextureFactory';
import { TUTORIAL_LEVEL_ID } from '../config/TutorialConfig';
import { TutorialController } from '../systems/TutorialController';

interface GameSceneData {
  levelId: string;
  endless?: boolean;
  tutorial?: boolean;
  songId?: string;
}

export class GameScene extends Phaser.Scene {
  private player!: Player;
  private enemyGroup!: Phaser.Physics.Arcade.Group;
  private enemies: Enemy[] = [];
  private walls!: Phaser.Physics.Arcade.StaticGroup;
  private glass!: Phaser.Physics.Arcade.StaticGroup;
  private levelMap!: number[][];
  private tileSize!: number;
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
  private endlessSpawner?: EndlessSpawner;
  private levelId!: string;
  private endlessMode = false;
  private tutorialMode = false;
  private tutorialController?: TutorialController;
  private songId?: string;
  private song!: SongDefinition;
  private kills = 0;
  private hudText?: Phaser.GameObjects.Text;
  private songProgressFill?: Phaser.GameObjects.Rectangle;
  private songProgressBg?: Phaser.GameObjects.Rectangle;
  private songProgressLabel?: Phaser.GameObjects.Text;
  private levelSubtitle?: Phaser.GameObjects.Text;
  private controlsHint?: Phaser.GameObjects.Text;
  private readonly hudMargin = HUD_BASE_MARGIN;
  private levelComplete = false;
  private isRestarting = false;
  private leavingToMenu = false;
  private crosshair!: Crosshair;
  private comboHud!: ComboHud;
  private scoreSystem!: GameplayScoreSystem;
  private borderSpectrogram?: BorderSpectrogram;
  private pauseController!: GamePauseController;
  private adminConsole: AdminConsole | null = null;
  /** Bumps on each shutdown to ignore stale async callbacks from prior runs */
  private runId = 0;
  private restartTimer?: Phaser.Time.TimerEvent;
  private unbindPauseKey?: () => void;
  private readonly escHandler = () => {
    if (this.pauseController?.isKeyBindListening()) return;
    if (this.pauseController?.handleEscape()) return;
    if (this.levelComplete || this.leavingToMenu) this.returnToMenu();
  };

  constructor() {
    super({ key: 'GameScene' });
  }

  init(data: GameSceneData = {} as GameSceneData): void {
    clearTransition(this);
    if (data.levelId !== undefined) this.levelId = data.levelId;
    this.endlessMode = data.endless ?? false;
    this.tutorialMode = data.tutorial ?? data.levelId === TUTORIAL_LEVEL_ID;
    this.songId = this.endlessMode ? data.songId : undefined;
    this.kills = 0;
    this.levelComplete = false;
    this.isRestarting = false;
    this.leavingToMenu = false;
    this.enemies = [];
    this.endlessSpawner = undefined;
    this.tutorialController = undefined;
  }

  create(): void {
    this.physics.resume();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);

    generateTextures(this);
    clearHudInsetTargets(this);

    const level = LevelLoader.get(this.levelId);
    this.song = this.endlessMode && this.songId
      ? SongRegistry.get(this.songId)
      : LevelLoader.getSongForLevel(this.levelId);

    this.physics.world.setBounds(0, 0, level.width, level.height);

    this.levelMap = level.map.map((row) => [...row]);
    this.tileSize = level.tileSize;

    this.beatEnvironment = new BeatEnvironment(this);
    this.beatEnvironment.create(level.width, level.height, 1.2);
    this.tranceFx = new TranceFxController(this);
    this.tranceFx.create();
    this.walls = this.physics.add.staticGroup();
    this.glass = this.physics.add.staticGroup();
    buildMapTiles(this, this.levelMap, this.tileSize, this.beatEnvironment, this.walls, this.glass, 0, 0, {
      floorTileset: level.floorTileset,
      floorFrames: level.floorFrames,
      wallTileset: level.wallTileset,
    });

    this.bullets = this.physics.add.group({
      classType: Bullet,
      maxSize: 40,
      runChildUpdate: false,
    });

    this.enemyBullets = this.physics.add.group({
      classType: EnemyBullet,
      maxSize: 80,
      runChildUpdate: false,
    });
    this.grenades = this.physics.add.group({
      classType: Grenade,
      maxSize: 6,
      runChildUpdate: false,
    });

    this.beatSystem = new BeatSystem(
      applyMaterialDelay(this.song, getSettings().materialDelayMs),
    );
    this.rhythmGate = new RhythmGate(this);
    this.rhythmGate.createUI(this.song.bpm, this.song.beatWindowMs);
    this.syncRhythmSettings();
    this.effects = new EffectsManager(this);
    this.sfx = new SfxManager(this);
    this.sfx.refreshVolume();
    this.cheersHype = new CheersHypeLoop(this);
    this.cheersHype.setBeatSystem(this.beatSystem);
    this.crosshair = new Crosshair(this, this.beatSystem);
    this.metronome = new MetronomeManager(this.beatSystem);
    this.metronome.start(this);

    this.beatSystem.onBeat((event) => {
      if (!this.pauseController || this.isGameplayBlocked()) return;
      this.rhythmGate.pulseOnBeat(event.isDownbeat);
      this.crosshair.pulseOnBeat(event.isDownbeat);
      syncTranceFxCache(this.player.getPerfectStreak());
      this.beatEnvironment.onBeat(event);
      this.tranceFx.onBeat(event.isDownbeat);
      for (const enemy of this.enemies) {
        if (enemy.active) enemy.onBeat(event);
      }
      if (this.endlessMode && this.endlessSpawner?.active) {
        this.endlessSpawner.onBeat(event.isDownbeat);
      }
    });

    this.audioManager = new AudioManager(this);
    const runId = this.runId;

    this.enemyGroup = this.physics.add.group();

    this.player = new Player(
      this,
      level.playerSpawn.x,
      level.playerSpawn.y,
      this.beatSystem,
      this.rhythmGate,
      this.effects,
      this.sfx,
      this.bullets,
    );
    this.player.onDeath = () => this.restartLevel();
    this.player.onMeleeSwing = (swing) => this.handleMeleeSwing(swing);
    this.player.onComboChanged = () => this.syncComboHud();
    this.scoreSystem = new GameplayScoreSystem(this, () => this.player.getComboMultiplier());
    this.scoreSystem.create();
    this.scoreSystem.setScoringActiveCheck(() => this.isScoringActive());
    this.player.onRhythmHit = (result) => {
      this.scoreSystem.onRhythmHit(result, this.player.x, this.player.y);
    };

    this.player.configureGrenades(this.grenades, (x, y, radius) => {
      this.handleGrenadeExplosion(x, y, radius);
    });
    this.player.setEnemyAimTargets(() => this.enemies);

    if (this.endlessMode) {
      this.endlessSpawner = new EndlessSpawner(
        this,
        this.levelMap,
        level.tileSize,
        () => ({ x: this.player.x, y: this.player.y }),
        () => this.enemies.filter((e) => e.active).length,
        () => this.audioManager.getProgress(),
        (spawn) => this.spawnEnemy(spawn),
      );
    } else {
      for (const spawn of level.enemies) {
        this.spawnEnemy(spawn);
      }
    }

    this.setupPhysics();
    this.cameras.main.setBounds(0, 0, level.width, level.height);
    this.cameras.main.stopFollow();
    this.cameras.main.setZoom(1.2);
    this.cameras.main.setScroll(0, 0);
    this.cameras.main.startFollow(this.player, true, 0.12, 0.12);
    CrtPostFx.syncCamera(this.cameras.main, this.game);

    this.comboHud = new ComboHud(this);
    this.comboHud.create();
    this.syncComboHud();

    this.borderSpectrogram = new BorderSpectrogram(this);

    this.createHud(
      this.tutorialMode
        ? 'TUTORIAL — TRAINING FLOOR'
        : this.endlessMode
          ? `ENDLESS — ${this.song.name}`
          : level.name,
    );

    if (this.tutorialMode) {
      this.levelSubtitle?.setVisible(false);
      this.hudText?.setVisible(false);
      this.controlsHint?.setVisible(false);
      this.tutorialController = new TutorialController({
        scene: this,
        player: this.player,
        beatSystem: this.beatSystem,
        spawnEnemy: (spawn) => this.spawnTutorialEnemy(spawn),
        onComplete: () => this.returnToMenu(),
        isBlocked: () =>
          this.isGameplayBlocked() || this.pauseController.isCountdownActive(),
      });
    }

    this.pauseController = new GamePauseController({
      scene: this,
      beatSystem: this.beatSystem,
      audioManager: this.audioManager,
      onLeave: () => this.returnToMenu(),
      onCountdownStart: () => this.startRunRhythm(runId),
      onInitialRhythmSync: () => {
        alignRhythmAfterInitialCountdown(this, this.beatSystem, this.audioManager);
      },
      onGameplayResume: () => {
        this.resetEnemyMovement();
        this.crosshair.setCombatActive(true);
        this.tutorialController?.start();
      },
      onPauseMenuOpen: () => {
        this.crosshair.setCombatActive(false);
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
        !this.levelComplete && !this.isRestarting && !this.leavingToMenu && !this.adminConsole?.isOpen(),
      getPlayer: () => this.player,
    });

    this.adminConsole = this.setupAdminConsole();

    this.unbindPauseKey = bindPauseKey(this, this.escHandler);
    this.player.setCombatInputEnabled(false);
    this.pauseController.beginInitialCountdown();
  }

  private startRunRhythm(runId: number): void {
    void this.audioManager.playSong(this.song, {
      loop: this.tutorialMode,
      onComplete: () => {
        if (runId !== this.runId) return;
        if (this.endlessMode) this.onEndlessSongComplete();
      },
    }).then((result) => {
      if (runId !== this.runId) return;
      this.beatSystem.start(result.startMs, this.time.now);
      this.syncRhythmSettings();
      if (this.endlessMode) {
        this.createSongProgressBar(result.durationMs);
      }
    });
  }

  private isGameplayBlocked(): boolean {
    return this.pauseController.blocksGameplay() || (this.adminConsole?.isOpen() ?? false);
  }

  private isScoringActive(): boolean {
    return !this.levelComplete
      && !this.isRestarting
      && !this.leavingToMenu
      && !this.isGameplayBlocked();
  }

  private setupAdminConsole(): AdminConsole | null {
    return createAdminConsole({
      scene: this,
      upgradeCatalog: false,
      canOpen: () =>
        !this.levelComplete &&
        !this.pauseController.isCountdownActive() &&
        !this.pauseController.isPausedMenu(),
      suspendGameplay: () => {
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
      },
      resumeGameplay: () => {
        if (
          this.levelComplete ||
          this.pauseController.isCountdownActive() ||
          this.pauseController.isPausedMenu()
        ) {
          return;
        }
        const now = this.time.now;
        this.beatSystem.resume(now);
        this.audioManager.resume();
        this.physics.resume();
        this.input.keyboard?.resetKeys();
        this.player.setVelocity(0, 0);
        this.player.setCombatInputEnabled(true);
        this.crosshair.setCombatActive(true);
      },
      actions: {
        grantUpgrade: () => {},
        getUpgradeLevel: () => 0,
        isUpgradeMaxed: () => true,
        healFull: () => {
          this.player.health = this.player.maxHealth;
        },
        toggleGodMode: () => {
          this.player.setAdminGodMode(!this.player.isAdminGodMode);
          return this.player.isAdminGodMode;
        },
        isGodMode: () => this.player.isAdminGodMode,
        killAllEnemies: () => {
          for (const enemy of this.enemies) {
            if (!enemy.active) continue;
            if (enemy.takeDamage(9999)) this.applyEnemyDeathFx(enemy.x, enemy.y, enemy.enemyType);
          }
        },
        spawnEnemy: (type) => {
          if (type === 'vehicle') {
            const pos = pickVehicleSpawnNearPlayer(this.player.x, this.player.y, this.enemies, 180, 320);
            if (pos) {
              this.spawnEnemy({ x: pos.x, y: pos.y, type } as LevelEnemySpawn & { x: number; y: number });
              return;
            }
          }
          const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
          const dist = type === 'vehicle' ? 300 : 220;
          this.spawnEnemy({
            x: this.player.x + Math.cos(angle) * dist,
            y: this.player.y + Math.sin(angle) * dist,
            type,
          } as LevelEnemySpawn & { x: number; y: number });
        },
        resyncRhythm: () => {
          this.syncRhythmSettings(true);
        },
        getStatusSummary: () => `HP ${this.player.health}/${this.player.maxHealth} · Kills ${this.kills}`,
      },
    });
  }

  private resetEnemyMovement(): void {
    for (const enemy of this.enemies) {
      if (enemy.active) enemy.resetBeatMovement();
    }
  }

  private syncRhythmSettings(resyncPlayback = false): void {
    applyRhythmDifficulty(
      this.beatSystem,
      this.rhythmGate,
      this.song.beatWindowMs,
      0,
      0,
      1,
      getSettings(),
      this.time.now,
    );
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
      this.beatSystem.setOffsetMs(
        (this.song.offsetMs ?? 0) + s.materialDelayMs,
        this.time.now,
      );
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
    this.levelSubtitle?.setVisible(visible);
    this.hudText?.setVisible(visible);
    this.controlsHint?.setVisible(visible);
    this.songProgressBg?.setVisible(visible);
    this.songProgressFill?.setVisible(visible);
    this.songProgressLabel?.setVisible(visible);
  }

  private onShutdown(): void {
    this.runId++;
    this.leavingToMenu = false;
    this.restartTimer?.remove(false);
    this.restartTimer = undefined;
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
    this.tutorialController?.destroy();
    this.tutorialController = undefined;
    this.adminConsole?.destroy();
    CrtPostFx.clearCamera(this.cameras.main);
  }

  private relaunch(): void {
    goToScene(this, 'GameScene', {
      levelId: this.levelId,
      endless: this.endlessMode,
      tutorial: this.tutorialMode,
      songId: this.songId,
    });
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
      onClearGlassTile: (col, row) => {
        if (this.levelMap[row]?.[col] === TILE_GLASS) {
          this.levelMap[row][col] = TILE_FLOOR;
        }
      },
    });

    setupGrenadeWorldCollisions({
      scene: this,
      grenades: this.grenades,
      walls: this.walls,
      glass: this.glass,
      effects: this.effects,
      onClearGlassTile: (col, row) => {
        if (this.levelMap[row]?.[col] === TILE_GLASS) {
          this.levelMap[row][col] = TILE_FLOOR;
        }
      },
    });

    this.physics.add.overlap(
      this.bullets,
      this.enemyGroup,
      (obj1, obj2) => this.handleBulletHitEnemy(obj1 as Bullet, obj2 as Enemy),
      (obj1, obj2) => this.canBulletHitEnemy(obj1 as Bullet, obj2 as Enemy),
      this,
    );

    this.physics.add.overlap(
      this.player,
      this.enemyGroup,
      () => this.killPlayer(),
      (_p, obj2) => this.canPlayerHitEnemy(obj2 as Enemy),
      this,
    );

    this.physics.add.overlap(
      this.player,
      this.enemyBullets,
      (_p, obj2) => this.handleEnemyBulletHitPlayer(obj2 as EnemyBullet),
      (_p, obj2) => this.canEnemyBulletHitPlayer(obj2 as EnemyBullet),
      this,
    );
  }

  private spawnEnemy(spawn: LevelEnemySpawn & { x: number; y: number }): void {
    const enemy = new Enemy(this, spawn);
    enemy.setTarget(this.player);
    enemy.setBeatSystem(this.beatSystem);
    enemy.setEnemyBullets(this.enemyBullets);
    enemy.setGameplaySuspendedCheck(() =>
      this.isGameplayBlocked() || this.pauseController.isCountdownActive(),
    );
    enemy.onKilled = () => {
      this.kills++;
      this.updateHud();
      if (!this.endlessMode && !this.tutorialMode) this.checkWinCondition();
    };
    this.enemyGroup.add(enemy);
    this.enemies.push(enemy);
    if (spawn.type === 'vehicle') {
      separateVehicleFromOthers(enemy, this.enemies);
      separateVehicleFromPlayer(enemy, this.player.x, this.player.y);
    }

    if (this.endlessMode) {
      this.tweens.add({
        targets: enemy,
        alpha: { from: 0, to: 1 },
        scaleX: { from: 0.2, to: enemy.scaleX },
        scaleY: { from: 0.2, to: enemy.scaleY },
        duration: 200,
      });
    }
  }

  private spawnTutorialEnemy(spawn: { x: number; y: number; type: 'guard' }): Enemy {
    const enemy = new Enemy(this, spawn);
    enemy.setTarget(this.player);
    enemy.setBeatSystem(this.beatSystem);
    enemy.setEnemyBullets(this.enemyBullets);
    enemy.setGameplaySuspendedCheck(() =>
      this.isGameplayBlocked() || this.pauseController.isCountdownActive(),
    );
    enemy.onKilled = () => {
      // Training dummy can be destroyed without ending the tutorial.
    };
    this.enemyGroup.add(enemy);
    this.enemies.push(enemy);
    return enemy;
  }

  private createSongProgressBar(durationMs: number): void {
    const { width } = this.scale;
    const barY = 108;
    const barW = width - 80;

    this.songProgressBg = this.add
      .rectangle(width / 2, barY, barW + 4, 8, 0x2a2a3e, 0.9)
      .setScrollFactor(0)
      .setDepth(199);

    this.songProgressFill = this.add
      .rectangle(width / 2 - barW / 2, barY, 0, 6, 0x00f5d4, 1)
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(200);

    this.songProgressLabel = this.add
      .text(width / 2, barY - 14, `SURVIVE — ${Math.ceil(durationMs / 1000)}s`, {
        fontFamily: 'Courier New',
        fontSize: '10px',
        color: '#888899',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(200);

    syncHudInset(this);
  }

  private onEndlessSongComplete(): void {
    if (this.levelComplete || this.isRestarting || !this.player.active) return;
    this.endlessSpawner?.stop();
    this.showSurvived();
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
    if (this.isRestarting || this.levelComplete) return;

    const deflected = applyMeleeBulletDeflect({
      scene: this,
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
      const { x, y } = enemy;
      const type = enemy.enemyType;
      if (enemy.takeDamage(swing.damage, { source: 'melee', onBeat: true })) {
        this.applyEnemyDeathFx(x, y, type);
        if (scores) this.scoreSystem.awardKill(x, y, type, swing.quality);
        kills++;
        this.kills++;
      } else {
        this.effects.enemyPulseHit(x, y);
        if (scores) this.scoreSystem.awardHit(x, y, swing.quality);
      }
    }

    if (kills > 0) {
      this.effects.hitStop(swing.quality === 'perfect' ? 45 : 30);
      this.cameras.main.shake(100, 0.006);
      this.updateHud();
      if (!this.endlessMode && !this.tutorialMode) this.checkWinCondition();
    }
  }

  private handleGrenadeExplosion(x: number, y: number, radius: number): void {
    if (this.isRestarting || this.levelComplete) return;

    this.sfx.playExplosion();
    this.effects.explosion(x, y, radius);
    damageEnemiesInRadius(this.enemies, x, y, radius, (enemy) => {
      const { x: ex, y: ey } = enemy;
      const type = enemy.enemyType;
      if (enemy.takeDamage(GRENADE_DAMAGE)) {
        this.applyEnemyDeathFx(ex, ey, type);
        this.scoreSystem.awardKill(ex, ey, type, 'offbeat');
        this.kills++;
        this.updateHud();
        if (!this.endlessMode && !this.tutorialMode) this.checkWinCondition();
      }
    });
  }

  private canBulletHitEnemy(bullet: Bullet, enemy: Enemy): boolean {
    if (!bullet.active || !enemy.active || this.isRestarting) return false;
    if (bullet.isRailLaser) return bullet.overlapsEnemyAsBeam(enemy);
    return true;
  }

  private handleBulletHitEnemy(bullet: Bullet, enemy: Enemy): void {
    if (!bullet.active || !enemy.active) return;
    const { x, y } = enemy;
    const type = enemy.enemyType;
    const damage = bullet.wasOnBeat
      ? Math.max(1, Math.round(this.player.getComboMultiplier() * getDeflectDamageMult(bullet) * bullet.damageMult))
      : Math.max(1, Math.round(getDeflectDamageMult(bullet) * bullet.damageMult));
    const quality = bullet.shotQuality;
    const killed = damageEnemyWithBullet(enemy, bullet, damage, this.effects);
    if (!killed) {
      this.scoreSystem.awardHit(x, y, quality);
      return;
    }
    this.scoreSystem.awardKill(x, y, type, quality);
    this.applyEnemyDeathFx(x, y, type);
    this.effects.hitStop(35);
    this.cameras.main.shake(120, 0.005);
    resolveBulletAfterKill(bullet);
  }

  private canPlayerHitEnemy(enemy: Enemy): boolean {
    if (!enemy.active || this.isRestarting || this.levelComplete || this.player.invulnerable) return false;
    if (enemy.enemyType === 'vehicle') return false;
    return true;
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
        active: this.player.active && !this.isRestarting && !this.levelComplete && !this.player.invulnerable,
      }),
      onPlayerDamaged: () => this.killPlayer(),
      onEnemyKilled: () => {},
      onEnemyDeathFx: (ex, ey, t) => this.applyEnemyDeathFx(ex, ey, t),
    });
  }

  private canEnemyBulletHitPlayer(bullet: EnemyBullet): boolean {
    return bullet.active && !this.isRestarting && !this.levelComplete && !this.player.invulnerable;
  }

  private handleEnemyBulletHitPlayer(bullet: EnemyBullet): void {
    bullet.deactivate();
    this.killPlayer();
  }

  private killPlayer(): void {
    if (this.isRestarting || this.levelComplete || !this.player.active || this.player.invulnerable) return;
    this.player.playHurtFeedback(true);
    this.player.die();
  }

  private restartLevel(): void {
    if (this.isRestarting) return;
    this.isRestarting = true;
    this.endlessSpawner?.stop();
    this.beatSystem.stop();

    this.cameras.main.flash(150, 255, 30, 50, false);
    this.cameras.main.shake(250, 0.015);

    this.crosshair.setCombatActive(false);
    Crosshair.restoreCursor(this);

    showFlatlineTitle(this, {
      centerX: this.scale.width / 2,
      centerY: this.scale.height / 2 - 56,
      depth: 400,
      fontSize: 32,
    });

    const elapsed = Math.floor(this.beatSystem.getElapsedMs(this.time.now) / 1000);
    const snapshot = this.scoreSystem.getSnapshot(elapsed);

    this.add
      .text(this.scale.width / 2, this.scale.height / 2 - 8, formatScore(snapshot.total), {
        fontFamily: 'Courier New',
        fontSize: '28px',
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(400);

    this.add
      .text(this.scale.width / 2, this.scale.height / 2 - 32, 'SCORE', {
        fontFamily: 'Courier New',
        fontSize: '11px',
        color: '#666677',
      })
      .setOrigin(0.5)
      .setDepth(400);

    this.add
      .text(this.scale.width / 2, this.scale.height / 2 + 24, 'ENTER / SPACE — RETRY', {
        fontFamily: 'Courier New',
        fontSize: '12px',
        color: '#666677',
      })
      .setOrigin(0.5)
      .setDepth(400);

    this.restartTimer?.remove(false);
    this.restartTimer = this.time.delayedCall(350, () => {
      this.restartTimer = undefined;
      this.relaunch();
    });

    const retryNow = () => {
      this.restartTimer?.remove(false);
      this.restartTimer = undefined;
      this.relaunch();
    };
    const kb = this.input.keyboard!;
    kb.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER).once('down', retryNow);
    kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE).once('down', retryNow);
  }

  private createHud(levelName: string): void {
    const { height } = this.scale;
    const m = this.hudMargin;

    this.levelSubtitle = this.add
      .text(m, height - 72, levelName.toUpperCase(), {
        fontFamily: 'Courier New',
        fontSize: '12px',
        color: '#666677',
      })
      .setScrollFactor(0)
      .setDepth(200);

    const hudLabel = this.endlessMode
      ? `KILLS: 0  •  SURVIVE THE TRACK`
      : `KILLS: 0/${this.enemies.length}`;

    this.hudText = this.add
      .text(m, height - 54, hudLabel, {
        fontFamily: 'Courier New',
        fontSize: '16px',
        color: '#ffffff',
      })
      .setScrollFactor(0)
      .setDepth(200);

    this.controlsHint = this.add
      .text(m, height - 34, 'LMB SHOOT  •  F MELEE  •  RMB FRAG  •  SPACE DASH', {
        fontFamily: 'Courier New',
        fontSize: '10px',
        color: '#ff3355',
      })
      .setScrollFactor(0)
      .setDepth(200);

    if (this.tutorialMode) {
      this.levelSubtitle.setVisible(false);
      this.hudText.setVisible(false);
      this.controlsHint.setVisible(false);
    }

    registerHudInsetTarget(this, {
      applyLayout: (layout) => this.applyHudLayout(layout),
    });
  }

  private applyHudLayout(layout: GameplayHudLayout): void {
    const { width, height } = this.scale;
    const m = this.hudMargin;
    const progressY = 108;
    const barW = width - 80;
    const { padTop, padSide, padBottom } = layout;
    const cx = hudCenterX(this);

    this.levelSubtitle?.setPosition(hudLeft(m, padSide, this), hudBottom(height - 72, padBottom, this));
    this.hudText?.setPosition(hudLeft(m, padSide, this), hudBottom(height - 54, padBottom, this));
    this.controlsHint?.setPosition(hudLeft(m, padSide, this), hudBottom(height - 34, padBottom, this));

    this.songProgressBg?.setPosition(cx, hudTop(progressY, padTop, this));
    this.songProgressFill?.setPosition(cx - barW / 2, hudTop(progressY, padTop, this));
    this.songProgressLabel?.setPosition(cx, hudTop(progressY - 14, padTop, this));

    const hudObjects = [
      this.levelSubtitle,
      this.hudText,
      this.controlsHint,
      this.songProgressBg,
      this.songProgressFill,
      this.songProgressLabel,
    ];
    for (const obj of hudObjects) {
      if (obj) applyHudScale(obj, layout);
    }
  }

  private updateHud(): void {
    if (this.endlessMode) {
      const remaining = Math.ceil(this.audioManager.getRemainingMs() / 1000);
      this.hudText?.setText(`KILLS: ${this.kills}  •  ${remaining}s LEFT`);
    } else {
      this.hudText?.setText(`KILLS: ${this.kills}/${this.enemies.length}`);
    }
  }

  private checkWinCondition(): void {
    if (this.tutorialMode) return;
    const alive = this.enemies.filter((e) => e.active).length;
    if (alive === 0) {
      this.time.delayedCall(500, () => this.showLevelComplete());
    }
  }

  private showSurvived(): void {
    if (this.levelComplete) return;
    this.levelComplete = true;
    this.beatSystem.stop();

    this.cameras.main.flash(400, 0, 255, 136, false);

    this.add
      .rectangle(this.scale.width / 2, this.scale.height / 2, this.scale.width, this.scale.height, 0x000000, 0.7)
      .setScrollFactor(0)
      .setDepth(300);

    this.add
      .text(this.scale.width / 2, this.scale.height / 2 - 40, 'SURVIVED', {
        fontFamily: 'Courier New',
        fontSize: '36px',
        color: '#00ff88',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(301);

    this.add
      .text(this.scale.width / 2, this.scale.height / 2, `${this.kills} KILLS`, {
        fontFamily: 'Courier New',
        fontSize: '18px',
        color: '#00f5d4',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(301);

    this.add
      .text(this.scale.width / 2, this.scale.height / 2 + 40, 'ESC — MENU', {
        fontFamily: 'Courier New',
        fontSize: '14px',
        color: '#888899',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(301);
  }

  private showLevelComplete(): void {
    if (this.levelComplete) return;
    this.levelComplete = true;
    this.beatSystem.stop();

    this.add
      .rectangle(this.scale.width / 2, this.scale.height / 2, this.scale.width, this.scale.height, 0x000000, 0.7)
      .setScrollFactor(0)
      .setDepth(300);

    this.add
      .text(this.scale.width / 2, this.scale.height / 2 - 20, 'STAGE CLEAR', {
        fontFamily: 'Courier New',
        fontSize: '36px',
        color: '#00ff88',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(301);

    this.add
      .text(this.scale.width / 2, this.scale.height / 2 + 30, 'ESC — MENU', {
        fontFamily: 'Courier New',
        fontSize: '14px',
        color: '#888899',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(301);
  }

  private returnToMenu(): void {
    if (this.leavingToMenu) return;
    this.leavingToMenu = true;
    goToScene(this, 'MenuScene');
  }

  update(time: number, delta: number): void {
    if (this.levelComplete || this.isRestarting || this.leavingToMenu) return;
    this.borderSpectrogram?.updateFromBeatSystem(
      this.beatSystem,
      time,
      delta,
      this.player.getPerfectStreak(),
    );
    this.tickCheersHype(time, delta);
    if (this.pauseController.isPausedMenu() || (this.adminConsole?.isOpen() ?? false)) return;

    this.beatSystem.update(time);

    const elapsed = this.beatSystem.getElapsedMs(time);
    const phase = this.beatSystem.getBeatPhase(elapsed);
    const msToNext = this.beatSystem.getMsToNextBeat(elapsed);
    this.rhythmGate.updateBeatBar(phase, msToNext);
    this.tranceFx.update(phase, delta, this.player.getPerfectStreak(), this.player.x, this.player.y);
    this.beatEnvironment.update(phase, delta);
    tickGameplayHudLayout(this);

    if (this.pauseController.isCountdownActive()) return;

    this.tutorialController?.update();

    if (this.endlessMode) {
      if (this.songProgressFill) {
        const barW = this.scale.width - 80;
        this.songProgressFill.width = this.audioManager.getProgress() * barW;
      }
      if (this.audioManager.isComplete() && this.player.active) {
        this.onEndlessSongComplete();
      }
      if (Math.floor(time / 500) !== Math.floor((time - delta) / 500)) {
        this.updateHud();
      }
    }

    if (this.endlessMode) {
      this.scoreSystem.updateSurvival(delta);
    }

    this.player.update();
    this.crosshair.update(
      time,
      this.player.getAutoAimCrosshairPoint(),
      this.player.getRhythmPulseSubdivisions(),
      this.player.isReloadRequired,
    );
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
    for (const enemy of this.enemies) {
      if (enemy.active) enemy.update(time, delta);
    }
    this.updateVehicleChargeCollisions();
    this.effects.tickBleedingTrails(this.enemies);
  }

  private updateVehicleChargeCollisions(): void {
    for (const enemy of this.enemies) {
      if (!enemy.active || enemy.enemyType !== 'vehicle') continue;
      enemy.processChargeCollisions(
        this.player,
        this.enemies,
        () => this.killPlayer(),
        (_other, x, y) => {
          this.applyEnemyDeathFx(x, y, _other.enemyType);
        },
      );
    }
  }
}
