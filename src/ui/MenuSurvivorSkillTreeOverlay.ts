import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config/GameConfig';
import {
  getSurvivorSkillTree,
  SURVIVOR_SKILL_TREES,
  type SurvivorSkillId,
  type SurvivorSkillNodeDef,
  type SurvivorSkillTreeId,
} from '../config/SurvivorSkillTreeConfig';
import {
  getSpendableSkillCoins,
  isSurvivorSkillUnlocked,
  tryUnlockSurvivorSkill,
} from '../systems/SurvivorSkillTreeStore';

const PANEL_W = GAME_WIDTH - 40;
const PANEL_H = 460;
const FONT = 'Courier New';
const DEPTH = 360;

const NODE_SIZE = 34;
const COL_GAP = 88;
const ROW_GAP = 58;
const TREE_BOTTOM_Y = 118;
const TAB_Y = -PANEL_H / 2 + 58;
const TAB_GAP = 8;

type NodeVisualState = 'locked' | 'available' | 'unaffordable' | 'unlocked';

interface NodeUi {
  def: SurvivorSkillNodeDef;
  x: number;
  y: number;
  bg: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
  costText: Phaser.GameObjects.Text;
}

interface TabUi {
  treeId: SurvivorSkillTreeId;
  bg: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
}

export interface MenuSurvivorSkillTreeOverlayCallbacks {
  onClose: () => void;
}

export class MenuSurvivorSkillTreeOverlay {
  private scene: Phaser.Scene;
  private callbacks: MenuSurvivorSkillTreeOverlayCallbacks;
  private container?: Phaser.GameObjects.Container;
  private panel?: Phaser.GameObjects.Container;
  private panelBg?: Phaser.GameObjects.Rectangle;
  private treeLayer?: Phaser.GameObjects.Container;
  private coinText?: Phaser.GameObjects.Text;
  private taglineText?: Phaser.GameObjects.Text;
  private detailText?: Phaser.GameObjects.Text;
  private statusText?: Phaser.GameObjects.Text;
  private lineGraphics?: Phaser.GameObjects.Graphics;
  private nodes: NodeUi[] = [];
  private tabs: TabUi[] = [];
  private selectedTreeId: SurvivorSkillTreeId = 'core';
  private selectedId: SurvivorSkillId | null = null;
  private active = false;

  constructor(scene: Phaser.Scene, callbacks: MenuSurvivorSkillTreeOverlayCallbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
  }

  show(): void {
    if (this.active) return;
    this.active = true;
    this.build();
    this.bindKeys();
  }

  hide(): void {
    this.active = false;
    this.unbindKeys();
    this.container?.destroy(true);
    this.container = undefined;
    this.panel = undefined;
    this.treeLayer = undefined;
    this.nodes = [];
    this.tabs = [];
    this.coinText = undefined;
    this.taglineText = undefined;
    this.detailText = undefined;
    this.statusText = undefined;
    this.lineGraphics = undefined;
    this.selectedId = null;
    this.selectedTreeId = 'core';
  }

  isActive(): boolean {
    return this.active;
  }

  private bindKeys(): void {
    const kb = this.scene.input.keyboard;
    if (!kb) return;
    kb.on('keydown-ESC', this.onCloseKey);
    kb.on('keydown-Q', this.onTabPrevKey);
    kb.on('keydown-E', this.onTabNextKey);
  }

  private unbindKeys(): void {
    const kb = this.scene.input.keyboard;
    if (!kb) return;
    kb.off('keydown-ESC', this.onCloseKey);
    kb.off('keydown-Q', this.onTabPrevKey);
    kb.off('keydown-E', this.onTabNextKey);
  }

  private readonly onCloseKey = () => {
    if (!this.active) return;
    this.callbacks.onClose();
  };

  private readonly onTabPrevKey = () => {
    if (!this.active) return;
    this.cycleTree(-1);
  };

  private readonly onTabNextKey = () => {
    if (!this.active) return;
    this.cycleTree(1);
  };

  private build(): void {
    this.container = this.scene.add.container(0, 0).setDepth(DEPTH);

    this.container.add(
      this.scene.add
        .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.82)
        .setInteractive(),
    );

