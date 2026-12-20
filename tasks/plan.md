# Implementation Plan: Admin Moderation Panel

## Overview

Move admin privilege to logged-in accounts, add session-gated moderation APIs (lookup, delete entry, release name, ban/unban, grant/revoke), enforce bans on login/submit, and ship a menu Admin panel that only admins see. Spec: `docs/specs/admin-moderation-panel.md`.

## Architecture Decisions

- **Source of truth:** `accounts.json` fields `role`, `banned`, `bannedAt`, `bannedReason`. Username `TheBlueOne` (normalized) is always super-admin regardless of stored role.
- **Auth on admin routes:** Session cookie via existing `getSessionAccount(req)`; never trust client `actorName` for new moderation routes.
- **AdminAccessService:** Switch from display-name query to session `/api/admin/access` with `credentials: 'include'`.
- **UI:** New `MenuAdminPanel` HTML overlay (same pattern as `MenuAccountPanel`); entry via account-adjacent Admin button shown only when `allowed`.
- **In-game console:** Gate open on account admin (`isAdminAccessAllowed`); keep Administration tab super-admin-only.
- **Legacy whitelist:** Leave wipe + old whitelist endpoints in place for now; menu panel does not depend on them. Ask before removing.
- **Email:** New ban notice helpers in `mailer.mjs`; send only when `emailVerified`; ban succeeds even if mail fails/unconfigured.
- **Cross-store:** Lookup/ban need account store + leaderboard store; admin API module coordinates both (same pattern as submit already importing `getSessionAccount`).

## Task List

### Phase 1: Account foundation + ban enforcement

- [ ] Task 1: Account store — role/ban fields + grant/revoke/ban/unban helpers
- [ ] Task 2: Account API — reject banned login/session; expose role on public user; destroy sessions on ban
- [ ] Task 3: Session-based `/api/admin/access` + client `AdminAccessService` migration

### Checkpoint: Foundation

- [ ] `npm test` passes
- [ ] Banned user cannot obtain a session
- [ ] `TheBlueOne` session reports `allowed` + `isSuperAdmin`

### Phase 2: Moderation APIs

- [ ] Task 4: Leaderboard store — delete entry by id; release name claim
- [ ] Task 5: Admin moderation routes (lookup, delete entry, release name, ban/unban, grant/revoke) + ban email
- [ ] Task 6: Leaderboard submit rejects banned accounts when session present / resolvable

### Checkpoint: Core APIs

- [ ] Store + API tests cover happy path and 403 for non-admin / non-super
- [ ] Ban email helper covered or smoke-tested when SMTP unset (returns false, ban still ok)

### Phase 3: Menu UI

- [ ] Task 7: `AdminModerationService` client + `MenuAdminPanel` (search + actions)
- [ ] Task 8: Wire Admin entry in `MenuScene` (visibility + open/close); gate AdminConsole on account admin

### Checkpoint: Complete

- [ ] Spec success criteria 1–9 met
- [ ] `npm test` + `npm run build` pass
- [ ] Manual: admin sees panel; normal user does not

## Risks and Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| Existing `TheBlueOne` account missing or different casing | High | Normalize username; hard-code super check; document that account must exist/login |
| Admin API needs both stores | Med | Thin orchestration in API layer; keep mutation logic in each store |
| Breaking in-game console for whitelist-only names | Med | Spec: migrate gate to account admin; appointed admins must have accounts |
| Ban without destroying sessions | High | Destroy sessions in same exclusive write as setting `banned` |
| File touch count creep on UI task | Med | Keep panel self-contained; MenuScene only wires mode |

## Open Questions

None blocking. Optional later: duel boards, audit log, remove display-name whitelist.
