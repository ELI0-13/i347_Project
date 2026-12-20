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

export const BUNDLED_EXAMPLE_IMPORTS: BundledExampleImport[] = [];
