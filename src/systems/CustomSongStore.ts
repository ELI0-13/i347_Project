import type { SongDefinition } from '../types';
import {
  isQuickSetupHeavyAudioBlocked,
  waitUntilQuickSetupHeavyAudioAllowed,
} from '../ui/QuickSetupSession';
import { resolvePublicAsset } from '../config/AssetBase';
import { SongRegistry } from './SongRegistry';
import {
  buildSongDefinition,
  isAllowedAudioFile,
  isAudioHttpResponse,
  isPlausibleAudioBuffer,
  slugifyFilename,
  songDefinitionToJson,
} from './songUtils';
import {
  BUNDLED_EXAMPLE_IMPORTS,
  bundledExampleToSong,
} from './bundledExampleImports';

const DB_NAME = 'flatlined_custom_songs_v1';
const DB_VERSION = 1;
const STORE_NAME = 'songs';

export interface StoredCustomSong {
  id: string;
  name: string;
  bpm: number;
  beatWindowMs: number;
  offsetMs: number;
  subdivisions: number;
  mimeType: string;
  audioData: ArrayBuffer;
}

export interface ImportSongResult {
  song: SongDefinition;
  json: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;
const blobUrls = new Map<string, string>();

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
  });
  return dbPromise;
}

function readAll(db: IDBDatabase): Promise<StoredCustomSong[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const request = store.getAll();
    request.onsuccess = () => resolve((request.result as StoredCustomSong[]) ?? []);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB read failed'));
  });
}

function readOne(db: IDBDatabase, id: string): Promise<StoredCustomSong | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const request = tx.objectStore(STORE_NAME).get(id);
    request.onsuccess = () => resolve(request.result as StoredCustomSong | undefined);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB read failed'));
  });
}

function writeSong(db: IDBDatabase, song: StoredCustomSong): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    tx.objectStore(STORE_NAME).put(song);
  });
}

function deleteSong(db: IDBDatabase, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB delete failed'));
    tx.objectStore(STORE_NAME).delete(id);
  });
}

function getAudioContext(scene: Phaser.Scene): AudioContext | null {
  const sound = scene.sound as Phaser.Sound.WebAudioSoundManager;
  return sound.context ?? null;
}

async function loadAudioIntoCache(scene: Phaser.Scene, id: string, blob: Blob): Promise<boolean> {
  const key = `song_${id}`;
  const url = URL.createObjectURL(blob);
  blobUrls.set(id, url);

  if (scene.cache.audio.exists(key)) return true;

  const ctx = getAudioContext(scene);
  if (!ctx || ctx.state === 'suspended' || scene.sound.locked) {
    return false;
  }

  const arrayBuffer = await blob.arrayBuffer();
  if (!isPlausibleAudioBuffer(arrayBuffer)) {
    return false;
  }

  const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
  scene.cache.audio.add(key, audioBuffer);
  return true;
}

function songCacheKey(id: string): string {
  return `song_${id}`;
}

export class CustomSongStore {
  private static initialized = false;

  /** Load saved imports from IndexedDB and register them for gameplay. */
  static async init(scene: Phaser.Scene, deferAudio = false): Promise<void> {
    if (this.initialized) return;

    const db = await openDb();
    const stored = await readAll(db);
    const entries = stored.map((entry) => ({
      id: entry.id,
      blob: new Blob([entry.audioData], { type: entry.mimeType || 'audio/mpeg' }),
      song: buildSongDefinition(entry.id, entry.name, entry.bpm, ''),
    }));

    for (const { id, blob, song } of entries) {
      if (deferAudio) {
        SongRegistry.register({ ...song, audioFile: '' });
        continue;
      }

      try {
        await loadAudioIntoCache(scene, id, blob);
        const url = blobUrls.get(id) ?? '';
        SongRegistry.register({ ...song, audioFile: url });
      } catch (err) {
        console.warn(`Custom song failed to load: ${song.name}`, err);
        if (scene.cache.audio.exists(songCacheKey(id))) {
          SongRegistry.register({ ...song, audioFile: blobUrls.get(id) ?? '' });
        }
      }
    }

    if (deferAudio) {
      for (const example of BUNDLED_EXAMPLE_IMPORTS) {
        const existing = stored.find((entry) => entry.id === example.id);
        const def = bundledExampleToSong(example);
        if (existing || scene.cache.audio.exists(songCacheKey(example.id))) {
          SongRegistry.register({ ...def, audioFile: blobUrls.get(example.id) ?? '' });
        } else {
          SongRegistry.register({ ...def, audioFile: '' });
        }
      }
    } else {
      await this.seedBundledExamples(scene);
    }

    this.initialized = true;
  }

