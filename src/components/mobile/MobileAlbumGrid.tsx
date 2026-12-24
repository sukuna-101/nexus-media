import React, { useMemo } from 'react';
import { ArrowLeft, Disc3, Play } from 'lucide-react';
import { MediaArtwork } from '../NeutralCover';
import { useNexus } from '../../context/NexusContext';
import { MediaItem } from '../../types/media';
import { groupMobileAlbums, MobileAlbumGroup, MobileSurfacePalette } from '../../utils/mobileMusicData';
import { MobileTrackList } from './MobileTrackList';

interface MobileAlbumGridProps {
  visibleMusic: MediaItem[];
  palette: MobileSurfacePalette;
  selectedAlbumKey: string | null;
  onSelectAlbum: (key: string | null) => void;
}

export const MobileAlbumGrid: React.FC<MobileAlbumGridProps> = ({
  visibleMusic,
  palette,
  selectedAlbumKey,
  onSelectAlbum,
}) => {
  const { playItem, openAddContentModal } = useNexus();

  const albums = useMemo(() => groupMobileAlbums(visibleMusic), [visibleMusic]);

  const selectedAlbum: MobileAlbumGroup | null = useMemo(
    () => (selectedAlbumKey ? albums.find((a) => a.key === selectedAlbumKey) ?? null : null),
    [albums, selectedAlbumKey]
  );

  if (selectedAlbum) {
    return (
      <div className="flex flex-col gap-4 pb-4 nm-animate-in">
        <button
          type="button"
          onClick={() => onSelectAlbum(null)}
          className="min-h-[44px] px-2 -ml-2 flex items-center gap-1.5 text-sm font-semibold w-fit cursor-pointer"
          style={{ color: palette.text }}
        >
          <ArrowLeft className="w-5 h-5" />
          Álbuns
        </button>

        <div
          className="rounded-2xl p-4 flex items-center gap-4"
          style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
        >
          <MediaArtwork
            src={selectedAlbum.cover}
            alt={selectedAlbum.album}
            kind="album"
            iconSize={28}
            className="w-22 h-22 rounded-xl object-cover shrink-0 shadow-lg"
          />
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold leading-snug line-clamp-2" style={{ color: palette.text }}>
              {selectedAlbum.album}
            </h1>
            <p className="text-xs truncate mt-0.5" style={{ color: palette.textSecondary }}>
              {selectedAlbum.artist}
            </p>
            <p className="text-[11px] mt-1 tabular-nums" style={{ color: palette.textMuted }}>
              {selectedAlbum.tracks.length} {selectedAlbum.tracks.length === 1 ? 'faixa' : 'faixas'}
            </p>
          </div>
        </div>

        <MobileTrackList tracks={selectedAlbum.tracks} palette={palette} showImportButton={false} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 pt-2 pb-4 nm-animate-in">
      <div className="flex items-center justify-between px-1">
        <span className="text-sm font-semibold tabular-nums" style={{ color: palette.text }}>
          {albums.length} {albums.length === 1 ? 'Álbum' : 'Álbuns'}
        </span>
      </div>

      {albums.length === 0 ? (
        <div
          className="rounded-2xl p-6 text-center flex flex-col items-center gap-3 nm-animate-in"
          style={{
            background: `radial-gradient(circle at 50% 0%, ${palette.accentSoft}, transparent 65%), ${palette.surface}`,
            border: `1px solid ${palette.borderSubtle}`,
          }}
        >
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center"
            style={{
              backgroundColor: palette.accentSoft,
              border: `1px solid ${palette.borderSubtle}`,
              color: palette.accent,
            }}
            aria-hidden="true"
          >
            <Disc3 className="w-5 h-5" />
          </div>
          <div className="flex flex-col gap-1 max-w-xs">
            <h3 className="font-display text-lg font-bold leading-snug" style={{ color: palette.text }}>
              Seus álbuns ainda estão vazios
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: palette.textSecondary }}>
              Quando suas músicas forem identificadas, seus álbuns aparecerão aqui.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openAddContentModal('files')}
            className="min-h-[42px] px-4 rounded-full text-xs font-semibold cursor-pointer nm-btn-press"
            style={{ backgroundColor: palette.accent, color: palette.accentTextOnPrimary }}
          >
            Adicionar músicas
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {albums.map((alb) => (
            <div
              key={alb.key}
              className="flex flex-col gap-1.5"
            >
              <div className="relative aspect-square rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => onSelectAlbum(alb.key)}
                  aria-label={`Abrir álbum ${alb.album}`}
                  className="block w-full h-full cursor-pointer active:scale-[0.98] transition-transform"
                >
                  <MediaArtwork
                    src={alb.cover}
                    alt={alb.album}
                    kind="album"
                    iconSize={32}
                    className="w-full h-full object-cover"
                  />
                </button>
                <button
                  type="button"
                  aria-label={`Reproduzir álbum ${alb.album}`}
                  onClick={() => void playItem(alb.tracks[0], alb.tracks)}
                  className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-black/65 text-white flex items-center justify-center backdrop-blur-xs cursor-pointer active:scale-95"
                >
                  <Play className="w-3.5 h-3.5 ml-0.5" fill="currentColor" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => onSelectAlbum(alb.key)}
                className="text-left min-w-0 cursor-pointer"
              >
                <p className="text-sm font-semibold truncate" style={{ color: palette.text }}>
                  {alb.album}
                </p>
                <p className="text-xs truncate" style={{ color: palette.textSecondary }}>
                  {alb.artist} · {alb.tracks.length}
                </p>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
