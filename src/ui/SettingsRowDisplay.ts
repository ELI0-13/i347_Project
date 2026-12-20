import { COLORS } from '../config/GameConfig';
import { isVolumeSliderRow } from './SettingsTabConfig';
import type { SettingRowDef, SettingsTabId } from './SettingsTabConfig';
import {
  attachVolumeSliderInput,
  getVolumeSliderLayout,
  paintVolumeSlider,
  pointerXOnGameCanvas,
  volumeLevelFromLayout,
} from './SettingsVolumeSlider';

const FONT = 'Courier New';

export interface SettingsRowSlot {
  line: Phaser.GameObjects.Text;
  bindBg: Phaser.GameObjects.Rectangle;
  bindValue: Phaser.GameObjects.Text;
  sliderTrack?: Phaser.GameObjects.Rectangle;
  sliderFill?: Phaser.GameObjects.Rectangle;
  sliderThumb?: Phaser.GameObjects.Rectangle;
  /** Invisible tap target — kept on top so % label / fill never steal clicks. */
  sliderHit?: Phaser.GameObjects.Rectangle;
}

export interface SettingsRowLayoutMetrics {
  panelCenterX: number;
  panelW: number;
  labelInset: number;
  bindInset: number;
  bindBtnH: number;
  bindBtnMinW: number;
}

export function getSettingsRowLayoutMetrics(
  panelCenterX: number,
  panelW: number,
): SettingsRowLayoutMetrics {
  return {
    panelCenterX,
    panelW,
    labelInset: 28,
    bindInset: 24,
    bindBtnH: 24,
    bindBtnMinW: 72,
  };
}

export {
  attachVolumeSliderInput,
  getVolumeSliderLayout,
  pointerXOnGameCanvas,
  volumeLevelFromLayout,
};

export function isValuePillInteractive(row: SettingRowDef): boolean {
  if (isVolumeSliderRow(row.id)) return false;
  return row.kind === 'binding' || row.kind === 'setting' || row.kind === 'action';
}

export function createSettingsRowSlot(
  scene: Phaser.Scene,
  y: number,
  metrics: SettingsRowLayoutMetrics,
  fontSize: number,
  scrollFactor = 0,
): SettingsRowSlot {
  const labelX = metrics.panelCenterX - metrics.panelW / 2 + metrics.labelInset;
  const bindRightX = metrics.panelCenterX + metrics.panelW / 2 - metrics.bindInset;

  const line = scene.add
    .text(labelX, y, '', {
      fontFamily: FONT,
      fontSize: `${fontSize}px`,
      color: '#888899',
    })
    .setOrigin(0, 0.5)
    .setScrollFactor(scrollFactor)
    .setInteractive({ useHandCursor: true, padding: { x: 6, y: 8 } });

  const bindBg = scene.add
    .rectangle(bindRightX, y, metrics.bindBtnMinW, metrics.bindBtnH, 0x101820, 0.94)
    .setOrigin(1, 0.5)
    .setStrokeStyle(2, COLORS.neonCyan, 0.5)
    .setScrollFactor(scrollFactor)
    .setInteractive({ useHandCursor: true });

  const bindValue = scene.add
    .text(bindRightX - 12, y, '', {
      fontFamily: FONT,
      fontSize: `${Math.max(9, fontSize - 1)}px`,
      color: '#00f5d4',
      fontStyle: 'bold',
    })
    .setOrigin(1, 0.5)
    .setScrollFactor(scrollFactor);

  const sliderTrack = scene.add
    .rectangle(bindRightX, y, 120, 8, 0x0c1018, 1)
    .setOrigin(0.5, 0.5)
    .setStrokeStyle(1, 0x445566, 0.65)
    .setScrollFactor(scrollFactor)
    .setVisible(false);

  const sliderFill = scene.add
    .rectangle(bindRightX, y, 4, 6, COLORS.neonCyan, 0.75)
    .setOrigin(0, 0.5)
    .setScrollFactor(scrollFactor)
    .setVisible(false);

  const sliderThumb = scene.add
    .rectangle(bindRightX, y, 10, 20, 0xe8ffff, 1)
    .setOrigin(0.5, 0.5)
    .setStrokeStyle(2, COLORS.neonCyan, 1)
    .setScrollFactor(scrollFactor)
    .setVisible(false);

  const sliderHit = scene.add
    .rectangle(bindRightX, y, 120, 24, 0x000000, 0)
    .setOrigin(0.5, 0.5)
    .setScrollFactor(scrollFactor)
    .setVisible(false);

  return { line, bindBg, bindValue, sliderTrack, sliderFill, sliderThumb, sliderHit };
}

