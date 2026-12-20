/** Special rules on elite-pack enemies. */
export type EliteRuleId = 'none' | 'melee_only' | 'tempo_shield' | 'volatile';

export type DamageSourceKind = 'bullet' | 'melee' | 'explosion' | 'aura' | 'other';

export interface DamageContext {
  source?: DamageSourceKind;
  /** True for on-beat (good/perfect) rhythm hits */
  onBeat?: boolean;
}

export const ELITE_RULE_LABEL: Record<Exclude<EliteRuleId, 'none'>, string> = {
  melee_only: 'BLADE ONLY',
  tempo_shield: 'ON-BEAT ONLY',
  volatile: 'VOLATILE',
};
