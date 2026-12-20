import type { EnemyType, LevelEnemySpawn } from '../types';
import { findOpenTiles } from '../utils/MapGenerator';

const SPAWN_TYPES: EnemyType[] = ['guard', 'chase', 'runner', 'shooter', 'tank', 'patrol'];
const MIN_SPAWN_DIST = 180;
const MAX_ALIVE = 35;

export class EndlessSpawner {
  private openTiles: { col: number; row: number }[];
  private tileSize: number;
  private getPlayerPos: () => { x: number; y: number };
  private onSpawn: (spawn: LevelEnemySpawn & { x: number; y: number }) => void;
  private getAliveCount: () => number;
  private getProgress: () => number;
  private beatsSinceSpawn = 0;
  private spawnEveryNBeats = 2;
  active = true;

  constructor(
    _scene: Phaser.Scene,
    map: number[][],
    tileSize: number,
    getPlayerPos: () => { x: number; y: number },
    getAliveCount: () => number,
    getProgress: () => number,
    onSpawn: (spawn: LevelEnemySpawn & { x: number; y: number }) => void,
  ) {
    this.openTiles = findOpenTiles(map);
    this.tileSize = tileSize;
    this.getPlayerPos = getPlayerPos;
    this.getAliveCount = getAliveCount;
    this.getProgress = getProgress;
    this.onSpawn = onSpawn;
  }

  onBeat(isDownbeat: boolean): void {
    if (!this.active) return;

    const progress = this.getProgress();
    this.spawnEveryNBeats = progress > 0.5 ? 1 : progress > 0.25 ? 2 : 3;

    if (!isDownbeat && this.spawnEveryNBeats > 1) {
      this.beatsSinceSpawn++;
      if (this.beatsSinceSpawn < this.spawnEveryNBeats) return;
    }

    this.beatsSinceSpawn = 0;

    if (this.getAliveCount() >= MAX_ALIVE) return;

    const pos = this.pickSpawnPoint();
    if (!pos) return;

    const type = this.pickEnemyType(progress);
    this.onSpawn({ x: pos.x, y: pos.y, type });
  }

  private pickSpawnPoint(): { x: number; y: number } | null {
    const player = this.getPlayerPos();
    const candidates = this.openTiles.filter((tile) => {
      const x = tile.col * this.tileSize + this.tileSize / 2;
      const y = tile.row * this.tileSize + this.tileSize / 2;
      return Phaser.Math.Distance.Between(x, y, player.x, player.y) >= MIN_SPAWN_DIST;
    });

    if (candidates.length === 0) return null;

    for (let attempt = 0; attempt < 12; attempt++) {
      const tile = Phaser.Utils.Array.GetRandom(candidates);
      const x = tile.col * this.tileSize + this.tileSize / 2;
      const y = tile.row * this.tileSize + this.tileSize / 2;
      if (Phaser.Math.Distance.Between(x, y, player.x, player.y) >= MIN_SPAWN_DIST) {
        return { x, y };
      }
    }

    const tile = Phaser.Utils.Array.GetRandom(candidates);
    return {
      x: tile.col * this.tileSize + this.tileSize / 2,
      y: tile.row * this.tileSize + this.tileSize / 2,
    };
  }

  private pickEnemyType(progress: number): EnemyType {
    const roll = Math.random();
    if (progress < 0.2) {
      return roll < 0.7 ? 'guard' : 'chase';
    }
    if (progress < 0.5) {
      if (roll < 0.35) return 'runner';
      if (roll < 0.6) return 'chase';
      if (roll < 0.8) return 'shooter';
      return 'guard';
    }
    if (roll < 0.25) return 'shooter';
    if (roll < 0.45) return 'runner';
    if (roll < 0.6) return 'tank';
    if (progress >= 0.65 && roll < 0.608) return 'vehicle';
    if (roll < 0.8) return 'chase';
    return Phaser.Utils.Array.GetRandom(SPAWN_TYPES);
  }

  stop(): void {
    this.active = false;
  }
}
