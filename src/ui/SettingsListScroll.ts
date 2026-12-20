import { COLORS } from '../config/GameConfig';

export interface SettingsListScrollMetrics {
  viewportTop: number;
  viewportBottom: number;
  rowGap: number;
  rowCount: number;
  contentHeight: number;
  viewportHeight: number;
  maxOffsetPx: number;
  needsScroll: boolean;
}

export interface SettingsScrollBarLayout {
  trackX: number;
  trackCenterY: number;
  trackH: number;
  trackW: number;
  thumbW: number;
  thumbH: number;
  trackTop: number;
  trackBottom: number;
  travel: number;
}

export interface SettingsScrollBarParts {
  track: Phaser.GameObjects.Rectangle;
  fill: Phaser.GameObjects.Rectangle;
  thumb: Phaser.GameObjects.Rectangle;
  hit: Phaser.GameObjects.Rectangle;
}

export function computeSettingsListScroll(
  rowCount: number,
  viewportTop: number,
  viewportBottom: number,
  rowGap: number,
  offsetPx: number,
): SettingsListScrollMetrics & { offsetPx: number } {
  const viewportHeight = Math.max(0, viewportBottom - viewportTop);
  const contentHeight = rowCount <= 0 ? 0 : (rowCount - 1) * rowGap + rowGap;
  const maxOffsetPx = Math.max(0, contentHeight - viewportHeight);
  const needsScroll = maxOffsetPx > 1;
  return {
    viewportTop,
    viewportBottom,
    rowGap,
    rowCount,
    contentHeight,
    viewportHeight,
    maxOffsetPx,
    needsScroll,
    offsetPx: Phaser.Math.Clamp(offsetPx, 0, maxOffsetPx),
  };
}

export function settingsRowY(
  startY: number,
  rowIndex: number,
  rowGap: number,
  offsetPx: number,
): number {
  return startY + rowIndex * rowGap - offsetPx;
}

export function isSettingsRowInViewport(
  y: number,
  viewportTop: number,
  viewportBottom: number,
  rowGap: number,
): boolean {
  const half = rowGap * 0.55;
  return y >= viewportTop - half && y <= viewportBottom + half;
}

/** Keep the selected row fully inside the list viewport. */
export function scrollOffsetToRevealRow(
  rowIndex: number,
  metrics: SettingsListScrollMetrics,
  currentOffset: number,
): number {
  if (rowIndex < 0 || !metrics.needsScroll) return 0;
  const rowTop = rowIndex * metrics.rowGap;
  const rowBottom = rowTop + metrics.rowGap;
  let next = currentOffset;
  if (rowTop < next) next = rowTop;
  if (rowBottom > next + metrics.viewportHeight) {
    next = rowBottom - metrics.viewportHeight;
  }
  return Phaser.Math.Clamp(next, 0, metrics.maxOffsetPx);
}

export function getSettingsScrollBarLayout(
  panelCenterX: number,
  panelW: number,
  viewportTop: number,
  viewportBottom: number,
): SettingsScrollBarLayout {
  const trackW = 8;
  const thumbW = 10;
  const inset = 12;
  const trackX = panelCenterX + panelW / 2 - inset;
  const trackTop = viewportTop + 4;
  const trackBottom = viewportBottom - 4;
  const trackH = Math.max(24, trackBottom - trackTop);
  return {
    trackX,
    trackCenterY: (trackTop + trackBottom) / 2,
    trackH,
    trackW,
    thumbW,
    thumbH: 20,
    trackTop,
    trackBottom,
    travel: Math.max(1, trackH - 20),
  };
}

export function createSettingsScrollBar(
  scene: Phaser.Scene,
  scrollFactor = 0,
): SettingsScrollBarParts {
  const track = scene.add
    .rectangle(0, 0, 8, 100, 0x0c1018, 1)
    .setOrigin(0.5, 0.5)
    .setStrokeStyle(1, 0x445566, 0.65)
    .setScrollFactor(scrollFactor)
    .setVisible(false);

  const fill = scene.add
    .rectangle(0, 0, 6, 4, COLORS.neonCyan, 0.7)
    .setOrigin(0.5, 0)
    .setScrollFactor(scrollFactor)
    .setVisible(false);

  const thumb = scene.add
    .rectangle(0, 0, 10, 20, 0xe8ffff, 1)
    .setOrigin(0.5, 0.5)
    .setStrokeStyle(2, COLORS.neonCyan, 1)
    .setScrollFactor(scrollFactor)
    .setVisible(false);

  const hit = scene.add
    .rectangle(0, 0, 18, 100, 0x000000, 0)
    .setOrigin(0.5, 0.5)
    .setScrollFactor(scrollFactor)
    .setVisible(false)
    .setInteractive({ useHandCursor: true });

  return { track, fill, thumb, hit };
}

