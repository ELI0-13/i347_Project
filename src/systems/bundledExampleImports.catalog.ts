import corgiTbo from '../data/example-imports/corgi-tbo.json';
import deadDontDiceTbo from '../data/example-imports/dead-dont-dice-tbo.json';

export interface BundledExampleImport {
  id: string;
  name: string;
  bpm: number;
  audioFile: string;
  beatWindowMs: number;
  offsetMs: number;
  subdivisions: number;
  mimeType: string;
}

// Musiques de test, image dev seulement. En prod Vite charge le fichier empty.
export const BUNDLED_EXAMPLE_IMPORTS: BundledExampleImport[] = [
  {
    ...(corgiTbo as Omit<BundledExampleImport, 'mimeType'>),
    mimeType: 'audio/wav',
  },
  {
    ...(deadDontDiceTbo as Omit<BundledExampleImport, 'mimeType'>),
    mimeType: 'audio/wav',
  },
];
