import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

function readFlag(fileEnv: Record<string, string>, key: string): string | undefined {
  const fromProcess = process.env[key];
  if (fromProcess !== undefined && fromProcess !== '') return fromProcess;
  const fromFile = fileEnv[key];
  if (fromFile !== undefined && fromFile !== '') return fromFile;
  return undefined;
}

// /env-flags.json pour vérifier dev/prod avec curl
function envFlagsPlugin(flags: { env: string; adminConsole: boolean; testMusic: boolean }): Plugin {
  const body = `${JSON.stringify(flags, null, 2)}\n`;
  return {
    name: 'flatlined-env-flags',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0];
        if (url !== '/env-flags.json') {
          next();
          return;
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(body);
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'env-flags.json', source: body });
    },
  };
}

export default defineConfig(({ mode }) => {
  const fileEnv = loadEnv(mode, rootDir, '');
  const appEnv = readFlag(fileEnv, 'VITE_APP_ENV') ?? (mode === 'production' ? 'prod' : 'dev');
  const adminValue = readFlag(fileEnv, 'VITE_ADMIN_CONSOLE');
  const musicValue = readFlag(fileEnv, 'VITE_INCLUDE_TEST_MUSIC');
  const adminOff = adminValue === 'false';
  const testMusicOff = musicValue === 'false';
  const apiProxyTarget = process.env.API_PROXY_TARGET;
  const usePolling = process.env.WATCH_POLLING === 'true';

  const alias: { find: RegExp; replacement: string }[] = [];
  // Vite remplace seulement le texte qui match, donc on prend tout le chemin
  const wholeModule = (file: string) => new RegExp(String.raw`^.*${file}(?:\.ts)?$`);
  if (adminOff) {
    alias.push(
      {
        find: wholeModule('createAdminConsole\\.enabled'),
        replacement: path.resolve(rootDir, 'src/ui/createAdminConsole.disabled.ts'),
      },
      {
        find: wholeModule('createMenuAdmin\\.enabled'),
        replacement: path.resolve(rootDir, 'src/ui/createMenuAdmin.disabled.ts'),
      },
    );
  }
  if (testMusicOff) {
    alias.push({
      find: wholeModule('bundledExampleImports\\.catalog'),
      replacement: path.resolve(rootDir, 'src/systems/bundledExampleImports.empty.ts'),
    });
  }

  // hors Docker l'API tourne dans Vite. Avec compose.dev elle est dans un autre conteneur.
  const inProcessApi: Plugin = {
    name: 'flatlined-leaderboard-api',
    async configureServer(server) {
      const { accountMiddleware } = await import('./scripts/account-api.mjs');
      const { leaderboardMiddleware } = await import('./scripts/leaderboard-api.mjs');
      const { attachPvpWebSocket, pvpHttpMiddleware } = await import('./scripts/pvp-api.mjs');
      server.middlewares.use((req, res, next) => {
        void accountMiddleware(req, res, () => {
          void pvpHttpMiddleware(req, res, () => {
            void leaderboardMiddleware(req, res, next);
          });
        });
      });
      if (server.httpServer) attachPvpWebSocket(server.httpServer);
    },
  };

  return {
    base: './',
    resolve: { alias },
    server: {
      host: apiProxyTarget ? '0.0.0.0' : undefined,
      port: 5173,
      strictPort: Boolean(apiProxyTarget),
      open: !apiProxyTarget,
      watch: usePolling ? { usePolling: true, interval: 300 } : undefined,
      proxy: apiProxyTarget
        ? { '/api': { target: apiProxyTarget, ws: true, changeOrigin: true } }
        : undefined,
    },
    plugins: [
      envFlagsPlugin({
        env: appEnv,
        adminConsole: !adminOff,
        testMusic: !testMusicOff,
      }),
      ...(apiProxyTarget ? [] : [inProcessApi]),
    ],
    build: {
      outDir: process.env.FLATLINED_DIST_DIR || 'dist',
      assetsDir: 'assets',
    },
  };
});
