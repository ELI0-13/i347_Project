import {
  getAllGunPackLoads,
  getBootEssentialLoads,
  getBuiltInSongLoads,
  getBundledExampleFileLoads,
} from '../systems/AudioLoadCatalog';
import { CustomSongStore } from '../systems/CustomSongStore';
import { preloadKenneyAssets } from '../utils/KenneyLoader';
import { CrtPostFx } from '../core/CrtPostFx';
import { resolvePhaserAsset } from '../config/AssetBase';
import { loadSettings } from '../core/GameSettings';
import { unlockAudioNow } from '../core/AudioUnlock';
import { LoadingOverlay } from '../ui/LoadingOverlay';
import { BackgroundAudioLoader } from '../systems/BackgroundAudioLoader';
import { bootstrapAccount } from '../systems/AccountService';

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  preload(): void {
    const settings = loadSettings();
    const lazyAudio = settings.lazyLoadAudio;
    LoadingOverlay.setStatus(lazyAudio ? 'Loading essentials…' : 'Loading sprites & audio…');

    this.load.on('progress', (value: number) => {
      LoadingOverlay.setProgress(0.05 + value * 0.88);
    });

    this.load.on('loaderror', (file: { key: string }) => {
      console.warn(`Asset failed to load: ${file.key}`);
    });

    preloadKenneyAssets(this);

    if (!this.textures.exists('Floor_Wood_Tileset-Sheet')) {
      this.load.spritesheet(
        'Floor_Wood_Tileset-Sheet',
        resolvePhaserAsset('assets/Env/Floor_Wood_Tileset-Sheet.png'),
        { frameWidth: 32, frameHeight: 32 },
      );
    }
    if (!this.textures.exists('Collision_Tile')) {
      this.load.spritesheet(
        'Collision_Tile',
        resolvePhaserAsset('assets/Env/Collision_Tile.png'),
        { frameWidth: 32, frameHeight: 32 },
      );
    }

    const audioLoads = lazyAudio
      ? getBootEssentialLoads(settings)
      : this.getFullAudioLoads();

    for (const asset of audioLoads) {
      if (!this.cache.audio.exists(asset.key)) {
        this.load.audio(asset.key, resolvePhaserAsset(asset.file));
      }
    }
  }

  private getFullAudioLoads(): Array<{ key: string; file: string }> {
    const settings = loadSettings();
    const loads = [...getBootEssentialLoads(settings)];
    const seen = new Set(loads.map((item) => item.key));

    const misc = [
      { key: 'sfx_misc_chenipan', file: 'assets/audio/Misc/chenipan.flac' },
      { key: 'sfx_misc_cheers', file: 'assets/audio/Misc/Cheers.flac' },
      { key: 'sfx_misc_clap', file: 'assets/audio/Misc/Clap.wav' },
      { key: 'sfx_misc_grunt', file: 'assets/audio/Misc/grunt.wav' },
      { key: 'sfx_misc_horn', file: 'assets/audio/Misc/horn.flac' },
    ];

    for (const item of [
      ...misc,
      ...getAllGunPackLoads(),
      ...getBuiltInSongLoads(),
      ...getBundledExampleFileLoads(),
    ]) {
      if (!seen.has(item.key)) {
        seen.add(item.key);
        loads.push(item);
      }
    }

    return loads;
  }

  async create(): Promise<void> {
    BackgroundAudioLoader.reset();
    const lazyAudio = loadSettings().lazyLoadAudio;
    LoadingOverlay.setProgress(0.94);
    LoadingOverlay.setStatus(lazyAudio ? 'Preparing library…' : 'Loading music library…');
    await CustomSongStore.init(this, lazyAudio);
    await bootstrapAccount();
    LoadingOverlay.setProgress(1);
    LoadingOverlay.setStatus('Ready');
    CrtPostFx.register(this.game);
    await LoadingOverlay.showEnterPrompt();
    LoadingOverlay.setEntering();
    await unlockAudioNow(this);
    await LoadingOverlay.hide();
    this.scene.start('MenuScene');
  }
}
