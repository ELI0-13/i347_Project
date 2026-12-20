/** Wall-clock deadline that freezes while gameplay is paused (ESC menu, level-up, admin). */
export class PauseAwareDeadline {
  private deadline = 0;
  private pauseDepth = 0;
  private pauseStartedMs = 0;

  clear(): void {
    this.deadline = 0;
    this.pauseDepth = 0;
    this.pauseStartedMs = 0;
  }

  set(nowMs: number, durationMs: number): void {
    this.deadline = nowMs + durationMs;
  }

  isActive(nowMs: number): boolean {
    return this.deadline > 0 && nowMs < this.deadline;
  }

  remaining(nowMs: number): number {
    if (this.deadline <= 0) return 0;
    return Math.max(0, this.deadline - nowMs);
  }

  pause(nowMs: number): void {
    if (this.deadline <= 0 || nowMs >= this.deadline) return;
    if (this.pauseDepth === 0) {
      this.pauseStartedMs = nowMs;
    }
    this.pauseDepth++;
  }

  resume(nowMs: number): void {
    if (this.pauseDepth <= 0) return;
    this.pauseDepth--;
    if (this.pauseDepth === 0 && this.deadline > 0) {
      this.deadline += nowMs - this.pauseStartedMs;
    }
  }
}
