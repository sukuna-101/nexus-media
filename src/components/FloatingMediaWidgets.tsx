import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Headphones,
  Maximize2,
  Move,
  Music2,
  Pause,
  PictureInPicture2,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useNexus, usePlaybackTime } from '../context/NexusContext';
import { syncNativeFloatingLyrics } from '../services/nativeBridge';
import { parseLyrics } from '../utils/lyrics';

/**
 * Draggable & resizable in-app floating video popup (Lark Player style)
 * plus a draggable floating synchronized lyrics window (with optional native Android overlay sync).
 */
export const FloatingMediaWidgets: React.FC = () => {
  const {
    floatingVideoItem,
    closeFloatingVideo,
    openVideoModal,
    getBlobForMedia,
    updateVideoPosition,
    playItem,
    pushToast,
    currentMedia,
    isPlaying,
    togglePlay,
    settings,
    updateSettings,
  } = useNexus();
  const { currentTime } = usePlaybackTime();

  // --- Floating Video Popup State ---
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [vidPlaying, setVidPlaying] = useState(true);
  const [vidMuted, setVidMuted] = useState(false);
  const [audioOnly, setAudioOnly] = useState(false);
  const [vidPos, setVidPos] = useState<{ x: number; y: number }>({ x: 16, y: 16 }); // offsets from right/bottom
  const [vidWidth, setVidWidth] = useState(296);
  const vidDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    if (!floatingVideoItem) {
      setVideoUrl(null);
      setAudioOnly(false);
      return;
    }
    let revoked: string | null = null;
    let active = true;
    (async () => {
      const blob = await getBlobForMedia(floatingVideoItem.item);
      if (!active) return;
      if (blob) {
        revoked = URL.createObjectURL(blob);
        setVideoUrl(revoked);
      } else {
        setVideoUrl(null);
      }
    })();
    return () => {
      active = false;
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [floatingVideoItem, getBlobForMedia]);

  // --- Floating Lyrics State ---
  const [lyricsPos, setLyricsPos] = useState<{ x: number; y: number }>({ x: 16, y: 88 }); // top-center/right offset
  const lyricsDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const parsedLyrics = useMemo(() => {
    if (!currentMedia?.lyrics) return [];
    return parseLyrics(currentMedia.lyrics);
  }, [currentMedia?.lyrics]);

  const activeLyricLine = useMemo(() => {
    if (parsedLyrics.length === 0) return '';
    const offset = currentMedia?.lyricsOffsetSec ?? 0;
    const t = currentTime + offset;
    let best = '';
    for (const line of parsedLyrics) {
      if (line.timeSec !== null && line.timeSec <= t + 0.15) {
        best = line.text;
      }
    }
    return best || parsedLyrics.find((l) => l.text.trim().length > 0)?.text || '';
  }, [currentMedia?.lyricsOffsetSec, currentTime, parsedLyrics]);

  // Push lyric line updates to native Android overlay service when active
  useEffect(() => {
    if (!settings.floatingLyricsEnabled || !currentMedia) {
      void syncNativeFloatingLyrics('');
      return;
    }
    void syncNativeFloatingLyrics(
      activeLyricLine || `${currentMedia.title} — ${currentMedia.artist}`,
      currentMedia.title,
      currentMedia.artist
    );
  }, [activeLyricLine, currentMedia, settings.floatingLyricsEnabled]);

  const togglePiP = async () => {
    const v = videoRef.current;
    if (!v || !document.pictureInPictureEnabled) {
      pushToast('Picture-in-Picture não suportado neste navegador.', 'warning');
      return;
    }
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await v.requestPictureInPicture();
    } catch {
      pushToast('Não foi possível abrir PiP.', 'warning');
    }
  };

  return (
    <>
      {/* Draggable & Resizable Floating Video Popup */}
      {floatingVideoItem && (
        <div
          role="region"
          aria-label={`Vídeo flutuante: ${floatingVideoItem.item.title}`}
          className="fixed z-40 rounded-2xl border overflow-hidden shadow-2xl flex flex-col nm-animate-in"
          style={{
            right: `${vidPos.x}px`,
            bottom: `${vidPos.y + 72}px`,
            width: `${vidWidth}px`,
            maxWidth: 'calc(100vw - 24px)',
            backgroundColor: 'var(--nm-surface-elevated)',
            borderColor: 'var(--nm-border)',
          }}
        >
          {/* Drag Bar */}
          <div
            className="px-2.5 py-1.5 flex items-center justify-between gap-2 cursor-move select-none touch-none"
            style={{ backgroundColor: 'var(--nm-surface)', borderBottom: '1px solid var(--nm-border-subtle)' }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              vidDragRef.current = { startX: e.clientX, startY: e.clientY, origX: vidPos.x, origY: vidPos.y };
            }}
            onPointerMove={(e) => {
              if (!vidDragRef.current) return;
              const dx = vidDragRef.current.startX - e.clientX;
              const dy = vidDragRef.current.startY - e.clientY;
              setVidPos({
                x: Math.max(8, Math.min(window.innerWidth - 160, vidDragRef.current.origX + dx)),
                y: Math.max(0, Math.min(window.innerHeight - 180, vidDragRef.current.origY + dy)),
              });
            }}
            onPointerUp={() => {
              vidDragRef.current = null;
            }}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <Move className="w-3 h-3 shrink-0" style={{ color: 'var(--nm-text-muted)' }} />
              <span className="text-[11px] font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                {floatingVideoItem.item.title}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                aria-label="Alternar tamanho"
                onClick={() => setVidWidth((w) => (w < 340 ? 380 : 256))}
                className="p-1 rounded cursor-pointer hover:opacity-80"
                style={{ color: 'var(--nm-text-secondary)' }}
                title="Redimensionar janela"
              >
                <span className="text-[10px] font-mono font-bold">{vidWidth < 340 ? '+' : '−'}</span>
              </button>
              <button
                type="button"
                aria-label="Expandir vídeo"
                onClick={() => {
                  const t = videoRef.current?.currentTime ?? 0;
                  void updateVideoPosition(floatingVideoItem.item.id, t);
                  const it = floatingVideoItem.item;
                  closeFloatingVideo();
                  openVideoModal({ ...it, lastPositionSec: t });
                }}
                className="p-1 rounded cursor-pointer hover:opacity-80"
                style={{ color: 'var(--nm-text-secondary)' }}
                title="Voltar para tela cheia"
              >
                <Maximize2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                aria-label="Fechar janela flutuante"
                onClick={() => {
                  if (videoRef.current && videoRef.current.currentTime > 1) {
                    void updateVideoPosition(floatingVideoItem.item.id, videoRef.current.currentTime);
                  }
                  closeFloatingVideo();
                }}
                className="p-1 rounded cursor-pointer hover:opacity-80"
                style={{ color: 'var(--nm-text-secondary)' }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Media Stage (keeps playing audio when minimized to Audio-Only) */}
          <div className={`relative bg-black ${audioOnly ? 'h-14 flex items-center px-3 gap-2' : 'aspect-video'}`}>
            {videoUrl && (
              <video
                ref={videoRef}
                src={videoUrl}
                autoPlay
                playsInline
                muted={vidMuted}
                onLoadedMetadata={(e) => {
                  if (floatingVideoItem.startTimeSec > 1) {
                    e.currentTarget.currentTime = floatingVideoItem.startTimeSec;
                  }
                }}
                onPlay={() => setVidPlaying(true)}
                onPause={() => setVidPlaying(false)}
                className={audioOnly ? 'sr-only' : 'w-full h-full object-contain'}
              />
            )}
            {audioOnly && (
              <>
                <Headphones className="w-5 h-5 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold text-white truncate">Modo Áudio em segundo plano</p>
                  <p className="text-[10px] text-neutral-400 truncate">{floatingVideoItem.item.title}</p>
                </div>
              </>
            )}
          </div>

          {/* Mini Controls */}
          <div
            className="px-2.5 py-1.5 flex items-center justify-between gap-1.5"
            style={{ backgroundColor: 'var(--nm-surface)' }}
          >
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label={vidPlaying ? 'Pausar' : 'Reproduzir'}
                onClick={() => {
                  const v = videoRef.current;
                  if (!v) return;
                  if (v.paused) void v.play();
                  else v.pause();
                }}
                className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
                style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                {vidPlaying ? <Pause className="w-3 h-3" fill="currentColor" /> : <Play className="w-3 h-3 ml-0.5" fill="currentColor" />}
              </button>
              <button
                type="button"
                aria-label={vidMuted ? 'Ativar som' : 'Silenciar'}
                onClick={() => setVidMuted((m) => !m)}
                className="p-1.5 rounded-lg cursor-pointer"
                style={{ color: 'var(--nm-text-secondary)' }}
              >
                {vidMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setAudioOnly((a) => !a)}
                className="px-2 py-1 rounded-md text-[10px] font-semibold flex items-center gap-1 cursor-pointer border"
                style={{
                  borderColor: audioOnly ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                  color: audioOnly ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)',
                }}
                title="Continuar apenas com áudio"
              >
                <Headphones className="w-3 h-3" />
                {audioOnly ? 'Ver vídeo' : 'Só áudio'}
              </button>
              {!audioOnly && (
                <button
                  type="button"
                  aria-label="Abrir Picture-in-Picture do sistema"
                  onClick={() => void togglePiP()}
                  className="p-1.5 rounded-lg cursor-pointer"
                  style={{ color: 'var(--nm-text-secondary)' }}
                  title="PiP do sistema"
                >
                  <PictureInPicture2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const it = floatingVideoItem.item;
                  closeFloatingVideo();
                  void playItem(it, undefined, false, {
                    startPositionSec: videoRef.current?.currentTime ?? floatingVideoItem.startTimeSec,
                  });
                }}
                className="px-2 py-1 rounded-md text-[10px] font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--nm-surface-muted)', color: 'var(--nm-text)' }}
                title="Enviar faixa para o reprodutor de áudio principal"
              >
                No player
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Draggable Floating Synchronized Lyrics Overlay */}
      {settings.floatingLyricsEnabled && currentMedia && (
        <div
          role="region"
          aria-label="Letra flutuante"
          className="fixed z-40 rounded-2xl border px-3.5 py-2.5 shadow-2xl backdrop-blur-md flex items-center gap-2.5 max-w-[min(92vw,380px)] cursor-move select-none touch-none nm-animate-in"
          style={{
            top: `${lyricsPos.y}px`,
            right: `${lyricsPos.x}px`,
            backgroundColor: 'rgba(10, 9, 14, 0.86)',
            borderColor: 'var(--nm-border)',
            color: '#ffffff',
          }}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            lyricsDragRef.current = { startX: e.clientX, startY: e.clientY, origX: lyricsPos.x, origY: lyricsPos.y };
          }}
          onPointerMove={(e) => {
            if (!lyricsDragRef.current) return;
            const dx = lyricsDragRef.current.startX - e.clientX;
            const dy = e.clientY - lyricsDragRef.current.startY;
            setLyricsPos({
              x: Math.max(8, Math.min(window.innerWidth - 180, lyricsDragRef.current.origX + dx)),
              y: Math.max(12, Math.min(window.innerHeight - 100, lyricsDragRef.current.origY + dy)),
            });
          }}
          onPointerUp={() => {
            lyricsDragRef.current = null;
          }}
        >
          <Music2 className="w-4 h-4 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold leading-snug line-clamp-2 text-white">
              {activeLyricLine || `${currentMedia.title} — ${currentMedia.artist}`}
            </p>
            <p className="text-[10px] text-neutral-300 truncate mt-0.5">
              {currentMedia.title}
            </p>
          </div>
          <button
            type="button"
            aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
            onClick={() => void togglePlay()}
            className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer shrink-0"
          >
            {isPlaying ? <Pause className="w-3 h-3" fill="currentColor" /> : <Play className="w-3 h-3" fill="currentColor" />}
          </button>
          <button
            type="button"
            aria-label="Fechar letra flutuante"
            onClick={() => updateSettings({ floatingLyricsEnabled: false })}
            className="p-1 rounded-full hover:bg-white/15 cursor-pointer shrink-0 text-neutral-300"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
};
