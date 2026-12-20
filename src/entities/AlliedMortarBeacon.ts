import { COLORS } from '../config/GameConfig';
import type { Enemy } from './Enemy';

export interface MortarBeaconStats {
  zoneRadius: number;
  strikeEveryBeats: number;
  blastRadius: number;
  fuseBeats: number;
}

export class AlliedMortarBeacon extends Phaser.GameObjects.Container {
  readonly zoneRadius: number;
  private stats: MortarBeaconStats;
  private beatsUntilStrike: number;
  private zone: Phaser.GameObjects.Arc;
  private core: Phaser.GameObjects.Rectangle;
  private label: Phaser.GameObjects.Text;
  private readonly spawnTime: number;
  private readonly lifespanMs: number;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    stats: MortarBeaconStats,
    lifespanMs = 22000,
  ) {
    super(scene, x, y);
    this.stats = { ...stats };
    this.zoneRadius = stats.zoneRadius;
    this.beatsUntilStrike = stats.strikeEveryBeats;
    this.spawnTime = scene.time.now;
    this.lifespanMs = lifespanMs;

    this.zone = scene.add
      .circle(0, 0, stats.zoneRadius, COLORS.neonCyan, 0.06)
      .setStrokeStyle(2, COLORS.neonCyan, 0.45);
    this.core = scene.add
      .rectangle(0, 0, 20, 20, 0x224466, 1)
      .setStrokeStyle(2, COLORS.neonCyan);
    this.label = scene.add
      .text(0, -stats.zoneRadius - 14, 'ALLY ZONE', {
        fontFamily: 'Courier New',
        fontSize: '7px',
        color: '#88ffff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    this.add([this.zone, this.core, this.label]);
    this.setDepth(5);
    scene.add.existing(this);

    scene.tweens.add({
      targets: this.zone,
      alpha: 0.75,
      duration: 700,
      yoyo: true,
      repeat: -1,
    });
  }

  applyStats(stats: MortarBeaconStats): void {
    this.stats = { ...stats };
    this.zone.setRadius(stats.zoneRadius);
    this.label.setY(-stats.zoneRadius - 14);
  }

  isExpired(now: number): boolean {
    return now - this.spawnTime >= this.lifespanMs;
  }

  onBeat(
    getEnemies: () => Enemy[],
    onRequestStrike: (x: number, y: number, blastRadius: number, fuseBeats: number) => void,
  ): void {
    if (!this.active) return;

    this.beatsUntilStrike--;
    if (this.beatsUntilStrike > 0) return;
    this.beatsUntilStrike = this.stats.strikeEveryBeats;

    const inZone = getEnemies().filter((enemy) => {
      if (!enemy.active) return false;
      return Phaser.Math.Distance.Between(this.x, this.y, enemy.x, enemy.y) <= this.stats.zoneRadius;
    });
    if (inZone.length === 0) return;

    const target = Phaser.Utils.Array.GetRandom(inZone);
    onRequestStrike(target.x, target.y, this.stats.blastRadius, this.stats.fuseBeats);

    this.scene.tweens.add({
      targets: this.core,
      scaleX: 1.35,
      scaleY: 1.35,
      duration: 80,
      yoyo: true,
    });
  }

  contains(x: number, y: number): boolean {
    return Phaser.Math.Distance.Between(this.x, this.y, x, y) <= this.stats.zoneRadius;
  }

  destroy(fromScene?: boolean): void {
    super.destroy(fromScene);
  }
}
