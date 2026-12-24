import { normalizeSearchText } from './classifier';

const RIP_NOISE_PATTERNS: RegExp[] = [
  /https?:\/\/\S+/gi,
  /\b(?:www\.)?(?:youtube\.com|youtu\.be)\S*/gi,
  /\(\s*_?FLP\s*\)/gi,
  /\b_?FLP\b/gi,
  /\[(?:Free Download|Official[^\]]*|Lyrics?|Audio|HD|HQ|4K|1080p|720p)\]/gi,
  /\((?:Official\s*(?:Music\s*)?Video|Official\s*Audio|Official\s*Lyric\s*Video|Lyric\s*Video|Lyrics?|Audio|Music\s*Video|Visualizer|Live|HD|HQ|Explicit|Clean)\)/gi,
  /\((?:M4A|MP3|AAC|OPUS|FLAC)[_\s-]*(?:\d{2,4}K(?:bps)?)\)/gi,
  /\((?:\d{2,4}\s*kbps)\)/gi,
  /\bFULL\s*VER(?:\([^)]*\))?/gi,
  /\((?:Remaster(?:ed)?(?:\s*\d{4})?)\)/gi,
  /\b(?:128kbps|192kbps|256kbps|320kbps|HQ)\b/gi,
];

export interface InferredFilenameMetadata {
  title: string;
  artist: string;
  album?: string;
  inferred: boolean;
}

export function cleanRipFilename(rawName: string): string {
  // Remove extension if present
  let text = String(rawName || '').replace(/\.[a-zA-Z0-9]{1,5}$/, '').trim();
  if (!text) return 'Arquivo sem nome';

  // Replace underscores with spaces first so patterns like (Official_Video) also match
  text = text.replace(/_+/g, ' ');

  for (const rx of RIP_NOISE_PATTERNS) {
    text = text.replace(rx, ' ');
  }

  text = text.replace(/\(\s*\)/g, ' ').replace(/\[\s*\]/g, ' ');
  text = text.replace(/\s{2,}/g, ' ').trim();
  // Strip leading track numbers like "04 " or "01 - " when followed by alphabetic title
  text = text.replace(/^\d{1,3}\s*[-.]?\s+(?=[a-zA-ZÀ-ÿ])/, '');
  text = text.replace(/^[-–—_.\s]+|[-–—_.\s]+$/g, '').trim();

  return text || rawName.replace(/\.[^/.]+$/, '').trim() || rawName;
}

export function inferMetadataFromFilename(
  fileName: string,
  knownArtists: readonly string[] = [],
  organizeByMetadata = true
): InferredFilenameMetadata {
  const rawBase = fileName.replace(/\.[^/.]+$/, '').trim();
  if (!organizeByMetadata) {
    return {
      title: rawBase || fileName,
      artist: 'Artista Desconhecido',
      inferred: false,
    };
  }

  const cleaned = cleanRipFilename(fileName);
  const parts = cleaned
    .split(/\s+[-–—]\s+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length >= 3) {
    return {
      artist: parts[0],
      album: parts[1],
      title: parts.slice(2).join(' - '),
      inferred: true,
    };
  }

  if (parts.length === 2) {
    const leftNorm = normalizeSearchText(parts[0]);
    const rightNorm = normalizeSearchText(parts[1]);
    const knownSet = new Set(knownArtists.map((a) => normalizeSearchText(a)).filter((a) => a && a !== 'artista desconhecido'));
    // If right-hand segment matches a known artist and left does not, swap gracefully
    if (knownSet.size > 0 && !knownSet.has(leftNorm) && knownSet.has(rightNorm)) {
      return {
        artist: parts[1],
        title: parts[0],
        inferred: true,
      };
    }
    return {
      artist: parts[0],
      title: parts[1],
      inferred: true,
    };
  }

  // Also attempt matching a known artist prefix separated by dash or space
  if (knownArtists.length > 0) {
    const cleanedNorm = normalizeSearchText(cleaned);
    for (const artist of knownArtists) {
      const aNorm = normalizeSearchText(artist);
      if (!aNorm || aNorm === 'artista desconhecido' || aNorm.length < 2) continue;
      if (
        cleanedNorm.startsWith(`${aNorm} - `) ||
        cleanedNorm.startsWith(`${aNorm}-`) ||
        cleanedNorm.startsWith(`${aNorm} `)
      ) {
        const rest = cleaned.slice(artist.length).replace(/^[\s-]+/, '').trim();
        if (rest) {
          return {
            artist: artist.trim(),
            title: rest,
            inferred: true,
          };
        }
      }
    }
  }

  return {
    title: cleaned || rawBase || fileName,
    artist: 'Artista Desconhecido',
    inferred: cleaned !== rawBase,
  };
}
