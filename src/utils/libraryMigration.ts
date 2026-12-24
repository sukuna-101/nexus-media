import { HistoryEntry, MediaItem, Playlist } from '../types/media';

export const SEED_MEDIA_IDS = new Set<string>([
  'seed-after-dark',
  'seed-perfect-girl',
  'seed-velvet-elegy',
  'seed-clair-de-lune',
  'seed-nocturne-chopin',
  'seed-gymnopedie',
  'seed-goldberg',
  'seed-video-crimson',
]);

export const SEED_PLAYLIST_IDS = new Set<string>(['pl-dark-romance', 'pl-quietude']);

export interface LegacySeedMigrationInput {
  media: MediaItem[];
  playlists: Playlist[];
  history: HistoryEntry[];
  currentMediaId?: string | null;
  queueIds?: string[];
}

export interface LegacySeedMigrationResult {
  media: MediaItem[];
  playlists: Playlist[];
  history: HistoryEntry[];
  removedMediaIds: string[];
  removedPlaylistIds: string[];
  removedHistoryIds: string[];
  currentMediaId: string | null;
  queueIds: string[];
  changed: boolean;
}

export function isSeedMediaItem(item: MediaItem): boolean {
  return Boolean(item.isSeed || SEED_MEDIA_IDS.has(item.id) || item.id.startsWith('seed-'));
}

export function isSeedHistoryEntry(entry: HistoryEntry): boolean {
  return Boolean(entry.isSeed || SEED_MEDIA_IDS.has(entry.mediaId) || entry.mediaId.startsWith('seed-'));
}

/**
 * Removes legacy demo/seed records without touching any user-imported media,
 * user-created playlists, or playback queues pointing to real files.
 * Strictly idempotent.
 */
export function migrateLegacySeedData(input: LegacySeedMigrationInput): LegacySeedMigrationResult {
  const removedMediaIdSet = new Set<string>();
  const keptMedia: MediaItem[] = [];

  for (const item of input.media) {
    if (isSeedMediaItem(item)) {
      removedMediaIdSet.add(item.id);
    } else {
      keptMedia.push(item);
    }
  }

  const keptMediaIdSet = new Set(keptMedia.map((m) => m.id));
  const removedPlaylistIds: string[] = [];
  const keptPlaylists: Playlist[] = [];

  for (const pl of input.playlists) {
    const filteredTracks = pl.trackIds.filter(
      (id) => !SEED_MEDIA_IDS.has(id) && !id.startsWith('seed-') && !removedMediaIdSet.has(id)
    );
    const isSeedPlaylist = SEED_PLAYLIST_IDS.has(pl.id);

    // Drop legacy seed playlists unless the user customized them with real non-seed tracks
    if (isSeedPlaylist && filteredTracks.length === 0) {
      removedPlaylistIds.push(pl.id);
      continue;
    }

    if (filteredTracks.length !== pl.trackIds.length) {
      keptPlaylists.push({ ...pl, trackIds: filteredTracks });
    } else {
      keptPlaylists.push(pl);
    }
  }

  const removedHistoryIds: string[] = [];
  const keptHistory: HistoryEntry[] = [];
  for (const entry of input.history) {
    if (isSeedHistoryEntry(entry) || removedMediaIdSet.has(entry.mediaId)) {
      removedHistoryIds.push(entry.id);
    } else {
      keptHistory.push(entry);
    }
  }

  const rawQueue = input.queueIds ?? [];
  const keptQueue = rawQueue.filter(
    (id) => !removedMediaIdSet.has(id) && !SEED_MEDIA_IDS.has(id) && !id.startsWith('seed-') && keptMediaIdSet.has(id)
  );

  const rawCurrent = input.currentMediaId ?? null;
  const nextCurrent =
    rawCurrent && !removedMediaIdSet.has(rawCurrent) && !SEED_MEDIA_IDS.has(rawCurrent) && !rawCurrent.startsWith('seed-') && keptMediaIdSet.has(rawCurrent)
      ? rawCurrent
      : null;

  const playlistsChanged =
    removedPlaylistIds.length > 0 ||
    keptPlaylists.some((pl, idx) => pl !== input.playlists[idx]);

  const changed =
    removedMediaIdSet.size > 0 ||
    playlistsChanged ||
    removedHistoryIds.length > 0 ||
    keptQueue.length !== rawQueue.length ||
    nextCurrent !== rawCurrent;

  return {
    media: keptMedia,
    playlists: keptPlaylists,
    history: keptHistory,
    removedMediaIds: Array.from(removedMediaIdSet),
    removedPlaylistIds,
    removedHistoryIds,
    currentMediaId: nextCurrent,
    queueIds: keptQueue,
    changed,
  };
}
