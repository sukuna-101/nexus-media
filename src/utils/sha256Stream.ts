// Pure incremental SHA-256 implementation over arbitrary-size Blobs/buffers
// Ensures full-file cryptographic integrity without loading multi-GB blobs into memory at once.

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const rotr = (n: number, x: number): number => (x >>> n) | (x << (32 - n));

export class IncrementalSha256 {
  private state = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  private block = new Uint8Array(64);
  private blockOffset = 0;
  private totalBytes = 0n;
  private w = new Uint32Array(64);

  update(chunk: Uint8Array): this {
    let offset = 0;
    this.totalBytes += BigInt(chunk.length);

    while (offset < chunk.length) {
      const space = 64 - this.blockOffset;
      const take = Math.min(space, chunk.length - offset);
      this.block.set(chunk.subarray(offset, offset + take), this.blockOffset);
      this.blockOffset += take;
      offset += take;

      if (this.blockOffset === 64) {
        this.compress(this.block);
        this.blockOffset = 0;
      }
    }
    return this;
  }

  private compress(chunk: Uint8Array): void {
    const w = this.w;
    for (let i = 0; i < 16; i++) {
      const o = i * 4;
      w[i] = ((chunk[o] << 24) | (chunk[o + 1] << 16) | (chunk[o + 2] << 8) | chunk[o + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
      const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = this.state;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    this.state[0] = (this.state[0] + a) >>> 0;
    this.state[1] = (this.state[1] + b) >>> 0;
    this.state[2] = (this.state[2] + c) >>> 0;
    this.state[3] = (this.state[3] + d) >>> 0;
    this.state[4] = (this.state[4] + e) >>> 0;
    this.state[5] = (this.state[5] + f) >>> 0;
    this.state[6] = (this.state[6] + g) >>> 0;
    this.state[7] = (this.state[7] + h) >>> 0;
  }

  digestHex(): string {
    const bitLen = this.totalBytes * 8n;
    const highBits = Number((bitLen >> 32n) & 0xffffffffn);
    const lowBits = Number(bitLen & 0xffffffffn);

    // Append 0x80
    this.block[this.blockOffset++] = 0x80;
    if (this.blockOffset > 56) {
      this.block.fill(0, this.blockOffset, 64);
      this.compress(this.block);
      this.blockOffset = 0;
    }
    this.block.fill(0, this.blockOffset, 56);

    this.block[56] = (highBits >>> 24) & 0xff;
    this.block[57] = (highBits >>> 16) & 0xff;
    this.block[58] = (highBits >>> 8) & 0xff;
    this.block[59] = highBits & 0xff;
    this.block[60] = (lowBits >>> 24) & 0xff;
    this.block[61] = (lowBits >>> 16) & 0xff;
    this.block[62] = (lowBits >>> 8) & 0xff;
    this.block[63] = lowBits & 0xff;
    this.compress(this.block);

    return Array.from(this.state)
      .map((v) => v.toString(16).padStart(8, '0'))
      .join('');
  }
}

export interface Sha256ComputeOptions {
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
  useWorker?: boolean;
}

const STREAM_THRESHOLD_BYTES = 16 * 1024 * 1024;
const STREAM_CHUNK_BYTES = 4 * 1024 * 1024;

export async function computeFullBlobSha256(
  blob: Blob,
  opts: Sha256ComputeOptions = {}
): Promise<string | undefined> {
  if (opts.signal?.aborted) return undefined;

  try {
    // Fast native path when small enough to fit safely in single call
    if (blob.size <= STREAM_THRESHOLD_BYTES && typeof crypto !== 'undefined' && crypto.subtle) {
      opts.onProgress?.(20);
      const buf = await blob.arrayBuffer();
      if (opts.signal?.aborted) return undefined;
      const digest = await crypto.subtle.digest('SHA-256', buf);
      opts.onProgress?.(100);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }

    // Offload large files (>16 MB) to dedicated Web Worker when available
    if (opts.useWorker !== false && typeof Worker !== 'undefined') {
      const workerHash = await runSha256Worker(blob, opts);
      if (workerHash) return workerHash;
    }

    // Stream full file incrementally in 4 MB chunks — works for files of any size
    const hasher = new IncrementalSha256();
    let offset = 0;
    const total = Math.max(1, blob.size);

    while (offset < blob.size) {
      if (opts.signal?.aborted) return undefined;
      const end = Math.min(blob.size, offset + STREAM_CHUNK_BYTES);
      const buf = await blob.slice(offset, end).arrayBuffer();
      if (opts.signal?.aborted) return undefined;
      hasher.update(new Uint8Array(buf));
      offset = end;
      opts.onProgress?.(Math.min(99, Math.round((offset / total) * 100)));
      // Yield cleanly between large chunks to keep UI interactive
      if (offset < blob.size) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    const hex = hasher.digestHex();
    opts.onProgress?.(100);
    return hex;
  } catch {
    return undefined;
  }
}

function runSha256Worker(blob: Blob, opts: Sha256ComputeOptions): Promise<string | undefined> {
  return new Promise((resolve) => {
    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL('../workers/sha256.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      resolve(undefined);
      return;
    }

    const cleanup = () => {
      opts.signal?.removeEventListener('abort', onAbort);
      worker?.terminate();
      worker = null;
    };

    const onAbort = () => {
      cleanup();
      resolve(undefined);
    };

    opts.signal?.addEventListener('abort', onAbort, { once: true });

    worker.onmessage = (e: MessageEvent<{ type: string; progress?: number; hash?: string }>) => {
      if (e.data?.type === 'progress' && typeof e.data.progress === 'number') {
        opts.onProgress?.(e.data.progress);
      } else if (e.data?.type === 'done') {
        const hash = e.data.hash;
        cleanup();
        opts.onProgress?.(100);
        resolve(hash);
      } else if (e.data?.type === 'error') {
        cleanup();
        resolve(undefined);
      }
    };

    worker.onerror = () => {
      cleanup();
      resolve(undefined);
    };

    worker.postMessage({ blob });
  });
}
