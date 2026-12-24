import React from 'react';
import { ListMusic, Pause, Play, SkipForward, Sliders } from 'lucide-react';
import { MediaArtwork } from '../NeutralCover';
import { useNexus, usePlaybackTime } from '../../context/NexusContext';
import { MobileSurfacePalette } from '../../utils/mobileMusicData';

interface MobileMiniPlayerProps {
  palette: MobileSurfacePalette;
  onOpenQueue: () => void;
  onOpenEq?: () => void;
  embedded?: boolean;
}

export const MobileMiniPlayer: React.FC<MobileMiniPlayerProps> = ({
  palette,
  onOpenQueue,
  onOpenEq,
  embedded = false,
}) => {
  const {
    currentMedia,
    isPlaying,
    eq,
    togglePlay,
    nextTrack,
    openExpandedPlayer,
  } = useNexus();
  const { currentTime, duration } = usePlaybackTime();

  if (!currentMedia) return null;

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      role="region"
      aria-label="Mini-player persistente"
      className={
        embedded
          ? 'w-full nm-theme-surface'
          : 'fixed bottom-0 left-0 right-0 z-30 pb-safe md:hidden backdrop-blur-lg nm-theme-surface'
      }
      style={{
        backgroundColor: embedded ? 'transparent' : palette.glass,
        borderTop: `1px solid ${palette.borderSubtle}`,
      }}
    >
      {/* Thin 2px progress track across top edge */}
      <div className="h-[2px] w-full" style={{ backgroundColor: palette.borderSubtle }}>
        <div
          className="h-full transition-all duration-200"
          style={{
            width: `${progress}%`,
            backgroundColor: palette.accent,
            boxShadow: isPlaying ? `0 0 8px ${palette.accent}` : 'none',
          }}
        />
      </div>

      <div className="h-[54px] px-3 flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={openExpandedPlayer}
          aria-label={`Abrir reprodutor de ${currentMedia.title}`}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer active:opacity-80"
        >
          <div
            className="w-[38px] h-[38px] rounded-lg overflow-hidden shrink-0 border transition-colors"
            style={{
              borderColor: isPlaying ? palette.borderAccent : palette.borderSubtle,
            }}
          >
            <MediaArtwork
              src={currentMedia.coverUrl}
              alt={currentMedia.title}
              kind="music"
              iconSize={16}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold truncate leading-tight" style={{ color: palette.text }}>
              {currentMedia.title}
            </p>
            <p className="text-[11px] truncate mt-0.5" style={{ color: palette.textSecondary }}>
              {currentMedia.artist} · {currentMedia.format}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          {onOpenEq && (
            <button
              type="button"
              aria-label="Abrir equalizador rápido"
              onClick={onOpenEq}
              className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer nm-btn-press"
              style={{
                color: eq.enabled ? palette.accent : palette.textSecondary,
                backgroundColor: eq.enabled ? palette.accentSoft : 'transparent',
              }}
            >
              <Sliders className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            aria-label={isPlaying ? 'Pausar reprodução' : 'Iniciar reprodução'}
            onClick={() => void togglePlay()}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer nm-btn-press"
            style={{ color: palette.text }}
          >
            {isPlaying ? (
              <Pause className="w-5 h-5" fill="currentColor" />
            ) : (
              <Play className="w-5 h-5 ml-0.5" fill="currentColor" />
            )}
          </button>

          <button
            type="button"
            aria-label="Próxima faixa"
            onClick={() => void nextTrack()}
            className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer nm-btn-press"
            style={{ color: palette.text }}
          >
            <SkipForward className="w-4 h-4" fill="currentColor" />
          </button>

          <button
            type="button"
            aria-label="Abrir fila de reprodução"
            onClick={onOpenQueue}
            className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer nm-btn-press"
            style={{ color: palette.textSecondary }}
          >
            <ListMusic className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
};
