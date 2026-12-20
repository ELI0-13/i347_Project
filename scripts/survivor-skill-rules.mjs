import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Max fractional coins a client may add on one register/save. */
export const MAX_COIN_GAIN = 80;

const CONFIG_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'src',
  'config',
  'SurvivorSkillTreeConfig.ts',
);

/**
 * @typedef {{ id: string, cost: number, requires: string[] }} SkillRule
 */

/** @type {Map<string, SkillRule> | null} */
let catalog = null;

/**
 * @param {string} text
 * @returns {SkillRule[]}
 */
export function parseSkillRulesFromConfig(text) {
  const nodes = [];
  const re =
    /\{\s*id: '([a-z0-9_]+)',\s*tree: '[a-z]+',[\s\S]*?cost: (\d+),[\s\S]*?requires: \[([^\]]*)\]/g;
  let match;
  while ((match = re.exec(text))) {
    const requires = [...match[3].matchAll(/'([a-z0-9_]+)'/g)].map((item) => item[1]);
    nodes.push({
      id: match[1],
      cost: Number(match[2]),
      requires,
    });
  }
  return nodes;
}

function loadCatalog() {
  if (catalog) return catalog;
  catalog = new Map();
  try {
    const text = readFileSync(CONFIG_PATH, 'utf8');
    for (const node of parseSkillRulesFromConfig(text)) {
      catalog.set(node.id, node);
    }
  } catch (err) {
    console.error(
      '[account] failed to load skill tree rules; progress saves will not grant unlocks',
      err instanceof Error ? err.message : err,
    );
  }
  return catalog;
}

/**
 * @param {unknown} progress
 */
export function emptyProgress() {
  return { fractionalCoins: 0, coinsSpent: 0, unlocked: [] };
}

/**
 * @param {unknown} progress
 */
export function normalizeProgressShape(progress) {
  if (!progress || typeof progress !== 'object') return emptyProgress();
  const raw = /** @type {{ fractionalCoins?: unknown, coinsSpent?: unknown, unlocked?: unknown }} */ (
    progress
  );
  const rules = loadCatalog();
  const seen = new Set();
  const unlocked = Array.isArray(raw.unlocked)
    ? raw.unlocked.filter((id) => {
        if (typeof id !== 'string' || !rules.has(id) || seen.has(id)) return false;
        seen.add(id);
        return true;
      })
    : [];
  const fractionalCoins = Number(raw.fractionalCoins);
  const coinsSpent = Number(raw.coinsSpent);
  return {
    fractionalCoins: Number.isFinite(fractionalCoins) ? Math.max(0, fractionalCoins) : 0,
    coinsSpent: Number.isFinite(coinsSpent) ? Math.max(0, Math.floor(coinsSpent)) : 0,
    unlocked,
  };
}

/**
 * Merge a client snapshot onto the last trusted server snapshot.
 * Unknown skills, skipped prerequisites, unpaid unlocks, and huge coin dumps are dropped.
 *
 * @param {unknown} previous
 * @param {unknown} incoming
 */
export function applyTrustedProgress(previous, incoming) {
  const rules = loadCatalog();
  const prev = normalizeProgressShape(previous);
  const want = normalizeProgressShape(incoming);

  const fractionalCoins =
    prev.fractionalCoins + Math.min(MAX_COIN_GAIN, Math.max(0, want.fractionalCoins - prev.fractionalCoins));

  const unlocked = [...prev.unlocked];
  const have = new Set(unlocked);
  let coinsSpent = prev.coinsSpent;
  const wanted = new Set(want.unlocked);

  let added = true;
  while (added) {
    added = false;
    for (const id of wanted) {
      if (have.has(id)) continue;
      const node = rules.get(id);
      if (!node) continue;
      if (!node.requires.every((req) => have.has(req))) continue;
      const spendable = Math.floor(fractionalCoins + 1e-6) - coinsSpent;
      if (spendable < node.cost) continue;
      unlocked.push(id);
      have.add(id);
      coinsSpent += node.cost;
      added = true;
    }
  }

  return { fractionalCoins, coinsSpent, unlocked };
}

export function skillRuleCount() {
  return loadCatalog().size;
}
