import { COLORS, MENU_LAYOUT } from '../config/GameConfig';
import { getCurrentAccount } from '../systems/AccountService';

const FONT = 'Courier New';
const BTN_W = 108;
const BTN_H = 26;

export class MenuAccountButton {
  private scene: Phaser.Scene;
  private root?: Phaser.GameObjects.Container;
  private label?: Phaser.GameObjects.Text;
  private onOpen: () => void;

  constructor(scene: Phaser.Scene, onOpen: () => void) {
    this.scene = scene;
    this.onOpen = onOpen;
  }

  show(): void {
    if (this.root) {
      this.root.setVisible(true);
      this.refresh();
      return;
    }

    this.root = this.scene.add
      .container(MENU_LAYOUT.accountBtnX, MENU_LAYOUT.accountBtnY)
      .setDepth(80);

    const bg = this.scene.add
      .rectangle(0, 0, BTN_W, BTN_H, 0x101018, 0.92)
      .setStrokeStyle(1.5, COLORS.neonCyan, 0.65)
      .setInteractive({ useHandCursor: true });

    this.label = this.scene.add
      .text(0, 0, 'ACCOUNT', {
        fontFamily: FONT,
        fontSize: '12px',
        color: '#00f5d4',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    bg.on('pointerover', () => {
      bg.setStrokeStyle(1.5, COLORS.neonPink, 0.9);
      this.label?.setColor('#ff006e');
    });
    bg.on('pointerout', () => {
      bg.setStrokeStyle(1.5, COLORS.neonCyan, 0.65);
      this.label?.setColor('#00f5d4');
    });
    bg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointer.event.stopPropagation();
      this.onOpen();
    });

    this.root.add([bg, this.label]);
    this.refresh();
  }

  hide(): void {
    this.root?.setVisible(false);
  }

  refresh(): void {
    const username = getCurrentAccount()?.username ?? 'ACCOUNT';
    this.label?.setText(username.length > 12 ? `${username.slice(0, 11)}…` : username);
  }

  destroy(): void {
    this.root?.destroy(true);
    this.root = undefined;
    this.label = undefined;
  }
}
