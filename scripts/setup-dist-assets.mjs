/**
 * Infomaniak Apache serves dist/ but does NOT follow symlinks into public/.
 * Copy audio/sprites into dist/assets/ (real files, not symlinks).
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'public');
const distDirName = process.env.FLATLINED_DIST_DIR?.trim() || 'dist';
const distDir = join(root, distDirName);
const distAssets = join(distDir, 'assets');
// INCLUDE_TEST_MUSIC=false : on enlève Corgi et Dead Don't Dice (image prod)
const includeTestMusic = process.env.INCLUDE_TEST_MUSIC !== 'false';

const publicAudio = join(publicDir, 'assets', 'audio');
const publicSprites = join(publicDir, 'assets', 'sprites');
const exampleImportsDir = join(root, 'src', 'data', 'example-imports');
const songsDir = join(root, 'src', 'data', 'songs');
const legacyAudio = join(root, 'assets', 'audio');

if (!existsSync(join(publicAudio, 'Gun', 'good_gun.mp3'))) {
  console.error('setup-dist-assets: missing public/assets/audio/Gun/good_gun.mp3');
  process.exit(1);
}

function catalogAudioFiles(dir) {
  if (!existsSync(dir)) return [];
  const items = [];
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.json')) continue;
    const json = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    const audioFile = String(json.audioFile ?? '');
    const rel = audioFile.replace(/^assets\/audio\//, '');
    if (!rel || rel === audioFile) continue;
    items.push({ rel, audioFile });
  }
  return items;
}

function verifyCatalogAudio(dir, baseDir, label) {
  let missing = false;
  for (const { rel, audioFile } of catalogAudioFiles(dir)) {
    if (existsSync(join(baseDir, rel))) continue;
    console.error(`setup-dist-assets: missing ${label}: ${audioFile}`);
    missing = true;
  }
  if (missing) process.exit(1);
}

/** Built-in TBO tracks historically lived in repo-root assets/audio, which Vite/dist do not serve. */
function overlayLegacyBuiltInSongs(destAudio) {
  for (const { rel, audioFile } of catalogAudioFiles(songsDir)) {
    const dest = join(destAudio, rel);
    if (existsSync(dest)) continue;
    const src = join(legacyAudio, rel);
    if (!existsSync(src)) continue;
    mkdirSync(dirname(dest), { recursive: true });
    cpSync(src, dest);
    console.log(`setup-dist-assets: copied legacy ${audioFile} → ${destAudio}`);
  }
}

overlayLegacyBuiltInSongs(publicAudio);
if (includeTestMusic) {
  verifyCatalogAudio(exampleImportsDir, publicAudio, 'example import audio');
}
verifyCatalogAudio(songsDir, publicAudio, 'built-in song audio');

mkdirSync(distAssets, { recursive: true });

function copyPublicAssetDir(src, dest, label) {
  if (!existsSync(src)) {
    console.error(`setup-dist-assets: missing public/assets/${label} — cannot copy to dist`);
    process.exit(1);
  }
  rmSync(dest, { recursive: true, force: true });
  cpSync(src, dest, { recursive: true });
}

copyPublicAssetDir(publicAudio, join(distAssets, 'audio'), 'audio');
copyPublicAssetDir(publicSprites, join(distAssets, 'sprites'), 'sprites');
overlayLegacyBuiltInSongs(join(distAssets, 'audio'));

if (!includeTestMusic) {
  const destAudio = join(distAssets, 'audio');
  let removed = 0;
  for (const { rel } of catalogAudioFiles(exampleImportsDir)) {
    const target = join(destAudio, rel);
    if (!existsSync(target)) continue;
    rmSync(target);
    removed += 1;
    console.log(`setup-dist-assets: stripped test music ${rel}`);
  }
  console.log(`setup-dist-assets: test music excluded from ${distDirName} (${removed} files)`);
}

const gunSfx = join(distAssets, 'audio', 'Gun', 'good_gun.mp3');
if (!existsSync(gunSfx)) {
  console.error('setup-dist-assets: dist/assets/audio/Gun/good_gun.mp3 missing after copy');
  process.exit(1);
}

if (includeTestMusic) {
  verifyCatalogAudio(exampleImportsDir, join(distAssets, 'audio'), 'example import not copied to dist');
}
verifyCatalogAudio(songsDir, join(distAssets, 'audio'), 'built-in song not copied to dist');

console.log(`Copied public/assets/audio + sprites → ${distDirName}/assets/ (real files for Apache)`);
