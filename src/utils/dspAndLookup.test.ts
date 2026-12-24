import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeAutoPreampDb,
  EQ_15_FREQUENCIES,
  EQ_31_FREQUENCIES,
  EQ_FREQUENCIES,
  formatEqFreqLabel,
  getEqFrequenciesForMode,
  interpolateEqBands,
} from '../utils/eqPresets';
import {
  computeNormalizedSimilarity,
  lookupOnlineTrackMetadata,
} from '../utils/metadataLookup';

test('DSP EQ band modes and auto preamp attenuate positive peaks safely', () => {
  assert.equal(getEqFrequenciesForMode(10).length, 10);
  assert.equal(getEqFrequenciesForMode(15).length, 15);
  assert.equal(getEqFrequenciesForMode(31).length, 31);
  assert.equal(formatEqFreqLabel(1600), '1.6k');
  assert.equal(formatEqFreqLabel(250), '250');

  // Auto preamp prevents digital clipping when bands + bass boost/loudness push positive gain
  const flatPreamp = computeAutoPreampDb([0, 0, 0, 0, 0, 0, 0, 0, 0, 0], false, false);
  assert.equal(flatPreamp, 0);

  const boostedPreamp = computeAutoPreampDb([8, 6, 3, 0, 0, 0, 0, 0, 0, 0], true, true);
  assert.ok(boostedPreamp <= -10 && boostedPreamp >= -12);

  // Interpolate 10 bands -> 15 and 31 bands cleanly preserving endpoints
  const base = [6, 4, 2, 0, -1, 1, 2, 4, 5, 5];
  const interp15 = interpolateEqBands(base, EQ_FREQUENCIES, EQ_15_FREQUENCIES);
  const interp31 = interpolateEqBands(base, EQ_FREQUENCIES, EQ_31_FREQUENCIES);
  assert.equal(interp15.length, 15);
  assert.equal(interp31.length, 31);
  assert.equal(interp31[0], 6);
  assert.equal(interp31[30], 5);
});

test('MusicBrainz similarity rejects unrelated tracks and aborts cleanly on network timeout/error', async () => {
  assert.equal(computeNormalizedSimilarity('Nocturne in C Minor', 'Nocturne in C Minor'), 1);
  assert.ok(computeNormalizedSimilarity('Moonlight Sonata', 'Completely Different Track') < 0.3);

  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (_url, init) => {
      const err = new Error('The operation was aborted.');
      err.name = 'AbortError';
      if (init?.signal) {
        throw err;
      }
      throw err;
    };

    await assert.rejects(
      () => lookupOnlineTrackMetadata('Velvet Elegy', 'Unknown Artist', 210),
      /Tempo limite excedido na consulta MusicBrainz/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
