import Phaser from 'phaser';
import { ADMIN_CONSOLE_UNLOCKED, APP_ENV_LABEL, TEST_MUSIC_BUILT } from './config/buildFlags';
import { PHASER_CONFIG } from './config/phaserConfig';
import { loadSettings } from './core/GameSettings';
import { applyFpsCapToGame } from './core/PerformanceConfig';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { MenuScene } from './scenes/MenuScene';

import { RoguelikeScene } from './scenes/RoguelikeScene';
import { SurvivorScene } from './scenes/SurvivorScene';
import { DuelScene } from './scenes/DuelScene';
import { LoadingOverlay } from './ui/LoadingOverlay';

function showDevBadge(): void {
  if (APP_ENV_LABEL !== 'dev') return;
  const badge = document.createElement('div');
  badge.id = 'flatlined-env-badge';
  badge.textContent = `ENV: dev · ADMIN ${ADMIN_CONSOLE_UNLOCKED ? 'ON' : 'OFF'} · TEST MUSIC ${TEST_MUSIC_BUILT ? 'ON' : 'OFF'}`;
  Object.assign(badge.style, {
    position: 'fixed',
    top: '4px',
    left: '4px',
    zIndex: '99999',
    padding: '2px 6px',
    background: '#ff006e',
    color: '#fff',
    font: '12px monospace',
    pointerEvents: 'none',
  });
  document.body.appendChild(badge);
}

async function boot(): Promise<void> {
  showDevBadge();
  await LoadingOverlay.showPhotosensitivityWarning();
  LoadingOverlay.initWhatsNew();
  await LoadingOverlay.showBootOptions();
  LoadingOverlay.setStatus('Starting engine…');
  LoadingOverlay.setProgress(0.03);

  const config: Phaser.Types.Core.GameConfig = {
    ...PHASER_CONFIG,
    scene: [BootScene, MenuScene, GameScene, RoguelikeScene, SurvivorScene, DuelScene],
  };

  const game = new Phaser.Game(config);
  applyFpsCapToGame(game, loadSettings().fpsCap);
}

void boot();
