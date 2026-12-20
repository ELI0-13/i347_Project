const CRT_FRAG = [
  '#define SHADER_NAME CRT_SCANLINE_FS',
  'precision mediump float;',
  'uniform sampler2D uMainSampler;',
  'uniform vec2 uResolution;',
  'uniform float uTime;',
  'uniform float uIntensity;',
  'varying vec2 outTexCoord;',
  'void main() {',
  '  vec2 uv = outTexCoord;',
  '  float scan = sin((uv.y + uTime * 0.04) * uResolution.y * 3.14159);',
  '  scan = scan * 0.5 + 0.5;',
  '  vec3 col = texture2D(uMainSampler, uv).rgb;',
  '  col *= mix(1.0, 0.78 + scan * 0.22, uIntensity);',
  '  vec2 centered = uv - 0.5;',
  '  float vignette = 1.0 - dot(centered, centered) * 0.85 * uIntensity;',
  '  col *= vignette;',
  '  float aberration = 0.0018 * uIntensity;',
  '  col.r = texture2D(uMainSampler, uv + vec2(aberration, 0.0)).r;',
  '  col.b = texture2D(uMainSampler, uv - vec2(aberration, 0.0)).b;',
  '  gl_FragColor = vec4(col, 1.0);',
  '}',
].join('\n');

export class CrtScanlinePipeline extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline {
  /** 1 = default CRT look; TranceFx breathes this around ~0.55–1.15. */
  intensity = 1;

  constructor(game: Phaser.Game) {
    super({ game, fragShader: CRT_FRAG });
  }

  onPreRender(): void {
    this.set1f('uIntensity', this.intensity);
    this.set2f('uResolution', this.renderer.width, this.renderer.height);
    this.set1f('uTime', this.game.loop.time / 1000);
  }
}
