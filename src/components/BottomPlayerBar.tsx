import React from 'react';
import {
  Heart,
  ListOrdered,
  Maximize2,
  Pause,
  Pencil,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useNexus, usePlaybackTime } from '../context/NexusContext';
import { MediaItem } from '../types/media';
import { formatDuration } from '../utils/classifier';
import { MediaArtwork } from './NeutralCover';
import { QuickMetadataEditModal } from './QuickMetadataEditModal';

interface BottomPlayerBarProps {
  onToggleQueue: () => void;
}

export const BottomPlayerBar: React.FC<BottomPlayerBarProps> = ({ onToggleQueue }) => {
  const {
    currentMedia,
    isPlaying,
    volume,
    muted,
    shuffle,
    repeat,
    togglePlay,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    toggleFavorite,
    setActiveSection,
    openExpandedPlayer,
  } = useNexus();
  const { currentTime, duration } = usePlaybackTime();
  const [editingMedia, setEditingMedia] = React.useState<MediaItem | null>(null);

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <footer
      aria-label="Barra de reprodução persistente"
      className="hidden md:flex h-[70px] px-4 lg:px-5 border-t items-center justify-between gap-4 shrink-0"
      style={{
        backgroundColor: 'var(--nm-surface)',
        borderColor: 'var(--nm-border)',
      }}
    >
      {/* Left: Track Info + Favorite */}
      <div className="flex items-center gap-2.5 w-[240px] lg:w-[290px] min-w-0 shrink-0">
        <button
          type="button"
          onClick={openExpandedPlayer}
          title="Expandir reprodutor"
          aria-label="Abrir reprodutor expandido"
          className="w-11 h-11 rounded-lg overflow-hidden border shrink-0 cursor-pointer hover:scale-105 transition-transform"
          style={{ borderColor: 'var(--nm-border-subtle)' }}
        >
          <MediaArtwork
            src={currentMedia?.coverUrl}
            alt={currentMedia?.title ?? ''}
            kind={currentMedia?.category ?? 'music'}
            className="w-full h-full object-cover"
            iconSize={17}
          />
        </button>

        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={openExpandedPlayer}
            className="block w-full text-left text-xs font-semibold truncate cursor-pointer hover:underline"
            style={{ color: 'var(--nm-text)' }}
          >
            {currentMedia?.title ?? 'Pronto para reproduzir'}
          </button>
          {currentMedia ? (
            <div className="flex items-center gap-1 min-w-0">
              <button
                type="button"
                onClick={() => setEditingMedia(currentMedia)}
                title="Editar metadados da faixa"
                className="text-[11px] truncate text-left cursor-pointer hover:underline flex items-center gap-1"
                style={{ color: 'var(--nm-text-secondary)' }}
              >
                <span className="truncate">{currentMedia.artist}</span>
                <Pencil className="w-2.5 h-2.5 shrink-0 opacity-70" />
              </button>
              {currentMedia.metadataInferred && (
                <span
                  className="text-[9px] px-1 rounded border shrink-0 whitespace-nowrap hidden lg:inline-block"
                  style={{
                    borderColor: 'var(--nm-border-subtle)',
                    color: 'var(--nm-text-muted)',
                  }}
                >
                  do nome do arquivo
                </span>
              )}
            </div>
          ) : (
            <p className="text-[11px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
              NEXUS MEDIA
            </p>
          )}
        </div>

        {currentMedia && (
          <button
            type="button"
            aria-label={currentMedia.favorite ? 'Remover dos favoritos' : 'Favoritar faixa atual'}
            onClick={() => void toggleFavorite(currentMedia.id)}
            className="p-1.5 rounded-md hover:opacity-80 cursor-pointer shrink-0"
            style={{ color: currentMedia.favorite ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)' }}
          >
            <Heart className="w-3.5 h-3.5" fill={currentMedia.favorite ? 'currentColor' : 'none'} />
          </button>
        )}
      </div>

      {/* Center: Transport + Progress */}
      <div className="flex-1 max-w-[540px] flex flex-col items-center gap-1.5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Aleatório"
            aria-pressed={shuffle}
            onClick={toggleShuffle}
            className="p-1.5 rounded-md hover:opacity-85 cursor-pointer"
            style={{ color: shuffle ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)' }}
          >
            <Shuffle className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Anterior"
            onClick={() => void prevTrack()}
            className="p-1.5 rounded-md hover:opacity-85 cursor-pointer"
            style={{ color: 'var(--nm-text)' }}
          >
            <SkipBack className="w-4 h-4" fill="currentColor" />
          </button>
          <button
            type="button"
            aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
            onClick={() => void togglePlay()}
            className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95 shadow-sm"
            style={{
              backgroundColor: 'var(--nm-accent)',
              color: 'var(--nm-accent-btn-text)',
            }}
          >
            {isPlaying ? <Pause className="w-4 h-4" fill="currentColor" /> : <Play className="w-4 h-4 ml-0.5" fill="currentColor" />}
          </button>
          <button
            type="button"
            aria-label="Próxima"
            onClick={() => void nextTrack()}
            className="p-1.5 rounded-md hover:opacity-85 cursor-pointer"
            style={{ color: 'var(--nm-text)' }}
          >
            <SkipForward className="w-4 h-4" fill="currentColor" />
          </button>
          <button
            type="button"
            aria-label={`Repetição: ${repeat}`}
            onClick={cycleRepeat}
            className="p-1.5 rounded-md hover:opacity-85 cursor-pointer"
            style={{ color: repeat !== 'off' ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)' }}
          >
            {repeat === 'one' ? <Repeat1 className="w-3.5 h-3.5" /> : <Repeat className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="w-full flex items-center gap-2 text-[10px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
          <span className="w-9 text-right">{formatDuration(currentTime)}</span>
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.1}
            value={currentTime}
            aria-label="Progresso na barra inferior"
            onChange={(e) => seekTo(Number(e.target.value))}
            className="nm-range flex-1"
            style={{
              background: `linear-gradient(to right, var(--nm-accent-bright) ${progress}%, var(--nm-slider-track) ${progress}%)`,
            }}
          />
          <span className="w-9">{formatDuration(duration)}</span>
        </div>
      </div>

      {/* Right: Volume + Queue + EQ + Expand */}
      <div className="flex items-center justify-end gap-2 w-[230px] lg:w-[270px] shrink-0">
        <button
          type="button"
          aria-label={muted ? 'Ativar som' : 'Silenciar'}
          onClick={toggleMute}
          className="p-1.5 rounded-md hover:opacity-85 cursor-pointer"
          style={{ color: 'var(--nm-text-secondary)' }}
        >
          {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={muted ? 0 : volume}
          aria-label="Volume"
          onChange={(e) => setVolume(Number(e.target.value))}
          className="nm-range w-20"
        />
        <button
          type="button"
          aria-label="Abrir fila de reprodução"
          title="Fila de reprodução"
          onClick={onToggleQueue}
          className="p-2 rounded-lg border hover:opacity-85 cursor-pointer"
          style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
        >
          <ListOrdered className="w-4 h-4" />
        </button>
        <button
          type="button"
          aria-label="Abrir Audio Lab e Equalizador"
          title="Audio Lab & Equalizador"
          onClick={() => setActiveSection('audio-lab')}
          className="p-2 rounded-lg border hover:opacity-85 cursor-pointer"
          style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
        >
          <Sliders className="w-4 h-4" />
        </button>
        <button
          type="button"
          aria-label="Expandir reprodutor"
          title="Expandir reprodutor"
          onClick={openExpandedPlayer}
          className="p-2 rounded-lg border hover:opacity-85 cursor-pointer"
          style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>
      <QuickMetadataEditModal media={editingMedia} onClose={() => setEditingMedia(null)} />
    </footer>
  );
};
