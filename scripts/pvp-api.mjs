import { WebSocketServer } from 'ws';
import { randomBytes } from 'node:crypto';
import { sanitizeDisplayName, sanitizePlayerId } from './leaderboard-store.mjs';
import { getDuelStatsStore } from './duel-stats.mjs';

const PVP_WS_PATH = '/api/pvp/ws';
const PVP_HTTP_PREFIX = '/api/pvp/';
const ROUNDS_TO_WIN = 3;
const COUNTDOWN_SETTLE_MS = 700;
const COUNTDOWN_BEATS = 5;
const BUILTIN_SONG_IDS = ['samurai', 'dead-dont-dice', 'corgi', 'cyberpsychosis'];
const SONG_BPMS = {
  samurai: 90,
  'dead-dont-dice': 130,
  corgi: 130,
  cyberpsychosis: 100,
};

/** @typedef {{ ws: import('ws').WebSocket, id: string, name: string, playerId: string, matchId?: string, lobbyCode?: string }} Client */

/** @type {Map<string, Client>} */
const clients = new Map();
/** @type {Set<string>} */
const queue = new Set();
/** @type {Map<string, { code: string, hostId: string, guestId?: string, hostReady: boolean, guestReady: boolean }>} */
const lobbies = new Map();
const SONG_PREP_TIMEOUT_MS = 60_000;

/** @type {Map<string, { id: string, players: [string, string], scores: [number, number], round: number, songIds: string[], status: string, sceneReady: Set<string>, songReady: Set<string>, songDownloading: Set<string>, currentSongId?: string }>} */
const matches = new Map();
/** @type {Map<string, NodeJS.Timeout>} */
const songPrepTimeouts = new Map();

function randomId() {
  return randomBytes(12).toString('hex');
}

function lobbyCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function pickSong(exclude = []) {
  const pool = BUILTIN_SONG_IDS.filter((id) => !exclude.includes(id));
  const list = pool.length > 0 ? pool : [...BUILTIN_SONG_IDS];
  return list[Math.floor(Math.random() * list.length)];
}

function send(ws, msg) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify({ ...msg, serverTime: Date.now() }));
  }
}

function buildPresencePayload() {
  let inLobby = 0;
  let inMatch = 0;
  for (const client of clients.values()) {
    if (client.matchId) inMatch++;
    else if (client.lobbyCode) inLobby++;
  }
  const inQueue = queue.size;
  return {
    type: 'duel_presence',
    online: clients.size,
    inQueue,
    inLobby,
    inMatch,
    looking: inQueue + inLobby,
  };
}

function touchPresence() {
  const payload = buildPresencePayload();
  for (const client of clients.values()) {
    send(client.ws, payload);
  }
}

function getClient(ws) {
  for (const client of clients.values()) {
    if (client.ws === ws) return client;
  }
  return undefined;
}

function broadcastToMatch(matchId, msg, excludeId) {
  const match = matches.get(matchId);
  if (!match) return;
  for (const playerId of match.players) {
    if (playerId === excludeId) continue;
    const client = clients.get(playerId);
    if (client) send(client.ws, msg);
  }
}

function sendToPlayer(playerId, msg) {
  const client = clients.get(playerId);
  if (client) send(client.ws, msg);
}

function cleanupClient(client) {
  queue.delete(client.id);
  if (client.lobbyCode) {
    const lobby = lobbies.get(client.lobbyCode);
    if (lobby) {
      if (lobby.hostId === client.id) {
        if (lobby.guestId) {
          const guest = clients.get(lobby.guestId);
          if (guest) {
            guest.lobbyCode = undefined;
            send(guest.ws, { type: 'lobby_closed' });
          }
        }
        lobbies.delete(client.lobbyCode);
      } else if (lobby.guestId === client.id) {
        lobby.guestId = undefined;
        lobby.guestReady = false;
        notifyLobby(lobby.code);
      }
    }
    client.lobbyCode = undefined;
  }
  if (client.matchId) {
    const match = matches.get(client.matchId);
    if (match && match.status !== 'ended') {
      match.status = 'ended';
      const opponentId = match.players[0] === client.id ? match.players[1] : match.players[0];
      sendToPlayer(opponentId, { type: 'opponent_disconnect' });
    }
    client.matchId = undefined;
  }
  clients.delete(client.id);
  touchPresence();
}

