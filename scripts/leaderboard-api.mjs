import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardKey, LeaderboardStore } from './leaderboard-store.mjs';
import { resolvePersistentDataPath } from './resolve-data-path.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataPath = resolvePersistentDataPath(root, 'LEADERBOARD_DATA', 'leaderboard.json');

/** @type {LeaderboardStore | null} */
let store = null;

/** @type {Map<string, Set<import('node:http').ServerResponse>>} */
const streamClients = new Map();

export function getLeaderboardDataPath() {
  return dataPath;
}

export function getLeaderboardStore() {
  if (!store) {
    console.log(`[leaderboard] data file: ${dataPath}`);
    store = new LeaderboardStore(dataPath);
  }
  return store;
}

function getStore() {
  return getLeaderboardStore();
}

function normalizePathname(pathname) {
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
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
 * @param {import('node:http').IncomingMessage} req
 */
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 16_384) {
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
 * @param {URL} url
 */
function parseBoardQuery(url) {
  const mode = url.searchParams.get('mode') || 'survivor';
  const difficulty = url.searchParams.get('difficulty') || 'medium';
  const limit = Math.min(25, Math.max(1, Number(url.searchParams.get('limit') || 10)));
  const periodParam = url.searchParams.get('period');
  const period =
    periodParam === 'week' ? 'week' : periodParam === 'last_week' ? 'last_week' : 'all';
  return { mode, difficulty, limit, period };
}

/**
 * @param {string} boardKeyValue
 * @param {string} period
 */
function streamChannelKey(boardKeyValue, period) {
  return period === 'week' ? `${boardKeyValue}:week` : boardKeyValue;
}

/**
 * @param {string} channelKey
 * @param {unknown} payload
 */
function broadcastBoard(channelKey, payload) {
  const clients = streamClients.get(channelKey);
  if (!clients?.size) return;
  const message = `data: ${JSON.stringify(payload)}\n\n`;
  for (const client of clients) {
    try {
      client.write(message);
    } catch {
      clients.delete(client);
    }
  }
}

/**
 * @param {string} storageKey
 */
function broadcastBoardPeriods(storageKey) {
  const s = getStore();
  broadcastBoard(storageKey, s.getBoard(storageKey, 10, { period: 'all' }));
  broadcastBoard(streamChannelKey(storageKey, 'week'), s.getBoard(storageKey, 10, { period: 'week' }));
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {URL} url
 */
function handleStream(req, res, url) {
  const { mode, difficulty, limit, period } = parseBoardQuery(url);
  const storageKey = mode === 'roguelike' ? 'roguelike:all' : `survivor:${difficulty}`;
  const board = getStore().getBoard(storageKey, limit, { period });

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
  res.write(': connected\n\n');
  res.write(`data: ${JSON.stringify(board)}\n\n`);

  const channelKey = streamChannelKey(storageKey, period);
  if (!streamClients.has(channelKey)) streamClients.set(channelKey, new Set());
  streamClients.get(channelKey).add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(heartbeat);
    }
  }, 25_000);

  req.on('close', () => {
    clearInterval(heartbeat);
    streamClients.get(channelKey)?.delete(res);
  });
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {URL} url
 */
