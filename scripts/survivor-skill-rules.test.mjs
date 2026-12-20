import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { AccountStore } from './account-store.mjs';
import {
  applyTrustedProgress,
  emptyProgress,
  MAX_COIN_GAIN,
  parseSkillRulesFromConfig,
  skillRuleCount,
} from './survivor-skill-rules.mjs';

const configPath = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'src',
  'config',
  'SurvivorSkillTreeConfig.ts',
);

test('skill rules catalog matches the TypeScript config', () => {
  const parsed = parseSkillRulesFromConfig(readFileSync(configPath, 'utf8'));
  assert.equal(parsed.length, 47);
  assert.equal(skillRuleCount(), 47);
  assert.deepEqual(
    parsed.find((node) => node.id === 'scholar'),
    { id: 'scholar', cost: 2, requires: ['vitals'] },
  );
  assert.deepEqual(
    parsed.find((node) => node.id === 'core_deflect'),
    { id: 'core_deflect', cost: 5, requires: ['core_blade'] },
  );
  assert.deepEqual(
    parsed.find((node) => node.id === 'fort_aegis'),
    { id: 'fort_aegis', cost: 8, requires: ['fort_immortal'] },
  );
});

test('rejects unknown skills and skipped prerequisites', () => {
  const applied = applyTrustedProgress(emptyProgress(), {
    fractionalCoins: 50,
    coinsSpent: 2,
    unlocked: ['not_a_skill', 'scholar'],
  });
  assert.ok(!applied.unlocked.includes('not_a_skill'));
  assert.ok(!applied.unlocked.includes('scholar'));
  assert.ok(applied.fractionalCoins <= MAX_COIN_GAIN);
});

test('allows a legal unlock chain paid with earned coins', () => {
  const applied = applyTrustedProgress(emptyProgress(), {
    fractionalCoins: 3,
    coinsSpent: 3,
    unlocked: ['vitals', 'scholar'],
  });
  assert.deepEqual(applied.unlocked.sort(), ['scholar', 'vitals'].sort());
  assert.equal(applied.coinsSpent, 3);
  assert.equal(applied.fractionalCoins, 3);
});

test('clamps huge coin dumps and does not grant the full tree', () => {
  const rules = parseSkillRulesFromConfig(readFileSync(configPath, 'utf8'));
  const costById = new Map(rules.map((node) => [node.id, node.cost]));
  const applied = applyTrustedProgress(emptyProgress(), {
    fractionalCoins: 1_000_000,
    coinsSpent: 1_000_000,
    unlocked: rules.map((node) => node.id),
  });
  assert.equal(applied.fractionalCoins, MAX_COIN_GAIN);
  assert.ok(applied.unlocked.length < 44);
  const spent = applied.unlocked.reduce((sum, id) => sum + (costById.get(id) ?? 0), 0);
  assert.equal(applied.coinsSpent, spent);
});

test('saveProgress merges onto the stored snapshot instead of replacing it', async () => {
  const store = new AccountStore(join(mkdtempSync(join(tmpdir(), 'flatlined-prog-')), 'accounts.json'));
  const created = await store.createUser({
    username: 'playerone',
    email: 'one@example.com',
    password: 'password1',
    playerId: 'player-one',
    survivorProgress: { fractionalCoins: 3, coinsSpent: 1, unlocked: ['vitals'] },
  });
  assert.equal(created.ok, true);
  await store.saveProgress(created.user, {
    fractionalCoins: 1_000_000,
    coinsSpent: 0,
    unlocked: ['mastery'],
  });
  const saved = created.user.survivorProgress;
  assert.ok(saved.unlocked.includes('vitals'));
  assert.ok(!saved.unlocked.includes('mastery'));
  assert.ok(saved.fractionalCoins <= 3 + MAX_COIN_GAIN);
  assert.ok(saved.fractionalCoins >= 3);
});
