import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Clock,
  Compass,
  Disc3,
  Download,
  Edit3,
  HardDrive,
  Heart,
  Pin,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { storageDb } from '../services/storageDb';
import { MediaCategory, MediaItem } from '../types/media';
import { formatBytes, formatDuration } from '../utils/classifier';
import {
  AnalyticsPeriod,
  analyzeStorageAndCleanup,
  buildAnalyticsCsv,
  buildMemoriesDigest,
} from '../utils/smartAnalytics';

const CAT_LABELS: Record<MediaCategory, string> = {
  music: 'Músicas',
  video: 'Vídeos',
  image: 'Imagens',
  document: 'Documentos',
  archive: 'Compactados',
  other: 'Outros',
};

const CAT_COLORS: Record<MediaCategory, string> = {
  music: 'var(--nm-accent-bright)',
  video: '#E5984E',
  image: '#4EA8DE',
  document: '#6BCB77',
  archive: '#A78BFA',
  other: '#9CA3AF',
};

const PERIOD_OPTIONS: { id: AnalyticsPeriod; label: string }[] = [
  { id: '7d', label: '7 dias' },
  { id: '30d', label: '30 dias' },
  { id: 'all', label: 'Todo período' },
];

export const AnalyticsView: React.FC = () => {
  const {
    library,
    history,
    settings,
    updateSettings,
    storageStats,
    refreshStorageStats,
    removeMediaFromLibrary,
    updateMediaMetadata,
    playItem,
    openPreviewModal,
    requestConfirm,
    pushToast,
  } = useNexus();

  const [period, setPeriod] = useState<AnalyticsPeriod>('30d');
  const [orphanResult, setOrphanResult] = useState<{ count: number; bytes: number } | null>(null);
  const [editingIncomplete, setEditingIncomplete] = useState<MediaItem | null>(null);
  const [editArtist, setEditArtist] = useState('');
  const [editAlbum, setEditAlbum] = useState('');
  const [editGenre, setEditGenre] = useState('');

  const memories = useMemo(() => buildMemoriesDigest(library, history, period), [history, library, period]);
  const storage = useMemo(() => analyzeStorageAndCleanup(library), [library]);

  const maxDailyPlays = useMemo(
    () => Math.max(1, ...memories.dailyActivityBars.map((b) => b.plays)),
    [memories.dailyActivityBars]
  );

  const maxHourlyPlays = useMemo(
    () => Math.max(1, ...memories.hourlyDistribution),
    [memories.hourlyDistribution]
  );

  const pinnedIds = settings.pinnedMemoryIds ?? [];

  const togglePinMemory = (milestoneId: string) => {
    const next = pinnedIds.includes(milestoneId)
      ? pinnedIds.filter((id) => id !== milestoneId)
      : [...pinnedIds, milestoneId];
    updateSettings({ pinnedMemoryIds: next });
  };

  const handleExportCsv = () => {
    const csv = buildAnalyticsCsv(memories, storage);
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexus-memorias-${period}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Relatório CSV de memórias exportado.', 'success');
  };

  const handleScanOrphans = async () => {
    const diag = await storageDb.diagnoseOrphanBlobs();
    setOrphanResult({ count: diag.orphanKeys.length, bytes: diag.totalOrphanBytes });
    pushToast(
      diag.orphanKeys.length === 0
        ? 'Nenhum blob órfão encontrado no IndexedDB.'
        : `${diag.orphanKeys.length} blob(s) órfão(s) detectado(s) (${formatBytes(diag.totalOrphanBytes)}).`,
      diag.orphanKeys.length === 0 ? 'success' : 'warning'
    );
  };

  const handlePurgeOrphans = async () => {
    const removed = await storageDb.cleanupOrphanBlobs();
    await refreshStorageStats();
    setOrphanResult({ count: 0, bytes: 0 });
    pushToast(`${removed} blob(s) órfão(s) removido(s) com sucesso.`, 'success');
  };

  const openQuickFixModal = (item: MediaItem) => {
    setEditingIncomplete(item);
    setEditArtist(item.artist === 'Artista Desconhecido' ? '' : item.artist);
    setEditAlbum(item.album || '');
    setEditGenre(item.genre || '');
  };

  const saveQuickFix = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingIncomplete) return;
    await updateMediaMetadata(editingIncomplete.id, {
      artist: editArtist.trim() || 'Artista Desconhecido',
      album: editAlbum.trim() || editingIncomplete.album,
      genre: editGenre.trim() || undefined,
    });
    setEditingIncomplete(null);
  };

  return (
    <div className="flex flex-col gap-5 nm-animate-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2" style={{ color: 'var(--nm-text)' }}>
            <Sparkles className="w-6 h-6" style={{ color: 'var(--nm-accent-bright)' }} />
            Memórias & Análise de Armazenamento
          </h1>
          <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
            Retrospectiva real de reproduções locais ({memories.localItemsCount} mídia(s) na sua biblioteca).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Período da retrospectiva"
            className="flex items-center rounded-lg border overflow-hidden"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className="px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors"
                style={{
                  backgroundColor: period === opt.id ? 'var(--nm-accent)' : 'transparent',
                  color: period === opt.id ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.saveHistory}
            onClick={() => updateSettings({ saveHistory: !settings.saveHistory })}
            className="px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
            style={{
              backgroundColor: settings.saveHistory ? 'var(--nm-surface)' : 'var(--nm-surface-muted)',
              borderColor: 'var(--nm-border-subtle)',
              color: settings.saveHistory ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)',
            }}
          >
            {settings.saveHistory ? 'Histórico: Ativo' : 'Histórico: Pausado'}
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--nm-surface)',
              borderColor: 'var(--nm-border-subtle)',
              color: 'var(--nm-text)',
            }}
          >
            <Download className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
            Exportar CSV
          </button>
        </div>
      </div>

      {/* Retrospective / Memories Cards */}
      <section aria-label="Retrospectiva local" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border p-4 flex flex-col gap-1" style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}>
          <span className="text-[11px] flex items-center gap-1" style={{ color: 'var(--nm-text-secondary)' }}>
            <Clock className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
            Tempo Total Ouvido
          </span>
          <span className="font-mono-tabular text-2xl font-bold">{formatDuration(memories.totalListenedSec)}</span>
          <span className="text-[11px]" style={{ color: 'var(--nm-text-muted)' }}>
            {memories.totalTracksPlayed} sessão(ões) · Pico: {memories.peakPeriodLabel}
          </span>
        </div>

        <div className="rounded-xl border p-4 flex flex-col gap-1" style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}>
          <span className="text-[11px] flex items-center gap-1" style={{ color: 'var(--nm-text-secondary)' }}>
            <Award className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
            Faixa Mais Ouvida
          </span>
          <span className="text-sm font-bold truncate" style={{ color: 'var(--nm-text)' }}>
            {memories.topTrack ? memories.topTrack.title : 'Sem reproduções ainda'}
          </span>
          <span className="text-[11px] truncate" style={{ color: 'var(--nm-text-muted)' }}>
            {memories.topTrack ? `${memories.topTrack.artist} · ${memories.topTrack.playCount}x` : 'Toque faixas locais para gerar memória'}
          </span>
        </div>

        <div className="rounded-xl border p-4 flex flex-col gap-1" style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}>
          <span className="text-[11px] flex items-center gap-1" style={{ color: 'var(--nm-text-secondary)' }}>
            <Disc3 className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
            Artista & Gênero Top
          </span>
          <span className="text-sm font-bold truncate" style={{ color: 'var(--nm-text)' }}>
            {memories.topArtist ? `${memories.topArtist.artist} (${memories.topArtist.plays}x)` : '—'}
          </span>
          <span className="text-[11px] truncate" style={{ color: 'var(--nm-text-muted)' }}>
            {memories.topGenre ? `Gênero destaque: ${memories.topGenre.genre}` : 'Defina gêneros nos metadados'}
          </span>
        </div>

        <div className="rounded-xl border p-4 flex flex-col gap-1" style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}>
          <span className="text-[11px] flex items-center gap-1" style={{ color: 'var(--nm-text-secondary)' }}>
            <Heart className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
            Saúde da Biblioteca
          </span>
          <span className="font-mono-tabular text-2xl font-bold">{memories.libraryCompletionPct}%</span>
          <span className="text-[11px]" style={{ color: 'var(--nm-text-muted)' }}>
            {memories.favoriteCount} favorito(s) · {storage.incompleteItemsCount} sem capa/artista/gênero
          </span>
        </div>
      </section>

      {/* Milestones & Pinned Memories */}
      <section aria-label="Marcos e memórias" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[...memories.milestoneCards]
          .sort((a, b) => Number(pinnedIds.includes(b.id)) - Number(pinnedIds.includes(a.id)))
          .map((ms) => {
            const pinned = pinnedIds.includes(ms.id);
            return (
              <div
                key={ms.id}
                className="rounded-xl border p-3.5 flex items-start justify-between gap-2"
                style={{
                  backgroundColor: ms.achieved ? 'var(--nm-accent-soft)' : 'var(--nm-surface)',
                  borderColor: pinned ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                }}
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                    {ms.achieved ? '✓ ' : ''}
                    {ms.title}
                  </p>
                  <p className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                    {ms.subtitle}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={pinned ? `Desafixar ${ms.title}` : `Fixar ${ms.title}`}
                  onClick={() => togglePinMemory(ms.id)}
                  className="p-1.5 rounded-lg border cursor-pointer shrink-0"
                  style={{
                    borderColor: pinned ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                    color: pinned ? 'var(--nm-accent-bright)' : 'var(--nm-text-muted)',
                  }}
                >
                  <Pin className="w-3 h-3" fill={pinned ? 'currentColor' : 'none'} />
                </button>
              </div>
            );
          })}
      </section>

      {/* 24h Hour-of-Day Heatmap + Top 10 Tracks + Discoveries */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section
          aria-label="Mapa de calor por hora do dia"
          className="lg:col-span-5 rounded-xl border p-4 flex flex-col gap-3"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <Clock className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
              Mapa 24h de Audição
            </h2>
            <span className="text-[11px]" style={{ color: 'var(--nm-text-muted)' }}>
              {memories.peakPeriodLabel}
            </span>
          </div>
          <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5">
            {memories.hourlyDistribution.map((count, hour) => {
              const intensity = count > 0 ? Math.max(0.22, count / maxHourlyPlays) : 0;
              return (
                <div
                  key={hour}
                  title={`${String(hour).padStart(2, '0')}h: ${count} reprodução(ões)`}
                  className="rounded-md border p-1.5 flex flex-col items-center justify-center text-center"
                  style={{
                    backgroundColor: count > 0 ? 'var(--nm-accent-soft)' : 'var(--nm-surface-muted)',
                    borderColor: count > 0 ? 'var(--nm-accent)' : 'var(--nm-border-subtle)',
                    opacity: count > 0 ? 0.5 + intensity * 0.5 : 0.75,
                  }}
                >
                  <span className="text-[10px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                    {String(hour).padStart(2, '0')}h
                  </span>
                  <span className="text-[11px] font-mono-tabular font-bold" style={{ color: 'var(--nm-text)' }}>
                    {count}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section
          aria-label="Top 10 faixas e descobertas"
          className="lg:col-span-7 rounded-xl border p-4 grid grid-cols-1 md:grid-cols-2 gap-4"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
        >
          <div className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <Award className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
              Top 10 Faixas
            </h2>
            {memories.topTracksRanking.length === 0 ? (
              <p className="text-xs py-3" style={{ color: 'var(--nm-text-secondary)' }}>
                Toque faixas locais para gerar o ranking Top 10.
              </p>
            ) : (
              <div className="divide-y max-h-52 overflow-y-auto text-xs" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                {memories.topTracksRanking.map((entry, idx) => (
                  <button
                    key={entry.item.id}
                    type="button"
                    onClick={() => void playItem(entry.item)}
                    className="w-full py-1.5 flex items-center justify-between gap-2 text-left hover:underline cursor-pointer"
                  >
                    <span className="truncate">
                      <span className="font-mono-tabular mr-1.5" style={{ color: 'var(--nm-text-muted)' }}>
                        {idx + 1}.
                      </span>
                      {entry.item.title}
                    </span>
                    <span className="font-mono-tabular font-semibold shrink-0" style={{ color: 'var(--nm-accent-bright)' }}>
                      {entry.plays}x
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <Compass className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
              Descobertas no Período
            </h2>
            {memories.discoveries.length === 0 ? (
              <p className="text-xs py-3" style={{ color: 'var(--nm-text-secondary)' }}>
                Novas faixas ouvidas pela primeira vez aparecerão aqui.
              </p>
            ) : (
              <div className="divide-y max-h-52 overflow-y-auto text-xs" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                {memories.discoveries.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void playItem(item)}
                    className="w-full py-1.5 flex items-center justify-between gap-2 text-left hover:underline cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{item.title}</p>
                      <p className="text-[10px] truncate" style={{ color: 'var(--nm-text-muted)' }}>
                        {item.artist}
                      </p>
                    </div>
                    <span className="text-[10px] font-mono-tabular shrink-0" style={{ color: 'var(--nm-text-secondary)' }}>
                      {item.format}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 7-Day Activity Bar Chart + Rankings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section
          aria-label="Atividade dos últimos 7 dias"
          className="lg:col-span-5 rounded-xl border p-4 flex flex-col gap-3"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
              Reproduções nos Últimos 7 Dias
            </h2>
            <span className="text-[11px]" style={{ color: 'var(--nm-text-muted)' }}>
              {memories.dailyActivityBars.reduce((acc, b) => acc + b.minutes, 0)} min
            </span>
          </div>

          <div className="grid grid-cols-7 gap-2 items-end h-32 pt-3">
            {memories.dailyActivityBars.map((bucket, idx) => {
              const heightPct = bucket.plays > 0 ? Math.max(14, Math.round((bucket.plays / maxDailyPlays) * 100)) : 6;
              return (
                <div key={`${bucket.label}-${idx}`} className="flex flex-col items-center gap-1 h-full justify-end">
                  <span className="text-[10px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                    {bucket.plays > 0 ? bucket.plays : ''}
                  </span>
                  <div
                    title={`${bucket.label}: ${bucket.plays} reproduções (${bucket.minutes} min)`}
                    className="w-full max-w-[28px] rounded-t-md transition-all"
                    style={{
                      height: `${heightPct}%`,
                      backgroundColor: bucket.plays > 0 ? 'var(--nm-accent-bright)' : 'var(--nm-slider-track)',
                    }}
                  />
                  <span className="text-[10px] font-mono-tabular" style={{ color: 'var(--nm-text-muted)' }}>
                    {bucket.label}
                  </span>
                </div>
              );
            })}
          </div>

          {memories.topArtistsRanking.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t text-xs" style={{ borderColor: 'var(--nm-border-subtle)' }}>
              <div className="flex flex-col gap-1">
                <p className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--nm-text-muted)' }}>
                  Top Artistas
                </p>
                {memories.topArtistsRanking.map((a, idx) => (
                  <div key={a.artist} className="flex items-center justify-between gap-2">
                    <span className="truncate">{idx + 1}. {a.artist}</span>
                    <span className="font-mono-tabular font-semibold" style={{ color: 'var(--nm-accent-bright)' }}>
                      {a.plays}x
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-1">
                <p className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--nm-text-muted)' }}>
                  Top Álbuns
                </p>
                {memories.topAlbumsRanking.map((al, idx) => (
                  <div key={al.album} className="flex items-center justify-between gap-2">
                    <span className="truncate">{idx + 1}. {al.album}</span>
                    <span className="font-mono-tabular font-semibold" style={{ color: 'var(--nm-accent-bright)' }}>
                      {al.plays}x
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section
          aria-label="Distribuição de armazenamento"
          className="lg:col-span-7 rounded-xl border p-4 flex flex-col gap-3"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <HardDrive className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
              Uso por Categoria ({formatBytes(storage.totalBytes)} catalogados ·{' '}
              {storageStats.usage !== null ? `${formatBytes(storageStats.usage)} no IndexedDB` : 'IndexedDB indisponível'})
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleScanOrphans()}
                className="px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer"
                style={{ borderColor: 'var(--nm-border-subtle)' }}
              >
                Verificar Órfãos
              </button>
              {orphanResult && orphanResult.count > 0 && (
                <button
                  type="button"
                  onClick={() => void handlePurgeOrphans()}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--nm-error)', color: '#FFFFFF' }}
                >
                  Limpar {orphanResult.count} ({formatBytes(orphanResult.bytes)})
                </button>
              )}
            </div>
          </div>

          <div className="w-full h-3 rounded-full overflow-hidden flex" style={{ backgroundColor: 'var(--nm-slider-track)' }}>
            {(['music', 'video', 'image', 'document', 'archive', 'other'] as MediaCategory[]).map((cat) => {
              const pct = storage.byCategory[cat].percentage;
              if (pct <= 0) return null;
              return <div key={cat} style={{ width: `${pct}%`, backgroundColor: CAT_COLORS[cat] }} title={`${CAT_LABELS[cat]}: ${pct}%`} />;
            })}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            {(['music', 'video', 'image', 'document', 'archive', 'other'] as MediaCategory[]).map((cat) => (
              <div
                key={cat}
                className="rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <span className="flex items-center gap-1.5 truncate">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: CAT_COLORS[cat] }} />
                  {CAT_LABELS[cat]} ({storage.byCategory[cat].count})
                </span>
                <span className="font-mono-tabular text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                  {formatBytes(storage.byCategory[cat].bytes)}
                </span>
              </div>
            ))}
          </div>

          {/* Incomplete Metadata Quick-Fix List */}
          {storage.incompleteItems.length > 0 && (
            <div className="pt-2 border-t flex flex-col gap-2" style={{ borderColor: 'var(--nm-border-subtle)' }}>
              <h3 className="text-xs font-semibold">
                Metadados Incompletos ({storage.incompleteItemsCount})
              </h3>
              <div className="max-h-36 overflow-y-auto divide-y text-xs" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                {storage.incompleteItems.map((item) => (
                  <div key={item.id} className="py-1.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{item.title}</p>
                      <p className="text-[10px]" style={{ color: 'var(--nm-text-muted)' }}>
                        {!item.coverUrl ? 'Sem capa · ' : ''}
                        {!item.artist || item.artist === 'Artista Desconhecido' ? 'Sem artista · ' : ''}
                        {!item.genre ? 'Sem gênero' : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openQuickFixModal(item)}
                      className="px-2 py-1 rounded border text-[11px] flex items-center gap-1 shrink-0 cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-accent-bright)' }}
                    >
                      <Edit3 className="w-3 h-3" />
                      Completar
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Duplicate Cleanup Assistant + Largest Files */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section
          aria-label="Assistente de duplicados"
          className="lg:col-span-6 rounded-xl border p-4 flex flex-col gap-3"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4" style={{ color: 'var(--nm-warning)' }} />
              Duplicados Detectados ({storage.duplicateGroups.length})
            </h2>
            {storage.totalReclaimableDuplicateBytes > 0 && (
              <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--nm-warning)' }}>
                Recuperável: {formatBytes(storage.totalReclaimableDuplicateBytes)}
              </span>
            )}
          </div>

          {storage.duplicateGroups.length === 0 ? (
            <p className="text-xs py-4 text-center" style={{ color: 'var(--nm-text-secondary)' }}>
              Nenhum arquivo duplicado encontrado por SHA-256 ou título + tamanho.
            </p>
          ) : (
            <div className="flex flex-col gap-2 max-h-72 overflow-y-auto">
              {storage.duplicateGroups.map((grp) => (
                <div
                  key={grp.key}
                  className="rounded-lg border p-2.5 flex items-center justify-between gap-2 text-xs"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{grp.items[0].title}</p>
                    <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                      {grp.items.length} cópias ({grp.reason === 'hash' ? 'SHA-256 idêntico' : 'Nome + tamanho'}) · Economiza{' '}
                      {formatBytes(grp.reclaimableBytes)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      requestConfirm({
                        title: 'Remover cópias duplicadas',
                        message: `Manter a cópia original de "${grp.items[0].title}" e remover ${grp.items.length - 1} duplicata(s)?`,
                        confirmLabel: 'Remover Duplicatas',
                        destructive: true,
                        onConfirm: () => {
                          grp.items.slice(1).forEach((dup) => void removeMediaFromLibrary(dup.id));
                        },
                      })
                    }
                    className="px-2.5 py-1 rounded border text-[11px] shrink-0 cursor-pointer"
                    style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-error)' }}
                  >
                    Remover Cópias
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section
          aria-label="Maiores arquivos"
          className="lg:col-span-6 rounded-xl border p-4 flex flex-col gap-3"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
        >
          <h2 className="text-sm font-semibold">Maiores Arquivos da Biblioteca</h2>
          <div className="divide-y max-h-72 overflow-y-auto" style={{ borderColor: 'var(--nm-border-subtle)' }}>
            {storage.largestFiles.map((item) => (
              <div key={item.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => (item.category === 'music' || item.category === 'video' ? void playItem(item) : openPreviewModal(item))}
                  className="min-w-0 text-left flex-1 hover:underline cursor-pointer"
                >
                  <p className="font-medium truncate">{item.title}</p>
                  <p className="text-[10px]" style={{ color: 'var(--nm-text-secondary)' }}>
                    {CAT_LABELS[item.category]} · {item.format}
                  </p>
                </button>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono-tabular text-[11px]" style={{ color: 'var(--nm-text)' }}>
                    {formatBytes(item.sizeBytes)}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remover ${item.title}`}
                    onClick={() =>
                      requestConfirm({
                        title: 'Remover arquivo grande',
                        message: `Remover "${item.title}" (${formatBytes(item.sizeBytes)}) da biblioteca?`,
                        confirmLabel: 'Remover',
                        destructive: true,
                        onConfirm: () => void removeMediaFromLibrary(item.id),
                      })
                    }
                    className="p-1 cursor-pointer"
                    style={{ color: 'var(--nm-error)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Inline Metadata Fix Modal */}
      {editingIncomplete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Completar metadados"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setEditingIncomplete(null)}
        >
          <form
            onSubmit={(e) => void saveQuickFix(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border p-5 flex flex-col gap-3 nm-animate-in"
            style={{ backgroundColor: 'var(--nm-surface-elevated)', borderColor: 'var(--nm-border)' }}
          >
            <h3 className="font-display text-base font-bold truncate">Completar: {editingIncomplete.title}</h3>
            <label className="flex flex-col gap-1 text-xs">
              <span style={{ color: 'var(--nm-text-secondary)' }}>Artista</span>
              <input
                type="text"
                value={editArtist}
                onChange={(e) => setEditArtist(e.target.value)}
                placeholder="Ex.: Debussy"
                className="px-3 py-1.5 rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span style={{ color: 'var(--nm-text-secondary)' }}>Álbum</span>
              <input
                type="text"
                value={editAlbum}
                onChange={(e) => setEditAlbum(e.target.value)}
                placeholder="Ex.: Suite Bergamasque"
                className="px-3 py-1.5 rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span style={{ color: 'var(--nm-text-secondary)' }}>Gênero</span>
              <input
                type="text"
                value={editGenre}
                onChange={(e) => setEditGenre(e.target.value)}
                placeholder="Ex.: Clássica / Rock / Lo-Fi"
                className="px-3 py-1.5 rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingIncomplete(null)}
                className="px-3 py-1.5 rounded-lg border text-xs cursor-pointer"
                style={{ borderColor: 'var(--nm-border-subtle)' }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                Salvar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
