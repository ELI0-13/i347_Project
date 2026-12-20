import { formatScore } from '../config/ScoreConfig';
import { DIFFICULTY_ORDER, type Difficulty } from '../core/DifficultyConfig';

export type LeaderboardMode = 'survivor' | 'roguelike';

export interface LeaderboardEntry {
  rank: number;
  id: string;
  playerId: string;
  displayName: string;
  mode: LeaderboardMode;
  difficulty: string;
  kills: number;
  timeSec: number;
  level: number;
  chunks: number;
  score: number;
  createdAt: string;
}

export type LeaderboardPeriod = 'all' | 'week' | 'last_week';

export interface LeaderboardBoard {
  boardKey: string;
  period?: LeaderboardPeriod;
  entries: LeaderboardEntry[];
}

export interface LeaderboardSubmitPayload {
  mode: LeaderboardMode;
  difficulty?: Difficulty;
  /** Gameplay run score — used for ranking. */
  score: number;
  kills: number;
  timeSec?: number;
  level?: number;
  chunks?: number;
  adminUsed?: boolean;
}

export interface LeaderboardSubmitResult {
  accepted: boolean;
  reason?: string;
  rank?: number;
  isPersonalBest?: boolean;
  isWeekPersonalBest?: boolean;
  board?: LeaderboardBoard;
  weekBoard?: LeaderboardBoard;
  entry?: LeaderboardEntry;
}

const PLAYER_STORAGE_KEY = 'beatdown_leaderboard_player_v1';
const API_BASE = '/api/leaderboard';
/** Polling interval — avoids long-lived SSE through HTTP/3/CDN proxies (QUIC drops). */
const LEADERBOARD_POLL_MS = 25_000;

function randomId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface LeaderboardIdentity {
  playerId: string;
  displayName: string;
}

export function getLeaderboardIdentity(): LeaderboardIdentity {
  try {
    const raw = localStorage.getItem(PLAYER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LeaderboardIdentity>;
      if (typeof parsed.playerId === 'string' && parsed.playerId.length >= 8) {
        return {
          playerId: parsed.playerId,
          displayName: typeof parsed.displayName === 'string' && parsed.displayName.trim()
            ? parsed.displayName.trim().slice(0, 20)
            : 'Anonymous',
        };
      }
    }
  } catch {
    // ignore
  }

  const identity: LeaderboardIdentity = {
    playerId: randomId(),
    displayName: 'Anonymous',
  };
  try {
    localStorage.setItem(PLAYER_STORAGE_KEY, JSON.stringify(identity));
  } catch {
    // ignore
  }
  return identity;
}

/** True once the player has a non-default claimed display name stored locally. */
export function hasClaimedLeaderboardName(): boolean {
  const name = getLeaderboardIdentity().displayName.trim();
  return name.length > 0 && name.toLowerCase() !== 'anonymous';
}

export interface ClaimDisplayNameResult {
  ok: boolean;
  reason?: 'taken' | 'invalid_name' | 'offline';
  displayName?: string;
}

