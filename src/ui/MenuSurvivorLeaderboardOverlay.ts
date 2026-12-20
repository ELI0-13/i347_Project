import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config/GameConfig';
import { DIFFICULTY_ORDER, getDifficultyLabel, type Difficulty } from '../core/DifficultyConfig';
import { loadSettings } from '../core/GameSettings';
import {
  checkLeaderboardOnline,
  fetchAllSurvivorBoards,
  getLeaderboardIdentity,
  subscribeAllSurvivorStreams,
  type LeaderboardBoard,
} from '../systems/LeaderboardService';
import {
  createLeaderboardRow,
  createLiveStatus,
  DIFFICULTY_ACCENT,
  LB_FONT,
  LB_PANEL_FILL,
  lbColorCss,
  type LbRowView,
} from './LeaderboardView';

const PANEL_W = GAME_WIDTH - 48;
const PANEL_H = 468;
const ROWS = 15;
const ROW_H = 20;
const DEPTH = 360;

interface DifficultyColumnUi {
  difficulty: Difficulty;
  card: Phaser.GameObjects.Rectangle;
  accent: Phaser.GameObjects.Rectangle;
  header: Phaser.GameObjects.Text;
  rows: LbRowView[];
}

export interface MenuSurvivorLeaderboardOverlayCallbacks {
  onClose: () => void;
}

export class MenuSurvivorLeaderboardOverlay {
  private scene: Phaser.Scene;
  private callbacks: MenuSurvivorLeaderboardOverlayCallbacks;
  private container?: Phaser.GameObjects.Container;
  private panel?: Phaser.GameObjects.Container;
  private status?: ReturnType<typeof createLiveStatus>;
  private offlineText?: Phaser.GameObjects.Text;
  private columns: DifficultyColumnUi[] = [];
  private unsubscribe?: () => void;
  private active = false;
  private online = false;
  private boards: Record<Difficulty, LeaderboardBoard | null> = {
    newbie: null,
    easy: null,
    medium: null,
    hard: null,
  };

  constructor(scene: Phaser.Scene, callbacks: MenuSurvivorLeaderboardOverlayCallbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
  }

  show(): void {
    if (this.active) return;
    this.active = true;
    this.build();
    this.bindKeys();
    this.playOpenMotion();
    void this.connect();
  }

  hide(): void {
    this.active = false;
    this.unbindKeys();
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    if (this.panel) this.scene.tweens.killTweensOf(this.panel);
    this.status?.destroy();
    this.status = undefined;
    this.container?.destroy(true);
    this.container = undefined;
    this.panel = undefined;
    this.columns = [];
    this.offlineText = undefined;
  }

  isActive(): boolean {
    return this.active;
  }

  private bindKeys(): void {
    const kb = this.scene.input.keyboard;
    if (!kb) return;
    kb.on('keydown-ESC', this.onCloseKey);
  }

  private unbindKeys(): void {
    const kb = this.scene.input.keyboard;
    if (!kb) return;
    kb.off('keydown-ESC', this.onCloseKey);
  }

  private readonly onCloseKey = () => {
    if (!this.active) return;
    this.callbacks.onClose();
  };

  private playOpenMotion(): void {
    if (!this.panel) return;
    this.panel.setScale(0.97);
    this.panel.setAlpha(0);
    this.scene.tweens.add({
      targets: this.panel,
      alpha: 1,
      scale: 1,
      duration: 180,
      ease: 'Cubic.easeOut',
    });
  }

  private build(): void {
    this.container = this.scene.add.container(0, 0).setDepth(DEPTH);

    this.container.add(
      this.scene.add
        .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x04040a, 0.88)
        .setInteractive(),
    );

