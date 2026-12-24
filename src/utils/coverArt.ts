import { MediaItem } from '../types/media';
import { normalizeSearchText } from './classifier';
import { findMatchingAlbumCover, isGenericAlbumName, isGenericArtistName } from './metadataHelpers';
import { computeNormalizedSimilarity } from './metadataLookup';

export type CoverSourceKind =
  | 'embedded'
  | 'custom'
  | 'folder-cover'
  | 'folder-image'
  | 'album-sibling'
  | 'cover-art-archive';

export interface FolderCoverCandidate {
  fileName: string;
  relativePath: string;
  sizeBytes?: number;
}

export interface ResolvedCoverDecision {
  coverUrl?: string;
  coverSource?: CoverSourceKind;
  lockedByUser?: boolean;
}

const COVER_CACHE_KEY = 'nexus_cover_art_archive_cache_v1';
const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp)$/i;
const PRIMARY_COVER_BASES = new Set(['cover', 'folder', 'front', 'album', 'artwork', 'capa']);

export function getDirectoryPath(relativePath?: string): string {
  if (!relativePath) return '';
  const normalized = relativePath.replace(/\\/g, '/');
  const lastSlash = normalized.lastIndexOf('/');
  return lastSlash > 0 ? normalized.slice(0, lastSlash).toLowerCase() : '';
}

export function getBaseFilenameLower(fileName: string): string {
  const clean = fileName.split('/').pop() || fileName;
  return clean.replace(/\.[^/.]+$/, '').toLowerCase().trim();
}

/**
 * Selects the highest-priority folder cover image inside the same directory:
 * 1) cover.(jpg|jpeg|png|webp)
 * 2) folder.(jpg|jpeg|png|webp)
 * 3) front/album/artwork/capa.(jpg|jpeg|png|webp)
 * 4) Other valid image inside the same folder
 */
export function selectFolderCoverCandidate<T extends FolderCoverCandidate>(
  trackRelativePath: string,
  candidates: T[]
): { candidate: T; source: 'folder-cover' | 'folder-image' } | undefined {
  const trackDir = getDirectoryPath(trackRelativePath);
  const sameDir = candidates.filter((c) => {
    if (!IMAGE_EXT_REGEX.test(c.fileName)) return false;
    return getDirectoryPath(c.relativePath) === trackDir;
  });

  if (sameDir.length === 0) return undefined;

  const exactCover = sameDir.find((c) => getBaseFilenameLower(c.fileName) === 'cover');
  if (exactCover) return { candidate: exactCover, source: 'folder-cover' };

  const exactFolder = sameDir.find((c) => getBaseFilenameLower(c.fileName) === 'folder');
  if (exactFolder) return { candidate: exactFolder, source: 'folder-image' };

  const knownArt = sameDir.find((c) => PRIMARY_COVER_BASES.has(getBaseFilenameLower(c.fileName)));
  if (knownArt) return { candidate: knownArt, source: 'folder-image' };

  // Avoid accidentally assigning giant unrelated photos if there are many unrelated screenshots;
  // only infer generic single image inside an album folder when <= 4 images exist in that folder.
  if (sameDir.length <= 4) {
    return { candidate: sameDir[0], source: 'folder-image' };
  }
  return undefined;
}

/**
 * Resolves cover art using the deterministic 7-tier priority hierarchy:
 * 1. Embedded artwork (unless user explicitly locked a custom cover)
 * 2. Custom user cover (`coverLockedByUser === true`)
 * 3. `cover.*` in folder
 * 4. `folder.*` / sibling folder image
 * 5. Same-album sibling track already in library
 * 6. Verified external Cover Art Archive result
 * 7. Fallback undefined (UI renders safe SVG theme fallback)
 */
export function resolveCoverArtPriority(opts: {
  existingCoverUrl?: string;
  existingCoverSource?: CoverSourceKind;
  coverLockedByUser?: boolean;
  embeddedCoverUrl?: string;
  folderCoverUrl?: string;
  folderCoverSource?: 'folder-cover' | 'folder-image';
  album: string;
  albumArtist?: string;
  artist: string;
  library: MediaItem[];
  excludeItemId?: string;
  externalCoverUrl?: string;
}): ResolvedCoverDecision {
  // Rule 2: Never overwrite an explicit custom cover locked by the user
  if (opts.coverLockedByUser && opts.existingCoverUrl) {
    return {
      coverUrl: opts.existingCoverUrl,
      coverSource: opts.existingCoverSource || 'custom',
      lockedByUser: true,
    };
  }

  // Rule 1: Embedded tag picture takes highest automatic priority
  if (opts.embeddedCoverUrl) {
    return {
      coverUrl: opts.embeddedCoverUrl,
      coverSource: 'embedded',
      lockedByUser: false,
    };
  }

  // Preserve valid existing non-locked cover if caller is refreshing without new embedded art
  if (opts.existingCoverUrl && opts.existingCoverSource === 'custom') {
    return {
      coverUrl: opts.existingCoverUrl,
      coverSource: 'custom',
      lockedByUser: Boolean(opts.coverLockedByUser),
    };
  }

  // Rule 3 & 4: Folder cover.jpg / folder.jpg / album folder image
  if (opts.folderCoverUrl) {
    return {
      coverUrl: opts.folderCoverUrl,
      coverSource: opts.folderCoverSource || 'folder-cover',
      lockedByUser: false,
    };
  }

  // Rule 5: Sibling track from the same verified album + artist in library
  const siblingCover = findMatchingAlbumCover(
    { album: opts.album, albumArtist: opts.albumArtist, artist: opts.artist },
    opts.library,
    opts.excludeItemId
  );
  if (siblingCover) {
    return {
      coverUrl: siblingCover,
      coverSource: 'album-sibling',
      lockedByUser: false,
    };
  }

  if (opts.existingCoverUrl) {
    return {
      coverUrl: opts.existingCoverUrl,
      coverSource: opts.existingCoverSource,
      lockedByUser: false,
    };
  }

  // Rule 6: Verified Cover Art Archive result
  if (opts.externalCoverUrl) {
    return {
      coverUrl: opts.externalCoverUrl,
      coverSource: 'cover-art-archive',
      lockedByUser: false,
    };
  }

  return {};
}

