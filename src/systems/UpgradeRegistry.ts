import { archetypePickWeight } from './UpgradeArchetypes';

export type UpgradeId =
  | 'shotgun'
  | 'rapid_fire'
  | 'fleet_foot'
  | 'wide_window'
  | 'pierce'
  | 'explosive'
  | 'extra_life'
  | 'double_barrel'
  | 'turbo_bullets'
  | 'extended_mag'
  | 'vampiric'
  | 'chain_kill'
  | 'neon_aura'
  | 'lucky_trigger'
  | 'scatter_round'
  | 'hunter_eye'
  | 'auto_aim'
  | 'berserk'
  | 'rhythm_master'
  | 'smg'
  | 'railgun'
  | 'slow_enemies'
  | 'beat_damage'
  | 'wall_pierce'
  | 'frag_kit'
  | 'drone_turret'
  | 'turret_swarm'
  | 'turret_follow'
  | 'turret_rapid'
  | 'scarecrow_decoy'
  | 'scarecrow_bulk'
  | 'scarecrow_wide'
  | 'mortar_beacon'
  | 'mortar_wide'
  | 'mortar_rapid'
  | 'seeker_rounds'
  | 'ricochet'
  | 'frost_bullet'
  | 'pulse_ring'
  | 'xp_vortex'
  | 'scavenger'
  | 'orb_split'
  | 'thorns_pulse'
  | 'beat_barrage'
  | 'overcharge'
  | 'heavy_rounds'
  | 'akimbo'
  | 'slug_rounds'
  | 'wave_shot'
  | 'helix_shot'
  | 'beat_step'
  | 'unlock_dash'
  | 'unlock_grenade'
  | 'unlock_melee'
  | 'miss_recovery'
  | 'dash_striker'
  | 'dash_ghost'
  | 'dash_blink'
  | 'dash_sonic'
  | 'dash_slash'
  | 'grenade_cluster'
  | 'grenade_napalm'
  | 'grenade_salvo'
  | 'grenade_core'
  | 'melee_reach'
  | 'melee_fury'
  | 'rail_beam'
  | 'rail_capacitor'
  | 'rail_ion'
  | 'rail_fork';

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  description: string;
  maxLevel: number;
  color: number;
  /** Only offered in survivor mode level-ups */
  survivorOnly?: boolean;
  /** Omitted from survivor picks — arena has no walls */
  requiresWalls?: boolean;
}

