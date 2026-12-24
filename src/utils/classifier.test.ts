import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSmartCollections,
  checkPlaybackCompatibility,
  classifyFile,
  detectFileSignature,
  diffWatchedFolderFiles,
  findDuplicate,
  formatBytes,
  formatDuration,
  formatSpeedAndEta,
  getFormatCompatibilityMatrix,
  getNextTrackIndex,
  isSvgFile,
  parseMediaFilename,
  parseSubtitles,
  sanitizeFilename,
  sanitizeSvgMarkup,
  validateDownloadUrl,
} from './classifier';
import type { MediaItem } from '../types/media';

test('classifyFile categorizes audio, video, image, document, archive, and other accurately', () => {
  assert.equal(classifyFile('After Dark.mp3', 'audio/mpeg'), 'music');
  assert.equal(classifyFile('symphony.flac'), 'music');
  assert.equal(classifyFile('clip.webm', 'video/webm'), 'video');
  assert.equal(classifyFile('movie.mkv'), 'video');
  assert.equal(classifyFile('cover.png', 'image/png'), 'image');
  assert.equal(classifyFile('photo.heic'), 'image');
  assert.equal(classifyFile('manual.pdf', 'application/pdf'), 'document');
  assert.equal(classifyFile('report.xlsx'), 'document');
  assert.equal(classifyFile('bundle.zip'), 'archive');
  assert.equal(classifyFile('unknown.bin'), 'other');
});

test('detectFileSignature & classifyFile inspect real magic bytes even without file extensions', () => {
  const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const pdfHeader = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
  const flacHeader = new Uint8Array([0x66, 0x4c, 0x61, 0x43, 0x00, 0x00, 0x00, 0x22]);
  const zipHeader = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
  const mp4Header = new Uint8Array([0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);

  assert.equal(detectFileSignature(pngHeader).ext, 'png');
  assert.equal(classifyFile('arquivo_sem_extensao', '', pngHeader), 'image');
  assert.equal(classifyFile('documento_sem_extensao', '', pdfHeader), 'document');
  assert.equal(classifyFile('faixa_sem_extensao', '', flacHeader), 'music');
  assert.equal(classifyFile('compactado_sem_extensao', '', zipHeader), 'archive');
  assert.equal(classifyFile('livro.epub', '', zipHeader), 'document');
  assert.equal(classifyFile('video_sem_extensao', '', mp4Header), 'video');
});

test('checkPlaybackCompatibility identifies native, limited, and unsupported safely including Office docs', () => {
  assert.equal(checkPlaybackCompatibility('song.mp3').compatibility, 'native');
  assert.equal(checkPlaybackCompatibility('video.mkv').compatibility, 'limited');
  assert.equal(checkPlaybackCompatibility('archive.zip').compatibility, 'unsupported');
  assert.equal(checkPlaybackCompatibility('planilha.xlsx').compatibility, 'unsupported');
});

test('parseMediaFilename extracts artist, album, and title when dash separator is present', () => {
  assert.deepEqual(parseMediaFilename('Mr.Kitty - After Dark.mp3'), {
    artist: 'Mr.Kitty',
    title: 'After Dark',
  });
  assert.deepEqual(parseMediaFilename('Debussy - Suite Bergamasque - Clair de Lune.wav'), {
    artist: 'Debussy',
    album: 'Suite Bergamasque',
    title: 'Clair de Lune',
  });
  assert.deepEqual(parseMediaFilename('Mr.Kitty - After Dark.mp3', false), {
    artist: 'Artista Desconhecido',
    title: 'Mr.Kitty - After Dark',
  });
});

test('validateDownloadUrl rejects dangerous schemes and invalid URLs', () => {
  assert.equal(validateDownloadUrl('').valid, false);
  assert.equal(validateDownloadUrl('javascript:alert(1)').valid, false);
  assert.equal(validateDownloadUrl('file:///etc/passwd').valid, false);
  assert.equal(validateDownloadUrl('https://example.com/audio.mp3').valid, true);
});

test('sanitizeFilename strips unsafe path and control characters', () => {
  assert.equal(sanitizeFilename('../../etc/passwd?test=1'), 'etc_passwd_test=1');
  assert.equal(sanitizeFilename('After Dark: Live.mp3'), 'After Dark_ Live.mp3');
});

test('findDuplicate distinguishes identical, same-content-renamed, same-name-different-content, and possible-duplicate', () => {
  const existing: MediaItem[] = [
    {
      id: 'm1',
      title: 'After Dark',
      artist: 'Mr.Kitty',
      album: 'Time',
      category: 'music',
      format: 'WAV',
      mimeType: 'audio/wav',
      sizeBytes: 2048,
      durationSec: 180,
      favorite: false,
      playCount: 1,
      lastPositionSec: 0,
      addedAt: 1000,
      sha256: 'abc123',
      source: 'library',
      compatibility: 'native',
      technical: { format: 'WAV' },
    },
  ];

  const identical = findDuplicate(
    { fileName: 'Mr.Kitty - After Dark.wav', sizeBytes: 2048, sha256: 'abc123' },
    existing
  );
  assert.equal(identical?.reason, 'identical');

  const renamedSameHash = findDuplicate(
    { fileName: 'copy.wav', sizeBytes: 2048, sha256: 'abc123' },
    existing
  );
  assert.equal(renamedSameHash?.reason, 'same-content-renamed');

  const sameNameDiffHash = findDuplicate(
    { fileName: 'After Dark.wav', sizeBytes: 4096, sha256: 'def456' },
    existing
  );
  assert.equal(sameNameDiffHash?.reason, 'same-name-different-content');

  const possibleNoHash = findDuplicate(
    { fileName: 'Mr.Kitty - After Dark.wav', sizeBytes: 2048 },
    existing
  );
  assert.equal(possibleNoHash?.reason, 'possible-duplicate');

  const unique = findDuplicate(
    { fileName: 'New Track.wav', sizeBytes: 4096, sha256: 'xyz999' },
    existing
  );
  assert.equal(unique, undefined);
});

test('formatDuration, formatBytes, and formatSpeedAndEta format values consistently', () => {
  assert.equal(formatDuration(84), '1:24');
  assert.equal(formatDuration(3661), '1:01:01');
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatSpeedAndEta(1024 * 512, 12), '512 KB/s · ~0:12');
});

