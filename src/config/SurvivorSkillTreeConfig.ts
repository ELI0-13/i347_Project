export type SurvivorSkillTreeId = 'core' | 'arsenal' | 'flow' | 'fortitude';

export type SurvivorSkillId =
  // Core — vitality & growth
  | 'vitals'
  | 'fleet'
  | 'core_walk'
  | 'scholar'
  | 'core_frag'
  | 'core_stride'
  | 'core_dash'
  | 'core_blade'
  | 'core_deflect'
  | 'power'
  | 'grace'
  | 'mastery'
  | 'core_medic'
  // Arsenal — raw damage
  | 'ars_caliber'
  | 'ars_velocity'
  | 'ars_blast'
  | 'ars_heavy'
  | 'ars_range'
  | 'ars_frag'
  | 'ars_rail'
  | 'ars_pierce'
  | 'ars_core'
  | 'ars_annihilator'
  | 'ars_streaks'
  // Flow — rhythm & combo
  | 'flow_pulse'
  | 'flow_snap'
  | 'flow_clap'
  | 'flow_groove'
  | 'flow_ghost'
  | 'flow_chain'
  | 'flow_lock'
  | 'flow_perfect'
  | 'flow_fever'
  | 'flow_transcend'
  | 'flow_chrono'
  // Fortitude — defense & sustain
  | 'fort_thick'
  | 'fort_dash'
  | 'fort_magnet'
  | 'fort_plate'
  | 'fort_blink'
  | 'fort_pull'
  | 'fort_bastion'
  | 'fort_phantom'
  | 'fort_hoard'
  | 'fort_mercy'
  | 'fort_immortal'
  | 'fort_aegis';

/** UI clarity — starting kit vs mid-run multiplier. */
export type SurvivorSkillEffectKind = 'starting_kit' | 'run_multiplier';

export interface SurvivorSkillNodeDef {
  id: SurvivorSkillId;
  tree: SurvivorSkillTreeId;
  name: string;
  description: string;
  cost: number;
  /** 0 = bottom row */
  row: number;
  /** Column within the tree */
  col: number;
  requires: SurvivorSkillId[];
  /** Shown in skill detail — kit unlock vs passive multiplier */
  effectKind?: SurvivorSkillEffectKind;
}

export interface SurvivorSkillTreeDef {
  id: SurvivorSkillTreeId;
  label: string;
  tagline: string;
  accent: number;
  nodes: SurvivorSkillNodeDef[];
}

const CORE_NODES: SurvivorSkillNodeDef[] = [
  {
    id: 'vitals',
    tree: 'core',
    name: 'HARDY',
    description: '+1 max HP each survivor run.',
    cost: 1,
    row: 0,
    col: 0,
    requires: [],
    effectKind: 'run_multiplier',
  },
  {
    id: 'fleet',
    tree: 'core',
    name: 'SWIFT',
    description: '+10% move speed.',
    cost: 1,
    row: 0,
    col: 1,
    requires: [],
    effectKind: 'run_multiplier',
  },
  {
    id: 'core_walk',
    tree: 'core',
    name: 'WALK',
    description: '+8% move speed.',
    cost: 1,
    row: 0,
    col: 2,
    requires: [],
    effectKind: 'run_multiplier',
  },
  {
    id: 'scholar',
    tree: 'core',
    name: 'STUDENT',
    description: '+20% XP from orbs.',
    cost: 2,
    row: 1,
    col: 0,
    requires: ['vitals'],
    effectKind: 'run_multiplier',
  },
  {
    id: 'core_frag',
    tree: 'core',
    name: 'FRAG',
    description: 'Unlock rhythm grenade (RMB) at the start of each run.',
    cost: 2,
    row: 1,
    col: 1,
    requires: ['fleet'],
    effectKind: 'starting_kit',
  },
  {
    id: 'core_stride',
    tree: 'core',
    name: 'STRIDE',
    description: '+12% move speed.',
    cost: 2,
    row: 1,
    col: 2,
    requires: ['core_walk'],
    effectKind: 'run_multiplier',
  },
  {
    id: 'core_dash',
    tree: 'core',
    name: 'DASH',
    description: 'Unlock blink dodge (SPACE) at the start of each run.',
    cost: 4,
    row: 2,
    col: 0,
    requires: ['scholar'],
    effectKind: 'starting_kit',
  },
  {
    id: 'power',
    tree: 'core',
    name: 'OVERKILL',
    description: '+10% bullet damage.',
    cost: 4,
    row: 2,
    col: 1,
    requires: ['core_frag'],
    effectKind: 'run_multiplier',
  },
  {
    id: 'grace',
    tree: 'core',
    name: 'QUICK',
    description: '−1 beat on grenade cooldown.',
    cost: 4,
    row: 2,
    col: 2,
    requires: ['core_stride'],
    effectKind: 'run_multiplier',
  },
  {
    id: 'core_blade',
    tree: 'core',
    name: 'BLADE',
    description: 'Start with beat melee (F). On-tempo swings deflect bullets back at shooters.',
    cost: 4,
    row: 3,
    col: 0,
    requires: ['core_dash'],
    effectKind: 'starting_kit',
  },
  {
    id: 'core_deflect',
    tree: 'core',
    name: 'PARRY',
    description: 'Wider deflect arc and returned shots deal +50% damage.',
    cost: 5,
    row: 4,
    col: 0,
    requires: ['core_blade'],
    effectKind: 'starting_kit',
  },
  {
    id: 'mastery',
    tree: 'core',
    name: 'CHAMPION',
    description: '+2 max HP and +15% XP.',
    cost: 6,
    row: 3,
    col: 1,
    requires: ['core_dash', 'power', 'grace'],
    effectKind: 'run_multiplier',
  },
  {
    id: 'core_medic',
    tree: 'core',
    name: 'MEDIC',
    description: 'Syringe — full heal once per run (Q).',
    cost: 8,
    row: 4,
    col: 1,
    requires: ['mastery'],
    effectKind: 'starting_kit',
  },
];

