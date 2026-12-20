import { COLORS } from '../config/GameConfig';
import { getGoreLifespanPreset } from './GoreLifespanConfig';
import { isGoreEnabled, isReducedEffectsEnabled } from './GameSettings';
import { getTranceFxRuntime } from './TranceFx';
import type { RhythmResult } from '../types';
import type { Enemy } from '../entities/Enemy';
import { paintBloodBlob } from '../utils/BloodGoreShapes';
import { getCosmeticLoadout } from '../systems/CosmeticStore';

interface BloodStainEntry {
  container: Phaser.GameObjects.Container;
  expireTimer?: Phaser.Time.TimerEvent;
  fading: boolean;
}

/** Particle bursts, muzzle flash, kill splatter, and shoot feedback */
export class EffectsManager {
  private scene: Phaser.Scene;
  private readonly bloodPools: BloodStainEntry[] = [];

  private static readonly BLOOD_COLORS = [0x6b1018, 0x8b1a22, 0xa82830, 0x4a0a10];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  private reducedFx(): boolean {
    return isReducedEffectsEnabled();
  }

  /** Grid-hits trance: on-beat cosmetics bloom; offbeat stay dry. */
  private gridHitScale(onBeat: boolean): number {
    const trance = getTranceFxRuntime();
    if (!trance.gridHits) return 1;
    return onBeat ? 1.35 * trance.intensity + 0.15 : 0.55;
  }

  /** Directional gore flecks when a bullet connects. */
  enemyBloodHit(x: number, y: number, fromAngle: number, onBeat: boolean): void {
    if (!isGoreEnabled()) return;
    const reduced = this.reducedFx();
    const grid = this.gridHitScale(onBeat);
    const count = Math.max(1, Math.round((reduced ? (onBeat ? 3 : 2) : onBeat ? 7 : 5) * grid));
    const spread = 0.62;
    const reach = Math.round((onBeat ? 24 : 18) * grid);

    for (let i = 0; i < count; i++) {
      const angle = fromAngle + Phaser.Math.FloatBetween(-spread, spread);
      const dist = Phaser.Math.Between(5, reach);
      const size = Phaser.Math.FloatBetween(1.5, 3.5);
      const drop = this.scene.add
        .circle(x, y, size, Phaser.Utils.Array.GetRandom(EffectsManager.BLOOD_COLORS), 0.9)
        .setDepth(18);
      this.scene.tweens.add({
        targets: drop,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist,
        alpha: 0,
        scale: 0.25,
        duration: Phaser.Math.Between(130, 260),
        ease: 'Quad.easeOut',
        onComplete: () => drop.destroy(),
      });
    }

    if (reduced) return;

    const mist = this.scene.add.circle(x, y, onBeat ? 9 : 7, 0xcc2222, 0.28).setDepth(17);
    this.scene.tweens.add({
      targets: mist,
      scale: 1.6,
      alpha: 0,
      duration: 100,
      onComplete: () => mist.destroy(),
    });
  }

  /** Opaque procedural ground stain — fully covers floor tiles beneath. */
  enemyBloodPool(x: number, y: number): void {
    if (!isGoreEnabled()) return;
    this.spawnBloodStain(x, y, 1, 1, 'pool');
  }

  /** Small smear left while a wounded foe moves. */
  enemyBloodTrail(x: number, y: number): void {
    if (!isGoreEnabled()) return;
    const scale = Phaser.Math.FloatBetween(0.32, 0.48);
    this.spawnBloodStain(x, y, scale, 9, 'trail');
  }

  tickBleedingTrails(enemies: readonly Enemy[]): void {
    if (!isGoreEnabled()) return;
    for (const enemy of enemies) {
      if (!enemy.shouldDropBloodTrail()) continue;
      this.enemyBloodTrail(enemy.x, enemy.y);
    }
  }

  /** Fade out all active ground stains (e.g. when gore is toggled off mid-run). */
  fadeAllBloodStains(durationMs = 2000): void {
    for (const entry of [...this.bloodPools]) {
      if (!entry.fading) {
        const idx = this.bloodPools.indexOf(entry);
        if (idx >= 0) this.bloodPools.splice(idx, 1);
        this.fadeOutBloodStain(entry, durationMs);
      }
    }
  }

