export function computeEffectiveCrossfadeSec(
  requestedCrossfadeSec: number,
  outgoingRemainingSec: number,
  incomingDurationSec?: number
): number {
  if (!Number.isFinite(requestedCrossfadeSec) || requestedCrossfadeSec <= 0) return 0;
  const maxAllowed = 12;
  let effective = Math.min(maxAllowed, requestedCrossfadeSec);

  if (Number.isFinite(outgoingRemainingSec) && outgoingRemainingSec > 0) {
    effective = Math.min(effective, Math.max(0, outgoingRemainingSec * 0.85));
  }
  if (Number.isFinite(incomingDurationSec) && (incomingDurationSec ?? 0) > 0) {
    // Guard short tracks (<6s) from fading out before they even establish
    if ((incomingDurationSec ?? 0) < 4) return 0;
    effective = Math.min(effective, (incomingDurationSec ?? 0) * 0.35);
  }
  return effective >= 0.2 ? Math.round(effective * 100) / 100 : 0;
}

export function equalPowerCrossfadeGains(progress: number): { outGain: number; inGain: number } {
  const t = Math.max(0, Math.min(1, progress));
  return {
    outGain: Math.cos(t * (Math.PI / 2)),
    inGain: Math.sin(t * (Math.PI / 2)),
  };
}

export function shouldTriggerCrossfadeLookahead(
  currentTimeSec: number,
  durationSec: number,
  crossfadeSec: number,
  alreadyTriggered: boolean
): boolean {
  if (alreadyTriggered || crossfadeSec <= 0) return false;
  if (!Number.isFinite(durationSec) || durationSec < 6) return false;
  const remaining = durationSec - currentTimeSec;
  return remaining > 0.15 && remaining <= crossfadeSec + 0.15;
}

export function shouldPreloadGaplessNext(
  currentTimeSec: number,
  durationSec: number,
  gaplessEnabled: boolean,
  alreadyPreloaded: boolean
): boolean {
  if (!gaplessEnabled || alreadyPreloaded) return false;
  if (!Number.isFinite(durationSec) || durationSec <= 0) return false;
  const remaining = durationSec - currentTimeSec;
  return remaining > 0 && remaining <= 10;
}
