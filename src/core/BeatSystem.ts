import type { BeatEvent, RhythmCheckResult, SongDefinition, SongBpmSection } from '../types';
import { PERFECT_WINDOW_MS } from '../config/GameConfig';

/**
 * Core rhythm engine. Tracks BPM, beat grid, and evaluates player input timing.
 * Works with Phaser audio playback position for sync.
 */
export class BeatSystem {
  private bpm: number;
  private beatWindowMs: number;
  private offsetMs: number;
  private subdivisions: number;
  private startTimeMs = 0;
  private running = false;
  private beatListeners: ((event: BeatEvent) => void)[] = [];
  private lastBeatIndex = -1;
  private perfectWindowBonus = 0;
  private paused = false;
  private pauseStartedMs = 0;
  private accumulatedPauseMs = 0;
  /** Live tempo multiplier — 1 = normal, >1 = nightcore / rapid-fire boost */
  private tempoMult = 1;
  private sections: SongBpmSection[] = [];
  private activeSectionIndex = -1;
  private onSectionChange?: (section: SongBpmSection) => void;

  constructor(song: SongDefinition) {
    this.bpm = song.bpm;
    this.beatWindowMs = song.beatWindowMs;
    this.offsetMs = song.offsetMs ?? 0;
    this.subdivisions = song.subdivisions ?? 1;
    this.sections = [...(song.sections ?? [])].sort((a, b) => a.startMs - b.startMs);
  }

  setSectionChangeListener(listener?: (section: SongBpmSection) => void): void {
    this.onSectionChange = listener;
  }

  get subdivisionsValue(): number {
    return this.subdivisions;
  }

  applySong(song: SongDefinition): void {
    this.bpm = song.bpm;
    this.beatWindowMs = song.beatWindowMs;
    this.offsetMs = song.offsetMs ?? 0;
    this.subdivisions = song.subdivisions ?? 1;
    this.sections = [...(song.sections ?? [])].sort((a, b) => a.startMs - b.startMs);
    this.activeSectionIndex = -1;
    this.tempoMult = 1;
    this.lastBeatIndex = -1;
  }

  setOffsetMs(ms: number, nowMs?: number): void {
    this.offsetMs = ms;
    if (this.running && nowMs != null) {
      this.syncLastBeatIndex(nowMs);
    }
  }

  setSubdivisions(n: number): void {
    this.subdivisions = Math.max(1, n);
  }

  setBeatWindow(ms: number): void {
    this.beatWindowMs = ms;
  }

  setPerfectWindowBonus(ms: number): void {
    this.perfectWindowBonus = ms;
  }

  get bpmValue(): number {
    return this.bpm;
  }

  get effectiveBpm(): number {
    return this.bpm * this.tempoMult;
  }

  get tempoMultValue(): number {
    return this.tempoMult;
  }

  setTempoMult(mult: number, nowMs?: number): void {
    this.tempoMult = Phaser.Math.Clamp(mult, 0.5, 2);
    if (this.running && nowMs !== undefined) {
      this.resyncGrid(nowMs);
    }
  }

  get beatIntervalMs(): number {
    return 60000 / this.effectiveBpm / this.subdivisions;
  }

