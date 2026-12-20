import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { leaderboardMiddleware } from './leaderboard-api.mjs';

const ORIGINAL = {
  LEADERBOARD_ENABLED: process.env.LEADERBOARD_ENABLED,
  ADMIN_API_ENABLED: process.env.ADMIN_API_ENABLED,
};

afterEach(() => {
  restore('LEADERBOARD_ENABLED');
  restore('ADMIN_API_ENABLED');
});

function restore(key) {
  const value = ORIGINAL[key];
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

function mockRes() {
  return {
    status: 0,
    body: '',
    setHeader() {},
    writeHead(status) {
      this.status = status;
    },
    end(payload) {
      this.body = String(payload ?? '');
    },
  };
}

async function call(method, url) {
  const res = mockRes();
  let fellThrough = false;
  await leaderboardMiddleware({ method, url }, res, () => {
    fellThrough = true;
  });
  return { status: res.status, body: res.body ? JSON.parse(res.body) : null, fellThrough };
}

test('leaderboard health stays online when LEADERBOARD_ENABLED is unset', async () => {
  delete process.env.LEADERBOARD_ENABLED;
  const res = await call('GET', '/api/leaderboard/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
});

test('LEADERBOARD_ENABLED=false makes the leaderboard offline', async () => {
  process.env.LEADERBOARD_ENABLED = 'false';
  const health = await call('GET', '/api/leaderboard/health');
  assert.equal(health.status, 503);
  assert.equal(health.body.ok, false);
  assert.equal(health.body.reason, 'leaderboard_offline');

  const board = await call('GET', '/api/leaderboard?mode=survivor&difficulty=medium');
  assert.equal(board.status, 503);
  assert.equal(board.body.reason, 'leaderboard_offline');
});

test('ADMIN_API_ENABLED=false removes admin routes', async () => {
  process.env.ADMIN_API_ENABLED = 'false';
  const res = await call('GET', '/api/admin/access');
  assert.equal(res.status, 404);
  assert.equal(res.body.error, 'admin_disabled');
});

test('admin routes stay mounted when ADMIN_API_ENABLED is unset', async () => {
  delete process.env.ADMIN_API_ENABLED;
  const res = await call('GET', '/api/admin/access');
  assert.equal(res.status, 200);
  assert.equal(res.body.allowed, false);
});