export function setLeaderboardDisplayName(displayName: string): LeaderboardIdentity {
  const identity = getLeaderboardIdentity();
  const next = {
    ...identity,
    displayName: displayName.trim().slice(0, 20) || 'Anonymous',
  };
  try {
    localStorage.setItem(PLAYER_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

/** Forget the current player id so a later account cannot inherit another user's scores. */
export function resetAnonymousLeaderboardIdentity(): LeaderboardIdentity {
  const identity: LeaderboardIdentity = {
    playerId: randomId(),
    displayName: 'Anonymous',
  };
  try {
    localStorage.setItem(PLAYER_STORAGE_KEY, JSON.stringify(identity));
  } catch {
    // ignore
  }
  return identity;
}

export async function claimLeaderboardDisplayName(displayName: string): Promise<ClaimDisplayNameResult> {
  const identity = getLeaderboardIdentity();
  const trimmed = displayName.trim();
  if (!trimmed) {
    return { ok: false, reason: 'invalid_name' };
  }

  try {
    const response = await fetch(`${API_BASE}/claim-name`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerId: identity.playerId,
        displayName: trimmed,
      }),
    });
    if (!response.ok && response.status !== 409) {
      return { ok: false, reason: 'offline' };
    }
    const body = (await response.json()) as ClaimDisplayNameResult;
    if (body.ok && body.displayName) {
      const next = { ...identity, displayName: body.displayName };
      try {
        localStorage.setItem(PLAYER_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return { ok: true, displayName: body.displayName };
    }
    return {
      ok: false,
      reason: body.reason === 'taken' ? 'taken' : 'invalid_name',
    };
  } catch {
    return { ok: false, reason: 'offline' };
  }
}

export function boardKeyFor(mode: LeaderboardMode, difficulty: Difficulty): string {
  return mode === 'roguelike' ? 'roguelike:all' : `survivor:${difficulty}`;
}

export async function fetchLeaderboardBoard(
  mode: LeaderboardMode,
  difficulty: Difficulty,
  limit = 8,
  period: LeaderboardPeriod = 'all',
): Promise<LeaderboardBoard | null> {
  try {
    const params = new URLSearchParams({
      mode,
      difficulty,
      limit: String(limit),
      period,
    });
    const response = await fetch(`${API_BASE}?${params.toString()}`, {
      credentials: 'include',
      cache: 'no-store',
    });
    if (!response.ok) return null;
    return (await response.json()) as LeaderboardBoard;
  } catch {
    return null;
  }
}

export async function submitLeaderboardScore(
  payload: LeaderboardSubmitPayload,
  displayName?: string,
): Promise<LeaderboardSubmitResult | null> {
  const identity = getLeaderboardIdentity();
  let playerId = identity.playerId;
  let resolvedName = displayName ?? identity.displayName;

  try {
    const { getCurrentAccount } = await import('./AccountService');
    const account = getCurrentAccount();
    if (account) {
      playerId = account.playerId;
      resolvedName = account.username;
      try {
        localStorage.setItem(
          PLAYER_STORAGE_KEY,
          JSON.stringify({ playerId: account.playerId, displayName: account.username }),
        );
      } catch {
        // ignore
      }
    }
  } catch {
    // Account module unavailable — use local identity.
  }

  try {
    const response = await fetch(API_BASE, {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        playerId,
        displayName: resolvedName,
      }),
    });
    if (!response.ok) return null;
    return (await response.json()) as LeaderboardSubmitResult;
  } catch {
    return null;
  }
}

