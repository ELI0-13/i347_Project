/** Master-bus glue compression presets. */
export type CompressionPreset = 'bypass' | 'soft' | 'standard' | 'strong';

export const COMPRESSION_PRESET_ORDER: CompressionPreset[] = [
  'bypass',
  'soft',
  'standard',
  'strong',
];

export interface CompressionPresetParams {
  threshold: number;
  knee: number;
  ratio: number;
  attack: number;
  release: number;
  makeupLinear: number;
}

export const COMPRESSION_PRESETS: Record<
  Exclude<CompressionPreset, 'bypass'>,
  CompressionPresetParams
> = {
  soft: {
    threshold: -26,
    knee: 12,
    ratio: 2.5,
    attack: 0.015,
    release: 0.22,
    makeupLinear: 1.03,
  },
  standard: {
    threshold: -20,
    knee: 10,
    ratio: 3.5,
    attack: 0.012,
    release: 0.18,
    makeupLinear: 1.06,
  },
  strong: {
    threshold: -16,
    knee: 8,
    ratio: 5,
    attack: 0.008,
    release: 0.14,
    makeupLinear: 1.12,
  },
};

export const EQ_BAND_COUNT = 5;

export const EQ_BAND_LABELS = ['LOW', 'LOW-MID', 'MID', 'HIGH-MID', 'HIGH'] as const;

export type EqBandGains = [number, number, number, number, number];

export const DEFAULT_EQ_BAND_DB: EqBandGains = [0, 0, 0, 0, 0];

export const EQ_MIN_DB = -12;
export const EQ_MAX_DB = 12;
export const EQ_STEP_DB = 0.5;

export type EqBandRowId = 'eq_low' | 'eq_low_mid' | 'eq_mid' | 'eq_high_mid' | 'eq_high';

export const EQ_BAND_ROW_IDS: EqBandRowId[] = [
  'eq_low',
  'eq_low_mid',
  'eq_mid',
  'eq_high_mid',
  'eq_high',
];

export interface EqBandDef {
  type: BiquadFilterType;
  frequency: number;
  q: number;
  detail: string;
}

/** Personal master EQ — lowshelf + peaking bands + highshelf. */
export const EQ_BAND_DEFS: EqBandDef[] = [
  {
    type: 'lowshelf',
    frequency: 80,
    q: 0.7,
    detail: 'Sub bass & kick body (~80 Hz). ←→ in 0.5 dB steps (−12…+12).',
  },
  {
    type: 'peaking',
    frequency: 250,
    q: 1.1,
    detail: 'Low-mids & warmth (~250 Hz). ←→ in 0.5 dB steps (−12…+12).',
  },
  {
    type: 'peaking',
    frequency: 1000,
    q: 1,
    detail: 'Mids & gun presence (~1 kHz). ←→ in 0.5 dB steps (−12…+12).',
  },
  {
    type: 'peaking',
    frequency: 4000,
    q: 1,
    detail: 'Upper mids & bite (~4 kHz). ←→ in 0.5 dB steps (−12…+12).',
  },
  {
    type: 'highshelf',
    frequency: 12000,
    q: 0.7,
    detail: 'Air & cymbal shimmer (~12 kHz). ←→ in 0.5 dB steps (−12…+12).',
  },
];

export function isEqBandRow(rowId: string): rowId is EqBandRowId {
  return (EQ_BAND_ROW_IDS as string[]).includes(rowId);
}

export function eqRowIdToBandIndex(rowId: EqBandRowId): number {
  return EQ_BAND_ROW_IDS.indexOf(rowId);
}

export function formatEqBandDb(db: number): string {
  const rounded = Math.round(db * 2) / 2;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toFixed(1)} dB`;
}

export function adjustEqBandGains(
  bands: EqBandGains,
  bandIndex: number,
  delta: number,
): EqBandGains {
  const next = [...bands] as EqBandGains;
  const value = next[bandIndex] + delta * EQ_STEP_DB;
  next[bandIndex] = Math.min(EQ_MAX_DB, Math.max(EQ_MIN_DB, Math.round(value * 2) / 2));
  return next;
}

export function getEqBandDetailText(rowId: EqBandRowId): string {
  const index = eqRowIdToBandIndex(rowId);
  const def = EQ_BAND_DEFS[index];
  return def?.detail ?? 'Master EQ band. ←→ to adjust.';
}

export function getCompressionPresetLabel(preset: CompressionPreset): string {
  switch (preset) {
    case 'bypass':
      return 'BYPASS';
    case 'soft':
      return 'SOFT';
    case 'standard':
      return 'STANDARD';
    case 'strong':
      return 'STRONG';
    default:
      return 'STANDARD';
  }
}

export function cycleCompressionPreset(
  current: CompressionPreset,
  delta: number,
): CompressionPreset {
  const index = COMPRESSION_PRESET_ORDER.indexOf(current);
  const next =
    (index + delta + COMPRESSION_PRESET_ORDER.length) % COMPRESSION_PRESET_ORDER.length;
  return COMPRESSION_PRESET_ORDER[next];
}

export function getCompressionDetailText(preset: CompressionPreset): string {
  switch (preset) {
    case 'bypass':
      return 'Master glue compressor off — dry mix, no bus compression.';
    case 'soft':
      return 'Light glue — gentle leveling so music, guns, and SFX sit closer without pumping.';
    case 'standard':
      return 'Balanced glue — default bus compression for a cohesive mix.';
    case 'strong':
      return 'Heavy glue — tighter dynamics; loud peaks pull down more for a denser sound.';
    default:
      return '';
  }
}

function clampEqDb(value: number): number {
  return Math.min(EQ_MAX_DB, Math.max(EQ_MIN_DB, Math.round(value * 2) / 2));
}

export function resolveEqBandDb(value: unknown): EqBandGains {
  if (!Array.isArray(value) || value.length !== EQ_BAND_COUNT) {
    return [...DEFAULT_EQ_BAND_DB];
  }
  return value.map((band) => (typeof band === 'number' ? clampEqDb(band) : 0)) as EqBandGains;
}

function resolveCompressionPreset(value: unknown): CompressionPreset {
  if (typeof value === 'string' && (COMPRESSION_PRESET_ORDER as string[]).includes(value)) {
    return value as CompressionPreset;
  }
  return 'standard';
}

export { resolveCompressionPreset };
