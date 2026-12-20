import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config/GameConfig';
import { isLoggedIn } from '../systems/AccountService';
import {
  COSMETIC_CROSSHAIRS,
  COSMETIC_KILL_FX,
  COSMETIC_TRAILS,
  DEFAULT_COSMETIC_LOADOUT,
  getCosmeticLoadout,
  getCrosshairCosmeticColors,
  hexToRgb,
  rgbToHex,
  setCosmeticLoadout,
  type CosmeticCrosshairId,
  type CosmeticKillFxId,
  type CosmeticLoadout,
  type CosmeticTrailId,
} from '../systems/CosmeticStore';
import {
  canvasXToScrollFactorZeroWorld,
  pointerXOnGameCanvas,
} from './SettingsVolumeSlider';

const FONT = 'Courier New';
const DEPTH = 360;
const PANEL_W = 720;
const PANEL_H = 460;
const PREVIEW_W = 220;
const PREVIEW_H = 220;
/** Left column width reserved for options / color controls (preview sits to the right). */
const CONTENT_W = 400;
const SLIDER_TRACK_W = 150;

type CosmeticCategory = 'trail' | 'crosshair' | 'killFx' | 'colors';
type ColorTarget = 'playerColor' | 'crosshairColor' | 'crosshairPulseColor';
type RgbChannel = 'r' | 'g' | 'b';

interface CategoryDef {
  id: CosmeticCategory;
  title: string;
  options?: { id: string; label: string; hint: string }[];
}

const CATEGORIES: CategoryDef[] = [
  { id: 'trail', title: 'TRAIL', options: COSMETIC_TRAILS },
  { id: 'crosshair', title: 'SHAPE', options: COSMETIC_CROSSHAIRS },
  { id: 'killFx', title: 'KILL FX', options: COSMETIC_KILL_FX },
  { id: 'colors', title: 'COLORS' },
];

const COLOR_GROUPS: { target: ColorTarget; label: string }[] = [
  { target: 'playerColor', label: 'PLAYER' },
  { target: 'crosshairColor', label: 'CROSSHAIR' },
  { target: 'crosshairPulseColor', label: 'PULSE' },
];

interface SliderUi {
  target: ColorTarget;
  channel: RgbChannel;
  trackLeft: number;
  track: Phaser.GameObjects.Rectangle;
  fill: Phaser.GameObjects.Rectangle;
  thumb: Phaser.GameObjects.Rectangle;
  hit: Phaser.GameObjects.Rectangle;
  valueText: Phaser.GameObjects.Text;
  channelLabel: Phaser.GameObjects.Text;
}

export interface MenuCosmeticsPanelCallbacks {
  onClose: () => void;
}

export class MenuCosmeticsPanel {
  private scene: Phaser.Scene;
  private callbacks: MenuCosmeticsPanelCallbacks;
  private container?: Phaser.GameObjects.Container;
  private syncHint?: Phaser.GameObjects.Text;
  private helpHint?: Phaser.GameObjects.Text;
  private optionNodes: Phaser.GameObjects.GameObject[] = [];
  private previewRoot?: Phaser.GameObjects.Container;
  private previewGfx?: Phaser.GameObjects.Graphics;
  private previewPawn?: Phaser.GameObjects.Arc;
  private previewLabel?: Phaser.GameObjects.Text;
  private previewFx: Phaser.GameObjects.GameObject[] = [];
  private previewTimer?: Phaser.Time.TimerEvent;
  private previewPulse = 0;
  private categoryIndex = 0;
  private optionIndex = 0;
  private colorGroupIndex = 0;
  private colorChannelIndex = 0;
  private active = false;
  private loadout: CosmeticLoadout = getCosmeticLoadout();
  private updateHandler?: () => void;
  private sliders: SliderUi[] = [];
  private colorSwatches: Phaser.GameObjects.Rectangle[] = [];
  private colorTitles: Phaser.GameObjects.Text[] = [];
  private dragging?: SliderUi;
  private pointerMoveHandler?: (pointer: Phaser.Input.Pointer) => void;
  private pointerUpHandler?: () => void;

