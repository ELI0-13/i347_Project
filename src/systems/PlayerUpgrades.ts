import { PLAYER_MAX_HEALTH, PLAYER_SPEED, GRENADE_BASE_COOLDOWN_BEATS, GRENADE_BASE_RADIUS, VAMPIRIC_KILLS_PER_HEAL, VAMPIRIC_KILLS_PER_HEAL_LV2, DASH_COOLDOWN_MS, DASH_SPEED, DASH_DURATION_MS, RAPID_FIRE_DURATION_BEATS_LV1, RAPID_FIRE_DURATION_BEATS_LV2, RAILGUN_BULLET_LIFETIME_MULT, RAILGUN_BULLET_SPEED_MULT, RAILGUN_DAMAGE_MULT, RAILGUN_PIERCE_BONUS, RAILGUN_BULLET_SIZE_MULT, RAILGUN_MAX_CHARGE_BARS, RAIL_CAPACITOR_BARS_PER_LEVEL, RAIL_BEAM_PIERCE_BONUS, RAIL_BEAM_SPEED_MULT, RAIL_BEAM_LIFETIME_MULT, RAIL_ION_DAMAGE_FRAC, RAIL_ION_DURATION_MS, RAIL_FORK_SPREAD, clampRailgunBars, railgunDamageMultForBars, railgunPierceBonusForBars, railgunSizeMultForBars } from '../config/GameConfig';
import type { BeatSystem } from '../core/BeatSystem';
import type { SurvivorMetaBonusSnapshot } from './SurvivorMetaBonuses';
import type { UpgradeId } from './UpgradeRegistry';
import { getUpgradeDef } from './UpgradeRegistry';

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

export class PlayerUpgrades {
  private levels = new Map<UpgradeId, number>();
  private meta: SurvivorMetaBonusSnapshot = { ...EMPTY_META };

  getLevel(id: UpgradeId): number {
    return this.levels.get(id) ?? 0;
  }

  setMetaBonuses(bonuses: SurvivorMetaBonusSnapshot): void {
    this.meta = bonuses;
  }

  get metaBonusMaxHp(): number {
    return this.meta.bonusMaxHp;
  }

  get metaStartingShieldMs(): number {
    return this.meta.startingShieldMs;
  }

  get metaHitBlockChance(): number {
    return this.meta.hitBlockChance;
  }

  get metaComboMultBonus(): number {
    return this.meta.comboMultBonus;
  }

  apply(id: UpgradeId): string {
    const def = getUpgradeDef(id);
    const current = this.getLevel(id);
    const next = Math.min(current + 1, def.maxLevel);
    this.levels.set(id, next);
    return `${def.name} Lv.${next}`;
  }

  isMaxed(id: UpgradeId): boolean {
    return this.getLevel(id) >= getUpgradeDef(id).maxLevel;
  }

  getAllActive(): { id: UpgradeId; level: number }[] {
    return [...this.levels.entries()]
      .filter(([, lv]) => lv > 0)
      .map(([id, level]) => ({ id, level }));
  }

  /** Rhythm grid during an active rapid-fire burst — 1=quarter, 2=eighth, 4=sixteenth */
  get rapidFireSubdivisions(): number {
    const rapid = this.getLevel('rapid_fire');
    if (rapid <= 0) return 1;
    return Math.min(4, 2 ** rapid);
  }

  get hasRapidFire(): boolean {
    return this.getLevel('rapid_fire') > 0;
  }

  get rapidFireDurationBeats(): number {
    const lv = this.getLevel('rapid_fire');
    if (lv <= 0) return RAPID_FIRE_DURATION_BEATS_LV1;
    return lv >= 2 ? RAPID_FIRE_DURATION_BEATS_LV2 : RAPID_FIRE_DURATION_BEATS_LV1;
  }

  /** Base shooting grid (rapid fire only applies during its timed burst). */
  get subdivisions(): number {
    return 1;
  }

  /** Half-beat shooting when SMG is owned — eighth-note rhythm grid. */
  get shootSubdivisions(): number {
    return this.getLevel('smg') > 0 ? 2 : 1;
  }

