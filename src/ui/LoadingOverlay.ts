import {
  applyBootStartupOptions,
  dismissPhotosensitivityWarning,
  hasCompletedBeatSync,
  loadSettings,
  shouldShowPhotosensitivityWarning,
} from '../core/GameSettings';
import { COLORS } from '../config/GameConfig';
import { WHATS_NEW } from '../config/WhatsNew';
import { createDomUiScrollBar } from './UiScrollBar';

type BootToggleId = 'lazy' | 'potato' | 'reduced' | 'gore';

interface BootToggleControl {
  id: BootToggleId;
  button: HTMLButtonElement;
  stateEl: HTMLElement;
  isOn: () => boolean;
  setOn: (on: boolean) => void;
}

/** Full-screen boot progress — options, loading, and title gate before the main menu. */
export const LoadingOverlay = {
  /** Mandatory photosensitivity notice — shown before boot options or loading. */
  showPhotosensitivityWarning(): Promise<void> {
    if (!shouldShowPhotosensitivityWarning()) {
      return Promise.resolve();
    }

    const warning = document.getElementById('loading-epilepsy-warning');
    const bootOptions = document.getElementById('loading-boot-options');
    const progress = document.getElementById('loading-progress');
    const prompt = document.getElementById('loading-prompt');
    const skipCheckbox = document.getElementById('epilepsy-warning-skip') as HTMLInputElement | null;

    if (!warning) return Promise.resolve();

    if (skipCheckbox) skipCheckbox.checked = false;

    bootOptions?.setAttribute('hidden', '');
    progress?.setAttribute('hidden', '');
    prompt?.setAttribute('hidden', '');
    warning.removeAttribute('hidden');

    const isDismissControl = (target: EventTarget | null): boolean => {
      if (!(target instanceof Node)) return false;
      if (skipCheckbox?.contains(target)) return true;
      if (document.getElementById('loading-whats-new')?.contains(target)) return true;
      return target === skipCheckbox;
    };

    return new Promise((resolve) => {
      const finish = (): void => {
        dismissPhotosensitivityWarning(skipCheckbox?.checked ?? false);
        document.removeEventListener('pointerdown', onPointer);
        document.removeEventListener('keydown', onKey);
        warning.setAttribute('hidden', '');
        resolve();
      };

      const onPointer = (event: PointerEvent): void => {
        if (isDismissControl(event.target)) return;
        finish();
      };

      const onKey = (event: KeyboardEvent): void => {
        if (event.code !== 'Enter' && event.code !== 'Space') return;
        if (isDismissControl(event.target)) return;
        event.preventDefault();
        finish();
      };

      document.addEventListener('pointerdown', onPointer);
      document.addEventListener('keydown', onKey);
    });
  },

  /** Populates the top “what's new” block from `src/config/WhatsNew.ts`. */
  initWhatsNew(): void {
    const body = WHATS_NEW.body.trim();
    const block = document.getElementById('loading-whats-new');
    const headingEl = document.getElementById('loading-whats-new-heading');
    const bodyEl = document.getElementById('loading-whats-new-body');
    if (!block || !headingEl || !bodyEl || body.length === 0) {
      block?.setAttribute('hidden', '');
      return;
    }
    headingEl.textContent = WHATS_NEW.heading.trim() || "WHAT'S NEW";
    bodyEl.textContent = body;
    block.removeAttribute('hidden');
    createDomUiScrollBar({ viewport: bodyEl, accent: COLORS.neonCyan });
  },

  /** Performance toggles + start — runs before Phaser boots (first-time players only). */
  showBootOptions(): Promise<void> {
    const bootOptions = document.getElementById('loading-boot-options');
    const progress = document.getElementById('loading-progress');

    if (hasCompletedBeatSync()) {
      bootOptions?.setAttribute('hidden', '');
      progress?.removeAttribute('hidden');
      return Promise.resolve();
    }

    bootOptions?.removeAttribute('hidden');
    progress?.setAttribute('hidden', '');

    const settings = loadSettings();
    let lazy = settings.lazyLoadAudio;
    let potato = false;
    let reduced = settings.reducedEffectsEnabled;
    let gore = settings.goreEnabled;
    let focusIndex = 0;

    const lazyToggle = document.getElementById('lazy-load-toggle');
    const lazyState = document.getElementById('lazy-load-state');
    const potatoToggle = document.getElementById('potato-mode-toggle');
    const potatoState = document.getElementById('potato-mode-state');
    const reducedToggle = document.getElementById('reduced-effects-toggle');
    const reducedState = document.getElementById('reduced-effects-state');
    const goreToggle = document.getElementById('gore-toggle');
    const goreState = document.getElementById('gore-state');

    if (
      !lazyToggle ||
      !lazyState ||
      !potatoToggle ||
      !potatoState ||
      !reducedToggle ||
      !reducedState ||
      !goreToggle ||
      !goreState
    ) {
      return Promise.resolve();
    }

    const toggles: BootToggleControl[] = [
      {
        id: 'lazy',
        button: lazyToggle as HTMLButtonElement,
        stateEl: lazyState,
        isOn: () => lazy,
        setOn: (on) => {
          lazy = on;
        },
      },
      {
        id: 'potato',
        button: potatoToggle as HTMLButtonElement,
        stateEl: potatoState,
        isOn: () => potato,
        setOn: (on) => {
          potato = on;
          if (on) {
            reduced = true;
            gore = false;
          }
        },
      },
      {
        id: 'reduced',
        button: reducedToggle as HTMLButtonElement,
        stateEl: reducedState,
        isOn: () => reduced,
        setOn: (on) => {
          if (!potato) {
            reduced = on;
          }
        },
      },
      {
        id: 'gore',
        button: goreToggle as HTMLButtonElement,
        stateEl: goreState,
        isOn: () => gore,
        setOn: (on) => {
          if (!potato) {
            gore = on;
          }
        },
      },
    ];

    const syncToggle = (toggle: BootToggleControl): void => {
      const on = toggle.isOn();
      toggle.stateEl.textContent = on ? 'ON' : 'OFF';
      toggle.button.setAttribute('aria-pressed', on ? 'true' : 'false');
      toggle.button.classList.toggle('boot-toggle--on', on);
    };

    const syncAll = (): void => {
      toggles.forEach(syncToggle);
      reducedToggle.toggleAttribute('disabled', potato);
      reducedToggle.classList.toggle('boot-toggle--disabled', potato);
      goreToggle.toggleAttribute('disabled', potato);
      goreToggle.classList.toggle('boot-toggle--disabled', potato);
      toggles.forEach((toggle, index) => {
        toggle.button.classList.toggle('boot-toggle--focus', index === focusIndex);
      });
    };

    const flipFocused = (): void => {
      const toggle = toggles[focusIndex];
      toggle.setOn(!toggle.isOn());
      syncAll();
    };

    const moveFocus = (delta: number): void => {
      focusIndex = (focusIndex + delta + toggles.length) % toggles.length;
      syncAll();
    };

    syncAll();

    return new Promise((resolve) => {
      const cleanup = (): void => {
        document.removeEventListener('pointerdown', onPointer);
        document.removeEventListener('keydown', onKey);
        toggles.forEach((toggle) => {
          toggle.button.removeEventListener('click', onToggleClick);
        });
      };

      const finish = (): void => {
        applyBootStartupOptions({
          lazyLoadAudio: lazy,
          potatoMode: potato,
          reducedEffectsEnabled: reduced,
          goreEnabled: gore,
        });
        bootOptions?.setAttribute('hidden', '');
        progress?.removeAttribute('hidden');
        cleanup();
        resolve();
      };

      const onToggleClick = (event: MouseEvent): void => {
        event.preventDefault();
        event.stopPropagation();
        const button = event.currentTarget as HTMLButtonElement;
        const index = toggles.findIndex((toggle) => toggle.button === button);
        if (index < 0) return;
        focusIndex = index;
        toggles[index].setOn(!toggles[index].isOn());
        syncAll();
      };

      const onPointer = (event: PointerEvent): void => {
        const target = event.target as Node;
        if (toggles.some((toggle) => toggle.button.contains(target))) return;
        if (document.getElementById('loading-whats-new')?.contains(target)) return;
        finish();
      };

      const onKey = (event: KeyboardEvent): void => {
        if (document.getElementById('loading-whats-new')?.contains(event.target as Node)) return;
        if (event.code === 'ArrowUp') {
          event.preventDefault();
          moveFocus(-1);
          return;
        }
        if (event.code === 'ArrowDown') {
          event.preventDefault();
          moveFocus(1);
          return;
        }
        if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
          event.preventDefault();
          flipFocused();
          return;
        }
        if (event.code !== 'Enter' && event.code !== 'Space') return;
        event.preventDefault();
        finish();
      };

      toggles.forEach((toggle) => {
        toggle.button.addEventListener('click', onToggleClick);
      });
      document.addEventListener('pointerdown', onPointer);
      document.addEventListener('keydown', onKey);
    });
  },

  setStatus(text: string): void {
    const el = getStatusEl();
    if (el) el.textContent = text;
  },

  setProgress(fraction: number): void {
    const pct = Math.round(clamp01(fraction) * 100);
    const fill = getFillEl();
    const label = getPercentEl();
    if (fill) fill.style.width = `${pct}%`;
    if (label) label.textContent = `${pct}%`;
    document.querySelector('.loading-bar-track')?.setAttribute('aria-valuenow', String(pct));
  },

  /** Swap the progress bar for a press-to-continue prompt on the same screen. */
  showEnterPrompt(): Promise<void> {
    const progress = document.getElementById('loading-progress');
    const prompt = document.getElementById('loading-prompt');
    progress?.setAttribute('hidden', '');
    prompt?.removeAttribute('hidden');
    getOverlayEl()?.setAttribute('aria-busy', 'false');

    return new Promise((resolve) => {
      const finish = (): void => {
        document.removeEventListener('pointerdown', onPointer);
        document.removeEventListener('keydown', onKey);
        resolve();
      };

      const onPointer = (): void => finish();
      const onKey = (event: KeyboardEvent): void => {
        if (event.code !== 'Enter' && event.code !== 'Space') return;
        event.preventDefault();
        finish();
      };

      document.addEventListener('pointerdown', onPointer);
      document.addEventListener('keydown', onKey);
    });
  },

  setEntering(): void {
    const label = document.querySelector('.loading-enter');
    if (label) label.textContent = 'ENTERING…';
  },

  async hide(): Promise<void> {
    const overlay = getOverlayEl();
    if (!overlay) return;
    overlay.classList.add('loading-overlay--hide');
    await sleep(420);
    overlay.style.display = 'none';
  },
};

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getOverlayEl(): HTMLElement | null {
  return document.getElementById('loading-overlay');
}

function getFillEl(): HTMLElement | null {
  return document.getElementById('loading-bar-fill');
}

function getStatusEl(): HTMLElement | null {
  return document.getElementById('loading-status');
}

function getPercentEl(): HTMLElement | null {
  return document.getElementById('loading-percent');
}
