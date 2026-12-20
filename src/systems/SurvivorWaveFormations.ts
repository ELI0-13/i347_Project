import type { EnemyType } from '../types';

export type WaveFormationMode =
  | 'ring_hold'
  | 'ring_inward'
  | 'charge'
  | 'line_advance'
  | 'hold';

export interface WaveFormationConfig {
  mode: WaveFormationMode;
  /** Slot angle around the player (radians). */
  angle: number;
  /** Starting orbit radius from the player. */
  radius: number;
  /** Pixels per second the orbit tightens (ring modes). */
  radiusShrink?: number;
  minRadius?: number;
  /** Fixed advance bearing for line/stampede rows. */
  advanceAngle?: number;
  durationMs: number;
  fullSmartness: number;
}

export interface WaveSpawnRequest {
  x: number;
  y: number;
  type: EnemyType;
  delayMs: number;
  /** Angle on the pattern ring (radians). */
  slotAngle: number;
  /** Distance from wave origin for this slot. */
  slotRadius: number;
}

const FORMATION_DURATION_MS = 10000;

export function waveSpawnFromPoint(
  x: number,
  y: number,
  originX: number,
  originY: number,
  type: EnemyType,
  delayMs: number,
): WaveSpawnRequest {
  const dx = x - originX;
  const dy = y - originY;
  return {
    x,
    y,
    type,
    delayMs,
    slotAngle: Math.atan2(dy, dx),
    slotRadius: Math.hypot(dx, dy),
  };
}

export function formationForWaveSlot(
  waveId: string,
  slot: Pick<WaveSpawnRequest, 'slotAngle' | 'slotRadius' | 'type'>,
  fullSmartness: number,
): WaveFormationConfig {
  const base = {
    angle: slot.slotAngle,
    radius: slot.slotRadius,
    durationMs: FORMATION_DURATION_MS,
    fullSmartness,
  };

  switch (waveId) {
    case 'encirclement':
      return {
        ...base,
        mode: 'ring_hold',
        radiusShrink: 14,
        minRadius: 130,
      };
    case 'shooter_ring':
      return {
        ...base,
        mode: 'ring_hold',
        radiusShrink: 20,
        minRadius: 155,
      };
    case 'double_ring':
      return {
        ...base,
        mode: 'ring_hold',
        radiusShrink: slot.slotRadius > 400 ? 16 : 22,
        minRadius: slot.slotRadius > 400 ? 200 : 120,
      };
    case 'collapse':
    case 'spiral':
      return {
        ...base,
        mode: 'ring_inward',
        radiusShrink: 32,
        minRadius: 70,
      };
    case 'pincer':
      return {
        ...base,
        mode: 'ring_hold',
        radiusShrink: 10,
        minRadius: 210,
      };
    case 'vortex':
      return {
        ...base,
        mode: 'ring_inward',
        radiusShrink: 24,
        minRadius: 90,
      };
    case 'stampede':
      return {
        ...base,
        mode: 'charge',
        durationMs: 7000,
        advanceAngle: slot.slotAngle + Math.PI,
      };
    case 'hammer':
      if (slot.type === 'tank') {
        return {
          ...base,
          mode: 'line_advance',
          advanceAngle: slot.slotAngle,
          durationMs: 8000,
        };
      }
      return {
        ...base,
        mode: 'charge',
        durationMs: 7500,
        advanceAngle: slot.slotAngle + Math.PI,
      };
    case 'cross':
    case 'skirmish':
    case 'phalanx':
      if (slot.type === 'tank' || slot.type === 'chase') {
        return {
          ...base,
          mode: 'line_advance',
          advanceAngle: slot.slotAngle,
          durationMs: 9000,
        };
      }
      if (slot.type === 'shooter') {
        return {
          ...base,
          mode: 'hold',
          durationMs: 8500,
        };
      }
      return {
        ...base,
        mode: 'line_advance',
        advanceAngle: slot.slotAngle,
        durationMs: 8000,
      };
    case 'ambush':
      return {
        ...base,
        mode: slot.type === 'shooter' ? 'hold' : 'charge',
        durationMs: 6500,
        advanceAngle: slot.slotAngle + Math.PI,
      };
    case 'chaos':
      return {
        ...base,
        mode: 'charge',
        durationMs: 5000,
        advanceAngle: slot.slotAngle + Math.PI,
      };
    case 'apocalypse':
      if (slot.type === 'tank') {
        return {
          ...base,
          mode: 'ring_inward',
          radiusShrink: 18,
          minRadius: 100,
          durationMs: 11000,
        };
      }
      return {
        ...base,
        mode: slot.slotRadius > 350 ? 'ring_hold' : 'charge',
        radiusShrink: 15,
        minRadius: 125,
        durationMs: 10000,
        advanceAngle: slot.slotAngle + Math.PI,
      };
    default:
      return {
        ...base,
        mode: 'ring_hold',
        radiusShrink: 12,
        minRadius: 150,
      };
  }
}
