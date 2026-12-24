import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  CheckSquare,
  EyeOff,
  Heart,
  Info,
  ListMusic,
  ListPlus,
  MoreVertical,
  Music,
  Play,
  Plus,
  Scissors,
  Share2,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import { MediaArtwork } from '../NeutralCover';
import { useNexus } from '../../context/NexusContext';
import { MediaItem } from '../../types/media';
import { formatDuration } from '../../utils/classifier';
import { MobileSurfacePalette, MobileTrackSort, sortMusicTracks } from '../../utils/mobileMusicData';

interface MobileTrackListProps {
  tracks: MediaItem[];
  palette: MobileSurfacePalette;
  showCountHeader?: boolean;
  showImportButton?: boolean;
  showPlayAllRow?: boolean;
  playlistContextId?: string;
  onRemoveFromPlaylist?: (mediaId: string) => void;
  onReorderPlaylist?: (fromIdx: number, toIdx: number) => void;
  emptyTitle?: string;
  emptyLabel?: string;
}

const SORT_LABELS: { id: MobileTrackSort; label: string }[] = [
  { id: 'recent', label: 'Mais recentes' },
  { id: 'title', label: 'Título (A–Z)' },
  { id: 'artist', label: 'Artista (A–Z)' },
  { id: 'plays', label: 'Mais reproduzidas' },
  { id: 'duration', label: 'Duração' },
];

