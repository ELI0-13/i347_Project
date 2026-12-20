import { COLORS } from '../config/GameConfig';
import { MasterGlueCompressor } from '../core/MasterGlueCompressor';
import { effectiveVolume, getSettings } from '../core/GameSettings';
import { safeCloseAudioContext } from '../core/AudioUnlock';
import {
  QUICK_SETUP_BEAT_COUNT,
  QUICK_SETUP_COUNT_IN_BEATS,
  QUICK_SETUP_MIN_TAPS,
  isQuickSetupOnBeat,
} from '../core/QuickSetupConfig';

type SyncPhase = 'idle' | 'preview' | 'countin' | 'calibration' | 'result';

/** Beat-sync mini-game UI — replaces the settings list while calibration runs. */
export class QuickSetupOverlay {
  private scene: Phaser.Scene;
  private parent: Phaser.GameObjects.Container;
  private root!: Phaser.GameObjects.Container;
  private ringHost!: Phaser.GameObjects.Container;
  private beatDots: Phaser.GameObjects.Arc[] = [];
  private beatGlows: Phaser.GameObjects.Arc[] = [];
  private beatLabels: Phaser.GameObjects.Text[] = [];
  private tapMarkers: Phaser.GameObjects.Text[] = [];
  private sweepLine!: Phaser.GameObjects.Rectangle;
  private centerPulse!: Phaser.GameObjects.Arc;
  private centerRing!: Phaser.GameObjects.Arc;
  private ripplePool: Phaser.GameObjects.Arc[] = [];
  private progressFill!: Phaser.GameObjects.Rectangle;
  private confidenceFill?: Phaser.GameObjects.Rectangle;
  private stepTitle!: Phaser.GameObjects.Text;
  private stepBody!: Phaser.GameObjects.Text;
  private tapCountText!: Phaser.GameObjects.Text;
  private streakText!: Phaser.GameObjects.Text;
  private countInText!: Phaser.GameObjects.Text;
  private audioCtx?: AudioContext;
  private clickBus?: AudioNode;
  private clickPeak = 0;
  private audioWarmed = false;
  private visible = false;
  private phase: SyncPhase = 'idle';
  private tapCount = 0;
  private streak = 0;

  private static readonly PANEL_W = 520;
  private static readonly PANEL_H = 380;
  private static readonly RING_RADIUS = 76;
  private static readonly RING_Y = 8;
  private static readonly DOT_RADIUS = 10;
  private static readonly DOT_IDLE_FILL = 0x0a0a0a;
  private static readonly DOT_IDLE_STROKE = 0x2a2a3e;

  constructor(scene: Phaser.Scene, parent: Phaser.GameObjects.Container) {
    this.scene = scene;
    this.parent = parent;
  }

  isVisible(): boolean {
    return this.visible;
  }

  show(): void {
    this.hide();
    this.visible = true;
    this.phase = 'idle';
    this.tapCount = 0;
    this.streak = 0;
    this.audioWarmed = false;
    this.clickBus = undefined;
    this.parent.setVisible(true);
    this.parent.setAlpha(1);
    if (this.parent.parentContainer) {
      this.parent.parentContainer.bringToTop(this.parent);
    }
    this.build();
    this.warmAudio();
  }

  hide(): void {
    if (!this.visible && !this.root) return;
    this.visible = false;
    this.phase = 'idle';
    this.root?.destroy(true);
    this.beatDots = [];
    this.beatGlows = [];
    this.beatLabels = [];
    this.tapMarkers = [];
    this.ripplePool = [];
    this.parent.setVisible(false);
    safeCloseAudioContext(this.scene, this.audioCtx);
    this.audioCtx = undefined;
    this.clickBus = undefined;
    this.audioWarmed = false;
  }

  warmAudio(): void {
    void this.resolveAudioContext().then(() => {
      if (!this.audioCtx) return;
      this.clickBus = MasterGlueCompressor.getBusInput(this.scene) ?? this.audioCtx.destination;
      this.clickPeak = 0.12 * effectiveVolume(getSettings().metronomeVolume);
      this.audioWarmed = true;
    });
  }

  setProgress(progress: number): void {
    if (!this.progressFill?.active) return;
    this.progressFill.width = 420 * Phaser.Math.Clamp(progress, 0, 1);
  }

  pulseBeat(beatIndex: number): void {
    this.highlightBeat(beatIndex, this.phase === 'preview' ? 'preview' : 'calibration');
    this.playClickSound(beatIndex % 4 === 0);
  }

