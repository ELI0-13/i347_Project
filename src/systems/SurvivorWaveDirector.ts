import type { EnemyType } from '../types';
import { getDifficultyModifiers } from '../core/DifficultyConfig';
import { getSettings } from '../core/GameSettings';
import type { EliteRuleId } from './EliteRules';
import { formationForWaveSlot, type WaveFormationConfig } from './SurvivorWaveFormations';
import { computeSurvivorHeat } from './SurvivorHeat';

export interface WaveSpawn {
  x: number;
  y: number;
  type: EnemyType;
  delayMs: number;
  /** Elite pack behavior — applied when the enemy spawns */
  eliteRule?: EliteRuleId;
}

export interface WaveBurst {
  id: string;
  title: string;
  subtitle: string;
  minDifficulty: number;
  weight: number;
  /** Optional telegraph ring: radius around player, 0 = none */
  telegraphRadius?: number;
  telegraphColor?: number;
  /** Elite / mini-boss style — grants a level-up style reward on clear */
  elite?: boolean;
  rewardLabel?: string;
  spawns: WaveSpawn[];
}

export interface SurvivorWaveDirectorDeps {
  scene: Phaser.Scene;
  getPlayerPos: () => { x: number; y: number };
  getDifficulty: () => number;
  getAliveCount: () => number;
  getMaxAlive: () => number;
  getFullSmartness: () => number;
  canSpawn: () => boolean;
  onSpawn: (spawn: {
    x: number;
    y: number;
    type: EnemyType;
    formation: WaveFormationConfig;
    eliteRule?: EliteRuleId;
  }) => void;
  onAnnounce: (title: string, subtitle: string, accent?: number) => void;
  /** Called when an elite wave finishes spawning (reward telegraph) */
  onEliteReward?: (label: string) => void;
  /** Extra elite weight from skill-tree Heat */
  getEliteChanceBonus?: () => number;
}

const WAVE_INTERVAL_MIN_MS = 50000;
const WAVE_INTERVAL_MAX_MS = 80000;
const MIN_RING = 300;
const MID_RING = 380;
const OUTER_RING = 460;
const STAMPEDE_DIST = 520;

function scaleCount(base: number, difficulty: number, cap: number): number {
  const scaled = Math.min(cap, Math.max(base, Math.round(base + (difficulty - 1) * base * 0.35)));
  const mult =
    getDifficultyModifiers(getSettings()).waveIntensityMult
    * computeSurvivorHeat().waveIntensityMult;
  return Math.min(cap, Math.max(1, Math.round(scaled * mult)));
}

function pickType(difficulty: number, profile: 'fast' | 'mixed' | 'heavy' | 'ranged'): EnemyType {
  const roll = Math.random();
  if (profile === 'fast') {
    if (difficulty < 1.5) return roll < 0.7 ? 'runner' : 'chase';
    return roll < 0.55 ? 'runner' : roll < 0.85 ? 'chase' : 'shooter';
  }
  if (profile === 'ranged') {
    if (roll < 0.15 + difficulty * 0.05) return 'tank';
    return roll < 0.72 ? 'shooter' : 'runner';
  }
  if (profile === 'heavy') {
    if (roll < 0.45) return 'tank';
    if (roll < 0.75) return 'shooter';
    return 'chase';
  }
  // mixed
  if (difficulty < 1.4) return roll < 0.5 ? 'chase' : 'runner';
  if (difficulty < 2.2) {
    if (roll < 0.28) return 'runner';
    if (roll < 0.55) return 'chase';
    if (roll < 0.78) return 'shooter';
    return 'runner';
  }
  if (roll < 0.2) return 'tank';
  if (roll < 0.42) return 'shooter';
  if (roll < 0.68) return 'runner';
  return 'chase';
}

function ringPositions(
  cx: number,
  cy: number,
  count: number,
  radius: number,
  startAngle = -Math.PI / 2,
): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    const angle = startAngle + (i / count) * Math.PI * 2;
    out.push({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius });
  }
  return out;
}

function arcPositions(
  cx: number,
  cy: number,
  count: number,
  radius: number,
  centerAngle: number,
  spreadRad: number,
): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const angle = centerAngle - spreadRad / 2 + t * spreadRad;
    out.push({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius });
  }
  return out;
}

