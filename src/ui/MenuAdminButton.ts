import { COLORS, MENU_LAYOUT } from '../config/GameConfig';
import { isAdminAccessAllowed } from '../systems/AdminAccessService';

const FONT = 'Courier New';
const BTN_W = 108;
const BTN_H = 26;

export class MenuAdminButton {
  private scene: Phaser.Scene;
  private root?: Phaser.GameObjects.Container;
  private onOpen: () => void;

  constructor(scene: Phaser.Scene, onOpen: () => void) {
    this.scene = scene;
    this.onOpen = onOpen;
  }

  show(): void {
    if (!isAdminAccessAllowed()) {
      this.hide();
      return;
    }
    if (this.root) {
      this.root.setVisible(true);
      return;
    }

    this.root = this.scene.add
      .container(MENU_LAYOUT.accountBtnX, MENU_LAYOUT.adminBtnY)
      .setDepth(80);

    const bg = this.scene.add
      .rectangle(0, 0, BTN_W, BTN_H, 0x101018, 0.92)
      .setStrokeStyle(1.5, COLORS.neonPink, 0.65)
      .setInteractive({ useHandCursor: true });

    const label = this.scene.add
      .text(0, 0, 'ADMIN', {
        fontFamily: FONT,
        fontSize: '12px',
        color: '#ff006e',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    bg.on('pointerover', () => {
      bg.setStrokeStyle(1.5, COLORS.neonCyan, 0.9);
      label.setColor('#00f5d4');
    });
    bg.on('pointerout', () => {
      bg.setStrokeStyle(1.5, COLORS.neonPink, 0.65);
      label.setColor('#ff006e');
    });
    bg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointer.event.stopPropagation();
      this.onOpen();
    });

    this.root.add([bg, label]);
  }

  hide(): void {
    this.root?.setVisible(false);
  }

  refresh(): void {
    if (isAdminAccessAllowed()) this.show();
    else this.hide();
  }

  destroy(): void {
    this.root?.destroy(true);
    this.root = undefined;
  }
}
