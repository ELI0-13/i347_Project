import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config/GameConfig';
import { goToScene } from '../core/SceneTransition';
import {
  fetchDuelLeaderboard,
  fetchDuelPresence,
  formatDuelPresenceLine,
  type DuelPresence,
} from '../systems/DuelLeaderboardService';
import { getLeaderboardIdentity } from '../systems/LeaderboardService';
import { PvpService } from '../systems/PvpService';
import {
  createOverlayHost,
  styleOverlayButton,
  styleOverlayTextInput,
  HTML_OVERLAY_FONT,
} from '../utils/HtmlOverlayForm';
import {
  createLeaderboardRow,
  LB_PANEL_FILL,
  type LbRowView,
} from './LeaderboardView';

export type DuelPanelMode = 'quickplay' | 'create_lobby' | 'join_lobby';

export interface MenuDuelPanelCallbacks {
  onClose: () => void;
}

const FONT = 'Courier New';
const PANEL_W = 480;
const PANEL_H = 420;
const LB_ROWS = 8;
const LB_ROW_H = 18;

export class MenuDuelPanel {
  private scene: Phaser.Scene;
  private callbacks: MenuDuelPanelCallbacks;
  private mode: DuelPanelMode;
  private container?: Phaser.GameObjects.Container;
  private statusText?: Phaser.GameObjects.Text;
  private presenceText?: Phaser.GameObjects.Text;
  private lobbyCodeText?: Phaser.GameObjects.Text;
  private leaderboardRows: LbRowView[] = [];
  private leaderboardHint?: Phaser.GameObjects.Text;
  private htmlHost?: HTMLDivElement;
  private codeInput?: HTMLInputElement;
  private unbindPvp?: () => void;
  private unbindEsc?: () => void;
  private active = false;
  private ready = false;
  private sessionId = 0;
  private lobbyCreateTimer?: Phaser.Time.TimerEvent;
  private presencePollTimer?: Phaser.Time.TimerEvent;
  private pvp = PvpService.get();

  constructor(scene: Phaser.Scene, mode: DuelPanelMode, callbacks: MenuDuelPanelCallbacks) {
    this.scene = scene;
    this.mode = mode;
    this.callbacks = callbacks;
  }

  show(): void {
    if (this.active) return;
    this.active = true;
    this.sessionId++;
    this.build();
    void this.refreshLeaderboard();
    void this.refreshPresence();
    this.startPresencePolling();
    void this.connectAndStart();
  }

  hide(): void {
    this.active = false;
    this.lobbyCreateTimer?.remove(false);
    this.lobbyCreateTimer = undefined;
    this.presencePollTimer?.remove(false);
    this.presencePollTimer = undefined;
    this.unbindPvp?.();
    this.unbindEsc?.();
    this.unbindEsc = undefined;
    this.container?.destroy(true);
    this.container = undefined;
    this.htmlHost?.remove();
    this.htmlHost = undefined;
    this.codeInput = undefined;
    this.statusText = undefined;
    this.presenceText = undefined;
    this.lobbyCodeText = undefined;
    this.leaderboardRows = [];
    this.leaderboardHint = undefined;
  }

  isActive(): boolean {
    return this.active;
  }

  goBack(): void {
    this.pvp.leaveQueue();
    this.pvp.leaveLobby();
    this.hide();
    const session = this.sessionId;
    // Defer so the same LMB does not re-confirm the hub item underneath.
    this.scene.time.delayedCall(0, () => {
      if (session === this.sessionId) this.callbacks.onClose();
    });
  }

  private async connectAndStart(): Promise<void> {
    const session = this.sessionId;
    this.setStatus('Connecting…');
    this.unbindPvp?.();
    this.unbindPvp = this.pvp.onMessage((msg) => this.handleMessage(msg));

    try {
      await this.pvp.connect();
    } catch (err) {
      if (!this.active || session !== this.sessionId) return;
      const code = err instanceof Error ? err.message : 'connect_failed';
      this.setStatus(this.formatConnectError(code));
      return;
    }

    if (!this.active || session !== this.sessionId) return;

    if (this.mode === 'quickplay') {
      this.setStatus('Searching for opponent…');
      this.pvp.joinQueue();
    } else if (this.mode === 'create_lobby') {
      if (this.pvp.lobbyCode) {
        this.applyLobbyCreated(this.pvp.lobbyCode);
      } else {
        this.requestLobbyCreate(session);
      }
    } else {
      this.setStatus('Enter lobby code below');
    }
  }

  private requestLobbyCreate(session: number): void {
    this.setStatus('Creating lobby…');
    this.pvp.createLobby();
    this.lobbyCreateTimer?.remove(false);
    this.lobbyCreateTimer = this.scene.time.delayedCall(8000, () => {
      if (!this.active || session !== this.sessionId || this.pvp.lobbyCode) return;
      if (!this.pvp.isSessionReady()) {
        this.setStatus('Reconnecting to duel server…');
        void this.connectAndStart();
        return;
      }
      this.setStatus('Retrying lobby create…');
      this.pvp.createLobby();
    });
  }

