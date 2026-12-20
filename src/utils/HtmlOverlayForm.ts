import { GAME_HEIGHT, GAME_WIDTH } from '../config/GameConfig';

export const HTML_OVERLAY_FONT = 'Courier New';
const OVERLAY_FORM_STYLE_ID = 'flatlined-overlay-form-styles';

export type OverlayButtonKind = 'default' | 'accent' | 'danger';

export interface CanvasOverlayScale {
  rect: DOMRect;
  scaleX: number;
  scaleY: number;
}

function ensureOverlayFormStyles(): void {
  if (document.getElementById(OVERLAY_FORM_STYLE_ID)) return;

  const style = document.createElement('style');
  style.id = OVERLAY_FORM_STYLE_ID;
  style.textContent = `
    .fl-overlay-btn,
    .fl-overlay-link,
    .fl-overlay-input {
      font-family: ${HTML_OVERLAY_FONT}, monospace;
      border-radius: 0;
    }
    .fl-overlay-btn {
      appearance: none;
      background: #14141f;
      border: 1px solid #2a2a3e;
      color: #ccccdd;
      cursor: pointer;
      letter-spacing: 0.04em;
      user-select: none;
      transition: background 90ms ease, border-color 90ms ease, color 90ms ease, box-shadow 90ms ease, transform 90ms ease;
    }
    .fl-overlay-btn:hover {
      background: #1c2434;
      border-color: #00f5d4;
      color: #ffffff;
      box-shadow: 0 0 10px rgba(0, 245, 212, 0.22);
    }
    .fl-overlay-btn:focus-visible {
      outline: 2px solid #00f5d4;
      outline-offset: 2px;
    }
    .fl-overlay-btn:active {
      transform: translateY(1px);
      box-shadow: none;
    }
    .fl-overlay-btn--accent {
      background: #1a2830;
      border-color: #00f5d4;
      color: #00f5d4;
      font-weight: bold;
    }
    .fl-overlay-btn--accent:hover {
      background: #243840;
      border-color: #ff006e;
      color: #ffffff;
      box-shadow: 0 0 12px rgba(255, 0, 110, 0.28);
    }
    .fl-overlay-btn--danger {
      background: #241018;
      border-color: #ff3355;
      color: #ff6688;
    }
    .fl-overlay-btn--danger:hover {
      background: #3a1420;
      border-color: #ff006e;
      color: #ffffff;
      box-shadow: 0 0 12px rgba(255, 51, 85, 0.32);
    }
    .fl-overlay-link {
      background: transparent;
      border: none;
      color: #7788aa;
      cursor: pointer;
      text-decoration: underline;
      text-underline-offset: 3px;
      transition: color 90ms ease;
    }
    .fl-overlay-link:hover {
      color: #00f5d4;
    }
    .fl-overlay-link:focus-visible {
      outline: 2px solid #00f5d4;
      outline-offset: 2px;
    }
    .fl-overlay-input {
      background: #14141f;
      border: 1px solid #2a2a3e;
      color: #00f5d4;
      outline: none;
      transition: border-color 90ms ease, box-shadow 90ms ease;
    }
    .fl-overlay-input:hover {
      border-color: #3d3d5c;
    }
    .fl-overlay-input:focus {
      border-color: #00f5d4;
      box-shadow: 0 0 8px rgba(0, 245, 212, 0.28);
    }
    .fl-overlay-detail {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 16px;
      border-bottom: 1px solid #2a2a3e;
      color: #ccccdd;
    }
    .fl-overlay-detail-label {
      color: #888899;
      flex-shrink: 0;
    }
    .fl-overlay-detail-value {
      color: #00f5d4;
      min-width: 0;
      overflow-wrap: anywhere;
      text-align: right;
    }
    .fl-overlay-detail-value.is-warn {
      color: #ffaa00;
    }
    .fl-overlay-detail-value.is-ok {
      color: #00ff88;
    }
    .fl-overlay-detail-secret {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
      min-width: 0;
    }
    .fl-overlay-reveal {
      appearance: none;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      padding: 0;
      background: transparent;
      border: 1px solid #2a2a3e;
      color: #7788aa;
      cursor: pointer;
    }
    .fl-overlay-reveal:hover,
    .fl-overlay-reveal:focus-visible {
      border-color: #00f5d4;
      color: #00f5d4;
      outline: none;
    }
    .fl-overlay-reveal svg {
      display: block;
      width: 14px;
      height: 14px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.7;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `;
  document.head.appendChild(style);
}

