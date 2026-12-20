import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  AccountStore,
  isAdminUser,
  isSuperAdminUsername,
  normalizeUsername,
} from './account-store.mjs';

function tempStorePath() {
  return join(mkdtempSync(join(tmpdir(), 'flatlined-acct-')), 'accounts.json');
}

function sampleProgress() {
  return { fractionalCoins: 0, coinsSpent: 0, unlocked: [] };
}

async function makeUser(store, overrides = {}) {
  const created = await store.createUser({
    username: 'playerone',
    email: 'one@example.com',
    password: 'password1',
    playerId: 'player-one',
    survivorProgress: sampleProgress(),
    ...overrides,
  });
  assert.equal(created.ok, true);
  return created.user;
}

test('allows Anon but reserves the guest name Anonymous', () => {
  assert.equal(normalizeUsername('Anon'), 'Anon');
  assert.equal(normalizeUsername('anon'), 'anon');
  assert.equal(normalizeUsername('Anonymous'), '');
  assert.equal(normalizeUsername('anonymous'), '');
});

test('missing file creates an empty store', async () => {
  const path = tempStorePath();
  const store = new AccountStore(path);
  assert.equal(store.isUnavailable(), false);
  const parsed = JSON.parse(readFileSync(path, 'utf8'));
  assert.deepEqual(parsed.users, []);
  assert.deepEqual(parsed.sessions, []);
});

test('corrupt accounts file is left untouched and store is unavailable', async () => {
  const path = tempStorePath();
  writeFileSync(path, '{not-json', 'utf8');
  const store = new AccountStore(path);
  assert.equal(store.isUnavailable(), true);
  assert.equal(readFileSync(path, 'utf8'), '{not-json');
  await assert.rejects(() => store.createUser({
    username: 'playerone',
    email: 'one@example.com',
    password: 'password1',
    playerId: 'player-one',
    survivorProgress: sampleProgress(),
  }), /store_unavailable/);
});

test('invalid file shape does not wipe accounts', async () => {
  const path = tempStorePath();
  writeFileSync(path, JSON.stringify({ users: null, sessions: [] }), 'utf8');
  const store = new AccountStore(path);
  assert.equal(store.isUnavailable(), true);
  assert.equal(JSON.parse(readFileSync(path, 'utf8')).users, null);
});

test('unknown usernames still hash and then fail closed', async () => {
  const store = new AccountStore(tempStorePath());
  assert.equal(await store.verifyLogin('missing', 'password1'), null);
});

test('login with a valid user succeeds', async () => {
  const store = new AccountStore(tempStorePath());
  await makeUser(store);
  const user = await store.verifyLogin('playerone', 'password1');
  assert.equal(user?.email, 'one@example.com');
});

test('a second account does not inherit another account player id', async () => {
  const store = new AccountStore(tempStorePath());
  const first = await makeUser(store);
  const second = await store.createUser({
    username: 'playertwo',
    email: 'two@example.com',
    password: 'password1',
    playerId: first.playerId,
    survivorProgress: sampleProgress(),
  });
  assert.equal(second.ok, true);
  assert.notEqual(second.user.playerId, first.playerId);
});

test('login accepts email and trims the identifier', async () => {
  const store = new AccountStore(tempStorePath());
  await makeUser(store);
  const byEmail = await store.verifyLogin('one@example.com', 'password1');
  assert.equal(byEmail?.username, 'playerone');
  const trimmed = await store.verifyLogin('  playerone  ', 'password1');
  assert.equal(trimmed?.username, 'playerone');
});

test('issues 8-digit codes and rejects 6-digit leftovers', async () => {
  const store = new AccountStore(tempStorePath());
  const user = await makeUser(store);
  const code = await store.issueCode(user, 'reset');
  assert.match(code, /^\d{8}$/);
  assert.equal(await store.consumeCode(user, 'reset', '123456'), false);
  assert.equal(await store.consumeCode(user, 'reset', code), true);
});

test('locks a reset code after too many failures', async () => {
  const store = new AccountStore(tempStorePath());
  const user = await makeUser(store);
  const code = await store.issueCode(user, 'reset');
  for (let i = 0; i < 5; i += 1) {
    assert.equal(await store.consumeCode(user, 'reset', '00000000'), false);
  }
  assert.equal(await store.consumeCode(user, 'reset', code), false);
});

test('password reset accepts the inbox confirmation code', async () => {
  const store = new AccountStore(tempStorePath());
  const user = await makeUser(store);
  const code = await store.issueCode(user, 'email');
  const ok = await store.resetPasswordWithCode(user.email, code, 'newpassword');
  assert.equal(ok.ok, true);
  assert.equal(await store.verifyLogin('playerone', 'newpassword') ? true : false, true);
});

test('password reset can be requested and completed with a username', async () => {
  const store = new AccountStore(tempStorePath());
  const user = await makeUser(store);
  assert.equal(store.findForRecovery('playerone')?.id, user.id);
  assert.equal(store.findForRecovery('one@example.com')?.id, user.id);
  const code = await store.issueCode(user, 'reset');
  const ok = await store.resetPasswordWithCode('playerone', code, 'newpassword');
  assert.equal(ok.ok, true);
  assert.equal(await store.verifyLogin('playerone', 'newpassword') ? true : false, true);
});

