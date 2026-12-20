import type { SongDefinition } from '../types';

const ALLOWED_EXTENSIONS = new Set(['flac', 'wav', 'mp3']);

/** Derive beat window from BPM using the same ratio as bundled tracks (~0.163 × beat interval). */
export function beatWindowMsFromBpm(bpm: number): number {
  const clamped = Math.min(200, Math.max(40, Math.round(bpm)));
  return Math.round(9780 / clamped);
}

export function slugifyFilename(name: string): string {
  return name
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'track';
}

export function isAllowedAudioFile(file: File): boolean {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ALLOWED_EXTENSIONS.has(ext)) return true;
  return file.type.startsWith('audio/');
}

/** Reject HTML error pages and empty payloads mistaken for audio. */
export function isPlausibleAudioBuffer(data: ArrayBuffer): boolean {
  if (data.byteLength < 1024) return false;
  const v = new Uint8Array(data, 0, Math.min(12, data.byteLength));
  if (v[0] === 0x3c) return false; // '<' — SPA/HTML fallback
  // fLaC
  if (v[0] === 0x66 && v[1] === 0x4c && v[2] === 0x61 && v[3] === 0x43) return true;
  // RIFF....WAVE
  if (v[0] === 0x52 && v[1] === 0x49 && v[2] === 0x46 && v[3] === 0x46) return true;
  // ID3
  if (v[0] === 0x49 && v[1] === 0x44 && v[2] === 0x33) return true;
  // MP3 frame sync
  if (v[0] === 0xff && (v[1] & 0xe0) === 0xe0) return true;
  return data.byteLength > 10_000;
}

export function isAudioHttpResponse(response: Response): boolean {
  const type = (response.headers.get('content-type') ?? '').toLowerCase();
  if (type.includes('text/html')) return false;
  if (type.startsWith('audio/')) return true;
  if (type.includes('application/octet-stream')) return true;
  return response.ok;
}

export function buildSongDefinition(
  id: string,
  name: string,
  bpm: number,
  audioFile: string,
): SongDefinition {
  return {
    id,
    name,
    bpm: Math.round(bpm),
    audioFile,
    beatWindowMs: beatWindowMsFromBpm(bpm),
    offsetMs: 0,
    subdivisions: 1,
    custom: true,
  };
}

export function songDefinitionToJson(song: SongDefinition): string {
  const { custom: _custom, durationMs, audioFile, ...rest } = song;
  const payload: Record<string, unknown> = {
    ...rest,
    audioFile: song.custom
      ? `assets/audio/${song.id}.mp3`
      : audioFile,
  };
  if (durationMs != null) payload.durationMs = durationMs;
  return JSON.stringify(payload, null, 2);
}
