import { parseBlob } from 'music-metadata';
import { extractMp4CovrPicture, isLikelyMp4Container } from '../utils/mp4CoverFallback';

export interface WorkerParseRequest {
  id: number;
  file: Blob;
  fileName: string;
  category: 'music' | 'video' | 'image' | 'document' | 'archive' | 'other';
  timeoutMs?: number;
}

export interface WorkerParseResult {
  id: number;
  sha256?: string;
  title?: string;
  artist?: string;
  album?: string;
  albumArtist?: string;
  genre?: string;
  year?: number;
  trackNumber?: number;
  discNumber?: number;
  comment?: string;
  embeddedLyrics?: string;
  durationSec: number;
  bitrate?: string;
  sampleRate?: number;
  channels?: number;
  codec?: string;
  pictureBytes?: Uint8Array;
  pictureMime?: string;
  textPreview?: string;
  timedOut?: boolean;
  metadataStatus?: 'complete' | 'partial' | 'timed-out';
}

const FAST_HASH_EDGE_BYTES = 1024 * 1024; // 1 MB head + 1 MB tail + size

export function computeAdaptiveParseTimeoutMs(sizeBytes: number): number {
  const mb = Math.max(1, sizeBytes / (1024 * 1024));
  // Minimum 15s even for tiny slow-disk files, scales up to 45s for huge lossless/video files
  return Math.min(45_000, Math.max(15_000, Math.round(14_000 + mb * 400)));
}

function cleanWorkerText(value?: string | null): string | undefined {
  if (!value) return undefined;
  const trimmed = String(value).replace(/\u0000/g, '').trim();
  return trimmed || undefined;
}

function formatEmbeddedLrcTimestamp(ms: number): string {
  const safeMs = Math.max(0, Math.round(ms));
  const mins = Math.floor(safeMs / 60000);
  const secs = Math.floor((safeMs % 60000) / 1000);
  const centi = Math.floor((safeMs % 1000) / 10);
  return `[${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centi).padStart(2, '0')}]`;
}

function extractEmbeddedLyrics(
  lyricsTags?: Array<{ text?: string; syncText?: Array<{ text?: string; timestamp?: number }> }>
): string | undefined {
  if (!Array.isArray(lyricsTags) || lyricsTags.length === 0) return undefined;
  for (const tag of lyricsTags) {
    if (Array.isArray(tag.syncText) && tag.syncText.length > 0) {
      const lines = tag.syncText
        .filter((item) => item && typeof item.text === 'string' && item.text.trim())
        .map((item) =>
          typeof item.timestamp === 'number' && Number.isFinite(item.timestamp)
            ? `${formatEmbeddedLrcTimestamp(item.timestamp)} ${item.text!.trim()}`
            : item.text!.trim()
        );
      if (lines.length > 0) return lines.join('\n');
    }
    const plain = cleanWorkerText(tag.text);
    if (plain) return plain;
  }
  return undefined;
}

function bytesToHex(buffer: ArrayBuffer): string {
  const arr = new Uint8Array(buffer);
  let out = '';
  for (let i = 0; i < arr.length; i++) {
    out += arr[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function computeFastChunkedSha256(blob: Blob): Promise<string | undefined> {
  try {
    if (!self.crypto?.subtle) return undefined;
    if (blob.size <= FAST_HASH_EDGE_BYTES * 2) {
      const buf = await blob.arrayBuffer();
      const digest = await self.crypto.subtle.digest('SHA-256', buf);
      return bytesToHex(digest);
    }
    const head = new Uint8Array(await blob.slice(0, FAST_HASH_EDGE_BYTES).arrayBuffer());
    const tail = new Uint8Array(
      await blob.slice(Math.max(0, blob.size - FAST_HASH_EDGE_BYTES), blob.size).arrayBuffer()
    );
    const sizeTag = new TextEncoder().encode(`|${blob.size}`);
    const combined = new Uint8Array(head.length + tail.length + sizeTag.length);
    combined.set(head, 0);
    combined.set(tail, head.length);
    combined.set(sizeTag, head.length + tail.length);
    const digest = await self.crypto.subtle.digest('SHA-256', combined);
    return bytesToHex(digest);
  } catch {
    return undefined;
  }
}

async function parseBlobWithRetry(file: Blob, timeoutMs: number) {
  const runWithTimeout = async (opts: { duration: boolean; skipCovers: boolean }, limitMs: number) => {
    let timerId: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        parseBlob(file, opts),
        new Promise<'TIMEOUT'>((resolve) => {
          timerId = setTimeout(() => resolve('TIMEOUT'), limitMs);
        }),
      ]);
    } finally {
      if (timerId !== undefined) clearTimeout(timerId);
    }
  };

  try {
    const first = await runWithTimeout({ duration: true, skipCovers: false }, timeoutMs);
    if (first !== 'TIMEOUT') {
      return { parsed: first, timedOut: false, skippedCovers: false };
    }
  } catch {
    // Fall through to header-only parse keeping covers
  }

  try {
    const headerRetry = await runWithTimeout(
      { duration: false, skipCovers: false },
      Math.max(8_000, Math.round(timeoutMs * 0.6))
    );
    if (headerRetry !== 'TIMEOUT') {
      return { parsed: headerRetry, timedOut: false, skippedCovers: false };
    }
  } catch {
    // Fall through to lighter cover-skip parse
  }

  try {
    const retryTimeout = Math.max(8_000, Math.round(timeoutMs * 0.5));
    const retry = await runWithTimeout({ duration: true, skipCovers: true }, retryTimeout);
    if (retry !== 'TIMEOUT') {
      return { parsed: retry, timedOut: false, skippedCovers: true };
    }
    return { parsed: null, timedOut: true, skippedCovers: true };
  } catch {
    return { parsed: null, timedOut: false, skippedCovers: true };
  }
}

