import { COLORS } from '../config/GameConfig';

export const UI_SCROLLBAR = {
  trackW: 8,
  thumbMinH: 22,
  trackFill: 0x101820,
  trackFillAlpha: 0.88,
  trackStroke: 0x445566,
  trackStrokeAlpha: 0.75,
  thumbFill: 0x1a2830,
  thumbFillAlpha: 0.98,
  hintIdle: '#444455',
  hintActive: '#99aabb',
  hintDefault: '#555566',
} as const;

export interface ScrollBarState {
  /** Pixels scrolled from the top of the content. */
  offset: number;
  /** Total scrollable content size in pixels. */
  contentSize: number;
  /** Visible viewport size in pixels. */
  viewportSize: number;
}

export interface UiScrollBarConfig {
  scene: Phaser.Scene;
  parent: Phaser.GameObjects.Container;
  /** Track center X in parent-local coordinates. */
  x: number;
  /** Top edge of the scroll viewport in parent-local coordinates. */
  viewportTop: number;
  viewportHeight: number;
  accent?: number;
  getState: () => ScrollBarState;
  setOffset: (offset: number) => void;
}

export interface UiScrollBar {
  container: Phaser.GameObjects.Container;
  refresh: () => void;
  setAccent: (accent: number) => void;
  setVisible: (visible: boolean) => void;
  destroy: () => void;
}

export interface DomUiScrollBar {
  refresh: () => void;
  destroy: () => void;
}

export function scrollBarMaxOffset(state: ScrollBarState): number {
  return Math.max(0, state.contentSize - state.viewportSize);
}

export function scrollBarThumbHeight(state: ScrollBarState, trackH: number): number {
  if (state.contentSize <= 0) return UI_SCROLLBAR.thumbMinH;
  return Math.max(UI_SCROLLBAR.thumbMinH, (state.viewportSize / state.contentSize) * trackH);
}

/** Thumb top edge in track-local pixels (0 = top of track). */
export function scrollBarThumbTop(
  offset: number,
  maxOffset: number,
  trackH: number,
  thumbH: number,
): number {
  if (maxOffset <= 0) return 0;
  const travel = Math.max(0, trackH - thumbH);
  return (offset / maxOffset) * travel;
}

export function scrollBarOffsetFromThumbTop(
  thumbTop: number,
  maxOffset: number,
  trackH: number,
  thumbH: number,
): number {
  if (maxOffset <= 0) return 0;
  const travel = Math.max(1, trackH - thumbH);
  return Math.min(maxOffset, Math.max(0, (thumbTop / travel) * maxOffset));
}

export function phaserColorToCss(color: number, alpha = 1): string {
  const r = (color >> 16) & 255;
  const g = (color >> 8) & 255;
  const b = color & 255;
  if (alpha >= 1) {
    return `#${color.toString(16).padStart(6, '0')}`;
  }
  return `rgba(${r},${g},${b},${alpha})`;
}

