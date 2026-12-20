import { COLORS } from '../config/GameConfig';
import type { BeatEvent } from '../types';
import type { AudioManager } from './AudioManager';
import type { BeatSystem } from './BeatSystem';
import { Crosshair } from './Crosshair';
import type { Player } from '../entities/Player';
import {
  loadSettings,
  saveSettings,
  type GameSettings,
} from './GameSettings';
import {
  applyPerformanceLiveSettings,
  applyPotatoPreset,
} from './PerformanceConfig';
import {
  getPauseSettingsTabRows,
  isAdjustableRow,
  isBindingRow,
  isVolumeSliderRow,
  PAUSE_SETTINGS_TABS,
  type SettingRowId,
  type SettingsTabId,
} from '../ui/SettingsTabConfig';
import {
  applySettingAdjustment,
  getSettingRowDetailText,
  getSettingRowHintText,
  getSettingRowValue,
  getSettingsFooterLayout,
  getVolumeSliderLevel,
  setVolumeSliderLevel,
  settingsTextWrapWidth,
} from '../ui/SettingsPanelShared';
import { SettingsKeyBindCapture } from '../ui/SettingsKeyBindCapture';
import { SettingsBeatSyncFlow } from '../ui/SettingsBeatSyncFlow';
import {
  applySettingsRowSlot,
  attachVolumeSliderInput,
  createSettingsRowSlot,
  getSettingsRowLayoutMetrics,
  getVolumeSliderLayout,
  isValuePillInteractive,
  setSettingsRowSlotVisible,
  volumeLevelFromLayout,
  type SettingsRowSlot,
} from '../ui/SettingsRowDisplay';
import {
  computeSettingsListScroll,
  createSettingsScrollBar,
  getSettingsScrollBarLayout,
  isSettingsRowInViewport,
  paintSettingsScrollBar,
  scrollOffsetFromPointerY,
  scrollOffsetToRevealRow,
  setSettingsScrollBarVisible,
  settingsRowY,
  type SettingsScrollBarParts,
} from '../ui/SettingsListScroll';

const FONT = 'Courier New';
const INITIAL_COUNTDOWN_BEATS = 5;
const RESUME_COUNTDOWN_BEATS = 3;
/** Brief pause after scene load so the countdown doesn't pop in instantly. */
const INITIAL_COUNTDOWN_SETTLE_MS = 700;

const PANEL_W = 440;
const PANEL_H = 420;
const ROW_GAP = 22;
const MAX_TAB_ROWS = 20;
const ROW_FONT = 11;
const TITLE_FONT = 20;
const DETAIL_FONT = 9;
const HINT_FONT = 9;
const DIM_ALPHA = 0.52;
/** Above border spectrogram overlay (1200) and other gameplay HUD. */
const PAUSE_UI_DEPTH = 2000;

/** Vertical layout inside the pause panel (offsets from panel top edge). */
const LAYOUT = {
  title: 20,
  resume: 42,
  tab: 62,
  tabBar: 74,
  rows: 96,
} as const;

type PauseState = 'playing' | 'menu' | 'countdown';
type PauseFocus = 'resume' | 'row' | 'leave';

export type PauseRowId = SettingRowId | 'resume' | 'leave';

export interface GamePauseOptions {
  scene: Phaser.Scene;
  beatSystem: BeatSystem;
  audioManager: AudioManager;
  onLeave: () => void;
  /** Start music + beat grid (initial countdown, or already running when resuming). */
  onCountdownStart?: () => void;
  /** Called when countdown finishes and gameplay should fully resume. */
  onGameplayResume?: () => void;
  /** Lock beat grid to audio once after the opening countdown (not unpause countdown). */
  onInitialRhythmSync?: () => void;
  /** Called when the pause settings menu opens (hide crosshair, etc.). */
  onPauseMenuOpen?: () => void;
  /** Apply volume / CRT / sync changes while paused. */
  applyLiveSettings?: (changedId: PauseRowId, settings: GameSettings) => void;
  /** Hide rhythm bar / combo HUD / border FX while the pause panel is open. */
  setGameplayHudVisible?: (visible: boolean) => void;
  /** Mute level music + gameplay metronome during pause-menu beat sync. */
  onBeatSyncActiveChange?: (active: boolean) => void;
  canPause?: () => boolean;
  getPlayer?: () => Player | undefined;
}

export class GamePauseController {
  private scene: Phaser.Scene;
  private beatSystem: BeatSystem;
  private audioManager: AudioManager;
  private onLeave: () => void;
  private onCountdownStart?: () => void;
  private onGameplayResume?: () => void;
  private onInitialRhythmSync?: () => void;
  private onPauseMenuOpen?: () => void;
  private applyLiveSettings?: (changedId: PauseRowId, settings: GameSettings) => void;
  private setGameplayHudVisible?: (visible: boolean) => void;
  private onBeatSyncActiveChange?: (active: boolean) => void;
  private gameplayHudHidden = false;
  private canPause?: () => boolean;
  private getPlayer?: () => Player | undefined;
  private keyBindCapture: SettingsKeyBindCapture;

  private settings: GameSettings = loadSettings();
  private state: PauseState = 'playing';
  private selectedTab: SettingsTabId = 'audio';
  private pauseFocus: PauseFocus = 'resume';
  private selectedIndex = -1;
  private container?: Phaser.GameObjects.Container;
  private tabTexts: Phaser.GameObjects.Text[] = [];
  private tabBar?: Phaser.GameObjects.Rectangle;
  private titleText?: Phaser.GameObjects.Text;
  private resumeText?: Phaser.GameObjects.Text;
  private leaveText?: Phaser.GameObjects.Text;
  private rowSlots: SettingsRowSlot[] = [];
  private listScrollPx = 0;
  private scrollBar?: SettingsScrollBarParts;
  private scrollDragging = false;
  private bindHoverRowIndex = -1;
  private volumeDragRowIndex = -1;
  private selectionFromPointer = false;
  private detailText?: Phaser.GameObjects.Text;
  private hintText?: Phaser.GameObjects.Text;
  private countdownText?: Phaser.GameObjects.Text;
  private countdownBeatsRemaining = 0;
  private countdownFromPauseMenu = false;
  private countdownBeatHandler?: (event: BeatEvent) => void;
  private startDelayTimer?: Phaser.Time.TimerEvent;
  private quickSetupHost?: Phaser.GameObjects.Container;
  private beatSyncFlow?: SettingsBeatSyncFlow;
  private quickSetupLayout = false;
  private ignoreBeatSyncPointerUntil = 0;

