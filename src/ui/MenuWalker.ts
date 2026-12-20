import { GAME_HEIGHT, GAME_WIDTH, PLAYER_SPEED } from '../config/GameConfig';
import { CHARACTER_DISPLAY_SIZE, KENNEY } from '../config/KenneyAssets';
import {
  attachMovementKeys,
  refreshMovementKeys,
  type MovementKeyGroup,
} from '../core/ControlBindings';
import { loadSettings } from '../core/GameSettings';
import { aimSpriteAt, getPointerWorld } from '../utils/AimHelper';
import { kenneyAssetsReady } from '../utils/KenneyLoader';

const EDGE_PAD = 22;
const STOP_DIST = 14;
const AIM_DEAD_ZONE = 28;
const POINTER_STILL_PX = 2;
const ARRIVE_RADIUS = 80;
const MOUSE_FOLLOW_SPEED = PLAYER_SPEED * 2.35;
const KEY_MOVE_SPEED = PLAYER_SPEED * 1.05;
const POINTER_SWITCH_PX = 4;

type MenuInputMode = 'mouse' | 'keyboard';

/** Player avatar with auto-switching mouse follow vs keyboard movement in menu scenes. */
export class MenuWalker {
  private scene: Phaser.Scene;
  private sprite: Phaser.Physics.Arcade.Sprite;
  private cursors: Phaser.Types.Input.Keyboard.CursorKeys;
  private moveKeys!: MovementKeyGroup;
  private enabled = true;
  private inputMode: MenuInputMode = 'mouse';
  private lastPointerScreenX = 0;
  private lastPointerScreenY = 0;
  private pointerTracked = false;
  private framePointerDelta = 0;
  private lastFacingAngle = -Math.PI / 2;

  constructor(scene: Phaser.Scene, x = GAME_WIDTH / 2, y = GAME_HEIGHT - 72) {
    this.scene = scene;
    const useKenney = kenneyAssetsReady(scene);

    if (useKenney) {
      this.sprite = scene.physics.add.sprite(x, y, KENNEY.atlas, KENNEY.playerFrame);
      this.sprite.setDisplaySize(CHARACTER_DISPLAY_SIZE.width, CHARACTER_DISPLAY_SIZE.height);
    } else {
      this.sprite = scene.physics.add.sprite(x, y, 'player');
    }

    this.sprite.setDepth(130);
    this.sprite.disableInteractive();
    this.sprite.setOrigin(0.5, 0.55);
    this.sprite.setCircle(useKenney ? 14 : 10);
    this.sprite.setCollideWorldBounds(false);

    const kb = scene.input.keyboard!;
    this.cursors = kb.createCursorKeys();
    this.moveKeys = attachMovementKeys(kb, loadSettings());
  }

  refreshKeyBindings(): void {
    const kb = this.scene.input.keyboard;
    if (!kb) return;
    this.moveKeys = refreshMovementKeys(kb, this.moveKeys, loadSettings());
  }

  get x(): number {
    return this.sprite.x;
  }

  get y(): number {
    return this.sprite.y;
  }

  setActive(active: boolean, depth = 130): void {
    this.enabled = active;
    this.sprite.setVisible(active);
    this.sprite.setActive(active);
    if (active) {
      this.sprite.setDepth(depth);
      this.pointerTracked = false;
    } else {
      this.sprite.setVelocity(0, 0);
      this.setInputMode('mouse');
    }
  }

  getSprite(): Phaser.Physics.Arcade.Sprite {
    return this.sprite;
  }

  getInputMode(): MenuInputMode {
    return this.inputMode;
  }

  update(): void {
    if (!this.enabled || !this.sprite.active) return;

    this.updateInputMode();

    if (this.inputMode === 'keyboard') {
      this.updateKeyboardMovement();
    } else {
      this.updateMouseMovement();
    }

    this.clampPosition();
  }

  destroy(): void {
    this.setInputMode('mouse');
    this.sprite.destroy();
  }