test('buildSmartCollections computes smart groups including large files and recent videos/docs', () => {
  const items: MediaItem[] = [
    {
      id: '1',
      title: 'A',
      artist: 'X',
      album: 'Alb',
      category: 'music',
      format: 'MP3',
      mimeType: 'audio/mp3',
      sizeBytes: 100,
      durationSec: 60,
      favorite: true,
      playCount: 5,
      lastPositionSec: 0,
      addedAt: 200,
      source: 'library',
      compatibility: 'native',
      technical: { format: 'MP3' },
    },
    {
      id: '2',
      title: 'B',
      artist: 'Y',
      album: 'Alb',
      category: 'other',
      format: 'DAT',
      mimeType: 'application/octet-stream',
      sizeBytes: 25 * 1024 * 1024,
      durationSec: 0,
      favorite: false,
      playCount: 0,
      lastPositionSec: 0,
      addedAt: 300,
      source: 'upload',
      compatibility: 'limited',
      technical: { format: 'DAT' },
    },
  ];

  const smart = buildSmartCollections(items);
  assert.equal(smart.favorites.length, 1);
  assert.equal(smart.mostPlayed[0].id, '1');
  assert.equal(smart.neverPlayed.length, 1);
  assert.equal(smart.missingCover.length, 1);
  assert.equal(smart.unclassified.length, 1);
  assert.equal(smart.largeFiles.length, 1);
  assert.equal(smart.incompleteAlbums.length, 1);
});

test('getNextTrackIndex handles repeat, sequential, and shuffle transitions', () => {
  assert.equal(getNextTrackIndex(0, 3, false, 'off'), 1);
  assert.equal(getNextTrackIndex(2, 3, false, 'off'), -1);
  assert.equal(getNextTrackIndex(2, 3, false, 'all'), 0);
  assert.equal(getNextTrackIndex(1, 3, false, 'one'), 1);
  assert.equal(getNextTrackIndex(0, 3, true, 'off', () => 0), 1);
});

test('parseSubtitles parses SRT and WebVTT cues cleanly', () => {
  const srt = `1\n00:00:01,500 --> 00:00:04,000\nPrimeira linha\n\n2\n00:00:05,000 --> 00:00:08,250\nSegunda linha`;
  const cues = parseSubtitles(srt);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].startSec, 1.5);
  assert.equal(cues[0].endSec, 4);
  assert.equal(cues[0].text, 'Primeira linha');
});

