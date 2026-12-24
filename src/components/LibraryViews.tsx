import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  Clock,
  Copy,
  Disc3,
  Download,
  Edit3,
  Eye,
  FileText,
  Film,
  Heart,
  History,
  LayoutGrid,
  List,
  ListMusic,
  ListPlus,
  Mic2,
  Play,
  Plus,
  RefreshCw,
  Shuffle,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { MediaCategory, MediaItem, NavSection, SmartPlaylistRules } from '../types/media';
import {
  buildSmartCollections,
  formatBytes,
  formatDuration,
  normalizeGroupKey,
  normalizeSearchText,
  sanitizeFilename,
} from '../utils/classifier';
import { formatLocalizedDate } from '../utils/i18n';
import { describeSmartPlaylistRules } from '../utils/smartPlaylists';
import { EmptyState } from './EmptyState';
import { MusicHubView } from './MusicHubView';
import { MediaArtwork } from './NeutralCover';
import { PlaylistMosaicCover } from './PlaylistMosaicCover';
import { VirtualList } from './VirtualList';

const CATEGORY_LABELS: Record<MediaCategory, string> = {
  music: 'Músicas',
  video: 'Vídeos',
  image: 'Imagens',
  document: 'Documentos',
  archive: 'Compactados',
  other: 'Outros',
};

const PAGE_SIZE = 24;

export const LibraryViews: React.FC<{ section: NavSection }> = ({ section }) => {
  if (section === 'musicas') {
    return <MusicHubView />;
  }
  return <StandardLibraryViews section={section} />;
};

