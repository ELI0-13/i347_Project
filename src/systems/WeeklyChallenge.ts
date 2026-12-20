import type { UpgradeId } from './UpgradeRegistry';
import { ALL_UPGRADE_POOL } from './UpgradeRegistry';
import { SongRegistry } from './SongRegistry';

const BAN_POOL: UpgradeId[] = [
  'auto_aim',
  'drone_turret',
  'shotgun',
  'rapid_fire',
  'seeker_rounds',
  'neon_aura',
  'mortar_beacon',
  'smg',
  'heavy_rounds',
  'xp_vortex',
];

export interface WeeklyChallengeState {
  weekId: string;
  songId: string;
  bannedUpgradeIds: UpgradeId[];
  title: string;
}

function isoWeekId(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getWeeklyChallenge(now = new Date()): WeeklyChallengeState {
  const weekId = isoWeekId(now);
  const rng = mulberry32(hashString(weekId));
  const songs = SongRegistry.getPlayable().filter((s) => !s.custom);
  const song = songs[Math.floor(rng() * songs.length)] ?? SongRegistry.getAll()[0];
  const bans: UpgradeId[] = [];
  const pool = [...BAN_POOL];
  while (bans.length < 3 && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    bans.push(pool.splice(idx, 1)[0]);
  }

  const banNames = bans
    .map((id) => ALL_UPGRADE_POOL.find((u) => u.id === id)?.name ?? id)
    .join(' · ');

  return {
    weekId,
    songId: song.id,
    bannedUpgradeIds: bans,
    title: `WEEKLY · ${song.name} · BAN ${banNames}`,
  };
}

export function isWeeklyUpgradeBanned(id: UpgradeId, challenge = getWeeklyChallenge()): boolean {
  return challenge.bannedUpgradeIds.includes(id);
}
