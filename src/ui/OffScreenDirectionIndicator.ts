const FONT = 'Courier New';
const VISIBILITY_PAD = 40;
const ARROW_INSET = 110;

export interface OffScreenIndicatorStyle {
  arrowColor: string;
  labelColor: string;
  label: string;
}

export const MORTAR_OFFSCREEN_STYLE: OffScreenIndicatorStyle = {
  arrowColor: '#ff5533',
  labelColor: '#ff8866',
  label: 'MORTAR',
};

export const CEO_OFFSCREEN_STYLE: OffScreenIndicatorStyle = {
  arrowColor: '#cc66ff',
  labelColor: '#e8a0ff',
  label: 'CEO',
};

/** Arrow + label pinned to the screen edge pointing at an off-screen world target. */
export class OffScreenDirectionIndicator {
  private scene: Phaser.Scene;
  private container: Phaser.GameObjects.Container;
  private arrow: Phaser.GameObjects.Text;
  private label: Phaser.GameObjects.Text;
  private style: OffScreenIndicatorStyle;
  private getTarget?: () => { x: number; y: number } | undefined;
  private visible = false;

  constructor(scene: Phaser.Scene, style: OffScreenIndicatorStyle = MORTAR_OFFSCREEN_STYLE) {
    this.scene = scene;
    this.style = style;
    this.container = scene.add.container(0, 0).setDepth(460).setScrollFactor(0).setVisible(false);

    this.arrow = scene.add
      .text(0, 0, '▶', {
        fontFamily: FONT,
        fontSize: '22px',
        color: style.arrowColor,
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    this.label = scene.add
      .text(0, 18, style.label, {
        fontFamily: FONT,
        fontSize: '9px',
        color: style.labelColor,
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    this.container.add([this.arrow, this.label]);
  }

  track(getTarget: () => { x: number; y: number } | undefined): void {
    this.getTarget = getTarget;
  }

  hide(): void {
    this.visible = false;
    this.container.setVisible(false);
  }

  destroy(): void {
    this.container.destroy(true);
  }

  update(): void {
    const target = this.getTarget?.();
    if (!target) {
      this.hide();
      return;
    }

    const cam = this.scene.cameras.main;
    const sx = target.x - cam.scrollX;
    const sy = target.y - cam.scrollY;

    if (
      sx >= VISIBILITY_PAD &&
      sx <= cam.width - VISIBILITY_PAD &&
      sy >= VISIBILITY_PAD &&
      sy <= cam.height - VISIBILITY_PAD
    ) {
      this.hide();
      return;
    }

    const cx = cam.width / 2;
    const cy = cam.height / 2;
    const dx = sx - cx;
    const dy = sy - cy;
    const angle = Math.atan2(dy, dx);

    const halfW = cam.width / 2 - ARROW_INSET;
    const halfH = cam.height / 2 - ARROW_INSET;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    const scale = Math.min(
      absDx > 0.001 ? halfW / absDx : Number.POSITIVE_INFINITY,
      absDy > 0.001 ? halfH / absDy : Number.POSITIVE_INFINITY,
    );

    const edgeX = cx + dx * scale;
    const edgeY = cy + dy * scale;

    this.container.setPosition(edgeX, edgeY);
    this.arrow.setRotation(angle);
    this.arrow.setColor(this.style.arrowColor);
    this.label.setColor(this.style.labelColor);

    if (!this.visible) {
      this.visible = true;
      this.container.setVisible(true);
      this.container.setAlpha(0.85);
    }

    const pulse = 0.85 + Math.sin(this.scene.time.now * 0.008) * 0.15;
    this.container.setAlpha(pulse);
    this.arrow.setScale(1 + Math.sin(this.scene.time.now * 0.012) * 0.08);
  }
}
