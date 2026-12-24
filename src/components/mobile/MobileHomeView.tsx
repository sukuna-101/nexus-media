import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  MoreVertical,
  Palette,
  Play,
  Plus,
  RefreshCw,
  Shuffle,
  Sliders,
  Sparkles,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { MediaArtwork } from '../NeutralCover';
import { useNexus } from '../../context/NexusContext';
import { MediaItem, MusicSubTab, NavSection, Playlist } from '../../types/media';
import {
  buildMobileForYouDigest,
  MobileAlbumGroup,
  MobileArtistGroup,
  MobileSurfacePalette,
} from '../../utils/mobileMusicData';
import { computeOnboardingChecklist, computeStorageHealth } from '../../utils/onboardingAndUx';
import { PRESET_THEME_MAP } from '../../utils/themes';

interface MobileHomeViewProps {
  visibleMusic: MediaItem[];
  palette: MobileSurfacePalette;
  onNavigateTab: (tab: MusicSubTab) => void;
  onOpenAlbum: (album: MobileAlbumGroup) => void;
  onOpenArtist: (artist: MobileArtistGroup) => void;
  onOpenPlaylist: (playlist: Playlist) => void;
  onOpenSmartCollection: (title: string, items: MediaItem[]) => void;
  onOpenThemes: () => void;
  onOpenEqSheet: () => void;
  onOpenTool: (section: NavSection) => void;
}