  static countPendingDecodes(scene: Phaser.Scene, fileLoadKeys: ReadonlySet<string> = new Set()): number {
    let pending = 0;
    for (const song of SongRegistry.getAll()) {
      const key = songCacheKey(song.id);
      if (fileLoadKeys.has(key)) continue;
      if (!scene.cache.audio.exists(key)) pending += 1;
    }
    return pending;
  }

  /** Decode IndexedDB / bundled imports after lazy boot (menu background load). */
  static async loadDeferredAudio(
    scene: Phaser.Scene,
    onItemComplete?: () => void,
  ): Promise<void> {
    const db = await openDb();
    const stored = await readAll(db);

    for (const entry of stored) {
      await waitUntilQuickSetupHeavyAudioAllowed();
      const key = songCacheKey(entry.id);
      if (scene.cache.audio.exists(key)) {
        onItemComplete?.();
        continue;
      }
      const blob = new Blob([entry.audioData], { type: entry.mimeType || 'audio/mpeg' });
      try {
        await loadAudioIntoCache(scene, entry.id, blob);
        const song = buildSongDefinition(entry.id, entry.name, entry.bpm, '');
        SongRegistry.register({ ...song, audioFile: blobUrls.get(entry.id) ?? '' });
      } catch (err) {
        console.warn(`Deferred custom song decode failed: ${entry.name}`, err);
      } finally {
        onItemComplete?.();
      }
    }

    await this.seedBundledExamples(scene);
  }

  /** Decode imported tracks after the player unlocks audio (avoids boot-time context warnings). */
  static async decodePendingAudio(scene: Phaser.Scene): Promise<void> {
    if (this.pendingDecode) return this.pendingDecode;
    this.pendingDecode = this.decodePendingAudioInner(scene).finally(() => {
      this.pendingDecode = undefined;
    });
    return this.pendingDecode;
  }

  private static pendingDecode?: Promise<void>;

  private static async decodePendingAudioInner(scene: Phaser.Scene): Promise<void> {
    if (isQuickSetupHeavyAudioBlocked()) return;

    const ctx = getAudioContext(scene);
    if (!ctx || ctx.state === 'suspended' || scene.sound.locked) return;

    const db = await openDb();
    const stored = await readAll(db);
    for (const entry of stored) {
      await waitUntilQuickSetupHeavyAudioAllowed();
      const key = songCacheKey(entry.id);
      if (scene.cache.audio.exists(key)) continue;
      const blob = new Blob([entry.audioData], { type: entry.mimeType || 'audio/mpeg' });
      try {
        await loadAudioIntoCache(scene, entry.id, blob);
      } catch (err) {
        console.warn(`Custom song decode failed: ${entry.name}`, err);
      }
    }

    for (const example of BUNDLED_EXAMPLE_IMPORTS) {
      await waitUntilQuickSetupHeavyAudioAllowed();
      const key = songCacheKey(example.id);
      if (scene.cache.audio.exists(key)) {
        if (!SongRegistry.getAll().some((song) => song.id === example.id)) {
          const url = blobUrls.get(example.id) ?? '';
          SongRegistry.register({ ...bundledExampleToSong(example), audioFile: url });
        }
        continue;
      }

      const existing = stored.find((entry) => entry.id === example.id);
      if (existing && isPlausibleAudioBuffer(existing.audioData)) {
        const blob = new Blob([existing.audioData], { type: existing.mimeType || example.mimeType });
        try {
          await loadAudioIntoCache(scene, example.id, blob);
          const url = blobUrls.get(example.id) ?? '';
          SongRegistry.register({ ...bundledExampleToSong(example), audioFile: url });
        } catch (err) {
          console.warn(`Example import decode failed: ${example.name}`, err);
        }
      }
    }
  }

