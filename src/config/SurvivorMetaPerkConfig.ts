/** Regen shield blocks one hit, then recharges. */

export const REGEN_SHIELD_RECHARGE_MS = 60_000;



/** Bullet-time active ability (FLOW apex). */

export const BULLET_TIME_COOLDOWN_MS = 60_000;

export const BULLET_TIME_DURATION_MS = 5_000;

export const BULLET_TIME_PLAYBACK_RATE = 0.5;

export const BULLET_TIME_PHYSICS_SCALE = 0.45;

/** Player move speed as a fraction of normal real-time speed during Chrono (world is slowed). */

export const BULLET_TIME_PLAYER_SPEED_RATIO = 0.68;



/** Consecutive kills without taking damage to proc a random streak (ARSENAL apex). */

export const KILL_STREAK_THRESHOLD = 25;

/** Downbeat countdown ticks (3 → 2 → 1) before the streak fires. */

export const KILL_STREAK_COUNTDOWN_BEATS = 3;

export const KILL_STREAK_COOLDOWN_MS = 90_000;

/** Downbeats before kill counting resumes after a streak proc. */

export const KILL_STREAK_COUNTING_RESUME_BEATS = 16;



/** Mortar rain — many enemy-only blast telegraphs and staggered detonations. */

export const KILL_STREAK_MORTAR_MIN_STRIKES = 18;

export const KILL_STREAK_MORTAR_MAX_STRIKES = 40;

/** Gunship — beat-synced bullet spiral. */

export const KILL_STREAK_GUNSHIP_DOWNBEATS = 8;

export const KILL_STREAK_GUNSHIP_SHOTS_PER_BEAT = 4;


