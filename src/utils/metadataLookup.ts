import { normalizeSearchText } from './classifier';
import { isGenericAlbumName, isGenericArtistName } from './metadataHelpers';

const LOOKUP_CACHE_KEY = 'nexus_musicbrainz_cache_v2';
const RELEASE_CACHE_KEY = 'nexus_musicbrainz_release_cache_v1';

export interface OnlineTrackMatch {
  title: string;
  artist: string;
  album?: string;
  year?: number;
  releaseId?: string;
  releaseGroupId?: string;
  durationSec?: number;
  score: number;
  source: 'MusicBrainz';
}

export interface OnlineReleaseCoverMatch {
  releaseId: string;
  releaseGroupId?: string;
  albumTitle: string;
  artistName: string;
  score: number;
}

export function computeNormalizedSimilarity(a: string, b: string): number {
  const na = normalizeSearchText(a).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const nb = normalizeSearchText(b).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) {
    const shorter = Math.min(na.length, nb.length);
    const longer = Math.max(na.length, nb.length);
    return shorter / longer >= 0.45 ? 0.85 : 0.6;
  }
  const tokensA = new Set(na.split(' ').filter((t) => t.length > 1));
  const tokensB = new Set(nb.split(' ').filter((t) => t.length > 1));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let shared = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) shared += 1;
  }
  return (2 * shared) / (tokensA.size + tokensB.size);
}

function loadLookupCache(): Record<string, OnlineTrackMatch[]> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LOOKUP_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, OnlineTrackMatch[]>) : {};
  } catch {
    return {};
  }
}

function saveLookupCache(cache: Record<string, OnlineTrackMatch[]>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LOOKUP_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore storage quota errors
  }
}

function loadReleaseCache(): Record<string, OnlineReleaseCoverMatch | null> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(RELEASE_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, OnlineReleaseCoverMatch | null>) : {};
  } catch {
    return {};
  }
}

