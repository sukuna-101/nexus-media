import { DirectoryGroupSummary } from '../services/libraryService';
import {
  AppearanceConfig,
  BlueOceanConfig,
  CustomThemeDefinition,
  HistoryEntry,
  MediaItem,
  Playlist,
  ThemeId,
} from '../types/media';
import { normalizeGroupKey, normalizeSearchText } from './classifier';
import { resolveThemeTokens } from './themes';

export type MobileTrackSort = 'recent' | 'title' | 'artist' | 'plays' | 'duration';

export interface MobileAlbumGroup {
  key: string;
  album: string;
  artist: string;
  cover?: string;
  tracks: MediaItem[];
}

export interface MobileArtistGroup {
  artist: string;
  cover?: string;
  albumCount: number;
  tracks: MediaItem[];
  plays: number;
}

export interface MobileGenreGroup {
  genre: string;
  cover?: string;
  tracks: MediaItem[];
}

export interface AutoPlaylistSummary {
  id: 'auto-favorites' | 'auto-recent-added' | 'auto-recent-played' | 'auto-top-played';
  title: string;
  subtitle: string;
  items: MediaItem[];
}

export interface MobileForYouDigest {
  recentlyPlayed: MediaItem[];
  monthlyDigest: {
    monthLabel: string;
    topTracks: MediaItem[];
  } | null;
  bestForYouCards: {
    id: string;
    kicker: string;
    title: string;
    subtitle: string;
    cover?: string;
    tracks: MediaItem[];
  }[];
  recentlyAdded: MediaItem[];
  mostPlayed: MediaItem[];
  favoriteTracks: MediaItem[];
  exploreMixes: {
    id: string;
    title: string;
    subtitle: string;
    count: number;
    gradient: string;
    tracks: MediaItem[];
  }[];
  featuredAlbums: MobileAlbumGroup[];
  favoriteArtists: MobileArtistGroup[];
  hasRealUserTracks: boolean;
}

export interface MobileSearchResults {
  tracks: MediaItem[];
  artists: MobileArtistGroup[];
  albums: MobileAlbumGroup[];
  playlists: Playlist[];
  folders: DirectoryGroupSummary[];
}

export interface MobileSurfacePalette {
  bg: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  glass: string;
  borderSubtle: string;
  borderAccent: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  accentTextOnPrimary: string;
  primaryButtonBg: string;
  primaryButtonText: string;
}

export function getMobileContextTokens(
  theme: ThemeId,
  appearance?: Partial<AppearanceConfig>,
  customThemes: CustomThemeDefinition[] = [],
  blueOcean?: Partial<BlueOceanConfig>
): MobileSurfacePalette {
  return resolveThemeTokens(theme, appearance, customThemes, blueOcean).mobilePalette;
}

export function filterVisibleMusic(library: MediaItem[], hiddenFolders: string[] = []): MediaItem[] {
  const hiddenSet = new Set(hiddenFolders);
  return library.filter((m) => {
    if (m.category !== 'music') return false;
    if (m.hidden) return false;
    if (m.folderId && (hiddenSet.has(m.folderId) || hiddenSet.has(`folder:${m.folderId}`))) return false;
    if (m.relativePath && m.relativePath.includes('/')) {
      const dir = m.relativePath.slice(0, m.relativePath.lastIndexOf('/'));
      if (hiddenSet.has(dir) || hiddenSet.has(`path:${dir}`)) return false;
    }
    return true;
  });
}

export function sortMusicTracks(tracks: MediaItem[], sortBy: MobileTrackSort): MediaItem[] {
  const list = [...tracks];
  if (sortBy === 'title') list.sort((a, b) => a.title.localeCompare(b.title));
  else if (sortBy === 'artist') list.sort((a, b) => a.artist.localeCompare(b.artist));
  else if (sortBy === 'plays') list.sort((a, b) => b.playCount - a.playCount);
  else if (sortBy === 'duration') list.sort((a, b) => b.durationSec - a.durationSec);
  else list.sort((a, b) => b.addedAt - a.addedAt);
  return list;
}

