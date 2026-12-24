import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { IncrementalSha256, computeFullBlobSha256 } from './sha256Stream';

test('IncrementalSha256 matches NIST vectors for empty string and "abc"', () => {
  const empty = new IncrementalSha256().digestHex();
  assert.equal(empty, 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');

  const abc = new IncrementalSha256().update(new TextEncoder().encode('abc')).digestHex();
  assert.equal(abc, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('IncrementalSha256 handles exact 55/56/64-byte padding boundaries', () => {
  for (const len of [55, 56, 57, 63, 64, 65, 128, 513]) {
    const data = new Uint8Array(len);
    for (let i = 0; i < len; i++) data[i] = (i * 31) & 0xff;
    const expected = crypto.createHash('sha256').update(data).digest('hex');
    const actual = new IncrementalSha256().update(data).digestHex();
    assert.equal(actual, expected, `Failed at padding boundary length ${len}`);
  }
});

test('IncrementalSha256 matches Node crypto across arbitrary chunk boundaries', () => {
  const payload = new TextEncoder().encode(
    'NEXUS MEDIA — Teste de integridade SHA-256 com chunks irregulares e unicode completo 🎵🎬📄'.repeat(40)
  );
  const expected = crypto.createHash('sha256').update(payload).digest('hex');

  const hasher = new IncrementalSha256();
  let offset = 0;
  const sizes = [1, 7, 63, 64, 65, 130, 511];
  let idx = 0;
  while (offset < payload.length) {
    const take = sizes[idx % sizes.length];
    hasher.update(payload.subarray(offset, Math.min(payload.length, offset + take)));
    offset += take;
    idx++;
  }
  assert.equal(hasher.digestHex(), expected);
});

test('IncrementalSha256 accurately hashes streams >32MB differing only in final bytes', () => {
  const chunkSize = 4 * 1024 * 1024;
  const zeroChunk = new Uint8Array(chunkSize);
  const tailA = new Uint8Array([0x01, 0x02, 0x03, 0x04, 0xaa]);
  const tailB = new Uint8Array([0x01, 0x02, 0x03, 0x04, 0xab]);

  const hasherA = new IncrementalSha256();
  const hasherB = new IncrementalSha256();
  const nodeA = crypto.createHash('sha256');
  const nodeB = crypto.createHash('sha256');

  // Feed 9 x 4MB = 36MB (> 32MB threshold)
  for (let i = 0; i < 9; i++) {
    hasherA.update(zeroChunk);
    hasherB.update(zeroChunk);
    nodeA.update(zeroChunk);
    nodeB.update(zeroChunk);
  }
  hasherA.update(tailA);
  hasherB.update(tailB);
  nodeA.update(tailA);
  nodeB.update(tailB);

  const hexA = hasherA.digestHex();
  const hexB = hasherB.digestHex();
  assert.equal(hexA, nodeA.digest('hex'));
  assert.equal(hexB, nodeB.digest('hex'));
  assert.notEqual(hexA, hexB);
});

test('computeFullBlobSha256 streams >16MB real Blob with progress and abort support', async () => {
  const part = new Uint8Array(6 * 1024 * 1024);
  part[0] = 0x4e;
  const tail1 = new Uint8Array([0x10, 0x20, 0x30]);
  const tail2 = new Uint8Array([0x10, 0x20, 0x31]);

  // 18 MB + 3 bytes forces streaming path
  const blob1 = new Blob([part, part, part, tail1]);
  const blob2 = new Blob([part, part, part, tail2]);

  const progressValues: number[] = [];
  const h1 = await computeFullBlobSha256(blob1, {
    useWorker: false,
    onProgress: (p) => progressValues.push(p),
  });
  const h2 = await computeFullBlobSha256(blob2, { useWorker: false });

  assert.ok(h1 && h2);
  assert.notEqual(h1, h2);
  assert.equal(progressValues[progressValues.length - 1], 100);

  const ac = new AbortController();
  ac.abort();
  const aborted = await computeFullBlobSha256(blob1, { signal: ac.signal });
  assert.equal(aborted, undefined);
});
