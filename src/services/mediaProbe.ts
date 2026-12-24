import { parseBlob } from 'music-metadata';
import { MediaCategory } from '../types/media';
import { isSvgFile, sanitizeSvgMarkup } from '../utils/classifier';
import { detectImageMimeFromBytes } from '../utils/coverArt';
import { cleanMetadataText } from '../utils/metadataHelpers';
import { extractMp4CovrPicture, isLikelyMp4Container } from '../utils/mp4CoverFallback';
import type { WorkerParseRequest, WorkerParseResult } from '../workers/mediaParse.worker';

const MAX_TEXT_READ_BYTES = 2 * 1024 * 1024;
const MAX_COVER_DIM = 360;

export interface ProbedMediaMetadata {
  durationSec: number;
  resolution?: string;
  coverUrl?: string;
  textPreview?: string;
  embeddedLyrics?: string;
  title?: string;
  artist?: string;
  album?: string;
  albumArtist?: string;
  genre?: string;
  year?: number;
  trackNumber?: number;
  discNumber?: number;
  comment?: string;
  bitrate?: string;
  sampleRate?: number;
  channels?: number;
  codec?: string;
  metadataStatus?: 'complete' | 'partial' | 'timed-out';
}

export function computeAdaptiveMetadataTimeoutMs(sizeBytes: number): number {
  const mb = Math.max(1, sizeBytes / (1024 * 1024));
  return Math.min(45_000, Math.max(15_000, Math.round(14_000 + mb * 400)));
}

function formatEmbeddedLrcTimestamp(ms: number): string {
  const safeMs = Math.max(0, Math.round(ms));
  const mins = Math.floor(safeMs / 60000);
  const secs = Math.floor((safeMs % 60000) / 1000);
  const centi = Math.floor((safeMs % 1000) / 10);
  return `[${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centi).padStart(2, '0')}]`;
}

function extractEmbeddedLyricsFromCommon(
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
    const plain = cleanMetadataText(tag.text);
    if (plain) return plain;
  }
  return undefined;
}

function blobToDataUrl(blob: Blob): Promise<string | undefined> {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(blob);
    } catch {
      resolve(undefined);
    }
  });
}

export async function encodeArtworkBlobToThumbnail(
  rawData: Uint8Array,
  mimeFormat?: string
): Promise<string | undefined> {
  if (!rawData || rawData.length === 0) return undefined;
  const mime = detectImageMimeFromBytes(rawData, mimeFormat);
  const copy = new Uint8Array(rawData.byteLength);
  copy.set(rawData);
  const blob = new Blob([copy.buffer], { type: mime });

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return blobToDataUrl(blob);
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    const timer = window.setTimeout(async () => {
      URL.revokeObjectURL(objectUrl);
      resolve(await blobToDataUrl(blob));
    }, 6000);

    img.onload = async () => {
      window.clearTimeout(timer);
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          URL.revokeObjectURL(objectUrl);
          resolve(undefined);
          return;
        }
        const scale = Math.min(1, MAX_COVER_DIM / Math.max(w, h));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(await blobToDataUrl(blob));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let dataUrl = '';
        try {
          dataUrl = canvas.toDataURL('image/webp', 0.85);
        } catch {
          dataUrl = '';
        }
        if (!dataUrl || !dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        }
        URL.revokeObjectURL(objectUrl);
        resolve(dataUrl || (await blobToDataUrl(blob)));
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(await blobToDataUrl(blob));
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(objectUrl);
      // Reject corrupted embedded images rather than storing invalid URLs
      resolve(undefined);
    };

    img.src = objectUrl;
  });
}

