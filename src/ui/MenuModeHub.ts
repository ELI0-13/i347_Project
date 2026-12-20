import { COLORS, GAME_HEIGHT, GAME_WIDTH, MENU_LAYOUT } from '../config/GameConfig';
import {
  attachMovementKeys,
  refreshMovementKeys,
  type MovementKeyGroup,
} from '../core/ControlBindings';
import { loadSettings } from '../core/GameSettings';
import { fetchDuelPresence } from '../systems/DuelLeaderboardService';
import { SongRegistry } from '../systems/SongRegistry';
import { getSpendableSkillCoins } from '../systems/SurvivorSkillTreeStore';
import { getWeeklyChallenge } from '../systems/WeeklyChallenge';
import { getDailySpotlight } from '../systems/DailySpotlight';
import { createUiScrollBar, type UiScrollBar } from './UiScrollBar';
import { drawMenuModeLogo, type MenuModeLogoId } from './MenuModeLogos';

export type MenuLaunchPayload =
  | { kind: 'level'; levelId: string }
  | { kind: 'tutorial' }
  | { kind: 'roguelike' }
  | { kind: 'survivor'; songId: string; daily?: boolean }
  | { kind: 'survivor'; rotate: true }
  | { kind: 'survivor'; weekly: true }
  | { kind: 'settings' }
  | { kind: 'cosmetics' }
  | { kind: 'duel'; mode: 'quickplay' | 'create_lobby' | 'join_lobby' };

interface CategoryItem {
  label: string;
  sublabel: string;
  payload: MenuLaunchPayload;
  disabled?: boolean;
  custom?: boolean;
  songId?: string;
}

interface MenuCategory {
  id: string;
  title: string;
  tagline: string;
  accent: number;
  items: CategoryItem[];
}

export interface MenuModeHubCallbacks {
  onLaunch: (payload: MenuLaunchPayload) => void;
  onEditCustomSong?: (songId: string) => void;
  onDeleteCustomSong?: (songId: string) => void | Promise<void>;
  onSongPreview?: (songId: string | null) => void;
  onOpenLeaderboard?: (categoryId: string) => void;
  onOpenImportSong?: (categoryId: string) => void;
  onOpenSkillTree?: (categoryId: string) => void;
}

const CARD_W = 168;
const CARD_H = MENU_LAYOUT.hubCardH;
const CARD_GAP = 12;
const EXPAND_PANEL_W = 520;
const EXPAND_PANEL_H = 340;
const EXPAND_ROW_H = 38;
const EXPAND_ROW_LABEL_W = 310;
const EXPAND_EDIT_X = EXPAND_PANEL_W - 126;
const EXPAND_DEL_X = EXPAND_PANEL_W - 50;
const EXPAND_LIST_TOP = -74;
const EXPAND_LIST_BOTTOM = 148;
const EXPAND_LIST_HEIGHT = EXPAND_LIST_BOTTOM - EXPAND_LIST_TOP;
/** Inset so the first row is not clipped by the list mask / tagline. */
const EXPAND_LIST_PAD = 10;
/** Right gutter reserved for the list scrollbar. */
const EXPAND_SCROLLBAR_GUTTER = 22;
const FONT = 'Courier New';

interface ExpandRow {
  container: Phaser.GameObjects.Container;
  label: Phaser.GameObjects.Text;
  sublabel: Phaser.GameObjects.Text;
  editBtn: Phaser.GameObjects.Text;
  delBtn: Phaser.GameObjects.Text;
}

function buildCategories(): MenuCategory[] {
  const songs = SongRegistry.getAll();
  const customCount = songs.filter((s) => s.custom).length;

  const weekly = getWeeklyChallenge();
  const daily = getDailySpotlight();

  return [
    // STORY — hidden until campaign ships
    // {
    //   id: 'story',
    //   title: 'STORY',
    //   tagline: 'Campaign levels',
    //   accent: COLORS.neonPink,
    //   items: LevelLoader.getAll()
    //     .filter((level) => level.id === 'wood_house')
    //     .map((level) => ({
    //       label: level.name,
    //       sublabel: 'Phaser Editor map test',
    //       payload: { kind: 'level' as const, levelId: level.id },
    //     })),
    // },
    {
      id: 'tutorial',
      title: 'TUTORIAL',
      tagline: 'Coach mode for new players',
      accent: COLORS.neonCyan,
      items: [
        {
          label: 'Start Tutorial',
          sublabel: 'Move · beat · shoot · blade · dash',
          payload: { kind: 'tutorial' as const },
        },
      ],
    },
    {
      id: 'survivor',
      title: 'SURVIVE',
      tagline: '',
      accent: COLORS.perfect,
      items: [
        {
          label: '⚔ Weekly Challenge',
          sublabel: weekly.title,
          payload: { kind: 'survivor' as const, weekly: true },
        },
        {
          label: '★ Daily Spotlight',
          sublabel: daily.label,
          payload: { kind: 'survivor' as const, songId: daily.song.id, daily: true },
        },
        {
          label: '♪ All Mixed',
          sublabel: customCount > 0 ? 'All tracks + imports' : 'All tracks · BPM shifts',
          payload: { kind: 'survivor' as const, rotate: true },
        },
        ...songs.map((song) => ({
        label: song.custom ? `★ ${song.name}` : song.name,
        sublabel: song.custom
          ? `${song.bpm} BPM · imported track`
          : `${song.bpm} BPM`,
        payload: { kind: 'survivor' as const, songId: song.id },
        custom: song.custom,
        songId: song.id,
      })),
      ],
    },
    {
      id: 'duel',
      title: 'DUEL',
      tagline: '1v1 online',
      accent: COLORS.neonYellow,
      items: [
        {
          label: 'Quick Match',
          sublabel: 'Find a rival',
          payload: { kind: 'duel' as const, mode: 'quickplay' as const },
        },
        {
          label: 'Create Lobby',
          sublabel: 'Host · share a code',
          payload: { kind: 'duel' as const, mode: 'create_lobby' as const },
        },
        {
          label: 'Join Lobby',
          sublabel: 'Enter a friend\'s code',
          payload: { kind: 'duel' as const, mode: 'join_lobby' as const },
        },
      ],
    },
    {
      id: 'cosmetics',
      title: 'LOOK',
      tagline: 'Trails · crosshair · kills',
      accent: COLORS.neonCyan,
      items: [
        {
          label: 'Customize',
          sublabel: 'Account-synced cosmetics',
          payload: { kind: 'cosmetics' as const },
        },
      ],
    },
    {
      id: 'settings',
      title: 'SETTINGS',
      tagline: 'Audio & Graphics & Gameplay',
      accent: COLORS.uiDim,
      items: [
        {
          label: 'Open Settings',
          sublabel: 'Audio · Graphics · Gameplay',
          payload: { kind: 'settings' as const },
        },
      ],
    },
  ];
}