  pulseCountInBeat(beatIndex: number, total: number): void {
    this.phase = 'countin';
    this.highlightBeat(beatIndex % QUICK_SETUP_BEAT_COUNT, 'countin');
    this.countInText.setText(`${beatIndex + 1}`);
    this.countInText.setAlpha(1);
    this.scene.tweens.add({
      targets: this.countInText,
      alpha: 0,
      scale: 1.35,
      duration: getBeatInterval(),
      ease: 'Cubic.easeOut',
      onComplete: () => {
        if (this.countInText.active) this.countInText.setScale(1);
      },
    });
    this.stepBody.setText(`Count-in ${beatIndex + 1} / ${total}`);
    this.playClickSound(beatIndex === 0);
  }

  showTapFeedback(beatIndex: number, deltaMs: number): void {
    this.tapCount += 1;
    const onBeat = isQuickSetupOnBeat(deltaMs);
    this.streak = onBeat ? this.streak + 1 : 0;

    const dot = this.beatDots[beatIndex];
    const glow = this.beatGlows[beatIndex];
    const marker = this.tapMarkers[beatIndex];
    if (dot) {
      dot.setFillStyle(onBeat ? 0x00ff88 : COLORS.neonPink, 1);
      dot.setStrokeStyle(2, onBeat ? 0x00ff88 : COLORS.neonPink, 1);
      this.scene.tweens.add({
        targets: dot,
        scale: onBeat ? 1.45 : 1.2,
        duration: 90,
        yoyo: true,
        ease: 'Sine.easeOut',
      });
    }
    if (glow) {
      glow.setFillStyle(onBeat ? 0x00ff88 : COLORS.neonPink, onBeat ? 0.35 : 0.22);
      glow.setScale(1);
      glow.setAlpha(1);
      this.scene.tweens.add({
        targets: glow,
        scale: 2.2,
        alpha: 0,
        duration: 260,
        ease: 'Cubic.easeOut',
      });
    }
    if (marker) {
      const sign = deltaMs >= 0 ? '+' : '';
      const angle = (beatIndex / QUICK_SETUP_BEAT_COUNT) * Math.PI * 2 - Math.PI / 2;
      const baseX = Math.cos(angle) * (QuickSetupOverlay.RING_RADIUS + 16);
      const baseY = Math.sin(angle) * (QuickSetupOverlay.RING_RADIUS + 16);
      marker.setPosition(baseX, baseY);
      marker.setText(`${sign}${Math.round(deltaMs)}`);
      marker.setColor(onBeat ? '#00ff88' : '#ff6688');
      marker.setAlpha(1);
      this.scene.tweens.killTweensOf(marker);
      this.scene.tweens.add({
        targets: marker,
        x: baseX + Math.cos(angle) * 12,
        y: baseY + Math.sin(angle) * 12,
        alpha: 0,
        duration: 520,
        ease: 'Cubic.easeOut',
      });
    }

    this.tapCountText.setText(`Taps ${this.tapCount} / ${QUICK_SETUP_BEAT_COUNT}`);
    this.streakText.setText(this.streak >= 2 ? `Streak ×${this.streak}` : '');
    this.streakText.setColor(this.streak >= 4 ? '#00ff88' : '#ffaa00');
  }

  showResult(
    appliedMs: number | null,
    tapCount: number,
    confidence = 0,
    onBeatTaps = 0,
  ): void {
    this.phase = 'result';
    this.countInText.setAlpha(0);
    this.streakText.setText('');
    if (appliedMs !== null) {
      this.stepTitle.setText('SYNC LOCKED');
      this.stepTitle.setColor('#00ff88');
      this.stepBody.setText(
        `Delay set to ${appliedMs >= 0 ? '+' : ''}${appliedMs} ms · ${onBeatTaps}/${tapCount} on-beat.\nClick or press ENTER to continue.`,
      );
      if (this.confidenceFill) {
        this.confidenceFill.width = 420 * (confidence / 100);
        this.confidenceFill.setFillStyle(confidence >= 70 ? 0x00ff88 : confidence >= 45 ? 0xffaa00 : COLORS.neonPink);
      }
    } else {
      this.stepTitle.setText('TRY AGAIN');
      this.stepTitle.setColor('#ffaa00');
      this.stepBody.setText(
        `Need ${QUICK_SETUP_MIN_TAPS}+ taps on the flash — try again.\nClick or press ENTER to retry.`,
      );
      if (this.confidenceFill) this.confidenceFill.width = 0;
    }
    this.setProgress(1);
  }