  private readonly onEsc = () => this.callbacks.onClose();
  private readonly onLeft = () => {
    if (this.isColorsTab()) this.adjustSelectedChannel(-8);
    else this.nudgeCategory(-1);
  };
  private readonly onRight = () => {
    if (this.isColorsTab()) this.adjustSelectedChannel(8);
    else this.nudgeCategory(1);
  };
  private readonly onUp = () => {
    if (this.isColorsTab()) {
      // Move within group channels first, then groups
      if (this.colorChannelIndex > 0) {
        this.colorChannelIndex -= 1;
        this.applyColorSelectionHighlights();
      } else {
        this.colorChannelIndex = 2;
        this.nudgeColorGroup(-1);
      }
    } else this.nudgeOption(-1);
  };
  private readonly onDown = () => {
    if (this.isColorsTab()) {
      if (this.colorChannelIndex < 2) {
        this.colorChannelIndex += 1;
        this.applyColorSelectionHighlights();
      } else {
        this.colorChannelIndex = 0;
        this.nudgeColorGroup(1);
      }
    } else this.nudgeOption(1);
  };
  private readonly onConfirm = () => {
    if (!this.isColorsTab()) this.applySelected();
  };
  private readonly onTabLeft = () => this.nudgeCategory(-1);
  private readonly onTabRight = () => this.nudgeCategory(1);

  constructor(scene: Phaser.Scene, callbacks: MenuCosmeticsPanelCallbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
  }

  isActive(): boolean {
    return this.active;
  }

  show(): void {
    if (this.active) return;
    this.active = true;
    this.loadout = getCosmeticLoadout();
    this.categoryIndex = 0;
    this.syncOptionIndex();
    this.build();
    this.bindKeys();
    this.bindPointer();
    this.startPreviewLoop();
  }

  hide(): void {
    if (!this.active) return;
    this.active = false;
    this.unbindKeys();
    this.unbindPointer();
    this.stopPreviewLoop();
    this.container?.destroy(true);
    this.container = undefined;
    this.syncHint = undefined;
    this.helpHint = undefined;
    this.optionNodes = [];
    this.sliders = [];
    this.colorSwatches = [];
    this.colorTitles = [];
    this.dragging = undefined;
    this.previewRoot = undefined;
    this.previewGfx = undefined;
    this.previewPawn = undefined;
    this.previewLabel = undefined;
    this.previewFx = [];
  }

  private isColorsTab(): boolean {
    return this.currentCategory().id === 'colors';
  }

  private bindKeys(): void {
    const kb = this.scene.input.keyboard!;
    kb.on('keydown-ESC', this.onEsc);
    kb.on('keydown-LEFT', this.onLeft);
    kb.on('keydown-RIGHT', this.onRight);
    kb.on('keydown-UP', this.onUp);
    kb.on('keydown-DOWN', this.onDown);
    kb.on('keydown-ENTER', this.onConfirm);
    kb.on('keydown-SPACE', this.onConfirm);
    kb.on('keydown-Q', this.onTabLeft);
    kb.on('keydown-E', this.onTabRight);
  }

  private unbindKeys(): void {
    const kb = this.scene.input.keyboard;
    if (!kb) return;
    kb.off('keydown-ESC', this.onEsc);
    kb.off('keydown-LEFT', this.onLeft);
    kb.off('keydown-RIGHT', this.onRight);
    kb.off('keydown-UP', this.onUp);
    kb.off('keydown-DOWN', this.onDown);
    kb.off('keydown-ENTER', this.onConfirm);
    kb.off('keydown-SPACE', this.onConfirm);
    kb.off('keydown-Q', this.onTabLeft);
    kb.off('keydown-E', this.onTabRight);
  }

  private bindPointer(): void {
    this.pointerMoveHandler = (pointer) => {
      if (!this.dragging || !pointer.isDown) return;
      this.setSliderFromPointer(this.dragging, pointer);
    };
    this.pointerUpHandler = () => {
      if (!this.dragging) return;
      this.dragging = undefined;
      this.applyColorSelectionHighlights();
    };
    this.scene.input.on('pointermove', this.pointerMoveHandler);
    this.scene.input.on('pointerup', this.pointerUpHandler);
  }

  private unbindPointer(): void {
    if (this.pointerMoveHandler) this.scene.input.off('pointermove', this.pointerMoveHandler);
    if (this.pointerUpHandler) this.scene.input.off('pointerup', this.pointerUpHandler);
    this.pointerMoveHandler = undefined;
    this.pointerUpHandler = undefined;
  }

  private currentCategory(): CategoryDef {
    return CATEGORIES[this.categoryIndex];
  }

  private selectedOptionId(): string {
    return this.currentCategory().options?.[this.optionIndex]?.id ?? '';
  }

