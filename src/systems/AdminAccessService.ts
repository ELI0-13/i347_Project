import { ADMIN_CONSOLE_UNLOCKED } from '../config/buildFlags';
import { getCurrentAccount } from './AccountService';
import { getLeaderboardIdentity } from './LeaderboardService';

export interface AdminAccessState {
  allowed: boolean;
  isSuperAdmin: boolean;
  whitelist: string[];
}

const API_BASE = '/api/admin';

let cachedAccess: AdminAccessState | null = null;

const EMPTY_ACCESS: AdminAccessState = {
  allowed: false,
  isSuperAdmin: false,
  whitelist: [],
};

const UNLOCKED_ACCESS: AdminAccessState = {
  allowed: true,
  isSuperAdmin: false,
  whitelist: [],
};

export function isSuperAdminName(displayName: string): boolean {
  return displayName.trim().toLowerCase() === 'theblueone';
}

export function getCachedAdminAccess(): AdminAccessState {
  return cachedAccess ?? EMPTY_ACCESS;
}

export function isAdminAccessAllowed(): boolean {
  return getCachedAdminAccess().allowed;
}

export function isSuperAdminAccess(): boolean {
  return getCachedAdminAccess().isSuperAdmin;
}

export async function refreshAdminAccess(): Promise<AdminAccessState> {
  if (import.meta.env.VITE_ADMIN_CONSOLE === 'false') {
    cachedAccess = EMPTY_ACCESS;
    return cachedAccess;
  }
  if (ADMIN_CONSOLE_UNLOCKED) {
    cachedAccess = UNLOCKED_ACCESS;
    return cachedAccess;
  }
  if (!getCurrentAccount()) {
    cachedAccess = EMPTY_ACCESS;
    return cachedAccess;
  }
  try {
    const response = await fetch(`${API_BASE}/access`, {
      cache: 'no-store',
      credentials: 'include',
    });
    if (!response.ok) {
      cachedAccess = EMPTY_ACCESS;
      return cachedAccess;
    }
    const body = (await response.json()) as Partial<AdminAccessState>;
    cachedAccess = {
      allowed: body.allowed === true,
      isSuperAdmin: body.isSuperAdmin === true,
      whitelist: Array.isArray(body.whitelist) ? body.whitelist : [],
    };
    return cachedAccess;
  } catch {
    cachedAccess = EMPTY_ACCESS;
    return cachedAccess;
  }
}

export async function grantAdminAccess(targetName: string): Promise<AdminAccessState> {
  const { displayName } = getLeaderboardIdentity();
  const response = await fetch(`${API_BASE}/whitelist`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      actorName: displayName,
      targetName,
      action: 'grant',
    }),
  });
  const body = (await response.json()) as { ok?: boolean; whitelist?: string[] };
  if (body.ok && body.whitelist) {
    cachedAccess = {
      allowed: true,
      isSuperAdmin: true,
      whitelist: body.whitelist,
    };
  }
  return getCachedAdminAccess();
}

export async function revokeAdminAccess(targetName: string): Promise<AdminAccessState> {
  const { displayName } = getLeaderboardIdentity();
  const response = await fetch(`${API_BASE}/whitelist`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      actorName: displayName,
      targetName,
      action: 'revoke',
    }),
  });
  const body = (await response.json()) as { ok?: boolean; whitelist?: string[] };
  if (body.ok && body.whitelist) {
    cachedAccess = {
      allowed: true,
      isSuperAdmin: true,
      whitelist: body.whitelist,
    };
  }
  return getCachedAdminAccess();
}

export async function wipeSurvivorLeaderboards(scope: 'all' | 'difficulty', difficulty?: string): Promise<boolean> {
  const { displayName } = getLeaderboardIdentity();
  const response = await fetch(`${API_BASE}/leaderboard/wipe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      actorName: displayName,
      mode: 'survivor',
      scope,
      difficulty,
    }),
  });
  const body = (await response.json()) as { ok?: boolean };
  return body.ok === true;
}
