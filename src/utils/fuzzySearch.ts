import { normalizeSearchText } from './classifier';

export interface FuzzyMatchResult {
  matched: boolean;
  score: number;
  indices: number[];
}

/**
 * Pure local fuzzy scorer that preserves exact substring priority while also
 * supporting ordered subsequence matches (e.g. "eq31" -> "Equalizador 31B").
 */
export function fuzzyScoreText(text: string, rawQuery: string): FuzzyMatchResult {
  const query = normalizeSearchText(rawQuery);
  if (!query) return { matched: true, score: 1, indices: [] };

  const targetNorm = normalizeSearchText(text);
  if (!targetNorm) return { matched: false, score: 0, indices: [] };

  const exactIdx = targetNorm.indexOf(query);
  if (exactIdx !== -1) {
    const startBonus = exactIdx === 0 ? 120 : targetNorm[exactIdx - 1] === ' ' ? 90 : 60;
    const lengthBonus = Math.round((query.length / Math.max(1, targetNorm.length)) * 40);
    const indices = Array.from({ length: query.length }, (_, i) => exactIdx + i);
    return {
      matched: true,
      score: 100 + startBonus + lengthBonus,
      indices,
    };
  }

  let qi = 0;
  let score = 0;
  let consecutive = 0;
  const indices: number[] = [];

  for (let ti = 0; ti < targetNorm.length && qi < query.length; ti++) {
    if (targetNorm[ti] === query[qi]) {
      indices.push(ti);
      consecutive++;
      const wordBoundary = ti === 0 || targetNorm[ti - 1] === ' ' || targetNorm[ti - 1] === '-' || targetNorm[ti - 1] === '_';
      score += 10 + consecutive * 6 + (wordBoundary ? 18 : 0);
      qi++;
    } else {
      consecutive = 0;
      score -= 0.5;
    }
  }

  if (qi < query.length) {
    return { matched: false, score: 0, indices: [] };
  }

  return {
    matched: true,
    score: Math.max(1, Math.round(score)),
    indices,
  };
}
