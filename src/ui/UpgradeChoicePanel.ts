import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config/GameConfig';
import type { UpgradeDefinition, UpgradeId } from '../systems/UpgradeRegistry';
import { pickRandomSurvivorUpgrades, upgradeNextLevelHint } from '../systems/UpgradeRegistry';
import {
  formatArchetypeChip,
  getUpgradeSynergyHint,
} from '../systems/UpgradeArchetypes';

export interface UpgradeChoicePanelCallbacks {
  onPick: (id: UpgradeId) => void;
}

export type UpgradePickFn = (
  count: number,
  excludeMaxed: (id: UpgradeId) => boolean,
  getLevel?: (id: UpgradeId) => number,
  playerLevel?: number,
  options?: { bannedIds?: UpgradeId[] },
) => UpgradeDefinition[];

export type UpgradeGetLevelFn = (id: UpgradeId) => number;

const FONT = 'Courier New';
const DEPTH = 520;
/** Ignore picks briefly so level-up doesn't steal an in-progress shot click */
const PICK_GRACE_MS = 500;

export class UpgradeChoicePanel {
  private scene: Phaser.Scene;
  private callbacks: UpgradeChoicePanelCallbacks;
  private pickFn: UpgradePickFn;
  private getLevelFn?: UpgradeGetLevelFn;
  private options: UpgradeDefinition[] = [];
  private selected = 0;
  private active = false;
  private rowBgs: Phaser.GameObjects.Rectangle[] = [];
  private uiRoots: Phaser.GameObjects.GameObject[] = [];
  private hintText?: Phaser.GameObjects.Text;
  private picksReady = false;
  private graceTimer?: Phaser.Time.TimerEvent;
  private releaseWaitTimer?: Phaser.Time.TimerEvent;
  private excludeMaxedFn?: (id: UpgradeId) => boolean;
  private playerLevel = 1;
  private bannedIds: UpgradeId[] = [];
  private rerollsLeft = 1;
  private bansLeft = 1;
  private actionHint?: Phaser.GameObjects.Text;

  private readonly onUp = () => {
    if (!this.active || !this.picksEnabled()) return;
    this.select((this.selected - 1 + this.options.length) % this.options.length);
  };

  private readonly onDown = () => {
    if (!this.active || !this.picksEnabled()) return;
    this.select((this.selected + 1) % this.options.length);
  };

  private readonly onConfirm = () => {
    if (!this.active || !this.picksEnabled()) return;
    this.confirm();
  };

  private readonly onOne = () => { if (this.picksEnabled() && this.options[0]) this.pick(0); };
  private readonly onTwo = () => { if (this.picksEnabled() && this.options[1]) this.pick(1); };
  private readonly onThree = () => { if (this.picksEnabled() && this.options[2]) this.pick(2); };
  private readonly onReroll = () => { this.tryReroll(); };
  private readonly onBan = () => { this.tryBanSelected(); };

  constructor(
    scene: Phaser.Scene,
    callbacks: UpgradeChoicePanelCallbacks,
    pickFn: UpgradePickFn = pickRandomSurvivorUpgrades,
    getLevelFn?: UpgradeGetLevelFn,
  ) {
    this.scene = scene;
    this.callbacks = callbacks;
    this.pickFn = pickFn;
    this.getLevelFn = getLevelFn;
  }

  isActive(): boolean {
    return this.active;
  }

  /** Call once per run (not each level-up) so reroll/ban are limited. */
  resetRunHelpers(): void {
    this.rerollsLeft = 1;
    this.bansLeft = 1;
    this.bannedIds = [];
  }

  show(
    level: number,
    excludeMaxed: (id: UpgradeId) => boolean,
    getLevelFn?: UpgradeGetLevelFn,
  ): void {
    this.hide(false);
    this.active = true;
    if (getLevelFn) this.getLevelFn = getLevelFn;
    this.excludeMaxedFn = excludeMaxed;
    this.playerLevel = level;
    this.rollOptions();
    this.selected = 0;
    this.rowBgs = [];
    this.uiRoots = [];
    this.build(level);
    this.bindKeys();
    this.refreshRows();
    this.scene.input.setTopOnly(true);

    this.picksReady = false;
    this.graceTimer?.remove(false);
    this.releaseWaitTimer?.remove(false);
    this.graceTimer = this.scene.time.delayedCall(PICK_GRACE_MS, () => {
      this.graceTimer = undefined;
      this.waitForPointerReleaseThenEnable();
    });
  }

