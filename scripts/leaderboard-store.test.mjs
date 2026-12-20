import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { LeaderboardStore } from './leaderboard-store.mjs';

function tempStore() {
  const dir = mkdtempSync(join(tmpdir(), 'flatlined-lb-'));
  const filePath = join(dir, 'leaderboard.json');
  return {
    store: new LeaderboardStore(filePath),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

test('claimDisplayNameForAccount supersedes stale anonymous name claims', () => {
  const { store, cleanup } = tempStore();
  try {
    const staleId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    const accountId = '11111111-2222-3333-4444-555555555555';

    const blocked = store.claimDisplayName(staleId, 'TheBlueOne');
    assert.equal(blocked.ok, true);

    const rebound = store.claimDisplayNameForAccount(accountId, 'TheBlueOne');
    assert.equal(rebound.ok, true);
    assert.equal(rebound.displayName, 'TheBlueOne');
    assert.equal(store.playerOwnsDisplayName(accountId, 'TheBlueOne'), true);
    assert.equal(store.playerOwnsDisplayName(staleId, 'TheBlueOne'), false);

    const result = store.submit({
      mode: 'survivor',
      difficulty: 'medium',
      playerId: accountId,
      displayName: 'TheBlueOne',
      score: 12_345,
      kills: 50,
      timeSec: 120,
      level: 3,
    });
    assert.equal(result.accepted, true);
    assert.equal(result.entry.displayName, 'TheBlueOne');
  } finally {
    cleanup();
  }
});

test('submit rejects unclaimed custom names for anonymous players', () => {
  const { store, cleanup } = tempStore();
  try {
    const playerId = '99999999-aaaa-bbbb-cccc-dddddddddddd';
    const result = store.submit({
      mode: 'survivor',
      difficulty: 'medium',
      playerId,
      displayName: 'SomePlayer',
      score: 5000,
      kills: 10,
      timeSec: 90,
      level: 2,
    });
    assert.equal(result.accepted, false);
    assert.equal(result.reason, 'name_not_claimed');
  } finally {
    cleanup();
  }
});

test('deleteEntryById removes one score and leaves others', () => {
  const { store, cleanup } = tempStore();
  try {
    const a = '11111111-2222-3333-4444-555555555555';
    const b = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    assert.equal(store.claimDisplayName(a, 'Alpha').ok, true);
    assert.equal(store.claimDisplayName(b, 'Beta').ok, true);
    const first = store.submit({
      mode: 'survivor',
      difficulty: 'medium',
      playerId: a,
      displayName: 'Alpha',
      score: 9000,
      kills: 20,
      timeSec: 60,
      level: 2,
    });
    const second = store.submit({
      mode: 'survivor',
      difficulty: 'medium',
      playerId: b,
      displayName: 'Beta',
      score: 8000,
      kills: 15,
      timeSec: 50,
      level: 2,
    });
    assert.equal(first.accepted, true);
    assert.equal(second.accepted, true);
    const deleted = store.deleteEntryById(first.entry.id);
    assert.equal(deleted.ok, true);
    assert.deepEqual(deleted.updatedBoards, ['survivor:medium']);
    const board = store.getBoard('survivor:medium', 10);
    assert.equal(board.entries.length, 1);
    assert.equal(board.entries[0].id, second.entry.id);
    assert.equal(store.deleteEntryById('missing-id').ok, false);
  } finally {
    cleanup();
  }
});

test('releaseDisplayName frees a claim for another player', () => {
  const { store, cleanup } = tempStore();
  try {
    const a = '11111111-2222-3333-4444-555555555555';
    const b = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    assert.equal(store.claimDisplayName(a, 'TakenName').ok, true);
    assert.equal(store.isDisplayNameTaken('TakenName'), true);
    const released = store.releaseDisplayName('TakenName');
    assert.equal(released.ok, true);
    assert.equal(store.isDisplayNameTaken('TakenName'), false);
    assert.equal(store.claimDisplayName(b, 'TakenName').ok, true);
    assert.equal(store.playerOwnsDisplayName(b, 'TakenName'), true);
    assert.equal(store.releaseDisplayName('Nobody').ok, false);
  } finally {
    cleanup();
  }
});
