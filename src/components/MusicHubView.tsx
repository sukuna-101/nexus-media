import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Copy,
  Disc3,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Folder,
  FolderOpen,
  Heart,
  ListMusic,
  ListPlus,
  Mic2,
  MoreVertical,
  Music,
  Play,
  Plus,
  Radar,
  RefreshCw,
  Search,
  ShieldAlert,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { EmptyState } from './EmptyState';
import { MediaArtwork, NeutralCoverKind } from './NeutralCover';
import { PlaylistMosaicCover } from './PlaylistMosaicCover';
import { VirtualList } from './VirtualList';
import { useNexus } from '../context/NexusContext';
import { groupMusicByDirectory } from '../services/libraryService';
import { MediaItem, MusicSubTab, Playlist, SmartPlaylistRules } from '../types/media';
import { formatBytes, formatDuration, normalizeGroupKey, normalizeSearchText, sanitizeFilename } from '../utils/classifier';
import { describeSmartPlaylistRules } from '../utils/smartPlaylists';

const SUB_TABS: { id: MusicSubTab; label: string }[] = [
  { id: 'para-voce', label: 'Para você' },
  { id: 'faixas', label: 'Faixas' },
  { id: 'playlists', label: 'Playlists' },
  { id: 'pastas', label: 'Pastas' },
  { id: 'albuns', label: 'Álbuns' },
  { id: 'artistas', label: 'Artistas' },
  { id: 'generos', label: 'Gêneros' },
];

type DetailViewState =
  | { type: 'none' }
  | { type: 'playlist'; playlistId: string }
  | { type: 'auto-playlist'; id: string; title: string; items: MediaItem[] }
  | { type: 'folder'; key: string }
  | { type: 'album'; album: string; artist: string }
  | { type: 'artist'; artist: string }
  | { type: 'genre'; genre: string };