export function groupMobileAlbums(tracks: MediaItem[]): MobileAlbumGroup[] {
  const map = new Map<string, MobileAlbumGroup>();
  for (const item of tracks) {
    const albumName = item.album?.trim() || 'Álbum Desconhecido';
    const artistName = item.artist?.trim() || 'Artista Desconhecido';
    const key = `${normalizeGroupKey(albumName, 'album')}__${normalizeGroupKey(artistName, 'artista')}`;
    const existing = map.get(key);
    if (existing) {
      existing.tracks.push(item);
      if (!existing.cover && item.coverUrl) existing.cover = item.coverUrl;
    } else {
      map.set(key, {
        key,
        album: albumName,
        artist: artistName,
        cover: item.coverUrl,
        tracks: [item],
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.tracks.length - a.tracks.length || a.album.localeCompare(b.album));
}

export function groupMobileArtists(tracks: MediaItem[]): MobileArtistGroup[] {
  const map = new Map<string, { artist: string; cover?: string; albums: Set<string>; tracks: MediaItem[]; plays: number }>();
  for (const item of tracks) {
    const artistName = item.artist?.trim() || 'Artista Desconhecido';
    const key = normalizeGroupKey(artistName, 'artista');
    const existing = map.get(key) ?? {
      artist: artistName,
      cover: item.coverUrl,
      albums: new Set<string>(),
      tracks: [],
      plays: 0,
    };
    existing.tracks.push(item);
    if (item.album?.trim()) existing.albums.add(normalizeGroupKey(item.album, 'album'));
    if (!existing.cover && item.coverUrl) existing.cover = item.coverUrl;
    if (!item.isSeed) existing.plays += item.playCount;
    map.set(key, existing);
  }
  return Array.from(map.values())
    .map((entry) => ({
      artist: entry.artist,
      cover: entry.cover,
      albumCount: Math.max(1, entry.albums.size),
      tracks: entry.tracks,
      plays: entry.plays,
    }))
    .sort((a, b) => b.plays - a.plays || b.tracks.length - a.tracks.length || a.artist.localeCompare(b.artist));
}

export function groupMobileGenres(tracks: MediaItem[], includeUncategorized = true): MobileGenreGroup[] {
  const map = new Map<string, MobileGenreGroup>();
  for (const item of tracks) {
    const raw = item.genre?.trim();
    if (!raw && !includeUncategorized) continue;
    const genre = raw || 'Sem gênero';
    const key = normalizeGroupKey(genre, 'sem genero');
    const existing = map.get(key);
    if (existing) {
      existing.tracks.push(item);
      if (!existing.cover && item.coverUrl) existing.cover = item.coverUrl;
    } else {
      map.set(key, { genre, cover: item.coverUrl, tracks: [item] });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.tracks.length - a.tracks.length || a.genre.localeCompare(b.genre));
}

export function buildAutoPlaylists(visibleMusic: MediaItem[]): AutoPlaylistSummary[] {
  return [
    {
      id: 'auto-favorites',
      title: 'Meus favoritos',
      subtitle: 'Músicas curtidas',
      items: visibleMusic.filter((m) => m.favorite),
    },
    {
      id: 'auto-recent-added',
      title: 'Adicionados recentemente',
      subtitle: 'Últimas importações',
      items: [...visibleMusic].sort((a, b) => b.addedAt - a.addedAt).slice(0, 20),
    },
    {
      id: 'auto-recent-played',
      title: 'Reproduzidos recentemente',
      subtitle: 'Sessões recentes',
      items: visibleMusic
        .filter((m) => Boolean(m.lastPlayedAt))
        .sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0))
        .slice(0, 20),
    },
    {
      id: 'auto-top-played',
      title: 'Faixas favoritas',
      subtitle: 'Mais reproduzidas',
      items: visibleMusic
        .filter((m) => !m.isSeed && m.playCount > 0)
        .sort((a, b) => b.playCount - a.playCount)
        .slice(0, 20),
    },
  ];
}

export function buildMobileForYouDigest(
  visibleMusic: MediaItem[],
  history: HistoryEntry[],
  nowMs = Date.now()
): MobileForYouDigest {
  const realMusic = visibleMusic.filter((m) => !m.isSeed);
  const recentlyPlayed = visibleMusic
    .filter((m) => Boolean(m.lastPlayedAt) && (!m.isSeed || m.playCount > 0))
    .sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0))
    .slice(0, 10);

  const recentlyAdded = [...visibleMusic].sort((a, b) => b.addedAt - a.addedAt).slice(0, 10);
  const mostPlayed = realMusic
    .filter((m) => m.playCount > 0)
    .sort((a, b) => b.playCount - a.playCount)
    .slice(0, 10);
  const favoriteTracks = visibleMusic.filter((m) => m.favorite);

  const albums = groupMobileAlbums(visibleMusic);
  const artists = groupMobileArtists(visibleMusic);

  // Monthly digest strictly from real non-seed history or real plays
  const monthStart = new Date(nowMs);
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long' })
    .format(new Date(nowMs))
    .toUpperCase();

  const playCountsThisMonth = new Map<string, number>();
  for (const h of history) {
    if (h.category !== 'music' || h.isSeed) continue;
    if (h.playedAt >= monthStart.getTime()) {
      playCountsThisMonth.set(h.mediaId, (playCountsThisMonth.get(h.mediaId) ?? 0) + 1);
    }
  }
  const byId = new Map(visibleMusic.map((m) => [m.id, m]));
  let topMonthTracks = Array.from(playCountsThisMonth.entries())
    .map(([id, count]) => ({ item: byId.get(id), count }))
    .filter((x): x is { item: MediaItem; count: number } => Boolean(x.item && !x.item.isSeed))
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((x) => x.item);

  if (topMonthTracks.length === 0 && mostPlayed.length > 0) {
    topMonthTracks = mostPlayed.slice(0, 3);
  }

  const monthlyDigest =
    topMonthTracks.length > 0
      ? {
          monthLabel: monthName,
          topTracks: topMonthTracks,
        }
      : null;

  const bestForYouCards: MobileForYouDigest['bestForYouCards'] = [];
  if (mostPlayed.length > 0) {
    bestForYouCards.push({
      id: 'best-most-played',
      kicker: 'Mais tocadas',
      title: 'Seus sucessos',
      subtitle: `${mostPlayed.length} ${mostPlayed.length === 1 ? 'faixa' : 'faixas'}`,
      cover: mostPlayed[0]?.coverUrl,
      tracks: mostPlayed,
    });
  }
  if (albums.length > 0) {
    bestForYouCards.push({
      id: 'best-album',
      kicker: 'Álbum favorito',
      title: albums[0].album,
      subtitle: `${albums[0].tracks.length} ${albums[0].tracks.length === 1 ? 'faixa' : 'faixas'}`,
      cover: albums[0].cover,
      tracks: albums[0].tracks,
    });
  }
  if (artists.length > 0) {
    bestForYouCards.push({
      id: 'best-artist',
      kicker: 'Artista em destaque',
      title: artists[0].artist,
      subtitle: `${artists[0].tracks.length} ${artists[0].tracks.length === 1 ? 'música' : 'músicas'}`,
      cover: artists[0].cover,
      tracks: artists[0].tracks,
    });
  }

  const withLyrics = visibleMusic.filter((m) => Boolean(m.lyrics && m.lyrics.trim().length > 0));
  const neverPlayed = visibleMusic.filter((m) => m.playCount === 0);
  const exploreMixes: MobileForYouDigest['exploreMixes'] = [
    {
      id: 'mix-lyrics',
      title: 'Músicas com letras',
      subtitle: withLyrics[0]?.title ?? 'Letras sincronizadas',
      count: withLyrics.length,
      gradient: 'linear-gradient(135deg, #A21CAF 0%, #7E22CE 100%)',
      tracks: withLyrics,
    },
    {
      id: 'mix-never-played',
      title: 'Nunca reproduzidas',
      subtitle: neverPlayed[0]?.title ?? 'Descubra no acervo',
      count: neverPlayed.length,
      gradient: 'linear-gradient(135deg, #1D4ED8 0%, #1E40AF 100%)',
      tracks: neverPlayed,
    },
    {
      id: 'mix-artists',
      title: 'Mix dos seus artistas',
      subtitle: artists.slice(0, 3).map((a) => a.artist).join(', ') || 'Sua curadoria',
      count: visibleMusic.length,
      gradient: 'linear-gradient(135deg, #991B1B 0%, #450A0A 100%)',
      tracks: [...visibleMusic].sort((a, b) => b.playCount - a.playCount).slice(0, 20),
    },
  ];

  return {
    recentlyPlayed,
    monthlyDigest,
    bestForYouCards,
    recentlyAdded,
    mostPlayed,
    favoriteTracks,
    exploreMixes,
    featuredAlbums: albums.slice(0, 10),
    favoriteArtists: artists.slice(0, 10),
    hasRealUserTracks: realMusic.length > 0,
  };
}

