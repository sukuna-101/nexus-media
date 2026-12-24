import { MediaItem, SmartPlaylistRules } from '../types/media';
import { normalizeSearchText } from './classifier';

export function evaluateSmartPlaylist(
  rules: SmartPlaylistRules,
  library: MediaItem[],
  nowMs: number = Date.now()
): MediaItem[] {
  const musicTracks = library.filter((item) => item.category === 'music' && !item.hidden);

  const filtered = musicTracks.filter((item) => {
    if (rules.favoriteOnly && !item.favorite) return false;
    if (rules.neverPlayedOnly && item.playCount > 0) return false;
    if (rules.minPlayCount !== undefined && item.playCount < rules.minPlayCount) return false;
    if (rules.hasLyricsOnly && (!item.lyrics || !item.lyrics.trim())) return false;
    if (rules.minDurationSec !== undefined && item.durationSec < rules.minDurationSec) return false;

    if (rules.recentAddedDays !== undefined && rules.recentAddedDays > 0) {
      const cutoff = nowMs - rules.recentAddedDays * 86400_000;
      if (item.addedAt < cutoff) return false;
    }

    if (rules.genre && rules.genre.trim()) {
      const targetGenre = normalizeSearchText(rules.genre);
      const itemGenre = normalizeSearchText(item.genre || '');
      if (!itemGenre.includes(targetGenre)) return false;
    }

    if (rules.artist && rules.artist.trim()) {
      const targetArtist = normalizeSearchText(rules.artist);
      const itemArtist = normalizeSearchText(`${item.artist} ${item.albumArtist || ''}`);
      if (!itemArtist.includes(targetArtist)) return false;
    }

    return true;
  });

  const sortBy = rules.sortBy || 'recent';
  filtered.sort((a, b) => {
    if (sortBy === 'most-played') {
      return b.playCount - a.playCount || b.addedAt - a.addedAt;
    }
    if (sortBy === 'title') {
      return a.title.localeCompare(b.title, 'pt-BR');
    }
    if (sortBy === 'duration') {
      return b.durationSec - a.durationSec;
    }
    return b.addedAt - a.addedAt;
  });

  if (rules.limit && rules.limit > 0) {
    return filtered.slice(0, rules.limit);
  }
  return filtered;
}

export function describeSmartPlaylistRules(rules?: SmartPlaylistRules): string {
  if (!rules) return 'Playlist manual';
  const parts: string[] = [];
  if (rules.favoriteOnly) parts.push('Favoritas');
  if (rules.neverPlayedOnly) parts.push('Nunca ouvidas');
  if (rules.minPlayCount && rules.minPlayCount > 0) parts.push(`${rules.minPlayCount}+ reproduções`);
  if (rules.recentAddedDays && rules.recentAddedDays > 0) parts.push(`Últimos ${rules.recentAddedDays}d`);
  if (rules.hasLyricsOnly) parts.push('Com letras');
  if (rules.genre?.trim()) parts.push(`Gênero: ${rules.genre.trim()}`);
  if (rules.artist?.trim()) parts.push(`Artista: ${rules.artist.trim()}`);
  if (rules.minDurationSec && rules.minDurationSec > 0) parts.push(`>= ${Math.round(rules.minDurationSec / 60)} min`);
  return parts.length > 0 ? `Inteligente · ${parts.join(' · ')}` : 'Playlist inteligente';
}