export class MenuModeHub {
  private scene: Phaser.Scene;
  private callbacks: MenuModeHubCallbacks;
  private categories: MenuCategory[];
  private root!: Phaser.GameObjects.Container;
  private cardContainers: Phaser.GameObjects.Container[] = [];
  private expandLayer!: Phaser.GameObjects.Container;
  private expandPanel!: Phaser.GameObjects.Container;
  private listScrollContainer!: Phaser.GameObjects.Container;
  private listMaskGfx?: Phaser.GameObjects.Graphics;
  private listMask?: Phaser.Display.Masks.GeometryMask;
  private listScrollOffset = 0;
  private listScrollBar?: UiScrollBar;
  private expandRows: ExpandRow[] = [];
  private hintText!: Phaser.GameObjects.Text;
  private expandTitle!: Phaser.GameObjects.Text;
  private expandLeaderboardBtn?: Phaser.GameObjects.Container;
  private expandLeaderboardBtnBg?: Phaser.GameObjects.Rectangle;
  private expandLeaderboardBtnLabel?: Phaser.GameObjects.Text;
  private expandLeaderboardBtnAccent: number = COLORS.perfect;
  private expandImportSongBtn?: Phaser.GameObjects.Container;
  private expandImportSongBtnBg?: Phaser.GameObjects.Rectangle;
  private expandImportSongBtnLabel?: Phaser.GameObjects.Text;
  private expandSkillTreeBtn?: Phaser.GameObjects.Container;
  private expandSkillTreeBtnBg?: Phaser.GameObjects.Rectangle;
  private expandSkillTreeBtnLabel?: Phaser.GameObjects.Text;
  private expandSkillTreeCoinText?: Phaser.GameObjects.Text;
  private expandTagline!: Phaser.GameObjects.Text;
  private selectedCard = 0;
  private selectedItem = 0;
  private expandedCategory: MenuCategory | null = null;
  private pendingDeleteSongId: string | null = null;
  private active = true;
  private cardLeftX = 0;
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private moveKeys?: MovementKeyGroup;
  private duelOnlineCount: number | null = null;
  private duelPresencePoll?: Phaser.Time.TimerEvent;