  private syncOptionIndex(): void {
    const cat = this.currentCategory();
    if (!cat.options) {
      this.optionIndex = 0;
      return;
    }
    const currentId = this.loadout[cat.id as 'trail' | 'crosshair' | 'killFx'];
    const idx = cat.options.findIndex((o) => o.id === currentId);
    this.optionIndex = idx >= 0 ? idx : 0;
  }

  private nudgeCategory(delta: number): void {
    this.categoryIndex = (this.categoryIndex + delta + CATEGORIES.length) % CATEGORIES.length;
    this.syncOptionIndex();
    this.colorGroupIndex = 0;
    this.colorChannelIndex = 0;
    this.refresh();
    this.resetPreviewFx();
  }

  private nudgeOption(delta: number): void {
    const opts = this.currentCategory().options;
    if (!opts) return;
    this.optionIndex = (this.optionIndex + delta + opts.length) % opts.length;
    this.refresh();
    this.resetPreviewFx();
  }

  private nudgeColorGroup(delta: number): void {
    this.colorGroupIndex = (this.colorGroupIndex + delta + COLOR_GROUPS.length) % COLOR_GROUPS.length;
    this.applyColorSelectionHighlights();
  }

  private adjustSelectedChannel(delta: number): void {
    const channels: RgbChannel[] = ['r', 'g', 'b'];
    if (Math.abs(delta) === 1) {
      this.colorChannelIndex = (this.colorChannelIndex + delta + 3) % 3;
      this.applyColorSelectionHighlights();
      return;
    }
    const target = COLOR_GROUPS[this.colorGroupIndex].target;
    const channel = channels[this.colorChannelIndex];
    const rgb = hexToRgb(this.loadout[target]);
    rgb[channel] = clampChannel(rgb[channel] + delta);
    this.loadout = setCosmeticLoadout({ [target]: rgbToHex(rgb.r, rgb.g, rgb.b) });
    this.previewPawn?.setFillStyle(this.loadout.playerColor, 1);
    this.syncColorSliderVisuals();
  }

  private resetColorsToDefault(): void {
    this.loadout = setCosmeticLoadout({
      playerColor: DEFAULT_COSMETIC_LOADOUT.playerColor,
      crosshairColor: DEFAULT_COSMETIC_LOADOUT.crosshairColor,
      crosshairPulseColor: DEFAULT_COSMETIC_LOADOUT.crosshairPulseColor,
    });
    this.previewPawn?.setFillStyle(this.loadout.playerColor, 1);
    this.refresh();
  }

  private applySelected(): void {
    const cat = this.currentCategory();
    const opt = cat.options?.[this.optionIndex];
    if (!opt || cat.id === 'colors') return;
    if (cat.id === 'trail') {
      this.loadout = setCosmeticLoadout({ trail: opt.id as CosmeticTrailId });
    } else if (cat.id === 'crosshair') {
      this.loadout = setCosmeticLoadout({ crosshair: opt.id as CosmeticCrosshairId });
    } else if (cat.id === 'killFx') {
      this.loadout = setCosmeticLoadout({ killFx: opt.id as CosmeticKillFxId });
    }
    this.refresh();
  }

