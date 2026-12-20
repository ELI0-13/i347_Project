const STORAGE_KEY = 'beatdown_cosmetics_v1';

export type CosmeticTrailId = 'none' | 'neon' | 'ember' | 'ghost';
export type CosmeticCrosshairId = 'default' | 'plus' | 'ring';
export type CosmeticKillFxId = 'default' | 'spark' | 'shatter';

export interface CosmeticLoadout {
  trail: CosmeticTrailId;
  crosshair: CosmeticCrosshairId;
  killFx: CosmeticKillFxId;
  /** Player body tint 0xRRGGBB */
  playerColor: number;
  /** Crosshair idle / lock color */
  crosshairColor: number;
  /** Crosshair beat-flash / pulse color */
  crosshairPulseColor: number;
}

/** Match GameConfig COLORS.player / neonCyan / neonPink defaults. */
export const DEFAULT_COSMETIC_LOADOUT: CosmeticLoadout = {
  trail: 'none',
  crosshair: 'default',
  killFx: 'default',
  playerColor: 0xff6ec7,
  crosshairColor: 0x00f5d4,
  crosshairPulseColor: 0xff006e,
};

const TRAIL_IDS = new Set<CosmeticTrailId>(['none', 'neon', 'ember', 'ghost']);
const CROSSHAIR_IDS = new Set<CosmeticCrosshairId>(['default', 'plus', 'ring']);
const KILL_FX_IDS = new Set<CosmeticKillFxId>(['default', 'spark', 'shatter']);

export function clampByte(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function rgbToHex(r: number, g: number, b: number): number {
  return (clampByte(r) << 16) | (clampByte(g) << 8) | clampByte(b);
}

export function hexToRgb(hex: number): { r: number; g: number; b: number } {
  const h = sanitizeColor(hex, 0xffffff);
  return {
    r: (h >> 16) & 0xff,
    g: (h >> 8) & 0xff,
    b: h & 0xff,
  };
}

export function sanitizeColor(raw: unknown, fallback: number): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback & 0xffffff;
  return Math.max(0, Math.min(0xffffff, Math.floor(n))) >>> 0;
}

export function sanitizeCosmeticLoadout(raw: unknown): CosmeticLoadout {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_COSMETIC_LOADOUT };
  const obj = raw as Partial<CosmeticLoadout>;
  return {
    trail: TRAIL_IDS.has(obj.trail as CosmeticTrailId)
      ? (obj.trail as CosmeticTrailId)
      : 'none',
    crosshair: CROSSHAIR_IDS.has(obj.crosshair as CosmeticCrosshairId)
      ? (obj.crosshair as CosmeticCrosshairId)
      : 'default',
    killFx: KILL_FX_IDS.has(obj.killFx as CosmeticKillFxId)
      ? (obj.killFx as CosmeticKillFxId)
      : 'default',
    playerColor: sanitizeColor(obj.playerColor, DEFAULT_COSMETIC_LOADOUT.playerColor),
    crosshairColor: sanitizeColor(obj.crosshairColor, DEFAULT_COSMETIC_LOADOUT.crosshairColor),
    crosshairPulseColor: sanitizeColor(
      obj.crosshairPulseColor,
      DEFAULT_COSMETIC_LOADOUT.crosshairPulseColor,
    ),
  };
}

function loadLocal(): CosmeticLoadout {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_COSMETIC_LOADOUT };
    return sanitizeCosmeticLoadout(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_COSMETIC_LOADOUT };
  }
}

function persistLocal(loadout: CosmeticLoadout): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(loadout));
  } catch {
    // ignore quota / private mode
  }
}

let cache = loadLocal();
let applyingRemote = false;
const changeListeners = new Set<() => void>();

function notify(): void {
  if (applyingRemote) return;
  for (const listener of changeListeners) listener();
}

export function subscribeCosmetics(listener: () => void): () => void {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

export function getCosmeticLoadout(): CosmeticLoadout {
  return { ...cache };
}

export function getPlayerCosmeticColor(): number {
  return cache.playerColor;
}

export function getCrosshairCosmeticColors(): { primary: number; pulse: number } {
  return {
    primary: cache.crosshairColor,
    pulse: cache.crosshairPulseColor,
  };
}

export function setCosmeticLoadout(partial: Partial<CosmeticLoadout>): CosmeticLoadout {
  cache = sanitizeCosmeticLoadout({ ...cache, ...partial });
  persistLocal(cache);
  notify();
  return { ...cache };
}

/** Replace local cosmetics from account sync (login /me). */
export function replaceCosmeticLoadout(raw: unknown): CosmeticLoadout {
  applyingRemote = true;
  cache = sanitizeCosmeticLoadout(raw);
  persistLocal(cache);
  applyingRemote = false;
  for (const listener of changeListeners) listener();
  return { ...cache };
}

export function resetCosmeticLoadout(): CosmeticLoadout {
  return replaceCosmeticLoadout(DEFAULT_COSMETIC_LOADOUT);
}

export const COSMETIC_TRAILS: { id: CosmeticTrailId; label: string; hint: string }[] = [
  { id: 'none', label: 'NONE', hint: 'No movement trail' },
  { id: 'neon', label: 'NEON', hint: 'Cyan / pink afterimage' },
  { id: 'ember', label: 'EMBER', hint: 'Warm spark trail' },
  { id: 'ghost', label: 'GHOST', hint: 'Faint white fade' },
];

export const COSMETIC_CROSSHAIRS: { id: CosmeticCrosshairId; label: string; hint: string }[] = [
  { id: 'default', label: 'DEFAULT', hint: 'Classic cross + ring' },
  { id: 'plus', label: 'PLUS', hint: 'Thick plus reticle' },
  { id: 'ring', label: 'RING', hint: 'Double ring focus' },
];

export const COSMETIC_KILL_FX: { id: CosmeticKillFxId; label: string; hint: string }[] = [
  { id: 'default', label: 'DEFAULT', hint: 'Standard gore / neon burst' },
  { id: 'spark', label: 'SPARK', hint: 'Bright yellow spark burst' },
  { id: 'shatter', label: 'SHATTER', hint: 'Icy shatter shards' },
];
