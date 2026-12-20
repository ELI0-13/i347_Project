import { getLeaderboardIdentity } from './LeaderboardService';

export type PvpRole = 'host' | 'guest';

export interface PvpMatchInfo {
  matchId: string;
  role: PvpRole;
  opponentId: string;
  opponentName: string;
  localName: string;
}

export interface PvpRoundPrepare {
  matchId: string;
  round: number;
  songId: string;
  scores: [number, number];
}

export interface PvpOpponentSongStatus {
  songId?: string;
  downloading: boolean;
  ready: boolean;
}

export interface PvpRoundStart {
  matchId: string;
  round: number;
  songId: string;
  scores: [number, number];
  countdownStartAt: number;
  musicStartAt: number;
  countdownBeats: number;
  countdownSettleMs: number;
}

export interface PvpOpponentState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  serverTime?: number;
}

export interface PvpOpponentShoot {
  x: number;
  y: number;
  angle: number;
  onBeat: boolean;
  vx: number;
  vy: number;
}

type PvpListener = (msg: PvpServerMessage) => void;

export type PvpServerMessage =
  | { type: 'welcome'; clientId: string; serverTime: number }
  | { type: 'queued' }
  | { type: 'queue_left' }
  | { type: 'lobby_created'; code: string }
  | { type: 'lobby_update'; code: string; hostName: string; guestName?: string; hostReady: boolean; guestReady: boolean; isHost: boolean }
  | { type: 'lobby_closed' }
  | { type: 'lobby_left' }
  | { type: 'match_found'; matchId: string; role: PvpRole; opponentId: string; opponentName: string; localName: string }
  | { type: 'round_prepare' } & PvpRoundPrepare
  | { type: 'round_start' } & PvpRoundStart
  | { type: 'round_end'; winnerId: string; scores: [number, number]; round: number }
  | { type: 'match_end'; winnerId: string; scores: [number, number]; winnerName: string }
  | { type: 'opponent_song_status' } & PvpOpponentSongStatus
  | { type: 'opponent_state' } & PvpOpponentState
  | { type: 'opponent_shoot' } & PvpOpponentShoot
  | { type: 'opponent_disconnect' }
  | { type: 'duel_presence'; online: number; inQueue: number; inLobby: number; inMatch: number; looking: number }
  | { type: 'error'; message: string };

const WELCOME_TIMEOUT_MS = 12_000;

function wsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const identity = getLeaderboardIdentity();
  const name = encodeURIComponent(identity.displayName);
  const playerId = encodeURIComponent(identity.playerId);
  return `${proto}//${window.location.host}/api/pvp/ws?name=${name}&playerId=${playerId}`;
}

export class PvpService {
  private static instance?: PvpService;

  private ws?: WebSocket;
  private listeners = new Set<PvpListener>();
  private clockOffsetMs = 0;
  private clientId?: string;
  private sessionReady = false;
  private connectPromise?: Promise<void>;
  private pendingWelcome?: {
    resolve: () => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  };
  match?: PvpMatchInfo;
  lobbyCode?: string;
  status: 'idle' | 'connecting' | 'queued' | 'lobby' | 'matched' = 'idle';
  private lastRoundPrepare?: PvpRoundPrepare;
  private lastRoundStart?: PvpRoundStart;
  private lastOpponentSongStatus?: PvpOpponentSongStatus;
  private lastLobbyCreated?: { type: 'lobby_created'; code: string };
  private lastLobbyUpdate?: Extract<PvpServerMessage, { type: 'lobby_update' }>;
  private lastDuelPresence?: Extract<PvpServerMessage, { type: 'duel_presence' }>;

  static get(): PvpService {
    if (!PvpService.instance) PvpService.instance = new PvpService();
    return PvpService.instance;
  }

  static reset(): void {
    PvpService.instance?.disconnect();
    PvpService.instance = undefined;
  }

