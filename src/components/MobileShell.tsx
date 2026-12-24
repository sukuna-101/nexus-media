import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Code2,
  Download,
  FileText,
  Film,
  FolderKanban,
  Image as ImageIcon,
  Music,
  RefreshCw,
  Settings,
  Sliders,
  Sparkles,
  Wifi,
  X,
} from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { MediaItem, MusicSubTab, NavSection } from '../types/media';
import { resolveMobileBackAction } from '../utils/mobileBackStack';
import { filterVisibleMusic } from '../utils/mobileMusicData';
import { LibraryViews } from './LibraryViews';
import { PWAInstallButton } from './PWAInstallButton';
import { MobileAlbumGrid } from './mobile/MobileAlbumGrid';
import { MobileArtistList } from './mobile/MobileArtistList';
import { MobileBottomNav, MobileNavTabId } from './mobile/MobileBottomNav';
import { MobileEqSheet } from './mobile/MobileEqSheet';
import { MobileExpandedPlayer } from './mobile/MobileExpandedPlayer';
import { MobileFoldersView, MobileGenresView } from './mobile/MobileFoldersAndGenres';
import { MobileHeader } from './mobile/MobileHeader';
import { MobileHomeView } from './mobile/MobileHomeView';
import { MobileMiniPlayer } from './mobile/MobileMiniPlayer';
import { MobileMusicSearch } from './mobile/MobileMusicSearch';
import { MobileMusicTabs } from './mobile/MobileMusicTabs';
import { MobilePlaylistGrid } from './mobile/MobilePlaylistGrid';
import { MobileQueue } from './mobile/MobileQueue';
import { MobileSettingsView } from './mobile/MobileSettingsView';
import { MobileTrackList } from './mobile/MobileTrackList';

const AnalyticsView = React.lazy(() => import('./AnalyticsView').then((m) => ({ default: m.AnalyticsView })));
const AudioLabView = React.lazy(() => import('./AudioLabView').then((m) => ({ default: m.AudioLabView })));
const ConverterView = React.lazy(() => import('./ConverterView').then((m) => ({ default: m.ConverterView })));
const DocumentsView = React.lazy(() => import('./DocumentsView').then((m) => ({ default: m.DocumentsView })));
const DownloadCenterView = React.lazy(() =>
  import('./DownloadCenterView').then((m) => ({ default: m.DownloadCenterView }))
);
const GalleryView = React.lazy(() => import('./GalleryView').then((m) => ({ default: m.GalleryView })));
const MediaHubView = React.lazy(() => import('./MediaHubView').then((m) => ({ default: m.MediaHubView })));
const SettingsView = React.lazy(() => import('./SettingsView').then((m) => ({ default: m.SettingsView })));
const TokenizerView = React.lazy(() => import('./TokenizerView').then((m) => ({ default: m.TokenizerView })));
const TransferView = React.lazy(() => import('./TransferView').then((m) => ({ default: m.TransferView })));

type MobileScreenMode = 'music' | 'search' | 'settings' | 'tool' | 'tools-hub';

const MEDIA_HUB_SECTIONS: NavSection[] = ['media-hub', 'videos', 'galeria', 'documentos'];

const TOOL_DRAWER_ITEMS: {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
}[] = [
  { id: 'videos', label: 'Vídeos', icon: Film },
  { id: 'galeria', label: 'Galeria', icon: ImageIcon },
  { id: 'documentos', label: 'Documentos', icon: FileText },
  { id: 'media-hub', label: 'File Manager', icon: FolderKanban },
  { id: 'audio-lab', label: 'Audio Lab', icon: Sliders },
  { id: 'conversor', label: 'Conversor', icon: RefreshCw },
  { id: 'transferencia', label: 'Transferência LAN', icon: Wifi },
  { id: 'memorias', label: 'Memórias', icon: Sparkles },
  { id: 'tokenizer', label: 'Tokenizador', icon: Code2 },
  { id: 'download-center', label: 'Download Center', icon: Download },
];

