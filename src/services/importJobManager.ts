import { ImportBatchProgress } from '../types/media';

const IMPORT_CHECKPOINT_KEY = 'nexus_import_checkpoint_v1';

export interface ImportJobCheckpoint {
  id: string;
  source: string;
  folderName?: string;
  total: number;
  found: number;
  processed: number;
  imported: number;
  duplicates: number;
  ignored: number;
  errors: number;
  pendingCount: number;
  samplePendingNames: string[];
  savedAt: number;
}

export function createIdleImportProgress(): ImportBatchProgress {
  return {
    active: false,
    status: 'idle',
    found: 0,
    total: 0,
    processed: 0,
    imported: 0,
    duplicates: 0,
    ignored: 0,
    skipped: 0,
    errors: 0,
    currentFile: '',
    cancelled: false,
  };
}

export function saveImportCheckpoint(checkpoint: ImportJobCheckpoint): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(IMPORT_CHECKPOINT_KEY, JSON.stringify(checkpoint));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadImportCheckpoint(): ImportJobCheckpoint | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(IMPORT_CHECKPOINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ImportJobCheckpoint;
    if (!parsed || typeof parsed !== 'object' || !parsed.total) return null;
    // Expire stale checkpoints older than 7 days
    if (Date.now() - (parsed.savedAt || 0) > 7 * 24 * 60 * 60 * 1000) {
      clearImportCheckpoint();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearImportCheckpoint(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(IMPORT_CHECKPOINT_KEY);
  } catch {
    // ignore
  }
}

export class ImportRunController {
  private paused = false;
  private cancelled = false;
  private resumeWaiters: Array<() => void> = [];
  private abortController = new AbortController();

  get signal(): AbortSignal {
    return this.abortController.signal;
  }

  isPaused(): boolean {
    return this.paused && !this.cancelled;
  }

  isCancelled(): boolean {
    return this.cancelled || this.abortController.signal.aborted;
  }

  pause(): void {
    if (this.cancelled) return;
    this.paused = true;
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    const waiters = this.resumeWaiters.splice(0, this.resumeWaiters.length);
    for (const wake of waiters) wake();
  }

  cancel(): void {
    this.cancelled = true;
    this.paused = false;
    this.abortController.abort();
    const waiters = this.resumeWaiters.splice(0, this.resumeWaiters.length);
    for (const wake of waiters) wake();
  }

  async waitIfPaused(): Promise<void> {
    if (!this.paused || this.cancelled) return;
    await new Promise<void>((resolve) => {
      this.resumeWaiters.push(resolve);
    });
  }
}

export interface ChunkedImportItemResult {
  outcome: 'imported' | 'duplicate' | 'ignored' | 'error';
  fileName: string;
}

/**
 * Pure yielding chunked executor used by tests and batch workers so large
 * 500–5,000+ imports stay responsive, support Pause/Resume/Cancel, and never freeze the UI thread.
 */
export async function executeChunkedMassImport<T>(opts: {
  items: T[];
  getName: (item: T) => string;
  processItem: (item: T, index: number) => Promise<ChunkedImportItemResult>;
  controller: ImportRunController;
  concurrency?: number;
  yieldEvery?: number;
  onProgress?: (progress: ImportBatchProgress) => void;
}): Promise<ImportBatchProgress> {
  const total = opts.items.length;
  const concurrency = Math.max(1, Math.min(8, opts.concurrency ?? 4));
  const yieldEvery = Math.max(10, opts.yieldEvery ?? 25);

  let cursor = 0;
  let processed = 0;
  let imported = 0;
  let duplicates = 0;
  let ignored = 0;
  let errors = 0;
  let lastFile = opts.items[0] ? opts.getName(opts.items[0]) : '';

  const emit = (active: boolean) => {
    const status: ImportBatchProgress['status'] = opts.controller.isCancelled()
      ? 'cancelled'
      : opts.controller.isPaused()
      ? 'paused'
      : active
      ? 'importing'
      : 'completed';
    const snapshot: ImportBatchProgress = {
      active: active || opts.controller.isPaused(),
      status,
      found: total,
      total,
      processed,
      imported,
      duplicates,
      ignored,
      skipped: duplicates + ignored,
      errors,
      currentFile: lastFile,
      cancelled: opts.controller.isCancelled(),
    };
    opts.onProgress?.(snapshot);
    return snapshot;
  };

  emit(true);

  const worker = async () => {
    while (!opts.controller.isCancelled()) {
      await opts.controller.waitIfPaused();
      if (opts.controller.isCancelled()) break;

      const idx = cursor++;
      if (idx >= total) break;

      const item = opts.items[idx];
      lastFile = opts.getName(item);
      try {
        const res = await opts.processItem(item, idx);
        if (opts.controller.isCancelled()) break;
        if (res.outcome === 'imported') imported += 1;
        else if (res.outcome === 'duplicate') duplicates += 1;
        else if (res.outcome === 'ignored') ignored += 1;
        else errors += 1;
      } catch {
        errors += 1;
      } finally {
        processed += 1;
        if (processed % 8 === 0 || processed === total || opts.controller.isPaused()) {
          emit(processed < total);
        }
        if (processed % yieldEvery === 0) {
          await new Promise<void>((r) => setTimeout(r, 0));
        }
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, total)) }, () => worker()));
  return emit(false);
}
