import type { EnemyType } from '../types';
import type { UpgradeId } from '../systems/UpgradeRegistry';
import { ALL_UPGRADE_POOL } from '../systems/UpgradeRegistry';
import { DIFFICULTY_ORDER } from '../core/DifficultyConfig';
import { getCurrentAccount } from '../systems/AccountService';
import {
  getCachedAdminAccess,
  grantAdminAccess,
  isAdminAccessAllowed,
  isSuperAdminAccess,
  isSuperAdminName,
  refreshAdminAccess,
  revokeAdminAccess,
  wipeSurvivorLeaderboards,
} from '../systems/AdminAccessService';
import { COLORS } from '../config/GameConfig';
import { createUiScrollBar, type UiScrollBar } from './UiScrollBar';

const FONT = 'Courier New';
const DEPTH = 2100;
const PANEL_W = 520;
const PANEL_H = 440;
const ROW_H = 18;
const VISIBLE_ROWS = 16;

type AdminTab = 'upgrades' | 'debug' | 'administration';

export interface AdminConsoleActions {
  grantUpgrade: (id: UpgradeId) => void;
  getUpgradeLevel: (id: UpgradeId) => number;
  isUpgradeMaxed: (id: UpgradeId) => boolean;
  maxUpgrade?: (id: UpgradeId) => void;
  maxAllUpgrades?: () => void;
  clearAllUpgrades?: () => void;
  healFull?: () => void;
  toggleGodMode?: () => boolean;
  isGodMode?: () => boolean;
  killAllEnemies?: () => void;
  spawnEnemy?: (type: EnemyType) => void;
  addXp?: (amount: number) => void;
  forceLevelUp?: () => void;
  triggerRapidFire?: () => void;
  clearRapidFireCooldown?: () => void;
  resyncRhythm?: () => void;
  getStatusSummary?: () => string;
  addSkillCoins?: (amount: number) => number;
}

export interface AdminConsoleOptions {
  scene: Phaser.Scene;
  canOpen?: () => boolean;
  suspendGameplay?: () => void;
  resumeGameplay?: () => void;
  onOpen?: () => void;
  onClose?: () => void;
  upgradeCatalog?: boolean;
  actions: AdminConsoleActions;
}

interface DebugRow {
  id: string;
  label: string;
  run: () => void;
}

const KC = Phaser.Input.Keyboard.KeyCodes;

/** In-game cheat / debug console — hold Numpad 5+6 or 8+9 together to toggle. */
export class AdminConsole {
  private scene: Phaser.Scene;
  private canOpen?: () => boolean;
  private suspendGameplay?: () => void;
  private resumeGameplay?: () => void;
  private onOpen?: () => void;
  private onClose?: () => void;
  private readonly upgradeCatalog: boolean;
  private actions: AdminConsoleActions;

  private open = false;
  private openedThisRun = false;
  private tab: AdminTab = 'upgrades';
  private selectedIndex = 0;
  private scrollOffset = 0;
  private message = 'Hold Numpad 5+6 or 8+9 to toggle · ↑↓ navigate · Enter apply · Tab switch';

  private numpadKeys?: { five: Phaser.Input.Keyboard.Key; six: Phaser.Input.Keyboard.Key };
  private laptopKeys?: { eight: Phaser.Input.Keyboard.Key; nine: Phaser.Input.Keyboard.Key };
  private comboLatch = false;
  private menuKeysBound = false;

  private container?: Phaser.GameObjects.Container;
  private rowTexts: Phaser.GameObjects.Text[] = [];
  private messageText?: Phaser.GameObjects.Text;
  private tabUpgradeText?: Phaser.GameObjects.Text;
  private tabDebugText?: Phaser.GameObjects.Text;
  private tabAdminText?: Phaser.GameObjects.Text;
  private titleText?: Phaser.GameObjects.Text;
  private listScrollBar?: UiScrollBar;

  private readonly upgrades = [...ALL_UPGRADE_POOL].sort((a, b) => a.name.localeCompare(b.name));
  private debugRows: DebugRow[] = [];
  private administrationRows: DebugRow[] = [];

  private readonly onSceneUpdate = (): void => {
    this.pollComboToggle();
  };

  private readonly onUp = (): void => {
    if (!this.open) return;
    this.moveSelection(-1);
  };

  private readonly onDown = (): void => {
    if (!this.open) return;
    this.moveSelection(1);
  };

