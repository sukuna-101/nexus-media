export function computeWaveformPeaks(samples: Float32Array | number[], bins = 96): number[] {
  const safeBins = Math.max(12, Math.min(256, Math.round(bins)));
  if (!samples || samples.length === 0) {
    return new Array<number>(safeBins).fill(0.18);
  }
  const blockSize = Math.max(1, Math.floor(samples.length / safeBins));
  const raw: number[] = new Array<number>(safeBins);
  let maxVal = 0.0001;

  for (let i = 0; i < safeBins; i++) {
    const start = i * blockSize;
    const end = i === safeBins - 1 ? samples.length : Math.min(samples.length, start + blockSize);
    let sumSq = 0;
    let count = 0;
    const step = Math.max(1, Math.floor((end - start) / 128));
    for (let j = start; j < end; j += step) {
      const v = Math.abs(samples[j]);
      sumSq += v * v;
      count += 1;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    raw[i] = rms;
    if (rms > maxVal) maxVal = rms;
  }

  return raw.map((v) => {
    const norm = v / maxVal;
    return Number(Math.max(0.08, Math.min(1, norm)).toFixed(3));
  });
}

export function createDeterministicWaveform(seed: string, bins = 96): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const peaks: number[] = [];
  for (let i = 0; i < bins; i++) {
    h ^= i + 0x9e3779b9;
    h = Math.imul(h, 2246822519);
    const val = ((h >>> 0) % 1000) / 1000;
    peaks.push(Number((0.18 + val * 0.72).toFixed(3)));
  }
  return peaks;
}

export async function extractWaveformFromBlob(blob: Blob, bins = 96): Promise<number[]> {
  if (typeof window === 'undefined') {
    return createDeterministicWaveform(String(blob.size), bins);
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    return createDeterministicWaveform(String(blob.size), bins);
  }
  let ctx: AudioContext | null = null;
  try {
    // Limit huge files to avoid decoding >120MB buffers synchronously in RAM
    if (blob.size > 90 * 1024 * 1024) {
      return createDeterministicWaveform(`${blob.size}-${blob.type}`, bins);
    }
    const buf = await blob.arrayBuffer();
    ctx = new AudioCtx();
    const decoded = await ctx.decodeAudioData(buf);
    const ch0 = decoded.getChannelData(0);
    return computeWaveformPeaks(ch0, bins);
  } catch {
    return createDeterministicWaveform(`${blob.size}-${blob.type}`, bins);
  } finally {
    if (ctx) {
      try {
        await ctx.close();
      } catch {
        // ignore
      }
    }
  }
}