function notifyLobby(code) {
  const lobby = lobbies.get(code);
  if (!lobby) return;
  const host = clients.get(lobby.hostId);
  const guest = lobby.guestId ? clients.get(lobby.guestId) : undefined;
  const payload = {
    type: 'lobby_update',
    code,
    hostName: host?.name ?? 'Host',
    guestName: guest?.name,
    hostReady: lobby.hostReady,
    guestReady: lobby.guestReady,
    isHost: false,
  };
  if (host) send(host.ws, { ...payload, isHost: true });
  if (guest) send(guest.ws, { ...payload, isHost: false });

  if (lobby.guestId && lobby.hostReady && lobby.guestReady) {
    startMatchFromLobby(lobby);
  }
}

function tryMatchQueue() {
  if (queue.size < 2) return;
  const ids = [...queue].slice(0, 2);
  for (const id of ids) queue.delete(id);
  const a = clients.get(ids[0]);
  const b = clients.get(ids[1]);
  if (!a || !b) return;
  createMatch(a, b);
}

function startMatchFromLobby(lobby) {
  const host = clients.get(lobby.hostId);
  const guest = lobby.guestId ? clients.get(lobby.guestId) : undefined;
  if (!host || !guest) return;
  lobbies.delete(lobby.code);
  host.lobbyCode = undefined;
  guest.lobbyCode = undefined;
  createMatch(host, guest);
}

function createMatch(playerA, playerB) {
  const matchId = randomId();
  const match = {
    id: matchId,
    players: [playerA.id, playerB.id],
    scores: [0, 0],
    round: 1,
    songIds: [],
    status: 'waiting_scene',
    sceneReady: new Set(),
    songReady: new Set(),
    songDownloading: new Set(),
  };
  matches.set(matchId, match);
  playerA.matchId = matchId;
  playerB.matchId = matchId;

  send(playerA.ws, {
    type: 'match_found',
    matchId,
    role: 'host',
    opponentId: playerB.id,
    opponentName: playerB.name,
    localName: playerA.name,
  });
  send(playerB.ws, {
    type: 'match_found',
    matchId,
    role: 'guest',
    opponentId: playerA.id,
    opponentName: playerA.name,
    localName: playerB.name,
  });
  touchPresence();
}

function opponentIdFor(match, playerId) {
  return match.players[0] === playerId ? match.players[1] : match.players[0];
}

function notifyOpponentSongStatus(matchId, fromPlayerId, patch) {
  const match = matches.get(matchId);
  if (!match) return;
  const opponentId = opponentIdFor(match, fromPlayerId);
  sendToPlayer(opponentId, {
    type: 'opponent_song_status',
    songId: match.currentSongId,
    ...patch,
  });
}

function onDuelSceneReady(client) {
  if (!client.matchId) return;
  const match = matches.get(client.matchId);
  if (!match || match.status === 'ended') return;

  match.sceneReady.add(client.id);
  if (match.sceneReady.size >= 2 && match.status === 'waiting_scene') {
    startRoundPrep(client.matchId);
  } else if (match.currentSongId && match.status === 'loading_songs') {
    sendToPlayer(client.id, {
      type: 'round_prepare',
      matchId: match.id,
      round: match.round,
      songId: match.currentSongId,
      scores: match.scores,
    });
    syncSongStatusToAll(client.matchId);
    if (match.songReady.has(client.id)) {
      tryScheduleRoundStart(client.matchId);
    }
  }
}

function onSongDownloading(client) {
  if (!client.matchId) return;
  const match = matches.get(client.matchId);
  if (!match || match.status !== 'loading_songs') return;
  match.songDownloading.add(client.id);
  notifyOpponentSongStatus(client.matchId, client.id, { downloading: true, ready: false });
}

