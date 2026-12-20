import { COLORS } from '../config/GameConfig';
import { HUD_BASE_MARGIN } from '../core/GameplayHudInset';
import type { TutorialStepDef } from '../config/TutorialConfig';
import { formatTutorialText, type TutorialBindingHints } from '../config/TutorialConfig';
import { UI_CHROME } from './UiChrome';

const FONT = 'Courier New';
const DEPTH = 2400;
/** Short enough to stay below the camera-centered player / dummy. */
const PANEL_H = 132;

export class TutorialOverlay {
  private scene: Phaser.Scene;
  private root!: Phaser.GameObjects.Container;
  private panelBg!: Phaser.GameObjects.Rectangle;
  private accentBar!: Phaser.GameObjects.Rectangle;
  private phaseText!: Phaser.GameObjects.Text;
  private iconText!: Phaser.GameObjects.Text;
  private titleText!: Phaser.GameObjects.Text;
  private objectiveText!: Phaser.GameObjects.Text;
  private tipText!: Phaser.GameObjects.Text;
  private progressText!: Phaser.GameObjects.Text;
  private stepLabel!: Phaser.GameObjects.Text;
  private checkText!: Phaser.GameObjects.Text;
  private dots: Phaser.GameObjects.Arc[] = [];
  private dotsRow!: Phaser.GameObjects.Container;
  private bindingHints: TutorialBindingHints;
  private panelW = 0;
  private totalSteps = 1;
  private readonly onResize = () => this.layout();

  constructor(scene: Phaser.Scene, bindingHints: TutorialBindingHints, totalSteps: number) {
    this.scene = scene;
    this.bindingHints = bindingHints;
    this.totalSteps = Math.max(1, totalSteps);
    this.build();
    this.scene.scale.on('resize', this.onResize);
  }