export async function checkLeaderboardOnline(): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE}/health`, { cache: 'no-store' });
    if (!response.ok) return false;
    const body = (await response.json()) as { ok?: boolean };
    return body.ok === true;
  } catch {
    return false;
  }
}

export type LeaderboardStreamCallback = (board: LeaderboardBoard) => void;

export function subscribeLeaderboardStream(
  mode: LeaderboardMode,
  difficulty: Difficulty,
  onUpdate: LeaderboardStreamCallback,
  limit = 8,
  period: LeaderboardPeriod = 'all',
): () => void {
  let closed = false;

  const refresh = async () => {
    if (closed) return;
    const board = await fetchLeaderboardBoard(mode, difficulty, limit, period);
    if (closed || !board) return;
    onUpdate(board);
  };

  void refresh();
  const timer = setInterval(() => void refresh(), LEADERBOARD_POLL_MS);

  return () => {
    closed = true;
    clearInterval(timer);
  };
}

export function subscribeAllSurvivorStreams(
  onUpdate: (difficulty: Difficulty, board: LeaderboardBoard, period: LeaderboardPeriod) => void,
  limit = 5,
  period: LeaderboardPeriod = 'all',
): () => void {
  let closed = false;

  const refresh = async () => {
    if (closed) return;
    const boards = await fetchAllSurvivorBoards(limit, period);
    if (closed) return;
    for (const difficulty of DIFFICULTY_ORDER) {
      const board = boards[difficulty];
      if (board) onUpdate(difficulty, board, period);
    }
  };

  void refresh();
  const timer = setInterval(() => void refresh(), LEADERBOARD_POLL_MS);

  return () => {
    closed = true;
    clearInterval(timer);
  };
}

export async function fetchAllSurvivorBoards(
  limit = 5,
  period: LeaderboardPeriod = 'all',
): Promise<Record<Difficulty, LeaderboardBoard | null>> {
  const pairs = await Promise.all(
    DIFFICULTY_ORDER.map(async (difficulty) => {
      const board = await fetchLeaderboardBoard('survivor', difficulty, limit, period);
      return [difficulty, board] as const;
    }),
  );
  return Object.fromEntries(pairs) as Record<Difficulty, LeaderboardBoard | null>;
}

/** UTC Monday 00:00 for the current week. */
export function getLeaderboardWeekStartMs(): number {
  const now = new Date();
  const day = now.getUTCDay();
  const daysSinceMonday = (day + 6) % 7;
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysSinceMonday);
}

export function getMsUntilNextLeaderboardWeek(): number {
  const nextWeek = getLeaderboardWeekStartMs() + 7 * 24 * 60 * 60 * 1000;
  return Math.max(1000, nextWeek - Date.now());
}

function truncateWinnerName(name: string, max = 14): string {
  if (name.length <= max) return name;
  return `${name.slice(0, max - 1)}…`;
}

/** Top survivor scorer from last week's boards (highest score across difficulties). */
export async function fetchLastWeekSurvivorWinner(): Promise<string | null> {
  const boards = await fetchAllSurvivorBoards(1, 'last_week');
  let best: LeaderboardEntry | null = null;
  for (const difficulty of DIFFICULTY_ORDER) {
    const entry = boards[difficulty]?.entries[0];
    if (!entry) continue;
    if (!best || entry.score > best.score) best = entry;
  }
  return best ? truncateWinnerName(best.displayName) : null;
}

interface SurvivorLbColWidths {
  rank: number;
  name: number;
  kills: number;
  time: number;
  score: number;
}

interface SurvivorLbDetailColWidths extends SurvivorLbColWidths {
  date: number;
}

const SURVIVOR_LB_COMPACT_WIDTHS: SurvivorLbColWidths = {
  rank: 3,
  name: 8,
  kills: 5,
  time: 5,
  score: 7,
};

const SURVIVOR_LB_DETAIL_WIDTHS: SurvivorLbDetailColWidths = {
  rank: 3,
  name: 8,
  kills: 5,
  time: 5,
  score: 7,
  date: 5,
};

/** Compact score for fixed-width leaderboard columns. */
export function formatLeaderboardScore(score: number): string {
  const v = Math.max(0, Math.round(score));
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 10_000) return `${Math.round(v / 1000)}K`;
  return formatScore(v);
}

function survivorLbFormatTime(timeSec: number): string {
  const mins = Math.floor(timeSec / 60);
  const secs = timeSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function survivorLbTruncateName(name: string, max: number): string {
  if (name.length <= max) return name.padEnd(max, ' ');
  return `${name.slice(0, max - 1)}…`;
}

function survivorLbFormatCells(
  cells: { rank: string; name: string; kills: string; time: string; score: string },
  widths: SurvivorLbColWidths,
): string {
  const rank = cells.rank.padEnd(widths.rank).slice(0, widths.rank);
  const name = cells.name.padEnd(widths.name).slice(0, widths.name);
  const kills = cells.kills.padStart(widths.kills).slice(-widths.kills);
  const time = cells.time.padStart(widths.time).slice(-widths.time);
  const score = cells.score.padStart(widths.score).slice(-widths.score);
  return `${rank}${name} ${kills} ${time} ${score}`;
}

function survivorLbFormatDetailCells(
  cells: { rank: string; name: string; kills: string; time: string; score: string; date: string },
  widths: SurvivorLbDetailColWidths,
): string {
  const rank = cells.rank.padEnd(widths.rank).slice(0, widths.rank);
  const name = cells.name.padEnd(widths.name).slice(0, widths.name);
  const kills = cells.kills.padStart(widths.kills).slice(-widths.kills);
  const time = cells.time.padStart(widths.time).slice(-widths.time);
  const score = cells.score.padStart(widths.score).slice(-widths.score);
  const date = cells.date.padStart(widths.date).slice(-widths.date);
  return `${rank}${name} ${kills} ${time} ${score} ${date}`;
}

function survivorLbFormatEntryDate(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${mm}/${dd}`;
}

function survivorLbLegend(widths: SurvivorLbColWidths): string {
  return survivorLbFormatCells(
    { rank: '#', name: 'Name', kills: 'Kills', time: 'Time', score: 'Score' },
    widths,
  );
}

function survivorLbDetailLegend(widths: SurvivorLbDetailColWidths): string {
  return survivorLbFormatDetailCells(
    { rank: '#', name: 'Name', kills: 'Kills', time: 'Time', score: 'Score', date: 'Date' },
    widths,
  );
}