const ARSENAL_NODES: SurvivorSkillNodeDef[] = [
  {
    id: 'ars_caliber',
    tree: 'arsenal',
    name: 'CALIB',
    description: '+10% bullet damage.',
    cost: 1,
    row: 0,
    col: 0,
    requires: [],
  },
  {
    id: 'ars_velocity',
    tree: 'arsenal',
    name: 'SPEED',
    description: '+10% bullet speed.',
    cost: 1,
    row: 0,
    col: 1,
    requires: [],
  },
  {
    id: 'ars_blast',
    tree: 'arsenal',
    name: 'BLAST',
    description: '+15% grenade damage.',
    cost: 1,
    row: 0,
    col: 2,
    requires: [],
  },
  {
    id: 'ars_heavy',
    tree: 'arsenal',
    name: 'HEAVY',
    description: '+15% bullet damage.',
    cost: 2,
    row: 1,
    col: 0,
    requires: ['ars_caliber'],
  },
  {
    id: 'ars_range',
    tree: 'arsenal',
    name: 'REACH',
    description: '+20% bullet travel range.',
    cost: 2,
    row: 1,
    col: 1,
    requires: ['ars_velocity'],
  },
  {
    id: 'ars_frag',
    tree: 'arsenal',
    name: 'FRAG',
    description: '+15% grenade blast radius.',
    cost: 2,
    row: 1,
    col: 2,
    requires: ['ars_blast'],
  },
  {
    id: 'ars_rail',
    tree: 'arsenal',
    name: 'RAIL',
    description: '+10% bullet damage.',
    cost: 4,
    row: 2,
    col: 0,
    requires: ['ars_heavy'],
  },
  {
    id: 'ars_pierce',
    tree: 'arsenal',
    name: 'PIERCE',
    description: 'Bullets pierce +1 enemy.',
    cost: 4,
    row: 2,
    col: 1,
    requires: ['ars_range'],
  },
  {
    id: 'ars_core',
    tree: 'arsenal',
    name: 'CORE',
    description: '+20% grenade damage.',
    cost: 4,
    row: 2,
    col: 2,
    requires: ['ars_frag'],
  },
  {
    id: 'ars_annihilator',
    tree: 'arsenal',
    name: 'ANNIH',
    description: '+20% damage and +1 pierce.',
    cost: 6,
    row: 3,
    col: 1,
    requires: ['ars_rail', 'ars_pierce', 'ars_core'],
  },
  {
    id: 'ars_streaks',
    tree: 'arsenal',
    name: 'STREAK',
    description: 'Kill Streaks — 25 kills without damage triggers a reward (nuke, mortar rain, gunship, care package). 90s cooldown between procs.',
    cost: 8,
    row: 4,
    col: 1,
    requires: ['ars_annihilator'],
  },
];

