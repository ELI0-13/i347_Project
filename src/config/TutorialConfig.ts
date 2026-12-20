import type { KeyBindings } from '../core/ControlBindings';
import { formatKeyCode } from '../core/ControlBindings';

export const TUTORIAL_LEVEL_ID = 'tutorial';

export type TutorialStepId =
  | 'welcome'
  | 'move'
  | 'aim'
  | 'beat'
  | 'shoot'
  | 'melee'
  | 'dash'
  | 'grenade'
  | 'complete';

export interface TutorialInputLocks {
  move: boolean;
  aim: boolean;
  shoot: boolean;
  melee: boolean;
  dash: boolean;
  grenade: boolean;
}

export interface TutorialStepDef {
  id: TutorialStepId;
  /** Short phase label shown above the title */
  phase: string;
  icon: string;
  title: string;
  /** Main coaching line — what to do right now */
  objectiveTemplate: string;
  /** Supporting explanation */
  tipTemplate: string;
  /** Shown in the footer until the step completes */
  progressHint: string;
  locks: TutorialInputLocks;
  /** If set, step waits for confirm (Enter/Space) instead of an action */
  confirmToContinue?: boolean;
  /** Accent color for this step's UI chrome */
  accent?: number;
}

export interface TutorialBindingHints {
  moveKeys: string;
  shootKey: string;
  meleeKey: string;
  dashKey: string;
  grenadeKey: string;
}

export function formatTutorialBindingHints(bindings: KeyBindings): TutorialBindingHints {
  return {
    moveKeys: [
      formatKeyCode(bindings.moveUp),
      formatKeyCode(bindings.moveLeft),
      formatKeyCode(bindings.moveDown),
      formatKeyCode(bindings.moveRight),
    ].join('  '),
    shootKey: formatKeyCode(bindings.shoot),
    meleeKey: formatKeyCode(bindings.melee),
    dashKey: formatKeyCode(bindings.dash),
    grenadeKey: formatKeyCode(bindings.grenade),
  };
}

export function formatTutorialText(template: string, hints: TutorialBindingHints): string {
  return template
    .replaceAll('{moveKeys}', hints.moveKeys)
    .replaceAll('{shootKey}', hints.shootKey)
    .replaceAll('{meleeKey}', hints.meleeKey)
    .replaceAll('{dashKey}', hints.dashKey)
    .replaceAll('{grenadeKey}', hints.grenadeKey);
}

/** @deprecated use formatTutorialText */
export function formatTutorialBody(template: string, hints: TutorialBindingHints): string {
  return formatTutorialText(template, hints);
}

export const TUTORIAL_STEPS: TutorialStepDef[] = [
  {
    id: 'welcome',
    phase: 'INTRO',
    icon: '◆',
    title: 'WELCOME TO FLATLINED',
    objectiveTemplate: 'This is a rhythm shooter — every attack lands best on the beat.',
    tipTemplate:
      'Training unlocks one action at a time.\nWatch the timing bar. Gold = PERFECT. Cyan = GOOD.',
    progressHint: 'ENTER / SPACE — BEGIN',
    confirmToContinue: true,
    locks: { move: false, aim: false, shoot: false, melee: false, dash: false, grenade: false },
    accent: 0x00f5d4,
  },
  {
    id: 'move',
    phase: 'BASICS',
    icon: '⇄',
    title: 'MOVE',
    objectiveTemplate: 'Walk with {moveKeys}.',
    tipTemplate: 'Get a feel for the floor — leave your starting tile.',
    progressHint: 'OBJECTIVE — MOVE AWAY FROM START',
    locks: { move: true, aim: true, shoot: false, melee: false, dash: false, grenade: false },
    accent: 0x00f5d4,
  },
  {
    id: 'aim',
    phase: 'BASICS',
    icon: '◎',
    title: 'AIM',
    objectiveTemplate: 'Steer with the mouse — your crosshair is your gun.',
    tipTemplate: 'Sweep the cursor across the room. You always face the crosshair.',
    progressHint: 'OBJECTIVE — MOVE THE CROSSHAIR',
    locks: { move: true, aim: true, shoot: false, melee: false, dash: false, grenade: false },
    accent: 0x00f5d4,
  },
  {
    id: 'beat',
    phase: 'RHYTHM',
    icon: '♪',
    title: 'FEEL THE BEAT',
    objectiveTemplate: 'Watch the timing bar pulse with the music.',
    tipTemplate:
      'Attacks fired near the pulse score GOOD or PERFECT.\nMiss the window and you whiff — or worse, jam.',
    progressHint: 'OBJECTIVE — LISTEN FOR 4 BEATS',
    locks: { move: true, aim: true, shoot: false, melee: false, dash: false, grenade: false },
    accent: 0xffea00,
  },
  {
    id: 'shoot',
    phase: 'COMBAT',
    icon: '▸',
    title: 'SHOOT ON TEMPO',
    objectiveTemplate: 'Press {shootKey} on the beat and hit the training dummy.',
    tipTemplate:
      'Wait for the bar to center, then fire.\nOff-beat shots are weak — on-beat shots hit harder.',
    progressHint: 'OBJECTIVE — ON-BEAT HIT ON THE DUMMY',
    locks: { move: true, aim: true, shoot: true, melee: false, dash: false, grenade: false },
    accent: 0xff006e,
  },
  {
    id: 'melee',
    phase: 'COMBAT',
    icon: '⚔',
    title: 'BLADE',
    objectiveTemplate: 'Close in, then press {meleeKey} on the beat.',
    tipTemplate:
      'Melee cleaves a short arc toward your aim.\nOn-tempo swings can also deflect enemy bullets.',
    progressHint: 'OBJECTIVE — ON-BEAT MELEE THE DUMMY',
    locks: { move: true, aim: true, shoot: true, melee: true, dash: false, grenade: false },
    accent: 0xff6ec7,
  },
  {
    id: 'dash',
    phase: 'MOBILITY',
    icon: '»',
    title: 'DASH',
    objectiveTemplate: 'Hold a move direction and press {dashKey}.',
    tipTemplate: 'Dash is your panic button — brief i-frames through danger.',
    progressHint: 'OBJECTIVE — DASH ONCE',
    locks: { move: true, aim: true, shoot: true, melee: true, dash: true, grenade: false },
    accent: 0x3a86ff,
  },
  {
    id: 'grenade',
    phase: 'MOBILITY',
    icon: '✦',
    title: 'GRENADE',
    objectiveTemplate: 'Press {grenadeKey} on the beat to throw a frag.',
    tipTemplate: 'Grenades follow rhythm cooldowns — toss on timing, not spam.',
    progressHint: 'OBJECTIVE — THROW ONE GRENADE',
    locks: { move: true, aim: true, shoot: true, melee: true, dash: true, grenade: true },
    accent: 0xffaa44,
  },
  {
    id: 'complete',
    phase: 'DONE',
    icon: '★',
    title: 'YOU ARE READY',
    objectiveTemplate: 'Move, aim, and fight on the beat — that is Flatlined.',
    tipTemplate:
      'Next: SURVIVE on today\'s Daily Spotlight.\nUnlock skills between runs. Build chaos on the beat.',
    progressHint: 'ENTER / SPACE — BACK TO MENU',
    confirmToContinue: true,
    locks: { move: false, aim: true, shoot: false, melee: false, dash: false, grenade: false },
    accent: 0x00ff88,
  },
];
