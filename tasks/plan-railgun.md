# Implementation Plan: Railgun Upgrade

## Goal

Add `railgun` rhythm upgrade: hold one bar, release on-beat, heavy pierce shot, railgun beat-bar mode, mutual exclude with SMG. Spec: `docs/specs/railgun-upgrade.md`.

## Approach

- Hold state lives on `Player` (armed after full-bar hold); fire path branches when `hasRailgun`.
- `RhythmGate` gets `railgunMode` parallel to `dualShootWindows` (never both).
- Damage/pierce/speed via `PlayerUpgrades` getters when `hasRailgun`.
- Level-up pool: if `smg` owned, ban `railgun` and vice versa.
- Shoot FX: `EffectsManager.railgunDischarge` + cyan bullet tint.

## Risks

| Risk | Mitigation |
| Hold fights click shoot | Branch only when `hasRailgun` |
| SMG + railgun UI clash | Mutex in pool + gate prefers one mode |