  setCountIn(): void {
    this.phase = 'countin';
    this.tapCount = 0;
    this.streak = 0;
    this.resetBeatDots();
    this.stepTitle.setText('COUNT IN');
    this.stepTitle.setColor('#ffaa00');
    this.stepBody.setText(`Follow ${QUICK_SETUP_COUNT_IN_BEATS} pulses — then start tapping.`);
    this.tapCountText.setText('Get ready…');
    this.streakText.setText('');
    this.countInText.setAlpha(0);
    this.setProgress(0);
  }

  setListening(): void {
    this.phase = 'calibration';
    this.tapCount = 0;
    this.streak = 0;
    this.resetBeatDots();
    this.stepTitle.setText('TAP THE FLASH');
    this.stepTitle.setColor('#00f5d4');
    this.stepBody.setText(
      `SPACE / ENTER / click each beat (${QUICK_SETUP_BEAT_COUNT} pulses).\nGreen = tight · Pink = early/late.`,
    );
    this.tapCountText.setText(`Taps 0 / ${QUICK_SETUP_BEAT_COUNT}`);
    this.streakText.setText('');
    this.countInText.setAlpha(0);
  }

  setAwaitingUserReady(firstLaunch = false): void {
    this.phase = 'preview';
    this.resetBeatDots();
    this.stepTitle.setText(firstLaunch ? 'WELCOME' : 'AUDIO SYNC');
    this.stepTitle.setColor(firstLaunch ? '#ff006e' : '#00f5d4');
    this.stepBody.setText(
      firstLaunch
        ? 'Flatlined is rhythm-based. Listen, then join when locked.'
        : 'Metronome is live. SPACE / ENTER / click when ready.',
    );
    this.tapCountText.setText('Listening…');
    this.streakText.setText('');
    this.countInText.setAlpha(0);
    this.setProgress(0);
  }

