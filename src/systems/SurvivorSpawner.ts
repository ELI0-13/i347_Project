import type { EnemyType } from '../types';
import { scaleSurvivorDifficulty, getDifficultyModifiers } from '../core/DifficultyConfig';
import { getSettings } from '../core/GameSettings';

const MIN_SPAWN_DIST = 280;
const MAX_SPAWN_DIST = 520;

export class SurvivorSpawner {
  private elapsedMs = 0;
  private spawnTimer = 0;
  private getPlayerPos: () => { x: number; y: number };
  private getAliveCount: () => number;
  private onSpawn: (spawn: { x: number; y: number; type: EnemyType }) => void;
  private getHeatSpawnMult: () => number;
  active = true;

  constructor(
    getPlayerPos: () => { x: number; y: number },
    getAliveCount: () => number,
    onSpawn: (spawn: { x: number; y: number; type: EnemyType }) => void,
    getHeatSpawnMult: () => number = () => 1,
  ) {
    this.getPlayerPos = getPlayerPos;
    this.getAliveCount = getAliveCount;
    this.onSpawn = onSpawn;
    this.getHeatSpawnMult = getHeatSpawnMult;
    this.spawnTimer = 800;
  }

  reset(): void {
    this.elapsedMs = 0;
    this.spawnTimer = 800;
    this.active = true;
  }

  stop(): void {
    this.active = false;
  }

  getDifficulty(): number {
    const raw = 1 + this.elapsedMs / 45000;
    return scaleSurvivorDifficulty(raw, getSettings());
  }

  getElapsedMs(): number {
    return this.elapsedMs;
  }

  getMaxAlive(): number {
    return Math.min(90, 10 + Math.floor(this.elapsedMs / 4000));
  }

  update(deltaMs: number): void {
    if (!this.active) return;

    this.elapsedMs += deltaMs;
    const difficulty = this.getDifficulty();
    const maxAlive = this.getMaxAlive();
    const interval = Math.max(350, 2400 - this.elapsedMs * 0.65)
      * getDifficultyModifiers(getSettings()).spawnIntervalMult
      * this.getHeatSpawnMult();

    this.spawnTimer -= deltaMs;
    if (this.spawnTimer > 0 || this.getAliveCount() >= maxAlive) return;

    const batch = Math.min(3, 1 + Math.floor(difficulty * 0.35));
    for (let i = 0; i < batch; i++) {
      if (this.getAliveCount() >= maxAlive) break;
      const pos = this.pickSpawnPoint();
      if (!pos) break;
      this.onSpawn({ x: pos.x, y: pos.y, type: this.pickEnemyType(difficulty) });
    }

    this.spawnTimer = interval;
  }

  private pickSpawnPoint(): { x: number; y: number } | null {
    const player = this.getPlayerPos();
    for (let attempt = 0; attempt < 16; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Phaser.Math.FloatBetween(MIN_SPAWN_DIST, MAX_SPAWN_DIST);
      const x = player.x + Math.cos(angle) * dist;
      const y = player.y + Math.sin(angle) * dist;
      if (Phaser.Math.Distance.Between(x, y, player.x, player.y) >= MIN_SPAWN_DIST) {
        return { x, y };
      }
    }
    return null;
  }

  private pickEnemyType(difficulty: number): EnemyType {
    const roll = Math.random();
    if (difficulty < 1.4) return roll < 0.65 ? 'chase' : 'runner';
    if (difficulty < 2.2) {
      if (roll < 0.35) return 'runner';
      if (roll < 0.65) return 'chase';
      return roll < 0.85 ? 'shooter' : 'runner';
    }
    if (roll < 0.22) return 'tank';
    if (roll < 0.42) return 'shooter';
    if (roll < 0.62) return 'runner';
    if (difficulty >= 2.8 && roll < 0.628) return 'vehicle';
    return 'chase';
  }
}