  private updateInputMode(): void {
    const pointer = this.scene.input.activePointer;
    if (!this.pointerTracked) {
      this.lastPointerScreenX = pointer.x;
      this.lastPointerScreenY = pointer.y;
      this.pointerTracked = true;
    }

    const pointerDelta = Math.hypot(
      pointer.x - this.lastPointerScreenX,
      pointer.y - this.lastPointerScreenY,
    );
    this.framePointerDelta = pointerDelta;
    this.lastPointerScreenX = pointer.x;
    this.lastPointerScreenY = pointer.y;

    const move = this.getMovementInput();
    const keysDown = move.vx !== 0 || move.vy !== 0;

    if (this.anyMovementKeyJustDown() || (this.inputMode === 'keyboard' && keysDown)) {
      this.setInputMode('keyboard');
    } else if ((pointerDelta >= POINTER_SWITCH_PX || pointer.isDown) && !keysDown) {
      this.setInputMode('mouse');
    }
  }

  private updateKeyboardMovement(): void {
    const move = this.getMovementInput();

    if (move.vx !== 0 || move.vy !== 0) {
      this.sprite.setVelocity(move.vx * KEY_MOVE_SPEED, move.vy * KEY_MOVE_SPEED);
      this.lastFacingAngle = Math.atan2(move.vy, move.vx);
    } else {
      this.sprite.setVelocity(0, 0);
    }

    this.sprite.setRotation(this.lastFacingAngle);
  }

  private updateMouseMovement(): void {
    const { x: targetX, y: targetY } = getPointerWorld(this.scene);
    const dx = targetX - this.sprite.x;
    const dy = targetY - this.sprite.y;
    const dist = Math.hypot(dx, dy);

    if (dist <= STOP_DIST) {
      this.sprite.setVelocity(0, 0);
    } else {
      const speedScale = Phaser.Math.Clamp(dist / ARRIVE_RADIUS, 0.22, 1);
      const speed = MOUSE_FOLLOW_SPEED * speedScale;
      this.sprite.setVelocity((dx / dist) * speed, (dy / dist) * speed);
    }

    const pointerStill = this.framePointerDelta < POINTER_STILL_PX;
    if (dist < AIM_DEAD_ZONE && pointerStill) {
      this.sprite.setRotation(this.lastFacingAngle);
      return;
    }

    this.lastFacingAngle = aimSpriteAt(this.sprite, this.sprite.x, this.sprite.y, targetX, targetY);
  }

  private getMovementInput(): { vx: number; vy: number } {
    let vx = 0;
    let vy = 0;

    if (this.cursors.left.isDown || this.moveKeys.left.isDown) vx -= 1;
    if (this.cursors.right.isDown || this.moveKeys.right.isDown) vx += 1;
    if (this.cursors.up.isDown || this.moveKeys.up.isDown) vy -= 1;
    if (this.cursors.down.isDown || this.moveKeys.down.isDown) vy += 1;

    if (vx !== 0 && vy !== 0) {
      vx *= 0.707;
      vy *= 0.707;
    }

    return { vx, vy };
  }

  private anyMovementKeyJustDown(): boolean {
    return (
      Phaser.Input.Keyboard.JustDown(this.cursors.left!) ||
      Phaser.Input.Keyboard.JustDown(this.cursors.right!) ||
      Phaser.Input.Keyboard.JustDown(this.cursors.up!) ||
      Phaser.Input.Keyboard.JustDown(this.cursors.down!) ||
      Phaser.Input.Keyboard.JustDown(this.moveKeys.up) ||
      Phaser.Input.Keyboard.JustDown(this.moveKeys.down) ||
      Phaser.Input.Keyboard.JustDown(this.moveKeys.left) ||
      Phaser.Input.Keyboard.JustDown(this.moveKeys.right)
    );
  }

  private setInputMode(mode: MenuInputMode): void {
    if (this.inputMode === mode) return;
    this.inputMode = mode;
    this.scene.input.setDefaultCursor(mode === 'keyboard' ? 'none' : 'default');
  }

  private clampPosition(): void {
    this.sprite.x = Phaser.Math.Clamp(this.sprite.x, EDGE_PAD, GAME_WIDTH - EDGE_PAD);
    this.sprite.y = Phaser.Math.Clamp(this.sprite.y, EDGE_PAD + 48, GAME_HEIGHT - EDGE_PAD);
  }
}
