import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Disc3,
  Download,
  Film,
  FolderOpen,
  HardDrive,
  Heart,
  LayoutTemplate,
  ListMusic,
  Mic2,
  Music,
  Palette,
  Play,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { storageDb } from '../services/storageDb';
import { HomeSectionsConfig, NavSection } from '../types/media';
import { buildSmartCollections, formatBytes, formatDuration, normalizeSearchText } from '../utils/classifier';
import { translate } from '../utils/i18n';
import { computeOnboardingChecklist, computeStorageHealth } from '../utils/onboardingAndUx';
import { PRESET_THEME_MAP } from '../utils/themes';
import { MediaArtwork } from './NeutralCover';

const SECTION_LABELS: { key: keyof HomeSectionsConfig; label: string }[] = [
  { key: 'stats', label: 'Resumo da biblioteca' },
  { key: 'recommendations', label: 'Recomendações' },
  { key: 'collections', label: 'Coleções & Atalhos' },
  { key: 'memories', label: 'Memórias & Armazenamento' },
  { key: 'mediaHub', label: 'File Manager rápido' },
  { key: 'quickLibrary', label: 'Biblioteca rápida' },
  { key: 'appearance', label: 'Aparência rápida' },
];

export const HomeView: React.FC = () => {
  const {
    theme,
    setTheme,
    resolvedTheme,
    openAddContentModal,
    library,
    libraryLoading,
    playlists,
    collections,
    history,
    searchQuery,
    setSearchQuery,
    setActiveSection,
    playItem,
    currentMedia,
    isPlaying,
    importFiles,
    storageStats,
    settings,
    updateSettings,
    firstImportCelebration,
    dismissFirstImportCelebration,
    populateDemoLibrary,
    clearDemoLibrary,
    pushToast,
  } = useNexus();

  const [hubDragActive, setHubDragActive] = useState(false);
  const [bottomLibTab, setBottomLibTab] = useState<'all' | 'music' | 'video'>('all');
  const [bottomSearch, setBottomSearch] = useState('');
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [checklistCollapsed, setChecklistCollapsed] = useState(false);
  const dropInputRef = useRef<HTMLInputElement | null>(null);

  const counts = useMemo(() => {
    const music = library.filter((m) => m.category === 'music').length;
    const video = library.filter((m) => m.category === 'video').length;
    const albums = new Set(library.filter((m) => m.category === 'music').map((m) => m.album)).size;
    const artists = new Set(library.filter((m) => m.category === 'music').map((m) => m.artist)).size;
    const favorites = library.filter((m) => m.favorite).length;
    const totalBytes = library.reduce((acc, m) => acc + m.sizeBytes, 0);
    return { music, video, albums, artists, playlists: playlists.length, favorites, totalBytes };
  }, [library, playlists]);

  const recommendations = useMemo(() => {
    const q = normalizeSearchText(searchQuery);
    const filtered = q
      ? library.filter(
          (m) =>
            normalizeSearchText(m.title).includes(q) ||
            normalizeSearchText(m.artist).includes(q) ||
            normalizeSearchText(m.album).includes(q)
        )
      : buildSmartCollections(library).recentlyAdded;
    return filtered.slice(0, 6);
  }, [library, searchQuery]);

  const bottomFilteredItems = useMemo(() => {
    const q = normalizeSearchText(bottomSearch || searchQuery);
    let list = library;
    if (bottomLibTab === 'music') list = list.filter((m) => m.category === 'music');
    if (bottomLibTab === 'video') list = list.filter((m) => m.category === 'video');
    if (q) {
      list = list.filter(
        (m) =>
          normalizeSearchText(m.title).includes(q) ||
          normalizeSearchText(m.artist).includes(q) ||
          normalizeSearchText(m.album).includes(q)
      );
    }
    return list.slice(0, 5);
  }, [bottomLibTab, bottomSearch, library, searchQuery]);

  const formatDistribution = useMemo(() => {
    const total = Math.max(1, library.reduce((acc, m) => acc + m.sizeBytes, 0));
    const groups: Record<string, number> = {};
    for (const item of library) {
      const key = ['WAV', 'MP3', 'MP4', 'FLAC', 'WEBM'].includes(item.format) ? item.format : 'Outros';
      groups[key] = (groups[key] || 0) + item.sizeBytes;
    }
    return Object.entries(groups)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([fmt, bytes]) => ({
        fmt,
        pct: Math.max(1, Math.round((bytes / total) * 100)),
      }));
  }, [library]);

  const usagePercent = useMemo(() => {
    if (storageStats.usage === null || !storageStats.quota) return 0;
    return Math.min(100, Math.max(1, Math.round((storageStats.usage / storageStats.quota) * 100)));
  }, [storageStats]);

  const categoryCards: {
    id: NavSection;
    label: string;
    sub: string;
    isZero: boolean;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      id: 'musicas',
      label: translate(settings.language, 'nav_musicas'),
      sub: counts.music > 0 ? `${counts.music} ${counts.music === 1 ? 'faixa' : 'faixas'}` : 'Importar áudios',
      isZero: counts.music === 0,
      icon: Music,
    },
    {
      id: 'videos',
      label: translate(settings.language, 'nav_videos'),
      sub: counts.video > 0 ? `${counts.video} ${counts.video === 1 ? 'arquivo' : 'arquivos'}` : 'Adicionar vídeos',
      isZero: counts.video === 0,
      icon: Film,
    },
    {
      id: 'albuns',
      label: translate(settings.language, 'nav_albuns'),
      sub: counts.albums > 0 ? `${counts.albums} ${counts.albums === 1 ? 'álbum' : 'álbuns'}` : 'Agrupar capas',
      isZero: counts.albums === 0,
      icon: Disc3,
    },
    {
      id: 'artistas',
      label: translate(settings.language, 'nav_artistas'),
      sub: counts.artists > 0 ? `${counts.artists} ${counts.artists === 1 ? 'artista' : 'artistas'}` : 'Descobrir vozes',
      isZero: counts.artists === 0,
      icon: Mic2,
    },
    {
      id: 'playlists',
      label: translate(settings.language, 'nav_playlists'),
      sub: counts.playlists > 0 ? `${counts.playlists} ${counts.playlists === 1 ? 'playlist' : 'playlists'}` : 'Criar 1ª playlist',
      isZero: counts.playlists === 0,
      icon: ListMusic,
    },
    {
      id: 'favoritos',
      label: translate(settings.language, 'nav_favoritos'),
      sub: counts.favorites > 0 ? `${counts.favorites} ${counts.favorites === 1 ? 'item' : 'itens'}` : 'Curtir favoritas',
      isZero: counts.favorites === 0,
      icon: Heart,
    },
  ];

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setHubDragActive(false);
    if (e.dataTransfer.files?.length) {
      void importFiles(e.dataTransfer.files, 'drop');
      setActiveSection('download-center');
    }
  };

  const storageHealth = useMemo(
    () => computeStorageHealth(storageStats.usage, storageStats.quota, settings.customStorageQuotaMb),
    [storageStats.usage, storageStats.quota, settings.customStorageQuotaMb]
  );

  const checklist = useMemo(
    () =>
      computeOnboardingChecklist({
        mediaCount: library.length,
        themeChanged: Boolean(settings.onboardingThemeChecked || theme !== 'dark-romance'),
        eqUsed: Boolean(settings.onboardingEqChecked),
        playlistCount: playlists.length,
      }),
    [library.length, playlists.length, settings.onboardingEqChecked, settings.onboardingThemeChecked, theme]
  );

  const hasLibraryContent = !libraryLoading && library.length > 0;
  const showOnboardingEmpty = !libraryLoading && library.length === 0 && !searchQuery;
  const showPrimeirosPassos = !settings.onboardingDismissed && (library.length === 0 || !checklist.allDone);
  const showChecklistCompleteBanner = !settings.onboardingDismissed && checklist.allDone && library.length > 0;

  const handleQuickMetadataBackup = async () => {
    try {
      const jsonText = await storageDb.exportMetadataBackup();
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nexus-metadata-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast('Backup de metadados exportado com sucesso.', 'success');
    } catch {
      pushToast('Não foi possível exportar o backup agora.', 'error');
    }
  };

  const toggleHomeSection = (key: keyof HomeSectionsConfig) => {
    updateSettings({
      homeSections: {
        ...settings.homeSections,
        [key]: !settings.homeSections[key],
      },
    });
  };

  const hour = new Date().getHours();
  const greeting =
    hour < 12
      ? translate(settings.language, 'greeting_morning')
      : hour < 18
      ? translate(settings.language, 'greeting_afternoon')
      : translate(settings.language, 'greeting_evening');

  const heroArtworkUrl = resolvedTheme.blueOceanActive
    ? resolvedTheme.blueOceanArtworkUrl
    : resolvedTheme.bannerImage;
  const heroPortraitTop =
    resolvedTheme.blueOceanActive && resolvedTheme.blueOceanConfig.artworkVariant === 'lightning';
  const heroOverlayGradient = resolvedTheme.blueOceanActive
    ? resolvedTheme.blueOceanConfig.predominance === 'purple'
      ? 'linear-gradient(95deg, rgba(8,10,24,0.94) 0%, rgba(20,14,48,0.68) 48%, rgba(8,10,24,0.84) 100%)'
      : 'linear-gradient(95deg, rgba(6,9,23,0.94) 0%, rgba(7,26,61,0.64) 48%, rgba(6,9,23,0.84) 100%)'
    : resolvedTheme.isDark
    ? 'linear-gradient(95deg, rgba(10,9,11,0.93) 0%, rgba(10,9,11,0.62) 48%, rgba(10,9,11,0.82) 100%)'
    : 'linear-gradient(95deg, rgba(234,229,218,0.97) 0%, rgba(234,229,218,0.85) 42%, rgba(234,229,218,0.34) 68%, rgba(234,229,218,0.88) 100%)';

  return (
    <div className="flex flex-col gap-5 nm-animate-in">
      {/* Contextual Header Strip + Home Customization */}
      <div className="relative flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />
          <p className="text-xs font-medium truncate" style={{ color: 'var(--nm-text-secondary)' }}>
            <span className="font-semibold" style={{ color: 'var(--nm-text)' }}>
              {greeting}
            </span>{' '}
            ·{' '}
            {library.length === 0 ? (
              'Acervo local vazio · Pronto para importar'
            ) : (
              <>
                {translate(settings.language, 'local_archive_ready')} (
                <span className="font-mono-tabular">
                  {library.length} {library.length === 1 ? 'mídia' : 'mídias'} · {formatBytes(counts.totalBytes)}
                </span>
                )
              </>
            )}
          </p>
          {library.some((m) => m.isSeed) && (
            <button
              type="button"
              onClick={() => void clearDemoLibrary()}
              className="px-2 py-0.5 rounded-md border text-[11px] font-medium flex items-center gap-1 cursor-pointer hover:opacity-85 shrink-0"
              style={{
                borderColor: 'var(--nm-border-subtle)',
                backgroundColor: 'var(--nm-surface)',
                color: 'var(--nm-text-secondary)',
              }}
            >
              <Trash2 className="w-3 h-3" style={{ color: 'var(--nm-accent-bright)' }} />
              Remover exemplos
            </button>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setCustomizeOpen((p) => !p)}
            aria-expanded={customizeOpen}
            className="px-2.5 py-1.5 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
            style={{
              backgroundColor: 'var(--nm-surface)',
              borderColor: customizeOpen ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
              color: 'var(--nm-text)',
            }}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
            {translate(settings.language, 'customize_home')}
          </button>

          {customizeOpen && (
            <div
              role="dialog"
              aria-label="Personalizar seções da tela inicial"
              className="absolute right-0 top-10 z-40 w-60 rounded-xl border p-3 flex flex-col gap-2"
              style={{
                backgroundColor: 'var(--nm-surface-elevated)',
                borderColor: 'var(--nm-border)',
                boxShadow: 'var(--nm-shadow)',
              }}
            >
              <div className="flex items-center gap-1.5 pb-1.5 border-b" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                <LayoutTemplate className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
                <span className="text-xs font-semibold" style={{ color: 'var(--nm-text)' }}>
                  Blocos visíveis no Início
                </span>
              </div>
              {SECTION_LABELS.map((sec) => (
                <label key={sec.key} className="flex items-center justify-between gap-2 text-xs cursor-pointer py-0.5">
                  <span style={{ color: 'var(--nm-text-secondary)' }}>{sec.label}</span>
                  <input
                    type="checkbox"
                    checked={settings.homeSections[sec.key]}
                    onChange={() => toggleHomeSection(sec.key)}
                  />
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Hero Banner */}
      <section
        aria-label="Banner principal"
        className="relative rounded-2xl overflow-hidden border min-h-[192px] sm:min-h-[208px] flex items-center justify-between px-5 sm:px-8 py-5 nm-theme-surface"
        style={{
          borderColor: 'var(--nm-border)',
          background:
            'radial-gradient(circle at 82% 20%, var(--nm-accent-soft), transparent 55%), linear-gradient(125deg, var(--nm-surface) 0%, var(--nm-surface-elevated) 100%)',
          boxShadow: 'var(--nm-glow), var(--nm-shadow-sm)',
        }}
      >
        {heroArtworkUrl && (
          <img
            src={heroArtworkUrl}
            alt={`Arte temática ${resolvedTheme.name}`}
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className={`absolute inset-0 w-full h-full object-cover ${
              resolvedTheme.blueOceanActive
                ? heroPortraitTop
                  ? 'object-[center_28%]'
                  : 'object-[center_32%]'
                : 'object-center'
            } transition-all duration-500`}
            style={
              resolvedTheme.blueOceanActive
                ? { filter: `brightness(${resolvedTheme.blueOceanConfig.brightness}%)` }
                : undefined
            }
          />
        )}
        <div
          className="absolute inset-0"
          style={{
            background: heroArtworkUrl ? heroOverlayGradient : 'transparent',
          }}
        />

        {/* Left Brand Overlay */}
        <div className="relative z-10 max-w-md flex flex-col items-start gap-2.5">
          <p
            className="text-[10.5px] font-semibold uppercase tracking-[0.14em]"
            style={{ color: 'var(--nm-accent-bright)' }}
          >
            {resolvedTheme.name}
          </p>
          <h1 className="font-display text-3xl sm:text-[40px] font-bold tracking-[0.06em] leading-none">
            <span style={{ color: 'var(--nm-text)' }}>NEXUS </span>
            <span style={{ color: resolvedTheme.isDark ? 'var(--nm-accent-bright)' : 'var(--nm-accent-deep)' }}>
              MEDIA
            </span>
          </h1>
          <div className="nm-ornament-rule w-full max-w-[310px]">
            <p className="text-[11px] sm:text-xs font-medium whitespace-nowrap" style={{ color: 'var(--nm-text-secondary)' }}>
              Your Media. Your Space. Your Experience.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => openAddContentModal('files')}
              className="px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-transform active:scale-95 cursor-pointer shadow-sm"
              style={{
                backgroundColor: 'var(--nm-accent)',
                color: 'var(--nm-accent-btn-text)',
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              Adicionar conteúdo
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('musicas')}
              className="px-3.5 py-2 rounded-lg border text-xs font-medium flex items-center gap-1 transition-colors hover:opacity-90 cursor-pointer backdrop-blur-xs"
              style={{
                backgroundColor: 'var(--nm-glass)',
                borderColor: 'var(--nm-border)',
                color: 'var(--nm-text)',
              }}
            >
              {translate(settings.language, 'explore_library')}
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right Quote Overlay */}
        <blockquote
          className="relative z-10 hidden sm:block max-w-[230px] text-right font-display italic text-base lg:text-lg leading-snug"
          style={{ color: 'var(--nm-text)' }}
        >
          {resolvedTheme.quote}
        </blockquote>
      </section>

      {/* Subtle First-Import Celebration Feedback */}
      {firstImportCelebration && (
        <section
          aria-label="Primeiro conteúdo importado"
          className="rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 nm-animate-in"
          style={{
            background: 'linear-gradient(125deg, var(--nm-accent-soft) 0%, var(--nm-surface) 72%)',
            borderColor: 'var(--nm-accent-bright)',
            boxShadow: 'var(--nm-shadow-sm)',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
            >
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold" style={{ color: 'var(--nm-text)' }}>
                Acervo iniciado com sucesso
              </p>
              <p className="text-xs truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                &ldquo;{firstImportCelebration.title}&rdquo; foi salvo localmente e já está pronto para reprodução offline.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const found = library.find((m) => m.id === firstImportCelebration.mediaId) ?? library[0];
                if (found) {
                  if (found.category === 'music' || found.category === 'video') void playItem(found);
                  else setActiveSection(found.category === 'image' ? 'galeria' : 'documentos');
                }
                dismissFirstImportCelebration();
              }}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
            >
              <Play className="w-3.5 h-3.5" fill="currentColor" />
              Ouvir agora
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveSection('audio-lab');
                dismissFirstImportCelebration();
              }}
              className="px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
              style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
            >
              Testar Equalizador
            </button>
            <button
              type="button"
              onClick={dismissFirstImportCelebration}
              aria-label="Dispensar celebração"
              className="p-1.5 rounded-lg cursor-pointer hover:opacity-80"
              style={{ color: 'var(--nm-text-secondary)' }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}

      {/* Storage Health Alert Banner */}
      {storageHealth.tier !== 'ok' && (
        <section
          aria-label="Alerta de armazenamento local"
          className="rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--nm-surface)',
            borderColor: storageHealth.tier === 'critical' ? 'var(--nm-error)' : 'var(--nm-warning)',
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle
              className="w-4 h-4 shrink-0"
              style={{ color: storageHealth.tier === 'critical' ? 'var(--nm-error)' : 'var(--nm-warning)' }}
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold" style={{ color: 'var(--nm-text)' }}>
                {storageHealth.label} ({storageHealth.usagePercent}%)
              </p>
              {storageHealth.recommendation && (
                <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                  {storageHealth.recommendation}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleQuickMetadataBackup()}
              className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
            >
              <Download className="w-3.5 h-3.5" />
              Backup JSON
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('configuracoes')}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
            >
              Gerenciar
            </button>
          </div>
        </section>
      )}

      {/* Dark Romance Onboarding Hero (Only when library is empty) */}
      {showOnboardingEmpty && (
        <section
          aria-label="Boas-vindas NEXUS MEDIA"
          className="rounded-2xl border p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 nm-theme-surface"
          style={{
            background:
              'radial-gradient(circle at 90% 15%, var(--nm-accent-soft), transparent 55%), var(--nm-surface)',
            borderColor: 'var(--nm-border)',
            boxShadow: 'var(--nm-shadow-sm)',
          }}
        >
          <div className="flex items-start gap-5 min-w-0 flex-1">
            {/* Custom Dark Romance Floral + Waveform Emblem */}
            <svg
              viewBox="0 0 112 112"
              className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 hidden sm:block"
              aria-hidden="true"
            >
              <defs>
                <radialGradient id="nm-onboard-halo" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="var(--nm-accent-bright)" stopOpacity="0.34" />
                  <stop offset="100%" stopColor="var(--nm-accent)" stopOpacity="0" />
                </radialGradient>
              </defs>
              <circle cx="56" cy="56" r="52" fill="url(#nm-onboard-halo)" />
              <circle cx="56" cy="56" r="40" fill="none" stroke="var(--nm-border)" strokeWidth="1" strokeDasharray="4 4" />
              <circle cx="56" cy="56" r="28" fill="none" stroke="var(--nm-accent-bright)" strokeWidth="1.2" opacity="0.55" />
              <path
                d="M56 26 C64 34 69 43 69 52 C69 61 63 68 56 68 C49 68 43 61 43 52 C43 43 48 34 56 26 Z"
                fill="var(--nm-accent)"
                opacity="0.88"
              />
              <path
                d="M44 48 C48 41 64 41 68 48 C64 56 48 56 44 48 Z"
                fill="var(--nm-accent-bright)"
                opacity="0.72"
              />
              <path
                d="M20 82 L28 82 L33 74 L39 88 L45 70 L51 85 L56 76 L62 86 L68 72 L74 84 L80 77 L85 82 L92 82"
                fill="none"
                stroke="var(--nm-accent-bright)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>

            <div className="max-w-xl flex flex-col gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em]" style={{ color: 'var(--nm-accent-bright)' }}>
                100% local e privado · Sem conta ou nuvem
              </p>
              <h2 className="font-display text-2xl sm:text-[28px] font-bold leading-tight text-balance" style={{ color: 'var(--nm-text)' }}>
                Sua central multimídia privada começa aqui
              </h2>
              <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--nm-text-secondary)' }}>
                Nenhum arquivo de demonstração é pré-carregado. Adicione suas músicas, vídeos, fotos ou documentos para ativar o player, equalizador DSP, letras sincronizadas e temas exclusivos.
              </p>
              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => openAddContentModal('files')}
                  className="px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer nm-btn-press"
                  style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar arquivos
                </button>
                <button
                  type="button"
                  onClick={() => openAddContentModal('folders')}
                  className="px-4 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer nm-btn-press"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                >
                  <FolderOpen className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
                  Escanear pasta
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSection('configuracoes')}
                  className="px-4 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer nm-btn-press"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                >
                  <Palette className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
                  Ver temas
                </button>
                <button
                  type="button"
                  onClick={() => void populateDemoLibrary()}
                  className="px-4 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer nm-btn-press"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-accent-bright)' }}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Popular biblioteca com exemplos
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Optional 4-Step "Primeiros passos" Checklist */}
      {showPrimeirosPassos && (
        <section
          aria-label="Primeiros passos"
          className="rounded-2xl border p-4 flex flex-col gap-3"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <h2 className="text-xs font-semibold" style={{ color: 'var(--nm-text)' }}>
                Primeiros passos
              </h2>
              <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                {checklist.completedCount}/{checklist.totalCount} concluídos · {checklist.percent}%
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setChecklistCollapsed((c) => !c)}
                aria-expanded={!checklistCollapsed}
                aria-label={checklistCollapsed ? 'Expandir primeiros passos' : 'Recolher primeiros passos'}
                className="p-1 rounded hover:opacity-80 cursor-pointer"
                style={{ color: 'var(--nm-text-secondary)' }}
              >
                {checklistCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ onboardingDismissed: true })}
                className="text-[11px] font-medium hover:underline cursor-pointer"
                style={{ color: 'var(--nm-text-secondary)' }}
              >
                Ocultar
              </button>
            </div>
          </div>

          <div className="w-full h-1 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--nm-slider-track)' }}>
            <div
              className="h-full transition-all duration-300"
              style={{ width: `${Math.max(4, checklist.percent)}%`, backgroundColor: 'var(--nm-accent-bright)' }}
            />
          </div>

          {!checklistCollapsed && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-0.5">
              {checklist.steps.map((step, index) => (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => {
                    if (step.id === 'import') openAddContentModal('files');
                    else if (step.id === 'theme') setActiveSection('configuracoes');
                    else if (step.id === 'eq') setActiveSection('audio-lab');
                    else setActiveSection('playlists');
                  }}
                  className={`rounded-xl border p-3 text-left flex items-start gap-2.5 nm-card-interactive cursor-pointer group ${
                    step.done ? 'nm-step-complete' : ''
                  }`}
                  style={{
                    backgroundColor: step.done ? 'var(--nm-accent-soft)' : 'var(--nm-surface-muted)',
                    borderColor: step.done ? 'var(--nm-border)' : 'var(--nm-border-subtle)',
                  }}
                >
                  <span
                    className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono-tabular font-semibold shrink-0 mt-0.5 transition-colors"
                    style={{
                      backgroundColor: step.done ? 'var(--nm-accent)' : 'var(--nm-surface)',
                      color: step.done ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
                    }}
                  >
                    {step.done ? <Check className="w-3 h-3" /> : index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold leading-snug" style={{ color: 'var(--nm-text)' }}>
                        {step.title}
                      </p>
                      {step.done ? (
                        <span className="text-[10px] font-semibold shrink-0" style={{ color: 'var(--nm-accent-bright)' }}>
                          Concluído
                        </span>
                      ) : (
                        <ChevronRight
                          className="w-3.5 h-3.5 shrink-0 opacity-50 group-hover:translate-x-0.5 transition-transform"
                          style={{ color: 'var(--nm-text-secondary)' }}
                        />
                      )}
                    </div>
                    <p className="text-[11px] leading-snug mt-0.5" style={{ color: 'var(--nm-text-secondary)' }}>
                      {step.description}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {showChecklistCompleteBanner && (
        <section
          aria-label="Primeiros passos concluídos"
          className="rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 nm-step-complete"
          style={{
            background: 'linear-gradient(125deg, var(--nm-accent-soft) 0%, var(--nm-surface) 75%)',
            borderColor: 'var(--nm-border)',
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />
            <p className="text-xs font-medium" style={{ color: 'var(--nm-text)' }}>
              Primeiros passos concluídos (4/4) — seu estúdio multimídia local está pronto.
            </p>
          </div>
          <button
            type="button"
            onClick={() => updateSettings({ onboardingDismissed: true })}
            className="text-[11px] font-semibold hover:underline cursor-pointer"
            style={{ color: 'var(--nm-accent-bright)' }}
          >
            Ocultar aviso
          </button>
        </section>
      )}

      {/* Sua Biblioteca Section (hidden while loading or empty so user never sees six 0-count cards) */}
      {hasLibraryContent && settings.homeSections.stats && (
        <section aria-label={translate(settings.language, 'your_library')} className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setActiveSection('musicas')}
              className="text-sm font-semibold flex items-center gap-1 hover:opacity-80 cursor-pointer"
              style={{ color: 'var(--nm-text)' }}
            >
              {translate(settings.language, 'your_library')}
              <ChevronRight className="w-4 h-4" style={{ color: 'var(--nm-text-secondary)' }} />
            </button>
            <span className="text-[11px] font-mono-tabular hidden sm:inline-flex items-center gap-1" style={{ color: 'var(--nm-text-muted)' }}>
              <HardDrive className="w-3 h-3" />
              {formatBytes(counts.totalBytes)} locais
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {categoryCards.map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setActiveSection(card.id)}
                  className="rounded-xl border p-3 flex flex-col items-center justify-center gap-1.5 text-center nm-card-interactive cursor-pointer"
                  style={{
                    backgroundColor: 'var(--nm-surface)',
                    borderColor: card.isZero ? 'var(--nm-border-subtle)' : 'var(--nm-border)',
                    boxShadow: 'var(--nm-shadow-sm)',
                  }}
                >
                  <div
                    className="w-8 h-8 rounded-full flex items-center justify-center border"
                    style={{
                      backgroundColor: 'var(--nm-surface-muted)',
                      borderColor: 'var(--nm-border-subtle)',
                      color: 'var(--nm-accent-bright)',
                    }}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-semibold whitespace-nowrap" style={{ color: 'var(--nm-text)' }}>
                    {card.label}
                  </span>
                  <span
                    className="text-[11px] font-mono-tabular whitespace-nowrap"
                    style={{ color: card.isZero ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)' }}
                  >
                    {card.sub}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Collections & Memories Quick Strip (only shown once library has content so empty home has breathing room) */}
      {hasLibraryContent && (settings.homeSections.collections || settings.homeSections.memories) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {settings.homeSections.collections && (
            <section
              aria-label="Coleções e Atalhos"
              className="rounded-xl border p-3.5 flex items-center justify-between gap-3 nm-theme-surface"
              style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                  {collections.length > 0
                    ? `Coleções (${collections.length})`
                    : 'Atalhos & Coleções'}
                </p>
                <p className="text-[11px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                  Galeria, Documentos, Conversor WAV & Transferência LAN
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveSection('galeria')}
                  className="px-2.5 py-1 rounded-md border text-[11px] cursor-pointer nm-btn-press"
                  style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                >
                  Galeria
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSection('conversor')}
                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer nm-btn-press"
                  style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                >
                  Conversor
                </button>
              </div>
            </section>
          )}

          {settings.homeSections.memories && (
            <section
              aria-label="Continuar e Memórias"
              className="rounded-xl border p-3.5 flex items-center justify-between gap-3 nm-theme-surface"
              style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                  {currentMedia ? `Continuar: ${currentMedia.title}` : 'Memórias & Armazenamento'}
                </p>
                <p className="text-[11px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                  {history.length > 0
                    ? `${history.length} ${history.length === 1 ? 'reprodução registrada' : 'reproduções registradas'} localmente`
                    : 'Suas sessões de reprodução aparecerão aqui'}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {currentMedia && (
                  <button
                    type="button"
                    onClick={() => void playItem(currentMedia)}
                    className="px-2.5 py-1 rounded-md border text-[11px] cursor-pointer nm-btn-press"
                    style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-accent-bright)' }}
                  >
                    Retomar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveSection('memorias')}
                  className="px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer nm-btn-press"
                  style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                >
                  Memórias
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Recomendações Section (hidden when loading/empty unless user is searching) */}
      {settings.homeSections.recommendations && (hasLibraryContent || Boolean(searchQuery)) && (
        <section aria-label={translate(settings.language, 'recommendations')} className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold" style={{ color: 'var(--nm-text)' }}>
              {searchQuery ? `Resultados para "${searchQuery}"` : translate(settings.language, 'recommendations')}
            </h2>
            <button
              type="button"
              onClick={() => setActiveSection('musicas')}
              className="text-xs font-medium flex items-center gap-0.5 hover:underline cursor-pointer"
              style={{ color: 'var(--nm-accent-bright)' }}
            >
              {translate(settings.language, 'see_more')}
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {libraryLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border overflow-hidden animate-pulse"
                  style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <div className="h-24 w-full" style={{ backgroundColor: 'var(--nm-surface-muted)' }} />
                  <div className="p-2 space-y-1.5">
                    <div className="h-3 rounded w-3/4" style={{ backgroundColor: 'var(--nm-surface-muted)' }} />
                    <div className="h-2.5 rounded w-1/2" style={{ backgroundColor: 'var(--nm-surface-muted)' }} />
                  </div>
                </div>
              ))}
            </div>
          ) : recommendations.length === 0 ? (
            <div
              className="rounded-xl border p-6 text-center flex flex-col items-center gap-2 text-xs"
              style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
            >
              <p>Nenhum item encontrado para &ldquo;{searchQuery}&rdquo;.</p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="px-3 py-1 rounded-md text-[11px] font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                Limpar pesquisa
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {recommendations.map((item) => {
                const active = currentMedia?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void playItem(item)}
                    className="group rounded-xl border overflow-hidden text-left flex flex-col nm-card-interactive cursor-pointer"
                    style={{
                      backgroundColor: 'var(--nm-surface)',
                      borderColor: active ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                      boxShadow: 'var(--nm-shadow-sm)',
                    }}
                  >
                    <div className="relative h-24 w-full overflow-hidden">
                      <MediaArtwork
                        src={item.coverUrl}
                        alt={item.title}
                        kind={item.category}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        iconSize={26}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-75" />
                      <span
                        className="absolute bottom-2 right-2 w-7 h-7 rounded-full flex items-center justify-center shadow-md transition-transform group-hover:scale-110"
                        style={{
                          backgroundColor: 'var(--nm-accent)',
                          color: 'var(--nm-accent-btn-text)',
                        }}
                      >
                        <Play className="w-3.5 h-3.5 ml-0.5" fill="currentColor" />
                      </span>
                      {active && isPlaying && (
                        <span
                          className="absolute top-2 left-2 px-1.5 py-0.5 rounded text-[10px] font-semibold"
                          style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                        >
                          Tocando
                        </span>
                      )}
                    </div>
                    <div className="p-2.5 min-w-0">
                      <p className="text-xs font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                        {item.title}
                      </p>
                      <p className="text-[11px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                        {item.artist} · {item.durationSec > 0 ? formatDuration(item.durationSec) : item.format}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Bottom Dashboard Row */}
      {(settings.homeSections.mediaHub || (hasLibraryContent && settings.homeSections.quickLibrary) || settings.homeSections.appearance) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
          {settings.homeSections.mediaHub && (
            <section
              aria-label="File Manager rápido"
              className={`${
                !hasLibraryContent || !settings.homeSections.quickLibrary
                  ? 'lg:col-span-7 2xl:col-span-7'
                  : 'lg:col-span-6 2xl:col-span-4'
              } rounded-xl border p-4 flex flex-col justify-between gap-3 nm-card-interactive`}
              style={{
                backgroundColor: 'var(--nm-surface)',
                borderColor: 'var(--nm-border)',
                boxShadow: 'var(--nm-shadow-sm)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-xs font-semibold" style={{ color: 'var(--nm-text)' }}>
                    NEXUS FILE MANAGER
                  </h3>
                  <p className="text-[11px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                    Gerencie e receba arquivos locais
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSection('media-hub')}
                  className="text-[11px] font-medium hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                  style={{ color: 'var(--nm-accent-bright)' }}
                >
                  Abrir Hub
                </button>
              </div>

              <div className="grid grid-cols-12 gap-2.5 items-stretch">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setHubDragActive(true);
                  }}
                  onDragLeave={() => setHubDragActive(false)}
                  onDrop={handleDrop}
                  className={`col-span-7 rounded-lg border border-dashed p-3 flex flex-col items-center justify-center text-center gap-1.5 transition-all ${
                    hubDragActive ? 'nm-drop-active' : ''
                  }`}
                  style={{
                    borderColor: hubDragActive ? 'var(--nm-accent-bright)' : 'var(--nm-border)',
                    backgroundColor: hubDragActive ? 'var(--nm-accent-soft)' : 'var(--nm-surface-muted)',
                  }}
                >
                  <input
                    ref={dropInputRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        void importFiles(e.target.files, 'upload');
                        setActiveSection('download-center');
                        e.target.value = '';
                      }
                    }}
                  />
                  <UploadCloud className="w-6 h-6" style={{ color: 'var(--nm-accent-bright)' }} />
                  <p className="text-[11px] font-medium leading-tight" style={{ color: 'var(--nm-text)' }}>
                    Arraste e solte arquivos aqui
                  </p>
                  <button
                    type="button"
                    onClick={() => dropInputRef.current?.click()}
                    className="text-[10px] underline cursor-pointer"
                    style={{ color: 'var(--nm-text-secondary)' }}
                  >
                    ou clique para selecionar
                  </button>
                </div>

                <div
                  className="col-span-5 rounded-lg border p-2.5 flex flex-col items-center justify-between"
                  style={{ borderColor: 'var(--nm-border-subtle)', backgroundColor: 'var(--nm-surface-muted)' }}
                >
                  <span className="text-[10px] font-medium text-center" style={{ color: 'var(--nm-text-secondary)' }}>
                    Espaço Utilizado
                  </span>
                  <div className="relative w-14 h-14 flex items-center justify-center my-1">
                    <svg className="w-14 h-14 -rotate-90" viewBox="0 0 44 44">
                      <circle cx="22" cy="22" r="18" fill="none" stroke="var(--nm-slider-track)" strokeWidth="4" />
                      <circle
                        cx="22"
                        cy="22"
                        r="18"
                        fill="none"
                        stroke="var(--nm-accent-bright)"
                        strokeWidth="4"
                        strokeDasharray={`${(usagePercent / 100) * 113} 113`}
                        strokeLinecap="round"
                      />
                    </svg>
                    <span className="absolute text-[11px] font-mono-tabular font-semibold" style={{ color: 'var(--nm-text)' }}>
                      {usagePercent}%
                    </span>
                  </div>
                  <div className="w-full flex flex-col gap-0.5 text-[10px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                    <span className="truncate text-center mb-0.5">
                      {storageStats.usage !== null && storageStats.quota !== null
                        ? `${formatBytes(storageStats.usage)} / ${formatBytes(storageStats.quota)}`
                        : 'Estimativa indisponível'}
                    </span>
                    {formatDistribution.slice(0, 2).map((d) => (
                      <div key={d.fmt} className="flex justify-between">
                        <span>{d.fmt}</span>
                        <span>{d.pct}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}

          {hasLibraryContent && settings.homeSections.quickLibrary && (
            <section
              aria-label="Biblioteca rápida"
              className="lg:col-span-6 2xl:col-span-5 rounded-xl border p-3.5 flex flex-col gap-2.5 nm-card-interactive"
              style={{
                backgroundColor: 'var(--nm-surface)',
                borderColor: 'var(--nm-border)',
                boxShadow: 'var(--nm-shadow-sm)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold" style={{ color: 'var(--nm-text)' }}>
                  Biblioteca
                </h3>
                <input
                  type="search"
                  value={bottomSearch}
                  onChange={(e) => setBottomSearch(e.target.value)}
                  placeholder="Filtrar..."
                  aria-label="Filtrar biblioteca rápida"
                  className="w-36 px-2.5 py-1 rounded-md border text-[11px] outline-none"
                  style={{
                    backgroundColor: 'var(--nm-surface-muted)',
                    borderColor: 'var(--nm-border-subtle)',
                    color: 'var(--nm-text)',
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-1 pb-0.5">
                {(
                  [
                    { id: 'all', label: 'Todos' },
                    { id: 'music', label: 'Músicas' },
                    { id: 'video', label: 'Vídeos' },
                    { id: 'albums', label: 'Álbuns' },
                    { id: 'artists', label: 'Artistas' },
                  ] as const
                ).map((tab) => {
                  const active = bottomLibTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        if (tab.id === 'albums') setActiveSection('albuns');
                        else if (tab.id === 'artists') setActiveSection('artistas');
                        else setBottomLibTab(tab.id);
                      }}
                      className="px-2 py-1 rounded-md text-[10.5px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--nm-accent)' : 'var(--nm-surface-muted)',
                        color: active ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
                      }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {bottomFilteredItems.length === 0 ? (
                <div
                  className="rounded-lg border p-4 text-center text-[11px] flex flex-col items-center gap-2"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
                >
                  <span>{library.length === 0 ? 'Nenhum arquivo importado ainda.' : 'Nenhum item corresponde ao filtro atual.'}</span>
                  {library.length === 0 && (
                    <button
                      type="button"
                      onClick={() => openAddContentModal('files')}
                      className="px-2.5 py-1 rounded text-[10.5px] font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                    >
                      + Adicionar conteúdo
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {bottomFilteredItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void playItem(item)}
                      className="rounded-lg border overflow-hidden text-left flex flex-col hover:opacity-90 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--nm-surface-muted)',
                        borderColor: 'var(--nm-border-subtle)',
                      }}
                    >
                      <div className="aspect-square w-full overflow-hidden">
                        <MediaArtwork
                          src={item.coverUrl}
                          alt={item.title}
                          kind={item.category}
                          className="w-full h-full object-cover"
                          iconSize={22}
                        />
                      </div>
                      <div className="p-1.5 min-w-0">
                        <p className="text-[11px] font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                          {item.title}
                        </p>
                        <p className="text-[10px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                          {item.artist}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {settings.homeSections.appearance && (
            <section
              aria-label="Aparência e Configurações"
              className={`${
                !hasLibraryContent || !settings.homeSections.quickLibrary
                  ? 'lg:col-span-5 2xl:col-span-5'
                  : 'lg:col-span-12 2xl:col-span-3'
              } rounded-xl border p-4 flex flex-col justify-between gap-2.5 nm-card-interactive`}
              style={{
                backgroundColor: 'var(--nm-surface)',
                borderColor: 'var(--nm-border)',
                boxShadow: 'var(--nm-shadow-sm)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold whitespace-nowrap" style={{ color: 'var(--nm-text)' }}>
                  {translate(settings.language, 'appearance')}
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveSection('configuracoes')}
                  className="text-[11px] font-medium hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                  style={{ color: 'var(--nm-accent-bright)' }}
                >
                  Estúdio de Temas
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(['dark-romance', 'johan-liebert', 'blue-oceano', 'midnight-black'] as const).map((presetId) => {
                  const meta = PRESET_THEME_MAP[presetId];
                  if (!meta) return null;
                  const selected = theme === presetId;
                  return (
                    <button
                      key={presetId}
                      type="button"
                      onClick={() => setTheme(presetId)}
                      className="rounded-lg border overflow-hidden text-left flex flex-col cursor-pointer nm-card-interactive"
                      style={{
                        borderColor: selected ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                        backgroundColor: 'var(--nm-surface-muted)',
                      }}
                    >
                      <div
                        className="relative h-12 w-full overflow-hidden"
                        style={{
                          background: `linear-gradient(135deg, ${meta.bg} 0%, ${meta.surfaceElevated} 55%, ${meta.accent} 125%)`,
                        }}
                      >
                        {meta.bannerImage && (
                          <img
                            src={meta.bannerImage}
                            alt={meta.name}
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                            className="w-full h-full object-cover opacity-80"
                          />
                        )}
                        {selected && (
                          <CheckCircle2
                            className="w-4 h-4 absolute top-1.5 right-1.5 drop-shadow"
                            style={{ color: 'var(--nm-accent-bright)' }}
                          />
                        )}
                      </div>
                      <span className="p-1.5 text-[11px] font-medium truncate" style={{ color: 'var(--nm-text)' }}>
                        {meta.name}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between text-[11px] pt-1.5 border-t" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                <span style={{ color: 'var(--nm-text-secondary)' }}>Continuar de onde parou</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.resumeOnStartup}
                  aria-label="Continuar de onde parou"
                  onClick={() => updateSettings({ resumeOnStartup: !settings.resumeOnStartup })}
                  className="w-8 h-4 rounded-full p-0.5 flex items-center cursor-pointer"
                  style={{
                    backgroundColor: settings.resumeOnStartup ? 'var(--nm-accent)' : 'var(--nm-slider-track)',
                    justifyContent: settings.resumeOnStartup ? 'flex-end' : 'flex-start',
                  }}
                >
                  <span className="w-3 h-3 rounded-full bg-white block" />
                </button>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