  private readonly onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    if (!this.active || !this.expandedCategory || this.pendingDeleteSongId) return;
    this.updateExpandPointerSelection(pointer.x, pointer.y);
  };

  private readonly onConfirm = () => {
    if (!this.active) return;
    if (this.expandedCategory) {
      if (this.pendingDeleteSongId) {
        void this.confirmPendingDelete();
        return;
      }
      const item = this.expandedCategory.items[this.selectedItem];
      if (item?.disabled) return;
      this.launchItem(item);
    } else {
      this.openCategory(this.categories[this.selectedCard]);
    }
  };

  private readonly onEscape = () => {
    if (!this.active) return;
    if (this.expandedCategory) {
      if (this.pendingDeleteSongId) {
        this.cancelPendingDelete();
        return;
      }
      this.closeExpand();
    }
  };

  constructor(scene: Phaser.Scene, callbacks: MenuModeHubCallbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
    this.categories = buildCategories();
  }

  show(): void {
    this.active = true;
    this.selectedCard = 0;
    this.selectedItem = 0;
    this.expandedCategory = null;
    this.build();
    this.bindKeys();
    this.refreshCards();
    this.updateHint();
    this.startDuelPresencePolling();
  }

  hide(): void {
    this.active = false;
    this.stopDuelPresencePolling();
    this.unbindKeys();
    this.clearListMask();
    this.root?.destroy(true);
    this.cardContainers = [];
    this.expandRows = [];
  }

  setVisible(visible: boolean): void {
    this.root?.setVisible(visible);
    if (visible) {
      this.active = true;
      this.bindKeys();
      this.startDuelPresencePolling();
    } else {
      this.active = false;
      this.stopDuelPresencePolling();
      this.unbindKeys();
    }
  }

  isVisible(): boolean {
    return this.root?.visible ?? false;
  }

  /** True while a mode panel (song list / run options) is open. */
  isExpanded(): boolean {
    return this.expandedCategory !== null;
  }

  refreshKeyBindings(): void {
    const kb = this.scene.input.keyboard;
    if (!kb || !this.moveKeys) return;
    this.moveKeys = refreshMovementKeys(kb, this.moveKeys, loadSettings());
  }

  /** Keyboard navigation while a mode panel is open (WASD / arrows). */
  updatePanelInput(): void {
    if (!this.active || !this.expandedCategory || this.pendingDeleteSongId) return;
    if (!this.cursors || !this.moveKeys) return;

    if (
      Phaser.Input.Keyboard.JustDown(this.cursors.up!) ||
      Phaser.Input.Keyboard.JustDown(this.moveKeys.up)
    ) {
      this.navigateVertical(-1);
    }
    if (
      Phaser.Input.Keyboard.JustDown(this.cursors.down!) ||
      Phaser.Input.Keyboard.JustDown(this.moveKeys.down)
    ) {
      this.navigateVertical(1);
    }
  }

  confirmSelection(): void {
    this.onConfirm();
  }

  /** Handle LMB on expand-panel rows and EDIT / DEL before generic menu confirm. */
  handlePointerDown(pointer: Phaser.Input.Pointer): boolean {
    if (!this.active || !pointer.leftButtonDown()) return false;

    if (!this.expandedCategory) {
      const index = this.getCardIndexAt(pointer.x, pointer.y);
      if (index >= 0) {
        this.selectCard(index);
        this.openCategory(this.categories[index]);
        return true;
      }
      return false;
    }

    const hits = this.scene.input.hitTestPointer(pointer);
    if (
      this.expandedCategory.id === 'survivor' &&
      this.expandLeaderboardBtn?.visible &&
      this.isLeaderboardBtnHit(hits)
    ) {
      this.flashLeaderboardBtnPress();
      this.callbacks.onOpenLeaderboard?.('survivor');
      return true;
    }

    if (
      this.expandedCategory.id === 'survivor' &&
      this.expandImportSongBtn?.visible &&
      this.isImportSongBtnHit(hits)
    ) {
      this.flashImportSongBtnPress();
      this.callbacks.onOpenImportSong?.('survivor');
      return true;
    }

    if (
      this.expandedCategory.id === 'survivor' &&
      this.expandSkillTreeBtn?.visible &&
      this.isSkillTreeBtnHit(hits)
    ) {
      this.flashSkillTreeBtnPress();
      this.callbacks.onOpenSkillTree?.('survivor');
      return true;
    }

    for (const obj of hits) {
      for (let i = 0; i < this.expandRows.length; i++) {
        const row = this.expandRows[i];
        if (!row.container.visible) continue;
        if (obj === row.delBtn) {
          this.handleDeleteClick(i);
          return true;
        }
        if (obj === row.editBtn) {
          this.handleEditClick(i);
          return true;
        }
      }
    }

    const index = this.getExpandIndexAt(pointer.x, pointer.y);
    if (index >= 0) {
      const wasSelected = index === this.selectedItem;
      this.selectItem(index);
      return !wasSelected;
    }

    return false;
  }

  goBack(): void {
    this.onEscape();
  }

  updateWalkerSelection(x: number, y: number): void {
    if (!this.active || !this.root?.visible || this.expandedCategory) return;

    const hit = this.getCardIndexAt(x, y);
    if (hit >= 0) {
      this.selectCard(hit);
      return;
    }

    const cardY = MENU_LAYOUT.hubCardY;
    let best = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < this.categories.length; i++) {
      const cx = this.cardLeftX + i * (CARD_W + CARD_GAP) + CARD_W / 2;
      const dist = Phaser.Math.Distance.Squared(x, y, cx, cardY);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    this.selectCard(best);
  }

  private getCardIndexAt(x: number, y: number): number {
    const cardY = MENU_LAYOUT.hubCardY;
    for (let i = 0; i < this.categories.length; i++) {
      const cx = this.cardLeftX + i * (CARD_W + CARD_GAP) + CARD_W / 2;
      if (
        x >= cx - CARD_W / 2 &&
        x <= cx + CARD_W / 2 &&
        y >= cardY - CARD_H / 2 &&
        y <= cardY + CARD_H / 2
      ) {
        return i;
      }
    }
    return -1;
  }

  private updateExpandPointerSelection(x: number, y: number): void {
    if (!this.expandedCategory || this.pendingDeleteSongId) return;

    const index = this.getExpandIndexAt(x, y);
    if (index >= 0) {
      this.selectItem(index);
    }
  }

  private getExpandIndexAt(x: number, y: number): number {
    if (!this.expandedCategory) return -1;

    const panelX = GAME_WIDTH / 2;
    const panelY = GAME_HEIGHT / 2 - 10;
    const localX = x - panelX;
    const localY = y - panelY;

    if (localX < -EXPAND_PANEL_W / 2 || localX > EXPAND_PANEL_W / 2 - EXPAND_SCROLLBAR_GUTTER) return -1;

    const relativeY = localY - EXPAND_LIST_TOP;
    if (relativeY < 0 || relativeY > EXPAND_LIST_HEIGHT) return -1;

    const index = Math.floor(
      (relativeY + this.listScrollOffset - EXPAND_LIST_PAD) / EXPAND_ROW_H,
    );
    if (index >= 0 && index < this.expandedCategory.items.length) {
      return index;
    }
    return -1;
  }

  private readonly onWheel = (
    pointer: Phaser.Input.Pointer,
    _gameObjects: Phaser.GameObjects.GameObject[],
    _deltaX: number,
    deltaY: number,
  ) => {
    if (!this.active || !this.expandedCategory) return;

    const panelX = GAME_WIDTH / 2;
    const panelY = GAME_HEIGHT / 2 - 10;
    const localX = pointer.x - panelX;
    const localY = pointer.y - panelY;
    if (localX < -EXPAND_PANEL_W / 2 || localX > EXPAND_PANEL_W / 2 - EXPAND_SCROLLBAR_GUTTER) return;
    if (localY < EXPAND_LIST_TOP || localY > EXPAND_LIST_BOTTOM) return;

    const maxScroll = this.getMaxListScroll(this.expandedCategory.items.length);
    this.listScrollOffset = Phaser.Math.Clamp(this.listScrollOffset + deltaY * 0.45, 0, maxScroll);
    this.applyListScroll();
  };

  private bindKeys(): void {
    const kb = this.scene.input.keyboard!;
    if (!this.cursors) {
      this.cursors = kb.createCursorKeys();
      this.moveKeys = attachMovementKeys(kb, loadSettings());
    }
    kb.on('keydown-ENTER', this.onConfirm);
    kb.on('keydown-SPACE', this.onConfirm);
    kb.on('keydown-ESC', this.onEscape);
    this.scene.input.on('wheel', this.onWheel);
    this.scene.input.on('pointermove', this.onPointerMove);
  }

  private unbindKeys(): void {
    const kb = this.scene.input.keyboard;
    if (!kb) return;
    kb.off('keydown-ENTER', this.onConfirm);
    kb.off('keydown-SPACE', this.onConfirm);
    kb.off('keydown-ESC', this.onEscape);
    this.scene.input.off('wheel', this.onWheel);
    this.scene.input.off('pointermove', this.onPointerMove);
  }

  private navigateVertical(delta: number): void {
    if (!this.active || !this.expandedCategory || this.pendingDeleteSongId) return;
    const max = this.expandedCategory.items.length - 1;
    this.selectItem(Phaser.Math.Clamp(this.selectedItem + delta, 0, max));
  }

  private build(): void {
    this.root = this.scene.add.container(0, 0).setDepth(100);

    const totalW = this.categories.length * CARD_W + (this.categories.length - 1) * CARD_GAP;
    this.cardLeftX = (GAME_WIDTH - totalW) / 2;
    const cardY = MENU_LAYOUT.hubCardY;

    this.categories.forEach((cat, index) => {
      const cx = this.cardLeftX + index * (CARD_W + CARD_GAP) + CARD_W / 2;
      const card = this.buildCard(cat, cx, cardY);
      this.cardContainers.push(card);
      this.root.add(card);
    });

    this.expandLayer = this.scene.add.container(0, 0).setDepth(200).setVisible(false);
    const dim = this.scene.add
      .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.72);

    this.expandPanel = this.scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 10);
    const panelBg = this.scene.add
      .rectangle(0, 0, EXPAND_PANEL_W, EXPAND_PANEL_H, 0x0a0a12, 0.98)
      .setStrokeStyle(2, COLORS.neonCyan, 0.5);

    this.expandTitle = this.scene.add
      .text(-EXPAND_PANEL_W / 2 + 24, -148, '', {
        fontFamily: FONT,
        fontSize: '24px',
        color: '#ff006e',
        fontStyle: 'bold',
      })
      .setOrigin(0, 0.5);

    this.expandLeaderboardBtnLabel = this.scene.add
      .text(0, 0, 'LEADERBOARD', {
        fontFamily: FONT,
        fontSize: '11px',
        color: '#00f5d4',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    const btnW = this.expandLeaderboardBtnLabel.width + 24;
    const btnH = 26;
    this.expandLeaderboardBtnBg = this.scene.add
      .rectangle(0, 0, btnW, btnH, 0x101820, 0.94)
      .setStrokeStyle(2, COLORS.perfect, 0.7)
      .setInteractive({ useHandCursor: true });

    this.expandLeaderboardBtn = this.scene.add
      .container(0, -148, [this.expandLeaderboardBtnBg, this.expandLeaderboardBtnLabel])
      .setVisible(false);

    this.bindLeaderboardBtnPointerEvents();

    this.expandImportSongBtnLabel = this.scene.add
      .text(0, 0, 'IMPORT SONG', {
        fontFamily: FONT,
        fontSize: '11px',
        color: '#ff88bb',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    const importBtnW = this.expandImportSongBtnLabel.width + 24;
    const importBtnH = 26;
    this.expandImportSongBtnBg = this.scene.add
      .rectangle(0, 0, importBtnW, importBtnH, 0x101820, 0.94)
      .setStrokeStyle(2, COLORS.neonPink, 0.7)
      .setInteractive({ useHandCursor: true });

    this.expandImportSongBtn = this.scene.add
      .container(0, -148, [this.expandImportSongBtnBg, this.expandImportSongBtnLabel])
      .setVisible(false);

    this.bindImportSongBtnPointerEvents();

    this.expandSkillTreeBtnLabel = this.scene.add
      .text(0, 0, 'SKILL TREE', {
        fontFamily: FONT,
        fontSize: '11px',
        color: '#ffd166',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    const skillBtnW = this.expandSkillTreeBtnLabel.width + 24;
    const skillBtnH = 26;
    this.expandSkillTreeBtnBg = this.scene.add
      .rectangle(0, 0, skillBtnW, skillBtnH, 0x101820, 0.94)
      .setStrokeStyle(2, 0xffd166, 0.7)
      .setInteractive({ useHandCursor: true });

    this.expandSkillTreeCoinText = this.scene.add
      .text(EXPAND_PANEL_W / 2 - 24, -148, '', {
        fontFamily: FONT,
        fontSize: '11px',
        color: '#ffd166',
        fontStyle: 'bold',
      })
      .setOrigin(1, 0.5);

    this.expandSkillTreeBtn = this.scene.add
      .container(0, -148, [this.expandSkillTreeBtnBg, this.expandSkillTreeBtnLabel])
      .setVisible(false);

    this.bindSkillTreeBtnPointerEvents();

    this.expandTagline = this.scene.add
      .text(0, -118, '', {
        fontFamily: FONT,
        fontSize: '11px',
        color: '#666677',
        align: 'center',
        wordWrap: { width: EXPAND_PANEL_W - 40 },
      })
      .setOrigin(0.5);

    this.expandPanel.add([
      panelBg,
      this.expandTitle,
      this.expandLeaderboardBtn,
      this.expandImportSongBtn,
      this.expandSkillTreeBtn,
      this.expandSkillTreeCoinText,
      this.expandTagline,
    ]);

    this.listScrollContainer = this.scene.add.container(0, EXPAND_LIST_TOP);
    this.expandPanel.add(this.listScrollContainer);

    this.listScrollBar = createUiScrollBar({
      scene: this.scene,
      parent: this.expandPanel,
      x: EXPAND_PANEL_W / 2 - 12,
      viewportTop: EXPAND_LIST_TOP,
      viewportHeight: EXPAND_LIST_HEIGHT,
      accent: COLORS.neonCyan,
      getState: () => ({
        offset: this.listScrollOffset,
        contentSize: this.expandedCategory
          ? this.getListContentHeight(this.expandedCategory.items.length)
          : 0,
        viewportSize: EXPAND_LIST_HEIGHT,
      }),
      setOffset: (offset) => {
        const max = this.expandedCategory
          ? this.getMaxListScroll(this.expandedCategory.items.length)
          : 0;
        this.listScrollOffset = Phaser.Math.Clamp(offset, 0, max);
        this.applyListScroll();
      },
    });
    this.listScrollBar.setVisible(false);

    this.expandRows = [];
    const maxRows = Math.max(...this.categories.map((c) => c.items.length), 1);
    for (let i = 0; i < maxRows; i++) {
      this.expandRows.push(this.createExpandRow(i));
    }

    this.expandLayer.add([dim, this.expandPanel]);
    this.root.add(this.expandLayer);

    this.hintText = this.scene.add
      .text(GAME_WIDTH / 2, MENU_LAYOUT.hintY, '', {
        fontFamily: FONT,
        fontSize: '10px',
        color: '#555566',
      })
      .setOrigin(0.5);
    this.root.add(this.hintText);
  }

  private buildCard(
    cat: MenuCategory,
    cx: number,
    cy: number,
  ): Phaser.GameObjects.Container {
    const container = this.scene.add.container(cx, cy);

    const bg = this.scene.add
      .rectangle(0, 0, CARD_W, CARD_H, 0x14141f, 0.92)
      .setStrokeStyle(2, cat.accent, 0.35);

    const accentBar = this.scene.add
      .rectangle(0, -CARD_H / 2 + 3, CARD_W - 8, 4, cat.accent, 0.85);

    const title = this.scene.add
      .text(0, -CARD_H / 2 + 28, cat.title, {
        fontFamily: FONT,
        fontSize: '18px',
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    const logo = this.scene.add.graphics();
    drawMenuModeLogo(logo, cat.id as MenuModeLogoId, cat.accent);
    logo.setPosition(0, cat.id === 'duel' ? 6 : 14);

    const children: Phaser.GameObjects.GameObject[] = [bg, accentBar, title, logo];

    if (cat.id === 'duel') {
      const count = this.scene.add
        .text(0, CARD_H / 2 - 28, this.formatDuelOnlineLabel(), {
          fontFamily: FONT,
          fontSize: '11px',
          color: '#88aacc',
        })
        .setOrigin(0.5);
      children.push(count);
      container.setData('countText', count);
    }

    container.add(children);
    container.setData('bg', bg);
    container.setData('accentBar', accentBar);
    container.setData('logoGfx', logo);
    container.setData('baseScale', 1);
    return container;
  }

  private formatDuelOnlineCount(): string {
    return this.duelOnlineCount == null ? '…' : `${this.duelOnlineCount}`;
  }

  private formatDuelOnlineLabel(): string {
    return `${this.formatDuelOnlineCount()} online`;
  }

  private startDuelPresencePolling(): void {
    this.stopDuelPresencePolling();
    void this.refreshDuelOnlineCount();
    this.duelPresencePoll = this.scene.time.addEvent({
      delay: 15_000,
      loop: true,
      callback: () => {
        void this.refreshDuelOnlineCount();
      },
    });
  }

  private stopDuelPresencePolling(): void {
    this.duelPresencePoll?.remove(false);
    this.duelPresencePoll = undefined;
  }

  private async refreshDuelOnlineCount(): Promise<void> {
    const presence = await fetchDuelPresence();
    if (!this.active) return;
    this.duelOnlineCount = presence?.online ?? null;
    this.applyDuelOnlineCountToCard();
  }

  private applyDuelOnlineCountToCard(): void {
    this.cardContainers.forEach((card, index) => {
      if (this.categories[index]?.id !== 'duel') return;
      const countText = card.getData('countText') as Phaser.GameObjects.Text | undefined;
      countText?.setText(this.formatDuelOnlineLabel());
    });
  }

  pulseToBeat(): void {
    if (!this.active || this.expandedCategory) return;

    this.cardContainers.forEach((card, index) => {
      const cat = this.categories[index];
      const accentBar = card.getData('accentBar') as Phaser.GameObjects.Rectangle;
      const bg = card.getData('bg') as Phaser.GameObjects.Rectangle;
      const selected = index === this.selectedCard;
      const base = selected ? 1.04 : 1;

      this.scene.tweens.add({
        targets: card,
        scaleX: base * 1.035,
        scaleY: base * 1.035,
        duration: 70,
        yoyo: true,
        ease: 'Sine.easeOut',
      });

      this.scene.tweens.add({
        targets: accentBar,
        alpha: 1,
        duration: 60,
        yoyo: true,
        ease: 'Sine.easeOut',
      });

      this.scene.tweens.add({
        targets: bg,
        alpha: 0.98,
        duration: 60,
        yoyo: true,
        onYoyo: () => {
          bg.setStrokeStyle(selected ? 3 : 2, cat.accent, selected ? 0.95 : 0.35);
        },
        onComplete: () => {
          bg.setStrokeStyle(selected ? 3 : 2, cat.accent, selected ? 0.95 : 0.35);
        },
      });
    });
  }

  private selectCard(index: number): void {
    if (this.selectedCard === index) return;
    this.selectedCard = index;
    this.refreshCards();
    this.updateHint();
  }

  private refreshCards(): void {
    this.cardContainers.forEach((card, index) => {
      const cat = this.categories[index];
      const selected = index === this.selectedCard && !this.expandedCategory;
      const bg = card.getData('bg') as Phaser.GameObjects.Rectangle;
      const accentBar = card.getData('accentBar') as Phaser.GameObjects.Rectangle;

      bg.setStrokeStyle(selected ? 3 : 2, cat.accent, selected ? 0.95 : 0.35);
      bg.setFillStyle(selected ? 0x1a1a28 : 0x14141f, 0.95);
      accentBar.setAlpha(selected ? 1 : 0.7);
      card.setScale(selected ? 1.04 : 1);
    });
  }

  private openCategory(cat: MenuCategory): void {
    if (cat.id === 'settings') {
      this.callbacks.onLaunch({ kind: 'settings' });
      return;
    }
    if (cat.id === 'cosmetics') {
      this.callbacks.onLaunch({ kind: 'cosmetics' });
      return;
    }
    this.scene.input.keyboard?.resetKeys();
    this.expandedCategory = cat;
    this.ensureExpandRows(cat.items.length);
    this.selectedItem = 0;
    this.listScrollOffset = 0;
    this.applyListScroll();
    this.pendingDeleteSongId = null;
    this.expandLayer.setVisible(true);
    this.refreshListMask();

    const hex = `#${cat.accent.toString(16).padStart(6, '0')}`;
    this.expandTitle.setText(cat.title).setColor(hex);
    this.expandTagline.setText(cat.tagline);
    this.expandTagline.setVisible(cat.tagline.length > 0);
    this.expandLeaderboardBtn?.setVisible(cat.id === 'survivor');
    this.expandImportSongBtn?.setVisible(cat.id === 'survivor');
    this.expandSkillTreeBtn?.setVisible(cat.id === 'survivor');
    this.expandSkillTreeCoinText?.setVisible(cat.id === 'survivor');
    if (cat.id === 'survivor') {
      this.layoutLeaderboardBtn(cat.accent);
      this.layoutSkillTreeBtn();
      this.layoutImportSongBtn();
      this.startLeaderboardBtnPulse();
    } else {
      this.stopLeaderboardBtnPulse();
    }

    const panelBg = this.expandPanel.list[0] as Phaser.GameObjects.Rectangle;
    panelBg.setStrokeStyle(2, cat.accent, 0.65);
    this.listScrollBar?.setAccent(cat.accent);

    this.expandRows.forEach((row, i) => {
      const item = cat.items[i];
      if (!item) {
        row.container.setVisible(false);
        return;
      }
      row.container.setVisible(true);
      this.refreshExpandRow(row, item, i === this.selectedItem);
    });

    this.scrollListToSelectedItem();
    this.refreshCards();
    this.updateHint();
    this.notifySongPreview();

    this.scene.tweens.add({
      targets: this.expandPanel,
      scaleX: { from: 0.92, to: 1 },
      scaleY: { from: 0.92, to: 1 },
      alpha: { from: 0, to: 1 },
      duration: 180,
      ease: 'Back.easeOut',
    });
  }

  dismissExpand(): void {
    this.closeExpand();
  }

  private closeExpand(): void {
    this.stopLeaderboardBtnPulse();
    this.expandedCategory = null;
    this.listScrollOffset = 0;
    this.applyListScroll();
    this.listScrollBar?.setVisible(false);
    this.clearListMask();
    this.pendingDeleteSongId = null;
    this.callbacks.onSongPreview?.(null);
    this.expandLayer.setVisible(false);
    this.expandPanel.setScale(1);
    this.scene.input.keyboard?.resetKeys();
    this.refreshCards();
    this.updateHint();
  }

  private isLeaderboardBtnHit(hits: Phaser.GameObjects.GameObject[]): boolean {
    if (!this.expandLeaderboardBtnBg || !this.expandLeaderboardBtnLabel) return false;
    return hits.some(
      (obj) =>
        obj === this.expandLeaderboardBtnBg ||
        obj === this.expandLeaderboardBtnLabel ||
        obj === this.expandLeaderboardBtn,
    );
  }

  private layoutImportSongBtn(): void {
    if (
      !this.expandImportSongBtn ||
      !this.expandImportSongBtnBg ||
      !this.expandImportSongBtnLabel ||
      !this.expandLeaderboardBtn ||
      !this.expandLeaderboardBtnBg ||
      !this.expandSkillTreeBtn ||
      !this.expandSkillTreeBtnBg
    ) {
      return;
    }

    const lbRight = this.expandLeaderboardBtn.x + this.expandLeaderboardBtnBg.width / 2;
    const skillLeft = this.expandSkillTreeBtn.x - this.expandSkillTreeBtnBg.width / 2;
    const centerX = (lbRight + skillLeft) / 2;

    this.expandImportSongBtn.setPosition(centerX, -148);
    this.expandImportSongBtn.setScale(1);
    this.expandImportSongBtn.setAlpha(1);
    this.resetImportSongBtnStyle();
  }

  private bindImportSongBtnPointerEvents(): void {
    const bg = this.expandImportSongBtnBg;
    if (!bg) return;

    bg.on('pointerover', () => {
      if (!this.expandImportSongBtn?.visible) return;
      this.setImportSongBtnHovered(true);
    });
    bg.on('pointerout', () => {
      if (!this.expandImportSongBtn?.visible) return;
      this.setImportSongBtnHovered(false);
    });
  }

  private isImportSongBtnHit(hits: Phaser.GameObjects.GameObject[]): boolean {
    if (!this.expandImportSongBtnBg || !this.expandImportSongBtnLabel) return false;
    return hits.some(
      (obj) =>
        obj === this.expandImportSongBtnBg ||
        obj === this.expandImportSongBtnLabel ||
        obj === this.expandImportSongBtn,
    );
  }

  private resetImportSongBtnStyle(): void {
    const bg = this.expandImportSongBtnBg;
    const label = this.expandImportSongBtnLabel;
    if (!bg || !label) return;

    bg.setFillStyle(0x101820, 0.94);
    bg.setStrokeStyle(2, COLORS.neonPink, 0.7);
    label.setColor('#ff88bb');
  }

  private setImportSongBtnHovered(hovered: boolean): void {
    const bg = this.expandImportSongBtnBg;
    const label = this.expandImportSongBtnLabel;
    const btn = this.expandImportSongBtn;
    if (!bg || !label || !btn) return;

    if (hovered) {
      bg.setFillStyle(0x2a1824, 1);
      bg.setStrokeStyle(2, COLORS.neonPink, 1);
      label.setColor('#ffffff');
      this.scene.tweens.add({
        targets: btn,
        scaleX: 1.05,
        scaleY: 1.05,
        duration: 90,
        ease: 'Sine.easeOut',
      });
      return;
    }

    this.resetImportSongBtnStyle();
    this.scene.tweens.add({
      targets: btn,
      scaleX: 1,
      scaleY: 1,
      duration: 90,
      ease: 'Sine.easeOut',
    });
  }

  private flashImportSongBtnPress(): void {
    const bg = this.expandImportSongBtnBg;
    const btn = this.expandImportSongBtn;
    if (!bg || !btn) return;

    this.scene.tweens.killTweensOf(btn);
    bg.setFillStyle(0x442233, 1);
    this.scene.tweens.add({
      targets: btn,
      scaleX: 0.96,
      scaleY: 0.96,
      duration: 70,
      yoyo: true,
      ease: 'Sine.easeOut',
      onComplete: () => this.resetImportSongBtnStyle(),
    });
  }

  private layoutSkillTreeBtn(): void {
    if (
      !this.expandSkillTreeBtn ||
      !this.expandSkillTreeBtnBg ||
      !this.expandSkillTreeBtnLabel ||
      !this.expandSkillTreeCoinText
    ) {
      return;
    }

    const btnW = this.expandSkillTreeBtnBg.width;
    const rightInset = 24;
    const coinText = `◆ ${getSpendableSkillCoins()}`;
    this.expandSkillTreeCoinText.setText(coinText);

    const coinW = this.expandSkillTreeCoinText.width;
    const gap = 10;
    this.expandSkillTreeCoinText.setPosition(EXPAND_PANEL_W / 2 - rightInset, -148);
    this.expandSkillTreeBtn.setPosition(
      EXPAND_PANEL_W / 2 - rightInset - coinW - gap - btnW / 2,
      -148,
    );
    this.expandSkillTreeBtn.setScale(1);
    this.expandSkillTreeBtn.setAlpha(1);
    this.resetSkillTreeBtnStyle();
  }

  private bindSkillTreeBtnPointerEvents(): void {
    const bg = this.expandSkillTreeBtnBg;
    if (!bg) return;

    bg.on('pointerover', () => {
      if (!this.expandSkillTreeBtn?.visible) return;
      this.setSkillTreeBtnHovered(true);
    });
    bg.on('pointerout', () => {
      if (!this.expandSkillTreeBtn?.visible) return;
      this.setSkillTreeBtnHovered(false);
    });
  }

  private isSkillTreeBtnHit(hits: Phaser.GameObjects.GameObject[]): boolean {
    if (!this.expandSkillTreeBtnBg || !this.expandSkillTreeBtnLabel) return false;
    return hits.some(
      (obj) =>
        obj === this.expandSkillTreeBtnBg ||
        obj === this.expandSkillTreeBtnLabel ||
        obj === this.expandSkillTreeBtn,
    );
  }

  private resetSkillTreeBtnStyle(): void {
    const bg = this.expandSkillTreeBtnBg;
    const label = this.expandSkillTreeBtnLabel;
    if (!bg || !label) return;

    bg.setFillStyle(0x101820, 0.94);
    bg.setStrokeStyle(2, 0xffd166, 0.7);
    label.setColor('#ffd166');
  }

  private setSkillTreeBtnHovered(hovered: boolean): void {
    const bg = this.expandSkillTreeBtnBg;
    const label = this.expandSkillTreeBtnLabel;
    const btn = this.expandSkillTreeBtn;
    if (!bg || !label || !btn) return;

    if (hovered) {
      bg.setFillStyle(0x2a2418, 1);
      bg.setStrokeStyle(2, 0xffd166, 1);
      label.setColor('#ffffff');
      this.scene.tweens.add({
        targets: btn,
        scaleX: 1.05,
        scaleY: 1.05,
        duration: 90,
        ease: 'Sine.easeOut',
      });
      return;
    }

    this.resetSkillTreeBtnStyle();
    this.scene.tweens.add({
      targets: btn,
      scaleX: 1,
      scaleY: 1,
      duration: 90,
      ease: 'Sine.easeOut',
    });
  }

  private flashSkillTreeBtnPress(): void {
    const bg = this.expandSkillTreeBtnBg;
    const btn = this.expandSkillTreeBtn;
    if (!bg || !btn) return;

    this.scene.tweens.killTweensOf(btn);
    bg.setFillStyle(0x3a3018, 1);
    this.scene.tweens.add({
      targets: btn,
      scaleX: 0.96,
      scaleY: 0.96,
      duration: 70,
      yoyo: true,
      ease: 'Sine.easeOut',
      onComplete: () => this.resetSkillTreeBtnStyle(),
    });
  }

  private layoutLeaderboardBtn(accent: number): void {
    if (!this.expandLeaderboardBtn || !this.expandLeaderboardBtnBg || !this.expandLeaderboardBtnLabel) {
      return;
    }

    this.expandLeaderboardBtnAccent = accent;
    const btnW = this.expandLeaderboardBtnBg.width;
    this.expandLeaderboardBtn.setPosition(
      this.expandTitle.x + this.expandTitle.width + 14 + btnW / 2,
      -148,
    );
    this.expandLeaderboardBtn.setScale(1);
    this.expandLeaderboardBtn.setAlpha(1);
    this.resetLeaderboardBtnStyle();
  }

  private bindLeaderboardBtnPointerEvents(): void {
    const bg = this.expandLeaderboardBtnBg;
    if (!bg) return;

    bg.on('pointerover', () => {
      if (!this.expandLeaderboardBtn?.visible) return;
      this.stopLeaderboardBtnPulse();
      this.setLeaderboardBtnHovered(true);
    });
    bg.on('pointerout', () => {
      if (!this.expandLeaderboardBtn?.visible) return;
      this.setLeaderboardBtnHovered(false);
      this.startLeaderboardBtnPulse();
    });
  }

  private resetLeaderboardBtnStyle(): void {
    const bg = this.expandLeaderboardBtnBg;
    const label = this.expandLeaderboardBtnLabel;
    if (!bg || !label) return;

    bg.setFillStyle(0x101820, 0.94);
    bg.setStrokeStyle(2, this.expandLeaderboardBtnAccent, 0.7);
    label.setColor('#00f5d4');
  }

  private setLeaderboardBtnHovered(hovered: boolean): void {
    const bg = this.expandLeaderboardBtnBg;
    const label = this.expandLeaderboardBtnLabel;
    const btn = this.expandLeaderboardBtn;
    if (!bg || !label || !btn) return;

    if (hovered) {
      bg.setFillStyle(0x1a2a28, 1);
      bg.setStrokeStyle(2, this.expandLeaderboardBtnAccent, 1);
      label.setColor('#ffffff');
      this.scene.tweens.add({
        targets: btn,
        scaleX: 1.05,
        scaleY: 1.05,
        duration: 90,
        ease: 'Sine.easeOut',
      });
      return;
    }

    this.resetLeaderboardBtnStyle();
    this.scene.tweens.add({
      targets: btn,
      scaleX: 1,
      scaleY: 1,
      duration: 90,
      ease: 'Sine.easeOut',
    });
  }

  private flashLeaderboardBtnPress(): void {
    const bg = this.expandLeaderboardBtnBg;
    const btn = this.expandLeaderboardBtn;
    if (!bg || !btn) return;

    this.scene.tweens.killTweensOf(btn);
    bg.setFillStyle(0x224438, 1);
    this.scene.tweens.add({
      targets: btn,
      scaleX: 0.96,
      scaleY: 0.96,
      duration: 70,
      yoyo: true,
      ease: 'Sine.easeOut',
      onComplete: () => this.resetLeaderboardBtnStyle(),
    });
  }

  private startLeaderboardBtnPulse(): void {
    const bg = this.expandLeaderboardBtnBg;
    const btn = this.expandLeaderboardBtn;
    if (!bg || !btn?.visible) return;

    this.scene.tweens.killTweensOf(bg);
    this.scene.tweens.add({
      targets: bg,
      alpha: { from: 0.82, to: 1 },
      duration: 1100,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  private stopLeaderboardBtnPulse(): void {
    const bg = this.expandLeaderboardBtnBg;
    const btn = this.expandLeaderboardBtn;
    if (bg) {
      this.scene.tweens.killTweensOf(bg);
      bg.setAlpha(1);
    }
    if (btn) {
      this.scene.tweens.killTweensOf(btn);
      btn.setScale(1);
      btn.setAlpha(1);
    }
    this.resetLeaderboardBtnStyle();
  }

  private selectItem(index: number): void {
    if (!this.expandedCategory) return;
    if (this.pendingDeleteSongId && index !== this.selectedItem) {
      this.cancelPendingDelete();
    }
    if (this.selectedItem === index) return;
    this.selectedItem = index;
    this.expandedCategory.items.forEach((item, i) => {
      const row = this.expandRows[i];
      if (row?.container.visible) this.refreshExpandRow(row, item, i === index);
    });
    this.scrollListToSelectedItem();
    this.updateHint();
    this.notifySongPreview();
  }

  private notifySongPreview(): void {
    if (this.expandedCategory?.id !== 'survivor') {
      this.callbacks.onSongPreview?.(null);
      return;
    }

    const item = this.expandedCategory.items[this.selectedItem];
    if (
      !item ||
      item.disabled ||
      item.payload.kind !== 'survivor' ||
      ('rotate' in item.payload && item.payload.rotate)
    ) {
      this.callbacks.onSongPreview?.(null);
      return;
    }

    if ('weekly' in item.payload && item.payload.weekly) {
      this.callbacks.onSongPreview?.(getWeeklyChallenge().songId);
      return;
    }

    if ('songId' in item.payload && item.payload.songId) {
      this.callbacks.onSongPreview?.(item.payload.songId);
      return;
    }

    this.callbacks.onSongPreview?.(null);
  }

  private static truncateLabel(text: string, maxChars: number): string {
    if (text.length <= maxChars) return text;
    return `${text.slice(0, maxChars - 1)}…`;
  }

  private refreshExpandRow(row: ExpandRow, item: CategoryItem, selected: boolean): void {
    const pendingDelete = item.custom && item.songId === this.pendingDeleteSongId;
    const prefix = selected ? '▸ ' : '  ';
    const showActions = Boolean(item.custom && item.songId);

    if (showActions) {
      row.label.setText(`${prefix}${MenuModeHub.truncateLabel(item.label, 34)}`);
      row.label.setWordWrapWidth(EXPAND_ROW_LABEL_W);
      row.sublabel.setVisible(true);
      row.sublabel.setText(MenuModeHub.truncateLabel(item.sublabel, 42));
    } else {
      const detail = item.sublabel ? `  —  ${item.sublabel}` : '';
      row.label.setText(`${prefix}${item.label}${detail}`);
      row.label.setWordWrapWidth(EXPAND_PANEL_W - 40);
      row.sublabel.setVisible(false);
    }

    row.label.setColor(item.disabled ? '#555566' : selected ? '#00f5d4' : '#888899');

    row.editBtn.setVisible(showActions);
    row.delBtn.setVisible(showActions);
    if (showActions) {
      row.editBtn.setColor(selected ? '#88ccff' : '#6688aa');
      row.delBtn.setColor(pendingDelete ? '#ff3355' : selected ? '#ff6688' : '#aa5566');
      row.delBtn.setText(pendingDelete ? '[ SURE? ]' : '[ DEL ]');
    }
  }

  private launchItem(item: CategoryItem): void {
    if (item.disabled) return;
    if (item.payload.kind === 'settings' && item.label === 'Open Settings') {
      this.callbacks.onLaunch(item.payload);
      return;
    }
    this.callbacks.onLaunch(item.payload);
  }

  refreshCategories(): void {
    this.categories = buildCategories();
    this.cardContainers.forEach((card, index) => {
      const cat = this.categories[index];
      if (!cat) return;
      if (cat.id === 'duel') {
        const countText = card.getData('countText') as Phaser.GameObjects.Text | undefined;
        countText?.setText(this.formatDuelOnlineLabel());
      }
    });
    if (this.expandedCategory) {
      const match = this.categories.find((c) => c.id === this.expandedCategory!.id);
      if (match) {
        this.expandedCategory = match;
        this.expandTagline.setText(match.tagline);
        this.expandTagline.setVisible(match.tagline.length > 0);
        this.selectedItem = Math.min(this.selectedItem, Math.max(0, match.items.length - 1));
        if (
          this.pendingDeleteSongId &&
          !match.items.some((item) => item.songId === this.pendingDeleteSongId)
        ) {
          this.pendingDeleteSongId = null;
        }
        this.refreshExpandedPanel();
        this.notifySongPreview();
      }
    }
  }

  refreshSurvivorSkillCoins(): void {
    if (this.expandedCategory?.id !== 'survivor') return;
    this.layoutSkillTreeBtn();
    this.layoutImportSongBtn();
  }

  refreshExpandedPanel(): void {
    if (!this.expandedCategory) return;
    const items = this.expandedCategory.items;
    this.ensureExpandRows(items.length);
    this.expandRows.forEach((row, i) => {
      const item = items[i];
      if (!item) {
        row.container.setVisible(false);
        return;
      }
      row.container.setVisible(true);
      this.refreshExpandRow(row, item, i === this.selectedItem);
    });
    this.scrollListToSelectedItem();
  }

  openCategoryById(categoryId: string): void {
    const cat = this.categories.find((c) => c.id === categoryId);
    if (cat) this.openCategory(cat);
  }

  private handleEditClick(index: number): void {
    if (!this.expandedCategory) return;
    const item = this.expandedCategory.items[index];
    if (!item?.custom || !item.songId) return;
    this.selectItem(index);
    this.callbacks.onEditCustomSong?.(item.songId);
  }

  private handleDeleteClick(index: number): void {
    if (!this.expandedCategory) return;
    const item = this.expandedCategory.items[index];
    if (!item?.custom || !item.songId) return;

    if (this.pendingDeleteSongId === item.songId) {
      void this.confirmPendingDelete();
      return;
    }

    if (this.selectedItem !== index) {
      this.selectedItem = index;
    }
    this.pendingDeleteSongId = item.songId;
    this.refreshExpandedPanel();
    this.updateHint();
  }

  private getListContentHeight(itemCount: number): number {
    return EXPAND_LIST_PAD * 2 + itemCount * EXPAND_ROW_H;
  }

  private getMaxListScroll(itemCount: number): number {
    return Math.max(0, this.getListContentHeight(itemCount) - EXPAND_LIST_HEIGHT);
  }

  private getItemTop(index: number): number {
    return EXPAND_LIST_PAD + index * EXPAND_ROW_H;
  }

  /** Geometry masks on nested containers clip incorrectly — use world-space mask. */
  private refreshListMask(): void {
    this.clearListMask();

    const panelX = GAME_WIDTH / 2;
    const panelY = GAME_HEIGHT / 2 - 10;
    this.listMaskGfx = this.scene.add.graphics();
    this.listMaskGfx.fillStyle(0xffffff);
    this.listMaskGfx.fillRect(
      panelX - EXPAND_PANEL_W / 2,
      panelY + EXPAND_LIST_TOP,
      EXPAND_PANEL_W - EXPAND_SCROLLBAR_GUTTER,
      EXPAND_LIST_HEIGHT,
    );
    this.listMaskGfx.setVisible(false);
    this.listMask = this.listMaskGfx.createGeometryMask();
    this.listScrollContainer.setMask(this.listMask);
  }

  private clearListMask(): void {
    this.listScrollContainer?.clearMask();
    this.listMask?.destroy();
    this.listMask = undefined;
    this.listMaskGfx?.destroy();
    this.listMaskGfx = undefined;
  }

  private applyListScroll(): void {
    this.listScrollContainer?.setY(EXPAND_LIST_TOP - this.listScrollOffset);
    this.refreshListScrollBar();
  }

  private refreshListScrollBar(): void {
    if (!this.listScrollBar) return;
    if (!this.expandedCategory) {
      this.listScrollBar.setVisible(false);
      return;
    }
    this.listScrollBar.refresh();
  }

  private scrollListToSelectedItem(): void {
    if (!this.expandedCategory) return;

    const itemTop = this.getItemTop(this.selectedItem);
    const itemBottom = itemTop + EXPAND_ROW_H;
    const maxScroll = this.getMaxListScroll(this.expandedCategory.items.length);

    if (itemTop < this.listScrollOffset) {
      this.listScrollOffset = itemTop;
    } else if (itemBottom > this.listScrollOffset + EXPAND_LIST_HEIGHT) {
      this.listScrollOffset = itemBottom - EXPAND_LIST_HEIGHT;
    }

    this.listScrollOffset = Phaser.Math.Clamp(this.listScrollOffset, 0, maxScroll);
    this.applyListScroll();
  }

  private ensureExpandRows(count: number): void {
    while (this.expandRows.length < count) {
      const i = this.expandRows.length;
      this.expandRows.push(this.createExpandRow(i));
    }
  }

  private createExpandRow(index: number): ExpandRow {
    const container = this.scene.add.container(
      -EXPAND_PANEL_W / 2 + 12,
      this.getItemTop(index),
    );

    const label = this.scene.add
      .text(0, 6, '', {
        fontFamily: FONT,
        fontSize: '13px',
        color: '#888899',
      })
      .setOrigin(0, 0);

    const sublabel = this.scene.add
      .text(0, 22, '', {
        fontFamily: FONT,
        fontSize: '9px',
        color: '#666677',
      })
      .setOrigin(0, 0)
      .setVisible(false);

    const editBtn = this.scene.add
      .text(EXPAND_EDIT_X, EXPAND_ROW_H / 2, '[ EDIT ]', {
        fontFamily: FONT,
        fontSize: '11px',
        color: '#6688aa',
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true, padding: { x: 10, y: 8 } });

    const delBtn = this.scene.add
      .text(EXPAND_DEL_X, EXPAND_ROW_H / 2, '[ DEL ]', {
        fontFamily: FONT,
        fontSize: '11px',
        color: '#aa5566',
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true, padding: { x: 10, y: 8 } });

    container.add([label, sublabel, editBtn, delBtn]);
    this.listScrollContainer.add(container);
    return { container, label, sublabel, editBtn, delBtn };
  }

  private cancelPendingDelete(): void {
    this.pendingDeleteSongId = null;
    this.refreshExpandedPanel();
    this.updateHint();
  }

  private async confirmPendingDelete(): Promise<void> {
    const songId = this.pendingDeleteSongId;
    if (!songId) return;
    this.pendingDeleteSongId = null;
    this.refreshExpandedPanel();
    this.updateHint();
    try {
      await this.callbacks.onDeleteCustomSong?.(songId);
    } catch (err) {
      console.warn('Failed to delete imported track', err);
    }
  }

  private updateHint(): void {
    if (this.expandedCategory) {
      const item = this.expandedCategory.items[this.selectedItem];
      if (this.pendingDeleteSongId) {
        this.hintText.setText('LMB — CONFIRM DELETE   RMB — CANCEL');
      } else if (item?.disabled) {
        this.hintText.setText('RMB — BACK');
      } else if (
        this.getListContentHeight(this.expandedCategory.items.length) > EXPAND_LIST_HEIGHT
      ) {
        const scrollBase =
          '↑↓ / WASD — MOVE   MOUSE — HOVER   WHEEL / SCROLLBAR — SCROLL   LMB — START';
        if (item?.custom) {
          this.hintText.setText(
          `${scrollBase}   LEADERBOARD btn   EDIT / DEL   RMB — BACK`,
          );
        } else if (this.expandedCategory.id === 'survivor') {
          this.hintText.setText(
            `${scrollBase}   LEADERBOARD / IMPORT / SKILL TREE   RMB — BACK`,
          );
        } else {
          this.hintText.setText(`${scrollBase}   RMB — BACK`);
        }
      } else if (item?.custom) {
        this.hintText.setText(
          '↑↓ / WASD — MOVE   MOUSE — HOVER   LMB — START   LEADERBOARD btn   EDIT / DEL   RMB — BACK',
        );
      } else if (this.expandedCategory.id === 'survivor') {
        this.hintText.setText(
          '↑↓ / WASD — MOVE   MOUSE — HOVER   LMB — START   LEADERBOARD / IMPORT / SKILL TREE   RMB — BACK',
        );
      } else {
        this.hintText.setText('↑↓ / WASD — MOVE   MOUSE — HOVER   LMB — START   RMB — BACK');
      }
    } else {
      this.hintText.setText('MOUSE / WASD / ARROWS — MOVE   LMB — OPEN   RMB — BACK');
    }
  }
}
