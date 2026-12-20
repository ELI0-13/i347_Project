import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

const MAX_ENTRIES = 100;
const SUBMIT_COOLDOWN_MS = 30_000;
const VALID_MODES = new Set(['survivor', 'roguelike']);
const VALID_DIFFICULTIES = new Set(['newbie', 'easy', 'medium', 'hard']);
const SUPER_ADMIN_NAME = 'theblueone';

/** @typedef {{ id: string, playerId: string, displayName: string, mode: string, difficulty: string, kills: number, timeSec: number, level: number, chunks: number, score: number, createdAt: string }} LeaderboardEntry */

/**
 * @param {string} mode
 * @param {string} difficulty
 */
export function boardKey(mode, difficulty) {
  if (mode === 'roguelike') return 'roguelike:all';
  return `survivor:${difficulty}`;
}

/**
 * Legacy fallback when clients omit gameplay score (pre–score-system submits).
 * @param {string} mode
 * @param {{ kills: number, timeSec?: number, level?: number, chunks?: number }} stats
 */
export function computeScore(mode, stats) {
  if (mode === 'roguelike') {
    return stats.kills * 10_000 + (stats.chunks ?? 0);
  }
  return (stats.timeSec ?? 0) * 1_000_000 + stats.kills * 1_000 + (stats.level ?? 1);
}

/**
 * @param {unknown} payload
 * @param {string} mode
 * @param {{ kills: number, timeSec: number, level: number, chunks: number }} stats
 */
export function resolveSubmitScore(payload, mode, stats) {
  const raw = Number(payload.score);
  if (Number.isFinite(raw) && raw > 0) {
    return clampInt(raw, 1, 99_999_999);
  }
  return computeScore(mode, stats);
}

/**
 * @param {unknown} value
 */
