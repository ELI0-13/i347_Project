import { BeatEnvironment } from '../core/BeatEnvironment';
import { AudioManager } from '../core/AudioManager';
import { BeatSystem } from '../core/BeatSystem';
import { EffectsManager } from '../core/EffectsManager';
import { RhythmGate } from '../core/RhythmGate';
import { SfxManager } from '../core/SfxManager';
import { MetronomeManager } from '../core/MetronomeManager';
import { Crosshair } from '../core/Crosshair';
import { bindPauseKey } from '../core/ControlBindings';
import { goToScene, clearTransition } from '../core/SceneTransition';
import { Bullet } from '../entities/Bullet';
import { Player, type MeleeSwingEvent } from '../entities/Player';
import { setupBulletWorldCollisions, setupGrenadeWorldCollisions } from '../systems/BulletWorldCollision';
import { DiscoFloor } from '../world/DiscoFloor';
import {
  buildDuelArena,
  DUEL_ARENA_H,
  DUEL_ARENA_W,
  DUEL_LEFT_SPAWN,
  DUEL_RIGHT_SPAWN,
} from '../world/DuelArena';
import { applyMaterialDelay, getSettings } from '../core/GameSettings';
import { applyRhythmDifficulty } from '../core/DifficultyConfig';
import { unlockAudioGesture } from '../core/AudioUnlock';
import { alignRhythmAfterInitialCountdown, syncBeatToPlayback } from '../core/RhythmSync';
import { CrtPostFx } from '../core/CrtPostFx';
import { TranceFxController } from '../core/TranceFxController';
import { syncTranceFxCache } from '../core/TranceFx';
import { COLORS, BULLET_SPEED, GAME_WIDTH, MELEE_ARC } from '../config/GameConfig';
import { GamePauseController } from '../core/GamePauseController';
import { generateTextures } from '../utils/TextureFactory';
import { PvpService, type PvpOpponentState, type PvpRoundPrepare, type PvpRoundStart, type PvpServerMessage } from '../systems/PvpService';
import { bulletTextureKey } from '../utils/TextureFactory';
import { DuelPrepOverlay } from '../ui/DuelPrepOverlay';
import { ensureDuelSongLoaded, isDuelSongCached } from '../systems/DuelSongLoader';
import { SongRegistry } from '../systems/SongRegistry';
import { Grenade } from '../entities/Grenade';
import { updateAbilityCooldownHud } from '../ui/AbilityCooldownHud';
import {
  applyHudScale,
  clearHudInsetTargets,
  HUD_BASE_MARGIN,
  hudBottom,
  hudRight,
  registerHudInsetTarget,
  tickGameplayHudLayout,
  type GameplayHudLayout,
} from '../core/GameplayHudInset';

const PLAYER_HIT_RADIUS = 24;
const FONT = 'Courier New';

export class DuelScene extends Phaser.Scene {
  private player!: Player;
  private opponent!: Player;
  private opponentGroup!: Phaser.Physics.Arcade.Group;
  private walls!: Phaser.Physics.Arcade.StaticGroup;
  private glass!: Phaser.Physics.Arcade.StaticGroup;
  private localBullets!: Phaser.Physics.Arcade.Group;
  private remoteBullets!: Phaser.Physics.Arcade.Group;
  private flatFloor!: DiscoFloor;
  private grenades!: Phaser.Physics.Arcade.Group;
  private beatSystem!: BeatSystem;
  private beatEnvironment!: BeatEnvironment;
  private tranceFx!: TranceFxController;
  private rhythmGate!: RhythmGate;
  private effects!: EffectsManager;
  private sfx!: SfxManager;
  private metronome!: MetronomeManager;
  private audioManager!: AudioManager;
  private crosshair!: Crosshair;
  private pauseController!: GamePauseController;
  private pvp = PvpService.get();
  private unbindPvp?: () => void;
  private unbindPauseKey?: () => void;
  private lastSentState = '';
  private roundFrozen = false;
  private matchEnded = false;
  private leaving = false;
  private runId = 0;
  private currentSongId = 'samurai';
  private roundTimer?: Phaser.Time.TimerEvent;
  private scores: [number, number] = [0, 0];
  private localScoreIndex = 0;
  private scoreText?: Phaser.GameObjects.Text;
  private roundBanner?: Phaser.GameObjects.Text;
  private grenadeHud?: Phaser.GameObjects.Text;
  private dashHud?: Phaser.GameObjects.Text;
  private readonly hudMargin = HUD_BASE_MARGIN;
  private matchBanner?: Phaser.GameObjects.Text;
  private opponentNet: (PvpOpponentState & { receivedAt: number }) | null = null;
  private stateBroadcastQueued = false;
  private prepOverlay?: DuelPrepOverlay;
  private localSpawn = { x: 0, y: 0 };
  private remoteSpawn = { x: 0, y: 0 };
  private localSongReady = false;
  private opponentSongReady = false;
  private opponentDownloading = false;
  private songLoadToken = 0;
  private countdownStarted = false;

