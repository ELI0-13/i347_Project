import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getLeaderboardStore } from './leaderboard-api.mjs';
import { confirmEmailBody, confirmEmailHtml, sendAccountMail } from './mailer.mjs';
import {
  AccountStore,
  isValidPassword,
  normalizeEmail,
  normalizeUsername,
} from './account-store.mjs';
import { resolvePersistentDataPath } from './resolve-data-path.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataPath = resolvePersistentDataPath(root, 'ACCOUNT_DATA', 'accounts.json');
const COOKIE_NAME = 'flatlined_sid';
const BODY_LIMIT = 32_768;
const RATE_BUCKET_CAP = 5000;

/** @type {AccountStore | null} */
let store = null;

/** @type {Map<string, number[]>} */
const rateBuckets = new Map();

function getStore() {
  if (!store) store = new AccountStore(dataPath);
  return store;
}

export function getAccountStore() {
  return getStore();
}

export function preloadAccountStore() {
  getStore();
}

function recoverIdentifier(body) {
  const raw = body?.email ?? body?.username ?? body?.identifier ?? '';
  return typeof raw === 'string' ? raw.trim() : '';
}

function normalizePathname(pathname) {
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

/**
 * @param {string} address
 */
export function isTrustedProxyHop(address) {
  const ip = String(address || '').replace(/^::ffff:/i, '');
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('10.')) return true;
  if (ip.startsWith('192.168.')) return true;
  return /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip);
}

/**
 * @param {import('node:http').IncomingMessage} req
 */
export function clientIp(req) {
  const remote = req.socket?.remoteAddress || 'unknown';
  if (!isTrustedProxyHop(remote)) return remote;
  const cf = req.headers['cf-connecting-ip'];
  if (typeof cf === 'string' && cf.trim()) return cf.trim();
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return remote;
}

/**
 * @param {string} key
 * @param {number} max
 * @param {number} windowMs
 */
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  if (rateBuckets.size > RATE_BUCKET_CAP) {
    for (const [bucketKey, stamps] of rateBuckets) {
      const live = stamps.filter((stamp) => now - stamp < windowMs);
      if (live.length === 0) rateBuckets.delete(bucketKey);
      else rateBuckets.set(bucketKey, live);
    }
    if (rateBuckets.size > RATE_BUCKET_CAP) rateBuckets.clear();
  }
  const prior = rateBuckets.get(key) ?? [];
  const next = prior.filter((stamp) => now - stamp < windowMs);
  if (next.length >= max) {
    rateBuckets.set(key, next);
    return false;
  }
  next.push(now);
  rateBuckets.set(key, next);
  return true;
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {object} body
 */
function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

/**
 * @param {unknown} err
 */
export function publicError(err) {
  const message = err instanceof Error ? err.message : '';
  if (message === 'payload_too_large') return { status: 413, reason: 'payload_too_large' };
  if (message === 'invalid_json') return { status: 400, reason: 'invalid_json' };
  if (message === 'store_unavailable') return { status: 503, reason: 'offline' };
  if (message) console.error('[account]', message);
  return { status: 400, reason: 'bad_request' };
}

/**
 * @param {import('node:http').IncomingMessage} req
 */
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > BODY_LIMIT) {
        reject(new Error('payload_too_large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('invalid_json'));
      }
    });
    req.on('error', reject);
  });
}

/**
 * @param {import('node:http').IncomingMessage} req
 */
function readCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) {
      try {
        return decodeURIComponent(rest.join('='));
      } catch {
        return '';
      }
    }
  }
  return '';
}

/**
 * @param {import('node:http').IncomingMessage} req
 */
