import { createHash, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { promisify } from 'node:util';
import { applyTrustedProgress, emptyProgress, normalizeProgressShape } from './survivor-skill-rules.mjs';
import { sanitizeDisplayName, sanitizePlayerId } from './leaderboard-store.mjs';

const scryptAsync = promisify(scrypt);

const SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const CODE_TTL_MS = 15 * 60 * 1000;
const SCRYPT_KEYLEN = 32;
const CODE_MIN = 10_000_000;
const CODE_MAX = 100_000_000;
const MAX_CODE_FAILURES = 5;
const DUMMY_SALT = randomBytes(16).toString('hex');
const DUMMY_HASH = randomBytes(SCRYPT_KEYLEN).toString('hex');

const RESERVED_NAMES = new Set(['anonymous']);
const SUPER_ADMIN_USERNAME = 'theblueone';

/**
 * @param {unknown} value
 */
export function isSuperAdminUsername(value) {
  const name = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return name === SUPER_ADMIN_USERNAME;
}

/**
 * @param {object | null | undefined} user
 */
export function isAdminUser(user) {
  if (!user || typeof user !== 'object') return false;
  if (isSuperAdminUsername(user.username)) return true;
  return user.role === 'admin';
}

/**
 * @param {object} user
 */
export function ensureModerationFields(user) {
  if (user.role !== 'admin' && user.role !== 'user') user.role = 'user';
  if (typeof user.banned !== 'boolean') user.banned = false;
  if (user.banned) {
    if (typeof user.bannedAt !== 'number' || !Number.isFinite(user.bannedAt)) {
      user.bannedAt = Date.now();
    }
    if (user.bannedReason != null && typeof user.bannedReason !== 'string') {
      user.bannedReason = String(user.bannedReason);
    }
  } else {
    user.bannedAt = null;
    user.bannedReason = null;
  }
  return user;
}

/**
 * @param {unknown} value
 */
function sanitizeBanReason(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().slice(0, 200);
  return trimmed || null;
}

/**
 * @param {string} password
 * @param {string} saltHex
 */
async function hashPassword(password, saltHex) {
  const salt = Buffer.from(saltHex, 'hex');
  const derived = /** @type {Buffer} */ (await scryptAsync(password, salt, SCRYPT_KEYLEN));
  return derived.toString('hex');
}

/**
 * @param {string} value
 */
function sha256Hex(value) {
  return createHash('sha256').update(value).digest('hex');
}

/**
 * @param {unknown} value
 */
export function normalizeEmail(value) {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!raw || raw.length > 120) return '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) return '';
  return raw;
}

/**
 * @param {unknown} value
 */
export function normalizeUsername(value) {
  const name = sanitizeDisplayName(value);
  if (!name || RESERVED_NAMES.has(name.toLowerCase())) return '';
  if (name.length < 2) return '';
  return name;
}

/**
 * @param {unknown} value
 */
export function isValidPassword(value) {
  return typeof value === 'string' && value.length >= 8 && value.length <= 128;
}

/**
 * @param {unknown} progress
 */
export function sanitizeSurvivorProgress(progress) {
  return applyTrustedProgress(emptyProgress(), progress);
}

const TRAIL_IDS = new Set(['none', 'neon', 'ember', 'ghost']);
const CROSSHAIR_IDS = new Set(['default', 'plus', 'ring']);
const KILL_FX_IDS = new Set(['default', 'spark', 'shatter']);

/**
 * @param {unknown} raw
 */
export function sanitizeCosmetics(raw) {
  const base = {
    trail: 'none',
    crosshair: 'default',
    killFx: 'default',
    playerColor: 0xff6ec7,
    crosshairColor: 0x00f5d4,
    crosshairPulseColor: 0xff006e,
  };
  if (!raw || typeof raw !== 'object') return { ...base };
  const obj = /** @type {Record<string, unknown>} */ (raw);

  /**
   * @param {unknown} value
   * @param {number} fallback
   */
  const color = (value, fallback) => {
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0, Math.min(0xffffff, Math.floor(n)));
  };

  return {
    trail: TRAIL_IDS.has(String(obj.trail)) ? String(obj.trail) : base.trail,
    crosshair: CROSSHAIR_IDS.has(String(obj.crosshair)) ? String(obj.crosshair) : base.crosshair,
    killFx: KILL_FX_IDS.has(String(obj.killFx)) ? String(obj.killFx) : base.killFx,
    playerColor: color(obj.playerColor, base.playerColor),
    crosshairColor: color(obj.crosshairColor, base.crosshairColor),
    crosshairPulseColor: color(obj.crosshairPulseColor, base.crosshairPulseColor),
  };
}