function linePositions(
  cx: number,
  cy: number,
  count: number,
  angle: number,
  spacing: number,
): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const nx = Math.cos(angle + Math.PI / 2);
  const ny = Math.sin(angle + Math.PI / 2);
  const ox = cx + Math.cos(angle) * OUTER_RING;
  const oy = cy + Math.sin(angle) * OUTER_RING;
  const start = -(count - 1) / 2;
  for (let i = 0; i < count; i++) {
    const off = (start + i) * spacing;
    out.push({ x: ox + nx * off, y: oy + ny * off });
  }
  return out;
}

function buildEncirclement(cx: number, cy: number, difficulty: number): WaveBurst {
  const count = scaleCount(14, difficulty, 28);
  const radius = MID_RING + Math.min(40, difficulty * 8);
  const positions = ringPositions(cx, cy, count, radius);
  return {
    id: 'encirclement',
    title: 'ENCIRCLEMENT',
    subtitle: `${count} hostiles — closing ring`,
    minDifficulty: 1.15,
    weight: 1.2,
    telegraphRadius: radius,
    telegraphColor: 0xff006e,
    spawns: positions.map((p, i) => ({
      ...p,
      type: pickType(difficulty, i % 3 === 0 ? 'ranged' : 'mixed'),
      delayMs: i * 55,
    })),
  };
}

function buildPincer(cx: number, cy: number, difficulty: number): WaveBurst {
  const count = scaleCount(7, difficulty, 14);
  const angle = Math.random() * Math.PI * 2;
  const a = arcPositions(cx, cy, count, OUTER_RING, angle, Math.PI * 0.55);
  const b = arcPositions(cx, cy, count, OUTER_RING, angle + Math.PI, Math.PI * 0.55);
  const positions = [...a, ...b];
  return {
    id: 'pincer',
    title: 'PINCHER CLAMP',
    subtitle: 'Two jaws — break one side',
    minDifficulty: 1.35,
    weight: 1,
    spawns: positions.map((p, i) => ({
      ...p,
      type: pickType(difficulty, 'mixed'),
      delayMs: Math.floor(i / 2) * 70,
    })),
  };
}

function buildCross(cx: number, cy: number, difficulty: number): WaveBurst {
  const perArm = scaleCount(4, difficulty, 8);
  const arms = [0, Math.PI / 2, Math.PI, Math.PI * 1.5];
  const spawns: WaveSpawn[] = [];
  arms.forEach((angle, arm) => {
    const pts = linePositions(cx, cy, perArm, angle, 42);
    pts.forEach((p, i) => {
      spawns.push({
        ...p,
        type: pickType(difficulty, arm % 2 === 0 ? 'fast' : 'mixed'),
        delayMs: arm * 120 + i * 50,
      });
    });
  });
  return {
    id: 'cross',
    title: 'CROSS FIRE',
    subtitle: 'Four lanes inbound',
    minDifficulty: 1.25,
    weight: 1.1,
    spawns,
  };
}

function buildStampede(cx: number, cy: number, difficulty: number): WaveBurst {
  const count = scaleCount(16, difficulty, 32);
  const angle = Math.random() * Math.PI * 2;
  const positions = linePositions(cx, cy, count, angle, 36);
  return {
    id: 'stampede',
    title: 'STAMPEDE',
    subtitle: 'Runners — sidestep or burn',
    minDifficulty: 1.05,
    weight: 1.15,
    telegraphRadius: STAMPEDE_DIST * 0.85,
    telegraphColor: 0xffea00,
    spawns: positions.map((p, i) => ({
      ...p,
      type: pickType(difficulty, 'fast'),
      delayMs: i * 35,
    })),
  };
}

function buildShooterRing(cx: number, cy: number, difficulty: number): WaveBurst {
  const count = scaleCount(10, difficulty, 18);
  const positions = ringPositions(cx, cy, count, MID_RING + 20);
  return {
    id: 'shooter_ring',
    title: 'BULLET RING',
    subtitle: 'Keep moving — break gaps',
    minDifficulty: 1.9,
    weight: 0.95,
    telegraphRadius: MID_RING + 20,
    telegraphColor: 0x00f5d4,
    spawns: positions.map((p, i) => ({
      ...p,
      type: pickType(difficulty, 'ranged'),
      delayMs: i * 65,
    })),
  };
}

