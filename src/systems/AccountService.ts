import {
  getLeaderboardIdentity,
  resetAnonymousLeaderboardIdentity,
  setLeaderboardDisplayName,
} from './LeaderboardService';
import {
  getSurvivorSkillTreeState,
  replaceSurvivorSkillTreeState,
  resetSurvivorSkillTreeState,
  subscribeSurvivorSkillTree,
  type SurvivorSkillTreeState,
} from './SurvivorSkillTreeStore';
import {
  getCosmeticLoadout,
  replaceCosmeticLoadout,
  resetCosmeticLoadout,
  subscribeCosmetics,
  type CosmeticLoadout,
} from './CosmeticStore';

const API_BASE = '/api/account';
const ONBOARD_KEY = 'beatdown_account_onboarding_v1';

export interface AccountInfo {
  id: string;
  username: string;
  email: string;
  emailVerified: boolean;
  playerId: string;
  role?: 'user' | 'admin';
  createdAt: number;
  survivorProgress: SurvivorSkillTreeState;
  cosmetics: CosmeticLoadout;
}

export type AccountFailReason =
  | 'invalid_username'
  | 'invalid_email'
  | 'invalid_password'
  | 'username_taken'
  | 'email_taken'
  | 'invalid_credentials'
  | 'banned'
  | 'invalid_code'
  | 'unauthorized'
  | 'rate_limited'
  | 'mail_failed'
  | 'offline';

export interface AccountResult {
  ok: boolean;
  reason?: AccountFailReason;
  account?: AccountInfo | null;
  mailSent?: boolean;
}

let currentAccount: AccountInfo | null = null;
let syncTimer: number | undefined;
let unsubscribeTree: (() => void) | undefined;
let unsubscribeCosmetics: (() => void) | undefined;

function parseReason(value: unknown): AccountFailReason {
  const allowed: AccountFailReason[] = [
    'invalid_username',
    'invalid_email',
    'invalid_password',
    'username_taken',
    'email_taken',
    'invalid_credentials',
    'banned',
    'invalid_code',
    'unauthorized',
    'rate_limited',
    'mail_failed',
    'offline',
  ];
  return allowed.includes(value as AccountFailReason) ? (value as AccountFailReason) : 'offline';
}

async function request(path: string, init?: RequestInit): Promise<AccountResult> {
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      credentials: 'include',
      cache: 'no-store',
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    const body = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      reason?: string;
      account?: AccountInfo | null;
      mailSent?: boolean;
    };
    if (!response.ok || body.ok === false) {
      return { ok: false, reason: parseReason(body.reason) };
    }
    if (body.account) {
      if (path === '/login' || path === '/register' || path === '/reset-password' || path === '/recover-complete') {
        applyAccount(body.account, { overwriteProgress: true });
      } else if (path === '/progress') {
        currentAccount = body.account;
      } else if (path !== '/me') {
        applyAccount(body.account, { overwriteProgress: false });
      }
    }
    return {
      ok: true,
      account: body.account ?? currentAccount,
      mailSent: body.mailSent,
    };
  } catch {
    return { ok: false, reason: 'offline' };
  }
}

function applyAccount(account: AccountInfo, options: { overwriteProgress: boolean }): void {
  currentAccount = account;
  try {
    localStorage.setItem(
      'beatdown_leaderboard_player_v1',
      JSON.stringify({ playerId: account.playerId, displayName: account.username }),
    );
  } catch {
    setLeaderboardDisplayName(account.username);
  }
  markAccountOnboardingCompleted();
  if (options.overwriteProgress) {
    if (account.survivorProgress) {
      replaceSurvivorSkillTreeState(account.survivorProgress);
    }
    if (account.cosmetics) {
      replaceCosmeticLoadout(account.cosmetics);
    }
  }
}

export function getCurrentAccount(): AccountInfo | null {
  return currentAccount;
}

export function isLoggedIn(): boolean {
  return currentAccount !== null;
}