function resolveOverlayButtonKind(variant: boolean | OverlayButtonKind = false): OverlayButtonKind {
  if (variant === true || variant === 'accent') return 'accent';
  if (variant === 'danger') return 'danger';
  return 'default';
}

export function getCanvasOverlayScale(scene: Phaser.Scene): CanvasOverlayScale {
  const canvas = scene.game.canvas;
  const rect = canvas.getBoundingClientRect();
  return {
    rect,
    scaleX: rect.width / GAME_WIDTH,
    scaleY: rect.height / GAME_HEIGHT,
  };
}

export function createOverlayHost(
  scene: Phaser.Scene,
  centerYOffset = 0,
): { host: HTMLDivElement; scale: CanvasOverlayScale } {
  const scale = getCanvasOverlayScale(scene);
  const centerScreenX = scale.rect.left + (GAME_WIDTH / 2) * scale.scaleX;
  const centerScreenY = scale.rect.top + (GAME_HEIGHT / 2 + centerYOffset) * scale.scaleY;

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = `${centerScreenX}px`;
  host.style.top = `${centerScreenY}px`;
  host.style.transform = 'translate(-50%, -50%)';
  host.style.display = 'flex';
  host.style.flexDirection = 'column';
  host.style.alignItems = 'center';
  host.style.gap = `${10 * scale.scaleY}px`;
  host.style.zIndex = '1000';
  host.style.pointerEvents = 'auto';
  ensureOverlayFormStyles();
  document.body.appendChild(host);
  return { host, scale };
}

export function styleOverlayTextInput(
  input: HTMLInputElement,
  scaleX: number,
  scaleY: number,
  width: number,
): void {
  ensureOverlayFormStyles();
  input.classList.add('fl-overlay-input');
  input.style.width = `${width * scaleX}px`;
  input.style.padding = `${4 * scaleY}px ${6 * scaleX}px`;
  input.style.fontSize = `${12 * scaleY}px`;
}

export function flashOverlayInputError(input: HTMLInputElement, durationMs = 1200): void {
  input.style.borderColor = '#ff3355';
  input.style.color = '#ff6688';
  input.style.boxShadow = '0 0 8px rgba(255, 51, 85, 0.55)';
  window.setTimeout(() => {
    input.style.borderColor = '';
    input.style.color = '';
    input.style.boxShadow = '';
  }, durationMs);
}

export function styleOverlayButton(
  btn: HTMLButtonElement,
  scaleX: number,
  scaleY: number,
  variant: boolean | OverlayButtonKind = false,
): void {
  ensureOverlayFormStyles();
  const kind = resolveOverlayButtonKind(variant);
  btn.className = kind === 'default' ? 'fl-overlay-btn' : `fl-overlay-btn fl-overlay-btn--${kind}`;
  btn.style.padding = `${6 * scaleY}px ${14 * scaleX}px`;
  btn.style.fontSize = `${12 * scaleY}px`;
}

/**
 * Stop Phaser from swallowing keys while an HTML field is focused (WASD, etc.).
 */
export function attachPhaserSafeKeyboard(
  scene: Phaser.Scene,
  element: HTMLElement,
): () => void {
  const kb = scene.input.keyboard;
  const stopKey = (event: Event) => {
    event.stopPropagation();
  };

  const onFocus = () => {
    if (kb) kb.enabled = false;
  };
  const onBlur = (event: FocusEvent) => {
    if (event.relatedTarget instanceof Node && element.contains(event.relatedTarget)) return;
    if (kb) kb.enabled = true;
  };

  element.addEventListener('keydown', stopKey);
  element.addEventListener('keyup', stopKey);
  element.addEventListener('focusin', onFocus);
  element.addEventListener('focusout', onBlur);

  return () => {
    element.removeEventListener('keydown', stopKey);
    element.removeEventListener('keyup', stopKey);
    element.removeEventListener('focusin', onFocus);
    element.removeEventListener('focusout', onBlur);
    if (kb) kb.enabled = true;
  };
}