export function setSettingsRowSlotVisible(slot: SettingsRowSlot, visible: boolean): void {
  slot.line.setVisible(visible);
  slot.bindBg.setVisible(visible);
  slot.bindValue.setVisible(visible);
  slot.sliderTrack?.setVisible(visible);
  slot.sliderFill?.setVisible(visible);
  slot.sliderThumb?.setVisible(visible);
  slot.sliderHit?.setVisible(visible);

  if (!visible) {
    slot.line.disableInteractive();
    slot.bindBg.disableInteractive();
    slot.bindValue.disableInteractive();
    slot.sliderTrack?.removeInteractive();
    slot.sliderHit?.removeInteractive();
  }
}

function truncateValueText(text: Phaser.GameObjects.Text, value: string, maxWidth: number): string {
  text.setText(value);
  if (text.width <= maxWidth) return value;
  let trimmed = value;
  while (trimmed.length > 1 && text.width > maxWidth) {
    trimmed = `${trimmed.slice(0, -1)}`;
    text.setText(`${trimmed}…`);
  }
  return text.text;
}

function enableValuePillInput(slot: SettingsRowSlot): void {
  slot.bindBg.setInteractive({ useHandCursor: true });
  slot.bindValue.removeInteractive();
  slot.bindValue.setInteractive({ useHandCursor: true });
}

function applyValuePillGeometry(
  slot: SettingsRowSlot,
  metrics: SettingsRowLayoutMetrics,
  y: number,
  displayValue: string,
  fontSize: number,
): void {
  const bindRightX = metrics.panelCenterX + metrics.panelW / 2 - metrics.bindInset;
  const padX = 12;
  const maxBtnW = Math.floor(metrics.panelW * 0.42);
  const maxTextW = maxBtnW - padX * 2;

  slot.bindValue.setFontSize(`${Math.max(9, fontSize - 1)}px`);
  const shown = truncateValueText(slot.bindValue, displayValue, maxTextW);
  slot.bindValue.setText(shown);

  const btnW = Math.min(maxBtnW, Math.max(metrics.bindBtnMinW, slot.bindValue.width + padX * 2));
  slot.bindBg.setPosition(bindRightX, y);
  slot.bindBg.setSize(btnW, metrics.bindBtnH);
  slot.bindValue.setPosition(bindRightX - padX, y);
}

function hideVolumeSlider(slot: SettingsRowSlot): void {
  slot.sliderTrack?.setVisible(false);
  slot.sliderTrack?.removeInteractive();
  slot.sliderFill?.setVisible(false);
  slot.sliderThumb?.setVisible(false);
  slot.sliderHit?.setVisible(false);
  slot.sliderHit?.removeInteractive();
  slot.bindValue.removeInteractive();
}

function applyVolumeSliderRow(
  slot: SettingsRowSlot,
  metrics: SettingsRowLayoutMetrics,
  y: number,
  value: string,
  volumeLevel: number,
  opts: {
    selected: boolean;
    bindHovered: boolean;
    dragging: boolean;
    fontSize: number;
  },
): void {
  if (!slot.sliderTrack || !slot.sliderFill || !slot.sliderThumb) return;

  slot.bindBg.removeInteractive();
  slot.bindBg.setVisible(false);
  slot.sliderTrack.setVisible(true);
  slot.sliderFill.setVisible(true);
  slot.sliderThumb.setVisible(true);
  slot.bindValue.setVisible(true);
  slot.bindValue.removeInteractive();

  const layout = getVolumeSliderLayout(metrics, y);
  paintVolumeSlider(
    {
      sliderTrack: slot.sliderTrack,
      sliderFill: slot.sliderFill,
      sliderThumb: slot.sliderThumb,
      bindValue: slot.bindValue,
    },
    layout,
    volumeLevel,
    value,
    {
      selected: opts.selected,
      hovered: opts.bindHovered,
      dragging: opts.dragging,
      fontSize: opts.fontSize,
    },
  );

  slot.sliderTrack.removeInteractive();
  slot.sliderFill.removeInteractive();
  slot.sliderThumb.removeInteractive();

  if (slot.sliderHit) {
    const hitH = 24;
    slot.sliderHit.setPosition(
      layout.trackLeft + layout.trackWidth / 2,
      layout.trackCenterY,
    );
    slot.sliderHit.setSize(layout.trackWidth, hitH);
    slot.sliderHit.setVisible(true);
    if (!slot.sliderHit.input?.enabled) {
      slot.sliderHit.setInteractive({ useHandCursor: true });
    }
  }
}

