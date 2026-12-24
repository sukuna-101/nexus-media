import { HistoryEntry, MediaCategory, MediaItem } from '../types/media';

export type AnalyticsPeriod = '7d' | '30d' | 'all';

export interface StorageBreakdown {
  totalBytes: number;
  byCategory: Record<MediaCategory, { count: number; bytes: number; percentage: number }>;
  largestFiles: MediaItem[];
  duplicateGroups: { key: string; reason: 'hash' | 'title'; items: MediaItem[]; reclaimableBytes: number }[];
  totalReclaimableDuplicateBytes: number;
  incompleteItemsCount: number;
  incompleteItems: MediaItem[];
}

export interface ActivityBarBucket {
  label: string;
  plays: number;
  minutes: number;
}

export interface MilestoneCard {
  id: string;
  title: string;
  subtitle: string;
  achieved: boolean;
}

export interface MemoriesDigest {
  totalTracksPlayed: number;
  totalListenedSec: number;
  topTrack: MediaItem | null;
  topArtist: { artist: string; plays: number } | null;
  topAlbum: { album: string; plays: number } | null;
  topGenre: { genre: string; count: number } | null;
  favoriteCount: number;
  peakPeriodLabel: string;
  libraryCompletionPct: number;
  topArtistsRanking: { artist: string; plays: number }[];
  topAlbumsRanking: { album: string; plays: number }[];
  topTracksRanking: { item: MediaItem; plays: number }[];
  discoveries: MediaItem[];
  hourlyDistribution: number[];
  milestoneCards: MilestoneCard[];
  dailyActivityBars: ActivityBarBucket[];
  localItemsCount: number;
  seedItemsExcludedCount: number;
}

export function analyzeStorageAndCleanup(library: MediaItem[]): StorageBreakdown {
  const categories: MediaCategory[] = ['music', 'video', 'image', 'document', 'archive', 'other'];
  const byCategory = {} as Record<MediaCategory, { count: number; bytes: number; percentage: number }>;
  for (const c of categories) {
    byCategory[c] = { count: 0, bytes: 0, percentage: 0 };
  }

  let totalBytes = 0;
  for (const item of library) {
    totalBytes += item.sizeBytes;
    byCategory[item.category].count += 1;
    byCategory[item.category].bytes += item.sizeBytes;
  }

  const denom = Math.max(1, totalBytes);
  for (const c of categories) {
    byCategory[c].percentage = Math.round((byCategory[c].bytes / denom) * 100);
  }

  const largestFiles = [...library].sort((a, b) => b.sizeBytes - a.sizeBytes).slice(0, 12);

  const hashGroups = new Map<string, MediaItem[]>();
  const titleGroups = new Map<string, MediaItem[]>();

  for (const item of library) {
    if (item.sha256) {
      const list = hashGroups.get(item.sha256) ?? [];
      list.push(item);
      hashGroups.set(item.sha256, list);
    } else {
      const key = `${item.title.trim().toLowerCase()}__${item.sizeBytes}`;
      const list = titleGroups.get(key) ?? [];
      list.push(item);
      titleGroups.set(key, list);
    }
  }

  const duplicateGroups: StorageBreakdown['duplicateGroups'] = [];
  for (const [hash, items] of hashGroups.entries()) {
    if (items.length > 1) {
      const sorted = [...items].sort((a, b) => a.addedAt - b.addedAt);
      const reclaimableBytes = sorted.slice(1).reduce((acc, i) => acc + i.sizeBytes, 0);
      duplicateGroups.push({ key: hash, reason: 'hash', items: sorted, reclaimableBytes });
    }
  }
  for (const [key, items] of titleGroups.entries()) {
    if (items.length > 1) {
      const sorted = [...items].sort((a, b) => a.addedAt - b.addedAt);
      const reclaimableBytes = sorted.slice(1).reduce((acc, i) => acc + i.sizeBytes, 0);
      duplicateGroups.push({ key, reason: 'title', items: sorted, reclaimableBytes });
    }
  }

  const totalReclaimableDuplicateBytes = duplicateGroups.reduce((acc, g) => acc + g.reclaimableBytes, 0);
  const incompleteItems = library.filter(
    (m) =>
      !m.isSeed &&
      (m.category === 'music' || m.category === 'video') &&
      (!m.coverUrl || !m.artist || m.artist === 'Artista Desconhecido' || !m.genre)
  );

  return {
    totalBytes,
    byCategory,
    largestFiles,
    duplicateGroups,
    totalReclaimableDuplicateBytes,
    incompleteItemsCount: incompleteItems.length,
    incompleteItems: incompleteItems.slice(0, 20),
  };
}