test('detectFileSignature supports AIFF, WMA, APE, TIFF, RTF, and MPEG-TS', () => {
  const aiff = new Uint8Array([0x46, 0x4f, 0x52, 0x4d, 0x00, 0x00, 0x00, 0x00, 0x41, 0x49, 0x46, 0x46]);
  const wma = new Uint8Array([0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66]);
  const ape = new Uint8Array([0x4d, 0x41, 0x43, 0x20, 0x00, 0x00]);
  const tiff = new Uint8Array([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00]);
  const rtf = new Uint8Array([0x7b, 0x5c, 0x72, 0x74, 0x66, 0x31]);
  const ts = new Uint8Array([0x47, 0x40, 0x00, 0x10]);

  assert.equal(detectFileSignature(aiff).ext, 'aiff');
  assert.equal(detectFileSignature(wma, 'track.wma').ext, 'wma');
  assert.equal(detectFileSignature(wma, 'clip.wmv').category, 'video');
  assert.equal(detectFileSignature(ape).ext, 'ape');
  assert.equal(detectFileSignature(tiff).ext, 'tiff');
  assert.equal(detectFileSignature(rtf).ext, 'rtf');
  assert.equal(detectFileSignature(ts, 'stream.ts').ext, 'ts');
});

test('sanitizeSvgMarkup strips scripts, event handlers, SMIL hrefs, srcdoc, @import, and javascript URIs', () => {
  const dirty = `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><style>@import url('https://evil.test/x.css'); rect { fill: #fff; }</style><script>evil()</script><foreignObject><div>x</div></foreignObject><animate attributeName="href" to="javascript:alert(9)"/><set attributeName="xlink:href" to="javascript:alert(8)"/><iframe srcdoc="<script>alert(7)</script>"></iframe><a href="javascript:alert(2)"><circle onclick="hack()" cx="10" cy="10" r="5"/></a></svg>`;
  const clean = sanitizeSvgMarkup(dirty);
  assert.equal(isSvgFile('icon.svg'), true);
  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('<foreignObject'), false);
  assert.equal(clean.includes('<animate'), false);
  assert.equal(clean.includes('<set'), false);
  assert.equal(clean.includes('<iframe'), false);
  assert.equal(clean.includes('srcdoc='), false);
  assert.equal(clean.includes('@import'), false);
  assert.equal(clean.includes('onload='), false);
  assert.equal(clean.includes('onclick='), false);
  assert.equal(clean.includes('javascript:'), false);
  assert.equal(clean.includes('<circle'), true);
});

test('getFormatCompatibilityMatrix and diffWatchedFolderFiles behave deterministically', () => {
  const matrix = getFormatCompatibilityMatrix();
  assert.ok(matrix.length >= 4);

  const existing: MediaItem[] = [
    {
      id: 'f1',
      title: 'Keep',
      artist: 'A',
      album: 'B',
      relativePath: 'Music/keep.mp3',
      category: 'music',
      format: 'MP3',
      mimeType: 'audio/mpeg',
      sizeBytes: 1000,
      fileLastModified: 5000,
      durationSec: 120,
      favorite: false,
      playCount: 0,
      lastPositionSec: 0,
      addedAt: 1000,
      source: 'folder',
      compatibility: 'native',
      technical: { format: 'MP3' },
      unavailable: true,
    },
    {
      id: 'f2',
      title: 'Removed',
      artist: 'A',
      album: 'B',
      relativePath: 'Music/gone.mp3',
      category: 'music',
      format: 'MP3',
      mimeType: 'audio/mpeg',
      sizeBytes: 2000,
      fileLastModified: 5000,
      durationSec: 120,
      favorite: false,
      playCount: 0,
      lastPositionSec: 0,
      addedAt: 1000,
      source: 'folder',
      compatibility: 'native',
      technical: { format: 'MP3' },
    },
  ];

  const diff = diffWatchedFolderFiles(
    [
      { fileName: 'keep.mp3', relativePath: 'Music/keep.mp3', sizeBytes: 1000, lastModified: 5000 },
      { fileName: 'new.flac', relativePath: 'Music/new.flac', sizeBytes: 4000, lastModified: 8000 },
    ],
    existing
  );

  assert.equal(diff.unchanged.length, 1);
  assert.deepEqual(diff.recoveredIds, ['f1']);
  assert.deepEqual(diff.toImport.map((t) => t.fileName), ['new.flac']);
  assert.deepEqual(diff.removedIds, ['f2']);
});

