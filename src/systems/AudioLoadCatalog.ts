import {
  GUN_SOUND_PACK_ASSETS,
  GUN_SOUND_PACK_ORDER,
  type GunSoundPack,
  isSampledGunSoundPack,
} from '../config/GunSfx';
import type { GameSettings } from '../core/GameSettings';
import type { SongDefinition } from '../types';
import { BUNDLED_EXAMPLE_IMPORTS } from './bundledExampleImports';
import { SongRegistry } from './SongRegistry';

export interface AudioFileLoad {
  key: string;
  file: string;
}

const CORE_MISC_SFX: AudioFileLoad[] = [
  { key: 'sfx_gun_reload', file: 'assets/audio/Gun/reload.flac' },
  { key: 'sfx_gun_jammed', file: 'assets/audio/Gun/jammed.flac' },
  { key: 'sfx_misc_chenipan', file: 'assets/audio/Misc/chenipan.flac' },
  { key: 'sfx_misc_cheers', file: 'assets/audio/Misc/Cheers.flac' },
  { key: 'sfx_misc_clap', file: 'assets/audio/Misc/Clap.wav' },
  { key: 'sfx_misc_grunt', file: 'assets/audio/Misc/grunt.wav' },
  { key: 'sfx_misc_horn', file: 'assets/audio/Misc/horn.flac' },
];

const ESSENTIAL_MISC_KEYS = new Set(['sfx_gun_reload', 'sfx_gun_jammed', 'sfx_misc_grunt']);

export function getGunPackLoads(pack: GunSoundPack): AudioFileLoad[] {
  if (!isSampledGunSoundPack(pack)) return [];
  const assets = GUN_SOUND_PACK_ASSETS[pack as Exclude<GunSoundPack, 'retro'>];
  return [
    { key: assets.good.key, file: assets.good.file },
    { key: assets.perfect.key, file: assets.perfect.file },
  ];
}

export function getAllGunPackLoads(): AudioFileLoad[] {
  const loads: AudioFileLoad[] = [];
  for (const pack of GUN_SOUND_PACK_ORDER) {
    loads.push(...getGunPackLoads(pack));
  }
  return dedupeByKey(loads);
}

export function getBuiltInSongLoads(): AudioFileLoad[] {
  return SongRegistry.getAll()
    .filter((song) => !song.custom && song.audioFile)
    .map((song) => ({ key: `song_${song.id}`, file: song.audioFile }));
}

/** First built-in track preloaded during lazy boot — menu ambience should use this. */
export function getMenuBootSongId(): string | null {
  const builtIn = getBuiltInSongLoads();
  if (builtIn.length === 0) return null;
  return builtIn[0].key.replace(/^song_/, '');
}

/** Pick a song that already exists in Phaser's audio cache (prefers built-in boot order). */
export function findCachedMenuSong(scene: Phaser.Scene): SongDefinition | null {
  for (const load of getBuiltInSongLoads()) {
    if (!scene.cache.audio.exists(load.key)) continue;
    const id = load.key.replace(/^song_/, '');
    try {
      return SongRegistry.get(id);
    } catch {
      // skip unknown registry entry
    }
  }

  for (const song of SongRegistry.getAll()) {
    if (scene.cache.audio.exists(`song_${song.id}`)) {
      return song;
    }
  }

  return null;
}

/** Random cached track for menu ambience once the full library is available. */
export function pickRandomCachedMenuSong(scene: Phaser.Scene): SongDefinition | null {
  const playable = SongRegistry.getAll().filter((song) =>
    scene.cache.audio.exists(`song_${song.id}`),
  );
  if (playable.length === 0) return null;
  return Phaser.Utils.Array.GetRandom(playable);
}

export function getBundledExampleFileLoads(): AudioFileLoad[] {
  return BUNDLED_EXAMPLE_IMPORTS.map((example) => ({
    key: `song_${example.id}`,
    file: example.audioFile,
  }));
}

/** Smallest set needed for title → menu → one menu track → basic combat SFX. */
export function getBootEssentialLoads(settings: GameSettings): AudioFileLoad[] {
  const loads: AudioFileLoad[] = [
    ...CORE_MISC_SFX.filter((item) => ESSENTIAL_MISC_KEYS.has(item.key)),
    ...getGunPackLoads(settings.gunSoundPack),
  ];

  const builtIn = getBuiltInSongLoads();
  if (builtIn[0]) {
    loads.push(builtIn[0]);
  }

  return dedupeByKey(loads);
}

export function getAllAudioFileLoads(_settings: GameSettings): AudioFileLoad[] {
  return dedupeByKey([
    ...CORE_MISC_SFX,
    ...getAllGunPackLoads(),
    ...getBuiltInSongLoads(),
    ...getBundledExampleFileLoads(),
  ]);
}

export function getPendingFileLoads(scene: Phaser.Scene, settings: GameSettings): AudioFileLoad[] {
  return getAllAudioFileLoads(settings).filter((item) => !scene.cache.audio.exists(item.key));
}

function dedupeByKey(loads: AudioFileLoad[]): AudioFileLoad[] {
  const seen = new Set<string>();
  const out: AudioFileLoad[] = [];
  for (const item of loads) {
    if (seen.has(item.key)) continue;
    seen.add(item.key);
    out.push(item);
  }
  return out;
}
