export const GAME_WIDTH = 960;
export const GAME_HEIGHT = 540;

/** Shared vertical layout for the main menu hub. */
export const MENU_LAYOUT = {
  tipY: 16,
  titleY: 62,
  subtitleY: 112,
  /** East-side last-week winner badge — below title, clear of “Flatlined”. */
  lastWeekWinnerY: 100,
  /** West-side account chip — same band as the winner badge, clear of the top hint strip. */
  accountBtnX: 81,
  accountBtnY: 100,
  /** Admin chip under account — only shown for admin sessions. */
  adminBtnY: 132,
  nowPlayingY: 138,
  decorLineStartY: 158,
  decorFrameY: 262,
  hubCardY: 262,
  hubCardH: 188,
  leaderboardGap: 12,
  /** Weekly survivor strip height (keeps room for audio bar + hub hint below). */
  leaderboardH: 98,
  /** Thin deferred-audio strip — sits between leaderboard and hub hint. */
  audioBarY: GAME_HEIGHT - 36,
  /** Mode-hub control hint. */
  hintY: GAME_HEIGHT - 14,
} as const;

export const MENU_LEADERBOARD_TOP =
  MENU_LAYOUT.hubCardY + MENU_LAYOUT.hubCardH / 2 + MENU_LAYOUT.leaderboardGap;

export const COLORS = {
  bg: 0x0a0a0f,
  floor: 0x14141f,
  floorAlt: 0x18182a,
  wall: 0x2a2a3e,
  wallHighlight: 0x3d3d5c,
  player: 0xff6ec7,
  playerOutline: 0xffffff,
  enemy: 0x00f0ff,
  enemyAlert: 0xff4444,
  enemyShooter: 0xff6600,
  enemyRunner: 0xaa00ff,
  enemyTank: 0x8899aa,
  enemyMortar: 0xff5533,
  enemyCeo: 0xcc66ff,
  enemyVehicle: 0xcc2222,
  enemyVehicleCab: 0x882222,
  bullet: 0xffee00,
  bulletMiss: 0x666666,
  enemyBullet: 0xff2244,
  perfect: 0x00ff88,
  good: 0xffaa00,
  miss: 0xff3355,
  ui: 0xffffff,
  uiDim: 0x888899,
  neonPink: 0xff006e,
  neonCyan: 0x00f5d4,
  neonYellow: 0xffea00,
} as const;

export const GRENADE_BASE_COOLDOWN_BEATS = 10;
export const GRENADE_BASE_RADIUS = 72;
export const GRENADE_THROW_SPEED = 300;
export const GRENADE_FUSE_MS = 750;

export const DASH_COOLDOWN_MS = 2000;
export const DASH_SPEED = 680;
export const DASH_DURATION_MS = 140;

export const PLAYER_SPEED = 160;
export const DEFAULT_BEAT_WINDOW_MS = 80;
export const PERFECT_WINDOW_MS = 35;

export const BULLET_SPEED = 500;
export const BULLET_LIFETIME_MS = 900;
export const ENEMY_BULLET_SPEED = 340;
export const ENEMY_BULLET_LIFETIME_MS = 1200;

export const ENEMY_SPEED = 90;
export const ENEMY_RUNNER_SPEED = 155;
export const ENEMY_TANK_SPEED = 45;
export const ENEMY_VISION_RANGE = 220;
export const ENEMY_SHOOT_RANGE = 300;
export const ENEMY_SHOOT_COOLDOWN_MS = 1400;
export const ENEMY_SHOOT_WINDUP_MS = 350;

/** One hit kills the player (story / roguelike / endless) */
export const PLAYER_MAX_HEALTH = 1;

/** Survivor mode — multiple hits; upgradeable via extra_life in that mode only */
export const SURVIVOR_PLAYER_MAX_HEALTH = 3;

/** Brief i-frames after each non-lethal hit in survivor mode */
export const SURVIVOR_HIT_INVULN_MS = 900;

/** Tank enemies absorb this many bullet hits in all game modes */
export const TANK_HIT_POINTS = 3;

