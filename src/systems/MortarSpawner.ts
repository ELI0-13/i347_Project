import {
  MORTAR_BLAST_RADIUS,
  MORTAR_MAX_ACTIVE,
  MORTAR_MIN_DIFFICULTY,
} from '../config/GameConfig';
import { MortarStrike } from '../entities/MortarStrike';
import type { BeatEvent } from '../types';
import { fuseBeatsForDifficulty, pickMortarPattern } from './MortarPatternRegistry';

interface PendingMortarStrike {
  x: number;
  y: number;
  radius: number;
  fuseBeats: number;
  beatsLeft: number;
}

export class MortarSpawner {
  private scene: Phaser.Scene;
  private getPlayerPos: () => { x: number; y: number };
  private getDifficulty: () => number;
  private getActiveCount: () => number;
  private onSpawn: (strike: MortarStrike) => void;
  private beatsSinceSpawn = 0;
  private armed = false;
  private lastPatternId = '';
  private pending: PendingMortarStrike[] = [];
  active = true;

  constructor(
    scene: Phaser.Scene,
    getPlayerPos: () => { x: number; y: number },
    getDifficulty: () => number,
    getActiveCount: () => number,
    onSpawn: (strike: MortarStrike) => void,
  ) {
    this.scene = scene;
    this.getPlayerPos = getPlayerPos;
    this.getDifficulty = getDifficulty;
    this.getActiveCount = getActiveCount;
    this.onSpawn = onSpawn;
  }

  reset(): void {
    this.beatsSinceSpawn = 0;
    this.lastPatternId = '';
    this.pending = [];
    this.active = true;
  }

  stop(): void {
    this.active = false;
    this.armed = false;
    this.pending = [];
  }

  setArmed(value: boolean): void {
    this.armed = value;
    if (!value) {
      this.beatsSinceSpawn = 0;
      this.pending = [];
    }
  }

  isArmed(): boolean {
    return this.armed;
  }

  onBeat(_event: BeatEvent): void {
    if (!this.active || !this.armed) return;

    this.tickPending();

    const difficulty = this.getDifficulty();
    if (difficulty < MORTAR_MIN_DIFFICULTY) return;
    if (this.getActiveCount() >= MORTAR_MAX_ACTIVE && this.pending.length === 0) return;

    this.beatsSinceSpawn++;
    const spawnEvery = Math.max(3, Math.floor(14 - difficulty * 2.5));
    if (this.beatsSinceSpawn < spawnEvery) return;

    const chance = Phaser.Math.Clamp(0.35 + (difficulty - MORTAR_MIN_DIFFICULTY) * 0.22, 0.35, 0.82);
    if (Math.random() > chance) return;

    this.beatsSinceSpawn = 0;
    this.queuePattern(difficulty);
  }

  private tickPending(): void {
    if (this.pending.length === 0) return;

    for (const item of this.pending) {
      if (item.beatsLeft > 0) item.beatsLeft--;
    }

    const stillWaiting: PendingMortarStrike[] = [];
    for (const item of this.pending) {
      if (item.beatsLeft > 0) {
        stillWaiting.push(item);
        continue;
      }
      if (this.getActiveCount() >= MORTAR_MAX_ACTIVE) {
        stillWaiting.push({ ...item, beatsLeft: 1 });
        continue;
      }
      this.spawnStrike(item.x, item.y, item.radius, item.fuseBeats);
    }
    this.pending = stillWaiting;
  }

  private queuePattern(difficulty: number): void {
    const player = this.getPlayerPos();
    const picked = pickMortarPattern(difficulty, this.lastPatternId);
    if (!picked) return;

    this.lastPatternId = picked.pattern.id;
    const defaultFuse = fuseBeatsForDifficulty(difficulty);

    for (const strike of picked.strikes) {
      this.pending.push({
        x: player.x + strike.dx,
        y: player.y + strike.dy,
        radius: strike.radius ?? MORTAR_BLAST_RADIUS,
        fuseBeats: strike.fuseBeats ?? defaultFuse,
        beatsLeft: strike.delayBeats ?? 0,
      });
    }

    this.tickPending();
  }

  private spawnStrike(x: number, y: number, radius: number, fuseBeats: number): void {
    const strike = new MortarStrike(this.scene, x, y, radius, fuseBeats);
    this.onSpawn(strike);
  }
}
