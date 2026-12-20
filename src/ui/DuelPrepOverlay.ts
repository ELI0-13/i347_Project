import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config/GameConfig';
import { SongRegistry } from '../systems/SongRegistry';

const FONT = 'Courier New';
const PANEL_W = 500;
const PANEL_H = 220;

export class DuelPrepOverlay {
  private scene: Phaser.Scene;
  private root?: Phaser.GameObjects.Container;
  private statusText?: Phaser.GameObjects.Text;
  private songText?: Phaser.GameObjects.Text;
  private progressBg?: Phaser.GameObjects.Rectangle;
  private progressFill?: Phaser.GameObjects.Rectangle;
  private downloadBtnBg?: Phaser.GameObjects.Rectangle;
  private downloadBtnLabel?: Phaser.GameObjects.Text;
  private onDownload?: () => void;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  show(songId: string, round: number): void {
    if (!this.root) this.build();

    let songName = songId;
    try {
      songName = SongRegistry.get(songId).name;
    } catch {
      // keep id
    }

    this.songText?.setText(`ROUND ${round}  ·  ${songName}`);
    this.setStatus('Checking track…');
    this.setProgress(0);
    this.setDownloadVisible(false);
    this.root?.setVisible(true);
  }

  hide(): void {
    this.root?.setVisible(false);
  }

  destroy(): void {
    this.root?.destroy(true);
    this.root = undefined;
    this.statusText = undefined;
    this.songText = undefined;
    this.progressBg = undefined;
    this.progressFill = undefined;
    this.downloadBtnBg = undefined;
    this.downloadBtnLabel = undefined;
  }

  setStatus(text: string): void {
    this.statusText?.setText(text);
  }

  setProgress(fraction: number): void {
    if (!this.progressFill || !this.progressBg) return;
    const barW = PANEL_W - 80;
    this.progressFill.width = barW * Phaser.Math.Clamp(fraction, 0, 1);
    this.progressFill.setVisible(fraction > 0 && fraction < 1);
    this.progressBg.setVisible(fraction > 0 && fraction < 1);
  }

  setDownloadHandler(handler: () => void): void {
    this.onDownload = handler;
  }

  setDownloadVisible(visible: boolean): void {
    this.downloadBtnBg?.setVisible(visible);
    this.downloadBtnLabel?.setVisible(visible);
    if (visible) {
      this.progressBg?.setVisible(false);
      this.progressFill?.setVisible(false);
    }
  }

  private build(): void {
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    const panelTop = cy - PANEL_H / 2;

    this.root = this.scene.add.container(0, 0).setDepth(2500).setScrollFactor(0);

    this.root.add(
      this.scene.add.rectangle(cx, cy, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.82),
    );

    this.root.add(
      this.scene.add
        .rectangle(cx, cy, PANEL_W, PANEL_H, COLORS.bg, 0.96)
        .setStrokeStyle(2, COLORS.neonYellow, 0.7),
    );

    this.root.add(
      this.scene.add.text(cx, panelTop + 20, 'SYNCING DUEL TRACK', {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#ffea00',
      }).setOrigin(0.5, 0),
    );

    this.songText = this.scene.add.text(cx, panelTop + 48, '', {
      fontFamily: FONT,
      fontSize: '12px',
      color: '#00f5d4',
      align: 'center',
      wordWrap: { width: PANEL_W - 40 },
    }).setOrigin(0.5, 0);
    this.root.add(this.songText);

    this.statusText = this.scene.add.text(cx, cy + 8, '', {
      fontFamily: FONT,
      fontSize: '11px',
      color: '#ccccdd',
      align: 'center',
      wordWrap: { width: PANEL_W - 48 },
    }).setOrigin(0.5, 0.5);
    this.root.add(this.statusText);

    const barW = PANEL_W - 80;
    this.progressBg = this.scene.add
      .rectangle(cx, cy + 52, barW, 8, 0x101018, 0.95)
      .setStrokeStyle(1, COLORS.neonCyan, 0.35)
      .setVisible(false);
    this.progressFill = this.scene.add
      .rectangle(cx - barW / 2, cy + 52, 0, 6, COLORS.neonCyan, 0.9)
      .setOrigin(0, 0.5)
      .setVisible(false);
    this.root.add([this.progressBg, this.progressFill]);

    this.downloadBtnLabel = this.scene.add.text(cx, cy + 52, '[ RETRY DOWNLOAD ]', {
      fontFamily: FONT,
      fontSize: '13px',
      color: '#00ff88',
      fontStyle: 'bold',
    }).setOrigin(0.5).setVisible(false);

    const btnW = this.downloadBtnLabel.width + 32;
    const btnH = 30;
    this.downloadBtnBg = this.scene.add
      .rectangle(cx, cy + 52, btnW, btnH, 0x0a2818, 0.95)
      .setStrokeStyle(1, 0x00ff88, 0.65)
      .setVisible(false)
      .setInteractive({ useHandCursor: true });

    this.downloadBtnBg.on('pointerover', () => {
      this.downloadBtnBg?.setFillStyle(0x123828, 0.98);
      this.downloadBtnLabel?.setColor('#88ffbb');
    });
    this.downloadBtnBg.on('pointerout', () => {
      this.downloadBtnBg?.setFillStyle(0x0a2818, 0.95);
      this.downloadBtnLabel?.setColor('#00ff88');
    });
    this.downloadBtnBg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.leftButtonDown()) return;
      this.onDownload?.();
    });

    this.root.add([this.downloadBtnBg, this.downloadBtnLabel]);

    this.root.add(
      this.scene.add.text(cx, panelTop + PANEL_H - 28, 'Both players need the same music before the countdown.', {
        fontFamily: FONT,
        fontSize: '9px',
        color: '#666677',
        align: 'center',
        wordWrap: { width: PANEL_W - 36 },
      }).setOrigin(0.5, 0),
    );

    this.root.setVisible(false);
  }
}
