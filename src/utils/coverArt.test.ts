import assert from 'node:assert/strict';
import test from 'node:test';
import type { MediaItem } from '../types/media';
import { classifyFile } from './classifier';
import {
  detectImageMimeFromBytes,
  isCoverCandidateMatch,
  resolveCoverArtPriority,
  selectFolderCoverCandidate,
} from './coverArt';
import { stripArtistChannelSuffix, stripQueryNoise } from './metadataLookup';
import { extractMp4CovrPicture } from './mp4CoverFallback';

function makeTrack(overrides: Partial<MediaItem> = {}): MediaItem {
  return {
    id: 't1',
    title: 'After Dark',
    artist: 'Mr.Kitty',
    album: 'Time',
    category: 'music',
    format: 'FLAC',
    mimeType: 'audio/flac',
    sizeBytes: 10_000_000,
    durationSec: 258,
    favorite: false,
    playCount: 0,
    lastPositionSec: 0,
    addedAt: Date.now(),
    source: 'folder',
    compatibility: 'native',
    technical: { format: 'FLAC' },
    ...overrides,
  };
}

test('resolveCoverArtPriority honors all 7 tiers and coverLockedByUser immutability', () => {
  const siblingLibrary = [
    makeTrack({
      id: 'sib',
      title: 'Track 1',
      album: 'Time',
      artist: 'Mr.Kitty',
      coverUrl: 'data:image/jpeg;base64,SIBLING',
    }),
  ];

  // Tier 2: Custom user locked cover always beats embedded, folder, sibling, external
  const locked = resolveCoverArtPriority({
    existingCoverUrl: 'data:image/png;base64,CUSTOM',
    existingCoverSource: 'custom',
    coverLockedByUser: true,
    embeddedCoverUrl: 'data:image/jpeg;base64,EMBEDDED',
    folderCoverUrl: 'data:image/jpeg;base64,FOLDER',
    album: 'Time',
    artist: 'Mr.Kitty',
    library: siblingLibrary,
    externalCoverUrl: 'https://coverartarchive.org/release/1/front-500',
  });
  assert.equal(locked.coverUrl, 'data:image/png;base64,CUSTOM');
  assert.equal(locked.coverSource, 'custom');
  assert.equal(locked.lockedByUser, true);

  // Tier 1: Embedded beats folder, sibling, external
  const embedded = resolveCoverArtPriority({
    embeddedCoverUrl: 'data:image/jpeg;base64,EMBEDDED',
    folderCoverUrl: 'data:image/jpeg;base64,FOLDER',
    album: 'Time',
    artist: 'Mr.Kitty',
    library: siblingLibrary,
    externalCoverUrl: 'https://coverartarchive.org/release/1/front-500',
  });
  assert.equal(embedded.coverSource, 'embedded');
  assert.equal(embedded.coverUrl, 'data:image/jpeg;base64,EMBEDDED');

  // Tier 3/4: Folder cover beats sibling and external
  const folder = resolveCoverArtPriority({
    folderCoverUrl: 'data:image/jpeg;base64,FOLDER',
    folderCoverSource: 'folder-cover',
    album: 'Time',
    artist: 'Mr.Kitty',
    library: siblingLibrary,
    externalCoverUrl: 'https://coverartarchive.org/release/1/front-500',
  });
  assert.equal(folder.coverSource, 'folder-cover');

  // Tier 5: Sibling album track in library beats external Cover Art Archive
  const sibling = resolveCoverArtPriority({
    album: 'Time',
    artist: 'Mr.Kitty',
    library: siblingLibrary,
    externalCoverUrl: 'https://coverartarchive.org/release/1/front-500',
  });
  assert.equal(sibling.coverSource, 'album-sibling');
  assert.equal(sibling.coverUrl, 'data:image/jpeg;base64,SIBLING');

  // Tier 6: External Cover Art Archive when no local artwork exists
  const external = resolveCoverArtPriority({
    album: 'Unknown Album',
    artist: 'Unknown Artist',
    library: [],
    externalCoverUrl: 'https://coverartarchive.org/release/1/front-500',
  });
  assert.equal(external.coverSource, 'cover-art-archive');

  // Tier 7: Undefined fallback when nothing resolves
  const none = resolveCoverArtPriority({
    album: 'Other',
    artist: 'Other',
    library: [],
  });
  assert.equal(none.coverUrl, undefined);
});

test('selectFolderCoverCandidate ranks cover.* > folder.* > front.* > sparse folder image', () => {
  const dir = 'Music/Mr.Kitty - Time';
  const candidates = [
    { fileName: 'back.jpg', relativePath: `${dir}/back.jpg` },
    { fileName: 'front.png', relativePath: `${dir}/front.png` },
    { fileName: 'folder.jpg', relativePath: `${dir}/folder.jpg` },
    { fileName: 'cover.webp', relativePath: `${dir}/cover.webp` },
    { fileName: 'other.jpg', relativePath: 'OtherAlbum/other.jpg' },
  ];

  const picked1 = selectFolderCoverCandidate(`${dir}/01 - After Dark.flac`, candidates);
  assert.equal(picked1?.candidate.fileName, 'cover.webp');
  assert.equal(picked1?.source, 'folder-cover');

  const picked2 = selectFolderCoverCandidate(
    `${dir}/01 - After Dark.flac`,
    candidates.filter((c) => c.fileName !== 'cover.webp')
  );
  assert.equal(picked2?.candidate.fileName, 'folder.jpg');
  assert.equal(picked2?.source, 'folder-image');

  const picked3 = selectFolderCoverCandidate(
    `${dir}/01 - After Dark.flac`,
    candidates.filter((c) => c.fileName !== 'cover.webp' && c.fileName !== 'folder.jpg')
  );
  assert.equal(picked3?.candidate.fileName, 'front.png');

  // Unrelated multi-photo directory (>4 generic images) should NOT randomly pick an unrelated photo
  const noisyPhotos = Array.from({ length: 6 }, (_, i) => ({
    fileName: `DSC_${i}.jpg`,
    relativePath: `Downloads/DSC_${i}.jpg`,
  }));
  assert.equal(selectFolderCoverCandidate('Downloads/track.mp3', noisyPhotos), undefined);
});

