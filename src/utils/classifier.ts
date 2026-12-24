import {
  DuplicateCandidate,
  MediaCategory,
  MediaItem,
  RepeatMode,
  SubtitleCue,
} from '../types/media';
import { inferMetadataFromFilename } from './filenameInference';

const AUDIO_EXTS = new Set([
  'mp3', 'flac', 'wav', 'aac', 'm4a', 'ogg', 'opus', 'aiff', 'aif', 'alac', 'wma', 'ape', 'ac3', 'dts',
]);
const VIDEO_EXTS = new Set([
  'mp4', 'mkv', 'avi', 'mov', 'webm', 'wmv', 'm4v', 'flv', 'mpeg', 'mpg', '3gp', 'ts', 'mts',
]);
const IMAGE_EXTS = new Set([
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'heic', 'heif', 'tiff', 'tif',
]);
const DOC_EXTS = new Set([
  'pdf',
  'epub',
  'txt',
  'doc',
  'docx',
  'odt',
  'rtf',
  'md',
  'csv',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'srt',
  'vtt',
]);
const OFFICE_UNRENDERABLE_EXTS = new Set(['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'epub']);
const ARCHIVE_EXTS = new Set(['zip', 'rar', '7z', 'tar', 'gz']);

const NATIVE_AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'opus', 'aac', 'm4a', 'flac', 'webm']);
const NATIVE_VIDEO_EXTS = new Set(['mp4', 'webm', 'm4v', 'mov']);

export interface FormatMatrixGroup {
  category: MediaCategory;
  title: string;
  formats: Array<{
    ext: string;
    support: 'native' | 'limited' | 'storage-only';
    note: string;
  }>;
}

export interface WatchedFolderScanCandidate {
  fileName: string;
  relativePath: string;
  sizeBytes: number;
  lastModified: number;
}

export interface WatchedFolderDiffResult<T extends WatchedFolderScanCandidate = WatchedFolderScanCandidate> {
  unchanged: T[];
  toImport: T[];
  removedIds: string[];
  recoveredIds: string[];
}

export interface FileSignatureDetection {
  ext?: string;
  mime?: string;
  category?: MediaCategory;
  label?: string;
  confidence: 'high' | 'medium' | 'none';
}

export function getFileExtension(fileName: string): string {
  const clean = fileName.split('?')[0].split('#')[0];
  const idx = clean.lastIndexOf('.');
  if (idx === -1 || idx === clean.length - 1) return '';
  return clean.slice(idx + 1).toLowerCase();
}

export function normalizeSearchText(input?: string | null): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeGroupKey(input: string | undefined, fallback = 'desconhecido'): string {
  const norm = normalizeSearchText(input ?? '');
  return norm || fallback;
}

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\.{2,}/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+/, '')
    .trim();
  return cleaned || 'arquivo_nexus';
}

export function validateDownloadUrl(raw: string): { valid: boolean; normalized?: string; reason?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, reason: 'Informe uma URL válida para iniciar o download.' };
  }
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return { valid: false, reason: 'Apenas URLs HTTP ou HTTPS são permitidas por segurança.' };
    }
    return { valid: true, normalized: url.toString() };
  } catch {
    return { valid: false, reason: 'Formato de URL inválido. Inclua https:// ou http://.' };
  }
}

function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
  if (bytes.length < offset + length) return '';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
}

