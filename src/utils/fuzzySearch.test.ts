import test from 'node:test';
import assert from 'node:assert/strict';
import { fuzzyScoreText } from './fuzzySearch';

test('fuzzyScoreText ranks exact prefix higher than subsequence and handles accents', () => {
  const exactPrefix = fuzzyScoreText('Dark Romance Waltz', 'dark');
  const wordBoundary = fuzzyScoreText('Midnight Dark Waltz', 'dark');
  const subseq = fuzzyScoreText('Equalizador 31B', 'eq31');
  const miss = fuzzyScoreText('Johan Liebert', 'xyz');

  assert.equal(exactPrefix.matched, true);
  assert.equal(wordBoundary.matched, true);
  assert.ok(exactPrefix.score > wordBoundary.score);
  assert.equal(subseq.matched, true);
  assert.equal(miss.matched, false);

  const accented = fuzzyScoreText('Coração Valente', 'coracao');
  assert.equal(accented.matched, true);
  assert.ok(accented.indices.length === 7);
});
