import type { SongDefinition } from '../types';
import type { BundledExampleImport } from './bundledExampleImports.catalog';

export type { BundledExampleImport };
export { BUNDLED_EXAMPLE_IMPORTS } from './bundledExampleImports.catalog';

export function bundledExampleToSong(entry: BundledExampleImport): SongDefinition {
  return {
    id: entry.id,
    name: entry.name,
    bpm: entry.bpm,
    audioFile: entry.audioFile,
    beatWindowMs: entry.beatWindowMs,
    offsetMs: entry.offsetMs,
    subdivisions: entry.subdivisions,
    custom: true,
  };
}