function saveReleaseCache(cache: Record<string, OnlineReleaseCoverMatch | null>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(RELEASE_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore
  }
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Optional online metadata lookup via MusicBrainz public search API.
 * Strictly validates similarity between queried title/artist and returned recording.
 */
export async function lookupOnlineTrackMetadata(
  title: string,
  artist?: string,
  durationSec?: number
): Promise<OnlineTrackMatch[]> {
  const cleanTitle = title.trim();
  if (!cleanTitle) return [];

  const cleanArtist = artist && !isGenericArtistName(artist) ? artist.trim() : '';
  const cacheKey = `${cleanArtist.toLowerCase()}::${cleanTitle.toLowerCase()}::${durationSec || 0}`;
  const cache = loadLookupCache();
  if (Array.isArray(cache[cacheKey])) {
    return cache[cacheKey];
  }

  const qParts = [`recording:"${cleanTitle.replace(/"/g, '')}"`];
  if (cleanArtist) {
    qParts.push(`artist:"${cleanArtist.replace(/"/g, '')}"`);
  }
  const url = `https://musicbrainz.org/ws/2/recording?query=${encodeURIComponent(
    qParts.join(' AND ')
  )}&fmt=json&limit=8`;

  let data: {
    recordings?: Array<{
      score?: number;
      title?: string;
      length?: number;
      'artist-credit'?: Array<{ name?: string; artist?: { name?: string } }>;
      releases?: Array<{ id?: string; title?: string; date?: string; 'release-group'?: { id?: string } }>;
    }>;
  } | null = null;
  try {
    data = await fetchJsonWithTimeout(url, 8000);
  } catch (err) {
    const msg = err instanceof Error && err.name === 'AbortError'
      ? 'Tempo limite excedido na consulta MusicBrainz.'
      : err instanceof Error
      ? `Falha na consulta MusicBrainz (${err.message}).`
      : 'Falha na consulta MusicBrainz.';
    throw new Error(msg);
  }
  if (!data) return [];

  const matches: OnlineTrackMatch[] = [];
  for (const rec of data.recordings ?? []) {
    const recTitle = rec.title?.trim();
    const recArtist = (rec['artist-credit']?.[0]?.name || rec['artist-credit']?.[0]?.artist?.name)?.trim();
    if (!recTitle || !recArtist) continue;

    const titleSim = computeNormalizedSimilarity(cleanTitle, recTitle);
    const artistSim = cleanArtist ? computeNormalizedSimilarity(cleanArtist, recArtist) : 1;
    if (titleSim < 0.55 || artistSim < 0.5) continue;

    const recDurSec = rec.length && Number.isFinite(rec.length) ? Math.round(rec.length / 1000) : undefined;
    if (durationSec && durationSec > 0 && recDurSec && Math.abs(recDurSec - durationSec) > 15) {
      continue;
    }

    const rel = rec.releases?.[0];
    const yearMatch = rel?.date?.match(/^(\d{4})/);
    const combinedScore = Math.round(((titleSim * 0.6 + artistSim * 0.4) * 100 + (rec.score ?? 80)) / 2);

    matches.push({
      title: recTitle,
      artist: recArtist,
      album: rel?.title?.trim(),
      year: yearMatch ? Number(yearMatch[1]) : undefined,
      releaseId: rel?.id,
      releaseGroupId: rel?.['release-group']?.id,
      durationSec: recDurSec,
      score: combinedScore,
      source: 'MusicBrainz',
    });
  }

  matches.sort((a, b) => b.score - a.score);
  cache[cacheKey] = matches;
  saveLookupCache(cache);
  return matches;
}

export async function lookupBestReleaseForCoverArt(
  album: string,
  artist?: string
): Promise<OnlineReleaseCoverMatch | null> {
  if (isGenericAlbumName(album) || isGenericArtistName(artist)) return null;
  const cleanAlbum = album.trim();
  const cleanArtist = (artist || '').trim();
  const cacheKey = `${cleanArtist.toLowerCase()}::${cleanAlbum.toLowerCase()}`;
  const cache = loadReleaseCache();
  if (cacheKey in cache) {
    return cache[cacheKey];
  }

  const q = `release:"${cleanAlbum.replace(/"/g, '')}" AND artist:"${cleanArtist.replace(/"/g, '')}"`;
  const url = `https://musicbrainz.org/ws/2/release?query=${encodeURIComponent(q)}&fmt=json&limit=5`;
  let data: {
    releases?: Array<{
      id?: string;
      score?: number;
      title?: string;
      'artist-credit'?: Array<{ name?: string; artist?: { name?: string } }>;
      'release-group'?: { id?: string };
    }>;
  } | null = null;
  try {
    data = await fetchJsonWithTimeout(url, 8000);
  } catch {
    return null;
  }
  if (!data) {
    return null;
  }

  let best: OnlineReleaseCoverMatch | null = null;
  for (const rel of data.releases ?? []) {
    if (!rel.id || !rel.title) continue;
    const relArtist = (rel['artist-credit']?.[0]?.name || rel['artist-credit']?.[0]?.artist?.name || '').trim();
    const albumSim = computeNormalizedSimilarity(cleanAlbum, rel.title);
    const artistSim = computeNormalizedSimilarity(cleanArtist, relArtist);
    if (albumSim < 0.7 || artistSim < 0.6) continue;
    const score = Math.round((albumSim * 0.55 + artistSim * 0.45) * 100);
    if (!best || score > best.score) {
      best = {
        releaseId: rel.id,
        releaseGroupId: rel['release-group']?.id,
        albumTitle: rel.title.trim(),
        artistName: relArtist,
        score,
      };
    }
  }

  cache[cacheKey] = best;
  saveReleaseCache(cache);
  return best;
}

const MB_MIN_INTERVAL_MS = 1100;
let lastMbRequestAt = 0;
let mbQueueTail: Promise<void> = Promise.resolve();

function scheduleMusicBrainzRequest<T>(fn: () => Promise<T>): Promise<T> {
  const next = mbQueueTail.then(async () => {
    const waitMs = Math.max(0, lastMbRequestAt + MB_MIN_INTERVAL_MS - Date.now());
    if (waitMs > 0) {
      await new Promise((r) => setTimeout(r, waitMs));
    }
    lastMbRequestAt = Date.now();
    return fn();
  });
  mbQueueTail = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export function stripQueryNoise(value: string): string {
  return value
    .replace(/\[[^\]]*(official|lyric|audio|video|mv|hd|4k|clipe|visualizer|remaster|explicit|bonus|m4a|mp3|legendado|tradu[cç][aã]o)[^\]]*\]/gi, ' ')
    .replace(/\([^)]*(official|lyric|audio|video|mv|hd|4k|clipe|visualizer|remaster|explicit|prod\.|bonus|m4a|mp3|legendado|tradu[cç][aã]o)[^)]*\)/gi, ' ')
    .replace(/\b(feat|ft|featuring)\.?\s+[^-–—([,]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripArtistChannelSuffix(artist: string): string {
  return stripQueryNoise(artist)
    .replace(/\s*[-–—]\s*topic\b/gi, '')
    .replace(/\b(vevo|official\s*(?:channel|music|audio)?|canal\s*oficial|oficial)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export async function lookupBestReleaseForCoverArtWithStatus(
  album: string,
  artist?: string
): Promise<{ status: 'found' | 'not-found' | 'error'; match: OnlineReleaseCoverMatch | null }> {
  if (isGenericAlbumName(album) || isGenericArtistName(artist)) {
    return { status: 'not-found', match: null };
  }
  const cleanAlbum = stripQueryNoise(album) || album.trim();
  const cleanArtist = stripArtistChannelSuffix(artist || '') || (artist || '').trim();
  const cacheKey = `${cleanArtist.toLowerCase()}::${cleanAlbum.toLowerCase()}`;
  const cache = loadReleaseCache();
  if (cacheKey in cache) {
    const hit = cache[cacheKey];
    return { status: hit ? 'found' : 'not-found', match: hit };
  }

  const q = `release:"${cleanAlbum.replace(/"/g, '')}" AND artist:"${cleanArtist.replace(/"/g, '')}"`;
  const url = `https://musicbrainz.org/ws/2/release?query=${encodeURIComponent(q)}&fmt=json&limit=5`;
  try {
    const data = await scheduleMusicBrainzRequest(() =>
      fetchJsonWithTimeout<{
        releases?: Array<{
          id?: string;
          score?: number;
          title?: string;
          'artist-credit'?: Array<{ name?: string; artist?: { name?: string } }>;
          'release-group'?: { id?: string };
        }>;
      }>(url, 8000)
    );
    if (!data) return { status: 'error', match: null };

    let best: OnlineReleaseCoverMatch | null = null;
    for (const rel of data.releases ?? []) {
      if (!rel.id || !rel.title) continue;
      const relArtist = (rel['artist-credit']?.[0]?.name || rel['artist-credit']?.[0]?.artist?.name || '').trim();
      const albumSim = computeNormalizedSimilarity(cleanAlbum, rel.title);
      const artistSim = computeNormalizedSimilarity(cleanArtist, relArtist);
      if (albumSim < 0.7 || artistSim < 0.6) continue;
      const score = Math.round((albumSim * 0.55 + artistSim * 0.45) * 100);
      if (!best || score > best.score) {
        best = {
          releaseId: rel.id,
          releaseGroupId: rel['release-group']?.id,
          albumTitle: rel.title.trim(),
          artistName: relArtist,
          score,
        };
      }
    }

    cache[cacheKey] = best;
    saveReleaseCache(cache);
    return { status: best ? 'found' : 'not-found', match: best };
  } catch {
    // Do NOT negative-cache transient rate limits / HTTP 503 / network failures
    return { status: 'error', match: null };
  }
}

export async function lookupOnlineTrackMetadataQueued(
  title: string,
  artist?: string,
  durationSec?: number
): Promise<OnlineTrackMatch[]> {
  const cleanTitle = stripQueryNoise(title) || title.trim();
  const cleanArtist =
    artist && !isGenericArtistName(artist) ? stripArtistChannelSuffix(artist) || artist.trim() : '';
  return scheduleMusicBrainzRequest(() => lookupOnlineTrackMetadata(cleanTitle, cleanArtist, durationSec));
}

export interface ItunesCoverMatch {
  artworkUrl: string;
  artistName: string;
  collectionName?: string;
  trackName?: string;
  score: number;
}

async function queryItunesCoverOnce(
  term: string,
  entity: 'album' | 'song',
  cleanArtist: string,
  cleanAlbum: string,
  cleanTitle: string
): Promise<{ status: 'found' | 'not-found' | 'error'; match: ItunesCoverMatch | null }> {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=${entity}&limit=6`;
  try {
    const data = await fetchJsonWithTimeout<{
      results?: Array<{
        artistName?: string;
        collectionName?: string;
        trackName?: string;
        artworkUrl100?: string;
      }>;
    }>(url, 8000);
    if (!data || !Array.isArray(data.results)) {
      return { status: 'error', match: null };
    }

    let best: ItunesCoverMatch | null = null;
    for (const r of data.results) {
      if (!r.artworkUrl100 || !r.artistName) continue;
      const artistSim = computeNormalizedSimilarity(cleanArtist, r.artistName);
      if (artistSim < 0.6) continue;

      const albumSim =
        cleanAlbum && r.collectionName ? computeNormalizedSimilarity(cleanAlbum, r.collectionName) : 0;
      const titleSim = cleanTitle && r.trackName ? computeNormalizedSimilarity(cleanTitle, r.trackName) : 0;
      const primarySim = entity === 'album' ? Math.max(albumSim, titleSim * 0.9) : Math.max(titleSim, albumSim * 0.85);
      if (primarySim < 0.62) continue;

      const score = Math.round((artistSim * 0.45 + primarySim * 0.55) * 100);
      if (!best || score > best.score) {
        const highRes = r.artworkUrl100
          .replace(/^http:\/\//i, 'https://')
          .replace(/\/100x100bb\./i, '/500x500bb.');
        best = {
          artworkUrl: highRes,
          artistName: r.artistName,
          collectionName: r.collectionName,
          trackName: r.trackName,
          score,
        };
      }
    }

    return { status: best ? 'found' : 'not-found', match: best };
  } catch {
    return { status: 'error', match: null };
  }
}

export async function lookupItunesCoverArt(opts: {
  artist: string;
  album?: string;
  title?: string;
}): Promise<{ status: 'found' | 'not-found' | 'error'; match: ItunesCoverMatch | null }> {
  const rawArtist = opts.artist.trim();
  const hasRealArtist = !isGenericArtistName(rawArtist);
  const cleanArtist = hasRealArtist ? stripArtistChannelSuffix(rawArtist) || rawArtist : '';
  const cleanAlbum =
    opts.album && !isGenericAlbumName(opts.album) ? stripQueryNoise(opts.album) || opts.album.trim() : '';
  const cleanTitle = opts.title ? stripQueryNoise(opts.title) || opts.title.trim() : '';

  if (!cleanArtist || (!cleanAlbum && !cleanTitle)) {
    return { status: 'not-found', match: null };
  }

  let sawError = false;
  if (cleanAlbum) {
    const albumRes = await queryItunesCoverOnce(
      `${cleanArtist} ${cleanAlbum}`,
      'album',
      cleanArtist,
      cleanAlbum,
      cleanTitle
    );
    if (albumRes.status === 'found' && albumRes.match) return albumRes;
    if (albumRes.status === 'error') sawError = true;
  }

  if (cleanTitle) {
    const songRes = await queryItunesCoverOnce(
      `${cleanArtist} ${cleanTitle}`,
      'song',
      cleanArtist,
      cleanAlbum,
      cleanTitle
    );
    if (songRes.status === 'found' && songRes.match) return songRes;
    if (songRes.status === 'error') sawError = true;
  }

  return { status: sawError ? 'error' : 'not-found', match: null };
}

