import type { SongDefinition } from '../types';

import samurai from '../data/songs/samurai.json';
import cyberpsychosis from '../data/songs/cyberpsychosis.json';

// Corgi et Dead Don't Dice sont seulement en dev (example-imports)
const SONGS: SongDefinition[] = [
  samurai as SongDefinition,
  cyberpsychosis as SongDefinition,
];

export class SongRegistry {
  private static songs = new Map<string, SongDefinition>(
    SONGS.map((s) => [s.id, s]),
  );

  static get(id: string): SongDefinition {
    const song = this.songs.get(id);
    if (!song) throw new Error(`Unknown song: ${id}`);
    return song;
  }

  static getAll(): SongDefinition[] {
    return [...this.songs.values()];
  }

  /** Songs available in survivor / rogue / endless (built-in + imported). */
  static getPlayable(): SongDefinition[] {
    return this.getAll();
  }

  /** Register a new song at runtime (for mods / DLC / user imports) */
  static register(song: SongDefinition): void {
    this.songs.set(song.id, song);
  }

  static unregister(id: string): void {
    this.songs.delete(id);
  }
}
