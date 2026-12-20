# Spec: Admin Moderation Panel

## Objective

Add a menu-only Admin panel for logged-in accounts with an admin role so moderators can look up players, remove offending leaderboard entries / name claims, inspect account status, and ban/unban accounts (with email notice when possible). Super-admin `TheBlueOne` can grant/revoke admin on other accounts.

**User stories**

- As `TheBlueOne`, I open Admin from the menu, search a username, and delete a bad score or free a name without wiping the whole board.
- As an appointed admin, I can do the same moderation actions, but I cannot grant or revoke admin.
- As an admin, I can soft-ban an account (block login + score submit), unban later, and the player is emailed if their email is verified.
- As a non-admin, I never see the Admin menu entry or succeed on admin APIs.

## Tech Stack

- Client: Phaser 3 + TypeScript + Vite (existing menu HTML overlays)
- Server: Node `http` APIs in `scripts/*.mjs`, JSON file stores (`accounts.json`, `leaderboard.json`)
- Auth: HTTP-only session cookies (`credentials: 'include'`)
- Email: existing `nodemailer` helpers in `scripts/mailer.mjs`

## Commands

```
Dev:   npm run dev
Build: npm run build
Test:  npm test
Start: npm start
```

## Project Structure

```
docs/specs/admin-moderation-panel.md   → this spec
scripts/account-store.mjs              → role + ban fields on users
scripts/account-api.mjs                → reject login/submit for banned
scripts/leaderboard-store.mjs          → entry delete + name release
scripts/leaderboard-api.mjs            → /api/admin/* session-gated
scripts/mailer.mjs                     → ban notification templates
src/systems/AdminAccessService.ts      → session-based admin access
src/systems/AdminModerationService.ts  → client API for lookup/actions
src/ui/MenuAdminPanel.ts               → menu admin UI
src/scenes/MenuScene.ts                → mode + open/close wiring
src/ui/MenuModeHub.ts or MenuAccountButton → Admin entry visibility
scripts/*.test.mjs                     → store/API tests
```

## Code Style

Match existing patterns: Phaser menu panels with HTML overlays (`MenuAccountPanel`), `node --test` for `scripts/*.test.mjs`, JSDoc on `.mjs` stores, no new dependencies.

```ts
// Preferred: session cookie auth on admin routes — never trust actorName from the client body alone.
const actor = await requireAdminSession(req, res); // null → 401/403 already sent
if (!actor) return;
if (needsSuperAdmin && !isSuperAdminUsername(actor.username)) {
  sendJson(res, 403, { error: 'super_admin_required' });
  return;
}
```

## Testing Strategy

- Framework: `node --test` (existing `npm test`)
- Locations: extend `scripts/account-store.test.mjs`, `scripts/account-api.test.mjs`, `scripts/leaderboard-store.test.mjs`; add admin API coverage where practical
- Levels:
  - Unit: ban flags, role grant/revoke rules, entry delete, name release, super-admin exclusivity
  - API: banned user cannot login / submit; non-admin cannot call moderation routes; admin can
  - Manual: menu Admin visible only when logged in as admin; search → actions work end-to-end in `npm run dev`

## Boundaries

- **Always:** Gate every `/api/admin/*` mutation on a valid session + account role (or hard-coded super-admin username). Keep records on ban (no hard delete). Email on ban only when `emailVerified`.
- **Ask first:** Changing duel leaderboard moderation; wiping whole boards from the new panel; migrating/removing the old display-name whitelist permanently; changing SMTP env vars.
- **Never:** Trust client-supplied `actorName` for privilege. Let non–super-admins grant/revoke admin. Hard-delete accounts from this panel. Commit secrets.

## Data model (additions)

**Account user fields**

| Field | Type | Notes |
|-------|------|--------|
| `role` | `'user' \| 'admin'` | Default `'user'`. Super-admin is username `TheBlueOne` (normalized), not stored as a special role. |
| `banned` | `boolean` | Soft ban |
| `bannedAt` | `number \| null` | ms epoch |
| `bannedReason` | `string \| null` | optional short reason for admin UI / email |

**Public account shape** (for the actor’s own session): include `role`, `banned` (always false if they can load session — banned sessions invalidated).

**Admin lookup DTO** (no password hashes): username, id, playerId, email (admins only), emailVerified, role, banned, bannedAt, bannedReason, createdAt, recent leaderboard entries for that `playerId`.

## API (session cookie)

All routes require logged-in admin unless noted.

| Method | Path | Who | Behavior |
|--------|------|-----|----------|
| `GET` | `/api/admin/access` | any session | `{ allowed, isSuperAdmin }` from **account**, not display name |
| `GET` | `/api/admin/users/lookup?username=` | admin | Account status + recent scores |
| `POST` | `/api/admin/leaderboard/entry/delete` | admin | Body: `{ entryId }` — remove one entry |
| `POST` | `/api/admin/names/release` | admin | Body: `{ displayName }` — free name claim |
| `POST` | `/api/admin/users/ban` | admin | Body: `{ username, reason? }` — set banned, destroy sessions, email if verified |
| `POST` | `/api/admin/users/unban` | admin | Body: `{ username }` |
| `POST` | `/api/admin/users/grant-admin` | super | Body: `{ username }` → `role: 'admin'` |
| `POST` | `/api/admin/users/revoke-admin` | super | Body: `{ username }` → `role: 'user'`; cannot revoke `TheBlueOne` |

**Enforcement**

- Login / session creation: reject if `banned`.
- Existing sessions: destroy on ban; `GET /api/account/me` (and similar) treat banned as logged out.
- Leaderboard submit: reject if account session is banned or if submitting identity maps to a banned account when resolvable.
- Score submit + claim-name: unchanged for non-banned users.

**Legacy display-name whitelist:** keep wipe/grant-by-display-name endpoints working for now only if still used by in-game console; prefer migrating console open-gate to account admin in the same change. Do not use display-name as the source of truth for the new menu panel.

## UI

- **Entry:** Admin control visible on the menu only when `refreshAdminAccess()` reports `allowed` (logged-in admin account). Prefer a hub card or account-adjacent control consistent with existing menu chrome — not visible to others.
- **Panel:** Search username → status block (verified, role, banned, created) → list of recent scores with Delete → actions: Release name, Ban (optional reason), Unban → if super-admin: Grant admin / Revoke admin.
- **Confirm:** Destructive actions (delete entry, ban, revoke admin) require a simple confirm step in the panel.
- **In-game AdminConsole:** Opening still allowed for account admins; Administration tab (wipe / legacy whitelist) remains super-admin-only if retained.

## Success Criteria

1. Logged-in `TheBlueOne` sees Admin in the menu; a normal account does not.
2. Admin can search a username and see status + recent survivor/roguelike entries.
3. Admin can delete a single leaderboard entry; it disappears from public boards.
4. Admin can release a claimed display name so another player can claim it.
5. Admin can ban: user cannot log in or submit scores; record remains; unban restores access.
6. Ban sends email via existing mailer when `emailVerified`; otherwise ban still succeeds without email.
7. Appointed admin can do 2–6 but gets 403 on grant/revoke admin.
8. Only `TheBlueOne` can grant/revoke admin; cannot revoke themselves / super-admin username.
9. `npm test` passes; `npm run build` succeeds.

## Open Questions

None blocking — assumptions listed in the review request. Optional follow-ups (out of scope for v1): duel board moderation, audit log of admin actions, ban reason presets.