  private readonly onLeft = (): void => {
    if (!this.open) return;
    this.cycleTab(-1);
  };

  private readonly onRight = (): void => {
    if (!this.open) return;
    this.cycleTab(1);
  };

  private readonly onTabKey = (): void => {
    if (!this.open) return;
    this.cycleTab(1);
  };

  private readonly onConfirm = (): void => {
    if (!this.open) return;
    this.activateSelected();
  };

  private readonly onMaxKey = (): void => {
    if (!this.open) return;
    this.activateMax();
  };

  private readonly onEscape = (): void => {
    if (!this.open) return;
    this.close();
  };

  constructor(options: AdminConsoleOptions) {
    this.scene = options.scene;
    this.canOpen = options.canOpen;
    this.suspendGameplay = options.suspendGameplay;
    this.resumeGameplay = options.resumeGameplay;
    this.onOpen = options.onOpen;
    this.onClose = options.onClose;
    this.upgradeCatalog = options.upgradeCatalog !== false;
    this.actions = options.actions;
    if (!this.upgradeCatalog) this.tab = 'debug';
    this.buildDebugRows();
    void refreshAdminAccess();
    this.bindComboKeys();
    this.scene.events.on(Phaser.Scenes.Events.UPDATE, this.onSceneUpdate);
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
  }

  isOpen(): boolean {
    return this.open;
  }

  hasBeenOpenedThisRun(): boolean {
    return this.openedThisRun;
  }

