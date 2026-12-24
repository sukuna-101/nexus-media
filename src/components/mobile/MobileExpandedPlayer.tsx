import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Film,
  Heart,
  Info,
  ListMusic,
  ListPlus,
  Maximize2,
  Minimize2,
  Moon,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  X,
} from 'lucide-react';
import { MediaArtwork } from '../NeutralCover';
import { useNexus, usePlaybackTime } from '../../context/NexusContext';
import { MediaItem } from '../../types/media';
import { formatBytes, formatDuration } from '../../utils/classifier';
import { CoverPalette, extractCoverPalette } from '../../utils/colorPalette';
import { MobileSurfacePalette } from '../../utils/mobileMusicData';
import { EqualizerPanel } from '../EqualizerPanel';
import { LyricsPanel } from '../LyricsPanel';
import { QuickMetadataEditModal } from '../QuickMetadataEditModal';
import { WaveformSeekbar } from '../WaveformSeekbar';

interface MobileExpandedPlayerProps {
  palette: MobileSurfacePalette;
  onOpenQueue: () => void;
  onOpenAudioLab: () => void;
}

type PlayerTab = 'musica' | 'letra';
type SheetType = 'none' | 'options' | 'eq' | 'sleep' | 'playlist' | 'info';

export const MobileExpandedPlayer: React.FC<MobileExpandedPlayerProps> = ({
  palette,
  onOpenQueue,
  onOpenAudioLab,
}) => {
  const {
    resolvedTheme,
    expandedPlayerOpen,
    closeExpandedPlayer,
    currentMedia,
    queue,
    playlists,
    library,
    isPlaying,
    shuffle,
    repeat,
    settings,
    updateSettings,
    sleepTimer,
    startSleepTimer,
    cancelSleepTimer,
    abLoop,
    setAbLoopStart,
    setAbLoopEnd,
    clearAbLoop,
    toggleAbLoop,
    playItem,
    togglePlay,
    nextTrack,
    prevTrack,
    seekTo,
    toggleShuffle,
    cycleRepeat,
    toggleFavorite,
    addTracksToPlaylist,
    resolvePlaylistTracks,
    openVideoModal,
    pushToast,
    registerBackHandler,
  } = useNexus();
  const { currentTime, duration } = usePlaybackTime();

  const [tab, setTab] = useState<PlayerTab>('musica');
  const [sheet, setSheet] = useState<SheetType>('none');
  const [focusMode, setFocusMode] = useState(false);
  const [coverPalette, setCoverPalette] = useState<CoverPalette | null>(null);
  const [editingMedia, setEditingMedia] = useState<MediaItem | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const lastTapRef = useRef<number>(0);

  const coverSrc = currentMedia?.coverUrl;

  useEffect(() => {
    if (!expandedPlayerOpen) {
      setSheet('none');
      setFocusMode(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (sheet !== 'none') setSheet('none');
        else if (focusMode) setFocusMode(false);
        else closeExpandedPlayer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeExpandedPlayer, expandedPlayerOpen, focusMode, sheet]);

  useEffect(() => {
    if (!expandedPlayerOpen) return;
    return registerBackHandler('mobile-expanded-player', () => {
      if (sheet !== 'none') {
        setSheet('none');
        return true;
      }
      if (focusMode) {
        setFocusMode(false);
        return true;
      }
      closeExpandedPlayer();
      return true;
    });
  }, [closeExpandedPlayer, expandedPlayerOpen, focusMode, registerBackHandler, sheet]);

  useEffect(() => {
    if (!expandedPlayerOpen || !settings.dynamicCoverColors || !coverSrc) {
      setCoverPalette(null);
      return;
    }
    let cancelled = false;
    void extractCoverPalette(coverSrc).then((pal) => {
      if (!cancelled) setCoverPalette(pal);
    });
    return () => {
      cancelled = true;
    };
  }, [coverSrc, expandedPlayerOpen, settings.dynamicCoverColors]);

  const linkedMv = useMemo(
    () => (currentMedia?.linkedMvMediaId ? library.find((m) => m.id === currentMedia.linkedMvMediaId) : undefined),
    [currentMedia?.linkedMvMediaId, library]
  );

  if (!expandedPlayerOpen) return null;

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const skipStep = Math.max(5, settings.doubleTapSeekSec || 10);
  const dynamicAccent = coverPalette?.accentHex || palette.accent;
  const isDark = resolvedTheme.isDark;

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!settings.gesturesEnabled) return;
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!settings.gesturesEnabled || touchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const dx = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(dx) > 55) {
      if (dx < 0) void nextTrack();
      else void prevTrack();
    }
  };

  const handleCoverTap = () => {
    if (!settings.gesturesEnabled) return;
    const now = Date.now();
    if (now - lastTapRef.current < 260) {
      lastTapRef.current = 0;
      void togglePlay();
    } else {
      lastTapRef.current = now;
    }
  };

  const handleShare = async () => {
    if (!currentMedia) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: currentMedia.title,
          text: `${currentMedia.title} — ${currentMedia.artist} (NEXUS MEDIA)`,
        });
        return;
      } catch {
        // User cancelled
      }
    }
    pushToast(`"${currentMedia.title}" disponível para envio via Transferência LAN.`, 'info');
  };

  const formatTimerRemaining = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Reprodutor em Tela Cheia"
      className="fixed inset-0 z-50 md:hidden flex flex-col overflow-hidden nm-animate-in"
      style={{ backgroundColor: palette.bg, color: palette.text }}
    >
      {/* Dynamic Blurred Artwork Backdrop */}
      {coverSrc && (
        <img
          src={coverSrc}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover scale-125 blur-3xl pointer-events-none"
          style={{ opacity: isDark ? 0.45 : 0.25 }}
        />
      )}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background: isDark
            ? `linear-gradient(180deg, rgba(0,0,0,0.52) 0%, ${coverPalette?.glowRgba || 'rgba(18,10,14,0.72)'} 42%, rgba(0,0,0,0.96) 100%)`
            : 'linear-gradient(180deg, rgba(244,240,231,0.72) 0%, rgba(234,229,218,0.88) 55%, rgba(234,229,218,0.97) 100%)',
        }}
      />

      {/* Foreground Content */}
      <div className="relative z-10 flex flex-col h-full pt-safe pb-safe px-5">
        {/* Top Bar: Down Minimize | Música / Letra | Sleep + Options */}
        <div className="h-14 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            aria-label="Minimizar reprodutor"
            onClick={closeExpandedPlayer}
            className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-full cursor-pointer active:scale-95"
            style={{ color: palette.text }}
          >
            <ChevronDown className="w-6 h-6" />
          </button>

          {!focusMode ? (
            <div
              role="tablist"
              aria-label="Alternar entre música e letra"
              className="flex items-center gap-5"
            >
              {(
                [
                  { id: 'musica', label: 'Música' },
                  { id: 'letra', label: 'Letra' },
                ] as const
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(item.id)}
                    className="relative min-h-[40px] px-1 text-sm cursor-pointer transition-opacity"
                    style={{
                      color: active ? palette.text : palette.textSecondary,
                      fontWeight: active ? 700 : 500,
                      opacity: active ? 1 : 0.78,
                    }}
                  >
                    {item.label}
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-1 left-0 right-0 h-[2.5px] rounded-full"
                        style={{ backgroundColor: dynamicAccent }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <span className="text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: dynamicAccent }}>
              Modo Foco
            </span>
          )}

          <div className="flex items-center gap-0.5 -mr-2">
            <button
              type="button"
              aria-label={focusMode ? 'Sair do Modo Foco' : 'Ativar Modo Foco'}
              aria-pressed={focusMode}
              onClick={() => {
                setFocusMode((f) => !f);
                if (!focusMode) setTab('musica');
              }}
              className="min-w-[42px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer"
              style={{ color: focusMode ? dynamicAccent : palette.text }}
            >
              {focusMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            {!focusMode && (
              <>
                <button
                  type="button"
                  aria-label="Timer de sono"
                  onClick={() => setSheet('sleep')}
                  className="min-w-[42px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer"
                  style={{ color: sleepTimer.mode !== 'off' ? dynamicAccent : palette.text }}
                >
                  <Moon className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  aria-label="Mais opções da faixa"
                  onClick={() => setSheet('options')}
                  className="min-w-[42px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer"
                  style={{ color: palette.text }}
                >
                  <MoreVertical className="w-5 h-5" />
                </button>
              </>
            )}
          </div>
        </div>

        {sleepTimer.mode !== 'off' && (
          <div className="flex justify-center pb-1">
            <button
              type="button"
              onClick={() => setSheet('sleep')}
              className="text-[11px] font-semibold tabular-nums cursor-pointer"
              style={{ color: dynamicAccent }}
            >
              {sleepTimer.mode === 'minutes'
                ? `Timer ativo: ${formatTimerRemaining(sleepTimer.remainingSec)}`
                : sleepTimer.mode === 'end-of-track'
                ? 'Pausa ao fim da faixa'
                : sleepTimer.mode === 'end-of-album'
                ? 'Pausa ao terminar o álbum'
                : 'Pausa ao fim da fila'}
            </button>
          </div>
        )}

        {/* Tab 1: Música Showcase */}
        {tab === 'musica' ? (
          <div className="flex-1 min-h-0 flex flex-col justify-between py-2 gap-3">
            {/* Large 1:1 Cover Art with Heart Anchor inside Bottom-Right */}
            <div className="flex-1 min-h-0 flex items-center justify-center">
              <div
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
                onClick={handleCoverTap}
                className={`relative aspect-square rounded-2xl overflow-hidden shadow-2xl select-none cursor-pointer transition-all duration-300 ${
                  focusMode ? 'w-[min(86vw,360px)] max-h-[360px]' : 'w-[min(78vw,320px)] max-h-[320px]'
                }`}
                style={{
                  boxShadow: isDark
                    ? '0 22px 52px rgba(0, 0, 0, 0.72)'
                    : '0 20px 44px rgba(23, 22, 20, 0.20)',
                }}
              >
                <MediaArtwork
                  src={coverSrc}
                  alt={currentMedia?.title || 'Capa da música'}
                  kind="music"
                  iconSize={72}
                  className="w-full h-full object-cover"
                />
                {currentMedia && (
                  <button
                    type="button"
                    aria-label={currentMedia.favorite ? 'Remover dos favoritos' : 'Favoritar faixa'}
                    onClick={(e) => {
                      e.stopPropagation();
                      void toggleFavorite(currentMedia.id);
                    }}
                    className="absolute bottom-3 right-3 w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md cursor-pointer active:scale-90 transition-transform"
                    style={{
                      backgroundColor: 'rgba(0, 0, 0, 0.52)',
                      color: currentMedia.favorite ? dynamicAccent : '#FFFFFF',
                    }}
                  >
                    <Heart className="w-5 h-5" fill={currentMedia.favorite ? 'currentColor' : 'none'} />
                  </button>
                )}
              </div>
            </div>

            {/* Track Info Row + EQ / + Playlist / Queue Action Icons */}
            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="min-w-0 flex-1">
                <h1 className="text-xl font-bold truncate leading-tight" style={{ color: palette.text }}>
                  {currentMedia?.title ?? 'Pronto para reproduzir'}
                </h1>
                {currentMedia ? (
                  <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => setEditingMedia(currentMedia)}
                      title="Editar metadados da faixa"
                      className="text-sm truncate text-left flex items-center gap-1 cursor-pointer"
                      style={{ color: palette.textSecondary }}
                    >
                      <span className="truncate">{currentMedia.artist}</span>
                      <Pencil className="w-3 h-3 shrink-0 opacity-75" />
                    </button>
                    {currentMedia.metadataInferred && (
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded border shrink-0 whitespace-nowrap"
                        style={{ borderColor: palette.borderSubtle, color: palette.textMuted }}
                      >
                        do nome do arquivo
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="text-sm truncate mt-0.5" style={{ color: palette.textSecondary }}>
                    NEXUS MEDIA
                  </p>
                )}
              </div>

              {!focusMode && (
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    aria-label="Equalizador"
                    onClick={() => setSheet('eq')}
                    className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer active:scale-95"
                    style={{ color: palette.text }}
                  >
                    <Sliders className="w-5 h-5" />
                  </button>
                  {currentMedia && (
                    <button
                      type="button"
                      aria-label="Adicionar à playlist"
                      onClick={() => setSheet('playlist')}
                      className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer active:scale-95"
                      style={{ color: palette.text }}
                    >
                      <ListPlus className="w-5 h-5" />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Abrir fila de reprodução"
                    onClick={onOpenQueue}
                    className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer active:scale-95"
                    style={{ color: palette.text }}
                  >
                    <ListMusic className="w-5 h-5" />
                  </button>
                </div>
              )}
            </div>

            {/* Waveform Scrubber + A-B Loop & -10s / +10s Quick Skip */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={`Retroceder ${skipStep} segundos`}
                  onClick={() => seekTo(Math.max(0, currentTime - skipStep))}
                  className="min-h-[36px] px-1.5 flex items-center gap-0.5 text-[11px] font-mono-tabular cursor-pointer shrink-0"
                  style={{ color: palette.textSecondary }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {skipStep}
                </button>
                <div className="flex-1 min-w-0">
                  <WaveformSeekbar
                    mediaId={currentMedia?.id}
                    currentTime={currentTime}
                    duration={duration}
                    onSeek={seekTo}
                    abLoop={abLoop}
                    accentColor={dynamicAccent}
                    height={36}
                    disabled={!currentMedia}
                  />
                </div>
                <button
                  type="button"
                  aria-label={`Avançar ${skipStep} segundos`}
                  onClick={() => seekTo(Math.min(duration || 1, currentTime + skipStep))}
                  className="min-h-[36px] px-1.5 flex items-center gap-0.5 text-[11px] font-mono-tabular cursor-pointer shrink-0"
                  style={{ color: palette.textSecondary }}
                >
                  {skipStep}
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono-tabular px-1" style={{ color: palette.textSecondary }}>
                <span>{formatDuration(currentTime)}</span>
                {currentMedia && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setAbLoopStart()}
                      className="px-2 py-0.5 rounded border text-[10px] cursor-pointer"
                      style={{
                        borderColor: abLoop.startSec !== null ? dynamicAccent : palette.borderSubtle,
                        color: abLoop.startSec !== null ? dynamicAccent : palette.textSecondary,
                      }}
                    >
                      A
                    </button>
                    <button
                      type="button"
                      onClick={() => setAbLoopEnd()}
                      className="px-2 py-0.5 rounded border text-[10px] cursor-pointer"
                      style={{
                        borderColor: abLoop.endSec !== null ? dynamicAccent : palette.borderSubtle,
                        color: abLoop.endSec !== null ? dynamicAccent : palette.textSecondary,
                      }}
                    >
                      B
                    </button>
                    {abLoop.startSec !== null && abLoop.endSec !== null && (
                      <button
                        type="button"
                        onClick={toggleAbLoop}
                        className="px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer"
                        style={{
                          borderColor: dynamicAccent,
                          color: abLoop.enabled ? dynamicAccent : palette.textSecondary,
                        }}
                      >
                        A-B
                      </button>
                    )}
                    {(abLoop.startSec !== null || abLoop.endSec !== null) && (
                      <button
                        type="button"
                        onClick={clearAbLoop}
                        className="px-1.5 py-0.5 rounded border text-[10px] cursor-pointer"
                        style={{ borderColor: palette.borderSubtle }}
                      >
                        ×
                      </button>
                    )}
                  </div>
                )}
                <span>{formatDuration(duration)}</span>
              </div>
            </div>

            {/* 5-Button Transport Controls */}
            <div className="flex items-center justify-between py-1">
              <button
                type="button"
                aria-label="Alternar aleatório"
                onClick={toggleShuffle}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer active:scale-95"
                style={{ color: shuffle ? dynamicAccent : palette.textSecondary }}
              >
                <Shuffle className="w-5 h-5" />
              </button>

              <button
                type="button"
                aria-label="Música anterior"
                onClick={() => void prevTrack()}
                className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-full cursor-pointer active:scale-95"
                style={{ color: palette.text }}
              >
                <SkipBack className="w-7 h-7" fill="currentColor" />
              </button>

              <button
                type="button"
                aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
                onClick={() => void togglePlay()}
                className="w-16 h-16 rounded-full flex items-center justify-center shadow-xl cursor-pointer active:scale-95 transition-transform"
                style={{
                  backgroundColor: palette.primaryButtonBg,
                  color: palette.primaryButtonText,
                }}
              >
                {isPlaying ? (
                  <Pause className="w-7 h-7" fill="currentColor" />
                ) : (
                  <Play className="w-7 h-7 ml-0.5" fill="currentColor" />
                )}
              </button>

              <button
                type="button"
                aria-label="Próxima música"
                onClick={() => void nextTrack()}
                className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-full cursor-pointer active:scale-95"
                style={{ color: palette.text }}
              >
                <SkipForward className="w-7 h-7" fill="currentColor" />
              </button>

              <button
                type="button"
                aria-label="Alternar repetição"
                onClick={cycleRepeat}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer active:scale-95"
                style={{ color: repeat !== 'off' ? dynamicAccent : palette.textSecondary }}
              >
                {repeat === 'one' ? <Repeat1 className="w-5 h-5" /> : <Repeat className="w-5 h-5" />}
              </button>
            </div>

            {/* Bottom Horizontal Queue Thumbnail Strip */}
            {!focusMode && queue.length > 0 && (
              <div className="pt-1 flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[11px]" style={{ color: palette.textSecondary }}>
                  <span className="tabular-nums">A seguir na fila ({queue.length})</span>
                  <button
                    type="button"
                    onClick={onOpenQueue}
                    className="font-semibold cursor-pointer"
                    style={{ color: dynamicAccent }}
                  >
                    Ver fila
                  </button>
                </div>
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                  {queue.slice(0, 14).map((qItem) => {
                    const active = qItem.id === currentMedia?.id;
                    return (
                      <button
                        key={qItem.id}
                        type="button"
                        onClick={() => void playItem(qItem)}
                        aria-label={`Tocar ${qItem.title}`}
                        className="w-11 h-11 rounded-lg overflow-hidden shrink-0 border-2 cursor-pointer transition-transform active:scale-95"
                        style={{
                          borderColor: active ? dynamicAccent : 'transparent',
                          opacity: active ? 1 : 0.68,
                        }}
                      >
                        <MediaArtwork
                          src={qItem.coverUrl}
                          alt={qItem.title}
                          kind="music"
                          iconSize={16}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Tab 2: Synced Lyrics Stage */
          <div className="flex-1 min-h-0 flex flex-col justify-between py-2 gap-3 overflow-y-auto">
            {currentMedia ? (
              <div className="flex-1 min-h-0 overflow-y-auto">
                <div className="mb-3 text-center">
                  <h2 className="text-base font-bold truncate" style={{ color: palette.text }}>
                    {currentMedia.title}
                  </h2>
                  <p className="text-xs truncate" style={{ color: palette.textSecondary }}>
                    {currentMedia.artist}
                  </p>
                </div>
                <LyricsPanel media={currentMedia} accentHex={dynamicAccent} />
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center text-xs" style={{ color: palette.textSecondary }}>
                Selecione uma faixa para exibir ou sincronizar letras.
              </div>
            )}

            {/* Compact Transport Bar below Lyrics */}
            <div className="flex items-center justify-around pt-2 shrink-0" style={{ borderTop: `1px solid ${palette.borderSubtle}` }}>
              <button
                type="button"
                aria-label="Anterior"
                onClick={() => void prevTrack()}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
                style={{ color: palette.text }}
              >
                <SkipBack className="w-5 h-5" fill="currentColor" />
              </button>
              <button
                type="button"
                aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
                onClick={() => void togglePlay()}
                className="w-12 h-12 rounded-full flex items-center justify-center cursor-pointer"
                style={{ backgroundColor: palette.primaryButtonBg, color: palette.primaryButtonText }}
              >
                {isPlaying ? <Pause className="w-5 h-5" fill="currentColor" /> : <Play className="w-5 h-5 ml-0.5" fill="currentColor" />}
              </button>
              <button
                type="button"
                aria-label="Próxima"
                onClick={() => void nextTrack()}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
                style={{ color: palette.text }}
              >
                <SkipForward className="w-5 h-5" fill="currentColor" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Contextual Bottom Sheets Inside Fullscreen Player */}
      {sheet !== 'none' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Opções do reprodutor"
          className="fixed inset-0 z-60 flex items-end bg-black/70 backdrop-blur-xs"
          onClick={() => setSheet('none')}
        >
          <div
            className="w-full max-h-[82vh] overflow-y-auto rounded-t-3xl p-4 pb-safe flex flex-col gap-3 nm-animate-in"
            style={{ backgroundColor: palette.surfaceElevated, color: palette.text }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full mx-auto" style={{ backgroundColor: palette.borderSubtle }} />

            {sheet === 'options' && (
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between px-2 pb-2" style={{ borderBottom: `1px solid ${palette.borderSubtle}` }}>
                  <span className="text-sm font-bold">Opções da reprodução</span>
                  <button
                    type="button"
                    aria-label="Fechar opções"
                    onClick={() => setSheet('none')}
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Playback speed pills */}
                <div className="px-2 py-2 flex flex-col gap-2">
                  <span className="text-xs font-semibold" style={{ color: palette.textSecondary }}>
                    Velocidade de reprodução ({settings.playbackSpeed}x)
                  </span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[0.75, 1, 1.25, 1.5, 2].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => updateSettings({ playbackSpeed: spd })}
                        className="min-h-[38px] rounded-xl text-xs font-semibold tabular-nums cursor-pointer"
                        style={{
                          backgroundColor: settings.playbackSpeed === spd ? dynamicAccent : palette.surface,
                          color: settings.playbackSpeed === spd ? palette.accentTextOnPrimary : palette.text,
                        }}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                </div>

                {linkedMv && (
                  <button
                    type="button"
                    onClick={() => {
                      setSheet('none');
                      closeExpandedPlayer();
                      openVideoModal(linkedMv);
                    }}
                    className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
                  >
                    <Film className="w-4 h-4" style={{ color: dynamicAccent }} />
                    Abrir Videoclipe vinculado
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setSheet('eq')}
                  className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
                >
                  <Sliders className="w-4 h-4" />
                  Equalizador inline
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSheet('none');
                    closeExpandedPlayer();
                    onOpenAudioLab();
                  }}
                  className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
                >
                  <Sliders className="w-4 h-4" style={{ color: dynamicAccent }} />
                  Abrir Audio Lab completo
                </button>

                <button
                  type="button"
                  onClick={() => {
                    void handleShare();
                    setSheet('none');
                  }}
                  className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  Compartilhar faixa
                </button>

                <button
                  type="button"
                  onClick={() => setSheet('info')}
                  className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer"
                >
                  <Info className="w-4 h-4" />
                  Informações técnicas do arquivo
                </button>
              </div>
            )}

            {sheet === 'eq' && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold">Equalizador & DSP</span>
                  <button
                    type="button"
                    onClick={() => setSheet('none')}
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <EqualizerPanel
                  showLiveCurve
                  onExpand={() => {
                    setSheet('none');
                    closeExpandedPlayer();
                    onOpenAudioLab();
                  }}
                />
              </div>
            )}

            {sheet === 'sleep' && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold">Timer de Sono</span>
                  {sleepTimer.mode !== 'off' && (
                    <button
                      type="button"
                      onClick={() => {
                        cancelSleepTimer();
                        setSheet('none');
                      }}
                      className="text-xs font-semibold cursor-pointer"
                      style={{ color: '#FB7185' }}
                    >
                      Desativar
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[5, 10, 15, 30, 45, 60].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        startSleepTimer('minutes', m, true);
                        setSheet('none');
                      }}
                      className="min-h-[42px] rounded-xl text-xs font-semibold tabular-nums cursor-pointer"
                      style={{ backgroundColor: palette.surface, color: palette.text }}
                    >
                      {m} min
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      startSleepTimer('end-of-track', 0, true);
                      setSheet('none');
                    }}
                    className="min-h-[42px] rounded-xl text-xs font-semibold cursor-pointer"
                    style={{ backgroundColor: palette.surface, color: palette.text }}
                  >
                    Fim da faixa
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      startSleepTimer('end-of-album', 0, true);
                      setSheet('none');
                    }}
                    className="min-h-[42px] rounded-xl text-xs font-semibold cursor-pointer"
                    style={{ backgroundColor: palette.surface, color: palette.text }}
                  >
                    Fim do álbum
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      startSleepTimer('end-of-playlist', 0, true);
                      setSheet('none');
                    }}
                    className="min-h-[42px] rounded-xl text-xs font-semibold cursor-pointer"
                    style={{ backgroundColor: palette.surface, color: palette.text }}
                  >
                    Fim da fila
                  </button>
                </div>
              </div>
            )}

            {sheet === 'playlist' && currentMedia && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between pb-1">
                  <span className="text-sm font-bold">Adicionar à playlist</span>
                  <button
                    type="button"
                    onClick={() => setSheet('none')}
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {playlists.filter((p) => !p.smartRules).length === 0 ? (
                  <p className="text-xs py-4 text-center" style={{ color: palette.textSecondary }}>
                    Nenhuma playlist manual disponível. Crie uma na aba Playlists.
                  </p>
                ) : (
                  playlists
                    .filter((p) => !p.smartRules)
                    .map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => {
                          void addTracksToPlaylist(pl.id, [currentMedia.id]);
                          setSheet('none');
                        }}
                        className="w-full min-h-[48px] px-3 rounded-xl flex items-center justify-between text-sm cursor-pointer"
                        style={{ backgroundColor: palette.surface }}
                      >
                        <span className="font-medium truncate">{pl.name}</span>
                        <span className="text-xs tabular-nums" style={{ color: palette.textSecondary }}>
                          {resolvePlaylistTracks(pl).length}
                        </span>
                      </button>
                    ))
                )}
              </div>
            )}

            {sheet === 'info' && currentMedia && (
              <div className="flex flex-col gap-2.5 text-xs">
                <div className="flex items-center justify-between pb-1">
                  <span className="text-sm font-bold">Detalhes técnicos</span>
                  <button
                    type="button"
                    onClick={() => setSheet('none')}
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl" style={{ backgroundColor: palette.surface }}>
                  <div>
                    <p style={{ color: palette.textSecondary }}>Formato</p>
                    <p className="font-semibold mt-0.5">{currentMedia.format}</p>
                  </div>
                  <div>
                    <p style={{ color: palette.textSecondary }}>Tamanho</p>
                    <p className="font-semibold mt-0.5 tabular-nums">{formatBytes(currentMedia.sizeBytes)}</p>
                  </div>
                  <div>
                    <p style={{ color: palette.textSecondary }}>Álbum</p>
                    <p className="font-semibold mt-0.5 truncate">{currentMedia.album}</p>
                  </div>
                  <div>
                    <p style={{ color: palette.textSecondary }}>Reproduções</p>
                    <p className="font-semibold mt-0.5 tabular-nums">{currentMedia.playCount}x</p>
                  </div>
                  <div className="col-span-2">
                    <p style={{ color: palette.textSecondary }}>SHA-256</p>
                    <p className="font-mono-tabular truncate mt-0.5">
                      {currentMedia.sha256 ?? 'Arquivo local (IndexedDB)'}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      <QuickMetadataEditModal media={editingMedia} onClose={() => setEditingMedia(null)} />
    </div>
  );
};
