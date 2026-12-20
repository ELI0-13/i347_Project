import { getSettings } from './GameSettings';
import { CrtScanlinePipeline } from './CrtScanlinePipeline';

const PIPELINE_KEY = 'CrtScanlineFx';

/** Phaser returns [] when no pipeline matches — empty arrays are truthy. */
function hasCrtPipeline(camera: Phaser.Cameras.Scene2D.Camera): boolean {
  const pip = camera.getPostPipeline(PIPELINE_KEY);
  if (Array.isArray(pip)) return pip.length > 0;
  return pip != null;
}

function getPipelineInstance(
  camera: Phaser.Cameras.Scene2D.Camera,
): CrtScanlinePipeline | null {
  const pip = camera.getPostPipeline(PIPELINE_KEY);
  if (Array.isArray(pip)) {
    return (pip[0] as CrtScanlinePipeline | undefined) ?? null;
  }
  return (pip as CrtScanlinePipeline | null) ?? null;
}

export class CrtPostFx {
  static register(game: Phaser.Game): boolean {
    if (game.renderer.type !== Phaser.WEBGL) return false;
    const renderer = game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
    renderer.pipelines.addPostPipeline(PIPELINE_KEY, CrtScanlinePipeline);
    return true;
  }

  static syncCamera(camera: Phaser.Cameras.Scene2D.Camera, game: Phaser.Game): void {
    if (game.renderer.type !== Phaser.WEBGL) return;
    if (!camera?.scene?.sys) return;

    if (!getSettings().crtScanlinesEnabled) {
      CrtPostFx.clearCamera(camera);
      return;
    }

    CrtPostFx.register(game);
    if (!hasCrtPipeline(camera)) {
      camera.setPostPipeline(PIPELINE_KEY);
    }
  }

  /** Drive CRT vignette/scanline strength (TranceFx breathe). No-op if CRT off. */
  static setIntensity(camera: Phaser.Cameras.Scene2D.Camera | null | undefined, intensity: number): void {
    if (!camera?.scene?.sys) return;
    const pip = getPipelineInstance(camera);
    if (!pip) return;
    pip.intensity = Phaser.Math.Clamp(intensity, 0, 1.5);
  }

  static clearCamera(camera?: Phaser.Cameras.Scene2D.Camera | null): void {
    if (!camera?.scene?.sys) return;
    if (!hasCrtPipeline(camera)) return;
    camera.removePostPipeline(PIPELINE_KEY);
  }
}

