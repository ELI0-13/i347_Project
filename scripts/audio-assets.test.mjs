import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicAudio = join(root, 'public', 'assets', 'audio');
const songsDir = join(root, 'src', 'data', 'songs');

test('built-in song audio files exist under public/assets/audio', () => {
  const missing = [];
  for (const file of readdirSync(songsDir)) {
    if (!file.endsWith('.json')) continue;
    const json = JSON.parse(readFileSync(join(songsDir, file), 'utf8'));
    const rel = String(json.audioFile ?? '').replace(/^assets\/audio\//, '');
    if (!rel) continue;
    if (!existsSync(join(publicAudio, rel))) missing.push(String(json.audioFile));
  }
  assert.deepEqual(missing, []);
});
