import { resolvePhaserAsset, resolvePublicAsset } from '../config/AssetBase';
import { getWebAudioContext, unlockAudioGesture } from '../core/AudioUnlock';
import { SongRegistry } from './SongRegistry';

const LOAD_TIMEOUT_MS = 45_000;

export function duelSongCacheKey(songId: string): string {
  return `song_${songId}`;
}

export function isDuelSongCached(scene: Phaser.Scene, songId: string): boolean {
  return scene.cache.audio.exists(duelSongCacheKey(songId));
}

export function getDuelSongAudioFile(songId: string): string | null {
  try {
    const song = SongRegistry.get(songId);
    return song.audioFile ?? null;
  } catch {
    return null;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout:${label}`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function loadViaFetch(
  scene: Phaser.Scene,
  _songId: string,
  key: string,
  file: string,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  await unlockAudioGesture(scene);
  const ctx = getWebAudioContext(scene);
  if (!ctx || ctx.state !== 'running') {
    throw new Error('audio_context_unavailable');
  }

  const url = resolvePublicAsset(file);
  onProgress?.(0.08);

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`fetch_failed:${response.status}`);
  }

  const contentLength = Number(response.headers.get('content-length')) || 0;
  const reader = response.body?.getReader();

  let arrayBuffer: ArrayBuffer;
  if (!reader) {
    arrayBuffer = await response.arrayBuffer();
    onProgress?.(0.85);
  } else {
    const chunks: Uint8Array[] = [];
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      if (contentLength > 0) {
        onProgress?.(0.08 + 0.72 * (received / contentLength));
      }
    }
    const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    arrayBuffer = merged.buffer;
    onProgress?.(0.85);
  }

  const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
  scene.cache.audio.add(key, audioBuffer);
  onProgress?.(1);
}

/** Fallback when fetch/decode is unavailable — uses Phaser's loader. */
function loadViaPhaserLoader(
  scene: Phaser.Scene,
  songId: string,
  key: string,
  file: string,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  onProgress?.(0.05);

  return new Promise((resolve, reject) => {
    const loader = scene.load;
    let settled = false;

    const cleanup = () => {
      loader.off('complete', onComplete);
      loader.off('loaderror', onError);
    };

    const settle = (fn: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn();
    };

    const onComplete = () => {
      if (scene.cache.audio.exists(key)) {
        onProgress?.(1);
        settle(() => resolve());
      } else {
        settle(() => reject(new Error(`load_failed:${songId}`)));
      }
    };

    const onError = (fileObj: { key: string }) => {
      if (fileObj.key !== key) return;
      settle(() => reject(new Error(`load_failed:${songId}`)));
    };

    const startLoad = () => {
      loader.on('complete', onComplete);
      loader.on('loaderror', onError);
      loader.audio(key, resolvePhaserAsset(file));
      if (loader.list.size === 0) {
        onComplete();
        return;
      }
      loader.start();
    };

    if (loader.isLoading()) {
      loader.once('complete', startLoad);
      return;
    }

    startLoad();
  });
}

/** Load a single duel track into Phaser's audio cache if missing. */
export async function ensureDuelSongLoaded(
  scene: Phaser.Scene,
  songId: string,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  const key = duelSongCacheKey(songId);
  if (scene.cache.audio.exists(key)) {
    onProgress?.(1);
    return;
  }

  const file = getDuelSongAudioFile(songId);
  if (!file) {
    throw new Error(`unknown_song:${songId}`);
  }

  try {
    await withTimeout(loadViaFetch(scene, songId, key, file, onProgress), LOAD_TIMEOUT_MS, songId);
  } catch (fetchErr) {
    if (scene.cache.audio.exists(key)) {
      onProgress?.(1);
      return;
    }
    await withTimeout(
      loadViaPhaserLoader(scene, songId, key, file, onProgress),
      LOAD_TIMEOUT_MS,
      songId,
    );
    if (!scene.cache.audio.exists(key)) {
      throw fetchErr instanceof Error ? fetchErr : new Error(`load_failed:${songId}`);
    }
  }
}