function cookieSecure(req) {
  if (!isTrustedProxyHop(req.socket?.remoteAddress || '')) return false;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') return true;
  return false;
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {import('node:http').IncomingMessage} req
 * @param {string} token
 * @param {number} expiresAt
 */
function setSessionCookie(res, req, token, expiresAt) {
  const maxAge = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (cookieSecure(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {import('node:http').IncomingMessage} req
 */
function clearSessionCookie(res, req) {
  const parts = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (cookieSecure(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

/**
 * @param {object} user
 */
function sessionBody(user) {
  return { ok: true, account: getStore().publicUser(user) };
}

/**
 * @param {object} user
 */
async function sendConfirmEmail(user) {
  const code = await getStore().issueCode(user, 'email');
  const sent = await sendAccountMail({
    to: user.email,
    subject: 'Confirm your Flatlined email',
    text: confirmEmailBody(user.username, code),
    html: confirmEmailHtml(user.username, code),
  });
  console.log(
    `[account] code mail to ${maskEmail(user.email)} ${sent ? 'ok' : 'FAILED'}`,
  );
  return sent;
}

function maskEmail(email) {
  const raw = String(email || '');
  const at = raw.indexOf('@');
  if (at <= 0) return '(invalid)';
  return `${raw[0]}***${raw.slice(at)}`;
}

/**
 * @param {object} user
 */
function bindAccountLeaderboard(user) {
  if (!user?.playerId || !user?.username) return;
  getLeaderboardStore().claimDisplayNameForAccount(user.playerId, user.username);
}

/**
 * @param {import('node:http').IncomingMessage} req
 */
export async function getSessionAccount(req) {
  return getStore().getSessionUser(readCookie(req, COOKIE_NAME));
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {URL} url
 */
async function handleAccount(req, res, url) {
  const accounts = getStore();
  const ip = clientIp(req);

  if (req.method === 'GET' && url.pathname === '/api/account/health') {
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/account/me') {
    const user = await accounts.getSessionUser(readCookie(req, COOKIE_NAME));
    if (!user) {
      sendJson(res, 200, { ok: true, account: null });
      return true;
    }
    bindAccountLeaderboard(user);
    sendJson(res, 200, sessionBody(user));
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/account/register') {
    if (!rateLimit(`register:${ip}`, 8, 60 * 60 * 1000)) {
      sendJson(res, 429, { ok: false, reason: 'rate_limited' });
      return true;
    }
    const body = await readJsonBody(req);
    const username = normalizeUsername(body.username);
    const email = normalizeEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';
    const playerId = typeof body.playerId === 'string' ? body.playerId : '';
    const survivorProgress = body.survivorProgress;

    if (!username) {
      sendJson(res, 400, { ok: false, reason: 'invalid_username' });
      return true;
    }
    if (!email) {
      sendJson(res, 400, { ok: false, reason: 'invalid_email' });
      return true;
    }
    if (!isValidPassword(password)) {
      sendJson(res, 400, { ok: false, reason: 'invalid_password' });
      return true;
    }
    if (accounts.findByUsername(username)) {
      sendJson(res, 409, { ok: false, reason: 'username_taken' });
      return true;
    }
    if (accounts.findByEmail(email)) {
      sendJson(res, 409, { ok: false, reason: 'email_taken' });
      return true;
    }
    if (getLeaderboardStore().isDisplayNameTaken(username, playerId)) {
      sendJson(res, 409, { ok: false, reason: 'username_taken' });
      return true;
    }

    const created = await accounts.createUser({
      username,
      email,
      password,
      playerId,
      survivorProgress,
      cosmetics: body.cosmetics,
    });
    if (!created.ok) {
      sendJson(
        res,
        created.reason === 'email_taken' || created.reason === 'username_taken' ? 409 : 400,
        { ok: false, reason: created.reason },
      );
      return true;
    }

    bindAccountLeaderboard(created.user);
    const mailSent = await sendConfirmEmail(created.user);
    const session = await accounts.createSession(created.user.id);
    setSessionCookie(res, req, session.token, session.expiresAt);
    sendJson(res, 201, { ...sessionBody(created.user), mailSent });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/account/login') {
    if (!rateLimit(`login:${ip}`, 12, 15 * 60 * 1000)) {
      sendJson(res, 429, { ok: false, reason: 'rate_limited' });
      return true;
    }
    const body = await readJsonBody(req);
    const username = typeof body.username === 'string' ? body.username : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const user = await accounts.verifyLogin(username, password);
    if (!user) {
      sendJson(res, 200, { ok: false, reason: 'invalid_credentials' });
      return true;
    }
    accounts.ensureModerationFields(user);
    if (user.banned) {
      sendJson(res, 403, { ok: false, reason: 'banned' });
      return true;
    }
    bindAccountLeaderboard(user);
    const session = await accounts.createSession(user.id);
    setSessionCookie(res, req, session.token, session.expiresAt);
    sendJson(res, 200, sessionBody(user));
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/account/logout') {
    await accounts.destroySession(readCookie(req, COOKIE_NAME));
    clearSessionCookie(res, req);
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/account/delete') {
    const user = await accounts.getSessionUser(readCookie(req, COOKIE_NAME));
    if (!user) {
      sendJson(res, 401, { ok: false, reason: 'unauthorized' });
      return true;
    }
    const body = await readJsonBody(req);
    const password = typeof body.password === 'string' ? body.password : '';
    const verified = await accounts.verifyLogin(user.username, password);
    if (!verified) {
      sendJson(res, 401, { ok: false, reason: 'invalid_credentials' });
      return true;
    }
    getLeaderboardStore().releaseNamesForPlayer(user.playerId);
    getLeaderboardStore().persist();
    await accounts.deleteUser(user.id);
    clearSessionCookie(res, req);
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (req.method === 'PUT' && url.pathname === '/api/account/progress') {
    const user = await accounts.getSessionUser(readCookie(req, COOKIE_NAME));
    if (!user) {
      sendJson(res, 401, { ok: false, reason: 'unauthorized' });
      return true;
    }
    if (!rateLimit(`progress:${user.id}`, 40, 15 * 60 * 1000)) {
      sendJson(res, 429, { ok: false, reason: 'rate_limited' });
      return true;
    }
    const body = await readJsonBody(req);
    await accounts.saveProgress(user, body.survivorProgress, body.cosmetics);
    sendJson(res, 200, sessionBody(user));
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/account/confirm-email') {
    const user = await accounts.getSessionUser(readCookie(req, COOKIE_NAME));
    if (!user) {
      sendJson(res, 401, { ok: false, reason: 'unauthorized' });
      return true;
    }
    if (!rateLimit(`confirm:${user.id}`, 8, 15 * 60 * 1000)) {
      sendJson(res, 429, { ok: false, reason: 'rate_limited' });
      return true;
    }
    const body = await readJsonBody(req);
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!(await accounts.consumeCode(user, 'email', code))) {
      sendJson(res, 400, { ok: false, reason: 'invalid_code' });
      return true;
    }
    sendJson(res, 200, sessionBody(user));
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/account/confirm-email/resend') {
    const user = await accounts.getSessionUser(readCookie(req, COOKIE_NAME));
    if (!user) {
      sendJson(res, 401, { ok: false, reason: 'unauthorized' });
      return true;
    }
    if (user.emailVerified) {
      sendJson(res, 200, sessionBody(user));
      return true;
    }
    if (!rateLimit(`confirm-resend:${user.id}`, 3, 15 * 60 * 1000)) {
      sendJson(res, 429, { ok: false, reason: 'rate_limited' });
      return true;
    }
    const mailSent = await sendConfirmEmail(user);
    if (!mailSent) {
      sendJson(res, 503, { ok: false, reason: 'mail_failed' });
      return true;
    }
    sendJson(res, 200, { ok: true, mailSent: true });
    return true;
  }

  if (
    req.method === 'POST' &&
    (url.pathname === '/api/account/forgot-password' || url.pathname === '/api/account/recover')
  ) {
    if (!rateLimit(`forgot:${ip}`, 12, 15 * 60 * 1000)) {
      sendJson(res, 429, { ok: false, reason: 'rate_limited' });
      return true;
    }
    const body = await readJsonBody(req);
    const identifier = recoverIdentifier(body);
    const user = accounts.findForRecovery(identifier);
    if (!user) {
      console.log(
        `[account] recover miss (users=${accounts.userCount()} idLen=${identifier.length} email=${identifier.includes('@') ? 'yes' : 'no'})`,
      );
    } else if (!rateLimit(`forgot-user:${user.id}`, 5, 15 * 60 * 1000)) {
      console.warn('[account] recover rate-limited; skipped send');
    } else {
      await sendConfirmEmail(user);
    }
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (
    req.method === 'POST' &&
    (url.pathname === '/api/account/reset-password' || url.pathname === '/api/account/recover-complete')
  ) {
    if (!rateLimit(`reset:${ip}`, 8, 15 * 60 * 1000)) {
      sendJson(res, 429, { ok: false, reason: 'rate_limited' });
      return true;
    }
    const body = await readJsonBody(req);
    const email = recoverIdentifier(body);
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const user = accounts.findForRecovery(email);
    if (user && !rateLimit(`reset-user:${user.id}`, 5, 15 * 60 * 1000)) {
      sendJson(res, 400, { ok: false, reason: 'invalid_code' });
      return true;
    }
    const reset = await accounts.resetPasswordWithCode(email, code, password);
    if (!reset.ok) {
      sendJson(res, 400, { ok: false, reason: reset.reason });
      return true;
    }
    const session = await accounts.createSession(reset.user.id);
    setSessionCookie(res, req, session.token, session.expiresAt);
    sendJson(res, 200, sessionBody(reset.user));
    return true;
  }

  return false;
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {() => void} next
 */
export async function accountMiddleware(req, res, next) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  url.pathname = normalizePathname(url.pathname);
  if (!url.pathname.startsWith('/api/account')) {
    next();
    return;
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    const handled = await handleAccount(req, res, url);
    if (!handled) {
      sendJson(res, 404, { ok: false, reason: 'not_found' });
    }
  } catch (err) {
    const mapped = publicError(err);
    sendJson(res, mapped.status, { ok: false, reason: mapped.reason });
  }
}
