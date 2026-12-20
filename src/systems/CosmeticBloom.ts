/** Perfect-streak intensity for cosmetic trails / kill FX (0 = muted, 1 = full bloom). */
export function cosmeticBloomFromStreak(perfectStreak: number): number {
  if (perfectStreak <= 0) return 0;
  // Starts breathing in at 2 perfects, full bloom by 8.
  return Math.max(0, Math.min(1, (perfectStreak - 1) / 7));
}

export function trailSpawnIntervalMs(bloom: number): number {
  return Math.round(Phaser.Math.Linear(72, 28, bloom));
}

export function trailAlphaScale(bloom: number): number {
  return 0.22 + bloom * 0.78;
}

export function trailScaleBoost(bloom: number): number {
  return 0.85 + bloom * 0.45;
}

/** Particle / shard count multiplier for kill cosmetics. */
export function killFxCountScale(bloom: number): number {
  return 0.35 + bloom * 0.65;
}
