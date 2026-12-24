import React from 'react';
import { MediaItem, Playlist } from '../types/media';
import { MediaArtwork } from './NeutralCover';

interface PlaylistMosaicCoverProps {
  playlist?: Playlist;
  customCover?: string;
  alt?: string;
  tracks: MediaItem[];
  className?: string;
  iconSize?: number;
}

export const PlaylistMosaicCover: React.FC<PlaylistMosaicCoverProps> = ({
  playlist,
  customCover,
  alt,
  tracks,
  className = 'w-full h-full',
  iconSize = 24,
}) => {
  const coverSrc = customCover ?? playlist?.coverUrl;
  const coverAlt = alt ?? playlist?.name ?? 'Playlist';
  const coverKey = playlist?.id ?? coverAlt;

  if (coverSrc) {
    return (
      <MediaArtwork
        src={coverSrc}
        alt={coverAlt}
        kind="music"
        className={`${className} object-cover`}
        iconSize={iconSize}
      />
    );
  }

  const covers = tracks
    .map((t) => t.thumbnailUrl || t.coverUrl)
    .filter((src): src is string => Boolean(src));
  const uniqueCovers = Array.from(new Set(covers)).slice(0, 4);

  if (uniqueCovers.length >= 2) {
    const slots = [0, 1, 2, 3].map((idx) => uniqueCovers[idx % uniqueCovers.length]);
    return (
      <div className={`${className} grid grid-cols-2 grid-rows-2 overflow-hidden`}>
        {slots.map((src, idx) => (
          <img
            key={`${coverKey}-m-${idx}`}
            src={src}
            alt=""
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ))}
      </div>
    );
  }

  return (
    <MediaArtwork
      src={uniqueCovers[0]}
      alt={coverAlt}
      kind="music"
      className={`${className} object-cover`}
      iconSize={iconSize}
    />
  );
};