export function hasCompletedAccountOnboarding(): boolean {
  if (currentAccount) return true;
  try {
    const raw = localStorage.getItem(ONBOARD_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { skipped?: boolean; completed?: boolean };
    return parsed.skipped === true || parsed.completed === true;
  } catch {
    return false;
  }
}

export function markAccountOnboardingSkipped(): void {
  try {
    localStorage.setItem(ONBOARD_KEY, JSON.stringify({ skipped: true }));
  } catch {
    // ignore
  }
  resetAnonymousLeaderboardIdentity();
}

export function markAccountOnboardingCompleted(): void {
  try {
    localStorage.setItem(ONBOARD_KEY, JSON.stringify({ completed: true }));
  } catch {
    // ignore
  }
}

export function accountErrorMessage(reason?: AccountFailReason): string {
  switch (reason) {
    case 'invalid_username':
      return 'Enter a valid username (2–20 characters).';
    case 'invalid_email':
      return 'Enter a valid email address.';
    case 'invalid_password':
      return 'Password must be at least 8 characters.';
    case 'username_taken':
      return 'That username is already taken.';
    case 'email_taken':
      return 'That email is already in use. Log in or use Forgot password.';
    case 'invalid_credentials':
      return 'Username or password is incorrect.';
    case 'banned':
      return 'This account has been suspended.';
    case 'invalid_code':
      return 'That code is invalid or expired.';
    case 'rate_limited':
      return 'Too many attempts. Wait a minute and try again.';
    case 'unauthorized':
      return 'You need to be logged in.';
    case 'mail_failed':
      return 'Could not send email. Try again in a moment.';
    default:
      return 'Could not reach the server. Try again in a moment.';
  }
}

function queueProgressPush(): void {
  if (!currentAccount) return;
  if (syncTimer !== undefined) window.clearTimeout(syncTimer);
  syncTimer = window.setTimeout(() => {
    syncTimer = undefined;
    void pushSurvivorProgress();
  }, 400);
}

export async function pushSurvivorProgress(): Promise<void> {
  if (!currentAccount) return;
  await request('/progress', {
    method: 'PUT',
    body: JSON.stringify({
      survivorProgress: getSurvivorSkillTreeState(),
      cosmetics: getCosmeticLoadout(),
    }),
  });
}

export function startAccountProgressSync(): void {
  unsubscribeTree?.();
  unsubscribeCosmetics?.();
  unsubscribeTree = subscribeSurvivorSkillTree(() => {
    queueProgressPush();
  });
  unsubscribeCosmetics = subscribeCosmetics(() => {
    queueProgressPush();
  });
}

export async function bootstrapAccount(): Promise<AccountInfo | null> {
  const result = await request('/me');
  if (result.ok && result.account) {
    const already = currentAccount?.id === result.account.id;
    applyAccount(result.account, { overwriteProgress: !already });
    startAccountProgressSync();
    return result.account;
  }
  currentAccount = null;
  startAccountProgressSync();
  return null;
}

export async function registerAccount(input: {
  username: string;
  email: string;
  password: string;
}): Promise<AccountResult> {
  return request('/register', {
    method: 'POST',
    body: JSON.stringify({
      username: input.username,
      email: input.email,
      password: input.password,
      playerId: getLeaderboardIdentity().playerId,
      survivorProgress: getSurvivorSkillTreeState(),
      cosmetics: getCosmeticLoadout(),
    }),
  });
}

export async function loginAccount(username: string, password: string): Promise<AccountResult> {
  return request('/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

function stopQueuedProgressPush(): void {
  if (syncTimer !== undefined) {
    window.clearTimeout(syncTimer);
    syncTimer = undefined;
  }
}

function clearLocalAccountProgress(): void {
  stopQueuedProgressPush();
  resetSurvivorSkillTreeState();
  resetCosmeticLoadout();
}

export async function logoutAccount(): Promise<void> {
  await request('/logout', { method: 'POST', body: '{}' });
  currentAccount = null;
  clearLocalAccountProgress();
  resetAnonymousLeaderboardIdentity();
}

export async function deleteAccount(password: string): Promise<AccountResult> {
  const result = await request('/delete', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  if (result.ok) {
    currentAccount = null;
    clearLocalAccountProgress();
    resetAnonymousLeaderboardIdentity();
  }
  return result;
}

export async function confirmAccountEmail(code: string): Promise<AccountResult> {
  return request('/confirm-email', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export async function resendConfirmEmail(): Promise<AccountResult> {
  return request('/confirm-email/resend', { method: 'POST', body: '{}' });
}

export async function requestPasswordReset(email: string): Promise<AccountResult> {
  return request('/recover', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function resetAccountPassword(input: {
  email: string;
  code: string;
  password: string;
}): Promise<AccountResult> {
  return request('/recover-complete', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