  get hasSmg(): boolean {
    return this.getLevel('smg') > 0;
  }

  get hasRailgun(): boolean {
    return this.getLevel('railgun') > 0;
  }

  get hasRailBeam(): boolean {
    return this.hasRailgun && this.getLevel('rail_beam') > 0;
  }

  get hasRailFork(): boolean {
    return this.hasRailgun && this.getLevel('rail_fork') > 0;
  }

  get railIonLevel(): number {
    return this.hasRailgun ? this.getLevel('rail_ion') : 0;
  }

  get maxRailgunChargeBars(): number {
    if (!this.hasRailgun) return RAILGUN_MAX_CHARGE_BARS;
    return RAILGUN_MAX_CHARGE_BARS + this.getLevel('rail_capacitor') * RAIL_CAPACITOR_BARS_PER_LEVEL;
  }

  get railBeamSpeedMult(): number {
    return this.hasRailBeam ? RAIL_BEAM_SPEED_MULT : 1;
  }

  get railBeamLifetimeMult(): number {
    return this.hasRailBeam ? RAIL_BEAM_LIFETIME_MULT : 1;
  }

  get railBeamPierceBonus(): number {
    return this.hasRailBeam ? RAIL_BEAM_PIERCE_BONUS : 0;
  }

  get railIonDamageFrac(): number {
    const lv = this.railIonLevel;
    if (lv <= 0) return 0;
    return RAIL_ION_DAMAGE_FRAC * lv;
  }

  get railIonDurationMs(): number {
    const lv = this.railIonLevel;
    if (lv <= 0) return 0;
    return RAIL_ION_DURATION_MS + (lv - 1) * 350;
  }

  /**
   * Aim-relative offsets for forked rails.
   * ×2: split only (left + right, no center).
   * ×3+: triple (center + left + right).
   */
  railForkAimOffsets(bars: number): number[] {
    if (!this.hasRailFork || bars < 2) return [0];
    if (bars >= 3) return [0, -RAIL_FORK_SPREAD, RAIL_FORK_SPREAD];
    return [-RAIL_FORK_SPREAD, RAIL_FORK_SPREAD];
  }

  /** Shooting grid vs live beat grid — used for rhythm bar and input checks. */
  effectiveShootSubdivisions(beatSubdivisions: number): number {
    if (this.hasRailgun) return 1;
    return Math.max(this.shootSubdivisions, beatSubdivisions);
  }

  get moveSpeed(): number {
    let mult = 1 + this.getLevel('fleet_foot') * 0.15;
    if (this.getLevel('berserk') > 0) mult += 0.2;
    return PLAYER_SPEED * mult * this.meta.moveSpeedMult;
  }

  get beatWindowBonus(): number {
    return this.getLevel('wide_window') * 18 + this.meta.beatWindowBonus;
  }

  get perfectWindowBonus(): number {
    return this.getLevel('lucky_trigger') * 12 + this.meta.perfectWindowBonus;
  }

  get maxHealth(): number {
    return PLAYER_MAX_HEALTH + this.getLevel('extra_life');
  }

  get pelletCount(): number {
    return 1 + this.getLevel('shotgun') * 3 + this.getLevel('scatter_round');
  }

  get spreadRadians(): number {
    return 0.08 + this.getLevel('shotgun') * 0.1;
  }

  get parallelShots(): number {
    return 1 + this.getLevel('double_barrel');
  }

  get pierceCount(): number {
    let p = this.getLevel('pierce');
    if (this.getLevel('rhythm_master') > 0) p += 1;
    // 1-bar railgun baseline; fireVolley adds extras for bars 2–3.
    if (this.hasRailgun) p += RAILGUN_PIERCE_BONUS;
    return p + this.meta.pierceBonus;
  }

  /** Pierce including multi-bar railgun charge (bars ≥ 1). */
  pierceForRailgunBars(bars: number): number {
    let p = this.getLevel('pierce');
    if (this.getLevel('rhythm_master') > 0) p += 1;
    if (this.hasRailgun) p += railgunPierceBonusForBars(bars, this.maxRailgunChargeBars);
    p += this.railBeamPierceBonus;
    return p + this.meta.pierceBonus;
  }