async function probeHtmlMediaElement(
  file: Blob,
  category: 'music' | 'video'
): Promise<{ durationSec: number; resolution?: string; coverUrl?: string }> {
  if (typeof document === 'undefined') return { durationSec: 0 };
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(category === 'video' ? 'video' : 'audio');
    el.preload = 'metadata';
    const timeout = window.setTimeout(() => {
      URL.revokeObjectURL(url);
      resolve({ durationSec: 0 });
    }, 6000);

    el.onloadedmetadata = () => {
      window.clearTimeout(timeout);
      const durationSec = Number.isFinite(el.duration) ? Math.round(el.duration) : 0;
      if (category === 'video' && el instanceof HTMLVideoElement) {
        const resolution = el.videoWidth && el.videoHeight ? `${el.videoWidth}×${el.videoHeight}` : undefined;
        el.currentTime = Math.min(0.5, durationSec / 2 || 0);
        el.onseeked = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = 480;
            canvas.height = Math.max(270, Math.round((480 * (el.videoHeight || 9)) / (el.videoWidth || 16)));
            const ctx = canvas.getContext('2d');
            ctx?.drawImage(el, 0, 0, canvas.width, canvas.height);
            const poster = canvas.toDataURL('image/jpeg', 0.78);
            URL.revokeObjectURL(url);
            resolve({ durationSec, resolution, coverUrl: poster });
          } catch {
            URL.revokeObjectURL(url);
            resolve({ durationSec, resolution });
          }
        };
        el.onerror = () => {
          URL.revokeObjectURL(url);
          resolve({ durationSec, resolution });
        };
        return;
      }
      URL.revokeObjectURL(url);
      resolve({ durationSec });
    };

    el.onerror = () => {
      window.clearTimeout(timeout);
      URL.revokeObjectURL(url);
      resolve({ durationSec: 0 });
    };

    el.src = url;
  });
}

async function parseMusicMetadataWithRetry(file: Blob, timeoutMs: number) {
  const attempt = async (opts: { duration: boolean; skipCovers: boolean }, limitMs: number) => {
    let timerId: number | undefined;
    try {
      return await Promise.race([
        parseBlob(file, opts),
        new Promise<'TIMEOUT'>((resolve) => {
          timerId = window.setTimeout(() => resolve('TIMEOUT'), limitMs);
        }),
      ]);
    } finally {
      if (timerId !== undefined) window.clearTimeout(timerId);
    }
  };

  try {
    const primary = await attempt({ duration: true, skipCovers: false }, timeoutMs);
    if (primary !== 'TIMEOUT') {
      return { parsed: primary, timedOut: false, skippedCovers: false };
    }
  } catch {
    // Fallback to faster header-only parse that preserves embedded cover art
  }

  try {
    const headerRetry = await attempt(
      { duration: false, skipCovers: false },
      Math.max(8_000, Math.round(timeoutMs * 0.6))
    );
    if (headerRetry !== 'TIMEOUT') {
      return { parsed: headerRetry, timedOut: false, skippedCovers: false };
    }
  } catch {
    // Fallback to cover-skip parse as last resort
  }

  try {
    const retry = await attempt(
      { duration: true, skipCovers: true },
      Math.max(8_000, Math.round(timeoutMs * 0.5))
    );
    if (retry !== 'TIMEOUT') {
      return { parsed: retry, timedOut: false, skippedCovers: true };
    }
    return { parsed: null, timedOut: true, skippedCovers: true };
  } catch {
    return { parsed: null, timedOut: false, skippedCovers: true };
  }
}

