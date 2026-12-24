import { normalizeSearchText } from './classifier';
import { parseLyricsDocument } from './lyrics';
import { isGenericAlbumName, isGenericArtistName } from './metadataHelpers';
import { computeNormalizedSimilarity } from './metadataLookup';

const LYRICS_INDEX_KEY = 'nexus_lyrics_auto_index_v1';
const LYRICS_MISS_CACHE_KEY = 'nexus_lyrics_lrclib_miss_v1';

export type LyricsOriginSource = 'embedded' | 'lrc-file' | 'lrclib' | 'manual' | 'ai';

export interface IndexedLyricsRecord {
  key: string;
  artistNorm: string;
  titleNorm: string;
  artistDisplay?: string;
  titleDisplay?: string;
  source?: LyricsOriginSource;
  durationSec: number;
  lyrics: string;
  hasTimedLines: boolean;
  updatedAt: number;
}

export interface LrclibApiTrack {
  id?: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

export interface LrclibFetchResult {
  status: 'found' | 'not-found' | 'instrumental' | 'offline' | 'invalid-metadata' | 'error';
  lyrics?: string;
  synced?: boolean;
  source?: 'lrclib' | 'cache';
  matchedTitle?: string;
  matchedArtist?: string;
  reason?: string;
}

function makeTrackIndexKey(artist: string, title: string): string {
  const a = normalizeSearchText(artist);
  const t = normalizeSearchText(title);
  return `${a === 'artista desconhecido' ? '' : a}::${t}`;
}

function loadIndexMap(): Record<string, IndexedLyricsRecord[]> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LYRICS_INDEX_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, IndexedLyricsRecord[]>) : {};
  } catch {
    return {};
  }
}

function saveIndexMap(map: Record<string, IndexedLyricsRecord[]>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LYRICS_INDEX_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota issues
  }
}

function loadMissMap(): Record<string, { status: 'not-found' | 'instrumental'; updatedAt: number }> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LYRICS_MISS_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, { status: 'not-found' | 'instrumental'; updatedAt: number }>)
      : {};
  } catch {
    return {};
  }
}

function saveMissEntry(key: string, status: 'not-found' | 'instrumental'): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const map = loadMissMap();
    map[key] = { status, updatedAt: Date.now() };
    localStorage.setItem(LYRICS_MISS_CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function indexTrackLyrics(
  artist: string,
  title: string,
  durationSec: number,
  lyrics: string,
  source: LyricsOriginSource = 'manual'
): void {
  const trimmed = lyrics.trim();
  if (!trimmed) return;
  const tNorm = normalizeSearchText(title);
  if (!tNorm) return;

  const key = makeTrackIndexKey(artist, title);
  const map = loadIndexMap();
  const list = Array.isArray(map[key]) ? [...map[key]] : [];
  const parsed = parseLyricsDocument(trimmed);
  const entry: IndexedLyricsRecord = {
    key,
    artistNorm: normalizeSearchText(artist),
    titleNorm: tNorm,
    artistDisplay: artist.trim(),
    titleDisplay: title.trim(),
    source,
    durationSec: Math.round(durationSec || 0),
    lyrics: trimmed,
    hasTimedLines: parsed.hasTimedLines,
    updatedAt: Date.now(),
  };

  const existingIdx = list.findIndex(
    (item) =>
      entry.durationSec === 0 ||
      item.durationSec === 0 ||
      Math.abs(item.durationSec - entry.durationSec) <= 3
  );
  if (existingIdx >= 0) {
    list[existingIdx] = entry;
  } else {
    list.unshift(entry);
  }
  map[key] = list.slice(0, 5);
  saveIndexMap(map);
}

export function findIndexedLyrics(
  artist: string,
  title: string,
  durationSec: number
): IndexedLyricsRecord | undefined {
  const tNorm = normalizeSearchText(title);
  if (!tNorm) return undefined;
  const map = loadIndexMap();
  const exactKey = makeTrackIndexKey(artist, title);
  const candidates = map[exactKey] ?? map[makeTrackIndexKey('', title)] ?? [];
  const dur = Math.round(durationSec || 0);

  return candidates.find(
    (item) => dur <= 0 || item.durationSec <= 0 || Math.abs(item.durationSec - dur) <= 3
  );
}

export function getLyricsHistory(limit = 50): IndexedLyricsRecord[] {
  const map = loadIndexMap();
  const all: IndexedLyricsRecord[] = [];
  for (const bucket of Object.values(map)) {
    if (Array.isArray(bucket)) {
      all.push(...bucket);
    }
  }
  return all.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit);
}