export class AccountStore {
  /** @param {string} filePath */
  constructor(filePath) {
    this.filePath = filePath;
    this.unavailable = false;
    /** @type {Promise<void>} */
    this.queue = Promise.resolve();
    /** @type {{ users: object[], sessions: object[] }} */
    this.data = { users: [], sessions: [] };
    this.load();
  }

  userCount() {
    return this.data.users.length;
  }

  isUnavailable() {
    return this.unavailable;
  }

  /**
   * @template T
   * @param {() => (T | Promise<T>)} fn
   * @returns {Promise<T>}
   */
  exclusive(fn) {
    const run = this.queue.then(() => {
      this.assertReady();
      return fn();
    });
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  assertReady() {
    if (this.unavailable) {
      throw new Error('store_unavailable');
    }
  }

  load() {
    if (!existsSync(this.filePath)) {
      this.persist();
      console.log(`[account] created empty store at ${this.filePath}`);
      return;
    }
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8'));
      if (!Array.isArray(parsed.users) || !Array.isArray(parsed.sessions)) {
        throw new Error('invalid_shape');
      }
      this.data = { users: parsed.users, sessions: parsed.sessions };
      for (const user of this.data.users) ensureModerationFields(user);
      this.purgeExpired();
      console.log(`[account] loaded ${this.data.users.length} user(s) from ${this.filePath}`);
    } catch (err) {
      this.unavailable = true;
      console.error(
        '[account] refusing to load accounts file; left untouched',
        err instanceof Error ? err.message : err,
      );
    }
  }