export async function createSafeImagePreviewUrl(
  blob: Blob,
  fileName: string,
  mimeType = ''
): Promise<string> {
  if (isSvgFile(fileName, mimeType || blob.type)) {
    try {
      const raw = await blob.text();
      const sanitized = sanitizeSvgMarkup(raw);
      const safeBlob = new Blob([sanitized], { type: 'image/svg+xml' });
      return URL.createObjectURL(safeBlob);
    } catch {
      return URL.createObjectURL(
        new Blob(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"></svg>'], { type: 'image/svg+xml' })
      );
    }
  }
  return URL.createObjectURL(blob);
}

export async function probeMediaMetadata(
  file: Blob,
  category: MediaCategory,
  fileNameOverride?: string
): Promise<ProbedMediaMetadata> {
  const fileName = fileNameOverride || (file instanceof File ? file.name : 'arquivo');

  if (category === 'image') {
    let sourceBlob: Blob = file;
    if (isSvgFile(fileName, file.type)) {
      try {
        const sanitized = sanitizeSvgMarkup(await file.text());
        sourceBlob = new Blob([sanitized], { type: 'image/svg+xml' });
      } catch {
        return { durationSec: 0, metadataStatus: 'partial' };
      }
    }

    return new Promise((resolve) => {
      const url = URL.createObjectURL(sourceBlob);
      const img = new Image();
      const timer = window.setTimeout(() => {
        URL.revokeObjectURL(url);
        resolve({ durationSec: 0, metadataStatus: 'timed-out' });
      }, 4500);

      img.onload = () => {
        window.clearTimeout(timer);
        try {
          const maxDim = MAX_COVER_DIM;
          const w = img.naturalWidth || img.width || 256;
          const h = img.naturalHeight || img.height || 256;
          const scale = Math.min(1, maxDim / Math.max(w, h));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(w * scale));
          canvas.height = Math.max(1, Math.round(h * scale));
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
          let thumb = '';
          try {
            thumb = canvas.toDataURL('image/webp', 0.82);
          } catch {
            thumb = '';
          }
          if (!thumb || !thumb.startsWith('data:image/webp')) {
            thumb = canvas.toDataURL('image/jpeg', 0.85);
          }
          URL.revokeObjectURL(url);
          resolve({ durationSec: 0, resolution: `${w}×${h}`, coverUrl: thumb, metadataStatus: 'complete' });
        } catch {
          URL.revokeObjectURL(url);
          resolve({ durationSec: 0, metadataStatus: 'partial' });
        }
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        URL.revokeObjectURL(url);
        resolve({ durationSec: 0, metadataStatus: 'partial' });
      };
      img.src = url;
    });
  }

  if (category === 'document' && file.size <= MAX_TEXT_READ_BYTES && /\.(txt|md|srt|vtt|rtf|csv)$/i.test(fileName)) {
    try {
      const text = await file.text();
      return { durationSec: 0, textPreview: text.slice(0, 10000), metadataStatus: 'complete' };
    } catch {
      return { durationSec: 0, metadataStatus: 'partial' };
    }
  }

  if (category === 'music' || category === 'video') {
    const result: ProbedMediaMetadata = { durationSec: 0 };
    const adaptiveTimeout = computeAdaptiveMetadataTimeoutMs(file.size);

    try {
      const { parsed, timedOut, skippedCovers } = await parseMusicMetadataWithRetry(file, adaptiveTimeout);
      if (timedOut) {
        result.metadataStatus = 'timed-out';
      }

      if (parsed) {
        const { common, format } = parsed;
        result.title = cleanMetadataText(common.title);
        result.artist = cleanMetadataText(common.artist || common.artists?.[0]);
        result.album = cleanMetadataText(common.album);
        result.albumArtist = cleanMetadataText(common.albumArtist || common.albumArtists?.[0]);
        result.genre = cleanMetadataText(common.genres?.[0]);
        if (common.year && Number.isFinite(common.year) && common.year > 1900 && common.year < 2100) {
          result.year = common.year;
        }
        if (common.trackNumber && Number.isFinite(common.trackNumber)) {
          result.trackNumber = common.trackNumber;
        }
        if (common.discNumber && Number.isFinite(common.discNumber)) {
          result.discNumber = common.discNumber;
        }
        const firstComment = common.comments?.[0];
        const rawComment = typeof firstComment === 'string' ? firstComment : firstComment?.text;
        result.comment = cleanMetadataText(rawComment);
        result.embeddedLyrics = extractEmbeddedLyricsFromCommon(common.lyrics);

        if (format.duration && Number.isFinite(format.duration) && format.duration > 0) {
          result.durationSec = Math.round(format.duration);
        }
        if (format.bitrate && Number.isFinite(format.bitrate) && format.bitrate > 0) {
          result.bitrate = `${Math.round(format.bitrate / 1000)} kbps`;
        }
        if (format.sampleRate && Number.isFinite(format.sampleRate)) {
          result.sampleRate = format.sampleRate;
        }
        if (format.numberOfChannels && Number.isFinite(format.numberOfChannels)) {
          result.channels = format.numberOfChannels;
        }
        if (format.codec) {
          result.codec = cleanMetadataText(format.codec);
        }

        const pic = common.picture?.[0];
        if (pic && pic.data && pic.data.length > 0) {
          result.coverUrl = await encodeArtworkBlobToThumbnail(pic.data, pic.format);
        }
        result.metadataStatus = skippedCovers ? 'partial' : 'complete';
      }
    } catch {
      result.metadataStatus = result.metadataStatus || 'partial';
    }

    if (!result.coverUrl && category === 'music' && isLikelyMp4Container(fileName, file.type)) {
      const mp4Cover = await extractMp4CovrPicture(file);
      if (mp4Cover) {
        result.coverUrl = await encodeArtworkBlobToThumbnail(mp4Cover.data, mp4Cover.format);
      }
    }

    if (category === 'video' || result.durationSec <= 0) {
      const htmlProbe = await probeHtmlMediaElement(file, category);
      if (result.durationSec <= 0 && htmlProbe.durationSec > 0) {
        result.durationSec = htmlProbe.durationSec;
      }
      if (!result.resolution && htmlProbe.resolution) {
        result.resolution = htmlProbe.resolution;
      }
      if (!result.coverUrl && htmlProbe.coverUrl) {
        result.coverUrl = htmlProbe.coverUrl;
      }
    }

    if (!result.metadataStatus) {
      result.metadataStatus = result.durationSec > 0 || result.title ? 'complete' : 'partial';
    }
    return result;
  }

  return { durationSec: 0, metadataStatus: 'complete' };
}