export const UPGRADE_POOL: UpgradeDefinition[] = [
  { id: 'shotgun', name: 'SHOTGUN', description: '+3 pellets per level, wider spread', maxLevel: 4, color: 0xff6600 },
  { id: 'rapid_fire', name: 'NIGHTCORE', description: 'Perfect: tempo burst · with RAILGUN, hold auto-pulses', maxLevel: 2, color: 0xffee00 },
  { id: 'fleet_foot', name: 'FLEET FOOT', description: '+15% move speed', maxLevel: 5, color: 0x00f5d4 },
  { id: 'wide_window', name: 'WIDE WINDOW', description: '+18ms beat timing', maxLevel: 4, color: 0x00ff88 },
  { id: 'pierce', name: 'PIERCE', description: '+1 pierce per level', maxLevel: 3, color: 0xaa00ff },
  { id: 'explosive', name: 'EXPLOSIVE', description: '+48px splash radius per level', maxLevel: 3, color: 0xff2244 },
  { id: 'extra_life', name: 'EXTRA LIFE', description: '+1 max HP per level', maxLevel: 3, color: 0xff6ec7 },
  { id: 'double_barrel', name: 'DOUBLE BARREL', description: '+1 parallel shot per level', maxLevel: 3, color: 0xffaa00 },
  { id: 'akimbo', name: 'AKIMBO', description: 'Mirror volley fires behind you', maxLevel: 3, color: 0xff88cc },
  { id: 'turbo_bullets', name: 'TURBO', description: '+25% bullet speed per level', maxLevel: 4, color: 0x00f0ff },
  { id: 'extended_mag', name: 'LONG SHOT', description: 'Bullets travel farther per level', maxLevel: 3, color: 0x888899 },
  { id: 'heavy_rounds', name: 'HEAVY ROUND', description: 'All bullets deal +100% damage per level', maxLevel: 3, color: 0xff4400 },
  { id: 'vampiric', name: 'VAMPiric', description: 'Heal 1 HP every 10 kills when hurt (60s CD)', maxLevel: 2, color: 0xcc0044 },
  { id: 'chain_kill', name: 'CHAIN', description: '+1 chain target radius per level', maxLevel: 3, color: 0xffea00 },
  { id: 'neon_aura', name: 'NEON AURA', description: '1 dmg/beat to foes inside aura ring', maxLevel: 3, color: 0xff006e },
  { id: 'lucky_trigger', name: 'LUCKY', description: 'Bigger perfect window per level', maxLevel: 3, color: 0x00ff88 },
  { id: 'scatter_round', name: 'SCATTER', description: '+1 random pellet per level', maxLevel: 4, color: 0xff8800 },
  { id: 'hunter_eye', name: 'HUNTER', description: 'Gentle homing — bullets drift toward foes', maxLevel: 2, color: 0x00ccff },
  { id: 'auto_aim', name: 'GOD EYE', description: 'Lv1: aim lock · Lv2: auto GOOD · Lv3: auto PERFECT', maxLevel: 3, color: 0xff66cc },
  { id: 'berserk', name: 'BERSERK', description: 'Faster when wounded', maxLevel: 2, color: 0xff3355 },
  { id: 'rhythm_master', name: 'RHYTHM MASTER', description: 'GOOD hits pierce 1', maxLevel: 1, color: 0xffee00 },
  { id: 'smg', name: 'SMG', description: 'Half-beat fire — tighter timing, −1 miss before jam', maxLevel: 1, color: 0xff88aa },
  {
    id: 'railgun',
    name: 'RAILGUN',
    description: 'Hold to charge bars, release on-beat — unlocks RAIL upgrades',
    maxLevel: 1,
    color: 0x88ccff,
  },
  { id: 'slow_enemies', name: 'TIME WARP', description: 'Enemies move slower', maxLevel: 3, color: 0x8899ff },
  { id: 'beat_damage', name: 'BEAT FORCE', description: '+damage on PERFECT', maxLevel: 3, color: 0xff006e },
  {
    id: 'wall_pierce',
    name: 'PHASE SHOT',
    description: 'Bullets pass through walls',
    maxLevel: 1,
    color: 0x66ddff,
    requiresWalls: true,
  },
];

/** One-time unlocks — reserved in survivor level-up picks until taken */
export const UNLOCK_UPGRADE_POOL: UpgradeDefinition[] = [
  { id: 'unlock_dash', name: 'UNLOCK DASH', description: 'SPACE — blink dodge with i-frames', maxLevel: 1, color: 0x00f5d4 },
  { id: 'unlock_grenade', name: 'UNLOCK FRAG', description: 'RMB — rhythm-synced grenade', maxLevel: 1, color: 0x88ff44 },
  { id: 'unlock_melee', name: 'UNLOCK BLADE', description: 'F — Hotline melee; on-tempo swings deflect bullets', maxLevel: 1, color: 0xff6ec7 },
];

export const DASH_UPGRADE_POOL: UpgradeDefinition[] = [
  { id: 'dash_striker', name: 'DASH STRIKE', description: 'Dash through foes for damage', maxLevel: 3, color: 0xff4466 },
  { id: 'dash_ghost', name: 'GHOST STEP', description: '+i-frames after dash ends', maxLevel: 3, color: 0xaaccff },
  { id: 'dash_blink', name: 'BLINK', description: '-20% dash cooldown per level', maxLevel: 3, color: 0x00f5d4 },
  { id: 'dash_sonic', name: 'SONIC DASH', description: '+20% dash speed per level', maxLevel: 3, color: 0x66ffff },
  { id: 'dash_slash', name: 'DASH SLASH', description: 'Radial burst when dash ends', maxLevel: 2, color: 0xffaa00 },
];

