import type { Player } from '../entities/Player';
import type { RapidFireController } from '../core/RapidFireController';
import type { MetaPerkHudSnapshot } from '../systems/SurvivorMetaPerks';
import type { SurvivorMetaPerkFlags } from '../systems/SurvivorMetaBonuses';

export interface AbilityCooldownLabels {
  grenade?: Phaser.GameObjects.Text;
  dash?: Phaser.GameObjects.Text;
  vampiric?: Phaser.GameObjects.Text;
  rapidFire?: Phaser.GameObjects.Text;
  regenShield?: Phaser.GameObjects.Text;
  medic?: Phaser.GameObjects.Text;
  bulletTime?: Phaser.GameObjects.Text;
  killStreak?: Phaser.GameObjects.Text;
}

/** Vertical spacing between bottom-right ability cooldown rows. */
export const ABILITY_HUD_ROW_STEP = 14;

/** Y of the first ability row above the controls hint (from screen bottom). */
export const ABILITY_HUD_BASE_FROM_BOTTOM = 48;

function setLocked(label: Phaser.GameObjects.Text | undefined, _name: string): void {
  label?.setVisible(false);
}

function setReady(label: Phaser.GameObjects.Text | undefined, name: string, readyColor: string): void {
  label?.setText(`${name}: READY`);
  label?.setColor(readyColor);
  label?.setVisible(true);
}

function setCooldown(label: Phaser.GameObjects.Text | undefined, name: string, text: string): void {
  label?.setText(`${name}: ${text}`);
  label?.setColor('#666677');
  label?.setVisible(true);
}

