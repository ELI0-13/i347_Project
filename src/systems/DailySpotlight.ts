import { SongRegistry } from './SongRegistry';
import type { SongDefinition } from '../types';

export interface DailySpotlightState {
  dayId: string;
  song: SongDefinition;
  label: string;
}

function dayId(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getDailySpotlight(now = new Date()): DailySpotlightState {
  const id = dayId(now);
  const songs = SongRegistry.getPlayable().filter((s) => !s.custom);
  const list = songs.length > 0 ? songs : SongRegistry.getAll();
  const song = list[hashString(id) % list.length];
  return {
    dayId: id,
    song,
    label: `TODAY · ${song.name} · ${song.bpm} BPM`,
  };
}