export function applySettingsRowSlot(
  slot: SettingsRowSlot,
  opts: {
    tabId: SettingsTabId;
    row: SettingRowDef;
    value: string;
    selected: boolean;
    selectedMarker: '▶' | '▸';
    metrics: SettingsRowLayoutMetrics;
    y: number;
    fontSize?: number;
    volumeLevel?: number;
    listening?: boolean;
    bindHovered?: boolean;
    volumeDragging?: boolean;
  },
): void {
  const {
    row,
    value,
    selected,
    selectedMarker,
    metrics,
    y,
    listening,
    bindHovered,
    volumeDragging,
    fontSize = 13,
  } = opts;

  slot.line.setY(y);
  slot.bindBg.setY(y);
  slot.bindValue.setY(y);
  slot.sliderTrack?.setY(y);
  slot.sliderFill?.setY(y);
  slot.sliderThumb?.setY(y);

  if (!slot.line.input) {
    slot.line.setInteractive({ useHandCursor: true, padding: { x: 6, y: 8 } });
  }

  const prefix = selected ? `${selectedMarker} ` : '  ';
  slot.line.setOrigin(0, 0.5);
  slot.line.setX(metrics.panelCenterX - metrics.panelW / 2 + metrics.labelInset);
  slot.line.setText(`${prefix}${row.label}`);
  slot.line.setColor(selected ? '#00f5d4' : '#c8c8d8');

  if (isVolumeSliderRow(row.id) && opts.volumeLevel !== undefined) {
    applyVolumeSliderRow(slot, metrics, y, value, opts.volumeLevel, {
      selected,
      bindHovered: Boolean(bindHovered),
      dragging: Boolean(volumeDragging),
      fontSize,
    });
    return;
  }

  hideVolumeSlider(slot);
  slot.bindBg.setVisible(true);
  slot.bindValue.setVisible(true);
  applyValuePillGeometry(slot, metrics, y, value, fontSize);

  if (row.kind === 'info') {
    slot.bindBg.setFillStyle(0x101820, 0.75);
    slot.bindBg.setStrokeStyle(1, 0x444455, 0.4);
    slot.bindValue.setColor('#888899');
    slot.bindBg.disableInteractive();
    slot.bindValue.disableInteractive();
    return;
  }

  if (row.kind === 'binding' && listening) {
    slot.bindBg.setFillStyle(0x2a2410, 1);
    slot.bindBg.setStrokeStyle(2, 0xffaa00, 1);
    slot.bindValue.setColor('#ffcc55');
    enableValuePillInput(slot);
    return;
  }

  const hovered = Boolean(bindHovered);
  const isOff = value === 'OFF';
  const isOn = value === 'ON';

  slot.bindBg.setFillStyle(
    hovered ? 0x1a2a28 : selected ? 0x141f22 : 0x101820,
    0.98,
  );
  slot.bindBg.setStrokeStyle(
    2,
    hovered || selected ? COLORS.neonCyan : 0x557799,
    hovered ? 1 : selected ? 0.9 : 0.55,
  );

  if (isOff) {
    slot.bindValue.setColor(hovered || selected ? '#aaaaaa' : '#666677');
  } else if (isOn || row.kind === 'action') {
    slot.bindValue.setColor(hovered || selected ? '#ffffff' : '#00f5d4');
  } else {
    slot.bindValue.setColor(hovered || selected ? '#ffffff' : '#99ddff');
  }

  if (isValuePillInteractive(row)) {
    enableValuePillInput(slot);
  } else {
    slot.bindBg.disableInteractive();
    slot.bindValue.disableInteractive();
  }
}