  private build(): void {
    const w = QuickSetupOverlay.PANEL_W;
    const h = QuickSetupOverlay.PANEL_H;
    const top = -h / 2;
    const footerY = h / 2 - 54;

    this.root = this.scene.add.container(0, 0);

    const scrim = this.scene.add
      .rectangle(0, 0, w + 56, h + 48, 0x04040a, 0.96)
      .setStrokeStyle(2, COLORS.neonPink, 0.28);

    const frame = this.scene.add
      .rectangle(0, 0, w, h, 0x0a0a12, 1)
      .setStrokeStyle(2, COLORS.neonCyan, 0.55);

    this.stepTitle = this.scene.add
      .text(0, top + 22, 'AUDIO SYNC', {
        fontFamily: 'Courier New',
        fontSize: '18px',
        color: '#ff006e',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    this.stepBody = this.scene.add
      .text(0, top + 44, '', {
        fontFamily: 'Courier New',
        fontSize: '11px',
        color: '#cccccc',
        align: 'center',
        wordWrap: { width: w - 56 },
        lineSpacing: 3,
      })
      .setOrigin(0.5, 0);

    this.ringHost = this.scene.add.container(0, QuickSetupOverlay.RING_Y);
    this.centerRing = this.scene.add.circle(0, 0, QuickSetupOverlay.RING_RADIUS, 0x000000, 0);
    this.centerRing.setStrokeStyle(2, 0x2a2a3e, 0.9);

    this.centerPulse = this.scene.add.circle(0, 0, 16, COLORS.neonCyan, 0.12);
    this.centerPulse.setStrokeStyle(2, COLORS.neonCyan, 0.45);

    this.sweepLine = this.scene.add
      .rectangle(0, -QuickSetupOverlay.RING_RADIUS + 6, 3, 18, COLORS.neonPink, 0.85)
      .setOrigin(0.5, 1);

    for (let i = 0; i < 3; i++) {
      const ripple = this.scene.add.circle(0, 0, QuickSetupOverlay.DOT_RADIUS, COLORS.neonCyan, 0);
      ripple.setStrokeStyle(2, COLORS.neonCyan, 0.5);
      ripple.setAlpha(0);
      this.ripplePool.push(ripple);
    }

    const r = QuickSetupOverlay.RING_RADIUS;
    const labelR = r - 20;
    const markerR = r + 16;
    for (let i = 0; i < QUICK_SETUP_BEAT_COUNT; i++) {
      const angle = (i / QUICK_SETUP_BEAT_COUNT) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(angle) * r;
      const y = Math.sin(angle) * r;

      const glow = this.scene.add.circle(x, y, QuickSetupOverlay.DOT_RADIUS + 5, COLORS.neonCyan, 0);
      glow.setAlpha(0);

      const dot = this.scene.add.circle(
        x,
        y,
        QuickSetupOverlay.DOT_RADIUS,
        QuickSetupOverlay.DOT_IDLE_FILL,
        1,
      );
      dot.setStrokeStyle(2, QuickSetupOverlay.DOT_IDLE_STROKE, 0.85);

      const num = this.scene.add
        .text(Math.cos(angle) * labelR, Math.sin(angle) * labelR, `${i + 1}`, {
          fontFamily: 'Courier New',
          fontSize: '8px',
          color: '#555566',
        })
        .setOrigin(0.5);

      const tapMark = this.scene.add
        .text(Math.cos(angle) * markerR, Math.sin(angle) * markerR, '', {
          fontFamily: 'Courier New',
          fontSize: '9px',
          color: '#00ff88',
          fontStyle: 'bold',
        })
        .setOrigin(0.5)
        .setAlpha(0);

      this.beatGlows.push(glow);
      this.beatDots.push(dot);
      this.beatLabels.push(num);
      this.tapMarkers.push(tapMark);
    }

    this.countInText = this.scene.add
      .text(0, 0, '', {
        fontFamily: 'Courier New',
        fontSize: '36px',
        color: '#ffaa00',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setAlpha(0);

    this.ringHost.add([
      this.centerRing,
      ...this.ripplePool,
      ...this.beatGlows,
      ...this.beatDots,
      ...this.beatLabels,
      ...this.tapMarkers,
      this.centerPulse,
      this.sweepLine,
      this.countInText,
    ]);

    this.tapCountText = this.scene.add
      .text(-210, footerY, 'Taps 0', {
        fontFamily: 'Courier New',
        fontSize: '11px',
        color: '#00f5d4',
      })
      .setOrigin(0, 0.5);

    this.streakText = this.scene.add
      .text(210, footerY, '', {
        fontFamily: 'Courier New',
        fontSize: '11px',
        color: '#ffaa00',
        fontStyle: 'bold',
      })
      .setOrigin(1, 0.5);

    const barY = footerY + 16;
    const barBg = this.scene.add.rectangle(0, barY, 420, 6, 0x2a2a3e, 1);
    this.progressFill = this.scene.add
      .rectangle(-210, barY, 0, 4, COLORS.neonCyan, 1)
      .setOrigin(0, 0.5);

    const confY = barY + 18;
    const confLabel = this.scene.add
      .text(-210, confY - 8, 'CONFIDENCE', {
        fontFamily: 'Courier New',
        fontSize: '8px',
        color: '#555566',
      })
      .setOrigin(0, 0);
    const confBg = this.scene.add.rectangle(0, confY + 4, 420, 4, 0x1a1a28, 1);
    this.confidenceFill = this.scene.add
      .rectangle(-210, confY + 4, 0, 3, 0x00ff88, 1)
      .setOrigin(0, 0.5)
      .setAlpha(0.85);

    this.root.add([
      scrim,
      frame,
      this.stepTitle,
      this.stepBody,
      this.ringHost,
      this.tapCountText,
      this.streakText,
      barBg,
      this.progressFill,
      confLabel,
      confBg,
      this.confidenceFill,
    ]);

    this.parent.add(this.root);
    this.parent.setVisible(true);
  }

  private highlightBeat(
    beatIndex: number,
    mode: 'preview' | 'countin' | 'calibration',
  ): void {
    const angle = (beatIndex / QUICK_SETUP_BEAT_COUNT) * Math.PI * 2 - Math.PI / 2;

    this.scene.tweens.add({
      targets: this.sweepLine,
      angle: Phaser.Math.RadToDeg(angle) + 90,
      duration: mode === 'preview' ? 70 : 110,
      ease: 'Sine.easeOut',
    });

    const pulseScale = mode === 'preview' ? 1.25 : mode === 'countin' ? 1.55 : 1.7;
    this.centerPulse.setFillStyle(
      mode === 'countin' ? 0xffaa00 : beatIndex % 4 === 0 ? COLORS.neonPink : COLORS.neonCyan,
      mode === 'preview' ? 0.1 : 0.22,
    );
    this.scene.tweens.killTweensOf(this.centerPulse);
    this.centerPulse.setScale(1);
    this.scene.tweens.add({
      targets: this.centerPulse,
      scale: pulseScale,
      duration: mode === 'preview' ? 90 : 130,
      yoyo: true,
      ease: 'Sine.easeOut',
    });

    const ripple = this.ripplePool.find((r) => !r.visible || r.alpha <= 0.01);
    if (ripple) {
      ripple.setVisible(true);
      ripple.setPosition(0, 0);
      ripple.setScale(0.5);
      ripple.setAlpha(mode === 'preview' ? 0.35 : 0.55);
      ripple.setStrokeStyle(
        2,
        mode === 'countin' ? 0xffaa00 : beatIndex % 4 === 0 ? COLORS.neonPink : COLORS.neonCyan,
        0.75,
      );
      this.scene.tweens.killTweensOf(ripple);
      this.scene.tweens.add({
        targets: ripple,
        scale: 3.4,
        alpha: 0,
        duration: mode === 'preview' ? 320 : 420,
        ease: 'Cubic.easeOut',
        onComplete: () => ripple.setVisible(false),
      });
    }

    for (let i = 0; i < this.beatDots.length; i++) {
      const dot = this.beatDots[i];
      const label = this.beatLabels[i];
      if (!dot?.active || !label?.active) continue;

      const isActive = i === beatIndex;
      const isDownbeat = i % 4 === 0;
      if (isActive) {
        dot.setFillStyle(
          mode === 'countin' ? 0xffaa00 : isDownbeat ? COLORS.neonPink : COLORS.neonCyan,
          1,
        );
        dot.setStrokeStyle(2, 0xffffff, 0.9);
        label.setColor('#ffffff');
        this.scene.tweens.killTweensOf(dot);
        dot.setScale(1);
        this.scene.tweens.add({
          targets: dot,
          scale: mode === 'preview' ? 1.2 : 1.38,
          duration: mode === 'preview' ? 80 : 120,
          yoyo: true,
          ease: 'Sine.easeOut',
        });
      } else if (mode !== 'preview') {
        dot.setFillStyle(QuickSetupOverlay.DOT_IDLE_FILL, 1);
        dot.setStrokeStyle(2, QuickSetupOverlay.DOT_IDLE_STROKE, 0.65);
        label.setColor('#555566');
        dot.setScale(1);
      }
    }
  }

  private resetBeatDots(): void {
    for (const dot of this.beatDots) {
      if (!dot.active) continue;
      dot.setFillStyle(QuickSetupOverlay.DOT_IDLE_FILL, 1);
      dot.setStrokeStyle(2, QuickSetupOverlay.DOT_IDLE_STROKE, 0.85);
      dot.setScale(1);
    }
    for (const glow of this.beatGlows) {
      if (!glow.active) continue;
      glow.setAlpha(0);
      glow.setScale(1);
    }
    for (const label of this.beatLabels) {
      if (!label.active) continue;
      label.setColor('#555566');
    }
    for (const marker of this.tapMarkers) {
      if (!marker.active) continue;
      marker.setAlpha(0);
      marker.setText('');
    }
    if (this.sweepLine?.active) this.sweepLine.setAngle(-90);
    if (this.confidenceFill?.active) this.confidenceFill.width = 0;
  }

  private async resolveAudioContext(): Promise<AudioContext | null> {
    try {
      const shared = MasterGlueCompressor.getContext(this.scene);
      if (shared) {
        this.audioCtx = shared;
        if (shared.state === 'suspended') await shared.resume();
        return shared;
      }

      if (!this.audioCtx) this.audioCtx = new AudioContext();
      if (this.audioCtx.state === 'suspended') await this.audioCtx.resume();
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  private playClickSound(isDownbeat: boolean): void {
    const ctx = this.audioCtx;
    if (!ctx || ctx.state !== 'running' || !this.audioWarmed || !this.clickBus) {
      void this.resolveAudioContext().then(() => {
        if (!this.clickBus && this.audioCtx) {
          this.clickBus = MasterGlueCompressor.getBusInput(this.scene) ?? this.audioCtx.destination;
          this.clickPeak = 0.12 * effectiveVolume(getSettings().metronomeVolume);
          this.audioWarmed = true;
        }
        this.playClickSound(isDownbeat);
      });
      return;
    }

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = isDownbeat ? 880 : 660;
    gain.gain.setValueAtTime(this.clickPeak, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    osc.connect(gain);
    gain.connect(this.clickBus);
    osc.start(t);
    osc.stop(t + 0.06);
  }
}

function getBeatInterval(): number {
  return 60000 / 120;
}
