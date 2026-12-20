import {
  SURVIVOR_PICKUP_LIFETIME_MS,
  SURVIVOR_PICKUP_MAX_ACTIVE,
  SURVIVOR_PICKUP_MAX_DIST,
  SURVIVOR_PICKUP_MIN_DIST,
  SURVIVOR_PICKUP_OFFSCREEN_MARGIN,
  SURVIVOR_PICKUP_SPAWN_MAX_MS,
  SURVIVOR_PICKUP_SPAWN_MIN_MS,
  SURVIVOR_PICKUP_XP_BASE,
} from '../config/GameConfig';
import { SurvivorPickup, type SurvivorPickupKind } from '../entities/SurvivorPickup';
import type { UpgradeId } from './UpgradeRegistry';
import { pickSurvivorFieldUpgrade } from './UpgradeRegistry';

export class SurvivorPickupSpawner {
  private scene: Phaser.Scene;
  private getPlayerPos: () => { x: number; y: number };
  private getPlayerHealthRatio: () => number;
  private getDifficulty: () => number;
  private getPlayerLevel: () => number;
  private isUpgradeMaxed: (id: UpgradeId) => boolean;
  private getUpgradeLevel: (id: UpgradeId) => number;
  private getPickupSpawnIntervalMult: () => number;
  private getPickupKindBonus: () => number;
  private getActiveCount: () => number;
  private onSpawn: (pickup: SurvivorPickup) => void;
  private spawnTimer = 28000;
  active = true;

  constructor(
    scene: Phaser.Scene,
    getPlayerPos: () => { x: number; y: number },
    getPlayerHealthRatio: () => number,
    getDifficulty: () => number,
    getPlayerLevel: () => number,
    isUpgradeMaxed: (id: UpgradeId) => boolean,
    getUpgradeLevel: (id: UpgradeId) => number,
    getPickupSpawnIntervalMult: () => number,
    getPickupKindBonus: () => number,
    getActiveCount: () => number,
    onSpawn: (pickup: SurvivorPickup) => void,
  ) {
    this.scene = scene;
    this.getPlayerPos = getPlayerPos;
    this.getPlayerHealthRatio = getPlayerHealthRatio;
    this.getDifficulty = getDifficulty;
    this.getPlayerLevel = getPlayerLevel;
    this.isUpgradeMaxed = isUpgradeMaxed;
    this.getUpgradeLevel = getUpgradeLevel;
    this.getPickupSpawnIntervalMult = getPickupSpawnIntervalMult;
    this.getPickupKindBonus = getPickupKindBonus;
    this.getActiveCount = getActiveCount;
    this.onSpawn = onSpawn;
  }

  reset(): void {
    this.spawnTimer = Phaser.Math.Between(SURVIVOR_PICKUP_SPAWN_MIN_MS, SURVIVOR_PICKUP_SPAWN_MAX_MS);
    this.active = true;
  }

  stop(): void {
    this.active = false;
  }

  update(deltaMs: number): void {
    if (!this.active) return;

    this.spawnTimer -= deltaMs;
    if (this.spawnTimer > 0) return;
    if (this.getActiveCount() >= SURVIVOR_PICKUP_MAX_ACTIVE) {
      this.spawnTimer = 6000;
      return;
    }

    this.trySpawn();
    this.scheduleNextSpawn();
  }

  private trySpawn(): void {
    const pos = this.pickSpawnPoint();
    if (!pos) return;

    const kind = this.pickKind();
    if (kind === 'upgrade') {
      const def = pickSurvivorFieldUpgrade(
        (id) => this.isUpgradeMaxed(id),
        (id) => this.getUpgradeLevel(id),
      );
      if (def) {
        this.onSpawn(new SurvivorPickup(this.scene, pos.x, pos.y, 'upgrade', {
          upgradeDef: def,
          lifetimeMs: SURVIVOR_PICKUP_LIFETIME_MS,
        }));
        return;
      }
    }

    if (kind === 'heal') {
      this.onSpawn(new SurvivorPickup(this.scene, pos.x, pos.y, 'heal', {
        lifetimeMs: SURVIVOR_PICKUP_LIFETIME_MS,
      }));
      return;
    }

    if (kind === 'magnet') {
      this.onSpawn(new SurvivorPickup(this.scene, pos.x, pos.y, 'magnet', {
        lifetimeMs: SURVIVOR_PICKUP_LIFETIME_MS,
      }));
      return;
    }

    if (kind === 'shield') {
      this.onSpawn(new SurvivorPickup(this.scene, pos.x, pos.y, 'shield', {
        lifetimeMs: SURVIVOR_PICKUP_LIFETIME_MS,
      }));
      return;
    }

    const level = this.getPlayerLevel();
    const xpValue = SURVIVOR_PICKUP_XP_BASE + level * 4 + Math.floor(this.getDifficulty());
    this.onSpawn(new SurvivorPickup(this.scene, pos.x, pos.y, 'xp', {
      xpValue,
      lifetimeMs: SURVIVOR_PICKUP_LIFETIME_MS,
    }));
  }

  private pickKind(): SurvivorPickupKind {
    const roll = Math.random();
    const hurt = this.getPlayerHealthRatio() < 0.65;
    const bonus = this.getPickupKindBonus();

    if (roll < 0.12 + bonus) return 'upgrade';
    if (roll < 0.22 + bonus) return 'shield';
    if (roll < 0.34 + bonus) return 'magnet';
    if (roll < 0.34 + bonus + (hurt ? 0.3 : 0.24)) return 'heal';
    return 'xp';
  }

  private pickSpawnPoint(): { x: number; y: number } | null {
    const player = this.getPlayerPos();
    const view = this.scene.cameras.main.worldView;
    const margin = SURVIVOR_PICKUP_OFFSCREEN_MARGIN;
    const halfW = view.width * 0.5;
    const halfH = view.height * 0.5;
    const minOffScreen = Math.hypot(halfW, halfH) + margin;
    const minDist = Math.max(SURVIVOR_PICKUP_MIN_DIST, minOffScreen);
    const maxDist = Math.max(minDist + 120, SURVIVOR_PICKUP_MAX_DIST);

    for (let attempt = 0; attempt < 24; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Phaser.Math.FloatBetween(minDist, maxDist);
      const x = player.x + Math.cos(angle) * dist;
      const y = player.y + Math.sin(angle) * dist;
      if (this.isOffScreen(x, y, margin)) {
        return { x, y };
      }
    }
    return null;
  }

  private isOffScreen(x: number, y: number, margin: number): boolean {
    const view = this.scene.cameras.main.worldView;
    return (
      x < view.x - margin
      || x > view.right + margin
      || y < view.y - margin
      || y > view.bottom + margin
    );
  }

  private scheduleNextSpawn(): void {
    const difficulty = this.getDifficulty();
    const intervalMult = this.getPickupSpawnIntervalMult();
    const min = Math.max(
      20000,
      (SURVIVOR_PICKUP_SPAWN_MIN_MS - difficulty * 350) * intervalMult,
    );
    const max = Math.max(
      min + 10000,
      (SURVIVOR_PICKUP_SPAWN_MAX_MS - difficulty * 500) * intervalMult,
    );
    this.spawnTimer = Phaser.Math.Between(min, max);
  }
}
