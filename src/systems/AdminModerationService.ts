import { isSuperAdminAccess } from './AdminAccessService';

const API_BASE = '/api/admin';

export interface AdminUserSummary {
  id: string;
  username: string;
  email: string;
  emailVerified: boolean;
  playerId: string;
  role: 'user' | 'admin';
  banned: boolean;
  bannedAt: number | null;
  bannedReason: string | null;
  createdAt: number;
  claimedName: string | null;
}

export interface AdminLeaderboardEntry {
  id: string;
  playerId: string;
  displayName: string;
  mode: string;
  difficulty: string;
  score: number;
  kills: number;
  timeSec: number;
  level: number;
  createdAt: string;
}

export interface AdminLookupResult {
  ok: boolean;
  reason?: string;
  user?: AdminUserSummary;
  entries?: AdminLeaderboardEntry[];
}

export interface AdminActionResult {
  ok: boolean;
  reason?: string;
  mailSent?: boolean;
  user?: AdminUserSummary;
}

async function postJson(path: string, body: Record<string, unknown>): Promise<AdminActionResult> {
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => ({}))) as AdminActionResult;
    if (!response.ok || data.ok === false) {
      return { ok: false, reason: data.reason ?? 'failed' };
    }
    return data;
  } catch {
    return { ok: false, reason: 'offline' };
  }
}

export async function lookupAdminUser(username: string): Promise<AdminLookupResult> {
  try {
    const params = new URLSearchParams({ username: username.trim() });
    const response = await fetch(`${API_BASE}/users/lookup?${params.toString()}`, {
      credentials: 'include',
      cache: 'no-store',
    });
    const data = (await response.json().catch(() => ({}))) as AdminLookupResult;
    if (!response.ok || data.ok === false) {
      return { ok: false, reason: data.reason ?? 'failed' };
    }
    return data;
  } catch {
    return { ok: false, reason: 'offline' };
  }
}

export function deleteLeaderboardEntry(entryId: string): Promise<AdminActionResult> {
  return postJson('/leaderboard/entry/delete', { entryId });
}

export function releaseDisplayName(displayName: string): Promise<AdminActionResult> {
  return postJson('/names/release', { displayName });
}

export function banUser(username: string, reason?: string): Promise<AdminActionResult> {
  return postJson('/users/ban', { username, reason: reason ?? null });
}

export function unbanUser(username: string): Promise<AdminActionResult> {
  return postJson('/users/unban', { username });
}

export function grantAccountAdmin(username: string): Promise<AdminActionResult> {
  return postJson('/users/grant-admin', { username });
}

export function revokeAccountAdmin(username: string): Promise<AdminActionResult> {
  return postJson('/users/revoke-admin', { username });
}

export function canManageAdminRoles(): boolean {
  return isSuperAdminAccess();
}
