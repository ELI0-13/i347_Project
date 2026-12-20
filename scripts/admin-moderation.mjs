import { ensureModerationFields, isAdminUser, isSuperAdminUsername } from './account-store.mjs';

/**
 * @param {import('./account-store.mjs').AccountStore} accounts
 * @param {import('./leaderboard-store.mjs').LeaderboardStore} leaderboards
 * @param {unknown} username
 */
export function buildAdminUserLookup(accounts, leaderboards, username) {
  const raw = typeof username === 'string' ? username.trim() : '';
  if (!raw) return { ok: false, reason: 'invalid_username' };
  const user = accounts.findByUsername(raw);
  if (!user) return { ok: false, reason: 'not_found' };
  ensureModerationFields(user);
  const role = isSuperAdminUsername(user.username)
    ? 'admin'
    : user.role === 'admin'
      ? 'admin'
      : 'user';
  return {
    ok: true,
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
      playerId: user.playerId,
      role,
      banned: Boolean(user.banned),
      bannedAt: user.bannedAt ?? null,
      bannedReason: user.bannedReason ?? null,
      createdAt: user.createdAt,
      claimedName: leaderboards.getClaimedDisplayName(user.playerId) || null,
    },
    entries: leaderboards.getEntriesForPlayer(user.playerId, 30),
  };
}

/**
 * @param {object | null | undefined} account
 * @param {{ superOnly?: boolean }} [options]
 */
export function assertAdminActor(account, options = {}) {
  if (!account || !isAdminUser(account)) {
    return { ok: false, reason: 'forbidden', status: 403 };
  }
  if (options.superOnly && !isSuperAdminUsername(account.username)) {
    return { ok: false, reason: 'super_admin_required', status: 403 };
  }
  return { ok: true, account };
}