  constructor() {
    super({ key: 'DuelScene' });
  }

  create(): void {
    clearTransition(this);
    clearHudInsetTargets(this);
    this.physics.resume();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);
    this.runId++;
    this.roundFrozen = false;
    this.matchEnded = false;
    this.leaving = false;

    const match = this.pvp.match;
    if (!match) {
      goToScene(this, 'MenuScene');
      return;
    }

    this.localScoreIndex = match.role === 'host' ? 0 : 1;

    generateTextures(this);

    this.physics.world.setBounds(0, 0, DUEL_ARENA_W, DUEL_ARENA_H);

    this.walls = this.physics.add.staticGroup();
    this.glass = this.physics.add.staticGroup();
    this.beatEnvironment = new BeatEnvironment(this);
    this.beatEnvironment.create(DUEL_ARENA_W, DUEL_ARENA_H, 1.2);
    this.beatEnvironment.setAmbientScale(0.35);
    this.tranceFx = new TranceFxController(this);
    this.tranceFx.create();
    this.flatFloor = new DiscoFloor(this);
    this.flatFloor.updateAround(DUEL_ARENA_W / 2, DUEL_ARENA_H / 2);
    buildDuelArena(this, this.walls, this.beatEnvironment);

    this.localBullets = this.physics.add.group({
      classType: Bullet,
      maxSize: 24,
      runChildUpdate: false,
    });
    this.remoteBullets = this.physics.add.group({
      classType: Bullet,
      maxSize: 24,
      runChildUpdate: false,
    });
    this.grenades = this.physics.add.group({
      classType: Grenade,
      maxSize: 4,
      runChildUpdate: false,
    });

    const localSpawn = match.role === 'host' ? DUEL_LEFT_SPAWN : DUEL_RIGHT_SPAWN;
    const remoteSpawn = match.role === 'host' ? DUEL_RIGHT_SPAWN : DUEL_LEFT_SPAWN;
    this.localSpawn = localSpawn;
    this.remoteSpawn = remoteSpawn;

    this.beatSystem = new BeatSystem(applyMaterialDelay(SongRegistry.get('samurai'), getSettings().materialDelayMs));
    this.rhythmGate = new RhythmGate(this);
    this.rhythmGate.createUI(90, 105);
    this.effects = new EffectsManager(this);
    this.sfx = new SfxManager(this);
    this.sfx.refreshVolume();
    this.crosshair = new Crosshair(this, this.beatSystem);
    this.metronome = new MetronomeManager(this.beatSystem);
    this.metronome.start(this);
    this.audioManager = new AudioManager(this);

    this.beatSystem.onBeat((event) => {
      if (!this.pauseController || this.matchEnded || this.leaving) return;
      this.rhythmGate.pulseOnBeat(event.isDownbeat);
      if (this.pauseController.isCountdownActive() || this.roundFrozen) return;
      this.crosshair.pulseOnBeat(event.isDownbeat);
      syncTranceFxCache(this.player.getPerfectStreak());
      this.beatEnvironment.onBeat(event);
      this.flatFloor.onBeat(event, this.player.x, this.player.y);
      this.tranceFx.onBeat(event.isDownbeat);
    });