export function detectFileSignature(bytes?: Uint8Array, fileName = ''): FileSignatureDetection {
  if (!bytes || bytes.length < 4) return { confidence: 'none' };
  const ext = getFileExtension(fileName);

  // PNG: 89 50 4E 47
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { ext: 'png', mime: 'image/png', category: 'image', label: 'PNG Signature', confidence: 'high' };
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg', category: 'image', label: 'JPEG Signature', confidence: 'high' };
  }
  // GIF: GIF8
  if (asciiAt(bytes, 0, 4) === 'GIF8') {
    return { ext: 'gif', mime: 'image/gif', category: 'image', label: 'GIF Signature', confidence: 'high' };
  }
  // BMP: BM
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return { ext: 'bmp', mime: 'image/bmp', category: 'image', label: 'BMP Signature', confidence: 'medium' };
  }
  // TIFF: II*\0 or MM\0*
  if (
    (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
    (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a)
  ) {
    return { ext: 'tiff', mime: 'image/tiff', category: 'image', label: 'TIFF Signature', confidence: 'high' };
  }
  // PDF: %PDF
  if (asciiAt(bytes, 0, 4) === '%PDF') {
    return { ext: 'pdf', mime: 'application/pdf', category: 'document', label: 'PDF Signature', confidence: 'high' };
  }
  // RTF: {\rtf
  if (bytes.length >= 5 && asciiAt(bytes, 0, 5) === '{\\rtf') {
    return { ext: 'rtf', mime: 'application/rtf', category: 'document', label: 'RTF Signature', confidence: 'high' };
  }
  // MP3 ID3 tag or MPEG sync frame
  if (
    asciiAt(bytes, 0, 3) === 'ID3' ||
    (bytes[0] === 0xff && (bytes[1] === 0xfb || bytes[1] === 0xf3 || bytes[1] === 0xf2))
  ) {
    return { ext: 'mp3', mime: 'audio/mpeg', category: 'music', label: 'MP3/ID3 Signature', confidence: 'high' };
  }
  // FLAC: fLaC
  if (asciiAt(bytes, 0, 4) === 'fLaC') {
    return { ext: 'flac', mime: 'audio/flac', category: 'music', label: 'FLAC Signature', confidence: 'high' };
  }
  // APE (Monkey's Audio): MAC
  if (asciiAt(bytes, 0, 4) === 'MAC ') {
    return { ext: 'ape', mime: 'audio/x-ape', category: 'music', label: 'APE Signature', confidence: 'high' };
  }
  // OGG: OggS
  if (asciiAt(bytes, 0, 4) === 'OggS') {
    return { ext: 'ogg', mime: 'audio/ogg', category: 'music', label: 'OGG Signature', confidence: 'high' };
  }
  // ASF / WMA / WMV: 30 26 B2 75
  if (bytes[0] === 0x30 && bytes[1] === 0x26 && bytes[2] === 0xb2 && bytes[3] === 0x75) {
    if (ext === 'wmv') {
      return { ext: 'wmv', mime: 'video/x-ms-wmv', category: 'video', label: 'ASF/WMV Signature', confidence: 'high' };
    }
    return { ext: 'wma', mime: 'audio/x-ms-wma', category: 'music', label: 'ASF/WMA Signature', confidence: 'high' };
  }
  // IFF FORM container: AIFF / AIFC
  if (asciiAt(bytes, 0, 4) === 'FORM' && bytes.length >= 12) {
    const sub = asciiAt(bytes, 8, 4);
    if (sub === 'AIFF' || sub === 'AIFC') {
      return { ext: 'aiff', mime: 'audio/aiff', category: 'music', label: 'IFF/AIFF Signature', confidence: 'high' };
    }
  }
  // RIFF container: WAVE / AVI / WEBP
  if (asciiAt(bytes, 0, 4) === 'RIFF' && bytes.length >= 12) {
    const sub = asciiAt(bytes, 8, 4);
    if (sub === 'WAVE') {
      return { ext: 'wav', mime: 'audio/wav', category: 'music', label: 'RIFF/WAVE Signature', confidence: 'high' };
    }
    if (sub === 'AVI ') {
      return { ext: 'avi', mime: 'video/x-msvideo', category: 'video', label: 'RIFF/AVI Signature', confidence: 'high' };
    }
    if (sub === 'WEBP') {
      return { ext: 'webp', mime: 'image/webp', category: 'image', label: 'RIFF/WEBP Signature', confidence: 'high' };
    }
  }
  // ISO BMFF (ftyp at offset 4): M4A / ALAC / 3GP / HEIF / HEIC / MP4 / MOV
  if (bytes.length >= 12 && asciiAt(bytes, 4, 4) === 'ftyp') {
    const brand = asciiAt(bytes, 8, 4).toLowerCase();
    if (
      brand.startsWith('m4a') ||
      brand.startsWith('m4b') ||
      ext === 'm4a' ||
      ext === 'm4b' ||
      ext === 'alac' ||
      ext === 'aac'
    ) {
      return {
        ext: ext === 'alac' ? 'alac' : ext === 'm4b' ? 'm4b' : 'm4a',
        mime: 'audio/mp4',
        category: 'music',
        label: 'ISO M4A/ALAC Signature',
        confidence: 'high',
      };
    }
    if (brand.startsWith('heic') || brand.startsWith('heix') || brand.startsWith('mif1') || brand.startsWith('msf1')) {
      return { ext: ext === 'heif' ? 'heif' : 'heic', mime: 'image/heic', category: 'image', label: 'HEIF/HEIC Signature', confidence: 'high' };
    }
    if (brand.startsWith('3gp')) {
      return { ext: '3gp', mime: 'video/3gpp', category: 'video', label: '3GPP Signature', confidence: 'high' };
    }
    return { ext: ext === 'mov' ? 'mov' : 'mp4', mime: 'video/mp4', category: 'video', label: 'ISO MP4/MOV Signature', confidence: 'high' };
  }
  // EBML (WebM / MKV): 1A 45 DF A3
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    const headerStr = asciiAt(bytes, 0, Math.min(bytes.length, 64)).toLowerCase();
    if (headerStr.includes('webm')) {
      return { ext: 'webm', mime: 'video/webm', category: 'video', label: 'WebM EBML Signature', confidence: 'high' };
    }
    return { ext: 'mkv', mime: 'video/x-matroska', category: 'video', label: 'Matroska EBML Signature', confidence: 'high' };
  }
  // MPEG-TS sync byte 0x47 (when extension matches ts/mts)
  if (bytes[0] === 0x47 && (ext === 'ts' || ext === 'mts')) {
    return { ext, mime: 'video/mp2t', category: 'video', label: 'MPEG-TS Signature', confidence: 'medium' };
  }
  // ZIP / PK-based Office/EPUB vs Archive
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05)) {
    if (ext === 'epub' || ext === 'docx' || ext === 'xlsx' || ext === 'pptx' || ext === 'odt') {
      return { ext, category: 'document', label: `ZIP-Container (.${ext.toUpperCase()})`, confidence: 'high' };
    }
    return { ext: 'zip', mime: 'application/zip', category: 'archive', label: 'ZIP/PK Signature', confidence: 'high' };
  }
  // RAR: Rar!
  if (asciiAt(bytes, 0, 4) === 'Rar!') {
    return { ext: 'rar', mime: 'application/vnd.rar', category: 'archive', label: 'RAR Signature', confidence: 'high' };
  }
  // 7Z: 37 7A BC AF 27 1C
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x37 &&
    bytes[1] === 0x7a &&
    bytes[2] === 0xbc &&
    bytes[3] === 0xaf &&
    bytes[4] === 0x27 &&
    bytes[5] === 0x1c
  ) {
    return { ext: '7z', mime: 'application/x-7z-compressed', category: 'archive', label: '7-Zip Signature', confidence: 'high' };
  }
  // GZIP: 1F 8B
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    return { ext: 'gz', mime: 'application/gzip', category: 'archive', label: 'GZIP Signature', confidence: 'high' };
  }
  // SVG text check
  const sampleText = asciiAt(bytes, 0, Math.min(bytes.length, 64)).trimStart().toLowerCase();
  if (sampleText.startsWith('<svg') || (sampleText.startsWith('<?xml') && sampleText.includes('svg'))) {
    return { ext: 'svg', mime: 'image/svg+xml', category: 'image', label: 'SVG XML Signature', confidence: 'high' };
  }

  return { confidence: 'none' };
}

