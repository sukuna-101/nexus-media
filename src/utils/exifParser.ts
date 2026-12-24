export interface ParsedExifInfo {
  make?: string;
  model?: string;
  dateTimeOriginal?: string;
  exposureTime?: string;
  fNumber?: string;
  iso?: number;
  focalLength?: string;
  orientation?: number;
  gpsLat?: number;
  gpsLon?: number;
}

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  const end = Math.min(view.byteLength, offset + length);
  for (let i = offset; i < end; i++) {
    const ch = view.getUint8(i);
    if (ch === 0) break;
    if (ch >= 32 && ch <= 126) out += String.fromCharCode(ch);
  }
  return out.trim();
}

function readRational(view: DataView, offset: number, littleEndian: boolean): number | null {
  if (offset + 8 > view.byteLength) return null;
  const num = view.getUint32(offset, littleEndian);
  const den = view.getUint32(offset + 4, littleEndian);
  if (!den) return null;
  return num / den;
}

function readSignedRational(view: DataView, offset: number, littleEndian: boolean): number | null {
  if (offset + 8 > view.byteLength) return null;
  const num = view.getInt32(offset, littleEndian);
  const den = view.getInt32(offset + 4, littleEndian);
  if (!den) return null;
  return num / den;
}

function readIfdValueOffset(
  view: DataView,
  entryOffset: number,
  type: number,
  count: number,
  tiffStart: number,
  littleEndian: boolean
): number {
  const typeSize = type === 1 || type === 2 || type === 7 ? 1 : type === 3 ? 2 : type === 4 || type === 9 ? 4 : 8;
  const totalSize = typeSize * count;
  if (totalSize <= 4) return entryOffset + 8;
  const rel = view.getUint32(entryOffset + 8, littleEndian);
  return tiffStart + rel;
}

function dmsToDecimal(d: number, m: number, s: number, ref: string): number {
  const val = d + m / 60 + s / 3600;
  return ref === 'S' || ref === 'W' ? -val : val;
}

/**
 * Pure-TS JPEG EXIF (APP1 TIFF IFD0 / ExifIFD / GPSInfoIFD) parser.
 * Safely skips non-JPEG files or files without APP1 EXIF headers.
 */
