import Phaser from 'phaser';
import type { SettingRowId } from '../ui/SettingsTabConfig';
import type { GameSettings } from './GameSettings';
import { loadSettings } from './GameSettings';

export type MovementBindableAction = 'moveUp' | 'moveDown' | 'moveLeft' | 'moveRight';

export type CombatBindableAction = 'melee' | 'dash' | 'pause' | 'shoot' | 'shootAlt' | 'grenade' | 'reload' | 'medic' | 'bulletTime';

export type BindableAction = CombatBindableAction | MovementBindableAction;

/** Negative codes reserved for mouse buttons (not Phaser key codes). */
export const MOUSE_LEFT = -1;
export const MOUSE_RIGHT = -2;
export const MOUSE_MIDDLE = -3;

export interface KeyBindings {
  melee: number;
  dash: number;
  pause: number;
  shoot: number;
  shootAlt: number;
  grenade: number;
  reload: number;
  medic: number;
  bulletTime: number;
  moveUp: number;
  moveDown: number;
  moveLeft: number;
  moveRight: number;
}

export interface MovementKeyGroup {
  up: Phaser.Input.Keyboard.Key;
  down: Phaser.Input.Keyboard.Key;
  left: Phaser.Input.Keyboard.Key;
  right: Phaser.Input.Keyboard.Key;
}

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  melee: Phaser.Input.Keyboard.KeyCodes.F,
  dash: Phaser.Input.Keyboard.KeyCodes.SPACE,
  pause: Phaser.Input.Keyboard.KeyCodes.ESC,
  shoot: MOUSE_LEFT,
  shootAlt: Phaser.Input.Keyboard.KeyCodes.L,
  grenade: MOUSE_RIGHT,
  reload: Phaser.Input.Keyboard.KeyCodes.R,
  medic: Phaser.Input.Keyboard.KeyCodes.Q,
  bulletTime: Phaser.Input.Keyboard.KeyCodes.SHIFT,
  moveUp: Phaser.Input.Keyboard.KeyCodes.W,
  moveDown: Phaser.Input.Keyboard.KeyCodes.S,
  moveLeft: Phaser.Input.Keyboard.KeyCodes.A,
  moveRight: Phaser.Input.Keyboard.KeyCodes.D,
};

const BINDING_ROW_TO_ACTION: Partial<Record<SettingRowId, BindableAction>> = {
  controls_move_up: 'moveUp',
  controls_move_down: 'moveDown',
  controls_move_left: 'moveLeft',
  controls_move_right: 'moveRight',
  controls_melee: 'melee',
  controls_dash: 'dash',
  controls_pause: 'pause',
  controls_shoot: 'shoot',
  controls_shoot_alt: 'shootAlt',
  controls_grenade: 'grenade',
  controls_reload: 'reload',
  controls_medic: 'medic',
  controls_bullet_time: 'bulletTime',
};

export function getKeyBindings(settings?: GameSettings): KeyBindings {
  return {
    ...DEFAULT_KEY_BINDINGS,
    ...(settings?.keyBindings ?? {}),
  };
}

export function rowIdToBindableAction(rowId: SettingRowId): BindableAction | null {
  return BINDING_ROW_TO_ACTION[rowId] ?? null;
}

export function bindableActionLabel(action: BindableAction): string {
  switch (action) {
    case 'moveUp':
      return 'MOVE UP';
    case 'moveDown':
      return 'MOVE DOWN';
    case 'moveLeft':
      return 'MOVE LEFT';
    case 'moveRight':
      return 'MOVE RIGHT';
    case 'melee':
      return 'MELEE';
    case 'dash':
      return 'DASH';
    case 'pause':
      return 'PAUSE';
    case 'shoot':
      return 'SHOOT';
    case 'shootAlt':
      return 'SHOOT ALT';
    case 'grenade':
      return 'GRENADE';
    case 'reload':
      return 'RELOAD';
    case 'medic':
      return 'MEDIC';
    case 'bulletTime':
      return 'CHRONO';
  }
}

export function isMouseButtonCode(code: number): boolean {
  return code === MOUSE_LEFT || code === MOUSE_RIGHT || code === MOUSE_MIDDLE;
}