const TOOL_LABEL_MAP: Partial<Record<NavSection, string>> = {
  videos: 'Vídeos',
  galeria: 'Galeria',
  documentos: 'Documentos',
  'media-hub': 'File Manager',
  'audio-lab': 'Audio Lab',
  conversor: 'Conversor',
  transferencia: 'Transferência LAN',
  memorias: 'Memórias',
  tokenizer: 'Tokenizador',
  'download-center': 'Download Center',
  configuracoes: 'Configurações Avançadas',
};

const MobileSuspenseFallback = () => (
  <div
    className="rounded-2xl p-6 text-center text-xs animate-pulse"
    style={{ backgroundColor: 'var(--nm-surface)', color: 'var(--nm-text-secondary)' }}
  >
    Carregando módulo...
  </div>
);

export const MobileShell: React.FC<{ onOpenQueue?: () => void }> = () => {
  const {
    resolvedTheme,
    toggleTheme,
    library,
    currentMedia,
    settings,
    eq,
    musicSubTab,
    setMusicSubTab,
    openAddContentModal,
    registerBackHandler,
    dispatchBackAction,
    pushToast,
  } = useNexus();

  const [mode, setMode] = useState<MobileScreenMode>('music');
  const [toolSection, setToolSection] = useState<NavSection>('audio-lab');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mobileQueueOpen, setMobileQueueOpen] = useState(false);
  const [eqSheetOpen, setEqSheetOpen] = useState(false);

  // Drill-down states for category tabs
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [selectedAutoPlaylistId, setSelectedAutoPlaylistId] = useState<
    'auto-favorites' | 'auto-recent-added' | 'auto-recent-played' | 'auto-top-played' | null
  >(null);
  const [selectedAlbumKey, setSelectedAlbumKey] = useState<string | null>(null);
  const [selectedArtistName, setSelectedArtistName] = useState<string | null>(null);
  const [selectedFolderKey, setSelectedFolderKey] = useState<string | null>(null);
  const [selectedGenreName, setSelectedGenreName] = useState<string | null>(null);
  const [smartCollection, setSmartCollection] = useState<{ title: string; items: MediaItem[] } | null>(null);

  const lastRootBackMsRef = useRef(0);
  const handleMobileBackRef = useRef<() => boolean>(() => false);

  const palette = resolvedTheme.mobilePalette;

  const allMusic = useMemo(() => library.filter((m) => m.category === 'music'), [library]);
  const visibleMusic = useMemo(
    () => filterVisibleMusic(library, settings.hiddenFolders ?? []),
    [library, settings.hiddenFolders]
  );
  const visibleToolItems = useMemo(
    () =>
      settings.musicOnlyMode
        ? TOOL_DRAWER_ITEMS.filter((it) => it.id === 'videos' || it.id === 'audio-lab' || it.id === 'download-center')
        : TOOL_DRAWER_ITEMS,
    [settings.musicOnlyMode]
  );

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    const unregister = registerBackHandler('mobile-drawer', () => {
      setDrawerOpen(false);
      return true;
    });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unregister();
    };
  }, [drawerOpen, registerBackHandler]);

  useEffect(() => {
    if (!mobileQueueOpen) return;
    return registerBackHandler('mobile-queue', () => {
      setMobileQueueOpen(false);
      return true;
    });
  }, [mobileQueueOpen, registerBackHandler]);

  const clearDetailSelections = () => {
    setSelectedPlaylistId(null);
    setSelectedAutoPlaylistId(null);
    setSelectedAlbumKey(null);
    setSelectedArtistName(null);
    setSelectedFolderKey(null);
    setSelectedGenreName(null);
    setSmartCollection(null);
  };

  const handleTabChange = (nextTab: MusicSubTab) => {
    clearDetailSelections();
    setMusicSubTab(nextTab);
    setMode('music');
  };

  const openToolSection = (section: NavSection) => {
    setDrawerOpen(false);
    if (section === 'musicas' || section === 'inicio') {
      clearDetailSelections();
      setMode('music');
      return;
    }
    setToolSection(section);
    setMode('tool');
  };

  const isInsideDetailScreen =
    Boolean(selectedPlaylistId) ||
    Boolean(selectedAutoPlaylistId) ||
    Boolean(selectedAlbumKey) ||
    Boolean(selectedArtistName) ||
    Boolean(selectedFolderKey) ||
    Boolean(selectedGenreName) ||
    Boolean(smartCollection);

  handleMobileBackRef.current = () => {
    if (dispatchBackAction()) {
      return true;
    }

    const activeSection: NavSection =
      mode === 'music' ? 'musicas' : mode === 'settings' ? 'configuracoes' : mode === 'search' ? 'inicio' : toolSection;

    const outcome = resolveMobileBackAction({
      hasModalOverlay: false,
      mobileQueueOpen,
      expandedPlayerOpen: false,
      hasActiveDetailSelection: mode === 'music' && isInsideDetailScreen,
      activeSection,
      settingsSubPage: 'main',
      musicSubTab,
      nowMs: Date.now(),
      lastRootBackMs: lastRootBackMsRef.current,
    });

    if (outcome.type === 'close-queue') {
      setMobileQueueOpen(false);
      return true;
    }
    if (outcome.type === 'close-detail') {
      clearDetailSelections();
      return true;
    }
    if (outcome.type === 'goto-section') {
      clearDetailSelections();
      setMode('music');
      return true;
    }
    if (outcome.type === 'goto-music-tab') {
      setMusicSubTab(outcome.tab);
      return true;
    }
    if (outcome.type === 'warn-exit') {
      lastRootBackMsRef.current = outcome.nextLastRootBackMs;
      pushToast('Pressione voltar novamente para sair.', 'info');
      return true;
    }

    lastRootBackMsRef.current = 0;
    return false;
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const ensureMobileNavGuard = () => {
      if (
        window.innerWidth < 768 &&
        !(window.history.state && (window.history.state as { nmNavGuard?: boolean }).nmNavGuard)
      ) {
        try {
          window.history.pushState({ nmNavGuard: true }, '');
        } catch {
          // Ignore restricted history APIs
        }
      }
    };
    ensureMobileNavGuard();

    const onPopState = () => {
      if (window.innerWidth >= 768) return;
      const handled = handleMobileBackRef.current();
      if (handled) {
        try {
          window.history.pushState({ nmNavGuard: true }, '');
        } catch {
          // Ignore
        }
      }
    };

    window.addEventListener('popstate', onPopState);
    window.addEventListener('resize', ensureMobileNavGuard);

    // Optional Capacitor native hardware Back button integration
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const capApp = (window as any).Capacitor?.Plugins?.App;
    let capHandle: { remove?: () => Promise<void> | void } | undefined;
    if (capApp && typeof capApp.addListener === 'function') {
      try {
        const res = capApp.addListener('backButton', () => {
          const handled = handleMobileBackRef.current();
          if (!handled && typeof capApp.exitApp === 'function') {
            capApp.exitApp();
          }
        });
        if (res && typeof res.then === 'function') {
          void res.then((h: { remove?: () => Promise<void> | void }) => {
            capHandle = h;
          });
        } else {
          capHandle = res;
        }
      } catch {
        // Browser runtime ignores native listener
      }
    }

    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('resize', ensureMobileNavGuard);
      try {
        void capHandle?.remove?.();
      } catch {
        // Ignore
      }
    };
  }, []);

  const bottomPaddingClass = currentMedia ? 'pb-[118px]' : 'pb-[68px]';

  const activeBottomTab: MobileNavTabId =
    mode === 'music'
      ? 'musicas'
      : mode === 'tool' && MEDIA_HUB_SECTIONS.includes(toolSection)
      ? 'midias'
      : 'ferramentas';

  const handleBottomTabSelect = (tab: MobileNavTabId) => {
    if (tab === 'equalizador') {
      setEqSheetOpen((open) => !open);
      return;
    }
    setEqSheetOpen(false);
    if (tab === 'musicas') {
      clearDetailSelections();
      setMode('music');
      return;
    }
    if (tab === 'midias') {
      if (mode !== 'tool' || !MEDIA_HUB_SECTIONS.includes(toolSection)) {
        setToolSection('media-hub');
      }
      setMode('tool');
      return;
    }
    setMode('tools-hub');
  };

  return (
    <div
      className="md:hidden flex flex-col min-h-screen"
      style={{ backgroundColor: palette.bg, color: palette.text }}
    >
      {/* Mode 1: Main Music Library Shell (Reference Video Flow) */}
      {mode === 'music' && (
        <div className={`flex-1 flex flex-col ${bottomPaddingClass}`}>
          <MobileHeader
            palette={palette}
            isDark={resolvedTheme.isDark}
            themeName={resolvedTheme.name}
            onOpenDrawer={() => setDrawerOpen(true)}
            onOpenSearch={() => setMode('search')}
            onOpenSettings={() => setMode('settings')}
            onToggleTheme={toggleTheme}
            onPickAudioFiles={() => openAddContentModal('files')}
          />

          {!isInsideDetailScreen && (
            <MobileMusicTabs
              activeTab={musicSubTab}
              onChange={handleTabChange}
              palette={palette}
            />
          )}

          <main className="flex-1 px-3.5 pt-2 overflow-x-clip">
            {smartCollection ? (
              <div className="flex flex-col gap-4 pb-4 nm-animate-in">
                <button
                  type="button"
                  onClick={() => setSmartCollection(null)}
                  className="min-h-[44px] px-2 -ml-2 flex items-center gap-1.5 text-sm font-semibold w-fit cursor-pointer"
                  style={{ color: palette.text }}
                >
                  <ArrowLeft className="w-5 h-5" />
                  Para você
                </button>
                <div
                  className="rounded-2xl p-4"
                  style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
                >
                  <h1 className="text-lg font-bold" style={{ color: palette.text }}>
                    {smartCollection.title}
                  </h1>
                  <p className="text-xs mt-0.5 tabular-nums" style={{ color: palette.textSecondary }}>
                    {smartCollection.items.length} música(s)
                  </p>
                </div>
                <MobileTrackList
                  tracks={smartCollection.items}
                  palette={palette}
                  showImportButton={false}
                />
              </div>
            ) : (
              <>
                {musicSubTab === 'para-voce' && (
                  <MobileHomeView
                    visibleMusic={visibleMusic}
                    palette={palette}
                    onNavigateTab={handleTabChange}
                    onOpenAlbum={(alb) => {
                      clearDetailSelections();
                      setSelectedAlbumKey(alb.key);
                      setMusicSubTab('albuns');
                    }}
                    onOpenArtist={(art) => {
                      clearDetailSelections();
                      setSelectedArtistName(art.artist);
                      setMusicSubTab('artistas');
                    }}
                    onOpenPlaylist={(pl) => {
                      clearDetailSelections();
                      setSelectedPlaylistId(pl.id);
                      setMusicSubTab('playlists');
                    }}
                    onOpenSmartCollection={(title, items) => setSmartCollection({ title, items })}
                    onOpenThemes={() => setMode('settings')}
                    onOpenEqSheet={() => setEqSheetOpen(true)}
                    onOpenTool={openToolSection}
                  />
                )}

                {musicSubTab === 'faixas' && (
                  <div className="pt-2 pb-4 nm-animate-in">
                    <MobileTrackList
                      tracks={visibleMusic}
                      palette={palette}
                      emptyTitle="Sua biblioteca começa aqui"
                      emptyLabel="Adicione suas primeiras faixas e construa sua coleção."
                    />
                  </div>
                )}

                {musicSubTab === 'playlists' && (
                  <MobilePlaylistGrid
                    visibleMusic={visibleMusic}
                    palette={palette}
                    selectedPlaylistId={selectedPlaylistId}
                    selectedAutoId={selectedAutoPlaylistId}
                    onSelectPlaylist={setSelectedPlaylistId}
                    onSelectAutoPlaylist={setSelectedAutoPlaylistId}
                  />
                )}

                {musicSubTab === 'pastas' && (
                  <MobileFoldersView
                    allMusic={allMusic}
                    palette={palette}
                    selectedFolderKey={selectedFolderKey}
                    onSelectFolder={setSelectedFolderKey}
                  />
                )}

                {musicSubTab === 'albuns' && (
                  <MobileAlbumGrid
                    visibleMusic={visibleMusic}
                    palette={palette}
                    selectedAlbumKey={selectedAlbumKey}
                    onSelectAlbum={setSelectedAlbumKey}
                  />
                )}

                {musicSubTab === 'artistas' && (
                  <MobileArtistList
                    visibleMusic={visibleMusic}
                    palette={palette}
                    selectedArtistName={selectedArtistName}
                    onSelectArtist={setSelectedArtistName}
                    onNavigateToTracks={() => handleTabChange('faixas')}
                  />
                )}

                {musicSubTab === 'generos' && (
                  <MobileGenresView
                    visibleMusic={visibleMusic}
                    palette={palette}
                    selectedGenreName={selectedGenreName}
                    onSelectGenre={setSelectedGenreName}
                  />
                )}
              </>
            )}
          </main>
        </div>
      )}

      {/* Mode 2: Dedicated Mobile Search View */}
      {mode === 'search' && (
        <MobileMusicSearch
          visibleMusic={visibleMusic}
          allMusic={allMusic}
          palette={palette}
          onClose={() => setMode('music')}
          onSelectArtist={(art) => {
            clearDetailSelections();
            setSelectedArtistName(art.artist);
            setMusicSubTab('artistas');
            setMode('music');
          }}
          onSelectAlbum={(alb) => {
            clearDetailSelections();
            setSelectedAlbumKey(alb.key);
            setMusicSubTab('albuns');
            setMode('music');
          }}
          onSelectPlaylist={(pl) => {
            clearDetailSelections();
            setSelectedPlaylistId(pl.id);
            setMusicSubTab('playlists');
            setMode('music');
          }}
          onSelectFolder={(dir) => {
            clearDetailSelections();
            setSelectedFolderKey(dir.key);
            setMusicSubTab('pastas');
            setMode('music');
          }}
        />
      )}

      {/* Mode 3: Dedicated Mobile Settings View */}
      {mode === 'settings' && (
        <MobileSettingsView
          palette={palette}
          onClose={() => setMode('music')}
          onOpenTool={(sec) => openToolSection(sec)}
        />
      )}

      {/* Mode 4: Non-Music NEXUS Tool Modules */}
      {mode === 'tool' && (
        <div className={`flex-1 flex flex-col ${bottomPaddingClass}`}>
          <header
            className="relative z-20 h-11 pt-safe px-2 flex items-center justify-between gap-2"
            style={{
              backgroundColor: palette.bg,
              borderBottom: `1px solid ${palette.borderSubtle}`,
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                aria-label="Voltar para Biblioteca Musical"
                onClick={() => setMode('music')}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer"
                style={{ color: palette.text }}
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h1 className="text-base font-bold truncate">
                {TOOL_LABEL_MAP[toolSection] ?? 'Módulo NEXUS'}
              </h1>
            </div>
            <button
              type="button"
              aria-label="Definições"
              onClick={() => setMode('settings')}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer"
              style={{ color: palette.text }}
            >
              <Settings className="w-5 h-5" />
            </button>
          </header>

          {MEDIA_HUB_SECTIONS.includes(toolSection) && (
            <div
              role="tablist"
              aria-label="Alternar tipo de mídia"
              className="flex items-center gap-1.5 px-3.5 py-2 overflow-x-auto no-scrollbar"
              style={{ borderBottom: `1px solid ${palette.borderSubtle}` }}
            >
              {(
                [
                  { id: 'media-hub', label: 'Arquivos' },
                  { id: 'videos', label: 'Vídeos' },
                  { id: 'galeria', label: 'Galeria' },
                  { id: 'documentos', label: 'Documentos' },
                ] as const
              ).map((sec) => {
                const active = toolSection === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setToolSection(sec.id)}
                    className="min-h-[38px] px-3.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer"
                    style={{
                      backgroundColor: active ? palette.accent : palette.surface,
                      color: active ? palette.accentTextOnPrimary : palette.textSecondary,
                    }}
                  >
                    {sec.label}
                  </button>
                );
              })}
            </div>
          )}

          <main className="flex-1 p-3.5 overflow-x-clip">
            <Suspense fallback={<MobileSuspenseFallback />}>
              {toolSection === 'download-center' && <DownloadCenterView />}
              {toolSection === 'media-hub' && <MediaHubView />}
              {toolSection === 'audio-lab' && <AudioLabView />}
              {toolSection === 'galeria' && <GalleryView />}
              {toolSection === 'documentos' && <DocumentsView />}
              {toolSection === 'conversor' && <ConverterView />}
              {toolSection === 'transferencia' && <TransferView />}
              {toolSection === 'memorias' && <AnalyticsView />}
              {toolSection === 'tokenizer' && <TokenizerView />}
              {toolSection === 'configuracoes' && <SettingsView />}
              {toolSection === 'videos' && <LibraryViews section="videos" />}
            </Suspense>
          </main>
        </div>
      )}

      {/* Mode 5: Tools & Studio Hub */}
      {mode === 'tools-hub' && (
        <div className={`flex-1 flex flex-col ${bottomPaddingClass}`}>
          <MobileHeader
            palette={palette}
            isDark={resolvedTheme.isDark}
            themeName={resolvedTheme.name}
            title="Ferramentas & Estúdio"
            onOpenDrawer={() => setDrawerOpen(true)}
            onOpenSearch={() => setMode('search')}
            onOpenSettings={() => setMode('settings')}
            onToggleTheme={toggleTheme}
            onPickAudioFiles={() => openAddContentModal('files')}
          />
          <main className="flex-1 p-3.5 flex flex-col gap-3 nm-animate-in">
            <div className="grid grid-cols-2 gap-2.5">
              {visibleToolItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openToolSection(item.id)}
                    className="min-h-[68px] rounded-2xl p-3.5 text-left flex flex-col justify-between gap-2 cursor-pointer active:scale-[0.98] transition-transform"
                    style={{
                      backgroundColor: palette.surface,
                      border: `1px solid ${palette.borderSubtle}`,
                      color: palette.text,
                    }}
                  >
                    <Icon className="w-5 h-5" style={{ color: palette.accent }} />
                    <span className="text-xs font-semibold">{item.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setMode('settings')}
                className="min-h-[68px] rounded-2xl p-3.5 text-left flex flex-col justify-between gap-2 cursor-pointer active:scale-[0.98] transition-transform"
                style={{
                  backgroundColor: palette.surface,
                  border: `1px solid ${palette.borderSubtle}`,
                  color: palette.text,
                }}
              >
                <Settings className="w-5 h-5" style={{ color: palette.accent }} />
                <span className="text-xs font-semibold">Temas & Definições</span>
              </button>
            </div>
          </main>
        </div>
      )}

      {/* Unified Persistent Bottom Dock: Mini-Player + 4-Tab Navigation */}
      {mode !== 'search' && mode !== 'settings' && (
        <div
          data-testid="mobile-bottom-dock"
          className="fixed bottom-0 left-0 right-0 z-30 md:hidden pb-safe backdrop-blur-lg"
          style={{ backgroundColor: palette.glass }}
        >
          <MobileMiniPlayer
            embedded
            palette={palette}
            onOpenQueue={() => setMobileQueueOpen(true)}
            onOpenEq={() => setEqSheetOpen(true)}
          />
          <MobileBottomNav
            activeTab={activeBottomTab}
            eqEnabled={eq.enabled}
            eqSheetOpen={eqSheetOpen}
            palette={palette}
            onSelectTab={handleBottomTabSelect}
          />
        </div>
      )}

      {/* Accessible Mobile Equalizer Bottom Sheet */}
      <MobileEqSheet
        open={eqSheetOpen}
        onClose={() => setEqSheetOpen(false)}
        onOpenAudioLab={() => openToolSection('audio-lab')}
        palette={palette}
      />

      {/* Fullscreen Mobile Expanded Player */}
      <MobileExpandedPlayer
        palette={palette}
        onOpenQueue={() => setMobileQueueOpen(true)}
        onOpenAudioLab={() => openToolSection('audio-lab')}
      />

      {/* Mobile Queue Sheet */}
      <MobileQueue
        open={mobileQueueOpen}
        onClose={() => setMobileQueueOpen(false)}
        palette={palette}
      />

      {/* Left Navigation Drawer (≡) */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu do aplicativo NEXUS MEDIA"
          className="fixed inset-0 z-50 flex bg-black/70 backdrop-blur-xs"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="w-[min(82vw,300px)] h-full p-4 pb-safe flex flex-col gap-4 overflow-y-auto nm-animate-in"
            style={{
              backgroundColor: palette.surface,
              borderRight: `1px solid ${palette.borderSubtle}`,
              color: palette.text,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="flex items-center justify-between pb-3"
              style={{ borderBottom: `1px solid ${palette.borderSubtle}` }}
            >
              <span className="font-display text-lg font-bold tracking-wider">
                NEXUS <span style={{ color: palette.accent }}>MEDIA</span>
              </span>
              <button
                type="button"
                aria-label="Fechar menu"
                onClick={() => setDrawerOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full cursor-pointer"
                style={{ color: palette.textSecondary, backgroundColor: palette.surfaceElevated }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                clearDetailSelections();
                setMode('music');
                setDrawerOpen(false);
              }}
              className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm font-semibold cursor-pointer"
              style={{
                backgroundColor: mode === 'music' ? palette.accentSoft : palette.surfaceElevated,
                color: mode === 'music' ? palette.accent : palette.text,
              }}
            >
              <Music className="w-4 h-4" />
              Biblioteca Musical
            </button>

            <div className="flex flex-col gap-1">
              <span
                className="px-2 pb-1 text-[10px] font-bold uppercase tracking-[0.14em]"
                style={{ color: palette.textMuted }}
              >
                Multimídia & Ferramentas
              </span>
              {visibleToolItems.map((item) => {
                const Icon = item.icon;
                const active = mode === 'tool' && toolSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openToolSection(item.id)}
                    className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium text-left cursor-pointer"
                    style={{
                      backgroundColor: active ? palette.accentSoft : 'transparent',
                      color: active ? palette.accent : palette.textSecondary,
                    }}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div
              className="mt-auto pt-3 flex flex-col gap-2"
              style={{ borderTop: `1px solid ${palette.borderSubtle}` }}
            >
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setMode('settings');
                }}
                className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium cursor-pointer"
                style={{
                  backgroundColor: palette.surfaceElevated,
                  color: palette.text,
                }}
              >
                <Settings className="w-4 h-4" />
                Definições
              </button>
              <PWAInstallButton />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