export function searchMobileLibrary(
  query: string,
  visibleMusic: MediaItem[],
  playlists: Playlist[],
  directoryGroups: DirectoryGroupSummary[]
): MobileSearchResults {
  const q = normalizeSearchText(query);
  if (!q) {
    return {
      tracks: visibleMusic.slice(0, 12),
      artists: [],
      albums: [],
      playlists: [],
      folders: [],
    };
  }

  const tracks = visibleMusic.filter(
    (m) =>
      normalizeSearchText(m.title).includes(q) ||
      normalizeSearchText(m.artist).includes(q) ||
      normalizeSearchText(m.album).includes(q) ||
      normalizeSearchText(m.genre ?? '').includes(q) ||
      normalizeSearchText(m.format).includes(q)
  );
  const artists = groupMobileArtists(visibleMusic).filter((a) => normalizeSearchText(a.artist).includes(q));
  const albums = groupMobileAlbums(visibleMusic).filter(
    (al) => normalizeSearchText(al.album).includes(q) || normalizeSearchText(al.artist).includes(q)
  );
  const matchingPlaylists = playlists.filter((p) => normalizeSearchText(p.name).includes(q));
  const folders = directoryGroups.filter((f) => normalizeSearchText(f.name).includes(q));

  return {
    tracks,
    artists,
    albums,
    playlists: matchingPlaylists,
    folders,
  };
}