function onSongReady(client) {
  if (!client.matchId) return;
  const match = matches.get(client.matchId);
  if (!match || !isSongPrepStatus(match.status)) return;

  match.songDownloading.delete(client.id);
  match.songReady.add(client.id);
  notifyOpponentSongStatus(client.matchId, client.id, { downloading: false, ready: true });
  tryScheduleRoundStart(client.matchId);
}

function isSongPrepStatus(status) {
  return status === 'loading_songs' || status === 'countdown_scheduled';
}

function clearSongPrepTimeout(matchId) {
  const timer = songPrepTimeouts.get(matchId);
  if (timer) {
    clearTimeout(timer);
    songPrepTimeouts.delete(matchId);
  }
}

function armSongPrepTimeout(matchId) {
  clearSongPrepTimeout(matchId);
  songPrepTimeouts.set(
    matchId,
    setTimeout(() => {
      songPrepTimeouts.delete(matchId);
      const match = matches.get(matchId);
      if (!match || match.status !== 'loading_songs') return;
      for (const playerId of match.players) {
        match.songReady.add(playerId);
      }
      syncSongStatusToAll(matchId);
      tryScheduleRoundStart(matchId);
    }, SONG_PREP_TIMEOUT_MS),
  );
}

function syncSongStatusToAll(matchId) {
  const match = matches.get(matchId);
  if (!match || !isSongPrepStatus(match.status)) return;
  for (const playerId of match.players) {
    const opponentId = opponentIdFor(match, playerId);
    sendToPlayer(playerId, {
      type: 'opponent_song_status',
      songId: match.currentSongId,
      downloading: match.songDownloading.has(opponentId) && !match.songReady.has(opponentId),
      ready: match.songReady.has(opponentId),
    });
  }
}

function tryScheduleRoundStart(matchId) {
  const match = matches.get(matchId);
  if (!match || match.status !== 'loading_songs') return;
  if (match.songReady.size < 2) return;

  match.status = 'countdown_scheduled';
  scheduleRoundStart(matchId);
}

function startRoundPrep(matchId) {
  const match = matches.get(matchId);
  if (!match || match.status === 'ended') return;

  const songId = pickSong(match.songIds.slice(-2));
  match.songIds.push(songId);
  match.currentSongId = songId;
  match.songReady = new Set();
  match.songDownloading = new Set();
  match.status = 'loading_songs';

  const payload = {
    type: 'round_prepare',
    matchId,
    round: match.round,
    songId,
    scores: match.scores,
  };

  for (const playerId of match.players) {
    sendToPlayer(playerId, payload);
  }
  syncSongStatusToAll(matchId);
  armSongPrepTimeout(matchId);
}

function scheduleRoundStart(matchId) {
  clearSongPrepTimeout(matchId);
  const match = matches.get(matchId);
  if (!match || match.status === 'ended') return;

  const songId = match.currentSongId;
  if (!songId) return;

  match.status = 'countdown';

  const countdownStartAt = Date.now() + 800;
  const bpm = SONG_BPMS[songId] ?? 120;
  const beatMs = 60000 / bpm;
  const musicStartAt = countdownStartAt + COUNTDOWN_SETTLE_MS + COUNTDOWN_BEATS * beatMs;

  const payload = {
    type: 'round_start',
    matchId,
    round: match.round,
    songId,
    scores: match.scores,
    countdownStartAt,
    musicStartAt,
    countdownBeats: COUNTDOWN_BEATS,
    countdownSettleMs: COUNTDOWN_SETTLE_MS,
  };

  for (const playerId of match.players) {
    sendToPlayer(playerId, payload);
  }
}