  private dispatch(msg: PvpServerMessage): void {
    this.ingestServerTime(msg);
    if (msg.type === 'round_prepare') {
      this.lastRoundPrepare = msg;
      this.lastRoundStart = undefined;
      this.lastOpponentSongStatus = undefined;
    }
    if (msg.type === 'round_start') {
      this.lastRoundStart = msg;
      this.lastRoundPrepare = undefined;
      this.lastOpponentSongStatus = undefined;
    }
    if (msg.type === 'opponent_song_status') {
      this.lastOpponentSongStatus = msg;
    }
    if (msg.type === 'lobby_created') {
      this.lastLobbyCreated = msg;
    }
    if (msg.type === 'lobby_update') {
      this.lastLobbyUpdate = msg;
    }
    if (msg.type === 'duel_presence') {
      this.lastDuelPresence = msg;
    }
    if (msg.type === 'lobby_left' || msg.type === 'lobby_closed') {
      this.lastLobbyCreated = undefined;
      this.lastLobbyUpdate = undefined;
    }
    if (msg.type === 'round_end' || msg.type === 'match_end') {
      this.lastRoundStart = undefined;
    }
    for (const fn of this.listeners) fn(msg);
  }

  onMessage(listener: PvpListener): () => void {
    this.listeners.add(listener);
    if (this.lastRoundStart) {
      listener({ type: 'round_start', ...this.lastRoundStart });
    } else if (this.lastRoundPrepare) {
      listener({ type: 'round_prepare', ...this.lastRoundPrepare });
      if (this.lastOpponentSongStatus) {
        listener({ type: 'opponent_song_status', ...this.lastOpponentSongStatus });
      }
    }
    if (this.lastLobbyCreated) {
      listener(this.lastLobbyCreated);
    }
    if (this.lastLobbyUpdate) {
      listener(this.lastLobbyUpdate);
    }
    if (this.lastDuelPresence) {
      listener(this.lastDuelPresence);
    }
    return () => this.listeners.delete(listener);
  }

  serverNow(): number {
    return Date.now() + this.clockOffsetMs;
  }

  private ingestServerTime(msg: PvpServerMessage): void {
    const stamp = (msg as { serverTime?: number }).serverTime;
    if (typeof stamp === 'number') {
      this.clockOffsetMs = stamp - Date.now();
    }
  }

  async connect(): Promise<void> {
    if (this.ws?.readyState === WebSocket.OPEN && this.sessionReady && this.clientId) {
      return;
    }
    if (this.connectPromise) return this.connectPromise;

    this.connectPromise = this.openConnection().finally(() => {
      this.connectPromise = undefined;
    });
    return this.connectPromise;
  }

  private async openConnection(): Promise<void> {
    this.teardownSocket();

    this.status = 'connecting';
    const ws = new WebSocket(wsUrl());
    this.ws = ws;
    this.bindSocketHandlers(ws);

    await new Promise<void>((resolve, reject) => {
      const onOpen = () => {
        cleanup();
        resolve();
      };
      const onErr = () => {
        cleanup();
        reject(new Error('connect_failed'));
      };
      const cleanup = () => {
        ws.removeEventListener('open', onOpen);
        ws.removeEventListener('error', onErr);
      };
      ws.addEventListener('open', onOpen);
      ws.addEventListener('error', onErr);
    });

    await this.waitForWelcome();
    this.status = 'idle';
  }

  private bindSocketHandlers(ws: WebSocket): void {
    ws.addEventListener('message', (ev) => {
      let msg: PvpServerMessage;
      try {
        msg = JSON.parse(String(ev.data)) as PvpServerMessage;
      } catch {
        return;
      }
      this.handleSocketMessage(msg);
      this.dispatch(msg);
    });

    ws.addEventListener('close', () => {
      this.rejectWelcome(new Error('connect_closed'));
      this.ws = undefined;
      this.clientId = undefined;
      this.sessionReady = false;
      this.status = 'idle';
      this.match = undefined;
      this.lobbyCode = undefined;
      this.lastRoundPrepare = undefined;
      this.lastRoundStart = undefined;
      this.lastOpponentSongStatus = undefined;
      this.lastLobbyCreated = undefined;
      this.lastLobbyUpdate = undefined;
      this.lastDuelPresence = undefined;
    });
  }

