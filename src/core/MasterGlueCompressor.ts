import {
  COMPRESSION_PRESETS,
  EQ_BAND_COUNT,
  EQ_BAND_DEFS,
  type CompressionPreset,
  type CompressionPresetParams,
  type EqBandGains,
  resolveEqBandDb,
} from './AudioProcessingConfig';
import { getWebAudioContext } from './AudioUnlock';
import { getSettings } from './GameSettings';

type WebAudioManager = Phaser.Sound.WebAudioSoundManager & {
  masterVolumeNode?: GainNode;
  masterMuteNode?: GainNode;
};

/**
 * Master output chain: volume → 5-band EQ → [glue compressor] → speakers.
 * Procedural SFX route into the same bus via masterMuteNode.
 */
export class MasterGlueCompressor {
  private static installed = false;
  private static wiredMaster?: GainNode;
  private static eqFilters: BiquadFilterNode[] = [];
  private static eqChainBuilt = false;
  private static compressor?: DynamicsCompressorNode;
  private static makeup?: GainNode;
  private static destination?: AudioDestinationNode;
  private static activePreset: CompressionPreset | null = null;

  private static getManager(scene: Phaser.Scene): WebAudioManager | null {
    const sound = scene.sound;
    if (!sound || sound.locked) return null;
    return sound as WebAudioManager;
  }

  private static getEqTail(): BiquadFilterNode | undefined {
    return this.eqFilters[EQ_BAND_COUNT - 1];
  }

  static ensure(scene: Phaser.Scene): boolean {
    const manager = this.getManager(scene);
    const ctx = manager?.context;
    const masterVol = manager?.masterVolumeNode;
    if (!ctx || !masterVol || ctx.state === 'closed') return false;

    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    if (this.installed && this.wiredMaster === masterVol) {
      this.refresh(scene);
      return true;
    }

    this.teardownGraph();

    const compressor = ctx.createDynamicsCompressor();
    const makeup = ctx.createGain();

    this.compressor = compressor;
    this.makeup = makeup;
    this.wiredMaster = masterVol;
    this.destination = ctx.destination;
    this.installed = true;
    this.activePreset = null;
    this.eqChainBuilt = false;

    this.buildEqChain(ctx, masterVol);
    this.refresh(scene);
    return true;
  }

  static refresh(scene: Phaser.Scene): void {
    if (!this.installed) {
      this.ensure(scene);
      return;
    }
    const settings = getSettings();
    this.applyEqGains(resolveEqBandDb(settings.eqBandDb));
    this.applyPreset(settings.compressionPreset);
  }

  static getContext(scene: Phaser.Scene): AudioContext | null {
    this.ensure(scene);
    return getWebAudioContext(scene);
  }

  static getBusInput(scene: Phaser.Scene): AudioNode | null {
    const manager = this.getManager(scene);
    if (!manager) return null;
    this.ensure(scene);
    return manager.masterMuteNode ?? manager.masterVolumeNode ?? null;
  }

  private static teardownGraph(): void {
    try {
      this.wiredMaster?.disconnect();
    } catch {
      // ignore
    }
    for (const filter of this.eqFilters) {
      try {
        filter.disconnect();
      } catch {
        // ignore
      }
    }
    try {
      this.compressor?.disconnect();
    } catch {
      // ignore
    }
    try {
      this.makeup?.disconnect();
    } catch {
      // ignore
    }
    this.eqFilters = [];
    this.eqChainBuilt = false;
  }

  private static buildEqChain(ctx: AudioContext, masterVol: GainNode): void {
    if (this.eqChainBuilt) return;

    this.eqFilters = [];
    for (let i = 0; i < EQ_BAND_COUNT; i++) {
      const def = EQ_BAND_DEFS[i];
      const filter = ctx.createBiquadFilter();
      filter.type = def.type;
      filter.frequency.value = def.frequency;
      filter.Q.value = def.q;
      filter.gain.value = 0;
      this.eqFilters.push(filter);
      if (i > 0) {
        this.eqFilters[i - 1].connect(filter);
      }
    }

    masterVol.connect(this.eqFilters[0]);
    this.eqChainBuilt = true;
  }

  private static applyEqGains(bands: EqBandGains): void {
    for (let i = 0; i < EQ_BAND_COUNT; i++) {
      const filter = this.eqFilters[i];
      if (!filter) continue;
      filter.gain.value = bands[i];
    }
  }

  private static applyPreset(preset: CompressionPreset): void {
    const compressor = this.compressor;
    const makeup = this.makeup;
    const destination = this.destination;
    const eqTail = this.getEqTail();
    if (!compressor || !makeup || !destination || !eqTail) return;

    const isBypass = preset === 'bypass';
    const needsRoutingChange =
      this.activePreset === null || (this.activePreset === 'bypass') !== isBypass;

    if (needsRoutingChange) {
      this.applyOutputRouting(isBypass, eqTail, compressor, makeup, destination);
    }

    if (!isBypass) {
      this.setCompressorParams(compressor, makeup, COMPRESSION_PRESETS[preset]);
    }

    this.activePreset = preset;
  }

  private static applyOutputRouting(
    bypass: boolean,
    eqTail: BiquadFilterNode,
    compressor: DynamicsCompressorNode,
    makeup: GainNode,
    destination: AudioDestinationNode,
  ): void {
    try {
      eqTail.disconnect();
    } catch {
      // ignore
    }
    try {
      compressor.disconnect();
    } catch {
      // ignore
    }
    try {
      makeup.disconnect();
    } catch {
      // ignore
    }

    if (bypass) {
      eqTail.connect(destination);
      return;
    }

    eqTail.connect(compressor);
    compressor.connect(makeup);
    makeup.connect(destination);
  }

  private static setCompressorParams(
    compressor: DynamicsCompressorNode,
    makeup: GainNode,
    params: CompressionPresetParams,
  ): void {
    compressor.threshold.value = params.threshold;
    compressor.knee.value = params.knee;
    compressor.ratio.value = params.ratio;
    compressor.attack.value = params.attack;
    compressor.release.value = params.release;
    makeup.gain.value = params.makeupLinear;
  }
}

export function connectToMasterBus(
  scene: Phaser.Scene | undefined,
  node: AudioNode,
  fallbackCtx: AudioContext,
): void {
  const bus = scene ? MasterGlueCompressor.getBusInput(scene) : null;
  node.connect(bus ?? fallbackCtx.destination);
}