let sharedParseWorker: Worker | null = null;
let parseReqCounter = 1;
const pendingWorkerReqs = new Map<number, (res: WorkerParseResult) => void>();

function getParseWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (sharedParseWorker) return sharedParseWorker;
  try {
    const worker = new Worker(new URL('../workers/mediaParse.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (ev: MessageEvent<WorkerParseResult>) => {
      const resolver = pendingWorkerReqs.get(ev.data.id);
      if (resolver) {
        pendingWorkerReqs.delete(ev.data.id);
        resolver(ev.data);
      }
    };
    worker.onerror = () => {
      sharedParseWorker = null;
      for (const [reqId, resolver] of pendingWorkerReqs.entries()) {
        pendingWorkerReqs.delete(reqId);
        resolver({ id: reqId, durationSec: 0, metadataStatus: 'partial' });
      }
    };
    sharedParseWorker = worker;
    return worker;
  } catch {
    return null;
  }
}

export async function probeAndHashViaWorker(
  file: Blob,
  category: MediaCategory,
  fileName: string
): Promise<{ metadata: ProbedMediaMetadata; sha256?: string }> {
  const worker = getParseWorker();
  if (
    worker &&
    (category === 'music' || category === 'video' || category === 'document' || category === 'archive' || category === 'other')
  ) {
    const id = parseReqCounter++;
    const adaptiveTimeout = computeAdaptiveMetadataTimeoutMs(file.size);
    const workerOuterTimeout = adaptiveTimeout + 8000;

    const workerRes = await new Promise<WorkerParseResult>((resolve) => {
      const timeout = window.setTimeout(() => {
        pendingWorkerReqs.delete(id);
        resolve({ id, durationSec: 0, timedOut: true, metadataStatus: 'timed-out' });
      }, workerOuterTimeout);
      pendingWorkerReqs.set(id, (res) => {
        window.clearTimeout(timeout);
        resolve(res);
      });
      const req: WorkerParseRequest = { id, file, fileName, category, timeoutMs: adaptiveTimeout };
      worker.postMessage(req);
    });

    const meta: ProbedMediaMetadata = {
      durationSec: workerRes.durationSec,
      title: workerRes.title,
      artist: workerRes.artist,
      album: workerRes.album,
      albumArtist: workerRes.albumArtist,
      genre: workerRes.genre,
      year: workerRes.year,
      trackNumber: workerRes.trackNumber,
      discNumber: workerRes.discNumber,
      comment: workerRes.comment,
      embeddedLyrics: workerRes.embeddedLyrics,
      bitrate: workerRes.bitrate,
      sampleRate: workerRes.sampleRate,
      channels: workerRes.channels,
      codec: workerRes.codec,
      textPreview: workerRes.textPreview,
      metadataStatus: workerRes.metadataStatus ?? (workerRes.timedOut ? 'timed-out' : undefined),
    };

    if (workerRes.pictureBytes && workerRes.pictureBytes.length > 0) {
      meta.coverUrl = await encodeArtworkBlobToThumbnail(workerRes.pictureBytes, workerRes.pictureMime);
    }

    if (!meta.coverUrl && category === 'music' && isLikelyMp4Container(fileName, file.type)) {
      const mp4Cover = await extractMp4CovrPicture(file);
      if (mp4Cover) {
        meta.coverUrl = await encodeArtworkBlobToThumbnail(mp4Cover.data, mp4Cover.format);
      }
    }

    if (category === 'video' || (category === 'music' && meta.durationSec <= 0)) {
      const htmlProbe = await probeHtmlMediaElement(file, category);
      if (meta.durationSec <= 0 && htmlProbe.durationSec > 0) meta.durationSec = htmlProbe.durationSec;
      if (!meta.resolution && htmlProbe.resolution) meta.resolution = htmlProbe.resolution;
      if (!meta.coverUrl && htmlProbe.coverUrl) meta.coverUrl = htmlProbe.coverUrl;
    }

    return { metadata: meta, sha256: workerRes.sha256 };
  }

  const metadata = await probeMediaMetadata(file, category, fileName);
  return { metadata };
}