  private handleSocketMessage(msg: PvpServerMessage): void {
    if (msg.type === 'welcome') {
      this.clientId = msg.clientId;
      this.resolveWelcome();
    }
    if (msg.type === 'match_found') {
      this.match = {
        matchId: msg.matchId,
        role: msg.role,
        opponentId: msg.opponentId,
        opponentName: msg.opponentName,
        localName: msg.localName,
      };
      this.status = 'matched';
      this.lastRoundPrepare = undefined;
      this.lastRoundStart = undefined;
      this.lastOpponentSongStatus = undefined;
      this.lastLobbyCreated = undefined;
      this.lastLobbyUpdate = undefined;
    }
    if (msg.type === 'lobby_created') {
      this.lobbyCode = msg.code;
      this.status = 'lobby';
    }
    if (msg.type === 'lobby_update') {
      this.lobbyCode = msg.code;
      this.status = 'lobby';
    }
    if (msg.type === 'duel_presence') {
      this.lastDuelPresence = msg;
    }
    if (msg.type === 'queued') this.status = 'queued';
    if (msg.type === 'queue_left' || msg.type === 'lobby_left') {
      this.status = 'idle';
      this.lobbyCode = undefined;
      this.lastLobbyCreated = undefined;
      this.lastLobbyUpdate = undefined;
    }
    if (msg.type === 'lobby_closed') {
      this.lobbyCode = undefined;
      this.status = 'idle';
      this.lastLobbyCreated = undefined;
      this.lastLobbyUpdate = undefined;
    }
    if (msg.type === 'match_end' || msg.type === 'opponent_disconnect') {
      this.match = undefined;
      this.status = 'idle';
      this.lastRoundPrepare = undefined;
      this.lastRoundStart = undefined;
      this.lastOpponentSongStatus = undefined;
    }
  }

  private waitForWelcome(): Promise<void> {
    if (this.sessionReady && this.clientId) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      this.rejectWelcome(new Error('connect_superseded'));
      const timer = setTimeout(() => {
        this.pendingWelcome = undefined;
        reject(new Error('welcome_timeout'));
      }, WELCOME_TIMEOUT_MS);
      this.pendingWelcome = { resolve, reject, timer };
    });
  }

  private resolveWelcome(): void {
    this.sessionReady = true;
    const pending = this.pendingWelcome;
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pendingWelcome = undefined;
    pending.resolve();
  }

  private rejectWelcome(err: Error): void {
    const pending = this.pendingWelcome;
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pendingWelcome = undefined;
    pending.reject(err);
  }

  private teardownSocket(): void {
    this.rejectWelcome(new Error('connect_superseded'));
    if (!this.ws) return;
    try {
      this.ws.close();
    } catch {
      // ignore close races
    }
    this.ws = undefined;
    this.clientId = undefined;
    this.sessionReady = false;
  }

  disconnect(): void {
    this.send({ type: 'leave_queue' });
    this.send({ type: 'leave_lobby' });
    this.teardownSocket();
    this.status = 'idle';
    this.match = undefined;
    this.lobbyCode = undefined;
    this.lastRoundPrepare = undefined;
    this.lastRoundStart = undefined;
    this.lastOpponentSongStatus = undefined;
    this.lastLobbyCreated = undefined;
    this.lastLobbyUpdate = undefined;
    this.lastDuelPresence = undefined;
  }

  getClientId(): string | undefined {
    return this.clientId;
  }

  getDuelPresence(): Extract<PvpServerMessage, { type: 'duel_presence' }> | undefined {
    return this.lastDuelPresence;
  }

  isSessionReady(): boolean {
    return this.sessionReady && this.ws?.readyState === WebSocket.OPEN;
  }

  private send(payload: Record<string, unknown>): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  joinQueue(): void {
    this.send({ type: 'join_queue' });
  }

  leaveQueue(): void {
    this.send({ type: 'leave_queue' });
  }

  createLobby(): void {
    this.send({ type: 'create_lobby' });
  }

  joinLobby(code: string): void {
    this.send({ type: 'join_lobby', code });
  }

  leaveLobby(): void {
    this.send({ type: 'leave_lobby' });
  }

  setReady(ready: boolean): void {
    this.send({ type: 'set_ready', ready });
  }

  sendState(state: PvpOpponentState): void {
    this.send({ type: 'player_state', ...state });
  }

  sendShoot(shoot: PvpOpponentShoot): void {
    this.send({ type: 'player_shoot', ...shoot });
  }

  reportHit(attackerId: string): void {
    this.send({ type: 'player_hit', attackerId });
  }

  signalRoundReady(): void {
    this.send({ type: 'round_ready' });
  }

  signalDuelSceneReady(): void {
    this.send({ type: 'duel_scene_ready' });
  }

  signalSongDownloading(): void {
    this.send({ type: 'song_downloading' });
  }

  signalSongReady(): void {
    this.send({ type: 'song_ready' });
  }
}