  private readonly onUp = () => {
    if (this.state !== 'menu' || this.keyBindCapture.isListening() || this.isBeatSyncInputActive()) return;
    this.movePauseFocus(-1);
  };

  private readonly onDown = () => {
    if (this.state !== 'menu' || this.keyBindCapture.isListening() || this.isBeatSyncInputActive()) return;
    this.movePauseFocus(1);
  };

  private readonly onTabPrev = () => {
    if (
      this.state !== 'menu' ||
      this.pauseFocus !== 'row' ||
      this.keyBindCapture.isListening() ||
      this.isBeatSyncInputActive()
    ) {
      return;
    }
    this.cycleTab(-1);
  };

  private readonly onTabNext = () => {
    if (
      this.state !== 'menu' ||
      this.pauseFocus !== 'row' ||
      this.keyBindCapture.isListening() ||
      this.isBeatSyncInputActive()
    ) {
      return;
    }
    this.cycleTab(1);
  };

  private readonly onLeft = () => {
    if (this.state !== 'menu' || this.keyBindCapture.isListening() || this.isBeatSyncInputActive()) return;
    if (this.pauseFocus === 'row') {
      const row = this.getCurrentRows()[this.selectedIndex];
      if (row && isBindingRow(row.id)) {
        this.startBindingRow(row.id);
        return;
      }
    }
    this.adjustSelected(-1);
  };

  private readonly onRight = () => {
    if (this.state !== 'menu' || this.keyBindCapture.isListening() || this.isBeatSyncInputActive()) return;
    if (this.pauseFocus === 'row') {
      const row = this.getCurrentRows()[this.selectedIndex];
      if (row && isBindingRow(row.id)) {
        this.startBindingRow(row.id);
        return;
      }
    }
    this.adjustSelected(1);
  };

  private readonly onConfirm = () => {
    if (this.state !== 'menu') return;
    if (this.beatSyncFlow?.handleConfirm()) return;
    if (this.pauseFocus === 'resume') {
      this.requestResume();
    } else if (this.pauseFocus === 'leave') {
      this.activateLeave();
    } else if (this.pauseFocus === 'row') {
      if (this.selectedIndex < 0) return;
      this.activateRowAction();
    }
  };

  constructor(options: GamePauseOptions) {
    this.scene = options.scene;
    this.beatSystem = options.beatSystem;
    this.audioManager = options.audioManager;
    this.onLeave = options.onLeave;
    this.onCountdownStart = options.onCountdownStart;
    this.onGameplayResume = options.onGameplayResume;
    this.onInitialRhythmSync = options.onInitialRhythmSync;
    this.onPauseMenuOpen = options.onPauseMenuOpen;
    this.applyLiveSettings = options.applyLiveSettings;
    this.setGameplayHudVisible = options.setGameplayHudVisible;
    this.onBeatSyncActiveChange = options.onBeatSyncActiveChange;
    this.canPause = options.canPause;
    this.getPlayer = options.getPlayer;
    this.keyBindCapture = new SettingsKeyBindCapture(this.scene);
  }

  isKeyBindListening(): boolean {
    return this.keyBindCapture.isListening();
  }

  isBeatSyncInputActive(): boolean {
    return this.beatSyncFlow?.isBeatSyncInputActive() ?? false;
  }

  handleBeatSyncPointer(): void {
    if (this.state !== 'menu' || !this.isBeatSyncInputActive()) return;
    const now = this.scene.time.now;
    if (now < this.ignoreBeatSyncPointerUntil) return;
    this.beatSyncFlow?.handlePointerInput();
  }

  private readonly onPausePointerDown = (pointer: Phaser.Input.Pointer) => {
    if (this.state !== 'menu' || !this.isBeatSyncInputActive()) return;
    if (!pointer.leftButtonDown()) return;
    this.handleBeatSyncPointer();
  };

  /** Beat countdown before gameplay begins (music starts after a short settle). */
  beginInitialCountdown(): void {
    this.getPlayer?.()?.setCombatInputEnabled(false);
    this.scene.physics.pause();
    this.state = 'countdown';

    this.startDelayTimer?.remove(false);
    this.startDelayTimer = this.scene.time.delayedCall(INITIAL_COUNTDOWN_SETTLE_MS, () => {
      this.startDelayTimer = undefined;
      if (this.state !== 'countdown') return;
      this.onCountdownStart?.();
      this.runCountdown(false);
    });
  }

  /** Returns true when ESC was handled (pause toggle / menu). */
  handleEscape(): boolean {
    if (this.canPause && !this.canPause()) return false;

    if (this.state === 'countdown') return true;

    if (this.state === 'menu') {
      if (this.keyBindCapture.isListening()) {
        this.keyBindCapture.stop();
        this.refreshRows();
        return true;
      }
      if (this.beatSyncFlow?.handleCancel()) {
        return true;
      }
      this.requestResume();
      return true;
    }

    this.openMenu();
    return true;
  }

  isPausedMenu(): boolean {
    return this.state === 'menu';
  }

  isCountdownActive(): boolean {
    return this.state === 'countdown';
  }

  /** Gameplay beats, spawns, and combat should wait. */
  blocksGameplay(): boolean {
    return this.state === 'menu' || this.state === 'countdown';
  }

  isBlockingGameplay(): boolean {
    return this.blocksGameplay();
  }

  destroy(): void {
    this.restoreGameplayHud();
    this.startDelayTimer?.remove(false);
    this.startDelayTimer = undefined;
    this.beatSyncFlow?.destroy();
    this.beatSyncFlow = undefined;
    this.quickSetupLayout = false;
    if (this.scrollDragging) this.onScrollPointerUp();
    this.scene.input?.off('wheel', this.onListWheel);
    this.unbindMenuKeys();
    this.clearCountdown();
    this.keyBindCapture.stop();
    this.container?.destroy(true);
    this.container = undefined;
    this.rowSlots = [];
    this.scrollBar = undefined;
    this.bindHoverRowIndex = -1;
    this.volumeDragRowIndex = -1;
    this.tabTexts = [];
    this.resumeText = undefined;
    this.leaveText = undefined;
    this.countdownText?.destroy();
    this.countdownText = undefined;
  }

