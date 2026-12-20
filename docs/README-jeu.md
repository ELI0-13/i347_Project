# BEATDOWN — Rhythm Shooter

Conteneurisation (module 347) : voir [README.m347.md](README.m347.md) et [docs/DEMARCHES.md](docs/DEMARCHES.md).

A top-down shooter inspired by **Hotline Miami**, where you can **only shoot on the beat**. Built with **TypeScript + Phaser 3** for precise rhythm timing and a modular content pipeline.

## Quick Start

```bash
npm install
npm run dev
```

Open the URL shown in the terminal (default `http://localhost:5173`).

## Controls

| Input | Action |
|-------|--------|
| **WASD / Arrows** | Move |
| **Mouse** | Aim |
| **Left Click** | Shoot (on-beat only) |
| **↑↓** | Select level (menu) |
| **Enter / Space** | Start level |
| **Esc** | Return to menu |

## Rhythm System

- Each level is tied to a **song** with a defined **BPM**.
- Shots only fire when your click lands within the beat window.
- **PERFECT** — dead center on the beat (bright bullet, full effect)
- **GOOD** — within tolerance (normal shot)
- **OFF BEAT** — no shot, screen shake penalty

The beat bar at the bottom pulses with the music. Higher BPM = tighter windows.

## Adding a New Song

1. Drop your audio file in `public/assets/audio/` (e.g. `my-track.mp3`).
2. Create `src/data/songs/my-track.json`:

```json
{
  "id": "my-track",
  "name": "My Track",
  "bpm": 128,
  "audioFile": "assets/audio/my-track.mp3",
  "beatWindowMs": 80,
  "offsetMs": 0,
  "subdivisions": 1
}
```

3. Register it in `src/systems/SongRegistry.ts`:

```ts
import myTrack from '../data/songs/my-track.json';
// add to SONGS array
```

| Field | Description |
|-------|-------------|
| `bpm` | Beats per minute |
| `beatWindowMs` | How far off-beat a click can be and still count |
| `offsetMs` | Delay before first beat (sync fix) |
| `subdivisions` | `1` = quarter notes, `2` = eighth notes |

> **No audio file?** The game falls back to a procedural metronome click at the configured BPM.

## Adding a New Level

1. Create `src/data/levels/level_XX.json`:

```json
{
  "id": "level_04",
  "name": "My Level",
  "songId": "my-track",
  "width": 640,
  "height": 480,
  "tileSize": 32,
  "playerSpawn": { "x": 80, "y": 240 },
  "enemies": [
    { "x": 400, "y": 200, "type": "guard" }
  ],
  "map": [
    [1,1,1,1],
    [1,0,0,1],
    [1,0,0,1],
    [1,1,1,1]
  ]
}
```

2. Register in `src/systems/LevelLoader.ts`.

**Map format:** `0` = floor, `1` = wall. Each cell is `tileSize` pixels.

**Enemy types:** `guard` (idle until spotted), `patrol` (follows path), `chase` (always aggressive).

## Project Structure

```
src/
├── core/
│   ├── BeatSystem.ts      # BPM grid, input timing
│   ├── RhythmGate.ts      # Visual beat feedback
│   └── AudioManager.ts    # Music + metronome fallback
├── entities/
│   ├── Player.ts          # Movement + rhythm-gated shooting
│   ├── Enemy.ts           # AI behaviors
│   └── Bullet.ts
├── systems/
│   ├── SongRegistry.ts    # Modular song catalog
│   └── LevelLoader.ts     # Modular level catalog
├── data/
│   ├── songs/             # JSON song definitions
│   └── levels/            # JSON level layouts
└── scenes/
    ├── BootScene.ts
    ├── MenuScene.ts
    └── GameScene.ts
```

## Build for Production

```bash
npm run build
npm run preview
```

Output goes to `dist/`.

To serve the production build locally (same as hosting):

```bash
npm run build
npm start
```

Leaderboard API and live updates are included in `npm start` (and in `npm run dev`). Scores persist under `~/.flatlined-data/` by default (see below).

## Global leaderboard (self-hosted)

Survivor and Roguelike runs submit scores to your own Node server when a run ends. The main menu shows a **live** top-runs panel (Server-Sent Events) that updates whenever anyone posts a new score.

| Endpoint | Purpose |
|----------|---------|
| `GET /api/leaderboard?mode=survivor&difficulty=medium` | Top scores for a board |
| `POST /api/leaderboard` | Submit a run (JSON body) |
| `GET /api/leaderboard/stream?...` | Live SSE feed for a board |
| `GET /api/leaderboard/health` | Health check |