  private build(): void {
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    this.container = this.scene.add.container(0, 0).setDepth(DEPTH);

    this.container.add(
      this.scene.add
        .rectangle(cx, cy, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.72)
        .setInteractive(),
    );

    this.container.add(
      this.scene.add
        .rectangle(cx, cy, PANEL_W, PANEL_H, 0x12121c, 0.98)
        .setStrokeStyle(2, COLORS.neonCyan, 0.55),
    );

    this.container.add(
      this.scene.add
        .text(cx, cy - PANEL_H / 2 + 24, 'COSMETICS', {
          fontFamily: FONT,
          fontSize: '26px',
          color: '#00f5d4',
          fontStyle: 'bold',
        })
        .setOrigin(0.5),
    );

    this.syncHint = this.scene.add
      .text(cx, cy - PANEL_H / 2 + 50, '', {
        fontFamily: FONT,
        fontSize: '11px',
        color: '#888899',
      })
      .setOrigin(0.5);
    this.container.add(this.syncHint);

    const previewX = cx + PANEL_W / 2 - PREVIEW_W / 2 - 24;
    const previewY = cy + 10;
    this.previewRoot = this.scene.add.container(previewX, previewY);
    this.container.add(this.previewRoot);

    this.previewRoot.add(
      this.scene.add
        .rectangle(0, 0, PREVIEW_W, PREVIEW_H, 0x0a0a14, 0.95)
        .setStrokeStyle(1, COLORS.neonCyan, 0.45),
    );
    this.previewRoot.add(
      this.scene.add
        .text(0, -PREVIEW_H / 2 + 16, 'PREVIEW', {
          fontFamily: FONT,
          fontSize: '11px',
          color: '#00f5d4',
          fontStyle: 'bold',
        })
        .setOrigin(0.5),
    );

    this.previewLabel = this.scene.add
      .text(0, PREVIEW_H / 2 - 16, '', {
        fontFamily: FONT,
        fontSize: '10px',
        color: '#888899',
      })
      .setOrigin(0.5);
    this.previewRoot.add(this.previewLabel);

    this.previewGfx = this.scene.add.graphics();
    this.previewRoot.add(this.previewGfx);

    this.previewPawn = this.scene.add.circle(0, 8, 12, this.loadout.playerColor, 1)
      .setStrokeStyle(2, 0xffffff, 0.85);
    this.previewRoot.add(this.previewPawn);

    this.helpHint = this.scene.add
      .text(cx, cy + PANEL_H / 2 - 20, '', {
        fontFamily: FONT,
        fontSize: '10px',
        color: '#555566',
        align: 'center',
        wordWrap: { width: PANEL_W - 40 },
      })
      .setOrigin(0.5);
    this.container.add(this.helpHint);

    this.refresh();
  }

