import { LyricLine } from '../types/media';

const LRC_TIME_RE = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

export interface LrcMetadata {
  title?: string;
  artist?: string;
  album?: string;
  by?: string;
  offsetMs?: number;
}

export interface ParsedLyricsDocument {
  lines: LyricLine[];
  metadata: LrcMetadata;
  hasTimedLines: boolean;
}

function parseTimeTag(minStr: string, secStr: string, fracStr?: string): number {
  const mins = Number(minStr);
  const secs = Number(secStr);
  if (!fracStr) return mins * 60 + secs;
  const frac = fracStr.length === 3 ? Number(fracStr) / 1000 : Number(fracStr) / Math.pow(10, fracStr.length);
  return mins * 60 + secs + frac;
}

export function formatLrcTimestamp(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const centis = Math.floor((clamped - Math.floor(clamped)) * 100);
  return `[${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}]`;
}

export function sortLyricsChronologically(lines: LyricLine[]): LyricLine[] {
  return [...lines].sort((a, b) => {
    if (a.timeSec === null && b.timeSec === null) return a.id - b.id;
    if (a.timeSec === null) return 1;
    if (b.timeSec === null) return -1;
    return a.timeSec - b.timeSec;
  });
}

export function parseLyricsDocument(raw: string): ParsedLyricsDocument {
  const clean = raw.replace(/\r\n/g, '\n').trim();
  if (!clean) return { lines: [], metadata: {}, hasTimedLines: false };

  const rows = clean.split('\n');
  const parsed: LyricLine[] = [];
  const metadata: LrcMetadata = {};
  let counter = 1;

  for (const row of rows) {
    const trimmed = row.trim();
    if (!trimmed) continue;

    const metaMatch = /^\[(ar|ti|al|by|offset|length|re|ve):([^\]]*)\]$/i.exec(trimmed);
    if (metaMatch) {
      const tag = metaMatch[1].toLowerCase();
      const val = metaMatch[2].trim();
      if (tag === 'ti' && val) metadata.title = val;
      if (tag === 'ar' && val) metadata.artist = val;
      if (tag === 'al' && val) metadata.album = val;
      if (tag === 'by' && val) metadata.by = val;
      if (tag === 'offset') {
        const ms = Number(val);
        if (Number.isFinite(ms)) metadata.offsetMs = ms;
      }
      continue;
    }

    const matches = Array.from(trimmed.matchAll(LRC_TIME_RE));
    if (matches.length > 0) {
      const lyricText = trimmed.replace(LRC_TIME_RE, '').trim();
      for (const m of matches) {
        const timeSec = parseTimeTag(m[1], m[2], m[3]);
        parsed.push({
          id: counter++,
          timeSec,
          text: lyricText || '♪',
        });
      }
    } else {
      parsed.push({
        id: counter++,
        timeSec: null,
        text: trimmed,
      });
    }
  }

  const hasTimedLines = parsed.some((l) => l.timeSec !== null);
  return {
    lines: hasTimedLines ? sortLyricsChronologically(parsed) : parsed,
    metadata,
    hasTimedLines,
  };
}

export function parseLyrics(raw: string): LyricLine[] {
  return parseLyricsDocument(raw).lines;
}

export function exportLyricsToLrc(
  lines: LyricLine[],
  title?: string,
  artist?: string,
  album?: string,
  offsetMs?: number
): string {
  const header: string[] = [];
  if (title) header.push(`[ti:${title}]`);
  if (artist) header.push(`[ar:${artist}]`);
  if (album) header.push(`[al:${album}]`);
  if (offsetMs && Number.isFinite(offsetMs)) header.push(`[offset:${Math.round(offsetMs)}]`);
  const ordered = lines.some((l) => l.timeSec !== null) ? sortLyricsChronologically(lines) : lines;
  const body = ordered.map((line) =>
    line.timeSec !== null ? `${formatLrcTimestamp(line.timeSec)} ${line.text}` : line.text
  );
  return [...header, ...body].join('\n');
}

export function getActiveLyricIndex(lines: LyricLine[], currentTimeSec: number, offsetSec = 0): number {
  const t = currentTimeSec + offsetSec;
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    const lt = lines[i].timeSec;
    if (lt !== null && lt <= t + 0.05) {
      active = i;
    } else if (lt !== null && lt > t + 0.05) {
      break;
    }
  }
  return active;
}
