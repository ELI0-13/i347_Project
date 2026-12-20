import { BULLET_LIFETIME_MS, BULLET_SPEED, COLORS, RAIL_BEAM_LENGTH_PX, RAIL_BEAM_THICKNESS_PX } from '../config/GameConfig';
import type { ShotQuality } from '../config/ScoreConfig';
import { bulletTextureKey } from '../utils/TextureFactory';
import type { Enemy } from './Enemy';

const BASE_DISPLAY = 16;
const BASE_HITBOX = 3;

export interface BulletFireOptions {
  shotQuality?: ShotQuality;
  pierce?: number;
  lifetimeMult?: number;
  explosiveRadius?: number;
  canPierceWalls?: boolean;
  ricochet?: number;
  homingStrength?: number;
  blendPlayerVelocity?: { x: number; y: number };
  duelOwner?: 'local' | 'remote';
  sizeMult?: number;
  waveAmp?: number;
  helixAmp?: number;
  beatLunge?: number;
  /** Optional tint override (e.g. railgun cyan slug). */
  tint?: number;
  /** Multiplier applied at hit time on top of upgrade damage (railgun charge bars). */
  damageMult?: number;
  /** Coherent Beam: render as an elongated laser bolt. */
  railLaser?: boolean;
  /** BoI-style range inherit — scales beam visual/collision length. */
  beamRangeScale?: number;
}

export interface BulletFlightContext {
  elapsedMs: number;
  beatIntervalMs: number;
  beatIndex: number;
}