export function actionAcceptsMouseBinding(action: BindableAction): boolean {
  return action === 'shoot' || action === 'grenade' || action === 'melee';
}

export function pointerButtonToBindingCode(button: number): number | null {
  if (button === 0) return MOUSE_LEFT;
  if (button === 1) return MOUSE_MIDDLE;
  if (button === 2) return MOUSE_RIGHT;
  return null;
}

export function bindingCodeMatchesPointer(code: number, pointer: Phaser.Input.Pointer): boolean {
  if (code === MOUSE_LEFT) return pointer.leftButtonDown();
  if (code === MOUSE_RIGHT) return pointer.rightButtonDown();
  if (code === MOUSE_MIDDLE) return pointer.middleButtonDown();
  return false;
}

export function formatKeyCode(code: number): string {
  if (code === MOUSE_LEFT) return 'LMB';
  if (code === MOUSE_RIGHT) return 'RMB';
  if (code === MOUSE_MIDDLE) return 'MMB';
  const named: Record<number, string> = {
    [Phaser.Input.Keyboard.KeyCodes.ESC]: 'ESC',
    [Phaser.Input.Keyboard.KeyCodes.SPACE]: 'SPACE',
    [Phaser.Input.Keyboard.KeyCodes.ENTER]: 'ENTER',
    [Phaser.Input.Keyboard.KeyCodes.SHIFT]: 'SHIFT',
    [Phaser.Input.Keyboard.KeyCodes.CTRL]: 'CTRL',
    [Phaser.Input.Keyboard.KeyCodes.ALT]: 'ALT',
    [Phaser.Input.Keyboard.KeyCodes.TAB]: 'TAB',
    [Phaser.Input.Keyboard.KeyCodes.UP]: 'UP',
    [Phaser.Input.Keyboard.KeyCodes.DOWN]: 'DOWN',
    [Phaser.Input.Keyboard.KeyCodes.LEFT]: 'LEFT',
    [Phaser.Input.Keyboard.KeyCodes.RIGHT]: 'RIGHT',
  };
  if (named[code]) return named[code];
  if (code >= Phaser.Input.Keyboard.KeyCodes.A && code <= Phaser.Input.Keyboard.KeyCodes.Z) {
    return String.fromCharCode(code);
  }
  if (code >= Phaser.Input.Keyboard.KeyCodes.ZERO && code <= Phaser.Input.Keyboard.KeyCodes.NINE) {
    return String.fromCharCode(code);
  }
  return `KEY ${code}`;
}

export function attachMovementKeys(
  kb: Phaser.Input.Keyboard.KeyboardPlugin,
  settings?: GameSettings,
): MovementKeyGroup {
  const bindings = getKeyBindings(settings);
  return {
    up: kb.addKey(bindings.moveUp),
    down: kb.addKey(bindings.moveDown),
    left: kb.addKey(bindings.moveLeft),
    right: kb.addKey(bindings.moveRight),
  };
}

export function refreshMovementKeys(
  kb: Phaser.Input.Keyboard.KeyboardPlugin,
  group: MovementKeyGroup,
  settings?: GameSettings,
): MovementKeyGroup {
  kb.removeKey(group.up);
  kb.removeKey(group.down);
  kb.removeKey(group.left);
  kb.removeKey(group.right);
  return attachMovementKeys(kb, settings);
}

export function applyKeyBinding(
  settings: GameSettings,
  action: BindableAction,
  keyCode: number,
): GameSettings {
  return {
    ...settings,
    keyBindings: {
      ...getKeyBindings(settings),
      [action]: keyCode,
    },
  };
}

export function isPauseKey(event: KeyboardEvent, settings?: GameSettings): boolean {
  const bindings = settings ? getKeyBindings(settings) : getKeyBindings(loadSettings());
  return event.keyCode === bindings.pause;
}

export function bindPauseKey(scene: Phaser.Scene, handler: () => void): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (isPauseKey(event)) handler();
  };
  scene.input?.keyboard?.on('keydown', onKeyDown);
  return () => {
    scene.input?.keyboard?.off('keydown', onKeyDown);
  };
}
