import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  parseCookieHeader,
  signSessionToken,
  verifySessionToken,
} from '../../server/auth.ts';

const TEST_SECRET = 'athercom-test-session-secret-32-characters';

test('session tokens round-trip and reject tampering', () => {
  process.env.SESSION_SECRET = TEST_SECRET;
  const token = signSessionToken('user-123', 4);
  assert.deepEqual(verifySessionToken(token), {
    uid: 'user-123',
    tv: 4,
    exp: verifySessionToken(token)?.exp,
  });
  assert.equal(verifySessionToken(`${token}tampered`), null);
});

test('session verifier rejects malformed signed payloads', () => {
  process.env.SESSION_SECRET = TEST_SECRET;
  const payload = Buffer.from(JSON.stringify({
    uid: 'user-123',
    exp: Math.floor(Date.now() / 1000) + 60,
  })).toString('base64url');
  const signature = crypto
    .createHmac('sha256', TEST_SECRET)
    .update(payload)
    .digest('base64url');
  assert.equal(verifySessionToken(`${payload}.${signature}`), null);
});

test('malformed cookie encoding does not crash cookie parsing', () => {
  assert.deepEqual(parseCookieHeader('bad=%E0%A4%A; good=hello%20world'), {
    good: 'hello world',
  });
});

test('production refuses to silently use an ephemeral session secret', () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousSessionSecret = process.env.SESSION_SECRET;
  const previousAuthSecret = process.env.AUTH_SECRET;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.SESSION_SECRET;
    delete process.env.AUTH_SECRET;
    assert.throws(() => signSessionToken('user-123', 1), /must be configured in production/);
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousSessionSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSessionSecret;
    if (previousAuthSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = previousAuthSecret;
  }
});