async function handleAdmin(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/admin/access') {
    try {
      const { getSessionAccount } = await import('./account-api.mjs');
      const { isAdminUser, isSuperAdminUsername } = await import('./account-store.mjs');
      const account = await getSessionAccount(req);
      if (!account) {
        sendJson(res, 200, { allowed: false, isSuperAdmin: false, whitelist: [] });
        return true;
      }
      const isSuperAdmin = isSuperAdminUsername(account.username);
      const allowed = isAdminUser(account);
      sendJson(res, 200, {
        allowed,
        isSuperAdmin,
        whitelist: isSuperAdmin ? [...(getStore().getAdminAccess('TheBlueOne').whitelist ?? [])] : [],
      });
    } catch {
      sendJson(res, 200, { allowed: false, isSuperAdmin: false, whitelist: [] });
    }
    return true;
  }

  const { getSessionAccount, getAccountStore } = await import('./account-api.mjs');
  const { assertAdminActor, buildAdminUserLookup } = await import('./admin-moderation.mjs');
  const { banNoticeBody, banNoticeHtml, sendAccountMail } = await import('./mailer.mjs');
  const actor = await getSessionAccount(req);

  if (req.method === 'GET' && url.pathname === '/api/admin/users/lookup') {
    const gate = assertAdminActor(actor);
    if (!gate.ok) {
      sendJson(res, gate.status, { ok: false, reason: gate.reason });
      return true;
    }
    const result = buildAdminUserLookup(
      getAccountStore(),
      getStore(),
      url.searchParams.get('username') ?? '',
    );
    sendJson(res, result.ok ? 200 : result.reason === 'not_found' ? 404 : 400, result);
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/admin/leaderboard/entry/delete') {
    const gate = assertAdminActor(actor);
    if (!gate.ok) {
      sendJson(res, gate.status, { ok: false, reason: gate.reason });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const entryId = typeof body.entryId === 'string' ? body.entryId : '';
      const result = getStore().deleteEntryById(entryId);
      if (result.ok && result.updatedBoards) {
        for (const key of result.updatedBoards) broadcastBoardPeriods(key);
      }
      sendJson(res, result.ok ? 200 : 404, result);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'bad_request';
      sendJson(res, 400, { ok: false, reason });
    }
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/admin/names/release') {
    const gate = assertAdminActor(actor);
    if (!gate.ok) {
      sendJson(res, gate.status, { ok: false, reason: gate.reason });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const displayName = typeof body.displayName === 'string' ? body.displayName : '';
      const result = getStore().releaseDisplayName(displayName);
      sendJson(res, result.ok ? 200 : 404, result);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'bad_request';
      sendJson(res, 400, { ok: false, reason });
    }
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/admin/users/ban') {
    const gate = assertAdminActor(actor);
    if (!gate.ok) {
      sendJson(res, gate.status, { ok: false, reason: gate.reason });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const username = typeof body.username === 'string' ? body.username : '';
      const reason = typeof body.reason === 'string' ? body.reason : null;
      const accounts = getAccountStore();
      const result = await accounts.setBanned(username, true, reason);
      if (!result.ok) {
        sendJson(res, result.reason === 'not_found' ? 404 : 400, result);
        return true;
      }
      let mailSent = false;
      if (result.user.emailVerified && result.user.email) {
        mailSent = await sendAccountMail({
          to: result.user.email,
          subject: 'Flatlined account suspended',
          text: banNoticeBody(result.user.username, result.user.bannedReason),
          html: banNoticeHtml(result.user.username, result.user.bannedReason),
        });
      }
      sendJson(res, 200, {
        ok: true,
        user: buildAdminUserLookup(accounts, getStore(), result.user.username).user,
        mailSent,
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'bad_request';
      sendJson(res, 400, { ok: false, reason });
    }
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/admin/users/unban') {
    const gate = assertAdminActor(actor);
    if (!gate.ok) {
      sendJson(res, gate.status, { ok: false, reason: gate.reason });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const username = typeof body.username === 'string' ? body.username : '';
      const accounts = getAccountStore();
      const result = await accounts.setBanned(username, false);
      if (!result.ok) {
        sendJson(res, result.reason === 'not_found' ? 404 : 400, result);
        return true;
      }
      sendJson(res, 200, {
        ok: true,
        user: buildAdminUserLookup(accounts, getStore(), result.user.username).user,
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'bad_request';
      sendJson(res, 400, { ok: false, reason });
    }
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/admin/users/grant-admin') {
    const gate = assertAdminActor(actor, { superOnly: true });
    if (!gate.ok) {
      sendJson(res, gate.status, { ok: false, reason: gate.reason });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const username = typeof body.username === 'string' ? body.username : '';
      const result = await getAccountStore().setRole(username, 'admin');
      sendJson(res, result.ok ? 200 : result.reason === 'not_found' ? 404 : 400, result);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'bad_request';
      sendJson(res, 400, { ok: false, reason });
    }
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/admin/users/revoke-admin') {
    const gate = assertAdminActor(actor, { superOnly: true });
    if (!gate.ok) {
      sendJson(res, gate.status, { ok: false, reason: gate.reason });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const username = typeof body.username === 'string' ? body.username : '';
      const result = await getAccountStore().setRole(username, 'user');
      sendJson(
        res,
        result.ok ? 200 : result.reason === 'not_found' ? 404 : result.reason === 'cannot_modify_super_admin' ? 403 : 400,
        result,
      );
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'bad_request';
      sendJson(res, 400, { ok: false, reason });
    }
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/admin/whitelist') {
    try {
      const body = await readJsonBody(req);
      const actorName = typeof body.actorName === 'string' ? body.actorName : '';
      const targetName = typeof body.targetName === 'string' ? body.targetName : '';
      const action = body.action === 'revoke' ? 'revoke' : 'grant';
      const result =
        action === 'revoke'
          ? getStore().revokeAdminAccess(actorName, targetName)
          : getStore().grantAdminAccess(actorName, targetName);
      sendJson(res, result.ok ? 200 : 403, result);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'bad_request';
      sendJson(res, 400, { ok: false, reason });
    }
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/admin/leaderboard/wipe') {
    try {
      const body = await readJsonBody(req);
      const actorName = typeof body.actorName === 'string' ? body.actorName : '';
      const result = getStore().wipeBoards(actorName, {
        scope: body.scope,
        difficulty: body.difficulty,
        mode: body.mode,
      });
      if (result.ok && result.wiped) {
        for (const key of result.wiped) {
          broadcastBoardPeriods(key);
        }
      }
      sendJson(res, result.ok ? 200 : 403, result);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'bad_request';
      sendJson(res, 400, { ok: false, reason });
    }
    return true;
  }

  return false;
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {URL} url
 */
async function handleLeaderboard(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/leaderboard/stream') {
    handleStream(req, res, url);
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/leaderboard') {
    const { mode, difficulty, limit, period } = parseBoardQuery(url);
    const key = mode === 'roguelike' ? 'roguelike:all' : `survivor:${difficulty}`;
    sendJson(res, 200, getStore().getBoard(key, limit, { period }));
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/leaderboard/claim-name') {
    try {
      const body = await readJsonBody(req);
      const playerId = typeof body.playerId === 'string' ? body.playerId : '';
      const displayName = typeof body.displayName === 'string' ? body.displayName : '';
      const result = getStore().claimDisplayName(playerId, displayName);
      if (result.ok && Array.isArray(result.updatedBoards)) {
        for (const key of result.updatedBoards) {
          broadcastBoardPeriods(key);
        }
      }
      sendJson(res, result.ok ? 200 : 409, result);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'bad_request';
      sendJson(res, 400, { ok: false, reason });
    }
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/leaderboard') {
    try {
      const body = await readJsonBody(req);
      let submitBody = body && typeof body === 'object' ? body : {};
      try {
        const { getSessionAccount, getAccountStore } = await import('./account-api.mjs');
        const { ensureModerationFields } = await import('./account-store.mjs');
        const account = await getSessionAccount(req);
        if (account) {
          getStore().claimDisplayNameForAccount(account.playerId, account.username);
          submitBody = {
            ...submitBody,
            playerId: account.playerId,
            displayName: account.username,
          };
        }
        const playerId = typeof submitBody.playerId === 'string' ? submitBody.playerId : '';
        if (playerId) {
          const linked = getAccountStore().findByPlayerId(playerId);
          if (linked) {
            ensureModerationFields(linked);
            if (linked.banned) {
              sendJson(res, 403, { accepted: false, reason: 'banned' });
              return true;
            }
          }
        }
      } catch {
        // Account store may be unavailable; keep the client-supplied identity.
      }
      const result = getStore().submit(submitBody);
      if (result.accepted) {
        const storageKey =
          body.mode === 'roguelike'
            ? 'roguelike:all'
            : boardKey('survivor', body.difficulty ?? 'medium');
        broadcastBoardPeriods(storageKey);
      }
      sendJson(res, result.accepted ? 201 : 200, result);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'bad_request';
      sendJson(res, 400, { accepted: false, reason });
    }
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/leaderboard/health') {
    sendJson(res, 200, { ok: true });
    return true;
  }

  return false;
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {() => void} next
 */
export async function leaderboardMiddleware(req, res, next) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  url.pathname = normalizePathname(url.pathname);
  const isLeaderboard = url.pathname.startsWith('/api/leaderboard');
  const isAdmin = url.pathname.startsWith('/api/admin');
  if (!isLeaderboard && !isAdmin) {
    next();
    return;
  }

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (isAdmin && process.env.ADMIN_API_ENABLED === 'false') {
    sendJson(res, 404, { ok: false, error: 'admin_disabled' });
    return;
  }

  if (isLeaderboard && process.env.LEADERBOARD_ENABLED === 'false') {
    sendJson(res, 503, { ok: false, accepted: false, reason: 'leaderboard_offline' });
    return;
  }

  const handled = isAdmin
    ? await handleAdmin(req, res, url)
    : await handleLeaderboard(req, res, url);
  if (!handled) {
    sendJson(res, 404, { error: 'not_found' });
  }
}
