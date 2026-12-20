import type { UpgradeId } from './UpgradeRegistry';

/** Build identity tags for survivor level-up bias and UI. */
export type UpgradeArchetype = 'gun' | 'grenade' | 'drone' | 'rhythm' | 'mobility' | 'sustain';

const ARCHETYPE_LABEL: Record<UpgradeArchetype, string> = {
  gun: 'GUN',
  grenade: 'FRAG',
  drone: 'DRONE',
  rhythm: 'RHYTHM',
  mobility: 'MOBILITY',
  sustain: 'SUSTAIN',
};

const ARCHETYPE_BY_ID: Partial<Record<UpgradeId, UpgradeArchetype>> = {
  shotgun: 'gun',
  rapid_fire: 'rhythm',
  fleet_foot: 'mobility',
  wide_window: 'rhythm',
  pierce: 'gun',
  explosive: 'gun',
  extra_life: 'sustain',
  double_barrel: 'gun',
  turbo_bullets: 'gun',
  extended_mag: 'gun',
  vampiric: 'sustain',
  chain_kill: 'gun',
  neon_aura: 'rhythm',
  lucky_trigger: 'rhythm',
  scatter_round: 'gun',
  hunter_eye: 'gun',
  auto_aim: 'gun',
  berserk: 'mobility',
  rhythm_master: 'rhythm',
  smg: 'rhythm',
  railgun: 'rhythm',
  slow_enemies: 'rhythm',
  beat_damage: 'rhythm',
  wall_pierce: 'gun',
  frag_kit: 'grenade',
  drone_turret: 'drone',
  turret_swarm: 'drone',
  turret_follow: 'drone',
  turret_rapid: 'drone',
  scarecrow_decoy: 'drone',
  scarecrow_bulk: 'drone',
  scarecrow_wide: 'drone',
  mortar_beacon: 'drone',
  mortar_wide: 'drone',
  mortar_rapid: 'drone',
  seeker_rounds: 'gun',
  ricochet: 'gun',
  frost_bullet: 'gun',
  pulse_ring: 'rhythm',
  xp_vortex: 'sustain',
  scavenger: 'sustain',
  orb_split: 'sustain',
  thorns_pulse: 'sustain',
  beat_barrage: 'rhythm',
  overcharge: 'rhythm',
  heavy_rounds: 'gun',
  akimbo: 'gun',
  slug_rounds: 'gun',
  wave_shot: 'rhythm',
  helix_shot: 'rhythm',
  beat_step: 'rhythm',
  unlock_dash: 'mobility',
  unlock_grenade: 'grenade',
  unlock_melee: 'mobility',
  miss_recovery: 'rhythm',
  dash_striker: 'mobility',
  dash_ghost: 'mobility',
  dash_blink: 'mobility',
  dash_sonic: 'mobility',
  dash_slash: 'mobility',
  grenade_cluster: 'grenade',
  grenade_napalm: 'grenade',
  grenade_salvo: 'grenade',
  grenade_core: 'grenade',
  melee_reach: 'mobility',
  melee_fury: 'mobility',
  rail_beam: 'rhythm',
  rail_capacitor: 'rhythm',
  rail_ion: 'rhythm',
  rail_fork: 'rhythm',
};

