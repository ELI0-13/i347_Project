import type { GameSettings } from './GameSettings';
import { loadSettings } from './GameSettings';

/** How long ground blood stays before fading — performance vs. persistence. */
export type GoreLifespan = 'short' | 'standard' | 'long' | 'permanent';

export const GORE_LIFESPAN_ORDER: GoreLifespan[] = ['short', 'standard', 'long', 'permanent'];

export interface GoreLifespanPreset {
  label: string;
  maxPools: number;
  poolHoldMs: [number, number];
  trailHoldMs: [number, number];
  poolFadeMs: number;
  trailFadeMs: number;
  evictionFadeMs: number;
}

export const GORE_LIFESPAN_PRESETS: Record<GoreLifespan, GoreLifespanPreset> = {
  short: {
    label: 'LOW',
    maxPools: 45,
    poolHoldMs: [6000, 10000],
    trailHoldMs: [4000, 7000],
    poolFadeMs: 1800,
    trailFadeMs: 1400,
    evictionFadeMs: 1200,
  },
  standard: {
    label: 'STD',
    maxPools: 90,
    poolHoldMs: [14000, 24000],
    trailHoldMs: [9000, 15000],
    poolFadeMs: 3200,
    trailFadeMs: 2400,
    evictionFadeMs: 1600,
  },
  long: {
    label: 'LONG',
    maxPools: 140,
    poolHoldMs: [28000, 45000],
    trailHoldMs: [18000, 28000],
    poolFadeMs: 4800,
    trailFadeMs: 3600,
    evictionFadeMs: 2000,
  },
  permanent: {
    label: 'NEVER',
    maxPools: 200,
    poolHoldMs: [0, 0],
    trailHoldMs: [0, 0],
    poolFadeMs: 3200,
    trailFadeMs: 2400,
    evictionFadeMs: 2200,
  },
};

export function resolveGoreLifespan(value: unknown): GoreLifespan {
  if (typeof value === 'string' && (GORE_LIFESPAN_ORDER as string[]).includes(value)) {
    return value as GoreLifespan;
  }
  return 'standard';
}

export function getGoreLifespan(settings?: GameSettings): GoreLifespan {
  return (settings ?? loadSettings()).goreLifespan;
}

export function getGoreLifespanPreset(lifespan?: GoreLifespan): GoreLifespanPreset {
  return GORE_LIFESPAN_PRESETS[lifespan ?? getGoreLifespan()];
}

export function getGoreLifespanLabel(lifespan: GoreLifespan): string {
  return GORE_LIFESPAN_PRESETS[lifespan].label;
}

export function cycleGoreLifespan(current: GoreLifespan, delta: number): GoreLifespan {
  const idx = GORE_LIFESPAN_ORDER.indexOf(current);
  const next = (idx + delta) % GORE_LIFESPAN_ORDER.length;
  return GORE_LIFESPAN_ORDER[(next + GORE_LIFESPAN_ORDER.length) % GORE_LIFESPAN_ORDER.length];
}

export function getGoreLifespanDetailText(lifespan: GoreLifespan): string {
  const preset = GORE_LIFESPAN_PRESETS[lifespan];
  switch (lifespan) {
    case 'short':
      return `Faster fade & fewer stains (max ${preset.maxPools}) — best for low-end GPUs. ←→ to cycle.`;
    case 'standard':
      return `Default blood persistence (max ${preset.maxPools}). ←→ to cycle.`;
    case 'long':
      return `Blood lingers longer (max ${preset.maxPools}). ←→ to cycle.`;
    case 'permanent':
      return `Stains never auto-fade — only removed when over cap (${preset.maxPools}), with a fade-out. ←→ to cycle.`;
    default:
      return '←→ to cycle blood stain lifespan.';
  }
}