/** Updates frag, dash, vampiric, rapid-fire, and survivor meta perk cooldown labels. */
export function updateAbilityCooldownHud(
  player: Player,
  labels: AbilityCooldownLabels,
  now: number,
  rapidFire?: RapidFireController,
  metaPerks?: {
    flags: SurvivorMetaPerkFlags;
    hud: MetaPerkHudSnapshot;
  },
): void {
  const fragCd = player.getGrenadeCooldownRemaining(now);
  if (!player.hasGrenadeUnlocked || fragCd > 999) {
    setLocked(labels.grenade, 'FRAG');
  } else if (fragCd > 0) {
    setCooldown(
      labels.grenade,
      'FRAG CD',
      `${fragCd} beat${fragCd === 1 ? '' : 's'}`,
    );
  } else {
    setReady(labels.grenade, 'FRAG', '#88ff44');
  }

  const dashCd = player.getDashCooldownRemaining(now);
  if (!player.hasDashUnlocked || dashCd > 999) {
    setLocked(labels.dash, 'DASH');
  } else if (dashCd > 0) {
    setCooldown(labels.dash, 'DASH', `${(dashCd / 1000).toFixed(1)}s`);
  } else {
    setReady(labels.dash, 'DASH', '#00f5d4');
  }

  if (!player.hasVampiric) {
    labels.vampiric?.setVisible(false);
  } else {
    labels.vampiric?.setVisible(true);
    const vampCd = player.getVampiricCooldownRemaining(now);
    if (vampCd > 0) {
      const sec = Math.ceil(vampCd / 1000);
      setCooldown(labels.vampiric, 'VAMP', `${sec}s`);
    } else {
      const progress = player.getVampiricKillProgress();
      const required = player.getVampiricKillsRequired();
      if (progress > 0 && player.health < player.maxHealth) {
        labels.vampiric?.setText(`VAMP: ${progress}/${required}`);
        labels.vampiric?.setColor('#cc6688');
      } else {
        setReady(labels.vampiric, 'VAMP', '#cc4466');
      }
    }
  }

  if (!rapidFire?.hasUpgrade()) {
    labels.rapidFire?.setVisible(false);
  } else {
    labels.rapidFire?.setVisible(true);
    if (rapidFire.isActive) {
      const beats = rapidFire.getDurationRemainingBeats(now);
      labels.rapidFire?.setText(`NIGHTCORE: ${beats}b`);
      labels.rapidFire?.setColor('#ffee00');
    } else {
      const rapidCd = rapidFire.getCooldownRemaining(now);
      if (rapidCd > 0) {
        const sec = Math.ceil(rapidCd / 1000);
        setCooldown(labels.rapidFire, 'NIGHTCORE', `${sec}s`);
      } else {
        setReady(labels.rapidFire, 'NIGHTCORE', '#ffee00');
      }
    }
  }

  if (!metaPerks) return;
  const { flags, hud } = metaPerks;

  if (!flags.hasRegenShield) {
    labels.regenShield?.setVisible(false);
  } else {
    labels.regenShield?.setVisible(true);
    if (hud.regenShieldReady) {
      setReady(labels.regenShield, 'AEGIS', '#66ccff');
    } else {
      const sec = Math.ceil(hud.regenShieldRechargeMs / 1000);
      setCooldown(labels.regenShield, 'AEGIS', `${sec}s`);
    }
  }

  if (!flags.hasMedicSyringe) {
    labels.medic?.setVisible(false);
  } else {
    labels.medic?.setVisible(true);
    if (hud.medicUsed) {
      labels.medic?.setText('MEDIC: USED');
      labels.medic?.setColor('#444455');
    } else {
      setReady(labels.medic, 'MEDIC', '#66ff99');
    }
  }

  if (!flags.hasBulletTime) {
    labels.bulletTime?.setVisible(false);
  } else {
    labels.bulletTime?.setVisible(true);
    if (hud.bulletTimeActive) {
      const sec = Math.ceil(hud.bulletTimeDurationMs / 1000);
      labels.bulletTime?.setText(`CHRONO: ${sec}s`);
      labels.bulletTime?.setColor('#88aaff');
    } else if (hud.bulletTimeCooldownMs > 0) {
      const sec = Math.ceil(hud.bulletTimeCooldownMs / 1000);
      setCooldown(labels.bulletTime, 'CHRONO', `${sec}s`);
    } else {
      setReady(labels.bulletTime, 'CHRONO', '#88aaff');
    }
  }

  if (!flags.hasKillStreaks) {
    labels.killStreak?.setVisible(false);
  } else {
    labels.killStreak?.setVisible(true);
    if (now < hud.lastStreakFlashUntil && hud.lastStreakLabel) {
      labels.killStreak?.setText(hud.lastStreakLabel);
      labels.killStreak?.setColor('#ffdd44');
    } else if (hud.killStreakCooldownMs > 0) {
      const sec = Math.ceil(hud.killStreakCooldownMs / 1000);
      setCooldown(labels.killStreak, 'STREAK', `${sec}s`);
    } else if (hud.killStreakProgress > 0) {
      const progress = hud.killStreakProgress;
      const threshold = hud.killStreakThreshold;
      labels.killStreak?.setText(`STREAK: ${progress}/${threshold}`);
      if (progress >= threshold - 5) {
        labels.killStreak?.setColor('#ff8844');
      } else if (progress >= threshold - 10) {
        labels.killStreak?.setColor('#ddaa44');
      } else {
        labels.killStreak?.setColor('#aa8844');
      }
    } else {
      labels.killStreak?.setText(`STREAK: 0/${hud.killStreakThreshold}`);
      labels.killStreak?.setColor('#887744');
    }
  }
}

/** Pack visible ability labels upward from the bottom-right controls band. */
export function layoutAbilityHudStack(
  labels: AbilityCooldownLabels,
  x: number,
  bottomY: number,
  step = ABILITY_HUD_ROW_STEP,
): void {
  const order = [
    labels.grenade,
    labels.dash,
    labels.vampiric,
    labels.rapidFire,
    labels.regenShield,
    labels.medic,
    labels.bulletTime,
    labels.killStreak,
  ];
  let row = 0;
  for (const label of order) {
    if (!label?.visible) continue;
    label.setPosition(x, bottomY - row * step);
    row += 1;
  }
}