  persist() {
    mkdirSync(dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
    renameSync(tmp, this.filePath);
  }

  purgeExpired() {
    const now = Date.now();
    const before = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter((session) => session.expiresAt > now);
    for (const user of this.data.users) {
      if (user.emailCode && user.emailCode.expiresAt <= now) user.emailCode = null;
      if (user.resetCode && user.resetCode.expiresAt <= now) user.resetCode = null;
    }
    if (this.data.sessions.length !== before) this.persist();
  }

  /**
   * @param {string} username
   */
  findByUsername(username) {
    const key = username.toLowerCase();
    return this.data.users.find((user) => String(user.username).toLowerCase() === key) ?? null;
  }

  /**
   * @param {string} email
   */
  findByEmail(email) {
    const key = normalizeEmail(email);
    if (!key) return null;
    return (
      this.data.users.find((user) => String(user.email ?? '').trim().toLowerCase() === key) ?? null
    );
  }

  /**
   * Resolve a forgot/reset identifier that may be an email or a username.
   * @param {unknown} identifier
   */
  findForRecovery(identifier) {
    const email = normalizeEmail(identifier);
    if (email) {
      const byEmail = this.findByEmail(email);
      if (byEmail) return byEmail;
    }
    const raw = typeof identifier === 'string' ? identifier.trim() : '';
    if (!raw) return null;
    return this.findByUsername(raw);
  }

  /**
   * @param {string} id
   */
  findById(id) {
    return this.data.users.find((user) => user.id === id) ?? null;
  }

  /**
   * @param {string} playerId
   */
  findByPlayerId(playerId) {
    const id = typeof playerId === 'string' ? playerId.trim().toLowerCase() : '';
    if (!id) return null;
    return this.data.users.find((user) => String(user.playerId).toLowerCase() === id) ?? null;
  }

  /**
   * @param {{ username: string, email: string, password: string, playerId: string, survivorProgress: ReturnType<typeof sanitizeSurvivorProgress>, cosmetics?: ReturnType<typeof sanitizeCosmetics> }} input
   */
  createUser(input) {
    return this.exclusive(() => this.createUserUnlocked(input));
  }

  /**
   * @param {{ username: string, email: string, password: string, playerId: string, survivorProgress: ReturnType<typeof sanitizeSurvivorProgress>, cosmetics?: ReturnType<typeof sanitizeCosmetics> }} input
   */
  async createUserUnlocked(input) {
    const username = normalizeUsername(input.username);
    const email = normalizeEmail(input.email);
    if (!username) return { ok: false, reason: 'invalid_username' };
    if (!email) return { ok: false, reason: 'invalid_email' };
    if (!isValidPassword(input.password)) return { ok: false, reason: 'invalid_password' };
    if (this.findByUsername(username)) return { ok: false, reason: 'username_taken' };
    if (this.findByEmail(email)) return { ok: false, reason: 'email_taken' };

    const salt = randomBytes(16).toString('hex');
    const passwordHash = await hashPassword(input.password, salt);
    if (this.findByUsername(username)) return { ok: false, reason: 'username_taken' };
    if (this.findByEmail(email)) return { ok: false, reason: 'email_taken' };

    let playerId = sanitizePlayerId(input.playerId);
    if (this.findByPlayerId(playerId)) {
      playerId = randomUUID();
    }

    const now = Date.now();
    const user = {
      id: randomBytes(16).toString('hex'),
      username,
      email,
      emailVerified: false,
      passwordSalt: salt,
      passwordHash,
      playerId,
      survivorProgress: applyTrustedProgress(emptyProgress(), input.survivorProgress),
      cosmetics: sanitizeCosmetics(input.cosmetics),
      role: 'user',
      banned: false,
      bannedAt: null,
      bannedReason: null,
      createdAt: now,
      emailCode: null,
      resetCode: null,
    };
    this.data.users.push(user);
    this.persist();
    return { ok: true, user };
  }

  /**
   * @param {string} username
   * @param {string} password
   */
  verifyLogin(username, password) {
    return this.exclusive(() => this.verifyLoginUnlocked(username, password));
  }

  /**
   * @param {string} username
   * @param {string} password
   */
  async verifyLoginUnlocked(username, password) {
    if (!isValidPassword(password)) return null;
    const identifier = typeof username === 'string' ? username.trim() : '';
    const user =
      (identifier ? this.findByUsername(identifier) : null) ??
      (identifier ? this.findByEmail(identifier) : null);
    const hash = await hashPassword(password, user?.passwordSalt ?? DUMMY_SALT);
    const left = Buffer.from(hash, 'hex');
    const right = Buffer.from(String(user?.passwordHash ?? DUMMY_HASH), 'hex');
    if (left.length !== right.length || !timingSafeEqual(left, right) || !user) return null;
    ensureModerationFields(user);
    return user;
  }

  /**
   * @param {string} userId
   */
  createSession(userId) {
    return this.exclusive(() => this.createSessionUnlocked(userId));
  }

  /**
   * @param {string} userId
   */
  createSessionUnlocked(userId) {
    this.purgeExpired();
    const user = this.findById(userId);
    if (user) {
      ensureModerationFields(user);
      if (user.banned) throw new Error('account_banned');
    }
    const token = randomBytes(32).toString('hex');
    const tokenHash = sha256Hex(token);
    const session = {
      tokenHash,
      userId,
      createdAt: Date.now(),
      expiresAt: Date.now() + SESSION_TTL_MS,
    };
    this.data.sessions.push(session);
    this.persist();
    return { token, expiresAt: session.expiresAt };
  }

  /**
   * @param {string | undefined} token
   */
  getSessionUser(token) {
    return this.exclusive(() => this.getSessionUserUnlocked(token));
  }

  /**
   * @param {string | undefined} token
   */
  getSessionUserUnlocked(token) {
    if (!token) return null;
    this.purgeExpired();
    const tokenHash = sha256Hex(token);
    const session = this.data.sessions.find((row) => row.tokenHash === tokenHash);
    if (!session) return null;
    const user = this.findById(session.userId);
    if (!user) return null;
    ensureModerationFields(user);
    if (user.banned) return null;
    return user;
  }

  /**
   * @param {string} username
   * @param {boolean} banned
   * @param {string | null | undefined} [reason]
   */
  setBanned(username, banned, reason) {
    return this.exclusive(() => this.setBannedUnlocked(username, banned, reason));
  }

  /**
   * @param {string} username
   * @param {boolean} banned
   * @param {string | null | undefined} [reason]
   */
  setBannedUnlocked(username, banned, reason) {
    const user = this.findByUsername(typeof username === 'string' ? username.trim() : '');
    if (!user) return { ok: false, reason: 'not_found' };
    ensureModerationFields(user);
    if (banned) {
      user.banned = true;
      user.bannedAt = Date.now();
      user.bannedReason = sanitizeBanReason(reason);
      this.destroyUserSessionsUnlocked(user.id);
    } else {
      user.banned = false;
      user.bannedAt = null;
      user.bannedReason = null;
      this.persist();
    }
    return { ok: true, user };
  }

  /**
   * @param {string} username
   * @param {'user' | 'admin'} role
   */
  setRole(username, role) {
    return this.exclusive(() => this.setRoleUnlocked(username, role));
  }

  /**
   * @param {string} username
   * @param {'user' | 'admin'} role
   */
  setRoleUnlocked(username, role) {
    if (role !== 'user' && role !== 'admin') return { ok: false, reason: 'invalid_role' };
    const user = this.findByUsername(typeof username === 'string' ? username.trim() : '');
    if (!user) return { ok: false, reason: 'not_found' };
    ensureModerationFields(user);
    if (isSuperAdminUsername(user.username) && role !== 'admin') {
      return { ok: false, reason: 'cannot_modify_super_admin' };
    }
    user.role = role;
    this.persist();
    return { ok: true, user };
  }

  /**
   * @param {string | undefined} token
   */
  destroySession(token) {
    return this.exclusive(() => {
      this.destroySessionUnlocked(token);
    });
  }

  /**
   * @param {string | undefined} token
   */
  destroySessionUnlocked(token) {
    if (!token) return;
    const tokenHash = sha256Hex(token);
    const next = this.data.sessions.filter((row) => row.tokenHash !== tokenHash);
    if (next.length !== this.data.sessions.length) {
      this.data.sessions = next;
      this.persist();
    }
  }

  /**
   * @param {string} userId
   */
  destroyUserSessionsUnlocked(userId) {
    this.data.sessions = this.data.sessions.filter((row) => row.userId !== userId);
    this.persist();
  }

  /**
   * @param {object} user
   * @param {'email' | 'reset'} kind
   */
  issueCode(user, kind) {
    return this.exclusive(() => this.issueCodeUnlocked(user, kind));
  }

  /**
   * @param {object} user
   * @param {'email' | 'reset'} kind
   */
  issueCodeUnlocked(user, kind) {
    const code = String(randomInt(CODE_MIN, CODE_MAX));
    const payload = {
      hash: sha256Hex(`${user.id}:${code}`),
      expiresAt: Date.now() + CODE_TTL_MS,
      failures: 0,
    };
    if (kind === 'email') user.emailCode = payload;
    else user.resetCode = payload;
    this.persist();
    return code;
  }

  /**
   * @param {object} user
   * @param {'email' | 'reset'} kind
   * @param {string} code
   */
  consumeCode(user, kind, code) {
    return this.exclusive(() => this.consumeCodeUnlocked(user, kind, code));
  }

  /**
   * @param {object} user
   * @param {'email' | 'reset'} kind
   * @param {string} code
   */
  consumeCodeUnlocked(user, kind, code) {
    const slot = kind === 'email' ? user.emailCode : user.resetCode;
    if (!slot || slot.expiresAt <= Date.now()) return false;
    if ((slot.failures ?? 0) >= MAX_CODE_FAILURES) {
      if (kind === 'email') user.emailCode = null;
      else user.resetCode = null;
      this.persist();
      return false;
    }
    const digits = String(code ?? '').replace(/\D/g, '');
    if (!/^\d{8}$/.test(digits)) return false;
    const left = Buffer.from(slot.hash, 'hex');
    const right = Buffer.from(sha256Hex(`${user.id}:${digits}`), 'hex');
    if (left.length !== right.length || !timingSafeEqual(left, right)) {
      slot.failures = (slot.failures ?? 0) + 1;
      if (slot.failures >= MAX_CODE_FAILURES) {
        if (kind === 'email') user.emailCode = null;
        else user.resetCode = null;
      }
      this.persist();
      return false;
    }
    if (kind === 'email') {
      user.emailVerified = true;
      user.emailCode = null;
    } else {
      user.resetCode = null;
    }
    this.persist();
    return true;
  }

  /**
   * @param {object} user
   * @param {string} password
   */
  setPassword(user, password) {
    return this.exclusive(() => this.setPasswordUnlocked(user, password));
  }

  /**
   * @param {object} user
   * @param {string} password
   */
  async setPasswordUnlocked(user, password) {
    if (!isValidPassword(password)) return false;
    const salt = randomBytes(16).toString('hex');
    const passwordHash = await hashPassword(password, salt);
    user.passwordSalt = salt;
    user.passwordHash = passwordHash;
    this.destroyUserSessionsUnlocked(user.id);
    this.persist();
    return true;
  }

  /**
   * @param {string} email
   * @param {string} code
   * @param {string} password
   */
  resetPasswordWithCode(email, code, password) {
    return this.exclusive(() => this.resetPasswordWithCodeUnlocked(email, code, password));
  }

  /**
   * @param {string} email
   * @param {string} code
   * @param {string} password
   */
  async resetPasswordWithCodeUnlocked(email, code, password) {
    if (!isValidPassword(password)) return { ok: false, reason: 'invalid_password' };
    const user = this.findForRecovery(email);
    if (
      !user ||
      !(this.consumeCodeUnlocked(user, 'reset', code) || this.consumeCodeUnlocked(user, 'email', code))
    ) {
      return { ok: false, reason: 'invalid_code' };
    }
    await this.setPasswordUnlocked(user, password);
    return { ok: true, user };
  }

  /**
   * @param {object} user
   * @param {ReturnType<typeof sanitizeSurvivorProgress>} progress
   * @param {ReturnType<typeof sanitizeCosmetics> | undefined} [cosmetics]
   */
  saveProgress(user, progress, cosmetics) {
    return this.exclusive(() => {
      user.survivorProgress = applyTrustedProgress(user.survivorProgress, progress);
      if (cosmetics !== undefined) {
        user.cosmetics = sanitizeCosmetics(cosmetics);
      } else if (!user.cosmetics) {
        user.cosmetics = sanitizeCosmetics(null);
      }
      this.persist();
    });
  }

  /**
   * @param {object} user
   * @param {unknown} cosmetics
   */
  saveCosmetics(user, cosmetics) {
    return this.exclusive(() => {
      user.cosmetics = sanitizeCosmetics(cosmetics);
      this.persist();
    });
  }

  /**
   * @param {string} userId
   */
  deleteUser(userId) {
    return this.exclusive(() => this.deleteUserUnlocked(userId));
  }

  /**
   * @param {string} userId
   */
  deleteUserUnlocked(userId) {
    const user = this.findById(userId);
    if (!user) return null;
    this.data.users = this.data.users.filter((row) => row.id !== userId);
    this.destroyUserSessionsUnlocked(userId);
    return user;
  }

  /**
   * @param {object} user
   */
  publicUser(user) {
    ensureModerationFields(user);
    return {
      id: user.id,
      username: user.username,
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
      playerId: user.playerId,
      role: isSuperAdminUsername(user.username) ? 'admin' : user.role === 'admin' ? 'admin' : 'user',
      createdAt: user.createdAt,
      survivorProgress: normalizeProgressShape(user.survivorProgress),
      cosmetics: sanitizeCosmetics(user.cosmetics),
    };
  }

  /**
   * @param {object} user
   */
  ensureModerationFields(user) {
    return ensureModerationFields(user);
  }
}
