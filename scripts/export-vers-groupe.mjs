/**
 * Copie ce dépôt (branche conteneurisée) dans un clone de
 * https://github.com/ELI0-13/i347_Project
 *
 * Usage :
 *   node scripts/export-vers-groupe.mjs /chemin/vers/i347_Project
 *
 * Le README français du module devient README.md à l'arrivée.
 * L'ancien README du jeu est conservé dans docs/README-jeu.md.
 */
import { cpSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dest = process.argv[2];

if (!dest) {
  console.error('Usage: node scripts/export-vers-groupe.mjs <dossier-i347_Project>');
  process.exit(1);
}

const destRoot = dest.startsWith('/') || /^[A-Za-z]:[\\/]/.test(dest) ? dest : join(process.cwd(), dest);
if (!existsSync(destRoot) || !statSync(destRoot).isDirectory()) {
  console.error(`Dossier introuvable : ${destRoot}`);
  console.error('Clonez d\'abord https://github.com/ELI0-13/i347_Project puis relancez.');
  process.exit(1);
}

const skipTop = new Set(['.git', 'node_modules', 'dist', 'dist-prod', 'assets', '.vscode']);

function shouldCopy(src) {
  const rel = relative(root, src).replaceAll('\\', '/');
  if (!rel) return true;
  const top = rel.split('/')[0];
  if (skipTop.has(top)) return false;
  if (rel === '.env' || rel === 'body.txt') return false;
  return true;
}

mkdirSync(destRoot, { recursive: true });
cpSync(root, destRoot, { recursive: true, filter: shouldCopy });

const jeuReadme = join(destRoot, 'docs', 'README-jeu.md');
mkdirSync(dirname(jeuReadme), { recursive: true });
cpSync(join(destRoot, 'README.md'), jeuReadme);
cpSync(join(root, 'README.m347.md'), join(destRoot, 'README.md'));
rmSync(join(destRoot, 'dockerfile'), { force: true });

console.log(`Copié vers ${destRoot}`);
console.log('README.md = guide du module (français). Ancien README du jeu : docs/README-jeu.md');
console.log('Ensuite, dans ce dossier :');
console.log('  npm ci');
console.log('  npm run build:prod-dist');
console.log('  docker compose -f compose.dev.yaml up --build');
console.log('  docker compose -f compose.prod.yaml up -d --build');
