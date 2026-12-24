import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeEffectiveCrossfadeSec,
  equalPowerCrossfadeGains,
  shouldPreloadGaplessNext,
  shouldTriggerCrossfadeLookahead,
} from './playbackMath';

test('computeEffectiveCrossfadeSec clamps safely on short tracks and remaining time', () => {
  assert.equal(computeEffectiveCrossfadeSec(0, 10, 180), 0);
  assert.equal(computeEffectiveCrossfadeSec(5, 20, 180), 5);
  assert.equal(computeEffectiveCrossfadeSec(6, 120, 3), 0); // <4s short track guard
  assert.equal(computeEffectiveCrossfadeSec(8, 2, 120), 1.7);
});

test('equalPowerCrossfadeGains maintains constant perceived power across curve', () => {
  const start = equalPowerCrossfadeGains(0);
  const mid = equalPowerCrossfadeGains(0.5);
  const end = equalPowerCrossfadeGains(1);

  assert.equal(Math.round(start.outGain * 100), 100);
  assert.equal(Math.round(start.inGain * 100), 0);

  const midPower = mid.outGain ** 2 + mid.inGain ** 2;
  assert.ok(Math.abs(midPower - 1) < 0.001);

  assert.ok(end.outGain < 0.001);
  assert.equal(Math.round(end.inGain * 100), 100);
});

test('crossfade lookahead and gapless preload triggers accurately once', () => {
  assert.equal(shouldTriggerCrossfadeLookahead(174, 180, 5, false), false);
  assert.equal(shouldTriggerCrossfadeLookahead(175.2, 180, 5, false), true);
  assert.equal(shouldTriggerCrossfadeLookahead(175.2, 180, 5, true), false);

  assert.equal(shouldPreloadGaplessNext(165, 180, true, false), false);
  assert.equal(shouldPreloadGaplessNext(172, 180, true, false), true);
  assert.equal(shouldPreloadGaplessNext(172, 180, false, false), false);
});
