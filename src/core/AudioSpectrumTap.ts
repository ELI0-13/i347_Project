import { MasterGlueCompressor } from './MasterGlueCompressor';

type WebAudioManager = Phaser.Sound.WebAudioSoundManager & {
  masterVolumeNode?: GainNode;
  masterMuteNode?: GainNode;
};

/** Single analyser tap on Phaser's Web Audio master bus (parallel, non-destructive). */
export class AudioSpectrumTap {
  private static analyser?: AnalyserNode;
  private static freqBuffer?: Uint8Array;
  private static tapNode?: AudioNode;
  private static installed = false;

  private static getManager(scene: Phaser.Scene): WebAudioManager | null {
    const sound = scene.sound;
    if (!sound || sound.locked) return null;
    return sound as WebAudioManager;
  }

  private static getTapNode(manager: WebAudioManager): AudioNode | null {
    return manager.masterVolumeNode ?? manager.masterMuteNode ?? null;
  }

  static ensure(scene: Phaser.Scene): boolean {
    MasterGlueCompressor.ensure(scene);

    const manager = this.getManager(scene);
    const ctx = manager?.context;
    const tap = manager ? this.getTapNode(manager) : null;
    if (!ctx || !tap) return false;

    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    if (!this.installed || this.tapNode !== tap) {
      if (this.analyser && this.tapNode) {
        try {
          this.tapNode.disconnect(this.analyser);
        } catch {
          // ignore stale graph state
        }
      }

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      analyser.minDecibels = -90;
      analyser.maxDecibels = -10;

      // Parallel tap — never rewire Phaser's output chain.
      tap.connect(analyser);

      this.analyser = analyser;
      this.freqBuffer = new Uint8Array(analyser.frequencyBinCount);
      this.tapNode = tap;
      this.installed = true;
    }

    return Boolean(this.analyser && this.freqBuffer);
  }

  static getFrequencyData(scene: Phaser.Scene): Uint8Array | null {
    if (!this.ensure(scene) || !this.analyser || !this.freqBuffer) return null;
    this.analyser.getByteFrequencyData(this.freqBuffer as Uint8Array<ArrayBuffer>);
    return this.freqBuffer;
  }
}