export const MELEE_UPGRADE_POOL: UpgradeDefinition[] = [
  { id: 'melee_reach', name: 'LONG BLADE', description: '+18% melee range per level', maxLevel: 3, color: 0xff6ec7, survivorOnly: true },
  { id: 'melee_fury', name: 'FURY', description: '+1 melee damage per level', maxLevel: 3, color: 0xff4488, survivorOnly: true },
];

/** Railgun follow-ups — only offered after RAILGUN is owned (survivor). */
export const RAILGUN_UPGRADE_POOL: UpgradeDefinition[] = [
  {
    id: 'rail_beam',
    name: 'COHERENT BEAM',
    description: 'Rail shots become lasers — length/thickness scale with range & size %',
    maxLevel: 1,
    color: 0xa8e7ff,
    survivorOnly: true,
  },
  {
    id: 'rail_capacitor',
    name: 'CAPACITOR',
    description: '+1 max charge bar per level (hold longer for more power)',
    maxLevel: 2,
    color: 0x66ccff,
    survivorOnly: true,
  },
  {
    id: 'rail_ion',
    name: 'ION WAKE',
    description: 'Charged rails leave a burning ion corridor',
    maxLevel: 2,
    color: 0x44aaff,
    survivorOnly: true,
  },
  {
    id: 'rail_fork',
    name: 'FORKED RAIL',
    description: 'At 2+ bars: split rails · at 3+: triple fork',
    maxLevel: 1,
    color: 0x88ddff,
    survivorOnly: true,
  },
];

export const GRENADE_UPGRADE_POOL: UpgradeDefinition[] = [
  { id: 'frag_kit', name: 'FRAG KIT', description: '-1 beat grenade CD, +14 blast radius', maxLevel: 4, color: 0x88ff44 },
  { id: 'grenade_cluster', name: 'CLUSTER', description: '+1 satellite blast per level', maxLevel: 2, color: 0xff8800 },
  { id: 'grenade_napalm', name: 'NAPALM', description: 'Blast slows enemies 1 beat', maxLevel: 2, color: 0xff4400 },
  { id: 'grenade_salvo', name: 'SALVO', description: '+1 grenade per throw per level', maxLevel: 2, color: 0xccff44 },
  { id: 'grenade_core', name: 'SHAPED CHARGE', description: '+50% blast damage per level', maxLevel: 2, color: 0xffff00 },
];

export const TURRET_UPGRADE_POOL: UpgradeDefinition[] = [
  { id: 'turret_swarm', name: 'SWARM LINK', description: '+1 max active drone per level', maxLevel: 3, color: 0x5599ff, survivorOnly: true },
  { id: 'turret_follow', name: 'ROVER MODE', description: 'Drones slowly follow you per level', maxLevel: 3, color: 0x77bbff, survivorOnly: true },
  { id: 'turret_rapid', name: 'GATLING CORE', description: 'Drones fire more shots per beat', maxLevel: 3, color: 0x99ddff, survivorOnly: true },
];

export const DECOY_UPGRADE_POOL: UpgradeDefinition[] = [
  { id: 'scarecrow_bulk', name: 'STRAW PLATING', description: '+HP on decoy scarecrows per level', maxLevel: 3, color: 0xffcc66, survivorOnly: true },
  { id: 'scarecrow_wide', name: 'TAUNT FIELD', description: '+taunt radius on decoys per level', maxLevel: 3, color: 0xffdd88, survivorOnly: true },
];