export function classifyFile(
  fileName: string,
  mimeType = '',
  headerBytes?: Uint8Array
): MediaCategory {
  const sig = detectFileSignature(headerBytes, fileName);
  if (sig.category && sig.confidence === 'high') {
    return sig.category;
  }

  const ext = getFileExtension(fileName);
  const mime = mimeType.toLowerCase();

  if (AUDIO_EXTS.has(ext) || mime.startsWith('audio/')) return 'music';
  if (VIDEO_EXTS.has(ext) || mime.startsWith('video/')) return 'video';
  if (IMAGE_EXTS.has(ext) || mime.startsWith('image/')) return 'image';
  if (
    DOC_EXTS.has(ext) ||
    mime.startsWith('text/') ||
    mime === 'application/pdf' ||
    mime === 'application/epub+zip' ||
    mime.includes('officedocument') ||
    mime.includes('msword') ||
    mime.includes('spreadsheet')
  ) {
    return 'document';
  }
  if (
    ARCHIVE_EXTS.has(ext) ||
    mime.includes('zip') ||
    mime.includes('rar') ||
    mime.includes('7z') ||
    mime.includes('tar') ||
    mime.includes('gzip')
  ) {
    return 'archive';
  }
  if (sig.category) return sig.category;
  return 'other';
}