/** Area effects (grenades) deal enough to drop most foes in one blast */
export const GRENADE_DAMAGE = 3;

/** Survivor mortar zones — telegraph near the player, explode on the 4th beat */
export const MORTAR_MIN_DIFFICULTY = 2.2;
export const MORTAR_BLAST_RADIUS = 64;
export const MORTAR_TARGET_MIN_DIST = 48;
export const MORTAR_TARGET_MAX_DIST = 168;
export const MORTAR_FUSE_BEATS = 4;
export const MORTAR_MAX_ACTIVE = 6;
export const MORTAR_HANDLER_SPAWN_MIN_DIST = 420;
export const MORTAR_HANDLER_SPAWN_MAX_DIST = 640;
export const MORTAR_HANDLER_RESPAWN_BEATS = 54;
export const MORTAR_HANDLER_BASE_HP = 4;

/** Survivor easter-egg — harmless, loud, flees when shot */
export const CEO_SPAWN_INTERVAL_MS = 50000;
export const CEO_BASE_HP = MORTAR_HANDLER_BASE_HP * 2;
export const CEO_SPAWN_MIN_DIST = 380;
export const CEO_SPAWN_MAX_DIST = 620;
export const CEO_FLEE_MIN_DIST = 460;
export const CEO_FLEE_MAX_DIST = 640;
export const CEO_FLEE_DURATION_MS = 260;

/** Survivor ramming enemy — stationary until it charges in a straight line */
export const VEHICLE_BASE_HP = 10;
export const VEHICLE_CHARGE_SPEED_MIN = 360;
export const VEHICLE_CHARGE_SPEED_MAX = 700;
export const VEHICLE_CHARGE_DISTANCE = 500;
export const VEHICLE_CHARGE_DAMAGE = 6;
export const VEHICLE_DISPLAY_WIDTH = 168;
export const VEHICLE_DISPLAY_HEIGHT = 76;
export const VEHICLE_BODY_LENGTH = VEHICLE_DISPLAY_WIDTH - 20;
export const VEHICLE_BODY_WIDTH = VEHICLE_DISPLAY_HEIGHT - 14;
export const VEHICLE_DEATH_BLAST_RADIUS = 100;
export const VEHICLE_DEATH_DAMAGE = 4;
export const VEHICLE_SPAWN_MIN_DIFFICULTY = 2.2;
export const VEHICLE_SPAWN_INTERVAL_MS = 88000;
export const VEHICLE_SPAWN_MIN_DIST = 340;
export const VEHICLE_SPAWN_MAX_DIST = 560;
export const VEHICLE_HORN_COUNT = 3;

/** Survivor field pickups — heal, XP bag, rare instant upgrade */
export const SURVIVOR_PICKUP_MAX_ACTIVE = 2;
export const SURVIVOR_PICKUP_SPAWN_MIN_MS = 34000;
export const SURVIVOR_PICKUP_SPAWN_MAX_MS = 58000;
export const SURVIVOR_PICKUP_LIFETIME_MS = 48000;
/** Extra padding beyond the visible camera rect */
export const SURVIVOR_PICKUP_OFFSCREEN_MARGIN = 120;
export const SURVIVOR_PICKUP_MIN_DIST = 520;
export const SURVIVOR_PICKUP_MAX_DIST = 920;
export const SURVIVOR_PICKUP_RECYCLE_DIST = 1400;
export const SURVIVOR_PICKUP_XP_BASE = 18;
export const SURVIVOR_SHIELD_DURATION_MS = 7000;

export const COMBO_MULT_CAP = 4;
export const COMBO_PERFECTS_PER_STEP = 2;
/** Crowd cheer hype loop kicks in at this many perfect hits in a row */
export const CHEERS_MIN_PERFECT_STREAK = 25;
/** Cheer + clap layer gets +2 dB louder at this streak */
export const CHEERS_LOUD_STREAK = 40;

