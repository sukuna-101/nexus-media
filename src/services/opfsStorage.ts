const OPFS_DIR_NAME = 'nexus-media-blobs';

type OpfsDirHandle = {
  getFileHandle: (name: string, opts?: { create?: boolean }) => Promise<{
    getFile: () => Promise<File>;
    createWritable: () => Promise<{
      write: (data: Blob | BufferSource | string) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
  removeEntry: (name: string) => Promise<void>;
  entries?: () => AsyncIterableIterator<[string, { kind: string; name: string }]>;
  values?: () => AsyncIterableIterator<{ kind: string; name: string }>;
};

let cachedRootPromise: Promise<OpfsDirHandle | null> | null = null;

function sanitizeOpfsKey(blobId: string): string {
  return blobId.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function isOpfsSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.storage === 'object' &&
    navigator.storage !== null &&
    typeof navigator.storage.getDirectory === 'function'
  );
}

async function getOpfsBlobDir(): Promise<OpfsDirHandle | null> {
  if (!isOpfsSupported()) return null;
  if (!cachedRootPromise) {
    cachedRootPromise = (async () => {
      try {
        const root = (await navigator.storage.getDirectory()) as unknown as {
          getDirectoryHandle: (name: string, opts?: { create?: boolean }) => Promise<OpfsDirHandle>;
        };
        if (!root || typeof root.getDirectoryHandle !== 'function') return null;
        return await root.getDirectoryHandle(OPFS_DIR_NAME, { create: true });
      } catch {
        return null;
      }
    })();
  }
  return cachedRootPromise;
}

export async function saveOpfsBlob(blobId: string, blob: Blob): Promise<boolean> {
  const dir = await getOpfsBlobDir();
  if (!dir) return false;
  try {
    const fileHandle = await dir.getFileHandle(sanitizeOpfsKey(blobId), { create: true });
    const writable = await fileHandle.createWritable();
    // Stream large blobs when supported so 1-4 GB videos never spike RAM
    if (typeof blob.stream === 'function' && typeof WritableStream !== 'undefined') {
      const reader = blob.stream().getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            await writable.write(value);
          }
        }
      } finally {
        reader.releaseLock();
      }
    } else {
      await writable.write(blob);
    }
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

export async function getOpfsBlob(blobId: string): Promise<File | undefined> {
  const dir = await getOpfsBlobDir();
  if (!dir) return undefined;
  try {
    const handle = await dir.getFileHandle(sanitizeOpfsKey(blobId), { create: false });
    return await handle.getFile();
  } catch {
    return undefined;
  }
}

export async function deleteOpfsBlob(blobId: string): Promise<boolean> {
  const dir = await getOpfsBlobDir();
  if (!dir) return false;
  try {
    await dir.removeEntry(sanitizeOpfsKey(blobId));
    return true;
  } catch {
    return false;
  }
}

export async function listOpfsBlobKeys(): Promise<string[]> {
  const dir = await getOpfsBlobDir();
  if (!dir) return [];
  const keys: string[] = [];
  try {
    if (typeof dir.values === 'function') {
      for await (const entry of dir.values()) {
        if (entry.kind === 'file') keys.push(entry.name);
      }
    } else if (typeof dir.entries === 'function') {
      for await (const [name, entry] of dir.entries()) {
        if (entry.kind === 'file') keys.push(name);
      }
    }
  } catch {
    return [];
  }
  return keys;
}

export async function clearOpfsBlobs(): Promise<void> {
  const dir = await getOpfsBlobDir();
  if (!dir) return;
  const keys = await listOpfsBlobKeys();
  await Promise.all(keys.map((key) => dir.removeEntry(key).catch(() => {})));
}
