import {
  MORTAR_BLAST_RADIUS,
  MORTAR_FUSE_BEATS,
  MORTAR_TARGET_MAX_DIST,
  MORTAR_TARGET_MIN_DIST,
} from '../config/GameConfig';

export interface MortarPatternStrike {
  dx: number;
  dy: number;
  radius?: number;
  fuseBeats?: number;
  delayBeats?: number;
}

export interface MortarPattern {
  id: string;
  minDifficulty: number;
  weight: number;
  build: (difficulty: number) => MortarPatternStrike[];
}

const MID_DIST = (MORTAR_TARGET_MIN_DIST + MORTAR_TARGET_MAX_DIST) * 0.5;
const OUTER_DIST = MORTAR_TARGET_MAX_DIST * 0.92;
const INNER_DIST = MORTAR_TARGET_MIN_DIST * 1.15;
const CLUSTER_SPREAD = 52;
const LINE_SPACING = 68;

function polar(angle: number, dist: number): { dx: number; dy: number } {
  return { dx: Math.cos(angle) * dist, dy: Math.sin(angle) * dist };
}

function ringPoints(count: number, dist: number, rotation = 0): MortarPatternStrike[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = rotation + (i / count) * Math.PI * 2;
    return { ...polar(angle, dist) };
  });
}

export function fuseBeatsForDifficulty(difficulty: number): number {
  return Math.max(2, MORTAR_FUSE_BEATS - Math.floor(Math.max(0, difficulty - 2.5) * 0.35));
}

function withFuse(strikes: MortarPatternStrike[], difficulty: number): MortarPatternStrike[] {
  const fuse = fuseBeatsForDifficulty(difficulty);
  return strikes.map((s) => ({ fuseBeats: fuse, ...s }));
}

function solo(_difficulty: number): MortarPatternStrike[] {
  const angle = Math.random() * Math.PI * 2;
  const dist = Phaser.Math.FloatBetween(MORTAR_TARGET_MIN_DIST, MORTAR_TARGET_MAX_DIST);
  return [{ ...polar(angle, dist) }];
}

function twin(difficulty: number): MortarPatternStrike[] {
  const angle = Math.random() * Math.PI * 2;
  return withFuse([
    { ...polar(angle, MID_DIST) },
    { ...polar(angle + Math.PI, MID_DIST) },
  ], difficulty);
}

function cluster(difficulty: number): MortarPatternStrike[] {
  const anchor = polar(Math.random() * Math.PI * 2, MID_DIST);
  const offsets = [
    { dx: 0, dy: 0 },
    { dx: CLUSTER_SPREAD, dy: 0 },
    { dx: -CLUSTER_SPREAD * 0.5, dy: CLUSTER_SPREAD * 0.86 },
  ];
  return withFuse(
    offsets.map((o) => ({
      dx: anchor.dx + o.dx,
      dy: anchor.dy + o.dy,
      radius: MORTAR_BLAST_RADIUS * 0.92,
    })),
    difficulty,
  );
}

function bracket(difficulty: number): MortarPatternStrike[] {
  const forward = Math.random() * Math.PI * 2;
  const dist = MID_DIST * 1.05;
  return withFuse([
    { ...polar(forward + Math.PI / 2, dist) },
    { ...polar(forward - Math.PI / 2, dist) },
  ], difficulty);
}

function triangle(difficulty: number): MortarPatternStrike[] {
  const rotation = Math.random() * Math.PI * 2;
  return withFuse(ringPoints(3, MID_DIST, rotation), difficulty);
}

function cross(difficulty: number): MortarPatternStrike[] {
  const rotation = Math.random() * Math.PI * 2;
  const dist = MID_DIST * 1.08;
  return withFuse([
    { ...polar(rotation, dist) },
    { ...polar(rotation + Math.PI / 2, dist) },
    { ...polar(rotation + Math.PI, dist) },
    { ...polar(rotation + Math.PI * 1.5, dist) },
  ], difficulty);
}

function lineFire(difficulty: number): MortarPatternStrike[] {
  const angle = Math.random() * Math.PI * 2;
  const count = 3 + Math.min(2, Math.floor(difficulty - 4));
  const strikes: MortarPatternStrike[] = [];
  const fuse = fuseBeatsForDifficulty(difficulty);
  for (let i = 0; i < count; i++) {
    const along = (i - (count - 1) / 2) * LINE_SPACING;
    strikes.push({
      dx: Math.cos(angle) * MID_DIST + Math.cos(angle + Math.PI / 2) * along,
      dy: Math.sin(angle) * MID_DIST + Math.sin(angle + Math.PI / 2) * along,
      fuseBeats: fuse,
      delayBeats: i,
    });
  }
  return strikes;
}

