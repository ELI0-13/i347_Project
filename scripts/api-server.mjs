// API seule pour les conteneurs. Le jeu est servi par Vite (dev) ou nginx (prod).
import { createServer } from 'node:http';
import { accountMiddleware, preloadAccountStore } from './account-api.mjs';
import { verifyMailer } from './mailer.mjs';
import { getLeaderboardDataPath, getLeaderboardStore, leaderboardMiddleware } from './leaderboard-api.mjs';
import { attachPvpWebSocket, pvpHttpMiddleware } from './pvp-api.mjs';

const port = Number(process.env.PORT || 4173);
const appEnv = process.env.APP_ENV || 'local';
const leaderboardLive = process.env.LEADERBOARD_ENABLED !== 'false';
const adminApi = process.env.ADMIN_API_ENABLED !== 'false';

function sendJson(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

const server = createServer((req, res) => {
  const pathname = (req.url ?? '/').split('?')[0];
  if (pathname === '/api/health') {
    sendJson(res, 200, {
      ok: true,
      env: appEnv,
      leaderboard: leaderboardLive ? 'live' : 'offline',
      adminApi: adminApi ? 'enabled' : 'disabled',
    });
    return;
  }

  void accountMiddleware(req, res, () => {
    void pvpHttpMiddleware(req, res, () => {
      void leaderboardMiddleware(req, res, () => sendJson(res, 404, { error: 'not_found' }));
    });
  });
});

attachPvpWebSocket(server);

server.listen(port, '0.0.0.0', () => {
  console.log(`[api] Flatlined API — env ${appEnv} — port ${port}`);
  console.log(`[api] leaderboard: ${leaderboardLive ? 'LIVE' : 'OFFLINE'}`);
  console.log(`[api] admin routes: ${adminApi ? 'ENABLED' : 'DISABLED'}`);
  console.log(`[api] data: ${getLeaderboardDataPath()}`);
  getLeaderboardStore();
  preloadAccountStore();
  void verifyMailer();
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