export function setSettingsScrollBarVisible(parts: SettingsScrollBarParts, visible: boolean): void {
  parts.track.setVisible(visible);
  parts.fill.setVisible(visible);
  parts.thumb.setVisible(visible);
  parts.hit.setVisible(visible);
  if (!visible) {
    parts.hit.disableInteractive();
  } else if (!parts.hit.input?.enabled) {
    parts.hit.setInteractive({ useHandCursor: true });
  }
}

export function paintSettingsScrollBar(
  parts: SettingsScrollBarParts,
  layout: SettingsScrollBarLayout,
  offsetPx: number,
  maxOffsetPx: number,
  viewportHeight: number,
  contentHeight: number,
  opts: { active?: boolean; dragging?: boolean } = {},
): void {
  const active = Boolean(opts.active || opts.dragging);
  const ratio =
    contentHeight <= 0 ? 1 : Phaser.Math.Clamp(viewportHeight / contentHeight, 0.18, 1);
  const thumbH = Math.max(18, Math.floor(layout.trackH * ratio));
  const travel = Math.max(1, layout.trackH - thumbH);
  const t = maxOffsetPx <= 0 ? 0 : Phaser.Math.Clamp(offsetPx / maxOffsetPx, 0, 1);
  const thumbY = layout.trackTop + thumbH / 2 + travel * t;

  parts.track.setPosition(layout.trackX, layout.trackCenterY);
  parts.track.setSize(layout.trackW, layout.trackH);
  parts.track.setFillStyle(0x0c1018, 1);
  parts.track.setStrokeStyle(1, active ? COLORS.neonCyan : 0x445566, active ? 0.9 : 0.65);

  const fillH = Math.max(2, thumbY - layout.trackTop);
  parts.fill.setPosition(layout.trackX, layout.trackTop);
  parts.fill.setSize(layout.trackW - 2, fillH);
  parts.fill.setFillStyle(COLORS.neonCyan, active ? 0.95 : 0.7);

  parts.thumb.setPosition(layout.trackX, thumbY);
  parts.thumb.setSize(layout.thumbW, thumbH);
  parts.thumb.setFillStyle(opts.dragging ? 0xffffff : active ? 0xe8ffff : 0xc8d8d8, 1);
  parts.thumb.setStrokeStyle(2, COLORS.neonCyan, 1);

  parts.hit.setPosition(layout.trackX, layout.trackCenterY);
  parts.hit.setSize(Math.max(18, layout.thumbW + 8), layout.trackH);
  if (!parts.hit.input?.enabled) {
    parts.hit.setInteractive({ useHandCursor: true });
  }
}

/** Game Y from pointer — mirrors volume slider X helper for scrollFactor-0 HUD. */
export function pointerYOnGameCanvas(
  scene: Phaser.Scene,
  pointer: Phaser.Input.Pointer,
): number {
  const event = pointer.event;
  const canvas = scene.game.canvas;
  if (!event || !canvas) return pointer.y;

  const rect = canvas.getBoundingClientRect();
  if (rect.height <= 0) return pointer.y;

  const scaleY = scene.scale.height / rect.height;
  let clientY: number | undefined;

  if (event instanceof MouseEvent) {
    clientY = event.clientY;
  } else if (event instanceof TouchEvent) {
    const touch = event.touches[0] ?? event.changedTouches[0];
    clientY = touch?.clientY;
  }

  if (clientY === undefined) return pointer.y;
  return (clientY - rect.top) * scaleY;
}

export function canvasYToScrollFactorZeroWorld(scene: Phaser.Scene, canvasY: number): number {
  const cam = scene.cameras.main;
  if (!cam?.scene?.sys || cam.zoom === 1) return canvasY;
  const cy = cam.centerY;
  return (canvasY - cy) / cam.zoom + cy;
}

export function scrollOffsetFromPointerY(
  pointer: Phaser.Input.Pointer,
  layout: SettingsScrollBarLayout,
  maxOffsetPx: number,
  viewportHeight: number,
  contentHeight: number,
  scene: Phaser.Scene,
): number {
  if (maxOffsetPx <= 0) return 0;
  const canvasY = pointerYOnGameCanvas(scene, pointer);
  const y = canvasYToScrollFactorZeroWorld(scene, canvasY);
  const ratio =
    contentHeight <= 0 ? 1 : Phaser.Math.Clamp(viewportHeight / contentHeight, 0.18, 1);
  const thumbH = Math.max(18, Math.floor(layout.trackH * ratio));
  const travel = Math.max(1, layout.trackH - thumbH);
  const local = Phaser.Math.Clamp(y - layout.trackTop - thumbH / 2, 0, travel);
  return (local / travel) * maxOffsetPx;
}