/** Hotline-style melee — half-beat grid, short arc in aim direction */
export const MELEE_RANGE = 78;
export const MELEE_ARC = 2.15;
export const MELEE_BASE_DAMAGE = 1;
export const MELEE_HALF_BEAT_SUBDIVISIONS = 2;
/** Max enemies that award score per swing — additional targets still take damage. */
export const MELEE_MAX_SCORED_TARGETS = 3;

/** SMG — tighter shot/reload windows on top of difficulty (anti-spam). */
export const SMG_BEAT_WINDOW_PENALTY_MS = 12;
export const SMG_PERFECT_WINDOW_PENALTY_MS = 5;
export const SMG_RELOAD_MISS_STREAK_REDUCTION = 1;

/** Railgun: hold up to N bars, release on-beat. Power scales with completed bars. */
export const RAILGUN_MAX_CHARGE_BARS = 3;
export const RAILGUN_BEAT_WINDOW_PENALTY_MS = 10;
export const RAILGUN_PERFECT_WINDOW_PENALTY_MS = 4;
/** Damage multiplier at 1 bar; each extra bar adds EXTRA. */
export const RAILGUN_DAMAGE_MULT = 3.5;
export const RAILGUN_DAMAGE_EXTRA_PER_BAR = 2.25;
export const RAILGUN_BULLET_SPEED_MULT = 1.85;
export const RAILGUN_BULLET_LIFETIME_MULT = 1.4;
/** Pierce at 1 bar (via upgrades getter); each extra bar adds EXTRA. */
export const RAILGUN_PIERCE_BONUS = 2;
export const RAILGUN_PIERCE_EXTRA_PER_BAR = 1;
/** Size at 1 bar; each extra bar adds EXTRA on top of that mult. */
export const RAILGUN_BULLET_SIZE_MULT = 1.35;
export const RAILGUN_SIZE_EXTRA_PER_BAR = 0.22;
export const RAILGUN_LASER_LENGTH = 100;
export const RAILGUN_LASER_LENGTH_PER_BAR = 30;
export const RAILGUN_BEAM_LENGTH = 180;
export const RAILGUN_BEAM_LENGTH_PER_BAR = 55;
export const RAILGUN_BULLET_TINT = 0xa8e7ff;

export function clampRailgunBars(bars: number, maxBars = RAILGUN_MAX_CHARGE_BARS): number {
  const max = Math.max(1, Math.floor(maxBars));
  return Math.max(1, Math.min(max, Math.floor(bars)));
}

export function railgunDamageMultForBars(bars: number, maxBars = RAILGUN_MAX_CHARGE_BARS): number {
  const b = clampRailgunBars(bars, maxBars);
  // Full scale through the default 3-bar cap; capacitor extras soft-cap.
  if (b <= RAILGUN_MAX_CHARGE_BARS) {
    return RAILGUN_DAMAGE_MULT + (b - 1) * RAILGUN_DAMAGE_EXTRA_PER_BAR;
  }
  const atCap =
    RAILGUN_DAMAGE_MULT + (RAILGUN_MAX_CHARGE_BARS - 1) * RAILGUN_DAMAGE_EXTRA_PER_BAR;
  return atCap + (b - RAILGUN_MAX_CHARGE_BARS) * RAILGUN_DAMAGE_EXTRA_PER_BAR * 0.4;
}

export function railgunPierceBonusForBars(bars: number, maxBars = RAILGUN_MAX_CHARGE_BARS): number {
  const b = clampRailgunBars(bars, maxBars);
  if (b <= RAILGUN_MAX_CHARGE_BARS) {
    return RAILGUN_PIERCE_BONUS + (b - 1) * RAILGUN_PIERCE_EXTRA_PER_BAR;
  }
  const atCap = RAILGUN_PIERCE_BONUS + (RAILGUN_MAX_CHARGE_BARS - 1) * RAILGUN_PIERCE_EXTRA_PER_BAR;
  return atCap + (b - RAILGUN_MAX_CHARGE_BARS) * Math.max(1, Math.floor(RAILGUN_PIERCE_EXTRA_PER_BAR * 0.5));
}