function ring(difficulty: number): MortarPatternStrike[] {
  const count = 4 + Math.min(3, Math.floor(difficulty - 4.5));
  const rotation = Math.random() * Math.PI * 2;
  const fuse = fuseBeatsForDifficulty(difficulty);
  return ringPoints(count, OUTER_DIST, rotation).map((s, i) => ({
    ...s,
    fuseBeats: fuse,
    delayBeats: i % 2,
  }));
}

function spiral(difficulty: number): MortarPatternStrike[] {
  const count = 5 + Math.min(2, Math.floor(difficulty - 5));
  const fuse = fuseBeatsForDifficulty(difficulty);
  const rotation = Math.random() * Math.PI * 2;
  return Array.from({ length: count }, (_, i) => {
    const t = i / Math.max(1, count - 1);
    const dist = Phaser.Math.Linear(INNER_DIST, OUTER_DIST, t);
    const angle = rotation + t * Math.PI * 1.35;
    return {
      ...polar(angle, dist),
      fuseBeats: fuse,
      delayBeats: i,
    };
  });
}

function doubleRing(difficulty: number): MortarPatternStrike[] {
  const fuse = fuseBeatsForDifficulty(difficulty);
  const rotation = Math.random() * Math.PI * 2;
  const inner = ringPoints(4, INNER_DIST * 1.4, rotation);
  const outer = ringPoints(4 + Math.min(2, Math.floor(difficulty - 5)), OUTER_DIST, rotation + Math.PI / 4);
  return [...inner, ...outer].map((s, i) => ({
    ...s,
    fuseBeats: fuse,
    radius: MORTAR_BLAST_RADIUS * (i < inner.length ? 0.88 : 1),
    delayBeats: i < inner.length ? 0 : 1 + (i - inner.length) % 2,
  }));
}

function barrage(difficulty: number): MortarPatternStrike[] {
  const count = 5 + Math.min(3, Math.floor(difficulty - 5.5));
  const fuse = Math.max(2, fuseBeatsForDifficulty(difficulty) - 1);
  return Array.from({ length: count }, () => {
    const angle = Math.random() * Math.PI * 2;
    const dist = Phaser.Math.FloatBetween(MORTAR_TARGET_MIN_DIST, MORTAR_TARGET_MAX_DIST);
    return {
      ...polar(angle, dist),
      fuseBeats: fuse,
      delayBeats: Phaser.Math.Between(0, 3),
    };
  });
}

const PATTERNS: MortarPattern[] = [
  { id: 'solo', minDifficulty: 2.2, weight: 2.4, build: solo },
  { id: 'twin', minDifficulty: 2.6, weight: 1.4, build: twin },
  { id: 'cluster', minDifficulty: 3.0, weight: 1.35, build: cluster },
  { id: 'bracket', minDifficulty: 3.4, weight: 1.25, build: bracket },
  { id: 'triangle', minDifficulty: 3.6, weight: 1.2, build: triangle },
  { id: 'cross', minDifficulty: 4.0, weight: 1.15, build: cross },
  { id: 'line', minDifficulty: 4.3, weight: 1.1, build: lineFire },
  { id: 'ring', minDifficulty: 4.7, weight: 1.05, build: ring },
  { id: 'spiral', minDifficulty: 5.2, weight: 0.95, build: spiral },
  { id: 'double_ring', minDifficulty: 5.6, weight: 0.9, build: doubleRing },
  { id: 'barrage', minDifficulty: 5.9, weight: 0.85, build: barrage },
];

export function pickMortarPattern(
  difficulty: number,
  lastPatternId: string,
): { pattern: MortarPattern; strikes: MortarPatternStrike[] } | null {
  const eligible = PATTERNS.filter((p) => {
    if (p.minDifficulty > difficulty) return false;
    if (p.id === 'solo' && difficulty >= 4.5) return false;
    if (p.id === lastPatternId && difficulty < 4) return false;
    return true;
  });
  if (eligible.length === 0) return null;

  let total = 0;
  for (const p of eligible) {
    let w = p.weight;
    if (p.id === 'solo') w *= difficulty < 3 ? 1.5 : 0.35;
    else w *= 1 + Math.max(0, difficulty - p.minDifficulty) * 0.12;
    total += w;
  }

  let roll = Math.random() * total;
  for (const p of eligible) {
    let w = p.weight;
    if (p.id === 'solo') w *= difficulty < 3 ? 1.5 : 0.35;
    else w *= 1 + Math.max(0, difficulty - p.minDifficulty) * 0.12;
    roll -= w;
    if (roll <= 0) {
      return { pattern: p, strikes: p.build(difficulty) };
    }
  }

  const fallback = eligible[eligible.length - 1];
  return { pattern: fallback, strikes: fallback.build(difficulty) };
}
