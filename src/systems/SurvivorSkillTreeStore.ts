import {
  computeRunCoinDeposit,
  getSurvivorSkillNode,
  SURVIVOR_SKILL_NODES,
  type SurvivorSkillId,
} from '../config/SurvivorSkillTreeConfig';
import { getSurvivorXpMult } from '../core/DifficultyConfig';
import type { GameSettings } from '../core/GameSettings';

const STORAGE_KEY = 'beatdown_survivor_skill_tree_v1';

export interface CoinProgressSegment {
  /** Fill amount at segment start (0–1). */
  from: number;
  /** Fill amount at segment end (0–1; 1 completes a coin). */
  to: number;
  /** True when this segment fills the bar to bank a whole coin. */
  completesCoin: boolean;
}

const COIN_EPS = 1e-6;

export interface SurvivorSkillTreeState {
  fractionalCoins: number;
  coinsSpent: number;
  unlocked: SurvivorSkillId[];
}

let applyingRemote = false;
const changeListeners = new Set<() => void>();

function defaultState(): SurvivorSkillTreeState {
  return { fractionalCoins: 0, coinsSpent: 0, unlocked: [] };
}

function loadState(): SurvivorSkillTreeState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw) as Partial<SurvivorSkillTreeState>;
    const unlocked = Array.isArray(parsed.unlocked)
      ? parsed.unlocked.filter((id): id is SurvivorSkillId =>
          SURVIVOR_SKILL_NODES.some((n) => n.id === id),
        )
      : [];
    return {
      fractionalCoins: typeof parsed.fractionalCoins === 'number' ? parsed.fractionalCoins : 0,
      coinsSpent: typeof parsed.coinsSpent === 'number' ? Math.max(0, parsed.coinsSpent) : 0,
      unlocked,
    };
  } catch {
    return defaultState();
  }
}

function saveState(state: SurvivorSkillTreeState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (!applyingRemote) {
    for (const listener of changeListeners) listener();
  }
}

export function subscribeSurvivorSkillTree(listener: () => void): () => void {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

export function replaceSurvivorSkillTreeState(state: SurvivorSkillTreeState): void {
  applyingRemote = true;
  saveState({
    fractionalCoins: typeof state.fractionalCoins === 'number' ? state.fractionalCoins : 0,
    coinsSpent: typeof state.coinsSpent === 'number' ? Math.max(0, state.coinsSpent) : 0,
    unlocked: Array.isArray(state.unlocked)
      ? state.unlocked.filter((id): id is SurvivorSkillId =>
          SURVIVOR_SKILL_NODES.some((n) => n.id === id),
        )
      : [],
  });
  applyingRemote = false;
}

export function resetSurvivorSkillTreeState(): void {
  replaceSurvivorSkillTreeState(defaultState());
}

export function getSurvivorSkillTreeState(): SurvivorSkillTreeState {
  return loadState();
}

/** Whole coins available to spend (fractional bank floored minus spent). */
export function getSpendableSkillCoins(): number {
  const state = loadState();
  return Math.max(0, Math.floor(state.fractionalCoins) - state.coinsSpent);
}

/** Total fractional coin bank (includes progress toward the next whole coin). */
export function getFractionalSkillCoins(): number {
  return loadState().fractionalCoins;
}

/** Progress within the current partial coin (0 = just banked a coin, →1 = next coin). */
export function getSkillCoinPartialProgress(fractionalCoins?: number): number {
  const total = fractionalCoins ?? loadState().fractionalCoins;
  if (total <= COIN_EPS) return 0;
  const partial = total - Math.floor(total);
  return partial < COIN_EPS ? 0 : partial;
}

/** Segments for animating a run deposit across one or more whole-coin thresholds. */
export function buildCoinProgressSegments(
  fractionalBefore: number,
  deposit: number,
): CoinProgressSegment[] {
  if (deposit <= COIN_EPS) {
    const partial = getSkillCoinPartialProgress(fractionalBefore);
    return [{ from: partial, to: partial, completesCoin: false }];
  }

  const segments: CoinProgressSegment[] = [];
  let pos = fractionalBefore;
  const end = fractionalBefore + deposit;

  while (pos < end - COIN_EPS) {
    const partial = getSkillCoinPartialProgress(pos);
    const room = 1 - partial;
    const remaining = end - pos;

    if (remaining <= room + COIN_EPS) {
      const completesCoin = remaining >= room - COIN_EPS;
      segments.push({
        from: partial,
        to: completesCoin ? 1 : partial + remaining,
        completesCoin,
      });
      break;
    }

    segments.push({ from: partial, to: 1, completesCoin: true });
    pos = Math.floor(pos) + 1;
  }

  return segments;
}

export function previewRunCoinDeposit(finalLevel: number, settings?: GameSettings): number {
  return computeRunCoinDeposit(finalLevel, getSurvivorXpMult(settings));
}

export function isSurvivorSkillUnlocked(id: SurvivorSkillId): boolean {
  return loadState().unlocked.includes(id);
}

export function getUnlockedSurvivorSkills(): SurvivorSkillId[] {
  return [...loadState().unlocked];
}

export function getCoinsSpent(): number {
  return loadState().coinsSpent;
}

export function canUnlockSurvivorSkill(id: SurvivorSkillId): boolean {
  if (isSurvivorSkillUnlocked(id)) return false;
  const node = getSurvivorSkillNode(id);
  if (getSpendableSkillCoins() < node.cost) return false;
  return node.requires.every((req) => isSurvivorSkillUnlocked(req));
}

export type SkillUnlockResult = 'unlocked' | 'already' | 'insufficient' | 'blocked';

export function tryUnlockSurvivorSkill(id: SurvivorSkillId): SkillUnlockResult {
  if (isSurvivorSkillUnlocked(id)) return 'already';
  const node = getSurvivorSkillNode(id);
  if (!node.requires.every((req) => isSurvivorSkillUnlocked(req))) return 'blocked';
  if (getSpendableSkillCoins() < node.cost) return 'insufficient';

  const state = loadState();
  state.coinsSpent += node.cost;
  state.unlocked.push(id);
  saveState(state);
  return 'unlocked';
}

export function depositSurvivorRunCoins(finalLevel: number, settings?: GameSettings): number {
  const deposit = computeRunCoinDeposit(finalLevel, getSurvivorXpMult(settings));
  if (deposit <= 0) return 0;
  const state = loadState();
  state.fractionalCoins += deposit;
  saveState(state);
  return deposit;
}

/** Cheat / debug — add whole skill coins to the bank. */
export function grantSkillCoins(amount: number): number {
  if (amount <= 0) return getSpendableSkillCoins();
  const state = loadState();
  state.fractionalCoins += amount;
  saveState(state);
  return getSpendableSkillCoins();
}