**Boards:** `survivor:newbie|easy|medium|hard` (ranked by survival time, then kills, then level) and `roguelike:all` (kills, then chunks explored).

**Player name:** Settings → Gameplay → **LEADERBOARD NAME** (stored in the browser; one best score per player per board).

**Data files (default):** `~/.flatlined-data/leaderboard.json`, `accounts.json`, and `duel-stats.json` — **outside** the git checkout so Infomaniak Git deploys do not wipe scores.

Override with `FLATLINED_DATA_DIR`, or per-file with `LEADERBOARD_DATA` / `ACCOUNT_DATA` / `DUEL_STATS_DATA`. On first start, any legacy `data/*.json` still inside the repo is copied into the persistent folder once.

On Infomaniak Node, use `npm start` — **not** plain static hosting — so the API and SSE stream run on the same origin as the game. After deploying this persistence change, **restart the Node app once** and check logs for `[leaderboard] data file: ...` pointing at `~/.flatlined-data/` (or your override).

## Deploy (Infomaniak Node / similar)

Production uses a **Node static server** (`scripts/serve.mjs`) that serves `dist/` **and** the leaderboard API from the same port. After `npm run build`, runtime needs Node — not Apache-only static hosting — for shared scores.

### Infomaniak Node app settings

| Setting | Value |
|---------|--------|
| **Build command** | `npm install && npm run build` |
| **Start command** | `npm start` |

Import the repo from GitHub; do **not** commit `node_modules` or `dist`.

Infomaniak Apache serves **`dist/`** and **does not follow symlinks** into `public/`. `setup-dist-assets.mjs` **copies** audio/sprites into `dist/assets/` on every build/start.

After `git pull` on SSH:

```bash
cd ~/sites/flatlined.theblueone.ch
rm -rf dist/assets/audio dist/assets/sprites
cp -r public/assets/audio dist/assets/audio
cp -r public/assets/sprites dist/assets/sprites
ls -la dist/assets/audio/Gun/good_gun.mp3
```

If the site uses **Cloudflare**, purge cache (Caching → Purge Everything) — a cached HTML response for the MP3 URL can persist after the fix.

Test: `https://your-domain/assets/audio/Gun/good_gun.mp3` → **audio/mpeg**, not HTML.

The `start` script serves `dist/` on port **4173** by default (or Infomaniak’s **`PORT`**) and exposes `/api/leaderboard` on the same host.

### Alternative: static hosting

If your Infomaniak plan includes ordinary web hosting (no Node), you can skip Node entirely:

1. Run `npm run build` locally or in CI.
2. Upload the contents of **`dist/`** to the site root (via FTP or file manager).

`vite.config.ts` uses `base: './'`, so relative asset paths work in subfolders too.

### Troubleshooting: “Unable to decode audio data” / image load failures

These errors almost always mean the browser received **HTML** (a 404 page or SPA fallback) instead of the real file — not that the audio is corrupt.

1. Open DevTools → **Network**, reload, and click a failing URL (e.g. `assets/audio/Gun/good_gun.mp3`).
   - **404** or **Content-Type: text/html** → assets are missing or the path is wrong on the server.
2. Deploy the **entire** `dist/` folder (not just `index.html` and the hashed JS file). You need `dist/assets/audio/`, `dist/assets/sprites/`, etc.
3. If using Infomaniak Node: build `npm install && npm run build`, start `npm start`. The app serves **`dist/`**; `prestart` syncs `public/assets` into `dist/assets` and links site-root `assets/` for Apache. On SSH after `git pull`:

```bash
cd ~/sites/flatlined.theblueone.ch
node scripts/sync-public-to-dist.mjs
ls -la assets/audio/Gun/good_gun.mp3    # or dist/assets/audio/Gun/good_gun.mp3
```

Then **restart the Node app** in Infomaniak. Test the MP3 URL — it must return `audio/mpeg`, not `text/html`. Hard-refresh the browser (Ctrl+Shift+R) so you load the latest `index-*.js`, not a cached bundle.
4. If the game lives in a subfolder (`example.com/flatlined`), ensure the host does not rewrite `/assets/*` to `index.html`.

After `npm run build`, verify locally with `npm start` and check that asset URLs return 200.

## Roadmap Ideas

- Melee on beat (Hotline Miami style)
- Combo multiplier for perfect streaks
- CRT / scanline post-processing shader
- Level editor tool
- Dynamic BPM sections per song
