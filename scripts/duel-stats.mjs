import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sanitizeDisplayName, sanitizePlayerId } from './leaderboard-store.mjs';
import { resolvePersistentDataPath } from './resolve-data-path.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataPath = resolvePersistentDataPath(root, 'DUEL_STATS_DATA', 'duel-stats.json');

/**
 * @typedef {{ playerId: string, displayName: string, wins: number, losses: number, updatedAt: string }} DuelPlayerStats
 */

export class DuelStatsStore {
  /** @type {Map<string, DuelPlayerStats>} */
  #players = new Map();

  constructor(filePath = dataPath) {
    this.filePath = filePath;
    this.load();
  }

  load() {
    this.#players.clear();
    if (!existsSync(this.filePath)) return;
    try {
      const raw = readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed?.players) ? parsed.players : [];
      for (const row of list) {
        if (!row || typeof row.playerId !== 'string') continue;
        const playerId = sanitizePlayerId(row.playerId);
        this.#players.set(playerId, {
          playerId,
          displayName: sanitizeDisplayName(row.displayName),
          wins: Math.max(0, Number(row.wins) || 0),
          losses: Math.max(0, Number(row.losses) || 0),
          updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : new Date().toISOString(),
        });
      }
    } catch {
      this.#players.clear();
    }
  }

  save() {
    const dir = dirname(this.filePath);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const payload = {
      players: [...this.#players.values()].sort((a, b) => b.wins - a.wins || a.losses - b.losses),
    };
    const tmp = `${this.filePath}.tmp`;
    writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
    renameSync(tmp, this.filePath);
  }

  /** @returns {DuelPlayerStats} */
  #touch(playerId, displayName) {
    const id = sanitizePlayerId(playerId);
    const existing = this.#players.get(id);
    const next = {
      playerId: id,
      displayName: sanitizeDisplayName(displayName || existing?.displayName || 'Anonymous'),
      wins: existing?.wins ?? 0,
      losses: existing?.losses ?? 0,
      updatedAt: new Date().toISOString(),
    };
    this.#players.set(id, next);
    return next;
  }

  recordWin(playerId, displayName) {
    const row = this.#touch(playerId, displayName);
    row.wins += 1;
    row.updatedAt = new Date().toISOString();
    this.save();
  }

  recordLoss(playerId, displayName) {
    const row = this.#touch(playerId, displayName);
    row.losses += 1;
    row.updatedAt = new Date().toISOString();
    this.save();
  }

  /**
   * @param {number} limit
   */
  getLeaderboard(limit = 10) {
    const minMatches = 1;
    const rows = [...this.#players.values()]
      .map((row) => {
        const matches = row.wins + row.losses;
        const winRate = matches > 0 ? (row.wins / matches) * 100 : 0;
        return { ...row, matches, winRate };
      })
      .filter((row) => row.matches >= minMatches)
      .sort((a, b) => {
        if (b.wins !== a.wins) return b.wins - a.wins;
        if (b.winRate !== a.winRate) return b.winRate - a.winRate;
        return a.losses - b.losses;
      })
      .slice(0, limit)
      .map((row, index) => ({
        rank: index + 1,
        playerId: row.playerId,
        displayName: row.displayName,
        wins: row.wins,
        losses: row.losses,
        winRate: Math.round(row.winRate * 10) / 10,
      }));

    return { entries: rows };
  }
}

/** @type {DuelStatsStore | null} */
let store = null;

export function getDuelStatsStore() {
  if (!store) store = new DuelStatsStore();
  return store;
}