function survivorLbEmptyRow(slot: number, widths: SurvivorLbColWidths): string {
  return survivorLbFormatCells(
    {
      rank: `${String(slot).padStart(2, ' ')}.`,
      name: '—',
      kills: '—',
      time: '—',
      score: '—',
    },
    widths,
  );
}

function survivorLbDetailEmptyRow(slot: number, widths: SurvivorLbDetailColWidths): string {
  return survivorLbFormatDetailCells(
    {
      rank: `${String(slot).padStart(2, ' ')}.`,
      name: '—',
      kills: '—',
      time: '—',
      score: '—',
      date: '—',
    },
    widths,
  );
}

function survivorLbEntryRow(entry: LeaderboardEntry, widths: SurvivorLbColWidths): string {
  return survivorLbFormatCells(
    {
      rank: `${String(entry.rank).padStart(2, ' ')}.`,
      name: survivorLbTruncateName(entry.displayName, widths.name),
      kills: String(entry.kills),
      time: survivorLbFormatTime(entry.timeSec),
      score: formatLeaderboardScore(entry.score),
    },
    widths,
  );
}

function survivorLbDetailEntryRow(entry: LeaderboardEntry, widths: SurvivorLbDetailColWidths): string {
  return survivorLbFormatDetailCells(
    {
      rank: `${String(entry.rank).padStart(2, ' ')}.`,
      name: survivorLbTruncateName(entry.displayName, widths.name),
      kills: String(entry.kills),
      time: survivorLbFormatTime(entry.timeSec),
      score: formatLeaderboardScore(entry.score),
      date: survivorLbFormatEntryDate(entry.createdAt),
    },
    widths,
  );
}

export function formatSurvivorColumnEntry(entry: LeaderboardEntry | undefined, slot: number): string {
  if (!entry) return survivorLbEmptyRow(slot, SURVIVOR_LB_COMPACT_WIDTHS);
  return survivorLbEntryRow(entry, SURVIVOR_LB_COMPACT_WIDTHS);
}

/** Column labels aligned with {@link formatSurvivorColumnEntry}. */
export const SURVIVOR_LB_COMPACT_LEGEND = survivorLbLegend(SURVIVOR_LB_COMPACT_WIDTHS);

export function formatSurvivorDetailEntry(entry: LeaderboardEntry | undefined, slot: number): string {
  if (!entry) return survivorLbDetailEmptyRow(slot, SURVIVOR_LB_DETAIL_WIDTHS);
  return survivorLbDetailEntryRow(entry, SURVIVOR_LB_DETAIL_WIDTHS);
}

/** Column labels aligned with {@link formatSurvivorDetailEntry}. */
export const SURVIVOR_LB_DETAIL_LEGEND = survivorLbDetailLegend(SURVIVOR_LB_DETAIL_WIDTHS);

export function formatLeaderboardLine(entry: LeaderboardEntry, mode: LeaderboardMode): string {
  const name = entry.displayName.padEnd(12, ' ').slice(0, 12);
  const time = survivorLbFormatTime(entry.timeSec);
  const score = formatLeaderboardScore(entry.score);
  if (mode === 'roguelike') {
    return `${entry.rank}. ${name} ${entry.kills}K · ${time} · ${score}`;
  }
  return `${entry.rank}. ${name} ${entry.kills}K · ${time} · ${score}`;
}

export function formatSubmitRankMessage(result: LeaderboardSubmitResult | null): string {
  if (!result) return 'Leaderboard offline';
  if (!result.accepted) {
    if (result.reason === 'admin_used') return 'Run invalidated (admin used)';
    if (result.reason === 'name_not_claimed') return 'Claim your leaderboard name in Settings';
    if (result.reason === 'not_personal_best') return 'Not a personal or weekly best';
    if (result.reason === 'rate_limited') return 'Score already submitted';
    return '';
  }
  if (result.rank && result.rank <= 10) {
    return `Global rank #${result.rank}!`;
  }
  if (result.isPersonalBest) return 'New personal best recorded';
  return '';
}

export function formatWeekSubmitRankMessage(result: LeaderboardSubmitResult | null): string {
  if (!result?.accepted || !result.weekBoard || !result.entry) return '';
  const weekEntry = result.weekBoard.entries.find((entry) => entry.id === result.entry?.id);
  if (weekEntry && weekEntry.rank <= 10) {
    return `This week: #${weekEntry.rank}`;
  }
  if (result.isWeekPersonalBest) return 'Weekly personal best recorded';
  return '';
}