test('isCoverCandidateMatch validates similarity and rejects generic tags', () => {
  assert.equal(
    isCoverCandidateMatch({
      queryArtist: 'Artista Desconhecido',
      queryAlbum: 'Time',
      candidateArtist: 'Mr.Kitty',
      candidateAlbum: 'Time',
    }),
    false
  );
  assert.equal(
    isCoverCandidateMatch({
      queryArtist: 'Mr.Kitty',
      queryAlbum: 'Time',
      candidateArtist: 'Mr.Kitty',
      candidateAlbum: 'Time',
    }),
    true
  );
  assert.equal(
    isCoverCandidateMatch({
      queryArtist: 'Mr.Kitty',
      queryAlbum: 'Time',
      candidateArtist: 'Totally Different Band',
      candidateAlbum: 'Unrelated Album',
    }),
    false
  );
});

test('detectImageMimeFromBytes identifies magic bytes and normalizes image/jpg', () => {
  const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const webpBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);

  assert.equal(detectImageMimeFromBytes(jpegBytes, 'image/jpg'), 'image/jpeg');
  assert.equal(detectImageMimeFromBytes(pngBytes, 'image/jpeg'), 'image/png');
  assert.equal(detectImageMimeFromBytes(webpBytes, ''), 'image/webp');
  assert.equal(detectImageMimeFromBytes(new Uint8Array([1, 2, 3]), 'image/jpg'), 'image/jpeg');
});

test('stripQueryNoise removes video/lyric/feat tags while keeping core title', () => {
  assert.equal(stripQueryNoise('After Dark (Official Video)'), 'After Dark');
  assert.equal(stripQueryNoise('Blinding Lights [Lyrics] (HD)'), 'Blinding Lights');
  assert.equal(stripQueryNoise('Song Title feat. Guest Artist'), 'Song Title');
});

test('stripArtistChannelSuffix strips YouTube Topic/VEVO/Official channel labels', () => {
  assert.equal(stripArtistChannelSuffix('Mr.Kitty - Topic'), 'Mr.Kitty');
  assert.equal(stripArtistChannelSuffix('Mareux Official'), 'Mareux');
  assert.equal(stripArtistChannelSuffix('Daft Punk VEVO'), 'Daft Punk');
});

test('classifyFile treats .m4a files with generic ftyp isom/mp42 headers as music', () => {
  const isomHeader = new Uint8Array([0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
  const mp42Header = new Uint8Array([0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);
  assert.equal(classifyFile('track.m4a', '', isomHeader), 'music');
  assert.equal(classifyFile('downloaded.m4a', 'video/mp4', mp42Header), 'music');
  assert.equal(classifyFile('movie.mp4', '', isomHeader), 'video');
});

function mp4Box(type: string, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + payload.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, out.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(payload, 8);
  return out;
}

function concatBytes(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const buffer = new ArrayBuffer(total);
  const out = new Uint8Array(buffer);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

test('extractMp4CovrPicture recovers type-0 JPEG and WebP covers skipped by music-metadata', async () => {
  const fakeJpeg = new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0xff, 0xd9,
  ]);
  // Data box with type=0 (implicit/raw binary) and locale=0
  const dataHeaderType0 = new Uint8Array(8);
  const dataBox = mp4Box('data', concatBytes(dataHeaderType0, fakeJpeg));
  const covrBox = mp4Box('covr', dataBox);
  const ilstBox = mp4Box('ilst', covrBox);
  const metaFullBox = mp4Box('meta', concatBytes(new Uint8Array(4), ilstBox));
  const udtaBox = mp4Box('udta', metaFullBox);
  const moovBox = mp4Box('moov', udtaBox);
  const ftypBox = mp4Box('ftyp', new Uint8Array([0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0]));
  const mdatBox = mp4Box('mdat', new Uint8Array(32));

  const m4aBlob = new Blob([concatBytes(ftypBox, mdatBox, moovBox)], { type: 'audio/mp4' });
  const extracted = await extractMp4CovrPicture(m4aBlob);
  assert.ok(extracted);
  assert.equal(extracted.format, 'image/jpeg');
  assert.equal(extracted.data.length, fakeJpeg.length);
  assert.equal(extracted.data[0], 0xff);

  // Also test moov -> meta (without udta) containing WebP bytes
  const fakeWebp = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x20, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20, 0, 0, 0, 0,
  ]);
  const webpDataBox = mp4Box('data', concatBytes(new Uint8Array(8), fakeWebp));
  const webpMoov = mp4Box('moov', mp4Box('meta', concatBytes(new Uint8Array(4), mp4Box('ilst', mp4Box('covr', webpDataBox)))));
  const webpBlob = new Blob([concatBytes(ftypBox, webpMoov)], { type: 'audio/mp4' });
  const extractedWebp = await extractMp4CovrPicture(webpBlob);
  assert.ok(extractedWebp);
  assert.equal(extractedWebp.format, 'image/webp');
});
