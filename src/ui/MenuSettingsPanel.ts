import { isEqBandRow } from '../core/AudioProcessingConfig';
import { COLORS } from '../config/GameConfig';
import {
  effectiveVolume,
  loadSettings,
  markBeatSyncComplete,
  saveSettings,
  type GameSettings,
} from '../core/GameSettings';
import { SettingsCalibrator } from '../core/SettingsCalibrator';
import { unlockAudioGesture, unlockAudioNow } from '../core/AudioUnlock';
import { QuickSetupOverlay } from './QuickSetupOverlay';
import {
  computeTapFeedback,
  scheduleCalibrationBeats,
  scheduleCountInBeats,
  setQuickSetupHeavyAudioBlocked,
  snapToBeatGrid,
  startPreviewMetronomeLoop,
} from './QuickSetupSession';
import { SettingsPreviewAudio } from '../core/SettingsPreviewAudio';
import {
  applyPerformanceLiveSettings,
  applyPotatoPreset,
} from '../core/PerformanceConfig';
import {
  getMenuSettingsTabRows,
  isAdjustableRow,
  isBindingRow,
  isVolumeSliderRow,
  SETTINGS_TABS,
  type SettingRowId,
  type SettingsTabId,
} from './SettingsTabConfig';
import {
  applySettingAdjustment,
  getSettingRowDetailText,
  getSettingRowHintText,
  getSettingRowValue,
  getSettingsFooterLayout,
  getVolumeSliderLevel,
  setVolumeSliderLevel,
  settingsTextWrapWidth,
} from './SettingsPanelShared';
import { SettingsKeyBindCapture } from './SettingsKeyBindCapture';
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
} from './SettingsRowDisplay';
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
} from './SettingsListScroll';

const ROW_GAP = 28;
const MAX_TAB_ROWS = 20;
const VOLUME_PREVIEW_COOLDOWN_MS = 340;
const VOLUME_PREVIEW_MIN_DELTA = 0.05;
const PANEL_W = 520;
const PANEL_H = 448;
const TAB_SPACING = 108;
const MENU_SETTINGS_DEPTH = 1200;

/** Vertical layout inside the settings panel (offsets from panel top edge). */
const LAYOUT = {
  title: 28,
  tabs: 56,
  tabBar: 70,
  rows: 94,
} as const;

export interface MenuSettingsPanelCallbacks {
  onBack: () => void;
  onImport?: () => void;
  /** Mute menu music while beat sync is active so only the calibration metronome is heard. */
  onBeatSyncActiveChange?: (active: boolean) => void;
}

export class MenuSettingsPanel {
  private scene: Phaser.Scene;
  private callbacks: MenuSettingsPanelCallbacks;
  private settings: GameSettings;
  private selectedTab: SettingsTabId = 'audio';
  private selectedIndex = -1;
  private container!: Phaser.GameObjects.Container;
  private panelRect?: Phaser.GameObjects.Rectangle;
  private tabTexts: Phaser.GameObjects.Text[] = [];
  private tabBar?: Phaser.GameObjects.Rectangle;
  private titleText?: Phaser.GameObjects.Text;
  private rowSlots: SettingsRowSlot[] = [];
  private listScrollPx = 0;
  private scrollBar?: SettingsScrollBarParts;
  private scrollDragging = false;
  private bindHoverRowIndex = -1;
  private volumeDragRowIndex = -1;
  private lastVolumePreviewMs = 0;
  private lastVolumePreviewLevel = -1;
  private selectionFromPointer = false;
  private detailText!: Phaser.GameObjects.Text;
  private hintText!: Phaser.GameObjects.Text;
  private quickSetupHost!: Phaser.GameObjects.Container;
  private calibrator = new SettingsCalibrator();
  private calibratorStatus = '';
  private calibTimers: Phaser.Time.TimerEvent[] = [];
  private quickSetupVisual?: QuickSetupOverlay;
  private calibratorStartMs = 0;
  private metronomeStartMs = 0;
  private previewMetronomeTimer?: Phaser.Time.TimerEvent;
  private active = false;
  private quickSetupLayout = false;
  private awaitingQuickSetupDismiss = false;
  private awaitingReadyToStart = false;
  private countingIn = false;
  private firstLaunchMode = false;
  private quickSetupLastSucceeded = false;
  private lastSyncPointerMs = 0;
  private ignoreBeatSyncPointerUntil = 0;
  private onFirstLaunchComplete?: () => void;
  private previewAudio?: SettingsPreviewAudio;
  private lastSelectedIndex = -1;
  private keyBindCapture: SettingsKeyBindCapture;

  private readonly onTabPrev = () => {
    if (!this.active || this.calibrator.isRunning() || this.keyBindCapture.isListening()) return;
    if (this.isBeatSyncInputActive()) return;
    this.cycleTab(-1);
  };

  private readonly onTabNext = () => {
    if (!this.active || this.calibrator.isRunning() || this.keyBindCapture.isListening()) return;
    if (this.isBeatSyncInputActive()) return;
    this.cycleTab(1);
  };

  private readonly onUp = () => {
    if (!this.active || this.calibrator.isRunning() || this.isBeatSyncInputActive() || this.keyBindCapture.isListening()) return;
    this.moveSelection(-1);
  };

  private readonly onDown = () => {
    if (!this.active || this.calibrator.isRunning() || this.isBeatSyncInputActive() || this.keyBindCapture.isListening()) return;
    this.moveSelection(1);
  };