export class Bullet extends Phaser.Physics.Arcade.Sprite {
  private lifetimeTimer?: Phaser.Time.TimerEvent;
  pierceLeft = 0;
  ricochetLeft = 0;
  homingStrength = 0;
  wasOnBeat = false;
  shotQuality: ShotQuality = 'offbeat';
  explosiveRadius = 0;
  canPierceWalls = false;
  onHit?: () => void;
  /** PvP duel — who fired this bullet. */
  duelOwner?: 'local' | 'remote';
  sizeMult = 1;
  waveAmp = 0;
  helixAmp = 0;
  beatLunge = 0;
  /** Multiplier applied when this round was created by a blade deflect. */
  deflectDamageMult = 1;
  /** Extra damage scale at hit time (e.g. multi-bar railgun). */
  damageMult = 1;
  /** Coherent Beam laser bolt. */
  isRailLaser = false;
  /** Extra length scale from range/lifetime upgrades (BoI %). */
  beamRangeScale = 1;
  private heading = 0;
  private cruiseSpeed = BULLET_SPEED;
  private spawnPhase = 0;
  private lastBeatIndex = -1;
  private lungeUntilMs = 0;
  private ageMs = 0;
  /** Enemies already struck by this projectile (pierce = next foe, not multi-tick). */
  private hitEnemies = new WeakSet<object>();

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, bulletTextureKey(scene));
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setDepth(5);
    this.applyScale(1);
  }

  get hasBeatMotion(): boolean {
    return this.waveAmp > 0 || this.helixAmp > 0 || this.beatLunge > 0;
  }

  /** Line segment of the laser bolt in world space (visual + collision). */
  getBeamSegment(): { x1: number; y1: number; x2: number; y2: number; halfWidth: number } | null {
    if (!this.isRailLaser || !this.active) return null;
    const len = this.displayWidth;
    const half = len * 0.5;
    const c = Math.cos(this.rotation);
    const s = Math.sin(this.rotation);
    return {
      x1: this.x - c * half,
      y1: this.y - s * half,
      x2: this.x + c * half,
      y2: this.y + s * half,
      halfWidth: Math.max(5, this.displayHeight * 0.55 + 3),
    };
  }

  /** Arcade AABB is only a broadphase seed; lasers use segment distance. */
  overlapsEnemyAsBeam(enemy: Enemy, enemyRadius = 14): boolean {
    const seg = this.getBeamSegment();
    if (!seg) return true;
    return distPointToSegment(enemy.x, enemy.y, seg.x1, seg.y1, seg.x2, seg.y2) <= seg.halfWidth + enemyRadius;
  }

  hasHitEnemy(enemy: Enemy): boolean {
    return this.hitEnemies.has(enemy);
  }

  markHitEnemy(enemy: Enemy): void {
    this.hitEnemies.add(enemy);
  }

  private applyScale(mult: number): void {
    const safe = Math.max(0.4, mult);
    if (this.isRailLaser) {
      const range = Phaser.Math.Clamp(this.beamRangeScale, 0.55, 2.4);
      const len = RAIL_BEAM_LENGTH_PX * Math.max(0.9, safe) * range;
      const thick = RAIL_BEAM_THICKNESS_PX * Math.max(0.85, Math.min(2.1, safe));
      this.setDisplaySize(len, thick);
      // Broadphase AABB seed — real laser hits use overlapsEnemyAsBeam.
      const bodyW = Math.max(10, len * 0.85);
      const bodyH = Math.max(8, thick * 2.2);
      this.setSize(bodyW, bodyH);
      this.body?.updateFromGameObject();
      return;
    }
    if (this.scene.textures.exists(bulletTextureKey(this.scene))) {
      this.setDisplaySize(BASE_DISPLAY * safe, BASE_DISPLAY * safe);
    }
    this.setCircle(BASE_HITBOX * safe);
  }

  deactivate(): void {
    this.setActive(false);
    this.setVisible(false);
    this.setVelocity(0, 0);
    this.pierceLeft = 0;
    this.ricochetLeft = 0;
    this.homingStrength = 0;
    this.wasOnBeat = false;
    this.shotQuality = 'offbeat';
    this.explosiveRadius = 0;
    this.canPierceWalls = false;
    this.duelOwner = undefined;
    this.sizeMult = 1;
    this.waveAmp = 0;
    this.helixAmp = 0;
    this.beatLunge = 0;
    this.deflectDamageMult = 1;
    this.damageMult = 1;
    this.isRailLaser = false;
    this.beamRangeScale = 1;
    this.hitEnemies = new WeakSet();
    this.ageMs = 0;
    this.setBlendMode(Phaser.BlendModes.NORMAL);
    this.applyScale(1);
    this.lifetimeTimer?.remove(false);
    if (this.body) this.body.enable = false;
  }

  fire(angle: number, speed: number = BULLET_SPEED, onBeat: boolean, options?: BulletFireOptions): void {
    if (this.body) this.body.enable = true;
    this.pierceLeft = options?.pierce ?? 0;
    this.ricochetLeft = options?.ricochet ?? 0;
    this.homingStrength = options?.homingStrength ?? 0;
    this.wasOnBeat = onBeat;
    this.shotQuality = options?.shotQuality ?? (onBeat ? 'perfect' : 'offbeat');
    this.explosiveRadius = options?.explosiveRadius ?? 0;
    this.canPierceWalls = options?.canPierceWalls ?? false;
    this.duelOwner = options?.duelOwner;
    this.sizeMult = options?.sizeMult ?? 1;
    this.waveAmp = options?.waveAmp ?? 0;
    this.helixAmp = options?.helixAmp ?? 0;
    this.beatLunge = options?.beatLunge ?? 0;
    this.deflectDamageMult = 1;
    this.damageMult = Math.max(0.01, options?.damageMult ?? 1);
    this.isRailLaser = options?.railLaser === true;
    this.beamRangeScale = options?.beamRangeScale ?? 1;
    this.hitEnemies = new WeakSet();
    this.spawnPhase = Math.random() * Math.PI * 2;
    this.lastBeatIndex = -1;
    this.lungeUntilMs = 0;
    this.ageMs = 0;
    this.applyScale(this.sizeMult);

    this.setActive(true);
    this.setVisible(true);
    const tint = options?.tint ?? (onBeat ? COLORS.perfect : COLORS.bulletMiss);
    this.setTint(tint);
    this.setAlpha(this.isRailLaser ? 0.98 : onBeat || options?.tint != null ? 0.95 : 0.5);
    if (this.isRailLaser) {
      this.setBlendMode(Phaser.BlendModes.ADD);
    } else {
      this.setBlendMode(Phaser.BlendModes.NORMAL);
    }

    const vx = Math.cos(angle) * speed;
    const vy = Math.sin(angle) * speed;
    const blend = options?.blendPlayerVelocity;
    const finalVx = blend ? vx + blend.x : vx;
    const finalVy = blend ? vy + blend.y : vy;
    this.heading = Math.atan2(finalVy, finalVx);
    this.cruiseSpeed = Math.hypot(finalVx, finalVy) || speed;
    this.setVelocity(finalVx, finalVy);
    this.setRotation(this.heading);

    const lifetime = BULLET_LIFETIME_MS * (options?.lifetimeMult ?? 1);
    this.lifetimeTimer?.remove(false);
    this.lifetimeTimer = this.scene.time.delayedCall(lifetime, () => this.deactivate());
  }

  registerHit(): boolean {
    if (this.pierceLeft > 0) {
      this.pierceLeft--;
      return false;
    }
    this.deactivate();
    return true;
  }

  tryRicochet(enemy: Enemy): boolean {
    if (this.ricochetLeft <= 0 || !this.body) return false;
    this.ricochetLeft--;

    const nx = this.x - enemy.x;
    const ny = this.y - enemy.y;
    const len = Math.hypot(nx, ny) || 1;
    const ux = nx / len;
    const uy = ny / len;
    const body = this.body as Phaser.Physics.Arcade.Body;
    const dot = body.velocity.x * ux + body.velocity.y * uy;
    const rx = body.velocity.x - 2 * dot * ux;
    const ry = body.velocity.y - 2 * dot * uy;
    const speed = Math.hypot(rx, ry) || BULLET_SPEED;
    const angle = Math.atan2(ry, rx);
    this.heading = angle;
    this.cruiseSpeed = speed;
    this.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
    this.setRotation(angle);
    this.setTint(COLORS.neonCyan);
    return true;
  }

  tickHoming(enemies: Enemy[], deltaMs: number): void {
    if (!this.active || this.homingStrength <= 0 || !this.body) return;

    let nearest: Enemy | null = null;
    let bestSq = 340 * 340;
    for (const enemy of enemies) {
      if (!enemy.active) continue;
      const dSq = Phaser.Math.Distance.Squared(this.x, this.y, enemy.x, enemy.y);
      if (dSq < bestSq) {
        bestSq = dSq;
        nearest = enemy;
      }
    }
    if (!nearest) return;

    const body = this.body as Phaser.Physics.Arcade.Body;
    const targetAngle = Phaser.Math.Angle.Between(this.x, this.y, nearest.x, nearest.y);
    const currentAngle = Math.atan2(body.velocity.y, body.velocity.x);
    const maxTurn = this.homingStrength * 0.0028 * deltaMs;
    const newAngle = Phaser.Math.Angle.RotateTo(currentAngle, targetAngle, maxTurn);
    const speed = Math.hypot(body.velocity.x, body.velocity.y) || this.cruiseSpeed || BULLET_SPEED;
    this.heading = newAngle;
    this.cruiseSpeed = speed;
    if (!this.hasBeatMotion) {
      this.setVelocity(Math.cos(newAngle) * speed, Math.sin(newAngle) * speed);
      this.setRotation(newAngle);
    }
  }

  tickFlight(deltaMs: number, ctx: BulletFlightContext): void {
    if (!this.active || !this.body) return;
    this.ageMs += deltaMs;
    if (!this.hasBeatMotion) return;

    const interval = Math.max(1, ctx.beatIntervalMs);
    const omega = (Math.PI * 2 * 1000) / interval;
    const phase = (ctx.elapsedMs / interval) * Math.PI * 2 + this.spawnPhase;

    if (ctx.beatIndex !== this.lastBeatIndex) {
      this.lastBeatIndex = ctx.beatIndex;
      if (this.beatLunge > 0) this.lungeUntilMs = this.ageMs + 70;
    }

    const lunge = this.ageMs < this.lungeUntilMs ? this.beatLunge : 0;
    const speed = this.cruiseSpeed + lunge;
    const fx = Math.cos(this.heading);
    const fy = Math.sin(this.heading);
    const px = -fy;
    const py = fx;

    let vx = fx * speed;
    let vy = fy * speed;

    if (this.waveAmp > 0) {
      const vPerp = this.waveAmp * omega * Math.cos(phase);
      vx += px * vPerp;
      vy += py * vPerp;
    }
    if (this.helixAmp > 0) {
      const vA = this.helixAmp * omega * Math.cos(phase * 2);
      const vB = this.helixAmp * omega * 0.55 * Math.sin(phase * 2);
      vx += px * vA + fx * vB * 0.15;
      vy += py * vA + fy * vB * 0.15;
    }

    this.setVelocity(vx, vy);
    this.setRotation(Math.atan2(vy, vx));

    const pulse = this.waveAmp > 0 || this.helixAmp > 0 ? 1 + 0.12 * Math.sin(phase) : 1;
    this.applyScale(this.sizeMult * pulse);
  }
}

function distPointToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy || 1;
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Phaser.Math.Clamp(t, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
