import { COLORS, GAME_WIDTH, MENU_LAYOUT, MENU_LEADERBOARD_TOP } from '../config/GameConfig';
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
  lbColorCss,
  type LbRowView,
} from './LeaderboardView';
import { UI_CHROME } from './UiChrome';

const PANEL_MARGIN_X = 20;
const PANEL_W = GAME_WIDTH - PANEL_MARGIN_X * 2;
const PANEL_TOP = MENU_LEADERBOARD_TOP;
const PANEL_H = MENU_LAYOUT.leaderboardH;
const PANEL_CENTER_Y = PANEL_TOP + PANEL_H / 2;
const WEEK_ROWS = 3;
const ROW_H = 15;
const DEPTH = 55;

interface DifficultyColumnUi {
  difficulty: Difficulty;
  card: Phaser.GameObjects.Rectangle;
  accent: Phaser.GameObjects.Rectangle;
  header: Phaser.GameObjects.Text;
  rows: LbRowView[];
}

export class MenuLeaderboardPanel {
  private scene: Phaser.Scene;
  private container?: Phaser.GameObjects.Container;
  private status?: ReturnType<typeof createLiveStatus>;
  private footerText?: Phaser.GameObjects.Text;
  private offlineText?: Phaser.GameObjects.Text;
  private columns: DifficultyColumnUi[] = [];
  private unsubscribe?: () => void;
  private active = false;
  private online = false;
  private weekBoards: Record<Difficulty, LeaderboardBoard | null> = {
    newbie: null,
    easy: null,
    medium: null,
    hard: null,
  };

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  show(): void {
    if (this.active) return;
    this.active = true;
    this.build();
    void this.connect();
  }

  hide(): void {
    this.active = false;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.status?.destroy();
    this.status = undefined;
    this.container?.destroy(true);
    this.container = undefined;
    this.columns = [];
    this.footerText = undefined;
    this.offlineText = undefined;
  }

  setPanelVisible(visible: boolean): void {
    this.container?.setVisible(visible);
  }

  refreshHighlight(): void {
    this.renderColumns();
  }

  private build(): void {
    this.container = this.scene.add
      .container(GAME_WIDTH / 2, PANEL_CENTER_Y)
      .setDepth(DEPTH);

    const bg = this.scene.add
      .rectangle(0, 0, PANEL_W, PANEL_H, UI_CHROME.panelFill, 0.96)
      .setStrokeStyle(2, UI_CHROME.stroke, UI_CHROME.strokeSoft);
    const headerBar = this.scene.add
      .rectangle(0, -PANEL_H / 2 + 22, PANEL_W - 8, 1, COLORS.neonCyan, 0.22)
      .setOrigin(0.5);
    this.container.add([bg, headerBar]);

    const modeLabel = this.scene.add
      .text(-PANEL_W / 2 + 16, -PANEL_H / 2 + 11, 'SURVIVOR', {
        fontFamily: LB_FONT,
        fontSize: '11px',
        color: '#ff006e',
        fontStyle: 'bold',
      })
      .setOrigin(0, 0.5);
    const titleLabel = this.scene.add
      .text(-PANEL_W / 2 + 90, -PANEL_H / 2 + 11, 'THIS WEEK', {
        fontFamily: LB_FONT,
        fontSize: '11px',
        color: '#00f5d4',
        fontStyle: 'bold',
      })
      .setOrigin(0, 0.5);
    this.container.add([modeLabel, titleLabel]);

    this.status = createLiveStatus(this.scene, PANEL_W / 2 - 16, -PANEL_H / 2 + 11);
    this.container.add(this.status.container);

    const colGap = 8;
    const colW = (PANEL_W - 28 - colGap * (DIFFICULTY_ORDER.length - 1)) / DIFFICULTY_ORDER.length;
    const colTop = -PANEL_H / 2 + 24;
    const headerH = 16;
    const colH = headerH + WEEK_ROWS * ROW_H;
    const colLeft = -PANEL_W / 2 + 14;

    for (let i = 0; i < DIFFICULTY_ORDER.length; i++) {
      const difficulty = DIFFICULTY_ORDER[i];
      const accent = DIFFICULTY_ACCENT[difficulty];
      const x = colLeft + i * (colW + colGap) + colW / 2;

      const card = this.scene.add
        .rectangle(x, colTop + colH / 2, colW, colH, 0x101018, 0.92)
        .setStrokeStyle(1, accent, 0.28);
      const accentBar = this.scene.add
        .rectangle(x, colTop + 1, colW - 2, 2, accent, 0.85)
        .setOrigin(0.5, 0);
      const header = this.scene.add
        .text(x, colTop + 6, getDifficultyLabel(difficulty), {
          fontFamily: LB_FONT,
          fontSize: '9px',
          color: lbColorCss(accent),
          fontStyle: 'bold',
        })
        .setOrigin(0.5, 0);

      const rows: LbRowView[] = [];
      for (let row = 0; row < WEEK_ROWS; row++) {
        const view = createLeaderboardRow(this.scene, colW - 8, ROW_H, 'compact');
        view.container.setPosition(x, colTop + headerH + row * ROW_H + ROW_H / 2);
        rows.push(view);
      }

      this.container.add([card, accentBar, header, ...rows.map((row) => row.container)]);
      this.columns.push({ difficulty, card, accent: accentBar, header, rows });
    }

    this.offlineText = this.scene.add
      .text(0, 8, '', {
        fontFamily: LB_FONT,
        fontSize: '11px',
        color: '#888899',
        align: 'center',
        wordWrap: { width: PANEL_W - 48 },
      })
      .setOrigin(0.5)
      .setVisible(false);
    this.container.add(this.offlineText);

    this.footerText = this.scene.add
      .text(0, PANEL_H / 2 - 8, 'Top 3 · week resets Monday UTC', {
        fontFamily: LB_FONT,
        fontSize: '8px',
        color: '#555566',
      })
      .setOrigin(0.5, 1);
    this.container.add(this.footerText);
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
    this.footerText?.setVisible(true);

    this.weekBoards = await fetchAllSurvivorBoards(WEEK_ROWS, 'week');
    if (!this.active) return;
    this.renderColumns();

    this.unsubscribe = subscribeAllSurvivorStreams((difficulty, board) => {
      this.weekBoards[difficulty] = board;
      this.renderColumns();
    }, WEEK_ROWS, 'week');
  }

  private renderOffline(): void {
    this.status?.set('offline');
    this.setColumnsVisible(false);
    this.footerText?.setVisible(false);
    this.offlineText?.setVisible(true);
    this.offlineText?.setText('Leaderboard offline — scores save when the server is online.');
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
      const weekEntries = this.weekBoards[col.difficulty]?.entries ?? [];
      const isActive = col.difficulty === activeDifficulty;
      const accent = DIFFICULTY_ACCENT[col.difficulty];

      col.card.setStrokeStyle(isActive ? 1.5 : 1, accent, isActive ? 0.8 : 0.28);
      col.card.setFillStyle(isActive ? 0x121c1c : 0x101018, isActive ? 0.96 : 0.9);
      col.header.setColor(isActive ? '#e8fff8' : lbColorCss(accent));
      col.accent.setAlpha(isActive ? 1 : 0.75);

      for (let row = 0; row < WEEK_ROWS; row++) {
        const entry = weekEntries[row];
        col.rows[row]?.setSurvivor(entry, row + 1, Boolean(entry && entry.playerId === youId));
      }
    }
  }
}