function handleRoundWin(matchId, winnerId) {
  const match = matches.get(matchId);
  if (!match || match.status === 'ended' || match.status === 'round_end') return;

  const winnerIndex = match.players.indexOf(winnerId);
  if (winnerIndex < 0) return;

  match.scores[winnerIndex] += 1;
  const scores = match.scores;

  if (scores[winnerIndex] >= ROUNDS_TO_WIN) {
    match.status = 'ended';
    const loserId = match.players[0] === winnerId ? match.players[1] : match.players[0];
    const winnerClient = clients.get(winnerId);
    const loserClient = clients.get(loserId);
    if (winnerClient?.playerId && loserClient?.playerId) {
      const stats = getDuelStatsStore();
      stats.recordWin(winnerClient.playerId, winnerClient.name);
      stats.recordLoss(loserClient.playerId, loserClient.name);
    }
    const payload = {
      type: 'match_end',
      matchId,
      winnerId,
      scores,
      winnerName: clients.get(winnerId)?.name ?? 'Winner',
    };
    for (const playerId of match.players) {
      sendToPlayer(playerId, payload);
    }
    for (const playerId of match.players) {
      const c = clients.get(playerId);
      if (c) c.matchId = undefined;
    }
    clearSongPrepTimeout(matchId);
    matches.delete(matchId);
    touchPresence();
    return;
  }

  match.round += 1;
  match.status = 'round_end';

  const payload = {
    type: 'round_end',
    matchId,
    winnerId,
    scores,
    round: match.round - 1,
  };
  for (const playerId of match.players) {
    sendToPlayer(playerId, payload);
  }

  setTimeout(() => startRoundPrep(matchId), 2800);
}

function handleMessage(ws, raw) {
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    send(ws, { type: 'error', message: 'invalid_json' });
    return;
  }

  const client = getClient(ws);
  if (!client) {
    send(ws, { type: 'error', message: 'not_connected' });
    return;
  }

  switch (msg.type) {
    case 'join_queue': {
      if (client.matchId || client.lobbyCode) return;
      queue.add(client.id);
      send(ws, { type: 'queued' });
      tryMatchQueue();
      touchPresence();
      break;
    }
    case 'leave_queue': {
      queue.delete(client.id);
      send(ws, { type: 'queue_left' });
      touchPresence();
      break;
    }
    case 'create_lobby': {
      if (client.matchId) {
        send(ws, { type: 'error', message: 'already_in_match' });
        return;
      }
      queue.delete(client.id);
      if (client.lobbyCode) {
        const old = lobbies.get(client.lobbyCode);
        if (old?.hostId === client.id) lobbies.delete(client.lobbyCode);
      }
      let code = lobbyCode();
      while (lobbies.has(code)) code = lobbyCode();
      lobbies.set(code, { code, hostId: client.id, hostReady: false, guestReady: false });
      client.lobbyCode = code;
      send(ws, { type: 'lobby_created', code });
      notifyLobby(code);
      touchPresence();
      break;
    }
    case 'join_lobby': {
      if (client.matchId) return;
      queue.delete(client.id);
      const code = String(msg.code ?? '').toUpperCase().trim();
      const lobby = lobbies.get(code);
      if (!lobby) {
        send(ws, { type: 'error', message: 'lobby_not_found' });
        return;
      }
      if (lobby.guestId && lobby.guestId !== client.id) {
        send(ws, { type: 'error', message: 'lobby_full' });
        return;
      }
      if (lobby.hostId === client.id) {
        send(ws, { type: 'error', message: 'cannot_join_own_lobby' });
        return;
      }
      lobby.guestId = client.id;
      lobby.guestReady = false;
      client.lobbyCode = code;
      notifyLobby(code);
      touchPresence();
      break;
    }
    case 'leave_lobby': {
      if (!client.lobbyCode) return;
      const lobby = lobbies.get(client.lobbyCode);
      if (lobby) {
        if (lobby.hostId === client.id) {
          if (lobby.guestId) {
            const guest = clients.get(lobby.guestId);
            if (guest) {
              guest.lobbyCode = undefined;
              send(guest.ws, { type: 'lobby_closed' });
            }
          }
          lobbies.delete(lobby.code);
        } else if (lobby.guestId === client.id) {
          lobby.guestId = undefined;
          lobby.guestReady = false;
          notifyLobby(lobby.code);
        }
      }
      client.lobbyCode = undefined;
      send(ws, { type: 'lobby_left' });
      touchPresence();
      break;
    }
    case 'set_ready': {
      if (!client.lobbyCode) return;
      const lobby = lobbies.get(client.lobbyCode);
      if (!lobby) return;
      const ready = Boolean(msg.ready);
      if (lobby.hostId === client.id) lobby.hostReady = ready;
      else if (lobby.guestId === client.id) lobby.guestReady = ready;
      notifyLobby(lobby.code);
      break;
    }
    case 'player_state': {
      if (!client.matchId) return;
      broadcastToMatch(client.matchId, {
        type: 'opponent_state',
        x: msg.x,
        y: msg.y,
        vx: msg.vx,
        vy: msg.vy,
        angle: msg.angle,
        serverTime: Date.now(),
      }, client.id);
      break;
    }
    case 'player_shoot': {
      if (!client.matchId) return;
      broadcastToMatch(client.matchId, {
        type: 'opponent_shoot',
        x: msg.x,
        y: msg.y,
        angle: msg.angle,
        onBeat: Boolean(msg.onBeat),
        vx: msg.vx,
        vy: msg.vy,
      }, client.id);
      break;
    }
    case 'player_hit': {
      if (!client.matchId) return;
      const match = matches.get(client.matchId);
      if (!match || match.status === 'ended' || match.status === 'round_end') return;
      if (match.status === 'loading_songs' || match.status === 'waiting_scene') return;
      const winnerId = String(msg.attackerId ?? client.id);
      if (!match.players.includes(winnerId)) return;
      handleRoundWin(client.matchId, winnerId);
      break;
    }
    case 'duel_scene_ready': {
      onDuelSceneReady(client);
      break;
    }
    case 'song_downloading': {
      onSongDownloading(client);
      break;
    }
    case 'song_ready': {
      onSongReady(client);
      break;
    }
    case 'round_ready': {
      if (!client.matchId) return;
      const match = matches.get(client.matchId);
      if (!match || match.status !== 'countdown') return;
      match.status = 'playing';
      break;
    }
    default:
      send(ws, { type: 'error', message: 'unknown_type' });
  }
}