const runtimeCodecCache = new Map<string, string>();

export function probeBrowserMediaMime(category: 'music' | 'video', mime: string): 'probably' | 'maybe' | '' | null {
  if (!mime || typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return null;
  }
  const cacheKey = `${category}:${mime}`;
  const cached = runtimeCodecCache.get(cacheKey);
  if (cached !== undefined) {
    return cached as 'probably' | 'maybe' | '';
  }
  try {
    const el = document.createElement(category === 'video' ? 'video' : 'audio');
    if (typeof el?.canPlayType !== 'function') return null;
    const res = el.canPlayType(mime);
    runtimeCodecCache.set(cacheKey, res);
    return res;
  } catch {
    return null;
  }
}

export function checkPlaybackCompatibility(
  fileName: string,
  mimeType = '',
  headerBytes?: Uint8Array
): { compatibility: 'native' | 'limited' | 'unsupported'; note?: string } {
  const sig = detectFileSignature(headerBytes, fileName);
  const ext = getFileExtension(fileName) || sig.ext || '';
  const category = classifyFile(fileName, mimeType, headerBytes);
  const resolvedMime = (mimeType || sig.mime || '').toLowerCase();

  if (category === 'music') {
    const probe = resolvedMime ? probeBrowserMediaMime('music', resolvedMime) : null;
    if (probe === 'probably' || NATIVE_AUDIO_EXTS.has(ext)) {
      return { compatibility: 'native' };
    }
    if (probe === 'maybe') {
      return {
        compatibility: 'limited',
        note: `Suporte parcial para .${ext.toUpperCase() || 'AUDIO'} neste navegador; se falhar, converta para WAV/MP3.`,
      };
    }
    return {
      compatibility: 'limited',
      note: `O formato .${ext.toUpperCase()} depende de suporte do navegador/codec do sistema.`,
    };
  }

  if (category === 'video') {
    const probe = resolvedMime ? probeBrowserMediaMime('video', resolvedMime) : null;
    if (NATIVE_VIDEO_EXTS.has(ext)) {
      if (probe === '') {
        return {
          compatibility: 'limited',
          note: `Contêiner .${ext.toUpperCase()} reconhecido, porém o codec interno pode exigir conversão ou reprodutor externo.`,
        };
      }
      return { compatibility: 'native' };
    }
    if (probe === 'probably') {
      return { compatibility: 'native' };
    }
    return {
      compatibility: 'limited',
      note: `Contêiner .${ext.toUpperCase()} pode exigir codecs específicos (HEVC/MKV/AVI) não nativos em todos os navegadores.`,
    };
  }

  if (category === 'image') {
    if (ext === 'heic' || ext === 'heif' || ext === 'tiff' || ext === 'tif') {
      return {
        compatibility: 'limited',
        note: `Imagens .${ext.toUpperCase()} dependem de decodificador nativo do sistema operacional.`,
      };
    }
    return { compatibility: 'native' };
  }

  if (ext === 'txt' || ext === 'md' || ext === 'pdf' || ext === 'srt' || ext === 'vtt' || ext === 'csv' || ext === 'rtf') {
    return { compatibility: 'native' };
  }

  if (category === 'document' && OFFICE_UNRENDERABLE_EXTS.has(ext)) {
    return {
      compatibility: 'unsupported',
      note: `Arquivos .${ext.toUpperCase()} são armazenados com segurança para organização e exportação; não há motor de renderização nativo offline no navegador.`,
    };
  }

  if (category === 'archive') {
    return {
      compatibility: 'unsupported',
      note: 'Arquivos compactados permanecem armazenados com segurança e nunca são extraídos automaticamente.',
    };
  }

  return {
    compatibility: 'limited',
    note: 'Visualização direta limitada no navegador; arquivo mantido acessível para download/organização.',
  };
}

export function parseMediaFilename(
  fileName: string,
  organizeByMetadata = true,
  knownArtists: readonly string[] = []
): { title: string; artist: string; album?: string; inferred?: boolean } {
  const res = inferMetadataFromFilename(fileName, knownArtists, organizeByMetadata);
  const out: { title: string; artist: string; album?: string; inferred?: boolean } = {
    title: res.title,
    artist: res.artist,
  };
  if (res.album) out.album = res.album;
  return out;
}

