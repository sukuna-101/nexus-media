import test from 'node:test';
import assert from 'node:assert/strict';
import { computeWaveformPeaks, createDeterministicWaveform } from './waveform';

test('computeWaveformPeaks returns bounded RMS peaks with requested bin count', () => {
  const samples = new Float32Array(1024);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = i < 512 ? 0.1 : 0.9;
  }
  const peaks = computeWaveformPeaks(samples, 32);
  assert.equal(peaks.length, 32);
  assert.ok(peaks.every((p) => p >= 0.08 && p <= 1));
  assert.ok(peaks[30] > peaks[2]);
});

test('createDeterministicWaveform is stable for identical seeds and varies for different seeds', () => {
  const a1 = createDeterministicWaveform('track-1', 48);
  const a2 = createDeterministicWaveform('track-1', 48);
  const b = createDeterministicWaveform('track-2', 48);
  assert.deepEqual(a1, a2);
  assert.notDeepEqual(a1, b);
  assert.equal(a1.length, 48);
});
