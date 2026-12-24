let uiAudioCtx: AudioContext | null = null;

/**
 * Plays a tiny, low-volume (18ms) soft Web Audio UI feedback tick ONLY when
 * the user explicitly opts in (`enabled === true`). Silent by default.
 */
export function playUiClickSound(enabled?: boolean): void {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!uiAudioCtx) {
      uiAudioCtx = new AudioCtx();
    }
    if (uiAudioCtx.state === 'suspended') {
      void uiAudioCtx.resume().catch(() => {});
    }

    const now = uiAudioCtx.currentTime;
    const osc = uiAudioCtx.createOscillator();
    const gain = uiAudioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.018);

    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);

    osc.connect(gain);
    gain.connect(uiAudioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.02);
  } catch {
    // Ignore autoplay/Web Audio restrictions
  }
}