/** Synergy blurbs shown on the level-up panel. */
const SYNERGY_HINTS: Partial<Record<UpgradeId, string>> = {
  shotgun: 'Synergy: SCATTER, SLUG, HEAVY',
  scatter_round: 'Synergy: SHOTGUN, DOUBLE BARREL',
  pierce: 'Synergy: RICOCHET, SEEKERS, HEAVY',
  explosive: 'Synergy: CLUSTER, SHAPED CHARGE',
  unlock_grenade: 'Unlocks FRAG tree',
  unlock_dash: 'Unlocks DASH tree',
  unlock_melee: 'Unlocks MELEE tree · Hotline cleave',
  drone_turret: 'Unlocks DRONE tree',
  scarecrow_decoy: 'Unlocks DECOY tree',
  mortar_beacon: 'Unlocks ALLY MORTAR tree',
  smg: 'Synergy: MISS RECOVERY, WIDE WINDOW',
  railgun: 'Unlocks RAIL tree · Synergy: HEAVY, PIERCE, CAPACITOR',
  rail_beam: 'Synergy: FORKED RAIL, ION WAKE',
  rail_capacitor: 'Synergy: RAILGUN charge scaling',
  rail_ion: 'Synergy: COHERENT BEAM, HEAVY',
  rail_fork: 'Synergy: COHERENT BEAM, CAPACITOR',
  lucky_trigger: 'Synergy: SMG, RAILGUN',
  miss_recovery: 'Synergy: SMG, RHYTHM MASTER',
  pulse_ring: 'Synergy: NEON AURA, BARRAGE',
  neon_aura: 'Synergy: PULSE RING, THORNS',
  seeker_rounds: 'Synergy: HUNTER, GOD EYE',
  rapid_fire: 'Synergy: SMG, OVERCHARGE',
  xp_vortex: 'Synergy: ORB SPLIT, SCAVENGER',
  frag_kit: 'Synergy: CLUSTER, SALVO, NAPALM',
  dash_striker: 'Synergy: DASH SLASH, BLINK',
  overcharge: 'Synergy: BEAT FORCE, LUCKY',
  melee_fury: 'Synergy: MELEE REACH, BERSERK',
};

export function getUpgradeArchetype(id: UpgradeId): UpgradeArchetype {
  return ARCHETYPE_BY_ID[id] ?? 'gun';
}

export function getArchetypeLabel(archetype: UpgradeArchetype): string {
  return ARCHETYPE_LABEL[archetype];
}

export function getUpgradeSynergyHint(id: UpgradeId): string | null {
  return SYNERGY_HINTS[id] ?? null;
}

/** Dominant archetype from owned upgrades (levels > 0). */
export function dominantArchetype(
  getLevel: (id: UpgradeId) => number,
): UpgradeArchetype | null {
  const scores: Record<UpgradeArchetype, number> = {
    gun: 0,
    grenade: 0,
    drone: 0,
    rhythm: 0,
    mobility: 0,
    sustain: 0,
  };

  for (const [id, archetype] of Object.entries(ARCHETYPE_BY_ID) as [UpgradeId, UpgradeArchetype][]) {
    const lv = getLevel(id);
    if (lv > 0) scores[archetype] += lv;
  }

  let best: UpgradeArchetype | null = null;
  let bestScore = 0;
  for (const [archetype, score] of Object.entries(scores) as [UpgradeArchetype, number][]) {
    if (score > bestScore) {
      best = archetype;
      bestScore = score;
    }
  }
  return bestScore >= 3 ? best : null;
}

/**
 * Late-run bias: after player level 6, weight matching the dominant archetype higher.
 * Unlocks stay neutral so starting kits still appear.
 */
export function archetypePickWeight(
  id: UpgradeId,
  playerLevel: number,
  getLevel: (id: UpgradeId) => number,
): number {
  if (playerLevel < 6) return 1;
  const dominant = dominantArchetype(getLevel);
  if (!dominant) return 1;
  const archetype = getUpgradeArchetype(id);
  if (archetype === dominant) return 2.35;
  // Softly suppress opposite piles so builds cohere
  if (
    (dominant === 'gun' && archetype === 'drone') ||
    (dominant === 'drone' && archetype === 'gun') ||
    (dominant === 'grenade' && archetype === 'rhythm') ||
    (dominant === 'rhythm' && archetype === 'grenade')
  ) {
    return 0.55;
  }
  return 0.85;
}

export function formatArchetypeChip(id: UpgradeId): string {
  return getArchetypeLabel(getUpgradeArchetype(id));
}