  hide(clearHelpers = true): void {
    if (!this.active && this.uiRoots.length === 0) return;
    this.active = false;
    this.graceTimer?.remove(false);
    this.graceTimer = undefined;
    this.releaseWaitTimer?.remove(false);
    this.releaseWaitTimer = undefined;
    this.picksReady = false;
    this.hintText = undefined;
    this.actionHint = undefined;
    this.unbindKeys();
    this.scene.input.setTopOnly(false);
    for (const obj of this.uiRoots) {
      obj.destroy();
    }
    this.uiRoots = [];
    this.rowBgs = [];
    this.options = [];
    if (clearHelpers) {
      // keep banned/reroll across sequential level-ups in same run
    }
  }

  private rollOptions(): void {
    const exclude = this.excludeMaxedFn ?? (() => false);
    this.options = this.pickFn(
      3,
      exclude,
      this.getLevelFn,
      this.playerLevel,
      { bannedIds: this.bannedIds },
    );
  }

  private tryReroll(): void {
    if (!this.picksEnabled() || this.rerollsLeft <= 0) return;
    this.rerollsLeft -= 1;
    this.rollOptions();
    this.rebuildRowsOnly();
  }

  private tryBanSelected(): void {
    if (!this.picksEnabled() || this.bansLeft <= 0) return;
    const opt = this.options[this.selected];
    if (!opt) return;
    if (!this.bannedIds.includes(opt.id)) this.bannedIds.push(opt.id);
    this.bansLeft -= 1;
    this.rollOptions();
    this.rebuildRowsOnly();
  }

  private rebuildRowsOnly(): void {
    for (const obj of this.uiRoots) obj.destroy();
    this.uiRoots = [];
    this.rowBgs = [];
    this.selected = 0;
    this.build(this.playerLevel);
    this.refreshRows();
    if (this.picksReady) this.enableRowInput();
  }

  private bindKeys(): void {
    const kb = this.scene.input.keyboard!;
    kb.on('keydown-UP', this.onUp);
    kb.on('keydown-DOWN', this.onDown);
    kb.on('keydown-ENTER', this.onConfirm);
    kb.on('keydown-SPACE', this.onConfirm);
    kb.on('keydown-ONE', this.onOne);
    kb.on('keydown-TWO', this.onTwo);
    kb.on('keydown-THREE', this.onThree);
    kb.on('keydown-R', this.onReroll);
    kb.on('keydown-B', this.onBan);
  }

  private unbindKeys(): void {
    const kb = this.scene.input.keyboard;
    if (!kb) return;
    kb.off('keydown-UP', this.onUp);
    kb.off('keydown-DOWN', this.onDown);
    kb.off('keydown-ENTER', this.onConfirm);
    kb.off('keydown-SPACE', this.onConfirm);
    kb.off('keydown-ONE', this.onOne);
    kb.off('keydown-TWO', this.onTwo);
    kb.off('keydown-THREE', this.onThree);
    kb.off('keydown-R', this.onReroll);
    kb.off('keydown-B', this.onBan);
  }

  private picksEnabled(): boolean {
    return this.active && this.picksReady;
  }

  private anyPointerDown(): boolean {
    return this.scene.input.manager.pointers.some((p) => p.isDown);
  }

  private waitForPointerReleaseThenEnable(): void {
    if (!this.active) return;
    if (this.anyPointerDown()) {
      this.refreshHintText();
      this.releaseWaitTimer?.remove(false);
      this.releaseWaitTimer = this.scene.time.delayedCall(50, () => {
        this.releaseWaitTimer = undefined;
        this.waitForPointerReleaseThenEnable();
      });
      return;
    }
    this.picksReady = true;
    this.enableRowInput();
    this.refreshHintText();
  }

  private refreshHintText(): void {
    if (!this.hintText?.active) return;
    if (!this.picksReady) {
      const waitingRelease = !this.graceTimer && this.anyPointerDown();
      this.hintText.setText(
        waitingRelease ? 'Release fire to choose…' : 'Release fire — read your options…',
      );
      this.hintText.setColor('#ffaa00');
    } else {
      this.hintText.setText('Click · ↑↓ · ENTER · 1/2/3');
      this.hintText.setColor('#555566');
    }
    if (this.actionHint?.active) {
      this.actionHint.setText(
        `R REROLL (${this.rerollsLeft})   ·   B BAN (${this.bansLeft})`,
      );
    }
  }

  private enableRowInput(): void {
    for (const bg of this.rowBgs) {
      if (bg?.active) bg.setInteractive({ useHandCursor: true });
    }
  }

  private track<T extends Phaser.GameObjects.GameObject>(obj: T): T {
    this.uiRoots.push(obj);
    return obj;
  }