  private applyLobbyCreated(code: string): void {
    this.lobbyCreateTimer?.remove(false);
    this.lobbyCreateTimer = undefined;
    this.lobbyCodeText?.setText(`CODE: ${code}`);
    this.setStatus('Share the code · press READY when your rival joins');
  }

  private formatConnectError(code: string): string {
    switch (code) {
      case 'welcome_timeout':
        return 'Duel server did not respond — try again in a moment.';
      case 'connect_failed':
        return 'Could not connect to duel server.';
      case 'connect_closed':
        return 'Disconnected from duel server.';
      default:
        return 'Could not connect to duel server.';
    }
  }

  private handleMessage(msg: import('../systems/PvpService').PvpServerMessage): void {
    if (msg.type === 'queued') {
      this.setStatus('In queue — waiting for a challenger…');
    } else if (msg.type === 'lobby_created') {
      this.applyLobbyCreated(msg.code);
    } else if (msg.type === 'lobby_update') {
      this.lobbyCodeText?.setText(`CODE: ${msg.code}`);
      const guestLabel = msg.guestName ? msg.guestName : 'waiting for rival…';
      this.setStatus(`${msg.hostName} vs ${guestLabel}`);
      if (!msg.isHost && msg.guestName) {
        this.setStatus(`Joined ${msg.hostName}'s lobby — press READY`);
      }
    } else if (msg.type === 'lobby_closed') {
      this.setStatus('Lobby closed by host.');
    } else if (msg.type === 'error') {
      this.setStatus(this.formatError(msg.message));
    } else if (msg.type === 'match_found') {
      this.setStatus(`Matched vs ${msg.opponentName}!`);
      this.scene.sound.stopAll();
      this.hide();
      goToScene(this.scene, 'DuelScene');
    } else if (msg.type === 'opponent_disconnect') {
      this.setStatus('Opponent disconnected.');
    } else if (msg.type === 'duel_presence') {
      this.updatePresence({
        online: msg.online,
        inQueue: msg.inQueue,
        inLobby: msg.inLobby,
        inMatch: msg.inMatch,
        looking: msg.looking,
      });
    }
  }

  private formatError(code: string): string {
    switch (code) {
      case 'lobby_not_found':
        return 'Lobby not found — check the code.';
      case 'lobby_full':
        return 'That lobby is full.';
      case 'cannot_join_own_lobby':
        return 'You cannot join your own lobby.';
      case 'not_connected':
        return 'Lost connection to duel server — press BACK and try again.';
      case 'already_in_match':
        return 'Still in a previous duel — press BACK and try again.';
      default:
        return `Error: ${code}`;
    }
  }

  private async refreshPresence(): Promise<void> {
    const cached = this.pvp.getDuelPresence();
    if (cached) {
      this.updatePresence({
        online: cached.online,
        inQueue: cached.inQueue,
        inLobby: cached.inLobby,
        inMatch: cached.inMatch,
        looking: cached.looking,
      });
      return;
    }
    const presence = await fetchDuelPresence();
    if (!this.active) return;
    this.updatePresence(presence);
  }

  private startPresencePolling(): void {
    this.presencePollTimer?.remove(false);
    this.presencePollTimer = this.scene.time.addEvent({
      delay: 15_000,
      loop: true,
      callback: () => void this.refreshPresence(),
    });
  }

  private updatePresence(presence: DuelPresence | null): void {
    this.presenceText?.setText(formatDuelPresenceLine(presence));
  }

  private async refreshLeaderboard(): Promise<void> {
    const entries = await fetchDuelLeaderboard(LB_ROWS);
    const youId = getLeaderboardIdentity().playerId;
    for (let i = 0; i < LB_ROWS; i++) {
      const row = this.leaderboardRows[i];
      if (!row) continue;
      const entry = entries[i];
      row.setDuel(entry, i + 1, Boolean(entry && entry.playerId === youId));
    }
    this.leaderboardHint?.setText(
      entries.length > 0 ? 'Ranked by wins' : 'No duel results yet — be the first!',
    );
  }

  private setStatus(text: string): void {
    this.statusText?.setText(text);
  }

  private toggleReady(): void {
    this.ready = !this.ready;
    this.pvp.setReady(this.ready);
    this.setStatus(this.ready ? 'Ready — waiting for rival…' : 'Not ready');
  }

  private joinWithCode(): void {
    const code = this.codeInput?.value.trim().toUpperCase() ?? '';
    if (code.length < 4) {
      this.setStatus('Enter a valid lobby code.');
      return;
    }
    this.pvp.joinLobby(code);
    this.setStatus(`Joining ${code}…`);
  }

  private build(): void {
    this.container = this.scene.add.container(0, 0).setDepth(1700);
    this.container.add(
      this.scene.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.9),
    );

