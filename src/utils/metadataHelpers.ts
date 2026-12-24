import { MediaItem } from '../types/media';
import { normalizeSearchText } from './classifier';

const GENERIC_ALBUMS = new Set([
  '',
  'importados',
  'album desconhecido',
  'álbum desconhecido',
  'desconhecido',
  'unknown album',
  'unknown',
]);

const GENERIC_ARTISTS = new Set([
  '',
  'artista desconhecido',
  'desconhecido',
  'unknown artist',
  'unknown',
]);

export function cleanMetadataText(value?: string | null): string | undefined {
  if (!value) return undefined;
  const trimmed = String(value).replace(/\u0000/g, '').trim();
  return trimmed || undefined;
}

export function isGenericAlbumName(album?: string | null): boolean {
  const norm = normalizeSearchText(album ?? '');
  return GENERIC_ALBUMS.has(norm);
}

export function isGenericArtistName(artist?: string | null): boolean {
  const norm = normalizeSearchText(artist ?? '');
  return GENERIC_ARTISTS.has(norm);
}

/**
 * Only inherits cover art from an existing library track when BOTH:
 * - album matches strictly (and is NOT a generic placeholder like 'Importados' or 'Álbum Desconhecido')
 * - albumArtist/artist matches strictly (and is NOT 'Artista Desconhecido')
 */
export function findMatchingAlbumCover(
  candidate: { album?: string; albumArtist?: string; artist?: string },
  library: MediaItem[],
  excludeId?: string
): string | undefined {
  const normAlbum = normalizeSearchText(candidate.album ?? '');
  if (!normAlbum || GENERIC_ALBUMS.has(normAlbum)) return undefined;

  const candidateArtistNorm = normalizeSearchText(candidate.albumArtist || candidate.artist || '');
  if (!candidateArtistNorm || GENERIC_ARTISTS.has(candidateArtistNorm)) return undefined;

  for (const item of library) {
    if (excludeId && item.id === excludeId) continue;
    if (!item.coverUrl || item.category !== 'music') continue;
    const itemAlbum = normalizeSearchText(item.album);
    if (itemAlbum !== normAlbum) continue;
    const itemArtist = normalizeSearchText(item.albumArtist || item.artist);
    if (itemArtist === candidateArtistNorm) {
      return item.coverUrl;
    }
  }
  return undefined;
}

export interface FrequencyCurvePoint {
  hz: number;
  db: number;
}

/**
 * Computes a smooth logarithmic frequency-response curve across 20 Hz .. 20 kHz
 * reflecting active EQ band gains, preamp, Bass Boost, and Loudness contour.
 */
export function computeEqFrequencyCurvePoints(
  bandFreqs: readonly number[],
  gains: readonly number[],
  preampDb = 0,
  bassBoost = false,
  loudness = false,
  numSamples = 48
): FrequencyCurvePoint[] {
  const minLog = Math.log10(20);
  const maxLog = Math.log10(20000);
  const sigma = bandFreqs.length >= 28 ? 0.11 : bandFreqs.length >= 14 ? 0.16 : 0.22;

  const pts: FrequencyCurvePoint[] = [];
  for (let i = 0; i < numSamples; i++) {
    const t = numSamples > 1 ? i / (numSamples - 1) : 0;
    const logF = minLog + t * (maxLog - minLog);
    const hz = Math.pow(10, logF);

    let eqSum = 0;
    let weightSum = 0;
    for (let b = 0; b < bandFreqs.length; b++) {
      const f = bandFreqs[b];
      if (!f || f <= 0) continue;
      const dist = logF - Math.log10(f);
      const w = Math.exp(-(dist * dist) / (2 * sigma * sigma));
      eqSum += (gains[b] ?? 0) * w;
      weightSum += w;
    }

    let db = preampDb + (weightSum > 0.001 ? eqSum / Math.max(1, weightSum * 0.85) : 0);

    if (bassBoost) {
      // Gentle low-shelf boost centered under 140 Hz
      const lowRatio = Math.max(0, 1 - Math.max(0, logF - Math.log10(45)) / 0.65);
      db += 4.5 * lowRatio;
    }
    if (loudness) {
      // Fletcher-Munson smile contour: slight sub + air lift
      const lowSmile = Math.max(0, 1 - Math.max(0, logF - Math.log10(60)) / 0.55);
      const highSmile = Math.max(0, 1 - Math.max(0, Math.log10(14000) - logF) / 0.55);
      db += 2.6 * lowSmile + 2.4 * highSmile;
    }

    const clamped = Math.max(-16, Math.min(16, Number(db.toFixed(2))));
    pts.push({ hz: Math.round(hz), db: clamped });
  }
  return pts;
}