  private readonly onLeft = () => {
    if (!this.active || this.keyBindCapture.isListening() || this.selectedIndex < 0) return;
    const row = this.getCurrentRows()[this.selectedIndex];
    if (row && isBindingRow(row.id)) {
      this.startBindingRow(row.id);
      return;
    }
    this.adjustSelected(-1);
  };
  private readonly onRight = () => {
    if (!this.active || this.keyBindCapture.isListening() || this.selectedIndex < 0) return;
    const row = this.getCurrentRows()[this.selectedIndex];
    if (row && isBindingRow(row.id)) {
      this.startBindingRow(row.id);
      return;
    }
    this.adjustSelected(1);
  };

  private readonly onEscape = () => {
    if (!this.active) return;
    if (this.keyBindCapture.isListening()) {
      this.keyBindCapture.stop();
      this.refreshRows();
      return;
    }
    if (this.awaitingReadyToStart) {
      if (this.firstLaunchMode) return;
      this.awaitingReadyToStart = false;
      this.notifyBeatSyncActive(false);
      setQuickSetupHeavyAudioBlocked(false);
      void unlockAudioNow(this.scene);
      this.stopPreviewMetronome();
      this.quickSetupVisual?.hide();
      this.quickSetupVisual = undefined;
      this.quickSetupHost.setVisible(false);
      this.exitQuickSetupLayout();
      this.refreshRows();
      return;
    }
    if (this.awaitingQuickSetupDismiss) {
      this.dismissQuickSetupResult();
      return;
    }
    if (this.countingIn || this.calibrator.isRunning()) {
      this.countingIn = false;
      this.calibrator.cancel();
      this.clearCalibTimers();
      this.stopPreviewMetronome();
      if (this.firstLaunchMode) {
        this.showAwaitingReadyGate();
        return;
      }
      this.notifyBeatSyncActive(false);
      setQuickSetupHeavyAudioBlocked(false);
      void unlockAudioNow(this.scene);
      this.quickSetupVisual?.hide();
      this.quickSetupVisual = undefined;
      this.quickSetupHost.setVisible(false);
      this.exitQuickSetupLayout();
      this.calibratorStatus = 'Quick setup cancelled';
      this.hintText.setText('CLICK / LMB / ENTER / SPACE — Quick setup   ESC — Back');
      this.refreshRows();
      return;
    }
    if (this.firstLaunchMode) return;
    saveSettings(this.settings);
    this.callbacks.onBack();
  };

  private readonly onConfirm = () => {
    if (!this.active) return;
    if (this.awaitingReadyToStart) {
      this.beginQuickSetupFromReadyGate();
      return;
    }
    if (this.awaitingQuickSetupDismiss) {
      this.dismissQuickSetupResult();
      return;
    }
    if (this.selectedIndex < 0) return;
    const row = this.getCurrentRows()[this.selectedIndex];
    if (!row) return;
    if (row.id === 'import') {
      this.callbacks.onImport?.();
    } else if (isBindingRow(row.id)) {
      this.startBindingRow(row.id);
    } else if (isAdjustableRow(row.id)) {
      this.adjustSelected(1);
    } else if (row.id === 'potato_preset') {
      this.applyPotatoPreset();
    } else if (row.id === 'quicksetup' && !this.calibrator.isRunning()) {
      this.showAwaitingReadyGate();
    } else if (this.calibrator.isRunning()) {
      this.registerCalibrationTap();
    }
  };

  private readonly onSpace = () => {
    if (!this.active) return;
    if (this.awaitingReadyToStart) {
      this.beginQuickSetupFromReadyGate();
      return;
    }
    if (this.awaitingQuickSetupDismiss) {
      this.dismissQuickSetupResult();
      return;
    }
    if (this.calibrator.isRunning()) {
      this.registerCalibrationTap();
    }
  };

  private registerCalibrationTap(): void {
    const now = this.scene.time.now;
    this.calibrator.registerTap(now);
    const { beatIndex, deltaMs, onBeat } = computeTapFeedback(now, this.calibratorStartMs);
    this.quickSetupVisual?.showTapFeedback(beatIndex, deltaMs);
    this.calibratorStatus = `Tap ${this.calibrator.getTapCount()} recorded — ${onBeat ? 'on beat!' : deltaMs > 0 ? 'late' : 'early'}`;
  }

  constructor(scene: Phaser.Scene, callbacks: MenuSettingsPanelCallbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
    this.settings = loadSettings();
    this.keyBindCapture = new SettingsKeyBindCapture(scene);
  }

  getSettings(): GameSettings {
    return { ...this.settings };
  }

  refreshDisplay(): void {
    if (!this.active) return;
    this.refreshRows();
  }

  show(): void {
    this.active = true;
    this.settings = loadSettings();
    this.selectedTab = 'audio';
    this.selectedIndex = -1;
    this.listScrollPx = 0;
    this.selectionFromPointer = false;
    this.lastSelectedIndex = -1;
    this.awaitingReadyToStart = false;
    this.countingIn = false;
    this.calibrator.cancel();
    this.calibratorStatus = '';
    this.container?.destroy(true);
    this.rowSlots = [];
    this.bindHoverRowIndex = -1;
    this.listScrollPx = 0;
    this.scrollBar = undefined;
    this.scrollDragging = false;
    this.tabTexts = [];
    this.tabBar = undefined;
    this.titleText = undefined;
    this.previewAudio?.destroy();
    this.previewAudio = new SettingsPreviewAudio(this.scene);
    this.buildUi();
    this.bindKeys();
    this.scene.input.on('wheel', this.onListWheel);
    if (!this.firstLaunchMode) {
      this.refreshRows();
    }
  }

