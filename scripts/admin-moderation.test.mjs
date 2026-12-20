import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { AccountStore } from './account-store.mjs';
import { assertAdminActor, buildAdminUserLookup } from './admin-moderation.mjs';
import { LeaderboardStore } from './leaderboard-store.mjs';
import { banNoticeBody, banNoticeHtml } from './mailer.mjs';

function tempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

test('assertAdminActor gates admin and super-admin', () => {
  assert.equal(assertAdminActor(null).ok, false);
  assert.equal(assertAdminActor({ username: 'normie', role: 'user' }).ok, false);
  assert.equal(assertAdminActor({ username: 'helper', role: 'admin' }).ok, true);
  assert.equal(assertAdminActor({ username: 'helper', role: 'admin' }, { superOnly: true }).ok, false);
  assert.equal(assertAdminActor({ username: 'TheBlueOne', role: 'user' }, { superOnly: true }).ok, true);
});

test('buildAdminUserLookup returns status and recent entries', async () => {
  const dir = tempDir('flatlined-admin-');
  try {
    const accounts = new AccountStore(join(dir, 'accounts.json'));
    const boards = new LeaderboardStore(join(dir, 'leaderboard.json'));
    const created = await accounts.createUser({
      username: 'target',
      email: 'target@example.com',
      password: 'password1',
      playerId: '11111111-2222-3333-4444-555555555555',
      survivorProgress: { fractionalCoins: 0, coinsSpent: 0, unlocked: [] },
    });
    assert.equal(created.ok, true);
    assert.equal(boards.claimDisplayName(created.user.playerId, 'target').ok, true);
    const submitted = boards.submit({
      mode: 'survivor',
      difficulty: 'medium',
      playerId: created.user.playerId,
      displayName: 'target',
      score: 1111,
      kills: 5,
      timeSec: 30,
      level: 1,
    });
    assert.equal(submitted.accepted, true);
    const lookup = buildAdminUserLookup(accounts, boards, 'target');
    assert.equal(lookup.ok, true);
    assert.equal(lookup.user.username, 'target');
    assert.equal(lookup.user.email, 'target@example.com');
    assert.equal(lookup.user.banned, false);
    assert.equal(lookup.entries.length, 1);
    assert.equal(lookup.entries[0].id, submitted.entry.id);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('ban notice templates include optional reason', () => {
  assert.match(banNoticeBody('Bob', 'cheat'), /Reason: cheat/);
  assert.match(banNoticeHtml('Bob', 'cheat'), /Reason: cheat/);
  assert.equal(banNoticeBody('Bob', null).includes('Reason:'), false);
});
