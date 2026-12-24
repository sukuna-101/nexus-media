import React, { useMemo } from 'react';
import { ArrowLeft, ChevronRight, Folder, FolderSearch, Play, Tags } from 'lucide-react';
import { MediaArtwork } from '../NeutralCover';
import { useNexus } from '../../context/NexusContext';
import { DirectoryGroupSummary, groupMusicByDirectory } from '../../services/libraryService';
import { MediaItem } from '../../types/media';
import { formatBytes, normalizeGroupKey } from '../../utils/classifier';
import { groupMobileGenres, MobileGenreGroup, MobileSurfacePalette } from '../../utils/mobileMusicData';
import { MobileTrackList } from './MobileTrackList';

interface MobileFoldersViewProps {
  allMusic: MediaItem[];
  palette: MobileSurfacePalette;
  selectedFolderKey: string | null;
  onSelectFolder: (key: string | null) => void;
}

export const MobileFoldersView: React.FC<MobileFoldersViewProps> = ({
  allMusic,
  palette,
  selectedFolderKey,
  onSelectFolder,
}) => {
  const { folders, settings, openAddContentModal } = useNexus();

  const directoryGroups = useMemo(
    () => groupMusicByDirectory(allMusic, folders, settings.hiddenFolders ?? [], false),
    [allMusic, folders, settings.hiddenFolders]
  );

  const selectedGroup: DirectoryGroupSummary | null = useMemo(
    () => (selectedFolderKey ? directoryGroups.find((g) => g.key === selectedFolderKey) ?? null : null),
    [directoryGroups, selectedFolderKey]
  );

  if (selectedGroup) {
    return (
      <div className="flex flex-col gap-4 pb-4 nm-animate-in">
        <button
          type="button"
          onClick={() => onSelectFolder(null)}
          className="min-h-[44px] px-2 -ml-2 flex items-center gap-1.5 text-sm font-semibold w-fit cursor-pointer"
          style={{ color: palette.text }}
        >
          <ArrowLeft className="w-5 h-5" />
          Pastas
        </button>

        <div
          className="rounded-2xl p-4 flex items-center gap-3.5"
          style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
        >
          <div
            className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: palette.accentSoft, color: palette.accent }}
          >
            <Folder className="w-6 h-6" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-base font-bold truncate" style={{ color: palette.text }}>
              {selectedGroup.name}
            </h1>
            <p className="text-xs tabular-nums" style={{ color: palette.textSecondary }}>
              {selectedGroup.trackCount} {selectedGroup.trackCount === 1 ? 'música' : 'músicas'} ·{' '}
              {formatBytes(selectedGroup.totalBytes)}
            </p>
          </div>
        </div>

        <MobileTrackList tracks={selectedGroup.items} palette={palette} showImportButton={false} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 pt-2 pb-4 nm-animate-in">
      <div className="flex items-center justify-between px-1 gap-2">
        <span className="text-sm font-semibold tabular-nums" style={{ color: palette.text }}>
          {directoryGroups.length} {directoryGroups.length === 1 ? 'Pasta' : 'Pastas'}
        </span>
        <button
          type="button"
          onClick={() => openAddContentModal('folders')}
          className="min-h-[38px] px-3 rounded-full flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
          style={{ backgroundColor: palette.accentSoft, color: palette.accent }}
        >
          <FolderSearch className="w-4 h-4" />
          Adicionar pasta
        </button>
      </div>

      {directoryGroups.length === 0 ? (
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
            <Folder className="w-5 h-5" />
          </div>
          <div className="flex flex-col gap-1 max-w-xs">
            <h3 className="font-display text-lg font-bold leading-snug" style={{ color: palette.text }}>
              Suas pastas locais aparecerão aqui
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: palette.textSecondary }}>
              Selecione uma pasta do aparelho para navegar pelas músicas organizadas por diretório.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openAddContentModal('folders')}
            className="min-h-[42px] px-4 rounded-full text-xs font-semibold cursor-pointer nm-btn-press"
            style={{ backgroundColor: palette.accent, color: palette.accentTextOnPrimary }}
          >
            Escanear pasta
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          {directoryGroups.map((dir) => (
            <button
              key={dir.key}
              type="button"
              onClick={() => onSelectFolder(dir.key)}
              className="w-full min-h-[60px] px-1 py-1.5 rounded-xl flex items-center justify-between gap-3 text-left cursor-pointer active:opacity-80"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: palette.surfaceElevated, color: palette.accent }}
                >
                  <Folder className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold truncate" style={{ color: palette.text }}>
                    {dir.name}
                  </p>
                  <p className="text-xs truncate tabular-nums" style={{ color: palette.textSecondary }}>
                    {dir.trackCount} {dir.trackCount === 1 ? 'música' : 'músicas'} · {formatBytes(dir.totalBytes)}
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 shrink-0" style={{ color: palette.textMuted }} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

interface MobileGenresViewProps {
  visibleMusic: MediaItem[];
  palette: MobileSurfacePalette;
  selectedGenreName: string | null;
  onSelectGenre: (genre: string | null) => void;
}

export const MobileGenresView: React.FC<MobileGenresViewProps> = ({
  visibleMusic,
  palette,
  selectedGenreName,
  onSelectGenre,
}) => {
  const { playItem, openAddContentModal } = useNexus();

  const genres = useMemo(() => groupMobileGenres(visibleMusic, true), [visibleMusic]);

  const selectedGenre: MobileGenreGroup | null = useMemo(
    () =>
      selectedGenreName
        ? genres.find(
            (g) =>
              normalizeGroupKey(g.genre, 'sem genero') ===
              normalizeGroupKey(selectedGenreName, 'sem genero')
          ) ?? null
        : null,
    [genres, selectedGenreName]
  );

  if (selectedGenre) {
    return (
      <div className="flex flex-col gap-4 pb-4 nm-animate-in">
        <button
          type="button"
          onClick={() => onSelectGenre(null)}
          className="min-h-[44px] px-2 -ml-2 flex items-center gap-1.5 text-sm font-semibold w-fit cursor-pointer"
          style={{ color: palette.text }}
        >
          <ArrowLeft className="w-5 h-5" />
          Gêneros
        </button>

        <div
          className="rounded-2xl p-4 flex items-center gap-3.5"
          style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
        >
          <MediaArtwork
            src={selectedGenre.cover}
            alt={selectedGenre.genre}
            kind="music"
            iconSize={24}
            className="w-16 h-16 rounded-xl object-cover shrink-0"
          />
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold truncate" style={{ color: palette.text }}>
              {selectedGenre.genre}
            </h1>
            <p className="text-xs tabular-nums" style={{ color: palette.textSecondary }}>
              {selectedGenre.tracks.length} {selectedGenre.tracks.length === 1 ? 'música' : 'músicas'}
            </p>
          </div>
        </div>

        <MobileTrackList tracks={selectedGenre.tracks} palette={palette} showImportButton={false} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 pt-2 pb-4 nm-animate-in">
      <div className="flex items-center justify-between px-1">
        <span className="text-sm font-semibold tabular-nums" style={{ color: palette.text }}>
          {genres.length} {genres.length === 1 ? 'Gênero' : 'Gêneros'}
        </span>
      </div>

      {genres.length === 0 ? (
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
            <Tags className="w-5 h-5" />
          </div>
          <div className="flex flex-col gap-1 max-w-xs">
            <h3 className="font-display text-lg font-bold leading-snug" style={{ color: palette.text }}>
              Descubra por estilo musical
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: palette.textSecondary }}>
              Os gêneros das suas faixas são agrupados automaticamente após a importação.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openAddContentModal('files')}
            className="min-h-[42px] px-4 rounded-full text-xs font-semibold cursor-pointer nm-btn-press"
            style={{ backgroundColor: palette.accent, color: palette.accentTextOnPrimary }}
          >
            Adicionar músicas
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {genres.map((g) => (
            <div
              key={g.genre}
              className="relative rounded-2xl overflow-hidden h-[112px] p-3 flex flex-col justify-between"
              style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
            >
              {g.cover && (
                <img
                  src={g.cover}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover opacity-35"
                />
              )}
              <div
                aria-hidden="true"
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(12,14,20,0.35) 0%, rgba(12,14,20,0.88) 100%)',
                }}
              />
              <button
                type="button"
                onClick={() => onSelectGenre(g.genre)}
                className="relative z-10 text-left flex-1 flex flex-col justify-between cursor-pointer"
              >
                <span className="text-xs font-semibold tabular-nums text-white/80">
                  {g.tracks.length} {g.tracks.length === 1 ? 'música' : 'músicas'}
                </span>
                <p className="text-sm font-bold text-white truncate">{g.genre}</p>
              </button>
              <button
                type="button"
                aria-label={`Tocar gênero ${g.genre}`}
                onClick={() => void playItem(g.tracks[0], g.tracks)}
                className="absolute bottom-2.5 right-2.5 z-10 w-8 h-8 rounded-full bg-white/20 backdrop-blur-xs text-white flex items-center justify-center cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 ml-0.5" fill="currentColor" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
