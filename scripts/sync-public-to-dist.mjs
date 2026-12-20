/**
 * Merge public/ static files into dist/ so Node (`npm start`) can serve them.
 * Infomaniak often has assets in public/ but serves dist/ only.
 * Also links site-root assets/ → dist/assets/ for Apache static layers.
 */
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  rmSync,
  symlinkSync,
  unlinkSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'public');
const distDir = join(root, 'dist');

function mergeCopy(src, dest) {
  if (!existsSync(src)) return;
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    const srcPath = join(src, entry.name);
    const destPath = join(dest, entry.name);
    if (entry.isDirectory()) {
      mergeCopy(srcPath, destPath);
      continue;
    }
    try {
      cpSync(srcPath, destPath, { force: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`sync-public-to-dist: skip ${destPath} (${message})`);
    }
  }
}

function removePath(path) {
  if (!existsSync(path)) return;
  if (lstatSync(path).isSymbolicLink()) unlinkSync(path);
  else rmSync(path, { recursive: true, force: true });
}

function linkDir(src, dest) {
  if (!existsSync(src)) return;
  removePath(dest);
  try {
    symlinkSync(src, dest, process.platform === 'win32' ? 'junction' : 'dir');
    console.log(`Linked ${dest} → ${src}`);
  } catch {
    mergeCopy(src, dest);
    console.log(`Copied ${src} → ${dest} (symlink unavailable)`);
  }
}

if (!existsSync(publicDir)) {
  console.warn('sync-public-to-dist: public/ not found — skipping');
  process.exit(0);
}

if (!existsSync(distDir)) {
  mkdirSync(distDir, { recursive: true });
}

mergeCopy(join(publicDir, 'assets'), join(distDir, 'assets'));

for (const name of ['favicon.png', 'favicon.svg', '.htaccess']) {
  const src = join(publicDir, name);
  if (existsSync(src)) {
    try {
      cpSync(src, join(distDir, name), { force: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`sync-public-to-dist: skip ${name} (${message})`);
    }
  }
}

const gunSfx = join(distDir, 'assets', 'audio', 'Gun', 'good_gun.mp3');
if (!existsSync(gunSfx)) {
  console.error('sync-public-to-dist: missing dist/assets/audio/Gun/good_gun.mp3 after sync');
  process.exit(1);
}

// Infomaniak Apache may serve site root while Node serves dist/ — expose assets at both paths.
linkDir(join(distDir, 'assets'), join(root, 'assets'));

const rootIndex = join(root, 'index.html');
const distIndex = join(distDir, 'index.html');
if (existsSync(distIndex) && !existsSync(rootIndex)) {
  try {
    symlinkSync(distIndex, rootIndex);
    console.log(`Linked ${rootIndex} → ${distIndex}`);
  } catch {
  }
}

console.log('Synced public/ static files → dist/');