    this.player = new Player(
      this,
      localSpawn.x,
      localSpawn.y,
      this.beatSystem,
      this.rhythmGate,
      this.effects,
      this.sfx,
      this.localBullets,
    );
    this.player.maxHealth = 1;
    this.player.health = 1;
    this.player.setCollideWorldBounds(true);
    const localBody = this.player.body as Phaser.Physics.Arcade.Body;
    localBody.setAllowRotation(false);
    this.player.onDeath = () => {
      this.player.setCombatInputEnabled(false);
    };
    this.player.onMeleeSwing = (swing) => this.handleMeleeSwing(swing);
    this.player.duelBulletOwner = 'local';
    this.player.onNetworkShot = (shot) => {
      if (this.roundFrozen || this.isBlocked()) return;
      this.pvp.sendShoot(shot);
    };
    this.player.configureGrenades(this.grenades, (x, y, radius) => {
      this.handleGrenadeExplosion(x, y, radius);
    });

    this.opponent = new Player(
      this,
      remoteSpawn.x,
      remoteSpawn.y,
      this.beatSystem,
      this.rhythmGate,
      this.effects,
      this.sfx,
      this.localBullets,
    );
    this.opponent.maxHealth = 1;
    this.opponent.health = 1;
    this.opponent.setCollideWorldBounds(true);
    this.opponent.setCombatInputEnabled(false);
    const opponentBody = this.opponent.body as Phaser.Physics.Arcade.Body;
    opponentBody.setImmovable(true);
    opponentBody.setAllowGravity(false);
    opponentBody.setAllowRotation(false);
    this.opponentGroup = this.physics.add.group();
    this.opponentGroup.add(this.opponent);
    this.opponent.setTint(COLORS.neonCyan);
    this.opponent.onDeath = () => {};
    this.lastSentState = '';
    this.resetOpponentNet(this.opponent);

    this.setupPhysics();
    this.cameras.main.setBounds(0, 0, DUEL_ARENA_W, DUEL_ARENA_H);
    this.cameras.main.setZoom(1.2);
    this.cameras.main.startFollow(this.player, true, 0.12, 0.12);
    CrtPostFx.syncCamera(this.cameras.main, this.game);

    this.buildHud(match.localName, match.opponentName);
    this.prepOverlay = new DuelPrepOverlay(this);
    this.prepOverlay.setDownloadHandler(() => void this.downloadCurrentSong());

    this.pauseController = new GamePauseController({
      scene: this,
      beatSystem: this.beatSystem,
      audioManager: this.audioManager,
      onLeave: () => this.leaveMatch(),
      onCountdownStart: () => this.startRoundMusic(this.runId),
      onInitialRhythmSync: () => {
        alignRhythmAfterInitialCountdown(this, this.beatSystem, this.audioManager);
      },
      onGameplayResume: () => {
        this.roundFrozen = false;
        this.resetPlayers(this.localSpawn, this.remoteSpawn);
        this.player.setCombatInputEnabled(true);
        this.crosshair.setCombatActive(true);
        this.broadcastLocalState(true);
        this.pvp.signalRoundReady();
      },
      onPauseMenuOpen: () => this.crosshair.setCombatActive(false),
      setGameplayHudVisible: (visible) => this.setHudVisible(visible),
      canPause: () => false,
      getPlayer: () => this.player,
    });

    this.unbindPauseKey = bindPauseKey(this, () => {
      if (this.matchEnded || this.leaving) this.leaveMatch();
    });

    this.unbindPvp = this.pvp.onMessage((msg) => this.handlePvpMessage(msg));