const FLOW_NODES: SurvivorSkillNodeDef[] = [
  {
    id: 'flow_pulse',
    tree: 'flow',
    name: 'PULSE',
    description: '+6 ms beat timing window.',
    cost: 1,
    row: 0,
    col: 0,
    requires: [],
  },
  {
    id: 'flow_snap',
    tree: 'flow',
    name: 'SNAP',
    description: '+6 ms perfect-shot window.',
    cost: 1,
    row: 0,
    col: 1,
    requires: [],
  },
  {
    id: 'flow_clap',
    tree: 'flow',
    name: 'CLAP',
    description: '+0.15 combo damage multiplier.',
    cost: 1,
    row: 0,
    col: 2,
    requires: [],
  },
  {
    id: 'flow_groove',
    tree: 'flow',
    name: 'GROOV',
    description: '+8 ms beat window.',
    cost: 2,
    row: 1,
    col: 0,
    requires: ['flow_pulse'],
  },
  {
    id: 'flow_ghost',
    tree: 'flow',
    name: 'GHOST',
    description: '+8 ms perfect window.',
    cost: 2,
    row: 1,
    col: 1,
    requires: ['flow_snap'],
  },
  {
    id: 'flow_chain',
    tree: 'flow',
    name: 'CHAIN',
    description: '+0.2 combo damage multiplier.',
    cost: 2,
    row: 1,
    col: 2,
    requires: ['flow_clap'],
  },
  {
    id: 'flow_lock',
    tree: 'flow',
    name: 'LOCK',
    description: '+10 ms beat window.',
    cost: 4,
    row: 2,
    col: 0,
    requires: ['flow_groove'],
  },
  {
    id: 'flow_perfect',
    tree: 'flow',
    name: 'PRISM',
    description: '+10 ms perfect window.',
    cost: 4,
    row: 2,
    col: 1,
    requires: ['flow_ghost'],
  },
  {
    id: 'flow_fever',
    tree: 'flow',
    name: 'FEVER',
    description: '+0.25 combo damage multiplier.',
    cost: 4,
    row: 2,
    col: 2,
    requires: ['flow_chain'],
  },
  {
    id: 'flow_transcend',
    tree: 'flow',
    name: 'TRANS',
    description: '+12 ms both windows and +0.2 combo.',
    cost: 6,
    row: 3,
    col: 1,
    requires: ['flow_lock', 'flow_perfect', 'flow_fever'],
  },
  {
    id: 'flow_chrono',
    tree: 'flow',
    name: 'CHRONO',
    description: 'Bullet Time — slow the world with SHIFT (1 min CD).',
    cost: 8,
    row: 4,
    col: 1,
    requires: ['flow_transcend'],
  },
];