export function createUiScrollBar(config: UiScrollBarConfig): UiScrollBar {
  const trackH = config.viewportHeight;
  let accent = config.accent ?? COLORS.neonCyan;
  let dragging = false;
  let dragGrabDelta = 0;

  const container = config.scene.add.container(
    config.x,
    config.viewportTop + trackH / 2,
  );
  config.parent.add(container);

  const track = config.scene.add
    .rectangle(
      0,
      0,
      UI_SCROLLBAR.trackW,
      trackH,
      UI_SCROLLBAR.trackFill,
      UI_SCROLLBAR.trackFillAlpha,
    )
    .setStrokeStyle(1, UI_SCROLLBAR.trackStroke, UI_SCROLLBAR.trackStrokeAlpha)
    .setInteractive({ useHandCursor: true });

  const thumb = config.scene.add
    .rectangle(
      0,
      0,
      UI_SCROLLBAR.trackW - 2,
      UI_SCROLLBAR.thumbMinH,
      UI_SCROLLBAR.thumbFill,
      UI_SCROLLBAR.thumbFillAlpha,
    )
    .setStrokeStyle(1, accent, 0.9)
    .setInteractive({ useHandCursor: true });

  const upHint = config.scene.add
    .text(0, -trackH / 2 + 7, '▲', {
      fontFamily: 'Courier New',
      fontSize: '6px',
      color: UI_SCROLLBAR.hintDefault,
    })
    .setOrigin(0.5);

  const downHint = config.scene.add
    .text(0, trackH / 2 - 7, '▼', {
      fontFamily: 'Courier New',
      fontSize: '6px',
      color: UI_SCROLLBAR.hintDefault,
    })
    .setOrigin(0.5);

  container.add([track, thumb, upHint, downHint]);

  const offsetToThumbY = (offset: number, thumbH: number): number => {
    const max = scrollBarMaxOffset(config.getState());
    const top = scrollBarThumbTop(offset, max, trackH, thumbH);
    return -trackH / 2 + thumbH / 2 + top;
  };

  const thumbYToOffset = (thumbCenterY: number, thumbH: number): number => {
    const max = scrollBarMaxOffset(config.getState());
    const thumbTop = thumbCenterY - thumbH / 2 - -trackH / 2;
    return scrollBarOffsetFromThumbTop(thumbTop, max, trackH, thumbH);
  };

  const thumbBounds = (thumbH: number) => ({
    minY: -trackH / 2 + thumbH / 2,
    maxY: trackH / 2 - thumbH / 2,
  });

  const refresh = (): void => {
    const state = config.getState();
    const max = scrollBarMaxOffset(state);
    const needsBar = max > 0;
    container.setVisible(needsBar);
    if (!needsBar) return;

    const thumbH = scrollBarThumbHeight(state, trackH);
    thumb.setSize(UI_SCROLLBAR.trackW - 2, thumbH);
    thumb.setY(offsetToThumbY(state.offset, thumbH));
    thumb.setStrokeStyle(1, accent, dragging ? 1 : 0.85);
    track.setStrokeStyle(
      1,
      dragging ? accent : UI_SCROLLBAR.trackStroke,
      dragging ? 0.95 : UI_SCROLLBAR.trackStrokeAlpha,
    );
    upHint.setColor(state.offset > 1 ? UI_SCROLLBAR.hintActive : UI_SCROLLBAR.hintIdle);
    downHint.setColor(state.offset < max - 1 ? UI_SCROLLBAR.hintActive : UI_SCROLLBAR.hintIdle);
  };

  const applyOffsetFromPointer = (pointer: Phaser.Input.Pointer): void => {
    const local = container.getLocalPoint(pointer.x, pointer.y);
    const thumbH = scrollBarThumbHeight(config.getState(), trackH);
    const { minY, maxY } = thumbBounds(thumbH);
    const thumbCenterY = Phaser.Math.Clamp(
      dragging ? local.y - dragGrabDelta : local.y,
      minY,
      maxY,
    );
    config.setOffset(thumbYToOffset(thumbCenterY, thumbH));
    refresh();
  };

  const onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    if (!dragging) return;
    applyOffsetFromPointer(pointer);
  };

  const onPointerUp = (): void => {
    if (!dragging) return;
    dragging = false;
    config.scene.input.off('pointermove', onPointerMove);
    config.scene.input.off('pointerup', onPointerUp);
    refresh();
  };

  thumb.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
    const local = container.getLocalPoint(pointer.x, pointer.y);
    dragGrabDelta = local.y - thumb.y;
    dragging = true;
    applyOffsetFromPointer(pointer);
    config.scene.input.on('pointermove', onPointerMove);
    config.scene.input.on('pointerup', onPointerUp);
  });

  track.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
    dragging = false;
    dragGrabDelta = 0;
    applyOffsetFromPointer(pointer);
  });

  return {
    container,
    refresh,
    setAccent: (next) => {
      accent = next;
      refresh();
    },
    setVisible: (visible) => container.setVisible(visible),
    destroy: () => {
      onPointerUp();
      container.destroy(true);
    },
  };
}

