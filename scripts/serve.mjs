import { spawn } from 'node:child_process';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { accountMiddleware, preloadAccountStore } from './account-api.mjs';
import { verifyMailer } from './mailer.mjs';
import { getLeaderboardDataPath, getLeaderboardStore, leaderboardMiddleware } from './leaderboard-api.mjs';
import { attachPvpWebSocket, pvpHttpMiddleware } from './pvp-api.mjs';
import { loadEnvFile } from './load-env.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
loadEnvFile(root);
const dist = join(root, 'dist');
const publicDir = join(root, 'public');
const port = Number(process.env.PORT || 4173);

/** @type {Record<string, string>} */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.xml': 'application/xml',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

function resolveFile(urlPath) {
  const rel = urlPath.replace(/^\//, '');
  for (const base of [dist, publicDir]) {
    const filePath = normalize(join(base, rel));
    if (!filePath.startsWith(base)) continue;
    if (existsSync(filePath) && statSync(filePath).isFile()) return filePath;
  }
  return null;
}

function serveStatic(req, res) {
  let rawPath = decodeURIComponent((req.url ?? '/').split('?')[0]);
  if (rawPath.length > 1 && rawPath.endsWith('/')) {
    rawPath = rawPath.slice(0, -1);
  }
  const urlPath = rawPath === '/' ? '/index.html' : rawPath;
  const filePath = resolveFile(urlPath);

  if (!filePath) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  const type = MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type });
  createReadStream(filePath).pipe(res);
}

function listen() {
  const server = createServer((req, res) => {
    void accountMiddleware(req, res, () => {
      void pvpHttpMiddleware(req, res, () => {
        void leaderboardMiddleware(req, res, () => serveStatic(req, res));
      });
    });
  });
  attachPvpWebSocket(server);
  server.listen(port, '0.0.0.0', () => {
    console.log(`Serving dist/ + public/ fallback on http://0.0.0.0:${port}`);
    console.log(`Account API: /api/account`);
    console.log(`Leaderboard API: /api/leaderboard (live stream: /api/leaderboard/stream)`);
    console.log(`PvP API: /api/pvp/leaderboard`);
    console.log(`Persistent data dir target: ${getLeaderboardDataPath()}`);
    getLeaderboardStore();
    preloadAccountStore();
    void verifyMailer();
  });
}

if (!existsSync(join(dist, 'index.html'))) {
  const listenUrl = `tcp://0.0.0.0:${port}`;
  const child = spawn(
    process.execPath,
    [join(root, 'node_modules/serve/build/main.js'), 'dist', '-l', listenUrl],
    { cwd: root, stdio: 'inherit' },
  );
  child.on('exit', (code) => process.exit(code ?? 1));
} else {
  listen();
}