  private openMenu(): void {
    this.state = 'menu';
    this.selectedTab = 'audio';
    this.pauseFocus = 'resume';
    this.selectedIndex = -1;
    this.listScrollPx = 0;
    this.selectionFromPointer = false;
    this.settings = loadSettings();
    const now = this.scene.time.now;

    this.beatSystem.pause(now);
    this.audioManager.pause();
    this.scene.physics.pause();
    this.getPlayer?.()?.setCombatInputEnabled(false);
    Crosshair.restoreCursor(this.scene);
    this.onPauseMenuOpen?.();
    this.setGameplayHudVisible?.(false);
    this.gameplayHudHidden = true;

    this.buildMenu();
    this.bindMenuKeys();
    this.scene.input.on('wheel', this.onListWheel);
    this.refreshRows();
  }

  private getPanelLayout() {
    const { width, height } = this.scene.scale;
    const panelY = height / 2 + 4;
    const panelTop = panelY - PANEL_H / 2;
    return { width, height, panelY, panelTop };
  }

  private layoutFooterTexts(panelTop: number): void {
    const footer = getSettingsFooterLayout(panelTop, PANEL_H, 'pause');
    const wrap = settingsTextWrapWidth(PANEL_W);
    this.detailText?.setY(footer.detailY);
    this.detailText?.setWordWrapWidth(wrap);
    this.leaveText?.setY(footer.leaveY ?? panelTop + PANEL_H - 72);
    this.hintText?.setY(footer.hintY);
    this.hintText?.setWordWrapWidth(wrap);
  }

  private restoreGameplayHud(): void {
    if (!this.gameplayHudHidden) return;
    this.setGameplayHudVisible?.(true);
    this.gameplayHudHidden = false;
  }

  private bringPauseHeaderToFront(): void {
    if (!this.container) return;

    if (this.quickSetupLayout && this.quickSetupHost) {
      this.container.bringToTop(this.quickSetupHost);
      return;
    }

    if (this.pauseFocus === 'row') {
      for (const slot of this.rowSlots) {
        if (slot.line.visible) this.container.bringToTop(slot.line);
        if (slot.sliderTrack?.visible) {
          this.container.bringToTop(slot.sliderTrack);
          this.container.bringToTop(slot.sliderFill!);
          this.container.bringToTop(slot.sliderThumb!);
          this.container.bringToTop(slot.bindValue);
          this.container.bringToTop(slot.sliderHit!);
        } else if (slot.bindBg.visible) {
          this.container.bringToTop(slot.bindBg);
          this.container.bringToTop(slot.bindValue);
        }
      }
      this.container.bringToTop(this.detailText!);
      this.container.bringToTop(this.hintText!);
      return;
    }

    for (const obj of [
      this.titleText,
      this.resumeText,
      this.tabBar,
      ...this.tabTexts,
    ]) {
      if (obj) this.container.bringToTop(obj);
    }
    this.container.bringToTop(this.detailText!);
    this.container.bringToTop(this.hintText!);
    this.container.bringToTop(this.leaveText!);
  }

  private layoutQuickSetupHost(): void {
    if (!this.quickSetupHost) return;
    const { width, panelTop } = this.getPanelLayout();
    const footer = getSettingsFooterLayout(panelTop, PANEL_H, 'pause');
    const startY = panelTop + LAYOUT.rows;
    this.quickSetupHost.setPosition(width / 2, (startY + footer.rowsAreaEnd) / 2);
  }

  private applyVolumeLive(rowId: SettingRowId): void {
    this.applyLiveSettings?.(rowId, this.settings);
    if (!this.applyLiveSettings) {
      this.applyDefaultLiveSettings(this.settings, rowId);
    }
  }

  private getVolumeDragLayout(rowIndex: number): ReturnType<typeof getVolumeSliderLayout> | null {
    const rows = this.getCurrentRows();
    if (!rows[rowIndex]) return null;
    const { panelTop } = this.getPanelLayout();
    const footer = getSettingsFooterLayout(panelTop, PANEL_H, 'pause');
    const startY = panelTop + LAYOUT.rows;
    const scroll = computeSettingsListScroll(
      rows.length,
      startY,
      footer.rowsAreaEnd,
      ROW_GAP,
      this.listScrollPx,
    );
    this.listScrollPx = scroll.offsetPx;
    const y = settingsRowY(startY, rowIndex, ROW_GAP, this.listScrollPx);
    const metrics = getSettingsRowLayoutMetrics(this.getPanelLayout().width / 2, PANEL_W);
    return getVolumeSliderLayout(metrics, y);
  }

  private ensureSelectionVisible(): void {
    if (this.pauseFocus !== 'row' || this.selectedIndex < 0) return;
    const rows = this.getCurrentRows();
    const { panelTop } = this.getPanelLayout();
    const footer = getSettingsFooterLayout(panelTop, PANEL_H, 'pause');
    const startY = panelTop + LAYOUT.rows;
    const scroll = computeSettingsListScroll(
      rows.length,
      startY,
      footer.rowsAreaEnd,
      ROW_GAP,
      this.listScrollPx,
    );
    this.listScrollPx = scrollOffsetToRevealRow(this.selectedIndex, scroll, scroll.offsetPx);
  }

  private applyListScrollDelta(deltaPx: number): void {
    if (this.state !== 'menu') return;
    const rows = this.getCurrentRows();
    const { panelTop } = this.getPanelLayout();
    const footer = getSettingsFooterLayout(panelTop, PANEL_H, 'pause');
    const startY = panelTop + LAYOUT.rows;
    const scroll = computeSettingsListScroll(
      rows.length,
      startY,
      footer.rowsAreaEnd,
      ROW_GAP,
      this.listScrollPx + deltaPx,
    );
    if (scroll.offsetPx === this.listScrollPx) return;
    this.listScrollPx = scroll.offsetPx;
    this.refreshRows();
  }

  private readonly onListWheel = (
    _pointer: Phaser.Input.Pointer,
    _currentlyOver: unknown,
    _dx: number,
    dy: number,
  ) => {
    if (this.state !== 'menu' || this.quickSetupLayout) return;
    if (Math.abs(dy) < 0.1) return;
    this.applyListScrollDelta(dy > 0 ? ROW_GAP : -ROW_GAP);
  };

