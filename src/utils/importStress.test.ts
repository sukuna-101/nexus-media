import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ImportRunController,
  clearImportCheckpoint,
  executeChunkedMassImport,
  loadImportCheckpoint,
  saveImportCheckpoint,
} from '../services/importJobManager';

function installMockLocalStorage() {
  const store = new Map<string, string>();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k: string) => store.get(k) ?? null,
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    removeItem: (k: string) => {
      store.delete(k);
    },
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

test('executeChunkedMassImport handles 500, 1000, and 5000 items with dedup, ignored, and errors', async () => {
  for (const count of [500, 1000, 5000]) {
    const items = Array.from({ length: count }, (_, i) => ({ name: `track_${i}.mp3`, index: i }));
    const controller = new ImportRunController();
    const res = await executeChunkedMassImport({
      items,
      getName: (it) => it.name,
      controller,
      concurrency: 4,
      yieldEvery: 50,
      processItem: async (it) => {
        if (it.index % 10 === 0) return { outcome: 'duplicate', fileName: it.name };
        if (it.index % 25 === 0) return { outcome: 'ignored', fileName: it.name };
        if (it.index % 100 === 99) return { outcome: 'error', fileName: it.name };
        return { outcome: 'imported', fileName: it.name };
      },
    });

    assert.equal(res.status, 'completed');
    assert.equal(res.found, count);
    assert.equal(res.processed, count);
    assert.equal(res.imported + res.duplicates + res.ignored + res.errors, count);
    assert.ok(res.duplicates >= Math.floor(count / 10));
    assert.ok(res.errors >= Math.floor(count / 100));
  }
});

test('executeChunkedMassImport supports Pause and Resume mid-run without losing items', async () => {
  const items = Array.from({ length: 120 }, (_, i) => ({ name: `song_${i}.flac`, index: i }));
  const controller = new ImportRunController();
  let sawPaused = false;
  let processedAtPause = 0;

  const runPromise = executeChunkedMassImport({
    items,
    getName: (it) => it.name,
    controller,
    concurrency: 2,
    yieldEvery: 10,
    processItem: async (it) => {
      if (it.index === 25 && !sawPaused) {
        controller.pause();
        sawPaused = true;
      }
      await new Promise((r) => setTimeout(r, 1));
      return { outcome: 'imported', fileName: it.name };
    },
    onProgress: (prog) => {
      if (prog.status === 'paused') {
        processedAtPause = prog.processed;
      }
    },
  });

  // Wait until paused state is reached
  await new Promise<void>((resolve) => {
    const check = () => {
      if (controller.isPaused()) {
        resolve();
      } else {
        setTimeout(check, 5);
      }
    };
    check();
  });

  assert.equal(controller.isPaused(), true);
  assert.ok(processedAtPause < items.length);

  controller.resume();
  const finalRes = await runPromise;
  assert.equal(finalRes.status, 'completed');
  assert.equal(finalRes.processed, items.length);
  assert.equal(finalRes.imported, items.length);
});

test('executeChunkedMassImport supports Cancel mid-run cleanly', async () => {
  const items = Array.from({ length: 300 }, (_, i) => ({ name: `clip_${i}.mp4`, index: i }));
  const controller = new ImportRunController();

  const res = await executeChunkedMassImport({
    items,
    getName: (it) => it.name,
    controller,
    concurrency: 2,
    yieldEvery: 10,
    processItem: async (it) => {
      if (it.index >= 20) {
        controller.cancel();
      }
      return { outcome: 'imported', fileName: it.name };
    },
  });

  assert.equal(res.status, 'cancelled');
  assert.equal(res.cancelled, true);
  assert.ok(res.processed < items.length);
});

test('saveImportCheckpoint, loadImportCheckpoint, and clearImportCheckpoint persist and expire safely', () => {
  installMockLocalStorage();
  clearImportCheckpoint();
  assert.equal(loadImportCheckpoint(), null);

  saveImportCheckpoint({
    id: 'job_1',
    source: 'folder',
    folderName: 'Musicas',
    total: 500,
    found: 500,
    processed: 210,
    imported: 200,
    duplicates: 8,
    ignored: 1,
    errors: 1,
    pendingCount: 290,
    samplePendingNames: ['a.mp3', 'b.flac'],
    savedAt: Date.now(),
  });

  const loaded = loadImportCheckpoint();
  assert.ok(loaded);
  assert.equal(loaded?.folderName, 'Musicas');
  assert.equal(loaded?.pendingCount, 290);

  // Stale checkpoint older than 7 days expires
  saveImportCheckpoint({
    id: 'job_old',
    source: 'folder',
    total: 100,
    found: 100,
    processed: 50,
    imported: 50,
    duplicates: 0,
    ignored: 0,
    errors: 0,
    pendingCount: 50,
    samplePendingNames: [],
    savedAt: Date.now() - 8 * 24 * 60 * 60 * 1000,
  });
  assert.equal(loadImportCheckpoint(), null);

  clearImportCheckpoint();
  assert.equal(loadImportCheckpoint(), null);
});
