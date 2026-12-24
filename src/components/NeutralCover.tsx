import React, { useMemo, useState } from 'react';
import {
  Disc3,
  FileArchive,
  FileText,
  Film,
  Folder,
  Image as ImageIcon,
  ListMusic,
  Music,
  UserRound,
} from 'lucide-react';
import { MediaCategory } from '../types/media';

export type NeutralCoverKind = MediaCategory | 'playlist' | 'album' | 'artist' | 'folder';

interface NeutralCoverProps {
  kind?: NeutralCoverKind;
  className?: string;
  iconSize?: number;
  label?: string;
  initialsSeed?: string;
}

function deriveInitials(seed?: string): string {
  if (!seed) return '';
  const cleaned = seed
    .replace(/\.[^.]+$/, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .trim();
  if (!cleaned) return '';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] ?? ''}${words[1][0] ?? ''}`.toUpperCase();
}

export const NeutralCover: React.FC<NeutralCoverProps> = ({
  kind = 'music',
  className = 'w-full h-full',
  iconSize = 24,
  label,
  initialsSeed,
}) => {
  const Icon =
    kind === 'video'
      ? Film
      : kind === 'image'
      ? ImageIcon
      : kind === 'document'
      ? FileText
      : kind === 'archive'
      ? FileArchive
      : kind === 'playlist'
      ? ListMusic
      : kind === 'album'
      ? Disc3
      : kind === 'artist'
      ? UserRound
      : kind === 'folder'
      ? Folder
      : Music;

  const initials = useMemo(() => deriveInitials(initialsSeed || label), [initialsSeed, label]);

  return (
    <div
      className={`relative flex flex-col items-center justify-center overflow-hidden select-none ${className}`}
      style={{
        background:
          'linear-gradient(145deg, var(--nm-surface-elevated) 0%, var(--nm-surface) 60%, var(--nm-accent-soft) 140%)',
        color: 'var(--nm-text-muted)',
      }}
      aria-hidden={!label}
    >
      <div
        className="absolute inset-0 pointer-events-none opacity-45"
        style={{
          background:
            'radial-gradient(circle at 25% 20%, var(--nm-accent-soft), transparent 65%)',
        }}
      />
      {initials && iconSize >= 18 ? (
        <div className="relative z-10 flex flex-col items-center justify-center">
          <span
            className="font-display font-bold tracking-wider leading-none"
            style={{
              fontSize: Math.max(11, Math.round(iconSize * 0.72)),
              color: 'var(--nm-accent-bright)',
              opacity: 0.9,
            }}
          >
            {initials}
          </span>
          <Icon
            size={Math.max(10, Math.round(iconSize * 0.45))}
            strokeWidth={1.7}
            className="mt-0.5"
            style={{ color: 'var(--nm-text-secondary)', opacity: 0.72 }}
          />
        </div>
      ) : (
        <Icon
          size={iconSize}
          strokeWidth={1.65}
          style={{ color: 'var(--nm-accent-bright)', opacity: 0.78 }}
        />
      )}
      {label ? (
        <span className="mt-1.5 text-[10px] font-medium px-2 truncate max-w-full opacity-75">
          {label}
        </span>
      ) : null}
    </div>
  );
};

interface MediaArtworkProps {
  src?: string;
  alt: string;
  kind?: NeutralCoverKind;
  className?: string;
  iconSize?: number;
}

export const MediaArtwork: React.FC<MediaArtworkProps> = ({
  src,
  alt,
  kind = 'music',
  className = 'w-full h-full object-cover',
  iconSize = 24,
}) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const validSrc = src && failedSrc !== src ? src : undefined;

  if (!validSrc) {
    return <NeutralCover kind={kind} className={className} iconSize={iconSize} initialsSeed={alt} />;
  }

  return (
    <img
      src={validSrc}
      alt={alt}
      loading="lazy"
      onError={() => setFailedSrc(validSrc)}
      className={className}
    />
  );
};