    const panel = this.scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 8);
    this.container.add(panel);

    panel.add(
      this.scene.add
        .rectangle(0, 0, PANEL_W, PANEL_H, LB_PANEL_FILL, 0.97)
        .setStrokeStyle(2, COLORS.neonCyan, 0.5),
    );

    const title = this.mode === 'quickplay'
      ? 'DUEL — QUICK MATCH'
      : this.mode === 'create_lobby'
        ? 'DUEL — CREATE LOBBY'
        : 'DUEL — JOIN LOBBY';

    panel.add(
      this.scene.add.text(0, -PANEL_H / 2 + 24, title, {
        fontFamily: FONT,
        fontSize: '16px',
        color: '#ff006e',
      }).setOrigin(0.5, 0),
    );

    this.presenceText = this.scene.add.text(0, -PANEL_H / 2 + 46, 'Checking duel lobby activity…', {
      fontFamily: FONT,
      fontSize: '9px',
      color: '#88aacc',
      align: 'center',
      wordWrap: { width: PANEL_W - 40 },
    }).setOrigin(0.5, 0);
    panel.add(this.presenceText);

    this.lobbyCodeText = this.scene.add.text(0, -PANEL_H / 2 + 64, '', {
      fontFamily: FONT,
      fontSize: '20px',
      color: '#00f5d4',
    }).setOrigin(0.5, 0);
    panel.add(this.lobbyCodeText);

    this.statusText = this.scene.add.text(0, -88, '…', {
      fontFamily: FONT,
      fontSize: '11px',
      color: '#ccccdd',
      align: 'center',
      wordWrap: { width: PANEL_W - 48 },
    }).setOrigin(0.5, 0.5);
    panel.add(this.statusText);

    panel.add(
      this.scene.add.text(0, -56, 'LEADERBOARD', {
        fontFamily: FONT,
        fontSize: '10px',
        color: '#00f5d4',
        fontStyle: 'bold',
      }).setOrigin(0.5, 0),
    );

    const lbTop = -28;
    const lbCardW = PANEL_W - 48;
    const lbCardH = 8 + LB_ROWS * LB_ROW_H;
    panel.add(
      this.scene.add
        .rectangle(0, lbTop + lbCardH / 2, lbCardW, lbCardH, 0x101018, 0.94)
        .setStrokeStyle(1, COLORS.neonCyan, 0.28),
    );

    this.leaderboardRows = [];
    for (let i = 0; i < LB_ROWS; i++) {
      const row = createLeaderboardRow(this.scene, lbCardW - 12, LB_ROW_H, 'duel');
      row.container.setPosition(0, lbTop + i * LB_ROW_H + LB_ROW_H / 2);
      row.setDuel(undefined, i + 1, false);
      this.leaderboardRows.push(row);
      panel.add(row.container);
    }

    this.leaderboardHint = this.scene.add.text(0, lbTop + LB_ROWS * LB_ROW_H + 6, 'Loading leaderboard…', {
      fontFamily: FONT,
      fontSize: '8px',
      color: '#555566',
      align: 'center',
      wordWrap: { width: PANEL_W - 40 },
    }).setOrigin(0.5, 0);
    panel.add(this.leaderboardHint);

    panel.add(
      this.scene.add.text(0, PANEL_H / 2 - 72, 'First to 3 rounds · one hit kills', {
        fontFamily: FONT,
        fontSize: '9px',
        color: '#666677',
        align: 'center',
        wordWrap: { width: PANEL_W - 40 },
      }).setOrigin(0.5, 0),
    );

    if (this.mode === 'join_lobby') {
      this.buildJoinForm();
    }

    if (this.mode !== 'quickplay') {
      const readyBtn = this.scene.add
        .text(0, PANEL_H / 2 - 44, '[ READY ]', {
          fontFamily: FONT,
          fontSize: '14px',
          color: '#00ff88',
        })
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true });
      readyBtn.on('pointerdown', () => this.toggleReady());
      panel.add(readyBtn);
    }

    const backBtn = this.scene.add
      .text(0, PANEL_H / 2 - 16, '[ BACK ]', {
        fontFamily: FONT,
        fontSize: '12px',
        color: '#888899',
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    backBtn.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointer.event.stopPropagation();
      this.goBack();
    });
    panel.add(backBtn);

    const kb = this.scene.input.keyboard;
    if (kb) {
      const onEsc = () => this.goBack();
      kb.on('keydown-ESC', onEsc);
      this.unbindEsc = () => kb.off('keydown-ESC', onEsc);
    }
  }

  private buildJoinForm(): void {
    const { host, scale } = createOverlayHost(this.scene, 36);
    this.htmlHost = host;
    const { scaleX, scaleY } = scale;

    const row = document.createElement('div');
    row.style.display = 'flex';
    row.style.gap = `${8 * scaleX}px`;
    row.style.alignItems = 'center';
    row.style.justifyContent = 'center';
    row.style.fontFamily = HTML_OVERLAY_FONT;

    this.codeInput = document.createElement('input');
    this.codeInput.type = 'text';
    this.codeInput.maxLength = 6;
    this.codeInput.placeholder = 'LOBBY CODE';
    this.codeInput.autocomplete = 'off';
    styleOverlayTextInput(this.codeInput, scaleX, scaleY, 140);

    const joinBtn = document.createElement('button');
    joinBtn.textContent = 'JOIN';
    styleOverlayButton(joinBtn, scaleX, scaleY);
    joinBtn.addEventListener('click', () => this.joinWithCode());

    row.append(this.codeInput, joinBtn);
    host.append(row);
  }
}