  /** First boot — open beat sync and wait for the player to opt in before starting. */
  showFirstLaunchBeatSync(onComplete: () => void): void {
    this.firstLaunchMode = true;
    this.quickSetupLastSucceeded = false;
    this.onFirstLaunchComplete = onComplete;
    this.show();
    this.selectedTab = 'audio';
    this.selectedIndex = getMenuSettingsTabRows('audio').findIndex((row) => row.id === 'quicksetup');
    this.showAwaitingReadyGate();
  }

  /** Stop metronome / quick setup timers and release keyboard — safe when leaving settings or starting a level */
  stopAll(): void {
    this.notifyBeatSyncActive(false);
    setQuickSetupHeavyAudioBlocked(false);
    this.awaitingReadyToStart = false;
    this.countingIn = false;
    this.firstLaunchMode = false;
    this.onFirstLaunchComplete = undefined;
    this.awaitingQuickSetupDismiss = false;
    this.previewAudio?.destroy();
    this.previewAudio = undefined;
    this.lastSelectedIndex = -1;
    this.calibrator.cancel();
    this.clearCalibTimers();
    this.stopPreviewMetronome();
    this.quickSetupVisual?.hide();
    this.quickSetupVisual = undefined;
    this.quickSetupHost?.setVisible(false);
    this.exitQuickSetupLayout();
    this.calibratorStatus = '';
    this.keyBindCapture.stop();
    this.stopVolumeDrag(false);
    if (this.scrollDragging) this.onScrollPointerUp();
    this.scene.input.off('wheel', this.onListWheel);
    this.unbindKeys();
    this.active = false;
  }

  hide(): void {
    this.stopVolumeDrag(false);
    if (this.scrollDragging) this.onScrollPointerUp();
    this.scene.input.off('wheel', this.onListWheel);
    this.stopAll();
    this.container?.destroy(true);
    this.rowSlots = [];
    this.scrollBar = undefined;
    this.bindHoverRowIndex = -1;
    this.volumeDragRowIndex = -1;
  }

  update(): void {
    // Beat sync progress is driven by QuickSetupOverlay timers — avoid per-frame settings rebuilds.
  }

  confirmSelection(): void {
    this.onConfirm();
  }

  isBeatSyncInputActive(): boolean {
    return (
      this.awaitingReadyToStart ||
      this.awaitingQuickSetupDismiss ||
      this.countingIn ||
      this.calibrator.isRunning()
    );
  }

  isKeyBindListening(): boolean {
    return this.keyBindCapture.isListening();
  }

  /** Mouse / touch confirm during beat sync (ready gate, taps, result dismiss). */
  handleSyncPointerInput(): void {
    if (!this.active || !this.isBeatSyncInputActive()) return;
    const now = this.scene.time.now;
    if (now < this.ignoreBeatSyncPointerUntil) return;
    if (now - this.lastSyncPointerMs < 80) return;
    this.lastSyncPointerMs = now;
    if (this.awaitingReadyToStart) {
      this.beginQuickSetupFromReadyGate();
    } else if (this.awaitingQuickSetupDismiss) {
      this.dismissQuickSetupResult();
    } else if (this.calibrator.isRunning()) {
      this.registerCalibrationTap();
    }
  }

  goBack(): void {
    this.onEscape();
  }

  isFirstLaunchFlow(): boolean {
    return this.firstLaunchMode;
  }

  updateWalkerSelection(_x: number, _y: number): void {
    // Row highlight follows explicit hover on a setting or keyboard navigation.
  }

  private getTabIdleDetailText(): string {
    const tab = SETTINGS_TABS.find((t) => t.id === this.selectedTab);
    if (!tab) return '';
    return `Hover or press ↑↓ to choose a ${tab.label.toLowerCase()} option.`;
  }

  private getCurrentRows() {
    return getMenuSettingsTabRows(this.selectedTab);
  }

  private moveSelection(delta: number): void {
    const rows = this.getCurrentRows();
    if (rows.length === 0) return;

    this.selectionFromPointer = false;

    if (this.selectedIndex < 0) {
      if (delta <= 0) return;
      this.selectedIndex = 0;
    } else {
      const next = this.selectedIndex + delta;
      if (next < 0) {
        this.selectedIndex = -1;
        this.bindHoverRowIndex = -1;
        this.refreshRows();
        return;
      }
      this.selectedIndex = Math.min(next, rows.length - 1);
    }

    this.ensureSelectionVisible();
    this.refreshRows();
    const row = rows[this.selectedIndex];
    if (row) {
      this.previewVolumeRow(row.id, 'focus');
    }
  }