function buildPhalanx(cx: number, cy: number, difficulty: number): WaveBurst {
  const tanks = scaleCount(3, difficulty, 6);
  const support = scaleCount(5, difficulty, 10);
  const angle = Math.random() * Math.PI * 2;
  const spawns: WaveSpawn[] = [];
  linePositions(cx, cy, tanks, angle, 58).forEach((p, i) => {
    spawns.push({ ...p, type: 'tank', delayMs: i * 90 });
  });
  linePositions(cx, cy, support, angle, 48).forEach((p, i) => {
    spawns.push({
      ...p,
      x: p.x - Math.cos(angle) * 55,
      y: p.y - Math.sin(angle) * 55,
      type: pickType(difficulty, 'ranged'),
      delayMs: 200 + i * 60,
    });
  });
  return {
    id: 'phalanx',
    title: 'PHALANX',
    subtitle: 'Tanks advance — peel the line',
    minDifficulty: 2.1,
    weight: 0.85,
    spawns,
  };
}

function buildSpiral(cx: number, cy: number, difficulty: number): WaveBurst {
  const count = scaleCount(18, difficulty, 30);
  const spawns: WaveSpawn[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / count;
    const radius = OUTER_RING - t * (OUTER_RING - MIN_RING);
    const angle = t * Math.PI * 4;
    spawns.push({
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
      type: pickType(difficulty, 'mixed'),
      delayMs: i * 45,
    });
  }
  return {
    id: 'spiral',
    title: 'SPIRAL VORTEX',
    subtitle: 'Tightening coil',
    minDifficulty: 2.3,
    weight: 0.9,
    telegraphRadius: OUTER_RING,
    telegraphColor: 0x8338ec,
    spawns,
  };
}

function buildDoubleRing(cx: number, cy: number, difficulty: number): WaveBurst {
  const inner = scaleCount(8, difficulty, 14);
  const outer = scaleCount(12, difficulty, 20);
  const innerPts = ringPositions(cx, cy, inner, MIN_RING);
  const outerPts = ringPositions(cx, cy, outer, OUTER_RING, Math.PI / inner);
  const spawns: WaveSpawn[] = [
    ...innerPts.map((p, i) => ({
      ...p,
      type: pickType(difficulty, 'fast'),
      delayMs: i * 40,
    })),
    ...outerPts.map((p, i) => ({
      ...p,
      type: pickType(difficulty, 'ranged'),
      delayMs: 350 + i * 50,
    })),
  ];
  return {
    id: 'double_ring',
    title: 'DOUBLE RING',
    subtitle: 'Inner rush · outer barrage',
    minDifficulty: 2.6,
    weight: 0.8,
    telegraphRadius: OUTER_RING,
    telegraphColor: 0xff006e,
    spawns,
  };
}

function buildCollapse(cx: number, cy: number, difficulty: number): WaveBurst {
  const rings = 3 + Math.floor(Math.min(2, difficulty - 2));
  const spawns: WaveSpawn[] = [];
  let delay = 0;
  for (let r = 0; r < rings; r++) {
    const radius = OUTER_RING - r * 55;
    const count = scaleCount(10 - r, difficulty, 16);
    const pts = ringPositions(cx, cy, count, radius, r * 0.4);
    pts.forEach((p, i) => {
      spawns.push({
        ...p,
        type: pickType(difficulty, r === rings - 1 ? 'heavy' : 'mixed'),
        delayMs: delay + i * 40,
      });
    });
    delay += 420;
  }
  return {
    id: 'collapse',
    title: 'RING COLLAPSE',
    subtitle: 'Walls shrink inward',
    minDifficulty: 2.8,
    weight: 0.75,
    telegraphRadius: OUTER_RING,
    telegraphColor: 0xff3355,
    spawns,
  };
}