  private refresh(): void {
    if (!this.container) return;
    // Never rebuild while dragging — that destroys the active slider.
    if (this.dragging) return;

    for (const t of this.optionNodes) t.destroy();
    this.optionNodes = [];
    this.sliders = [];
    this.colorSwatches = [];
    this.colorTitles = [];

    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    const cat = this.currentCategory();

    if (this.syncHint) {
      this.syncHint.setText(
        isLoggedIn()
          ? 'Synced to your account across devices'
          : 'Guest — log in to sync cosmetics',
      );
      this.syncHint.setColor(isLoggedIn() ? '#00ff88' : '#ffaa00');
    }

    if (this.helpHint) {
      this.helpHint.setText(
        cat.id === 'colors'
          ? 'Q/E tabs  ·  drag RGB  ·  ↑↓ select  ·  ←→ nudge  ·  ESC'
          : 'Q/E tabs  ·  ↑↓ select  ·  ENTER equip  ·  ESC',
      );
    }

    const tabY = cy - PANEL_H / 2 + 78;
    const tabGap = 108;
    const tabStart = cx - ((CATEGORIES.length - 1) * tabGap) / 2;
    CATEGORIES.forEach((c, i) => {
      const selected = i === this.categoryIndex;
      const label = this.scene.add
        .text(tabStart + i * tabGap, tabY, c.title, {
          fontFamily: FONT,
          fontSize: '12px',
          color: selected ? '#ffffff' : '#666677',
          fontStyle: 'bold',
        })
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true });
      label.on('pointerdown', () => {
        if (this.dragging) return;
        this.categoryIndex = i;
        this.syncOptionIndex();
        this.refresh();
        this.resetPreviewFx();
      });
      this.container!.add(label);
      this.optionNodes.push(label);
      if (selected) {
        const bar = this.scene.add.rectangle(tabStart + i * tabGap, tabY + 12, 56, 2, COLORS.neonCyan, 1);
        this.container!.add(bar);
        this.optionNodes.push(bar);
      }
    });

    if (cat.id === 'colors') {
      this.buildColorSliders(cx, cy);
    } else {
      this.buildOptionList(cx, cy, cat);
    }

    this.updatePreviewLabel();
  }

  private buildOptionList(cx: number, cy: number, cat: CategoryDef): void {
    const options = cat.options ?? [];
    const listLeft = cx - PANEL_W / 2 + 32;
    options.forEach((opt, i) => {
      const y = cy - 70 + i * 52;
      const equipped = this.loadout[cat.id as 'trail' | 'crosshair' | 'killFx'] === opt.id;
      const selected = i === this.optionIndex;
      const row = this.scene.add
        .text(listLeft, y, `${selected ? '▸ ' : '  '}${opt.label}${equipped ? '  ✓' : ''}`, {
          fontFamily: FONT,
          fontSize: '16px',
          color: equipped ? '#00ff88' : selected ? '#ffffff' : '#888899',
          fontStyle: selected || equipped ? 'bold' : 'normal',
          wordWrap: { width: CONTENT_W - 8 },
        })
        .setOrigin(0, 0.5)
        .setInteractive({ useHandCursor: true });
      row.on('pointerover', () => {
        if (this.dragging) return;
        this.optionIndex = i;
        this.refresh();
        this.resetPreviewFx();
      });
      row.on('pointerdown', () => {
        if (this.dragging) return;
        this.optionIndex = i;
        this.applySelected();
      });
      this.container!.add(row);
      this.optionNodes.push(row);

      const hint = this.scene.add
        .text(listLeft, y + 16, opt.hint, {
          fontFamily: FONT,
          fontSize: '10px',
          color: '#555566',
          wordWrap: { width: CONTENT_W - 8 },
        })
        .setOrigin(0, 0.5);
      this.container!.add(hint);
      this.optionNodes.push(hint);
    });
  }

  private buildColorSliders(cx: number, cy: number): void {
    const left = cx - PANEL_W / 2 + 28;
    const trackLeft = left + 52;
    let y = cy - PANEL_H / 2 + 108;

    COLOR_GROUPS.forEach((group, gi) => {
      const selectedGroup = gi === this.colorGroupIndex;
      const swatch = this.scene.add
        .rectangle(left + 8, y, 16, 16, this.loadout[group.target], 1)
        .setStrokeStyle(2, selectedGroup ? 0xffffff : 0x555566, 1)
        .setInteractive({ useHandCursor: true });
      swatch.on('pointerdown', () => {
        if (this.dragging) return;
        this.colorGroupIndex = gi;
        this.applyColorSelectionHighlights();
      });
      this.container!.add(swatch);
      this.optionNodes.push(swatch);
      this.colorSwatches[gi] = swatch;

      const title = this.scene.add
        .text(left + 24, y, group.label, {
          fontFamily: FONT,
          fontSize: '12px',
          color: selectedGroup ? '#ffffff' : '#888899',
          fontStyle: 'bold',
        })
        .setOrigin(0, 0.5)
        .setInteractive({ useHandCursor: true });
      title.on('pointerdown', () => {
        if (this.dragging) return;
        this.colorGroupIndex = gi;
        this.applyColorSelectionHighlights();
      });
      this.container!.add(title);
      this.optionNodes.push(title);
      this.colorTitles[gi] = title;

      (['r', 'g', 'b'] as RgbChannel[]).forEach((channel, ci) => {
        const rowY = y + 22 + ci * 22;
        const selected = selectedGroup && ci === this.colorChannelIndex;
        const channelLabel = this.scene.add
          .text(left + 24, rowY, channel.toUpperCase(), {
            fontFamily: FONT,
            fontSize: '11px',
            color: selected ? '#00f5d4' : '#666677',
            fontStyle: 'bold',
          })
          .setOrigin(0, 0.5);
        this.container!.add(channelLabel);
        this.optionNodes.push(channelLabel);

        const trackX = trackLeft + SLIDER_TRACK_W / 2;
        const track = this.scene.add.rectangle(trackX, rowY, SLIDER_TRACK_W, 8, 0x0c1018, 1)
          .setStrokeStyle(1, selected ? COLORS.neonCyan : 0x445566, selected ? 0.9 : 0.55);
        const rgb = hexToRgb(this.loadout[group.target]);
        const level = rgb[channel] / 255;
        const fill = this.scene.add.rectangle(
          trackLeft + (SLIDER_TRACK_W * level) / 2,
          rowY,
          Math.max(2, SLIDER_TRACK_W * level),
          6,
          channel === 'r' ? 0xff3355 : channel === 'g' ? 0x33ff66 : 0x3399ff,
          0.9,
        );
        const thumb = this.scene.add.rectangle(
          trackLeft + SLIDER_TRACK_W * level,
          rowY,
          8,
          14,
          selected ? 0xffffff : 0xc8d8d8,
          1,
        ).setStrokeStyle(1, COLORS.neonCyan, 0.8);
        const hit = this.scene.add
          .rectangle(trackX, rowY, SLIDER_TRACK_W + 20, 20, 0x000000, 0.001)
          .setInteractive({ useHandCursor: true });
        const valueText = this.scene.add
          .text(trackLeft + SLIDER_TRACK_W + 10, rowY, String(rgb[channel]).padStart(3, ' '), {
            fontFamily: FONT,
            fontSize: '11px',
            color: '#888899',
          })
          .setOrigin(0, 0.5);

        const slider: SliderUi = {
          target: group.target,
          channel,
          trackLeft,
          track,
          fill,
          thumb,
          hit,
          valueText,
          channelLabel,
        };
        hit.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
          this.colorGroupIndex = gi;
          this.colorChannelIndex = ci;
          this.dragging = slider;
          this.applyColorSelectionHighlights();
          this.setSliderFromPointer(slider, pointer);
        });

        this.container!.add([track, fill, thumb, hit, valueText]);
        this.optionNodes.push(track, fill, thumb, hit, valueText);
        this.sliders.push(slider);
      });

      y += 96;
    });

    const resetY = Math.min(y + 4, cy + PANEL_H / 2 - 48);
    const resetBtn = this.scene.add
      .text(left + 24, resetY, '[ RESET COLORS ]', {
        fontFamily: FONT,
        fontSize: '12px',
        color: '#ff6688',
        fontStyle: 'bold',
      })
      .setOrigin(0, 0.5)
      .setInteractive({ useHandCursor: true });
    resetBtn.on('pointerover', () => resetBtn.setColor('#ff99aa'));
    resetBtn.on('pointerout', () => resetBtn.setColor('#ff6688'));
    resetBtn.on('pointerdown', () => {
      if (this.dragging) return;
      this.resetColorsToDefault();
    });
    this.container!.add(resetBtn);
    this.optionNodes.push(resetBtn);
  }

  private applyColorSelectionHighlights(): void {
    COLOR_GROUPS.forEach((_group, gi) => {
      const selectedGroup = gi === this.colorGroupIndex;
      this.colorSwatches[gi]?.setStrokeStyle(2, selectedGroup ? 0xffffff : 0x555566, 1);
      this.colorTitles[gi]?.setColor(selectedGroup ? '#ffffff' : '#888899');
    });
    for (const slider of this.sliders) {
      const gi = COLOR_GROUPS.findIndex((g) => g.target === slider.target);
      const ci = slider.channel === 'r' ? 0 : slider.channel === 'g' ? 1 : 2;
      const selected = gi === this.colorGroupIndex && ci === this.colorChannelIndex;
      slider.channelLabel.setColor(selected ? '#00f5d4' : '#666677');
      slider.track.setStrokeStyle(1, selected ? COLORS.neonCyan : 0x445566, selected ? 0.9 : 0.55);
      slider.thumb.setFillStyle(selected ? 0xffffff : 0xc8d8d8, 1);
    }
  }

  private setSliderFromPointer(slider: SliderUi, pointer: Phaser.Input.Pointer): void {
    const canvasX = pointerXOnGameCanvas(this.scene, pointer);
    const x = canvasXToScrollFactorZeroWorld(this.scene, canvasX);
    const t = Phaser.Math.Clamp((x - slider.trackLeft) / SLIDER_TRACK_W, 0, 1);
    const byte = Math.round(t * 255);
    const rgb = hexToRgb(this.loadout[slider.target]);
    rgb[slider.channel] = byte;
    const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
    this.loadout = setCosmeticLoadout({ [slider.target]: hex });
    this.syncColorSliderVisuals();
    this.previewPawn?.setFillStyle(this.loadout.playerColor, 1);
  }

  private syncColorSliderVisuals(): void {
    for (const s of this.sliders) {
      const rgb = hexToRgb(this.loadout[s.target]);
      const level = rgb[s.channel] / 255;
      s.fill.setPosition(s.trackLeft + (SLIDER_TRACK_W * level) / 2, s.fill.y);
      s.fill.setSize(Math.max(2, SLIDER_TRACK_W * level), 6);
      s.thumb.setPosition(s.trackLeft + SLIDER_TRACK_W * level, s.thumb.y);
      s.valueText.setText(String(rgb[s.channel]).padStart(3, ' '));
    }
    COLOR_GROUPS.forEach((group, i) => {
      this.colorSwatches[i]?.setFillStyle(this.loadout[group.target], 1);
    });
  }

  private updatePreviewLabel(): void {
    if (!this.previewLabel) return;
    const cat = this.currentCategory();
    if (cat.id === 'colors') {
      this.previewLabel.setText('Showing · COLORS');
      return;
    }
    const selected = cat.options?.[this.optionIndex];
    if (selected) this.previewLabel.setText(`Showing · ${selected.label}`);
  }

  private startPreviewLoop(): void {
    this.stopPreviewLoop();
    this.updateHandler = () => this.tickPreview();
    this.scene.events.on('update', this.updateHandler);
    this.previewTimer = this.scene.time.addEvent({
      delay: 900,
      loop: true,
      callback: () => this.pulsePreviewEvent(),
    });
  }

  private stopPreviewLoop(): void {
    if (this.updateHandler) {
      this.scene.events.off('update', this.updateHandler);
      this.updateHandler = undefined;
    }
    this.previewTimer?.remove(false);
    this.previewTimer = undefined;
    this.clearPreviewFx();
  }

  private resetPreviewFx(): void {
    this.clearPreviewFx();
    this.previewPulse = 0;
  }

  private clearPreviewFx(): void {
    for (const obj of this.previewFx) obj.destroy();
    this.previewFx = [];
  }

  private tickPreview(): void {
    if (!this.active || !this.previewRoot || !this.previewGfx || !this.previewPawn) return;
    const cat = this.currentCategory().id;
    this.previewPulse += 0.05;
    this.previewGfx.clear();
    this.previewPawn.setFillStyle(this.loadout.playerColor, 1);

    if (cat === 'trail') {
      this.tickTrailPreview(this.selectedOptionId() as CosmeticTrailId);
    } else if (cat === 'crosshair' || cat === 'colors') {
      if (cat === 'crosshair') this.previewPawn.setVisible(false);
      else {
        this.previewPawn.setVisible(true);
        this.previewPawn.setPosition(0, 28);
      }
      const shape = cat === 'colors'
        ? this.loadout.crosshair
        : (this.selectedOptionId() as CosmeticCrosshairId);
      this.drawCrosshairPreview(shape);
    } else {
      this.previewPawn.setVisible(true);
      this.previewPawn.setPosition(0, 8);
      this.previewPawn.setAlpha(1);
    }
  }

  private tickTrailPreview(trail: CosmeticTrailId): void {
    if (!this.previewPawn || !this.previewRoot) return;
    this.previewPawn.setVisible(true);
    const t = this.previewPulse;
    const x = Math.sin(t) * 58;
    const y = 8 + Math.cos(t * 0.7) * 10;
    const prevX = this.previewPawn.x;
    const prevY = this.previewPawn.y;
    this.previewPawn.setPosition(x, y);

    if (trail === 'none') return;
    if (Math.hypot(x - prevX, y - prevY) < 1.5) return;

    let color: number = this.loadout.playerColor;
    let alpha = 0.4;
    if (trail === 'ember') {
      color = 0xff6633;
      alpha = 0.45;
    } else if (trail === 'ghost') {
      color = 0xffffff;
      alpha = 0.28;
    } else if (trail === 'neon') {
      color = Math.floor(t * 10) % 2 === 0 ? this.loadout.crosshairColor : this.loadout.crosshairPulseColor;
      alpha = 0.42;
    }

    const ghost = this.scene.add.circle(x, y, 8, color, alpha);
    this.previewRoot.add(ghost);
    this.previewFx.push(ghost);
    this.scene.tweens.add({
      targets: ghost,
      alpha: 0,
      scale: 0.3,
      duration: 280,
      onComplete: () => {
        ghost.destroy();
        this.previewFx = this.previewFx.filter((o) => o !== ghost);
      },
    });
  }

  private drawCrosshairPreview(style: CosmeticCrosshairId): void {
    const g = this.previewGfx!;
    const x = 0;
    const y = this.currentCategory().id === 'colors' ? -20 : 8;
    const beat = 0.35 + 0.35 * Math.abs(Math.sin(this.previewPulse * 1.4));
    const { primary, pulse } = getCrosshairCosmeticColors();
    const accent = beat > 0.55 ? pulse : primary;
    const lineAlpha = 0.7 + 0.25 * beat;

    if (style === 'plus') {
      const arm = 18;
      const gap = 3;
      g.lineStyle(3, accent, lineAlpha);
      g.lineBetween(x - arm, y, x - gap, y);
      g.lineBetween(x + gap, y, x + arm, y);
      g.lineBetween(x, y - arm, x, y - gap);
      g.lineBetween(x, y + gap, x, y + arm);
      g.fillStyle(accent, 0.9);
      g.fillCircle(x, y, 2.5 + beat);
      return;
    }

    if (style === 'ring') {
      g.lineStyle(2, accent, lineAlpha * 0.55);
      g.strokeCircle(x, y, 16 + beat * 3);
      g.lineStyle(2, accent, lineAlpha);
      g.strokeCircle(x, y, 8);
      g.fillStyle(accent, 0.85);
      g.fillCircle(x, y, 2);
      return;
    }

    const radius = 8;
    const gap = 5;
    const arm = 15;
    g.lineStyle(2, accent, 0.15 + 0.45 * beat);
    g.strokeCircle(x, y, radius + 5 + beat * 4);
    g.lineStyle(2, accent, lineAlpha);
    g.strokeCircle(x, y, radius);
    g.lineBetween(x - arm, y, x - gap, y);
    g.lineBetween(x + gap, y, x + arm, y);
    g.lineBetween(x, y - arm, x, y - gap);
    g.lineBetween(x, y + gap, x, y + arm);
    g.fillStyle(beat > 0.55 ? pulse : primary, 0.9);
    g.fillCircle(x, y, 2 + beat);
  }

  private pulsePreviewEvent(): void {
    if (!this.active || this.currentCategory().id !== 'killFx' || !this.previewRoot) return;
    this.spawnKillPreview(this.selectedOptionId() as CosmeticKillFxId);
  }

  private spawnKillPreview(kind: CosmeticKillFxId): void {
    if (!this.previewRoot) return;
    const ox = Phaser.Math.Between(-36, 36);
    const oy = Phaser.Math.Between(-20, 28);

    if (kind === 'spark') {
      const colors = [COLORS.neonYellow, 0xffaa00, 0xffffff, this.loadout.crosshairColor];
      for (let i = 0; i < 10; i++) {
        const p = this.scene.add.circle(ox, oy, Phaser.Math.Between(1, 3), Phaser.Utils.Array.GetRandom(colors), 1);
        this.previewRoot.add(p);
        this.previewFx.push(p);
        const a = Math.random() * Math.PI * 2;
        const d = Phaser.Math.Between(16, 48);
        this.scene.tweens.add({
          targets: p,
          x: ox + Math.cos(a) * d,
          y: oy + Math.sin(a) * d,
          alpha: 0,
          scale: 0.2,
          duration: Phaser.Math.Between(180, 320),
          onComplete: () => {
            p.destroy();
            this.previewFx = this.previewFx.filter((o) => o !== p);
          },
        });
      }
      return;
    }

    if (kind === 'shatter') {
      const colors = [0xaaddff, 0x66ccff, 0xffffff, this.loadout.crosshairColor];
      for (let i = 0; i < 8; i++) {
        const shard = this.scene.add
          .rectangle(ox, oy, Phaser.Math.Between(3, 7), Phaser.Math.Between(1, 3), Phaser.Utils.Array.GetRandom(colors), 0.95)
          .setAngle(Phaser.Math.Between(0, 360));
        this.previewRoot.add(shard);
        this.previewFx.push(shard);
        const a = Math.random() * Math.PI * 2;
        const d = Phaser.Math.Between(20, 56);
        this.scene.tweens.add({
          targets: shard,
          x: ox + Math.cos(a) * d,
          y: oy + Math.sin(a) * d,
          alpha: 0,
          angle: shard.angle + Phaser.Math.Between(90, 220),
          duration: Phaser.Math.Between(220, 380),
          onComplete: () => {
            shard.destroy();
            this.previewFx = this.previewFx.filter((o) => o !== shard);
          },
        });
      }
      return;
    }

    const colors = [this.loadout.crosshairPulseColor, this.loadout.crosshairColor, COLORS.enemyAlert, COLORS.neonYellow];
    for (let i = 0; i < 8; i++) {
      const p = this.scene.add.rectangle(
        ox,
        oy,
        Phaser.Math.Between(2, 4),
        Phaser.Math.Between(2, 4),
        Phaser.Utils.Array.GetRandom(colors),
        1,
      );
      this.previewRoot.add(p);
      this.previewFx.push(p);
      const a = Math.random() * Math.PI * 2;
      const d = Phaser.Math.Between(18, 50);
      this.scene.tweens.add({
        targets: p,
        x: ox + Math.cos(a) * d,
        y: oy + Math.sin(a) * d,
        alpha: 0,
        angle: Phaser.Math.Between(0, 360),
        duration: Phaser.Math.Between(180, 340),
        onComplete: () => {
          p.destroy();
          this.previewFx = this.previewFx.filter((o) => o !== p);
        },
      });
    }
  }
}

function clampChannel(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}
