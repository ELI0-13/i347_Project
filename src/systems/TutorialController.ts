import type { BeatEvent } from '../types';
import type { BeatSystem } from '../core/BeatSystem';
import { getKeyBindings } from '../core/ControlBindings';
import { COLORS } from '../config/GameConfig';
import { loadSettings } from '../core/GameSettings';
import {
  formatTutorialBindingHints,
  TUTORIAL_STEPS,
  type TutorialStepId,
} from '../config/TutorialConfig';
import type { Enemy } from '../entities/Enemy';
import type { Player } from '../entities/Player';
import { getDailySpotlight } from './DailySpotlight';
import { TutorialOverlay } from '../ui/TutorialOverlay';
import type { RhythmResult } from '../types';

const MOVE_DISTANCE_PX = 88;
const AIM_POINTER_DISTANCE_PX = 120;
const BEAT_LISTEN_COUNT = 4;

export interface TutorialControllerContext {
  scene: Phaser.Scene;
  player: Player;
  beatSystem: BeatSystem;
  spawnEnemy: (spawn: { x: number; y: number; type: 'guard' }) => Enemy;
  onComplete: () => void;
  isBlocked: () => boolean;
}

export class TutorialController {
  private ctx: TutorialControllerContext;
  private overlay: TutorialOverlay;
  private stepIndex = 0;
  private spawnX = 0;
  private spawnY = 0;
  private aimPointerStart?: { x: number; y: number };
  private trainingDummy?: Enemy;
  private dummyMarker?: Phaser.GameObjects.Container;
  private stepCompleteLocked = false;
  private beatListenCount = 0;
  private beatHandler?: (event: BeatEvent) => void;
  private confirmHandler?: (event: KeyboardEvent) => void;
  private prevRhythmHandler?: (result: RhythmResult) => void;
  private prevMeleeHandler?: Player['onMeleeSwing'];
  private prevShootHandler?: () => void;
  private prevDashHandler?: () => void;
  private prevGrenadeHandler?: () => void;
  private dummyDamagedThisStep = false;
  private awaitingOnBeatHit = false;

  constructor(ctx: TutorialControllerContext) {
    this.ctx = ctx;
    const hints = formatTutorialBindingHints(getKeyBindings(loadSettings()));
    this.overlay = new TutorialOverlay(ctx.scene, hints, TUTORIAL_STEPS.length);
    this.spawnX = ctx.player.x;
    this.spawnY = ctx.player.y;
    this.bindPlayerHooks();
    this.applyCurrentStep();
  }

  start(): void {
    this.applyCurrentStep();
  }

  update(): void {
    if (this.ctx.isBlocked() || this.stepCompleteLocked) return;

    const step = TUTORIAL_STEPS[this.stepIndex];
    if (!step) return;

    switch (step.id) {
      case 'move':
        if (this.hasMovedEnough()) this.completeStep();
        break;
      case 'aim':
        if (this.hasAimedEnough()) this.completeStep();
        break;
      default:
        break;
    }

    this.syncDummyMarker();
  }

  destroy(): void {
    this.clearBeatListen();
    this.clearConfirmHandler();
    this.restorePlayerHooks();
    this.destroyDummyMarker();
    this.trainingDummy?.destroy();
    this.trainingDummy = undefined;
    this.overlay.destroy();
  }

  private bindPlayerHooks(): void {
    const { player } = this.ctx;

    this.prevRhythmHandler = player.onRhythmHit;
    player.onRhythmHit = (result) => {
      this.prevRhythmHandler?.(result);
      this.onRhythmHit(result);
    };

    this.prevMeleeHandler = player.onMeleeSwing;
    player.onMeleeSwing = (swing) => {
      this.prevMeleeHandler?.(swing);
      this.onMeleeSwing();
    };

    this.prevShootHandler = player.onShootFired;
    player.onShootFired = () => {
      this.prevShootHandler?.();
      this.onShootFired();
    };

    this.prevDashHandler = player.onDashUsed;
    player.onDashUsed = () => {
      this.prevDashHandler?.();
      this.onDashUsed();
    };

    this.prevGrenadeHandler = player.onGrenadeThrown;
    player.onGrenadeThrown = () => {
      this.prevGrenadeHandler?.();
      this.onGrenadeThrown();
    };
  }

