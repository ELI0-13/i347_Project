import { Crosshair } from '../core/Crosshair';

export interface FlatlineTitleOptions {
  centerX: number;
  centerY: number;
  depth?: number;
  fontSize?: number;
}

/** Death-screen title: broken crosshair left of “Flatlined”. */
export function showFlatlineTitle(scene: Phaser.Scene, options: FlatlineTitleOptions): void {
  const depth = options.depth ?? 401;
  const fontSize = options.fontSize ?? 36;
  const centerX = options.centerX;
  const centerY = options.centerY;

  const text = scene.add
    .text(0, centerY, 'Flatlined', {
      fontFamily: 'Courier New',
      fontSize: `${fontSize}px`,
      color: '#ff3355',
      fontStyle: 'bold',
    })
    .setOrigin(0, 0.5)
    .setScrollFactor(0)
    .setDepth(depth);

  const iconSpan = fontSize * 1.1;
  const gap = 14;
  const totalWidth = iconSpan + gap + text.width;
  const left = centerX - totalWidth / 2;

  const gfx = scene.add.graphics().setScrollFactor(0).setDepth(depth);
  Crosshair.drawBroken(gfx, left + iconSpan / 2, centerY, fontSize / 36);

  text.setX(left + iconSpan + gap);
}