export function parseExifFromBuffer(buffer: ArrayBuffer): ParsedExifInfo | null {
  if (buffer.byteLength < 14) return null;
  const view = new DataView(buffer);
  if (view.getUint16(0, false) !== 0xffd8) return null; // Not JPEG

  let offset = 2;
  let tiffStart = -1;
  while (offset + 4 <= view.byteLength) {
    const marker = view.getUint16(offset, false);
    if (marker === 0xffda || marker === 0xffd9) break; // SOS or EOI
    if ((marker & 0xff00) !== 0xff00) break;
    const segLen = view.getUint16(offset + 2, false);
    if (segLen < 2 || offset + 2 + segLen > view.byteLength) break;

    if (marker === 0xffe1 && segLen >= 8) {
      const header = readAscii(view, offset + 4, 6);
      if (header === 'Exif') {
        tiffStart = offset + 10;
        break;
      }
    }
    offset += 2 + segLen;
  }

  if (tiffStart < 0 || tiffStart + 8 > view.byteLength) return null;
  const endianTag = view.getUint16(tiffStart, false);
  const littleEndian = endianTag === 0x4949;
  if (!littleEndian && endianTag !== 0x4d4d) return null;
  if (view.getUint16(tiffStart + 2, littleEndian) !== 42) return null;

  const firstIfdRel = view.getUint32(tiffStart + 4, littleEndian);
  const ifd0Offset = tiffStart + firstIfdRel;
  if (ifd0Offset + 2 > view.byteLength) return null;

  const result: ParsedExifInfo = {};
  let exifIfdOffset = 0;
  let gpsIfdOffset = 0;

  const parseIfd = (ifdOff: number, handler: (tag: number, type: number, count: number, valOff: number) => void) => {
    if (ifdOff <= 0 || ifdOff + 2 > view.byteLength) return;
    const numEntries = view.getUint16(ifdOff, littleEndian);
    for (let i = 0; i < numEntries; i++) {
      const entryOff = ifdOff + 2 + i * 12;
      if (entryOff + 12 > view.byteLength) break;
      const tag = view.getUint16(entryOff, littleEndian);
      const type = view.getUint16(entryOff + 2, littleEndian);
      const count = view.getUint32(entryOff + 4, littleEndian);
      const valOff = readIfdValueOffset(view, entryOff, type, count, tiffStart, littleEndian);
      handler(tag, type, count, valOff);
    }
  };

  parseIfd(ifd0Offset, (tag, type, count, valOff) => {
    if (tag === 0x010f && type === 2) result.make = readAscii(view, valOff, count);
    else if (tag === 0x0110 && type === 2) result.model = readAscii(view, valOff, count);
    else if (tag === 0x0112 && type === 3 && valOff + 2 <= view.byteLength) {
      result.orientation = view.getUint16(valOff, littleEndian);
    } else if (tag === 0x8769 && valOff + 4 <= view.byteLength) {
      exifIfdOffset = tiffStart + view.getUint32(valOff, littleEndian);
    } else if (tag === 0x8825 && valOff + 4 <= view.byteLength) {
      gpsIfdOffset = tiffStart + view.getUint32(valOff, littleEndian);
    }
  });

  if (exifIfdOffset > 0) {
    parseIfd(exifIfdOffset, (tag, type, count, valOff) => {
      if (tag === 0x9003 && type === 2) {
        result.dateTimeOriginal = readAscii(view, valOff, count);
      } else if (tag === 0x829a && type === 5) {
        const exp = readRational(view, valOff, littleEndian);
        if (exp && exp > 0) {
          result.exposureTime = exp >= 1 ? `${exp.toFixed(1)}s` : `1/${Math.round(1 / exp)}s`;
        }
      } else if (tag === 0x829d && type === 5) {
        const f = readRational(view, valOff, littleEndian);
        if (f && f > 0) result.fNumber = `f/${f.toFixed(1)}`;
      } else if ((tag === 0x8827 || tag === 0x8833) && (type === 3 || type === 4)) {
        if (type === 3 && valOff + 2 <= view.byteLength) result.iso = view.getUint16(valOff, littleEndian);
        else if (type === 4 && valOff + 4 <= view.byteLength) result.iso = view.getUint32(valOff, littleEndian);
      } else if (tag === 0x920a && type === 5) {
        const fl = readRational(view, valOff, littleEndian);
        if (fl && fl > 0) result.focalLength = `${Math.round(fl)}mm`;
      } else if (tag === 0x920a && type === 10) {
        const fl = readSignedRational(view, valOff, littleEndian);
        if (fl && fl > 0) result.focalLength = `${Math.round(fl)}mm`;
      }
    });
  }

  if (gpsIfdOffset > 0) {
    let latRef = 'N';
    let lonRef = 'E';
    let latVals: number[] | null = null;
    let lonVals: number[] | null = null;

    parseIfd(gpsIfdOffset, (tag, type, count, valOff) => {
      if (tag === 0x0001 && type === 2) latRef = readAscii(view, valOff, count) || 'N';
      else if (tag === 0x0003 && type === 2) lonRef = readAscii(view, valOff, count) || 'E';
      else if (tag === 0x0002 && type === 5 && count >= 3) {
        const d = readRational(view, valOff, littleEndian);
        const m = readRational(view, valOff + 8, littleEndian);
        const s = readRational(view, valOff + 16, littleEndian);
        if (d !== null && m !== null && s !== null) latVals = [d, m, s];
      } else if (tag === 0x0004 && type === 5 && count >= 3) {
        const d = readRational(view, valOff, littleEndian);
        const m = readRational(view, valOff + 8, littleEndian);
        const s = readRational(view, valOff + 16, littleEndian);
        if (d !== null && m !== null && s !== null) lonVals = [d, m, s];
      }
    });

    if (latVals && lonVals) {
      result.gpsLat = Number(dmsToDecimal(latVals[0], latVals[1], latVals[2], latRef).toFixed(5));
      result.gpsLon = Number(dmsToDecimal(lonVals[0], lonVals[1], lonVals[2], lonRef).toFixed(5));
    }
  }

  if (Object.keys(result).length === 0) return null;
  return result;
}