  private restorePlayerHooks(): void {
    const { player } = this.ctx;
    player.onRhythmHit = this.prevRhythmHandler;
    player.onMeleeSwing = this.prevMeleeHandler;
    player.onShootFired = this.prevShootHandler;
    player.onDashUsed = this.prevDashHandler;
    player.onGrenadeThrown = this.prevGrenadeHandler;
    player.setTutorialLocks(null);
  }

  private applyCurrentStep(): void {
    this.clearBeatListen();
    this.clearConfirmHandler();
    this.stepCompleteLocked = false;
    this.dummyDamagedThisStep = false;
    this.awaitingOnBeatHit = false;
    this.beatListenCount = 0;

    const step = TUTORIAL_STEPS[this.stepIndex];
    if (!step) return;

    if (step.id === 'complete') {
      const spotlight = getDailySpotlight();
      this.overlay.showStep(
        {
          ...step,
          tipTemplate:
            `Next up: SURVIVE — today's spotlight is ${spotlight.song.name}.\n` +
            `Unlock skills between runs. Build chaos on the beat.`,
        },
        this.stepIndex,
        TUTORIAL_STEPS.length,
      );
    } else {
      this.overlay.showStep(step, this.stepIndex, TUTORIAL_STEPS.length);
    }

    this.ctx.player.setTutorialLocks(step.locks);

    if (step.confirmToContinue) {
      this.bindConfirmContinue();
    }

    if (step.id === 'aim') {
      const pointer = this.ctx.scene.input.activePointer;
      this.aimPointerStart = { x: pointer.x, y: pointer.y };
    }

    if (step.id === 'beat') {
      this.beginBeatListen();
    }

    if (step.id === 'shoot' || step.id === 'melee') {
      this.ensureTrainingDummy();
      this.showDummyMarker(step.id === 'melee' ? 'MELEE TARGET' : 'SHOOT TARGET');
    } else {
      this.destroyDummyMarker();
    }

    // Soft camera nudge toward dummy on combat steps
    if ((step.id === 'shoot' || step.id === 'melee') && this.trainingDummy?.active) {
      const cam = this.ctx.scene.cameras.main;
      const midX = (this.ctx.player.x + this.trainingDummy.x) / 2;
      const midY = (this.ctx.player.y + this.trainingDummy.y) / 2;
      cam.pan(midX, midY, 450, 'Sine.easeInOut', true);
      this.ctx.scene.time.delayedCall(500, () => {
        if (!this.ctx.player.active) return;
        cam.startFollow(this.ctx.player, true, 0.12, 0.12);
      });
    }
  }

  private bindConfirmContinue(): void {
    this.clearConfirmHandler();
    this.confirmHandler = (event: KeyboardEvent) => {
      if (this.ctx.isBlocked() || this.stepCompleteLocked) return;
      if (event.code !== 'Enter' && event.code !== 'Space') return;
      event.preventDefault();
      const step = TUTORIAL_STEPS[this.stepIndex];
      if (!step?.confirmToContinue) return;
      if (step.id === 'complete') {
        this.finishTutorial();
        return;
      }
      this.completeStep();
    };
    this.ctx.scene.input.keyboard?.on('keydown', this.confirmHandler);
  }

  private clearConfirmHandler(): void {
    if (this.confirmHandler) {
      this.ctx.scene.input.keyboard?.off('keydown', this.confirmHandler);
      this.confirmHandler = undefined;
    }
  }

  private beginBeatListen(): void {
    this.beatListenCount = 0;
    this.beatHandler = (event) => {
      if (this.ctx.isBlocked() || this.stepCompleteLocked) return;
      if (this.currentStepId() !== 'beat') return;
      if (!event.isDownbeat) return;
      this.beatListenCount++;
      if (this.beatListenCount >= BEAT_LISTEN_COUNT) {
        this.completeStep();
      }
    };
    this.ctx.beatSystem.onBeat(this.beatHandler);
  }

  private clearBeatListen(): void {
    if (this.beatHandler) {
      this.ctx.beatSystem.offBeat(this.beatHandler);
      this.beatHandler = undefined;
    }
  }

  private ensureTrainingDummy(): void {
    if (this.trainingDummy?.active) {
      this.wireDummyDamage();
      return;
    }
    const dummy = this.ctx.spawnEnemy({
      x: this.spawnX + 210,
      y: this.spawnY,
      type: 'guard',
    });
    dummy.setTrainingDummy(true);
    dummy.initHealth(99);
    this.trainingDummy = dummy;
    this.wireDummyDamage();
  }

