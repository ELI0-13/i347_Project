import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { loadEnvFile } from './load-env.mjs';

/**
 * Resolve a durable JSON data file path.
 *
 * Priority:
 * 1. Explicit env var (e.g. LEADERBOARD_DATA)
 * 2. FLATLINED_DATA_DIR / ~/.flatlined-data/<fileName>
 *
 * Repo-local `data/<file>` is only used as a one-time migration source.
 * Infomaniak Git deploys replace the app checkout, so scores must not live there.
 *
 * @param {string} root Project root
 * @param {string} envKey e.g. 'LEADERBOARD_DATA'
 * @param {string} fileName e.g. 'leaderboard.json'
 */
export function resolvePersistentDataPath(root, envKey, fileName) {
  loadEnvFile(root);

  const fromEnv = process.env[envKey]?.trim();
  if (fromEnv) {
    return fromEnv;
  }

  const dataDir = process.env.FLATLINED_DATA_DIR?.trim() || join(homedir(), '.flatlined-data');
  const target = join(dataDir, fileName);
  const legacy = join(root, 'data', fileName);

  if (!existsSync(target) && existsSync(legacy)) {
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(legacy, target);
    console.log(`[data] migrated ${legacy} → ${target}`);
  }

  return target;
}