export function isLrclibCandidateValid(
  query: { title: string; artist?: string; durationSec?: number },
  candidate: LrclibApiTrack
): boolean {
  const candidateTitle = candidate.trackName?.trim() || '';
  const candidateArtist = candidate.artistName?.trim() || '';
  if (!candidateTitle) return false;

  const titleSim = computeNormalizedSimilarity(query.title, candidateTitle);
  if (titleSim < 0.65) return false;

  const hasArtist = Boolean(query.artist && !isGenericArtistName(query.artist));
  if (hasArtist) {
    const artistSim = computeNormalizedSimilarity(query.artist!, candidateArtist);
    if (artistSim < 0.5) return false;
  }

  if (query.durationSec && query.durationSec > 0 && candidate.duration && candidate.duration > 0) {
    if (Math.abs(candidate.duration - query.durationSec) > 6) return false;
  }

  return true;
}

/**
 * Queries LRCLIB (https://lrclib.net) using only track metadata (never uploads audio),
 * validates title/artist/duration match, and persists results in offline cache/history.
 */
export async function fetchLyricsFromLrclib(
  opts: {
    title: string;
    artist?: string;
    album?: string;
    durationSec?: number;
    forceRefresh?: boolean;
  },
  fetchFn: typeof fetch = fetch
): Promise<LrclibFetchResult> {
  const cleanTitle = opts.title.trim();
  const cleanArtist = opts.artist && !isGenericArtistName(opts.artist) ? opts.artist.trim() : '';
  const cleanAlbum = opts.album && !isGenericAlbumName(opts.album) ? opts.album.trim() : '';
  const durationSec = Math.round(opts.durationSec || 0);

  if (!cleanTitle) {
    return { status: 'invalid-metadata', reason: 'Título ausente para busca de letra.' };
  }

  if (!opts.forceRefresh) {
    const cached = findIndexedLyrics(cleanArtist, cleanTitle, durationSec);
    if (cached) {
      return {
        status: 'found',
        lyrics: cached.lyrics,
        synced: cached.hasTimedLines,
        source: 'cache',
        matchedTitle: cached.titleDisplay || cleanTitle,
        matchedArtist: cached.artistDisplay || cleanArtist,
      };
    }

    const missKey = `${makeTrackIndexKey(cleanArtist, cleanTitle)}::${durationSec}`;
    const miss = loadMissMap()[missKey];
    if (miss && Date.now() - miss.updatedAt < 48 * 60 * 60 * 1000) {
      return {
        status: miss.status,
        reason:
          miss.status === 'instrumental'
            ? 'Faixa marcada como instrumental na última consulta.'
            : 'Letra não disponível no LRCLIB para esta faixa.',
      };
    }
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { status: 'offline', reason: 'Sem conexão com a internet para consultar LRCLIB.' };
  }

  try {
    // 1. Exact endpoint when artist & title exist
    if (cleanArtist) {
      const params = new URLSearchParams({
        track_name: cleanTitle,
        artist_name: cleanArtist,
      });
      if (cleanAlbum) params.set('album_name', cleanAlbum);
      if (durationSec > 0) params.set('duration', String(durationSec));

      const exactRes = await fetchFn(`https://lrclib.net/api/get?${params.toString()}`, {
        headers: { Accept: 'application/json' },
      });
      if (exactRes.ok) {
        const track = (await exactRes.json()) as LrclibApiTrack;
        if (track.instrumental) {
          saveMissEntry(`${makeTrackIndexKey(cleanArtist, cleanTitle)}::${durationSec}`, 'instrumental');
          return { status: 'instrumental', reason: 'Faixa instrumental segundo o catálogo LRCLIB.' };
        }
        const rawLyrics = (track.syncedLyrics || track.plainLyrics || '').trim();
        if (rawLyrics && isLrclibCandidateValid({ title: cleanTitle, artist: cleanArtist, durationSec }, track)) {
          const synced = Boolean(track.syncedLyrics?.trim());
          indexTrackLyrics(cleanArtist || track.artistName || '', cleanTitle, durationSec, rawLyrics, 'lrclib');
          return {
            status: 'found',
            lyrics: rawLyrics,
            synced,
            source: 'lrclib',
            matchedTitle: track.trackName || cleanTitle,
            matchedArtist: track.artistName || cleanArtist,
          };
        }
      }
    }

    // 2. Fallback to search endpoint with strict verification
    const searchQuery = [cleanArtist, cleanTitle].filter(Boolean).join(' ');
    const searchRes = await fetchFn(
      `https://lrclib.net/api/search?q=${encodeURIComponent(searchQuery)}`,
      { headers: { Accept: 'application/json' } }
    );
    if (!searchRes.ok) {
      return { status: 'error', reason: `Falha ao consultar LRCLIB (HTTP ${searchRes.status}).` };
    }

    const candidates = (await searchRes.json()) as LrclibApiTrack[];
    const valid = (Array.isArray(candidates) ? candidates : []).filter((c) =>
      isLrclibCandidateValid({ title: cleanTitle, artist: cleanArtist, durationSec }, c)
    );

    // Prefer syncedLyrics first, then plainLyrics
    const withLyrics =
      valid.find((c) => Boolean(c.syncedLyrics?.trim())) ??
      valid.find((c) => Boolean(c.plainLyrics?.trim()));

    if (withLyrics) {
      const rawLyrics = (withLyrics.syncedLyrics || withLyrics.plainLyrics || '').trim();
      const synced = Boolean(withLyrics.syncedLyrics?.trim());
      indexTrackLyrics(
        cleanArtist || withLyrics.artistName || '',
        cleanTitle,
        durationSec,
        rawLyrics,
        'lrclib'
      );
      return {
        status: 'found',
        lyrics: rawLyrics,
        synced,
        source: 'lrclib',
        matchedTitle: withLyrics.trackName || cleanTitle,
        matchedArtist: withLyrics.artistName || cleanArtist,
      };
    }

    const instrumental = valid.find((c) => c.instrumental);
    const missKey = `${makeTrackIndexKey(cleanArtist, cleanTitle)}::${durationSec}`;
    if (instrumental) {
      saveMissEntry(missKey, 'instrumental');
      return { status: 'instrumental', reason: 'Faixa instrumental segundo o catálogo LRCLIB.' };
    }

    saveMissEntry(missKey, 'not-found');
    return { status: 'not-found', reason: 'Nenhuma letra compatível encontrada no LRCLIB.' };
  } catch {
    return { status: 'error', reason: 'Erro de rede ao consultar LRCLIB.' };
  }
}

