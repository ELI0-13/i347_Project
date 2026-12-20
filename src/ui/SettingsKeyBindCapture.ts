import Phaser from 'phaser';
import {
  actionAcceptsMouseBinding,
  applyKeyBinding,
  bindableActionLabel,
  formatKeyCode,
  pointerButtonToBindingCode,
  rowIdToBindableAction,
  type BindableAction,
} from '../core/ControlBindings';
import { saveSettings, type GameSettings } from '../core/GameSettings';
import type { SettingRowId } from './SettingsTabConfig';

export class SettingsKeyBindCapture {
  private scene: Phaser.Scene;
  private listening = false;
  private action: BindableAction | null = null;
  private keyHandler?: (event: KeyboardEvent) => void;
  private pointerHandler?: (pointer: Phaser.Input.Pointer) => void;
  private listenTimer?: Phaser.Time.TimerEvent;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  isListening(): boolean {
    return this.listening;
  }

  getListeningAction(): BindableAction | null {
    return this.action;
  }

  start(
    rowId: SettingRowId,
    settings: GameSettings,
    onApplied: (next: GameSettings) => void,
    onRefresh: (prompt: string) => void,
  ): boolean {
    const action = rowIdToBindableAction(rowId);
    if (!action) return false;

    this.stop();
    this.listening = true;
    this.action = action;

    const acceptsMouse = actionAcceptsMouseBinding(action);
    const prompt = acceptsMouse
      ? `Press a key or click a mouse button for ${bindableActionLabel(action)}…   ESC — cancel`
      : `Press a key for ${bindableActionLabel(action)}…   ESC — cancel`;
    onRefresh(prompt);

    const finish = (code: number) => {
      const next = applyKeyBinding(settings, action, code);
      saveSettings(next);
      onApplied(next);
      this.stop();
      onRefresh(`Bound to ${formatKeyCode(code)}`);
      this.scene.time.delayedCall(900, () => onRefresh(''));
    };

    this.keyHandler = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.keyCode === Phaser.Input.Keyboard.KeyCodes.ESC) {
        this.stop();
        onRefresh('');
        return;
      }
      finish(event.keyCode);
    };

    if (acceptsMouse) {
      this.pointerHandler = (pointer: Phaser.Input.Pointer) => {
        const code = pointerButtonToBindingCode(pointer.button);
        if (code === null) return;
        pointer.event.preventDefault();
        pointer.event.stopPropagation();
        finish(code);
      };
    }

    this.listenTimer = this.scene.time.delayedCall(50, () => {
      this.listenTimer = undefined;
      if (!this.listening) return;
      if (this.keyHandler) {
        this.scene.input.keyboard?.on('keydown', this.keyHandler);
      }
      if (this.pointerHandler) {
        this.scene.input.on('pointerdown', this.pointerHandler);
      }
    });
    return true;
  }

  stop(): void {
    this.listenTimer?.remove(false);
    this.listenTimer = undefined;
    if (this.keyHandler) {
      this.scene.input.keyboard?.off('keydown', this.keyHandler);
    }
    if (this.pointerHandler) {
      this.scene.input.off('pointerdown', this.pointerHandler);
    }
    this.listening = false;
    this.action = null;
    this.keyHandler = undefined;
    this.pointerHandler = undefined;
  }
}
