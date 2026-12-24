import { detectImageMimeFromBytes } from './coverArt';

export interface ExtractedMp4Cover {
  data: Uint8Array;
  format: string;
}

interface Mp4BoxHeader {
  type: string;
  contentStart: number;
  end: number;
}

const MP4_AUDIO_EXT_REGEX = /\.(m4a|m4b|m4p|alac|mp4|aac)$/i;

export function isLikelyMp4Container(fileName: string, mimeType = ''): boolean {
  if (MP4_AUDIO_EXT_REGEX.test(fileName)) return true;
  const m = mimeType.toLowerCase();
  return m.includes('mp4') || m.includes('m4a') || m.includes('aac');
}

function readFourCc(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3)
  );
}

async function readRange(blob: Blob, start: number, length: number): Promise<Uint8Array> {
  const safeStart = Math.max(0, start);
  const safeEnd = Math.min(blob.size, safeStart + Math.max(0, length));
  if (safeEnd <= safeStart) return new Uint8Array(0);
  const buf = await blob.slice(safeStart, safeEnd).arrayBuffer();
  return new Uint8Array(buf);
}

async function readBoxHeader(blob: Blob, offset: number, limit: number): Promise<Mp4BoxHeader | null> {
  if (offset + 8 > limit) return null;
  const hdr = await readRange(blob, offset, 16);
  if (hdr.length < 8) return null;
  const view = new DataView(hdr.buffer, hdr.byteOffset, hdr.byteLength);
  const size32 = view.getUint32(0, false);
  const type = readFourCc(view, 4);

  if (size32 === 1) {
    if (hdr.length < 16 || offset + 16 > limit) return null;
    const hi = view.getUint32(8, false);
    const lo = view.getUint32(12, false);
    const size64 = hi * 0x100000000 + lo;
    if (size64 < 16) return null;
    return {
      type,
      contentStart: offset + 16,
      end: Math.min(limit, offset + size64),
    };
  }

  if (size32 === 0) {
    return {
      type,
      contentStart: offset + 8,
      end: limit,
    };
  }

  if (size32 < 8) return null;
  return {
    type,
    contentStart: offset + 8,
    end: Math.min(limit, offset + size32),
  };
}

function hasValidImageMagic(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  // JPEG
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true;
  // PNG
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return true;
  // GIF
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return true;
  // WebP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return true;
  }
  // BMP
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return true;
  return false;
}

const MAX_MOOV_BYTES = 16 * 1024 * 1024;
const MAX_COVER_BYTES = 12 * 1024 * 1024;

function parseDataBoxesInsideCovr(covrPayload: Uint8Array): ExtractedMp4Cover | undefined {
  let offset = 0;
  const view = new DataView(covrPayload.buffer, covrPayload.byteOffset, covrPayload.byteLength);

  while (offset + 8 <= covrPayload.length) {
    const size = view.getUint32(offset, false);
    const type = readFourCc(view, offset + 4);
    if (size < 8 || offset + size > covrPayload.length) break;

    if (type === 'data' && size > 16) {
      const dataType = view.getUint32(offset + 8, false) & 0x00ffffff;
      const imageOffset = offset + 16;
      const imageLen = size - 16;
      if (imageLen >= 16 && imageLen <= MAX_COVER_BYTES) {
        const bytes = covrPayload.slice(imageOffset, imageOffset + imageLen);
        if (hasValidImageMagic(bytes)) {
          const hint =
            dataType === 14
              ? 'image/png'
              : dataType === 13
              ? 'image/jpeg'
              : dataType === 27
              ? 'image/bmp'
              : undefined;
          return {
            data: bytes,
            format: detectImageMimeFromBytes(bytes, hint),
          };
        }
      }
    }
    offset += size;
  }

  return undefined;
}

function scanIlstForCovr(buf: Uint8Array, start: number, end: number): ExtractedMp4Cover | undefined {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let offset = start;
  while (offset + 8 <= end) {
    const size = view.getUint32(offset, false);
    const type = readFourCc(view, offset + 4);
    if (size < 8 || offset + size > end) break;
    if (type === 'covr') {
      const found = parseDataBoxesInsideCovr(buf.subarray(offset + 8, offset + size));
      if (found) return found;
    }
    offset += size;
  }
  return undefined;
}

function scanMetaForCovr(buf: Uint8Array, contentStart: number, end: number): ExtractedMp4Cover | undefined {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  // ISO BMFF `meta` is normally a FullBox (4-byte version/flags header), though some writers omit it
  const candidateStarts = [contentStart + 4, contentStart];
  for (const start of candidateStarts) {
    let offset = start;
    while (offset + 8 <= end) {
      const size = view.getUint32(offset, false);
      const type = readFourCc(view, offset + 4);
      if (size < 8 || offset + size > end) break;
      if (type === 'ilst') {
        const found = scanIlstForCovr(buf, offset + 8, offset + size);
        if (found) return found;
      }
      offset += size;
    }
  }
  return undefined;
}

function scanContainerForCovr(buf: Uint8Array, start: number, end: number, depth = 0): ExtractedMp4Cover | undefined {
  if (depth > 4) return undefined;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let offset = start;
  while (offset + 8 <= end) {
    const size = view.getUint32(offset, false);
    const type = readFourCc(view, offset + 4);
    if (size < 8 || offset + size > end) break;

    const childStart = offset + 8;
    const childEnd = offset + size;

    if (type === 'meta') {
      const found = scanMetaForCovr(buf, childStart, childEnd);
      if (found) return found;
    } else if (type === 'udta' || type === 'moov') {
      const found = scanContainerForCovr(buf, childStart, childEnd, depth + 1);
      if (found) return found;
    } else if (type === 'ilst') {
      const found = scanIlstForCovr(buf, childStart, childEnd);
      if (found) return found;
    } else if (type === 'covr') {
      const found = parseDataBoxesInsideCovr(buf.subarray(childStart, childEnd));
      if (found) return found;
    }

    offset += size;
  }
  return undefined;
}

/**
 * Fallback binary extractor for embedded MP4/M4A artwork (`covr` -> `data` atom).
 * Recovers covers that `music-metadata` skips when the atom data-type flag is `0` (raw/implicit),
 * `27` (BMP), WebP, or written under a non-standard `meta` hierarchy.
 * Skips `mdat` audio payloads completely via `blob.slice()`.
 */
export async function extractMp4CovrPicture(blob: Blob): Promise<ExtractedMp4Cover | undefined> {
  if (!blob || blob.size < 32) return undefined;
  try {
    let offset = 0;
    let boxesVisited = 0;
    while (offset + 8 <= blob.size && boxesVisited < 64) {
      const box = await readBoxHeader(blob, offset, blob.size);
      if (!box || box.end <= offset) break;
      boxesVisited += 1;

      if (box.type === 'moov') {
        const moovLen = box.end - box.contentStart;
        if (moovLen > 0 && moovLen <= MAX_MOOV_BYTES) {
          const moovBytes = await readRange(blob, box.contentStart, moovLen);
          const found = scanContainerForCovr(moovBytes, 0, moovBytes.length, 0);
          if (found) return found;
        }
      }

      offset = box.end;
    }
  } catch {
    return undefined;
  }
  return undefined;
}