    this.panel = this.scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2);
    this.panelBg = this.scene.add
      .rectangle(0, 0, PANEL_W, PANEL_H, 0x0a0a12, 0.98)
      .setStrokeStyle(2, COLORS.neonCyan, 0.5);
    this.panel.add(this.panelBg);

    this.panel.add(
      this.scene.add
        .text(-PANEL_W / 2 + 18, -PANEL_H / 2 + 14, 'SURVIVOR SKILL TREES', {
          fontFamily: FONT,
          fontSize: '20px',
          color: '#ff006e',
          fontStyle: 'bold',
        })
        .setOrigin(0, 0),
    );

    this.panel.add(
      this.scene.add
        .text(
          -PANEL_W / 2 + 18,
          -PANEL_H / 2 + 40,
          'You gain skill coins by surviving runs,\nhigher levels give more.',
          {
   
          fontSize: '11px',
          color: '#666677',
        })
        .setOrigin(0, 0),
    );

    this.coinText = this.scene.add
      .text(PANEL_W / 2 - 18, -PANEL_H / 2 + 14, '', {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#ffd166',
        fontStyle: 'bold',
      })
      .setOrigin(1, 0);
    this.panel.add(this.coinText);

    this.taglineText = this.scene.add
      .text(0, TAB_Y + 22, '', {
        fontFamily: FONT,
        fontSize: '10px',
        color: '#555566',
        align: 'center',
        wordWrap: { width: PANEL_W - 60 },
      })
      .setOrigin(0.5, 0);
    this.panel.add(this.taglineText);

    this.buildTabs();
    this.treeLayer = this.scene.add.container(0, 0);
    this.panel.add(this.treeLayer);

    this.lineGraphics = this.scene.add.graphics();
    this.treeLayer.add(this.lineGraphics);

    this.detailText = this.scene.add
      .text(0, PANEL_H / 2 - 52, '', {
        fontFamily: FONT,
        fontSize: '12px',
        color: '#ccccdd',
        align: 'center',
        wordWrap: { width: PANEL_W - 80 },
      })
      .setOrigin(0.5, 0.5);
    this.panel.add(this.detailText);

    this.statusText = this.scene.add
      .text(0, PANEL_H / 2 - 28, '', {
        fontFamily: FONT,
        fontSize: '10px',
        color: '#888899',
        align: 'center',
      })
      .setOrigin(0.5, 0.5);
    this.panel.add(this.statusText);

    this.panel.add(
      this.scene.add
        .text(0, PANEL_H / 2 - 12, 'Q / E — SWITCH TREE   LMB — UNLOCK   RMB / ESC — CLOSE', {
          fontFamily: FONT,
          fontSize: '10px',
          color: '#555566',
        })
        .setOrigin(0.5, 1),
    );

    this.container.add(this.panel);
    this.refreshCoins();
    this.rebuildActiveTree();
  }

  private buildTabs(): void {
    if (!this.panel) return;
    this.tabs = [];

    const tabWidths = SURVIVOR_SKILL_TREES.map((tree) => tree.label.length * 7 + 22);
    const totalW =
      tabWidths.reduce((sum, w) => sum + w, 0) + TAB_GAP * (SURVIVOR_SKILL_TREES.length - 1);
    let x = -totalW / 2;

    for (let i = 0; i < SURVIVOR_SKILL_TREES.length; i++) {
      const tree = SURVIVOR_SKILL_TREES[i];
      const w = tabWidths[i];
      const cx = x + w / 2;

      const tabBg = this.scene.add
        .rectangle(cx, TAB_Y, w, 22, 0x14141f, 0.95)
        .setStrokeStyle(1, tree.accent, 0.45)
        .setInteractive({ useHandCursor: true });

      const tabLabel = this.scene.add
        .text(cx, TAB_Y, tree.label, {
          fontFamily: FONT,
          fontSize: '10px',
          color: '#888899',
          fontStyle: 'bold',
        })
        .setOrigin(0.5);

      tabBg.on('pointerdown', () => this.selectTree(tree.id));
      tabBg.on('pointerover', () => this.selectTree(tree.id));

      this.panel.add([tabBg, tabLabel]);
      this.tabs.push({ treeId: tree.id, bg: tabBg, label: tabLabel });
      x += w + TAB_GAP;
    }
  }

  private cycleTree(delta: number): void {
    const index = SURVIVOR_SKILL_TREES.findIndex((t) => t.id === this.selectedTreeId);
    const next =
      (index + delta + SURVIVOR_SKILL_TREES.length) % SURVIVOR_SKILL_TREES.length;
    this.selectTree(SURVIVOR_SKILL_TREES[next].id);
  }

  private selectTree(treeId: SurvivorSkillTreeId): void {
    if (this.selectedTreeId === treeId && this.nodes.length > 0) return;
    this.selectedTreeId = treeId;
    this.refreshTabStyles();
    this.rebuildActiveTree();
  }

  private refreshTabStyles(): void {
    for (const tab of this.tabs) {
      const tree = getSurvivorSkillTree(tab.treeId);
      const active = tab.treeId === this.selectedTreeId;
      tab.bg.setFillStyle(active ? 0x1c1c2a : 0x14141f, 0.95);
      tab.bg.setStrokeStyle(active ? 2 : 1, tree.accent, active ? 0.95 : 0.4);
      tab.label.setColor(active ? '#ffffff' : '#666677');
    }
    const tree = getSurvivorSkillTree(this.selectedTreeId);
    this.taglineText?.setText(tree.tagline);
    this.panelBg?.setStrokeStyle(2, tree.accent, 0.55);
  }

  private getActiveNodes(): SurvivorSkillNodeDef[] {
    return getSurvivorSkillTree(this.selectedTreeId).nodes;
  }

  private getTreeOrigin(nodes: SurvivorSkillNodeDef[]): { ox: number; oy: number } {
    const maxCol = Math.max(...nodes.map((n) => n.col));
    const treeW = maxCol * COL_GAP;
    return {
      ox: -treeW / 2,
      oy: PANEL_H / 2 - TREE_BOTTOM_Y,
    };
  }

  private nodePosition(def: SurvivorSkillNodeDef, nodes: SurvivorSkillNodeDef[]): { x: number; y: number } {
    const { ox, oy } = this.getTreeOrigin(nodes);
    return {
      x: ox + def.col * COL_GAP,
      y: oy - def.row * ROW_GAP,
    };
  }

  private clearTreeLayer(): void {
    for (const node of this.nodes) {
      node.bg.destroy();
      node.label.destroy();
      node.costText.destroy();
    }
    this.nodes = [];
    this.lineGraphics?.clear();
  }

  private rebuildActiveTree(): void {
    if (!this.treeLayer || !this.lineGraphics) return;
    this.clearTreeLayer();

    const nodes = this.getActiveNodes();
    const firstRoot = nodes.find((n) => n.row === 0);
    if (firstRoot) this.selectedId = firstRoot.id;

    for (const def of nodes) {
      const { x, y } = this.nodePosition(def, nodes);

      const bg = this.scene.add
        .rectangle(x, y, NODE_SIZE, NODE_SIZE, 0x1a1a28, 0.95)
        .setStrokeStyle(2, 0x444455, 0.9)
        .setInteractive({ useHandCursor: true });

      const label = this.scene.add
        .text(x, y - 2, def.name.slice(0, 5), {
          fontFamily: FONT,
          fontSize: '7px',
          color: '#aaaacc',
          fontStyle: 'bold',
        })
        .setOrigin(0.5);

      const costText = this.scene.add
        .text(x, y + NODE_SIZE / 2 + 6, `${def.cost}`, {
          fontFamily: FONT,
          fontSize: '9px',
          color: '#ffd166',
        })
        .setOrigin(0.5, 0);

      bg.on('pointerover', () => this.selectNode(def.id));
      bg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        if (!pointer.leftButtonDown()) return;
        this.selectNode(def.id);
        this.tryUnlockSelected();
      });

      this.treeLayer.add([bg, label, costText]);
      this.nodes.push({ def, x, y, bg, label, costText });
    }

    this.drawConnectors(nodes);
    this.refreshNodeStyles();
    if (this.selectedId) this.selectNode(this.selectedId);
  }

  private drawConnectors(nodes: SurvivorSkillNodeDef[]): void {
    const g = this.lineGraphics;
    if (!g) return;
    g.clear();
    const tree = getSurvivorSkillTree(this.selectedTreeId);
    g.lineStyle(2, tree.accent, 0.35);

    for (const node of nodes) {
      const child = this.nodePosition(node, nodes);
      for (const reqId of node.requires) {
        const parentDef = nodes.find((n) => n.id === reqId);
        if (!parentDef) continue;
        const parent = this.nodePosition(parentDef, nodes);
        g.beginPath();
        g.moveTo(parent.x, parent.y - NODE_SIZE / 2);
        g.lineTo(child.x, child.y + NODE_SIZE / 2);
        g.strokePath();
      }
    }
  }

  private getNodeState(id: SurvivorSkillId): NodeVisualState {
    if (isSurvivorSkillUnlocked(id)) return 'unlocked';
    const def = this.getActiveNodes().find((n) => n.id === id);
    if (!def) return 'locked';
    const prereqsMet = def.requires.every((req) => isSurvivorSkillUnlocked(req));
    if (!prereqsMet) return 'locked';
    if (getSpendableSkillCoins() >= def.cost) return 'available';
    return 'unaffordable';
  }

  private refreshNodeStyles(): void {
    const tree = getSurvivorSkillTree(this.selectedTreeId);
    for (const node of this.nodes) {
      const state = this.getNodeState(node.def.id);
      const selected = this.selectedId === node.def.id;

      let fill = 0x1a1a28;
      let stroke = 0x444455;
      let strokeAlpha = 0.9;
      let labelColor = '#aaaacc';

      switch (state) {
        case 'unlocked':
          fill = 0x1a2830;
          stroke = tree.accent;
          labelColor = '#00f5d4';
          break;
        case 'available':
          fill = 0x182028;
          stroke = COLORS.neonCyan;
          labelColor = '#ffffff';
          break;
        case 'unaffordable':
          fill = 0x201a18;
          stroke = 0xffd166;
          strokeAlpha = 0.55;
          labelColor = '#ccaa88';
          break;
        case 'locked':
          fill = 0x14141c;
          stroke = 0x333344;
          labelColor = '#555566';
          break;
      }

      if (selected) {
        stroke = COLORS.perfect;
        strokeAlpha = 1;
        node.bg.setScale(1.08);
      } else {
        node.bg.setScale(1);
      }

      node.bg.setFillStyle(fill, 0.95);
      node.bg.setStrokeStyle(selected ? 3 : 2, stroke, strokeAlpha);
      node.label.setColor(labelColor);
      node.costText.setAlpha(state === 'unlocked' ? 0.35 : 1);
    }
  }

  private refreshCoins(): void {
    this.coinText?.setText(`◆ ${getSpendableSkillCoins()}`);
  }

  private selectNode(id: SurvivorSkillId): void {
    this.selectedId = id;
    const def = this.getActiveNodes().find((n) => n.id === id);
    if (!def) return;

    const state = this.getNodeState(id);
    let status = '';
    if (state === 'unlocked') status = 'UNLOCKED';
    else if (state === 'locked') status = 'LOCKED — unlock connected skills below first';
    else if (state === 'unaffordable') status = `NEED ${def.cost} COIN${def.cost === 1 ? '' : 'S'}`;
    else status = `CLICK TO UNLOCK — ${def.cost} COIN${def.cost === 1 ? '' : 'S'}`;

    this.detailText?.setText(
      `${def.name}\n${
        def.effectKind === 'starting_kit'
          ? 'STARTING KIT'
          : def.effectKind === 'run_multiplier'
            ? 'RUN MULTIPLIER'
            : ''
      }${def.effectKind ? '\n' : ''}${def.description}`,
    );
    this.statusText?.setText(status);
    this.refreshNodeStyles();
  }

  private tryUnlockSelected(): void {
    if (!this.selectedId) return;
    const result = tryUnlockSurvivorSkill(this.selectedId);
    if (result === 'unlocked') {
      this.refreshCoins();
      this.refreshNodeStyles();
      this.selectNode(this.selectedId);
      return;
    }
    if (result === 'insufficient') {
      this.statusText?.setText('NOT ENOUGH COINS — keep leveling in survivor runs');
    } else if (result === 'blocked') {
      this.statusText?.setText('LOCKED — unlock connected skills below first');
    }
    this.refreshNodeStyles();
  }

  handlePointerDown(pointer: Phaser.Input.Pointer): boolean {
    if (!this.active) return false;
    if (pointer.rightButtonDown()) {
      this.callbacks.onClose();
      return true;
    }
    return false;
  }
}