  get isRunning(): boolean {
    return this.running;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  pause(nowMs: number): void {
    if (this.paused || !this.running) return;
    this.paused = true;
    this.pauseStartedMs = nowMs;
  }

  resume(nowMs: number): void {
    if (!this.paused) return;
    this.accumulatedPauseMs += nowMs - this.pauseStartedMs;
    this.paused = false;
  }

  start(atTimeMs: number, nowMs?: number): void {
    this.startTimeMs = atTimeMs;
    this.running = true;
    this.syncLastBeatIndex(nowMs ?? atTimeMs, true);
  }

  /** Start the grid aligned to live audio playback (used on track transitions). */
  beginFromPlayback(playbackMs: number, nowMs: number): void {
    this.startTimeMs = nowMs - this.offsetMs - playbackMs;
    this.running = true;
    this.paused = false;
    this.accumulatedPauseMs = 0;
    this.syncLastBeatIndex(nowMs, true);
  }

  /** Re-align beat index after grid changes (e.g. rapid fire subdivisions). */
  resyncGrid(nowMs: number, reset = false): void {
    if (!this.running) return;
    this.syncLastBeatIndex(nowMs, reset);
  }

  /** Lock the beat grid to actual audio playback (e.g. after WebAudio startup or track swap). */
  syncToPlayback(playbackMs: number, nowMs: number, resetBeatIndex = true): void {
    if (!this.running) return;
    // When paused, anchor to pause time so elapsed matches frozen grid (delay tweaks in pause menu).
    const anchorMs = this.paused ? this.pauseStartedMs : nowMs;
    // Must include accumulatedPauseMs — otherwise elapsed lags by total pause time (admin, ESC menu).
    this.startTimeMs = anchorMs - this.offsetMs - playbackMs - this.accumulatedPauseMs;
    this.syncLastBeatIndex(anchorMs, resetBeatIndex);
  }

  /** Skip beats already passed — avoids replaying metronome history. */
  private syncLastBeatIndex(nowMs: number, reset = false): void {
    const elapsed = this.getElapsedMs(nowMs);
    const newIndex = Math.floor(elapsed / this.beatIntervalMs) - 1;
    this.lastBeatIndex = reset ? newIndex : Math.max(this.lastBeatIndex, newIndex);
  }

  /** Quarter-note beat index at elapsed time (for grenade cooldowns) */
  getQuarterBeatIndex(nowMs: number): number {
    const elapsed = this.getElapsedMs(nowMs);
    const quarterMs = 60000 / this.effectiveBpm;
    return Math.floor(elapsed / quarterMs);
  }

  /** Beats remaining until grenade is ready (0 = ready). Uses musical elapsed ms so resyncs don't spike the HUD. */
  getGrenadeCooldownRemaining(lastThrowElapsedMs: number, cooldownBeats: number, nowMs: number): number {
    if (lastThrowElapsedMs < 0) return 0;

    const quarterMs = 60000 / this.effectiveBpm;
    const cooldownMs = cooldownBeats * quarterMs;
    const sinceMs = this.getElapsedMs(nowMs) - lastThrowElapsedMs;

    // Grid jumped backward after audio sync — throw is still valid.
    if (sinceMs < 0) return 0;
    if (sinceMs >= cooldownMs) return 0;

    return Math.ceil((cooldownMs - sinceMs) / quarterMs);
  }

  stop(): void {
    this.running = false;
    this.paused = false;
    this.accumulatedPauseMs = 0;
  }

  /** Elapsed ms since rhythm track started (accounting for offset) */
  getElapsedMs(nowMs: number): number {
    if (!this.running) return 0;
    let effectiveNow = nowMs;
    if (this.paused) effectiveNow = this.pauseStartedMs;
    return Math.max(
      0,
      effectiveNow - this.startTimeMs - this.offsetMs - this.accumulatedPauseMs,
    );
  }

  /** Nearest beat index at a given elapsed time */
  getBeatIndexAt(elapsedMs: number): number {
    return Math.round(elapsedMs / this.beatIntervalMs);
  }

  /** Ms until next beat from elapsed time */
  getMsToNextBeat(elapsedMs: number): number {
    const nextBeatTime =
      (Math.floor(elapsedMs / this.beatIntervalMs) + 1) * this.beatIntervalMs;
    return nextBeatTime - elapsedMs;
  }

  /** Progress through current beat cycle [0, 1) */
  getBeatPhase(elapsedMs: number): number {
    return (elapsedMs % this.beatIntervalMs) / this.beatIntervalMs;
  }

  /** Check if an input at `nowMs` lands on the beat grid */
  checkInput(nowMs: number): RhythmCheckResult {
    return this.checkInputAtSubdivisions(nowMs, this.subdivisions);
  }

  /** Rhythm check on an alternate grid — melee uses half-beats (subdivisions = 2). */
  checkInputAtSubdivisions(
    nowMs: number,
    subdivisions: number,
    beatWindowPenaltyMs = 0,
    perfectWindowPenaltyMs = 0,
  ): RhythmCheckResult {
    const elapsed = this.getElapsedMs(nowMs);
    const interval = 60000 / this.effectiveBpm / Math.max(1, subdivisions);
    const nearestBeat = Math.round(elapsed / interval);
    const nearestBeatTime = nearestBeat * interval;
    const deltaMs = Math.abs(elapsed - nearestBeatTime);

    const perfectWindow = Math.max(
      18,
      PERFECT_WINDOW_MS + this.perfectWindowBonus - perfectWindowPenaltyMs,
    );
    const goodWindow = Math.max(45, this.beatWindowMs - beatWindowPenaltyMs);

    if (deltaMs <= perfectWindow) {
      return { result: 'perfect', deltaMs };
    }
    if (deltaMs <= goodWindow) {
      return { result: 'good', deltaMs };
    }
    return { result: 'miss', deltaMs };
  }

  /** Call each frame to emit beat events */
  update(nowMs: number): void {
    if (!this.running || this.paused) return;

    const elapsed = this.getElapsedMs(nowMs);
    this.applySectionAtElapsed(elapsed, nowMs);

    const currentBeat = Math.floor(elapsed / this.beatIntervalMs);

    if (currentBeat > this.lastBeatIndex) {
      const i = this.lastBeatIndex + 1;
      const event: BeatEvent = {
        beatIndex: i,
        timeMs: this.startTimeMs + this.offsetMs + i * this.beatIntervalMs,
        isDownbeat: i % this.subdivisions === 0,
      };
      this.beatListeners.forEach((fn) => fn(event));
      this.lastBeatIndex = i;
    }
  }

  private applySectionAtElapsed(elapsedMs: number, nowMs: number): void {
    if (this.sections.length === 0) return;
    let idx = -1;
    for (let i = 0; i < this.sections.length; i++) {
      if (elapsedMs >= this.sections[i].startMs) idx = i;
      else break;
    }
    if (idx < 0 || idx === this.activeSectionIndex) return;
    this.activeSectionIndex = idx;
    const section = this.sections[idx];
    this.bpm = section.bpm;
    if (section.beatWindowMs != null) this.beatWindowMs = section.beatWindowMs;
    if (section.subdivisions != null) this.subdivisions = Math.max(1, section.subdivisions);
    this.resyncGrid(nowMs);
    this.onSectionChange?.(section);
  }

  onBeat(listener: (event: BeatEvent) => void): void {
    this.beatListeners.push(listener);
  }

  offBeat(listener: (event: BeatEvent) => void): void {
    this.beatListeners = this.beatListeners.filter((fn) => fn !== listener);
  }

  /** Reconfigure nominal song BPM live (for dynamic sections) */
  setBpm(bpm: number): void {
    this.bpm = bpm;
  }
}
