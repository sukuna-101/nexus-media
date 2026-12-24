import { IncrementalSha256 } from '../utils/sha256Stream';

const WORKER_CHUNK_BYTES = 4 * 1024 * 1024;

self.onmessage = async (event: MessageEvent<{ blob: Blob }>) => {
  try {
    const blob = event.data?.blob;
    if (!blob) {
      self.postMessage({ type: 'error', message: 'Blob ausente' });
      return;
    }

    const hasher = new IncrementalSha256();
    let offset = 0;
    const total = Math.max(1, blob.size);

    while (offset < blob.size) {
      const end = Math.min(blob.size, offset + WORKER_CHUNK_BYTES);
      const buf = await blob.slice(offset, end).arrayBuffer();
      hasher.update(new Uint8Array(buf));
      offset = end;
      self.postMessage({
        type: 'progress',
        progress: Math.min(99, Math.round((offset / total) * 100)),
      });
    }

    const hash = hasher.digestHex();
    self.postMessage({ type: 'done', hash });
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : 'Erro no worker SHA-256',
    });
  }
};