export const MORTAR_ALLY_UPGRADE_POOL: UpgradeDefinition[] = [
  { id: 'mortar_wide', name: 'WIDE SECTOR', description: '+ally mortar zone radius per level', maxLevel: 3, color: 0x66ddff, survivorOnly: true },
  { id: 'mortar_rapid', name: 'SUPPORT FIRE', description: 'Faster ally mortar strikes per level', maxLevel: 3, color: 0x88eeff, survivorOnly: true },
];

export const SURVIVOR_UPGRADE_POOL: UpgradeDefinition[] = [
  { id: 'drone_turret', name: 'DRONE POD', description: '+1 deployable turret per level', maxLevel: 4, color: 0x66aaff, survivorOnly: true },
  { id: 'scarecrow_decoy', name: 'DECOY SCARECROW', description: 'Deploy taunt dummy — draws enemy fire', maxLevel: 4, color: 0xffcc44, survivorOnly: true },
  { id: 'mortar_beacon', name: 'ALLY MORTAR', description: 'Blue zone — slow strikes on foes inside', maxLevel: 3, color: 0x44ccff, survivorOnly: true },
  { id: 'seeker_rounds', name: 'SEEKERS', description: 'Strong homing — bullets chase foes (stacks)', maxLevel: 3, color: 0x00ddff, survivorOnly: true },
  { id: 'ricochet', name: 'RICOCHET', description: 'Bullets bounce off enemies +1', maxLevel: 3, color: 0xffcc00, survivorOnly: true },
  { id: 'frost_bullet', name: 'FROST TAG', description: 'Hits slow enemies for 1 beat', maxLevel: 3, color: 0x88ccff, survivorOnly: true },
  { id: 'pulse_ring', name: 'PULSE RING', description: 'Downbeat shockwave — dmg scales with level', maxLevel: 2, color: 0xff006e, survivorOnly: true },
  { id: 'xp_vortex', name: 'XP VORTEX', description: 'Stronger XP magnet & orb value', maxLevel: 3, color: 0x00ff88, survivorOnly: true },
  { id: 'scavenger', name: 'SCAVENGER', description: 'Off-screen pickups spawn more often', maxLevel: 4, color: 0xffaa44, survivorOnly: true },
  { id: 'orb_split', name: 'ORB SPLIT', description: 'Enemies drop extra XP orbs per level', maxLevel: 4, color: 0xffea00, survivorOnly: true },
  { id: 'thorns_pulse', name: 'THORNS', description: 'Shock nearby foes when you get hit', maxLevel: 2, color: 0xff4488, survivorOnly: true },
  { id: 'beat_barrage', name: 'BARRAGE', description: 'Every 4 downbeats: radial burst', maxLevel: 2, color: 0xffaa44, survivorOnly: true },
  { id: 'overcharge', name: 'OVERCHARGE', description: 'PERFECT shots deal +1 damage', maxLevel: 2, color: 0xffee00, survivorOnly: true },
  { id: 'slug_rounds', name: 'SLUG', description: 'Bigger bullets — larger sprite and hitbox', maxLevel: 3, color: 0xffcc88, survivorOnly: true },
  { id: 'wave_shot', name: 'WAVEFORM', description: 'Bullets weave side to side on the beat', maxLevel: 3, color: 0x66ffcc, survivorOnly: true },
  { id: 'helix_shot', name: 'HELIX', description: 'Bullets corkscrew around their path to the BPM', maxLevel: 3, color: 0xaa88ff, survivorOnly: true },
  { id: 'beat_step', name: 'DOWNBEAT', description: 'Bullets lunge forward on each beat', maxLevel: 2, color: 0xffee66, survivorOnly: true },
  { id: 'miss_recovery', name: 'MERCY TEMPO', description: '+1 miss before jam; soft clear on GOOD+', maxLevel: 2, color: 0x88ffaa, survivorOnly: true },
];

