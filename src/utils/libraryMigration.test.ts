import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedMediaItems, createSeedPlaylists } from '../data/seedLibrary';
import { HistoryEntry, MediaItem, Playlist } from '../types/media';
import { migrateLegacySeedData } from './libraryMigration';

function makeUserTrack(id: string, title: string): MediaItem {
  return {
    id,
    title,
    artist: 'Artista Real',
    album: 'Álbum Real',
    category: 'music',
    format: 'MP3',
    mimeType: 'audio/mpeg',
    sizeBytes: 2_500_000,
    durationSec: 185,
    favorite: true,
    playCount: 3,
    lastPositionSec: 0,
    addedAt: 5000,
    source: 'upload',
    compatibility: 'native',
    technical: { format: 'MP3' },
  };
}

test('migrateLegacySeedData keeps empty installs at zero items and changed=false', () => {
  const res = migrateLegacySeedData({
    media: [],
    playlists: [],
    history: [],
    currentMediaId: null,
    queueIds: [],
  });
  assert.equal(res.changed, false);
  assert.equal(res.media.length, 0);
  assert.equal(res.playlists.length, 0);
  assert.equal(res.history.length, 0);
  assert.equal(res.currentMediaId, null);
  assert.equal(res.queueIds.length, 0);
});

test('migrateLegacySeedData removes legacy demo seeds while preserving real user media, playlists, history, and queue', () => {
  const seedMedia = createSeedMediaItems();
  const seedPlaylists = createSeedPlaylists();
  const userTrack = makeUserTrack('user-track-1', 'Minha Música');

  const mixedPlaylists: Playlist[] = [
    ...seedPlaylists,
    {
      id: 'pl-user-custom',
      name: 'Favoritas Reais',
      trackIds: ['seed-after-dark', 'user-track-1'],
      createdAt: 100,
      updatedAt: 200,
    },
  ];

  const history: HistoryEntry[] = [
    {
      id: 'h-seed',
      mediaId: 'seed-after-dark',
      title: 'After Dark',
      artist: 'Mr.Kitty',
      category: 'music',
      playedAt: 1000,
      durationListenedSec: 20,
      isSeed: true,
    },
    {
      id: 'h-user',
      mediaId: 'user-track-1',
      title: 'Minha Música',
      artist: 'Artista Real',
      category: 'music',
      playedAt: 2000,
      durationListenedSec: 90,
    },
  ];

  const first = migrateLegacySeedData({
    media: [...seedMedia, userTrack],
    playlists: mixedPlaylists,
    history,
    currentMediaId: 'seed-after-dark',
    queueIds: ['seed-after-dark', 'user-track-1'],
  });

  assert.equal(first.changed, true);
  assert.deepEqual(first.media.map((m) => m.id), ['user-track-1']);
  assert.deepEqual(first.playlists.map((p) => p.id), ['pl-user-custom']);
  assert.deepEqual(first.playlists[0].trackIds, ['user-track-1']);
  assert.deepEqual(first.history.map((h) => h.id), ['h-user']);
  assert.equal(first.currentMediaId, null);
  assert.deepEqual(first.queueIds, ['user-track-1']);

  // Second run must be strictly idempotent
  const second = migrateLegacySeedData({
    media: first.media,
    playlists: first.playlists,
    history: first.history,
    currentMediaId: first.currentMediaId,
    queueIds: first.queueIds,
  });
  assert.equal(second.changed, false);
  assert.deepEqual(second.media.map((m) => m.id), ['user-track-1']);
});