  private cycleTab(delta: number): void {
    const tabIndex = SETTINGS_TABS.findIndex((tab) => tab.id === this.selectedTab);
    const next = (tabIndex + delta + SETTINGS_TABS.length) % SETTINGS_TABS.length;
    this.selectedTab = SETTINGS_TABS[next].id;
    this.selectedIndex = -1;
    this.listScrollPx = 0;
    this.selectionFromPointer = false;
    this.lastSelectedIndex = -1;
    if (this.quickSetupLayout && !this.calibrator.isRunning()) {
      this.exitQuickSetupLayout();
    }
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
          this.detailText.setVisible(true);
          this.detailText.setText(prompt);
        } else {
          this.refreshRows();
        }
      },
    );
  }

  private selectRowByPointer(rowIndex: number): void {
    const rows = this.getCurrentRows();
    if (!rows[rowIndex]) return;
    this.selectionFromPointer = true;
    this.selectedIndex = rowIndex;
    this.refreshRows();
  }

  private hoverRowByPointer(rowIndex: number): void {
    const rows = this.getCurrentRows();
    if (!rows[rowIndex]) return;
    if (this.bindHoverRowIndex === rowIndex && this.selectedIndex === rowIndex) return;
    this.bindHoverRowIndex = rowIndex;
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
      !this.active ||
      !this.selectionFromPointer ||
      this.calibrator.isRunning() ||
      this.isBeatSyncInputActive() ||
      this.keyBindCapture.isListening() ||
      this.volumeDragRowIndex >= 0
    ) {
      return;
    }
    if (this.isPointerOverAnyRow(pointer)) return;
    this.clearPointerRowSelection();
  };

  private bindKeys(): void {
    const kb = this.scene.input.keyboard!;
    kb.on('keydown-UP', this.onUp);
    kb.on('keydown-DOWN', this.onDown);
    kb.on('keydown-LEFT', this.onLeft);
    kb.on('keydown-RIGHT', this.onRight);
    kb.on('keydown-Q', this.onTabPrev);
    kb.on('keydown-E', this.onTabNext);
    kb.on('keydown-ESC', this.onEscape);
    kb.on('keydown-ENTER', this.onConfirm);
    kb.on('keydown-SPACE', this.onSpace);
    this.scene.input.on('pointermove', this.onPointerMove);
  }

  private unbindKeys(): void {
    const kb = this.scene.input.keyboard;
    if (!kb) return;
    kb.off('keydown-UP', this.onUp);
    kb.off('keydown-DOWN', this.onDown);
    kb.off('keydown-LEFT', this.onLeft);
    kb.off('keydown-RIGHT', this.onRight);
    kb.off('keydown-Q', this.onTabPrev);
    kb.off('keydown-E', this.onTabNext);
    kb.off('keydown-ESC', this.onEscape);
    kb.off('keydown-ENTER', this.onConfirm);
    kb.off('keydown-SPACE', this.onSpace);
    this.scene.input.off('pointermove', this.onPointerMove);
  }

  private adjustSelected(delta: number): void {
    if (this.calibrator.isRunning() || this.selectedIndex < 0) return;
    const row = this.getCurrentRows()[this.selectedIndex];
    if (!row || !isAdjustableRow(row.id)) return;

    this.settings = applySettingAdjustment(this.settings, row.id, delta, this.scene);
    saveSettings(this.settings);
    if (row.id === 'fps_cap' || row.id === 'crt' || row.id === 'spectrogram' || row.id === 'compression') {
      applyPerformanceLiveSettings(this.scene, this.settings, row.id);
    }
    this.refreshRows();
    if (isVolumeSliderRow(row.id)) {
      this.previewVolumeRowThrottled(row.id);
    } else {
      this.previewVolumeRow(row.id, 'adjust');
    }
  }

  private applyPotatoPreset(): void {
    this.settings = applyPotatoPreset(this.settings);
    saveSettings(this.settings);
    applyPerformanceLiveSettings(this.scene, this.settings, 'potato_preset');
    this.refreshRows();
    this.previewVolumeRow('gunsound', 'adjust');
  }

  private previewVolumeRow(rowId: SettingRowId, mode: 'focus' | 'adjust'): void {
    if (!this.previewAudio) return;
    const s = this.settings;
    if (rowId === 'master') {
      this.previewAudio.previewMaster(
        effectiveVolume(s.musicVolume, s),
        effectiveVolume(s.sfxVolume, s),
        effectiveVolume(s.metronomeVolume, s),
      );
    } else if (rowId === 'music') {
      this.previewAudio.previewMusic(effectiveVolume(s.musicVolume, s));
    } else if (rowId === 'sfx') {
      this.previewAudio.previewSfx(effectiveVolume(s.sfxVolume, s), s.gunSoundPack);
    } else if (rowId === 'gunsound') {
      this.previewAudio.previewGunSound(
        s.gunSoundPack,
        effectiveVolume(s.sfxVolume, s),
      );
    } else if (rowId === 'metronome') {
      this.previewAudio.previewMetronome(effectiveVolume(s.metronomeVolume, s), mode === 'adjust');
    } else if (rowId === 'compression' || isEqBandRow(rowId)) {
      this.previewAudio.previewMaster(
        effectiveVolume(s.musicVolume, s),
        effectiveVolume(s.sfxVolume, s),
        effectiveVolume(s.metronomeVolume, s),
      );
    }
  }

  private previewVolumeRowThrottled(rowId: SettingRowId, force = false): void {
    if (!isVolumeSliderRow(rowId)) return;
    const level = getVolumeSliderLevel(rowId, this.settings);
    const now = this.scene.time.now;
    if (!force) {
      if (now - this.lastVolumePreviewMs < VOLUME_PREVIEW_COOLDOWN_MS) return;
      if (
        this.lastVolumePreviewLevel >= 0 &&
        Math.abs(level - this.lastVolumePreviewLevel) < VOLUME_PREVIEW_MIN_DELTA
      ) {
        return;
      }
    }
    this.lastVolumePreviewMs = now;
    this.lastVolumePreviewLevel = level;
    this.previewVolumeRow(rowId, 'adjust');
  }

  private getVolumeDragLayout(rowIndex: number): ReturnType<typeof getVolumeSliderLayout> | null {
    const rows = this.getCurrentRows();
    if (!rows[rowIndex]) return null;
    const { panelTop } = this.getPanelLayout();
    const footer = getSettingsFooterLayout(panelTop, PANEL_H, 'menu');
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
    const rows = this.getCurrentRows();
    if (this.selectedIndex < 0) return;
    const { panelTop } = this.getPanelLayout();
    const footer = getSettingsFooterLayout(panelTop, PANEL_H, 'menu');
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
    const rows = this.getCurrentRows();
    const { panelTop } = this.getPanelLayout();
    const footer = getSettingsFooterLayout(panelTop, PANEL_H, 'menu');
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
    if (!this.active || this.quickSetupLayout) return;
    if (Math.abs(dy) < 0.1) return;
    this.applyListScrollDelta(dy > 0 ? ROW_GAP : -ROW_GAP);
  };

  private readonly onScrollPointerMove = (pointer: Phaser.Input.Pointer) => {
    if (!this.scrollDragging || !this.active) return;
    const rows = this.getCurrentRows();
    const { panelTop, width } = this.getPanelLayout();
    const footer = getSettingsFooterLayout(panelTop, PANEL_H, 'menu');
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
    this.scene.input.off('pointermove', this.onScrollPointerMove);
    this.scene.input.off('pointerup', this.onScrollPointerUp);
    this.refreshRows();
  };

  private beginScrollDrag(pointer: Phaser.Input.Pointer): void {
    this.scrollDragging = true;
    this.onScrollPointerMove(pointer);
    this.scene.input.on('pointermove', this.onScrollPointerMove);
    this.scene.input.on('pointerup', this.onScrollPointerUp);
  }

  private readonly onVolumePointerMove = (pointer: Phaser.Input.Pointer) => {
    if (this.volumeDragRowIndex < 0) return;
    const rows = this.getCurrentRows();
    const row = rows[this.volumeDragRowIndex];
    if (!row || !isVolumeSliderRow(row.id)) return;
    const layout = this.getVolumeDragLayout(this.volumeDragRowIndex);
    if (!layout) return;
    const track = this.rowSlots[this.volumeDragRowIndex]?.sliderHit;
    const level = volumeLevelFromLayout(pointer, layout, this.scene, track);
    this.settings = setVolumeSliderLevel(this.settings, row.id, level);
    this.selectedIndex = this.volumeDragRowIndex;
    this.refreshRows();
    this.previewVolumeRowThrottled(row.id);
  };

  private readonly onVolumePointerUp = () => {
    if (this.volumeDragRowIndex < 0) return;
    const rows = this.getCurrentRows();
    const row = rows[this.volumeDragRowIndex];
    saveSettings(this.settings);
    if (row && isVolumeSliderRow(row.id)) {
      this.previewVolumeRowThrottled(row.id, true);
    }
    this.stopVolumeDrag(false);
    this.refreshRows();
  };

  private stopVolumeDrag(save = true): void {
    if (this.volumeDragRowIndex < 0) return;
    if (save) {
      saveSettings(this.settings);
    }
    this.volumeDragRowIndex = -1;
    this.scene.input.off('pointermove', this.onVolumePointerMove);
    this.scene.input.off('pointerup', this.onVolumePointerUp);
  }

  private beginVolumeDrag(rowIndex: number, pointer: Phaser.Input.Pointer): void {
    const rows = this.getCurrentRows();
    const row = rows[rowIndex];
    if (!row || !isVolumeSliderRow(row.id)) return;
    this.lastVolumePreviewLevel = -1;
    this.volumeDragRowIndex = rowIndex;
    this.selectionFromPointer = true;
    this.selectedIndex = rowIndex;
    this.onVolumePointerMove(pointer);
    this.scene.input.on('pointermove', this.onVolumePointerMove);
    this.scene.input.on('pointerup', this.onVolumePointerUp);
  }

  private layoutFooterTexts(panelTop: number): void {
    const footer = getSettingsFooterLayout(panelTop, PANEL_H, 'menu');
    const wrap = settingsTextWrapWidth(PANEL_W);
    this.detailText.setY(footer.detailY);
    this.detailText.setWordWrapWidth(wrap);
    this.hintText.setY(footer.hintY);
    this.hintText.setWordWrapWidth(wrap);
  }

  private getPanelLayout() {
    const { width, height } = this.scene.scale;
    const panelY = height / 2;
    const panelTop = panelY - PANEL_H / 2;
    return { width, height, panelY, panelTop };
  }

  private bringSettingsHeaderToFront(): void {
    if (!this.container) return;

    if (this.quickSetupLayout && this.quickSetupHost?.visible) {
      if (this.firstLaunchMode) {
        this.container.bringToTop(this.quickSetupHost);
        return;
      }
      this.container.bringToTop(this.detailText);
      this.container.bringToTop(this.hintText);
      this.container.bringToTop(this.quickSetupHost);
      return;
    }

    for (const obj of [
      this.titleText,
      this.tabBar,
      ...this.tabTexts,
    ]) {
      if (obj) this.container.bringToTop(obj);
    }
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
    this.container.bringToTop(this.detailText);
    this.container.bringToTop(this.hintText);
  }

  private layoutQuickSetupHost(): void {
    if (this.firstLaunchMode) {
      const { width, height } = this.getPanelLayout();
      this.quickSetupHost.setPosition(width / 2, height / 2 - 8);
      return;
    }
    const { width, panelTop } = this.getPanelLayout();
    const footer = getSettingsFooterLayout(panelTop, PANEL_H, 'menu');
    const startY = panelTop + LAYOUT.rows;
    this.quickSetupHost.setPosition(width / 2, (startY + footer.rowsAreaEnd) / 2);
  }

  private setSettingsChromeVisible(visible: boolean): void {
    this.panelRect?.setVisible(visible);
    this.titleText?.setVisible(visible);
    this.tabBar?.setVisible(visible);
    this.tabTexts.forEach((tab) => tab.setVisible(visible));
    this.detailText?.setVisible(visible);
    this.hintText?.setVisible(visible);
  }

  private notifyBeatSyncActive(active: boolean): void {
    if (active) {
      this.previewAudio?.stopMusicPreview();
    }
    this.callbacks.onBeatSyncActiveChange?.(active);
  }

  private buildUi(): void {
    const { width, panelY, panelTop } = this.getPanelLayout();

    this.rowSlots = [];
    this.bindHoverRowIndex = -1;
    this.container = this.scene.add.container(0, 0).setDepth(MENU_SETTINGS_DEPTH).setScrollFactor(0);

    const panel = this.scene.add
      .rectangle(width / 2, panelY, PANEL_W, PANEL_H, 0x12121c, 0.98)
      .setStrokeStyle(2, COLORS.neonCyan, 0.55);
    this.panelRect = panel;

    this.titleText = this.scene.add
      .text(width / 2, panelTop + LAYOUT.title, 'SETTINGS', {
        fontFamily: 'Courier New',
        fontSize: '22px',
        color: '#ff006e',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    const tabY = panelTop + LAYOUT.tabs;
    this.tabBar = this.scene.add
      .rectangle(width / 2, panelTop + LAYOUT.tabBar, PANEL_W - 36, 2, 0x00f5d4, 0.35);

    this.detailText = this.scene.add
      .text(width / 2, panelTop + PANEL_H - 82, '', {
        fontFamily: 'Courier New',
        fontSize: '10px',
        color: '#888899',
        align: 'center',
        wordWrap: { width: settingsTextWrapWidth(PANEL_W) },
      })
      .setOrigin(0.5, 0);

    this.hintText = this.scene.add
      .text(width / 2, panelTop + PANEL_H - 26, 'Q / E — SWITCH TAB   ↑↓ — SELECT   ←→ — ADJUST', {
        fontFamily: 'Courier New',
        fontSize: '10px',
        color: '#666677',
        align: 'center',
        wordWrap: { width: settingsTextWrapWidth(PANEL_W) },
      })
      .setOrigin(0.5);
    this.layoutFooterTexts(panelTop);

    this.quickSetupHost = this.scene.add.container(width / 2, 0).setVisible(false);
    this.layoutQuickSetupHost();

    this.tabTexts = [];
    const tabStartX = width / 2 - ((SETTINGS_TABS.length - 1) * TAB_SPACING) / 2;
    SETTINGS_TABS.forEach((tab, index) => {
      const tabText = this.scene.add
        .text(tabStartX + index * TAB_SPACING, tabY, tab.label, {
          fontFamily: 'Courier New',
          fontSize: '11px',
          color: '#666677',
          fontStyle: 'bold',
        })
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true, padding: { x: 8, y: 6 } });
      tabText.on('pointerdown', () => {
        if (!this.active || this.calibrator.isRunning()) return;
        this.selectedTab = tab.id;
        this.selectedIndex = -1;
        this.listScrollPx = 0;
        this.selectionFromPointer = false;
        this.lastSelectedIndex = -1;
        this.refreshRows();
      });
      this.tabTexts.push(tabText);
    });

    this.container.add([
      panel,
      this.titleText,
      this.tabBar,
      this.detailText,
      this.hintText,
      this.quickSetupHost,
    ]);
    this.tabTexts.forEach((tabText) => this.container.add(tabText));

    const metrics = getSettingsRowLayoutMetrics(width / 2, PANEL_W);

    const startY = panelTop + LAYOUT.rows;
    for (let index = 0; index < MAX_TAB_ROWS; index++) {
      const slot = createSettingsRowSlot(
        this.scene,
        startY + index * ROW_GAP,
        metrics,
        14,
      );
      const rowIndex = index;

      const canInteractWithRows = () =>
        this.active &&
        !this.calibrator.isRunning() &&
        !this.isBeatSyncInputActive() &&
        !this.keyBindCapture.isListening();

      const selectRow = () => {
        if (!canInteractWithRows()) return;
        if (this.selectedIndex !== rowIndex) {
          this.selectRowByPointer(rowIndex);
        } else {
          this.selectionFromPointer = true;
        }
      };

      slot.line.on('pointerover', selectRow);
      slot.line.on('pointerdown', () => {
        if (!canInteractWithRows()) return;
        const rows = this.getCurrentRows();
        const row = rows[rowIndex];
        if (!row) return;
        this.selectionFromPointer = true;
        this.selectedIndex = rowIndex;
        if (isBindingRow(row.id)) {
          this.startBindingRow(row.id);
          return;
        }
        this.refreshRows();
        this.onConfirm();
      });

      slot.bindBg.on('pointerover', () => {
        if (!canInteractWithRows()) return;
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
        if (!canInteractWithRows()) return;
        const rows = this.getCurrentRows();
        const row = rows[rowIndex];
        if (!row || !isValuePillInteractive(row)) return;
        this.selectionFromPointer = true;
        this.selectedIndex = rowIndex;
        if (isBindingRow(row.id)) {
          this.startBindingRow(row.id);
          return;
        }
        this.refreshRows();
        this.onConfirm();
      });
      slot.bindValue.on('pointerdown', () => {
        if (!canInteractWithRows()) return;
        const rows = this.getCurrentRows();
        const row = rows[rowIndex];
        if (!row || !isValuePillInteractive(row)) return;
        this.selectionFromPointer = true;
        this.selectedIndex = rowIndex;
        if (isBindingRow(row.id)) {
          this.startBindingRow(row.id);
          return;
        }
        this.refreshRows();
        this.onConfirm();
      });

      attachVolumeSliderInput(
        slot,
        (pointer) => this.beginVolumeDrag(rowIndex, pointer),
        canInteractWithRows,
      );

      slot.sliderHit?.on('pointerover', () => {
        if (!canInteractWithRows()) return;
        this.hoverRowByPointer(rowIndex);
      });
      slot.sliderHit?.on('pointerout', (pointer: Phaser.Input.Pointer) => {
        this.unhoverRowByPointer(rowIndex, pointer, slot);
      });

      const selectValueHover = () => {
        if (!canInteractWithRows()) return;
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
      this.container.add([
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
      if (!this.active || this.quickSetupLayout) return;
      this.beginScrollDrag(pointer);
    });
    this.container.add([
      this.scrollBar.track,
      this.scrollBar.fill,
      this.scrollBar.thumb,
      this.scrollBar.hit,
    ]);
    this.bringSettingsHeaderToFront();
  }

  private enterQuickSetupLayout(): void {
    if (this.quickSetupLayout) return;
    this.quickSetupLayout = true;
    this.keyBindCapture.stop();
    this.stopVolumeDrag(false);
    this.rowSlots.forEach((slot) => setSettingsRowSlotVisible(slot, false));
    if (this.scrollBar) setSettingsScrollBarVisible(this.scrollBar, false);
    if (this.firstLaunchMode) {
      this.setSettingsChromeVisible(false);
    }
    this.layoutQuickSetupHost();
    this.quickSetupHost.setVisible(true);
    this.container.bringToTop(this.quickSetupHost);
  }

  private exitQuickSetupLayout(): void {
    if (!this.quickSetupLayout) return;
    this.quickSetupLayout = false;
    this.rowSlots.forEach((slot) => setSettingsRowSlotVisible(slot, true));
    if (!this.firstLaunchMode) {
      this.setSettingsChromeVisible(true);
    }
    this.quickSetupHost.setVisible(false);
    this.refreshRows();
  }

  private dismissQuickSetupResult(): void {
    this.awaitingQuickSetupDismiss = false;
    if (this.firstLaunchMode && !this.quickSetupLastSucceeded) {
      this.retryFirstLaunchQuickSetup();
      return;
    }
    this.notifyBeatSyncActive(false);
    this.quickSetupVisual?.hide();
    this.quickSetupVisual = undefined;
    this.quickSetupHost.setVisible(false);
    setQuickSetupHeavyAudioBlocked(false);
    void unlockAudioNow(this.scene);
    if (this.firstLaunchMode) {
      saveSettings(this.settings);
      markBeatSyncComplete();
      const done = this.onFirstLaunchComplete;
      this.firstLaunchMode = false;
      this.onFirstLaunchComplete = undefined;
      this.exitQuickSetupLayout();
      done?.();
      return;
    }
    this.exitQuickSetupLayout();
    this.hintText.setText('CLICK / LMB / ENTER / SPACE — Quick setup   ESC — Back');
    this.refreshRows();
  }

  private stopPreviewMetronome(): void {
    this.previewMetronomeTimer?.remove(false);
    this.previewMetronomeTimer = undefined;
  }

  private startPreviewMetronome(): void {
    this.stopPreviewMetronome();
    const { startMs, timer } = startPreviewMetronomeLoop(this.scene, (beatIndex) => {
      if (!this.awaitingReadyToStart) return;
      this.quickSetupVisual?.pulseBeat(beatIndex);
    });
    this.metronomeStartMs = startMs;
    this.previewMetronomeTimer = timer;
  }

  private clearCalibTimers(): void {
    this.calibTimers.forEach((t) => t.remove(false));
    this.calibTimers = [];
  }

  private scheduleCalibrationRun(): void {
    this.clearCalibTimers();
    this.calibTimers = scheduleCalibrationBeats(this.scene, this.calibratorStartMs, {
      onBeat: (i, progress) => {
        if (!this.calibrator.isRunning()) return;
        this.quickSetupVisual?.pulseBeat(i);
        this.quickSetupVisual?.setProgress(progress);
      },
      onFinish: () => {
        if (!this.calibrator.isRunning()) return;
        const result = this.calibrator.estimate();
        this.calibrator.finish();
        this.quickSetupLastSucceeded = result !== null;
        if (result !== null) {
          this.settings.materialDelayMs = result.delayMs;
          saveSettings(this.settings);
          this.calibratorStatus = `Sync applied: ${result.delayMs >= 0 ? '+' : ''}${result.delayMs} ms delay`;
        } else {
          this.calibratorStatus = 'Need more taps — try again (4+ on-beat presses)';
        }
        this.quickSetupVisual?.showResult(
          result?.delayMs ?? null,
          this.calibrator.getTapCount(),
          result?.confidence ?? 0,
          result?.onBeatTaps ?? 0,
        );
        this.awaitingQuickSetupDismiss = true;
        this.hintText.setText(
          this.firstLaunchMode && !this.quickSetupLastSucceeded
            ? 'CLICK / ENTER / SPACE — TRY AGAIN'
            : 'CLICK / ENTER / ESC — continue',
        );
        this.refreshRows();
      },
    });
  }

  private retryFirstLaunchQuickSetup(): void {
    this.quickSetupLastSucceeded = false;
    this.calibrator.cancel();
    this.calibTimers.forEach((t) => t.remove(false));
    this.calibTimers = [];
    this.calibratorStatus = '';
    this.showAwaitingReadyGate();
    this.hintText.setText('CLICK / ENTER / SPACE — Start beat sync   ESC — Back');
    this.refreshRows();
  }

  private showAwaitingReadyGate(): void {
    this.notifyBeatSyncActive(true);
    setQuickSetupHeavyAudioBlocked(true);
    this.awaitingReadyToStart = true;
    this.awaitingQuickSetupDismiss = false;
    this.enterQuickSetupLayout();
    this.calibrator.cancel();
    this.clearCalibTimers();
    this.quickSetupVisual?.hide();
    this.quickSetupVisual = new QuickSetupOverlay(this.scene, this.quickSetupHost);
    this.quickSetupVisual.show();
    this.quickSetupVisual.setAwaitingUserReady(this.firstLaunchMode);
    this.quickSetupHost.setVisible(true);
    this.container.bringToTop(this.quickSetupHost);
    void unlockAudioGesture(this.scene);
    this.ignoreBeatSyncPointerUntil = this.scene.time.now + 120;
    this.startPreviewMetronome();
    this.hintText.setText('CLICK / ENTER / SPACE — Start tapping along   ESC — Back');
  }

  private beginQuickSetupFromReadyGate(): void {
    if (!this.awaitingReadyToStart) return;
    this.awaitingReadyToStart = false;
    this.stopPreviewMetronome();

    const countInStartMs = snapToBeatGrid(this.metronomeStartMs, this.scene.time.now);
    this.countingIn = true;
    this.quickSetupVisual?.setCountIn();
    this.quickSetupVisual?.setProgress(0);
    this.clearCalibTimers();
    this.calibTimers = scheduleCountInBeats(this.scene, countInStartMs, {
      onBeat: (i, total) => {
        if (!this.countingIn) return;
        this.quickSetupVisual?.pulseCountInBeat(i, total);
      },
      onComplete: (calibrationStartMs) => {
        if (!this.countingIn) return;
        this.countingIn = false;
        this.calibratorStartMs = calibrationStartMs;
        this.calibrator.start(this.calibratorStartMs);
        this.calibratorStatus = 'Quick Setup — tap with each flash';
        this.quickSetupVisual?.setListening();
        this.scheduleCalibrationRun();
        this.hintText.setText('CLICK / LMB / ENTER / SPACE on each flash   ESC — Cancel');
      },
    });
    this.hintText.setText('Count-in… get ready to tap   ESC — Cancel');
  }

  private refreshRows(): void {
    if (this.quickSetupLayout) return;

    const rows = this.getCurrentRows();
    if (this.selectedIndex >= rows.length) {
      this.selectedIndex = rows.length > 0 ? rows.length - 1 : -1;
    }
    const { panelTop } = this.getPanelLayout();
    this.layoutFooterTexts(panelTop);
    const footer = getSettingsFooterLayout(panelTop, PANEL_H, 'menu');
    const startY = panelTop + LAYOUT.rows;
    const scroll = computeSettingsListScroll(
      rows.length,
      startY,
      footer.rowsAreaEnd,
      ROW_GAP,
      this.listScrollPx,
    );
    this.listScrollPx = scroll.offsetPx;

    this.tabTexts.forEach((tabText, index) => {
      const tab = SETTINGS_TABS[index];
      const active = tab.id === this.selectedTab;
      tabText.setColor(active ? '#00f5d4' : '#666677');
      tabText.setText(active ? `[ ${tab.label} ]` : tab.label);
      tabText.setFontSize(active ? '12px' : '11px');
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
      const selected = this.selectedIndex >= 0 && index === this.selectedIndex;
      const value = getSettingRowValue(row.id, this.settings, {
        calibratorRunning: this.calibrator.isRunning(),
      });
      applySettingsRowSlot(slot, {
        tabId: this.selectedTab,
        row,
        value,
        selected,
        selectedMarker: '▶',
        metrics,
        y,
        fontSize: 14,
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
        this.container.bringToTop(this.scrollBar.track);
        this.container.bringToTop(this.scrollBar.fill);
        this.container.bringToTop(this.scrollBar.thumb);
        this.container.bringToTop(this.scrollBar.hit);
      } else {
        setSettingsScrollBarVisible(this.scrollBar, false);
      }
    }

    const selectionChanged = this.selectedIndex !== this.lastSelectedIndex;
    if (
      selectionChanged &&
      !this.calibrator.isRunning() &&
      !this.awaitingQuickSetupDismiss
    ) {
      const prevRows = getMenuSettingsTabRows(this.selectedTab);
      const prevRow =
        this.lastSelectedIndex >= 0 ? prevRows[this.lastSelectedIndex] : undefined;
      if (prevRow?.id === 'music' || prevRow?.id === 'master') {
        this.previewAudio?.stopMusicPreview();
      }
      const currentRow = this.selectedIndex >= 0 ? rows[this.selectedIndex] : undefined;
      if (currentRow && isVolumeSliderRow(currentRow.id)) {
        this.lastVolumePreviewLevel = -1;
        this.previewVolumeRowThrottled(currentRow.id, true);
      } else if (currentRow) {
        this.previewVolumeRow(currentRow.id, 'focus');
      }
      this.lastSelectedIndex = this.selectedIndex;
    }

    const row = this.selectedIndex >= 0 ? rows[this.selectedIndex] : undefined;
    if (this.keyBindCapture.isListening()) {
      return;
    }
    if (this.calibrator.isRunning() || this.countingIn || this.awaitingQuickSetupDismiss || this.awaitingReadyToStart) {
      return;
    }
    if (!row) {
      this.detailText.setText(this.getTabIdleDetailText());
      this.hintText.setText('Q / E — Tabs   ↑↓ / HOVER — Select   RMB — Back');
      this.bringSettingsHeaderToFront();
      return;
    }

    this.detailText.setText(
      getSettingRowDetailText(row.id, this.settings, {
        calibratorStatus: this.calibratorStatus,
        calibratorRunning: this.calibrator.isRunning(),
      }),
    );
    this.hintText.setText(getSettingRowHintText(row, 'menu'));
    this.bringSettingsHeaderToFront();
  }
}
