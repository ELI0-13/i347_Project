export interface DuelLeaderboardEntry {
  rank: number;
  playerId: string;
  displayName: string;
  wins: number;
  losses: number;
  winRate: number;
}

export interface DuelLeaderboardBoard {
  entries: DuelLeaderboardEntry[];
}

export interface DuelPresence {
  online: number;
  inQueue: number;
  inLobby: number;
  inMatch: number;
  looking: number;
}

export async function fetchDuelPresence(): Promise<DuelPresence | null> {
  try {
    const response = await fetch('/api/pvp/presence', { cache: 'no-store' });
    if (!response.ok) return null;
    const body = (await response.json()) as Partial<DuelPresence>;
    if (typeof body.online !== 'number') return null;
    return {
      online: body.online,
      inQueue: body.inQueue ?? 0,
      inLobby: body.inLobby ?? 0,
      inMatch: body.inMatch ?? 0,
      looking: body.looking ?? (body.inQueue ?? 0) + (body.inLobby ?? 0),
    };
  } catch {
    return null;
  }
}

export function formatDuelPresenceLine(presence: DuelPresence | null): string {
  if (!presence) return 'Checking duel lobby activity…';
  const onlineLabel = presence.online === 1 ? '1 player online' : `${presence.online} players online`;
  if (presence.looking <= 0) {
    return `${onlineLabel} · no one in queue yet`;
  }
  const lookingLabel = presence.looking === 1
    ? '1 looking for a duel'
    : `${presence.looking} looking for duels`;
  const detail: string[] = [];
  if (presence.inQueue > 0) {
    detail.push(presence.inQueue === 1 ? '1 in quick match' : `${presence.inQueue} in quick match`);
  }
  if (presence.inLobby > 0) {
    detail.push(presence.inLobby === 1 ? '1 in lobbies' : `${presence.inLobby} in lobbies`);
  }
  const breakdown = detail.length > 0 ? ` (${detail.join(' · ')})` : '';
  return `${onlineLabel} · ${lookingLabel}${breakdown}`;
}

export async function fetchDuelLeaderboard(limit = 8): Promise<DuelLeaderboardEntry[]> {
  try {
    const params = new URLSearchParams({ limit: String(limit) });
    const response = await fetch(`/api/pvp/leaderboard?${params.toString()}`, { cache: 'no-store' });
    if (!response.ok) return [];
    const body = (await response.json()) as DuelLeaderboardBoard;
    return Array.isArray(body.entries) ? body.entries : [];
  } catch {
    return [];
  }
}

export function formatDuelLeaderboardRow(entry: DuelLeaderboardEntry | undefined, slot: number): string {
  if (!entry) {
    return `${String(slot).padStart(2, ' ')}. ${'—'.padEnd(10)} ${'—'.padStart(4)} ${'—'.padStart(5)}`;
  }
  const name = entry.displayName.length > 10
    ? `${entry.displayName.slice(0, 9)}…`
    : entry.displayName.padEnd(10);
  const wins = String(entry.wins).padStart(4);
  const winRate = `${entry.winRate.toFixed(1)}%`.padStart(5);
  return `${String(entry.rank).padStart(2, ' ')}. ${name} ${wins} ${winRate}`;
}

export const DUEL_LB_LEGEND = '#  Name       Wins  Win%';
