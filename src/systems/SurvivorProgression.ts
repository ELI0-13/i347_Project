/** XP orbs and player level curve for survivor mode. */
export class SurvivorProgression {
  level = 1;
  xp = 0;
  xpToNext = 8;
  totalXp = 0;

  reset(): void {
    this.level = 1;
    this.xp = 0;
    this.xpToNext = 8;
    this.totalXp = 0;
  }

  /** @returns number of levels gained */
  addXp(amount: number): number {
    this.xp += amount;
    this.totalXp += amount;
    let levelsGained = 0;
    while (this.xp >= this.xpToNext) {
      this.xp -= this.xpToNext;
      this.level++;
      levelsGained++;
      this.xpToNext = Math.floor(10 + this.level * 9 + this.level ** 1.45 * 2.5);
    }
    return levelsGained;
  }

  get progress(): number {
    return Phaser.Math.Clamp(this.xp / this.xpToNext, 0, 1);
  }
}

export function xpForEnemyType(type: string): number {
  switch (type) {
    case 'tank': return 8;
    case 'shooter': return 4;
    case 'runner': return 3;
    case 'mortar_handler': return 12;
    case 'ceo': return 20;
    case 'vehicle': return 16;
    case 'chase': return 2;
    case 'patrol': return 2;
    default: return 2;
  }
}