  get bulletSpeedMult(): number {
    let mult = (1 + this.getLevel('turbo_bullets') * 0.25) * this.meta.bulletSpeedMult;
    if (this.hasRailgun) mult *= RAILGUN_BULLET_SPEED_MULT;
    return mult;
  }

  get bulletLifetimeMult(): number {
    let mult = (1 + this.getLevel('extended_mag') * 0.35) * this.meta.bulletLifetimeMult;
    if (this.hasRailgun) mult *= RAILGUN_BULLET_LIFETIME_MULT;
    return mult;
  }

  get explosiveRadius(): number {
    return this.getLevel('explosive') * 48;
  }

  get chainRadius(): number {
    return this.getLevel('chain_kill') * 90;
  }

  get auraRadius(): number {
    return 60 + this.getLevel('neon_aura') * 35;
  }

  get auraDamage(): boolean {
    return this.getLevel('neon_aura') > 0;
  }

  get enemySpeedMult(): number {
    return Math.max(0.45, 1 - this.getLevel('slow_enemies') * 0.12);
  }

  get hasHoming(): boolean {
    return this.homingStrength > 0;
  }

  get hasAutoAim(): boolean {
    return this.getLevel('auto_aim') > 0;
  }

  get godEyeLevel(): number {
    return this.getLevel('auto_aim');
  }

  /** Lv2 = auto on GOOD+, Lv3 = auto on PERFECT only */
  get godEyeAutoShootQuality(): 'none' | 'good' | 'perfect' {
    const lv = this.godEyeLevel;
    if (lv >= 3) return 'perfect';
    if (lv >= 2) return 'good';
    return 'none';
  }

  /** Soft homing on God Eye shots — corrects strafe / lead error. */
  get godEyeHomingStrength(): number {
    const lv = this.godEyeLevel;
    if (lv >= 3) return 1.2;
    if (lv >= 2) return 0.9;
    if (lv >= 1) return 0.6;
    return 0;
  }

  get homingStrength(): number {
    let s = 0;
    if (this.getLevel('hunter_eye') > 0) s += this.getLevel('hunter_eye') * 0.75;
    if (this.getLevel('seeker_rounds') > 0) s += this.getLevel('seeker_rounds') * 1.25;
    return s;
  }

  get ricochetCount(): number {
    return this.getLevel('ricochet');
  }

  get bulletSizeMult(): number {
    let mult = 1 + this.getLevel('slug_rounds') * 0.48;
    if (this.hasRailgun) mult *= RAILGUN_BULLET_SIZE_MULT;
    return mult;
  }

  /** Size mult including multi-bar railgun charge (bars ≥ 1). */
  bulletSizeMultForRailgunBars(bars: number): number {
    let mult = 1 + this.getLevel('slug_rounds') * 0.48;
    if (this.hasRailgun) mult *= railgunSizeMultForBars(bars, this.maxRailgunChargeBars);
    return mult;
  }

  get bulletWaveAmp(): number {
    return this.getLevel('wave_shot') * 24;
  }

  get bulletHelixAmp(): number {
    return this.getLevel('helix_shot') * 18;
  }

  get bulletBeatLunge(): number {
    return this.getLevel('beat_step') * 160;
  }

  get frostSlowLevel(): number {
    return this.getLevel('frost_bullet');
  }

  get pulseRingLevel(): number {
    return this.getLevel('pulse_ring');
  }

  get xpMagnetMult(): number {
    return (1 + this.getLevel('xp_vortex') * 0.35) * this.meta.xpMagnetMult;
  }

  get xpValueMult(): number {
    return (1 + this.getLevel('xp_vortex') * 0.2) * this.meta.xpMult;
  }

  /** Shorter delay between off-screen field pickups (SCAVENGER). */
  get pickupSpawnIntervalMult(): number {
    const lv = this.getLevel('scavenger');
    return Math.max(0.5, 1 - lv * 0.12);
  }

  /** Bonus weight toward upgrade/heal/magnet/shield field pickups. */
  get pickupKindBonus(): number {
    return this.getLevel('scavenger') * 0.03;
  }

