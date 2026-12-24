import React, { useDeferredValue, useMemo } from 'react';
import { ArrowLeft, ChevronRight, Folder, History, Play, Search, Trash2, X } from 'lucide-react';
import { MediaArtwork } from '../NeutralCover';
import { useNexus } from '../../context/NexusContext';
import { DirectoryGroupSummary, groupMusicByDirectory } from '../../services/libraryService';
import { MediaItem, Playlist } from '../../types/media';
import {
  MobileAlbumGroup,
  MobileArtistGroup,
  MobileSurfacePalette,
  searchMobileLibrary,
} from '../../utils/mobileMusicData';

interface MobileMusicSearchProps {
  visibleMusic: MediaItem[];
  allMusic: MediaItem[];
  palette: MobileSurfacePalette;
  onClose: () => void;
  onSelectArtist: (artist: MobileArtistGroup) => void;
  onSelectAlbum: (album: MobileAlbumGroup) => void;
  onSelectPlaylist: (playlist: Playlist) => void;
  onSelectFolder: (folder: DirectoryGroupSummary) => void;
}

export const MobileMusicSearch: React.FC<MobileMusicSearchProps> = ({
  visibleMusic,
  allMusic,
  palette,
  onClose,
  onSelectArtist,
  onSelectAlbum,
  onSelectPlaylist,
  onSelectFolder,
}) => {
  const {
    searchQuery,
    setSearchQuery,
    searchHistory,
    recordSearchQuery,
    clearSearchHistory,
    playlists,
    folders,
    settings,
    playItem,
  } = useNexus();

  const deferredQuery = useDeferredValue(searchQuery);

  const directoryGroups = useMemo(
    () => groupMusicByDirectory(allMusic, folders, settings.hiddenFolders ?? [], false),
    [allMusic, folders, settings.hiddenFolders]
  );

  const results = useMemo(
    () => searchMobileLibrary(deferredQuery, visibleMusic, playlists, directoryGroups),
    [deferredQuery, directoryGroups, playlists, visibleMusic]
  );

  const hasQuery = deferredQuery.trim().length > 0;
  const totalMatches =
    results.tracks.length +
    results.artists.length +
    results.albums.length +
    results.playlists.length +
    results.folders.length;

  return (
    <div
      className="flex flex-col min-h-screen pb-24 nm-animate-in"
      style={{ backgroundColor: palette.bg, color: palette.text }}
    >
      {/* Top Search Header */}
      <header
        className="sticky top-0 z-30 h-14 pt-safe px-2 flex items-center gap-2 backdrop-blur-md"
        style={{
          backgroundColor: palette.glass,
          borderBottom: `1px solid ${palette.borderSubtle}`,
        }}
      >
        <button
          type="button"
          aria-label="Voltar da pesquisa"
          onClick={onClose}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer shrink-0"
          style={{ color: palette.text }}
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div
          className="flex-1 min-w-0 flex items-center gap-2 px-3 h-10 rounded-full border border-transparent focus-within:border-[var(--nm-accent-bright)] transition-colors"
          style={{ backgroundColor: palette.surfaceElevated }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: palette.textMuted }} />
          <input
            type="search"
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && searchQuery.trim()) {
                recordSearchQuery(searchQuery);
              }
            }}
            placeholder="Músicas, artistas, álbuns, pastas..."
            aria-label="Pesquisar na biblioteca musical"
            className="flex-1 min-w-0 bg-transparent text-sm outline-none focus:outline-none focus-visible:outline-none"
            style={{ color: palette.text }}
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Limpar pesquisa"
              onClick={() => setSearchQuery('')}
              className="min-w-[30px] min-h-[30px] flex items-center justify-center rounded-full cursor-pointer shrink-0"
              style={{ color: palette.textSecondary }}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 p-4 flex flex-col gap-5">
        {/* Search History Chips */}
        {!hasQuery && searchHistory.length > 0 && (
          <section aria-label="Pesquisas recentes" className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider" style={{ color: palette.textSecondary }}>
                Buscas recentes
              </span>
              <button
                type="button"
                aria-label="Limpar histórico de pesquisa"
                onClick={clearSearchHistory}
                className="min-h-[34px] px-2 flex items-center gap-1 text-xs cursor-pointer"
                style={{ color: palette.textMuted }}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Limpar
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {searchHistory.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setSearchQuery(item)}
                  className="min-h-[36px] px-3 rounded-full flex items-center gap-1.5 text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: palette.surfaceElevated,
                    color: palette.text,
                    border: `1px solid ${palette.borderSubtle}`,
                  }}
                >
                  <History className="w-3.5 h-3.5" style={{ color: palette.textMuted }} />
                  {item}
                </button>
              ))}
            </div>
          </section>
        )}

        {hasQuery && totalMatches === 0 ? (
          <div
            className="rounded-2xl p-8 text-center flex flex-col items-center gap-2"
            style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
          >
            <Search className="w-7 h-7" style={{ color: palette.textMuted }} />
            <p className="text-sm font-semibold">Nenhum resultado encontrado</p>
            <p className="text-xs" style={{ color: palette.textSecondary }}>
              Não encontramos correspondências para &ldquo;{deferredQuery}&rdquo; na sua biblioteca local.
            </p>
          </div>
        ) : (
          <>
            {/* Músicas */}
            {results.tracks.length > 0 && (
              <section aria-label="Músicas encontradas" className="flex flex-col gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider" style={{ color: palette.textSecondary }}>
                  {hasQuery ? `Músicas (${results.tracks.length})` : 'Sugestões do seu acervo'}
                </h2>
                <div className="flex flex-col gap-1">
                  {results.tracks.slice(0, 15).map((track) => (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => {
                        if (searchQuery.trim()) recordSearchQuery(searchQuery);
                        void playItem(track, results.tracks);
                      }}
                      className="w-full min-h-[56px] px-1 py-1.5 rounded-xl flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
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
                            {track.artist} · {track.album}
                          </p>
                        </div>
                      </div>
                      <Play className="w-4 h-4 shrink-0" style={{ color: palette.accent }} />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Artistas */}
            {results.artists.length > 0 && (
              <section aria-label="Artistas encontrados" className="flex flex-col gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider" style={{ color: palette.textSecondary }}>
                  Artistas ({results.artists.length})
                </h2>
                <div className="flex flex-col gap-1">
                  {results.artists.map((art) => (
                    <button
                      key={art.artist}
                      type="button"
                      onClick={() => {
                        if (searchQuery.trim()) recordSearchQuery(searchQuery);
                        onSelectArtist(art);
                      }}
                      className="w-full min-h-[54px] px-1 py-1.5 rounded-xl flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full overflow-hidden shrink-0">
                          <MediaArtwork
                            src={art.cover}
                            alt={art.artist}
                            kind="artist"
                            iconSize={16}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{art.artist}</p>
                          <p className="text-xs tabular-nums" style={{ color: palette.textSecondary }}>
                            {art.tracks.length} música(s)
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 shrink-0" style={{ color: palette.textMuted }} />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Álbuns */}
            {results.albums.length > 0 && (
              <section aria-label="Álbuns encontrados" className="flex flex-col gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider" style={{ color: palette.textSecondary }}>
                  Álbuns ({results.albums.length})
                </h2>
                <div className="flex flex-col gap-1">
                  {results.albums.map((alb) => (
                    <button
                      key={alb.key}
                      type="button"
                      onClick={() => {
                        if (searchQuery.trim()) recordSearchQuery(searchQuery);
                        onSelectAlbum(alb);
                      }}
                      className="w-full min-h-[54px] px-1 py-1.5 rounded-xl flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <MediaArtwork
                          src={alb.cover}
                          alt={alb.album}
                          kind="album"
                          iconSize={16}
                          className="w-10 h-10 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{alb.album}</p>
                          <p className="text-xs truncate" style={{ color: palette.textSecondary }}>
                            {alb.artist}
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 shrink-0" style={{ color: palette.textMuted }} />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Playlists */}
            {results.playlists.length > 0 && (
              <section aria-label="Playlists encontradas" className="flex flex-col gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider" style={{ color: palette.textSecondary }}>
                  Playlists ({results.playlists.length})
                </h2>
                <div className="flex flex-col gap-1">
                  {results.playlists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => {
                        if (searchQuery.trim()) recordSearchQuery(searchQuery);
                        onSelectPlaylist(pl);
                      }}
                      className="w-full min-h-[52px] px-1 py-1.5 rounded-xl flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{pl.name}</p>
                        <p className="text-xs tabular-nums" style={{ color: palette.textSecondary }}>
                          {pl.trackIds.length} música(s)
                        </p>
                      </div>
                      <ChevronRight className="w-4 h-4 shrink-0" style={{ color: palette.textMuted }} />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Pastas */}
            {results.folders.length > 0 && (
              <section aria-label="Pastas encontradas" className="flex flex-col gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider" style={{ color: palette.textSecondary }}>
                  Pastas ({results.folders.length})
                </h2>
                <div className="flex flex-col gap-1">
                  {results.folders.map((dir) => (
                    <button
                      key={dir.key}
                      type="button"
                      onClick={() => {
                        if (searchQuery.trim()) recordSearchQuery(searchQuery);
                        onSelectFolder(dir);
                      }}
                      className="w-full min-h-[52px] px-1 py-1.5 rounded-xl flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Folder className="w-5 h-5 shrink-0" style={{ color: palette.accent }} />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{dir.name}</p>
                          <p className="text-xs tabular-nums" style={{ color: palette.textSecondary }}>
                            {dir.trackCount} música(s)
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 shrink-0" style={{ color: palette.textMuted }} />
                    </button>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
};