export const ALL_UPGRADE_POOL: UpgradeDefinition[] = [
  ...UPGRADE_POOL,
  ...SURVIVOR_UPGRADE_POOL,
  ...UNLOCK_UPGRADE_POOL,
  ...DASH_UPGRADE_POOL,
  ...MELEE_UPGRADE_POOL,
  ...GRENADE_UPGRADE_POOL,
  ...TURRET_UPGRADE_POOL,
  ...DECOY_UPGRADE_POOL,
  ...MORTAR_ALLY_UPGRADE_POOL,
  ...RAILGUN_UPGRADE_POOL,
];

/** Pool offered in random picks once prerequisites are met */
export function buildProgressionPool(
  getLevel: (id: UpgradeId) => number,
  options?: { hasWalls?: boolean },
): UpgradeDefinition[] {
  let pool = [...UPGRADE_POOL, ...SURVIVOR_UPGRADE_POOL];
  if (options?.hasWalls === false) {
    pool = pool.filter((u) => !u.requiresWalls);
  }
  if (getLevel('unlock_dash') > 0) pool.push(...DASH_UPGRADE_POOL);
  if (getLevel('unlock_grenade') > 0) pool.push(...GRENADE_UPGRADE_POOL);
  if (getLevel('unlock_melee') > 0) pool.push(...MELEE_UPGRADE_POOL);
  if (getLevel('drone_turret') > 0) pool.push(...TURRET_UPGRADE_POOL);
  if (getLevel('scarecrow_decoy') > 0) pool.push(...DECOY_UPGRADE_POOL);
  if (getLevel('mortar_beacon') > 0) pool.push(...MORTAR_ALLY_UPGRADE_POOL);
  if (getLevel('railgun') > 0) pool.push(...RAILGUN_UPGRADE_POOL);
  return pool;
}

export function getUpgradeDef(id: UpgradeId): UpgradeDefinition {
  const def = ALL_UPGRADE_POOL.find((u) => u.id === id);
  if (!def) throw new Error(`Unknown upgrade: ${id}`);
  return def;
}

/** Rarity weight when rolling the *next* level of an upgrade (lower = rarer). */
export function upgradePickWeight(id: UpgradeId, currentLevel: number): number {
  if (id === 'auto_aim') {
    if (currentLevel === 0) return 0.2;
    if (currentLevel === 1) return 0.06;
    if (currentLevel === 2) return 0.02;
    return 0;
  }
  return 1;
}

function pickWeightedFromPool(
  pool: UpgradeDefinition[],
  excludeMaxed: (id: UpgradeId) => boolean,
  getLevel: (id: UpgradeId) => number,
  playerLevel = 1,
): UpgradeDefinition {
  const available = pool.filter(
    (u) => !excludeMaxed(u.id) && !isRhythmWeaponMutexBlocked(u.id, getLevel),
  );
  const source = available.length > 0 ? available : pool.filter((u) => !isRhythmWeaponMutexBlocked(u.id, getLevel));
  const finalSource = source.length > 0 ? source : pool;
  // Lazy import avoided — archetype bias applied inline via dynamic require pattern below
  const weights = finalSource.map((u) => {
    const base = upgradePickWeight(u.id, getLevel(u.id));
    return base * archetypeBias(u.id, playerLevel, getLevel);
  });
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return Phaser.Utils.Array.GetRandom(finalSource);

  let roll = Math.random() * total;
  for (let i = 0; i < finalSource.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return finalSource[i];
  }
  return finalSource[finalSource.length - 1];
}

function archetypeBias(
  id: UpgradeId,
  playerLevel: number,
  getLevel: (id: UpgradeId) => number,
): number {
  return archetypePickWeight(id, playerLevel, getLevel);
}

/** SMG and RAILGUN are mutually exclusive rhythm weapons. */
export function isRhythmWeaponMutexBlocked(
  id: UpgradeId,
  getLevel: (id: UpgradeId) => number,
): boolean {
  if (id === 'railgun' && getLevel('smg') > 0) return true;
  if (id === 'smg' && getLevel('railgun') > 0) return true;
  return false;
}