function buildAmbush(cx: number, cy: number, difficulty: number): WaveBurst {
  const perCorner = scaleCount(3, difficulty, 6);
  const spawns: WaveSpawn[] = [];
  const corners = [Math.PI / 4, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  corners.forEach((angle, c) => {
    arcPositions(cx, cy, perCorner, OUTER_RING * 0.92, angle, Math.PI / 5).forEach((p, i) => {
      spawns.push({
        ...p,
        type: pickType(difficulty, c % 2 === 0 ? 'fast' : 'mixed'),
        delayMs: c * 100 + i * 55,
      });
    });
  });
  return {
    id: 'ambush',
    title: 'CORNER AMBUSH',
    subtitle: 'Four corners at once',
    minDifficulty: 1.45,
    weight: 1,
    spawns,
  };
}

function buildHammer(cx: number, cy: number, difficulty: number): WaveBurst {
  const angle = Math.random() * Math.PI * 2;
  const tanks = linePositions(cx, cy, scaleCount(4, difficulty, 7), angle, 52);
  const runners = linePositions(
    cx,
    cy,
    scaleCount(10, difficulty, 18),
    angle + Math.PI,
    34,
  );
  const spawns: WaveSpawn[] = [
    ...tanks.map((p, i) => ({ ...p, type: 'tank' as EnemyType, delayMs: i * 80 })),
    ...runners.map((p, i) => ({
      ...p,
      type: pickType(difficulty, 'fast'),
      delayMs: 150 + i * 30,
    })),
  ];
  return {
    id: 'hammer',
    title: 'HAMMER & ANVIL',
    subtitle: 'Front tanks · rear swarm',
    minDifficulty: 2.4,
    weight: 0.85,
    spawns,
  };
}

function buildChaos(cx: number, cy: number, difficulty: number): WaveBurst {
  const count = scaleCount(22, difficulty, 40);
  const spawns: WaveSpawn[] = [];
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = Phaser.Math.FloatBetween(MIN_RING, OUTER_RING + 40);
    spawns.push({
      x: cx + Math.cos(angle) * dist,
      y: cy + Math.sin(angle) * dist,
      type: pickType(difficulty, 'mixed'),
      delayMs: Math.random() * 800,
    });
  }
  return {
    id: 'chaos',
    title: 'CHAOS DROP',
    subtitle: 'Random ingress — everywhere',
    minDifficulty: 3.2,
    weight: 0.7,
    spawns,
  };
}

function buildEliteStrike(cx: number, cy: number, difficulty: number): WaveBurst {
  const tankCount = scaleCount(2, difficulty, 4);
  const escort = scaleCount(6, difficulty, 12);
  const angle = Math.random() * Math.PI * 2;
  const tanks = arcPositions(cx, cy, tankCount, MID_RING, angle, 0.9).map((p, i) => ({
    ...p,
    type: 'tank' as EnemyType,
    delayMs: 400 + i * 120,
    eliteRule: 'tempo_shield' as const,
  }));
  const escorts = ringPositions(cx, cy, escort, OUTER_RING).map((p, i) => ({
    ...p,
    type: pickType(difficulty, i % 2 === 0 ? 'ranged' : 'fast'),
    delayMs: 200 + i * 40,
  }));
  return {
    id: 'elite_strike',
    title: 'ELITE STRIKE',
    subtitle: 'Tanks: ON-BEAT ONLY — clear for a reward',
    minDifficulty: 1.8,
    weight: 0.5,
    telegraphRadius: OUTER_RING,
    telegraphColor: 0xffea00,
    elite: true,
    rewardLabel: 'ELITE CLEAR — FREE UPGRADE',
    spawns: [...escorts, ...tanks],
  };
}

function buildEliteVehicleEscort(cx: number, cy: number, difficulty: number): WaveBurst {
  const escorts = scaleCount(8, difficulty, 14);
  const spawns: WaveSpawn[] = [
    {
      x: cx + Math.cos(0) * STAMPEDE_DIST,
      y: cy + Math.sin(0) * STAMPEDE_DIST,
      type: 'vehicle',
      delayMs: 600,
    },
    ...ringPositions(cx, cy, escorts, OUTER_RING).map((p, i) => ({
      ...p,
      type: pickType(difficulty, 'mixed'),
      delayMs: i * 50,
      eliteRule: i % 3 === 0 ? ('tempo_shield' as const) : undefined,
    })),
  ];
  return {
    id: 'elite_vehicle',
    title: 'ARMORED INGRESS',
    subtitle: 'Vehicle + tempo-shield escorts',
    minDifficulty: 2.4,
    weight: 0.35,
    telegraphRadius: OUTER_RING + 20,
    telegraphColor: 0xff5533,
    elite: true,
    rewardLabel: 'ELITE CLEAR — FREE UPGRADE',
    spawns,
  };
}

