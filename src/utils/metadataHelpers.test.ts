import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanMetadataText,
  isGenericAlbumName,
  findMatchingAlbumCover,
  computeEqFrequencyCurvePoints,
} from './metadataHelpers';
import { MediaItem } from '../types/media';

function makeTrack(partial: Partial<MediaItem>): MediaItem {
  return {
    id: 't1',
    title: 'Faixa',
    artist: 'Artista',
    album: 'Álbum',
    category: 'music',
    format: 'MP3',
    mimeType: 'audio/mpeg',
    sizeBytes: 1024,
    durationSec: 180,
    favorite: false,
    playCount: 0,
    lastPositionSec: 0,
    addedAt: 1000,
    source: 'upload',
    compatibility: 'native',
    technical: { format: 'MP3' },
    ...partial,
  };
}

test('cleanMetadataText trims NUL bytes and whitespace', () => {
  assert.equal(cleanMetadataText('  After Dark\u0000  '), 'After Dark');
  assert.equal(cleanMetadataText('   '), undefined);
  assert.equal(cleanMetadataText(null), undefined);
});

test('isGenericAlbumName identifies placeholders accurately', () => {
  assert.equal(isGenericAlbumName('Importados'), true);
  assert.equal(isGenericAlbumName('Álbum Desconhecido'), true);
  assert.equal(isGenericAlbumName('Unknown Album'), true);
  assert.equal(isGenericAlbumName(''), true);
  assert.equal(isGenericAlbumName('Moonlight Echoes'), false);
});

test('findMatchingAlbumCover enforces strict album + artist match and skips generic albums', () => {
  const lib: MediaItem[] = [
    makeTrack({ id: 'a1', album: 'Importados', artist: 'Band A', coverUrl: 'data:image/png;base64,GENERIC' }),
    makeTrack({ id: 'a2', album: 'Midnight Dreams', artist: 'Luna Vale', albumArtist: 'Luna Vale', coverUrl: 'data:image/png;base64,REALCOVER' }),
    makeTrack({ id: 'a3', album: 'Midnight Dreams', artist: 'Other Artist', coverUrl: 'data:image/png;base64,OTHER' }),
  ];

  // Should never match generic album name
  assert.equal(findMatchingAlbumCover({ album: 'Importados', artist: 'Band A' }, lib), undefined);

  // Should never match when artist is generic
  assert.equal(findMatchingAlbumCover({ album: 'Midnight Dreams', artist: 'Artista Desconhecido' }, lib), undefined);

  // Strict match returns real album artwork
  assert.equal(
    findMatchingAlbumCover({ album: 'midnight dreams', artist: 'Luna Vale' }, lib),
    'data:image/png;base64,REALCOVER'
  );

  // Album artist match works cleanly
  assert.equal(
    findMatchingAlbumCover({ album: 'Midnight Dreams', artist: 'Luna Vale feat. Guest', albumArtist: 'Luna Vale' }, lib),
    'data:image/png;base64,REALCOVER'
  );

  // Exclude self ID when reprocessing
  assert.equal(findMatchingAlbumCover({ album: 'Midnight Dreams', artist: 'Luna Vale' }, lib, 'a2'), undefined);
});

test('computeEqFrequencyCurvePoints responds to band gains, preamp, bass boost and loudness', () => {
  const freqs = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  const flatGains = Array(10).fill(0);

  const flatPts = computeEqFrequencyCurvePoints(freqs, flatGains, 0, false, false, 16);
  assert.equal(flatPts.length, 16);
  assert.ok(flatPts.every((p) => p.db === 0));

  const bassBoosted = computeEqFrequencyCurvePoints(freqs, flatGains, 2, true, false, 16);
  assert.ok(bassBoosted[0].db > 4, 'Low frequencies should rise with preamp + bass boost');
  assert.ok(bassBoosted[15].db < bassBoosted[0].db, 'High frequencies should not get bass boost shelf');

  const loudSmile = computeEqFrequencyCurvePoints(freqs, flatGains, 0, false, true, 16);
  assert.ok(loudSmile[0].db > 1.5 && loudSmile[15].db > 1.5, 'Loudness lifts both sub and treble extremes');
});
