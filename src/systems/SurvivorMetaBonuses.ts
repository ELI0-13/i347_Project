import type { SurvivorSkillId } from '../config/SurvivorSkillTreeConfig';
import { getUnlockedSurvivorSkills } from './SurvivorSkillTreeStore';
import type { PlayerUpgrades } from './PlayerUpgrades';

export interface SurvivorMetaBonusSnapshot {
  bonusMaxHp: number;
  xpMult: number;
  moveSpeedMult: number;
  beatWindowBonus: number;
  perfectWindowBonus: number;
  damageMult: number;
  grenadeCdReduction: number;
  grenadeDamageMult: number;
  grenadeRadiusMult: number;
  startingShieldMs: number;
  bulletSpeedMult: number;
  bulletLifetimeMult: number;
  pierceBonus: number;
  comboMultBonus: number;
  dashCdMult: number;
  dashGhostInvulnMs: number;
  xpMagnetMult: number;
  hitBlockChance: number;
  /** Extra consecutive misses allowed before jam */
  missMercyBonus: number;
  /** GOOD+ shots reduce jam pressure by 1 */
  missSoftClear: boolean;
  /** Blade deflect arc multiplier (PARRY) */
  meleeDeflectArcMult: number;
  /** Returned deflect bullet damage multiplier (PARRY) */
  meleeDeflectDamageMult: number;
}

const EMPTY_META: SurvivorMetaBonusSnapshot = {
  bonusMaxHp: 0,
  xpMult: 1,
  moveSpeedMult: 1,
  beatWindowBonus: 0,
  perfectWindowBonus: 0,
  damageMult: 1,
  grenadeCdReduction: 0,
  grenadeDamageMult: 1,
  grenadeRadiusMult: 1,
  startingShieldMs: 0,
  bulletSpeedMult: 1,
  bulletLifetimeMult: 1,
  pierceBonus: 0,
  comboMultBonus: 0,
  dashCdMult: 1,
  dashGhostInvulnMs: 0,
  xpMagnetMult: 1,
  hitBlockChance: 0,
  missMercyBonus: 0,
  missSoftClear: false,
  meleeDeflectArcMult: 1,
  meleeDeflectDamageMult: 1,
};

export function computeSurvivorMetaBonuses(
  unlocked: SurvivorSkillId[] = getUnlockedSurvivorSkills(),
): SurvivorMetaBonusSnapshot {
  const has = (id: SurvivorSkillId) => unlocked.includes(id);
  const meta: SurvivorMetaBonusSnapshot = { ...EMPTY_META };

  // Core
  if (has('vitals')) meta.bonusMaxHp += 1;
  if (has('fleet')) meta.moveSpeedMult += 0.1;
  if (has('core_walk')) meta.moveSpeedMult += 0.08;
  if (has('scholar')) meta.xpMult += 0.2;
  if (has('core_stride')) meta.moveSpeedMult += 0.12;
  if (has('power')) meta.damageMult += 0.1;
  if (has('grace')) meta.grenadeCdReduction += 1;
  if (has('core_deflect')) {
    meta.meleeDeflectArcMult += 0.35;
    meta.meleeDeflectDamageMult += 0.5;
  }
  if (has('mastery')) {
    meta.bonusMaxHp += 2;
    meta.xpMult += 0.15;
  }

  // Arsenal
  if (has('ars_caliber')) meta.damageMult += 0.1;
  if (has('ars_velocity')) meta.bulletSpeedMult += 0.1;
  if (has('ars_blast')) meta.grenadeDamageMult += 0.15;
  if (has('ars_heavy')) meta.damageMult += 0.15;
  if (has('ars_range')) meta.bulletLifetimeMult += 0.2;
  if (has('ars_frag')) meta.grenadeRadiusMult += 0.15;
  if (has('ars_rail')) meta.damageMult += 0.1;
  if (has('ars_pierce')) meta.pierceBonus += 1;
  if (has('ars_core')) meta.grenadeDamageMult += 0.2;
  if (has('ars_annihilator')) {
    meta.damageMult += 0.2;
    meta.pierceBonus += 1;
  }

  // Flow
  if (has('flow_pulse')) meta.beatWindowBonus += 6;
  if (has('flow_snap')) meta.perfectWindowBonus += 6;
  if (has('flow_clap')) meta.comboMultBonus += 0.15;
  if (has('flow_groove')) meta.beatWindowBonus += 8;
  if (has('flow_ghost')) meta.perfectWindowBonus += 8;
  if (has('flow_chain')) meta.comboMultBonus += 0.2;
  if (has('flow_lock')) meta.beatWindowBonus += 10;
  if (has('flow_perfect')) meta.perfectWindowBonus += 10;
  if (has('flow_fever')) meta.comboMultBonus += 0.25;
  if (has('flow_transcend')) {
    meta.beatWindowBonus += 12;
    meta.perfectWindowBonus += 12;
    meta.comboMultBonus += 0.2;
  }

  // Fortitude
  if (has('fort_thick')) meta.bonusMaxHp += 1;
  if (has('fort_dash')) meta.dashCdMult *= 0.88;
  if (has('fort_magnet')) meta.xpMagnetMult += 0.25;
  if (has('fort_plate')) meta.bonusMaxHp += 1;
  if (has('fort_blink')) meta.dashCdMult *= 0.82;
  if (has('fort_pull')) meta.xpMagnetMult += 0.3;
  if (has('fort_bastion')) meta.hitBlockChance += 0.25;
  if (has('fort_phantom')) meta.dashGhostInvulnMs += 150;
  if (has('fort_hoard')) meta.xpMult += 0.15;
  if (has('fort_mercy')) {
    meta.missMercyBonus += 1;
    meta.missSoftClear = true;
  }
  if (has('fort_immortal')) {
    meta.bonusMaxHp += 2;
    meta.startingShieldMs = Math.max(meta.startingShieldMs, 5000);
  }

  return meta;
}

export interface SurvivorMetaPerkFlags {
  hasMedicSyringe: boolean;
  hasKillStreaks: boolean;
  hasBulletTime: boolean;
  hasRegenShield: boolean;
}

export function computeSurvivorMetaPerks(
  unlocked: SurvivorSkillId[] = getUnlockedSurvivorSkills(),
): SurvivorMetaPerkFlags {
  const has = (id: SurvivorSkillId) => unlocked.includes(id);
  return {
    hasMedicSyringe: has('core_medic'),
    hasKillStreaks: has('ars_streaks'),
    hasBulletTime: has('flow_chrono'),
    hasRegenShield: has('fort_aegis'),
  };
}

export function applySurvivorMetaToUpgrades(upgrades: PlayerUpgrades): SurvivorMetaBonusSnapshot {
  const bonuses = computeSurvivorMetaBonuses();
  upgrades.setMetaBonuses(bonuses);

  const unlocked = getUnlockedSurvivorSkills();
  if (unlocked.includes('core_dash') && upgrades.getLevel('unlock_dash') === 0) {
    upgrades.apply('unlock_dash');
  }
  if (unlocked.includes('core_frag') && upgrades.getLevel('unlock_grenade') === 0) {
    upgrades.apply('unlock_grenade');
  }
  if (unlocked.includes('core_blade') && upgrades.getLevel('unlock_melee') === 0) {
    upgrades.apply('unlock_melee');
  }

  return bonuses;
}
