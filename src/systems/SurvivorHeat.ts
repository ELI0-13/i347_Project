import { getUnlockedSurvivorSkills, getCoinsSpent } from './SurvivorSkillTreeStore';

/**
 * Heat rises with meta investment so maxed skill trees face fairer Survive pressure.
 * Heat 0 = fresh account; ~1.0 ≈ deep tree.
 */
export interface SurvivorHeatSnapshot {
  /** 0–1+ normalized investment */
  heat: number;
  enemyHealthMult: number;
  spawnIntervalMult: number;
  waveIntensityMult: number;
  eliteChanceBonus: number;
  label: string;
}

const EMPTY: SurvivorHeatSnapshot = {
  heat: 0,
  enemyHealthMult: 1,
  spawnIntervalMult: 1,
  waveIntensityMult: 1,
  eliteChanceBonus: 0,
  label: '',
};

/** Soft curve — noticeable after ~8–10 nodes, strong near full tree. */
export function computeSurvivorHeat(
  unlockedCount = getUnlockedSurvivorSkills().length,
  coinsSpent = getCoinsSpent(),
): SurvivorHeatSnapshot {
  const nodeHeat = Math.min(1.15, unlockedCount / 28);
  const spendHeat = Math.min(0.85, coinsSpent / 55);
  const heat = Math.min(1.4, nodeHeat * 0.65 + spendHeat * 0.55);

  if (heat < 0.12) return { ...EMPTY };

  const enemyHealthMult = 1 + heat * 0.55;
  const spawnIntervalMult = Math.max(0.62, 1 - heat * 0.28);
  const waveIntensityMult = 1 + heat * 0.4;
  const eliteChanceBonus = heat * 0.35;

  let label = 'HEAT';
  if (heat >= 1.0) label = 'HEAT III';
  else if (heat >= 0.55) label = 'HEAT II';
  else if (heat >= 0.25) label = 'HEAT I';

  return {
    heat,
    enemyHealthMult,
    spawnIntervalMult,
    waveIntensityMult,
    eliteChanceBonus,
    label,
  };
}
