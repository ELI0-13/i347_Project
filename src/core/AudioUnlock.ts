import { MasterGlueCompressor } from './MasterGlueCompressor';
import { CustomSongStore } from '../systems/CustomSongStore';
import { loadSettings } from './GameSettings';
import { isQuickSetupHeavyAudioBlocked } from '../ui/QuickSetupSession';

type WebAudioManager = Phaser.Sound.WebAudioSoundManager;

export function getWebAudioContext(scene: Phaser.Scene): AudioContext | null {
  const ctx = (scene.sound as WebAudioManager).context ?? null;
  if (ctx?.state === 'closed') return null;
  return ctx;
}

export function isSharedPhaserAudioContext(
  scene: Phaser.Scene,
  ctx: AudioContext | null | undefined,
): boolean {
  if (!ctx) return false;
  const shared = (scene.sound as WebAudioManager).context;
  return shared === ctx;
}

/** Close only contexts this game created — never Phaser's shared Web Audio context. */
export function safeCloseAudioContext(
  scene: Phaser.Scene,
  ctx: AudioContext | null | undefined,
): void {
  if (!ctx || isSharedPhaserAudioContext(scene, ctx)) return;
  if (ctx.state === 'closed') return;
  void ctx.close().catch(() => {
    // Firefox rejects double-close / close-while-closing.
  });
}

/** Resume Phaser audio after a gesture — no deferred decode (safe during beat sync taps). */
export async function unlockAudioGesture(scene: Phaser.Scene): Promise<void> {
  const sound = scene.sound as WebAudioManager;

  try {
    if (sound.locked) {
      sound.unlock();
    }
  } catch {
    // Browser blocked — retry on the next gesture.
  }

  const ctx = sound.context;
  if (!ctx || ctx.state === 'closed') return;

  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      // Browser blocked — menu will stay silent until another gesture.
    }
  }

  if (ctx.state !== 'running') return;

  MasterGlueCompressor.ensure(scene);
}

/** Resume Phaser's Web Audio context after an explicit user gesture (title screen, etc.). */
export async function unlockAudioNow(scene: Phaser.Scene): Promise<void> {
  await unlockAudioGesture(scene);

  const ctx = (scene.sound as WebAudioManager).context;
  if (!ctx || ctx.state !== 'running') return;

  MasterGlueCompressor.refresh(scene);
  if (!loadSettings().lazyLoadAudio && !isQuickSetupHeavyAudioBlocked()) {
    await CustomSongStore.decodePendingAudio(scene);
  }
}

/** Resume a custom AudioContext after Phaser audio has been unlocked. */
export function resumeCustomContext(scene: Phaser.Scene, ctx: AudioContext): void {
  if (ctx.state === 'closed') return;

  const sound = scene.sound as WebAudioManager;
  if (sound.locked) {
    try {
      sound.unlock();
    } catch {
      return;
    }
  }

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {
      // Gesture may have expired — caller can retry on the next input.
    });
  }
}
