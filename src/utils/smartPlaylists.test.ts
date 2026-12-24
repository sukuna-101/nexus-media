import test from 'node:test';
import assert from 'node:assert/strict';
import { describeSmartPlaylistRules, evaluateSmartPlaylist } from './smartPlaylists';
import { MediaItem } from '../types/media';

const now = 1_750_000_000_000;
const DAY = 86400_000;

function track(partial: Partial<MediaItem>): MediaItem {
  return {
    id: '1',
    title: 'Song',
    artist: 'Artist',
    album: 'Album',
    category: 'music',
    format: 'MP3',
    mimeType: 'audio/mpeg',
    sizeBytes: 1000,
    durationSec: 200,
    favorite: false,
    playCount: 0,
    lastPositionSec: 0,
    addedAt: now - DAY,
    source: 'upload',
    compatibility: 'native',
    technical: { format: 'MP3' },
    ...partial,
  };
}

test('evaluateSmartPlaylist filters dynamically on favorites, recent days, play counts, lyrics, and genre', () => {
  const library: MediaItem[] = [
    track({ id: 'fav-rock', title: 'Alpha', artist: 'Echo', genre: 'Rock Alternativo', favorite: true, playCount: 12, lyrics: '[00:01.00] Hi', addedAt: now - 2 * DAY }),
    track({ id: 'new-pop', title: 'Beta', artist: 'Nova', genre: 'Synthpop', favorite: false, playCount: 0, addedAt: now - 1 * DAY }),
    track({ id: 'old-fav', title: 'Gamma', artist: 'Echo', genre: 'Rock', favorite: true, playCount: 30, addedAt: now - 40 * DAY }),
    track({ id: 'vid', title: 'Clip', category: 'video', favorite: true, playCount: 50 }),
    track({ id: 'hidden', title: 'Hidden', hidden: true, favorite: true, playCount: 99 }),
  ];

  const favRock = evaluateSmartPlaylist({ favoriteOnly: true, genre: 'rock', sortBy: 'most-played' }, library, now);
  assert.deepEqual(favRock.map((t) => t.id), ['old-fav', 'fav-rock']);

  const recentFav = evaluateSmartPlaylist({ favoriteOnly: true, recentAddedDays: 7 }, library, now);
  assert.deepEqual(recentFav.map((t) => t.id), ['fav-rock']);

  const unplayedWithLimit = evaluateSmartPlaylist({ neverPlayedOnly: true, limit: 5 }, library, now);
  assert.deepEqual(unplayedWithLimit.map((t) => t.id), ['new-pop']);

  const lyricsOnly = evaluateSmartPlaylist({ hasLyricsOnly: true }, library, now);
  assert.deepEqual(lyricsOnly.map((t) => t.id), ['fav-rock']);

  assert.match(describeSmartPlaylistRules({ favoriteOnly: true, hasLyricsOnly: true }), /Favoritas/);
});