export function findDuplicate(
  candidate: { fileName: string; sizeBytes: number; sha256?: string; title?: string; artist?: string },
  existingItems: MediaItem[]
): DuplicateCandidate | undefined {
  const parsed = parseMediaFilename(candidate.fileName);
  const candidateTitle = (candidate.title ?? parsed.title).trim().toLowerCase();

  // 1. Content hash matches: differentiate identical name vs same-content-renamed
  if (candidate.sha256) {
    const hashMatches = existingItems.filter((item) => item.sha256 && item.sha256 === candidate.sha256);
    if (hashMatches.length > 0) {
      const exactMatch = hashMatches.find((m) => m.title.trim().toLowerCase() === candidateTitle);
      if (exactMatch) {
        return { existingId: exactMatch.id, existingTitle: exactMatch.title, reason: 'identical' };
      }
      return {
        existingId: hashMatches[0].id,
        existingTitle: hashMatches[0].title,
        reason: 'same-content-renamed',
      };
    }
  }

  // 2. Same normalized title: differentiate different-content (different hashes) vs possible duplicate
  for (const item of existingItems) {
    if (item.title.trim().toLowerCase() === candidateTitle) {
      if (candidate.sha256 && item.sha256 && candidate.sha256 !== item.sha256) {
        return {
          existingId: item.id,
          existingTitle: item.title,
          reason: 'same-name-different-content',
        };
      }
      if (candidate.sizeBytes > 0 && item.sizeBytes === candidate.sizeBytes) {
        return {
          existingId: item.id,
          existingTitle: item.title,
          reason: 'possible-duplicate',
        };
      }
    }
  }

  return undefined;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, i);
  return `${val >= 10 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}

export function formatSpeedAndEta(bytesPerSec?: number, etaSec?: number): string {
  const parts: string[] = [];
  if (bytesPerSec && bytesPerSec > 0) {
    parts.push(`${formatBytes(bytesPerSec)}/s`);
  }
  if (etaSec !== undefined && Number.isFinite(etaSec) && etaSec >= 0) {
    parts.push(`~${formatDuration(Math.ceil(etaSec))}`);
  }
  return parts.join(' · ');
}

export function buildSmartCollections(items: MediaItem[]) {
  const sortedByAdded = [...items].sort((a, b) => b.addedAt - a.addedAt);
  const mostPlayed = [...items].filter((i) => i.playCount > 0).sort((a, b) => b.playCount - a.playCount);
  const neverPlayed = items.filter((i) => i.playCount === 0);
  const favorites = items.filter((i) => i.favorite);
  const missingCover = items.filter((i) => !i.coverUrl && (i.category === 'music' || i.category === 'video'));
  const unclassified = items.filter((i) => i.category === 'other');
  const largeFiles = items.filter((i) => i.sizeBytes >= 20 * 1024 * 1024);
  const recentVideos = sortedByAdded.filter((i) => i.category === 'video').slice(0, 12);
  const recentDocuments = sortedByAdded.filter((i) => i.category === 'document').slice(0, 12);

  // Compute albums with only 1 track as potential incomplete albums & probable duplicate titles
  const albumCounts = new Map<string, number>();
  const titleCounts = new Map<string, number>();
  for (const it of items) {
    if (it.category === 'music' && it.album && it.album !== 'Importados') {
      const k = `${it.album.toLowerCase()}__${it.artist.toLowerCase()}`;
      albumCounts.set(k, (albumCounts.get(k) ?? 0) + 1);
    }
    const tk = it.title.trim().toLowerCase();
    titleCounts.set(tk, (titleCounts.get(tk) ?? 0) + 1);
  }
  const incompleteAlbums = items.filter(
    (i) => i.category === 'music' && i.album && albumCounts.get(`${i.album.toLowerCase()}__${i.artist.toLowerCase()}`) === 1
  );
  const probableDuplicates = items.filter((i) => (titleCounts.get(i.title.trim().toLowerCase()) ?? 0) > 1);

  return {
    recentlyAdded: sortedByAdded.slice(0, 12),
    mostPlayed: mostPlayed.slice(0, 12),
    neverPlayed,
    favorites,
    missingCover,
    unclassified,
    largeFiles,
    recentVideos,
    recentDocuments,
    incompleteAlbums,
    probableDuplicates,
  };
}

export function getNextTrackIndex(
  currentIndex: number,
  queueLength: number,
  shuffle: boolean,
  repeat: RepeatMode,
  randomFn: () => number = Math.random
): number {
  if (queueLength <= 0) return -1;
  if (repeat === 'one' && currentIndex >= 0 && currentIndex < queueLength) {
    return currentIndex;
  }
  if (shuffle && queueLength > 1) {
    let next = Math.floor(randomFn() * queueLength);
    if (next === currentIndex) {
      next = (currentIndex + 1) % queueLength;
    }
    return next;
  }
  const next = currentIndex + 1;
  if (next < queueLength) return next;
  return repeat === 'all' ? 0 : -1;
}

export function getPreviousTrackIndex(
  currentIndex: number,
  queueLength: number,
  repeat: RepeatMode
): number {
  if (queueLength <= 0) return -1;
  if (currentIndex > 0) return currentIndex - 1;
  return repeat === 'all' ? queueLength - 1 : 0;
}

function parseTimestampToSeconds(ts: string): number {
  const clean = ts.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length === 3) {
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  }
  if (parts.length === 2) {
    return Number(parts[0]) * 60 + Number(parts[1]);
  }
  return 0;
}

export function parseSubtitles(raw: string): SubtitleCue[] {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/^WEBVTT[^\n]*\n+/, '').trim();
  if (!normalized) return [];
  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];
  let counter = 1;

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) continue;
    const timingLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timingLineIdx === -1) continue;
    const [startRaw, endRaw] = lines[timingLineIdx].split('-->');
    const startSec = parseTimestampToSeconds(startRaw);
    const endSec = parseTimestampToSeconds(endRaw.trim().split(/\s+/)[0]);
    const text = lines.slice(timingLineIdx + 1).join('\n').replace(/<[^>]+>/g, '');
    if (Number.isFinite(startSec) && Number.isFinite(endSec) && text) {
      cues.push({ id: counter++, startSec, endSec, text });
    }
  }
  return cues;
}

export function isSvgFile(fileName: string, mimeType = ''): boolean {
  const ext = getFileExtension(fileName);
  return ext === 'svg' || mimeType.toLowerCase().includes('svg');
}

export function sanitizeSvgMarkup(rawSvg: string): string {
  if (!rawSvg || typeof rawSvg !== 'string') return '';
  let cleaned = rawSvg
    // Remove script, foreignObject, iframe, object, embed, applet, audio, video, base, meta elements
    .replace(/<(script|foreignObject|iframe|object|embed|applet|base|meta)\b[\s\S]*?>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|foreignObject|iframe|object|embed|applet|base|meta)\b[^>]*\/?>/gi, '')
    // Remove inline event handlers (onmouseover, onload, onclick, etc.)
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    // Strip srcdoc attributes
    .replace(/\ssrcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    // Strip SMIL animation elements targeting href/xlink:href/src
    .replace(/<(animate|set|animateTransform)\b[^>]*attributeName\s*=\s*(?:"(?:xlink:)?href"|'(?:xlink:)?href'|"(?:src)"|'(?:src)')[^>]*\/?>/gi, '')
    // Remove javascript:, vbscript:, data:text/html, and remote http(s):// URIs in href/xlink:href/src
    .replace(/\s(xlink:href|href|src)\s*=\s*(?:"\s*(?:javascript:|vbscript:|data:\s*text\/html|https?:\/\/|\/\/)[^"]*"|'\s*(?:javascript:|vbscript:|data:\s*text\/html|https?:\/\/|\/\/)[^']*')/gi, '')
    // Strip CSS expression(...), @import, or javascript: inside style tags/attributes
    .replace(/<style\b[\s\S]*?>([\s\S]*?)<\/style>/gi, (_m, css: string) => {
      const safeCss = css
        .replace(/@import\b[^;]*;?/gi, '')
        .replace(/expression\s*\([^)]*\)/gi, '')
        .replace(/url\s*\(\s*["']?\s*(?:javascript:|vbscript:|data:\s*text\/html|https?:\/\/)[^)]*\)/gi, 'none');
      return `<style>${safeCss}</style>`;
    })
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/url\s*\(\s*["']?\s*(?:javascript:|vbscript:|data:\s*text\/html)[^)]*\)/gi, 'none');

  // Ensure there is still a valid <svg root; otherwise return safe empty SVG placeholder
  if (!/<svg[\s>]/i.test(cleaned)) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"></svg>';
  }
  return cleaned;
}

export function getFormatCompatibilityMatrix(): FormatMatrixGroup[] {
  return [
    {
      category: 'music',
      title: 'Áudio',
      formats: [
        { ext: 'MP3, WAV, FLAC, AAC, M4A, OGG, OPUS', support: 'native', note: 'Reprodução Web Audio + Equalizador 10/15/31B + extração completa de capas e tags.' },
        { ext: 'ALAC, AIFF, AIF', support: 'limited', note: 'Metadados e capas extraídos; reprodução nativa varia por navegador (Safari nativo; Chromium pode pedir conversão).' },
        { ext: 'WMA, APE, AC3, DTS', support: 'limited', note: 'Reconhecimento e catalogação completos; codecs proprietários usam Conversor ou download externo.' },
      ],
    },
    {
      category: 'video',
      title: 'Vídeo',
      formats: [
        { ext: 'MP4, WebM, MOV, M4V', support: 'native', note: 'Player HTML5 com legendas SRT/VTT, Picture-in-Picture, velocidade e atalhos.' },
        { ext: 'MKV, AVI, MPEG, MPG, 3GP, TS, MTS, WMV, FLV', support: 'limited', note: 'Catalogação imediata; codecs como HEVC/AC3/WMV dependem do sistema ou player nativo do dispositivo.' },
      ],
    },
    {
      category: 'image',
      title: 'Imagens',
      formats: [
        { ext: 'JPG, JPEG, PNG, WebP, GIF, BMP', support: 'native', note: 'Galeria, zoom, miniaturas otimizadas e conversor WebP/PNG/JPEG embutido.' },
        { ext: 'SVG (Sanitizado)', support: 'native', note: 'Scripts e handlers removidos automaticamente antes da geração de miniatura e pré-visualização.' },
        { ext: 'HEIC, HEIF, TIFF, TIF', support: 'limited', note: 'Catalogação e download preservados; visualização nativa depende do suporte do sistema operacional.' },
      ],
    },
    {
      category: 'document',
      title: 'Documentos & Legendas',
      formats: [
        { ext: 'PDF, TXT, MD, CSV, RTF, SRT, VTT', support: 'native', note: 'Leitura direta integrada na Central de Documentos e vinculação automática de legendas.' },
        { ext: 'DOCX, XLSX, PPTX, DOC, XLS, PPT, ODT, EPUB', support: 'storage-only', note: 'Armazenados com integridade SHA-256 para organização e download; abertura em visualizador externo.' },
      ],
    },
  ];
}

export function diffWatchedFolderFiles<T extends WatchedFolderScanCandidate>(
  scanned: T[],
  existingFolderItems: MediaItem[]
): WatchedFolderDiffResult<T> {
  const existingByPath = new Map<string, MediaItem>();
  for (const item of existingFolderItems) {
    const key = (item.relativePath || item.title || '').toLowerCase();
    if (key) existingByPath.set(key, item);
  }

  const unchanged: T[] = [];
  const toImport: T[] = [];
  const recoveredIds: string[] = [];
  const seenKeys = new Set<string>();

  for (const entry of scanned) {
    const key = (entry.relativePath || entry.fileName || '').toLowerCase();
    seenKeys.add(key);
    const prev = existingByPath.get(key);
    if (prev && prev.sizeBytes === entry.sizeBytes) {
      const mtimeMatches =
        prev.fileLastModified === undefined ||
        entry.lastModified <= 0 ||
        Math.abs(prev.fileLastModified - entry.lastModified) < 2000;
      if (mtimeMatches) {
        unchanged.push(entry);
        if (prev.unavailable) {
          recoveredIds.push(prev.id);
        }
        continue;
      }
    }
    toImport.push(entry);
  }

  const removedIds: string[] = [];
  for (const item of existingFolderItems) {
    const key = (item.relativePath || item.title || '').toLowerCase();
    if (key && !seenKeys.has(key) && !item.unavailable) {
      removedIds.push(item.id);
    }
  }

  return { unchanged, toImport, removedIds, recoveredIds };
}

