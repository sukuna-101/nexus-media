import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {
  canPerformTransferAction,
  constantTimeEqual,
  extractBearerToken,
  PinAttemptLimiter,
  resolveConfinedTempPath,
  sanitizeTransferFilename,
  verifySha256Hex,
} from './transferSecurity';

test('constantTimeEqual compares equal and unequal strings safely', () => {
  assert.equal(constantTimeEqual('abc123', 'abc123'), true);
  assert.equal(constantTimeEqual('abc123', 'abc124'), false);
  assert.equal(constantTimeEqual('abc', 'abcd'), false);
  assert.equal(constantTimeEqual('', ''), false);
});

test('extractBearerToken parses Authorization headers cleanly', () => {
  assert.equal(extractBearerToken('Bearer tok_123'), 'tok_123');
  assert.equal(extractBearerToken('bearer   my-token  '), 'my-token');
  assert.equal(extractBearerToken(['Bearer first-tok']), 'first-tok');
  assert.equal(extractBearerToken('Basic abc123'), '');
  assert.equal(extractBearerToken(undefined), '');
});

test('sanitizeTransferFilename strips path traversal and unsafe characters', () => {
  assert.equal(sanitizeTransferFilename('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeTransferFilename('C:\\temp\\my song?.mp3'), 'C__temp_my song_.mp3');
  assert.equal(sanitizeTransferFilename('..'), 'arquivo.bin');
  assert.equal(sanitizeTransferFilename('%E0%A4%A'), '_E0_A4_A');
  assert.equal(sanitizeTransferFilename('Track (01) - Final.flac'), 'Track (01) - Final.flac');
});

test('resolveConfinedTempPath stays inside baseDir and blocks traversal', () => {
  const baseDir = path.join(os.tmpdir(), 'nexus-test-tmp');
  const safePath = resolveConfinedTempPath(baseDir, 'session_file_1.bin');
  assert.equal(safePath, path.join(path.resolve(baseDir), 'session_file_1.bin'));

  const strippedTraversal = resolveConfinedTempPath(baseDir, '../../secret.txt');
  assert.equal(strippedTraversal, path.join(path.resolve(baseDir), 'secret.txt'));

  assert.throws(() => resolveConfinedTempPath(baseDir, '..'), /inválido/i);
  assert.throws(() => resolveConfinedTempPath(baseDir, '.'), /inválido/i);
});

test('verifySha256Hex validates matching, mismatched, and malformed digests', () => {
  const payload = Buffer.from('nexus-media-transfer-payload', 'utf8');
  const ok = verifySha256Hex(payload);
  assert.equal(ok.valid, true);
  assert.equal(ok.actualHex.length, 64);

  assert.equal(verifySha256Hex(payload, ok.actualHex.toUpperCase()).valid, true);
  assert.equal(
    verifySha256Hex(payload, '0'.repeat(64)).valid,
    false
  );
  assert.equal(verifySha256Hex(payload, 'not-a-sha256').valid, false);
});

test('canPerformTransferAction enforces host and peer permissions', () => {
  const hostPerms = { allowPeerUpload: false, allowPeerDownload: false };
  assert.equal(canPerformTransferAction('host', 'upload', hostPerms), true);
  assert.equal(canPerformTransferAction('host', 'download', hostPerms), true);
  assert.equal(canPerformTransferAction('host', 'manage', hostPerms), true);

  assert.equal(canPerformTransferAction('peer', 'inspect', hostPerms), true);
  assert.equal(canPerformTransferAction('peer', 'manage', hostPerms), false);
  assert.equal(canPerformTransferAction('peer', 'upload', hostPerms), false);
  assert.equal(canPerformTransferAction('peer', 'download', hostPerms), false);

  const openPerms = { allowPeerUpload: true, allowPeerDownload: true };
  assert.equal(canPerformTransferAction('peer', 'upload', openPerms), true);
  assert.equal(canPerformTransferAction('peer', 'download', openPerms), true);
});

test('PinAttemptLimiter locks out repeated failures and resets on success or window expiry', () => {
  const limiter = new PinAttemptLimiter({ maxFailures: 3, windowMs: 10_000, lockoutMs: 5_000 });
  const ip = '192.168.1.42';
  const t0 = 1_000_000;

  assert.equal(limiter.isBlocked(ip, t0).blocked, false);

  const f1 = limiter.recordFailure(ip, t0);
  assert.deepEqual(f1, { locked: false, remaining: 2 });

  const f2 = limiter.recordFailure(ip, t0 + 100);
  assert.deepEqual(f2, { locked: false, remaining: 1 });

  const f3 = limiter.recordFailure(ip, t0 + 200);
  assert.deepEqual(f3, { locked: true, remaining: 0 });

  const blocked = limiter.isBlocked(ip, t0 + 1_000);
  assert.equal(blocked.blocked, true);
  assert.ok(blocked.retryAfterSec >= 4);

  // After lockout + window expire, IP is unblocked
  assert.equal(limiter.isBlocked(ip, t0 + 20_000).blocked, false);

  // recordSuccess clears failures immediately
  limiter.recordFailure(ip, t0 + 25_000);
  limiter.recordSuccess(ip);
  assert.deepEqual(limiter.recordFailure(ip, t0 + 25_100), { locked: false, remaining: 2 });
});

test('SessionCreateLimiter enforces per-IP session creation ceiling and expires cleanly', async () => {
  const { SessionCreateLimiter } = await import('./transferSecurity');
  const limiter = new SessionCreateLimiter({ maxRequests: 2, windowMs: 10_000 });
  const t0 = 5_000_000;
  assert.equal(limiter.allow('10.0.0.5', t0).allowed, true);
  assert.equal(limiter.allow('10.0.0.5', t0 + 100).allowed, true);
  const blocked = limiter.allow('10.0.0.5', t0 + 200);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 9);
  assert.equal(limiter.allow('10.0.0.5', t0 + 10_500).allowed, true);
});