export function buildMemoriesDigest(
  library: MediaItem[],
  history: HistoryEntry[],
  period: AnalyticsPeriod = 'all',
  nowMs = Date.now()
): MemoriesDigest {
  const cutoffMs =
    period === '7d'
      ? nowMs - 7 * 24 * 3600 * 1000
      : period === '30d'
      ? nowMs - 30 * 24 * 3600 * 1000
      : 0;

  const itemById = new Map(library.map((m) => [m.id, m]));
  const localItems = library.filter((m) => !m.isSeed);
  const seedItemsExcludedCount = library.length - localItems.length;

  // Exclude seed/demo items and seed-only history from real listening analytics
  const realHistory = history.filter((h) => {
    if (h.playedAt < cutoffMs) return false;
    if (h.isSeed) return false;
    const item = itemById.get(h.mediaId);
    if (item?.isSeed) return false;
    return true;
  });

  const totalListenedSec = realHistory.reduce((acc, h) => acc + h.durationListenedSec, 0);

  // If filtering by 7d/30d, rank strictly from realHistory counts; if 'all', combine with local non-seed playCounts
  const trackPlayMap = new Map<string, number>();
  const artistPlays = new Map<string, number>();
  const albumPlays = new Map<string, number>();
  const genreCounts = new Map<string, number>();

  if (period === 'all') {
    for (const m of localItems) {
      if (m.playCount > 0) {
        trackPlayMap.set(m.id, m.playCount);
        if (m.category === 'music') {
          artistPlays.set(m.artist, (artistPlays.get(m.artist) ?? 0) + m.playCount);
          if (m.album) albumPlays.set(m.album, (albumPlays.get(m.album) ?? 0) + m.playCount);
        }
      }
      if (m.genre) {
        genreCounts.set(m.genre, (genreCounts.get(m.genre) ?? 0) + Math.max(1, m.playCount));
      }
    }
  } else {
    for (const h of realHistory) {
      trackPlayMap.set(h.mediaId, (trackPlayMap.get(h.mediaId) ?? 0) + 1);
      artistPlays.set(h.artist, (artistPlays.get(h.artist) ?? 0) + 1);
      const item = itemById.get(h.mediaId);
      if (item?.album) albumPlays.set(item.album, (albumPlays.get(item.album) ?? 0) + 1);
      if (item?.genre) genreCounts.set(item.genre, (genreCounts.get(item.genre) ?? 0) + 1);
    }
  }

  const topTracksRanking = Array.from(trackPlayMap.entries())
    .map(([id, plays]) => ({ item: itemById.get(id), plays }))
    .filter((entry): entry is { item: MediaItem; plays: number } => Boolean(entry.item && !entry.item.isSeed))
    .sort((a, b) => b.plays - a.plays)
    .slice(0, 10);

  const topTrack = topTracksRanking[0]?.item ?? null;

  const topArtistsRanking = Array.from(artistPlays.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([artist, plays]) => ({ artist, plays }));

  const topAlbumsRanking = Array.from(albumPlays.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([album, plays]) => ({ album, plays }));

  const topGenreEntry = Array.from(genreCounts.entries()).sort((a, b) => b[1] - a[1])[0];

  const hourlyDistribution = new Array<number>(24).fill(0);
  const periodBuckets = { manha: 0, tarde: 0, noite: 0, madrugada: 0 };
  for (const h of realHistory) {
    const hr = new Date(h.playedAt).getHours();
    if (hr >= 0 && hr < 24) hourlyDistribution[hr] += 1;
    if (hr >= 6 && hr < 12) periodBuckets.manha += 1;
    else if (hr >= 12 && hr < 18) periodBuckets.tarde += 1;
    else if (hr >= 18 && hr < 24) periodBuckets.noite += 1;
    else periodBuckets.madrugada += 1;
  }
  const bestPeriod = Object.entries(periodBuckets).sort((a, b) => b[1] - a[1])[0];
  const peakPeriodLabel =
    bestPeriod[1] === 0
      ? 'Sem reproduções reais no período'
      : bestPeriod[0] === 'manha'
      ? 'Manhãs (06h–12h)'
      : bestPeriod[0] === 'tarde'
      ? 'Tardes (12h–18h)'
      : bestPeriod[0] === 'noite'
      ? 'Noites (18h–00h)'
      : 'Madrugadas (00h–06h)';

  const earlierPlayedIds = new Set(
    history
      .filter((h) => !h.isSeed && h.playedAt < cutoffMs)
      .map((h) => h.mediaId)
  );
  const discoveredIds = new Set<string>();
  const discoveries: MediaItem[] = [];
  if (period === 'all') {
    for (const m of [...localItems].sort((a, b) => b.addedAt - a.addedAt)) {
      if (m.playCount > 0) {
        discoveries.push(m);
        if (discoveries.length >= 6) break;
      }
    }
  } else {
    for (const h of realHistory) {
      if (earlierPlayedIds.has(h.mediaId) || discoveredIds.has(h.mediaId)) continue;
      const found = itemById.get(h.mediaId);
      if (found && !found.isSeed) {
        discoveredIds.add(h.mediaId);
        discoveries.push(found);
        if (discoveries.length >= 6) break;
      }
    }
  }

  const completeMeta = localItems.filter((m) => Boolean(m.coverUrl) && m.artist !== 'Artista Desconhecido').length;
  const libraryCompletionPct = localItems.length > 0 ? Math.round((completeMeta / localItems.length) * 100) : 100;

  // Build 7-day rolling histogram for clean UI bar chart
  const dailyActivityBars: ActivityBarBucket[] = [];
  for (let d = 6; d >= 0; d--) {
    const dayDate = new Date(nowMs - d * 24 * 3600 * 1000);
    const dayStart = new Date(dayDate.getFullYear(), dayDate.getMonth(), dayDate.getDate()).getTime();
    const dayEnd = dayStart + 24 * 3600 * 1000;
    const dayEntries = realHistory.filter((h) => h.playedAt >= dayStart && h.playedAt < dayEnd);
    const label = dayDate.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
    dailyActivityBars.push({
      label: label.charAt(0).toUpperCase() + label.slice(1),
      plays: dayEntries.length,
      minutes: Math.round(dayEntries.reduce((acc, h) => acc + h.durationListenedSec, 0) / 60),
    });
  }

  const allLocalPlays = localItems.reduce((acc, m) => acc + (m.playCount || 0), 0);
  const totalAllPlays = Math.max(allLocalPlays, realHistory.length);
  const milestoneCards: MilestoneCard[] = [
    {
      id: 'ms-first-play',
      title: 'Primeira Audição Local',
      subtitle: totalAllPlays >= 1 ? `${totalAllPlays} reprodução(ões) registradas` : 'Reproduza sua primeira faixa local',
      achieved: totalAllPlays >= 1,
    },
    {
      id: 'ms-100-plays',
      title: '100ª Reprodução',
      subtitle: `${Math.min(100, totalAllPlays)} / 100 reproduções`,
      achieved: totalAllPlays >= 100,
    },
    {
      id: 'ms-10h-listened',
      title: '10h Ouvidas',
      subtitle: `${Math.round((totalListenedSec / 3600) * 10) / 10}h / 10h no período`,
      achieved: totalListenedSec >= 36000,
    },
    {
      id: 'ms-curated-50',
      title: 'Acervo Curado (50+)',
      subtitle: `${localItems.length} / 50 mídias locais`,
      achieved: localItems.length >= 50,
    },
  ];

  return {
    totalTracksPlayed: realHistory.length,
    totalListenedSec,
    topTrack,
    topArtist: topArtistsRanking[0] ?? null,
    topAlbum: topAlbumsRanking[0] ?? null,
    topGenre: topGenreEntry ? { genre: topGenreEntry[0], count: topGenreEntry[1] } : null,
    favoriteCount: localItems.filter((m) => m.favorite).length,
    peakPeriodLabel,
    libraryCompletionPct,
    topArtistsRanking,
    topAlbumsRanking,
    topTracksRanking,
    discoveries,
    hourlyDistribution,
    milestoneCards,
    dailyActivityBars,
    localItemsCount: localItems.length,
    seedItemsExcludedCount,
  };
}