let domStylesInjected = false;

function ensureDomScrollBarStyles(): void {
  if (domStylesInjected || document.getElementById('ui-scrollbar-styles')) {
    domStylesInjected = true;
    return;
  }
  domStylesInjected = true;
  const style = document.createElement('style');
  style.id = 'ui-scrollbar-styles';
  style.textContent = `
.ui-scrollbar-host {
  display: flex;
  flex-direction: row;
  align-items: stretch;
  min-height: 0;
  gap: 6px;
}
.ui-scrollbar-viewport {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
}
.ui-scrollbar-viewport::-webkit-scrollbar {
  width: 0;
  height: 0;
}
.ui-scrollbar {
  position: relative;
  flex: 0 0 ${UI_SCROLLBAR.trackW}px;
  width: ${UI_SCROLLBAR.trackW}px;
  align-self: stretch;
  user-select: none;
  touch-action: none;
}
.ui-scrollbar[hidden] {
  display: none !important;
}
.ui-scrollbar-track {
  position: absolute;
  inset: 0;
  background: ${phaserColorToCss(UI_SCROLLBAR.trackFill, UI_SCROLLBAR.trackFillAlpha)};
  border: 1px solid ${phaserColorToCss(UI_SCROLLBAR.trackStroke, UI_SCROLLBAR.trackStrokeAlpha)};
  box-sizing: border-box;
  cursor: pointer;
}
.ui-scrollbar-thumb {
  position: absolute;
  left: 1px;
  right: 1px;
  height: ${UI_SCROLLBAR.thumbMinH}px;
  background: ${phaserColorToCss(UI_SCROLLBAR.thumbFill, UI_SCROLLBAR.thumbFillAlpha)};
  border: 1px solid var(--ui-scrollbar-accent);
  box-sizing: border-box;
  cursor: pointer;
}
.ui-scrollbar-hint {
  position: absolute;
  left: 0;
  right: 0;
  text-align: center;
  font-family: 'Courier New', monospace;
  font-size: 6px;
  color: ${UI_SCROLLBAR.hintDefault};
  line-height: 1;
  pointer-events: none;
}
.ui-scrollbar-hint--up { top: 3px; }
.ui-scrollbar-hint--down { bottom: 3px; }
`;
  document.head.appendChild(style);
}