export function evaluatePastedLyricsSuspicion(rawText: string): {
  suspicious: boolean;
  reason?: string;
} {
  const text = rawText.trim();
  if (!text) return { suspicious: true, reason: 'Texto vazio.' };

  if (/^https?:\/\/\S+$/i.test(text)) {
    return {
      suspicious: true,
      reason: 'O conteúdo colado parece ser apenas um link (URL), não uma letra.',
    };
  }

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (text.length < 24 || (lines.length === 1 && text.split(/\s+/).length < 6)) {
    return {
      suspicious: true,
      reason: 'O texto colado é muito curto (menos de 24 caracteres ou 1 linha curta).',
    };
  }

  return { suspicious: false };
}

export function buildLyricsSearchLinks(artist: string, title: string): {
  googleUrl: string;
  geniusUrl: string;
  vagalumeUrl: string;
} {
  const cleanArtist =
    normalizeSearchText(artist) === 'artista desconhecido' ? '' : artist.trim();
  const query = [cleanArtist, title.trim()].filter(Boolean).join(' ');
  const qGoogle = encodeURIComponent(`letra ${query}`.trim());
  const qSimple = encodeURIComponent(query);
  return {
    googleUrl: `https://www.google.com/search?q=${qGoogle}`,
    geniusUrl: `https://genius.com/search?q=${qSimple}`,
    vagalumeUrl: `https://www.vagalume.com.br/search.php?q=${qSimple}`,
  };
}

export async function fetchLyricsWithUserAiKey(opts: {
  artist: string;
  title: string;
  apiKey: string;
  endpoint?: string;
  model?: string;
}): Promise<string> {
  const endpoint = (opts.endpoint || 'https://api.openai.com/v1/chat/completions').trim();
  const model = (opts.model || 'gpt-4o-mini').trim();
  const apiKey = opts.apiKey.trim();
  if (!apiKey) {
    throw new Error('Nenhuma chave de API configurada para busca com IA.');
  }

  const prompt = `Retorne apenas a letra da música "${opts.title}"${
    opts.artist && normalizeSearchText(opts.artist) !== 'artista desconhecido'
      ? ` de "${opts.artist}"`
      : ''
  }, sem comentários extras. Se não tiver certeza, responda exatamente "NAO_ENCONTRADA".`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: 'Você é um assistente preciso de letras musicais.' },
        { role: 'user', content: prompt },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`Erro da API de IA (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data?.choices?.[0]?.message?.content?.trim();
  if (!content || content === 'NAO_ENCONTRADA') {
    throw new Error('A IA não encontrou a letra solicitada.');
  }
  return content;
}