    this.panel = this.scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2);
    const scrim = this.scene.add
      .rectangle(0, 0, PANEL_W + 20, PANEL_H + 16, 0x04040a, 0.5)
      .setStrokeStyle(2, COLORS.neonPink, 0.22);
    const bg = this.scene.add
      .rectangle(0, 0, PANEL_W, PANEL_H, LB_PANEL_FILL, 0.98)
      .setStrokeStyle(2, COLORS.neonCyan, 0.5);
    const headerBar = this.scene.add
      .rectangle(0, -PANEL_H / 2 + 46, PANEL_W - 12, 1, COLORS.neonCyan, 0.22)
      .setOrigin(0.5);
    this.panel.add([scrim, bg, headerBar]);

    this.panel.add(
      this.scene.add
        .text(-PANEL_W / 2 + 20, -PANEL_H / 2 + 16, 'SURVIVOR LEADERBOARD', {
          fontFamily: LB_FONT,
          fontSize: '18px',
          color: '#ff006e',
          fontStyle: 'bold',
        })
        .setOrigin(0, 0),
    );

    this.panel.add(
      this.scene.add
        .text(-PANEL_W / 2 + 20, -PANEL_H / 2 + 36, 'ALL-TIME  ·  TOP 15 PER DIFFICULTY', {
          fontFamily: LB_FONT,
          fontSize: '10px',
          color: '#667788',
        })
        .setOrigin(0, 0),
    );

    this.status = createLiveStatus(this.scene, PANEL_W / 2 - 18, -PANEL_H / 2 + 22);
    this.panel.add(this.status.container);

    const colGap = 10;
    const colW = (PANEL_W - 40 - colGap * (DIFFICULTY_ORDER.length - 1)) / DIFFICULTY_ORDER.length;
    const colTop = -PANEL_H / 2 + 56;
    const headerH = 24;
    const colH = headerH + ROWS * ROW_H;
    const colLeft = -PANEL_W / 2 + 20;

    for (let i = 0; i < DIFFICULTY_ORDER.length; i++) {
      const difficulty = DIFFICULTY_ORDER[i];
      const accent = DIFFICULTY_ACCENT[difficulty];
      const x = colLeft + i * (colW + colGap) + colW / 2;

      const card = this.scene.add
        .rectangle(x, colTop + colH / 2, colW, colH, 0x101018, 0.94)
        .setStrokeStyle(1, accent, 0.28);
      const accentBar = this.scene.add
        .rectangle(x, colTop + 1, colW - 2, 2, accent, 0.9)
        .setOrigin(0.5, 0);
      const header = this.scene.add
        .text(x, colTop + 8, getDifficultyLabel(difficulty), {
          fontFamily: LB_FONT,
          fontSize: '11px',
          color: lbColorCss(accent),
          fontStyle: 'bold',
        })
        .setOrigin(0.5, 0);

      const rows: LbRowView[] = [];
      for (let row = 0; row < ROWS; row++) {
        const view = createLeaderboardRow(this.scene, colW - 10, ROW_H, 'detail');
        view.container.setPosition(x, colTop + headerH + row * ROW_H + ROW_H / 2);
        rows.push(view);
      }

      this.panel.add([card, accentBar, header, ...rows.map((row) => row.container)]);
      this.columns.push({ difficulty, card, accent: accentBar, header, rows });
    }

    this.offlineText = this.scene.add
      .text(0, 8, '', {
        fontFamily: LB_FONT,
        fontSize: '12px',
        color: '#888899',
        align: 'center',
        wordWrap: { width: PANEL_W - 64 },
      })
      .setOrigin(0.5)
      .setVisible(false);
    this.panel.add(this.offlineText);

    this.panel.add(
      this.scene.add
        .text(0, PANEL_H / 2 - 14, 'RMB / ESC — CLOSE', {
          fontFamily: LB_FONT,
          fontSize: '10px',
          color: '#555566',
        })
        .setOrigin(0.5, 1),
    );

    this.container.add(this.panel);
  }

  private async connect(): Promise<void> {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.status?.set('connecting');

    this.online = await checkLeaderboardOnline();
    if (!this.active) return;

    if (!this.online) {
      this.renderOffline();
      return;
    }

    this.status?.set('live');
    this.offlineText?.setVisible(false);
    this.setColumnsVisible(true);

    this.boards = await fetchAllSurvivorBoards(ROWS, 'all');
    if (!this.active) return;
    this.renderColumns();

    this.unsubscribe = subscribeAllSurvivorStreams((difficulty, board) => {
      this.boards[difficulty] = board;
      this.renderColumns();
    }, ROWS, 'all');
  }

  private renderOffline(): void {
    this.status?.set('offline');
    this.setColumnsVisible(false);
    this.offlineText?.setVisible(true);
    this.offlineText?.setText('Leaderboard unavailable — scores still save when the server is online.');
  }

  private setColumnsVisible(visible: boolean): void {
    for (const col of this.columns) {
      col.card.setVisible(visible);
      col.accent.setVisible(visible);
      col.header.setVisible(visible);
      for (const row of col.rows) row.container.setVisible(visible);
    }
  }

  private renderColumns(): void {
    const activeDifficulty = loadSettings().difficulty;
    const youId = getLeaderboardIdentity().playerId;

    for (const col of this.columns) {
      const entries = this.boards[col.difficulty]?.entries ?? [];
      const isActive = col.difficulty === activeDifficulty;
      const accent = DIFFICULTY_ACCENT[col.difficulty];

      col.card.setStrokeStyle(isActive ? 1.5 : 1, accent, isActive ? 0.85 : 0.28);
      col.card.setFillStyle(isActive ? 0x121c1c : 0x101018, isActive ? 0.97 : 0.92);
      col.header.setColor(isActive ? '#e8fff8' : lbColorCss(accent));
      col.accent.setAlpha(isActive ? 1 : 0.8);

      for (let row = 0; row < ROWS; row++) {
        const entry = entries[row];
        col.rows[row]?.setSurvivor(entry, row + 1, Boolean(entry && entry.playerId === youId));
      }
    }
  }
}
