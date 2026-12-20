import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config/GameConfig';
import type { BeatSystem } from './BeatSystem';
import { AudioSpectrumTap } from './AudioSpectrumTap';
import { isComboSpectrumEnabled } from './GameSettings';
import {
  SPECTROGRAM_BARS_PER_EDGE,
  SPECTROGRAM_MAX_BAR_LEN,
  SpectrogramFrame,
  usesSpectrogramGameplayInset,
} from './SpectrogramFrame';
import { syncHudInset } from './GameplayHudInset';

const DATA_KEY = 'borderSpectrogram';

const DEPTH = 1200;
const BAR_WIDTH = 2;
const COLOR_BOOST_EDGES = new Set([0, 1, 2]); // top, right, bottom
const FADE_IN_MS = 520;
const FADE_OUT_MS = 380;

export const COMBO_SPECTRUM_MIN_STREAK = 25;

/** 0 = top, 1 = right, 2 = bottom, 3 = left */
type SpectrumEdge = 0 | 1 | 2 | 3;

export class BorderSpectrogram {
  private scene: Phaser.Scene;
  private root: Phaser.GameObjects.Container;
  private gfx: Phaser.GameObjects.Graphics;
  private frame: SpectrogramFrame;
  private rendering = false;
  private lastBpm = 120;
  private beatPhase = 0;
  private beatPulse = 0;
  private perfectStreak = 0;
  private displayAlpha = 0;
  private suppressed = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.root = scene.add.container(0, 0).setDepth(DEPTH).setScrollFactor(0);
    this.gfx = scene.add.graphics();
    this.root.add(this.gfx);
    this.frame = new SpectrogramFrame(scene);
    scene.data.set(DATA_KEY, this);
    this.syncPresentation();
    scene.time.delayedCall(0, () => this.syncPresentation());
  }

  destroy(): void {
    this.frame.destroy();
    this.scene.data.remove(DATA_KEY);
    this.root.destroy(true);
  }

  static syncScene(scene: Phaser.Scene): void {
    const fx = scene.data.get(DATA_KEY) as BorderSpectrogram | undefined;
    fx?.refresh(scene.time.now, 0);
    syncHudInset(scene);
  }

  getDisplayAlpha(): number {
    return this.displayAlpha;
  }

  /** Hide border FX while pause menu or other overlays are open. */
  setSuppressed(suppressed: boolean): void {
    this.suppressed = suppressed;
    this.syncPresentation();
  }

  refresh(nowMs: number, deltaMs: number): void {
    this.updateFade(deltaMs);
    this.syncPresentation();
    if (!this.rendering) return;
    this.beatPhase = (nowMs % (60000 / Math.max(40, this.lastBpm))) / (60000 / Math.max(40, this.lastBpm));
    this.beatPulse = this.pulseFromPhase(this.beatPhase);
    this.draw();
  }

  updateFromBeatSystem(
    beatSystem: BeatSystem,
    nowMs: number,
    deltaMs: number,
    perfectStreak: number,
  ): void {
    this.perfectStreak = perfectStreak;
    this.updateFade(deltaMs);
    this.syncPresentation();
    if (!this.rendering) return;

    this.frame.ensureReady(this.wantsOverlay());
    this.lastBpm = beatSystem.bpmValue;
    if (beatSystem.isRunning) {
      const elapsed = beatSystem.getElapsedMs(nowMs);
      this.beatPhase = beatSystem.getBeatPhase(elapsed);
    } else {
      const beatMs = 60000 / Math.max(40, this.lastBpm);
      this.beatPhase = (nowMs % beatMs) / beatMs;
    }
    this.beatPulse = this.pulseFromPhase(this.beatPhase);
    this.draw();
  }

  private updateFade(deltaMs: number): void {
    if (!isComboSpectrumEnabled() || !usesSpectrogramGameplayInset(this.scene)) {
      this.displayAlpha = 0;
      return;
    }

    const target = this.perfectStreak >= COMBO_SPECTRUM_MIN_STREAK ? 1 : 0;
    const fadeMs = target > this.displayAlpha ? FADE_IN_MS : FADE_OUT_MS;
    const step = Phaser.Math.Clamp(deltaMs / Math.max(1, fadeMs), 0, 1);
    this.displayAlpha = Phaser.Math.Linear(this.displayAlpha, target, step);
    if (this.displayAlpha < 0.004) this.displayAlpha = 0;
    if (this.displayAlpha > 0.996) this.displayAlpha = 1;
  }

  private wantsOverlay(): boolean {
    return (
      !this.suppressed &&
      isComboSpectrumEnabled() &&
      this.displayAlpha > 0.001
    );
  }

  private syncPresentation(): void {
    const active = this.wantsOverlay();
    this.rendering = active;
    this.root.setVisible(active);
    this.root.setAlpha(this.displayAlpha);
    this.frame.sync(this.root, active);

    if (!active) this.gfx.clear();
  }

  private pulseFromPhase(phase: number): number {
    const hit = Math.exp(-phase * phase * 28);
    const tail = Math.exp(-(1 - phase) * (1 - phase) * 6) * 0.35;
    return Phaser.Math.Clamp(hit + tail, 0, 1);
  }

  private draw(): void {
    if (!this.rendering) return;

    const spectrum = this.readSpectrum();
    const w = this.scene.scale.width || GAME_WIDTH;
    const h = this.scene.scale.height || GAME_HEIGHT;
    const totalBars = SPECTROGRAM_BARS_PER_EDGE * 4;
    const perimeter = 2 * (w + h);
    const masterAlpha = this.displayAlpha;

    this.gfx.clear();

    for (let i = 0; i < totalBars; i++) {
      const edge = this.edgeForBar(i);
      const along = this.alongEdge(i);
      const bin = this.binForBar(i, totalBars, spectrum.length, edge);
      const mag = spectrum[bin] / 255;
      const bandMix = bin / Math.max(1, spectrum.length - 1);
      const beatBoost = this.beatPulse * (0.45 + bandMix * 0.3);
      const edgeLenBoost = COLOR_BOOST_EDGES.has(edge) ? 1.18 + this.beatPulse * 0.12 : 1;
      const len = (4 + mag * SPECTROGRAM_MAX_BAR_LEN + beatBoost * 16) * edgeLenBoost;

      const dist = (i + 0.5) / totalBars * perimeter;
      const { x, y, nx, ny } = this.pointOnBorder(dist, w, h);
      const color = this.colorForBar(edge, along, bandMix, mag);
      const edgeAlphaBoost = COLOR_BOOST_EDGES.has(edge) ? 0.12 : 0;

      this.gfx.lineStyle(BAR_WIDTH, color, (0.65 + mag * 0.35 + edgeAlphaBoost) * masterAlpha);
      this.gfx.lineBetween(x, y, x + nx * len, y + ny * len);
    }
  }

  private readSpectrum(): Uint8Array {
    AudioSpectrumTap.ensure(this.scene);
    const live = AudioSpectrumTap.getFrequencyData(this.scene);
    if (live) return live;

    const bins = 128;
    const synth = new Uint8Array(bins);
    for (let i = 0; i < bins; i++) {
      const t = i / (bins - 1);
      const wobble = Math.sin(t * Math.PI * 4 + this.beatPhase * Math.PI * 2) * 0.5 + 0.5;
      const bassBias = Math.pow(1 - t, 1.4);
      synth[i] = Math.floor(24 + wobble * bassBias * 90 + this.beatPulse * 110);
    }
    return synth;
  }

  private edgeForBar(barIndex: number): SpectrumEdge {
    return (Math.floor(barIndex / SPECTROGRAM_BARS_PER_EDGE) % 4) as SpectrumEdge;
  }

  private alongEdge(barIndex: number): number {
    return (barIndex % SPECTROGRAM_BARS_PER_EDGE) / SPECTROGRAM_BARS_PER_EDGE;
  }

  private binForBar(
    barIndex: number,
    totalBars: number,
    binCount: number,
    edge: SpectrumEdge,
  ): number {
    const t = barIndex / totalBars;
    const wobble = Math.sin(t * Math.PI * 5 + this.beatPhase * Math.PI * 2) * 0.08;
    let skew = Math.pow(Phaser.Math.Clamp(t + wobble, 0, 1), 1.65);

    if (COLOR_BOOST_EDGES.has(edge)) {
      const edgeWave = Math.sin(this.alongEdge(barIndex) * Math.PI * 2 + this.beatPhase * Math.PI * 2) * 0.5 + 0.5;
      skew = Phaser.Math.Clamp(skew * 0.55 + edgeWave * 0.35 + this.beatPulse * 0.22, 0, 1);
    }

    return Math.min(binCount - 1, Math.floor(skew * (binCount - 1)));
  }

  private colorForBar(edge: SpectrumEdge, along: number, bandMix: number, mag: number): number {
    const pulse = this.beatPulse;
    const wave = Math.sin(along * Math.PI * 3 + this.beatPhase * Math.PI * 2) * 0.5 + 0.5;

    if (edge === 0) {
      const t = Phaser.Math.Clamp(along * 0.55 + wave * 0.25 + mag * 0.2, 0, 1);
      if (t < 0.45) return this.lerpHex(COLORS.neonCyan, COLORS.neonYellow, t / 0.45);
      return this.lerpHex(COLORS.neonYellow, COLORS.neonPink, (t - 0.45) / 0.55);
    }

    if (edge === 1) {
      const t = Phaser.Math.Clamp(along * 0.5 + bandMix * 0.3 + pulse * 0.2, 0, 1);
      if (t < 0.5) return this.lerpHex(COLORS.neonPink, COLORS.player, t / 0.5);
      return this.lerpHex(COLORS.player, COLORS.enemyRunner, (t - 0.5) / 0.5);
    }

    if (edge === 2) {
      const t = Phaser.Math.Clamp(wave * 0.4 + along * 0.35 + mag * 0.25, 0, 1);
      if (t < 0.4) return this.lerpHex(COLORS.neonYellow, COLORS.perfect, t / 0.4);
      if (t < 0.72) return this.lerpHex(COLORS.perfect, COLORS.neonPink, (t - 0.4) / 0.32);
      return this.lerpHex(COLORS.neonPink, COLORS.enemyShooter, (t - 0.72) / 0.28);
    }

    return this.colorForBand(bandMix, mag);
  }

  private colorForBand(bandMix: number, mag: number): number {
    const t = Phaser.Math.Clamp(bandMix * 0.85 + mag * 0.15, 0, 1);
    if (t < 0.55) return COLORS.neonCyan;
    if (t < 0.82) return COLORS.neonYellow;
    return COLORS.neonPink;
  }

  private lerpHex(from: number, to: number, t: number): number {
    const mix = Phaser.Math.Clamp(t, 0, 1);
    const fr = (from >> 16) & 0xff;
    const fg = (from >> 8) & 0xff;
    const fb = from & 0xff;
    const tr = (to >> 16) & 0xff;
    const tg = (to >> 8) & 0xff;
    const tb = to & 0xff;
    const r = Math.round(fr + (tr - fr) * mix);
    const g = Math.round(fg + (tg - fg) * mix);
    const b = Math.round(fb + (tb - fb) * mix);
    return (r << 16) | (g << 8) | b;
  }

  private pointOnBorder(
    dist: number,
    w: number,
    h: number,
  ): { x: number; y: number; nx: number; ny: number } {
    let d = dist;
    if (d < w) return { x: d, y: 0, nx: 0, ny: 1 };
    d -= w;
    if (d < h) return { x: w, y: d, nx: -1, ny: 0 };
    d -= h;
    if (d < w) return { x: w - d, y: h, nx: 0, ny: -1 };
    d -= w;
    return { x: 0, y: h - d, nx: 1, ny: 0 };
  }
}