  private wireDummyDamage(): void {
    const dummy = this.trainingDummy;
    if (!dummy) return;
    dummy.onDamaged = () => {
      this.dummyDamagedThisStep = true;
      if (this.stepCompleteLocked) return;
      const stepId = this.currentStepId();
      if (stepId === 'shoot' && this.awaitingOnBeatHit) {
        this.awaitingOnBeatHit = false;
        this.completeStep();
      }
    };
  }

  private showDummyMarker(label: string): void {
    this.destroyDummyMarker();
    const dummy = this.trainingDummy;
    if (!dummy?.active) return;

    const root = this.ctx.scene.add.container(dummy.x, dummy.y).setDepth(12);
    const ring = this.ctx.scene.add
      .circle(0, 0, 28, COLORS.neonCyan, 0)
      .setStrokeStyle(2, COLORS.neonCyan, 0.85);
    const text = this.ctx.scene.add
      .text(0, -42, label, {
        fontFamily: 'Courier New',
        fontSize: '11px',
        color: '#00f5d4',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    root.add([ring, text]);
    this.dummyMarker = root;

    this.ctx.scene.tweens.add({
      targets: ring,
      scale: 1.25,
      alpha: 0.35,
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  private syncDummyMarker(): void {
    if (!this.dummyMarker || !this.trainingDummy?.active) return;
    this.dummyMarker.setPosition(this.trainingDummy.x, this.trainingDummy.y);
  }

  private destroyDummyMarker(): void {
    if (this.dummyMarker) {
      this.ctx.scene.tweens.killTweensOf(this.dummyMarker.list);
      this.dummyMarker.destroy(true);
      this.dummyMarker = undefined;
    }
  }

  private finishTutorial(): void {
    this.clearConfirmHandler();
    this.ctx.onComplete();
  }

  private completeStep(): void {
    if (this.stepCompleteLocked) return;
    this.stepCompleteLocked = true;
    this.clearBeatListen();
    this.clearConfirmHandler();
    this.overlay.flashStepComplete();

    this.ctx.scene.cameras.main.flash(90, 0, 255, 160, false);

    this.ctx.scene.time.delayedCall(780, () => {
      if (this.stepIndex >= TUTORIAL_STEPS.length - 1) return;
      this.stepIndex++;
      this.applyCurrentStep();
    });
  }

  private currentStepId(): TutorialStepId | undefined {
    return TUTORIAL_STEPS[this.stepIndex]?.id;
  }

  private hasMovedEnough(): boolean {
    const { player } = this.ctx;
    const dx = player.x - this.spawnX;
    const dy = player.y - this.spawnY;
    return dx * dx + dy * dy >= MOVE_DISTANCE_PX * MOVE_DISTANCE_PX;
  }

  private hasAimedEnough(): boolean {
    const start = this.aimPointerStart;
    if (!start) return false;
    const pointer = this.ctx.scene.input.activePointer;
    const dx = pointer.x - start.x;
    const dy = pointer.y - start.y;
    return dx * dx + dy * dy >= AIM_POINTER_DISTANCE_PX * AIM_POINTER_DISTANCE_PX;
  }

  private onRhythmHit(_result: RhythmResult): void {
    // Combat steps gate on fire/melee hooks + dummy damage.
  }

  private onShootFired(): void {
    if (this.currentStepId() !== 'shoot' || this.stepCompleteLocked) return;
    this.awaitingOnBeatHit = true;
    // Bullet travel is short — if damage already applied (pierce / overlap), finish now.
    if (this.dummyDamagedThisStep) {
      this.completeStep();
      return;
    }
    this.ctx.scene.time.delayedCall(220, () => {
      if (this.currentStepId() !== 'shoot' || this.stepCompleteLocked) return;
      if (this.dummyDamagedThisStep) this.completeStep();
    });
  }

  private onMeleeSwing(): void {
    if (this.currentStepId() !== 'melee' || this.stepCompleteLocked) return;
    if (this.dummyDamagedThisStep || !this.trainingDummy?.active) {
      this.completeStep();
    }
  }

  private onDashUsed(): void {
    if (this.currentStepId() === 'dash') this.completeStep();
  }

  private onGrenadeThrown(): void {
    if (this.currentStepId() === 'grenade') this.completeStep();
  }
}