  /** Extra XP orbs dropped per kill — Lv.4 ≈ 2× orbs. */
  get orbDropMult(): number {
    return 1 + this.getLevel('orb_split') * 0.25;
  }

  get thornsLevel(): number {
    return this.getLevel('thorns_pulse');
  }

  get beatBarrageLevel(): number {
    return this.getLevel('beat_barrage');
  }

  get droneTurretLevel(): number {
    return this.getLevel('drone_turret');
  }

  /** Max simultaneous drone turrets = pod level + swarm link */
  get maxDroneTurrets(): number {
    return this.getLevel('drone_turret') + this.getLevel('turret_swarm');
  }

  get turretFollowSpeed(): number {
    const lv = this.getLevel('turret_follow');
    if (lv <= 0) return 0;
    return 22 + lv * 14;
  }

  get turretShotsPerBeat(): number {
    const lv = this.getLevel('turret_rapid');
    if (lv <= 0) return 1;
    return lv >= 3 ? 3 : 2;
  }

  get turretBulletSpeedMult(): number {
    const lv = this.getLevel('turret_rapid');
    return 1 + Math.max(0, lv - 1) * 0.2;
  }

  get scarecrowDecoyLevel(): number {
    return this.getLevel('scarecrow_decoy');
  }

  get maxScarecrows(): number {
    return this.getLevel('scarecrow_decoy');
  }

  getScarecrowStats(): { maxHealth: number; tauntRadius: number } {
    const pod = this.getLevel('scarecrow_decoy');
    return {
      maxHealth: 6 + pod * 2 + this.getLevel('scarecrow_bulk') * 5,
      tauntRadius: 200 + this.getLevel('scarecrow_wide') * 50,
    };
  }

  get mortarBeaconLevel(): number {
    return this.getLevel('mortar_beacon');
  }

  get maxMortarBeacons(): number {
    return this.getLevel('mortar_beacon');
  }

  getMortarBeaconStats(): {
    zoneRadius: number;
    strikeEveryBeats: number;
    blastRadius: number;
    fuseBeats: number;
  } {
    const rapid = this.getLevel('mortar_rapid');
    return {
      zoneRadius: 160 + this.getLevel('mortar_wide') * 35,
      strikeEveryBeats: Math.max(3, 6 - rapid),
      blastRadius: 52,
      fuseBeats: 3,
    };
  }

  get heavyRoundsLevel(): number {
    return this.getLevel('heavy_rounds');
  }

  /** Base bullet damage multiplier: Lv.1 = 2x, Lv.2 = 3x, etc. */
  get bulletDamageMult(): number {
    return 1 + this.heavyRoundsLevel;
  }

  computeBulletDamage(wasOnBeat: boolean): number {
    let dmg = this.bulletDamageMult;
    if (wasOnBeat) {
      dmg += this.beatDamageBonus;
      dmg += this.overchargeLevel;
    }
    dmg *= this.meta.damageMult;
    // 1-bar railgun baseline; bullet.damageMult scales bars 2–3.
    if (this.hasRailgun) dmg *= RAILGUN_DAMAGE_MULT;
    return Math.max(1, Math.round(dmg));
  }

  /** Factor applied on top of computeBulletDamage for charged rail shots (1 at 1 bar). */
  railgunDamageScaleForBars(bars: number): number {
    if (!this.hasRailgun) return 1;
    return railgunDamageMultForBars(clampRailgunBars(bars, this.maxRailgunChargeBars), this.maxRailgunChargeBars)
      / RAILGUN_DAMAGE_MULT;
  }

  get vampiricKillsRequired(): number {
    const lv = this.getLevel('vampiric');
    if (lv <= 0) return VAMPIRIC_KILLS_PER_HEAL;
    return lv >= 2 ? VAMPIRIC_KILLS_PER_HEAL_LV2 : VAMPIRIC_KILLS_PER_HEAL;
  }

  get overchargeLevel(): number {
    return this.getLevel('overcharge');
  }

  get beatDamageBonus(): number {
    return this.getLevel('beat_damage');
  }