  private spawnBloodStain(
    x: number,
    y: number,
    scale: number,
    salt: number,
    kind: 'pool' | 'trail',
  ): void {
    const preset = getGoreLifespanPreset();
    while (this.bloodPools.length >= preset.maxPools) {
      const oldest = this.bloodPools.shift();
      if (!oldest) break;
      this.fadeOutBloodStain(oldest, preset.evictionFadeMs);
    }

    const footY = y + 11;
    const gfx = this.scene.add.graphics();
    paintBloodBlob(gfx, { x, y: footY, scale, salt });

    const startScale = scale < 0.5 ? 0.35 : 0.14;
    const container = this.scene.add
      .container(x, footY, [gfx])
      .setDepth(0.55)
      .setScale(startScale)
      .setAngle(Phaser.Math.Between(-42, 42))
      .setAlpha(0.92);

    const entry: BloodStainEntry = { container, fading: false };
    this.bloodPools.push(entry);

    this.scene.tweens.add({
      targets: container,
      scaleX: 1,
      scaleY: 1,
      alpha: 1,
      duration: scale < 0.5 ? 90 : 210,
      ease: 'Quad.easeOut',
    });

    const holdRange = kind === 'pool' ? preset.poolHoldMs : preset.trailHoldMs;
    const fadeMs = kind === 'pool' ? preset.poolFadeMs : preset.trailFadeMs;
    const holdMs = Phaser.Math.Between(holdRange[0], holdRange[1]);
    if (holdMs > 0) {
      entry.expireTimer = this.scene.time.delayedCall(holdMs, () => {
        if (!container.active || entry.fading) return;
        const idx = this.bloodPools.indexOf(entry);
        if (idx >= 0) this.bloodPools.splice(idx, 1);
        this.fadeOutBloodStain(entry, fadeMs);
      });
    }
  }

  private fadeOutBloodStain(entry: BloodStainEntry, durationMs: number): void {
    if (entry.fading) return;
    entry.fading = true;
    entry.expireTimer?.remove(false);
    entry.expireTimer = undefined;

    const { container } = entry;
    if (!container.active) {
      container.destroy();
      return;
    }

    this.scene.tweens.killTweensOf(container);
    this.scene.tweens.add({
      targets: container,
      alpha: 0,
      duration: durationMs,
      ease: 'Quad.easeIn',
      onComplete: () => container.destroy(),
    });
  }

  /**
   * Railgun discharge: white-hot core beam + cyan halo that streaks out and fades.
   * `powerBars` 1–3 scales beam length/thickness/sparks.
   */
  railgunDischarge(
    x: number,
    y: number,
    angle: number,
    beamLength: number,
    perfect: boolean,
    powerBars = 1,
  ): void {
    const reduced = this.reducedFx();
    const bars = Math.max(1, Math.min(6, Math.floor(powerBars)));
    const length = (reduced ? beamLength * 0.65 : beamLength);
    const midX = x + Math.cos(angle) * (length * 0.5);
    const midY = y + Math.sin(angle) * (length * 0.5);
    const haloH = (reduced ? 8 : 10) + bars * 3;
    const coreH = (reduced ? 2 : 3) + bars;
    const haloColor = bars >= 3 ? 0x88ddff : bars >= 2 ? 0x55bbff : 0x44aaff;

    const halo = this.scene.add
      .rectangle(midX, midY, length, haloH, haloColor, perfect ? 0.55 : 0.4)
      .setDepth(15)
      .setRotation(angle)
      .setBlendMode(Phaser.BlendModes.ADD);
    const core = this.scene.add
      .rectangle(midX, midY, length, coreH, 0xffffff, 0.95)
      .setDepth(16)
      .setRotation(angle)
      .setBlendMode(Phaser.BlendModes.ADD);
    const muzzle = this.scene.add
      .circle(x, y, (reduced ? 8 : 11) + bars * 2, 0xa8e7ff, 0.7)
      .setDepth(16)
      .setBlendMode(Phaser.BlendModes.ADD);

    this.scene.tweens.add({
      targets: [halo, core],
      alpha: 0,
      scaleX: 1.08,
      scaleY: 0.15,
      duration: reduced ? 90 : 110 + bars * 20,
      ease: 'Quad.easeOut',
      onComplete: () => {
        halo.destroy();
        core.destroy();
      },
    });
    this.scene.tweens.add({
      targets: muzzle,
      alpha: 0,
      scale: 1.8 + bars * 0.35,
      duration: reduced ? 100 : 130 + bars * 15,
      onComplete: () => muzzle.destroy(),
    });

    if (!reduced) {
      const sparkCount = (perfect ? 4 : 2) + bars * 2;
      for (let i = 0; i < sparkCount; i++) {
        const t = 0.2 + Math.random() * 0.7;
        const sx = x + Math.cos(angle) * length * t;
        const sy = y + Math.sin(angle) * length * t;
        const side = (Math.random() - 0.5) * (14 + bars * 6);
        const ox = sx + Math.cos(angle + Math.PI / 2) * side;
        const oy = sy + Math.sin(angle + Math.PI / 2) * side;
        const spark = this.scene.add
          .circle(ox, oy, 1.2 + Math.random() * bars * 0.6, Math.random() > 0.5 ? 0xffffff : 0x88ccff, 0.9)
          .setDepth(17)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.scene.tweens.add({
          targets: spark,
          alpha: 0,
          x: ox + Math.cos(angle) * (16 + bars * 6),
          y: oy + Math.sin(angle) * (16 + bars * 6),
          duration: 70 + Math.random() * 70,
          onComplete: () => spark.destroy(),
        });
      }
    }

    this.scene.cameras.main.flash(
      perfect ? 40 + bars * 8 : 30 + bars * 6,
      140,
      210,
      255,
      false,
    );
  }

