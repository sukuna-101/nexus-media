import test from 'node:test';
import assert from 'node:assert/strict';
import { HistoryEntry, MediaItem, Playlist } from '../types/media';
import {
  buildAutoPlaylists,
  buildMobileForYouDigest,
  filterVisibleMusic,
  groupMobileAlbums,
  groupMobileArtists,
  groupMobileGenres,
  searchMobileLibrary,
  sortMusicTracks,
} from './mobileMusicData';

function makeTrack(overrides: Partial<MediaItem> & { id: string; title: string }): MediaItem {
  return {
    artist: 'Artista Base',
    album: 'Álbum Base',
    category: 'music',
    format: 'MP3',
    mimeType: 'audio/mpeg',
    sizeBytes: 3_000_000,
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

test('filterVisibleMusic excludes non-music, hidden items, and hidden folders', () => {
  const items: MediaItem[] = [
    makeTrack({ id: '1', title: 'Visible Track' }),
    makeTrack({ id: '2', title: 'Hidden Flag', hidden: true }),
    makeTrack({ id: '3', title: 'Hidden Folder', folderId: 'f-secret' }),
    makeTrack({ id: '4', title: 'Hidden Path', relativePath: 'Alarms/bell.mp3' }),
    makeTrack({ id: '5', title: 'Video Item', category: 'video' }),
  ];
  const visible = filterVisibleMusic(items, ['f-secret', 'path:Alarms']);
  assert.deepEqual(
    visible.map((v) => v.id),
    ['1']
  );
});

test('sortMusicTracks orders by recent, title, artist, plays, and duration', () => {
  const items: MediaItem[] = [
    makeTrack({ id: 'a', title: 'Beta', artist: 'Zed', addedAt: 10, playCount: 2, durationSec: 200 }),
    makeTrack({ id: 'b', title: 'Alpha', artist: 'Amy', addedAt: 30, playCount: 8, durationSec: 100 }),
    makeTrack({ id: 'c', title: 'Gamma', artist: 'Leo', addedAt: 20, playCount: 5, durationSec: 300 }),
  ];
  assert.deepEqual(sortMusicTracks(items, 'recent').map((i) => i.id), ['b', 'c', 'a']);
  assert.deepEqual(sortMusicTracks(items, 'title').map((i) => i.id), ['b', 'a', 'c']);
  assert.deepEqual(sortMusicTracks(items, 'artist').map((i) => i.id), ['b', 'c', 'a']);
  assert.deepEqual(sortMusicTracks(items, 'plays').map((i) => i.id), ['b', 'c', 'a']);
  assert.deepEqual(sortMusicTracks(items, 'duration').map((i) => i.id), ['c', 'a', 'b']);
});

test('groupMobileAlbums, groupMobileArtists, and groupMobileGenres group metadata cleanly', () => {
  const items: MediaItem[] = [
    makeTrack({ id: '1', title: 'S1', artist: 'Chrono', album: 'Blue Lock', genre: 'Geek', playCount: 4 }),
    makeTrack({ id: '2', title: 'S2', artist: 'Chrono', album: 'Blue Lock', genre: 'Geek', playCount: 2 }),
    makeTrack({ id: '3', title: 'S3', artist: 'Mareux', album: 'Lovers', genre: 'Darkwave', playCount: 1 }),
  ];

  const albums = groupMobileAlbums(items);
  assert.equal(albums.length, 2);
  assert.equal(albums[0].album, 'Blue Lock');
  assert.equal(albums[0].tracks.length, 2);

  const artists = groupMobileArtists(items);
  assert.equal(artists[0].artist, 'Chrono');
  assert.equal(artists[0].plays, 6);
  assert.equal(artists[0].albumCount, 1);

  const genres = groupMobileGenres(items);
  assert.equal(genres[0].genre, 'Geek');
  assert.equal(genres[0].tracks.length, 2);
});

test('buildMobileForYouDigest computes monthly top tracks from real history and excludes seed tracks', () => {
  const now = new Date('2026-12-12T12:00:00Z').getTime();
  const seedTrack = makeTrack({ id: 'seed-1', title: 'Demo Song', isSeed: true, playCount: 99, lastPlayedAt: now - 100 });
  const real1 = makeTrack({ id: 'real-1', title: 'A Canção do Sol', artist: 'Henrique', playCount: 5, lastPlayedAt: now - 500, lyrics: '[00:01.00]Sol' });
  const real2 = makeTrack({ id: 'real-2', title: 'Passa o Rodo', artist: 'Anirap', playCount: 3, favorite: true });

  const history: HistoryEntry[] = [
    { id: 'h1', mediaId: 'seed-1', title: 'Demo Song', artist: 'Demo', category: 'music', playedAt: now - 200, durationListenedSec: 20, isSeed: true },
    { id: 'h2', mediaId: 'real-1', title: 'A Canção do Sol', artist: 'Henrique', category: 'music', playedAt: now - 300, durationListenedSec: 120 },
    { id: 'h3', mediaId: 'real-1', title: 'A Canção do Sol', artist: 'Henrique', category: 'music', playedAt: now - 400, durationListenedSec: 120 },
    { id: 'h4', mediaId: 'real-2', title: 'Passa o Rodo', artist: 'Anirap', category: 'music', playedAt: now - 600, durationListenedSec: 100 },
  ];

  const digest = buildMobileForYouDigest([seedTrack, real1, real2], history, now);
  assert.equal(digest.hasRealUserTracks, true);
  assert.ok(digest.monthlyDigest);
  assert.equal(digest.monthlyDigest?.topTracks[0].id, 'real-1');
  assert.equal(digest.monthlyDigest?.topTracks.some((t) => t.id === 'seed-1'), false);
  assert.equal(digest.exploreMixes.find((m) => m.id === 'mix-lyrics')?.count, 1);

  const autos = buildAutoPlaylists([seedTrack, real1, real2]);
  assert.equal(autos.find((a) => a.id === 'auto-favorites')?.items.length, 1);
  assert.equal(autos.find((a) => a.id === 'auto-top-played')?.items.some((t) => t.id === 'seed-1'), false);
});

test('searchMobileLibrary filters tracks, artists, albums, playlists, and folders', () => {
  const items: MediaItem[] = [
    makeTrack({ id: '1', title: 'Cemitério', artist: 'Chrono', album: 'Don Lorenzo' }),
    makeTrack({ id: '2', title: 'After Dark', artist: 'Mr.Kitty', album: 'Time' }),
  ];
  const playlists: Playlist[] = [
    { id: 'p1', name: 'Chrono Mix', trackIds: ['1'], createdAt: 1, updatedAt: 1 },
  ];
  const res = searchMobileLibrary('chrono', items, playlists, [
    { key: 'folder:1', name: 'Chrono Downloads', trackCount: 1, totalBytes: 3000, hidden: false, items: [items[0]] },
  ]);
  assert.equal(res.tracks.length, 1);
  assert.equal(res.artists.length, 1);
  assert.equal(res.playlists.length, 1);
  assert.equal(res.folders.length, 1);

  const accentItems: MediaItem[] = [
    makeTrack({ id: 'a1', title: 'Coração Valente', artist: 'João   Silva', album: 'Água Viva' }),
    makeTrack({ id: 'a2', title: 'Maré Alta', artist: 'joao silva', album: 'Agua Viva' }),
  ];
  const mergedArtists = groupMobileArtists(accentItems);
  assert.equal(mergedArtists.length, 1);
  assert.equal(mergedArtists[0].tracks.length, 2);

  const accentSearch = searchMobileLibrary('coracao joao agua', accentItems, [], []);
  assert.equal(accentSearch.tracks.length, 0); // full string query vs fields
  const titleAccentSearch = searchMobileLibrary('coracao', accentItems, [], []);
  assert.equal(titleAccentSearch.tracks.length, 1);
  const artistAccentSearch = searchMobileLibrary('joao silva', accentItems, [], []);
  assert.equal(artistAccentSearch.artists.length, 1);
  assert.equal(artistAccentSearch.tracks.length, 2);
});