/** Blade-only brutes — bullets glance, melee clears. */
function buildEliteBladeCovenant(cx: number, cy: number, difficulty: number): WaveBurst {
  const brutes = scaleCount(3, difficulty, 6);
  const swarm = scaleCount(5, difficulty, 10);
  const angle = Math.random() * Math.PI * 2;
  const spawns: WaveSpawn[] = [
    ...arcPositions(cx, cy, brutes, MID_RING, angle, 1.2).map((p, i) => ({
      ...p,
      type: (i % 2 === 0 ? 'tank' : 'chase') as EnemyType,
      delayMs: 300 + i * 140,
      eliteRule: 'melee_only' as const,
    })),
    ...ringPositions(cx, cy, swarm, OUTER_RING).map((p, i) => ({
      ...p,
      type: pickType(difficulty, 'fast'),
      delayMs: i * 55,
    })),
  ];
  return {
    id: 'elite_blade',
    title: 'BLADE COVENANT',
    subtitle: 'Brutes: BLADE ONLY — bullets glance',
    minDifficulty: 2.0,
    weight: 0.48,
    telegraphRadius: OUTER_RING,
    telegraphColor: 0xff6ec7,
    elite: true,
    rewardLabel: 'ELITE CLEAR — FREE UPGRADE',
    spawns,
  };
}

/** Runners that explode into bullets on death. */
function buildEliteVolatileSwarm(cx: number, cy: number, difficulty: number): WaveBurst {
  const count = scaleCount(10, difficulty, 18);
  const spawns: WaveSpawn[] = ringPositions(cx, cy, count, OUTER_RING).map((p, i) => ({
    ...p,
    type: (i % 4 === 0 ? 'runner' : 'chase') as EnemyType,
    delayMs: i * 45,
    eliteRule: 'volatile' as const,
  }));
  return {
    id: 'elite_volatile',
    title: 'VOLATILE SWARM',
    subtitle: 'They burst into bullets on death',
    minDifficulty: 2.2,
    weight: 0.45,
    telegraphRadius: OUTER_RING,
    telegraphColor: 0xffaa44,
    elite: true,
    rewardLabel: 'ELITE CLEAR — FREE UPGRADE',
    spawns,
  };
}

/** Shooter ring that only takes on-beat damage. */
function buildEliteTempoChoir(cx: number, cy: number, difficulty: number): WaveBurst {
  const count = scaleCount(8, difficulty, 14);
  const spawns: WaveSpawn[] = ringPositions(cx, cy, count, MID_RING + 40).map((p, i) => ({
    ...p,
    type: 'shooter' as EnemyType,
    delayMs: 200 + i * 70,
    eliteRule: 'tempo_shield' as const,
  }));
  return {
    id: 'elite_tempo',
    title: 'TEMPO CHOIR',
    subtitle: 'ON-BEAT ONLY — miss and they shrug',
    minDifficulty: 2.1,
    weight: 0.5,
    telegraphRadius: MID_RING + 60,
    telegraphColor: 0x66ddff,
    elite: true,
    rewardLabel: 'ELITE CLEAR — FREE UPGRADE',
    spawns,
  };
}

function buildApocalypse(cx: number, cy: number, difficulty: number): WaveBurst {
  const inner = buildEncirclement(cx, cy, difficulty + 0.5);
  const stampede = buildStampede(cx, cy, difficulty + 0.3);
  const spawns = [
    ...inner.spawns.map((s) => ({ ...s, delayMs: s.delayMs })),
    ...stampede.spawns.map((s) => ({ ...s, delayMs: s.delayMs + 900 })),
    ...ringPositions(cx, cy, scaleCount(8, difficulty, 14), MIN_RING * 0.85).map((p, i) => ({
      ...p,
      type: 'tank' as EnemyType,
      delayMs: 1600 + i * 70,
    })),
  ];
  return {
    id: 'apocalypse',
    title: 'FLATLINE EVENT',
    subtitle: 'Maximum threat — survive',
    minDifficulty: 4,
    weight: 0.55,
    telegraphRadius: OUTER_RING + 30,
    telegraphColor: 0xff3355,
    spawns,
  };
}

