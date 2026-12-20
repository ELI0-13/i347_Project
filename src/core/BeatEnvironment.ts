import { COLORS } from '../config/GameConfig';
import type { BeatEvent } from '../types';
import { floorTextureKey } from '../utils/TextureFactory';
import { beatPulse01, getTranceFxRuntime } from './TranceFx';

const COLOR_CYCLE = [
  COLORS.neonPink,
  COLORS.neonCyan,
  COLORS.neonYellow,
  COLORS.perfect,
  COLORS.enemyShooter,
];

const PULSE_VIEW_PAD = 96;

interface PulseConfig {
  /** Skip overlay / floor / zoom pulses on subdivision beats */
  downbeatOnly: boolean;
  /** Scale the floor container on each pulse */
  floorScale: boolean;
  /** Full-screen color wash tween */
  overlayWash: boolean;
  /** Camera zoom bump on beat */
  cameraZoom: boolean;
}

const DEFAULT_PULSE: PulseConfig = {
  downbeatOnly: false,
  floorScale: true,
  overlayWash: true,
  cameraZoom: true,
};

/**
 * World + camera visuals driven by BPM — color washes, zoom pulses, tile breathing.
 */
export class BeatEnvironment {
  private scene: Phaser.Scene;
  private baseZoom = 1.2;
  private beatIndex = 0;
  private pulseZoom = 0;
  private ambientOverlay?: Phaser.GameObjects.Rectangle;
  private floorLayer?: Phaser.GameObjects.Container;
  private floorTiles: Phaser.GameObjects.Image[] = [];
  private wallTiles: (Phaser.GameObjects.Image | Phaser.Physics.Arcade.Sprite)[] = [];
  private floorPulseTween?: Phaser.Tweens.Tween;
  private overlayTween?: Phaser.Tweens.Tween;
  private ambientScale = 1;
  private pulseConfig: PulseConfig = { ...DEFAULT_PULSE };
  private tintClearTimer?: Phaser.Time.TimerEvent;
  private breathScale = 1;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  /** Lower in survivor / rogue so gameplay entities stay readable. */
  setAmbientScale(scale: number): void {
    this.ambientScale = Phaser.Math.Clamp(scale, 0, 1);
  }

  configurePulse(config: Partial<PulseConfig>): void {
    this.pulseConfig = { ...this.pulseConfig, ...config };
  }

  create(worldWidth: number, worldHeight: number, baseZoom: number): void {
    this.baseZoom = baseZoom;

    this.floorLayer = this.scene.add.container(0, 0).setDepth(0);

    this.ambientOverlay = this.scene.add
      .rectangle(worldWidth / 2, worldHeight / 2, worldWidth, worldHeight, COLORS.neonCyan, 0)
      .setDepth(2)
      .setBlendMode(Phaser.BlendModes.ADD);
  }

  addFloorTile(x: number, y: number, tileSize: number, alt = false): Phaser.GameObjects.Image {
    const tile = this.scene.add.image(x, y, floorTextureKey(this.scene, alt)).setDisplaySize(tileSize, tileSize);
    return this.registerFloorTile(tile, tileSize);
  }

  /** Custom spritesheet floor tile — still pulses with the beat grid. */
  registerFloorTile(tile: Phaser.GameObjects.Image, tileSize: number): Phaser.GameObjects.Image {
    tile.setDisplaySize(tileSize, tileSize);
    this.floorLayer?.add(tile);
    this.floorTiles.push(tile);
    return tile;
  }

  registerWall(wall: Phaser.GameObjects.Image | Phaser.Physics.Arcade.Sprite): void {
    this.wallTiles.push(wall);
  }

  removeFloorTile(tile: Phaser.GameObjects.Image): void {
    const idx = this.floorTiles.indexOf(tile);
    if (idx >= 0) this.floorTiles.splice(idx, 1);
  }

  removeWall(wall: Phaser.GameObjects.Image | Phaser.Physics.Arcade.Sprite): void {
    const idx = this.wallTiles.indexOf(wall);
    if (idx >= 0) this.wallTiles.splice(idx, 1);
  }