test('resetPasswordWithCode validates the password before consuming the code', async () => {
  const store = new AccountStore(tempStorePath());
  const user = await makeUser(store);
  const code = await store.issueCode(user, 'reset');
  const invalid = await store.resetPasswordWithCode(user.email, code, 'short');
  assert.equal(invalid.ok, false);
  assert.equal(invalid.reason, 'invalid_password');
  const ok = await store.resetPasswordWithCode(user.email, code, 'newpassword');
  assert.equal(ok.ok, true);
  assert.equal(await store.verifyLogin('playerone', 'newpassword') ? true : false, true);
});

test('concurrent duplicate emails only create one account', async () => {
  const store = new AccountStore(tempStorePath());
  const input = {
    username: 'playerone',
    email: 'dup@example.com',
    password: 'password1',
    playerId: 'player-one',
    survivorProgress: sampleProgress(),
  };
  const second = {
    ...input,
    username: 'playertwo',
    playerId: 'player-two',
  };
  const [a, b] = await Promise.all([store.createUser(input), store.createUser(second)]);
  const successes = [a, b].filter((result) => result.ok);
  assert.equal(successes.length, 1);
  const taken = [a, b].find((result) => !result.ok);
  assert.equal(taken?.reason, 'email_taken');
});

test('new users default to role user and not banned', async () => {
  const store = new AccountStore(tempStorePath());
  const user = await makeUser(store);
  assert.equal(user.role, 'user');
  assert.equal(user.banned, false);
  assert.equal(user.bannedAt, null);
  assert.equal(user.bannedReason, null);
  assert.equal(store.publicUser(user).role, 'user');
  assert.equal(isAdminUser(user), false);
});

test('legacy users without role/ban fields normalize on load helpers', async () => {
  const path = tempStorePath();
  writeFileSync(
    path,
    JSON.stringify({
      users: [
        {
          id: 'legacy1',
          username: 'legacy',
          email: 'legacy@example.com',
          emailVerified: true,
          passwordSalt: 'ab'.repeat(16),
          passwordHash: 'cd'.repeat(32),
          playerId: 'legacy-player',
          survivorProgress: sampleProgress(),
          cosmetics: {},
          createdAt: 1,
          emailCode: null,
          resetCode: null,
        },
      ],
      sessions: [],
    }),
    'utf8',
  );
  const store = new AccountStore(path);
  const user = store.findByUsername('legacy');
  assert.ok(user);
  store.ensureModerationFields(user);
  assert.equal(user.role, 'user');
  assert.equal(user.banned, false);
  assert.equal(isAdminUser(user), false);
});

test('TheBlueOne username is always super-admin', () => {
  assert.equal(isSuperAdminUsername('TheBlueOne'), true);
  assert.equal(isSuperAdminUsername('theblueone'), true);
  assert.equal(isAdminUser({ username: 'TheBlueOne', role: 'user' }), true);
  assert.equal(isAdminUser({ username: 'helper', role: 'admin' }), true);
  assert.equal(isAdminUser({ username: 'helper', role: 'user' }), false);
});

test('ban and unban persist and clear sessions', async () => {
  const store = new AccountStore(tempStorePath());
  const user = await makeUser(store);
  const session = await store.createSession(user.id);
  const banned = await store.setBanned(user.username, true, 'cheating');
  assert.equal(banned.ok, true);
  assert.equal(banned.user.banned, true);
  assert.equal(banned.user.bannedReason, 'cheating');
  assert.ok(typeof banned.user.bannedAt === 'number');
  assert.equal(await store.getSessionUser(session.token), null);
  const unbanned = await store.setBanned(user.username, false);
  assert.equal(unbanned.ok, true);
  assert.equal(unbanned.user.banned, false);
  assert.equal(unbanned.user.bannedAt, null);
  assert.equal(unbanned.user.bannedReason, null);
});

test('grant and revoke admin role; cannot demote TheBlueOne', async () => {
  const store = new AccountStore(tempStorePath());
  const helper = await makeUser(store, {
    username: 'helper',
    email: 'helper@example.com',
    playerId: 'helper-id',
  });
  const owner = await makeUser(store, {
    username: 'TheBlueOne',
    email: 'blue@example.com',
    playerId: 'blue-id',
  });
  const granted = await store.setRole(helper.username, 'admin');
  assert.equal(granted.ok, true);
  assert.equal(granted.user.role, 'admin');
  assert.equal(isAdminUser(granted.user), true);
  const revoked = await store.setRole(helper.username, 'user');
  assert.equal(revoked.ok, true);
  assert.equal(revoked.user.role, 'user');
  const demoteOwner = await store.setRole(owner.username, 'user');
  assert.equal(demoteOwner.ok, false);
  assert.equal(demoteOwner.reason, 'cannot_modify_super_admin');
});

test('banned users cannot create a new session', async () => {
  const store = new AccountStore(tempStorePath());
  const user = await makeUser(store);
  await store.setBanned(user.username, true, 'abuse');
  await assert.rejects(() => store.createSession(user.id), /account_banned/);
  const loginUser = await store.verifyLogin('playerone', 'password1');
  assert.equal(loginUser?.banned, true);
});