function csvCell(value: string | number): string {
  const s = String(value ?? '').replace(/"/g, '""');
  return `"${s}"`;
}

export function buildAnalyticsCsv(memories: MemoriesDigest, storage: StorageBreakdown): string {
  const lines: string[] = [];
  lines.push('Secao,Chave,Valor,Extra');
  lines.push([csvCell('Resumo'), csvCell('Midias Locais'), memories.localItemsCount, ''].join(','));
  lines.push([csvCell('Resumo'), csvCell('Sessoes Ouvidas'), memories.totalTracksPlayed, memories.peakPeriodLabel].join(','));
  lines.push([csvCell('Resumo'), csvCell('Tempo Total (s)'), memories.totalListenedSec, ''].join(','));
  lines.push([csvCell('Resumo'), csvCell('Completude Metadados (%)'), memories.libraryCompletionPct, ''].join(','));
  lines.push([csvCell('Armazenamento'), csvCell('Total Bytes'), storage.totalBytes, ''].join(','));

  for (const [cat, info] of Object.entries(storage.byCategory)) {
    lines.push([csvCell('Categoria'), csvCell(cat), info.count, csvCell(`${info.bytes} bytes`)].join(','));
  }

  memories.topTracksRanking.forEach((entry, idx) => {
    lines.push(
      [csvCell('Top 10 Faixas'), csvCell(`#${idx + 1} ${entry.item.title}`), entry.plays, csvCell(entry.item.artist)].join(',')
    );
  });

  memories.hourlyDistribution.forEach((count, hour) => {
    lines.push([csvCell('Mapa 24h'), csvCell(`${String(hour).padStart(2, '0')}:00`), count, ''].join(','));
  });

  return lines.join('\n');
}