export const MobileHomeView: React.FC<MobileHomeViewProps> = ({
  visibleMusic,
  palette,
  onNavigateTab,
  onOpenAlbum,
  onOpenArtist,
  onOpenPlaylist,
  onOpenSmartCollection,
  onOpenThemes,
  onOpenEqSheet,
  onOpenTool,
}) => {
  const {
    theme,
    setTheme,
    resolvedTheme,
    library,
    libraryLoading,
    history,
    playlists,
    settings,
    updateSettings,
    storageStats,
    firstImportCelebration,
    dismissFirstImportCelebration,
    populateDemoLibrary,
    clearDemoLibrary,
    playItem,
    openAddContentModal,
    openPreviewModal,
  } = useNexus();

  const [checklistCollapsed, setChecklistCollapsed] = useState(false);

  const digest = useMemo(
    () => buildMobileForYouDigest(visibleMusic, history),
    [history, visibleMusic]
  );

  const storageHealth = useMemo(
    () => computeStorageHealth(storageStats.usage, storageStats.quota, settings.customStorageQuotaMb),
    [settings.customStorageQuotaMb, storageStats.quota, storageStats.usage]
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

  const showEmptyOnboarding = !libraryLoading && library.length === 0;
  const showPrimeirosPassos = !settings.onboardingDismissed && (library.length === 0 || !checklist.allDone);
  const showChecklistCompleteBanner = !settings.onboardingDismissed && checklist.allDone && library.length > 0;

  const playOrder = (items: MediaItem[]) => {
    if (items.length === 0) return;
    void playItem(items[0], items);
  };

  const playShuffled = (items: MediaItem[]) => {
    if (items.length === 0) return;
    const shuffled = [...items].sort(() => Math.random() - 0.5);
    void playItem(shuffled[0], shuffled);
  };

  const gojoPortraitFocus = resolvedTheme.blueOceanConfig.artworkVariant === 'lightning';

  const heroArtworkUrl = resolvedTheme.blueOceanActive
    ? resolvedTheme.blueOceanArtworkUrl
    : resolvedTheme.bannerImage;

  return (
    <div className="flex flex-col gap-5 pt-2 pb-4 nm-animate-in">
      {/* Theme-Aware Atmospheric Header (Populated Music View or BLUE — OCEANO) */}
      {!showEmptyOnboarding && (visibleMusic.length > 0 || resolvedTheme.blueOceanActive) && (
        <section
          aria-label={`Atmosfera ${resolvedTheme.name}`}
          className="relative rounded-2xl overflow-hidden min-h-[132px] p-4 flex flex-col justify-end border nm-theme-surface"
          style={{
            borderColor: palette.borderSubtle,
            background: `radial-gradient(ellipse 90% 70% at 85% 15%, ${palette.accentSoft}, transparent 68%), ${palette.surface}`,
          }}
        >
          {heroArtworkUrl && (
            <img
              src={heroArtworkUrl}
              alt={resolvedTheme.name}
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
              className={`absolute inset-0 w-full h-full object-cover ${
                resolvedTheme.blueOceanActive
                  ? gojoPortraitFocus
                    ? 'object-[center_28%]'
                    : 'object-[center_32%]'
                  : 'object-center opacity-55'
              }`}
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background: resolvedTheme.blueOceanActive
                ? 'linear-gradient(125deg, rgba(6,10,24,0.92) 0%, rgba(15,23,54,0.68) 55%, rgba(76,29,149,0.52) 100%)'
                : resolvedTheme.isDark
                ? 'linear-gradient(125deg, rgba(10,9,11,0.93) 0%, rgba(18,14,18,0.72) 55%, rgba(10,9,11,0.88) 100%)'
                : 'linear-gradient(125deg, rgba(234,229,218,0.94) 0%, rgba(234,229,218,0.76) 55%, rgba(234,229,218,0.9) 100%)',
            }}
          />
          <div className="relative z-10 flex items-end justify-between gap-3">
            <div className="flex flex-col gap-1 min-w-0">
              <span
                className="text-[10px] font-bold uppercase tracking-[0.16em]"
                style={{ color: resolvedTheme.blueOceanActive ? '#7DD3FC' : palette.accent }}
              >
                {resolvedTheme.name}
              </span>
              <h2
                className="font-display text-lg font-bold leading-snug"
                style={{ color: resolvedTheme.blueOceanActive ? '#FFFFFF' : palette.text }}
              >
                Sua central multimídia sem limites
              </h2>
              <p
                className="text-[11px] font-mono-tabular"
                style={{ color: resolvedTheme.blueOceanActive ? 'rgba(226,232,240,0.85)' : palette.textSecondary }}
              >
                {visibleMusic.length > 0
                  ? `${visibleMusic.length} ${visibleMusic.length === 1 ? 'faixa local offline' : 'faixas locais offline'}`
                  : 'Biblioteca vazia — adicione suas faixas ou pastas locais.'}
              </p>
            </div>
            {visibleMusic.length > 0 && (
              <button
                type="button"
                onClick={onOpenEqSheet}
                aria-label="Abrir Equalizador DSP"
                className="min-h-[38px] px-3 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer nm-btn-press backdrop-blur-xs"
                style={{
                  backgroundColor: resolvedTheme.blueOceanActive ? 'rgba(255,255,255,0.14)' : palette.surfaceElevated,
                  border: `1px solid ${resolvedTheme.blueOceanActive ? 'rgba(255,255,255,0.22)' : palette.borderSubtle}`,
                  color: resolvedTheme.blueOceanActive ? '#FFFFFF' : palette.text,
                }}
              >
                <Sliders className="w-3.5 h-3.5" style={{ color: resolvedTheme.blueOceanActive ? '#7DD3FC' : palette.accent }} />
                <span>EQ DSP</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* First-Import Celebration Banner */}
      {firstImportCelebration && (
        <section
          aria-label="Primeiro conteúdo importado"
          className="rounded-2xl p-4 flex flex-col gap-3 nm-animate-in"
          style={{
            background: `linear-gradient(135deg, ${palette.accentSoft} 0%, ${palette.surface} 80%)`,
            border: `1px solid ${palette.accent}`,
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: palette.accent, color: palette.accentTextOnPrimary }}
              >
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold leading-tight" style={{ color: palette.text }}>
                  Acervo iniciado
                </p>
                <p className="text-xs truncate mt-0.5" style={{ color: palette.textSecondary }}>
                  &ldquo;{firstImportCelebration.title}&rdquo; salvo localmente.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissFirstImportCelebration}
              aria-label="Dispensar celebração"
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full cursor-pointer"
              style={{ color: palette.textSecondary }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const found = library.find((m) => m.id === firstImportCelebration.mediaId) ?? library[0];
                if (found && (found.category === 'music' || found.category === 'video')) {
                  void playItem(found);
                } else if (found) {
                  onOpenTool(found.category === 'image' ? 'galeria' : 'documentos');
                }
                dismissFirstImportCelebration();
              }}
              className="min-h-[40px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: palette.accent, color: palette.accentTextOnPrimary }}
            >
              <Play className="w-3.5 h-3.5" fill="currentColor" />
              Ouvir agora
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenEqSheet();
                dismissFirstImportCelebration();
              }}
              className="min-h-[40px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: palette.surfaceElevated, color: palette.text }}
            >
              Testar Equalizador
            </button>
          </div>
        </section>
      )}

      {/* Storage Health Alert */}
      {storageHealth.tier !== 'ok' && (
        <section
          aria-label="Alerta de armazenamento"
          className="rounded-2xl p-3.5 flex items-center justify-between gap-2.5"
          style={{
            backgroundColor: palette.surface,
            border: `1px solid ${storageHealth.tier === 'critical' ? '#FB7185' : '#F59E0B'}`,
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle
              className="w-4 h-4 shrink-0"
              style={{ color: storageHealth.tier === 'critical' ? '#FB7185' : '#F59E0B' }}
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold truncate" style={{ color: palette.text }}>
                {storageHealth.label} ({storageHealth.usagePercent}%)
              </p>
              {storageHealth.recommendation && (
                <p className="text-[11px] line-clamp-2" style={{ color: palette.textSecondary }}>
                  {storageHealth.recommendation}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenTool('configuracoes')}
            className="min-h-[38px] px-3 rounded-lg text-xs font-semibold shrink-0 cursor-pointer"
            style={{ backgroundColor: palette.accent, color: palette.accentTextOnPrimary }}
          >
            Gerenciar
          </button>
        </section>
      )}

      {/* Dark Romance Onboarding Hero (100% Empty Library) */}
      {showEmptyOnboarding ? (
        <section
          aria-label="Boas-vindas NEXUS MEDIA"
          className="rounded-2xl p-5 flex flex-col items-center text-center gap-3 nm-theme-surface"
          style={{
            background: `radial-gradient(ellipse 90% 60% at 50% 0%, ${palette.accentSoft}, transparent 70%), ${palette.surface}`,
            border: `1px solid ${palette.borderSubtle}`,
          }}
        >
          <svg viewBox="0 0 112 112" className="w-16 h-16 shrink-0" aria-hidden="true">
            <circle cx="56" cy="56" r="42" fill="none" stroke={palette.borderSubtle} strokeWidth="1" strokeDasharray="4 4" />
            <circle cx="56" cy="56" r="28" fill="none" stroke={palette.accent} strokeWidth="1.2" opacity="0.55" />
            <path
              d="M56 26 C64 34 69 43 69 52 C69 61 63 68 56 68 C49 68 43 61 43 52 C43 43 48 34 56 26 Z"
              fill={palette.accent}
              opacity="0.88"
            />
            <path
              d="M20 82 L28 82 L33 74 L39 88 L45 70 L51 85 L56 76 L62 86 L68 72 L74 84 L80 77 L85 82 L92 82"
              fill="none"
              stroke={palette.accent}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>

          <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em]" style={{ color: palette.accent }}>
            100% local e privado · Sem nuvem
          </p>
          <h2 className="font-display text-xl font-bold leading-snug" style={{ color: palette.text }}>
            Sua central multimídia começa aqui
          </h2>
          <p className="text-xs leading-relaxed max-w-sm" style={{ color: palette.textSecondary }}>
            Adicione músicas, vídeos, fotos ou documentos do aparelho para ativar o player offline, equalizador DSP e temas exclusivos.
          </p>

          <div className="grid grid-cols-2 gap-2 pt-1 w-full">
            <button
              type="button"
              onClick={() => openAddContentModal('files')}
              className="col-span-2 min-h-[46px] px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer nm-btn-press"
              style={{ backgroundColor: palette.accent, color: palette.accentTextOnPrimary }}
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Adicionar arquivos</span>
            </button>
            <button
              type="button"
              onClick={() => openAddContentModal('folders')}
              className="min-h-[42px] px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer nm-btn-press"
              style={{ backgroundColor: palette.surfaceElevated, color: palette.text }}
            >
              <FolderOpen className="w-4 h-4 shrink-0" style={{ color: palette.accent }} />
              <span>Escanear pasta</span>
            </button>
            <button
              type="button"
              onClick={onOpenThemes}
              className="min-h-[42px] px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer nm-btn-press"
              style={{ backgroundColor: palette.surfaceElevated, color: palette.text }}
            >
              <Palette className="w-4 h-4 shrink-0" style={{ color: palette.accent }} />
              <span>Ver temas</span>
            </button>
            <button
              type="button"
              onClick={() => void populateDemoLibrary()}
              className="col-span-2 min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer nm-btn-press"
              style={{
                backgroundColor: palette.surfaceElevated,
                border: `1px solid ${palette.borderSubtle}`,
                color: palette.accent,
              }}
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>Carregar exemplos de áudio</span>
            </button>
          </div>
        </section>
      ) : (
        visibleMusic.length === 0 && (
          <section
            className="rounded-2xl p-4 flex items-center justify-between gap-3"
            style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
          >
            <div className="min-w-0">
              <p className="text-sm font-bold" style={{ color: palette.text }}>
                Nenhuma música adicionada
              </p>
              <p className="text-xs mt-0.5" style={{ color: palette.textSecondary }}>
                Você já possui outros arquivos no acervo. Adicione músicas MP3, FLAC ou WAV para ouvir aqui.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openAddContentModal('files')}
              className="min-h-[44px] px-3.5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer"
              style={{ backgroundColor: palette.accent, color: palette.accentTextOnPrimary }}
            >
              Adicionar
            </button>
          </section>
        )
      )}

      {library.some((m) => m.isSeed) && (
        <div
          className="rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
          style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
        >
          <span className="truncate" style={{ color: palette.textSecondary }}>
            Exemplos de demonstração ativos na biblioteca
          </span>
          <button
            type="button"
            onClick={() => void clearDemoLibrary()}
            className="min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
            style={{ backgroundColor: palette.surfaceElevated, color: palette.accent }}
          >
            <Trash2 className="w-3.5 h-3.5" />
            Remover exemplos
          </button>
        </div>
      )}

      {/* Optional 4-Step "Primeiros passos" Checklist */}
      {showPrimeirosPassos && (
        <section
          aria-label="Primeiros passos"
          className="rounded-2xl p-4 flex flex-col gap-3"
          style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-xs font-bold" style={{ color: palette.text }}>
                Primeiros passos
              </h2>
              <span className="text-[11px] font-mono-tabular" style={{ color: palette.textSecondary }}>
                {checklist.completedCount}/{checklist.totalCount}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setChecklistCollapsed((c) => !c)}
                aria-expanded={!checklistCollapsed}
                aria-label={checklistCollapsed ? 'Expandir passos' : 'Recolher passos'}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg cursor-pointer"
                style={{ color: palette.textSecondary }}
              >
                {checklistCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ onboardingDismissed: true })}
                className="text-[11px] font-medium px-2 py-1 cursor-pointer"
                style={{ color: palette.textSecondary }}
              >
                Ocultar
              </button>
            </div>
          </div>

          <div className="w-full h-1 rounded-full overflow-hidden" style={{ backgroundColor: palette.surfaceElevated }}>
            <div
              className="h-full transition-all duration-300"
              style={{ width: `${Math.max(5, checklist.percent)}%`, backgroundColor: palette.accent }}
            />
          </div>

          {!checklistCollapsed && (
            <div className="grid grid-cols-1 gap-2">
              {checklist.steps.map((step, idx) => (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => {
                    if (step.id === 'import') openAddContentModal('files');
                    else if (step.id === 'theme') onOpenThemes();
                    else if (step.id === 'eq') onOpenEqSheet();
                    else onNavigateTab('playlists');
                  }}
                  className={`min-h-[48px] rounded-xl px-3 py-2.5 text-left flex items-center gap-3 cursor-pointer ${
                    step.done ? 'nm-step-complete' : ''
                  }`}
                  style={{
                    backgroundColor: step.done ? palette.accentSoft : palette.surfaceElevated,
                  }}
                >
                  <span
                    className="w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-mono-tabular font-bold shrink-0"
                    style={{
                      backgroundColor: step.done ? palette.accent : palette.surface,
                      color: step.done ? palette.accentTextOnPrimary : palette.textSecondary,
                    }}
                  >
                    {step.done ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold leading-snug" style={{ color: palette.text }}>
                      {step.title}
                    </p>
                    <p className="text-[11px] leading-snug mt-0.5" style={{ color: palette.textSecondary }}>
                      {step.description}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 shrink-0" style={{ color: palette.textMuted }} />
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {showChecklistCompleteBanner && (
        <section
          aria-label="Primeiros passos concluídos"
          className="rounded-2xl p-3.5 flex items-center justify-between gap-2.5 nm-step-complete"
          style={{
            background: `linear-gradient(125deg, ${palette.accentSoft} 0%, ${palette.surface} 80%)`,
            border: `1px solid ${palette.borderSubtle}`,
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Check className="w-4 h-4 shrink-0" style={{ color: palette.accent }} />
            <p className="text-xs font-semibold truncate" style={{ color: palette.text }}>
              4/4 concluídos — estúdio local pronto!
            </p>
          </div>
          <button
            type="button"
            onClick={() => updateSettings({ onboardingDismissed: true })}
            className="min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer shrink-0"
            style={{ color: palette.accent }}
          >
            Ocultar
          </button>
        </section>
      )}

      {/* Quick Mobile Multimídia & Tools Row */}
      <section aria-label="Acesso rápido multimídia" className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider" style={{ color: palette.textSecondary }}>
            Central multimídia
          </h2>
        </div>
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {[
            { id: 'eq' as const, label: 'Equalizador', icon: Sliders, action: onOpenEqSheet },
            { id: 'galeria' as const, label: 'Galeria', icon: ImageIcon, action: () => onOpenTool('galeria') },
            { id: 'videos' as const, label: 'Vídeos', icon: Film, action: () => onOpenTool('videos') },
            { id: 'documentos' as const, label: 'Documentos', icon: FileText, action: () => onOpenTool('documentos') },
            { id: 'conversor' as const, label: 'Conversor', icon: RefreshCw, action: () => onOpenTool('conversor') },
            { id: 'transferencia' as const, label: 'LAN Wi-Fi', icon: Wifi, action: () => onOpenTool('transferencia') },
          ].map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={tool.action}
                className="min-h-[44px] px-3.5 rounded-xl flex items-center gap-2 text-xs font-semibold shrink-0 cursor-pointer active:scale-95 transition-transform"
                style={{
                  backgroundColor: palette.surface,
                  border: `1px solid ${palette.borderSubtle}`,
                  color: palette.text,
                }}
              >
                <Icon className="w-4 h-4 shrink-0" style={{ color: palette.accent }} />
                <span>{tool.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Mobile Theme Discovery Strip */}
      <section aria-label="Temas & Atmosfera" className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider" style={{ color: palette.textSecondary }}>
            Temas & Atmosfera
          </h2>
          <button
            type="button"
            onClick={onOpenThemes}
            className="text-xs font-semibold flex items-center gap-0.5 cursor-pointer"
            style={{ color: palette.accent }}
          >
            Personalizar
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar pb-1">
          {(['dark-romance', 'johan-liebert', 'blue-oceano', 'midnight-black'] as const).map((presetId) => {
            const meta = PRESET_THEME_MAP[presetId];
            if (!meta) return null;
            const selected = theme === presetId;
            const moodLabel =
              presetId === 'dark-romance'
                ? 'Carmim gótico'
                : presetId === 'johan-liebert'
                ? 'Claro editorial'
                : presetId === 'blue-oceano'
                ? 'Azul & violeta'
                : 'OLED profundo';
            return (
              <button
                key={presetId}
                type="button"
                onClick={() => setTheme(presetId)}
                className="w-[132px] shrink-0 rounded-xl overflow-hidden text-left flex flex-col cursor-pointer nm-card-interactive"
                style={{
                  backgroundColor: palette.surface,
                  border: `1px solid ${selected ? palette.accent : palette.borderSubtle}`,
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
                    <span
                      className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center nm-step-complete"
                      style={{ backgroundColor: palette.accent, color: palette.accentTextOnPrimary }}
                    >
                      <Check className="w-3 h-3" />
                    </span>
                  )}
                </div>
                <div className="px-2.5 py-2 min-w-0">
                  <span className="text-[11px] font-semibold truncate block" style={{ color: palette.text }}>
                    {meta.name}
                  </span>
                  <span className="text-[10px] truncate block mt-0.5" style={{ color: palette.textMuted }}>
                    {moodLabel}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 1. Reproduzidos recentemente (Horizontal Square Cards) */}
      {(digest.recentlyPlayed.length > 0 || visibleMusic.length > 0) && (
        <section aria-label="Reproduzidos recentemente" className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => onNavigateTab('faixas')}
            className="flex items-center gap-1 text-left cursor-pointer w-fit"
          >
            <h2 className="text-base font-bold" style={{ color: palette.text }}>
              Reproduzidos recentemente
            </h2>
            <ChevronRight className="w-4 h-4" style={{ color: palette.textSecondary }} />
          </button>

          <div className="flex items-start gap-3 overflow-x-auto no-scrollbar pb-1">
            {(digest.recentlyPlayed.length > 0 ? digest.recentlyPlayed : visibleMusic.slice(0, 6)).map((track) => (
              <button
                key={track.id}
                type="button"
                onClick={() => void playItem(track, visibleMusic)}
                className="w-[116px] shrink-0 text-left flex flex-col gap-1.5 cursor-pointer active:scale-[0.98] transition-transform"
              >
                <div className="relative w-[116px] h-[116px] rounded-xl overflow-hidden">
                  <MediaArtwork
                    src={track.coverUrl}
                    alt={track.title}
                    kind="music"
                    iconSize={28}
                    className="w-full h-full object-cover"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute bottom-2 right-2 w-7 h-7 rounded-full bg-black/65 text-white flex items-center justify-center backdrop-blur-xs"
                  >
                    <Play className="w-3.5 h-3.5 ml-0.5" fill="currentColor" />
                  </span>
                </div>
                <p className="text-xs font-semibold truncate" style={{ color: palette.text }}>
                  {track.title}
                </p>
                <p className="text-[11px] truncate" style={{ color: palette.textSecondary }}>
                  {track.artist}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 2. Quick Shuffle + Play Action Row */}
      {visibleMusic.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => playShuffled(visibleMusic)}
            className="min-h-[44px] rounded-full px-4 flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer active:scale-[0.98] transition-transform"
            style={{ backgroundColor: palette.surfaceElevated, color: palette.text }}
          >
            <Shuffle className="w-4 h-4" />
            Aleatório
          </button>
          <button
            type="button"
            onClick={() => playOrder(visibleMusic)}
            className="min-h-[44px] rounded-full px-4 flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer active:scale-[0.98] transition-transform"
            style={{ backgroundColor: palette.primaryButtonBg, color: palette.primaryButtonText }}
          >
            <Play className="w-4 h-4" fill="currentColor" />
            Reproduzir
          </button>
        </div>
      )}

      {/* 3. Resumo musical (Real monthly top 3 card matching video 00:08) */}
      {digest.monthlyDigest && (
        <section aria-label="Resumo musical" className="flex flex-col gap-2.5">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold" style={{ color: palette.text }}>
              Resumo musical
            </h2>
            <span className="text-[11px] font-semibold" style={{ color: palette.accent }}>
              Recente
            </span>
          </div>

          <div
            className="rounded-2xl p-4 flex flex-col gap-3"
            style={{
              background: resolvedTheme.blueOceanActive
                ? 'linear-gradient(135deg, #0B193D 0%, #2563EB 52%, #7C3AED 100%)'
                : resolvedTheme.isDark
                ? 'linear-gradient(135deg, var(--nm-surface-elevated) 0%, var(--nm-accent-deep) 55%, var(--nm-accent) 100%)'
                : 'linear-gradient(135deg, #44403C 0%, var(--nm-accent-deep) 100%)',
              color: '#FFFFFF',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-lg font-extrabold tracking-wide">
                {digest.monthlyDigest.monthLabel}
              </span>
              <button
                type="button"
                aria-label="Reproduzir resumo musical"
                onClick={() => playOrder(digest.monthlyDigest!.topTracks)}
                className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
              >
                <Play className="w-4 h-4 ml-0.5" fill="currentColor" />
              </button>
            </div>

            <div className="flex flex-col gap-2">
              {digest.monthlyDigest.topTracks.map((track, idx) => (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => void playItem(track, digest.monthlyDigest!.topTracks)}
                  className="flex items-center gap-2.5 text-left cursor-pointer"
                >
                  <span className="w-4 text-xs font-bold tabular-nums opacity-85">{idx + 1}</span>
                  <MediaArtwork
                    src={track.coverUrl}
                    alt={track.title}
                    kind="music"
                    iconSize={16}
                    className="w-9 h-9 rounded-md object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate text-white">{track.title}</p>
                    <p className="text-[11px] truncate text-white/75">{track.artist}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 4. As melhores para você (Tall highlight cards matching video 00:10) */}
      {digest.bestForYouCards.length > 0 && (
        <section aria-label="As melhores para você" className="flex flex-col gap-2.5">
          <div>
            <h2 className="text-base font-bold" style={{ color: palette.text }}>
              As melhores para você
            </h2>
            <p className="text-xs" style={{ color: palette.textSecondary }}>
              As músicas que você sempre volta a ouvir
            </p>
          </div>

          <div className="flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-1">
            {digest.bestForYouCards.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => playOrder(card.tracks)}
                className="relative w-[138px] h-[168px] rounded-2xl overflow-hidden shrink-0 text-left flex flex-col justify-end p-3 cursor-pointer active:scale-[0.98] transition-transform"
              >
                <MediaArtwork
                  src={card.cover}
                  alt={card.title}
                  kind="album"
                  iconSize={32}
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-black/15"
                />
                <div className="relative z-10">
                  <p className="text-[10px] font-medium text-white/75">{card.kicker}</p>
                  <p className="text-sm font-bold text-white truncate">{card.title}</p>
                  <p className="text-[11px] text-white/75 truncate">{card.subtitle}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 5. Adicionadas recentemente (Compact track rows) */}
      {digest.recentlyAdded.length > 0 && (
        <section aria-label="Adicionadas recentemente" className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => onNavigateTab('faixas')}
            className="flex items-center gap-1 text-left cursor-pointer w-fit"
          >
            <h2 className="text-base font-bold" style={{ color: palette.text }}>
              Adicionadas recentemente
            </h2>
            <ChevronRight className="w-4 h-4" style={{ color: palette.textSecondary }} />
          </button>

          <div className="flex flex-col gap-1">
            {digest.recentlyAdded.slice(0, 4).map((track) => (
              <div key={track.id} className="flex items-center justify-between gap-2.5 py-1.5">
                <button
                  type="button"
                  onClick={() => void playItem(track, digest.recentlyAdded)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <MediaArtwork
                    src={track.coverUrl}
                    alt={track.title}
                    kind="music"
                    iconSize={18}
                    className="w-11 h-11 rounded-lg object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate" style={{ color: palette.text }}>
                      {track.title}
                    </p>
                    <p className="text-xs truncate" style={{ color: palette.textSecondary }}>
                      {track.artist}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`Detalhes de ${track.title}`}
                  onClick={() => openPreviewModal(track)}
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full cursor-pointer"
                  style={{ color: palette.textSecondary }}
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 6. Playlists que você ama */}
      {playlists.length > 0 && (
        <section aria-label="Playlists que você ama" className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => onNavigateTab('playlists')}
            className="flex items-center gap-1 text-left cursor-pointer w-fit"
          >
            <h2 className="text-base font-bold" style={{ color: palette.text }}>
              Playlists que você ama
            </h2>
            <ChevronRight className="w-4 h-4" style={{ color: palette.textSecondary }} />
          </button>

          <div className="flex flex-col gap-1.5">
            {playlists.slice(0, 4).map((pl) => {
              const firstTrack = visibleMusic.find((m) => pl.trackIds.includes(m.id));
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => onOpenPlaylist(pl)}
                  className="flex items-center gap-3 py-1.5 text-left cursor-pointer"
                >
                  <MediaArtwork
                    src={pl.coverUrl || firstTrack?.coverUrl}
                    alt={pl.name}
                    kind="playlist"
                    iconSize={20}
                    className="w-12 h-12 rounded-lg object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold truncate" style={{ color: palette.text }}>
                      {pl.name}
                    </p>
                    <p className="text-xs tabular-nums" style={{ color: palette.textSecondary }}>
                      {pl.trackIds.length} música(s)
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 7. Álbuns que você ama */}
      {digest.featuredAlbums.length > 0 && (
        <section aria-label="Álbuns em destaque" className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => onNavigateTab('albuns')}
            className="flex items-center gap-1 text-left cursor-pointer w-fit"
          >
            <h2 className="text-base font-bold" style={{ color: palette.text }}>
              Álbuns em destaque
            </h2>
            <ChevronRight className="w-4 h-4" style={{ color: palette.textSecondary }} />
          </button>

          <div className="flex items-start gap-3 overflow-x-auto no-scrollbar pb-1">
            {digest.featuredAlbums.map((alb) => (
              <button
                key={alb.key}
                type="button"
                onClick={() => onOpenAlbum(alb)}
                className="w-[116px] shrink-0 text-left flex flex-col gap-1.5 cursor-pointer"
              >
                <MediaArtwork
                  src={alb.cover}
                  alt={alb.album}
                  kind="album"
                  iconSize={28}
                  className="w-[116px] h-[116px] rounded-xl object-cover"
                />
                <p className="text-xs font-semibold truncate" style={{ color: palette.text }}>
                  {alb.album}
                </p>
                <p className="text-[11px] truncate" style={{ color: palette.textSecondary }}>
                  {alb.artist}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 8. Explore sua biblioteca (Gradient Mix Cards matching video 00:12) */}
      {visibleMusic.length > 0 && (
        <section aria-label="Explore sua biblioteca" className="flex flex-col gap-2.5">
          <div>
            <h2 className="text-base font-bold" style={{ color: palette.text }}>
              Explore sua biblioteca
            </h2>
            <p className="text-xs" style={{ color: palette.textSecondary }}>
              Mixes locais da sua coleção
            </p>
          </div>

          <div className="flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-1">
            {digest.exploreMixes.map((mix) => (
              <button
                key={mix.id}
                type="button"
                disabled={mix.count === 0}
                onClick={() => onOpenSmartCollection(mix.title, mix.tracks)}
                className="relative w-[132px] h-[152px] rounded-2xl p-3 shrink-0 text-left flex flex-col justify-between text-white cursor-pointer disabled:opacity-45 active:scale-[0.98] transition-transform"
                style={{ background: mix.gradient }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold tabular-nums text-white/85">
                    {mix.count} músicas
                  </span>
                  <span className="w-7 h-7 rounded-full bg-white/25 flex items-center justify-center">
                    <Play className="w-3.5 h-3.5 ml-0.5" fill="currentColor" />
                  </span>
                </div>
                <div>
                  <p className="text-sm font-bold leading-tight">{mix.title}</p>
                  <p className="text-[11px] text-white/75 truncate mt-1">{mix.subtitle}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 9. Artistas que você ama (Circular Avatars matching video 00:12) */}
      {digest.favoriteArtists.length > 0 && (
        <section aria-label="Artistas que você ama" className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => onNavigateTab('artistas')}
            className="flex items-center gap-1 text-left cursor-pointer w-fit"
          >
            <h2 className="text-base font-bold" style={{ color: palette.text }}>
              Artistas que você ama
            </h2>
            <ChevronRight className="w-4 h-4" style={{ color: palette.textSecondary }} />
          </button>

          <div className="flex items-start gap-4 overflow-x-auto no-scrollbar pb-1">
            {digest.favoriteArtists.map((art, idx) => {
              const circleColors = ['#2E7D32', '#3949AB', '#6A1B9A', '#00695C', '#AD1457'];
              const bg = circleColors[idx % circleColors.length];
              return (
                <button
                  key={art.artist}
                  type="button"
                  onClick={() => onOpenArtist(art)}
                  className="w-[82px] shrink-0 flex flex-col items-center gap-1.5 cursor-pointer"
                >
                  <div
                    className="relative w-[74px] h-[74px] rounded-full flex items-center justify-center overflow-hidden text-white text-xl font-bold"
                    style={{ backgroundColor: bg }}
                  >
                    {art.cover ? (
                      <img
                        src={art.cover}
                        alt={art.artist}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span>{art.artist.charAt(0).toUpperCase()}</span>
                    )}
                    <span
                      aria-hidden="true"
                      className="absolute bottom-1 right-1 w-6 h-6 rounded-full bg-black/65 text-white flex items-center justify-center"
                    >
                      <Play className="w-3 h-3 ml-0.5" fill="currentColor" />
                    </span>
                  </div>
                  <p className="text-xs font-medium truncate w-full text-center" style={{ color: palette.text }}>
                    {art.artist}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
