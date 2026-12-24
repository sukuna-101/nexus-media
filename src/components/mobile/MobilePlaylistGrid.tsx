import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Edit3,
  Heart,
  ImagePlus,
  ListMusic,
  MoreVertical,
  Play,
  Plus,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { MediaArtwork } from '../NeutralCover';
import { PlaylistMosaicCover } from '../PlaylistMosaicCover';
import { useNexus } from '../../context/NexusContext';
import { MediaItem, Playlist, SmartPlaylistRules } from '../../types/media';
import { normalizeSearchText, sanitizeFilename } from '../../utils/classifier';
import {
  AutoPlaylistSummary,
  buildAutoPlaylists,
  MobileSurfacePalette,
} from '../../utils/mobileMusicData';
import { describeSmartPlaylistRules } from '../../utils/smartPlaylists';
import { MobileTrackList } from './MobileTrackList';

interface MobilePlaylistGridProps {
  visibleMusic: MediaItem[];
  palette: MobileSurfacePalette;
  selectedPlaylistId: string | null;
  selectedAutoId: AutoPlaylistSummary['id'] | null;
  onSelectPlaylist: (id: string | null) => void;
  onSelectAutoPlaylist: (id: AutoPlaylistSummary['id'] | null) => void;
}

export const MobilePlaylistGrid: React.FC<MobilePlaylistGridProps> = ({
  visibleMusic,
  palette,
  selectedPlaylistId,
  selectedAutoId,
  onSelectPlaylist,
  onSelectAutoPlaylist,
}) => {
  const {
    resolvedTheme,
    playlists,
    playItem,
    createPlaylist,
    renamePlaylist,
    duplicatePlaylist,
    updatePlaylistDetails,
    deletePlaylist,
    addTracksToPlaylist,
    removeTrackFromPlaylist,
    reorderPlaylistTracks,
    resolvePlaylistTracks,
    importM3UPlaylist,
    requestConfirm,
    pushToast,
    registerBackHandler,
  } = useNexus();

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [nameError, setNameError] = useState('');
  const [smartMode, setSmartMode] = useState(false);
  const [smartFavoriteOnly, setSmartFavoriteOnly] = useState(false);
  const [smartNeverPlayedOnly, setSmartNeverPlayedOnly] = useState(false);
  const [smartHasLyricsOnly, setSmartHasLyricsOnly] = useState(false);
  const [smartRecentDays, setSmartRecentDays] = useState<number>(0);
  const [smartGenre, setSmartGenre] = useState('');
  const [smartSortBy, setSmartSortBy] = useState<SmartPlaylistRules['sortBy']>('recent');
  const [smartLimit, setSmartLimit] = useState<number>(0);

  const [pickerPlaylistId, setPickerPlaylistId] = useState<string | null>(null);
  const [pickedTrackIds, setPickedTrackIds] = useState<string[]>([]);
  const [menuPlaylist, setMenuPlaylist] = useState<Playlist | null>(null);
  const [renamingPlaylist, setRenamingPlaylist] = useState<Playlist | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const m3uInputRef = useRef<HTMLInputElement | null>(null);
  const coverTargetIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!createOpen) return;
    return registerBackHandler('mobile-playlist-create', () => {
      setCreateOpen(false);
      return true;
    });
  }, [createOpen, registerBackHandler]);

  useEffect(() => {
    if (!pickerPlaylistId) return;
    return registerBackHandler('mobile-playlist-picker', () => {
      setPickerPlaylistId(null);
      setPickedTrackIds([]);
      return true;
    });
  }, [pickerPlaylistId, registerBackHandler]);

  useEffect(() => {
    if (!menuPlaylist) return;
    return registerBackHandler('mobile-playlist-menu', () => {
      setMenuPlaylist(null);
      return true;
    });
  }, [menuPlaylist, registerBackHandler]);

  useEffect(() => {
    if (!renamingPlaylist) return;
    return registerBackHandler('mobile-playlist-rename', () => {
      setRenamingPlaylist(null);
      return true;
    });
  }, [registerBackHandler, renamingPlaylist]);

  const autoPlaylists = useMemo(() => buildAutoPlaylists(visibleMusic), [visibleMusic]);

  const selectedPlaylist = useMemo(
    () => (selectedPlaylistId ? playlists.find((p) => p.id === selectedPlaylistId) ?? null : null),
    [playlists, selectedPlaylistId]
  );

  const selectedAuto = useMemo(
    () => (selectedAutoId ? autoPlaylists.find((a) => a.id === selectedAutoId) ?? null : null),
    [autoPlaylists, selectedAutoId]
  );

  const exportPlaylistM3U = (pl: Playlist, tracks: MediaItem[]) => {
    const lines = ['#EXTM3U', `#PLAYLIST:${pl.name}`];
    for (const t of tracks) {
      lines.push(`#EXTINF:${Math.round(t.durationSec || 0)},${t.artist} - ${t.title}`);
      lines.push(t.relativePath || `${sanitizeFilename(t.artist)} - ${sanitizeFilename(t.title)}.${t.format.toLowerCase()}`);
    }
    const blob = new Blob([lines.join('\n')], { type: 'audio/x-mpegurl;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFilename(pl.name)}.m3u`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast(`Playlist "${pl.name}.m3u" exportada.`, 'success');
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) {
      setNameError('Digite um nome para a playlist.');
      return;
    }
    if (clean.length > 40) {
      setNameError('O nome deve ter no máximo 40 caracteres.');
      return;
    }
    if (playlists.some((p) => normalizeSearchText(p.name) === normalizeSearchText(clean))) {
      setNameError('Já existe uma playlist com este nome.');
      return;
    }

    if (smartMode) {
      const rules: SmartPlaylistRules = {
        favoriteOnly: smartFavoriteOnly || undefined,
        neverPlayedOnly: smartNeverPlayedOnly || undefined,
        hasLyricsOnly: smartHasLyricsOnly || undefined,
        recentAddedDays: smartRecentDays > 0 ? smartRecentDays : undefined,
        genre: smartGenre.trim() || undefined,
        sortBy: smartSortBy,
        limit: smartLimit > 0 ? smartLimit : undefined,
      };
      const created = await createPlaylist(clean, describeSmartPlaylistRules(rules), rules);
      setNewName('');
      setNameError('');
      setSmartMode(false);
      setCreateOpen(false);
      onSelectPlaylist(created.id);
      return;
    }

    const created = await createPlaylist(clean);
    setNewName('');
    setNameError('');
    setCreateOpen(false);
    setPickedTrackIds([]);
    setPickerPlaylistId(created.id);
    onSelectPlaylist(created.id);
  };

  const handleCoverUpload = (file: File) => {
    const targetId = coverTargetIdRef.current;
    if (!targetId) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void updatePlaylistDetails(targetId, { coverUrl: reader.result });
        pushToast('Capa da playlist atualizada.', 'success');
      }
    };
    reader.readAsDataURL(file);
  };

  // Sub-screen: Auto Playlist Detail
  if (selectedAuto) {
    return (
      <div className="flex flex-col gap-4 pb-4 nm-animate-in">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onSelectAutoPlaylist(null)}
            className="min-h-[44px] px-2 -ml-2 flex items-center gap-1.5 text-sm font-semibold cursor-pointer"
            style={{ color: palette.text }}
          >
            <ArrowLeft className="w-5 h-5" />
            Playlists
          </button>
        </div>

        <div
          className="relative rounded-2xl overflow-hidden p-4 flex items-center gap-4"
          style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
        >
          <MediaArtwork
            src={selectedAuto.items[0]?.coverUrl}
            alt={selectedAuto.title}
            kind="playlist"
            iconSize={28}
            className="w-20 h-20 rounded-xl object-cover shrink-0 shadow-md"
          />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: palette.accent }}>
              Lista Inteligente
            </p>
            <h1 className="text-lg font-bold truncate" style={{ color: palette.text }}>
              {selectedAuto.title}
            </h1>
            <p className="text-xs mt-0.5 tabular-nums" style={{ color: palette.textSecondary }}>
              {selectedAuto.subtitle} · {selectedAuto.items.length} música(s)
            </p>
          </div>
        </div>

        <MobileTrackList
          tracks={selectedAuto.items}
          palette={palette}
          showImportButton={false}
          emptyLabel={`Nenhuma faixa em "${selectedAuto.title}" ainda.`}
        />
      </div>
    );
  }

  // Sub-screen: User Playlist Detail (matching video 00:46-00:52)
  if (selectedPlaylist) {
    const isSmart = Boolean(selectedPlaylist.smartRules);
    const plTracks = resolvePlaylistTracks(selectedPlaylist);
    const heroCover = selectedPlaylist.coverUrl || plTracks[0]?.coverUrl;

    return (
      <div className="flex flex-col gap-4 pb-4 nm-animate-in">
        <input
          ref={coverInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleCoverUpload(f);
            e.target.value = '';
          }}
        />

        <div className="relative rounded-2xl overflow-hidden">
          {heroCover && (
            <img
              src={heroCover}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-45"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background: resolvedTheme.isDark
                ? 'linear-gradient(180deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0.92) 100%)'
                : 'linear-gradient(180deg, rgba(234,229,218,0.65) 0%, rgba(234,229,218,0.96) 100%)',
            }}
          />

          <div className="relative z-10 p-4 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                aria-label="Voltar para Playlists"
                onClick={() => onSelectPlaylist(null)}
                className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-full cursor-pointer"
                style={{ color: palette.text }}
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-1">
                {!isSmart && (
                  <button
                    type="button"
                    aria-label="Adicionar músicas à playlist"
                    onClick={() => {
                      setPickedTrackIds([]);
                      setPickerPlaylistId(selectedPlaylist.id);
                    }}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer"
                    style={{ color: palette.text }}
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Opções de ${selectedPlaylist.name}`}
                  onClick={() => setMenuPlaylist(selectedPlaylist)}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer"
                  style={{ color: palette.text }}
                >
                  <MoreVertical className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="w-24 h-24 rounded-2xl overflow-hidden shrink-0 shadow-xl">
                <PlaylistMosaicCover playlist={selectedPlaylist} tracks={plTracks} iconSize={30} />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="text-xl font-bold leading-tight truncate" style={{ color: palette.text }}>
                  {selectedPlaylist.name}
                </h1>
                <p className="text-xs mt-1 tabular-nums" style={{ color: palette.textSecondary }}>
                  {plTracks.length} {plTracks.length === 1 ? 'música' : 'músicas'}
                </p>
                {selectedPlaylist.description && (
                  <p className="text-[11px] mt-1 line-clamp-2" style={{ color: palette.textMuted }}>
                    {selectedPlaylist.description}
                  </p>
                )}
              </div>
            </div>

            {plTracks.length > 0 && (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    const shuffled = [...plTracks].sort(() => Math.random() - 0.5);
                    void playItem(shuffled[0], shuffled);
                  }}
                  className="min-h-[44px] rounded-full px-4 flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: palette.surfaceElevated, color: palette.text }}
                >
                  <Shuffle className="w-4 h-4" />
                  Aleatório
                </button>
                <button
                  type="button"
                  onClick={() => void playItem(plTracks[0], plTracks)}
                  className="min-h-[44px] rounded-full px-4 flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: palette.primaryButtonBg, color: palette.primaryButtonText }}
                >
                  <Play className="w-4 h-4" fill="currentColor" />
                  Reproduzir
                </button>
              </div>
            )}
          </div>
        </div>

        <MobileTrackList
          tracks={plTracks}
          palette={palette}
          showCountHeader={false}
          showImportButton={false}
          showPlayAllRow={false}
          playlistContextId={isSmart ? undefined : selectedPlaylist.id}
          onRemoveFromPlaylist={isSmart ? undefined : (mediaId) => void removeTrackFromPlaylist(selectedPlaylist.id, mediaId)}
          onReorderPlaylist={isSmart ? undefined : (from, to) => void reorderPlaylistTracks(selectedPlaylist.id, from, to)}
          emptyLabel={
            isSmart
              ? 'Nenhuma música da biblioteca atende a estas regras no momento.'
              : 'Esta playlist ainda está vazia. Toque em + acima para escolher músicas.'
          }
        />

        {plTracks.length === 0 && !isSmart && (
          <button
            type="button"
            onClick={() => {
              setPickedTrackIds([]);
              setPickerPlaylistId(selectedPlaylist.id);
            }}
            className="min-h-[44px] mx-auto px-5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: palette.accent, color: palette.accentTextOnPrimary }}
          >
            <Plus className="w-4 h-4" />
            Adicionar músicas
          </button>
        )}

        {renderPlaylistModals()}
      </div>
    );
  }

  function renderPlaylistModals() {
    const pickerTarget = pickerPlaylistId ? playlists.find((p) => p.id === pickerPlaylistId) : null;
    const existingSet = new Set(pickerTarget?.trackIds ?? []);
    const candidateTracks = visibleMusic.filter((m) => !existingSet.has(m.id));

    return (
      <>
        {/* Create Playlist Modal with 0/40 Counter matching video 00:34-00:40 */}
        {createOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Criar nova playlist"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
            onClick={() => setCreateOpen(false)}
          >
            <form
              onSubmit={handleCreateSubmit}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl p-5 flex flex-col gap-4 nm-animate-in"
              style={{
                backgroundColor: palette.surfaceElevated,
                border: `1px solid ${palette.borderSubtle}`,
                color: palette.text,
              }}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold">Nova Playlist</h2>
                <button
                  type="button"
                  aria-label="Fechar"
                  onClick={() => setCreateOpen(false)}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full cursor-pointer"
                  style={{ color: palette.textSecondary }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-col gap-1.5">
                <input
                  type="text"
                  autoFocus
                  maxLength={40}
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    if (nameError) setNameError('');
                  }}
                  placeholder="Nome da playlist"
                  aria-label="Nome da playlist"
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm outline-none"
                  style={{
                    backgroundColor: palette.surface,
                    border: `1px solid ${nameError ? '#FB7185' : palette.borderSubtle}`,
                    color: palette.text,
                  }}
                />
                <div className="flex items-center justify-between text-[11px] px-1">
                  <span style={{ color: '#FB7185' }}>{nameError}</span>
                  <span className="tabular-nums" style={{ color: palette.textMuted }}>
                    {newName.length}/40
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl" style={{ backgroundColor: palette.surface }}>
                <button
                  type="button"
                  onClick={() => setSmartMode(false)}
                  className="min-h-[36px] rounded-lg text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: !smartMode ? palette.accent : 'transparent',
                    color: !smartMode ? palette.accentTextOnPrimary : palette.textSecondary,
                  }}
                >
                  Manual
                </button>
                <button
                  type="button"
                  onClick={() => setSmartMode(true)}
                  className="min-h-[36px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                  style={{
                    backgroundColor: smartMode ? palette.accent : 'transparent',
                    color: smartMode ? palette.accentTextOnPrimary : palette.textSecondary,
                  }}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Inteligente
                </button>
              </div>

              {smartMode && (
                <div
                  className="rounded-2xl p-3 flex flex-col gap-2.5 text-xs"
                  style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
                >
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Somente favoritas</span>
                    <input type="checkbox" checked={smartFavoriteOnly} onChange={(e) => setSmartFavoriteOnly(e.target.checked)} />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Nunca reproduzidas</span>
                    <input
                      type="checkbox"
                      checked={smartNeverPlayedOnly}
                      onChange={(e) => setSmartNeverPlayedOnly(e.target.checked)}
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Somente com letra (LRC)</span>
                    <input type="checkbox" checked={smartHasLyricsOnly} onChange={(e) => setSmartHasLyricsOnly(e.target.checked)} />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1">
                      <span style={{ color: palette.textSecondary }}>Adicionadas</span>
                      <select
                        value={smartRecentDays}
                        onChange={(e) => setSmartRecentDays(Number(e.target.value))}
                        className="px-2 py-1.5 rounded-lg text-xs"
                        style={{ backgroundColor: palette.surfaceElevated, color: palette.text }}
                      >
                        <option value={0}>Qualquer data</option>
                        <option value={7}>Últimos 7 dias</option>
                        <option value={30}>Últimos 30 dias</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span style={{ color: palette.textSecondary }}>Ordenar por</span>
                      <select
                        value={smartSortBy}
                        onChange={(e) => setSmartSortBy(e.target.value as SmartPlaylistRules['sortBy'])}
                        className="px-2 py-1.5 rounded-lg text-xs"
                        style={{ backgroundColor: palette.surfaceElevated, color: palette.text }}
                      >
                        <option value="recent">Mais recentes</option>
                        <option value="most-played">Mais ouvidas</option>
                        <option value="title">Título (A–Z)</option>
                        <option value="duration">Duração</option>
                      </select>
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={smartGenre}
                      onChange={(e) => setSmartGenre(e.target.value)}
                      placeholder="Gênero (opcional)"
                      className="px-2.5 py-1.5 rounded-lg text-xs"
                      style={{ backgroundColor: palette.surfaceElevated, color: palette.text }}
                    />
                    <input
                      type="number"
                      min={0}
                      max={200}
                      value={smartLimit || ''}
                      onChange={(e) => setSmartLimit(Math.max(0, Number(e.target.value) || 0))}
                      placeholder="Limite (ex: 25)"
                      className="px-2.5 py-1.5 rounded-lg text-xs"
                      style={{ backgroundColor: palette.surfaceElevated, color: palette.text }}
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="min-h-[42px] px-4 rounded-full text-xs font-semibold cursor-pointer"
                  style={{ color: palette.textSecondary }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 rounded-full text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: palette.accent, color: palette.accentTextOnPrimary }}
                >
                  Criar
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Multi-Track Picker Modal matching video 00:41-00:46 */}
        {pickerTarget && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Adicionar músicas em ${pickerTarget.name}`}
            className="fixed inset-0 z-50 flex flex-col"
            style={{ backgroundColor: palette.bg, color: palette.text }}
          >
            <div
              className="h-14 pt-safe px-3 flex items-center justify-between gap-2 shrink-0"
              style={{ borderBottom: `1px solid ${palette.borderSubtle}`, backgroundColor: palette.glass }}
            >
              <button
                type="button"
                aria-label="Cancelar seleção"
                onClick={() => {
                  setPickerPlaylistId(null);
                  setPickedTrackIds([]);
                }}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <span className="text-sm font-bold truncate tabular-nums">
                {pickedTrackIds.length} Selecionado(s)
              </span>
              <button
                type="button"
                onClick={() => {
                  if (pickedTrackIds.length > 0) {
                    void addTracksToPlaylist(pickerTarget.id, pickedTrackIds);
                  }
                  setPickerPlaylistId(null);
                  setPickedTrackIds([]);
                }}
                className="min-h-[38px] px-4 rounded-full text-xs font-bold cursor-pointer"
                style={{ backgroundColor: palette.accent, color: palette.accentTextOnPrimary }}
              >
                OK
              </button>
            </div>

            {candidateTracks.length > 0 && (
              <div
                className="px-4 py-2.5 flex items-center justify-between text-xs"
                style={{ borderBottom: `1px solid ${palette.borderSubtle}` }}
              >
                <span style={{ color: palette.textSecondary }}>
                  Adicionar à &ldquo;{pickerTarget.name}&rdquo;
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPickedTrackIds(
                      pickedTrackIds.length === candidateTracks.length ? [] : candidateTracks.map((t) => t.id)
                    )
                  }
                  className="font-semibold cursor-pointer"
                  style={{ color: palette.accent }}
                >
                  {pickedTrackIds.length === candidateTracks.length ? 'Desmarcar tudo' : 'Selecionar tudo'}
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-1">
              {candidateTracks.length === 0 ? (
                <p className="text-xs text-center py-10" style={{ color: palette.textSecondary }}>
                  Todas as músicas disponíveis já fazem parte desta playlist.
                </p>
              ) : (
                candidateTracks.map((track) => {
                  const selected = pickedTrackIds.includes(track.id);
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() =>
                        setPickedTrackIds((prev) =>
                          prev.includes(track.id) ? prev.filter((id) => id !== track.id) : [...prev, track.id]
                        )
                      }
                      className="w-full min-h-[56px] px-2 py-1.5 rounded-xl flex items-center gap-3 text-left cursor-pointer"
                      style={{ backgroundColor: selected ? palette.accentSoft : 'transparent' }}
                    >
                      <span
                        className="w-5 h-5 rounded-full border flex items-center justify-center shrink-0"
                        style={{
                          borderColor: selected ? palette.accent : palette.textMuted,
                          backgroundColor: selected ? palette.accent : 'transparent',
                          color: palette.accentTextOnPrimary,
                        }}
                      >
                        {selected && <Check className="w-3 h-3" />}
                      </span>
                      <MediaArtwork
                        src={track.coverUrl}
                        alt={track.title}
                        kind="music"
                        iconSize={16}
                        className="w-11 h-11 rounded-lg object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold truncate">{track.title}</p>
                        <p className="text-xs truncate" style={{ color: palette.textSecondary }}>
                          {track.artist}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Playlist Options Bottom Sheet */}
        {menuPlaylist && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Opções de ${menuPlaylist.name}`}
            className="fixed inset-0 z-50 flex items-end bg-black/65 backdrop-blur-xs"
            onClick={() => setMenuPlaylist(null)}
          >
            <div
              className="w-full rounded-t-3xl p-4 pb-safe flex flex-col gap-1 nm-animate-in"
              style={{ backgroundColor: palette.surfaceElevated, color: palette.text }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1 rounded-full mx-auto mb-2" style={{ backgroundColor: palette.borderSubtle }} />
              <p className="text-sm font-bold px-3 pb-2 truncate">{menuPlaylist.name}</p>

              <button
                type="button"
                onClick={() => {
                  const target = menuPlaylist;
                  setMenuPlaylist(null);
                  setRenamingPlaylist(target);
                  setRenameDraft(target.name);
                }}
                className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
              >
                <Edit3 className="w-4 h-4" />
                Renomear playlist
              </button>
              <button
                type="button"
                onClick={() => {
                  coverTargetIdRef.current = menuPlaylist.id;
                  setMenuPlaylist(null);
                  coverInputRef.current?.click();
                }}
                className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
                Alterar capa
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = menuPlaylist;
                  setMenuPlaylist(null);
                  void duplicatePlaylist(target.id).then((copy) => {
                    if (copy) onSelectPlaylist(copy.id);
                  });
                }}
                className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                Duplicar playlist
              </button>
              <button
                type="button"
                onClick={() => {
                  const pl = menuPlaylist;
                  const tracks = resolvePlaylistTracks(pl);
                  exportPlaylistM3U(pl, tracks);
                  setMenuPlaylist(null);
                }}
                className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Exportar como .M3U
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = menuPlaylist;
                  setMenuPlaylist(null);
                  requestConfirm({
                    title: 'Excluir playlist',
                    message: `Deseja excluir a playlist "${target.name}"? As músicas continuarão na sua biblioteca.`,
                    confirmLabel: 'Excluir',
                    destructive: true,
                    onConfirm: () => {
                      if (selectedPlaylistId === target.id) onSelectPlaylist(null);
                      void deletePlaylist(target.id);
                    },
                  });
                }}
                className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
                style={{ color: '#FB7185' }}
              >
                <Trash2 className="w-4 h-4" />
                Excluir playlist
              </button>
            </div>
          </div>
        )}

        {/* Rename Playlist Dialog */}
        {renamingPlaylist && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Renomear playlist"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
            onClick={() => setRenamingPlaylist(null)}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!renameDraft.trim()) return;
                void renamePlaylist(renamingPlaylist.id, renameDraft.trim());
                setRenamingPlaylist(null);
              }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl p-5 flex flex-col gap-4 nm-animate-in"
              style={{ backgroundColor: palette.surfaceElevated, color: palette.text }}
            >
              <h2 className="text-base font-bold">Renomear playlist</h2>
              <input
                type="text"
                autoFocus
                maxLength={40}
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                aria-label="Novo nome da playlist"
                className="w-full px-3.5 py-2.5 rounded-xl text-sm outline-none"
                style={{
                  backgroundColor: palette.surface,
                  border: `1px solid ${palette.borderSubtle}`,
                  color: palette.text,
                }}
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRenamingPlaylist(null)}
                  className="min-h-[40px] px-4 rounded-full text-xs font-semibold cursor-pointer"
                  style={{ color: palette.textSecondary }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-5 rounded-full text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: palette.accent, color: palette.accentTextOnPrimary }}
                >
                  Salvar
                </button>
              </div>
            </form>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-5 pt-2 pb-4 nm-animate-in">
      <input
        ref={coverInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleCoverUpload(f);
          e.target.value = '';
        }}
      />
      <input
        ref={m3uInputRef}
        type="file"
        accept=".m3u,.m3u8"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void importM3UPlaylist(f);
          e.target.value = '';
        }}
      />

      {/* Smart Auto-Playlists matching video 00:30 */}
      <section aria-label="Listas inteligentes" className="grid grid-cols-2 gap-2.5">
        {autoPlaylists.map((auto) => (
          <button
            key={auto.id}
            type="button"
            onClick={() => onSelectAutoPlaylist(auto.id)}
            className="rounded-2xl p-3 text-left flex flex-col gap-2 cursor-pointer active:scale-[0.98] transition-transform"
            style={{
              backgroundColor: palette.surface,
              border: `1px solid ${palette.borderSubtle}`,
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                style={{ backgroundColor: palette.accentSoft, color: palette.accent }}
              >
                {auto.id === 'auto-favorites' ? <Heart className="w-4 h-4" /> : <ListMusic className="w-4 h-4" />}
              </span>
              <span className="text-xs font-bold tabular-nums" style={{ color: palette.textSecondary }}>
                {auto.items.length}
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-bold leading-snug line-clamp-2" style={{ color: palette.text }}>
                {auto.title}
              </p>
              <p className="text-[11px] truncate mt-0.5" style={{ color: palette.textSecondary }}>
                {auto.subtitle}
              </p>
            </div>
          </button>
        ))}
      </section>

      {/* User Playlists Header with Create (+) & M3U Import */}
      <section aria-label="Minhas playlists" className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold tabular-nums" style={{ color: palette.text }}>
            Minhas playlists ({playlists.length})
          </h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Importar playlist M3U"
              onClick={() => m3uInputRef.current?.click()}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full cursor-pointer"
              style={{ color: palette.textSecondary }}
            >
              <Upload className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Criar nova playlist"
              onClick={() => {
                setNewName('');
                setNameError('');
                setCreateOpen(true);
              }}
              className="min-h-[38px] px-3 rounded-full flex items-center gap-1 text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: palette.accentSoft, color: palette.accent }}
            >
              <Plus className="w-4 h-4" />
              Criar
            </button>
          </div>
        </div>

        {playlists.length === 0 ? (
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
              <ListMusic className="w-5 h-5" />
            </div>
            <div className="flex flex-col gap-1 max-w-xs">
              <h3 className="font-display text-lg font-bold leading-snug" style={{ color: palette.text }}>
                Crie sua primeira playlist
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: palette.textSecondary }}>
                Organize suas músicas do seu jeito.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setNewName('');
                setNameError('');
                setCreateOpen(true);
              }}
              className="min-h-[42px] px-4 rounded-full text-xs font-semibold cursor-pointer nm-btn-press"
              style={{ backgroundColor: palette.accent, color: palette.accentTextOnPrimary }}
            >
              Criar playlist
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {playlists.map((pl) => {
              const resolved = resolvePlaylistTracks(pl);
              const firstTrack = resolved[0];
              return (
                <div
                  key={pl.id}
                  className="flex items-center justify-between gap-2.5 py-1.5 px-1 rounded-xl"
                >
                  <button
                    type="button"
                    onClick={() => onSelectPlaylist(pl.id)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="w-13 h-13 rounded-xl overflow-hidden shrink-0">
                      <PlaylistMosaicCover playlist={pl} tracks={resolved} iconSize={20} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm font-semibold truncate" style={{ color: palette.text }}>
                          {pl.name}
                        </p>
                        {pl.smartRules && (
                          <span
                            className="text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0"
                            style={{ backgroundColor: palette.accentSoft, color: palette.accent }}
                          >
                            Inteligente
                          </span>
                        )}
                      </div>
                      <p className="text-xs tabular-nums truncate" style={{ color: palette.textSecondary }}>
                        {resolved.length} {resolved.length === 1 ? 'música' : 'músicas'}
                        {pl.smartRules ? ` · ${describeSmartPlaylistRules(pl.smartRules)}` : ''}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={`Opções de ${pl.name}`}
                    onClick={() => setMenuPlaylist(pl)}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer"
                    style={{ color: palette.textSecondary }}
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {renderPlaylistModals()}
    </div>
  );
};