/**
 * Attach PvP WebSocket server to an existing HTTP server.
 * @param {import('node:http').Server} httpServer
 */
export function attachPvpWebSocket(httpServer) {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    const url = req.url ?? '';
    if (!url.startsWith(PVP_WS_PATH)) return;
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws, req) => {
    const params = new URL(req.url ?? '', 'http://localhost').searchParams;
    const name = sanitizeDisplayName(params.get('name') || 'Player');
    const playerId = sanitizePlayerId(params.get('playerId'));
    const id = randomId();
    const client = { ws, id, name, playerId };
    clients.set(id, client);

    send(ws, { type: 'welcome', clientId: id });
    touchPresence();

    ws.on('message', (data) => {
      handleMessage(ws, data.toString());
    });

    ws.on('close', () => {
      cleanupClient(client);
    });
  });

  console.log(`PvP WebSocket: ${PVP_WS_PATH}`);
  return wss;
}

export { PVP_WS_PATH };

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {() => void} next
 */
export async function pvpHttpMiddleware(req, res, next) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname.length > 1 && url.pathname.endsWith('/')) {
    url.pathname = url.pathname.slice(0, -1);
  }
  if (!url.pathname.startsWith(PVP_HTTP_PREFIX) || url.pathname.startsWith(PVP_WS_PATH)) {
    next();
    return;
  }

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/pvp/leaderboard') {
    const limit = Math.min(25, Math.max(1, Number(url.searchParams.get('limit') || 10)));
    const board = getDuelStatsStore().getLeaderboard(limit);
    sendJson(res, 200, board);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/pvp/health') {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/pvp/presence') {
    const { type, ...presence } = buildPresencePayload();
    sendJson(res, 200, presence);
    return;
  }

  sendJson(res, 404, { error: 'not_found' });
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}