  private build(): void {
    this.panelW = Math.min(560, this.scene.scale.width - 40);
    this.root = this.scene.add.container(0, 0).setScrollFactor(0).setDepth(DEPTH).setAlpha(0);

    this.panelBg = this.scene.add
      .rectangle(0, 0, this.panelW, PANEL_H, UI_CHROME.panelFill, 0.86)
      .setStrokeStyle(1.5, UI_CHROME.stroke, UI_CHROME.strokeStrong);

    this.accentBar = this.scene.add
      .rectangle(-this.panelW / 2 + 3, 0, 4, PANEL_H - 16, COLORS.neonCyan, 1)
      .setOrigin(0.5);

    this.phaseText = this.scene.add
      .text(-this.panelW / 2 + 22, -PANEL_H / 2 + 8, '', {
        fontFamily: FONT,
        fontSize: '10px',
        color: '#667788',
        letterSpacing: 3,
      })
      .setOrigin(0, 0);

    this.iconText = this.scene.add
      .text(-this.panelW / 2 + 22, -PANEL_H / 2 + 24, '◆', {
        fontFamily: FONT,
        fontSize: '18px',
        color: '#00f5d4',
      })
      .setOrigin(0, 0);

    this.titleText = this.scene.add
      .text(-this.panelW / 2 + 48, -PANEL_H / 2 + 26, '', {
        fontFamily: FONT,
        fontSize: '15px',
        color: '#ffffff',
        fontStyle: 'bold',
        letterSpacing: 1,
      })
      .setOrigin(0, 0);

    this.stepLabel = this.scene.add
      .text(this.panelW / 2 - 18, -PANEL_H / 2 + 10, '', {
        fontFamily: FONT,
        fontSize: '10px',
        color: '#555566',
      })
      .setOrigin(1, 0);

    this.objectiveText = this.scene.add
      .text(-this.panelW / 2 + 22, -PANEL_H / 2 + 50, '', {
        fontFamily: FONT,
        fontSize: '13px',
        color: '#e8ffff',
        lineSpacing: 2,
        wordWrap: { width: this.panelW - 44 },
      })
      .setOrigin(0, 0);

    this.tipText = this.scene.add
      .text(-this.panelW / 2 + 22, -PANEL_H / 2 + 76, '', {
        fontFamily: FONT,
        fontSize: '11px',
        color: '#8899aa',
        lineSpacing: 3,
        wordWrap: { width: this.panelW - 44 },
      })
      .setOrigin(0, 0);

    this.progressText = this.scene.add
      .text(0, PANEL_H / 2 - 14, '', {
        fontFamily: FONT,
        fontSize: '11px',
        color: '#00f5d4',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    this.checkText = this.scene.add
      .text(0, PANEL_H / 2 - 14, '✓  STEP COMPLETE', {
        fontFamily: FONT,
        fontSize: '12px',
        color: '#00ff88',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setAlpha(0);

    this.dotsRow = this.scene.add.container(0, -PANEL_H / 2 - 14);
    for (let i = 0; i < this.totalSteps; i++) {
      const dot = this.scene.add.circle(0, 0, 3.5, 0x334455, 1);
      this.dots.push(dot);
      this.dotsRow.add(dot);
    }

    this.root.add([
      this.panelBg,
      this.accentBar,
      this.phaseText,
      this.iconText,
      this.titleText,
      this.stepLabel,
      this.objectiveText,
      this.tipText,
      this.progressText,
      this.checkText,
      this.dotsRow,
    ]);
    this.layout();
  }

  private layout(): void {
    const { width, height } = this.scene.scale;
    this.panelW = Math.min(560, width - 40);
    const bottomGap = HUD_BASE_MARGIN;
    const y = height - PANEL_H / 2 - bottomGap;

    this.root.setPosition(width / 2, y);
    this.panelBg.setSize(this.panelW, PANEL_H);
    this.accentBar.setPosition(-this.panelW / 2 + 3, 0);
    this.accentBar.setSize(4, PANEL_H - 16);
    this.phaseText.setX(-this.panelW / 2 + 22);
    this.iconText.setX(-this.panelW / 2 + 22);
    this.titleText.setX(-this.panelW / 2 + 48);
    this.stepLabel.setX(this.panelW / 2 - 18);
    this.objectiveText.setX(-this.panelW / 2 + 22);
    this.objectiveText.setWordWrapWidth(this.panelW - 44);
    this.tipText.setX(-this.panelW / 2 + 22);
    this.tipText.setWordWrapWidth(this.panelW - 44);

    const gap = 12;
    const rowW = (this.totalSteps - 1) * gap;
    this.dots.forEach((dot, i) => {
      dot.setPosition(-rowW / 2 + i * gap, 0);
    });
  }

  showStep(step: TutorialStepDef, stepIndex: number, totalSteps: number): void {
    this.totalSteps = totalSteps;
    this.root.setVisible(true);
    this.checkText.setAlpha(0);
    this.progressText.setAlpha(1);

    const accent = step.accent ?? COLORS.neonCyan;
    const accentHex = `#${accent.toString(16).padStart(6, '0')}`;

    this.phaseText.setText(step.phase);
    this.phaseText.setColor(accentHex);
    this.iconText.setText(step.icon);
    this.iconText.setColor(accentHex);
    this.titleText.setText(step.title);
    this.objectiveText.setText(formatTutorialText(step.objectiveTemplate, this.bindingHints));
    this.tipText.setText(formatTutorialText(step.tipTemplate, this.bindingHints));
    this.progressText.setText(formatTutorialText(step.progressHint, this.bindingHints));
    this.progressText.setColor(accentHex);
    this.stepLabel.setText(`${stepIndex + 1} / ${totalSteps}`);
    this.accentBar.setFillStyle(accent, 1);
    this.panelBg.setStrokeStyle(1, accent, 0.55);

    // Ensure we have enough dots if step count changed
    while (this.dots.length < totalSteps) {
      const dot = this.scene.add.circle(0, 0, 3.5, 0x334455, 1);
      this.dots.push(dot);
      this.dotsRow.add(dot);
    }
    this.dots.forEach((dot, i) => {
      dot.setVisible(i < totalSteps);
      if (i < stepIndex) {
        dot.setFillStyle(0x00ff88, 1);
        dot.setScale(1);
      } else if (i === stepIndex) {
        dot.setFillStyle(accent, 1);
        dot.setScale(1.35);
      } else {
        dot.setFillStyle(0x334455, 1);
        dot.setScale(1);
      }
    });
    this.layout();

    this.scene.tweens.killTweensOf(this.root);
    this.root.setAlpha(0);
    this.root.y += 18;
    this.scene.tweens.add({
      targets: this.root,
      alpha: 1,
      y: this.root.y - 18,
      duration: 320,
      ease: 'Cubic.easeOut',
    });
  }

  flashStepComplete(): void {
    this.progressText.setAlpha(0);
    this.checkText.setAlpha(1);
    this.panelBg.setStrokeStyle(2, COLORS.perfect, 0.95);
    this.scene.tweens.add({
      targets: this.checkText,
      alpha: 0,
      duration: 700,
      delay: 450,
      ease: 'Sine.easeIn',
    });
  }

  setVisible(visible: boolean): void {
    this.root.setVisible(visible);
  }

  destroy(): void {
    this.scene.scale.off('resize', this.onResize);
    this.scene.tweens.killTweensOf(this.root);
    this.root.destroy(true);
  }
}