function buildVortexSpin(cx: number, cy: number, difficulty: number): WaveBurst {
  const arms = 5 + Math.floor(Math.min(3, difficulty));
  const perArm = scaleCount(3, difficulty, 5);
  const spawns: WaveSpawn[] = [];
  for (let a = 0; a < arms; a++) {
    const baseAngle = (a / arms) * Math.PI * 2;
    for (let i = 0; i < perArm; i++) {
      const radius = OUTER_RING - i * 35;
      spawns.push({
        x: cx + Math.cos(baseAngle) * radius,
        y: cy + Math.sin(baseAngle) * radius,
        type: pickType(difficulty, i === 0 ? 'heavy' : 'fast'),
        delayMs: a * 90 + i * 110,
      });
    }
  }
  return {
    id: 'vortex',
    title: 'STAR VORTEX',
    subtitle: 'Spokes spinning in',
    minDifficulty: 1.75,
    weight: 0.95,
    telegraphRadius: OUTER_RING,
    telegraphColor: 0x3a86ff,
    spawns,
  };
}

function buildSkirmishLine(cx: number, cy: number, difficulty: number): WaveBurst {
  const waves = 2 + Math.floor(Math.min(2, (difficulty - 1) / 1.2));
  const spawns: WaveSpawn[] = [];
  let delay = 0;
  for (let w = 0; w < waves; w++) {
    const angle = Math.random() * Math.PI * 2;
    const count = scaleCount(8, difficulty, 14);
    linePositions(cx, cy, count, angle, 40).forEach((p, i) => {
      spawns.push({
        ...p,
        type: pickType(difficulty, w === waves - 1 ? 'ranged' : 'mixed'),
        delayMs: delay + i * 45,
      });
    });
    delay += 550;
  }
  return {
    id: 'skirmish',
    title: 'WAVE ASSAULT',
    subtitle: `${waves} sequential pushes`,
    minDifficulty: 1.55,
    weight: 1,
    spawns,
  };
}

const BUILDERS: ((cx: number, cy: number, d: number) => WaveBurst)[] = [
  buildEncirclement,
  buildPincer,
  buildCross,
  buildStampede,
  buildAmbush,
  buildSkirmishLine,
  buildVortexSpin,
  buildShooterRing,
  buildPhalanx,
  buildSpiral,
  buildDoubleRing,
  buildHammer,
  buildCollapse,
  buildChaos,
  buildApocalypse,
  buildEliteStrike,
  buildEliteVehicleEscort,
  buildEliteBladeCovenant,
  buildEliteVolatileSwarm,
  buildEliteTempoChoir,
];

/** Schedules dramatic spawn patterns as threat rises. */
export class SurvivorWaveDirector {
  private deps: SurvivorWaveDirectorDeps;
  private waveTimer = 0;
  private active = true;
  private lastWaveId = '';
  private wavesTriggered = 0;

  constructor(deps: SurvivorWaveDirectorDeps) {
    this.deps = deps;
    this.resetSchedule(deps.getDifficulty());
  }

  reset(): void {
    this.wavesTriggered = 0;
    this.lastWaveId = '';
    this.resetSchedule(this.deps.getDifficulty());
  }

  stop(): void {
    this.active = false;
  }

  private resetSchedule(difficulty: number): void {
    this.waveTimer = this.nextInterval(difficulty);
  }

  /** 50–80s base; threat above 1.0 pulls it down by 1s per level (min 35s). */
  private nextInterval(difficulty: number): number {
    const base = Phaser.Math.Between(WAVE_INTERVAL_MIN_MS, WAVE_INTERVAL_MAX_MS);
    const levelsAboveOne = Math.max(0, Math.floor(difficulty - 1));
    const reductionMs = levelsAboveOne * 1000;
    return Math.max(35000, base - reductionMs);
  }

