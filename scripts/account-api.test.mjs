import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clientIp, isTrustedProxyHop, publicError } from './account-api.mjs';

test('trusts loopback and private proxy hops only', () => {
  assert.equal(isTrustedProxyHop('127.0.0.1'), true);
  assert.equal(isTrustedProxyHop('::1'), true);
  assert.equal(isTrustedProxyHop('::ffff:127.0.0.1'), true);
  assert.equal(isTrustedProxyHop('10.0.0.8'), true);
  assert.equal(isTrustedProxyHop('192.168.1.1'), true);
  assert.equal(isTrustedProxyHop('172.16.0.2'), true);
  assert.equal(isTrustedProxyHop('8.8.8.8'), false);
});

test('ignores forwarded IP headers from untrusted peers', () => {
  const req = {
    socket: { remoteAddress: '203.0.113.10' },
    headers: {
      'x-forwarded-for': '1.2.3.4',
      'cf-connecting-ip': '5.6.7.8',
    },
  };
  assert.equal(clientIp(req), '203.0.113.10');
});

test('uses forwarded IP only behind a trusted hop', () => {
  const req = {
    socket: { remoteAddress: '127.0.0.1' },
    headers: {
      'cf-connecting-ip': '5.6.7.8',
      'x-forwarded-for': '1.2.3.4, 10.0.0.1',
    },
  };
  assert.equal(clientIp(req), '5.6.7.8');
});

test('maps known errors and hides unexpected messages', () => {
  assert.deepEqual(publicError(new Error('payload_too_large')), {
    status: 413,
    reason: 'payload_too_large',
  });
  assert.deepEqual(publicError(new Error('store_unavailable')), {
    status: 503,
    reason: 'offline',
  });
  assert.deepEqual(publicError(new Error('EACCES: permission denied')), {
    status: 400,
    reason: 'bad_request',
  });
});
