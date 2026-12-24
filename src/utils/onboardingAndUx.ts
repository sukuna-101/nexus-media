import { HistoryEntry, MediaItem } from '../types/media';

export interface OnboardingChecklistInput {
  mediaCount: number;
  themeChanged: boolean;
  eqUsed: boolean;
  playlistCount: number;
}

export interface OnboardingStepItem {
  id: 'import' | 'theme' | 'eq' | 'playlist';
  title: string;
  description: string;
  done: boolean;
  actionLabel: string;
}

export interface OnboardingChecklistResult {
  steps: OnboardingStepItem[];
  completedCount: number;
  totalCount: number;
  percent: number;
  allDone: boolean;
}

export function computeOnboardingChecklist(input: OnboardingChecklistInput): OnboardingChecklistResult {
  const steps: OnboardingStepItem[] = [
    {
      id: 'import',
      title: 'Adicionar mídias locais',
      description: 'Importe faixas, vídeos ou escaneie uma pasta do dispositivo.',
      done: input.mediaCount > 0,
      actionLabel: 'Adicionar',
    },
    {
      id: 'theme',
      title: 'Explorar estilos & temas',
      description: 'Alterne entre Dark Romance, Johan Liebert, Auto ou personalize cores.',
      done: input.themeChanged,
      actionLabel: 'Ver temas',
    },
    {
      id: 'eq',
      title: 'Testar Equalizador & Audio Lab',
      description: 'Ajuste presets, graves e modos de visualização em tempo real.',
      done: input.eqUsed,
      actionLabel: 'Abrir EQ',
    },
    {
      id: 'playlist',
      title: 'Criar primeira playlist',
      description: 'Organize faixas manualmente ou monte uma playlist inteligente.',
      done: input.playlistCount > 0,
      actionLabel: 'Criar playlist',
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const totalCount = steps.length;
  const percent = Math.round((completedCount / totalCount) * 100);

  return {
    steps,
    completedCount,
    totalCount,
    percent,
    allDone: completedCount === totalCount,
  };
}

export interface StorageHealthReport {
  usagePercent: number;
  tier: 'ok' | 'warning' | 'critical';
  label: string;
  recommendation?: string;
}

export function computeStorageHealth(
  usageBytes: number | null,
  quotaBytes: number | null,
  customQuotaMb?: number
): StorageHealthReport {
  if (usageBytes === null || (quotaBytes === null && !(customQuotaMb && customQuotaMb > 0))) {
    return {
      usagePercent: 0,
      tier: 'ok',
      label: 'Estimativa de armazenamento indisponível neste navegador',
      recommendation: 'Verifique a limpeza de órfãos ou exporte um backup quando desejar.',
    };
  }

  const budgetBytes = customQuotaMb && customQuotaMb > 0 ? customQuotaMb * 1024 * 1024 : null;
  const effectiveQuota =
    budgetBytes !== null && quotaBytes !== null
      ? Math.min(budgetBytes, quotaBytes)
      : budgetBytes ?? quotaBytes ?? 1;

  const safeQuota = Math.max(1, effectiveQuota);
  const safeUsage = Math.max(0, usageBytes);
  const rawPct = (safeUsage / safeQuota) * 100;
  const usagePercent = Math.min(100, Math.round(rawPct * 10) / 10);

  if (usagePercent >= 95) {
    return {
      usagePercent,
      tier: 'critical',
      label: 'Armazenamento local crítico (≥ 95%)',
      recommendation: 'Exporte um backup e remova arquivos grandes, duplicados ou blobs órfãos em Configurações.',
    };
  }

  if (usagePercent >= 80) {
    return {
      usagePercent,
      tier: 'warning',
      label: 'Uso elevado de armazenamento (≥ 80%)',
      recommendation: 'Considere limpar categorias antigas, duplicados ou ampliar seu orçamento local.',
    };
  }

  return {
    usagePercent,
    tier: 'ok',
    label: 'Armazenamento local saudável',
  };
}

export function pickAutoDjNextTrack(
  currentTrack: MediaItem | null,
  library: MediaItem[],
  queueIds: string[],
  history: HistoryEntry[]
): MediaItem | null {
  const musicCandidates = library.filter((item) => item.category === 'music' && !item.hidden);
  if (musicCandidates.length === 0) return null;

  const queueSet = new Set(queueIds);
  const outsideQueue = musicCandidates.filter((item) => !queueSet.has(item.id) && item.id !== currentTrack?.id);
  const pool =
    outsideQueue.length > 0
      ? outsideQueue
      : musicCandidates.filter((item) => item.id !== currentTrack?.id);

  if (pool.length === 0) return null;

  const recentPlayedMap = new Map<string, number>();
  for (const h of history) {
    const prev = recentPlayedMap.get(h.mediaId) ?? 0;
    if (h.playedAt > prev) recentPlayedMap.set(h.mediaId, h.playedAt);
  }

  const currentGenre = currentTrack?.genre?.trim().toLowerCase();
  const currentArtist = currentTrack?.artist?.trim().toLowerCase();

  const scored = pool.map((candidate) => {
    let score = 0;
    const candGenre = candidate.genre?.trim().toLowerCase();
    const candArtist = candidate.artist?.trim().toLowerCase();

    if (currentGenre && candGenre && candGenre === currentGenre) score += 45;
    if (currentArtist && candArtist && candArtist === currentArtist && candArtist !== 'artista desconhecido') {
      score += 30;
    }
    if (candidate.favorite) score += 12;
    if (candidate.playCount === 0) score += 18;

    const lastPlayed = recentPlayedMap.get(candidate.id) ?? candidate.lastPlayedAt ?? 0;
    // Prefer tracks not played recently
    score -= lastPlayed > 0 ? Math.min(25, Math.round(lastPlayed / 1e12)) : 0;

    return { candidate, score, lastPlayed };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.lastPlayed - b.lastPlayed;
  });

  return scored[0]?.candidate ?? null;
}