  private build(level: number): void {
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;

    this.track(
      this.scene.add
        .rectangle(cx, cy, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.78)
        .setScrollFactor(0)
        .setDepth(DEPTH),
    );

    this.track(
      this.scene.add
        .rectangle(cx, cy, 540, 340, 0x12121c, 0.98)
        .setStrokeStyle(2, COLORS.perfect, 0.7)
        .setScrollFactor(0)
        .setDepth(DEPTH + 1),
    );

    this.track(
      this.scene.add
        .text(cx, cy - 138, `LEVEL UP — ${level}`, {
          fontFamily: FONT,
          fontSize: '26px',
          color: '#00ff88',
          fontStyle: 'bold',
        })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(DEPTH + 2),
    );

    this.track(
      this.scene.add
        .text(cx, cy - 108, 'Choose an upgrade', {
          fontFamily: FONT,
          fontSize: '12px',
          color: '#888899',
        })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(DEPTH + 2),
    );

    this.options.forEach((opt, index) => {
      const y = cy - 58 + index * 68;
      const curLevel = this.getLevelFn?.(opt.id) ?? 0;
      const title = curLevel > 0 ? `${opt.name}  (${curLevel} → ${curLevel + 1})` : opt.name;
      const blurb = upgradeNextLevelHint(opt.id, curLevel);
      const synergy = getUpgradeSynergyHint(opt.id);
      const arch = formatArchetypeChip(opt.id);

      const bg = this.track(
        this.scene.add
          .rectangle(cx, y, 480, 58, 0x1a1a28, 0.95)
          .setStrokeStyle(2, opt.color, 0.4)
          .setScrollFactor(0)
          .setDepth(DEPTH + 3),
      ) as Phaser.GameObjects.Rectangle;

      bg.disableInteractive();
      this.rowBgs[index] = bg;

      this.track(
        this.scene.add
          .text(cx - 220, y, `${index + 1}`, {
            fontFamily: FONT,
            fontSize: '18px',
            color: '#666677',
            fontStyle: 'bold',
          })
          .setOrigin(0.5)
          .setScrollFactor(0)
          .setDepth(DEPTH + 4),
      );

      this.track(
        this.scene.add
          .text(cx - 190, y - 14, title, {
            fontFamily: FONT,
            fontSize: '15px',
            color: '#ffffff',
            fontStyle: 'bold',
          })
          .setOrigin(0, 0.5)
          .setScrollFactor(0)
          .setDepth(DEPTH + 4),
      );

      this.track(
        this.scene.add
          .text(cx + 200, y - 14, arch, {
            fontFamily: FONT,
            fontSize: '10px',
            color: '#00f5d4',
            fontStyle: 'bold',
          })
          .setOrigin(1, 0.5)
          .setScrollFactor(0)
          .setDepth(DEPTH + 4),
      );

      this.track(
        this.scene.add
          .text(cx - 190, y + 4, blurb, {
            fontFamily: FONT,
            fontSize: '11px',
            color: '#888899',
          })
          .setOrigin(0, 0.5)
          .setScrollFactor(0)
          .setDepth(DEPTH + 4),
      );

      if (synergy) {
        this.track(
          this.scene.add
            .text(cx - 190, y + 18, synergy, {
              fontFamily: FONT,
              fontSize: '9px',
              color: '#666688',
            })
            .setOrigin(0, 0.5)
            .setScrollFactor(0)
            .setDepth(DEPTH + 4),
        );
      }

      bg.on('pointerover', () => {
        if (!this.picksReady) return;
        this.select(index);
      });
      bg.on('pointerdown', () => {
        if (!this.picksReady) return;
        this.pick(index);
      });
    });

    this.actionHint = this.track(
      this.scene.add
        .text(cx, cy + 128, `R REROLL (${this.rerollsLeft})   ·   B BAN (${this.bansLeft})`, {
          fontFamily: FONT,
          fontSize: '11px',
          color: '#00ff88',
        })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(DEPTH + 2),
    ) as Phaser.GameObjects.Text;

    this.hintText = this.track(
      this.scene.add
        .text(cx, cy + 148, 'Release fire — read your options…', {
          fontFamily: FONT,
          fontSize: '10px',
          color: '#ffaa00',
        })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(DEPTH + 2),
    ) as Phaser.GameObjects.Text;
  }

  private select(index: number): void {
    this.selected = index;
    this.refreshRows();
  }

  private refreshRows(): void {
    this.options.forEach((opt, index) => {
      const bg = this.rowBgs[index];
      if (!bg) return;
      const selected = index === this.selected;
      bg.setStrokeStyle(selected ? 3 : 2, opt.color, selected ? 1 : 0.45);
      bg.setFillStyle(selected ? 0x222233 : 0x1a1a28, 0.98);
    });
  }

  private confirm(): void {
    if (!this.picksEnabled()) return;
    this.pick(this.selected);
  }

  private pick(index: number): void {
    if (!this.picksEnabled()) return;
    const opt = this.options[index];
    if (!opt) return;
    this.callbacks.onPick(opt.id);
    this.hide(false);
  }
}
