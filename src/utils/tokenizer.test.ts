import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeTextTokens } from './tokenizer';

test('analyzeTextTokens segments UTF-8, BPE subwords, numbers, punctuation, and CJK accurately', () => {
  const sample = 'Extraordinário 2026!\n日本';
  const report = analyzeTextTokens(sample);

  assert.equal(report.lines, 2);
  assert.equal(report.bytesUtf8, new TextEncoder().encode(sample).length);
  assert.ok(report.chars < report.bytesUtf8); // á + CJK require multi-byte UTF-8
  assert.ok(report.tokens.some((t) => t.kind === 'subword'));
  assert.ok(report.tokens.some((t) => t.kind === 'number' && t.text === '2026'));
  assert.ok(report.tokens.some((t) => t.kind === 'punct' && t.text === '!'));
  assert.equal(report.tokens.filter((t) => t.kind === 'cjk').length, 2);
  assert.equal(report.tokens.map((t) => t.text).join(''), sample);
  assert.ok(report.topFrequencies.length > 0);
});

test('analyzeTextTokens handles empty string safely', () => {
  const empty = analyzeTextTokens('');
  assert.equal(empty.chars, 0);
  assert.equal(empty.bytesUtf8, 0);
  assert.equal(empty.lines, 0);
  assert.equal(empty.nonSpaceTokens, 0);
  assert.equal(empty.avgCharsPerToken, 0);
});
