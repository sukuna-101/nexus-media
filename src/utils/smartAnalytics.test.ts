import test from 'node:test';
import assert from 'node:assert/strict';
import { MediaItem } from '../types/media';
import { analyzeStorageAndCleanup, buildAnalyticsCsv, buildMemoriesDigest } from './smartAnalytics';

const mkItem = (overrides: Partial<MediaItem>): MediaItem => ({
  id: 'id',
  title: 'Track',
  artist: 'Artist',
  album: 'Album',
  category: 'music',
  format: 'MP3',
  mimeType: 'audio/mpeg',
  sizeBytes: 1000,
  durationSec: 120,
  favorite: false,
  playCount: 0,
  lastPositionSec: 0,
  addedAt: 1000,
  source: 'upload',
  compatibility: 'native',
  technical: { format: 'MP3' },
  ...overrides,
});

test('analyzeStorageAndCleanup detects duplicate groups by sha256 without overcounting original', () => {
  const items = [
    mkItem({ id: '1', title: 'A', sizeBytes: 5000, sha256: 'abc', addedAt: 100 }),
    mkItem({ id: '2', title: 'A copy', sizeBytes: 5000, sha256: 'abc', addedAt: 200 }),
    mkItem({ id: '3', title: 'Video', category: 'video', sizeBytes: 15000, sha256: 'xyz' }),
  ];
  const report = analyzeStorageAndCleanup(items);
  assert.equal(report.totalBytes, 25000);
  assert.equal(report.duplicateGroups.length, 1);
  assert.equal(report.totalReclaimableDuplicateBytes, 5000);
  assert.equal(report.byCategory.video.count, 1);
});

test('buildMemoriesDigest excludes isSeed demo tracks and calculates real listening metrics, 24h heatmap, milestones & CSV', () => {
  const now = new Date('2026-12-12T15:00:00Z').getTime();
  const items = [
    mkItem({ id: 'seed-1', title: 'Demo Song', artist: 'Demo Artist', playCount: 99, favorite: true, isSeed: true }),
    mkItem({ id: '1', title: 'Nocturne', artist: 'Chopin', playCount: 8, favorite: true, genre: 'Clássica' }),
    mkItem({ id: '2', title: 'Prelude', artist: 'Bach', playCount: 2, genre: 'Barroco' }),
  ];
  const digest = buildMemoriesDigest(
    items,
    [
      { id: 'h0', mediaId: 'seed-1', title: 'Demo Song', artist: 'Demo Artist', category: 'music', playedAt: now, durationListenedSec: 999, isSeed: true },
      { id: 'h1', mediaId: '1', title: 'Nocturne', artist: 'Chopin', category: 'music', playedAt: now, durationListenedSec: 240 },
      { id: 'h2', mediaId: '2', title: 'Prelude', artist: 'Bach', category: 'music', playedAt: now - 10 * 24 * 3600 * 1000, durationListenedSec: 180 },
    ],
    'all',
    now
  );
  assert.equal(digest.totalListenedSec, 420);
  assert.equal(digest.topArtist?.artist, 'Chopin');
  assert.equal(digest.topTrack?.title, 'Nocturne');
  assert.equal(digest.topTracksRanking.length, 2);
  assert.equal(digest.hourlyDistribution.length, 24);
  assert.equal(digest.milestoneCards.length, 4);
  assert.equal(digest.milestoneCards.find((m) => m.id === 'ms-first-play')?.achieved, true);
  assert.equal(digest.favoriteCount, 1);
  assert.equal(digest.seedItemsExcludedCount, 1);

  const storage = analyzeStorageAndCleanup(items.filter((i) => !i.isSeed));
  const csv = buildAnalyticsCsv(digest, storage);
  assert.ok(csv.includes('Top 10 Faixas'));
  assert.ok(csv.includes('Nocturne'));
  assert.ok(csv.includes('Mapa 24h'));

  const last7Days = buildMemoriesDigest(
    items,
    [
      { id: 'h1', mediaId: '1', title: 'Nocturne', artist: 'Chopin', category: 'music', playedAt: now, durationListenedSec: 240 },
      { id: 'h2', mediaId: '2', title: 'Prelude', artist: 'Bach', category: 'music', playedAt: now - 10 * 24 * 3600 * 1000, durationListenedSec: 180 },
    ],
    '7d',
    now
  );
  assert.equal(last7Days.totalTracksPlayed, 1);
  assert.equal(last7Days.totalListenedSec, 240);
  assert.equal(last7Days.discoveries.some((d) => d.id === '1'), true);
});