  private readonly onScrollPointerMove = (pointer: Phaser.Input.Pointer) => {
    if (!this.scrollDragging || this.state !== 'menu') return;
    const rows = this.getCurrentRows();
    const { panelTop, width } = this.getPanelLayout();
    const footer = getSettingsFooterLayout(panelTop, PANEL_H, 'pause');
    const startY = panelTop + LAYOUT.rows;
    const scroll = computeSettingsListScroll(
      rows.length,
      startY,
      footer.rowsAreaEnd,
      ROW_GAP,
      this.listScrollPx,
    );
    if (!scroll.needsScroll) return;
    const layout = getSettingsScrollBarLayout(width / 2, PANEL_W, startY, footer.rowsAreaEnd);
    this.listScrollPx = scrollOffsetFromPointerY(
      pointer,
      layout,
      scroll.maxOffsetPx,
      scroll.viewportHeight,
      scroll.contentHeight,
      this.scene,
    );
    this.refreshRows();
  };

  private readonly onScrollPointerUp = () => {
    if (!this.scrollDragging) return;
    this.scrollDragging = false;
    this.scene.input?.off('pointermove', this.onScrollPointerMove);
    this.scene.input?.off('pointerup', this.onScrollPointerUp);
    this.refreshRows();
  };

  private beginScrollDrag(pointer: Phaser.Input.Pointer): void {
    this.scrollDragging = true;
    this.onScrollPointerMove(pointer);
    this.scene.input.on('pointermove', this.onScrollPointerMove);
    this.scene.input.on('pointerup', this.onScrollPointerUp);
  }

  private readonly onVolumePointerMove = (pointer: Phaser.Input.Pointer) => {
    if (this.volumeDragRowIndex < 0 || this.state !== 'menu') return;
    const rows = this.getCurrentRows();
    const row = rows[this.volumeDragRowIndex];
    if (!row || !isVolumeSliderRow(row.id)) return;
    const layout = this.getVolumeDragLayout(this.volumeDragRowIndex);
    if (!layout) return;
    const track = this.rowSlots[this.volumeDragRowIndex]?.sliderHit;
    const level = volumeLevelFromLayout(pointer, layout, this.scene, track);
    this.settings = setVolumeSliderLevel(this.settings, row.id, level);
    this.pauseFocus = 'row';
    this.selectedIndex = this.volumeDragRowIndex;
    this.applyVolumeLive(row.id);
    this.refreshRows();
  };

  private readonly onVolumePointerUp = () => {
    if (this.volumeDragRowIndex < 0) return;
    saveSettings(this.settings);
    this.stopVolumeDrag(false);
    this.refreshRows();
  };

  private stopVolumeDrag(save = true): void {
    if (this.volumeDragRowIndex < 0) return;
    if (save) {
      saveSettings(this.settings);
    }
    this.volumeDragRowIndex = -1;
    this.scene.input?.off('pointermove', this.onVolumePointerMove);
    this.scene.input?.off('pointerup', this.onVolumePointerUp);
  }

  private beginVolumeDrag(rowIndex: number, pointer: Phaser.Input.Pointer): void {
    const rows = this.getCurrentRows();
    const row = rows[rowIndex];
    if (!row || !isVolumeSliderRow(row.id)) return;
    this.volumeDragRowIndex = rowIndex;
    this.pauseFocus = 'row';
    this.selectionFromPointer = true;
    this.selectedIndex = rowIndex;
    this.onVolumePointerMove(pointer);
    this.scene.input.on('pointermove', this.onVolumePointerMove);
    this.scene.input.on('pointerup', this.onVolumePointerUp);
  }