export function isCoverCandidateMatch(opts: {
  queryArtist: string;
  queryAlbum: string;
  candidateArtist: string;
  candidateAlbum: string;
}): boolean {
  if (isGenericArtistName(opts.queryArtist) || isGenericAlbumName(opts.queryAlbum)) {
    return false;
  }
  const artistSim = computeNormalizedSimilarity(opts.queryArtist, opts.candidateArtist);
  const albumSim = computeNormalizedSimilarity(opts.queryAlbum, opts.candidateAlbum);
  return artistSim >= 0.6 && albumSim >= 0.7;
}

export interface ExternalCoverCacheEntry {
  coverUrl?: string;
  status: 'found' | 'not-found';
  updatedAt: number;
}

function makeExternalCoverKey(artist: string, album: string): string {
  return `${normalizeSearchText(artist)}::${normalizeSearchText(album)}`;
}

export function getCachedExternalCover(artist: string, album: string): ExternalCoverCacheEntry | undefined {
  if (typeof localStorage === 'undefined') return undefined;
  const key = makeExternalCoverKey(artist, album);
  try {
    const raw = localStorage.getItem(COVER_CACHE_KEY);
    if (!raw) return undefined;
    const map = JSON.parse(raw) as Record<string, ExternalCoverCacheEntry>;
    const entry = map[key];
    if (!entry) return undefined;
    // Negative cache expires after 7 days; positive stays indefinitely until cleared
    if (entry.status === 'not-found' && Date.now() - entry.updatedAt > 7 * 24 * 60 * 60 * 1000) {
      return undefined;
    }
    return entry;
  } catch {
    return undefined;
  }
}

export function setCachedExternalCover(
  artist: string,
  album: string,
  entry: ExternalCoverCacheEntry
): void {
  if (typeof localStorage === 'undefined') return;
  const key = makeExternalCoverKey(artist, album);
  try {
    const raw = localStorage.getItem(COVER_CACHE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, ExternalCoverCacheEntry>) : {};
    const keys = Object.keys(map);
    if (keys.length > 200) {
      // Prune oldest entries to respect localStorage size
      keys
        .sort((a, b) => (map[a]?.updatedAt ?? 0) - (map[b]?.updatedAt ?? 0))
        .slice(0, 40)
        .forEach((k) => delete map[k]);
    }
    map[key] = entry;
    localStorage.setItem(COVER_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearNegativeExternalCoverCache(): number {
  if (typeof localStorage === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(COVER_CACHE_KEY);
    if (!raw) return 0;
    const map = JSON.parse(raw) as Record<string, ExternalCoverCacheEntry>;
    let removed = 0;
    for (const [k, v] of Object.entries(map)) {
      if (!v || v.status === 'not-found' || !v.coverUrl) {
        delete map[k];
        removed += 1;
      }
    }
    if (removed > 0) {
      localStorage.setItem(COVER_CACHE_KEY, JSON.stringify(map));
    }
    return removed;
  } catch {
    return 0;
  }
}

/**
 * Normalizes declared image MIME types (e.g. `image/jpg` -> `image/jpeg`) and
 * falls back to inspecting magic bytes when tags omit or misreport the format.
 */
export function detectImageMimeFromBytes(bytes: Uint8Array, declaredMime?: string): string {
  if (bytes && bytes.length >= 12) {
    // JPEG: FF D8 FF
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'image/jpeg';
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    ) {
      return 'image/png';
    }
    // GIF: GIF8
    if (
      bytes[0] === 0x47 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x38
    ) {
      return 'image/gif';
    }
    // WebP: RIFF....WEBP
    if (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      return 'image/webp';
    }
    // BMP: BM
    if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
      return 'image/bmp';
    }
  }
  const norm = (declaredMime || '').trim().toLowerCase();
  if (norm === 'image/jpg' || norm === 'image/pjpeg' || norm === 'jpg' || norm === 'jpeg') {
    return 'image/jpeg';
  }
  if (norm === 'png') return 'image/png';
  if (norm === 'webp') return 'image/webp';
  if (norm === 'gif') return 'image/gif';
  if (norm.startsWith('image/')) return norm;
  return 'image/jpeg';
}

