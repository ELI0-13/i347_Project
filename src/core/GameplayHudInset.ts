import { usesSpectrogramGameplayInset } from './SpectrogramFrame';

export const GAMEPLAY_HUD_SCALE = 0.88;

/** Base margin from screen edge before zoom-safe padding is applied. */
export const HUD_BASE_MARGIN = 20;

/** Extra breathing room inside the zoom-safe bounds. */
const HUD_SAFE_BUFFER = 10;

/** Additional padding layered on top of zoom-safe coordinates. */
const HUD_INSET_TOP = 24;
const HUD_INSET_SIDE = 28;
const HUD_INSET_BOTTOM = 32;

const REGISTRY_KEY = 'gameplayHudInsetTargets';
const LAYOUT_KEY = 'gameplayHudLayoutKey';

export interface GameplayHudLayout {
  scale: number;
  padTop: number;
  padSide: number;
  padBottom: number;
}

export interface HudInsetTarget {
  applyLayout: (layout: GameplayHudLayout) => void;
}

const DEFAULT_LAYOUT: GameplayHudLayout = {
  scale: 1,
  padTop: 0,
  padSide: 0,
  padBottom: 0,
};

export function getGameplayHudLayout(_scene: Phaser.Scene): GameplayHudLayout {
  if (!usesSpectrogramGameplayInset(_scene)) return DEFAULT_LAYOUT;
  return {
    scale: GAMEPLAY_HUD_SCALE,
    padTop: HUD_INSET_TOP,
    padSide: HUD_INSET_SIDE,
    padBottom: HUD_INSET_BOTTOM,
  };
}

/** Minimum X for left-anchored HUD at the current camera zoom. */
function zoomSafeMinX(scene: Phaser.Scene): number {
  const z = Math.max(scene.cameras.main.zoom, 1);
  const cx = scene.scale.width * 0.5;
  return cx * (z - 1) / z + HUD_SAFE_BUFFER;
}

/** Maximum X for right-anchored HUD at the current camera zoom. */
function zoomSafeMaxX(scene: Phaser.Scene): number {
  const w = scene.scale.width;
  const z = Math.max(scene.cameras.main.zoom, 1);
  const cx = w * 0.5;
  return w - (w - cx) * (z - 1) / z - HUD_SAFE_BUFFER;
}

/** Minimum Y for top-anchored HUD at the current camera zoom. */
function zoomSafeMinY(scene: Phaser.Scene): number {
  const z = Math.max(scene.cameras.main.zoom, 1);
  const cy = scene.scale.height * 0.5;
  return cy * (z - 1) / z + HUD_SAFE_BUFFER;
}

/** Maximum Y for top-anchored HUD at the current camera zoom. */
function zoomSafeMaxY(scene: Phaser.Scene): number {
  const h = scene.scale.height;
  const z = Math.max(scene.cameras.main.zoom, 1);
  const cy = h * 0.5;
  return h - (h - cy) * (z - 1) / z - HUD_SAFE_BUFFER;
}

export function hudLeft(x: number, padSide: number, scene: Phaser.Scene): number {
  return Math.max(x + padSide, zoomSafeMinX(scene));
}

export function hudRight(x: number, padSide: number, scene: Phaser.Scene): number {
  return Math.min(x - padSide, zoomSafeMaxX(scene));
}

export function hudTop(y: number, padTop: number, scene: Phaser.Scene): number {
  return Math.max(y + padTop, zoomSafeMinY(scene));
}

export function hudBottom(y: number, padBottom: number, scene: Phaser.Scene): number {
  return Math.min(y - padBottom, zoomSafeMaxY(scene));
}

export function hudCenterX(scene: Phaser.Scene): number {
  return scene.scale.width * 0.5;
}

/** Horizontal offset so a scaled container stays centered at the current zoom. */
export function hudCenterOffsetX(scene: Phaser.Scene, scale: number): number {
  return hudCenterX(scene) * (1 - scale);
}

export function applyHudScale(
  obj: { setScale: (scaleX: number, scaleY?: number) => unknown },
  layout: GameplayHudLayout,
): void {
  obj.setScale(layout.scale);
}

export function clearHudInsetTargets(scene: Phaser.Scene): void {
  scene.data.remove(REGISTRY_KEY);
  scene.data.remove(LAYOUT_KEY);
}

export function registerHudInsetTarget(scene: Phaser.Scene, target: HudInsetTarget): void {
  const list = (scene.data.get(REGISTRY_KEY) as HudInsetTarget[] | undefined) ?? [];
  list.push(target);
  scene.data.set(REGISTRY_KEY, list);
  target.applyLayout(getGameplayHudLayout(scene));
}

export function syncHudInset(scene: Phaser.Scene): void {
  const layout = getGameplayHudLayout(scene);
  const list = scene.data.get(REGISTRY_KEY) as HudInsetTarget[] | undefined;
  list?.forEach((target) => target.applyLayout(layout));
}

/** Re-apply HUD layout when camera zoom pulse changes the safe area. */
export function tickGameplayHudLayout(scene: Phaser.Scene): void {
  if (!usesSpectrogramGameplayInset(scene)) return;

  const zoom = scene.cameras.main.zoom;
  const key = Math.round(zoom * 1000);
  if (scene.data.get(LAYOUT_KEY) === key) return;
  scene.data.set(LAYOUT_KEY, key);
  syncHudInset(scene);
}