const FORTITUDE_NODES: SurvivorSkillNodeDef[] = [
  {
    id: 'fort_thick',
    tree: 'fortitude',
    name: 'THICK',
    description: '+1 max HP.',
    cost: 1,
    row: 0,
    col: 0,
    requires: [],
    effectKind: 'run_multiplier',
  },
  {
    id: 'fort_dash',
    tree: 'fortitude',
    name: 'DASH',
    description: '−12% dash cooldown.',
    cost: 1,
    row: 0,
    col: 1,
    requires: [],
    effectKind: 'run_multiplier',
  },
  {
    id: 'fort_magnet',
    tree: 'fortitude',
    name: 'PULL',
    description: '+25% XP orb magnet range.',
    cost: 1,
    row: 0,
    col: 2,
    requires: [],
    effectKind: 'run_multiplier',
  },
  {
    id: 'fort_plate',
    tree: 'fortitude',
    name: 'PLATE',
    description: '+1 max HP.',
    cost: 2,
    row: 1,
    col: 0,
    requires: ['fort_thick'],
    effectKind: 'run_multiplier',
  },
  {
    id: 'fort_blink',
    tree: 'fortitude',
    name: 'BLINK',
    description: '−18% dash cooldown.',
    cost: 2,
    row: 1,
    col: 1,
    requires: ['fort_dash'],
    effectKind: 'run_multiplier',
  },
  {
    id: 'fort_pull',
    tree: 'fortitude',
    name: 'VORTX',
    description: '+30% XP orb magnet range.',
    cost: 2,
    row: 1,
    col: 2,
    requires: ['fort_magnet'],
    effectKind: 'run_multiplier',
  },
  {
    id: 'fort_bastion',
    tree: 'fortitude',
    name: 'BASTN',
    description: '25% chance to ignore a hit.',
    cost: 4,
    row: 2,
    col: 0,
    requires: ['fort_plate'],
    effectKind: 'run_multiplier',
  },
  {
    id: 'fort_phantom',
    tree: 'fortitude',
    name: 'PHANT',
    description: '+150 ms dash invulnerability.',
    cost: 4,
    row: 2,
    col: 1,
    requires: ['fort_blink'],
    effectKind: 'run_multiplier',
  },
  {
    id: 'fort_hoard',
    tree: 'fortitude',
    name: 'HOARD',
    description: '+15% XP from orbs.',
    cost: 4,
    row: 2,
    col: 2,
    requires: ['fort_pull'],
    effectKind: 'run_multiplier',
  },
  {
    id: 'fort_mercy',
    tree: 'fortitude',
    name: 'MERCY',
    description: 'Soft miss recovery — +1 miss before jam; one free clear per 20s.',
    cost: 4,
    row: 3,
    col: 0,
    requires: ['fort_bastion'],
    effectKind: 'run_multiplier',
  },
  {
    id: 'fort_immortal',
    tree: 'fortitude',
    name: 'IMMRT',
    description: '+2 max HP and a 5 s start shield.',
    cost: 6,
    row: 3,
    col: 1,
    requires: ['fort_bastion', 'fort_phantom', 'fort_hoard'],
    effectKind: 'run_multiplier',
  },
  {
    id: 'fort_aegis',
    tree: 'fortitude',
    name: 'AEGIS',
    description: 'Regen shield — blocks 1 hit, recharges in 1 min.',
    cost: 8,
    row: 4,
    col: 1,
    requires: ['fort_immortal'],
    effectKind: 'starting_kit',
  },
];

export const SURVIVOR_SKILL_TREES: SurvivorSkillTreeDef[] = [
  {
    id: 'core',
    label: 'CORE',
    tagline: 'Vitality, mobility, and growth.',
    accent: 0xff006e,
    nodes: CORE_NODES,
  },
  {
    id: 'arsenal',
    label: 'ARSENAL',
    tagline: 'Bullet power, pierce, and explosives.',
    accent: 0xff6b35,
    nodes: ARSENAL_NODES,
  },
  {
    id: 'flow',
    label: 'FLOW',
    tagline: 'Timing windows and combo damage.',
    accent: 0x00f5d4,
    nodes: FLOW_NODES,
  },
  {
    id: 'fortitude',
    label: 'FORT',
    tagline: 'HP, dash safety, and XP magnet.',
    accent: 0x9b5de5,
    nodes: FORTITUDE_NODES,
  },
];

export const SURVIVOR_SKILL_NODES: SurvivorSkillNodeDef[] = SURVIVOR_SKILL_TREES.flatMap(
  (tree) => tree.nodes,
);

export function getSurvivorSkillTree(id: SurvivorSkillTreeId): SurvivorSkillTreeDef {
  const tree = SURVIVOR_SKILL_TREES.find((t) => t.id === id);
  if (!tree) throw new Error(`Unknown survivor skill tree: ${id}`);
  return tree;
}

export function getSurvivorSkillNode(id: SurvivorSkillId): SurvivorSkillNodeDef {
  const node = SURVIVOR_SKILL_NODES.find((n) => n.id === id);
  if (!node) throw new Error(`Unknown survivor skill: ${id}`);
  return node;
}

/** Fractional coin earned when reaching this in-run level (level ≥ 2). */
export function coinValueForLevelReached(level: number): number {
  if (level < 2) return 0;
  const tier = Math.floor((level - 2) / 5);
  return Math.min(0.5, 0.1 + tier * 0.1);
}

/** Sum fractional coins earned from all level-ups in a run ending at finalLevel. */
export function computeRunCoinDeposit(finalLevel: number, xpMult = 1): number {
  let total = 0;
  for (let lv = 2; lv <= finalLevel; lv++) {
    total += coinValueForLevelReached(lv) * xpMult;
  }
  return total;
}