  /** (Re)install bundled example imports — restored on every launch if missing. */
  private static async seedBundledExamples(scene: Phaser.Scene): Promise<void> {
    const db = await openDb();

    for (const example of BUNDLED_EXAMPLE_IMPORTS) {
      let existing = await readOne(db, example.id);
      if (existing && !isPlausibleAudioBuffer(existing.audioData)) {
        console.warn(`Example import had invalid cached audio, re-fetching: ${example.name}`);
        await deleteSong(db, example.id);
        existing = undefined;
      }

      if (existing) {
        await this.registerBundledExample(scene, db, example, existing);
        continue;
      }

      const key = songCacheKey(example.id);
      if (scene.cache.audio.exists(key)) {
        await this.registerBundledExampleFromCache(scene, example);
        void this.fetchAndStoreBundledExample(db, example);
        continue;
      }

      await this.fetchAndStoreBundledExample(db, example, scene);
    }
  }

  private static async fetchAndStoreBundledExample(
    db: IDBDatabase,
    example: (typeof BUNDLED_EXAMPLE_IMPORTS)[number],
    scene?: Phaser.Scene,
  ): Promise<void> {
    try {
      const response = await fetch(resolvePublicAsset(example.audioFile));
      if (!response.ok || !isAudioHttpResponse(response)) {
        console.warn(`Example import missing: ${example.audioFile} (${response.status})`);
        if (scene) {
          await this.registerBundledExampleFromCache(scene, example);
        }
        return;
      }

      const audioData = await response.arrayBuffer();
      if (!isPlausibleAudioBuffer(audioData)) {
        console.warn(`Example import returned non-audio data: ${example.audioFile}`);
        if (scene) {
          await this.registerBundledExampleFromCache(scene, example);
        }
        return;
      }

      const stored: StoredCustomSong = {
        id: example.id,
        name: example.name,
        bpm: example.bpm,
        beatWindowMs: example.beatWindowMs,
        offsetMs: example.offsetMs,
        subdivisions: example.subdivisions,
        mimeType: example.mimeType,
        audioData,
      };
      await writeSong(db, stored);
      if (scene) {
        await this.registerBundledExample(scene, db, example, stored);
      }
    } catch (err) {
      console.warn(`Could not seed example import "${example.name}"`, err);
      if (scene) {
        await this.registerBundledExampleFromCache(scene, example);
      }
    }
  }

  private static async registerBundledExampleFromCache(
    scene: Phaser.Scene,
    example: (typeof BUNDLED_EXAMPLE_IMPORTS)[number],
  ): Promise<void> {
    const key = songCacheKey(example.id);
    if (!scene.cache.audio.exists(key)) return;
    SongRegistry.register({ ...bundledExampleToSong(example), audioFile: '' });
  }