  private buildMenu(): void {
    this.container?.destroy(true);
    this.rowSlots = [];
    this.bindHoverRowIndex = -1;
    this.volumeDragRowIndex = -1;
    this.tabTexts = [];

    const { width, height, panelY, panelTop } = this.getPanelLayout();
    this.container = this.scene.add.container(0, 0).setDepth(PAUSE_UI_DEPTH).setScrollFactor(0);

    const dim = this.scene.add
      .rectangle(width / 2, height / 2, width, height, 0x000000, DIM_ALPHA)
      .setScrollFactor(0);

    const panel = this.scene.add
      .rectangle(width / 2, panelY, PANEL_W, PANEL_H, 0x12121c, 0.94)
      .setStrokeStyle(2, COLORS.neonCyan, 0.55)
      .setScrollFactor(0);

    this.titleText = this.scene.add
      .text(width / 2, panelTop + LAYOUT.title, 'PAUSED', {
        fontFamily: FONT,
        fontSize: `${TITLE_FONT}px`,
        color: '#ff006e',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setScrollFactor(0);

    this.resumeText = this.scene.add
      .text(width / 2, panelTop + LAYOUT.resume, '', {
        fontFamily: FONT,
        fontSize: `${ROW_FONT}px`,
        color: '#888899',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });

    this.resumeText.on('pointerover', () => {
      if (this.state !== 'menu') return;
      this.pauseFocus = 'resume';
      this.refreshRows();
    });
    this.resumeText.on('pointerdown', () => {
      if (this.state !== 'menu') return;
      this.pauseFocus = 'resume';
      this.requestResume();
    });

    const tabY = panelTop + LAYOUT.tab;
    const tabSpacing = 108;
    const tabStartX = width / 2 - ((PAUSE_SETTINGS_TABS.length - 1) * tabSpacing) / 2;
    this.tabBar = this.scene.add
      .rectangle(width / 2, panelTop + LAYOUT.tabBar, PANEL_W - 36, 2, 0x00f5d4, 0.35)
      .setScrollFactor(0);
    PAUSE_SETTINGS_TABS.forEach((tab, index) => {
      const tabText = this.scene.add
        .text(tabStartX + index * tabSpacing, tabY, tab.label, {
          fontFamily: FONT,
          fontSize: '10px',
          color: '#666677',
          fontStyle: 'bold',
        })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true, padding: { x: 6, y: 4 } });
      tabText.on('pointerdown', () => {
        if (this.state !== 'menu') return;
        this.selectedTab = tab.id;
        this.pauseFocus = 'row';
        this.selectedIndex = -1;
        this.listScrollPx = 0;
        this.selectionFromPointer = false;
        this.refreshRows();
      });
      this.tabTexts.push(tabText);
    });

    this.detailText = this.scene.add
      .text(width / 2, panelTop + PANEL_H - 104, '', {
        fontFamily: FONT,
        fontSize: `${DETAIL_FONT}px`,
        color: '#888899',
        align: 'center',
        wordWrap: { width: settingsTextWrapWidth(PANEL_W) },
      })
      .setOrigin(0.5, 0)
      .setScrollFactor(0);

    this.leaveText = this.scene.add
      .text(width / 2, panelTop + PANEL_H - 72, '', {
        fontFamily: FONT,
        fontSize: `${ROW_FONT}px`,
        color: '#888899',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });

    this.leaveText.on('pointerover', () => {
      if (this.state !== 'menu') return;
      this.pauseFocus = 'leave';
      this.refreshRows();
    });
    this.leaveText.on('pointerdown', () => {
      if (this.state !== 'menu') return;
      this.pauseFocus = 'leave';
      this.activateLeave();
    });

    this.hintText = this.scene.add
      .text(width / 2, panelTop + PANEL_H - 26, '', {
        fontFamily: FONT,
        fontSize: `${HINT_FONT}px`,
        color: '#666677',
        align: 'center',
        wordWrap: { width: settingsTextWrapWidth(PANEL_W) },
      })
      .setOrigin(0.5)
      .setScrollFactor(0);
    this.layoutFooterTexts(panelTop);

    this.container.add([
      dim,
      panel,
      this.titleText,
      this.resumeText,
      this.tabBar,
      this.detailText,
      this.leaveText,
      this.hintText,
    ]);
    this.tabTexts.forEach((tabText) => this.container!.add(tabText));

    this.quickSetupHost = this.scene.add
      .container(width / 2, 0)
      .setVisible(false)
      .setScrollFactor(0);
    this.layoutQuickSetupHost();
    this.container.add(this.quickSetupHost);

    this.beatSyncFlow?.destroy();
    this.beatSyncFlow = new SettingsBeatSyncFlow(this.scene, this.quickSetupHost, this.settings, {
      onLayoutEnter: () => this.enterQuickSetupLayout(),
      onLayoutExit: () => this.exitQuickSetupLayout(),
      onHint: (text) => this.hintText?.setText(text),
      onDetail: (text) => this.detailText?.setText(text),
      onRefresh: () => this.refreshRows(),
      onDelayApplied: () => {
        this.settings = loadSettings();
        this.applyLiveSettings?.('delay', this.settings);
        this.refreshRows();
      },
      onBeatSyncActiveChange: (active) => this.onBeatSyncActiveChange?.(active),
    });

    const metrics = getSettingsRowLayoutMetrics(width / 2, PANEL_W);

    const startY = panelTop + LAYOUT.rows;
    for (let index = 0; index < MAX_TAB_ROWS; index++) {
      const slot = createSettingsRowSlot(
        this.scene,
        startY + index * ROW_GAP,
        metrics,
        ROW_FONT,
      );
      const rowIndex = index;

      const canInteract = () =>
        this.state === 'menu' &&
        !this.keyBindCapture.isListening() &&
        !this.isBeatSyncInputActive();

      const selectRow = () => {
        if (!canInteract()) return;
        const rows = this.getCurrentRows();
        if (!rows[rowIndex]) return;
        if (this.selectedIndex !== rowIndex || this.pauseFocus !== 'row') {
          this.selectRowByPointer(rowIndex);
        } else {
          this.selectionFromPointer = true;
        }
      };

      slot.line.on('pointerover', selectRow);
      slot.line.on('pointerdown', () => {
        if (!canInteract()) return;
        const rows = this.getCurrentRows();
        const row = rows[rowIndex];
        if (!row) return;
        this.pauseFocus = 'row';
        this.selectionFromPointer = true;
        this.selectedIndex = rowIndex;
        if (isBindingRow(row.id)) {
          this.startBindingRow(row.id);
          return;
        }
        this.refreshRows();
      });

      slot.bindBg.on('pointerover', () => {
        if (!canInteract()) return;
        const rows = this.getCurrentRows();
        if (!rows[rowIndex]) return;
        this.bindHoverRowIndex = rowIndex;
        this.selectRowByPointer(rowIndex);
      });
      slot.bindBg.on('pointerout', () => {
        if (this.volumeDragRowIndex === rowIndex) return;
        if (this.bindHoverRowIndex === rowIndex) {
          this.bindHoverRowIndex = -1;
          this.refreshRows();
        }
      });
      slot.bindBg.on('pointerdown', () => {
        if (!canInteract()) return;
        const rows = this.getCurrentRows();
        const row = rows[rowIndex];
        if (!row || !isValuePillInteractive(row)) return;
        this.pauseFocus = 'row';
        this.selectionFromPointer = true;
        this.selectedIndex = rowIndex;
        if (isBindingRow(row.id)) {
          this.startBindingRow(row.id);
          return;
        }
        this.refreshRows();
        this.activateRowAction();
      });
      slot.bindValue.on('pointerdown', () => {
        if (!canInteract()) return;
        const rows = this.getCurrentRows();
        const row = rows[rowIndex];
        if (!row || !isValuePillInteractive(row)) return;
        this.pauseFocus = 'row';
        this.selectionFromPointer = true;
        this.selectedIndex = rowIndex;
        if (isBindingRow(row.id)) {
          this.startBindingRow(row.id);
          return;
        }
        this.refreshRows();
        this.activateRowAction();
      });

      attachVolumeSliderInput(
        slot,
        (pointer) => this.beginVolumeDrag(rowIndex, pointer),
        canInteract,
      );

      slot.sliderHit?.on('pointerover', () => {
        if (!canInteract()) return;
        this.hoverRowByPointer(rowIndex);
      });
      slot.sliderHit?.on('pointerout', (pointer: Phaser.Input.Pointer) => {
        this.unhoverRowByPointer(rowIndex, pointer, slot);
      });

      const selectValueHover = () => {
        if (!canInteract()) return;
        const rows = this.getCurrentRows();
        if (!rows[rowIndex]) return;
        this.bindHoverRowIndex = rowIndex;
        this.selectRowByPointer(rowIndex);
      };
      slot.bindValue.on('pointerover', selectValueHover);
      slot.bindValue.on('pointerout', () => {
        if (this.volumeDragRowIndex === rowIndex) return;
        if (this.bindHoverRowIndex === rowIndex) {
          this.bindHoverRowIndex = -1;
          this.refreshRows();
        }
      });

      this.rowSlots.push(slot);
      this.container!.add([
        slot.line,
        slot.bindBg,
        slot.bindValue,
        slot.sliderTrack!,
        slot.sliderFill!,
        slot.sliderThumb!,
        slot.sliderHit!,
      ]);
    }

    this.scrollBar = createSettingsScrollBar(this.scene);
    this.scrollBar.hit.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.state !== 'menu' || this.quickSetupLayout) return;
      this.beginScrollDrag(pointer);
    });
    this.container!.add([
      this.scrollBar.track,
      this.scrollBar.fill,
      this.scrollBar.thumb,
      this.scrollBar.hit,
    ]);
    this.bringPauseHeaderToFront();
  }

  private getCurrentRows() {
    return getPauseSettingsTabRows(this.selectedTab);
  }

  private activateRowAction(): void {
    if (this.selectedIndex < 0) return;
    const row = this.getCurrentRows()[this.selectedIndex];
    if (!row) return;
    if (isBindingRow(row.id)) {
      this.startBindingRow(row.id);
    } else if (row.id === 'potato_preset') {
      this.applyPotatoPreset();
    } else if (row.id === 'quicksetup' && !this.beatSyncFlow?.isRunning()) {
      this.ignoreBeatSyncPointerUntil = this.scene.time.now + 120;
      this.beatSyncFlow?.openReadyGate();
    } else if (isAdjustableRow(row.id)) {
      this.adjustSelected(1);
    }
  }

  private applyPotatoPreset(): void {
    this.settings = applyPotatoPreset(this.settings);
    saveSettings(this.settings);
    this.applyDefaultLiveSettings(this.settings, 'potato_preset');
    this.refreshRows();
  }

  private startBindingRow(rowId: SettingRowId): void {
    if (this.keyBindCapture.isListening()) return;
    this.keyBindCapture.start(
      rowId,
      this.settings,
      (next) => {
        this.settings = next;
      },
      (prompt) => {
        if (prompt) {
          this.detailText?.setVisible(true);
          this.detailText?.setText(prompt);
        } else {
          this.refreshRows();
        }
      },
    );
  }

  private teardownPauseMenu(): void {
    this.beatSyncFlow?.destroy();
    this.beatSyncFlow = undefined;
    this.quickSetupLayout = false;
    this.keyBindCapture.stop();
    this.stopVolumeDrag(false);
    if (this.scrollDragging) this.onScrollPointerUp();
    this.scene.input?.off('wheel', this.onListWheel);
    this.restoreGameplayHud();
    this.unbindMenuKeys();
    this.container?.destroy(true);
    this.container = undefined;
    this.rowSlots = [];
    this.scrollBar = undefined;
    this.bindHoverRowIndex = -1;
    this.volumeDragRowIndex = -1;
    this.tabTexts = [];
    this.resumeText = undefined;
    this.leaveText = undefined;
    this.state = 'playing';
  }

  private cycleTab(delta: number): void {
    const tabIndex = PAUSE_SETTINGS_TABS.findIndex((tab) => tab.id === this.selectedTab);
    const next = (tabIndex + delta + PAUSE_SETTINGS_TABS.length) % PAUSE_SETTINGS_TABS.length;
    this.selectedTab = PAUSE_SETTINGS_TABS[next].id;
    this.listScrollPx = 0;
    if (this.pauseFocus === 'row') {
      this.selectedIndex = -1;
      this.selectionFromPointer = false;
    }
    this.refreshRows();
  }

  private selectRowByPointer(rowIndex: number): void {
    const rows = this.getCurrentRows();
    if (!rows[rowIndex]) return;
    this.pauseFocus = 'row';
    this.selectionFromPointer = true;
    this.selectedIndex = rowIndex;
    this.refreshRows();
  }

  private hoverRowByPointer(rowIndex: number): void {
    const rows = this.getCurrentRows();
    if (!rows[rowIndex]) return;
    if (this.bindHoverRowIndex === rowIndex && this.selectedIndex === rowIndex) return;
    this.bindHoverRowIndex = rowIndex;
    this.pauseFocus = 'row';
    this.selectionFromPointer = true;
    this.selectedIndex = rowIndex;
    this.refreshRows();
  }

  private unhoverRowByPointer(
    rowIndex: number,
    pointer: Phaser.Input.Pointer,
    slot: SettingsRowSlot,
  ): void {
    if (this.volumeDragRowIndex === rowIndex) return;
    const hits = this.scene.input.hitTestPointer(pointer);
    if (slot.sliderHit && hits.includes(slot.sliderHit)) return;
    if (this.bindHoverRowIndex !== rowIndex) return;
    this.bindHoverRowIndex = -1;
    this.refreshRows();
  }

  private clearPointerRowSelection(): void {
    if (!this.selectionFromPointer || this.volumeDragRowIndex >= 0) return;
    if (this.keyBindCapture.isListening()) return;
    if (this.pauseFocus !== 'row') return;
    this.selectionFromPointer = false;
    this.selectedIndex = -1;
    this.bindHoverRowIndex = -1;
    this.refreshRows();
  }

  private isPointerOverAnyRow(pointer: Phaser.Input.Pointer): boolean {
    const hits = this.scene.input.hitTestPointer(pointer);
    for (const slot of this.rowSlots) {
      if (!slot.line.visible) continue;
      const parts = [
        slot.line,
        slot.bindBg,
        slot.bindValue,
        slot.sliderHit,
        slot.sliderTrack,
        slot.sliderFill,
        slot.sliderThumb,
      ];
      if (parts.some((part) => part && hits.includes(part))) {
        return true;
      }
    }
    return false;
  }

  private readonly onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    if (
      this.state !== 'menu' ||
      !this.selectionFromPointer ||
      this.pauseFocus !== 'row' ||
      this.keyBindCapture.isListening() ||
      this.volumeDragRowIndex >= 0
    ) {
      return;
    }
    if (this.isPointerOverAnyRow(pointer)) return;
    this.clearPointerRowSelection();
  };

  private movePauseFocus(delta: number): void {
    const rows = this.getCurrentRows();
    if (this.pauseFocus === 'resume') {
      this.pauseFocus = delta > 0 ? 'row' : 'leave';
      if (this.pauseFocus === 'row') {
        this.selectedIndex = -1;
      }
    } else if (this.pauseFocus === 'leave') {
      this.pauseFocus = delta > 0 ? 'resume' : 'row';
      if (this.pauseFocus === 'row') {
        this.selectedIndex = -1;
      }
    } else {
      this.selectionFromPointer = false;
      if (this.selectedIndex < 0) {
        if (delta > 0) {
          this.selectedIndex = 0;
        } else {
          this.pauseFocus = 'resume';
        }
      } else {
        const next = this.selectedIndex + delta;
        if (next < 0) {
          this.pauseFocus = 'resume';
          this.selectedIndex = -1;
        } else if (next >= rows.length) {
          this.pauseFocus = 'leave';
        } else {
          this.selectedIndex = next;
        }
      }
    }
    this.ensureSelectionVisible();
    this.refreshRows();
  }

  private adjustSelected(delta: number): void {
    if (this.pauseFocus !== 'row' || this.selectedIndex < 0) return;
    const row = this.getCurrentRows()[this.selectedIndex];
    if (!row || !isAdjustableRow(row.id)) return;

    this.settings = applySettingAdjustment(this.settings, row.id, delta, this.scene);

    saveSettings(this.settings);
    this.applyLiveSettings?.(row.id, this.settings);
    if (!this.applyLiveSettings) {
      this.applyDefaultLiveSettings(this.settings, row.id);
    }
    this.refreshRows();
  }

  private applyDefaultLiveSettings(settings: GameSettings, rowId?: SettingRowId): void {
    this.audioManager.refreshVolume(settings);
    applyPerformanceLiveSettings(this.scene, settings, rowId);
  }

  private enterQuickSetupLayout(): void {
    if (this.quickSetupLayout) return;
    this.quickSetupLayout = true;
    this.keyBindCapture.stop();
    this.stopVolumeDrag(false);
    this.rowSlots.forEach((slot) => setSettingsRowSlotVisible(slot, false));
    if (this.scrollBar) setSettingsScrollBarVisible(this.scrollBar, false);
    this.layoutQuickSetupHost();
    this.quickSetupHost?.setVisible(true);
    if (this.container && this.quickSetupHost) {
      this.container.bringToTop(this.quickSetupHost);
    }
  }

  private exitQuickSetupLayout(): void {
    if (!this.quickSetupLayout) return;
    this.quickSetupLayout = false;
    this.rowSlots.forEach((slot) => setSettingsRowSlotVisible(slot, true));
    this.quickSetupHost?.setVisible(false);
    this.refreshRows();
  }

  private refreshRows(): void {
    if (this.quickSetupLayout) return;

    const rows = this.getCurrentRows();
    const { panelTop } = this.getPanelLayout();
    this.layoutFooterTexts(panelTop);
    const footer = getSettingsFooterLayout(panelTop, PANEL_H, 'pause');
    const startY = panelTop + LAYOUT.rows;
    const scroll = computeSettingsListScroll(
      rows.length,
      startY,
      footer.rowsAreaEnd,
      ROW_GAP,
      this.listScrollPx,
    );
    this.listScrollPx = scroll.offsetPx;

    this.resumeText?.setText(
      `${this.pauseFocus === 'resume' ? '▸ ' : '  '}RESUME`,
    );
    this.resumeText?.setColor(this.pauseFocus === 'resume' ? '#00f5d4' : '#888899');

    this.leaveText?.setText(
      `${this.pauseFocus === 'leave' ? '▸ ' : '  '}LEAVE TO MENU`,
    );
    this.leaveText?.setColor(this.pauseFocus === 'leave' ? '#00f5d4' : '#888899');

    this.tabTexts.forEach((tabText, index) => {
      const tab = PAUSE_SETTINGS_TABS[index];
      const active = tab.id === this.selectedTab;
      tabText.setColor(active ? '#00f5d4' : '#666677');
      tabText.setText(active ? `[ ${tab.label} ]` : tab.label);
      tabText.setFontSize(active ? '11px' : '10px');
    });

    const metrics = getSettingsRowLayoutMetrics(this.getPanelLayout().width / 2, PANEL_W);

    this.rowSlots.forEach((slot, index) => {
      const row = rows[index];
      if (!row) {
        setSettingsRowSlotVisible(slot, false);
        return;
      }
      const y = settingsRowY(startY, index, ROW_GAP, this.listScrollPx);
      const inView = isSettingsRowInViewport(y, startY, footer.rowsAreaEnd, ROW_GAP);
      if (!inView) {
        setSettingsRowSlotVisible(slot, false);
        return;
      }
      slot.line.setVisible(true);
      const selected =
        this.pauseFocus === 'row' && this.selectedIndex >= 0 && index === this.selectedIndex;
      const value = getSettingRowValue(row.id, this.settings, {
        calibratorRunning: this.beatSyncFlow?.isRunning(),
      });
      applySettingsRowSlot(slot, {
        tabId: this.selectedTab,
        row,
        value,
        selected,
        selectedMarker: '▸',
        metrics,
        y,
        fontSize: ROW_FONT,
        volumeLevel: isVolumeSliderRow(row.id)
          ? getVolumeSliderLevel(row.id, this.settings)
          : undefined,
        listening: this.keyBindCapture.isListening() && selected && isBindingRow(row.id),
        bindHovered: this.bindHoverRowIndex === index,
        volumeDragging: this.volumeDragRowIndex === index,
      });
    });

    if (this.scrollBar) {
      if (scroll.needsScroll) {
        setSettingsScrollBarVisible(this.scrollBar, true);
        const barLayout = getSettingsScrollBarLayout(
          this.getPanelLayout().width / 2,
          PANEL_W,
          startY,
          footer.rowsAreaEnd,
        );
        paintSettingsScrollBar(
          this.scrollBar,
          barLayout,
          this.listScrollPx,
          scroll.maxOffsetPx,
          scroll.viewportHeight,
          scroll.contentHeight,
          { active: this.scrollDragging, dragging: this.scrollDragging },
        );
        this.container?.bringToTop(this.scrollBar.track);
        this.container?.bringToTop(this.scrollBar.fill);
        this.container?.bringToTop(this.scrollBar.thumb);
        this.container?.bringToTop(this.scrollBar.hit);
      } else {
        setSettingsScrollBarVisible(this.scrollBar, false);
      }
    }

    if (this.keyBindCapture.isListening()) {
      return;
    }
    if (this.isBeatSyncInputActive()) {
      return;
    }

    if (this.pauseFocus === 'resume') {
      this.detailText?.setText('Continue after a 3-beat countdown.');
      this.hintText?.setText('ENTER — RESUME   ↓ SELECT   ESC — RESUME');
      return;
    }
    if (this.pauseFocus === 'leave') {
      this.detailText?.setText('Quit to the main menu. Progress in this run is lost.');
      this.hintText?.setText('ENTER — LEAVE   ↑ SELECT   ESC — RESUME');
      return;
    }

    const row = this.selectedIndex >= 0 ? rows[this.selectedIndex] : undefined;
    if (!row) {
      this.detailText?.setText('Hover or press ↑↓ to choose a setting.');
      this.hintText?.setText('↑↓ / HOVER — SELECT   Q / E — TABS   ESC — RESUME');
      this.bringPauseHeaderToFront();
      return;
    }
    this.detailText?.setText(
      getSettingRowDetailText(row.id, this.settings, {
        calibratorStatus: this.beatSyncFlow?.getStatus(),
        calibratorRunning: this.beatSyncFlow?.isRunning(),
      }),
    );
    this.hintText?.setText(getSettingRowHintText(row, 'pause'));
    this.bringPauseHeaderToFront();
  }

  private activateLeave(): void {
    saveSettings(this.settings);
    this.teardownPauseMenu();
    this.onLeave();
  }

  private requestResume(): void {
    if (this.state !== 'menu') return;
    if (this.isBeatSyncInputActive()) return;

    saveSettings(this.settings);
    this.keyBindCapture.stop();
    this.stopVolumeDrag(false);
    this.beatSyncFlow?.destroy();
    this.beatSyncFlow = undefined;
    this.quickSetupLayout = false;
    this.restoreGameplayHud();
    this.unbindMenuKeys();
    this.container?.destroy(true);
    this.container = undefined;
    this.rowSlots = [];
    this.bindHoverRowIndex = -1;
    this.volumeDragRowIndex = -1;
    this.tabTexts = [];

    const now = this.scene.time.now;
    this.beatSystem.resume(now);
    this.audioManager.resume();
    this.runCountdown(true);
  }

  private runCountdown(fromPauseMenu: boolean): void {
    this.state = 'countdown';
    this.countdownFromPauseMenu = fromPauseMenu;
    const beatCount = fromPauseMenu ? RESUME_COUNTDOWN_BEATS : INITIAL_COUNTDOWN_BEATS;

    const { width, height } = this.scene.scale;
    this.countdownText = this.scene.add
      .text(width / 2, height / 2, String(beatCount), {
        fontFamily: FONT,
        fontSize: '72px',
        color: '#00f5d4',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(601);

    if (!fromPauseMenu) {
      this.countdownText.setAlpha(0).setScale(1.12);
      this.scene.tweens.add({
        targets: this.countdownText,
        alpha: 1,
        scale: 1,
        duration: 220,
        ease: 'Sine.easeOut',
      });
    }

    this.countdownBeatsRemaining = beatCount;
    this.countdownBeatHandler = (event: BeatEvent) => {
      if (this.state !== 'countdown' || !event.isDownbeat) return;
      this.countdownBeatsRemaining -= 1;
      if (this.countdownBeatsRemaining <= 0) {
        this.finishCountdown();
        return;
      }
      this.countdownText?.setText(String(this.countdownBeatsRemaining));
      this.scene.tweens.add({
        targets: this.countdownText,
        scale: { from: 1.25, to: 1 },
        duration: 120,
        ease: 'Back.easeOut',
      });
    };
    this.beatSystem.onBeat(this.countdownBeatHandler);
  }

  private finishCountdown(): void {
    this.clearCountdown();
    this.state = 'playing';
    if (!this.countdownFromPauseMenu) {
      this.onInitialRhythmSync?.();
    }
    this.countdownFromPauseMenu = false;
    this.scene.physics.resume();
    this.getPlayer?.()?.refreshKeyBindings();
    this.getPlayer?.()?.setCombatInputEnabled(true);
    this.onGameplayResume?.();
    try {
      this.scene.input.setDefaultCursor('none');
    } catch {
      // scene may be shutting down
    }
  }

  private clearCountdown(): void {
    if (this.countdownBeatHandler) {
      this.beatSystem.offBeat(this.countdownBeatHandler);
      this.countdownBeatHandler = undefined;
    }
    this.countdownText?.destroy();
    this.countdownText = undefined;
    this.countdownBeatsRemaining = 0;
  }

  private bindMenuKeys(): void {
    const kb = this.scene.input.keyboard!;
    kb.on('keydown-UP', this.onUp);
    kb.on('keydown-DOWN', this.onDown);
    kb.on('keydown-LEFT', this.onLeft);
    kb.on('keydown-RIGHT', this.onRight);
    kb.on('keydown-Q', this.onTabPrev);
    kb.on('keydown-E', this.onTabNext);
    kb.on('keydown-ENTER', this.onConfirm);
    kb.on('keydown-SPACE', this.onConfirm);
    this.scene.input.on('pointermove', this.onPointerMove);
    this.scene.input.on('pointerdown', this.onPausePointerDown);
  }

  private unbindMenuKeys(): void {
    const input = this.scene.input;
    if (!input) return;
    const kb = input.keyboard;
    if (kb) {
      kb.off('keydown-UP', this.onUp);
      kb.off('keydown-DOWN', this.onDown);
      kb.off('keydown-LEFT', this.onLeft);
      kb.off('keydown-RIGHT', this.onRight);
      kb.off('keydown-Q', this.onTabPrev);
      kb.off('keydown-E', this.onTabNext);
      kb.off('keydown-ENTER', this.onConfirm);
      kb.off('keydown-SPACE', this.onConfirm);
    }
    input.off('pointermove', this.onPointerMove);
    input.off('pointerdown', this.onPausePointerDown);
  }
}