  get hasVampiric(): boolean {
    return this.getLevel('vampiric') > 0;
  }

  get hasWallPierce(): boolean {
    return this.getLevel('wall_pierce') > 0;
  }

  get hasAkimbo(): boolean {
    return this.getLevel('akimbo') > 0;
  }

  /** Extra straight-back pellets in the mirrored volley (Lv.2+). */
  get akimboBonusPellets(): number {
    return Math.max(0, this.getLevel('akimbo') - 1);
  }

  get hasDashUnlocked(): boolean {
    return this.getLevel('unlock_dash') > 0;
  }

  get hasGrenadeUnlocked(): boolean {
    return this.getLevel('unlock_grenade') > 0;
  }

  get hasMeleeBoostUnlocked(): boolean {
    return this.getLevel('unlock_melee') > 0;
  }

  /** On-tempo melee returns nearby enemy bullets to their shooters. */
  get hasMeleeDeflect(): boolean {
    return true;
  }

  get meleeDeflectArcMult(): number {
    return this.meta.meleeDeflectArcMult;
  }

  get meleeDeflectDamageMult(): number {
    return this.meta.meleeDeflectDamageMult;
  }

  get meleeRangeMult(): number {
    return 1 + this.getLevel('melee_reach') * 0.18;
  }

  get meleeDamageBonus(): number {
    return this.getLevel('melee_fury') + (this.getLevel('unlock_melee') > 0 ? 1 : 0);
  }

  /** Extra misses allowed before jam (MERCY TEMPO + Fortitude MERCY). */
  get missMercyBonus(): number {
    return this.getLevel('miss_recovery') + this.meta.missMercyBonus;
  }

  get hasMissSoftClear(): boolean {
    return this.getLevel('miss_recovery') > 0 || this.meta.missSoftClear;
  }

  get dashCooldownMs(): number {
    return (
      DASH_COOLDOWN_MS *
      Math.max(0.35, 1 - this.getLevel('dash_blink') * 0.2) *
      this.meta.dashCdMult
    );
  }

  get dashSpeed(): number {
    return DASH_SPEED * (1 + this.getLevel('dash_sonic') * 0.2);
  }

  get dashDurationMs(): number {
    return DASH_DURATION_MS * (1 + this.getLevel('dash_sonic') * 0.1);
  }

  get dashGhostInvulnMs(): number {
    return this.getLevel('dash_ghost') * 120 + this.meta.dashGhostInvulnMs;
  }

  get dashStrikerDamage(): number {
    return this.getLevel('dash_striker');
  }

  get dashSlashCount(): number {
    const lv = this.getLevel('dash_slash');
    return lv > 0 ? 4 + lv * 2 : 0;
  }

  get grenadeSalvoCount(): number {
    return 1 + this.getLevel('grenade_salvo');
  }

  get grenadeClusterCount(): number {
    return this.getLevel('grenade_cluster');
  }

  get grenadeNapalmLevel(): number {
    return this.getLevel('grenade_napalm');
  }

  get grenadeDamageMult(): number {
    return (1 + this.getLevel('grenade_core') * 0.5) * this.meta.grenadeDamageMult;
  }

  get grenadeCooldownBeats(): number {
    return Math.max(
      1,
      GRENADE_BASE_COOLDOWN_BEATS - this.getLevel('frag_kit') - this.meta.grenadeCdReduction,
    );
  }

  get grenadeRadius(): number {
    const base = GRENADE_BASE_RADIUS + this.getLevel('frag_kit') * 14;
    return base * this.meta.grenadeRadiusMult;
  }

  syncBeatSystem(beatSystem: BeatSystem, baseWindowMs: number, nowMs?: number, rapidFireActive = false): void {
    beatSystem.setSubdivisions(rapidFireActive ? this.rapidFireSubdivisions : 1);
    beatSystem.setBeatWindow(baseWindowMs + this.beatWindowBonus);
    beatSystem.setPerfectWindowBonus(this.perfectWindowBonus);
    if (nowMs !== undefined) {
      beatSystem.resyncGrid(nowMs);
    }
  }
}
