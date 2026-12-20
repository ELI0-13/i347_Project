import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

let loaded = false;

/**
 * Load `.env` into process.env without overwriting existing variables.
 * @param {string} root
 */
export function loadEnvFile(root) {
  if (loaded) return;
  loaded = true;
  const filePath = join(root, '.env');
  if (!existsSync(filePath)) {
    console.log(`[env] no .env file at ${filePath}`);
    return;
  }
  const text = readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  let applied = 0;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!Object.prototype.hasOwnProperty.call(process.env, key)) {
      process.env[key] = value;
      applied += 1;
    }
  }
  console.log(`[env] loaded ${applied} values from ${filePath}`);
}
