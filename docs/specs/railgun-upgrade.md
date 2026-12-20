# Spec: Railgun Rhythm Upgrade

## Goal

**RAILGUN** — opposite of SMG: hold charge bars → release on tempo. Power scales with completed bars. Survivor mode unlocks a **RAIL tree** after taking Railgun.

## Core mechanic

1. Hold fire to charge (continuous). Each full musical bar adds one tier.
2. Default max: **3 bars** (`RAILGUN_MAX_CHARGE_BARS`); Capacitor adds more.
3. Release on downbeat with ≥1 bar to fire.
4. Mutually exclusive with SMG.

## Survivor RAIL tree (after owning Railgun)

| Id | Name | Effect |
|----|------|--------|
| `rail_beam` | COHERENT BEAM | Shots become laser bolts (elongated, ADD blend, huge pierce, wall pierce) |
| `rail_capacitor` | CAPACITOR | +1 max charge bar per level (max 2) |
| `rail_ion` | ION WAKE | Lingering ion corridor that damages foes |
| `rail_fork` | FORKED RAIL | At ×2 split / at ×3+ triple fork |

## Acceptance

1. Rail tree only appears in survivor picks after Railgun is owned.
2. Coherent Beam visually reads as lasers and pierces heavily.
3. Capacitor raises max charge pips on the tempo bar.
4. Ion Wake leaves a damaging trail.
5. Forked Rail splits at high charge.