  muzzleFlash(x: number, y: number, angle: number, quality: RhythmResult): void {
    const isPerfect = quality === 'perfect';
    const onBeat = quality === 'perfect' || quality === 'good';
    const grid = this.gridHitScale(onBeat);
    const color = isPerfect ? COLORS.perfect : COLORS.bullet;
    const reduced = this.reducedFx();
    const size = (reduced ? 8 : isPerfect ? 11 : 10) * (0.85 + grid * 0.15);
    const peakAlpha = (isPerfect ? 0.5 : 0.75) * Math.min(1.2, grid);

    const flash = this.scene.add.circle(x, y, size, color, peakAlpha).setDepth(15);
    flash.setBlendMode(Phaser.BlendModes.ADD);

    if (reduced) {
      this.scene.tweens.add({
        targets: flash,
        alpha: 0,
        scale: 1.2,
        duration: 55,
        onComplete: () => flash.destroy(),
      });
      return;
    }

    const tipX = x + Math.cos(angle) * 16;
    const tipY = y + Math.sin(angle) * 16;
    const cone = this.scene.add.triangle(
      tipX,
      tipY,
      0, -size * 0.6,
      size, 0,
      0, size * 0.6,
      color,
      isPerfect ? 0.35 : 0.55,
    ).setDepth(15).setRotation(angle);
    cone.setBlendMode(Phaser.BlendModes.ADD);

    this.scene.tweens.add({
      targets: [flash, cone],
      alpha: 0,
      scale: isPerfect ? 1.35 : 1.3,
      duration: isPerfect ? 65 : 80,
      onComplete: () => {
        flash.destroy();
        cone.destroy();
      },
    });

    if (isPerfect && grid >= 1) {
      this.scene.cameras.main.flash(30, 120, 200, 140, false);
    }
  }