export function pickRandomUpgrade(
  excludeMaxed: (id: UpgradeId) => boolean,
  pool = UPGRADE_POOL,
  getLevel?: (id: UpgradeId) => number,
): UpgradeDefinition {
  if (getLevel) return pickWeightedFromPool(pool, excludeMaxed, getLevel);
  const available = pool.filter((u) => !excludeMaxed(u.id));
  if (available.length === 0) return Phaser.Utils.Array.GetRandom(pool);
  return Phaser.Utils.Array.GetRandom(available);
}

export function pickRandomUpgrades(
  count: number,
  excludeMaxed: (id: UpgradeId) => boolean,
  pool = UPGRADE_POOL,
): UpgradeDefinition[] {
  const available = pool.filter((u) => !excludeMaxed(u.id));
  const source = available.length > 0 ? Phaser.Utils.Array.Shuffle([...available]) : [...pool];
  const picks: UpgradeDefinition[] = [];

  for (const def of source) {
    if (picks.length >= count) break;
    if (!picks.some((p) => p.id === def.id)) picks.push(def);
  }

  while (picks.length < count) {
    const extra = Phaser.Utils.Array.GetRandom(pool);
    if (!picks.some((p) => p.id === extra.id)) picks.push(extra);
  }

  return picks.slice(0, count);
}

export function pickRandomSurvivorUpgrades(
  count: number,
  excludeMaxed: (id: UpgradeId) => boolean,
  getLevel: (id: UpgradeId) => number = () => 0,
  playerLevel = 1,
  options?: { bannedIds?: UpgradeId[] },
): UpgradeDefinition[] {
  const banned = new Set(options?.bannedIds ?? []);
  const isBlocked = (id: UpgradeId) => excludeMaxed(id) || banned.has(id);
  const picks: UpgradeDefinition[] = [];

  if (getLevel('unlock_dash') === 0 && !banned.has('unlock_dash')) picks.push(getUpgradeDef('unlock_dash'));
  if (getLevel('unlock_grenade') === 0 && !banned.has('unlock_grenade')) picks.push(getUpgradeDef('unlock_grenade'));
  if (getLevel('unlock_melee') === 0 && !banned.has('unlock_melee') && picks.length < count) {
    picks.push(getUpgradeDef('unlock_melee'));
  }

  const pool = buildProgressionPool(getLevel, { hasWalls: false })
    .filter((u) => !isBlocked(u.id))
    .filter((u) => u.id !== 'unlock_dash' && u.id !== 'unlock_grenade' && u.id !== 'unlock_melee');
  const fallbackPool = pool.length > 0
    ? pool
    : ALL_UPGRADE_POOL.filter((u) => !u.requiresWalls && !banned.has(u.id));

  while (picks.length < count) {
    const remaining = pool.filter((u) => !picks.some((p) => p.id === u.id));
    if (remaining.length > 0) {
      picks.push(pickWeightedFromPool(remaining, () => false, getLevel, playerLevel));
      continue;
    }
    const fallback = pickWeightedFromPool(
      fallbackPool,
      (id) => picks.some((p) => p.id === id),
      getLevel,
      playerLevel,
    );
    if (!picks.some((p) => p.id === fallback.id)) picks.push(fallback);
    else break;
  }

  return picks.slice(0, count);
}
/** Roguelike pickups — bias toward missing unlocks */
export function pickRoguelikeUpgrade(
  excludeMaxed: (id: UpgradeId) => boolean,
  getLevel: (id: UpgradeId) => number,
): UpgradeDefinition {
  const needDash = getLevel('unlock_dash') === 0;
  const needGrenade = getLevel('unlock_grenade') === 0;

  if (needDash && needGrenade) {
    return Math.random() < 0.5 ? getUpgradeDef('unlock_dash') : getUpgradeDef('unlock_grenade');
  }
  if (needDash && Math.random() < 0.45) return getUpgradeDef('unlock_dash');
  if (needGrenade && Math.random() < 0.45) return getUpgradeDef('unlock_grenade');

  return pickRandomUpgrade(excludeMaxed, buildProgressionPool(getLevel), getLevel);
}

