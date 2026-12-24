import { encodeArtworkBlobToThumbnail } from './mediaProbe';
import {
  getCachedExternalCover,
  isCoverCandidateMatch,
  setCachedExternalCover,
} from '../utils/coverArt';
import { isGenericAlbumName, isGenericArtistName } from '../utils/metadataHelpers';
import {
  lookupBestReleaseForCoverArtWithStatus,
  lookupItunesCoverArt,
  lookupOnlineTrackMetadataQueued,
} from '../utils/metadataLookup';

export async function encodeImageFileToCoverThumbnail(file: Blob): Promise<string | undefined> {
  try {
    const buffer = await file.arrayBuffer();
    if (buffer.byteLength === 0) return undefined;
    return await encodeArtworkBlobToThumbnail(new Uint8Array(buffer), file.type || 'image/jpeg');
  } catch {
    return undefined;
  }
}

async function fetchImageWithTimeout(
  url: string,
  timeoutMs = 8000
): Promise<{ coverUrl?: string; notFound: boolean; error: boolean }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (res.status === 404) {
      return { notFound: true, error: false };
    }
    if (!res.ok) {
      return { notFound: false, error: true };
    }
    const blob = await res.blob();
    if (!blob || blob.size === 0 || !blob.type.startsWith('image/')) {
      return { notFound: true, error: false };
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const encoded = await encodeArtworkBlobToThumbnail(bytes, blob.type);
    if (!encoded) {
      return { notFound: false, error: true };
    }
    return { coverUrl: encoded, notFound: false, error: false };
  } catch {
    return { notFound: false, error: true };
  } finally {
    clearTimeout(timer);
  }
}

export type OnlineCoverFetchStatus =
  | 'found'
  | 'not-found'
  | 'offline'
  | 'error'
  | 'insufficient-metadata';

/**
 * Fetches verified album artwork from MusicBrainz + Cover Art Archive (with polite rate-limiting)
 * and falls back to the public iTunes Search API when MusicBrainz has no artwork.
 * Never caches transient HTTP/rate-limit/network errors as not-found.
 */
export async function fetchOnlineAlbumCover(opts: {
  artist: string;
  album: string;
  title?: string;
}): Promise<{ coverUrl?: string; status: OnlineCoverFetchStatus }> {
  const artist = opts.artist.trim();
  const album = opts.album.trim();
  const title = opts.title?.trim() || '';

  if (isGenericArtistName(artist) || (isGenericAlbumName(album) && !title)) {
    return { status: 'insufficient-metadata' };
  }

  const effectiveAlbumKey = !isGenericAlbumName(album) ? album : title;
  const cached = getCachedExternalCover(artist, effectiveAlbumKey);
  if (cached) {
    return {
      coverUrl: cached.coverUrl,
      status: cached.status,
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { status: 'offline' };
  }

  let hadTransientError = false;
  let coverUrl: string | undefined;

  // Try iTunes Search API first (fast, CORS-friendly, avoids MusicBrainz 503/rate-limit stalls)
  const itunesRes = await lookupItunesCoverArt({ artist, album, title });
  if (itunesRes.status === 'error') {
    hadTransientError = true;
  } else if (itunesRes.match?.artworkUrl) {
    const downloaded = await fetchImageWithTimeout(itunesRes.match.artworkUrl, 8000);
    coverUrl = downloaded.coverUrl || itunesRes.match.artworkUrl;
  }

  // Fallback to MusicBrainz + Cover Art Archive when iTunes has no match
  if (!coverUrl) {
    let releaseId: string | undefined;
    let releaseGroupId: string | undefined;

    if (!isGenericAlbumName(album)) {
      const relRes = await lookupBestReleaseForCoverArtWithStatus(album, artist);
      if (relRes.status === 'error') {
        hadTransientError = true;
      } else if (
        relRes.match &&
        isCoverCandidateMatch({
          queryArtist: artist,
          queryAlbum: album,
          candidateArtist: relRes.match.artistName,
          candidateAlbum: relRes.match.albumTitle,
        })
      ) {
        releaseId = relRes.match.releaseId;
        releaseGroupId = relRes.match.releaseGroupId;
      }
    } else if (title) {
      try {
        const recordings = await lookupOnlineTrackMetadataQueued(title, artist);
        const best = recordings[0];
        if (best && best.score >= 70) {
          releaseId = best.releaseId;
          releaseGroupId = best.releaseGroupId;
        }
      } catch {
        hadTransientError = true;
      }
    }

    if (releaseId) {
      const img = await fetchImageWithTimeout(
        `https://coverartarchive.org/release/${encodeURIComponent(releaseId)}/front-250`
      );
      if (img.coverUrl) coverUrl = img.coverUrl;
      else if (img.error) hadTransientError = true;
    }
    if (!coverUrl && releaseGroupId) {
      const img = await fetchImageWithTimeout(
        `https://coverartarchive.org/release-group/${encodeURIComponent(releaseGroupId)}/front-250`
      );
      if (img.coverUrl) coverUrl = img.coverUrl;
      else if (img.error) hadTransientError = true;
    }
  }

  if (coverUrl) {
    setCachedExternalCover(artist, effectiveAlbumKey, {
      coverUrl,
      status: 'found',
      updatedAt: Date.now(),
    });
    return { coverUrl, status: 'found' };
  }

  if (hadTransientError) {
    return { status: 'error' };
  }

  setCachedExternalCover(artist, effectiveAlbumKey, {
    status: 'not-found',
    updatedAt: Date.now(),
  });
  return { status: 'not-found' };
}

const activeCoverQueue = new Set<string>();
let coverQueueTail: Promise<void> = Promise.resolve();

/**
 * Serializes background cover fetches per unique (artist, album/title) key so
 * batch imports never stampede external APIs.
 */
export function enqueueOnlineCoverFetch(
  opts: { artist: string; album: string; title?: string },
  onResolved: (coverUrl: string) => void
): void {
  const key = `${opts.artist.trim().toLowerCase()}::${(
    !isGenericAlbumName(opts.album) ? opts.album : opts.title || ''
  )
    .trim()
    .toLowerCase()}`;
  if (!key || activeCoverQueue.has(key)) return;
  activeCoverQueue.add(key);

  coverQueueTail = coverQueueTail
    .then(async () => {
      try {
        const res = await fetchOnlineAlbumCover(opts);
        if (res.coverUrl) onResolved(res.coverUrl);
      } catch {
        // ignore background cover errors
      } finally {
        activeCoverQueue.delete(key);
      }
    })
    .catch(() => {
      activeCoverQueue.delete(key);
    });
}