self.onmessage = async (event: MessageEvent<WorkerParseRequest>) => {
  const { id, file, fileName, category, timeoutMs } = event.data;
  const res: WorkerParseResult = {
    id,
    durationSec: 0,
  };

  try {
    res.sha256 = await computeFastChunkedSha256(file);

    if (category === 'document' && file.size <= 2 * 1024 * 1024 && /\.(txt|md|srt|vtt|rtf|csv)$/i.test(fileName)) {
      res.textPreview = (await file.text()).slice(0, 10000);
      res.metadataStatus = 'complete';
    } else if (category === 'music' || category === 'video') {
      const effectiveTimeout = timeoutMs && timeoutMs > 0 ? timeoutMs : computeAdaptiveParseTimeoutMs(file.size);
      const { parsed, timedOut, skippedCovers } = await parseBlobWithRetry(file, effectiveTimeout);
      if (timedOut) {
        res.timedOut = true;
        res.metadataStatus = 'timed-out';
      }
      if (parsed) {
        const { common, format } = parsed;
        res.title = cleanWorkerText(common.title);
        res.artist = cleanWorkerText(common.artist || common.artists?.[0]);
        res.album = cleanWorkerText(common.album);
        res.albumArtist = cleanWorkerText(common.albumArtist || common.albumArtists?.[0]);
        res.genre = cleanWorkerText(common.genres?.[0]);
        if (common.year && Number.isFinite(common.year) && common.year > 1900 && common.year < 2100) {
          res.year = common.year;
        }
        if (common.trackNumber && Number.isFinite(common.trackNumber)) {
          res.trackNumber = common.trackNumber;
        }
        if (common.discNumber && Number.isFinite(common.discNumber)) {
          res.discNumber = common.discNumber;
        }
        const firstComment = common.comments?.[0];
        const rawComment = typeof firstComment === 'string' ? firstComment : firstComment?.text;
        res.comment = cleanWorkerText(rawComment);
        res.embeddedLyrics = extractEmbeddedLyrics(common.lyrics);
        if (format.duration && Number.isFinite(format.duration) && format.duration > 0) {
          res.durationSec = Math.round(format.duration);
        }
        if (format.bitrate && Number.isFinite(format.bitrate) && format.bitrate > 0) {
          res.bitrate = `${Math.round(format.bitrate / 1000)} kbps`;
        }
        if (format.sampleRate && Number.isFinite(format.sampleRate)) {
          res.sampleRate = format.sampleRate;
        }
        if (format.numberOfChannels && Number.isFinite(format.numberOfChannels)) {
          res.channels = format.numberOfChannels;
        }
        if (format.codec) {
          res.codec = cleanWorkerText(format.codec);
        }
        const pic = common.picture?.[0];
        if (pic && pic.data && pic.data.length > 0) {
          const copy = new Uint8Array(pic.data.byteLength);
          copy.set(pic.data);
          res.pictureBytes = copy;
          res.pictureMime = pic.format;
        }
        res.metadataStatus = skippedCovers ? 'partial' : 'complete';
      } else if (!timedOut) {
        res.metadataStatus = 'partial';
      }

      if (!res.pictureBytes && category === 'music' && isLikelyMp4Container(fileName, file.type)) {
        const mp4Cover = await extractMp4CovrPicture(file);
        if (mp4Cover) {
          res.pictureBytes = mp4Cover.data;
          res.pictureMime = mp4Cover.format;
        }
      }
    }
  } catch {
    res.metadataStatus = 'partial';
  }

  const transferables: Transferable[] = [];
  if (res.pictureBytes) transferables.push(res.pictureBytes.buffer);
  (self as unknown as { postMessage: (msg: unknown, transfer?: Transferable[]) => void }).postMessage(
    res,
    transferables
  );
};