  private static async registerBundledExample(
    scene: Phaser.Scene,
    db: IDBDatabase,
    example: (typeof BUNDLED_EXAMPLE_IMPORTS)[number],
    stored: StoredCustomSong,
  ): Promise<void> {
    const synced: StoredCustomSong = {
      ...stored,
      name: example.name,
      bpm: example.bpm,
      beatWindowMs: example.beatWindowMs,
      offsetMs: example.offsetMs,
      subdivisions: example.subdivisions,
    };
    if (
      synced.name !== stored.name ||
      synced.bpm !== stored.bpm ||
      synced.beatWindowMs !== stored.beatWindowMs
    ) {
      await writeSong(db, synced);
    }

    const blob = new Blob([synced.audioData], {
      type: synced.mimeType || example.mimeType,
    });
    try {
      await loadAudioIntoCache(scene, example.id, blob);
      const key = songCacheKey(example.id);
      if (scene.cache.audio.exists(key)) {
        const url = blobUrls.get(example.id) ?? '';
        SongRegistry.register({ ...bundledExampleToSong(example), audioFile: url });
      } else {
        console.warn(`Example import failed to load: ${example.name}`);
      }
    } catch (err) {
      const key = songCacheKey(example.id);
      if (scene.cache.audio.exists(key)) {
        SongRegistry.register({ ...bundledExampleToSong(example), audioFile: blobUrls.get(example.id) ?? '' });
      } else {
        console.warn(`Example import failed to load: ${example.name}`, err);
      }
    }
  }

  static getCustomSongs(): SongDefinition[] {
    return SongRegistry.getAll().filter((s) => s.custom);
  }

  static async importFile(
    scene: Phaser.Scene,
    file: File,
    bpm: number,
  ): Promise<ImportSongResult> {
    if (!isAllowedAudioFile(file)) {
      throw new Error('Use a FLAC, WAV, or MP3 file.');
    }
    if (!Number.isFinite(bpm) || bpm < 40 || bpm > 200) {
      throw new Error('BPM must be between 40 and 200.');
    }

    const slug = slugifyFilename(file.name);
    const id = `custom-${slug}-${Date.now()}`;
    const name = file.name.replace(/\.[^.]+$/, '').trim() || 'Imported Track';
    const audioData = await file.arrayBuffer();
    const beatWindowMs = buildSongDefinition(id, name, bpm, '').beatWindowMs;

    const stored: StoredCustomSong = {
      id,
      name,
      bpm: Math.round(bpm),
      beatWindowMs,
      offsetMs: 0,
      subdivisions: 1,
      mimeType: file.type || 'audio/mpeg',
      audioData,
    };

    const db = await openDb();
    await writeSong(db, stored);

    let song = buildSongDefinition(id, name, bpm, '');
    SongRegistry.register(song);

    const blob = new Blob([audioData], { type: stored.mimeType });
    try {
      await loadAudioIntoCache(scene, id, blob);
      const audioFile = blobUrls.get(id) ?? '';
      song = { ...song, audioFile };
      SongRegistry.register(song);
    } catch (err) {
      console.warn(`Imported "${name}" but audio decode failed — metronome fallback`, err);
    }

    return { song, json: songDefinitionToJson(song) };
  }

  static async remove(id: string): Promise<void> {
    const db = await openDb();
    await deleteSong(db, id);

    const url = blobUrls.get(id);
    if (url) {
      URL.revokeObjectURL(url);
      blobUrls.delete(id);
    }

    SongRegistry.unregister(id);
  }

  static async updateMetadata(id: string, name: string, bpm: number): Promise<SongDefinition> {
    if (!Number.isFinite(bpm) || bpm < 40 || bpm > 200) {
      throw new Error('BPM must be between 40 and 200.');
    }

    const trimmedName = name.trim() || 'Imported Track';
    const roundedBpm = Math.round(bpm);
    const beatWindowMs = buildSongDefinition(id, trimmedName, roundedBpm, '').beatWindowMs;

    const db = await openDb();
    const stored = await readOne(db, id);
    if (!stored) {
      throw new Error('Imported track not found.');
    }

    const updated: StoredCustomSong = {
      ...stored,
      name: trimmedName,
      bpm: roundedBpm,
      beatWindowMs,
    };
    await writeSong(db, updated);

    const existing = SongRegistry.get(id);
    const song: SongDefinition = {
      ...existing,
      name: trimmedName,
      bpm: roundedBpm,
      beatWindowMs,
      custom: true,
    };
    SongRegistry.register(song);
    return song;
  }
}
