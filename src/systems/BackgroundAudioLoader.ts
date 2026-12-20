import { resolvePhaserAsset } from '../config/AssetBase';
import { loadSettings } from '../core/GameSettings';
import { getPendingFileLoads, type AudioFileLoad } from './AudioLoadCatalog';
import { CustomSongStore } from './CustomSongStore';

export interface AudioLoadProgress {
  loaded: number;
  total: number;
  fraction: number;
  label: string;
  complete: boolean;
}

type ProgressListener = (progress: AudioLoadProgress) => void;

const IDLE: AudioLoadProgress = {
  loaded: 0,
  total: 0,
  fraction: 1,
  label: '',
  complete: true,
};

/** Loads deferred audio after a lazy boot and reports progress for the menu bar. */
export class BackgroundAudioLoader {
  private static progress: AudioLoadProgress = { ...IDLE };
  private static listeners = new Set<ProgressListener>();
  private static running = false;

  static getProgress(): AudioLoadProgress {
    return this.progress;
  }

  static isComplete(): boolean {
    return this.progress.complete;
  }

  /** True when lazy menu audio has finished loading (or lazy mode is off). */
  static isMenuLibraryReady(): boolean {
    if (!loadSettings().lazyLoadAudio) return true;
    return this.progress.complete;
  }

  /** Clear session state when the game boots again. */
  static reset(): void {
    this.running = false;
    this.progress = { ...IDLE };
    this.emit();
  }

  static subscribe(listener: ProgressListener): () => void {
    this.listeners.add(listener);
    listener(this.progress);
    return () => this.listeners.delete(listener);
  }

  private static emit(): void {
    for (const listener of this.listeners) {
      listener(this.progress);
    }
  }

  private static setProgress(patch: Partial<AudioLoadProgress>): void {
    this.progress = { ...this.progress, ...patch };
    if (this.progress.total > 0) {
      this.progress.fraction = Phaser.Math.Clamp(
        this.progress.loaded / this.progress.total,
        0,
        1,
      );
    } else {
      this.progress.fraction = 1;
    }
    this.progress.complete = this.progress.total === 0 || this.progress.loaded >= this.progress.total;
    this.emit();
  }

  /** Start background loading when lazy audio is enabled and files are still pending. */
  static start(scene: Phaser.Scene): void {
    if (!loadSettings().lazyLoadAudio) {
      this.progress = { ...IDLE };
      this.emit();
      return;
    }

    if (this.running) return;

    const settings = loadSettings();
    const pendingFiles = getPendingFileLoads(scene, settings);
    const fileKeys = new Set(pendingFiles.map((item) => item.key));
    const pendingCustom = CustomSongStore.countPendingDecodes(scene, fileKeys);

    if (pendingFiles.length === 0 && pendingCustom === 0) {
      this.progress = { ...IDLE };
      this.emit();
      return;
    }

    this.running = true;
    this.setProgress({
      loaded: 0,
      total: pendingFiles.length + pendingCustom,
      fraction: 0,
      label: 'Loading audio…',
      complete: false,
    });

    void this.run(scene, pendingFiles, pendingCustom);
  }

  private static async run(
    scene: Phaser.Scene,
    pendingFiles: AudioFileLoad[],
    pendingCustom: number,
  ): Promise<void> {
    try {
      await this.loadPhaserFiles(scene, pendingFiles);
      if (pendingCustom > 0) {
        this.setProgress({ label: 'Loading music library…' });
        await CustomSongStore.loadDeferredAudio(scene, () => {
          this.setProgress({ loaded: this.progress.loaded + 1 });
        });
      }
      this.setProgress({
        label: 'Ready',
        loaded: this.progress.total,
        complete: true,
      });
    } catch (err) {
      console.warn('Background audio load failed', err);
      this.setProgress({
        label: 'Audio load incomplete',
        complete: true,
      });
    } finally {
      this.running = false;
    }
  }

  private static loadPhaserFiles(
    scene: Phaser.Scene,
    pendingFiles: AudioFileLoad[],
  ): Promise<void> {
    const queue = pendingFiles.filter((item) => !scene.cache.audio.exists(item.key));
    if (queue.length === 0) return Promise.resolve();

    const run = (): Promise<void> =>
      new Promise((resolve) => {
        const loader = scene.load;

        const onFileComplete = (key: string) => {
          if (!queue.some((item) => item.key === key)) return;
          this.setProgress({
            loaded: this.progress.loaded + 1,
            label: `Loading audio… (${Math.min(this.progress.loaded + 1, this.progress.total)}/${this.progress.total})`,
          });
        };

        const finish = () => {
          loader.off('filecomplete', onFileComplete);
          loader.off('complete', finish);
          loader.off('loaderror', onError);
          resolve();
        };

        const onError = (file: { key: string }) => {
          console.warn(`Deferred audio failed: ${file.key}`);
          onFileComplete(file.key);
        };

        loader.on('filecomplete', onFileComplete);
        loader.on('complete', finish);
        loader.on('loaderror', onError);

        for (const item of queue) {
          loader.audio(item.key, resolvePhaserAsset(item.file));
        }

        if (loader.list.size === 0) {
          finish();
          return;
        }

        loader.start();
      });

    if (scene.load.isLoading()) {
      return new Promise((resolve) => {
        scene.load.once('complete', () => {
          void run().then(resolve);
        });
      });
    }

    return run();
  }
}
