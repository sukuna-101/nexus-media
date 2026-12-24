import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOnboardingChecklist,
  computeStorageHealth,
  pickAutoDjNextTrack,
} from './onboardingAndUx';
import { HistoryEntry, MediaItem } from '../types/media';

function makeTrack(id: string, overrides: Partial<MediaItem> = {}): MediaItem {
  return {
    id,
    title: `Track ${id}`,
    artist: 'Artist A',
    album: 'Album A',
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
    ...overrides,
  };
}

test('computeOnboardingChecklist computes 4 concrete steps and completion percent accurately', () => {
  const empty = computeOnboardingChecklist({
    mediaCount: 0,
    themeChanged: false,
    eqUsed: false,
    playlistCount: 0,
  });
  assert.equal(empty.totalCount, 4);
  assert.equal(empty.completedCount, 0);
  assert.equal(empty.percent, 0);
  assert.equal(empty.allDone, false);

  const partial = computeOnboardingChecklist({
    mediaCount: 3,
    themeChanged: true,
    eqUsed: false,
    playlistCount: 0,
  });
  assert.equal(partial.completedCount, 2);
  assert.equal(partial.percent, 50);
  assert.equal(partial.steps[0].done, true);
  assert.equal(partial.steps[1].done, true);
  assert.equal(partial.steps[2].done, false);

  const complete = computeOnboardingChecklist({
    mediaCount: 5,
    themeChanged: true,
    eqUsed: true,
    playlistCount: 1,
  });
  assert.equal(complete.allDone, true);
  assert.equal(complete.percent, 100);
});

test('computeStorageHealth classifies ok, warning, and critical tiers accurately', () => {
  assert.equal(computeStorageHealth(200, 1000).tier, 'ok');
  assert.equal(computeStorageHealth(820, 1000).tier, 'warning');
  assert.equal(computeStorageHealth(960, 1000).tier, 'critical');
  assert.ok(computeStorageHealth(960, 1000).recommendation);
});

test('pickAutoDjNextTrack prefers tracks outside queue matching genre/artist and excludes hidden tracks', () => {
  const current = makeTrack('t1', { genre: 'Nocturne', artist: 'Band X' });
  const t2 = makeTrack('t2', { genre: 'Jazz', artist: 'Band Y' });
  const t3 = makeTrack('t3', { genre: 'Nocturne', artist: 'Band Z' });
  const t4 = makeTrack('t4', { genre: 'Nocturne', artist: 'Band X', hidden: true });

  const history: HistoryEntry[] = [];
  const picked = pickAutoDjNextTrack(current, [current, t2, t3, t4], ['t1'], history);
  assert.equal(picked?.id, 't3');

  // When t3 is already in queue, picks t2 outside queue
  const picked2 = pickAutoDjNextTrack(current, [current, t2, t3], ['t1', 't3'], history);
  assert.equal(picked2?.id, 't2');
});