  bulletTrail(x: number, y: number, angle: number, onBeat: boolean): void {
    const grid = this.gridHitScale(onBeat);
    if (grid < 0.65 && !onBeat) {
      // Offbeat trails nearly vanish when grid-hits trance is active.
      const spark = this.scene.add.circle(x, y, 1.2, COLORS.bulletMiss, 0.18)
        .setDepth(4);
      this.scene.tweens.add({
        targets: spark,
        alpha: 0,
        duration: 60,
        onComplete: () => spark.destroy(),
      });
      return;
    }
    const color = onBeat ? COLORS.perfect : COLORS.bulletMiss;
    const peakAlpha = (onBeat ? 0.45 : 0.35) * Math.min(1.25, grid);
    const sparks = this.reducedFx() ? 1 : Math.max(1, Math.round(3 * grid));
    for (let i = 0; i < sparks; i++) {
      const px = x - Math.cos(angle) * (i * 6);
      const py = y - Math.sin(angle) * (i * 6);
      const spark = this.scene.add.circle(px, py, (2 - i * 0.4) * Math.min(1.2, grid), color, peakAlpha)
        .setDepth(4)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: spark,
        alpha: 0,
        duration: 100 + i * 25,
        onComplete: () => spark.destroy(),
      });
    }
  }

  shootRecoil(player: Phaser.Physics.Arcade.Sprite, angle: number): void {
    const kick = 40;
    player.setVelocity(
      player.body!.velocity.x - Math.cos(angle) * kick,
      player.body!.velocity.y - Math.sin(angle) * kick,
    );
  }

  missFeedback(x: number, y: number): void {
    const ring = this.scene.add.circle(x, y, 8, COLORS.miss, 0)
      .setStrokeStyle(2, COLORS.miss, 0.8)
      .setDepth(12);
    this.scene.tweens.add({
      targets: ring,
      scale: 2,
      alpha: 0,
      duration: 200,
      onComplete: () => ring.destroy(),
    });
  }

  enemyKill(x: number, y: number, bloom = 1): void {
    const killFx = getCosmeticLoadout().killFx;
    const intensity = Phaser.Math.Clamp(bloom, 0, 1);
    if (killFx === 'spark') {
      this.enemyKillSpark(x, y, intensity);
      return;
    }
    if (killFx === 'shatter') {
      this.enemyKillShatter(x, y, intensity);
      return;
    }

    if (!isGoreEnabled() || this.reducedFx()) {
      this.enemyKillLite(x, y, intensity);
      return;
    }

    this.enemyBloodPool(x, y);

    const countScale = 0.35 + intensity * 0.65;
    const colors = [0x8b1a22, 0xa82830, 0xcc2222, COLORS.enemyAlert];
    const count = Math.max(3, Math.round(10 * countScale));
    for (let i = 0; i < count; i++) {
      const particle = this.scene.add.rectangle(
        x,
        y,
        Phaser.Math.Between(2, 5),
        Phaser.Math.Between(2, 5),
        Phaser.Utils.Array.GetRandom(colors),
        1,
      ).setDepth(20);
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const dist = Phaser.Math.Between(30, 80) * (0.7 + intensity * 0.4);
      this.scene.tweens.add({
        targets: particle,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist,
        alpha: 0,
        angle: Phaser.Math.Between(0, 360),
        duration: Phaser.Math.Between(200, 400),
        onComplete: () => particle.destroy(),
      });
    }

    const splat = this.scene.add.circle(x, y, 16 * (0.7 + intensity * 0.4), 0x6b1018, 0.45)
      .setDepth(19);
    this.scene.tweens.add({
      targets: splat,
      scale: 2.5,
      alpha: 0,
      duration: 250,
      onComplete: () => splat.destroy(),
    });

    if (intensity > 0.72) {
      const bloomRing = this.scene.add.circle(x, y, 10, COLORS.neonPink, 0)
        .setStrokeStyle(2, COLORS.neonCyan, 0.85)
        .setDepth(21)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: bloomRing,
        scale: 2.8,
        alpha: 0,
        duration: 280,
        onComplete: () => bloomRing.destroy(),
      });
    }
  }

  private enemyKillSpark(x: number, y: number, bloom = 1): void {
    const colors = [COLORS.neonYellow, 0xffaa00, 0xffffff, COLORS.neonCyan];
    const base = this.reducedFx() ? 6 : 14;
    const count = Math.max(2, Math.round(base * (0.35 + bloom * 0.65)));
    for (let i = 0; i < count; i++) {
      const particle = this.scene.add.circle(x, y, Phaser.Math.Between(1, 3), Phaser.Utils.Array.GetRandom(colors), 1)
        .setDepth(20);
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const dist = Phaser.Math.Between(20, 70) * (0.65 + bloom * 0.5);
      this.scene.tweens.add({
        targets: particle,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist,
        alpha: 0,
        scale: 0.2,
        duration: Phaser.Math.Between(180, 360),
        onComplete: () => particle.destroy(),
      });
    }
    if (bloom > 0.75) {
      const flash = this.scene.add.circle(x, y, 8, COLORS.neonYellow, 0.7)
        .setDepth(21)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: flash,
        scale: 3,
        alpha: 0,
        duration: 200,
        onComplete: () => flash.destroy(),
      });
    }
  }

  private enemyKillShatter(x: number, y: number, bloom = 1): void {
    const colors = [0xaaddff, 0x66ccff, 0xffffff, COLORS.neonCyan];
    const base = this.reducedFx() ? 5 : 12;
    const count = Math.max(2, Math.round(base * (0.35 + bloom * 0.65)));
    for (let i = 0; i < count; i++) {
      const shard = this.scene.add.rectangle(
        x,
        y,
        Phaser.Math.Between(3, 8),
        Phaser.Math.Between(1, 3),
        Phaser.Utils.Array.GetRandom(colors),
        0.95,
      ).setDepth(20).setAngle(Phaser.Math.Between(0, 360));
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const dist = Phaser.Math.Between(28, 90) * (0.65 + bloom * 0.5);
      this.scene.tweens.add({
        targets: shard,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist,
        alpha: 0,
        angle: shard.angle + Phaser.Math.Between(90, 270),
        duration: Phaser.Math.Between(220, 420),
        onComplete: () => shard.destroy(),
      });
    }
  }

  /** Non-gore kill burst — neon particles only. */
  private enemyKillLite(x: number, y: number, bloom = 1): void {
    const colors = [COLORS.neonPink, COLORS.neonCyan, COLORS.enemyAlert, COLORS.neonYellow];
    const base = this.reducedFx() ? 4 : 8;
    const count = Math.max(2, Math.round(base * (0.35 + bloom * 0.65)));
    for (let i = 0; i < count; i++) {
      const particle = this.scene.add.rectangle(
        x,
        y,
        Phaser.Math.Between(2, 4),
        Phaser.Math.Between(2, 4),
        Phaser.Utils.Array.GetRandom(colors),
        1,
      ).setDepth(20);
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const dist = Phaser.Math.Between(24, 60) * (0.7 + bloom * 0.4);
      this.scene.tweens.add({
        targets: particle,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist,
        alpha: 0,
        duration: Phaser.Math.Between(180, 320),
        onComplete: () => particle.destroy(),
      });
    }
  }

  /** Brief kill impact — slow motion feel without pausing physics */
  hitStop(durationMs = 40): void {
    if (this.reducedFx()) return;
    this.scene.cameras.main.zoom = 1.25;
    this.scene.time.delayedCall(durationMs, () => {
      if (this.scene.scene.isActive()) {
        this.scene.cameras.main.zoom = 1.2;
      }
    });
  }

  glassShatter(x: number, y: number): void {
    for (let i = 0; i < 8; i++) {
      const shard = this.scene.add.rectangle(
        x,
        y,
        Phaser.Math.Between(2, 5),
        Phaser.Math.Between(3, 8),
        0xaaddff,
        0.9,
      ).setDepth(12);
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const dist = Phaser.Math.Between(20, 55);
      this.scene.tweens.add({
        targets: shard,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist,
        alpha: 0,
        angle: Phaser.Math.Between(-90, 90),
        duration: Phaser.Math.Between(180, 320),
        onComplete: () => shard.destroy(),
      });
    }

    const flash = this.scene.add.circle(x, y, 10, 0xffffff, 0.5)
      .setDepth(11)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: flash,
      scale: 2,
      alpha: 0,
      duration: 120,
      onComplete: () => flash.destroy(),
    });
  }

  pulseRingWave(x: number, y: number, radius: number): void {
    const ring = this.scene.add.circle(x, y, 10, COLORS.neonPink, 0)
      .setStrokeStyle(2, COLORS.neonPink, 0.5)
      .setDepth(12);
    this.scene.tweens.add({
      targets: ring,
      scale: radius / 10,
      alpha: 0,
      duration: 260,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
  }

  enemyPulseHit(x: number, y: number): void {
    const flash = this.scene.add.circle(x, y, 10, COLORS.neonPink, 0.35)
      .setDepth(14)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: flash,
      scale: 1.5,
      alpha: 0,
      duration: 120,
      onComplete: () => flash.destroy(),
    });
  }

  magnetBurst(x: number, y: number, radius: number): void {
    const ring = this.scene.add.circle(x, y, 18, COLORS.perfect, 0)
      .setStrokeStyle(3, COLORS.perfect, 0.85)
      .setDepth(13)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: ring,
      scale: radius / 18,
      alpha: 0,
      duration: 420,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });

    const core = this.scene.add.circle(x, y, 12, COLORS.perfect, 0.45)
      .setDepth(14)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: core,
      scale: 2.2,
      alpha: 0,
      duration: 260,
      onComplete: () => core.destroy(),
    });

    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const streak = this.scene.add.circle(
        x + Math.cos(angle) * radius * 0.85,
        y + Math.sin(angle) * radius * 0.85,
        4,
        COLORS.neonCyan,
        0.8,
      ).setDepth(12).setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: streak,
        x,
        y,
        alpha: 0,
        scale: 0.2,
        duration: Phaser.Math.Between(280, 420),
        ease: 'Cubic.easeIn',
        onComplete: () => streak.destroy(),
      });
    }
  }

  magnetOrbTrail(fromX: number, fromY: number, toX: number, toY: number): void {
    const spark = this.scene.add.circle(fromX, fromY, 3, COLORS.perfect, 0.7)
      .setDepth(11)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: spark,
      x: toX,
      y: toY,
      alpha: 0,
      scale: 0.3,
      duration: Phaser.Math.Between(180, 320),
      ease: 'Cubic.easeIn',
      onComplete: () => spark.destroy(),
    });
  }

  shieldActivate(x: number, y: number): void {
    const burst = this.scene.add.circle(x, y, 8, COLORS.neonCyan, 0.5)
      .setDepth(14)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: burst,
      scale: 3.5,
      alpha: 0,
      duration: 320,
      ease: 'Cubic.easeOut',
      onComplete: () => burst.destroy(),
    });

    const ring = this.scene.add.circle(x, y, 10, COLORS.neonCyan, 0)
      .setStrokeStyle(3, COLORS.neonCyan, 0.9)
      .setDepth(13);
    this.scene.tweens.add({
      targets: ring,
      scale: 2.8,
      alpha: 0,
      duration: 360,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
  }

  /** Screen shake, red flash, and floating damage when the player loses health */
  playerHurt(x: number, y: number, fatal = false): void {
    const cam = this.scene.cameras.main;
    cam.shake(fatal ? 200 : 130, fatal ? 0.013 : 0.009);
    cam.flash(fatal ? 170 : 110, 255, fatal ? 35 : 55, fatal ? 45 : 60, false);

    const burst = this.scene.add.circle(x, y, 12, 0xff2244, fatal ? 0.75 : 0.6)
      .setDepth(18)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: burst,
      scale: fatal ? 2.4 : 1.9,
      alpha: 0,
      duration: fatal ? 200 : 150,
      onComplete: () => burst.destroy(),
    });

    for (let i = 0; i < (fatal ? 8 : 5); i++) {
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const dist = Phaser.Math.Between(18, fatal ? 52 : 38);
      const spark = this.scene.add.circle(x, y, Phaser.Math.Between(2, 4), 0xff5577, 0.9)
        .setDepth(17)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: spark,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist,
        alpha: 0,
        duration: Phaser.Math.Between(140, 260),
        onComplete: () => spark.destroy(),
      });
    }

    const label = this.scene.add.text(x, y - 24, fatal ? 'KO' : '-1', {
      fontFamily: 'Courier New',
      fontSize: fatal ? '22px' : '17px',
      color: '#ff5577',
      fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(250).setStroke('#330011', 3);
    this.scene.tweens.add({
      targets: label,
      y: label.y - (fatal ? 30 : 22),
      alpha: 0,
      duration: fatal ? 620 : 480,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy(),
    });
  }

  shieldBlock(x: number, y: number): void {
    const flash = this.scene.add.circle(x, y, 24, COLORS.neonCyan, 0)
      .setStrokeStyle(4, COLORS.neonCyan, 0.95)
      .setDepth(15)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: flash,
      scale: 1.35,
      alpha: 0,
      duration: 140,
      onComplete: () => flash.destroy(),
    });
  }

  meleeSwing(x: number, y: number, angle: number, quality: 'perfect' | 'good', multiplier: number): void {
    const color = quality === 'perfect' ? COLORS.perfect : COLORS.neonPink;
    const edge = quality === 'perfect' ? 0xffffff : COLORS.neonCyan;
    const reach = 68 + (quality === 'perfect' ? 12 : 0);
    const swingSpan = 1.15;
    const startAngle = angle - swingSpan * 0.45;

    const blade = this.scene.add.graphics().setDepth(16).setBlendMode(Phaser.BlendModes.ADD);
    blade.x = x;
    blade.y = y;
    blade.rotation = startAngle;
    this.drawMeleeBlade(blade, reach, color, edge, quality === 'perfect' ? 0.92 : 0.78);

    const arc = this.scene.add.graphics().setDepth(15).setBlendMode(Phaser.BlendModes.ADD);
    arc.lineStyle(quality === 'perfect' ? 4 : 3, color, quality === 'perfect' ? 0.55 : 0.4);
    arc.beginPath();
    arc.arc(x, y, reach * 0.82, startAngle - 0.08, startAngle + swingSpan * 0.35);
    arc.strokePath();

    const ring = this.scene.add.circle(x, y, 10, color, 0)
      .setStrokeStyle(quality === 'perfect' ? 3 : 2, color, 0.75)
      .setDepth(14)
      .setBlendMode(Phaser.BlendModes.ADD);

    const state = { t: 0 };
    this.scene.tweens.add({
      targets: state,
      t: 1,
      duration: quality === 'perfect' ? 140 : 170,
      ease: 'Cubic.easeOut',
      onUpdate: () => {
        blade.rotation = startAngle + swingSpan * state.t;
        blade.alpha = 1 - state.t * 0.85;
        blade.setScale(1, 1 - state.t * 0.12);
      },
      onComplete: () => blade.destroy(),
    });

    this.scene.tweens.add({
      targets: arc,
      alpha: 0,
      duration: 200,
      delay: 40,
      onComplete: () => arc.destroy(),
    });

    this.scene.tweens.add({
      targets: ring,
      scale: 2.1 + multiplier * 0.12,
      alpha: 0,
      duration: 190,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });

    for (let i = 0; i < 4; i++) {
      const a = startAngle + (i / 3) * swingSpan;
      const spark = this.scene.add.circle(
        x + Math.cos(a) * (reach * 0.55),
        y + Math.sin(a) * (reach * 0.55),
        quality === 'perfect' ? 3 : 2,
        edge,
        0.85,
      ).setDepth(17).setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: spark,
        x: x + Math.cos(a) * (reach + 18),
        y: y + Math.sin(a) * (reach + 18),
        alpha: 0,
        duration: 150 + i * 20,
        onComplete: () => spark.destroy(),
      });
    }
  }

  /** Draw a side-view blade pointing along +X (rotation applied by parent). */
  private drawMeleeBlade(
    g: Phaser.GameObjects.Graphics,
    length: number,
    fill: number,
    edge: number,
    alpha: number,
  ): void {
    const tang = length * 0.14;
    const tip = length;
    const grip = -length * 0.08;
    const guard = length * 0.06;

    // Blade body — tapered edge to tip
    g.fillStyle(fill, alpha * 0.55);
    g.beginPath();
    g.moveTo(guard, -tang * 0.55);
    g.lineTo(tip * 0.72, -tang * 0.28);
    g.lineTo(tip, 0);
    g.lineTo(tip * 0.72, tang * 0.28);
    g.lineTo(guard, tang * 0.55);
    g.closePath();
    g.fillPath();

    // Bright cutting edge
    g.lineStyle(2, edge, alpha);
    g.beginPath();
    g.moveTo(guard, -tang * 0.2);
    g.lineTo(tip * 0.78, -tang * 0.08);
    g.lineTo(tip, 0);
    g.strokePath();

    // Spine / fuller
    g.lineStyle(1.5, edge, alpha * 0.55);
    g.beginPath();
    g.moveTo(guard + 2, 0);
    g.lineTo(tip * 0.7, 0);
    g.strokePath();

    // Guard
    g.fillStyle(edge, alpha * 0.9);
    g.fillRect(grip + 2, -tang * 0.85, 5, tang * 1.7);

    // Grip
    g.fillStyle(fill, alpha * 0.75);
    g.fillRect(grip - 10, -tang * 0.28, 12, tang * 0.56);
  }

  meleeWhiff(x: number, y: number): void {
    const ring = this.scene.add.circle(x, y, 10, COLORS.miss, 0)
      .setStrokeStyle(2, COLORS.miss, 0.7)
      .setDepth(12);
    this.scene.tweens.add({
      targets: ring,
      scale: 1.6,
      alpha: 0,
      duration: 160,
      onComplete: () => ring.destroy(),
    });
  }

  /** Spark + flash when a blade parries a round back at its shooter. */
  meleeDeflect(x: number, y: number, angle: number): void {
    const flash = this.scene.add.circle(x, y, 6, COLORS.neonCyan, 0.95)
      .setDepth(18)
      .setBlendMode(Phaser.BlendModes.ADD);
    const slash = this.scene.add.graphics().setDepth(17).setBlendMode(Phaser.BlendModes.ADD);
    slash.lineStyle(2, COLORS.neonPink, 0.9);
    const len = 18;
    slash.lineBetween(
      x - Math.cos(angle) * len,
      y - Math.sin(angle) * len,
      x + Math.cos(angle) * len,
      y + Math.sin(angle) * len,
    );
    this.scene.tweens.add({
      targets: flash,
      scale: 2.4,
      alpha: 0,
      duration: 140,
      onComplete: () => flash.destroy(),
    });
    this.scene.tweens.add({
      targets: slash,
      alpha: 0,
      duration: 160,
      onComplete: () => slash.destroy(),
    });
  }

  explosion(x: number, y: number, radius: number): void {
    const reduced = this.reducedFx();
    const core = this.scene.add.circle(x, y, 10, COLORS.neonYellow, 0.95)
      .setDepth(22)
      .setBlendMode(Phaser.BlendModes.ADD);
    const ring = this.scene.add.circle(x, y, 12, COLORS.neonPink, 0)
      .setStrokeStyle(3, COLORS.neonPink, 0.9)
      .setDepth(21);

    this.scene.tweens.add({
      targets: core,
      scale: radius / 10,
      alpha: 0,
      duration: 220,
      ease: 'Cubic.easeOut',
      onComplete: () => core.destroy(),
    });
    this.scene.tweens.add({
      targets: ring,
      scale: radius / 12,
      alpha: 0,
      duration: 280,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });

    const sparkCount = reduced ? 4 : 10;
    for (let i = 0; i < sparkCount; i++) {
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const dist = Phaser.Math.FloatBetween(radius * 0.3, radius * 0.9);
      const spark = this.scene.add.circle(x, y, Phaser.Math.Between(2, 4), COLORS.neonYellow, 0.9)
        .setDepth(23)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: spark,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist,
        alpha: 0,
        duration: Phaser.Math.Between(150, 280),
        onComplete: () => spark.destroy(),
      });
    }

    if (reduced) return;

    this.scene.cameras.main.shake(200, 0.014);
    this.scene.cameras.main.flash(80, 255, 120, 40, false);
  }

  /** Vehicle wreck — black scorch, smoke, and sparks (no blood). */
  vehicleWreck(x: number, y: number, radius: number): void {
    const reduced = this.reducedFx();
    const outer = this.scene.add.ellipse(x, y, radius * 2.4, radius * 1.75, 0x121212, 0.9)
      .setDepth(4)
      .setAngle(Phaser.Math.Between(-18, 18));
    const inner = this.scene.add.ellipse(x, y, radius * 1.45, radius * 1.05, 0x000000, 0.82)
      .setDepth(4)
      .setAngle(Phaser.Math.Between(-24, 24));
    const core = this.scene.add.circle(x, y, radius * 0.35, 0x1a1a1a, 0.95).setDepth(5);

    this.scene.tweens.add({
      targets: [outer, inner, core],
      alpha: 0,
      duration: 4200,
      ease: 'Sine.easeIn',
      delay: 600,
      onComplete: () => {
        outer.destroy();
        inner.destroy();
        core.destroy();
      },
    });

    const blast = this.scene.add.circle(x, y, 8, 0xff6622, 0.85)
      .setDepth(22)
      .setBlendMode(Phaser.BlendModes.ADD);
    const shock = this.scene.add.circle(x, y, 10, 0x222222, 0)
      .setStrokeStyle(4, 0x444444, 0.75)
      .setDepth(21);

    this.scene.tweens.add({
      targets: blast,
      scale: radius / 8,
      alpha: 0,
      duration: 240,
      ease: 'Cubic.easeOut',
      onComplete: () => blast.destroy(),
    });
    this.scene.tweens.add({
      targets: shock,
      scale: radius / 10,
      alpha: 0,
      duration: 320,
      ease: 'Cubic.easeOut',
      onComplete: () => shock.destroy(),
    });

    const shardCount = reduced ? 6 : 14;
    for (let i = 0; i < shardCount; i++) {
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const dist = Phaser.Math.FloatBetween(radius * 0.2, radius * 0.95);
      const colors = [0x111111, 0x2a2a2a, 0x553311, 0xff8833];
      const shard = this.scene.add.rectangle(
        x,
        y,
        Phaser.Math.Between(3, 9),
        Phaser.Math.Between(2, 6),
        Phaser.Utils.Array.GetRandom(colors),
        Phaser.Math.FloatBetween(0.65, 1),
      ).setDepth(20).setAngle(Phaser.Math.Between(0, 360));
      this.scene.tweens.add({
        targets: shard,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist,
        alpha: 0,
        angle: shard.angle + Phaser.Math.Between(-120, 120),
        duration: Phaser.Math.Between(220, 480),
        ease: 'Quad.easeOut',
        onComplete: () => shard.destroy(),
      });
    }

    if (reduced) return;

    for (let i = 0; i < 8; i++) {
      const puff = this.scene.add.circle(
        x + Phaser.Math.Between(-radius * 0.25, radius * 0.25),
        y + Phaser.Math.Between(-radius * 0.25, radius * 0.25),
        Phaser.Math.Between(10, 22),
        0x0d0d0d,
        Phaser.Math.FloatBetween(0.35, 0.6),
      ).setDepth(19);
      this.scene.tweens.add({
        targets: puff,
        y: puff.y - Phaser.Math.Between(18, 42),
        scale: Phaser.Math.FloatBetween(1.4, 2.1),
        alpha: 0,
        duration: Phaser.Math.Between(400, 700),
        ease: 'Sine.easeOut',
        onComplete: () => puff.destroy(),
      });
    }

    this.scene.cameras.main.shake(260, 0.018);
    this.scene.cameras.main.flash(120, 30, 30, 30, false);
  }

  dashBurst(x: number, y: number, angle: number): void {
    for (let i = 0; i < 4; i++) {
      const offset = i * 10;
      const px = x - Math.cos(angle) * offset;
      const py = y - Math.sin(angle) * offset;
      const ghost = this.scene.add.circle(px, py, 8, COLORS.neonCyan, 0.55)
        .setDepth(9)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: ghost,
        alpha: 0,
        scale: 1.6,
        duration: 120 + i * 20,
        onComplete: () => ghost.destroy(),
      });
    }

    const streak = this.scene.add.rectangle(
      x, y, 28, 6, COLORS.neonCyan, 0.75,
    ).setDepth(11).setRotation(angle).setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: streak,
      alpha: 0,
      scaleX: 2.2,
      duration: 100,
      onComplete: () => streak.destroy(),
    });
  }
}