  update(deltaMs: number): void {
    if (!this.active || !this.deps.canSpawn()) return;

    this.waveTimer -= deltaMs;
    if (this.waveTimer > 0) return;

    const difficulty = this.deps.getDifficulty();
    this.triggerWave(difficulty);
    this.waveTimer = this.nextInterval(difficulty);
  }

  private triggerWave(difficulty: number): void {
    const origin = this.deps.getPlayerPos();
    const burst = this.pickBurst(origin.x, origin.y, difficulty);
    if (!burst) return;

    this.lastWaveId = burst.id;
    this.wavesTriggered += 1;
    this.deps.onAnnounce(burst.title, burst.subtitle, burst.telegraphColor ?? 0xff006e);

    if (burst.telegraphRadius && burst.telegraphRadius > 0) {
      this.showTelegraph(origin.x, origin.y, burst.telegraphRadius, burst.telegraphColor ?? 0xff006e);
    }

    if (burst.elite && burst.rewardLabel) {
      const maxDelay = burst.spawns.reduce((m, s) => Math.max(m, s.delayMs), 0);
      this.deps.scene.time.delayedCall(maxDelay + 2500, () => {
        if (!this.active || !this.deps.canSpawn()) return;
        this.deps.onEliteReward?.(burst.rewardLabel!);
      });
    }

    const absoluteMax = 90;
    const waveHeadroom = Math.min(burst.spawns.length, 35);

    for (const spawn of burst.spawns) {
      this.deps.scene.time.delayedCall(spawn.delayMs, () => {
        if (!this.active || !this.deps.canSpawn()) return;

        const alive = this.deps.getAliveCount();
        const softCap = this.deps.getMaxAlive();
        if (alive >= absoluteMax) return;
        // Wave spawns get extra headroom above the normal soft cap.
        if (alive >= softCap + waveHeadroom) return;

        const player = this.deps.getPlayerPos();
        const x = player.x + (spawn.x - origin.x);
        const y = player.y + (spawn.y - origin.y);
        const slotAngle = Math.atan2(spawn.y - origin.y, spawn.x - origin.x);
        const slotRadius = Math.hypot(spawn.x - origin.x, spawn.y - origin.y);
        const formation = formationForWaveSlot(
          burst.id,
          { slotAngle, slotRadius, type: spawn.type },
          this.deps.getFullSmartness(),
        );
        this.deps.onSpawn({ x, y, type: spawn.type, formation, eliteRule: spawn.eliteRule });
      });
    }
  }

  private pickBurst(cx: number, cy: number, difficulty: number): WaveBurst | null {
    const eliteBonus = this.deps.getEliteChanceBonus?.() ?? 0;
    const eligible = BUILDERS.map((fn) => fn(cx, cy, difficulty)).filter((b) => {
      if (b.minDifficulty > difficulty) return false;
      if (b.id === this.lastWaveId && difficulty < 3) return false;
      return true;
    });
    if (eligible.length === 0) return buildStampede(cx, cy, difficulty);

    let total = 0;
    for (const b of eligible) {
      total += b.elite ? b.weight * (1 + eliteBonus * 2.5) : b.weight;
    }
    let roll = Math.random() * total;
    for (const b of eligible) {
      const w = b.elite ? b.weight * (1 + eliteBonus * 2.5) : b.weight;
      roll -= w;
      if (roll <= 0) return b;
    }
    return eligible[eligible.length - 1];
  }

  private showTelegraph(cx: number, cy: number, radius: number, color: number): void {
    const scene = this.deps.scene;
    const ring = scene.add
      .circle(cx, cy, radius, color, 0)
      .setStrokeStyle(3, color, 0.85)
      .setDepth(3);
    scene.tweens.add({
      targets: ring,
      alpha: { from: 0.9, to: 0 },
      scale: { from: 0.92, to: 1.06 },
      duration: 900,
      ease: 'Sine.easeOut',
      onComplete: () => ring.destroy(),
    });
    scene.cameras.main.shake(120, 0.0025 + this.deps.getDifficulty() * 0.0004);
  }
}