function clampInt(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

/**
 * @param {unknown} value
 */
export function sanitizeDisplayName(value) {
  const raw = typeof value === 'string' ? value.trim() : '';
  const cleaned = raw.replace(/[^\w\s\-'.]/gi, '').replace(/\s+/g, ' ').slice(0, 20);
  return cleaned || 'Anonymous';
}

/**
 * @param {unknown} value
 */
export function sanitizePlayerId(value) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (/^[a-f0-9-]{8,64}$/i.test(raw)) return raw.toLowerCase();
  return randomUUID();
}

/**
 * @param {unknown} value
 */
export function normalizeAdminName(value) {
  return sanitizeDisplayName(value).toLowerCase();
}

/**
 * @param {string} iso
 */
export function isEntryInCurrentWeek(iso) {
  return isEntryInWeekRange(iso, getWeekStartMs(), Number.POSITIVE_INFINITY);
}

export function getWeekStartMs() {
  const now = new Date();
  const day = now.getUTCDay();
  const daysSinceMonday = (day + 6) % 7;
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysSinceMonday);
}

export function getLastWeekStartMs() {
  return getWeekStartMs() - 7 * 24 * 60 * 60 * 1000;
}

/**
 * @param {string} iso
 * @param {number} startMs
 * @param {number} endMs
 */
export function isEntryInWeekRange(iso, startMs, endMs) {
  const created = Date.parse(iso);
  if (!Number.isFinite(created)) return false;
  return created >= startMs && created < endMs;
}

export function isSuperAdminName(name) {
  return normalizeAdminName(name) === SUPER_ADMIN_NAME;
}

/** Case-insensitive unique key for display names. */
export function normalizeDisplayNameKey(name) {
  return normalizeAdminName(name);
}

/**
 * @param {LeaderboardEntry[]} board
 * @param {string} playerId
 * @param {{ currentWeek?: boolean }} options
 * @returns {LeaderboardEntry | null}
 */
function getPlayerBestEntry(board, playerId, options = {}) {
  let entries = board.filter((entry) => sanitizePlayerId(entry.playerId) === playerId);
  if (options.currentWeek) {
    entries = entries.filter((entry) => isEntryInCurrentWeek(entry.createdAt));
  }
  if (entries.length === 0) return null;
  return entries.reduce((best, entry) =>
    !best || entry.score > best.score ? entry : best,
  );
}

/**
 * @param {LeaderboardEntry[]} entries
 */
function sortBoardEntries(entries) {
  return [...entries].sort((a, b) => b.score - a.score || a.createdAt.localeCompare(b.createdAt));
}

/**
 * Keep only each player's highest-scoring row on a board.
 * @param {LeaderboardEntry[]} entries
 * @returns {LeaderboardEntry[]}
 */
export function dedupeBoardByPlayer(entries) {
  /** @type {Map<string, LeaderboardEntry>} */
  const bestByPlayer = new Map();

  for (const entry of entries) {
    if (!entry?.playerId) continue;
    const playerId = sanitizePlayerId(entry.playerId);
    const normalized = { ...entry, playerId };
    const prev = bestByPlayer.get(playerId);
    if (
      !prev ||
      normalized.score > prev.score ||
      (normalized.score === prev.score && normalized.createdAt.localeCompare(prev.createdAt) < 0)
    ) {
      bestByPlayer.set(playerId, normalized);
    }
  }

  return [...bestByPlayer.values()];
}

export class LeaderboardStore {
  /** @param {string} filePath */
  constructor(filePath) {
    this.filePath = filePath;
    /** @type {{ boards: Record<string, LeaderboardEntry[]>, lastSubmit: Record<string, number>, adminWhitelist: string[], nameClaims: Record<string, string>, playerNames: Record<string, string> }} */
    this.data = {
      boards: {},
      lastSubmit: {},
      adminWhitelist: ['TheBlueOne'],
      nameClaims: {},
      playerNames: {},
    };
    this.load();
  }

  load() {
    if (!existsSync(this.filePath)) {
      this.persist();
      return;
    }
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8'));
      this.data = {
        boards: parsed.boards && typeof parsed.boards === 'object' ? parsed.boards : {},
        lastSubmit: parsed.lastSubmit && typeof parsed.lastSubmit === 'object' ? parsed.lastSubmit : {},
        adminWhitelist: Array.isArray(parsed.adminWhitelist)
          ? parsed.adminWhitelist.map((name) => sanitizeDisplayName(name)).filter(Boolean)
          : ['TheBlueOne'],
        nameClaims: parsed.nameClaims && typeof parsed.nameClaims === 'object' ? parsed.nameClaims : {},
        playerNames: parsed.playerNames && typeof parsed.playerNames === 'object' ? parsed.playerNames : {},
      };
      this.ensureSuperAdminWhitelisted();
      this.rebuildNameClaimsFromBoards();
      this.dedupeAllBoards();
    } catch {
      this.data = {
        boards: {},
        lastSubmit: {},
        adminWhitelist: ['TheBlueOne'],
        nameClaims: {},
        playerNames: {},
      };
      this.persist();
    }
  }

  rebuildNameClaimsFromBoards() {
    if (Object.keys(this.data.nameClaims).length > 0) return;
    for (const entries of Object.values(this.data.boards)) {
      if (!Array.isArray(entries)) continue;
      for (const entry of entries) {
        if (!entry?.playerId || !entry?.displayName) continue;
        const key = normalizeDisplayNameKey(entry.displayName);
        if (key === 'anonymous') continue;
        if (!this.data.nameClaims[key]) {
          this.data.nameClaims[key] = entry.playerId;
          this.data.playerNames[entry.playerId] = sanitizeDisplayName(entry.displayName);
        }
      }
    }
    if (Object.keys(this.data.nameClaims).length > 0) {
      this.persist();
    }
  }

  /**
   * @param {string} playerId
   */
  releaseNamesForPlayer(playerId) {
    for (const [key, owner] of Object.entries(this.data.nameClaims)) {
      if (owner === playerId) {
        delete this.data.nameClaims[key];
      }
    }
    delete this.data.playerNames[playerId];
  }

  /**
   * @param {unknown} displayName
   */
  releaseDisplayName(displayName) {
    const name = sanitizeDisplayName(displayName);
    const key = normalizeDisplayNameKey(name);
    if (!key || key === 'anonymous') {
      return { ok: false, reason: 'invalid_name' };
    }
    const owner = this.data.nameClaims[key];
    if (!owner) {
      return { ok: false, reason: 'not_found' };
    }
    delete this.data.nameClaims[key];
    if (this.data.playerNames[owner] && normalizeDisplayNameKey(this.data.playerNames[owner]) === key) {
      delete this.data.playerNames[owner];
    }
    this.persist();
    return { ok: true, displayName: name, playerId: owner };
  }

  /**
   * @param {string} entryId
   */
  deleteEntryById(entryId) {
    const id = typeof entryId === 'string' ? entryId.trim() : '';
    if (!id) return { ok: false, reason: 'invalid_id' };
    /** @type {string[]} */
    const updatedBoards = [];
    let found = null;
    for (const [key, entries] of Object.entries(this.data.boards)) {
      if (!Array.isArray(entries)) continue;
      const next = entries.filter((entry) => {
        if (entry.id === id) {
          found = entry;
          return false;
        }
        return true;
      });
      if (next.length !== entries.length) {
        this.data.boards[key] = next;
        updatedBoards.push(key);
      }
    }
    if (!found) return { ok: false, reason: 'not_found' };
    this.persist();
    return { ok: true, entry: found, updatedBoards };
  }

  /**
   * @param {string} playerId
   * @param {number} [limit]
   */
  getEntriesForPlayer(playerId, limit = 20) {
    const id = sanitizePlayerId(playerId);
    const cap = Math.max(1, Math.min(100, Math.floor(Number(limit) || 20)));
    /** @type {object[]} */
    const matches = [];
    for (const entries of Object.values(this.data.boards)) {
      if (!Array.isArray(entries)) continue;
      for (const entry of entries) {
        if (sanitizePlayerId(entry.playerId) === id) matches.push({ ...entry });
      }
    }
    matches.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return matches.slice(0, cap);
  }

  /**
   * @param {string} playerId
   */
  getClaimedDisplayName(playerId) {
    const id = sanitizePlayerId(playerId);
    const name = this.data.playerNames[id];
    return typeof name === 'string' && name ? name : '';
  }

  /**
   * @param {unknown} displayName
   * @param {string} [exceptPlayerId]
   */
  isDisplayNameTaken(displayName, exceptPlayerId = '') {
    const name = sanitizeDisplayName(displayName);
    const key = normalizeDisplayNameKey(name);
    if (!key || key === 'anonymous') return false;
    const owner = this.data.nameClaims[key];
    if (!owner) return false;
    const except = typeof exceptPlayerId === 'string' ? exceptPlayerId.trim().toLowerCase() : '';
    return owner !== except;
  }

  /**
   * Update displayName on every stored score for this player.
   * @param {string} playerId
   * @param {string} displayName
   * @returns {string[]} board keys that were modified
   */
  syncDisplayNameOnBoards(playerId, displayName) {
    const id = sanitizePlayerId(playerId);
    const name = sanitizeDisplayName(displayName);
    const updatedBoards = [];

    for (const [key, entries] of Object.entries(this.data.boards)) {
      if (!Array.isArray(entries)) continue;
      let changed = false;
      for (const entry of entries) {
        if (entry.playerId === id && entry.displayName !== name) {
          entry.displayName = name;
          changed = true;
        }
      }
      if (changed) updatedBoards.push(key);
    }

    return updatedBoards;
  }

  /**
   * Bind a registered account username to its player id, superseding stale anonymous claims.
   * @param {string} playerId
   * @param {unknown} displayName
   */
  claimDisplayNameForAccount(playerId, displayName) {
    const id = sanitizePlayerId(playerId);
    const name = sanitizeDisplayName(displayName);
    if (!name || name === 'Anonymous') {
      return { ok: false, reason: 'invalid_name' };
    }

    const key = normalizeDisplayNameKey(name);
    const owner = this.data.nameClaims[key];
    if (owner && owner !== id) {
      delete this.data.nameClaims[key];
      delete this.data.playerNames[owner];
    }

    this.releaseNamesForPlayer(id);
    this.data.nameClaims[key] = id;
    this.data.playerNames[id] = name;
    const updatedBoards = this.syncDisplayNameOnBoards(id, name);
    this.persist();
    return { ok: true, displayName: name, updatedBoards };
  }

  /**
   * @param {string} playerId
   * @param {unknown} displayName
   */
  claimDisplayName(playerId, displayName) {
    const id = sanitizePlayerId(playerId);
    const name = sanitizeDisplayName(displayName);
    if (!name || name === 'Anonymous') {
      return { ok: false, reason: 'invalid_name' };
    }

    const key = normalizeDisplayNameKey(name);
    const owner = this.data.nameClaims[key];
    if (owner && owner !== id) {
      return { ok: false, reason: 'taken' };
    }

    this.releaseNamesForPlayer(id);
    this.data.nameClaims[key] = id;
    this.data.playerNames[id] = name;
    const updatedBoards = this.syncDisplayNameOnBoards(id, name);
    this.persist();
    return { ok: true, displayName: name, updatedBoards };
  }

  /**
   * @param {string} playerId
   * @param {string} displayName
   */
  playerOwnsDisplayName(playerId, displayName) {
    const id = sanitizePlayerId(playerId);
    const name = sanitizeDisplayName(displayName);
    const key = normalizeDisplayNameKey(name);
    const owner = this.data.nameClaims[key];
    if (!owner) return name === 'Anonymous';
    return owner === id;
  }

  ensureSuperAdminWhitelisted() {
    const hasOwner = this.data.adminWhitelist.some((name) => isSuperAdminName(name));
    if (!hasOwner) {
      this.data.adminWhitelist.unshift('TheBlueOne');
    }
  }

  /** Trim each board to the top scores without collapsing weekly history. */
  dedupeAllBoards() {
    let changed = false;
    for (const [key, entries] of Object.entries(this.data.boards)) {
      if (!Array.isArray(entries)) continue;
      const trimmed = sortBoardEntries(entries).slice(0, MAX_ENTRIES);
      if (trimmed.length !== entries.length) {
        this.data.boards[key] = trimmed;
        changed = true;
      }
    }
    if (changed) {
      this.persist();
    }
  }

  /**
   * @param {string} key
   * @param {LeaderboardEntry[]} entries
   */
  storeBoardEntries(key, entries) {
    this.data.boards[key] = sortBoardEntries(entries).slice(0, MAX_ENTRIES);
  }

  persist() {
    mkdirSync(dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    renameSync(tmp, this.filePath);
  }

  /**
   * @param {string} displayName
   */
  getAdminAccess(displayName) {
    const normalized = normalizeAdminName(displayName);
    const isSuperAdmin = normalized === SUPER_ADMIN_NAME;
    return {
      allowed: isSuperAdmin,
      isSuperAdmin,
      whitelist: isSuperAdmin ? [...this.data.adminWhitelist] : undefined,
    };
  }

  /**
   * @param {string} actorName
   * @param {string} targetName
   */
  grantAdminAccess(actorName, targetName) {
    if (!isSuperAdminName(actorName)) {
      return { ok: false, reason: 'forbidden' };
    }
    const name = sanitizeDisplayName(targetName);
    if (!name || name === 'Anonymous') {
      return { ok: false, reason: 'invalid_name' };
    }
    const exists = this.data.adminWhitelist.some(
      (entry) => normalizeAdminName(entry) === normalizeAdminName(name),
    );
    if (!exists) {
      this.data.adminWhitelist.push(name);
      this.persist();
    }
    return { ok: true, whitelist: [...this.data.adminWhitelist] };
  }

  /**
   * @param {string} actorName
   * @param {string} targetName
   */
  revokeAdminAccess(actorName, targetName) {
    if (!isSuperAdminName(actorName)) {
      return { ok: false, reason: 'forbidden' };
    }
    const targetNorm = normalizeAdminName(targetName);
    if (targetNorm === SUPER_ADMIN_NAME) {
      return { ok: false, reason: 'cannot_revoke_super_admin' };
    }
    const before = this.data.adminWhitelist.length;
    this.data.adminWhitelist = this.data.adminWhitelist.filter(
      (entry) => normalizeAdminName(entry) !== targetNorm,
    );
    if (this.data.adminWhitelist.length === before) {
      return { ok: false, reason: 'not_found' };
    }
    this.persist();
    return { ok: true, whitelist: [...this.data.adminWhitelist] };
  }

  /**
   * @param {string} actorName
   * @param {{ scope?: string, difficulty?: string, mode?: string }} options
   */
  wipeBoards(actorName, options = {}) {
    if (!isSuperAdminName(actorName)) {
      return { ok: false, reason: 'forbidden' };
    }

    const scope = options.scope === 'difficulty' ? 'difficulty' : 'all';
    const mode = options.mode === 'roguelike' ? 'roguelike' : 'survivor';
    const wiped = [];

    if (scope === 'difficulty') {
      const difficulty =
        typeof options.difficulty === 'string' && VALID_DIFFICULTIES.has(options.difficulty)
          ? options.difficulty
          : 'medium';
      const key = boardKey(mode, difficulty);
      delete this.data.boards[key];
      wiped.push(key);
    } else if (mode === 'roguelike') {
      const key = boardKey('roguelike', 'all');
      delete this.data.boards[key];
      wiped.push(key);
    } else {
      for (const difficulty of VALID_DIFFICULTIES) {
        const key = boardKey('survivor', difficulty);
        delete this.data.boards[key];
        wiped.push(key);
      }
    }

    this.persist();
    return { ok: true, wiped };
  }

  /**
   * @param {string} key
   * @param {number} limit
   * @param {{ period?: string }} options
   */
  getBoard(key, limit = 10, options = {}) {
    const period = options.period === 'week' || options.period === 'last_week' ? options.period : 'all';
    let entries = [...(this.data.boards[key] ?? [])];
    if (period === 'week') {
      entries = entries.filter((entry) => isEntryInCurrentWeek(entry.createdAt));
    } else if (period === 'last_week') {
      const weekStart = getLastWeekStartMs();
      const weekEnd = getWeekStartMs();
      entries = entries.filter((entry) => isEntryInWeekRange(entry.createdAt, weekStart, weekEnd));
    }
    entries = dedupeBoardByPlayer(entries);
    entries = sortBoardEntries(entries)
      .slice(0, limit)
      .map((entry, index) => ({ rank: index + 1, ...entry }));
    return { boardKey: key, period, entries };
  }

  /**
   * @param {Record<string, unknown>} payload
   */
  submit(payload) {
    if (payload.adminUsed === true) {
      return { accepted: false, reason: 'admin_used' };
    }

    const mode = typeof payload.mode === 'string' ? payload.mode : '';
    if (!VALID_MODES.has(mode)) {
      return { accepted: false, reason: 'invalid_mode' };
    }

    const difficulty =
      mode === 'survivor'
        ? typeof payload.difficulty === 'string' && VALID_DIFFICULTIES.has(payload.difficulty)
          ? payload.difficulty
          : 'medium'
        : 'all';

    const playerId = sanitizePlayerId(payload.playerId);
    const displayName = sanitizeDisplayName(payload.displayName);
    if (!this.playerOwnsDisplayName(playerId, displayName)) {
      return { accepted: false, reason: 'name_not_claimed' };
    }
    const kills = clampInt(payload.kills, 0, 999_999);
    const timeSec = clampInt(payload.timeSec, 0, 86_400);
    const level = clampInt(payload.level, 1, 999);
    const chunks = clampInt(payload.chunks, 0, 999_999);

    if (mode === 'survivor' && timeSec < 5) {
      return { accepted: false, reason: 'run_too_short' };
    }
    const key = boardKey(mode, difficulty);
    const score = resolveSubmitScore(payload, mode, { kills, timeSec, level, chunks });

    if (score < 1) {
      return { accepted: false, reason: 'empty_run' };
    }
    const cooldownKey = `${playerId}:${key}`;
    const lastAt = this.data.lastSubmit[cooldownKey] ?? 0;
    const now = Date.now();
    if (now - lastAt < SUBMIT_COOLDOWN_MS) {
      return { accepted: false, reason: 'rate_limited' };
    }

    const board = [...(this.data.boards[key] ?? [])];
    const allTimeBest = getPlayerBestEntry(board, playerId);
    const weekBest = getPlayerBestEntry(board, playerId, { currentWeek: true });
    const beatsAllTime = !allTimeBest || score > allTimeBest.score;
    const beatsWeek = !weekBest || score > weekBest.score;

    if (!beatsAllTime && !beatsWeek) {
      return {
        accepted: false,
        reason: 'not_personal_best',
        rank: allTimeBest ? this.getRank(key, allTimeBest.score, allTimeBest.id) : undefined,
      };
    }

    const filtered = board.filter((entry) => {
      if (sanitizePlayerId(entry.playerId) !== playerId) return true;
      return !isEntryInCurrentWeek(entry.createdAt);
    });
    const entry = {
      id: randomUUID(),
      playerId,
      displayName,
      mode,
      difficulty,
      kills,
      timeSec,
      level,
      chunks,
      score,
      createdAt: new Date().toISOString(),
    };

    filtered.push(entry);
    this.storeBoardEntries(key, filtered);
    this.data.lastSubmit[cooldownKey] = now;
    this.persist();

    const rank = this.getRank(key, score, entry.id);
    return {
      accepted: true,
      rank,
      isPersonalBest: beatsAllTime,
      isWeekPersonalBest: beatsWeek,
      board: this.getBoard(key, 10),
      weekBoard: this.getBoard(key, 10, { period: 'week' }),
      entry,
    };
  }

  /**
   * @param {string} key
   * @param {number} score
   * @param {string} entryId
   */
  getRank(key, score, entryId) {
    const board = dedupeBoardByPlayer([...(this.data.boards[key] ?? [])]).sort(
      (a, b) => b.score - a.score || a.createdAt.localeCompare(b.createdAt),
    );
    const index = board.findIndex((entry) => entry.id === entryId);
    if (index >= 0) return index + 1;
    let rank = 1;
    for (const entry of board) {
      if (entry.score > score) rank++;
    }
    return rank;
  }
}
