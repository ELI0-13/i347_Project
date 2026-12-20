import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { resolvePersistentDataPath } from './resolve-data-path.mjs';

test('env override wins over default persistent dir', () => {
  const root = mkdtempSync(join(tmpdir(), 'flatlined-root-'));
  const override = join(root, 'custom-leaderboard.json');
  process.env.LEADERBOARD_DATA = override;
  delete process.env.FLATLINED_DATA_DIR;

  const path = resolvePersistentDataPath(root, 'LEADERBOARD_DATA', 'leaderboard.json');
  assert.equal(path, override);

  delete process.env.LEADERBOARD_DATA;
});

test('migrates legacy repo data file into persistent dir once', () => {
  const root = mkdtempSync(join(tmpdir(), 'flatlined-root-'));
  const dataDir = mkdtempSync(join(tmpdir(), 'flatlined-persist-'));
  mkdirSync(join(root, 'data'), { recursive: true });
  writeFileSync(join(root, 'data', 'leaderboard.json'), '{"boards":{"ok":true}}');

  delete process.env.LEADERBOARD_DATA;
  process.env.FLATLINED_DATA_DIR = dataDir;

  const path = resolvePersistentDataPath(root, 'LEADERBOARD_DATA', 'leaderboard.json');
  assert.equal(path, join(dataDir, 'leaderboard.json'));
  assert.equal(readFileSync(path, 'utf8'), '{"boards":{"ok":true}}');

  delete process.env.FLATLINED_DATA_DIR;
});
