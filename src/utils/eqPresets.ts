import { AudioProfileId, EqBandMode, EqPreset } from '../types/media';

export const EQ_FREQUENCIES = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export const EQ_FREQUENCY_LABELS = [
  '31 Hz',
  '62 Hz',
  '125 Hz',
  '250 Hz',
  '500 Hz',
  '1k Hz',
  '2k Hz',
  '4k Hz',
  '8k Hz',
  '16k Hz',
] as const;

export const EQ_15_FREQUENCIES = [
  25, 40, 63, 100, 160, 250, 400, 630, 1000, 1600, 2500, 4000, 6300, 10000, 16000,
] as const;

export const EQ_31_FREQUENCIES = [
  20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600,
  2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000,
] as const;

export function formatEqFreqLabel(freq: number): string {
  if (freq >= 1000) {
    const k = freq / 1000;
    return Number.isInteger(k) ? `${k}k` : `${k.toFixed(1)}k`;
  }
  return `${freq}`;
}

export function getEqFrequenciesForMode(mode: EqBandMode): readonly number[] {
  if (mode === 15) return EQ_15_FREQUENCIES;
  if (mode === 31) return EQ_31_FREQUENCIES;
  return EQ_FREQUENCIES;
}

export function computeAutoPreampDb(
  gains: readonly number[],
  bassBoost = false,
  loudness = false
): number {
  const maxBand = gains.reduce((max, g) => (g > max ? g : max), 0);
  const dspBoost = (bassBoost ? 4.5 : 0) + (loudness ? 2.5 : 0);
  const peak = Math.max(0, maxBand + dspBoost * 0.6);
  if (peak <= 0.5) return 0;
  return Math.max(-12, Math.round(-peak * 2) / 2);
}

/**
 * Smoothly interpolates an array of band gains (e.g. 10-band preset) to 15 or 31 bands
 * using logarithmic frequency distance so presets translate musically across modes.
 */
export function interpolateEqBands(
  sourceGains: number[],
  sourceFreqs: readonly number[],
  targetFreqs: readonly number[]
): number[] {
  if (sourceGains.length === targetFreqs.length) {
    return [...sourceGains];
  }
  return targetFreqs.map((tf) => {
    const logTf = Math.log10(tf);
    if (tf <= sourceFreqs[0]) return sourceGains[0] ?? 0;
    const last = sourceFreqs.length - 1;
    if (tf >= sourceFreqs[last]) return sourceGains[last] ?? 0;

    for (let i = 0; i < last; i++) {
      const f0 = sourceFreqs[i];
      const f1 = sourceFreqs[i + 1];
      if (tf >= f0 && tf <= f1) {
        const t = (logTf - Math.log10(f0)) / Math.max(0.0001, Math.log10(f1) - Math.log10(f0));
        const g0 = sourceGains[i] ?? 0;
        const g1 = sourceGains[i + 1] ?? 0;
        return Math.round((g0 + (g1 - g0) * t) * 10) / 10;
      }
    }
    return 0;
  });
}

