export type TokenKind = 'word' | 'subword' | 'number' | 'punct' | 'whitespace' | 'cjk';

export interface AnalyzedToken {
  index: number;
  text: string;
  kind: TokenKind;
  bytes: number;
}

export interface TokenizerFrequency {
  token: string;
  count: number;
  kind: TokenKind;
}

export interface TokenizerReport {
  chars: number;
  bytesUtf8: number;
  words: number;
  lines: number;
  punctCount: number;
  nonSpaceTokens: number;
  totalTokens: number;
  avgCharsPerToken: number;
  tokens: AnalyzedToken[];
  topFrequencies: TokenizerFrequency[];
}

const utf8Encoder = new TextEncoder();

function utf8Length(value: string): number {
  return utf8Encoder.encode(value).length;
}

function splitWordSubwords(word: string): { text: string; kind: 'word' | 'subword' }[] {
  if (word.length <= 6) {
    return [{ text: word, kind: 'word' }];
  }
  const chunks: { text: string; kind: 'word' | 'subword' }[] = [];
  let cursor = 0;
  const maxChunk = 4;
  while (cursor < word.length) {
    const remaining = word.length - cursor;
    const take = remaining <= 5 ? remaining : maxChunk;
    const slice = word.slice(cursor, cursor + take);
    chunks.push({
      text: slice,
      kind: cursor === 0 ? 'word' : 'subword',
    });
    cursor += take;
  }
  return chunks;
}

const TOKEN_SEGMENT_RE =
  /(\s+|[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]|\d+(?:[.,]\d+)?|[\p{L}\p{M}]+|[^\s])/gu;

export function analyzeTextTokens(text: string): TokenizerReport {
  const input = text ?? '';
  const chars = Array.from(input).length;
  const bytesUtf8 = utf8Length(input);
  const lines = input.length === 0 ? 0 : input.split(/\r\n|\r|\n/).length;

  const tokens: AnalyzedToken[] = [];
  const freqMap = new Map<string, { token: string; count: number; kind: TokenKind }>();
  let words = 0;
  let punctCount = 0;
  let nonSpaceTokens = 0;

  if (input.length > 0) {
    const matches = input.match(TOKEN_SEGMENT_RE) ?? [];
    for (const seg of matches) {
      if (/^\s+$/.test(seg)) {
        tokens.push({
          index: tokens.length,
          text: seg,
          kind: 'whitespace',
          bytes: utf8Length(seg),
        });
        continue;
      }

      if (/^[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]$/.test(seg)) {
        words += 1;
        nonSpaceTokens += 1;
        tokens.push({
          index: tokens.length,
          text: seg,
          kind: 'cjk',
          bytes: utf8Length(seg),
        });
        const existing = freqMap.get(seg);
        if (existing) existing.count += 1;
        else freqMap.set(seg, { token: seg, count: 1, kind: 'cjk' });
        continue;
      }

      if (/^\d+(?:[.,]\d+)?$/.test(seg)) {
        words += 1;
        for (let i = 0; i < seg.length; i += 4) {
          const piece = seg.slice(i, i + 4);
          nonSpaceTokens += 1;
          tokens.push({
            index: tokens.length,
            text: piece,
            kind: 'number',
            bytes: utf8Length(piece),
          });
          const key = `num:${piece}`;
          const existing = freqMap.get(key);
          if (existing) existing.count += 1;
          else freqMap.set(key, { token: piece, count: 1, kind: 'number' });
        }
        continue;
      }

      if (/^[\p{L}\p{M}]+$/u.test(seg)) {
        words += 1;
        const subwords = splitWordSubwords(seg);
        for (const sw of subwords) {
          nonSpaceTokens += 1;
          tokens.push({
            index: tokens.length,
            text: sw.text,
            kind: sw.kind,
            bytes: utf8Length(sw.text),
          });
          const normKey = `${sw.kind}:${sw.text.toLowerCase()}`;
          const existing = freqMap.get(normKey);
          if (existing) existing.count += 1;
          else freqMap.set(normKey, { token: sw.text.toLowerCase(), count: 1, kind: sw.kind });
        }
        continue;
      }

      punctCount += 1;
      nonSpaceTokens += 1;
      tokens.push({
        index: tokens.length,
        text: seg,
        kind: 'punct',
        bytes: utf8Length(seg),
      });
      const pKey = `punct:${seg}`;
      const existing = freqMap.get(pKey);
      if (existing) existing.count += 1;
      else freqMap.set(pKey, { token: seg, count: 1, kind: 'punct' });
    }
  }

  const nonSpaceChars = tokens
    .filter((t) => t.kind !== 'whitespace')
    .reduce((acc, t) => acc + Array.from(t.text).length, 0);

  const avgCharsPerToken =
    nonSpaceTokens > 0 ? Number((nonSpaceChars / nonSpaceTokens).toFixed(2)) : 0;

  const topFrequencies = Array.from(freqMap.values())
    .sort((a, b) => b.count - a.count || a.token.localeCompare(b.token))
    .slice(0, 15);

  return {
    chars,
    bytesUtf8,
    words,
    lines,
    punctCount,
    nonSpaceTokens,
    totalTokens: tokens.length,
    avgCharsPerToken,
    tokens,
    topFrequencies,
  };
}