  onBeat(event: BeatEvent): void {
    this.beatIndex = event.beatIndex;

    if (this.pulseConfig.downbeatOnly && !event.isDownbeat) return;

    const trance = getTranceFxRuntime();
    const color = COLOR_CYCLE[Math.floor(event.beatIndex / 4) % COLOR_CYCLE.length];
    const intensity = event.isDownbeat ? 1 : 0.55;

    if (this.pulseConfig.cameraZoom) {
      this.pulseZoom = (event.isDownbeat ? 0.055 : 0.028) * this.ambientScale;
    }

    if (this.pulseConfig.overlayWash && this.ambientOverlay && trance.colorPhase) {
      this.stopOverlayTween();
      const wash = 0.14 * intensity * this.ambientScale * trance.intensity;
      this.ambientOverlay.setFillStyle(color, wash);
      this.ambientOverlay.setAlpha(wash);
      this.overlayTween = this.scene.tweens.add({
        targets: this.ambientOverlay,
        alpha: 0,
        duration: event.isDownbeat ? 280 : 160,
        ease: 'Cubic.easeOut',
        onComplete: () => {
          this.overlayTween = undefined;
        },
      });
    }

    const floorTint = event.isDownbeat ? color : COLORS.floorAlt;
    const wallTint = event.isDownbeat ? COLORS.wallHighlight : COLORS.wall;
    const view = this.getPulseViewBounds();

    if (this.pulseConfig.floorScale && !trance.worldBreath) {
      this.stopFloorPulseTween();
      if (this.floorLayer) {
        this.floorPulseTween = this.scene.tweens.add({
          targets: this.floorLayer,
          scaleX: 1 + 0.014 * intensity * this.ambientScale,
          scaleY: 1 + 0.014 * intensity * this.ambientScale,
          duration: 90,
          yoyo: true,
          ease: 'Sine.easeOut',
          onComplete: () => {
            this.floorLayer?.setScale(this.breathScale);
            this.floorPulseTween?.remove();
            this.floorPulseTween = undefined;
          },
        });
      }
    }

    if (trance.colorPhase) {
      const tintedFloors: Phaser.GameObjects.Image[] = [];
      for (const tile of this.floorTiles) {
        if (!tile.active || !view.contains(tile.x, tile.y)) continue;
        tile.setTint(floorTint);
        tintedFloors.push(tile);
      }
      const tintedWalls: (Phaser.GameObjects.Image | Phaser.Physics.Arcade.Sprite)[] = [];
      for (const wall of this.wallTiles) {
        if (!wall.active || !view.contains(wall.x, wall.y)) continue;
        wall.setTint(wallTint);
        tintedWalls.push(wall);
      }

      this.tintClearTimer?.remove(false);
      this.tintClearTimer = this.scene.time.delayedCall(event.isDownbeat ? 200 : 120, () => {
        this.tintClearTimer = undefined;
        for (const tile of tintedFloors) {
          if (tile.active) tile.clearTint();
        }
        for (const wall of tintedWalls) {
          if (wall.active) wall.clearTint();
        }
      });
    }
  }

  update(phase: number, delta: number): void {
    const cam = this.scene.cameras.main;
    const trance = getTranceFxRuntime();
    const pulse = beatPulse01(phase);

    const breath = this.pulseConfig.cameraZoom
      ? Math.sin(phase * Math.PI * 2) * 0.016 * this.ambientScale
      : 0;

    if (this.pulseConfig.cameraZoom) {
      this.pulseZoom = Phaser.Math.Linear(this.pulseZoom, 0, delta * 0.004);
    } else {
      this.pulseZoom = 0;
    }
    cam.setZoom(this.baseZoom + breath + this.pulseZoom);

    if (trance.worldBreath && this.floorLayer) {
      this.breathScale = 1 + pulse * 0.012 * this.ambientScale * trance.intensity;
      if (!this.floorPulseTween) {
        this.floorLayer.setScale(this.breathScale);
      }
    } else {
      this.breathScale = 1;
      if (!this.floorPulseTween) this.floorLayer?.setScale(1);
    }

    if (trance.colorPhase) {
      const paletteIdx = Math.floor(this.beatIndex / 4) % COLOR_CYCLE.length;
      const color = COLOR_CYCLE[paletteIdx];
      const cyclePhase = (this.beatIndex % 4 + phase) / 4;
      const mix =
        (0.035 + Math.sin(cyclePhase * Math.PI * 2) * 0.025)
        * this.ambientScale
        * trance.intensity
        * 1.35;

      const r = ((color >> 16) & 0xff) / 255;
      const g = ((color >> 8) & 0xff) / 255;
      const b = (color & 0xff) / 255;
      const bgR = Math.floor(((COLORS.bg >> 16) & 0xff) * (1 - mix) + r * 255 * mix);
      const bgG = Math.floor(((COLORS.bg >> 8) & 0xff) * (1 - mix) + g * 255 * mix);
      const bgB = Math.floor((COLORS.bg & 0xff) * (1 - mix) + b * 255 * mix);
      cam.setBackgroundColor((bgR << 16) | (bgG << 8) | bgB);

      if (this.ambientOverlay && !this.overlayTween) {
        const drift = 0.03 * pulse * this.ambientScale * trance.intensity;
        this.ambientOverlay.setFillStyle(color, drift);
        this.ambientOverlay.setAlpha(drift);
      }
    } else {
      cam.setBackgroundColor(COLORS.bg);
      if (this.ambientOverlay && !this.overlayTween) {
        this.ambientOverlay.setAlpha(0);
      }
    }
  }

  private getPulseViewBounds(): Phaser.Geom.Rectangle {
    const view = this.scene.cameras.main.worldView;
    return new Phaser.Geom.Rectangle(
      view.x - PULSE_VIEW_PAD,
      view.y - PULSE_VIEW_PAD,
      view.width + PULSE_VIEW_PAD * 2,
      view.height + PULSE_VIEW_PAD * 2,
    );
  }

  private stopOverlayTween(): void {
    if (!this.overlayTween) return;
    this.overlayTween.stop();
    this.overlayTween.remove();
    this.overlayTween = undefined;
  }

  private stopFloorPulseTween(): void {
    if (!this.floorPulseTween) return;
    this.floorPulseTween.stop();
    this.floorPulseTween.remove();
    this.floorPulseTween = undefined;
    this.floorLayer?.setScale(this.breathScale);
  }
}