const StandardLibraryViews: React.FC<{ section: NavSection }> = ({ section }) => {
  const {
    library,
    libraryLoading,
    playlists,
    folders,
    collections,
    history,
    searchQuery,
    currentMedia,
    settings,
    updateSettings,
    playItem,
    openPreviewModal,
    addToQueue,
    playNextInQueue,
    toggleFavorite,
    updateMediaMetadata,
    moveMediaToFolder,
    createCollection,
    addItemsToCollection,
    removeMediaFromLibrary,
    createPlaylist,
    renamePlaylist,
    duplicatePlaylist,
    updatePlaylistDetails,
    deletePlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    reorderPlaylistTracks,
    resolvePlaylistTracks,
    importM3UPlaylist,
    reprocessLibraryMetadata,
    clearHistory,
    openAddContentModal,
    setActiveSection,
    requestConfirm,
    pushToast,
  } = useNexus();

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const persistedSort = settings.libraryViewPrefs?.[section]?.sortBy;
  const sortBy: 'added' | 'title' | 'plays' =
    persistedSort === 'title' || persistedSort === 'plays' ? persistedSort : 'added';
  const setSortBy = (nextSort: 'added' | 'title' | 'plays') => {
    updateSettings({
      libraryViewPrefs: {
        ...(settings.libraryViewPrefs ?? {}),
        [section]: {
          ...(settings.libraryViewPrefs?.[section] ?? {}),
          sortBy: nextSort,
        },
      },
    });
  };
  const [categoryFilter, setCategoryFilter] = useState<'all' | MediaCategory>('all');
  const [collectionFilterId, setCollectionFilterId] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchTagOpen, setBatchTagOpen] = useState(false);
  const [batchArtist, setBatchArtist] = useState('');
  const [batchAlbum, setBatchAlbum] = useState('');
  const [batchGenre, setBatchGenre] = useState('');
  const [batchYear, setBatchYear] = useState('');
  const [batchDisc, setBatchDisc] = useState('');
  const [editingItem, setEditingItem] = useState<MediaItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editArtist, setEditArtist] = useState('');
  const [editAlbum, setEditAlbum] = useState('');
  const [editAlbumArtist, setEditAlbumArtist] = useState('');
  const [editGenre, setEditGenre] = useState('');
  const [editYear, setEditYear] = useState('');
  const [editTrackNumber, setEditTrackNumber] = useState('');
  const [editDiscNumber, setEditDiscNumber] = useState('');
  const [editComment, setEditComment] = useState('');
  const [editCoverUrl, setEditCoverUrl] = useState('');
  const [editLinkedMvId, setEditLinkedMvId] = useState('');
  const [editFolderId, setEditFolderId] = useState('');
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [smartPlMode, setSmartPlMode] = useState(false);
  const [smartFavOnly, setSmartFavOnly] = useState(false);
  const [smartNeverPlayed, setSmartNeverPlayed] = useState(false);
  const [smartHasLyrics, setSmartHasLyrics] = useState(false);
  const [smartDays, setSmartDays] = useState<number>(0);
  const [reprocessing, setReprocessing] = useState(false);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string>(playlists[0]?.id ?? '');
  const [renamingPlaylistId, setRenamingPlaylistId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [smartFilter, setSmartFilter] = useState<
    | 'all'
    | 'recent'
    | 'most-played'
    | 'never-played'
    | 'no-cover'
    | 'large-files'
    | 'incomplete-albums'
    | 'probable-duplicates'
  >('all');
  const m3uInputRef = useRef<HTMLInputElement | null>(null);
  const newPlaylistInputRef = useRef<HTMLInputElement | null>(null);

  const deferredSearch = useDeferredValue(searchQuery);

  useEffect(() => {
    if (playlists.length === 0) {
      setSelectedPlaylistId('');
      return;
    }
    if (!playlists.some((p) => p.id === selectedPlaylistId)) {
      setSelectedPlaylistId(playlists[0].id);
    }
  }, [playlists, selectedPlaylistId]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    setSelectedIds([]);
  }, [section, smartFilter, categoryFilter, deferredSearch, sortBy]);

  useEffect(() => {
    if (!editingItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditingItem(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingItem]);

  const smart = useMemo(() => buildSmartCollections(library), [library]);

  const filteredItems = useMemo(() => {
    let list = [...library];

    if (section === 'musicas') list = list.filter((m) => m.category === 'music');
    else if (section === 'videos') list = list.filter((m) => m.category === 'video');
    else if (section === 'favoritos') list = list.filter((m) => m.favorite);
    else if (section === 'recentes') list = [...list].sort((a, b) => b.addedAt - a.addedAt);

    if (categoryFilter !== 'all' && section !== 'musicas' && section !== 'videos') {
      list = list.filter((m) => m.category === categoryFilter);
    }

    if (collectionFilterId !== 'all') {
      const activeCol = collections.find((c) => c.id === collectionFilterId);
      if (activeCol) {
        const setIds = new Set(activeCol.itemIds);
        list = list.filter((m) => setIds.has(m.id));
      }
    }

    if (smartFilter === 'recent') list = smart.recentlyAdded;
    if (smartFilter === 'most-played') list = smart.mostPlayed;
    if (smartFilter === 'never-played') list = smart.neverPlayed;
    if (smartFilter === 'no-cover') list = smart.missingCover;
    if (smartFilter === 'large-files') list = smart.largeFiles;
    if (smartFilter === 'incomplete-albums') list = smart.incompleteAlbums;
    if (smartFilter === 'probable-duplicates') list = smart.probableDuplicates;

    const q = normalizeSearchText(deferredSearch);
    if (q) {
      list = list.filter(
        (m) =>
          normalizeSearchText(m.title).includes(q) ||
          normalizeSearchText(m.artist).includes(q) ||
          normalizeSearchText(m.album).includes(q) ||
          normalizeSearchText(m.format).includes(q)
      );
    }

    if (sortBy === 'title') list.sort((a, b) => a.title.localeCompare(b.title));
    else if (sortBy === 'plays') list.sort((a, b) => b.playCount - a.playCount);
    else list.sort((a, b) => b.addedAt - a.addedAt);

    return list;
  }, [library, section, categoryFilter, collectionFilterId, collections, smartFilter, smart, deferredSearch, sortBy]);

  const visibleItems = useMemo(() => filteredItems.slice(0, visibleCount), [filteredItems, visibleCount]);

  const groupedAlbums = useMemo(() => {
    const map = new Map<string, { album: string; artist: string; cover?: string; tracks: MediaItem[] }>();
    for (const item of library.filter((m) => m.category === 'music')) {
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
  }, [library]);

  const groupedArtists = useMemo(() => {
    const map = new Map<string, { artist: string; cover?: string; tracks: MediaItem[] }>();
    for (const item of library.filter((m) => m.category === 'music')) {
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
  }, [library]);

  const gridColsClass =
    settings.albumGridScale === 'sm'
      ? 'grid-cols-2 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6'
      : settings.albumGridScale === 'lg'
      ? 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4'
      : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5';

  // History View
  if (section === 'historico') {
    return (
      <div className="flex flex-col gap-4 nm-animate-in">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--nm-text)' }}>
              Histórico de Reprodução
            </h1>
            <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
              Registros locais reais das suas sessões de reprodução.
            </p>
          </div>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() =>
                requestConfirm({
                  title: 'Limpar histórico local',
                  message: `Deseja remover todos os ${history.length} registros do seu histórico de reprodução?`,
                  confirmLabel: 'Limpar Histórico',
                  destructive: true,
                  onConfirm: () => void clearHistory(),
                })
              }
              className="px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
              style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
            >
              Limpar Histórico
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <EmptyState
            icon={<History className="w-6 h-6" />}
            title="Histórico ainda vazio"
            description="Reproduza uma música ou vídeo local para acompanhar suas sessões recentes aqui."
            primaryAction={{
              label: 'Explorar biblioteca',
              onClick: () => setActiveSection('musicas'),
            }}
            secondaryAction={{
              label: 'Adicionar arquivos',
              onClick: () => openAddContentModal('files'),
            }}
          />
        ) : (
          <div
            className="rounded-xl border divide-y overflow-hidden"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
          >
            {history.map((entry) => {
              const media = library.find((m) => m.id === entry.mediaId);
              return (
                <div
                  key={entry.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                  style={{ borderColor: 'var(--nm-border-subtle)' }}
                >
                  <div className="min-w-0">
                    <p className="font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                      {entry.title}
                    </p>
                    <p className="text-[11px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                      {entry.artist} · {CATEGORY_LABELS[entry.category]}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono-tabular text-[11px] hidden sm:inline" style={{ color: 'var(--nm-text-secondary)' }}>
                      {formatLocalizedDate(entry.playedAt, settings.language)}
                    </span>
                    {media && (
                      <button
                        type="button"
                        onClick={() => void playItem(media)}
                        className="p-2 rounded-md cursor-pointer"
                        aria-label={`Reproduzir ${entry.title}`}
                        style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                      >
                        <Play className="w-3.5 h-3.5" fill="currentColor" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Albums View with Card Zoom Slider & Corner Format Badge
  if (section === 'albuns') {
    return (
      <div className="flex flex-col gap-4 nm-animate-in">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--nm-text)' }}>
            Álbuns ({groupedAlbums.length})
          </h1>

          <div className="flex items-center gap-1.5 text-xs">
            <span style={{ color: 'var(--nm-text-secondary)' }}>Tamanho:</span>
            {(['sm', 'md', 'lg'] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => updateSettings({ albumGridScale: sz })}
                className="px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer"
                style={{
                  backgroundColor: settings.albumGridScale === sz ? 'var(--nm-accent)' : 'var(--nm-surface)',
                  borderColor: 'var(--nm-border-subtle)',
                  color: settings.albumGridScale === sz ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
                }}
              >
                {sz === 'sm' ? 'Pequeno' : sz === 'md' ? 'Médio' : 'Grande'}
              </button>
            ))}
          </div>
        </div>

        {groupedAlbums.length === 0 ? (
          <EmptyState
            icon={<Disc3 className="w-6 h-6" />}
            title="Seus álbuns ainda estão vazios"
            description="Quando suas músicas forem identificadas, seus álbuns aparecerão aqui."
            primaryAction={{
              label: 'Adicionar músicas',
              onClick: () => openAddContentModal('files'),
            }}
            secondaryAction={{
              label: 'Escanear pasta',
              onClick: () => openAddContentModal('folders'),
            }}
          />
        ) : (
          <div className={`grid ${gridColsClass} gap-3`}>
            {groupedAlbums.map((alb) => (
              <div
                key={`${alb.album}-${alb.artist}`}
                className="rounded-xl border overflow-hidden flex flex-col group"
                style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)', boxShadow: 'var(--nm-shadow-sm)' }}
              >
                <div className="relative aspect-square w-full overflow-hidden">
                  <MediaArtwork
                    src={alb.cover}
                    alt={alb.album}
                    kind="album"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    iconSize={32}
                  />
                  <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded text-[10px] font-mono-tabular font-semibold bg-black/70 text-white">
                    {alb.tracks[0]?.format ?? 'ÁUDIO'}
                  </span>
                  <button
                    type="button"
                    aria-label={`Reproduzir álbum ${alb.album}`}
                    onClick={() => alb.tracks[0] && void playItem(alb.tracks[0], alb.tracks)}
                    className="absolute bottom-2.5 right-2.5 w-9 h-9 rounded-full flex items-center justify-center shadow-lg transition-transform group-hover:scale-110 cursor-pointer"
                    style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                  >
                    <Play className="w-4 h-4 ml-0.5" fill="currentColor" />
                  </button>
                </div>
                <div className="p-3 min-w-0">
                  <p className="text-xs font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                    {alb.album}
                  </p>
                  <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--nm-text-secondary)' }}>
                    {alb.artist} · {alb.tracks.length} faixa(s)
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Artists View
  if (section === 'artistas') {
    return (
      <div className="flex flex-col gap-4 nm-animate-in">
        <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--nm-text)' }}>
          Artistas ({groupedArtists.length})
        </h1>
        {groupedArtists.length === 0 ? (
          <EmptyState
            icon={<Mic2 className="w-6 h-6" />}
            title="Conheça seus artistas"
            description="Os artistas das suas músicas serão organizados automaticamente."
            primaryAction={{
              label: 'Explorar biblioteca',
              onClick: () => setActiveSection('musicas'),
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
                className="rounded-xl border p-3.5 flex items-center gap-3"
                style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)', boxShadow: 'var(--nm-shadow-sm)' }}
              >
                <div
                  className="w-14 h-14 rounded-full overflow-hidden shrink-0 border"
                  style={{ borderColor: 'var(--nm-border)' }}
                >
                  <MediaArtwork
                    src={art.cover}
                    alt={art.artist}
                    kind="artist"
                    className="w-full h-full object-cover"
                    iconSize={22}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                    {art.artist}
                  </p>
                  <p className="text-[11px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                    {art.tracks.length} faixa(s)
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Tocar ${art.artist}`}
                  onClick={() => art.tracks[0] && void playItem(art.tracks[0], art.tracks)}
                  className="p-2 rounded-full shrink-0 cursor-pointer"
                  style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                >
                  <Play className="w-3.5 h-3.5" fill="currentColor" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Playlists View
  if (section === 'playlists') {
    const activePl = playlists.find((p) => p.id === selectedPlaylistId) ?? playlists[0];
    const isSmartPl = Boolean(activePl?.smartRules);
    const plTracks = activePl ? resolvePlaylistTracks(activePl) : [];

    const exportPlaylistJson = () => {
      if (!activePl) return;
      const blob = new Blob([JSON.stringify({ playlist: activePl, tracks: plTracks }, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sanitizeFilename(activePl.name.toLowerCase().replace(/\s+/g, '-'))}.json`;
      a.click();
      URL.revokeObjectURL(url);
    };

    const submitRename = (id: string) => {
      const clean = renameDraft.trim();
      if (clean) void renamePlaylist(id, clean);
      setRenamingPlaylistId(null);
      setRenameDraft('');
    };

    return (
      <div className="flex flex-col gap-4 nm-animate-in">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--nm-text)' }}>
            Playlists ({playlists.length})
          </h1>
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
              style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
            >
              <Upload className="w-3.5 h-3.5" />
              Importar M3U
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newPlaylistName.trim()) return;
            const rules: SmartPlaylistRules | undefined = smartPlMode
              ? {
                  favoriteOnly: smartFavOnly || undefined,
                  neverPlayedOnly: smartNeverPlayed || undefined,
                  hasLyricsOnly: smartHasLyrics || undefined,
                  recentAddedDays: smartDays > 0 ? smartDays : undefined,
                  sortBy: 'recent',
                }
              : undefined;
            void createPlaylist(
              newPlaylistName,
              rules ? describeSmartPlaylistRules(rules) : '',
              rules
            ).then((pl) => {
              setSelectedPlaylistId(pl.id);
              setNewPlaylistName('');
              setSmartPlMode(false);
            });
          }}
          className="flex flex-col gap-2 max-w-xl"
        >
          <div className="flex flex-wrap gap-2">
            <input
              ref={newPlaylistInputRef}
              type="text"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              placeholder="Nome da nova playlist..."
              aria-label="Nome da nova playlist"
              className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border text-xs outline-none"
              style={{
                backgroundColor: 'var(--nm-surface)',
                borderColor: 'var(--nm-border-subtle)',
                color: 'var(--nm-text)',
              }}
            />
            <button
              type="button"
              onClick={() => setSmartPlMode((v) => !v)}
              className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 cursor-pointer"
              style={{
                backgroundColor: smartPlMode ? 'var(--nm-accent-soft)' : 'var(--nm-surface)',
                borderColor: smartPlMode ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                color: smartPlMode ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)',
              }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Inteligente
            </button>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
              style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              Criar
            </button>
          </div>
          {smartPlMode && (
            <div
              className="rounded-lg border p-2.5 flex flex-wrap items-center gap-3 text-[11px]"
              style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
            >
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={smartFavOnly} onChange={(e) => setSmartFavOnly(e.target.checked)} />
                Favoritas
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={smartNeverPlayed} onChange={(e) => setSmartNeverPlayed(e.target.checked)} />
                Nunca ouvidas
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={smartHasLyrics} onChange={(e) => setSmartHasLyrics(e.target.checked)} />
                Com letra
              </label>
              <select
                value={smartDays}
                onChange={(e) => setSmartDays(Number(e.target.value))}
                className="px-2 py-1 rounded border outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <option value={0}>Qualquer período</option>
                <option value={7}>Últimos 7 dias</option>
                <option value={30}>Últimos 30 dias</option>
              </select>
            </div>
          )}
        </form>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div
            className="lg:col-span-4 rounded-xl border p-2.5 flex flex-col gap-1"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            {playlists.length === 0 ? (
              <EmptyState
                compact
                icon={<ListMusic className="w-6 h-6" />}
                title="Crie sua primeira playlist"
                description="Organize suas músicas do seu jeito."
                primaryAction={{
                  label: 'Criar playlist',
                  onClick: () => newPlaylistInputRef.current?.focus(),
                  icon: <Plus className="w-3.5 h-3.5" />,
                }}
              />
            ) : (
              playlists.map((pl) => {
                const selected = activePl?.id === pl.id;
                const plListTracks = resolvePlaylistTracks(pl);
                const count = plListTracks.length;
                return (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      setSelectedPlaylistId(pl.id);
                      setRenamingPlaylistId(null);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2.5 cursor-pointer"
                    style={{
                      backgroundColor: selected ? 'var(--nm-surface-muted)' : 'transparent',
                      border: selected ? '1px solid var(--nm-border)' : '1px solid transparent',
                      color: 'var(--nm-text)',
                    }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlaylistMosaicCover
                        tracks={plListTracks}
                        customCover={pl.coverUrl}
                        alt={pl.name}
                        className="w-10 h-10 rounded-lg shrink-0"
                        iconSize={15}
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
                        <p className="text-[11px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                          {count} faixa(s)
                        </p>
                      </div>
                    </div>
                    {pl.favorite && <Heart className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} fill="currentColor" />}
                  </button>
                );
              })
            )}
          </div>

          <div
            className="lg:col-span-8 rounded-xl border p-4 flex flex-col gap-3"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            {!activePl ? (
              <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
                Crie ou selecione uma playlist.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <PlaylistMosaicCover
                      tracks={plTracks}
                      customCover={activePl.coverUrl}
                      alt={activePl.name}
                      className="w-14 h-14 rounded-xl border shrink-0"
                      iconSize={22}
                    />
                    <div className="min-w-0 flex-1">
                    {renamingPlaylistId === activePl.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          submitRename(activePl.id);
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={renameDraft}
                          autoFocus
                          aria-label="Novo nome da playlist"
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setRenamingPlaylistId(null);
                          }}
                          className="px-2.5 py-1 rounded-lg border text-xs outline-none w-full max-w-xs"
                          style={{
                            backgroundColor: 'var(--nm-surface-muted)',
                            borderColor: 'var(--nm-accent-bright)',
                            color: 'var(--nm-text)',
                          }}
                        />
                        <button
                          type="submit"
                          aria-label="Confirmar novo nome"
                          className="p-1.5 rounded-lg cursor-pointer"
                          style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Cancelar renomeação"
                          onClick={() => setRenamingPlaylistId(null)}
                          className="p-1.5 rounded-lg border cursor-pointer"
                          style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    ) : (
                      <>
                        <h2 className="text-base font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                          {activePl.name}
                        </h2>
                        {activePl.description && (
                          <p className="text-xs truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                            {activePl.description}
                          </p>
                        )}
                      </>
                    )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {plTracks.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => void playItem(plTracks[0], plTracks)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                        >
                          <Play className="w-3.5 h-3.5" fill="currentColor" />
                          Reproduzir
                        </button>
                        <button
                          type="button"
                          aria-label="Reproduzir em ordem aleatória"
                          onClick={() => {
                            const shuffled = [...plTracks].sort(() => Math.random() - 0.5);
                            void playItem(shuffled[0], shuffled);
                          }}
                          className="px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1 cursor-pointer"
                          style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
                        >
                          <Shuffle className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      aria-label={activePl.favorite ? 'Desfavoritar playlist' : 'Favoritar playlist'}
                      onClick={() => void updatePlaylistDetails(activePl.id, { favorite: !activePl.favorite })}
                      className="p-1.5 rounded-lg border cursor-pointer"
                      style={{
                        borderColor: 'var(--nm-border-subtle)',
                        color: activePl.favorite ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)',
                      }}
                    >
                      <Heart className="w-3.5 h-3.5" fill={activePl.favorite ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      type="button"
                      aria-label="Renomear playlist"
                      onClick={() => {
                        setRenamingPlaylistId(activePl.id);
                        setRenameDraft(activePl.name);
                      }}
                      className="p-1.5 rounded-lg border cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Duplicar playlist"
                      title="Duplicar playlist"
                      onClick={() => void duplicatePlaylist(activePl.id).then((copyPl) => copyPl && setSelectedPlaylistId(copyPl.id))}
                      className="p-1.5 rounded-lg border cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Exportar playlist"
                      onClick={exportPlaylistJson}
                      className="p-1.5 rounded-lg border cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Excluir playlist"
                      onClick={() =>
                        requestConfirm({
                          title: 'Excluir playlist',
                          message: `Deseja excluir a playlist "${activePl.name}"? As faixas continuarão na biblioteca.`,
                          confirmLabel: 'Excluir Playlist',
                          destructive: true,
                          onConfirm: () => void deletePlaylist(activePl.id),
                        })
                      }
                      className="p-1.5 rounded-lg border cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-error)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {plTracks.length === 0 ? (
                  <EmptyState
                    compact
                    icon={<ListMusic className="w-6 h-6" />}
                    title="Playlist ainda sem faixas"
                    description="Selecione músicas da sua biblioteca abaixo para preencher esta playlist."
                  />
                ) : (
                  <div className="flex flex-col divide-y" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                    {plTracks.map((tr, idx) => (
                      <div key={tr.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => void playItem(tr, plTracks)}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <span className="font-mono-tabular w-5 text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                            {idx + 1}
                          </span>
                          <MediaArtwork
                            src={tr.coverUrl}
                            alt={tr.title}
                            kind="music"
                            className="w-8 h-8 rounded object-cover shrink-0"
                            iconSize={15}
                          />
                          <div className="min-w-0">
                            <p className="font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                              {tr.title}
                            </p>
                            <p className="text-[11px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                              {tr.artist}
                            </p>
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          {!isSmartPl && (
                            <>
                              <button
                                type="button"
                                disabled={idx === 0}
                                aria-label="Mover para cima"
                                onClick={() => void reorderPlaylistTracks(activePl.id, idx, idx - 1)}
                                className="p-1 rounded disabled:opacity-30 cursor-pointer"
                                style={{ color: 'var(--nm-text-secondary)' }}
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === plTracks.length - 1}
                                aria-label="Mover para baixo"
                                onClick={() => void reorderPlaylistTracks(activePl.id, idx, idx + 1)}
                                className="p-1 rounded disabled:opacity-30 cursor-pointer"
                                style={{ color: 'var(--nm-text-secondary)' }}
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Remover ${tr.title} da playlist`}
                                onClick={() => void removeTrackFromPlaylist(activePl.id, tr.id)}
                                className="p-1 rounded cursor-pointer"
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

                {!isSmartPl && (
                  <div className="pt-2 border-t flex items-center gap-2" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                    <select
                      aria-label="Adicionar faixa à playlist"
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) {
                          void addTrackToPlaylist(activePl.id, e.target.value);
                          e.target.value = '';
                        }
                      }}
                      className="flex-1 px-2.5 py-1.5 rounded-lg border text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--nm-surface-muted)',
                        borderColor: 'var(--nm-border-subtle)',
                        color: 'var(--nm-text)',
                      }}
                    >
                      <option value="">+ Adicionar faixa da biblioteca...</option>
                      {library
                        .filter((m) => m.category === 'music' && !activePl.trackIds.includes(m.id))
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.title} — {m.artist}
                          </option>
                        ))}
                    </select>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Standard Catalog View: Músicas, Vídeos, Favoritos, Recentes
  const titleMap: Partial<Record<NavSection, string>> = {
    musicas: 'Músicas',
    videos: 'Vídeos',
    favoritos: 'Favoritos',
    recentes: 'Adicionados Recentemente',
  };

  return (
    <div className="flex flex-col gap-4 nm-animate-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--nm-text)' }}>
            {titleMap[section] ?? 'Biblioteca'} ({filteredItems.length})
          </h1>
          <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
            Gerenciamento completo, prévia instantânea e coleções inteligentes baseadas nos seus arquivos reais.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={reprocessing}
            onClick={() => {
              setReprocessing(true);
              void reprocessLibraryMetadata().finally(() => setReprocessing(false));
            }}
            className="px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--nm-surface)',
              borderColor: 'var(--nm-border-subtle)',
              color: 'var(--nm-text)',
            }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${reprocessing ? 'animate-spin' : ''}`} style={{ color: 'var(--nm-accent-bright)' }} />
            Reprocessar capas
          </button>
          {viewMode === 'grid' && (
            <select
              aria-label="Tamanho dos cartões"
              value={settings.albumGridScale}
              onChange={(e) => updateSettings({ albumGridScale: e.target.value as 'sm' | 'md' | 'lg' })}
              className="px-2.5 py-1.5 rounded-lg border text-xs outline-none cursor-pointer"
              style={{
                backgroundColor: 'var(--nm-surface)',
                borderColor: 'var(--nm-border-subtle)',
                color: 'var(--nm-text)',
              }}
            >
              <option value="sm">Grade Compacta</option>
              <option value="md">Grade Média</option>
              <option value="lg">Grade Grande</option>
            </select>
          )}

          <select
            aria-label="Ordenar por"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'added' | 'title' | 'plays')}
            className="px-2.5 py-1.5 rounded-lg border text-xs outline-none cursor-pointer"
            style={{
              backgroundColor: 'var(--nm-surface)',
              borderColor: 'var(--nm-border-subtle)',
              color: 'var(--nm-text)',
            }}
          >
            <option value="added">Mais recentes</option>
            <option value="title">Ordem alfabética</option>
            <option value="plays">Mais reproduzidos</option>
          </select>

          <button
            type="button"
            aria-label="Visualização em grade"
            onClick={() => setViewMode('grid')}
            className="p-2 rounded-lg border cursor-pointer"
            style={{
              backgroundColor: viewMode === 'grid' ? 'var(--nm-accent)' : 'var(--nm-surface)',
              borderColor: 'var(--nm-border-subtle)',
              color: viewMode === 'grid' ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
            }}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Visualização em lista"
            onClick={() => setViewMode('list')}
            className="p-2 rounded-lg border cursor-pointer"
            style={{
              backgroundColor: viewMode === 'list' ? 'var(--nm-accent)' : 'var(--nm-surface)',
              borderColor: 'var(--nm-border-subtle)',
              color: viewMode === 'list' ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
            }}
          >
            <List className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Extended Smart Collections + Category Chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'all', label: 'Todos' },
            { id: 'recent', label: `Recentes (${smart.recentlyAdded.length})` },
            { id: 'most-played', label: `Mais reproduzidos (${smart.mostPlayed.length})` },
            { id: 'never-played', label: `Nunca reproduzidos (${smart.neverPlayed.length})` },
            { id: 'no-cover', label: `Sem capa (${smart.missingCover.length})` },
            { id: 'large-files', label: `Arquivos grandes (${smart.largeFiles.length})` },
            { id: 'incomplete-albums', label: `Álbuns incompletos (${smart.incompleteAlbums.length})` },
            { id: 'probable-duplicates', label: `Duplicados prováveis (${smart.probableDuplicates.length})` },
          ] as const
        ).map((sf) => (
          <button
            key={sf.id}
            type="button"
            onClick={() => setSmartFilter(sf.id)}
            className="px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors"
            style={{
              backgroundColor: smartFilter === sf.id ? 'var(--nm-accent)' : 'var(--nm-surface)',
              color: smartFilter === sf.id ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
              border: '1px solid var(--nm-border-subtle)',
            }}
          >
            {sf.label}
          </button>
        ))}

        {section !== 'musicas' && section !== 'videos' && (
          <select
            aria-label="Filtrar categoria"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | MediaCategory)}
            className="px-2.5 py-1 rounded-md border text-xs outline-none cursor-pointer"
            style={{
              backgroundColor: 'var(--nm-surface)',
              borderColor: 'var(--nm-border-subtle)',
              color: 'var(--nm-text)',
            }}
          >
            <option value="all">Todas as categorias</option>
            {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        )}
        {collections.length > 0 && (
          <select
            aria-label="Filtrar por coleção"
            value={collectionFilterId}
            onChange={(e) => setCollectionFilterId(e.target.value)}
            className="px-2.5 py-1 rounded-md border text-xs outline-none cursor-pointer"
            style={{
              backgroundColor: 'var(--nm-surface)',
              borderColor: 'var(--nm-border-subtle)',
              color: 'var(--nm-text)',
            }}
          >
            <option value="all">Todas as coleções</option>
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                Coleção: {c.name} ({c.itemIds.length})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Multi-select batch bar */}
      {selectedIds.length > 0 && (
        <div
          className="rounded-lg border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
        >
          <span>{selectedIds.length} item(ns) selecionado(s)</span>
          <div className="flex flex-wrap items-center gap-2">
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
              Editar Tags em Lote
            </button>
            <button
              type="button"
              onClick={() => {
                selectedIds.forEach((id) => {
                  const it = library.find((m) => m.id === id);
                  if (it) addToQueue(it);
                });
                setSelectedIds([]);
              }}
              className="px-2.5 py-1 rounded border cursor-pointer"
              style={{ borderColor: 'var(--nm-border-subtle)' }}
            >
              Adicionar à Fila
            </button>

            {folders.length > 0 && (
              <select
                aria-label="Mover selecionados para pasta"
                defaultValue=""
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) return;
                  const target = val === '__root__' ? undefined : val;
                  selectedIds.forEach((id) => void moveMediaToFolder(id, target));
                  setSelectedIds([]);
                  e.target.value = '';
                }}
                className="px-2 py-1 rounded border text-xs outline-none cursor-pointer"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <option value="">Mover para Pasta...</option>
                <option value="__root__">Raiz (Sem pasta)</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Adicionar selecionados à coleção"
              defaultValue=""
              onChange={(e) => {
                const val = e.target.value;
                if (!val) return;
                if (val === '__new__') {
                  void createCollection(`Coleção ${collections.length + 1}`).then((c) =>
                    addItemsToCollection(c.id, selectedIds)
                  );
                } else {
                  void addItemsToCollection(val, selectedIds);
                }
                setSelectedIds([]);
                e.target.value = '';
              }}
              className="px-2 py-1 rounded border text-xs outline-none cursor-pointer"
              style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
            >
              <option value="">Adicionar à Coleção...</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value="__new__">+ Nova Coleção Rápida</option>
            </select>

            <button
              type="button"
              onClick={() =>
                requestConfirm({
                  title: 'Remover arquivos selecionados',
                  message: `Deseja remover ${selectedIds.length} item(ns) da biblioteca local? Esta ação não pode ser desfeita.`,
                  confirmLabel: 'Remover Selecionados',
                  destructive: true,
                  onConfirm: () => {
                    selectedIds.forEach((id) => void removeMediaFromLibrary(id));
                    setSelectedIds([]);
                  },
                })
              }
              className="px-2.5 py-1 rounded border cursor-pointer"
              style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-error)' }}
            >
              Remover da Biblioteca
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-2 py-1 text-[11px] cursor-pointer"
              style={{ color: 'var(--nm-text-secondary)' }}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {libraryLoading ? (
        <div className={`grid ${gridColsClass} gap-3`}>
          {Array.from({ length: 5 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-xl border overflow-hidden animate-pulse"
              style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
            >
              <div className="aspect-square w-full" style={{ backgroundColor: 'var(--nm-surface-muted)' }} />
              <div className="p-2.5 space-y-1.5">
                <div className="h-3 rounded w-2/3" style={{ backgroundColor: 'var(--nm-surface-muted)' }} />
                <div className="h-2.5 rounded w-1/2" style={{ backgroundColor: 'var(--nm-surface-muted)' }} />
              </div>
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        (() => {
          const hasFilters = Boolean(deferredSearch.trim()) || smartFilter !== 'all' || categoryFilter !== 'all' || collectionFilterId !== 'all';
          if (hasFilters) {
            return (
              <EmptyState
                title="Nenhum resultado com estes filtros"
                description="Limpe os filtros ou termos de busca para visualizar novamente os itens locais."
                primaryAction={{
                  label: 'Limpar filtros',
                  onClick: () => {
                    setSmartFilter('all');
                    setCategoryFilter('all');
                    setCollectionFilterId('all');
                  },
                }}
              />
            );
          }
          if (section === 'favoritos') {
            return (
              <EmptyState
                icon={<Heart className="w-6 h-6" />}
                title="Guarde o que você ama"
                description="Suas músicas favoritas estarão reunidas neste espaço."
                primaryAction={{
                  label: 'Explorar músicas',
                  onClick: () => setActiveSection('musicas'),
                }}
              />
            );
          }
          if (section === 'videos') {
            return (
              <EmptyState
                icon={<Film className="w-6 h-6" />}
                title="Seu espaço para vídeos"
                description="Seus vídeos aparecerão aqui quando forem importados."
                primaryAction={{
                  label: 'Importar vídeos',
                  onClick: () => openAddContentModal('files'),
                }}
                secondaryAction={{
                  label: 'Escanear pasta',
                  onClick: () => openAddContentModal('folders'),
                }}
              />
            );
          }
          if (section === 'recentes') {
            return (
              <EmptyState
                icon={<Clock className="w-6 h-6" />}
                title="Nenhuma importação recente"
                description="Seus arquivos recém-adicionados aparecerão aqui ordenados por data para acesso imediato."
                primaryAction={{
                  label: 'Adicionar arquivos',
                  onClick: () => openAddContentModal('files'),
                }}
                secondaryAction={{
                  label: 'Escanear pasta',
                  onClick: () => openAddContentModal('folders'),
                }}
              />
            );
          }
          return (
            <EmptyState
              title="Nenhum item nesta visualização"
              description="Adicione arquivos locais ou escaneie uma pasta do seu dispositivo para começar."
              primaryAction={{
                label: 'Adicionar conteúdo',
                onClick: () => openAddContentModal('files'),
              }}
              secondaryAction={{
                label: 'Escanear pasta',
                onClick: () => openAddContentModal('folders'),
              }}
            />
          );
        })()
      ) : viewMode === 'grid' ? (
        <>
          <div className={`grid ${gridColsClass} gap-3`}>
            {visibleItems.map((item) => {
              const active = currentMedia?.id === item.id;
              const checked = selectedIds.includes(item.id);
              return (
                <div
                  key={item.id}
                  className="rounded-xl border overflow-hidden flex flex-col group transition-all hover:-translate-y-0.5"
                  style={{
                    backgroundColor: 'var(--nm-surface)',
                    borderColor: active ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                    boxShadow: 'var(--nm-shadow-sm)',
                  }}
                >
                  <div className="relative aspect-square w-full overflow-hidden">
                    <MediaArtwork
                      src={item.coverUrl}
                      alt={item.title}
                      kind={item.category}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      iconSize={32}
                    />
                    <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded text-[10px] font-mono-tabular font-semibold bg-black/70 text-white">
                      {item.format}
                    </span>
                    <button
                      type="button"
                      aria-label={`Selecionar ${item.title}`}
                      onClick={() =>
                        setSelectedIds((prev) =>
                          prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id]
                        )
                      }
                      className="absolute top-2 left-2 w-6 h-6 rounded-md border flex items-center justify-center cursor-pointer"
                      style={{
                        backgroundColor: checked ? 'var(--nm-accent)' : 'rgba(0,0,0,0.58)',
                        borderColor: 'rgba(255,255,255,0.35)',
                        color: checked ? 'var(--nm-accent-btn-text)' : '#FFFFFF',
                      }}
                    >
                      {checked && <Check className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      aria-label={`Reproduzir ${item.title}`}
                      onClick={() => void playItem(item, filteredItems.filter((f) => f.category === 'music'))}
                      className="absolute bottom-2 right-2 w-8 h-8 rounded-full flex items-center justify-center shadow-lg transition-transform group-hover:scale-110 cursor-pointer"
                      style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                    >
                      <Play className="w-3.5 h-3.5 ml-0.5" fill="currentColor" />
                    </button>
                  </div>

                  <div className="p-2.5 flex flex-col gap-1">
                    <p className="text-xs font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                      {item.title}
                    </p>
                    <p className="text-[11px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                      {item.artist} · {item.format}
                    </p>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[10px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                        {item.durationSec > 0 ? formatDuration(item.durationSec) : formatBytes(item.sizeBytes)}
                      </span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          aria-label={`Favoritar ${item.title}`}
                          onClick={() => void toggleFavorite(item.id)}
                          className="p-1 rounded cursor-pointer"
                          style={{ color: item.favorite ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)' }}
                        >
                          <Heart className="w-3.5 h-3.5" fill={item.favorite ? 'currentColor' : 'none'} />
                        </button>
                        <button
                          type="button"
                          title="Tocar em seguida"
                          aria-label={`Tocar ${item.title} em seguida`}
                          onClick={() => playNextInQueue(item)}
                          className="p-1 rounded cursor-pointer"
                          style={{ color: 'var(--nm-text-secondary)' }}
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Adicionar ao final da fila"
                          aria-label={`Adicionar ${item.title} à fila`}
                          onClick={() => addToQueue(item)}
                          className="p-1 rounded cursor-pointer"
                          style={{ color: 'var(--nm-text-secondary)' }}
                        >
                          <ListPlus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Detalhes de ${item.title}`}
                          onClick={() => openPreviewModal(item)}
                          className="p-1 rounded cursor-pointer"
                          style={{ color: 'var(--nm-text-secondary)' }}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Editar metadados de ${item.title}`}
                          onClick={() => {
                            setEditingItem(item);
                            setEditTitle(item.title);
                            setEditArtist(item.artist);
                            setEditAlbum(item.album);
                            setEditAlbumArtist(item.albumArtist ?? '');
                            setEditGenre(item.genre ?? '');
                            setEditYear(item.year ? String(item.year) : '');
                            setEditTrackNumber(item.trackNumber ? String(item.trackNumber) : '');
                            setEditDiscNumber(item.discNumber ? String(item.discNumber) : '');
                            setEditComment(item.comment ?? '');
                            setEditCoverUrl(item.coverUrl ?? '');
                            setEditLinkedMvId(item.linkedMvMediaId ?? '');
                            setEditFolderId(item.folderId ?? '');
                          }}
                          className="p-1 rounded cursor-pointer"
                          style={{ color: 'var(--nm-text-secondary)' }}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {filteredItems.length > visibleCount && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="px-4 py-2 rounded-lg border text-xs font-medium cursor-pointer hover:opacity-90"
                style={{
                  backgroundColor: 'var(--nm-surface)',
                  borderColor: 'var(--nm-border)',
                  color: 'var(--nm-text)',
                }}
              >
                Carregar mais ({filteredItems.length - visibleCount} restantes)
              </button>
            </div>
          )}
        </>
      ) : (
        <div
          className="rounded-xl border overflow-hidden"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
        >
          <VirtualList
            items={filteredItems}
            rowHeight={58}
            maxHeight={600}
            threshold={80}
            className="divide-y"
            renderRow={(item) => {
              const checked = selectedIds.includes(item.id);
              const encarteCount = item.attachedDocumentIds?.length ?? 0;
              return (
                <div
                  key={item.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs border-b last:border-b-0"
                  style={{ borderColor: 'var(--nm-border-subtle)' }}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <button
                      type="button"
                      aria-label={`Selecionar ${item.title}`}
                      onClick={() =>
                        setSelectedIds((prev) =>
                          prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id]
                        )
                      }
                      className="w-5 h-5 rounded border flex items-center justify-center shrink-0 cursor-pointer"
                      style={{
                        backgroundColor: checked ? 'var(--nm-accent)' : 'var(--nm-surface-muted)',
                        borderColor: checked ? 'var(--nm-accent)' : 'var(--nm-border-subtle)',
                        color: checked ? 'var(--nm-accent-btn-text)' : 'transparent',
                      }}
                    >
                      {checked && <Check className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => void playItem(item)}
                      aria-label={`Reproduzir ${item.title}`}
                      className="p-2 rounded-full shrink-0 cursor-pointer"
                      style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                    >
                      <Play className="w-3.5 h-3.5" fill="currentColor" />
                    </button>
                    <MediaArtwork
                      src={item.coverUrl}
                      alt={item.title}
                      kind={item.category}
                      className="w-9 h-9 rounded object-cover shrink-0"
                      iconSize={16}
                    />
                    <div className="min-w-0">
                      <p className="font-semibold truncate flex items-center gap-1.5" style={{ color: 'var(--nm-text)' }}>
                        <span className="truncate">{item.title}</span>
                        {encarteCount > 0 && (
                          <span
                            title={`${encarteCount} encarte(s) anexado(s)`}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-mono-tabular shrink-0"
                            style={{ backgroundColor: 'var(--nm-accent-soft)', color: 'var(--nm-accent-bright)' }}
                          >
                            <FileText className="w-2.5 h-2.5" />
                            {encarteCount}
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                        {item.artist} · {item.album} · {item.format} · {formatBytes(item.sizeBytes)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono-tabular text-[11px] hidden sm:inline" style={{ color: 'var(--nm-text-secondary)' }}>
                      {item.durationSec > 0 ? formatDuration(item.durationSec) : '—'}
                    </span>
                    <button
                      type="button"
                      title="Tocar em seguida"
                      aria-label={`Tocar ${item.title} em seguida`}
                      onClick={() => playNextInQueue(item)}
                      className="p-1.5 cursor-pointer"
                      style={{ color: 'var(--nm-text-secondary)' }}
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Adicionar ao final da fila"
                      aria-label={`Adicionar ${item.title} à fila`}
                      onClick={() => addToQueue(item)}
                      className="p-1.5 cursor-pointer"
                      style={{ color: 'var(--nm-text-secondary)' }}
                    >
                      <ListPlus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Favoritar ${item.title}`}
                      onClick={() => void toggleFavorite(item.id)}
                      className="p-1.5 cursor-pointer"
                      style={{ color: item.favorite ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)' }}
                    >
                      <Heart className="w-3.5 h-3.5" fill={item.favorite ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remover ${item.title}`}
                      onClick={() =>
                        requestConfirm({
                          title: 'Remover mídia',
                          message: `Deseja remover "${item.title}" da biblioteca local?`,
                          confirmLabel: 'Remover',
                          destructive: true,
                          onConfirm: () => void removeMediaFromLibrary(item.id),
                        })
                      }
                      className="p-1.5 cursor-pointer"
                      style={{ color: 'var(--nm-error)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            }}
          />
        </div>
      )}

      {/* Extended Metadata & Folder Editor Dialog */}
      {editingItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Editar Metadados"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
          onClick={() => setEditingItem(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const parsedYear = Number(editYear);
              const parsedTrack = Number(editTrackNumber);
              const parsedDisc = Number(editDiscNumber);
              void updateMediaMetadata(editingItem.id, {
                title: editTitle.trim() || editingItem.title,
                artist: editArtist.trim() || editingItem.artist,
                album: editAlbum.trim() || editingItem.album,
                albumArtist: editAlbumArtist.trim() || undefined,
                genre: editGenre.trim() || undefined,
                year: Number.isFinite(parsedYear) && parsedYear > 1900 ? parsedYear : undefined,
                trackNumber: Number.isFinite(parsedTrack) && parsedTrack > 0 ? parsedTrack : undefined,
                discNumber: Number.isFinite(parsedDisc) && parsedDisc > 0 ? parsedDisc : undefined,
                comment: editComment.trim() || undefined,
                coverUrl: editCoverUrl.trim() || undefined,
                linkedMvMediaId: editLinkedMvId || undefined,
                folderId: editFolderId || undefined,
              });
              setEditingItem(null);
            }}
            className="w-full max-w-lg rounded-2xl border p-5 flex flex-col gap-3 max-h-[90vh] overflow-y-auto nm-animate-in"
            style={{
              backgroundColor: 'var(--nm-surface-elevated)',
              borderColor: 'var(--nm-border)',
              color: 'var(--nm-text)',
              boxShadow: 'var(--nm-shadow)',
            }}
          >
            <div>
              <h3 className="font-display text-lg font-bold">Editar Metadados Completos</h3>
              <p className="text-[11px] mt-0.5" style={{ color: 'var(--nm-text-secondary)' }}>
                Alterações salvas apenas na biblioteca local do NEXUS MEDIA; arquivos originais no disco não são modificados.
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
            <div className="grid grid-cols-2 gap-2">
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
                  placeholder="Vários Artistas / Principal"
                  className="px-3 py-1.5 rounded-lg border text-xs outline-none"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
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
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="text-xs flex flex-col gap-1">
                <span>Ano</span>
                <input
                  type="number"
                  min={1900}
                  max={2100}
                  placeholder="2025"
                  value={editYear}
                  onChange={(e) => setEditYear(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border text-xs outline-none"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                />
              </label>
              <label className="text-xs flex flex-col gap-1">
                <span>Nº Faixa</span>
                <input
                  type="number"
                  min={1}
                  max={999}
                  placeholder="1"
                  value={editTrackNumber}
                  onChange={(e) => setEditTrackNumber(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border text-xs outline-none"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                />
              </label>
              <label className="text-xs flex flex-col gap-1">
                <span>Nº Disco</span>
                <input
                  type="number"
                  min={1}
                  max={99}
                  placeholder="1"
                  value={editDiscNumber}
                  onChange={(e) => setEditDiscNumber(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border text-xs outline-none"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                />
              </label>
            </div>

            <label className="text-xs flex flex-col gap-1">
              <span>Notas / Comentário</span>
              <input
                value={editComment}
                onChange={(e) => setEditComment(e.target.value)}
                placeholder="Edição acústica, remasterizado..."
                className="px-3 py-1.5 rounded-lg border text-xs outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              />
            </label>

            <div className="flex flex-col gap-1.5 text-xs">
              <span>Arte de Capa (Arquivo local ou URL)</span>
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  accept="image/*"
                  aria-label="Enviar nova capa"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const r = new FileReader();
                    r.onload = () => {
                      if (typeof r.result === 'string') setEditCoverUrl(r.result);
                    };
                    r.readAsDataURL(f);
                  }}
                  className="text-[11px] flex-1"
                />
              </div>
            </div>

            {editingItem.category === 'music' && library.some((m) => m.category === 'video') && (
              <label className="text-xs flex flex-col gap-1">
                <span>Clipe / MV Vinculado</span>
                <select
                  value={editLinkedMvId}
                  onChange={(e) => setEditLinkedMvId(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border text-xs outline-none"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <option value="">Nenhum vídeo vinculado</option>
                  {library
                    .filter((m) => m.category === 'video')
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.title}
                      </option>
                    ))}
                </select>
              </label>
            )}

            {folders.length > 0 && (
              <label className="text-xs flex flex-col gap-1">
                <span>Pasta Virtual</span>
                <select
                  value={editFolderId}
                  onChange={(e) => setEditFolderId(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border text-xs outline-none"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <option value="">Sem pasta (Raiz)</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  const payload = {
                    title: editTitle.trim() || editingItem.title,
                    artist: editArtist.trim() || editingItem.artist,
                    album: editAlbum.trim() || editingItem.album,
                    albumArtist: editAlbumArtist.trim() || undefined,
                    genre: editGenre.trim() || undefined,
                    year: Number(editYear) || undefined,
                    trackNumber: Number(editTrackNumber) || undefined,
                    discNumber: Number(editDiscNumber) || undefined,
                    comment: editComment.trim() || undefined,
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
                className="px-3 py-1.5 rounded-lg border text-xs flex items-center gap-1 cursor-pointer"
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
      {/* Batch Tag Editor Modal */}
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
                pushToast(`Tags atualizadas para ${selectedIds.length} item(ns).`, 'success');
              }
              setBatchTagOpen(false);
              setSelectedIds([]);
            }}
            className="w-full max-w-md rounded-2xl border p-5 flex flex-col gap-3 nm-animate-in"
            style={{
              backgroundColor: 'var(--nm-surface-elevated)',
              borderColor: 'var(--nm-border)',
              color: 'var(--nm-text)',
            }}
          >
            <div>
              <h3 className="font-display text-base font-bold">
                Editor de Tags em Lote ({selectedIds.length} itens)
              </h3>
              <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                Preencha apenas os campos que deseja aplicar a todos os itens selecionados. Campos em branco permanecem inalterados.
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
                aria-label="Número do disco em lote"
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
