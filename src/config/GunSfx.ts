export type GunSoundPack = 'retro' | 'gun' | 'masuta' | 'synthwave' | 'kshmr' | 'lili';

export const GUN_SOUND_PACK_ORDER: GunSoundPack[] = [
  'retro',
  'gun',
  'masuta',
  'synthwave',
  'kshmr',
  'lili',
];

export const GUN_SOUND_PACK_LABELS: Record<GunSoundPack, string> = {
  retro: 'RETRO',
  gun: 'GUN',
  masuta: 'MASUTA',
  synthwave: 'SYNTHWAVE',
  kshmr: 'KSHMR',
  lili: 'LILI',
};

export interface GunSfxAssetPair {
  good: { key: string; file: string };
  perfect: { key: string; file: string };
}

export const GUN_SOUND_PACK_ASSETS: Record<Exclude<GunSoundPack, 'retro'>, GunSfxAssetPair> = {
  gun: {
    good: { key: 'sfx_gun_good', file: 'assets/audio/Gun/good_gun.mp3' },
    perfect: { key: 'sfx_gun_perfect', file: 'assets/audio/Gun/perfect_gun.mp3' },
  },
  masuta: {
    good: { key: 'sfx_gun_masuta_good', file: 'assets/audio/Gun/Masuta/Masuta_GOOD.flac' },
    perfect: { key: 'sfx_gun_masuta_perfect', file: 'assets/audio/Gun/Masuta/Masuta_Perfect.flac' },
  },
  synthwave: {
    good: { key: 'sfx_gun_synthwave_good', file: 'assets/audio/Gun/Synthwave/Synthwave_GOOD.wav' },
    perfect: { key: 'sfx_gun_synthwave_perfect', file: 'assets/audio/Gun/Synthwave/Synthwave_Perfect.wav' },
  },
  kshmr: {
    good: { key: 'sfx_gun_kshmr_good', file: 'assets/audio/Gun/KSHMR/KSHMR_GOOD.wav' },
    perfect: { key: 'sfx_gun_kshmr_perfect', file: 'assets/audio/Gun/KSHMR/KSHMR_HIGH.wav' },
  },
  lili: {
    good: { key: 'sfx_gun_lili_good', file: 'assets/audio/Gun/Lili/Lili_GOOD.flac' },
    perfect: { key: 'sfx_gun_lili_perfect', file: 'assets/audio/Gun/Lili/Lili_Perfect.flac' },
  },
};

export function isSampledGunSoundPack(pack: GunSoundPack): boolean {
  return pack !== 'retro';
}

export function getGunSoundPackLabel(pack: GunSoundPack): string {
  return GUN_SOUND_PACK_LABELS[pack];
}

export function cycleGunSoundPack(current: GunSoundPack, delta: number): GunSoundPack {
  const index = GUN_SOUND_PACK_ORDER.indexOf(current);
  const base = index >= 0 ? index : 0;
  const next =
    (base + delta + GUN_SOUND_PACK_ORDER.length * 8) % GUN_SOUND_PACK_ORDER.length;
  return GUN_SOUND_PACK_ORDER[next];
}

export function getGunSfxKeys(
  pack: GunSoundPack,
): { good: string; perfect: string } | null {
  if (pack === 'retro') return null;
  const assets = GUN_SOUND_PACK_ASSETS[pack];
  return { good: assets.good.key, perfect: assets.perfect.key };
}

/** Per-pack loudness tweak for sampled gun hits (Lili samples run quiet). */
export function getGunSfxVolumeScale(pack: GunSoundPack): number {
  return pack === 'lili' ? 1.65 : 1;
}

export function getAllGunSfxLoads(): Array<{ key: string; file: string }> {
  const loads: Array<{ key: string; file: string }> = [];
  for (const pack of GUN_SOUND_PACK_ORDER) {
    if (pack === 'retro') continue;
    const assets = GUN_SOUND_PACK_ASSETS[pack];
    loads.push(assets.good, assets.perfect);
  }
  return loads;
}
