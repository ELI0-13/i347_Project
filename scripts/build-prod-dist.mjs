// Build prod dans dist-prod/ avec docker/env.production (console off, musiques de test off).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = join(root, 'docker', 'env.production');

function parseEnvFile(filePath) {
  const values = {};
  if (!existsSync(filePath)) {
    console.error(`build-prod-dist: missing ${filePath}`);
    process.exit(1);
  }
  for (const rawLine of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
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
    values[key] = value;
  }
  return values;
}

const env = {
  ...process.env,
  ...parseEnvFile(envFile),
  FLATLINED_DIST_DIR: 'dist-prod',
};

rmSync(join(root, 'dist-prod'), { recursive: true, force: true });

function run(command, args) {
  // sous Windows, npx a besoin de shell:true
  const useShell = process.platform === 'win32' && !/[\\/]/.test(command) && !command.includes(' ');
  const result = spawnSync(command, args, {
    cwd: root,
    env,
    stdio: 'inherit',
    shell: useShell,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run('npx', ['tsc', '-p', 'tsconfig.json']);
run('npx', ['vite', 'build']);
run('node', ['scripts/setup-dist-assets.mjs']);

console.log('build-prod-dist: dist-prod/ ready (no test music, admin console off)');
