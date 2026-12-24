// Generates real offline stereo PCM WAV audio blobs so bundled tracks play through Web Audio API EQ & Analyser
const CHORD_SETS: number[][][] = [
  // 0: Dark Synthwave / After Dark style (C#m - A - E - B)
  [
    [138.59, 207.65, 277.18, 329.63],
    [110.0, 164.81, 220.0, 277.18],
    [164.81, 246.94, 329.63, 415.3],
    [123.47, 185.0, 246.94, 311.13],
  ],
  // 1: Nocturne / Gothic Velvet (Dm - Bb - Gm - A7)
  [
    [146.83, 220.0, 293.66, 349.23],
    [116.54, 174.61, 233.08, 293.66],
    [98.0, 146.83, 196.0, 233.08],
    [110.0, 164.81, 220.0, 277.18],
  ],
  // 2: Clair de Lune / Impressionist Ivory (DbMaj7 - Fm7 - Bbm7 - Ab6)
  [
    [138.59, 207.65, 277.18, 349.23, 415.3],
    [174.61, 261.63, 349.23, 415.3],
    [116.54, 174.61, 233.08, 277.18, 349.23],
    [103.83, 155.56, 207.65, 261.63],
  ],
  // 3: Gymnopédie / Minimalist Satie (GMaj7 - DMaj7)
  [
    [98.0, 196.0, 246.94, 293.66, 369.99],
    [146.83, 220.0, 293.66, 369.99, 440.0],
    [98.0, 196.0, 246.94, 293.66, 369.99],
    [146.83, 220.0, 293.66, 329.63, 440.0],
  ],
];

const wavCache = new Map<number, Blob>();

export function generateProceduralWavBlob(seed = 0, durationSec = 24): Blob {
  const cached = wavCache.get(seed);
  if (cached) return cached;

  const sampleRate = 22050;
  const numChannels = 2;
  const bitsPerSample = 16;
  const totalSamples = sampleRate * durationSec;
  const dataSize = totalSamples * numChannels * (bitsPerSample / 8);
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * (bitsPerSample / 8), true);
  view.setUint16(32, numChannels * (bitsPerSample / 8), true);
  view.setUint16(34, bitsPerSample, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  const chords = CHORD_SETS[Math.abs(seed) % CHORD_SETS.length];
  const isClassical = seed >= 2;
  const chordDuration = durationSec / chords.length;

  let offset = 44;
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const chordIdx = Math.min(chords.length - 1, Math.floor(t / chordDuration));
    const chord = chords[chordIdx];
    const localT = t - chordIdx * chordDuration;

    // Smooth envelope per chord + fade in/out at loop boundaries
    const chordEnv = Math.min(1, localT / 0.35) * Math.min(1, (chordDuration - localT) / 0.45);
    const loopEnv = Math.min(1, t / 0.4) * Math.min(1, (durationSec - t) / 0.6);

    let left = 0;
    let right = 0;

    // Warm sub bass
    const bassFreq = chord[0] * 0.5;
    const bass = Math.sin(2 * Math.PI * bassFreq * t) * 0.24;
    left += bass;
    right += bass;

    // Chord pad + gentle arpeggio
    for (let n = 0; n < chord.length; n++) {
      const freq = chord[n];
      const pad = isClassical
        ? Math.sin(2 * Math.PI * freq * t) * 0.11 + Math.sin(4 * Math.PI * freq * t) * 0.025
        : (Math.sin(2 * Math.PI * freq * t) * 0.1 + Math.sin(2 * Math.PI * (freq * 1.003) * t) * 0.06);

      const arpRate = isClassical ? 1.8 : 3.2;
      const arpSlot = Math.floor(t * arpRate) % chord.length;
      const arpPhase = (t * arpRate) % 1;
      const arpDecay = Math.exp(-arpPhase * (isClassical ? 4.2 : 5.5));
      const arp = arpSlot === n ? Math.sin(2 * Math.PI * freq * 2 * t) * arpDecay * 0.14 : 0;

      const pan = n % 2 === 0 ? 0.62 : 0.38;
      left += (pad + arp) * pan;
      right += (pad + arp) * (1 - pan);
    }

    const gain = chordEnv * loopEnv * 0.72;
    const sampleL = Math.max(-0.98, Math.min(0.98, left * gain));
    const sampleR = Math.max(-0.98, Math.min(0.98, right * gain));

    view.setInt16(offset, Math.round(sampleL * 32767), true);
    view.setInt16(offset + 2, Math.round(sampleR * 32767), true);
    offset += 4;
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  wavCache.set(seed, blob);
  return blob;
}
