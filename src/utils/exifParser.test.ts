import test from 'node:test';
import assert from 'node:assert/strict';
import { parseExifFromBuffer } from './exifParser';

function buildMinimalJpegWithExif(): ArrayBuffer {
  // Construct a small valid JPEG SOI + APP1 Exif (little-endian TIFF) with Make ("NEXUS"), Model ("CAM-1"), Orientation (6)
  const buf = new ArrayBuffer(128);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  // SOI
  view.setUint16(0, 0xffd8, false);
  // APP1 marker
  view.setUint16(2, 0xffe1, false);
  view.setUint16(4, 110, false); // segment length

  // "Exif\0\0"
  const exifHeader = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00];
  exifHeader.forEach((b, i) => view.setUint8(6 + i, b));

  const tiffStart = 12;
  // Little-endian "II", magic 42, IFD0 offset 8
  view.setUint16(tiffStart, 0x4949, false);
  view.setUint16(tiffStart + 2, 42, true);
  view.setUint32(tiffStart + 4, 8, true);

  const ifd0 = tiffStart + 8;
  view.setUint16(ifd0, 3, true); // 3 entries

  // Entry 0: Make (0x010f), type 2 (ASCII), count 6, offset to tiffStart + 50
  view.setUint16(ifd0 + 2, 0x010f, true);
  view.setUint16(ifd0 + 4, 2, true);
  view.setUint32(ifd0 + 6, 6, true);
  view.setUint32(ifd0 + 10, 50, true);

  // Entry 1: Model (0x0110), type 2 (ASCII), count 6, offset to tiffStart + 58
  view.setUint16(ifd0 + 14, 0x0110, true);
  view.setUint16(ifd0 + 16, 2, true);
  view.setUint32(ifd0 + 18, 6, true);
  view.setUint32(ifd0 + 22, 58, true);

  // Entry 2: Orientation (0x0112), type 3 (SHORT), count 1, inline value 6
  view.setUint16(ifd0 + 26, 0x0112, true);
  view.setUint16(ifd0 + 28, 3, true);
  view.setUint32(ifd0 + 30, 1, true);
  view.setUint16(ifd0 + 34, 6, true);

  // Write Make "NEXUS\0" at tiffStart + 50
  [0x4e, 0x45, 0x58, 0x55, 0x53, 0x00].forEach((b, i) => {
    bytes[tiffStart + 50 + i] = b;
  });
  // Write Model "CAM-1\0" at tiffStart + 58
  [0x43, 0x41, 0x4d, 0x2d, 0x31, 0x00].forEach((b, i) => {
    bytes[tiffStart + 58 + i] = b;
  });

  // EOI
  view.setUint16(114, 0xffd9, false);
  return buf;
}

test('parseExifFromBuffer parses valid JPEG APP1 TIFF IFD0 tags and rejects non-JPEG data', () => {
  const nonJpeg = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]).buffer;
  assert.equal(parseExifFromBuffer(nonJpeg), null);

  const exifBuf = buildMinimalJpegWithExif();
  const parsed = parseExifFromBuffer(exifBuf);
  assert.ok(parsed);
  assert.equal(parsed?.make, 'NEXUS');
  assert.equal(parsed?.model, 'CAM-1');
  assert.equal(parsed?.orientation, 6);
});