  destroy(): void {
    this.close();
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.onSceneUpdate);
    this.unbindMenuKeys();
  }

  private pollComboToggle(): void {
    if (!this.numpadKeys?.five || !this.numpadKeys?.six || !this.laptopKeys?.eight || !this.laptopKeys?.nine) {
      this.bindComboKeys();
    }
    if (!this.numpadKeys || !this.laptopKeys) return;
    const numpad = this.numpadKeys.five.isDown && this.numpadKeys.six.isDown;
    const laptop = this.laptopKeys.eight.isDown && this.laptopKeys.nine.isDown;
    const both = numpad || laptop;
    if (both && !this.comboLatch) {
      this.comboLatch = true;
      if (this.open) this.close();
      else void this.tryOpenConsole();
    }
    if (!both) this.comboLatch = false;
  }

  /** Re-attach combo keys after `keyboard.resetKeys()` clears them. */
  private bindComboKeys(): void {
    const kb = this.scene.input.keyboard;
    if (!kb) {
      this.numpadKeys = undefined;
      this.laptopKeys = undefined;
      return;
    }
    this.numpadKeys = kb.addKeys({
      five: KC.NUMPAD_FIVE,
      six: KC.NUMPAD_SIX,
    }) as { five: Phaser.Input.Keyboard.Key; six: Phaser.Input.Keyboard.Key };
    this.laptopKeys = kb.addKeys({
      eight: KC.EIGHT,
      nine: KC.NINE,
    }) as { eight: Phaser.Input.Keyboard.Key; nine: Phaser.Input.Keyboard.Key };
  }

  private async tryOpenConsole(): Promise<void> {
    if (this.open) return;
    if (this.canOpen && !this.canOpen()) {
      this.flashAdminHint('Admin unavailable (pause, level-up, or game over)');
      return;
    }
    await refreshAdminAccess();
    if (!isAdminAccessAllowed()) {
      const accountHint = getCurrentAccount()?.username ?? 'your account';
      this.flashAdminHint(`No admin access for "${accountHint}"`);
      return;
    }
    this.openConsole();
  }

  private flashAdminHint(message: string): void {
    const { width, height } = this.scene.scale;
    const hint = this.scene.add
      .text(width / 2, height - 48, message, {
        fontFamily: FONT,
        fontSize: '11px',
        color: '#ff8866',
        backgroundColor: '#101018cc',
        padding: { x: 8, y: 4 },
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(DEPTH);
    this.scene.tweens.add({
      targets: hint,
      alpha: 0,
      duration: 2800,
      delay: 1200,
      ease: 'Sine.easeOut',
      onComplete: () => hint.destroy(),
    });
  }

  private bindMenuKeys(): void {
    if (this.menuKeysBound) return;
    const kb = this.scene.input.keyboard;
    if (!kb) return;
    kb.on('keydown-UP', this.onUp);
    kb.on('keydown-DOWN', this.onDown);
    kb.on('keydown-LEFT', this.onLeft);
    kb.on('keydown-RIGHT', this.onRight);
    kb.on('keydown-TAB', this.onTabKey);
    kb.on('keydown-ENTER', this.onConfirm);
    kb.on('keydown-SPACE', this.onConfirm);
    kb.on('keydown-M', this.onMaxKey);
    kb.on('keydown-ESC', this.onEscape);
    this.menuKeysBound = true;
  }

  private unbindMenuKeys(): void {
    if (!this.menuKeysBound) return;
    const kb = this.scene.input.keyboard;
    if (!kb) return;
    kb.off('keydown-UP', this.onUp);
    kb.off('keydown-DOWN', this.onDown);
    kb.off('keydown-LEFT', this.onLeft);
    kb.off('keydown-RIGHT', this.onRight);
    kb.off('keydown-TAB', this.onTabKey);
    kb.off('keydown-ENTER', this.onConfirm);
    kb.off('keydown-SPACE', this.onConfirm);
    kb.off('keydown-M', this.onMaxKey);
    kb.off('keydown-ESC', this.onEscape);
    this.menuKeysBound = false;
  }

  private buildDebugRows(): void {
    const a = this.actions;
    const rows: DebugRow[] = [];

    if (a.healFull) {
      rows.push({ id: 'heal', label: 'Heal to full HP', run: () => { a.healFull!(); this.setMessage('Healed'); } });
    }
    if (a.toggleGodMode) {
      rows.push({
        id: 'god',
        label: 'Toggle god mode',
        run: () => {
          const on = a.toggleGodMode!();
          this.setMessage(on ? 'God mode ON' : 'God mode OFF');
          this.refresh();
        },
      });
    }
    if (a.killAllEnemies) {
      rows.push({ id: 'kill', label: 'Kill all enemies', run: () => { a.killAllEnemies!(); this.setMessage('Enemies cleared'); } });
    }
    if (a.spawnEnemy) {
      for (const type of ['runner', 'shooter', 'tank', 'chase', 'vehicle'] as EnemyType[]) {
        rows.push({
          id: `spawn_${type}`,
          label: `Spawn ${type}`,
          run: () => { a.spawnEnemy!(type); this.setMessage(`Spawned ${type}`); },
        });
      }
    }
    if (a.triggerRapidFire) {
      rows.push({ id: 'rapid', label: 'Trigger Nightcore burst', run: () => {
        a.triggerRapidFire!();
        this.setMessage('Nightcore triggered');
      } });
    }
    if (a.clearRapidFireCooldown) {
      rows.push({ id: 'rapid_cd', label: 'Clear Nightcore cooldown', run: () => {
        a.clearRapidFireCooldown!();
        this.setMessage('Nightcore CD cleared');
      } });
    }
    if (a.addXp) {
      rows.push({ id: 'xp', label: '+500 XP', run: () => { a.addXp!(500); this.setMessage('+500 XP'); } });
    }
    if (a.addSkillCoins) {
      for (const amount of [1, 5, 10]) {
        rows.push({
          id: `skill_coin_${amount}`,
          label: `+${amount} skill coin${amount === 1 ? '' : 's'}`,
          run: () => {
            const spendable = a.addSkillCoins!(amount);
            this.setMessage(`+${amount} skill coins (${spendable} spendable)`);
          },
        });
      }
    }
    if (a.forceLevelUp) {
      rows.push({ id: 'lvl', label: 'Force level up', run: () => { a.forceLevelUp!(); this.setMessage('Level up forced'); } });
    }
    if (a.maxAllUpgrades) {
      rows.push({ id: 'max_all', label: 'Max ALL upgrades', run: () => { a.maxAllUpgrades!(); this.setMessage('All upgrades maxed'); this.refresh(); } });
    }
    if (a.clearAllUpgrades) {
      rows.push({ id: 'clear', label: 'Clear ALL upgrades', run: () => { a.clearAllUpgrades!(); this.setMessage('Upgrades cleared'); this.refresh(); } });
    }
    if (a.resyncRhythm) {
      rows.push({ id: 'sync', label: 'Resync rhythm / audio', run: () => { a.resyncRhythm!(); this.setMessage('Rhythm resynced'); } });
    }

    this.debugRows = rows;
  }

  private buildAdministrationRows(): void {
    const rows: DebugRow[] = [
      {
        id: 'grant',
        label: 'Grant debug access (prompt)',
        run: () => { void this.promptGrantAccess(); },
      },
    ];

    for (const name of getCachedAdminAccess().whitelist) {
      if (isSuperAdminName(name)) continue;
      rows.push({
        id: `revoke_${name}`,
        label: `Revoke access: ${name}`,
        run: () => { void this.revokeAccess(name); },
      });
    }

    rows.push({
      id: 'wipe_all',
      label: 'WIPE all Survivor leaderboards',
      run: () => { void this.wipeAllBoards(); },
    });

    for (const difficulty of DIFFICULTY_ORDER) {
      rows.push({
        id: `wipe_${difficulty}`,
        label: `WIPE Survivor ${difficulty.toUpperCase()} board`,
        run: () => { void this.wipeDifficulty(difficulty); },
      });
    }

    this.administrationRows = rows;
  }

  private async promptGrantAccess(): Promise<void> {
    const kb = this.scene.input.keyboard;
    if (kb) kb.enabled = false;
    const name = window.prompt('Grant debug access to player name:');
    if (kb) kb.enabled = true;
    if (!name?.trim()) return;
    await grantAdminAccess(name);
    this.buildAdministrationRows();
    this.setMessage(`Access granted to ${name.trim()}`);
    this.refresh();
  }

  private async revokeAccess(name: string): Promise<void> {
    if (!window.confirm(`Revoke debug access for ${name}?`)) return;
    await revokeAdminAccess(name);
    this.buildAdministrationRows();
    this.setMessage(`Access revoked for ${name}`);
    this.selectedIndex = 0;
    this.scrollOffset = 0;
    this.refresh();
  }

  private async wipeAllBoards(): Promise<void> {
    if (!window.confirm('Wipe ALL Survivor leaderboard boards? This cannot be undone.')) return;
    const ok = await wipeSurvivorLeaderboards('all');
    this.setMessage(ok ? 'All Survivor boards wiped' : 'Wipe failed');
  }

  private async wipeDifficulty(difficulty: string): Promise<void> {
    if (!window.confirm(`Wipe Survivor ${difficulty.toUpperCase()} leaderboard?`)) return;
    const ok = await wipeSurvivorLeaderboards('difficulty', difficulty);
    this.setMessage(ok ? `${difficulty.toUpperCase()} board wiped` : 'Wipe failed');
  }

  private openConsole(): void {
    if (this.open) return;
    this.open = true;
    this.openedThisRun = true;
    this.selectedIndex = 0;
    this.scrollOffset = 0;
    if (isSuperAdminAccess()) {
      this.buildAdministrationRows();
    }
    this.buildUi();

    this.suspendGameplay?.();
    this.bindComboKeys();
    this.bindMenuKeys();
    this.onOpen?.();
    this.refresh();
  }

  private close(): void {
    if (!this.open) return;
    this.open = false;
    this.unbindMenuKeys();
    this.container?.destroy(true);
    this.container = undefined;
    this.rowTexts = [];
    this.tabAdminText = undefined;

    this.scene.input.keyboard?.resetKeys();
    this.onClose?.();
    this.resumeGameplay?.();
    this.bindComboKeys();
  }

  private getTabs(): AdminTab[] {
    const tabs: AdminTab[] = [];
    if (this.upgradeCatalog) tabs.push('upgrades');
    tabs.push('debug');
    if (isSuperAdminAccess()) tabs.push('administration');
    return tabs;
  }

  private buildUi(): void {
    const { width, height } = this.scene.scale;
    const cx = width / 2;
    const cy = height / 2;
    const showAdmin = isSuperAdminAccess();

    this.container = this.scene.add.container(0, 0).setScrollFactor(0).setDepth(DEPTH);

    const dim = this.scene.add.rectangle(cx, cy, width, height, 0x000000, 0.72);
    const panel = this.scene.add.rectangle(cx, cy, PANEL_W, PANEL_H, 0x101018, 0.98)
      .setStrokeStyle(2, 0xff006e, 0.9);

    this.titleText = this.scene.add.text(cx, cy - PANEL_H / 2 + 18, 'ADMIN CONSOLE', {
      fontFamily: FONT, fontSize: '18px', color: '#ff006e', fontStyle: 'bold',
    }).setOrigin(0.5);

    const tabY = cy - PANEL_H / 2 + 44;
    if (this.upgradeCatalog && showAdmin) {
      this.tabUpgradeText = this.scene.add.text(cx - 120, tabY, '[ UPGRADES ]', {
        fontFamily: FONT, fontSize: '10px', color: '#00f5d4',
      }).setOrigin(0.5);
      this.tabDebugText = this.scene.add.text(cx, tabY, '  DEBUG  ', {
        fontFamily: FONT, fontSize: '10px', color: '#666677',
      }).setOrigin(0.5);
      this.tabAdminText = this.scene.add.text(cx + 120, tabY, '  ADMIN  ', {
        fontFamily: FONT, fontSize: '10px', color: '#666677',
      }).setOrigin(0.5);
    } else if (this.upgradeCatalog) {
      this.tabUpgradeText = this.scene.add.text(cx - 80, tabY, '[ UPGRADES ]', {
        fontFamily: FONT, fontSize: '11px', color: '#00f5d4',
      }).setOrigin(0.5);
      this.tabDebugText = this.scene.add.text(cx + 80, tabY, '  DEBUG  ', {
        fontFamily: FONT, fontSize: '11px', color: '#666677',
      }).setOrigin(0.5);
    } else if (showAdmin) {
      this.tabDebugText = this.scene.add.text(cx - 70, tabY, '[ DEBUG ]', {
        fontFamily: FONT, fontSize: '11px', color: '#00f5d4',
      }).setOrigin(0.5);
      this.tabAdminText = this.scene.add.text(cx + 70, tabY, '  ADMIN  ', {
        fontFamily: FONT, fontSize: '11px', color: '#666677',
      }).setOrigin(0.5);
    }

    const listTop = cy - PANEL_H / 2 + 68;
    for (let i = 0; i < VISIBLE_ROWS; i++) {
      const t = this.scene.add.text(cx - PANEL_W / 2 + 16, listTop + i * ROW_H, '', {
        fontFamily: FONT, fontSize: '11px', color: '#ccccdd',
      });
      this.rowTexts.push(t);
    }

    this.listScrollBar = createUiScrollBar({
      scene: this.scene,
      parent: this.container,
      x: cx + PANEL_W / 2 - 12,
      viewportTop: listTop,
      viewportHeight: VISIBLE_ROWS * ROW_H,
      accent: COLORS.neonCyan,
      getState: () => ({
        offset: this.scrollOffset * ROW_H,
        contentSize: this.rowCount() * ROW_H,
        viewportSize: VISIBLE_ROWS * ROW_H,
      }),
      setOffset: (offsetPx) => {
        const max = Math.max(0, this.rowCount() - VISIBLE_ROWS);
        this.scrollOffset = Phaser.Math.Clamp(Math.round(offsetPx / ROW_H), 0, max);
        this.refresh();
      },
    });
    this.listScrollBar.setVisible(false);

    this.messageText = this.scene.add.text(cx, cy + PANEL_H / 2 - 36, this.message, {
      fontFamily: FONT, fontSize: '9px', color: '#888899', align: 'center', wordWrap: { width: PANEL_W - 32 },
    }).setOrigin(0.5);

    const footer = this.scene.add.text(cx, cy + PANEL_H / 2 - 14, '↑↓ move · Scrollbar · Tab pages · Enter apply · M max · Esc close', {
      fontFamily: FONT, fontSize: '8px', color: '#555566',
    }).setOrigin(0.5);

    const uiParts: Phaser.GameObjects.GameObject[] = [dim, panel, this.titleText, ...this.rowTexts, this.messageText, footer];
    if (this.tabUpgradeText) uiParts.push(this.tabUpgradeText);
    if (this.tabDebugText) uiParts.push(this.tabDebugText);
    if (this.tabAdminText) uiParts.push(this.tabAdminText);
    this.container.add(uiParts);
  }

  private rowCount(): number {
    if (this.tab === 'upgrades') return this.upgrades.length;
    if (this.tab === 'administration') return this.administrationRows.length;
    return this.debugRows.length;
  }

  private moveSelection(delta: number): void {
    const count = this.rowCount();
    if (count <= 0) return;
    this.selectedIndex = Phaser.Math.Wrap(this.selectedIndex + delta, 0, count);
    if (this.selectedIndex < this.scrollOffset) this.scrollOffset = this.selectedIndex;
    if (this.selectedIndex >= this.scrollOffset + VISIBLE_ROWS) {
      this.scrollOffset = this.selectedIndex - VISIBLE_ROWS + 1;
    }
    this.refresh();
  }

  private cycleTab(delta: number): void {
    const tabs = this.getTabs();
    if (tabs.length <= 1) return;
    const idx = tabs.indexOf(this.tab);
    this.tab = tabs[(idx + delta + tabs.length) % tabs.length];
    this.selectedIndex = 0;
    this.scrollOffset = 0;
    if (this.tab === 'administration') {
      this.buildAdministrationRows();
    }
    this.refresh();
  }

  private activateSelected(): void {
    if (this.tab === 'upgrades') {
      const def = this.upgrades[this.selectedIndex];
      if (!def) return;
      if (this.actions.isUpgradeMaxed(def.id)) {
        this.setMessage(`${def.name} already maxed`);
        return;
      }
      this.actions.grantUpgrade(def.id);
      this.setMessage(`Granted ${def.name} → Lv.${this.actions.getUpgradeLevel(def.id)}`);
      this.refresh();
      return;
    }

    if (this.tab === 'administration') {
      const row = this.administrationRows[this.selectedIndex];
      row?.run();
      return;
    }

    const row = this.debugRows[this.selectedIndex];
    row?.run();
  }

  private activateMax(): void {
    if (this.tab !== 'upgrades' || !this.actions.maxUpgrade) return;
    const def = this.upgrades[this.selectedIndex];
    if (!def) return;
    this.actions.maxUpgrade(def.id);
    this.setMessage(`Maxed ${def.name}`);
    this.refresh();
  }

  private setMessage(text: string): void {
    this.message = text;
    this.messageText?.setText(text);
  }

  private refresh(): void {
    if (!this.open || !this.container) return;

    const tabs = this.getTabs();
    const upgradeActive = this.tab === 'upgrades';
    const debugActive = this.tab === 'debug';
    const adminActive = this.tab === 'administration';

    this.tabUpgradeText?.setVisible(tabs.includes('upgrades'));
    this.tabDebugText?.setVisible(tabs.includes('debug'));
    this.tabAdminText?.setVisible(tabs.includes('administration'));

    this.tabUpgradeText?.setColor(upgradeActive ? '#00f5d4' : '#666677');
    this.tabDebugText?.setColor(debugActive ? '#00f5d4' : '#666677');
    this.tabAdminText?.setColor(adminActive ? '#00f5d4' : '#666677');

    this.tabUpgradeText?.setText(upgradeActive ? '[ UPGRADES ]' : '  UPGRADES  ');
    this.tabDebugText?.setText(debugActive ? '[ DEBUG ]' : '  DEBUG  ');
    this.tabAdminText?.setText(adminActive ? '[ ADMIN ]' : '  ADMIN  ');

    for (let i = 0; i < VISIBLE_ROWS; i++) {
      const idx = this.scrollOffset + i;
      const text = this.rowTexts[i];
      if (!text) continue;

      if (idx >= this.rowCount()) {
        text.setText('');
        continue;
      }

      const selected = idx === this.selectedIndex;
      if (this.tab === 'upgrades') {
        const def = this.upgrades[idx];
        const lv = this.actions.getUpgradeLevel(def.id);
        const max = def.maxLevel;
        const marker = selected ? '▶' : ' ';
        const maxed = lv >= max ? ' MAX' : '';
        text.setText(`${marker} ${def.name.padEnd(18)} ${lv}/${max}${maxed}`);
        text.setColor(maxed ? '#666677' : selected ? '#ffee00' : '#ccccdd');
      } else {
        const row = this.tab === 'administration' ? this.administrationRows[idx] : this.debugRows[idx];
        const marker = selected ? '▶' : ' ';
        let label = row.label;
        if (row.id === 'god' && this.actions.isGodMode?.()) label += ' [ON]';
        if (row.id.startsWith('wipe_')) text.setColor(selected ? '#ff3355' : '#cc6677');
        else text.setColor(selected ? '#ffee00' : '#ccccdd');
        text.setText(`${marker} ${label}`);
      }
    }

    const summary = this.actions.getStatusSummary?.();
    if (summary && this.message.startsWith('Hold Numpad 5+6')) {
      this.setMessage(summary);
    }

    this.listScrollBar?.refresh();
  }
}
