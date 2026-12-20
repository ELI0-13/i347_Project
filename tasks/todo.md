# Tasks: Admin Moderation Panel

Spec: `docs/specs/admin-moderation-panel.md`  
Plan: `tasks/plan.md`

## Task 1: Account store — role & ban model

**Description:** Add `role`, `banned`, `bannedAt`, `bannedReason` to users (defaults for existing rows). Helpers: `isSuperAdminUsername`, `isAdminUser`, `setBanned`, `setRole`, lookup by username. Include fields in `publicUser` as appropriate (`role`; omit sensitive ban internals from self-view except not needed if banned cannot session).

**Acceptance criteria:**
- [ ] Existing accounts load with `role: 'user'`, `banned: false`
- [ ] Ban/unban and grant/revoke helpers persist correctly; cannot revoke/downgrade `TheBlueOne`
- [ ] `isAdminUser` true for `role === 'admin'` or super-admin username

**Verification:** `npm test` (extend `scripts/account-store.test.mjs`)

**Dependencies:** None

**Files likely touched:**
- `scripts/account-store.mjs`
- `scripts/account-store.test.mjs`

**Estimated scope:** S

---

## Task 2: Account API — ban enforcement on auth

**Description:** Login/register session paths reject banned users. Destroy all sessions when banned. Session/`me` responses include `role`. Ensure banned cookie holders get logged-out behavior.

**Acceptance criteria:**
- [ ] Banned user login returns a clear error
- [ ] After ban, existing sessions no longer resolve to a user
- [ ] Public/session account JSON includes `role`

**Verification:** `npm test` (extend `scripts/account-api.test.mjs`)

**Dependencies:** Task 1

**Files likely touched:**
- `scripts/account-api.mjs`
- `scripts/account-api.test.mjs`
- `src/systems/AccountService.ts` (types only if needed)

**Estimated scope:** M

---

## Task 3: Session-based admin access

**Description:** Change `GET /api/admin/access` to use session account (credentials). Update `AdminAccessService` to stop sending `displayName` as the privilege source. Super-admin flag from username.

**Acceptance criteria:**
- [ ] No session → `allowed: false`
- [ ] Admin/`TheBlueOne` session → `allowed: true` (+ `isSuperAdmin` for super)
- [ ] Client `refreshAdminAccess` uses `credentials: 'include'`

**Verification:** API/store tests + typecheck via `npm run build` later; unit where practical

**Dependencies:** Task 1–2

**Files likely touched:**
- `scripts/leaderboard-api.mjs` (or shared admin helper)
- `src/systems/AdminAccessService.ts`

**Estimated scope:** S

---

## Checkpoint: Foundation

- [ ] `npm test` passes
- [ ] Ban blocks session; admin access is session-based

---

## Task 4: Leaderboard store — delete entry & release name

**Description:** Add `deleteEntryById(entryId)` and `releaseDisplayName(displayName)` (clear claim + playerNames as needed). Preserve other entries.

**Acceptance criteria:**
- [ ] Delete removes exactly one entry across boards
- [ ] Released name can be claimed by another playerId
- [ ] Missing id/name returns a clear failure result

**Verification:** `npm test` (extend `scripts/leaderboard-store.test.mjs`)

**Dependencies:** None (can parallelize with Task 1 conceptually; implement after foundation checkpoint in practice)

**Files likely touched:**
- `scripts/leaderboard-store.mjs`
- `scripts/leaderboard-store.test.mjs`

**Estimated scope:** S

---

## Task 5: Admin moderation API routes + ban email

**Description:** Implement lookup, delete entry, release name, ban, unban, grant-admin, revoke-admin. All require admin session; grant/revoke require super. Ban destroys sessions and emails verified users via new mailer templates.

**Acceptance criteria:**
- [ ] Non-admin → 403 on all mutations
- [ ] Non-super → 403 on grant/revoke
- [ ] Lookup returns status + recent entries for `playerId`
- [ ] Ban emails when verified; still succeeds if mail not configured

**Verification:** Add/extend API tests; mailer unit for template/export if lightweight

**Dependencies:** Tasks 1–4

**Files likely touched:**
- `scripts/leaderboard-api.mjs` (and/or new `scripts/admin-api.mjs`)
- `scripts/mailer.mjs`
- `scripts/account-api.mjs` (export session helper if needed)
- relevant `*.test.mjs`

**Estimated scope:** M (keep ≤5 files; split grant routes to account-api only if needed)

---

## Task 6: Reject banned score submits

**Description:** On leaderboard submit, if session account is banned (or resolved account for player is banned), reject submit.

**Acceptance criteria:**
- [ ] Banned session cannot submit scores
- [ ] Non-banned behavior unchanged

**Verification:** API or store integration test

**Dependencies:** Tasks 1–2

**Files likely touched:**
- `scripts/leaderboard-api.mjs`
- test file as appropriate

**Estimated scope:** S

---

## Checkpoint: Core APIs

- [ ] Moderation routes covered by tests
- [ ] `npm test` passes

---

## Task 7: Client moderation service + MenuAdminPanel

**Description:** Client API wrapper for lookup/actions. Phaser/HTML Admin panel: search username, show status + scores, delete/release/ban/unban, super-only grant/revoke, confirm on destructive actions.

**Acceptance criteria:**
- [ ] Panel matches existing overlay patterns (Esc closes, busy state)
- [ ] Actions call new APIs with credentials
- [ ] Super-only controls hidden unless `isSuperAdmin`

**Verification:** Manual in Task 8; `tsc` clean

**Dependencies:** Task 5

**Files likely touched:**
- `src/systems/AdminModerationService.ts` (new)
- `src/ui/MenuAdminPanel.ts` (new)

**Estimated scope:** M

---

## Task 8: Menu wiring + AdminConsole gate

**Description:** Add `admin` menu mode; show Admin entry only when allowed; open/close panel; refresh access on auth change. Gate in-game AdminConsole open on account admin.

**Acceptance criteria:**
- [ ] Non-admin never sees Admin entry
- [ ] Admin can open panel from menu
- [ ] Console open uses session admin flag

**Verification:** Manual `npm run dev`; `npm run build`

**Dependencies:** Tasks 3, 7

**Files likely touched:**
- `src/scenes/MenuScene.ts`
- `src/ui/MenuAccountButton.ts` and/or small admin button helper
- `src/ui/AdminConsole.ts` (only if open path needs change)
- possibly `src/config/GameConfig.ts` for layout coords

**Estimated scope:** M

---

## Checkpoint: Complete

- [ ] Spec success criteria 1–9
- [ ] `npm test` && `npm run build`
