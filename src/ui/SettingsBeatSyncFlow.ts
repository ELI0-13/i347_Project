import { saveSettings, type GameSettings } from '../core/GameSettings';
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

export interface SettingsBeatSyncFlowHooks {
  onHint: (text: string) => void;
  onDetail: (text: string) => void;
  onLayoutEnter: () => void;
  onLayoutExit: () => void;
  onRefresh: () => void;
  onDelayApplied?: (delayMs: number) => void;
  /** Mute gameplay / menu music so only the calibration metronome is audible. */
  onBeatSyncActiveChange?: (active: boolean) => void;
}

export class SettingsBeatSyncFlow {
  private scene: Phaser.Scene;
  private host: Phaser.GameObjects.Container;
  private hooks: SettingsBeatSyncFlowHooks;
  private settings: GameSettings;
  private calibrator = new SettingsCalibrator();
  private calibratorStatus = '';
  private calibTimers: Phaser.Time.TimerEvent[] = [];
  private quickSetupVisual?: QuickSetupOverlay;
  private calibratorStartMs = 0;
  private metronomeStartMs = 0;
  private previewMetronomeTimer?: Phaser.Time.TimerEvent;
  private awaitingQuickSetupDismiss = false;
  private awaitingReadyToStart = false;
  private countingIn = false;
  private lastSyncPointerMs = 0;
  private ignorePointerUntil = 0;

  constructor(
    scene: Phaser.Scene,
    host: Phaser.GameObjects.Container,
    settings: GameSettings,
    hooks: SettingsBeatSyncFlowHooks,
  ) {
    this.scene = scene;
    this.host = host;
    this.settings = settings;
    this.hooks = hooks;
  }

  setSettings(settings: GameSettings): void {
    this.settings = settings;
  }

  isBeatSyncInputActive(): boolean {
    return (
      this.awaitingReadyToStart ||
      this.awaitingQuickSetupDismiss ||
      this.countingIn ||
      this.calibrator.isRunning()
    );
  }

  isRunning(): boolean {
    return this.calibrator.isRunning();
  }

  getStatus(): string {
    return this.calibratorStatus;
  }

  destroy(): void {
    this.setBeatSyncActive(false);
    setQuickSetupHeavyAudioBlocked(false);
    this.cancel();
    this.quickSetupVisual?.hide();
    this.quickSetupVisual = undefined;
    this.host.setVisible(false);
  }

  handlePointerInput(): void {
    if (!this.isBeatSyncInputActive()) return;
    const now = this.scene.time.now;
    if (now < this.ignorePointerUntil) return;
    if (now - this.lastSyncPointerMs < 80) return;
    this.lastSyncPointerMs = now;
    if (this.awaitingReadyToStart) {
      this.beginFromReadyGate();
    } else if (this.awaitingQuickSetupDismiss) {
      this.dismissResult();
    } else if (this.calibrator.isRunning()) {
      this.registerTap();
    }
  }

  handleConfirm(): boolean {
    if (this.awaitingReadyToStart) {
      this.beginFromReadyGate();
      return true;
    }
    if (this.awaitingQuickSetupDismiss) {
      this.dismissResult();
      return true;
    }
    if (this.calibrator.isRunning()) {
      this.registerTap();
      return true;
    }
    return false;
  }

  handleCancel(): boolean {
    if (this.awaitingQuickSetupDismiss) {
      this.dismissResult();
      return true;
    }
    if (this.awaitingReadyToStart || this.countingIn || this.calibrator.isRunning()) {
      this.cancel();
      this.hooks.onRefresh();
      return true;
    }
    return false;
  }

  openReadyGate(): void {
    this.setBeatSyncActive(true);
    setQuickSetupHeavyAudioBlocked(true);
    this.awaitingReadyToStart = true;
    this.awaitingQuickSetupDismiss = false;
    this.hooks.onLayoutEnter();
    this.calibrator.cancel();
    this.clearTimers();
    this.stopPreviewMetronome();
    this.quickSetupVisual?.hide();
    this.quickSetupVisual = new QuickSetupOverlay(this.scene, this.host);
    this.quickSetupVisual.show();
    this.quickSetupVisual.setAwaitingUserReady(false);
    this.host.setVisible(true);
    if (this.host.parentContainer) {
      this.host.parentContainer.bringToTop(this.host);
    }
    void unlockAudioGesture(this.scene);
    this.ignorePointerUntil = this.scene.time.now + 120;
    this.startPreviewMetronome();
    this.hooks.onHint('CLICK / ENTER / SPACE — Start tapping along');
    this.hooks.onRefresh();
  }

  private beginFromReadyGate(): void {
    if (!this.awaitingReadyToStart) return;
    this.awaitingReadyToStart = false;
    this.stopPreviewMetronome();

    const countInStartMs = snapToBeatGrid(this.metronomeStartMs, this.scene.time.now);
    this.countingIn = true;
    this.quickSetupVisual?.setCountIn();
    this.quickSetupVisual?.setProgress(0);
    this.clearTimers();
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
        this.hooks.onHint('CLICK / ENTER / SPACE on each flash   ESC — Cancel');
        this.hooks.onRefresh();
      },
    });
    this.hooks.onHint('Count-in… get ready to tap');
    this.hooks.onRefresh();
  }

  private scheduleCalibrationRun(): void {
    this.clearTimers();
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
        if (result !== null) {
          this.settings.materialDelayMs = result.delayMs;
          saveSettings(this.settings);
          this.calibratorStatus = `Sync applied: ${result.delayMs >= 0 ? '+' : ''}${result.delayMs} ms delay`;
          this.hooks.onDelayApplied?.(result.delayMs);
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
        this.hooks.onHint('CLICK / ENTER / ESC — continue');
        this.hooks.onRefresh();
      },
    });
  }

  private registerTap(): void {
    const now = this.scene.time.now;
    this.calibrator.registerTap(now);
    const { beatIndex, deltaMs, onBeat } = computeTapFeedback(now, this.calibratorStartMs);
    this.quickSetupVisual?.showTapFeedback(beatIndex, deltaMs);
    this.calibratorStatus = `Tap ${this.calibrator.getTapCount()} recorded — ${onBeat ? 'on beat!' : deltaMs > 0 ? 'late' : 'early'}`;
  }

  private dismissResult(): void {
    this.awaitingQuickSetupDismiss = false;
    this.setBeatSyncActive(false);
    this.quickSetupVisual?.hide();
    this.quickSetupVisual = undefined;
    this.host.setVisible(false);
    setQuickSetupHeavyAudioBlocked(false);
    void unlockAudioNow(this.scene);
    this.hooks.onLayoutExit();
    this.hooks.onRefresh();
  }

  private cancel(): void {
    this.awaitingReadyToStart = false;
    this.awaitingQuickSetupDismiss = false;
    this.countingIn = false;
    this.setBeatSyncActive(false);
    setQuickSetupHeavyAudioBlocked(false);
    this.calibrator.cancel();
    this.clearTimers();
    this.stopPreviewMetronome();
    this.quickSetupVisual?.hide();
    this.quickSetupVisual = undefined;
    this.host.setVisible(false);
    this.calibratorStatus = 'Quick setup cancelled';
    this.hooks.onLayoutExit();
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

  private stopPreviewMetronome(): void {
    this.previewMetronomeTimer?.remove(false);
    this.previewMetronomeTimer = undefined;
  }

  private clearTimers(): void {
    this.calibTimers.forEach((t) => t.remove(false));
    this.calibTimers = [];
  }

  private setBeatSyncActive(active: boolean): void {
    this.hooks.onBeatSyncActiveChange?.(active);
  }
}