/** Single random upgrade for survivor field pickups */
export function pickSurvivorFieldUpgrade(
  excludeMaxed: (id: UpgradeId) => boolean,
  getLevel: (id: UpgradeId) => number,
): UpgradeDefinition | null {
  const pool = buildProgressionPool(getLevel, { hasWalls: false }).filter((u) => !excludeMaxed(u.id));
  if (pool.length === 0) return null;
  return pickRandomUpgrade(excludeMaxed, pool, getLevel);
}

/** Short hint for the level-up row — what the *next* pick adds given current level. */
export function upgradeNextLevelHint(id: UpgradeId, currentLevel: number): string {
  const next = currentLevel + 1;
  const def = getUpgradeDef(id);
  switch (id) {
    case 'shotgun':
      return `Lv.${next}: +3 pellets (${1 + next * 3} main volley)`;
    case 'scatter_round':
      return `Lv.${next}: +1 bonus pellet per shot`;
    case 'double_barrel':
      return `Lv.${next}: ${1 + next} parallel barrels`;
    case 'akimbo':
      return next === 1
        ? 'Mirrored volley fires 180° behind you'
        : `Lv.${next}: +${next - 1} extra rear pellet${next > 2 ? 's' : ''}`;
    case 'heavy_rounds':
      return `Lv.${next}: ${next + 1}x bullet damage`;
    case 'drone_turret':
      return `Lv.${next}: deploy ${next} turret${next === 1 ? '' : 's'} max`;
    case 'turret_swarm':
      return `Lv.${next}: +${next} max active drones`;
    case 'turret_follow':
      return `Lv.${next}: drones follow at ${22 + next * 14}px/s`;
    case 'turret_rapid':
      if (next === 1) return 'Lv.1: 2 shots per beat';
      if (next === 2) return 'Lv.2: 2 shots + 20% drone bullet speed';
      return 'Lv.3: 3 shots per beat + 40% bullet speed';
    case 'scarecrow_decoy':
      return `Lv.${next}: deploy ${next} decoy${next === 1 ? '' : 's'} max`;
    case 'scarecrow_bulk':
      return `Lv.${next}: +${next * 5} decoy HP`;
    case 'scarecrow_wide':
      return `Lv.${next}: +${next * 50}px taunt radius`;
    case 'mortar_beacon':
      return `Lv.${next}: deploy ${next} ally zone${next === 1 ? '' : 's'} max`;
    case 'mortar_wide':
      return `Lv.${next}: +${next * 35}px ally strike zone`;
    case 'mortar_rapid':
      return `Lv.${next}: strike every ${Math.max(3, 6 - next)} beats`;
    case 'vampiric':
      return next >= 2 ? 'Heal every 8 kills when hurt (60s CD)' : 'Heal every 10 kills when hurt (60s CD)';
    case 'pierce':
      return `Lv.${next}: pierce ${next} extra foes`;
    case 'explosive':
      return `Lv.${next}: ${next * 48}px splash radius`;
    case 'extra_life':
      return `Lv.${next}: +${next} max HP total`;
    case 'beat_barrage':
      return `Lv.${next}: ${6 + next * 2} shots in radial burst`;
    case 'beat_damage':
      return `Lv.${next}: +${next} dmg on PERFECT`;
    case 'overcharge':
      return `Lv.${next}: +${next} PERFECT bonus dmg`;
    case 'unlock_dash':
      return 'Unlock SPACE dash — blink with i-frames';
    case 'unlock_grenade':
      return 'Unlock RMB grenade — beat-synced frag';
    case 'dash_striker':
      return `Lv.${next}: ${next} dmg dashing through foes`;
    case 'dash_ghost':
      return `Lv.${next}: +${next * 120}ms i-frames after dash`;
    case 'dash_blink':
      return `Lv.${next}: ${Math.round(next * 20)}% shorter dash CD`;
    case 'dash_sonic':
      return `Lv.${next}: +${next * 20}% dash speed`;
    case 'dash_slash':
      return `Lv.${next}: ${4 + next * 2} bullets when dash ends`;
    case 'grenade_cluster':
      return `Lv.${next}: +${next} satellite blast${next > 1 ? 's' : ''}`;
    case 'grenade_napalm':
      return next === 1 ? 'Grenades slow foes 1 beat' : 'Stronger napalm slow';
    case 'grenade_salvo':
      return `Lv.${next}: throw ${1 + next} grenades`;
    case 'grenade_core':
      return `Lv.${next}: +${next * 50}% blast damage`;
    case 'rapid_fire':
      return next === 1
        ? 'On-beat: 20-beat ½-grid nightcore (w/ RAILGUN: hold auto-pulses)'
        : 'On-beat: 20-beat ¼-grid nightcore (w/ RAILGUN: hold auto-pulses)';
    case 'neon_aura':
      return `Lv.${next}: ${60 + next * 35}px aura ring, 1 dmg/beat`;
    case 'pulse_ring':
      return `Lv.${next}: ${72 + next * 36}px shockwave, ${next} dmg on downbeat`;
    case 'hunter_eye':
      return `Lv.${next}: gentle homing (+${(next * 0.75).toFixed(2)} turn rate)`;
    case 'auto_aim':
      if (next === 1) return 'Reticle locks onto nearest foe';
      if (next === 2) return 'Auto-fire on GOOD beats (rare)';
      return 'Auto-fire on PERFECT beats only (very rare)';
    case 'smg':
      return 'Half-beat grid + tighter windows — jams 1 miss sooner';
    case 'railgun':
      return 'Hold up to 3 bars · RELEASE on downbeat — size, damage & pierce scale with charge';
    case 'rail_beam':
      return 'Laser bolts inherit size/range % · soft seeker bend · massive pierce';
    case 'rail_capacitor':
      return `Lv.${next}: +${next} max charge bar${next > 1 ? 's' : ''} (extras soft-cap for damage)`;
    case 'rail_ion':
      return `Lv.${next}: ion corridor DoT (per-foe cooldown; fair vs tempo shield)`;
    case 'rail_fork':
      return 'High charge splits into angled rails (double at ×2, triple at ×3+)';
    case 'xp_vortex':
      return `Lv.${next}: +${Math.round(next * 35)}% magnet, +${Math.round(next * 20)}% orb value`;
    case 'scavenger':
      return `Lv.${next}: ${next * 12}% faster spawns, +${next * 3}% rare pickup odds`;
    case 'orb_split':
      return `Lv.${next}: ${(1 + next * 0.25).toFixed(2)}× XP orbs from kills`;
    case 'seeker_rounds':
      return `Lv.${next}: strong homing (+${(next * 1.25).toFixed(2)} turn rate)`;
    case 'slug_rounds':
      return `Lv.${next}: ${(1 + next * 0.48).toFixed(2)}× bullet size and hitbox`;
    case 'wave_shot':
      return `Lv.${next}: ${next * 24}px weave locked to BPM`;
    case 'helix_shot':
      return `Lv.${next}: ${next * 18}px corkscrew on the beat`;
    case 'beat_step':
      return `Lv.${next}: +${next * 160}px/s lunge each beat`;
    case 'unlock_melee':
      return 'Unlock stronger melee (F) and the melee upgrade tree';
    case 'miss_recovery':
      return next === 1
        ? '+1 miss before jam · GOOD+ soft-clears jam pressure'
        : '+2 miss before jam · stronger soft clear';
    case 'melee_reach':
      return `Lv.${next}: +${Math.round(next * 18)}% melee range`;
    case 'melee_fury':
      return `Lv.${next}: +${next} melee damage`;
    case 'frag_kit':
      return `Lv.${next}: ${Math.max(1, 10 - next)} beat CD, +${next * 14}px radius`;
    default:
      return def.description;
  }
}