export const DEFAULT_EQ_PRESETS: EqPreset[] = [
  { id: 'normal', name: 'Normal', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], preamp: 0 },
  { id: 'rock', name: 'Rock', gains: [5, 4, 2, 0, -1, 1, 3, 4, 5, 5], preamp: 6 },
  { id: 'classico', name: 'Clássico', gains: [0, 0, 0, 0, 0, 0, -2, -2, -2, -3], preamp: 6 },
  { id: 'pop', name: 'Pop', gains: [-1, 2, 4, 5, 3, 0, -1, -1, 1, 2], preamp: 3 },
  { id: 'metal', name: 'Metal', gains: [6, 4, 0, -2, -3, 1, 4, 6, 6, 5], preamp: 4 },
  { id: 'jazz', name: 'Jazz', gains: [3, 2, 1, 2, -1, -1, 0, 2, 3, 4], preamp: 2 },
  { id: 'classica', name: 'Clássica', gains: [4, 3, 2, 1, -1, -1, 1, 2, 3, 4], preamp: 3 },
  { id: 'eletronica', name: 'Eletrônica', gains: [6, 5, 1, 0, -2, 2, 1, 4, 5, 6], preamp: 4 },
  { id: 'hip-hop', name: 'Hip-Hop', gains: [6, 5, 2, 1, -1, -1, 1, 2, 3, 3], preamp: 4 },
  { id: 'cinema', name: 'Cinema em casa', gains: [6, 5, 2, 0, -1, 2, 3, 2, 4, 3], preamp: 2 },
  { id: 'acustico', name: 'Acústico', gains: [3, 2, 1, 1, 2, 2, 3, 3, 2, 1], preamp: 2 },
  { id: 'bass-boost', name: 'Bass Boost', gains: [8, 7, 5, 2, 0, 0, 0, 0, 0, 0], preamp: 3 },
  { id: 'vocal', name: 'Vocal', gains: [-2, -1, 1, 4, 5, 5, 3, 1, 0, -1], preamp: 2 },
  { id: 'lofi-noite', name: 'Lo-Fi Noite', gains: [3, 2, 1, -1, -2, -2, -3, -4, -5, -6], preamp: 1 },
  { id: 'podcast', name: 'Podcast & Voz', gains: [-4, -3, 0, 3, 5, 6, 4, 1, -1, -2], preamp: 2 },
  { id: 'rnb-soul', name: 'R&B / Soul', gains: [5, 4, 2, 0, 1, 2, 2, 1, 2, 3], preamp: 3 },
  { id: 'latino', name: 'Latino', gains: [4, 3, 0, 0, -1, 2, 3, 4, 4, 3], preamp: 3 },
  { id: 'dance-club', name: 'Dance Club', gains: [7, 6, 3, 0, -1, 2, 4, 5, 4, 3], preamp: 3 },
  { id: 'studio-flat', name: 'Estúdio Referência', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], preamp: 0 },
  { id: 'auditorio', name: 'Auditório Vivo', gains: [2, 3, 2, 1, 0, 1, 3, 4, 3, 2], preamp: 2 },
  { id: 'nocturne-dark', name: 'Nocturne Velvet', gains: [5, 4, 2, 1, -1, 0, 2, 3, 4, 2], preamp: 4 },
];

export const AUDIO_OUTPUT_PROFILES: {
  id: AudioProfileId;
  name: string;
  desc: string;
  presetId: string;
  bassBoost: boolean;
  loudness: boolean;
  compressor: boolean;
}[] = [
  {
    id: 'custom',
    name: 'Personalizado',
    desc: 'Configuração manual livre do Audio Lab',
    presetId: 'normal',
    bassBoost: false,
    loudness: false,
    compressor: false,
  },
  {
    id: 'headphones',
    name: 'Fones de Ouvido',
    desc: 'Subgraves controlados e definição vocal equilibrada',
    presetId: 'nocturne-dark',
    bassBoost: false,
    loudness: true,
    compressor: false,
  },
  {
    id: 'speakers',
    name: 'Caixas / Som Ambiente',
    desc: 'Presença encorpada com compressor dinâmico suave',
    presetId: 'rock',
    bassBoost: true,
    loudness: false,
    compressor: true,
  },
  {
    id: 'laptop',
    name: 'Alto-falante Notebook',
    desc: 'Realce médio/agudo e limitador para falantes compactos',
    presetId: 'vocal',
    bassBoost: false,
    loudness: true,
    compressor: true,
  },
  {
    id: 'bluetooth',
    name: 'Bluetooth / Carro',
    desc: 'Graves firmes e clareza em ambientes externos',
    presetId: 'hip-hop',
    bassBoost: true,
    loudness: true,
    compressor: true,
  },
];
