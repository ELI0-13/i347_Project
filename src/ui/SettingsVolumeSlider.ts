import { COLORS } from '../config/GameConfig';
import type { SettingsRowLayoutMetrics } from './SettingsRowDisplay';

export interface VolumeSliderLayout {
  trackLeft: number;
  trackRight: number;
  trackWidth: number;
  trackCenterY: number;
  percentX: number;
  trackH: number;
  thumbW: number;
  thumbH: number;
}

export function getVolumeSliderLayout(
  metrics: SettingsRowLayoutMetrics,
  y: number,
): VolumeSliderLayout {
  const percentX = metrics.panelCenterX + metrics.panelW / 2 - metrics.bindInset;
  const percentReserve = 42;
  const trackRight = percentX - percentReserve;
  const trackWidth = Math.floor(metrics.panelW * 0.34);
  const trackLeft = trackRight - trackWidth;
  return {
    trackLeft,
    trackRight,
    trackWidth,
    trackCenterY: y,
    percentX,
    trackH: 8,
    thumbW: 10,
    thumbH: 20,
  };
}

/** Game X from the mouse on the canvas — correct for scrollFactor-0 HUD (ignores camera scroll). */
export function pointerXOnGameCanvas(
  scene: Phaser.Scene,
  pointer: Phaser.Input.Pointer,
): number {
  const event = pointer.event;
  const canvas = scene.game.canvas;
  if (!event || !canvas) return pointer.x;

  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0) return pointer.x;

  const scaleX = scene.scale.width / rect.width;
  let clientX: number | undefined;

  if (event instanceof MouseEvent) {
    clientX = event.clientX;
  } else if (event instanceof TouchEvent) {
    const touch = event.touches[0] ?? event.changedTouches[0];
    clientX = touch?.clientX;
  }

  if (clientX === undefined) return pointer.x;
  return (clientX - rect.left) * scaleX;
}

/** Map canvas X to the world X used by scrollFactor-0 UI (undo camera zoom). */
export function canvasXToScrollFactorZeroWorld(scene: Phaser.Scene, canvasX: number): number {
  const cam = scene.cameras.main;
  if (!cam?.scene?.sys || cam.zoom === 1) return canvasX;
  const cx = cam.centerX;
  return (canvasX - cx) / cam.zoom + cx;
}

/** Map pointer X to 0–1 along the slider track using layout geometry. */
export function volumeLevelFromLayout(
  pointer: Phaser.Input.Pointer,
  layout: VolumeSliderLayout,
  scene: Phaser.Scene,
  track?: Phaser.GameObjects.Rectangle,
): number {
  const canvasX = pointerXOnGameCanvas(scene, pointer);
  const x = canvasXToScrollFactorZeroWorld(scene, canvasX);
  const width = track?.width ?? layout.trackWidth;
  const left = track
    ? track.x - width * track.originX
    : layout.trackLeft;
  if (width <= 0) return 0;
  const t = (x - left) / width;
  return Phaser.Math.Clamp(Math.round(t * 100) / 100, 0, 1);
}

export function attachVolumeSliderInput(
  slot: {
    sliderHit?: Phaser.GameObjects.Rectangle;
  },
  onPointerDown: (pointer: Phaser.Input.Pointer) => void,
  canInteract: () => boolean,
): void {
  if (!slot.sliderHit) return;
  slot.sliderHit.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
    if (!canInteract()) return;
    onPointerDown(pointer);
  });
}

export function paintVolumeSlider(
  parts: {
    sliderTrack: Phaser.GameObjects.Rectangle;
    sliderFill: Phaser.GameObjects.Rectangle;
    sliderThumb: Phaser.GameObjects.Rectangle;
    bindValue: Phaser.GameObjects.Text;
  },
  layout: VolumeSliderLayout,
  level: number,
  valueLabel: string,
  opts: {
    selected: boolean;
    hovered: boolean;
    dragging: boolean;
    fontSize: number;
  },
): void {
  const { selected, hovered, dragging, fontSize } = opts;
  const active = selected || hovered || dragging;
  const thumbX = layout.trackLeft + layout.trackWidth * level;
  const fillW = Math.max(2, thumbX - layout.trackLeft);

  parts.sliderTrack.setPosition(
    layout.trackLeft + layout.trackWidth / 2,
    layout.trackCenterY,
  );
  parts.sliderTrack.setSize(layout.trackWidth, layout.trackH);
  parts.sliderTrack.setFillStyle(0x0c1018, 1);
  parts.sliderTrack.setStrokeStyle(1, active ? COLORS.neonCyan : 0x445566, active ? 0.9 : 0.65);

  parts.sliderFill.setPosition(layout.trackLeft, layout.trackCenterY);
  parts.sliderFill.setSize(fillW, layout.trackH - 2);
  parts.sliderFill.setFillStyle(COLORS.neonCyan, active ? 0.95 : 0.7);

  parts.sliderThumb.setPosition(thumbX, layout.trackCenterY);
  parts.sliderThumb.setSize(layout.thumbW, layout.thumbH);
  parts.sliderThumb.setFillStyle(dragging ? 0xffffff : active ? 0xe8ffff : 0xc8d8d8, 1);
  parts.sliderThumb.setStrokeStyle(2, COLORS.neonCyan, 1);

  parts.bindValue.setPosition(layout.percentX, layout.trackCenterY);
  parts.bindValue.setOrigin(1, 0.5);
  parts.bindValue.setFontSize(`${Math.max(9, fontSize - 1)}px`);
  parts.bindValue.setText(valueLabel);
  parts.bindValue.setColor(active ? '#ffffff' : level <= 0 ? '#666677' : '#99ddff');
}
