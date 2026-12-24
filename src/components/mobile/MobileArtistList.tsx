import React, { useMemo } from 'react';
import { ArrowLeft, ChevronRight, Mic2 } from 'lucide-react';
import { MediaArtwork } from '../NeutralCover';
import { MediaItem } from '../../types/media';
import { normalizeGroupKey } from '../../utils/classifier';
import { groupMobileArtists, MobileArtistGroup, MobileSurfacePalette } from '../../utils/mobileMusicData';
import { MobileTrackList } from './MobileTrackList';

interface MobileArtistListProps {
  visibleMusic: MediaItem[];
  palette: MobileSurfacePalette;
  selectedArtistName: string | null;
  onSelectArtist: (artist: string | null) => void;
  onNavigateToTracks?: () => void;
}

const AVATAR_TONES = ['#1E40AF', '#7E22CE', '#991B1B', '#0F766E', '#8D764C'];

export const MobileArtistList: React.FC<MobileArtistListProps> = ({
  visibleMusic,
  palette,
  selectedArtistName,
  onSelectArtist,
  onNavigateToTracks,
}) => {
  const artists = useMemo(() => groupMobileArtists(visibleMusic), [visibleMusic]);

  const selectedArtist: MobileArtistGroup | null = useMemo(
    () =>
      selectedArtistName
        ? artists.find(
            (a) =>
              normalizeGroupKey(a.artist, 'artista') ===
              normalizeGroupKey(selectedArtistName, 'artista')
          ) ?? null
        : null,
    [artists, selectedArtistName]
  );

  if (selectedArtist) {
    return (
      <div className="flex flex-col gap-4 pb-4 nm-animate-in">
        <button
          type="button"
          onClick={() => onSelectArtist(null)}
          className="min-h-[44px] px-2 -ml-2 flex items-center gap-1.5 text-sm font-semibold w-fit cursor-pointer"
          style={{ color: palette.text }}
        >
          <ArrowLeft className="w-5 h-5" />
          Artistas
        </button>

        <div
          className="rounded-2xl p-4 flex items-center gap-4"
          style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
        >
          <div className="w-18 h-18 rounded-full overflow-hidden shrink-0 shadow-md">
            <MediaArtwork
              src={selectedArtist.cover}
              alt={selectedArtist.artist}
              kind="artist"
              iconSize={26}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold truncate" style={{ color: palette.text }}>
              {selectedArtist.artist}
            </h1>
            <p className="text-xs mt-0.5 tabular-nums" style={{ color: palette.textSecondary }}>
              {selectedArtist.albumCount} {selectedArtist.albumCount === 1 ? 'álbum' : 'álbuns'} ·{' '}
              {selectedArtist.tracks.length} {selectedArtist.tracks.length === 1 ? 'música' : 'músicas'}
            </p>
          </div>
        </div>

        <MobileTrackList tracks={selectedArtist.tracks} palette={palette} showImportButton={false} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 pt-2 pb-4 nm-animate-in">
      <div className="px-1">
        <span className="text-sm font-semibold tabular-nums" style={{ color: palette.text }}>
          {artists.length} {artists.length === 1 ? 'Artista' : 'Artistas'}
        </span>
      </div>

      {artists.length === 0 ? (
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
            <Mic2 className="w-5 h-5" />
          </div>
          <div className="flex flex-col gap-1 max-w-xs">
            <h3 className="font-display text-lg font-bold leading-snug" style={{ color: palette.text }}>
              Conheça seus artistas
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: palette.textSecondary }}>
              Os artistas das suas músicas serão organizados automaticamente.
            </p>
          </div>
          {onNavigateToTracks && (
            <button
              type="button"
              onClick={onNavigateToTracks}
              className="min-h-[42px] px-4 rounded-full text-xs font-semibold cursor-pointer nm-btn-press"
              style={{ backgroundColor: palette.accent, color: palette.accentTextOnPrimary }}
            >
              Explorar biblioteca
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          {artists.map((art, idx) => (
            <button
              key={art.artist}
              type="button"
              onClick={() => onSelectArtist(art.artist)}
              className="w-full min-h-[60px] px-1 py-1.5 rounded-xl flex items-center justify-between gap-3 text-left cursor-pointer active:opacity-80"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div
                  className="w-12 h-12 rounded-full overflow-hidden flex items-center justify-center text-white font-bold text-base shrink-0"
                  style={{ backgroundColor: AVATAR_TONES[idx % AVATAR_TONES.length] }}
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
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold truncate" style={{ color: palette.text }}>
                    {art.artist}
                  </p>
                  <p className="text-xs truncate tabular-nums" style={{ color: palette.textSecondary }}>
                    {art.albumCount} {art.albumCount === 1 ? 'álbum' : 'álbuns'} · {art.tracks.length}{' '}
                    {art.tracks.length === 1 ? 'música' : 'músicas'}
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 shrink-0" style={{ color: palette.textMuted }} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