export function railgunSizeMultForBars(bars: number, maxBars = RAILGUN_MAX_CHARGE_BARS): number {
  const b = clampRailgunBars(bars, maxBars);
  if (b <= RAILGUN_MAX_CHARGE_BARS) {
    return RAILGUN_BULLET_SIZE_MULT + (b - 1) * RAILGUN_SIZE_EXTRA_PER_BAR;
  }
  const atCap = RAILGUN_BULLET_SIZE_MULT + (RAILGUN_MAX_CHARGE_BARS - 1) * RAILGUN_SIZE_EXTRA_PER_BAR;
  return atCap + (b - RAILGUN_MAX_CHARGE_BARS) * RAILGUN_SIZE_EXTRA_PER_BAR * 0.45;
}

export function railgunBeamLengthForBars(bars: number, maxBars = RAILGUN_MAX_CHARGE_BARS): number {
  const b = clampRailgunBars(bars, maxBars);
  return RAILGUN_BEAM_LENGTH + (b - 1) * RAILGUN_BEAM_LENGTH_PER_BAR;
}

export function railgunLaserLengthForBars(bars: number, maxBars = RAILGUN_MAX_CHARGE_BARS): number {
  const max = Math.max(1, maxBars);
  const b = Math.max(0, Math.min(max, bars));
  const whole = Math.floor(b);
  const frac = b - whole;
  const at = (n: number) => RAILGUN_LASER_LENGTH + Math.max(0, n - 1) * RAILGUN_LASER_LENGTH_PER_BAR;
  if (b < 1) return RAILGUN_LASER_LENGTH * 0.55 + RAILGUN_LASER_LENGTH * 0.45 * b;
  return at(Math.max(1, whole)) + (at(Math.min(max, whole + 1)) - at(Math.max(1, whole))) * frac;
}

/** Coherent Beam: projectile becomes a laser bolt (BoI-style % of size/range). */
export const RAIL_BEAM_SPEED_MULT = 2.85;
export const RAIL_BEAM_LENGTH_PX = 64;
export const RAIL_BEAM_THICKNESS_PX = 4;
export const RAIL_BEAM_PIERCE_BONUS = 6;
export const RAIL_BEAM_LIFETIME_MULT = 0.72;
/** Seeker turns apply at this fraction while in beam mode (BoI item inheritance). */
export const RAIL_BEAM_HOMING_FRAC = 0.45;

/** Capacitor: +1 max charge bar per level. */
export const RAIL_CAPACITOR_BARS_PER_LEVEL = 1;

/** Ion Wake: lingering damage corridor after a charged shot. */
export const RAIL_ION_DURATION_MS = 900;
export const RAIL_ION_TICK_MS = 140;
export const RAIL_ION_HIT_COOLDOWN_MS = 280;
export const RAIL_ION_WIDTH = 20;
export const RAIL_ION_DAMAGE_FRAC = 0.22;

/** Forked Rail: split / triple spread (radians from aim). */
export const RAIL_FORK_SPREAD = 0.34;

/** Nightcore + Railgun: auto-fire charged pulses on downbeats while holding. */
export const RAIL_NIGHTCORE_CHARGE_RATE = 1.35;

/** Consecutive off-beat or spammed shots before the gun jams and requires a rhythm reload */
/** Vampiric: heal 1 HP after this many kills while below max HP (Lv.2 uses 8) */
export const VAMPIRIC_KILLS_PER_HEAL = 10;
export const VAMPIRIC_KILLS_PER_HEAL_LV2 = 8;
export const VAMPIRIC_HEAL_COOLDOWN_MS = 60_000;

/** Rapid Fire burst — quarter-note beats at nightcore tempo, 60s between activations */
export const RAPID_FIRE_COOLDOWN_MS = 60_000;
export const RAPID_FIRE_DURATION_BEATS_LV1 = 20;
export const RAPID_FIRE_DURATION_BEATS_LV2 = 20;
/** Music + beat-grid speed multiplier during the burst */
export const RAPID_FIRE_PLAYBACK_RATE = 1.35;