    this.player.setCombatInputEnabled(false);
    this.crosshair.setCombatActive(false);
    this.pvp.signalDuelSceneReady();
  }

  private buildHud(localName: string, opponentName: string): void {
    const { width, height } = this.scale;
    const m = this.hudMargin;

    this.scoreText = this.add
      .text(GAME_WIDTH / 2, 28, '', {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#ffffff',
      })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(300);

    this.roundBanner = this.add
      .text(GAME_WIDTH / 2, 52, `${localName}  vs  ${opponentName}`, {
        fontFamily: FONT,
        fontSize: '10px',
        color: '#888899',
      })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(300);

    this.grenadeHud = this.add.text(width - m, height - 56, 'FRAG: —', {
      fontFamily: FONT,
      fontSize: '11px',
      color: '#88ff44',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(300);

    this.dashHud = this.add.text(width - m, height - 72, 'DASH: —', {
      fontFamily: FONT,
      fontSize: '11px',
      color: '#00f5d4',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(300);

    registerHudInsetTarget(this, {
      applyLayout: (layout) => this.applyHudLayout(layout),
    });

    this.syncScoreHud();
  }

  private applyHudLayout(layout: GameplayHudLayout): void {
    const { width, height } = this.scale;
    const m = this.hudMargin;
    const { padSide, padBottom } = layout;

    this.grenadeHud?.setPosition(
      hudRight(width - m, padSide, this),
      hudBottom(height - 56, padBottom, this),
    );
    this.dashHud?.setPosition(
      hudRight(width - m, padSide, this),
      hudBottom(height - 72, padBottom, this),
    );

    for (const obj of [this.scoreText, this.roundBanner, this.grenadeHud, this.dashHud]) {
      if (obj) applyHudScale(obj, layout);
    }
  }

  private setHudVisible(visible: boolean): void {
    this.scoreText?.setVisible(visible);
    this.roundBanner?.setVisible(visible);
    this.grenadeHud?.setVisible(visible);
    this.dashHud?.setVisible(visible);
    this.rhythmGate.setHudVisible(visible);
  }

  private updateAbilityHud(): void {
    if (!this.player?.active) return;
    updateAbilityCooldownHud(this.player, {
      grenade: this.grenadeHud,
      dash: this.dashHud,
    }, this.time.now);
  }

  private syncScoreHud(): void {
    const match = this.pvp.match;
    if (!match || !this.scoreText) return;
    const local = this.scores[this.localScoreIndex];
    const remote = this.scores[1 - this.localScoreIndex];
    this.scoreText.setText(
      `DUEL — First to 3  ·  ${match.localName} ${local}  —  ${remote} ${match.opponentName}`,
    );
  }

  private setupPhysics(): void {
    const bulletCollision = {
      scene: this,
      enemyBullets: this.physics.add.group(),
      walls: this.walls,
      glass: this.glass,
      effects: this.effects,
    };

    setupBulletWorldCollisions({ ...bulletCollision, bullets: this.localBullets });
    setupBulletWorldCollisions({ ...bulletCollision, bullets: this.remoteBullets });

    setupGrenadeWorldCollisions({
      scene: this,
      grenades: this.grenades,
      walls: this.walls,
      glass: this.glass,
      effects: this.effects,
    });

    this.physics.add.collider(this.player, this.walls);

    this.physics.add.overlap(
      this.localBullets,
      this.opponentGroup,
      (obj1) => this.handleBulletHitOpponent(obj1 as Bullet),
      () => this.canBulletHitOpponent(),
      this,
    );

    this.physics.add.overlap(
      this.player,
      this.remoteBullets,
      (_obj1, obj2) => this.handleBulletHitLocal(obj2 as Bullet),
      () => this.canBulletHitPlayer(),
      this,
    );
  }

  private canBulletHitOpponent(): boolean {
    return !this.roundFrozen && this.isCombatActive() && this.opponent.active;
  }

  private canBulletHitPlayer(): boolean {
    return !this.roundFrozen && this.isCombatActive() && this.player.active;
  }

  private getOpponentHitPoint(): { x: number; y: number } {
    const pose = this.getOpponentDisplayPose();
    return { x: pose.x, y: pose.y };
  }

  private resetOpponentNet(player: Player): void {
    const pose = player.getDuelNetworkState();
    this.opponentNet = { ...pose, receivedAt: this.time.now };
  }

  private ingestOpponentState(msg: PvpOpponentState): void {
    this.opponentNet = {
      x: msg.x,
      y: msg.y,
      vx: msg.vx,
      vy: msg.vy,
      angle: msg.angle,
      receivedAt: this.time.now,
    };
  }

  private getOpponentDisplayPose(): { x: number; y: number; angle: number } {
    if (!this.opponentNet) {
      return { x: this.opponent.x, y: this.opponent.y, angle: this.opponent.rotation };
    }

    return {
      x: this.opponentNet.x,
      y: this.opponentNet.y,
      angle: this.opponentNet.angle,
    };
  }

  private syncOpponentVisual(): void {
    const pose = this.getOpponentDisplayPose();
    this.opponent.applyDuelNetworkState(pose.x, pose.y, pose.angle);
  }

  private scheduleStateBroadcast(): void {
    if (this.stateBroadcastQueued) return;
    this.stateBroadcastQueued = true;
    this.time.delayedCall(0, () => {
      this.stateBroadcastQueued = false;
      this.broadcastLocalState();
    });
  }

  private broadcastLocalState(force = false): void {
    if (this.leaving || !this.player?.active) return;
    if (!force && !this.isCombatActive()) return;
    const state = this.player.getDuelNetworkState();
    const payload = `${state.x}|${state.y}|${state.vx}|${state.vy}|${state.angle}`;
    if (!force && payload === this.lastSentState) return;
    this.lastSentState = payload;
    this.pvp.sendState(state);
  }

  private checkBulletHits(): void {
    if (!this.isCombatActive()) return;

    const { x: ox, y: oy } = this.getOpponentHitPoint();
    for (const child of this.localBullets.getChildren()) {
      const bullet = child as Bullet;
      if (!bullet.active || !this.opponent.active) continue;
      if (Phaser.Math.Distance.Between(bullet.x, bullet.y, ox, oy) <= PLAYER_HIT_RADIUS) {
        this.handleBulletHitOpponent(bullet);
        return;
      }
    }

    for (const child of this.remoteBullets.getChildren()) {
      const bullet = child as Bullet;
      if (!bullet.active || !this.player.active) continue;
      if (Phaser.Math.Distance.Between(bullet.x, bullet.y, this.player.x, this.player.y) <= PLAYER_HIT_RADIUS) {
        this.handleBulletHitLocal(bullet);
        return;
      }
    }
  }

  private applyDuelKill(victim: Player, attackerId: string): void {
    if (this.roundFrozen) return;
    this.roundFrozen = true;
    this.clearBullets();
    this.freezeLocalCombatant();
    this.despawnDuelVictim(victim);
    this.pvp.reportHit(attackerId);
  }

  private freezeLocalCombatant(): void {
    this.player.setCombatInputEnabled(false);
    this.crosshair.setCombatActive(false);
    this.player.haltMovement();
  }

  private despawnDuelVictim(victim: Player): void {
    if (!victim.active) return;
    victim.health = 0;
    const { x, y } = victim;
    victim.playHurtFeedback(true);
    this.effects.enemyKill(x, y);
    this.effects.hitStop();
    victim.die();
  }

  private ensureLoserDespawned(winnerId: string): void {
    const localId = this.pvp.getClientId();
    if (!localId) return;
    const victim = winnerId === localId ? this.opponent : this.player;
    this.despawnDuelVictim(victim);
  }

  private handleGrenadeExplosion(x: number, y: number, radius: number): void {
    if (this.roundFrozen || this.isBlocked() || !this.opponent.active) return;

    this.sfx.playExplosion();
    this.effects.explosion(x, y, radius);

    const { x: ox, y: oy } = this.getOpponentHitPoint();
    const dist = Phaser.Math.Distance.Between(x, y, ox, oy);
    if (dist > radius + 12) return;

    const ownerId = this.pvp.getClientId();
    if (!ownerId) return;
    this.applyDuelKill(this.opponent, ownerId);
  }

  private handleBulletHitOpponent(bullet: Bullet): void {
    if (this.roundFrozen) return;
    const ownerId = this.pvp.getClientId();
    if (!ownerId) return;
    bullet.deactivate();
    this.applyDuelKill(this.opponent, ownerId);
  }

  private handleBulletHitLocal(bullet: Bullet): void {
    if (this.roundFrozen) return;
    const opponentId = this.pvp.match?.opponentId;
    if (!opponentId) return;
    bullet.deactivate();
    this.applyDuelKill(this.player, opponentId);
  }

  private handleMeleeSwing(swing: MeleeSwingEvent): void {
    if (this.roundFrozen || !this.opponent.active) return;
    const { x: ox, y: oy } = this.getOpponentHitPoint();
    const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, ox, oy);
    if (dist > swing.range + 12) return;
    const toEnemy = Phaser.Math.Angle.Between(this.player.x, this.player.y, ox, oy);
    const diff = Phaser.Math.Angle.Wrap(toEnemy - swing.angle);
    if (Math.abs(diff) > MELEE_ARC * 0.5) return;

    const ownerId = this.pvp.getClientId();
    if (!ownerId) return;
    this.applyDuelKill(this.opponent, ownerId);
  }

  private handlePvpMessage(msg: PvpServerMessage): void {
    if (msg.type === 'round_prepare') {
      void this.beginRoundPrep(msg);
    } else if (msg.type === 'round_start') {
      this.scheduleRound(msg);
    } else if (msg.type === 'opponent_song_status') {
      if (msg.songId !== this.currentSongId) return;
      this.opponentSongReady = msg.ready;
      this.opponentDownloading = Boolean(msg.downloading && !msg.ready);
      this.updatePrepStatus();
    } else if (msg.type === 'round_end') {
      this.onRoundEnd(msg.winnerId, msg.scores);
    } else if (msg.type === 'match_end') {
      this.onMatchEnd(msg.winnerId, msg.scores);
    } else if (msg.type === 'opponent_state') {
      if (this.roundFrozen) return;
      this.ingestOpponentState(msg);
      this.syncOpponentVisual();
    } else if (msg.type === 'opponent_shoot') {
      this.spawnOpponentBullet(msg);
    } else if (msg.type === 'opponent_disconnect') {
      this.showBanner('OPPONENT DISCONNECTED');
      this.time.delayedCall(2200, () => this.leaveMatch());
    }
  }

  private async beginRoundPrep(prep: PvpRoundPrepare): Promise<void> {
    this.countdownStarted = false;
    this.songLoadToken++;
    const token = this.songLoadToken;
    this.localSongReady = false;
    this.opponentSongReady = false;
    this.opponentDownloading = false;
    this.currentSongId = prep.songId;
    this.scores = prep.scores;
    this.syncScoreHud();
    this.roundFrozen = true;
    this.audioManager.stop();
    this.beatSystem.stop();
    this.clearBullets();
    this.resetPlayers(this.localSpawn, this.remoteSpawn);

    this.prepOverlay?.show(prep.songId, prep.round);

    if (isDuelSongCached(this, prep.songId)) {
      await this.markLocalSongReady(token);
      return;
    }

    this.prepOverlay?.setStatus('Downloading track for this duel…');
    this.pvp.signalSongDownloading();
    try {
      await ensureDuelSongLoaded(this, prep.songId, (fraction) => {
        if (token !== this.songLoadToken) return;
        this.prepOverlay?.setProgress(fraction);
      });
      await this.markLocalSongReady(token);
    } catch {
      if (token !== this.songLoadToken) return;
      this.prepOverlay?.setStatus('Download failed — click the button below to retry.');
      this.prepOverlay?.setDownloadVisible(true);
    }
  }

  private async downloadCurrentSong(): Promise<void> {
    const token = this.songLoadToken;
    const songId = this.currentSongId;
    this.prepOverlay?.setDownloadVisible(false);
    this.prepOverlay?.setStatus('Downloading track…');
    this.pvp.signalSongDownloading();

    try {
      await ensureDuelSongLoaded(this, songId, (fraction) => {
        if (token !== this.songLoadToken) return;
        this.prepOverlay?.setProgress(fraction);
      });
      await this.markLocalSongReady(token);
    } catch {
      if (token !== this.songLoadToken) return;
      this.prepOverlay?.setStatus('Download failed — click the button below to retry.');
      this.prepOverlay?.setDownloadVisible(true);
    }
  }

  private async markLocalSongReady(token: number): Promise<void> {
    if (token !== this.songLoadToken) return;
    this.localSongReady = true;
    this.prepOverlay?.setProgress(1);
    this.updatePrepStatus();
    this.pvp.signalSongReady();
  }

  private updatePrepStatus(): void {
    if (!this.localSongReady) return;

    const opponent = this.pvp.match?.opponentName ?? 'Opponent';

    if (this.opponentSongReady) {
      this.prepOverlay?.setStatus('Both ready — starting countdown…');
      return;
    }

    if (this.opponentDownloading) {
      this.prepOverlay?.setStatus(`Ready — ${opponent} is downloading the track…`);
      return;
    }

    this.prepOverlay?.setStatus(`Ready — waiting for ${opponent}…`);
  }

  private scheduleRound(round: PvpRoundStart): void {
    this.scores = round.scores;
    this.syncScoreHud();
    this.roundTimer?.remove(false);
    this.beginRound(round);
  }

  private beginRound(round: PvpRoundStart): void {
    if (this.countdownStarted && this.currentSongId === round.songId) return;
    this.countdownStarted = true;
    this.prepOverlay?.hide();
    this.roundFrozen = true;
    this.clearBullets();

    this.currentSongId = round.songId;
    const song = SongRegistry.get(round.songId);
    const rhythmSong = applyMaterialDelay(song, getSettings().materialDelayMs);
    this.beatSystem.applySong(rhythmSong);
    this.rhythmGate.configure(song.bpm, song.beatWindowMs);
    this.syncRhythmSettings();

    this.resetPlayers(this.localSpawn, this.remoteSpawn);
    this.showBanner(`ROUND ${round.round}`);
    this.player.setCombatInputEnabled(false);
    this.crosshair.setCombatActive(false);

    void unlockAudioGesture(this);
    const now = this.time.now;
    this.beatSystem.start(now, now);
    this.pauseController.beginInitialCountdown();
  }

  private startRoundMusic(runId: number): void {
    const song = SongRegistry.get(this.currentSongId);
    void this.audioManager.playSong(song, { loop: true }).then((result) => {
      if (runId !== this.runId) return;
      this.beatSystem.start(result.startMs, this.time.now);
      this.syncRhythmSettings(true);
    }).catch(() => {
      if (runId !== this.runId) return;
      this.beatSystem.start(this.time.now, this.time.now);
    });
  }

  private syncRhythmSettings(resyncPlayback = false): void {
    const song = SongRegistry.get(this.currentSongId);
    applyRhythmDifficulty(
      this.beatSystem,
      this.rhythmGate,
      song.beatWindowMs,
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

  private resetPlayers(
    localSpawn: { x: number; y: number },
    remoteSpawn: { x: number; y: number },
  ): void {
    this.player.setPosition(localSpawn.x, localSpawn.y);
    this.player.setVelocity(0, 0);
    this.player.health = 1;
    this.player.setActive(true);
    this.player.setVisible(true);
    this.player.setAlpha(1);
    this.player.setTint(COLORS.player);

    this.opponent.setPosition(remoteSpawn.x, remoteSpawn.y);
    this.opponent.setVelocity(0, 0);
    this.opponent.health = 1;
    this.opponent.setActive(true);
    this.opponent.setVisible(true);
    this.opponent.setAlpha(1);
    this.opponent.setTint(COLORS.neonCyan);
    this.lastSentState = '';
    this.resetOpponentNet(this.opponent);
    this.syncOpponentVisual();
  }

  private clearGrenades(): void {
    this.grenades.getChildren().forEach((child) => {
      (child as Grenade).deactivate();
    });
  }

  private clearBulletGroup(group: Phaser.Physics.Arcade.Group): void {
    group.getChildren().forEach((child) => {
      (child as Bullet).deactivate();
    });
  }

  private clearBullets(): void {
    this.clearGrenades();
    this.clearBulletGroup(this.localBullets);
    this.clearBulletGroup(this.remoteBullets);
  }

  private spawnOpponentBullet(msg: {
    x: number;
    y: number;
    angle: number;
    onBeat: boolean;
    vx: number;
    vy: number;
  }): void {
    if (this.roundFrozen || this.isBlocked()) return;
    const bullet = this.remoteBullets.get(msg.x, msg.y, bulletTextureKey(this)) as Bullet | null;
    if (!bullet) return;
    const speed = BULLET_SPEED;
    bullet.fire(msg.angle, speed, msg.onBeat, {
      blendPlayerVelocity: { x: msg.vx, y: msg.vy },
      duelOwner: 'remote',
    });
  }

  private onRoundEnd(winnerId: string, scores: [number, number]): void {
    this.countdownStarted = false;
    this.roundFrozen = true;
    this.clearBullets();
    this.ensureLoserDespawned(winnerId);
    this.freezeLocalCombatant();
    this.scores = scores;
    this.syncScoreHud();
    this.audioManager.stop();
    this.beatSystem.stop();

    const won = winnerId === this.pvp.getClientId();
    this.showBanner(won ? 'ROUND WON' : 'ROUND LOST');
  }

  private onMatchEnd(winnerId: string, scores: [number, number]): void {
    this.matchEnded = true;
    this.roundFrozen = true;
    this.clearBullets();
    this.ensureLoserDespawned(winnerId);
    this.freezeLocalCombatant();
    this.scores = scores;
    this.syncScoreHud();
    this.audioManager.stop();
    this.beatSystem.stop();

    const won = winnerId === this.pvp.getClientId();
    const local = scores[this.localScoreIndex];
    const remote = scores[1 - this.localScoreIndex];
    this.showBanner(
      `${won ? 'VICTORY' : 'DEFEAT'}\nBEST OF — YOU ${local} · THEM ${remote}\nESC — MENU`,
      18,
    );
    this.time.delayedCall(4200, () => this.leaveMatch());
  }

  private showBanner(text: string, size = 18): void {
    this.matchBanner?.destroy();
    this.matchBanner = this.add
      .text(GAME_WIDTH / 2, 280, text, {
        fontFamily: FONT,
        fontSize: `${size}px`,
        color: '#ffffff',
        stroke: '#000000',
        strokeThickness: 4,
        align: 'center',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(400)
      .setAlpha(0);

    this.tweens.add({
      targets: this.matchBanner,
      alpha: 1,
      duration: 200,
      yoyo: true,
      hold: 2200,
      onComplete: () => {
        this.matchBanner?.destroy();
        this.matchBanner = undefined;
      },
    });
  }

  private isBlocked(): boolean {
    return (
      this.matchEnded
      || this.leaving
      || this.pauseController?.isCountdownActive()
    );
  }

  private isCombatActive(): boolean {
    return !this.isBlocked() && !this.roundFrozen;
  }

  private leaveMatch(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.stateBroadcastQueued = false;
    this.time.removeAllEvents();
    this.unbindPvp?.();
    this.unbindPvp = undefined;
    this.unbindPauseKey?.();
    this.unbindPauseKey = undefined;
    PvpService.reset();
    goToScene(this, 'MenuScene');
  }

  update(time: number, delta: number): void {
    if (this.matchEnded && this.leaving) return;

    this.beatSystem.update(time);

    const elapsed = this.beatSystem.getElapsedMs(time);
    const phase = this.beatSystem.getBeatPhase(elapsed);
    const msToNext = this.beatSystem.getMsToNextBeat(elapsed);
    this.rhythmGate.updateBeatBar(phase, msToNext);
    this.tranceFx.update(phase, delta, this.player.getPerfectStreak(), this.player.x, this.player.y);
    this.beatEnvironment.update(phase, delta);
    this.flatFloor.updateBreath(phase, this.player.x, this.player.y);
    tickGameplayHudLayout(this);
    this.flatFloor.updateAround(this.player.x, this.player.y);

    if (this.isCombatActive()) {
      this.player.update();
      this.syncOpponentVisual();
      this.checkBulletHits();
      this.crosshair.update(
        time,
        this.player.getAutoAimCrosshairPoint(),
        this.player.getRhythmPulseSubdivisions(),
        this.player.isReloadRequired,
      );
      this.updateAbilityHud();
      this.scheduleStateBroadcast();
    } else if (this.opponentNet && !this.roundFrozen) {
      this.syncOpponentVisual();
    }
  }

  private onShutdown(): void {
    this.runId++;
    this.leaving = true;
    this.roundTimer?.remove(false);
    this.stateBroadcastQueued = false;
    this.time.removeAllEvents();
    this.unbindPvp?.();
    this.unbindPvp = undefined;
    this.unbindPauseKey?.();
    this.unbindPauseKey = undefined;
    this.pauseController?.destroy();
    this.crosshair?.destroy();
    this.flatFloor?.destroy();
    this.tranceFx?.destroy();
    this.prepOverlay?.destroy();
    this.prepOverlay = undefined;
    this.audioManager?.stop();
    this.beatSystem?.stop();
  }
}