export const MusicHubView: React.FC = () => {
  const {
    library,
    libraryLoading,
    playlists,
    folders,
    watchedFolders,
    lastScanSummary,
    continueFolderScan,
    revalidateWatchedFolders,
    pickAndScanFolder,
    importFiles,
    searchQuery,
    currentMedia,
    settings,
    updateSettings,
    musicSubTab,
    setMusicSubTab,
    playItem,
    addToQueue,
    playNextInQueue,
    toggleFavorite,
    toggleHiddenMedia,
    toggleHiddenFolder,
    updateMediaMetadata,
    removeMediaFromLibrary,
    createPlaylist,
    renamePlaylist,
    duplicatePlaylist,
    deletePlaylist,
    addTracksToPlaylist,
    removeTrackFromPlaylist,
    reorderPlaylistTracks,
    resolvePlaylistTracks,
    reprocessLibraryMetadata,
    importM3UPlaylist,
    openPreviewModal,
    openAddContentModal,
    requestConfirm,
    pushToast,
  } = useNexus();

  const [detail, setDetail] = useState<DetailViewState>({ type: 'none' });
  const persistedMusicSort = settings.libraryViewPrefs?.['musicas-faixas']?.sortBy;
  const sortBy: 'added' | 'title' | 'artist' | 'plays' | 'duration' =
    persistedMusicSort === 'title' ||
    persistedMusicSort === 'artist' ||
    persistedMusicSort === 'plays' ||
    persistedMusicSort === 'duration'
      ? persistedMusicSort
      : 'added';
  const setSortBy = (nextSort: 'added' | 'title' | 'artist' | 'plays' | 'duration') => {
    updateSettings({
      libraryViewPrefs: {
        ...(settings.libraryViewPrefs ?? {}),
        'musicas-faixas': {
          ...(settings.libraryViewPrefs?.['musicas-faixas'] ?? {}),
          sortBy: nextSort,
        },
      },
    });
  };
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [batchTagOpen, setBatchTagOpen] = useState(false);
  const [batchArtist, setBatchArtist] = useState('');
  const [batchAlbum, setBatchAlbum] = useState('');
  const [batchGenre, setBatchGenre] = useState('');
  const [batchYear, setBatchYear] = useState('');
  const [batchDisc, setBatchDisc] = useState('');
  const [menuTrackId, setMenuTrackId] = useState<string | null>(null);
  const [reprocessing, setReprocessing] = useState(false);

  // Modals
  const [createPlOpen, setCreatePlOpen] = useState(false);
  const [newPlName, setNewPlName] = useState('');
  const [newPlError, setNewPlError] = useState('');
  const [newPlSmartMode, setNewPlSmartMode] = useState(false);
  const [smartFavOnly, setSmartFavOnly] = useState(false);
  const [smartNeverPlayedOnly, setSmartNeverPlayedOnly] = useState(false);
  const [smartHasLyricsOnly, setSmartHasLyricsOnly] = useState(false);
  const [smartRecentDays, setSmartRecentDays] = useState(0);
  const [smartGenre, setSmartGenre] = useState('');
  const [smartSortBy, setSmartSortBy] = useState<SmartPlaylistRules['sortBy']>('recent');
  const [smartLimit, setSmartLimit] = useState(0);

  const [trackPickerPlId, setTrackPickerPlId] = useState<string | null>(null);
  const [pickerSelected, setPickerSelected] = useState<string[]>([]);
  const [pickerSearch, setPickerSearch] = useState('');

  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanningActive, setScanningActive] = useState(false);
  const [hiddenModalOpen, setHiddenModalOpen] = useState(false);

  // Add to playlist modal (from single track context menu)
  const [addTrackModalId, setAddTrackModalId] = useState<string | null>(null);

  // Inline metadata edit modal
  const [editingItem, setEditingItem] = useState<MediaItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editArtist, setEditArtist] = useState('');
  const [editAlbumArtist, setEditAlbumArtist] = useState('');
  const [editAlbum, setEditAlbum] = useState('');
  const [editGenre, setEditGenre] = useState('');

  // Inline playlist rename
  const [renamingPlId, setRenamingPlId] = useState<string | null>(null);
  const [renamePlDraft, setRenamePlDraft] = useState('');

  const m3uInputRef = useRef<HTMLInputElement | null>(null);
  const fallbackFilesInputRef = useRef<HTMLInputElement | null>(null);
  const deferredSearch = useDeferredValue(searchQuery);

  // Close floating track menu on outside click or Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuTrackId(null);
        setCreatePlOpen(false);
        setTrackPickerPlId(null);
        setScannerOpen(false);
        setHiddenModalOpen(false);
        setAddTrackModalId(null);
        setEditingItem(null);
      }
    };
    const onClick = () => setMenuTrackId(null);
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onClick);
    };
  }, []);

  // Reset sub-detail when switching top-level sub-tabs
  useEffect(() => {
    setDetail({ type: 'none' });
    setSelectedIds([]);
    setMultiSelectMode(false);
  }, [musicSubTab]);

  const hiddenFolderSet = useMemo(() => new Set(settings.hiddenFolders ?? []), [settings.hiddenFolders]);

  const allMusic = useMemo(() => library.filter((m) => m.category === 'music'), [library]);

  const visibleMusic = useMemo(() => {
    return allMusic.filter((m) => {
      if (m.hidden) return false;
      if (m.folderId && (hiddenFolderSet.has(m.folderId) || hiddenFolderSet.has(`folder:${m.folderId}`))) return false;
      if (m.relativePath && m.relativePath.includes('/')) {
        const dir = m.relativePath.slice(0, m.relativePath.lastIndexOf('/'));
        if (hiddenFolderSet.has(dir) || hiddenFolderSet.has(`path:${dir}`)) return false;
      }
      return true;
    });
  }, [allMusic, hiddenFolderSet]);

  const hiddenTracks = useMemo(() => allMusic.filter((m) => m.hidden), [allMusic]);

  const filteredSortedTracks = useMemo(() => {
    const q = normalizeSearchText(deferredSearch);
    const list = q
      ? visibleMusic.filter(
          (m) =>
            normalizeSearchText(m.title).includes(q) ||
            normalizeSearchText(m.artist).includes(q) ||
            normalizeSearchText(m.album).includes(q) ||
            normalizeSearchText(m.genre ?? '').includes(q) ||
            normalizeSearchText(m.format).includes(q)
        )
      : [...visibleMusic];

    if (sortBy === 'title') list.sort((a, b) => a.title.localeCompare(b.title));
    else if (sortBy === 'artist') list.sort((a, b) => a.artist.localeCompare(b.artist));
    else if (sortBy === 'plays') list.sort((a, b) => b.playCount - a.playCount);
    else if (sortBy === 'duration') list.sort((a, b) => b.durationSec - a.durationSec);
    else list.sort((a, b) => b.addedAt - a.addedAt);
    return list;
  }, [deferredSearch, sortBy, visibleMusic]);

  // "Para você" real-activity data (strictly exclude isSeed from synthetic play counts!)
  const forYouData = useMemo(() => {
    const realMusic = visibleMusic.filter((m) => !m.isSeed);
    const recentlyPlayed = visibleMusic
      .filter((m) => Boolean(m.lastPlayedAt) && (!m.isSeed || m.playCount > 0))
      .sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0))
      .slice(0, 8);
    const mostPlayedReal = realMusic
      .filter((m) => m.playCount > 0)
      .sort((a, b) => b.playCount - a.playCount)
      .slice(0, 6);
    const recentlyAdded = [...visibleMusic].sort((a, b) => b.addedAt - a.addedAt).slice(0, 8);
    const withLyrics = visibleMusic.filter((m) => Boolean(m.lyrics && m.lyrics.trim().length > 0));
    const neverPlayed = visibleMusic.filter((m) => m.playCount === 0);

    const favArtistMap = new Map<string, { artist: string; cover?: string; tracks: MediaItem[]; plays: number }>();
    for (const m of visibleMusic) {
      const existing = favArtistMap.get(m.artist) ?? {
        artist: m.artist,
        cover: m.coverUrl,
        tracks: [],
        plays: 0,
      };
      existing.tracks.push(m);
      if (!m.isSeed) existing.plays += m.playCount;
      favArtistMap.set(m.artist, existing);
    }
    const favoriteArtists = Array.from(favArtistMap.values())
      .sort((a, b) => b.plays - a.plays || b.tracks.length - a.tracks.length)
      .slice(0, 6);

    return {
      recentlyPlayed,
      mostPlayedReal,
      recentlyAdded,
      withLyrics,
      neverPlayed,
      favoriteArtists,
    };
  }, [visibleMusic]);

  // Auto playlists + user playlists
  const autoPlaylists = useMemo(
    () => [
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
        title: 'Mais reproduzidas',
        subtitle: 'Suas faixas reais em destaque',
        items: visibleMusic
          .filter((m) => !m.isSeed && m.playCount > 0)
          .sort((a, b) => b.playCount - a.playCount)
          .slice(0, 20),
      },
    ],
    [visibleMusic]
  );

  // Grouped directories, albums, artists, genres
  const directoryGroups = useMemo(
    () => groupMusicByDirectory(allMusic, folders, settings.hiddenFolders ?? [], false),
    [allMusic, folders, settings.hiddenFolders]
  );

  const groupedAlbums = useMemo(() => {
    const map = new Map<string, { album: string; artist: string; cover?: string; tracks: MediaItem[] }>();
    for (const item of visibleMusic) {
      const key = `${normalizeGroupKey(item.album, 'album')}__${normalizeGroupKey(item.artist, 'artista')}`;
      const existing = map.get(key);
      if (existing) {
        existing.tracks.push(item);
        if (!existing.cover && item.coverUrl) existing.cover = item.coverUrl;
      } else {
        map.set(key, { album: item.album, artist: item.artist, cover: item.coverUrl, tracks: [item] });
      }
    }
    return Array.from(map.values());
  }, [visibleMusic]);

  const groupedArtists = useMemo(() => {
    const map = new Map<string, { artist: string; cover?: string; tracks: MediaItem[] }>();
    for (const item of visibleMusic) {
      const key = normalizeGroupKey(item.artist, 'artista');
      const existing = map.get(key);
      if (existing) {
        existing.tracks.push(item);
        if (!existing.cover && item.coverUrl) existing.cover = item.coverUrl;
      } else {
        map.set(key, { artist: item.artist, cover: item.coverUrl, tracks: [item] });
      }
    }
    return Array.from(map.values());
  }, [visibleMusic]);

  const groupedGenres = useMemo(() => {
    const map = new Map<string, { genre: string; cover?: string; tracks: MediaItem[] }>();
    for (const item of visibleMusic) {
      const g = item.genre?.trim() || 'Sem gênero';
      const key = normalizeGroupKey(g, 'sem genero');
      const existing = map.get(key);
      if (existing) {
        existing.tracks.push(item);
        if (!existing.cover && item.coverUrl) existing.cover = item.coverUrl;
      } else {
        map.set(key, { genre: g, cover: item.coverUrl, tracks: [item] });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.tracks.length - a.tracks.length);
  }, [visibleMusic]);

  const playShuffle = (items: MediaItem[]) => {
    if (items.length === 0) return;
    const shuffled = [...items].sort(() => Math.random() - 0.5);
    void playItem(shuffled[0], shuffled);
  };

  const playOrder = (items: MediaItem[]) => {
    if (items.length === 0) return;
    void playItem(items[0], items);
  };

  const openEditor = (item: MediaItem) => {
    setEditingItem(item);
    setEditTitle(item.title);
    setEditArtist(item.artist);
    setEditAlbumArtist(item.albumArtist ?? '');
    setEditAlbum(item.album);
    setEditGenre(item.genre ?? '');
  };

  const handleCreatePlaylistSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newPlName.trim();
    if (!clean) {
      setNewPlError('Digite um nome para a playlist.');
      return;
    }
    if (clean.length > 40) {
      setNewPlError('Máximo de 40 caracteres.');
      return;
    }
    if (playlists.some((p) => normalizeSearchText(p.name) === normalizeSearchText(clean))) {
      setNewPlError('Já existe uma playlist com este nome.');
      return;
    }

    if (newPlSmartMode) {
      const rules: SmartPlaylistRules = {
        favoriteOnly: smartFavOnly || undefined,
        neverPlayedOnly: smartNeverPlayedOnly || undefined,
        hasLyricsOnly: smartHasLyricsOnly || undefined,
        recentAddedDays: smartRecentDays > 0 ? smartRecentDays : undefined,
        genre: smartGenre.trim() || undefined,
        sortBy: smartSortBy,
        limit: smartLimit > 0 ? smartLimit : undefined,
      };
      const created = await createPlaylist(clean, describeSmartPlaylistRules(rules), rules);
      setCreatePlOpen(false);
      setNewPlName('');
      setNewPlError('');
      setNewPlSmartMode(false);
      setMusicSubTab('playlists');
      setDetail({ type: 'playlist', playlistId: created.id });
      return;
    }

    const created = await createPlaylist(clean);
    setCreatePlOpen(false);
    setNewPlName('');
    setNewPlError('');
    setTrackPickerPlId(created.id);
    setPickerSelected([]);
    setPickerSearch('');
  };

  const exportTrackToFile = (item: MediaItem) => {
    pushToast(`Use Download Center ou Backup para exportar os binários completos de "${item.title}".`, 'info');
    openPreviewModal(item);
  };

  const exportPlaylistM3U = (pl: Playlist, tracks: MediaItem[]) => {
    const lines = ['#EXTM3U'];
    for (const tr of tracks) {
      lines.push(`#EXTINF:${Math.round(tr.durationSec || 0)},${tr.artist} - ${tr.title}`);
      lines.push(tr.relativePath || `${tr.artist} - ${tr.title}.${tr.format.toLowerCase()}`);
    }
    const blob = new Blob([lines.join('\n')], { type: 'audio/x-mpegurl;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFilename(pl.name)}.m3u`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderPlayActionsBar = (items: MediaItem[], extraRight?: React.ReactNode) => (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={items.length === 0}
          onClick={() => playShuffle(items)}
          className="px-3.5 py-2 rounded-full border text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          style={{
            backgroundColor: 'var(--nm-surface)',
            borderColor: 'var(--nm-border)',
            color: 'var(--nm-text)',
          }}
        >
          <Shuffle className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
          Aleatório
        </button>
        <button
          type="button"
          disabled={items.length === 0}
          onClick={() => playOrder(items)}
          className="px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          style={{
            backgroundColor: 'var(--nm-accent)',
            color: 'var(--nm-accent-btn-text)',
          }}
        >
          <Play className="w-3.5 h-3.5" fill="currentColor" />
          Reproduzir ({items.length})
        </button>
      </div>
      {extraRight}
    </div>
  );

  const renderTrackRow = (item: MediaItem, listContext: MediaItem[], idx?: number) => {
    const active = currentMedia?.id === item.id;
    const checked = selectedIds.includes(item.id);
    const menuOpen = menuTrackId === item.id;

    return (
      <div
        key={item.id}
        className="relative px-3 py-2.5 flex items-center justify-between gap-2.5 transition-colors hover:opacity-95"
        style={{
          backgroundColor: active ? 'var(--nm-accent-soft)' : 'transparent',
          borderColor: 'var(--nm-border-subtle)',
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {multiSelectMode ? (
            <button
              type="button"
              aria-label={`Selecionar ${item.title}`}
              onClick={() =>
                setSelectedIds((prev) => (prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id]))
              }
              className="w-5 h-5 rounded border flex items-center justify-center shrink-0 cursor-pointer"
              style={{
                backgroundColor: checked ? 'var(--nm-accent)' : 'var(--nm-surface-muted)',
                borderColor: checked ? 'var(--nm-accent)' : 'var(--nm-border)',
                color: 'var(--nm-accent-btn-text)',
              }}
            >
              {checked && <Check className="w-3 h-3" />}
            </button>
          ) : idx !== undefined ? (
            <span className="w-5 text-center text-[11px] font-mono-tabular shrink-0" style={{ color: 'var(--nm-text-muted)' }}>
              {idx + 1}
            </span>
          ) : null}

          <button
            type="button"
            onClick={() => void playItem(item, listContext)}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
          >
            <MediaArtwork
              src={item.coverUrl}
              alt={item.title}
              kind="music"
              iconSize={16}
              className="w-10 h-10 rounded-lg object-cover shrink-0 border"
            />
            <div className="min-w-0 flex-1">
              <p
                className="text-xs sm:text-[13px] font-semibold truncate"
                style={{ color: active ? 'var(--nm-accent-bright)' : 'var(--nm-text)' }}
              >
                {item.title}
              </p>
              <p className="text-[11px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                {item.artist} · {item.album}
              </p>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span className="hidden sm:inline text-[11px] font-mono-tabular px-1.5" style={{ color: 'var(--nm-text-secondary)' }}>
            {formatDuration(item.durationSec)} · {item.format}
          </span>
          <button
            type="button"
            aria-label={item.favorite ? `Desfavoritar ${item.title}` : `Favoritar ${item.title}`}
            onClick={() => void toggleFavorite(item.id)}
            className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg cursor-pointer"
            style={{ color: item.favorite ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)' }}
          >
            <Heart className="w-4 h-4" fill={item.favorite ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            aria-label={`Mais opções para ${item.title}`}
            onClick={(e) => {
              e.stopPropagation();
              setMenuTrackId((prev) => (prev === item.id ? null : item.id));
            }}
            className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg cursor-pointer"
            style={{ color: 'var(--nm-text-secondary)' }}
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>

        {menuOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-3 top-11 z-40 w-52 rounded-xl border p-1.5 flex flex-col gap-0.5 nm-animate-in"
            style={{
              backgroundColor: 'var(--nm-surface-elevated)',
              borderColor: 'var(--nm-border)',
              boxShadow: 'var(--nm-shadow)',
            }}
          >
            <button
              type="button"
              onClick={() => {
                setMenuTrackId(null);
                void playItem(item, listContext);
              }}
              className="px-2.5 py-2 rounded-lg text-xs text-left flex items-center gap-2 hover:opacity-85 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
              Reproduzir agora
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuTrackId(null);
                playNextInQueue(item);
              }}
              className="px-2.5 py-2 rounded-lg text-xs text-left flex items-center gap-2 hover:opacity-85 cursor-pointer"
            >
              <ListPlus className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
              Tocar em seguida
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuTrackId(null);
                addToQueue(item);
              }}
              className="px-2.5 py-2 rounded-lg text-xs text-left flex items-center gap-2 hover:opacity-85 cursor-pointer"
            >
              <ListPlus className="w-3.5 h-3.5" />
              Adicionar à fila
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuTrackId(null);
                setAddTrackModalId(item.id);
              }}
              className="px-2.5 py-2 rounded-lg text-xs text-left flex items-center gap-2 hover:opacity-85 cursor-pointer"
            >
              <ListMusic className="w-3.5 h-3.5" />
              Adicionar à playlist
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuTrackId(null);
                openEditor(item);
              }}
              className="px-2.5 py-2 rounded-lg text-xs text-left flex items-center gap-2 hover:opacity-85 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Editar metadados
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuTrackId(null);
                void toggleHiddenMedia(item.id);
              }}
              className="px-2.5 py-2 rounded-lg text-xs text-left flex items-center gap-2 hover:opacity-85 cursor-pointer"
            >
              <EyeOff className="w-3.5 h-3.5" />
              Ocultar da lista
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuTrackId(null);
                exportTrackToFile(item);
              }}
              className="px-2.5 py-2 rounded-lg text-xs text-left flex items-center gap-2 hover:opacity-85 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              Detalhes técnicos
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuTrackId(null);
                requestConfirm({
                  title: 'Remover música',
                  message: `Deseja remover "${item.title}" da biblioteca local?`,
                  confirmLabel: 'Remover',
                  destructive: true,
                  onConfirm: () => void removeMediaFromLibrary(item.id),
                });
              }}
              className="px-2.5 py-2 rounded-lg text-xs text-left flex items-center gap-2 hover:opacity-85 cursor-pointer"
              style={{ color: 'var(--nm-error)' }}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remover da biblioteca
            </button>
          </div>
        )}
      </div>
    );
  };

  // Detail sub-views
  const renderDetailView = () => {
    if (detail.type === 'none') return null;

    if (detail.type === 'playlist') {
      const pl = playlists.find((p) => p.id === detail.playlistId);
      if (!pl) {
        return (
          <button type="button" onClick={() => setDetail({ type: 'none' })} className="text-xs underline cursor-pointer">
            Voltar para Playlists
          </button>
        );
      }
      const isSmart = Boolean(pl.smartRules);
      const plTracks = resolvePlaylistTracks(pl);

      return (
        <div className="flex flex-col gap-4 nm-animate-in">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setDetail({ type: 'none' })}
              className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar
            </button>
            <div className="flex items-center gap-1.5">
              {!isSmart && (
                <button
                  type="button"
                  onClick={() => {
                    setTrackPickerPlId(pl.id);
                    setPickerSelected([]);
                    setPickerSearch('');
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar músicas
                </button>
              )}
              <button
                type="button"
                aria-label="Exportar M3U"
                onClick={() => exportPlaylistM3U(pl, plTracks)}
                className="p-2 rounded-lg border cursor-pointer"
                style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Renomear playlist"
                onClick={() => {
                  setRenamingPlId(pl.id);
                  setRenamePlDraft(pl.name);
                }}
                className="p-2 rounded-lg border cursor-pointer"
                style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Duplicar playlist"
                title="Duplicar playlist"
                onClick={() => {
                  void duplicatePlaylist(pl.id).then((copy) => {
                    if (copy) setDetail({ type: 'playlist', playlistId: copy.id });
                  });
                }}
                className="p-2 rounded-lg border cursor-pointer"
                style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Excluir playlist"
                onClick={() =>
                  requestConfirm({
                    title: 'Excluir playlist',
                    message: `Deseja excluir a playlist "${pl.name}"?`,
                    confirmLabel: 'Excluir',
                    destructive: true,
                    onConfirm: () => {
                      void deletePlaylist(pl.id);
                      setDetail({ type: 'none' });
                    },
                  })
                }
                className="p-2 rounded-lg border cursor-pointer"
                style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-error)' }}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div
            className="rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center gap-4"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            <PlaylistMosaicCover
              tracks={plTracks}
              customCover={pl.coverUrl}
              alt={pl.name}
              iconSize={30}
              className="w-24 h-24 rounded-xl border shrink-0"
            />
            <div className="min-w-0 flex-1 flex flex-col gap-2">
              {renamingPlId === pl.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (renamePlDraft.trim()) void renamePlaylist(pl.id, renamePlDraft.trim().slice(0, 40));
                    setRenamingPlId(null);
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    value={renamePlDraft}
                    maxLength={40}
                    onChange={(e) => setRenamePlDraft(e.target.value)}
                    autoFocus
                    className="px-2.5 py-1 rounded-lg border text-xs outline-none"
                    style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-accent-bright)' }}
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                  >
                    Salvar
                  </button>
                </form>
              ) : (
                <h2 className="font-display text-xl font-bold truncate">{pl.name}</h2>
              )}
              <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
                {plTracks.length} faixa(s) na playlist
              </p>
              {renderPlayActionsBar(plTracks)}
            </div>
          </div>

          {plTracks.length === 0 ? (
            <EmptyState
              compact
              icon={<ListMusic className="w-6 h-6" />}
              title="Esta playlist ainda está vazia"
              description="Adicione faixas da sua biblioteca local para começar a ouvir."
              primaryAction={{
                label: 'Selecionar músicas',
                onClick: () => {
                  setTrackPickerPlId(pl.id);
                  setPickerSelected([]);
                },
                icon: <Plus className="w-3.5 h-3.5" />,
              }}
            />
          ) : (
            <div
              className="rounded-xl border divide-y overflow-hidden"
              style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
            >
              {plTracks.map((tr, i) => (
                <div key={tr.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => void playItem(tr, plTracks)}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <span className="w-5 text-center font-mono-tabular text-[11px]" style={{ color: 'var(--nm-text-muted)' }}>
                      {i + 1}
                    </span>
                    <MediaArtwork
                      src={tr.coverUrl}
                      alt={tr.title}
                      kind="music"
                      iconSize={14}
                      className="w-9 h-9 rounded object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{tr.title}</p>
                      <p className="text-[11px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                        {tr.artist} · {formatDuration(tr.durationSec)}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    {!isSmart && (
                      <>
                        <button
                          type="button"
                          disabled={i === 0}
                          aria-label="Mover para cima"
                          onClick={() => void reorderPlaylistTracks(pl.id, i, i - 1)}
                          className="p-1.5 rounded disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={i === plTracks.length - 1}
                          aria-label="Mover para baixo"
                          onClick={() => void reorderPlaylistTracks(pl.id, i, i + 1)}
                          className="p-1.5 rounded disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remover ${tr.title} da playlist`}
                          onClick={() => void removeTrackFromPlaylist(pl.id, tr.id)}
                          className="p-1.5 rounded cursor-pointer"
                          style={{ color: 'var(--nm-error)' }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (detail.type === 'auto-playlist') {
      return (
        <div className="flex flex-col gap-4 nm-animate-in">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setDetail({ type: 'none' })}
              className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              style={{ borderColor: 'var(--nm-border-subtle)' }}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar
            </button>
          </div>
          <div className="rounded-2xl border p-4 flex flex-col gap-2" style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}>
            <h2 className="font-display text-xl font-bold">{detail.title}</h2>
            <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
              {detail.items.length} música(s) nesta lista inteligente
            </p>
            {renderPlayActionsBar(detail.items)}
          </div>
          <div className="rounded-xl border divide-y overflow-visible" style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}>
            {detail.items.map((item, idx) => renderTrackRow(item, detail.items, idx))}
          </div>
        </div>
      );
    }

    let detailTitle = '';
    let detailSubtitle = '';
    let detailCover: string | undefined;
    let detailKind: NeutralCoverKind = 'music';
    let detailTracks: MediaItem[] = [];
    let folderKeyForHide: string | null = null;

    if (detail.type === 'folder') {
      const grp = directoryGroups.find((g) => g.key === detail.key);
      detailTitle = grp?.name || 'Pasta';
      detailSubtitle = grp ? `${grp.trackCount} faixas · ${formatBytes(grp.totalBytes)}` : 'Pasta vazia';
      detailTracks = grp?.items ?? [];
      detailCover = detailTracks[0]?.coverUrl;
      detailKind = 'folder';
      folderKeyForHide = detail.key;
    } else if (detail.type === 'album') {
      const alb = groupedAlbums.find(
        (a) =>
          normalizeGroupKey(a.album, 'album') === normalizeGroupKey(detail.album, 'album') &&
          normalizeGroupKey(a.artist, 'artista') === normalizeGroupKey(detail.artist, 'artista')
      );
      detailTitle = detail.album;
      detailSubtitle = `${detail.artist} · ${alb?.tracks.length ?? 0} faixas`;
      detailTracks = alb?.tracks ?? [];
      detailCover = alb?.cover;
      detailKind = 'album';
    } else if (detail.type === 'artist') {
      const art = groupedArtists.find(
        (a) => normalizeGroupKey(a.artist, 'artista') === normalizeGroupKey(detail.artist, 'artista')
      );
      detailTitle = detail.artist;
      detailSubtitle = `${art?.tracks.length ?? 0} música(s)`;
      detailTracks = art?.tracks ?? [];
      detailCover = art?.cover;
      detailKind = 'artist';
    } else if (detail.type === 'genre') {
      const gen = groupedGenres.find(
        (g) => normalizeGroupKey(g.genre, 'sem genero') === normalizeGroupKey(detail.genre, 'sem genero')
      );
      detailTitle = detail.genre;
      detailSubtitle = `${gen?.tracks.length ?? 0} música(s)`;
      detailTracks = gen?.tracks ?? [];
      detailCover = gen?.cover;
      detailKind = 'music';
    }

    return (
      <div className="flex flex-col gap-4 nm-animate-in">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setDetail({ type: 'none' })}
            className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--nm-border-subtle)' }}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar
          </button>
          {folderKeyForHide && (
            <button
              type="button"
              onClick={() => {
                toggleHiddenFolder(folderKeyForHide!);
                setDetail({ type: 'none' });
              }}
              className="px-3 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 cursor-pointer"
              style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
            >
              <EyeOff className="w-3.5 h-3.5" />
              Ocultar pasta
            </button>
          )}
        </div>

        <div
          className="rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center gap-4"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
        >
          <MediaArtwork
            src={detailCover}
            alt={detailTitle}
            kind={detailKind}
            iconSize={28}
            className="w-20 h-20 rounded-xl object-cover border shrink-0"
          />
          <div className="min-w-0 flex-1 flex flex-col gap-2">
            <h2 className="font-display text-xl font-bold truncate">{detailTitle}</h2>
            <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
              {detailSubtitle}
            </p>
            {renderPlayActionsBar(detailTracks)}
          </div>
        </div>

        <div
          className="rounded-xl border divide-y overflow-visible"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
        >
          {detail.type === 'album' &&
          new Set(detailTracks.map((t) => t.discNumber || 1)).size > 1 ? (
            Array.from(
              detailTracks
                .slice()
                .sort((a, b) => (a.discNumber || 1) - (b.discNumber || 1) || (a.trackNumber || 0) - (b.trackNumber || 0))
                .reduce((acc, tr) => {
                  const d = tr.discNumber || 1;
                  const arr = acc.get(d) ?? [];
                  arr.push(tr);
                  acc.set(d, arr);
                  return acc;
                }, new Map<number, MediaItem[]>())
                .entries()
            ).map(([discNum, discTracks]) => (
              <div key={`disc-${discNum}`}>
                <div
                  className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', color: 'var(--nm-accent-bright)' }}
                >
                  Disco {discNum} ({discTracks.length})
                </div>
                {discTracks.map((tr, i) => renderTrackRow(tr, detailTracks, i))}
              </div>
            ))
          ) : (
            detailTracks.map((tr, i) => renderTrackRow(tr, detailTracks, i))
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4 nm-animate-in">
      {/* Header + Sub-tabs Bar */}
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--nm-text)' }}>
              Músicas
            </h1>
            <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
              {visibleMusic.length} faixa(s) visível(is) · {playlists.length} playlist(s) · {directoryGroups.length} pasta(s)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={reprocessing}
              onClick={() => {
                setReprocessing(true);
                void reprocessLibraryMetadata().finally(() => setReprocessing(false));
              }}
              className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reprocessing ? 'animate-spin' : ''}`} style={{ color: 'var(--nm-accent-bright)' }} />
              Reprocessar capas
            </button>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
            >
              <Radar className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
              Escanear Música
            </button>
          </div>
        </div>

        {/* Sub-tab Strip */}
        <div
          role="tablist"
          aria-label="Seções de Música"
          className="flex items-center gap-1 overflow-x-auto pb-1 border-b"
          style={{ borderColor: 'var(--nm-border-subtle)' }}
        >
          {SUB_TABS.map((t) => {
            const active = musicSubTab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setMusicSubTab(t.id)}
                className="px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 relative cursor-pointer transition-colors"
                style={{
                  color: active ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)',
                  borderBottom: active ? '2px solid var(--nm-accent-bright)' : '2px solid transparent',
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      {detail.type !== 'none' ? (
        renderDetailView()
      ) : (
        <>
          {/* 1. PARA VOCÊ */}
          {musicSubTab === 'para-voce' && (
            <div className="flex flex-col gap-5">
              {libraryLoading ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <div key={idx} className="h-44 rounded-xl animate-pulse" style={{ backgroundColor: 'var(--nm-surface)' }} />
                  ))}
                </div>
              ) : (
                <>
                  {/* Quick Action Hero Strip */}
                  <div
                    className="rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3"
                    style={{
                      backgroundColor: 'var(--nm-surface)',
                      borderColor: 'var(--nm-border)',
                      boxShadow: 'var(--nm-shadow-sm)',
                    }}
                  >
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--nm-accent-bright)' }}>
                        Sua Central Musical
                      </p>
                      <h2 className="font-display text-lg font-bold mt-0.5">
                        {visibleMusic.length > 0 ? 'Pronto para ouvir agora' : 'Sua biblioteca começa aqui'}
                      </h2>
                      <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                        {visibleMusic.length > 0
                          ? 'Sua coleção musical offline organizada por faixas, pastas, álbuns e playlists.'
                          : 'Adicione suas primeiras faixas e construa sua coleção.'}
                      </p>
                    </div>
                    {visibleMusic.length > 0 ? (
                      renderPlayActionsBar(visibleMusic)
                    ) : (
                      <button
                        type="button"
                        onClick={() => openAddContentModal('files')}
                        className="px-4 py-2 rounded-full text-xs font-semibold cursor-pointer nm-btn-press"
                        style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                      >
                        Adicionar músicas
                      </button>
                    )}
                  </div>

                  {/* Recently Played */}
                  {forYouData.recentlyPlayed.length > 0 && (
                    <section className="flex flex-col gap-2.5">
                      <h2 className="text-sm font-semibold">Reproduzidos recentemente</h2>
                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
                        {forYouData.recentlyPlayed.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => void playItem(item, forYouData.recentlyPlayed)}
                            className="rounded-xl border p-2 text-left flex flex-col gap-2 hover:-translate-y-0.5 transition-transform cursor-pointer"
                            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                          >
                            <MediaArtwork
                              src={item.coverUrl}
                              alt={item.title}
                              kind="music"
                              iconSize={28}
                              className="w-full aspect-square rounded-lg object-cover"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">{item.title}</p>
                              <p className="text-[10px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                                {item.artist}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Real Top Played Summary (only when user actually played non-seed items) */}
                  {forYouData.mostPlayedReal.length > 0 && (
                    <section className="flex flex-col gap-2.5">
                      <h2 className="text-sm font-semibold">Resumo · Suas Mais Tocadas</h2>
                      <div
                        className="rounded-xl border divide-y overflow-hidden"
                        style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                      >
                        {forYouData.mostPlayedReal.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => void playItem(item, forYouData.mostPlayedReal)}
                            className="w-full px-3 py-2 flex items-center justify-between gap-3 text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <MediaArtwork
                                src={item.coverUrl}
                                alt={item.title}
                                kind="music"
                                iconSize={14}
                                className="w-9 h-9 rounded object-cover shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold truncate">{item.title}</p>
                                <p className="text-[11px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                                  {item.artist}
                                </p>
                              </div>
                            </div>
                            <span className="text-[11px] font-mono-tabular shrink-0" style={{ color: 'var(--nm-accent-bright)' }}>
                              {item.playCount}x
                            </span>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Recently Added */}
                  {forYouData.recentlyAdded.length > 0 && (
                    <section className="flex flex-col gap-2.5">
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-semibold">Adicionados recentemente</h2>
                        <button
                          type="button"
                          onClick={() => setMusicSubTab('faixas')}
                          className="text-xs font-medium cursor-pointer"
                          style={{ color: 'var(--nm-accent-bright)' }}
                        >
                          Ver todas &gt;
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
                        {forYouData.recentlyAdded.slice(0, 6).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => void playItem(item, forYouData.recentlyAdded)}
                            className="rounded-xl border p-2 text-left flex flex-col gap-2 hover:-translate-y-0.5 transition-transform cursor-pointer"
                            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                          >
                            <MediaArtwork
                              src={item.coverUrl}
                              alt={item.title}
                              kind="music"
                              iconSize={28}
                              className="w-full aspect-square rounded-lg object-cover"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">{item.title}</p>
                              <p className="text-[10px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                                {item.artist}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Playlists Shortcut */}
                  {playlists.length > 0 && (
                    <section className="flex flex-col gap-2.5">
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-semibold">Playlists</h2>
                        <button
                          type="button"
                          onClick={() => setMusicSubTab('playlists')}
                          className="text-xs font-medium cursor-pointer"
                          style={{ color: 'var(--nm-accent-bright)' }}
                        >
                          Gerenciar &gt;
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {playlists.slice(0, 3).map((pl) => {
                          const plResolved = resolvePlaylistTracks(pl);
                          return (
                            <button
                              key={pl.id}
                              type="button"
                              onClick={() => {
                                setMusicSubTab('playlists');
                                setTimeout(() => setDetail({ type: 'playlist', playlistId: pl.id }), 0);
                              }}
                              className="rounded-xl border p-3 flex items-center gap-3 text-left cursor-pointer"
                              style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                            >
                              <PlaylistMosaicCover
                                tracks={plResolved}
                                customCover={pl.coverUrl}
                                alt={pl.name}
                                iconSize={20}
                                className="w-12 h-12 rounded-lg shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold truncate">{pl.name}</p>
                                <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                                  {pl.trackIds.length} faixa(s)
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* Explore sua biblioteca */}
                  <section className="flex flex-col gap-2.5">
                    <h2 className="text-sm font-semibold">Explore sua biblioteca</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {forYouData.withLyrics.length > 0 && (
                        <button
                          type="button"
                          onClick={() => playOrder(forYouData.withLyrics)}
                          className="rounded-xl border p-3.5 text-left flex items-center justify-between gap-2 cursor-pointer"
                          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                        >
                          <div>
                            <p className="text-xs font-semibold">Músicas com letras</p>
                            <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                              {forYouData.withLyrics.length} faixa(s) com .LRC / letra
                            </p>
                          </div>
                          <Play className="w-4 h-4 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />
                        </button>
                      )}
                      {forYouData.neverPlayed.length > 0 && (
                        <button
                          type="button"
                          onClick={() => playShuffle(forYouData.neverPlayed)}
                          className="rounded-xl border p-3.5 text-left flex items-center justify-between gap-2 cursor-pointer"
                          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                        >
                          <div>
                            <p className="text-xs font-semibold">Descobertas não tocadas</p>
                            <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                              {forYouData.neverPlayed.length} faixa(s) inéditas
                            </p>
                          </div>
                          <Shuffle className="w-4 h-4 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => playShuffle(visibleMusic)}
                        className="rounded-xl border p-3.5 text-left flex items-center justify-between gap-2 cursor-pointer"
                        style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                      >
                        <div>
                          <p className="text-xs font-semibold">Mix Aleatório Geral</p>
                          <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                            Mistura dinâmica das {visibleMusic.length} faixas
                          </p>
                        </div>
                        <Music className="w-4 h-4 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />
                      </button>
                    </div>
                  </section>

                  {/* Favorite Artists */}
                  {forYouData.favoriteArtists.length > 0 && (
                    <section className="flex flex-col gap-2.5">
                      <h2 className="text-sm font-semibold">Artistas em destaque</h2>
                      <div className="flex items-center gap-3 overflow-x-auto pb-1">
                        {forYouData.favoriteArtists.map((art) => (
                          <button
                            key={art.artist}
                            type="button"
                            onClick={() => {
                              setMusicSubTab('artistas');
                              setTimeout(() => setDetail({ type: 'artist', artist: art.artist }), 0);
                            }}
                            className="flex flex-col items-center gap-1.5 w-20 shrink-0 cursor-pointer"
                          >
                            <div
                              className="w-16 h-16 rounded-full overflow-hidden shrink-0 border"
                              style={{ borderColor: 'var(--nm-border)' }}
                            >
                              <MediaArtwork
                                src={art.cover}
                                alt={art.artist}
                                kind="artist"
                                iconSize={24}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <span className="text-[11px] font-medium truncate w-full text-center">{art.artist}</span>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>
          )}

          {/* 2. FAIXAS */}
          {musicSubTab === 'faixas' && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {renderPlayActionsBar(filteredSortedTracks)}
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Ordenar faixas"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                    className="px-2.5 py-1.5 rounded-lg border text-xs outline-none cursor-pointer"
                    style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                  >
                    <option value="added">Recentes</option>
                    <option value="title">Nome A–Z</option>
                    <option value="artist">Artista</option>
                    <option value="plays">Mais reproduzidas</option>
                    <option value="duration">Duração</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      setMultiSelectMode((m) => !m);
                      setSelectedIds([]);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
                    style={{
                      backgroundColor: multiSelectMode ? 'var(--nm-accent)' : 'var(--nm-surface)',
                      borderColor: 'var(--nm-border-subtle)',
                      color: multiSelectMode ? 'var(--nm-accent-btn-text)' : 'var(--nm-text)',
                    }}
                  >
                    {multiSelectMode ? 'Concluir seleção' : 'Selecionar'}
                  </button>
                </div>
              </div>

              {multiSelectMode && selectedIds.length > 0 && (
                <div
                  className="rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
                >
                  <span>{selectedIds.length} selecionada(s)</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        selectedIds.forEach((id) => {
                          const it = visibleMusic.find((m) => m.id === id);
                          if (it) addToQueue(it);
                        });
                        setSelectedIds([]);
                        setMultiSelectMode(false);
                      }}
                      className="px-2.5 py-1 rounded border cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)' }}
                    >
                      Adicionar à Fila
                    </button>
                    {playlists.length > 0 && (
                      <select
                        aria-label="Adicionar selecionadas à playlist"
                        defaultValue=""
                        onChange={(e) => {
                          if (!e.target.value) return;
                          void addTracksToPlaylist(e.target.value, selectedIds);
                          setSelectedIds([]);
                          setMultiSelectMode(false);
                          e.target.value = '';
                        }}
                        className="px-2 py-1 rounded border text-xs outline-none cursor-pointer"
                        style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                      >
                        <option value="">+ Playlist...</option>
                        {playlists.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setBatchArtist('');
                        setBatchAlbum('');
                        setBatchGenre('');
                        setBatchYear('');
                        setBatchDisc('');
                        setBatchTagOpen(true);
                      }}
                      className="px-2.5 py-1 rounded border flex items-center gap-1 cursor-pointer"
                      style={{ borderColor: 'var(--nm-accent-bright)', color: 'var(--nm-accent-bright)' }}
                    >
                      <Tag className="w-3 h-3" />
                      Editar Tags
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        selectedIds.forEach((id) => void toggleHiddenMedia(id));
                        setSelectedIds([]);
                        setMultiSelectMode(false);
                      }}
                      className="px-2.5 py-1 rounded border cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)' }}
                    >
                      Ocultar
                    </button>
                  </div>
                </div>
              )}

              {filteredSortedTracks.length === 0 ? (
                visibleMusic.length === 0 ? (
                  <EmptyState
                    compact
                    icon={<Music className="w-6 h-6" />}
                    title="Sua biblioteca começa aqui"
                    description="Adicione suas primeiras faixas e construa sua coleção."
                    primaryAction={{
                      label: 'Adicionar músicas',
                      onClick: () => openAddContentModal('files'),
                      icon: <Plus className="w-3.5 h-3.5" />,
                    }}
                  />
                ) : (
                  <div
                    className="rounded-xl border p-8 text-center text-xs flex flex-col items-center gap-2"
                    style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
                  >
                    <p>Nenhuma música visível para os filtros atuais.</p>
                    <button
                      type="button"
                      onClick={() => openAddContentModal('files')}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer nm-btn-press"
                      style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                    >
                      Adicionar músicas
                    </button>
                  </div>
                )
              ) : (
                <div
                  className="rounded-xl border overflow-visible"
                  style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <VirtualList
                    items={filteredSortedTracks}
                    rowHeight={62}
                    maxHeight={620}
                    threshold={120}
                    className="divide-y"
                    renderRow={(tr) => renderTrackRow(tr, filteredSortedTracks)}
                  />
                </div>
              )}
            </div>
          )}

          {/* 3. PLAYLISTS */}
          {musicSubTab === 'playlists' && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Playlists Automáticas</h2>
                <div className="flex items-center gap-2">
                  <input
                    ref={m3uInputRef}
                    type="file"
                    accept=".m3u,.m3u8,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void importM3UPlaylist(f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => m3uInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Importar M3U
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewPlName('');
                      setNewPlError('');
                      setCreatePlOpen(true);
                    }}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Nova Playlist
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {autoPlaylists.map((ap) => (
                  <button
                    key={ap.id}
                    type="button"
                    onClick={() => setDetail({ type: 'auto-playlist', id: ap.id, title: ap.title, items: ap.items })}
                    className="rounded-xl border p-3 text-left flex flex-col gap-1.5 cursor-pointer hover:opacity-95"
                    style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                  >
                    <div className="flex items-center justify-between">
                      <ListMusic className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
                      <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                        {ap.items.length}
                      </span>
                    </div>
                    <p className="text-xs font-semibold truncate">{ap.title}</p>
                    <p className="text-[10px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                      {ap.subtitle}
                    </p>
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-2.5">
                <h2 className="text-sm font-semibold">Minhas Playlists ({playlists.length})</h2>
                {playlists.length === 0 ? (
                  <EmptyState
                    compact
                    icon={<ListMusic className="w-6 h-6" />}
                    title="Crie sua primeira playlist"
                    description="Organize suas músicas do seu jeito."
                    primaryAction={{
                      label: 'Criar playlist',
                      onClick: () => {
                        setNewPlName('');
                        setNewPlError('');
                        setCreatePlOpen(true);
                      },
                      icon: <Plus className="w-3.5 h-3.5" />,
                    }}
                  />
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {playlists.map((pl) => {
                      const plTracks = resolvePlaylistTracks(pl);
                      return (
                        <div
                          key={pl.id}
                          className="rounded-xl border p-3 flex items-center justify-between gap-3"
                          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
                        >
                          <button
                            type="button"
                            onClick={() => setDetail({ type: 'playlist', playlistId: pl.id })}
                            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <PlaylistMosaicCover
                              tracks={plTracks}
                              customCover={pl.coverUrl}
                              alt={pl.name}
                              iconSize={20}
                              className="w-12 h-12 rounded-lg shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="text-xs font-semibold truncate">{pl.name}</p>
                                {pl.smartRules && (
                                  <span
                                    className="text-[9px] font-bold px-1 py-0.5 rounded shrink-0"
                                    style={{ backgroundColor: 'var(--nm-accent-soft)', color: 'var(--nm-accent-bright)' }}
                                  >
                                    Inteligente
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] font-mono-tabular truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                                {plTracks.length} música(s)
                                {pl.smartRules ? ` · ${describeSmartPlaylistRules(pl.smartRules)}` : ''}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            aria-label={`Reproduzir playlist ${pl.name}`}
                            onClick={() => {
                              if (plTracks[0]) void playItem(plTracks[0], plTracks);
                              else setDetail({ type: 'playlist', playlistId: pl.id });
                            }}
                            className="p-2 rounded-full shrink-0 cursor-pointer"
                            style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                          >
                            <Play className="w-3.5 h-3.5" fill="currentColor" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 4. PASTAS */}
          {musicSubTab === 'pastas' && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
                  Diretórios locais e pastas virtuais agrupados com suas músicas visíveis.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {(hiddenTracks.length > 0 || (settings.hiddenFolders?.length ?? 0) > 0) && (
                    <button
                      type="button"
                      onClick={() => setHiddenModalOpen(true)}
                      className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                      style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      Músicas ocultas ({hiddenTracks.length + (settings.hiddenFolders?.length ?? 0)})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                  >
                    <Radar className="w-3.5 h-3.5" />
                    Escanear Pasta
                  </button>
                </div>
              </div>

              {watchedFolders.some((w) => w.permissionStatus === 'prompt') && (
                <div
                  className="rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
                >
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0" style={{ color: 'var(--nm-warning)' }} />
                    <span>Uma ou mais pastas locais monitoradas aguardam revalidação de permissão do navegador.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void revalidateWatchedFolders(true)}
                    className="px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                  >
                    Revalidar Acesso
                  </button>
                </div>
              )}

              {directoryGroups.length === 0 ? (
                <EmptyState
                  compact
                  icon={<FolderOpen className="w-6 h-6" />}
                  title="Nenhuma pasta visível"
                  description="Escaneie uma pasta local do seu dispositivo ou restaure pastas ocultas."
                  primaryAction={{
                    label: 'Escanear Pasta',
                    onClick: () => setScannerOpen(true),
                    icon: <Radar className="w-3.5 h-3.5" />,
                  }}
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {directoryGroups.map((grp) => (
                    <div
                      key={grp.key}
                      className="rounded-xl border p-3.5 flex items-center justify-between gap-3"
                      style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
                    >
                      <button
                        type="button"
                        onClick={() => setDetail({ type: 'folder', key: grp.key })}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div
                          className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
                          style={{ backgroundColor: 'var(--nm-accent-soft)', color: 'var(--nm-accent-bright)' }}
                        >
                          <FolderOpen className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{grp.name}</p>
                          <p className="text-[11px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                            {grp.trackCount} faixa(s) · {formatBytes(grp.totalBytes)}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        aria-label={`Ocultar pasta ${grp.name}`}
                        onClick={() => toggleHiddenFolder(grp.key)}
                        className="p-2 rounded-lg cursor-pointer"
                        style={{ color: 'var(--nm-text-secondary)' }}
                      >
                        <EyeOff className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 5. ÁLBUNS */}
          {musicSubTab === 'albuns' &&
            (groupedAlbums.length === 0 ? (
              <EmptyState
                compact
                icon={<Disc3 className="w-6 h-6" />}
                title="Seus álbuns ainda estão vazios"
                description="Quando suas músicas forem identificadas, seus álbuns aparecerão aqui."
                primaryAction={{
                  label: 'Adicionar músicas',
                  onClick: () => openAddContentModal('files'),
                }}
              />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
                {groupedAlbums.map((alb) => (
                  <div
                    key={`${alb.album}__${alb.artist}`}
                    className="rounded-xl border overflow-hidden flex flex-col group nm-card-interactive"
                    style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
                  >
                    <button
                      type="button"
                      onClick={() => setDetail({ type: 'album', album: alb.album, artist: alb.artist })}
                      className="text-left flex-1 flex flex-col cursor-pointer"
                    >
                      <div className="relative aspect-square w-full overflow-hidden">
                        <MediaArtwork
                          src={alb.cover}
                          alt={alb.album}
                          kind="album"
                          iconSize={32}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded text-[10px] font-mono-tabular font-semibold bg-black/70 text-white">
                          {alb.tracks[0]?.format ?? 'ÁUDIO'}
                        </span>
                      </div>
                      <div className="p-3 min-w-0">
                        <p className="text-xs font-semibold truncate">{alb.album}</p>
                        <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--nm-text-secondary)' }}>
                          {alb.artist} · {alb.tracks.length} faixa(s)
                        </p>
                      </div>
                    </button>
                  </div>
                ))}
              </div>
            ))}

          {/* 6. ARTISTAS */}
          {musicSubTab === 'artistas' &&
            (groupedArtists.length === 0 ? (
              <EmptyState
                compact
                icon={<Mic2 className="w-6 h-6" />}
                title="Conheça seus artistas"
                description="Os artistas das suas músicas serão organizados automaticamente."
                primaryAction={{
                  label: 'Explorar biblioteca',
                  onClick: () => setMusicSubTab('faixas'),
                }}
                secondaryAction={{
                  label: 'Adicionar músicas',
                  onClick: () => openAddContentModal('files'),
                }}
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {groupedArtists.map((art) => (
                  <div
                    key={art.artist}
                    className="rounded-xl border p-3.5 flex items-center justify-between gap-3"
                    style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
                  >
                    <button
                      type="button"
                      onClick={() => setDetail({ type: 'artist', artist: art.artist })}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div
                        className="w-12 h-12 rounded-full overflow-hidden shrink-0 border"
                        style={{ borderColor: 'var(--nm-border)' }}
                      >
                        <MediaArtwork
                          src={art.cover}
                          alt={art.artist}
                          kind="artist"
                          iconSize={20}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{art.artist}</p>
                        <p className="text-[11px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                          {art.tracks.length} faixa(s)
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Tocar ${art.artist}`}
                      onClick={() => playOrder(art.tracks)}
                      className="p-2 rounded-full shrink-0 cursor-pointer"
                      style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                    >
                      <Play className="w-3.5 h-3.5" fill="currentColor" />
                    </button>
                  </div>
                ))}
              </div>
            ))}

          {/* 7. GÊNEROS */}
          {musicSubTab === 'generos' &&
            (groupedGenres.length === 0 ? (
              <EmptyState
                compact
                icon={<Tag className="w-6 h-6" />}
                title="Descubra por estilo musical"
                description="Adicione músicas locais para agrupar automaticamente por gênero musical."
                primaryAction={{
                  label: 'Adicionar músicas',
                  onClick: () => openAddContentModal('files'),
                }}
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {groupedGenres.map((gen) => (
                  <div
                    key={gen.genre}
                    className="rounded-xl border p-4 flex items-center justify-between gap-3"
                    style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
                  >
                    <button
                      type="button"
                      onClick={() => setDetail({ type: 'genre', genre: gen.genre })}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div
                        className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
                        style={{ backgroundColor: 'var(--nm-accent-soft)', color: 'var(--nm-accent-bright)' }}
                      >
                        <Tag className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{gen.genre}</p>
                        <p className="text-[11px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                          {gen.tracks.length} música(s)
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Tocar gênero ${gen.genre}`}
                      onClick={() => playShuffle(gen.tracks)}
                      className="p-2 rounded-full shrink-0 cursor-pointer"
                      style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                    >
                      <Play className="w-3.5 h-3.5" fill="currentColor" />
                    </button>
                  </div>
                ))}
              </div>
            ))}
        </>
      )}

      {/* Modal 1: Criar Nova Playlist (0/40 counter -> Track Picker) */}
      {createPlOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Criar nova playlist"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
          onClick={() => setCreatePlOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void handleCreatePlaylistSubmit(e)}
            className="w-full max-w-sm rounded-2xl border p-5 flex flex-col gap-3 nm-animate-in"
            style={{
              backgroundColor: 'var(--nm-surface-elevated)',
              borderColor: 'var(--nm-border)',
              color: 'var(--nm-text)',
            }}
          >
            <h3 className="font-display text-lg font-bold">Nova Playlist</h3>
            <div className="flex flex-col gap-1">
              <input
                type="text"
                maxLength={40}
                autoFocus
                value={newPlName}
                onChange={(e) => {
                  setNewPlName(e.target.value);
                  setNewPlError('');
                }}
                placeholder="Nome da playlist..."
                aria-label="Nome da playlist"
                className="px-3 py-2 rounded-xl border text-xs outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              />
              <div className="flex items-center justify-between text-[11px]">
                <span style={{ color: 'var(--nm-error)' }}>{newPlError}</span>
                <span className="font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                  {newPlName.length}/40
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl" style={{ backgroundColor: 'var(--nm-surface-muted)' }}>
              <button
                type="button"
                onClick={() => setNewPlSmartMode(false)}
                className="py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: !newPlSmartMode ? 'var(--nm-accent)' : 'transparent',
                  color: !newPlSmartMode ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
                }}
              >
                Manual
              </button>
              <button
                type="button"
                onClick={() => setNewPlSmartMode(true)}
                className="py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                style={{
                  backgroundColor: newPlSmartMode ? 'var(--nm-accent)' : 'transparent',
                  color: newPlSmartMode ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
                }}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Inteligente
              </button>
            </div>

            {newPlSmartMode && (
              <div
                className="rounded-xl border p-3 flex flex-col gap-2 text-xs"
                style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <label className="flex items-center justify-between cursor-pointer">
                  <span>Somente favoritas</span>
                  <input type="checkbox" checked={smartFavOnly} onChange={(e) => setSmartFavOnly(e.target.checked)} />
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
                  <select
                    value={smartRecentDays}
                    onChange={(e) => setSmartRecentDays(Number(e.target.value))}
                    className="px-2 py-1.5 rounded-lg border text-xs outline-none"
                    style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                  >
                    <option value={0}>Qualquer período</option>
                    <option value={7}>Últimos 7 dias</option>
                    <option value={30}>Últimos 30 dias</option>
                  </select>
                  <select
                    value={smartSortBy}
                    onChange={(e) => setSmartSortBy(e.target.value as SmartPlaylistRules['sortBy'])}
                    className="px-2 py-1.5 rounded-lg border text-xs outline-none"
                    style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                  >
                    <option value="recent">Mais recentes</option>
                    <option value="most-played">Mais ouvidas</option>
                    <option value="title">Título (A–Z)</option>
                    <option value="duration">Duração</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={smartGenre}
                    onChange={(e) => setSmartGenre(e.target.value)}
                    placeholder="Gênero (opcional)"
                    className="px-2.5 py-1.5 rounded-lg border text-xs outline-none"
                    style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                  />
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={smartLimit || ''}
                    onChange={(e) => setSmartLimit(Math.max(0, Number(e.target.value) || 0))}
                    placeholder="Limite (ex: 25)"
                    className="px-2.5 py-1.5 rounded-lg border text-xs outline-none"
                    style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCreatePlOpen(false)}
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
                {newPlSmartMode ? 'Criar Playlist Inteligente' : 'Criar e Selecionar Faixas'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 2: Multi-select Track Picker (Todos + Checkboxes + OK) */}
      {trackPickerPlId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Selecionar músicas para playlist"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
          onClick={() => setTrackPickerPlId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[85vh] rounded-2xl border p-4 flex flex-col gap-3 nm-animate-in"
            style={{
              backgroundColor: 'var(--nm-surface-elevated)',
              borderColor: 'var(--nm-border)',
              color: 'var(--nm-text)',
            }}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold">Adicionar Músicas</h3>
                <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                  {pickerSelected.length} selecionada(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTrackPickerPlId(null)}
                className="p-1.5 rounded-lg cursor-pointer"
                aria-label="Fechar seletor"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--nm-text-muted)' }} />
              <input
                type="search"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Filtrar músicas..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border text-xs outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              />
            </div>

            <div className="flex items-center justify-between px-2 py-1 border-b text-xs" style={{ borderColor: 'var(--nm-border-subtle)' }}>
              <label className="flex items-center gap-2 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={visibleMusic.length > 0 && pickerSelected.length === visibleMusic.length}
                  onChange={(e) => {
                    if (e.target.checked) setPickerSelected(visibleMusic.map((m) => m.id));
                    else setPickerSelected([]);
                  }}
                />
                <span>Todos ({visibleMusic.length})</span>
              </label>
            </div>

            <div className="flex-1 overflow-y-auto flex flex-col divide-y" style={{ borderColor: 'var(--nm-border-subtle)' }}>
              {visibleMusic
                .filter((m) => {
                  const pq = normalizeSearchText(pickerSearch);
                  return (
                    !pq ||
                    normalizeSearchText(m.title).includes(pq) ||
                    normalizeSearchText(m.artist).includes(pq)
                  );
                })
                .map((m) => {
                  const checked = pickerSelected.includes(m.id);
                  return (
                    <label key={m.id} className="py-2 px-2 flex items-center gap-2.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) setPickerSelected((prev) => [...prev, m.id]);
                          else setPickerSelected((prev) => prev.filter((x) => x !== m.id));
                        }}
                      />
                      <MediaArtwork
                        src={m.coverUrl}
                        alt={m.title}
                        kind="music"
                        iconSize={14}
                        className="w-8 h-8 rounded object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold truncate">{m.title}</p>
                        <p className="text-[11px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                          {m.artist}
                        </p>
                      </div>
                    </label>
                  );
                })}
            </div>

            <div className="flex justify-end gap-2 pt-1 border-t" style={{ borderColor: 'var(--nm-border-subtle)' }}>
              <button
                type="button"
                onClick={() => {
                  const plId = trackPickerPlId;
                  setTrackPickerPlId(null);
                  setMusicSubTab('playlists');
                  setTimeout(() => setDetail({ type: 'playlist', playlistId: plId }), 0);
                }}
                className="px-3 py-1.5 rounded-lg border text-xs cursor-pointer"
                style={{ borderColor: 'var(--nm-border-subtle)' }}
              >
                Pular
              </button>
              <button
                type="button"
                onClick={() => {
                  const plId = trackPickerPlId;
                  if (pickerSelected.length > 0) {
                    void addTracksToPlaylist(plId, pickerSelected);
                  }
                  setTrackPickerPlId(null);
                  setMusicSubTab('playlists');
                  setTimeout(() => setDetail({ type: 'playlist', playlistId: plId }), 0);
                }}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                OK ({pickerSelected.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Radar Music Scanner ("Escanear Música") */}
      {scannerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Escanear música local"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
          onClick={() => setScannerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border p-5 flex flex-col gap-4 nm-animate-in max-h-[90vh] overflow-y-auto"
            style={{
              backgroundColor: 'var(--nm-surface-elevated)',
              borderColor: 'var(--nm-border)',
              color: 'var(--nm-text)',
            }}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Escanear Música</h3>
              <button type="button" onClick={() => setScannerOpen(false)} className="p-1.5 rounded-lg cursor-pointer" aria-label="Fechar scanner">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Animated SVG Radar */}
            <div className="flex flex-col items-center gap-2 py-2">
              <div className="relative w-24 h-24 rounded-full border flex items-center justify-center" style={{ borderColor: 'var(--nm-border)' }}>
                {scanningActive && settings.animationsEnabled && (
                  <span
                    className="absolute inset-0 rounded-full animate-ping opacity-30"
                    style={{ backgroundColor: 'var(--nm-accent-bright)' }}
                  />
                )}
                <div
                  className="w-16 h-16 rounded-full border flex items-center justify-center"
                  style={{ borderColor: 'var(--nm-accent-bright)', backgroundColor: 'var(--nm-accent-soft)' }}
                >
                  <Radar className="w-7 h-7" style={{ color: 'var(--nm-accent-bright)' }} />
                </div>
              </div>
              <p className="text-xs text-center" style={{ color: 'var(--nm-text-secondary)' }}>
                {scanningActive
                  ? 'Analisando metadados e assinaturas SHA-256 em lotes...'
                  : 'Escolha uma pasta local para varredura em lotes sem travamento.'}
              </p>
            </div>

            {/* Filter Thresholds */}
            <div className="flex flex-col gap-2.5 text-xs">
              <div className="flex flex-col gap-1">
                <span className="font-semibold flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Ignorar áudios mais curtos que:
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {[0, 30, 60].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => updateSettings({ scanMinDurationSec: sec })}
                      className="py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
                      style={{
                        backgroundColor: settings.scanMinDurationSec === sec ? 'var(--nm-accent)' : 'var(--nm-surface)',
                        borderColor: 'var(--nm-border-subtle)',
                        color: settings.scanMinDurationSec === sec ? 'var(--nm-accent-btn-text)' : 'var(--nm-text)',
                      }}
                    >
                      {sec === 0 ? 'Desativado' : `>= ${sec}s`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="font-semibold">Ignorar arquivos menores que:</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {[0, 50, 100].map((kb) => (
                    <button
                      key={kb}
                      type="button"
                      onClick={() => updateSettings({ scanMinSizeKb: kb })}
                      className="py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
                      style={{
                        backgroundColor: settings.scanMinSizeKb === kb ? 'var(--nm-accent)' : 'var(--nm-surface)',
                        borderColor: 'var(--nm-border-subtle)',
                        color: settings.scanMinSizeKb === kb ? 'var(--nm-accent-btn-text)' : 'var(--nm-text)',
                      }}
                    >
                      {kb === 0 ? 'Desativado' : `>= ${kb} KB`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {lastScanSummary && (
              <div
                className="rounded-xl border p-3 text-[11px] flex flex-col gap-1"
                style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <p className="font-semibold">
                  Última varredura: {lastScanSummary.folderName}
                </p>
                <p style={{ color: 'var(--nm-text-secondary)' }}>
                  Descobertos: {lastScanSummary.totalDiscovered} · Lote atual: {lastScanSummary.scannedInBatch} · Pulados:{' '}
                  {lastScanSummary.skippedCount} · Ilegíveis: {lastScanSummary.unreadableCount}
                </p>
                {lastScanSummary.truncated && (
                  <button
                    type="button"
                    onClick={() => {
                      setScanningActive(true);
                      void continueFolderScan().finally(() => setScanningActive(false));
                    }}
                    className="mt-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer self-start"
                    style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                  >
                    Continuar varredura ({lastScanSummary.totalDiscovered} detectados)
                  </button>
                )}
              </div>
            )}

            <input
              ref={fallbackFilesInputRef}
              type="file"
              multiple
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void importFiles(e.target.files, 'folder');
                  e.target.value = '';
                  setScannerOpen(false);
                }
              }}
            />

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                disabled={scanningActive}
                onClick={() => {
                  setScanningActive(true);
                  void pickAndScanFolder().finally(() => setScanningActive(false));
                }}
                className="w-full py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                <Folder className="w-4 h-4" />
                {scanningActive ? 'Escaneando pasta...' : 'Selecionar Pasta Local (FSA API)'}
              </button>
              <button
                type="button"
                onClick={() => fallbackFilesInputRef.current?.click()}
                className="w-full py-2 rounded-xl border text-xs font-medium cursor-pointer"
                style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
              >
                Selecionar Múltiplos Arquivos (Navegadores sem DirectoryPicker)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 4: Músicas e Pastas Ocultas */}
      {hiddenModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Gerenciar itens ocultos"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
          onClick={() => setHiddenModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[80vh] overflow-y-auto rounded-2xl border p-5 flex flex-col gap-3 nm-animate-in"
            style={{ backgroundColor: 'var(--nm-surface-elevated)', borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Músicas e Pastas Ocultas</h3>
              <button type="button" onClick={() => setHiddenModalOpen(false)} className="p-1.5 rounded-lg cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {(settings.hiddenFolders?.length ?? 0) > 0 && (
              <div className="flex flex-col gap-1.5">
                <p className="text-[11px] font-semibold uppercase" style={{ color: 'var(--nm-text-secondary)' }}>
                  Pastas Ocultas
                </p>
                {(settings.hiddenFolders ?? []).map((fk) => (
                  <div
                    key={fk}
                    className="px-3 py-2 rounded-lg border flex items-center justify-between text-xs"
                    style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                  >
                    <span className="truncate">{fk}</span>
                    <button
                      type="button"
                      onClick={() => toggleHiddenFolder(fk)}
                      className="px-2 py-1 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      style={{ color: 'var(--nm-accent-bright)' }}
                    >
                      <RefreshCw className="w-3 h-3" />
                      Restaurar
                    </button>
                  </div>
                ))}
              </div>
            )}

            {hiddenTracks.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <p className="text-[11px] font-semibold uppercase" style={{ color: 'var(--nm-text-secondary)' }}>
                  Faixas Ocultas
                </p>
                {hiddenTracks.map((tr) => (
                  <div
                    key={tr.id}
                    className="px-3 py-2 rounded-lg border flex items-center justify-between gap-2 text-xs"
                    style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{tr.title}</p>
                      <p className="text-[11px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                        {tr.artist}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void toggleHiddenMedia(tr.id)}
                      className="px-2 py-1 rounded text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                      style={{ color: 'var(--nm-accent-bright)' }}
                    >
                      <Eye className="w-3 h-3" />
                      Exibir
                    </button>
                  </div>
                ))}
              </div>
            )}

            {hiddenTracks.length === 0 && (settings.hiddenFolders?.length ?? 0) === 0 && (
              <p className="text-xs text-center py-4" style={{ color: 'var(--nm-text-secondary)' }}>
                Nenhum item oculto no momento.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Modal 5: Adicionar faixa única a uma playlist */}
      {addTrackModalId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Escolher playlist"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
          onClick={() => setAddTrackModalId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border p-4 flex flex-col gap-2.5 nm-animate-in"
            style={{ backgroundColor: 'var(--nm-surface-elevated)', borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Adicionar à Playlist</h3>
              <button type="button" onClick={() => setAddTrackModalId(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {playlists.filter((p) => !p.smartRules).length === 0 ? (
              <p className="text-xs py-2" style={{ color: 'var(--nm-text-secondary)' }}>
                Nenhuma playlist manual criada.
              </p>
            ) : (
              playlists
                .filter((p) => !p.smartRules)
                .map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      void addTracksToPlaylist(pl.id, [addTrackModalId]);
                      setAddTrackModalId(null);
                    }}
                    className="px-3 py-2 rounded-lg border text-left text-xs font-medium flex items-center justify-between cursor-pointer"
                    style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                  >
                    <span className="truncate">{pl.name}</span>
                    <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                      {resolvePlaylistTracks(pl).length}
                    </span>
                  </button>
                ))
            )}
          </div>
        </div>
      )}

      {/* Modal 6: Quick Edit Metadata */}
      {editingItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Editar metadados da música"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
          onClick={() => setEditingItem(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              void updateMediaMetadata(editingItem.id, {
                title: editTitle.trim() || editingItem.title,
                artist: editArtist.trim() || editingItem.artist,
                albumArtist: editAlbumArtist.trim() || undefined,
                album: editAlbum.trim() || editingItem.album,
                genre: editGenre.trim() || undefined,
              });
              setEditingItem(null);
            }}
            className="w-full max-w-sm rounded-2xl border p-5 flex flex-col gap-3 nm-animate-in"
            style={{ backgroundColor: 'var(--nm-surface-elevated)', borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
          >
            <div>
              <h3 className="font-display text-base font-bold">Editar Metadados</h3>
              <p className="text-[11px] mt-0.5" style={{ color: 'var(--nm-text-secondary)' }}>
                Alterações aplicadas apenas à biblioteca local do NEXUS MEDIA; arquivos originais no disco não são modificados.
              </p>
            </div>
            <label className="text-xs flex flex-col gap-1">
              <span>Título</span>
              <input
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="px-3 py-1.5 rounded-lg border text-xs outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              />
            </label>
            <label className="text-xs flex flex-col gap-1">
              <span>Artista</span>
              <input
                value={editArtist}
                onChange={(e) => setEditArtist(e.target.value)}
                className="px-3 py-1.5 rounded-lg border text-xs outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              />
            </label>
            <label className="text-xs flex flex-col gap-1">
              <span>Artista do Álbum</span>
              <input
                value={editAlbumArtist}
                onChange={(e) => setEditAlbumArtist(e.target.value)}
                placeholder="Opcional"
                className="px-3 py-1.5 rounded-lg border text-xs outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              />
            </label>
            <label className="text-xs flex flex-col gap-1">
              <span>Álbum</span>
              <input
                value={editAlbum}
                onChange={(e) => setEditAlbum(e.target.value)}
                className="px-3 py-1.5 rounded-lg border text-xs outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              />
            </label>
            <label className="text-xs flex flex-col gap-1">
              <span>Gênero</span>
              <input
                value={editGenre}
                onChange={(e) => setEditGenre(e.target.value)}
                className="px-3 py-1.5 rounded-lg border text-xs outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const payload = {
                    title: editTitle.trim() || editingItem.title,
                    artist: editArtist.trim() || editingItem.artist,
                    albumArtist: editAlbumArtist.trim() || undefined,
                    album: editAlbum.trim() || editingItem.album,
                    genre: editGenre.trim() || undefined,
                    format: editingItem.format,
                    technical: editingItem.technical,
                  };
                  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${sanitizeFilename(payload.title)}-metadata.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                  pushToast('Metadados exportados em JSON.', 'success');
                }}
                className="px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1 cursor-pointer"
                style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
              >
                <Download className="w-3.5 h-3.5" />
                Exportar JSON
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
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
            </div>
          </form>
        </div>
      )}
      {/* Modal 7: Batch Tag Editor */}
      {batchTagOpen && selectedIds.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Editar tags em lote"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
          onClick={() => setBatchTagOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              const patch: Partial<MediaItem> = {};
              if (batchArtist.trim()) patch.artist = batchArtist.trim();
              if (batchAlbum.trim()) patch.album = batchAlbum.trim();
              if (batchGenre.trim()) patch.genre = batchGenre.trim();
              const yr = Number(batchYear);
              if (Number.isFinite(yr) && yr > 1900 && yr < 2100) patch.year = yr;
              const disc = Number(batchDisc);
              if (Number.isFinite(disc) && disc > 0) patch.discNumber = disc;
              if (Object.keys(patch).length > 0) {
                await Promise.all(selectedIds.map((id) => updateMediaMetadata(id, patch)));
                pushToast(`Tags aplicadas a ${selectedIds.length} faixa(s).`, 'success');
              }
              setBatchTagOpen(false);
              setSelectedIds([]);
              setMultiSelectMode(false);
            }}
            className="w-full max-w-md rounded-2xl border p-5 flex flex-col gap-3 nm-animate-in"
            style={{ backgroundColor: 'var(--nm-surface-elevated)', borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
          >
            <div>
              <h3 className="font-display text-base font-bold">Editar Tags em Lote ({selectedIds.length} faixas)</h3>
              <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                Campos vazios não alteram os valores atuais das músicas selecionadas.
              </p>
            </div>
            <input
              value={batchArtist}
              onChange={(e) => setBatchArtist(e.target.value)}
              placeholder="Artista (opcional)"
              aria-label="Artista em lote"
              className="px-3 py-1.5 rounded-lg border text-xs outline-none"
              style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
            />
            <input
              value={batchAlbum}
              onChange={(e) => setBatchAlbum(e.target.value)}
              placeholder="Álbum (opcional)"
              aria-label="Álbum em lote"
              className="px-3 py-1.5 rounded-lg border text-xs outline-none"
              style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                value={batchGenre}
                onChange={(e) => setBatchGenre(e.target.value)}
                placeholder="Gênero"
                aria-label="Gênero em lote"
                className="px-2.5 py-1.5 rounded-lg border text-xs outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              />
              <input
                type="number"
                value={batchYear}
                onChange={(e) => setBatchYear(e.target.value)}
                placeholder="Ano"
                aria-label="Ano em lote"
                className="px-2.5 py-1.5 rounded-lg border text-xs outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              />
              <input
                type="number"
                value={batchDisc}
                onChange={(e) => setBatchDisc(e.target.value)}
                placeholder="Disco Nº"
                aria-label="Disco em lote"
                className="px-2.5 py-1.5 rounded-lg border text-xs outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setBatchTagOpen(false)}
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
                Aplicar em Lote
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
