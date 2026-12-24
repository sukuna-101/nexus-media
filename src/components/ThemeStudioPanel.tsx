import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Disc,
  Download,
  ListMusic,
  Monitor,
  Music,
  Palette,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
  SunMoon,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import {
  AutoThemeStrategy,
  CustomThemeDefinition,
  ThemeBorderRadius,
  ThemeCardStyle,
  ThemeFontProfile,
  ThemeLibraryBackdrop,
  ThemePlayerStyle,
} from '../types/media';
import {
  BLUE_OCEAN_ASSETS,
  decodeThemeShareCode,
  encodeThemeShareCode,
  getContrastRatio,
  pickAccessibleButtonText,
  PRESET_THEMES,
} from '../utils/themes';

export const ThemeStudioPanel: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const {
    theme,
    setTheme,
    appearance,
    updateAppearance,
    resetAppearance,
    blueOceanConfig,
    updateBlueOceanConfig,
    resetBlueOceanConfig,
    customThemes,
    saveCustomTheme,
    duplicateCustomTheme,
    deleteCustomTheme,
    exportThemesJson,
    importThemesJson,
    resolvedTheme,
    settings,
    updateSettings,
    pushToast,
  } = useNexus();

  const [newName, setNewName] = useState('');
  const [newMode, setNewMode] = useState<'dark' | 'light'>(resolvedTheme.isDark ? 'dark' : 'light');
  const [newBg, setNewBg] = useState(resolvedTheme.cssVars['--nm-bg']);
  const [newSurface, setNewSurface] = useState(resolvedTheme.cssVars['--nm-surface']);
  const [newAccent, setNewAccent] = useState(resolvedTheme.cssVars['--nm-accent']);
  const [newBright, setNewBright] = useState(resolvedTheme.cssVars['--nm-accent-bright']);
  const [studioTab, setStudioTab] = useState<'gallery' | 'blue-oceano' | 'customize' | 'typography' | 'custom'>('gallery');
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [shareCodeInput, setShareCodeInput] = useState('');
  const importInputRef = useRef<HTMLInputElement>(null);

  const liveBg = resolvedTheme.cssVars['--nm-bg'];
  const liveSurface = resolvedTheme.cssVars['--nm-surface'];
  const liveText = resolvedTheme.cssVars['--nm-text'];
  const liveAccent = resolvedTheme.cssVars['--nm-accent'];
  const liveBtnText = resolvedTheme.cssVars['--nm-accent-btn-text'];
  const liveBgContrast = getContrastRatio(liveText, liveBg);
  const liveSurfaceContrast = getContrastRatio(liveText, liveSurface);
  const liveAccentContrast = getContrastRatio(liveBtnText, liveAccent);
  const customPreviewText = newMode === 'light' ? '#171614' : '#F4F4F5';
  const customContrastBg = getContrastRatio(customPreviewText, newBg);
  const customContrastSurface = getContrastRatio(customPreviewText, newSurface);
  const customContrastAccent = getContrastRatio(pickAccessibleButtonText(newAccent), newAccent);

  const handleSaveNewCustom = () => {
    const clean = newName.trim() || `Meu Tema ${customThemes.length + 1}`;
    saveCustomTheme({
      name: clean,
      description: 'Tema personalizado salvo no Theme Studio',
      baseMode: newMode,
      bg: newBg,
      surface: newSurface,
      surfaceElevated: newSurface,
      accent: newAccent,
      accentBright: newBright,
      accentDeep: newAccent,
      appearance: { ...appearance },
    });
    setNewName('');
    setStudioTab('custom');
  };

  const handleExportCustom = (themeId?: string) => {
    const json = exportThemesJson(themeId ? [themeId] : undefined);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = themeId ? `nexus-tema-${themeId}.json` : 'nexus-temas-personalizados.json';
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Arquivo JSON do tema exportado.', 'success');
  };

  const handleImportJsonFile = async (file?: File) => {
    if (!file) return;
    const txt = await file.text();
    importThemesJson(txt);
  };

  return (
    <div className="space-y-5">
      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => void handleImportJsonFile(e.target.files?.[0])}
      />

      {/* Sub-navigation inside Theme Studio */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'gallery', label: `Temas prontos (${PRESET_THEMES.length})` },
            { id: 'blue-oceano', label: 'BLUE — OCEANO' },
            { id: 'customize', label: 'Personalização' },
            { id: 'typography', label: 'Tipografia & Cartões' },
            { id: 'custom', label: `Meus Temas (${customThemes.length})` },
          ] as const
        ).map((tab) => {
          const active = studioTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStudioTab(tab.id)}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all"
              style={{
                background: active ? 'var(--nm-accent)' : 'var(--nm-surface-elevated)',
                color: active ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
                border: `1px solid ${active ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)'}`,
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Multi-Surface Live Preview */}
      <div
        className="p-4 rounded-2xl space-y-3.5"
        style={{
          background: 'var(--nm-card-bg)',
          border: '1px solid var(--nm-border)',
          boxShadow: 'var(--nm-glow)',
        }}
        data-testid="theme-multi-surface-preview"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{
                background: 'var(--nm-accent)',
                color: 'var(--nm-accent-btn-text)',
              }}
            >
              <Palette size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-display text-base font-bold truncate">Tema ativo: {resolvedTheme.name}</p>
                <span className="text-xs font-medium" style={{ color: 'var(--nm-accent-bright)' }}>
                  · {resolvedTheme.isDark ? 'Modo Escuro' : 'Modo Claro'}
                  {resolvedTheme.isAuto ? ' · Automático' : ''}
                </span>
              </div>
              <p className="text-xs truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                {resolvedTheme.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => setStudioTab('customize')}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              style={{
                background: 'var(--nm-accent-soft)',
                color: 'var(--nm-accent-bright)',
              }}
            >
              Personalizar
            </button>
            <button
              type="button"
              onClick={() => setTheme('blue-oceano')}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              style={{
                background: 'var(--nm-accent)',
                color: 'var(--nm-accent-btn-text)',
              }}
            >
              BLUE — OCEANO
            </button>
          </div>
        </div>

        {/* Multi-surface visual specimen: Track row, Mini-player bar, Album card, Playlist card */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {/* Surface 1: Library Track Row & Mini-Player */}
          <div
            className="md:col-span-2 p-2.5 rounded-xl border flex flex-col justify-between gap-2"
            style={{ background: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                  style={{ background: 'var(--nm-accent-soft)', color: 'var(--nm-accent-bright)' }}
                >
                  <Music size={14} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">Prévia — Linha da Biblioteca</p>
                  <p className="text-[10px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                    Artista · Álbum · 3:42
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPlaying((p) => !p)}
                aria-label="Alternar prévia do mini-player"
                className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer shrink-0"
                style={{ background: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                {previewPlaying ? <Pause size={12} /> : <Play size={12} />}
              </button>
            </div>
            <div className="h-1 rounded-full overflow-hidden" style={{ background: 'var(--nm-slider-track)' }}>
              <div className="h-full w-2/3 rounded-full" style={{ background: 'var(--nm-accent-bright)' }} />
            </div>
          </div>

          {/* Surface 2: Album & Playlist Mini Cards */}
          <div className="grid grid-cols-2 gap-2">
            <div
              className="p-2.5 rounded-xl border flex flex-col justify-between"
              style={{ background: 'var(--nm-surface-elevated)', borderColor: 'var(--nm-border-subtle)' }}
            >
              <Disc size={14} style={{ color: 'var(--nm-accent-bright)' }} />
              <div className="mt-2">
                <p className="text-[11px] font-bold truncate">Álbum</p>
                <p className="text-[10px]" style={{ color: 'var(--nm-text-muted)' }}>Card / Borda</p>
              </div>
            </div>
            <div
              className="p-2.5 rounded-xl border flex flex-col justify-between"
              style={{ background: 'var(--nm-surface-elevated)', borderColor: 'var(--nm-border-subtle)' }}
            >
              <ListMusic size={14} style={{ color: 'var(--nm-accent-bright)' }} />
              <div className="mt-2">
                <p className="text-[11px] font-bold truncate">Playlist</p>
                <p className="text-[10px]" style={{ color: 'var(--nm-text-muted)' }}>Tipografia</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* TAB 1: Built-in Preset Gallery + Auto Theme */}
      {studioTab === 'gallery' && (
        <div className="space-y-3.5">
          {/* Auto (Sistema / Horário) Card */}
          <div
            className="rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            style={{
              background: 'var(--nm-surface)',
              border: theme === 'auto' ? '2px solid var(--nm-accent-bright)' : '1px solid var(--nm-border)',
              boxShadow: theme === 'auto' ? 'var(--nm-glow)' : 'var(--nm-shadow-sm)',
            }}
          >
            <button
              type="button"
              onClick={() => setTheme('auto')}
              className="flex items-center gap-3 text-left min-w-0 flex-1 cursor-pointer"
            >
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  background: theme === 'auto' ? 'var(--nm-accent)' : 'var(--nm-accent-soft)',
                  color: theme === 'auto' ? 'var(--nm-accent-btn-text)' : 'var(--nm-accent-bright)',
                }}
              >
                <SunMoon size={18} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold flex items-center gap-2" style={{ color: 'var(--nm-text)' }}>
                  Auto — Sistema / Horário
                  {theme === 'auto' && <Check size={14} style={{ color: 'var(--nm-accent-bright)' }} />}
                </p>
                <p className="text-xs truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                  Alterna automaticamente entre Dark Romance (escuro) e Johan Liebert (claro).
                </p>
              </div>
            </button>

            <div
              role="group"
              aria-label="Critério do tema automático"
              className="flex items-center gap-1 p-1 rounded-xl shrink-0"
              style={{ background: 'var(--nm-surface-muted)' }}
            >
              {(
                [
                  { id: 'system', label: 'Sistema OS', icon: Monitor },
                  { id: 'schedule', label: 'Dia & Noite', icon: SunMoon },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const activeStrategy = (settings.autoThemeStrategy ?? 'system') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      updateSettings({ autoThemeStrategy: opt.id as AutoThemeStrategy });
                      setTheme('auto');
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                    style={{
                      background: activeStrategy ? 'var(--nm-accent)' : 'transparent',
                      color: activeStrategy ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
                    }}
                  >
                    <Icon size={13} />
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className={`grid gap-3.5 ${compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'}`}>
            {PRESET_THEMES.map((preset) => {
            const active = theme === preset.id;
            const isBlueOcean = preset.id === 'blue-oceano';
            const previewArt = isBlueOcean
              ? BLUE_OCEAN_ASSETS[blueOceanConfig.artworkVariant]
              : preset.bannerImage;

            return (
              <div
                key={preset.id}
                role="button"
                tabIndex={0}
                onClick={() => setTheme(preset.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setTheme(preset.id);
                  }
                }}
                className="rounded-2xl overflow-hidden text-left cursor-pointer transition-transform hover:-translate-y-0.5 flex flex-col"
                style={{
                  background: preset.surface,
                  color: preset.text,
                  border: active
                    ? `2px solid ${preset.accentBright}`
                    : '1px solid rgba(255,255,255,0.12)',
                  boxShadow: active ? `0 0 22px ${preset.accent}55` : 'var(--nm-shadow-sm)',
                }}
              >
                {/* Visual swatch / preview */}
                <div
                  className="h-28 relative overflow-hidden flex items-end p-3"
                  style={{
                    background: isBlueOcean
                      ? 'linear-gradient(135deg, #071A3D 0%, #075B9A 48%, #7046D9 100%)'
                      : `linear-gradient(135deg, ${preset.bg} 0%, ${preset.surfaceElevated} 58%, ${preset.accent} 145%)`,
                  }}
                >
                  {previewArt && (
                    <img
                      src={previewArt}
                      alt={preset.name}
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className={`absolute inset-0 w-full h-full object-cover ${
                        isBlueOcean && blueOceanConfig.artworkVariant === 'lightning'
                          ? 'object-top'
                          : 'object-center'
                      } opacity-85`}
                    />
                  )}
                  <div
                    className="absolute inset-0"
                    style={{
                      background: `linear-gradient(to top, ${preset.surface} 6%, transparent 80%)`,
                    }}
                  />
                  <div className="relative z-10 flex items-center justify-between w-full gap-2">
                    <span
                      className="text-[10.5px] font-bold uppercase tracking-wider drop-shadow-xs"
                      style={{ color: preset.accentBright }}
                    >
                      {preset.badge}
                    </span>
                    {active && (
                      <span
                        className="w-6 h-6 rounded-full flex items-center justify-center"
                        style={{ background: preset.accentBright, color: preset.bg }}
                      >
                        <Check size={13} strokeWidth={3} />
                      </span>
                    )}
                  </div>
                </div>

                {/* Card info + color dots */}
                <div className="p-3.5 flex-1 flex flex-col justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold leading-snug">{preset.name}</p>
                    <p className="text-xs mt-0.5 opacity-75 line-clamp-2">{preset.subtitle}</p>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-4 h-4 rounded-full border border-white/20"
                        style={{ background: preset.bg }}
                        title="Fundo"
                      />
                      <span
                        className="w-4 h-4 rounded-full border border-white/20"
                        style={{ background: preset.surfaceElevated }}
                        title="Superfície"
                      />
                      <span
                        className="w-4 h-4 rounded-full border border-white/20"
                        style={{ background: preset.accent }}
                        title="Destaque"
                      />
                      <span
                        className="w-4 h-4 rounded-full border border-white/20"
                        style={{ background: preset.accentBright }}
                        title="Brilho"
                      />
                    </div>
                    {isBlueOcean && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setTheme('blue-oceano');
                          setStudioTab('blue-oceano');
                        }}
                        className="text-[11px] font-semibold underline cursor-pointer"
                        style={{ color: preset.accentBright }}
                      >
                        Personalizar Gojo
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          </div>
        </div>
      )}

      {/* TAB 2: Dedicated BLUE — OCEANO (Gojo Satoru) */}
      {studioTab === 'blue-oceano' && (
        <div
          className="p-5 rounded-2xl space-y-5"
          style={{
            background: 'var(--nm-surface-elevated)',
            border: '1px solid var(--nm-border)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold flex items-center gap-2">
                <Sparkles size={18} style={{ color: '#28A9FF' }} />
                BLUE — OCEANO (Gojo Satoru Edition)
              </h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--nm-text-secondary)' }}>
                Equilibre azul cobalto elétrico (#075B9A / #28A9FF) e roxo vazio (#7046D9 / #A855F7) com arte oficial da edição.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {theme !== 'blue-oceano' && (
                <button
                  type="button"
                  onClick={() => setTheme('blue-oceano')}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                  style={{ background: '#075B9A', color: '#FFFFFF' }}
                >
                  Ativar BLUE — OCEANO
                </button>
              )}
              <button
                type="button"
                onClick={resetBlueOceanConfig}
                className="px-3 py-2 rounded-xl text-xs font-medium cursor-pointer flex items-center gap-1.5"
                style={{ background: 'var(--nm-surface-muted)', color: 'var(--nm-text-secondary)' }}
              >
                <RotateCcw size={13} /> Restaurar
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Artwork toggle & selector */}
            <div className="space-y-3">
              <label className="flex items-center justify-between p-3 rounded-xl cursor-pointer" style={{ background: 'var(--nm-surface)' }}>
                <span className="text-xs font-semibold">Exibir arte decorativa do tema (Banners / Studio)</span>
                <input
                  type="checkbox"
                  checked={blueOceanConfig.showArtwork}
                  onChange={(e) => updateBlueOceanConfig({ showArtwork: e.target.checked })}
                  className="accent-sky-500 w-4 h-4"
                />
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                {(
                  [
                    {
                      id: 'hollow-purple',
                      title: 'Vazio Roxo',
                      img: BLUE_OCEAN_ASSETS['hollow-purple'],
                      pos: 'object-center',
                    },
                    {
                      id: 'lightning',
                      title: 'Raios & Seis Olhos',
                      img: BLUE_OCEAN_ASSETS.lightning,
                      pos: 'object-top',
                    },
                  ] as const
                ).map((art) => {
                  const selected = blueOceanConfig.artworkVariant === art.id;
                  return (
                    <button
                      key={art.id}
                      type="button"
                      onClick={() => {
                        updateBlueOceanConfig({ artworkVariant: art.id, showArtwork: true });
                        if (theme !== 'blue-oceano') setTheme('blue-oceano');
                      }}
                      className="rounded-xl overflow-hidden text-left cursor-pointer transition-all"
                      style={{
                        border: selected ? '2px solid #28A9FF' : '1px solid var(--nm-border-subtle)',
                        background: 'var(--nm-surface)',
                      }}
                    >
                      <div className="h-28 overflow-hidden relative bg-[#071A3D]">
                        <img
                          src={art.img}
                          alt={art.title}
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                          className={`w-full h-full object-cover ${art.pos}`}
                          style={{ filter: `brightness(${blueOceanConfig.brightness}%)` }}
                        />
                      </div>
                      <div className="p-2 flex items-center justify-between text-xs font-semibold">
                        <span>{art.title}</span>
                        {selected && <Check size={14} style={{ color: '#28A9FF' }} />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Predominance, glow, brightness, custom accent */}
            <div className="space-y-3">
              <div className="p-3 rounded-xl space-y-2" style={{ background: 'var(--nm-surface)' }}>
                <p className="text-xs font-semibold">Predominância cromática</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => updateBlueOceanConfig({ predominance: 'blue' })}
                    className="px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                    style={{
                      background: blueOceanConfig.predominance === 'blue' ? '#075B9A' : 'var(--nm-surface-muted)',
                      color: blueOceanConfig.predominance === 'blue' ? '#FFFFFF' : 'var(--nm-text-secondary)',
                      border: '1px solid rgba(40,169,255,0.4)',
                    }}
                  >
                    Azul Cobalto
                  </button>
                  <button
                    type="button"
                    onClick={() => updateBlueOceanConfig({ predominance: 'purple' })}
                    className="px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                    style={{
                      background: blueOceanConfig.predominance === 'purple' ? '#7046D9' : 'var(--nm-surface-muted)',
                      color: blueOceanConfig.predominance === 'purple' ? '#FFFFFF' : 'var(--nm-text-secondary)',
                      border: '1px solid rgba(168,85,247,0.4)',
                    }}
                  >
                    Roxo Vazio
                  </button>
                </div>
              </div>

              <div className="p-3 rounded-xl space-y-2.5" style={{ background: 'var(--nm-surface)' }}>
                <label className="flex items-center justify-between text-xs">
                  <span className="font-semibold">Intensidade dos efeitos & aura</span>
                  <span className="font-mono-tabular">{blueOceanConfig.effectIntensity}%</span>
                </label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={blueOceanConfig.effectIntensity}
                  onChange={(e) => updateBlueOceanConfig({ effectIntensity: Number(e.target.value) })}
                  className="nm-range w-full"
                />

                <label className="flex items-center justify-between text-xs pt-1">
                  <span className="font-semibold">Brilho da arte de fundo</span>
                  <span className="font-mono-tabular">{blueOceanConfig.brightness}%</span>
                </label>
                <input
                  type="range"
                  min={60}
                  max={130}
                  value={blueOceanConfig.brightness}
                  onChange={(e) => updateBlueOceanConfig({ brightness: Number(e.target.value) })}
                  className="nm-range w-full"
                />
              </div>

              <div className="p-3 rounded-xl flex items-center justify-between gap-3" style={{ background: 'var(--nm-surface)' }}>
                <div>
                  <p className="text-xs font-semibold">Cor de destaque opcional</p>
                  <p className="text-[11px]" style={{ color: 'var(--nm-text-muted)' }}>
                    Ajusta botões e bordas mantendo contraste
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={blueOceanConfig.customAccent || (blueOceanConfig.predominance === 'purple' ? '#7046D9' : '#075B9A')}
                    onChange={(e) => updateBlueOceanConfig({ customAccent: e.target.value })}
                    className="w-8 h-8 rounded cursor-pointer border-0 bg-transparent"
                  />
                  {blueOceanConfig.customAccent && (
                    <button
                      type="button"
                      onClick={() => updateBlueOceanConfig({ customAccent: undefined })}
                      className="text-[11px] underline cursor-pointer"
                      style={{ color: 'var(--nm-text-muted)' }}
                    >
                      Limpar
                    </button>
                  )}
                </div>
              </div>

              <label className="flex items-center justify-between p-3 rounded-xl cursor-pointer" style={{ background: 'var(--nm-surface)' }}>
                <span className="text-xs font-semibold">Animações e transições de energia</span>
                <input
                  type="checkbox"
                  checked={blueOceanConfig.animationsEnabled}
                  onChange={(e) => updateBlueOceanConfig({ animationsEnabled: e.target.checked })}
                  className="accent-sky-500 w-4 h-4"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Personalizar aparência */}
      {studioTab === 'customize' && (
        <div
          className="p-5 rounded-2xl space-y-5"
          style={{
            background: 'var(--nm-surface-elevated)',
            border: '1px solid var(--nm-border)',
          }}
        >
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h3 className="text-base font-bold">Personalizar aparência em tempo real</h3>
              <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
                Ajuste cores, vidro, bordas, estilo dos cartões, player e animações em toda a interface.
              </p>
            </div>
            <button
              type="button"
              onClick={resetAppearance}
              className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer flex items-center gap-1.5"
              style={{ background: 'var(--nm-surface)', color: 'var(--nm-text-secondary)' }}
            >
              <RotateCcw size={13} /> Restaurar padrão
            </button>
          </div>

          {/* Color overrides */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                { label: 'Fundo principal', key: 'primaryOverride', fallback: resolvedTheme.cssVars['--nm-bg'] },
                { label: 'Superfície / Cards', key: 'secondaryOverride', fallback: resolvedTheme.cssVars['--nm-surface'] },
                { label: 'Cor de destaque', key: 'accentOverride', fallback: resolvedTheme.cssVars['--nm-accent'] },
              ] as const
            ).map((c) => {
              const val = appearance[c.key];
              return (
                <div
                  key={c.key}
                  className="p-3 rounded-xl flex items-center justify-between gap-2"
                  style={{ background: 'var(--nm-surface)', border: '1px solid var(--nm-border-subtle)' }}
                >
                  <div>
                    <p className="text-xs font-semibold">{c.label}</p>
                    <p className="text-[11px] font-mono-tabular" style={{ color: 'var(--nm-text-muted)' }}>
                      {val || 'Do tema'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={val || c.fallback}
                      onChange={(e) => updateAppearance({ [c.key]: e.target.value })}
                      className="w-8 h-8 rounded cursor-pointer border-0 bg-transparent"
                    />
                    {val && (
                      <button
                        type="button"
                        onClick={() => updateAppearance({ [c.key]: undefined })}
                        className="text-[11px] underline cursor-pointer"
                        style={{ color: 'var(--nm-text-muted)' }}
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Live WCAG AA Contrast Check */}
          <div
            className="rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
            style={{
              backgroundColor:
                liveBgContrast < 4.5 || liveSurfaceContrast < 4.5 || liveAccentContrast < 3.0
                  ? 'var(--nm-warning-bg)'
                  : 'var(--nm-surface)',
              borderColor:
                liveBgContrast < 4.5 || liveSurfaceContrast < 4.5 || liveAccentContrast < 3.0
                  ? 'var(--nm-warning)'
                  : 'var(--nm-border-subtle)',
            }}
          >
            <span className="flex items-center gap-1.5 font-medium">
              <AlertTriangle
                size={14}
                style={{
                  color:
                    liveBgContrast < 4.5 || liveSurfaceContrast < 4.5 || liveAccentContrast < 3.0
                      ? 'var(--nm-warning)'
                      : 'var(--nm-success)',
                }}
              />
              {liveBgContrast < 4.5 || liveSurfaceContrast < 4.5 || liveAccentContrast < 3.0
                ? 'Aviso WCAG: contraste reduzido na combinação atual.'
                : 'Contraste WCAG AA validado para texto e botões.'}
            </span>
            <span className="font-mono-tabular text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
              Texto/Fundo {liveBgContrast.toFixed(1)}:1 · Texto/Card {liveSurfaceContrast.toFixed(1)}:1 · Botão {liveAccentContrast.toFixed(1)}:1
            </span>
          </div>

          {/* Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-xl space-y-2" style={{ background: 'var(--nm-surface)' }}>
              <label className="flex items-center justify-between text-xs">
                <span className="font-semibold">Intensidade do brilho / glow</span>
                <span className="font-mono-tabular">{appearance.glowIntensity}%</span>
              </label>
              <input
                type="range"
                min={0}
                max={100}
                value={appearance.glowIntensity}
                onChange={(e) => updateAppearance({ glowIntensity: Number(e.target.value) })}
                className="nm-range w-full"
              />
            </div>

            <div className="p-3.5 rounded-xl space-y-2" style={{ background: 'var(--nm-surface)' }}>
              <label className="flex items-center justify-between text-xs">
                <span className="font-semibold">Transparência / Vidro (Glassmorphism)</span>
                <span className="font-mono-tabular">{appearance.glassOpacity}%</span>
              </label>
              <input
                type="range"
                min={60}
                max={98}
                value={appearance.glassOpacity}
                onChange={(e) => updateAppearance({ glassOpacity: Number(e.target.value) })}
                className="nm-range w-full"
              />
            </div>
          </div>

          {/* Option selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl space-y-2" style={{ background: 'var(--nm-surface)' }}>
              <p className="text-xs font-semibold">Arredondamento</p>
              <select
                value={appearance.borderRadius}
                onChange={(e) => updateAppearance({ borderRadius: e.target.value as ThemeBorderRadius })}
                className="w-full text-xs px-2.5 py-1.5 rounded-lg"
                style={{ background: 'var(--nm-surface-muted)', color: 'var(--nm-text)' }}
              >
                <option value="sharp">Reto / Técnico</option>
                <option value="rounded">Arredondado</option>
                <option value="pill">Suave / Pill</option>
              </select>
            </div>

            <div className="p-3 rounded-xl space-y-2" style={{ background: 'var(--nm-surface)' }}>
              <p className="text-xs font-semibold">Estilo dos cards</p>
              <select
                value={appearance.cardStyle}
                onChange={(e) => updateAppearance({ cardStyle: e.target.value as ThemeCardStyle })}
                className="w-full text-xs px-2.5 py-1.5 rounded-lg"
                style={{ background: 'var(--nm-surface-muted)', color: 'var(--nm-text)' }}
              >
                <option value="bordered">Com borda sutil</option>
                <option value="elevated">Elevado com sombra</option>
                <option value="glass">Vidro translúcido</option>
              </select>
            </div>

            <div className="p-3 rounded-xl space-y-2" style={{ background: 'var(--nm-surface)' }}>
              <p className="text-xs font-semibold">Estilo do player</p>
              <select
                value={appearance.playerStyle}
                onChange={(e) => updateAppearance({ playerStyle: e.target.value as ThemePlayerStyle })}
                className="w-full text-xs px-2.5 py-1.5 rounded-lg"
                style={{ background: 'var(--nm-surface-muted)', color: 'var(--nm-text)' }}
              >
                <option value="modern">Moderno</option>
                <option value="classic">Clássico</option>
                <option value="minimal">Minimalista</option>
              </select>
            </div>

            <div className="p-3 rounded-xl space-y-2" style={{ background: 'var(--nm-surface)' }}>
              <p className="text-xs font-semibold">Fundo da biblioteca</p>
              <select
                value={appearance.libraryBackdrop}
                onChange={(e) => updateAppearance({ libraryBackdrop: e.target.value as ThemeLibraryBackdrop })}
                className="w-full text-xs px-2.5 py-1.5 rounded-lg"
                style={{ background: 'var(--nm-surface-muted)', color: 'var(--nm-text)' }}
              >
                <option value="gradient">Gradiente ambiente</option>
                <option value="solid">Sólido limpo</option>
                <option value="subtle-art">Arte sutil do tema</option>
              </select>
            </div>
          </div>

          {/* Toggles + Density */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="flex items-center justify-between p-3 rounded-xl cursor-pointer" style={{ background: 'var(--nm-surface)' }}>
              <span className="text-xs font-semibold">Gradientes ambientais</span>
              <input
                type="checkbox"
                checked={appearance.useGradients}
                onChange={(e) => updateAppearance({ useGradients: e.target.checked })}
                className="w-4 h-4"
              />
            </label>
            <label className="flex items-center justify-between p-3 rounded-xl cursor-pointer" style={{ background: 'var(--nm-surface)' }}>
              <span className="text-xs font-semibold">Animações visuais</span>
              <input
                type="checkbox"
                checked={settings.animationsEnabled}
                onChange={(e) => updateSettings({ animationsEnabled: e.target.checked })}
                className="w-4 h-4"
              />
            </label>
            <div className="p-3 rounded-xl flex items-center justify-between" style={{ background: 'var(--nm-surface)' }}>
              <span className="text-xs font-semibold">Densidade</span>
              <select
                value={settings.density}
                onChange={(e) => updateSettings({ density: e.target.value as 'compact' | 'comfortable' })}
                className="text-xs px-2 py-1 rounded-lg"
                style={{ background: 'var(--nm-surface-muted)', color: 'var(--nm-text)' }}
              >
                <option value="comfortable">Confortável</option>
                <option value="compact">Compacta</option>
              </select>
            </div>
          </div>

          {/* Mini live card preview */}
          <div className="p-4 rounded-xl nm-card flex items-center justify-between gap-4" style={{ border: '1px solid var(--nm-border)' }}>
            <div>
              <p className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: 'var(--nm-accent-bright)' }}>
                Prévia em tempo real
              </p>
              <p className="text-sm font-bold mt-0.5">Cartão & Controles do Player</p>
              <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
                Reflete instantaneamente bordas, vidro, brilho e contraste acessível.
              </p>
            </div>
            <button
              type="button"
              onClick={() => pushToast('Aparência atualizada.', 'success')}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
              style={{ background: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
            >
              <Play size={13} /> Testar destaque
            </button>
          </div>
        </div>
      )}

      {/* TAB 4: Tipografia & Cartões */}
      {studioTab === 'typography' && (
        <div
          className="p-5 rounded-2xl space-y-5"
          style={{
            background: 'var(--nm-surface-elevated)',
            border: '1px solid var(--nm-border)',
          }}
        >
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h3 className="text-base font-bold flex items-center gap-2">
                <Type size={17} style={{ color: 'var(--nm-accent-bright)' }} />
                Tipografia, Escala & Superfícies
              </h3>
              <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
                Escolha a família tipográfica de títulos e o dimensionamento global da interface.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                {
                  id: 'editorial' as ThemeFontProfile,
                  title: 'Editorial Serif & Sans',
                  desc: 'Cormorant Garamond para títulos + Plus Jakarta Sans no corpo.',
                  sampleClass: "font-['Cormorant_Garamond',Georgia,serif]",
                },
                {
                  id: 'modern' as ThemeFontProfile,
                  title: 'Moderno Geométrico',
                  desc: 'Plus Jakarta Sans limpa para títulos e biblioteca.',
                  sampleClass: "font-['Plus_Jakarta_Sans',sans-serif]",
                },
                {
                  id: 'technical' as ThemeFontProfile,
                  title: 'Estúdio / Mono Técnico',
                  desc: 'JetBrains Mono nos cabeçalhos com leitura tabular.',
                  sampleClass: "font-['JetBrains_Mono',monospace]",
                },
              ] as const
            ).map((fp) => {
              const active = (appearance.fontProfile || 'editorial') === fp.id;
              return (
                <button
                  key={fp.id}
                  type="button"
                  onClick={() => updateAppearance({ fontProfile: fp.id })}
                  className="p-3.5 rounded-xl border text-left flex flex-col gap-1.5 cursor-pointer transition-all"
                  style={{
                    background: active ? 'var(--nm-accent-soft)' : 'var(--nm-surface)',
                    borderColor: active ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                  }}
                >
                  <p className={`text-base font-bold ${fp.sampleClass}`}>{fp.title}</p>
                  <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                    {fp.desc}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="p-4 rounded-xl space-y-2.5" style={{ background: 'var(--nm-surface)' }}>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">Escala tipográfica global</span>
              <span className="font-mono-tabular">{Math.round((appearance.fontScale ?? 1) * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.9}
              max={1.15}
              step={0.05}
              value={appearance.fontScale ?? 1}
              aria-label="Escala tipográfica global"
              onChange={(e) => updateAppearance({ fontScale: Number(e.target.value) })}
              className="nm-range w-full"
            />
          </div>
        </div>
      )}

      {/* TAB 4: Meus Temas Personalizados */}
      {studioTab === 'custom' && (
        <div className="space-y-4">
          {/* Creator */}
          <div
            className="p-4 rounded-2xl space-y-3"
            style={{
              background: 'var(--nm-surface-elevated)',
              border: '1px solid var(--nm-border)',
            }}
          >
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-sm font-bold">Criar novo tema personalizado</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5"
                  style={{ background: 'var(--nm-surface)', color: 'var(--nm-text-secondary)' }}
                >
                  <Upload size={13} /> Importar JSON
                </button>
                {customThemes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleExportCustom()}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5"
                    style={{ background: 'var(--nm-surface)', color: 'var(--nm-text-secondary)' }}
                  >
                    <Download size={13} /> Exportar todos
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
              <div className="lg:col-span-2 space-y-1">
                <label className="text-[11px] font-medium" style={{ color: 'var(--nm-text-muted)' }}>
                  Nome do tema
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ex: Cobalto Noturno"
                  className="w-full text-xs px-3 py-2 rounded-lg"
                  style={{
                    background: 'var(--nm-surface)',
                    color: 'var(--nm-text)',
                    border: '1px solid var(--nm-border-subtle)',
                  }}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium" style={{ color: 'var(--nm-text-muted)' }}>
                  Base
                </label>
                <select
                  value={newMode}
                  onChange={(e) => setNewMode(e.target.value as 'dark' | 'light')}
                  className="w-full text-xs px-2.5 py-2 rounded-lg"
                  style={{
                    background: 'var(--nm-surface)',
                    color: 'var(--nm-text)',
                    border: '1px solid var(--nm-border-subtle)',
                  }}
                >
                  <option value="dark">Escuro</option>
                  <option value="light">Claro</option>
                </select>
              </div>
              <div className="flex items-center gap-3 p-2 rounded-lg" style={{ background: 'var(--nm-surface)' }}>
                <label className="text-[10px] flex flex-col items-center gap-1 cursor-pointer">
                  <span>Fundo</span>
                  <input type="color" value={newBg} onChange={(e) => setNewBg(e.target.value)} className="w-6 h-6 bg-transparent border-0" />
                </label>
                <label className="text-[10px] flex flex-col items-center gap-1 cursor-pointer">
                  <span>Card</span>
                  <input type="color" value={newSurface} onChange={(e) => setNewSurface(e.target.value)} className="w-6 h-6 bg-transparent border-0" />
                </label>
                <label className="text-[10px] flex flex-col items-center gap-1 cursor-pointer">
                  <span>Cor</span>
                  <input type="color" value={newAccent} onChange={(e) => setNewAccent(e.target.value)} className="w-6 h-6 bg-transparent border-0" />
                </label>
                <label className="text-[10px] flex flex-col items-center gap-1 cursor-pointer">
                  <span>Brilho</span>
                  <input type="color" value={newBright} onChange={(e) => setNewBright(e.target.value)} className="w-6 h-6 bg-transparent border-0" />
                </label>
              </div>
              <button
                type="button"
                onClick={handleSaveNewCustom}
                className="lg:col-span-2 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer flex items-center justify-center gap-1.5"
                style={{ background: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                <Plus size={14} /> Salvar & aplicar tema
              </button>
            </div>

            {(customContrastBg < 4.5 || customContrastSurface < 4.5 || customContrastAccent < 3.0) && (
              <div
                className="rounded-lg border px-3 py-2 flex items-center gap-2 text-xs"
                style={{ backgroundColor: 'var(--nm-warning-bg)', borderColor: 'var(--nm-warning)', color: 'var(--nm-warning)' }}
              >
                <AlertTriangle size={14} className="shrink-0" />
                <span>
                  Contraste baixo detectado (Fundo {customContrastBg.toFixed(1)}:1 · Card {customContrastSurface.toFixed(1)}:1 · Botão {customContrastAccent.toFixed(1)}:1). O texto será ajustado automaticamente se necessário.
                </span>
              </div>
            )}

            {/* Import via nxtheme: share code */}
            <div className="pt-2 border-t flex flex-wrap items-center gap-2" style={{ borderColor: 'var(--nm-border-subtle)' }}>
              <input
                type="text"
                value={shareCodeInput}
                onChange={(e) => setShareCodeInput(e.target.value)}
                placeholder="Colar código compartilhável (nxtheme:...) para importar..."
                aria-label="Código compartilhável nxtheme"
                className="flex-1 min-w-[200px] text-xs px-3 py-1.5 rounded-lg font-mono-tabular"
                style={{
                  background: 'var(--nm-surface)',
                  color: 'var(--nm-text)',
                  border: '1px solid var(--nm-border-subtle)',
                }}
              />
              <button
                type="button"
                onClick={() => {
                  const decoded = decodeThemeShareCode(shareCodeInput);
                  if (!decoded) {
                    pushToast('Código nxtheme inválido ou incompleto.', 'warning');
                    return;
                  }
                  saveCustomTheme({
                    name: decoded.name,
                    description: decoded.description,
                    baseMode: decoded.baseMode,
                    bg: decoded.bg,
                    surface: decoded.surface,
                    surfaceElevated: decoded.surfaceElevated,
                    accent: decoded.accent,
                    accentBright: decoded.accentBright,
                    accentDeep: decoded.accentDeep,
                    text: decoded.text,
                  });
                  setShareCodeInput('');
                }}
                className="px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer flex items-center gap-1.5"
                style={{ background: 'var(--nm-surface)', borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
              >
                <Share2 size={13} /> Importar Código
              </button>
            </div>
          </div>

          {/* Saved custom themes */}
          {customThemes.length === 0 ? (
            <div
              className="p-6 rounded-2xl text-center text-xs"
              style={{
                background: 'var(--nm-surface-elevated)',
                border: '1px solid var(--nm-border-subtle)',
                color: 'var(--nm-text-muted)',
              }}
            >
              Nenhum tema personalizado salvo ainda. Crie um acima ou importe um arquivo JSON / código nxtheme.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {customThemes.map((ct: CustomThemeDefinition) => {
                const active = theme === ct.id;
                return (
                  <div
                    key={ct.id}
                    className="p-3.5 rounded-xl flex items-center justify-between gap-3"
                    style={{
                      background: ct.surface,
                      color: ct.baseMode === 'light' ? '#171614' : '#F4F4F5',
                      border: active ? `2px solid ${ct.accentBright}` : '1px solid var(--nm-border-subtle)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setTheme(ct.id)}
                      className="flex-1 text-left cursor-pointer min-w-0"
                    >
                      <p className="text-sm font-bold truncate">{ct.name}</p>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span className="w-3.5 h-3.5 rounded-full border border-white/20" style={{ background: ct.bg }} />
                        <span className="w-3.5 h-3.5 rounded-full border border-white/20" style={{ background: ct.surface }} />
                        <span className="w-3.5 h-3.5 rounded-full border border-white/20" style={{ background: ct.accent }} />
                        <span className="w-3.5 h-3.5 rounded-full border border-white/20" style={{ background: ct.accentBright }} />
                        {active && (
                          <span className="text-[10px] font-bold ml-1" style={{ color: ct.accentBright }}>
                            Ativo
                          </span>
                        )}
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const code = encodeThemeShareCode(ct);
                          void navigator.clipboard?.writeText(code);
                          pushToast(`Código nxtheme de "${ct.name}" copiado!`, 'success');
                        }}
                        title="Copiar código compartilhável nxtheme:"
                        aria-label={`Copiar código nxtheme de ${ct.name}`}
                        className="p-1.5 rounded-lg cursor-pointer bg-black/20 hover:bg-black/35"
                      >
                        <Share2 size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateCustomTheme(ct.id)}
                        title="Duplicar tema"
                        aria-label={`Duplicar ${ct.name}`}
                        className="p-1.5 rounded-lg cursor-pointer bg-black/20 hover:bg-black/35"
                      >
                        <Copy size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportCustom(ct.id)}
                        title="Exportar JSON"
                        aria-label={`Exportar JSON de ${ct.name}`}
                        className="p-1.5 rounded-lg cursor-pointer bg-black/20 hover:bg-black/35"
                      >
                        <Download size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCustomTheme(ct.id)}
                        title="Excluir tema"
                        aria-label={`Excluir ${ct.name}`}
                        className="p-1.5 rounded-lg cursor-pointer bg-rose-500/20 text-rose-400"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