/** HTML twin of the menu Phaser scrollbar — same track, thumb, and ▲▼ hints. */
export function createDomUiScrollBar(config: {
  viewport: HTMLElement;
  accent?: number;
}): DomUiScrollBar {
  ensureDomScrollBarStyles();
  const accent = config.accent ?? COLORS.neonCyan;
  const viewport = config.viewport;
  const host = viewport.parentElement;
  if (!host) {
    return { refresh: () => undefined, destroy: () => undefined };
  }

  host.classList.add('ui-scrollbar-host');
  viewport.classList.add('ui-scrollbar-viewport');

  const bar = document.createElement('div');
  bar.className = 'ui-scrollbar';
  bar.hidden = true;
  bar.style.setProperty('--ui-scrollbar-accent', phaserColorToCss(accent));
  bar.setAttribute('aria-hidden', 'true');
  bar.innerHTML =
    '<div class="ui-scrollbar-track">' +
    '<div class="ui-scrollbar-hint ui-scrollbar-hint--up">▲</div>' +
    '<div class="ui-scrollbar-thumb"></div>' +
    '<div class="ui-scrollbar-hint ui-scrollbar-hint--down">▼</div>' +
    '</div>';
  host.appendChild(bar);

  const track = bar.querySelector('.ui-scrollbar-track') as HTMLElement;
  const thumb = bar.querySelector('.ui-scrollbar-thumb') as HTMLElement;
  const upHint = bar.querySelector('.ui-scrollbar-hint--up') as HTMLElement;
  const downHint = bar.querySelector('.ui-scrollbar-hint--down') as HTMLElement;

  let dragging = false;
  let dragGrabDelta = 0;
  let destroyed = false;

  const getState = (): ScrollBarState => ({
    offset: viewport.scrollTop,
    contentSize: viewport.scrollHeight,
    viewportSize: viewport.clientHeight,
  });

  const refresh = (): void => {
    if (destroyed) return;
    const state = getState();
    const max = scrollBarMaxOffset(state);
    const needsBar = max > 1 && state.viewportSize > 0;
    bar.hidden = !needsBar;
    if (!needsBar) return;

    const trackH = track.clientHeight;
    if (trackH <= 0) return;
    const thumbH = scrollBarThumbHeight(state, trackH);
    const top = scrollBarThumbTop(state.offset, max, trackH, thumbH);
    thumb.style.height = `${thumbH}px`;
    thumb.style.top = `${top}px`;
    thumb.style.borderColor = phaserColorToCss(accent, dragging ? 1 : 0.85);
    track.style.borderColor = dragging
      ? phaserColorToCss(accent, 0.95)
      : phaserColorToCss(UI_SCROLLBAR.trackStroke, UI_SCROLLBAR.trackStrokeAlpha);
    upHint.style.color = state.offset > 1 ? UI_SCROLLBAR.hintActive : UI_SCROLLBAR.hintIdle;
    downHint.style.color = state.offset < max - 1 ? UI_SCROLLBAR.hintActive : UI_SCROLLBAR.hintIdle;
  };

  const applyOffsetFromClientY = (clientY: number, grab: boolean): void => {
    const state = getState();
    const max = scrollBarMaxOffset(state);
    const trackH = track.clientHeight;
    const thumbH = scrollBarThumbHeight(state, trackH);
    const bounds = track.getBoundingClientRect();
    const localY = clientY - bounds.top;
    const minTop = 0;
    const maxTop = Math.max(0, trackH - thumbH);
    const thumbTop = Math.min(maxTop, Math.max(minTop, grab ? localY - dragGrabDelta : localY - thumbH / 2));
    viewport.scrollTop = scrollBarOffsetFromThumbTop(thumbTop, max, trackH, thumbH);
    refresh();
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!dragging) return;
    applyOffsetFromClientY(event.clientY, true);
  };

  const onPointerUp = (): void => {
    if (!dragging) return;
    dragging = false;
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    refresh();
  };

  const onThumbDown = (event: PointerEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    const top = thumb.getBoundingClientRect().top;
    dragGrabDelta = event.clientY - top;
    dragging = true;
    applyOffsetFromClientY(event.clientY, true);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const onTrackDown = (event: PointerEvent): void => {
    if (event.target === thumb) return;
    event.preventDefault();
    event.stopPropagation();
    dragging = false;
    dragGrabDelta = 0;
    applyOffsetFromClientY(event.clientY, false);
  };

  const onBarPointer = (event: Event): void => {
    event.stopPropagation();
  };

  thumb.addEventListener('pointerdown', onThumbDown);
  track.addEventListener('pointerdown', onTrackDown);
  bar.addEventListener('pointerdown', onBarPointer);
  viewport.addEventListener('scroll', refresh);
  const observer = new ResizeObserver(refresh);
  observer.observe(viewport);
  observer.observe(host);
  requestAnimationFrame(refresh);

  return {
    refresh,
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      onPointerUp();
      thumb.removeEventListener('pointerdown', onThumbDown);
      track.removeEventListener('pointerdown', onTrackDown);
      bar.removeEventListener('pointerdown', onBarPointer);
      viewport.removeEventListener('scroll', refresh);
      observer.disconnect();
      bar.remove();
      viewport.classList.remove('ui-scrollbar-viewport');
      host.classList.remove('ui-scrollbar-host');
    },
  };
}