export const MobileTrackList: React.FC<MobileTrackListProps> = ({
  tracks,
  palette,
  showCountHeader = true,
  showImportButton = true,
  showPlayAllRow = true,
  playlistContextId,
  onRemoveFromPlaylist,
  onReorderPlaylist,
  emptyTitle = 'Sua biblioteca começa aqui',
  emptyLabel = 'Adicione suas primeiras faixas e construa sua coleção.',
}) => {
  const {
    currentMedia,
    isPlaying,
    playlists,
    playItem,
    addToQueue,
    playNextInQueue,
    toggleFavorite,
    toggleHiddenMedia,
    removeMediaFromLibrary,
    addTracksToPlaylist,
    resolvePlaylistTracks,
    openPreviewModal,
    openQuickRingtone,
    openAddContentModal,
    pushToast,
    requestConfirm,
    registerBackHandler,
  } = useNexus();

  const [sortBy, setSortBy] = useState<MobileTrackSort>('recent');
  const [sortSheetOpen, setSortSheetOpen] = useState(false);
  const [multiSelect, setMultiSelect] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [menuTrack, setMenuTrack] = useState<MediaItem | null>(null);
  const [playlistPickerIds, setPlaylistPickerIds] = useState<string[] | null>(null);

  useEffect(() => {
    if (!multiSelect) return;
    return registerBackHandler('mobile-tracklist-multiselect', () => {
      setMultiSelect(false);
      setSelectedIds([]);
      return true;
    });
  }, [multiSelect, registerBackHandler]);

  useEffect(() => {
    if (!sortSheetOpen) return;
    return registerBackHandler('mobile-tracklist-sort', () => {
      setSortSheetOpen(false);
      return true;
    });
  }, [registerBackHandler, sortSheetOpen]);

  useEffect(() => {
    if (!menuTrack) return;
    return registerBackHandler('mobile-tracklist-menu', () => {
      setMenuTrack(null);
      return true;
    });
  }, [menuTrack, registerBackHandler]);

  useEffect(() => {
    if (!playlistPickerIds) return;
    return registerBackHandler('mobile-tracklist-picker', () => {
      setPlaylistPickerIds(null);
      return true;
    });
  }, [playlistPickerIds, registerBackHandler]);

  const displayedTracks = useMemo(() => {
    if (playlistContextId) return tracks; // Preserve playlist custom ordering
    return sortMusicTracks(tracks, sortBy);
  }, [playlistContextId, sortBy, tracks]);

  const handlePlayAll = (shuffled: boolean) => {
    if (displayedTracks.length === 0) return;
    if (shuffled) {
      const list = [...displayedTracks].sort(() => Math.random() - 0.5);
      void playItem(list[0], list);
    } else {
      void playItem(displayedTracks[0], displayedTracks);
    }
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  };

  const handleShareTrack = async (item: MediaItem) => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: item.title,
          text: `${item.title} — ${item.artist} (NEXUS MEDIA)`,
        });
        return;
      } catch {
        // User cancelled or unavailable
      }
    }
    pushToast(`"${item.title}" pronto para compartilhamento na rede via Transferir LAN.`, 'info');
  };

  return (
    <div className="flex flex-col gap-3">
      {showCountHeader && (
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-sm font-semibold tabular-nums" style={{ color: palette.text }}>
              {displayedTracks.length} {displayedTracks.length === 1 ? 'Música' : 'Músicas'}
            </span>
            {showImportButton && (
              <button
                type="button"
                onClick={() => openAddContentModal('files')}
                className="min-h-[34px] px-2.5 rounded-full text-xs font-semibold flex items-center gap-1 cursor-pointer active:scale-95 transition-transform"
                style={{
                  backgroundColor: palette.accentSoft,
                  color: palette.accent,
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar conteúdo
              </button>
            )}
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {!playlistContextId && (
              <button
                type="button"
                aria-label="Ordenar faixas"
                onClick={() => setSortSheetOpen(true)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer"
                style={{ color: palette.textSecondary }}
              >
                <ArrowUpDown className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              aria-label={multiSelect ? 'Sair da seleção múltipla' : 'Selecionar várias músicas'}
              onClick={() => {
                setMultiSelect((v) => !v);
                setSelectedIds([]);
              }}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer"
              style={{ color: multiSelect ? palette.accent : palette.textSecondary }}
            >
              <CheckSquare className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {showPlayAllRow && displayedTracks.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => handlePlayAll(true)}
            className="min-h-[44px] rounded-full px-4 flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer active:scale-[0.98] transition-transform"
            style={{
              backgroundColor: palette.surfaceElevated,
              color: palette.text,
            }}
          >
            <Shuffle className="w-4 h-4" />
            Aleatório
          </button>
          <button
            type="button"
            onClick={() => handlePlayAll(false)}
            className="min-h-[44px] rounded-full px-4 flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer active:scale-[0.98] transition-transform"
            style={{
              backgroundColor: palette.primaryButtonBg,
              color: palette.primaryButtonText,
            }}
          >
            <Play className="w-4 h-4" fill="currentColor" />
            Reproduzir
          </button>
        </div>
      )}

      {multiSelect && (
        <div
          className="rounded-xl px-3 py-2 flex items-center justify-between gap-2"
          style={{ backgroundColor: palette.surfaceElevated, border: `1px solid ${palette.borderSubtle}` }}
        >
          <button
            type="button"
            onClick={() =>
              setSelectedIds(
                selectedIds.length === displayedTracks.length ? [] : displayedTracks.map((t) => t.id)
              )
            }
            className="text-xs font-semibold cursor-pointer py-1"
            style={{ color: palette.accent }}
          >
            {selectedIds.length === displayedTracks.length ? 'Desmarcar todas' : 'Selecionar todas'}
          </button>
          <span className="text-xs tabular-nums" style={{ color: palette.textSecondary }}>
            {selectedIds.length} selecionada(s)
          </span>
        </div>
      )}

      {displayedTracks.length === 0 ? (
        <div
          className="rounded-2xl p-6 text-center flex flex-col items-center gap-3 nm-animate-in"
          style={{
            background: `radial-gradient(circle at 50% 0%, ${palette.accentSoft}, transparent 65%), ${palette.surface}`,
            border: `1px solid ${palette.borderSubtle}`,
          }}
        >
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center"
            style={{
              backgroundColor: palette.accentSoft,
              border: `1px solid ${palette.borderSubtle}`,
              color: palette.accent,
            }}
            aria-hidden="true"
          >
            <Music className="w-5 h-5" />
          </div>
          <div className="flex flex-col gap-1 max-w-xs">
            <h3 className="font-display text-lg font-bold leading-snug" style={{ color: palette.text }}>
              {emptyTitle}
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: palette.textSecondary }}>
              {emptyLabel}
            </p>
          </div>
          {showImportButton && (
            <button
              type="button"
              onClick={() => openAddContentModal('files')}
              className="min-h-[42px] px-4 rounded-full text-xs font-semibold cursor-pointer nm-btn-press"
              style={{ backgroundColor: palette.accent, color: palette.accentTextOnPrimary }}
            >
              Adicionar músicas
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col">
          {displayedTracks.map((item, idx) => {
            const active = currentMedia?.id === item.id;
            const checked = selectedIds.includes(item.id);

            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2.5 py-2 px-1 rounded-xl transition-colors"
                style={{
                  backgroundColor: active ? palette.accentSoft : 'transparent',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (multiSelect) {
                      toggleSelectId(item.id);
                    } else {
                      void playItem(item, displayedTracks);
                    }
                  }}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer active:opacity-80"
                >
                  {multiSelect && (
                    <span
                      className="w-5 h-5 rounded-full border flex items-center justify-center shrink-0"
                      style={{
                        borderColor: checked ? palette.accent : palette.textMuted,
                        backgroundColor: checked ? palette.accent : 'transparent',
                        color: palette.accentTextOnPrimary,
                      }}
                    >
                      {checked && <Check className="w-3 h-3" />}
                    </span>
                  )}

                  <div className="relative w-12 h-12 rounded-lg overflow-hidden shrink-0">
                    <MediaArtwork
                      src={item.coverUrl}
                      alt={item.title}
                      kind="music"
                      iconSize={18}
                      className="w-full h-full object-cover"
                    />
                    {active && (
                      <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: palette.accent, opacity: isPlaying ? 1 : 0.7 }}
                        />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p
                      className="text-sm font-semibold truncate leading-snug"
                      style={{ color: active ? palette.accent : palette.text }}
                    >
                      {item.title}
                    </p>
                    <p className="text-xs truncate mt-0.5" style={{ color: palette.textSecondary }}>
                      {item.artist}
                    </p>
                  </div>
                </button>

                <div className="flex items-center gap-0.5 shrink-0">
                  {playlistContextId && onReorderPlaylist && (
                    <>
                      <button
                        type="button"
                        aria-label={`Subir ${item.title}`}
                        disabled={idx === 0}
                        onClick={() => onReorderPlaylist(idx, idx - 1)}
                        className="min-w-[34px] min-h-[44px] flex items-center justify-center disabled:opacity-25 cursor-pointer"
                        style={{ color: palette.textSecondary }}
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Descer ${item.title}`}
                        disabled={idx === displayedTracks.length - 1}
                        onClick={() => onReorderPlaylist(idx, idx + 1)}
                        className="min-w-[34px] min-h-[44px] flex items-center justify-center disabled:opacity-25 cursor-pointer"
                        style={{ color: palette.textSecondary }}
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  <span
                    className="text-[11px] font-mono-tabular pr-0.5"
                    style={{ color: palette.textMuted }}
                  >
                    {formatDuration(item.durationSec)}
                  </span>
                  <button
                    type="button"
                    aria-label={`Opções de ${item.title}`}
                    onClick={() => setMenuTrack(item)}
                    className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer"
                    style={{ color: palette.textSecondary }}
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Multi-select Contextual Action Bar */}
      {multiSelect && selectedIds.length > 0 && (
        <div
          className={`fixed ${
            currentMedia ? 'bottom-[116px]' : 'bottom-16'
          } left-3 right-3 z-40 rounded-2xl p-2.5 flex items-center justify-around gap-1 backdrop-blur-md shadow-2xl nm-animate-in`}
          style={{
            backgroundColor: palette.surfaceElevated,
            border: `1px solid ${palette.borderAccent}`,
          }}
        >
          <button
            type="button"
            onClick={() => setPlaylistPickerIds(selectedIds)}
            className="min-h-[40px] px-2.5 rounded-xl flex items-center gap-1 text-xs font-semibold cursor-pointer"
            style={{ color: palette.text }}
          >
            <ListPlus className="w-4 h-4" style={{ color: palette.accent }} />
            + Playlist
          </button>
          <button
            type="button"
            onClick={() => {
              const items = displayedTracks.filter((t) => selectedIds.includes(t.id));
              items.forEach((it) => addToQueue(it));
              pushToast(`${items.length} música(s) adicionada(s) à fila.`, 'success');
              setMultiSelect(false);
              setSelectedIds([]);
            }}
            className="min-h-[40px] px-2.5 rounded-xl flex items-center gap-1 text-xs font-semibold cursor-pointer"
            style={{ color: palette.text }}
          >
            <ListMusic className="w-4 h-4" />
            + Fila
          </button>
          {onRemoveFromPlaylist ? (
            <button
              type="button"
              onClick={() => {
                selectedIds.forEach((id) => onRemoveFromPlaylist(id));
                setMultiSelect(false);
                setSelectedIds([]);
              }}
              className="min-h-[40px] px-2.5 rounded-xl flex items-center gap-1 text-xs font-semibold cursor-pointer"
              style={{ color: '#FB7185' }}
            >
              <Trash2 className="w-4 h-4" />
              Remover
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                const count = selectedIds.length;
                const toDelete = [...selectedIds];
                requestConfirm({
                  title: 'Remover músicas selecionadas',
                  message: `Deseja remover ${count} música(s) da biblioteca local?`,
                  confirmLabel: 'Remover',
                  destructive: true,
                  onConfirm: () => {
                    toDelete.forEach((id) => void removeMediaFromLibrary(id));
                    setMultiSelect(false);
                    setSelectedIds([]);
                  },
                });
              }}
              className="min-h-[40px] px-2.5 rounded-xl flex items-center gap-1 text-xs font-semibold cursor-pointer"
              style={{ color: '#FB7185' }}
            >
              <Trash2 className="w-4 h-4" />
              Excluir
            </button>
          )}
        </div>
      )}

      {/* Sort Bottom Sheet */}
      {sortSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ordenar músicas"
          className="fixed inset-0 z-50 flex items-end bg-black/60 backdrop-blur-xs"
          onClick={() => setSortSheetOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl p-4 pb-safe flex flex-col gap-1 nm-animate-in"
            style={{ backgroundColor: palette.surfaceElevated, color: palette.text }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full mx-auto mb-2" style={{ backgroundColor: palette.borderSubtle }} />
            <p className="text-sm font-bold px-2 pb-2">Ordenar por</p>
            {SORT_LABELS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setSortBy(opt.id);
                  setSortSheetOpen(false);
                }}
                className="w-full min-h-[46px] px-3 rounded-xl flex items-center justify-between text-sm cursor-pointer"
                style={{
                  backgroundColor: sortBy === opt.id ? palette.accentSoft : 'transparent',
                  color: sortBy === opt.id ? palette.accent : palette.text,
                  fontWeight: sortBy === opt.id ? 600 : 400,
                }}
              >
                <span>{opt.label}</span>
                {sortBy === opt.id && <Check className="w-4 h-4" />}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Single Track Action Sheet */}
      {menuTrack && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Ações para ${menuTrack.title}`}
          className="fixed inset-0 z-50 flex items-end bg-black/65 backdrop-blur-xs"
          onClick={() => setMenuTrack(null)}
        >
          <div
            className="w-full rounded-t-3xl p-4 pb-safe flex flex-col gap-1 nm-animate-in"
            style={{ backgroundColor: palette.surfaceElevated, color: palette.text }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full mx-auto mb-2" style={{ backgroundColor: palette.borderSubtle }} />
            <div className="flex items-center gap-3 px-2 pb-3 mb-1" style={{ borderBottom: `1px solid ${palette.borderSubtle}` }}>
              <MediaArtwork
                src={menuTrack.coverUrl}
                alt={menuTrack.title}
                kind="music"
                iconSize={18}
                className="w-12 h-12 rounded-lg object-cover shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold truncate">{menuTrack.title}</p>
                <p className="text-xs truncate" style={{ color: palette.textSecondary }}>
                  {menuTrack.artist} · {menuTrack.album}
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar menu"
                onClick={() => setMenuTrack(null)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full cursor-pointer"
                style={{ color: palette.textSecondary }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                void playItem(menuTrack, displayedTracks);
                setMenuTrack(null);
              }}
              className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
            >
              <Play className="w-4 h-4" style={{ color: palette.accent }} />
              Reproduzir agora
            </button>
            <button
              type="button"
              onClick={() => {
                playNextInQueue(menuTrack);
                setMenuTrack(null);
              }}
              className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
            >
              <ListPlus className="w-4 h-4" style={{ color: palette.accent }} />
              Tocar em seguida
            </button>
            <button
              type="button"
              onClick={() => {
                addToQueue(menuTrack);
                setMenuTrack(null);
              }}
              className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
            >
              <ListMusic className="w-4 h-4" />
              Adicionar à fila
            </button>
            <button
              type="button"
              onClick={() => {
                setPlaylistPickerIds([menuTrack.id]);
                setMenuTrack(null);
              }}
              className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
            >
              <ListPlus className="w-4 h-4" />
              Adicionar à playlist
            </button>
            <button
              type="button"
              onClick={() => {
                void toggleFavorite(menuTrack.id);
                setMenuTrack(null);
              }}
              className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
            >
              <Heart
                className="w-4 h-4"
                fill={menuTrack.favorite ? 'currentColor' : 'none'}
                style={{ color: menuTrack.favorite ? palette.accent : palette.text }}
              />
              {menuTrack.favorite ? 'Remover dos favoritos' : 'Favoritar música'}
            </button>
            <button
              type="button"
              onClick={() => {
                openQuickRingtone(menuTrack);
                setMenuTrack(null);
              }}
              className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
            >
              <Scissors className="w-4 h-4" style={{ color: palette.accent }} />
              Cortar e definir como toque
            </button>
            <button
              type="button"
              onClick={() => {
                void handleShareTrack(menuTrack);
                setMenuTrack(null);
              }}
              className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              Compartilhar
            </button>
            <button
              type="button"
              onClick={() => {
                openPreviewModal(menuTrack);
                setMenuTrack(null);
              }}
              className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
            >
              <Info className="w-4 h-4" />
              Ver informações
            </button>
            <button
              type="button"
              onClick={() => {
                void toggleHiddenMedia(menuTrack.id);
                setMenuTrack(null);
              }}
              className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
            >
              <EyeOff className="w-4 h-4" />
              Ocultar da biblioteca
            </button>
            {onRemoveFromPlaylist ? (
              <button
                type="button"
                onClick={() => {
                  onRemoveFromPlaylist(menuTrack.id);
                  setMenuTrack(null);
                }}
                className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
                style={{ color: '#FB7185' }}
              >
                <Trash2 className="w-4 h-4" />
                Remover da playlist
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const target = menuTrack;
                  setMenuTrack(null);
                  requestConfirm({
                    title: 'Remover música',
                    message: `Deseja remover "${target.title}" da sua biblioteca local?`,
                    confirmLabel: 'Remover',
                    destructive: true,
                    onConfirm: () => void removeMediaFromLibrary(target.id),
                  });
                }}
                className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
                style={{ color: '#FB7185' }}
              >
                <Trash2 className="w-4 h-4" />
                Remover da biblioteca
              </button>
            )}
          </div>
        </div>
      )}

      {/* Add to Playlist Picker Modal */}
      {playlistPickerIds && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Selecionar playlist"
          className="fixed inset-0 z-50 flex items-end bg-black/65 backdrop-blur-xs"
          onClick={() => setPlaylistPickerIds(null)}
        >
          <div
            className="w-full rounded-t-3xl p-4 pb-safe flex flex-col gap-2 max-h-[70vh] overflow-y-auto nm-animate-in"
            style={{ backgroundColor: palette.surfaceElevated, color: palette.text }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2" style={{ borderBottom: `1px solid ${palette.borderSubtle}` }}>
              <p className="text-sm font-bold">Adicionar à playlist</p>
              <button
                type="button"
                onClick={() => setPlaylistPickerIds(null)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full cursor-pointer"
                style={{ color: palette.textSecondary }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {playlists.filter((p) => !p.smartRules).length === 0 ? (
              <p className="text-xs py-4 text-center" style={{ color: palette.textSecondary }}>
                Nenhuma playlist manual criada ainda. Crie uma na aba Playlists.
              </p>
            ) : (
              playlists
                .filter((p) => !p.smartRules)
                .map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      void addTracksToPlaylist(pl.id, playlistPickerIds);
                      setPlaylistPickerIds(null);
                      setMultiSelect(false);
                      setSelectedIds([]);
                    }}
                    className="w-full min-h-[48px] px-3 rounded-xl flex items-center justify-between gap-2 text-left cursor-pointer"
                    style={{ backgroundColor: palette.surface }}
                  >
                    <span className="text-sm font-medium truncate">{pl.name}</span>
                    <span className="text-xs tabular-nums" style={{ color: palette.textSecondary }}>
                      {resolvePlaylistTracks(pl).length} faixas
                    </span>
                  </button>
                ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
