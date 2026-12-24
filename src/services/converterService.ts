export type AudioTargetFormat =
  | 'wav'
  | 'wav24'
  | 'mp3'
  | 'aac-m4a'
  | 'opus-webm'
  | 'webm-opus'
  | 'ogg-opus';

export type VideoTargetFormat = 'webm-vp9' | 'webm-vp8' | 'mp4';

export interface ConversionCapabilities {
  canEncodeWav: boolean;
  canEncodeWav24: boolean;
  canEncodeMp3: boolean;
  canEncodeAacM4a: boolean;
  canEncodeWebmOpus: boolean;
  canEncodeOggOpus: boolean;
  canEncodeVideoWebmVp9: boolean;
  canEncodeVideoWebmVp8: boolean;
  canEncodeVideoMp4: boolean;
  hasWebCodecsAudio: boolean;
  maxSafeBrowserBufferMb: number;
  honestNote: string;
}

export interface AudioTrackTags {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  year?: number;
  trackNumber?: number;
  coverUrl?: string;
}

export interface AudioConvertOptions {
  targetFormat?: AudioTargetFormat;
  startSec?: number;
  endSec?: number;
  targetSampleRate?: number;
  bitrateKbps?: number;
  mono?: boolean;
  normalize?: boolean;
  normalizeTargetDbfs?: number; // e.g., -0.5, -1, -3, -6, -14
  tags?: AudioTrackTags;
  signal?: AbortSignal;
  onProgress?: (pct: number) => void;
}

export interface VideoTranscodeOptions {
  targetFormat?: VideoTargetFormat;
  maxWidth?: number;
  videoBitrateMbps?: number;
  signal?: AbortSignal;
  onProgress?: (pct: number) => void;
}

export interface ImageConvertOptions {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  quality: number; // 0.1 to 1.0
  maxWidth?: number;
  rotationDeg?: 0 | 90 | 180 | 270;
  preserveTransparency?: boolean;
}

export const MAX_CONVERTER_BLOB_BYTES = 250 * 1024 * 1024; // 250 MB safety limit

let cachedAacSupport: boolean | null = null;
let cachedOpusWebCodecsSupport: boolean | null = null;

export async function probeWebCodecsAudioSupport(): Promise<{ aac: boolean; opus: boolean }> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioEncoder.isConfigSupported !== 'function') {
    cachedAacSupport = false;
    cachedOpusWebCodecsSupport = false;
    return { aac: false, opus: false };
  }
  try {
    const [aacRes, opusRes] = await Promise.all([
      AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', numberOfChannels: 2, sampleRate: 44100, bitrate: 192000 }).catch(
        () => ({ supported: false })
      ),
      AudioEncoder.isConfigSupported({ codec: 'opus', numberOfChannels: 2, sampleRate: 48000, bitrate: 160000 }).catch(
        () => ({ supported: false })
      ),
    ]);
    cachedAacSupport = Boolean(aacRes?.supported);
    cachedOpusWebCodecsSupport = Boolean(opusRes?.supported);
    return { aac: cachedAacSupport, opus: cachedOpusWebCodecsSupport };
  } catch {
    cachedAacSupport = false;
    cachedOpusWebCodecsSupport = false;
    return { aac: false, opus: false };
  }
}

export function getSupportedConversionCapabilities(): ConversionCapabilities {
  const hasWebAudio =
    typeof window !== 'undefined' &&
    Boolean(window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  const mrSupported =
    typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function';
  const hasWebCodecsAudio = typeof AudioEncoder !== 'undefined';

  const canEncodeWebmOpus =
    cachedOpusWebCodecsSupport === true || (mrSupported && MediaRecorder.isTypeSupported('audio/webm;codecs=opus'));
  const canEncodeOggOpus = mrSupported && MediaRecorder.isTypeSupported('audio/ogg;codecs=opus');
  const canEncodeVideoWebmVp9 = mrSupported && MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus');
  const canEncodeVideoWebmVp8 = mrSupported && MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus');
  const canEncodeVideoMp4 = mrSupported && MediaRecorder.isTypeSupported('video/mp4');
  const canEncodeAacM4a = cachedAacSupport ?? hasWebCodecsAudio;

  return {
    canEncodeWav: hasWebAudio,
    canEncodeWav24: hasWebAudio,
    canEncodeMp3: hasWebAudio,
    canEncodeAacM4a,
    canEncodeWebmOpus,
    canEncodeOggOpus,
    canEncodeVideoWebmVp9,
    canEncodeVideoWebmVp8,
    canEncodeVideoMp4,
    hasWebCodecsAudio,
    maxSafeBrowserBufferMb: 250,
    honestNote:
      'Conversões são 100% locais no navegador via Web Audio, LAME MP3 + ID3v2, WebCodecs (AAC/Opus quando disponível), MediaRecorder e Canvas 2D. Contêineres MKV/HEVC ainda dependem de FFmpeg nativo.',
  };
}

function encodeAudioBufferToWav(buffer: AudioBuffer, bitDepth: 16 | 24 = 16): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = bitDepth === 24 ? 3 : 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  if (bitDepth === 24) {
    for (let i = 0; i < numFrames; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const sample = Math.max(-1, Math.min(1, channels[ch][i]));
        const intVal = sample < 0 ? Math.round(sample * 0x800000) : Math.round(sample * 0x7fffff);
        view.setUint8(offset, intVal & 0xff);
        view.setUint8(offset + 1, (intVal >> 8) & 0xff);
        view.setUint8(offset + 2, (intVal >> 16) & 0xff);
        offset += 3;
      }
    }
  } else {
    for (let i = 0; i < numFrames; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const sample = Math.max(-1, Math.min(1, channels[ch][i]));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      }
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

function floatToInt16(floatData: Float32Array): Int16Array {
  const out = new Int16Array(floatData.length);
  for (let i = 0; i < floatData.length; i++) {
    const s = Math.max(-1, Math.min(1, floatData[i]));
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return out;
}

async function fetchCoverAsArrayBuffer(coverUrl?: string): Promise<ArrayBuffer | undefined> {
  if (!coverUrl) return undefined;
  try {
    const res = await fetch(coverUrl);
    if (!res.ok) return undefined;
    const blob = await res.blob();
    return await blob.arrayBuffer();
  } catch {
    return undefined;
  }
}

async function encodeAudioBufferToMp3(
  buffer: AudioBuffer,
  bitrateKbps: number,
  opts: AudioConvertOptions
): Promise<Blob> {
  const { Mp3Encoder } = await import('@breezystack/lamejs');
  const channels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const safeBitrate = [128, 192, 256, 320].includes(bitrateKbps) ? bitrateKbps : 192;
  const encoder = new Mp3Encoder(channels, sampleRate, safeBitrate);

  const left = floatToInt16(buffer.getChannelData(0));
  const right = channels > 1 ? floatToInt16(buffer.getChannelData(1)) : undefined;
  const mp3Parts: Uint8Array[] = [];
  const blockSize = 1152;

  for (let i = 0; i < left.length; i += blockSize) {
    if (opts.signal?.aborted) throw new Error('Conversão cancelada.');
    const leftChunk = left.subarray(i, i + blockSize);
    const rightChunk = right ? right.subarray(i, i + blockSize) : undefined;
    const encoded = encoder.encodeBuffer(leftChunk, rightChunk);
    if (encoded.length > 0) mp3Parts.push(new Uint8Array(encoded));
    if (i % (blockSize * 40) === 0) {
      opts.onProgress?.(65 + Math.round((i / Math.max(1, left.length)) * 28));
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) mp3Parts.push(new Uint8Array(flushed));

  const totalLen = mp3Parts.reduce((acc, part) => acc + part.length, 0);
  const rawMp3 = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of mp3Parts) {
    rawMp3.set(part, pos);
    pos += part.length;
  }

  const tags = opts.tags;
  if (tags && (tags.title || tags.artist || tags.album || tags.genre || tags.year || tags.coverUrl)) {
    try {
      const { ID3Writer } = await import('browser-id3-writer');
      const writer = new ID3Writer(rawMp3.buffer);
      if (tags.title) writer.setFrame('TIT2', tags.title);
      if (tags.artist) writer.setFrame('TPE1', [tags.artist]);
      if (tags.album) writer.setFrame('TALB', tags.album);
      if (tags.genre) writer.setFrame('TCON', [tags.genre]);
      if (tags.year && Number.isFinite(tags.year)) writer.setFrame('TYER', tags.year);
      if (tags.trackNumber && Number.isFinite(tags.trackNumber)) {
        writer.setFrame('TRCK', String(tags.trackNumber));
      }
      const coverBuf = await fetchCoverAsArrayBuffer(tags.coverUrl);
      if (coverBuf) {
        writer.setFrame('APIC', {
          type: 3 as never, // ID3v2 Cover (front)
          data: coverBuf,
          description: 'Cover',
        });
      }
      writer.addTag();
      return writer.getBlob();
    } catch {
      // Fall back to untagged MP3 if tag writing fails
    }
  }

  return new Blob([rawMp3], { type: 'audio/mpeg' });
}

function feedAudioBufferToWebCodecs(
  encoder: AudioEncoder,
  buffer: AudioBuffer,
  signal?: AbortSignal,
  onProgress?: (pct: number) => void
): Promise<void> {
  return (async () => {
    const channels = Math.min(2, buffer.numberOfChannels);
    const sampleRate = buffer.sampleRate;
    const totalFrames = buffer.length;
    const chunkFrames = 2048;

    for (let offset = 0; offset < totalFrames; offset += chunkFrames) {
      if (signal?.aborted) throw new Error('Conversão cancelada.');
      const frames = Math.min(chunkFrames, totalFrames - offset);
      const planar = new Float32Array(frames * channels);
      for (let ch = 0; ch < channels; ch++) {
        planar.set(buffer.getChannelData(ch).subarray(offset, offset + frames), ch * frames);
      }

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: frames,
        numberOfChannels: channels,
        timestamp: Math.round((offset / sampleRate) * 1_000_000),
        data: planar,
      });
      encoder.encode(audioData);
      audioData.close();

      if (offset % (chunkFrames * 20) === 0) {
        onProgress?.(65 + Math.round((offset / Math.max(1, totalFrames)) * 28));
        await new Promise((r) => setTimeout(r, 0));
      }
    }
  })();
}

async function encodeAudioWithMp4Muxer(
  buffer: AudioBuffer,
  bitrateKbps: number,
  opts: AudioConvertOptions
): Promise<Blob> {
  if (typeof AudioEncoder === 'undefined') {
    throw new Error('WebCodecs AudioEncoder indisponível para AAC (.m4a) neste navegador.');
  }
  const channels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const codecConfig: AudioEncoderConfig = {
    codec: 'mp4a.40.2',
    numberOfChannels: channels,
    sampleRate,
    bitrate: Math.max(96, bitrateKbps) * 1000,
  };
  const support = await AudioEncoder.isConfigSupported(codecConfig).catch(() => ({ supported: false }));
  if (!support.supported) {
    throw new Error('Codec AAC (mp4a.40.2) não suportado pelo WebCodecs deste dispositivo.');
  }

  const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    audio: {
      codec: 'aac',
      numberOfChannels: channels,
      sampleRate,
    },
    fastStart: 'in-memory',
  });

  let encodeError: Error | null = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error('Erro no encoder AAC');
    },
  });

  encoder.configure(codecConfig);
  await feedAudioBufferToWebCodecs(encoder, buffer, opts.signal, opts.onProgress);
  await encoder.flush();
  encoder.close();
  if (encodeError) throw encodeError;

  muxer.finalize();
  return new Blob([target.buffer], { type: 'audio/mp4' });
}

async function encodeAudioWithWebmMuxer(
  buffer: AudioBuffer,
  bitrateKbps: number,
  opts: AudioConvertOptions
): Promise<Blob> {
  const channels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = 48000;
  let workingBuffer = buffer;

  if (buffer.sampleRate !== sampleRate) {
    const outFrames = Math.max(1, Math.floor((buffer.length / buffer.sampleRate) * sampleRate));
    const offline = new OfflineAudioContext(channels, outFrames, sampleRate);
    const src = offline.createBufferSource();
    src.buffer = buffer;
    src.connect(offline.destination);
    src.start(0);
    workingBuffer = await offline.startRendering();
  }

  if (typeof AudioEncoder !== 'undefined') {
    const codecConfig: AudioEncoderConfig = {
      codec: 'opus',
      numberOfChannels: channels,
      sampleRate,
      bitrate: Math.max(64, bitrateKbps) * 1000,
    };
    const support = await AudioEncoder.isConfigSupported(codecConfig).catch(() => ({ supported: false }));
    if (support.supported) {
      const { Muxer, ArrayBufferTarget } = await import('webm-muxer');
      const target = new ArrayBufferTarget();
      const muxer = new Muxer({
        target,
        audio: {
          codec: 'A_OPUS',
          numberOfChannels: channels,
          sampleRate,
        },
      });

      let encodeError: Error | null = null;
      const encoder = new AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: (err) => {
          encodeError = err instanceof Error ? err : new Error('Erro no encoder Opus');
        },
      });

      encoder.configure(codecConfig);
      await feedAudioBufferToWebCodecs(encoder, workingBuffer, opts.signal, opts.onProgress);
      await encoder.flush();
      encoder.close();
      if (encodeError) throw encodeError;

      muxer.finalize();
      return new Blob([target.buffer], { type: 'audio/webm' });
    }
  }

  // Fallback to MediaRecorder if Opus WebCodecs is unavailable
  return encodeAudioBufferWithMediaRecorder(workingBuffer, 'audio/webm;codecs=opus', bitrateKbps, opts);
}

function buildOggCrc32Table(): Uint32Array {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let r = i << 24;
    for (let j = 0; j < 8; j++) {
      r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
    }
    table[i] = r >>> 0;
  }
  return table;
}

const OGG_CRC_TABLE = buildOggCrc32Table();

function computeOggPageCrc(pageBytes: Uint8Array): number {
  let crc = 0;
  for (let i = 0; i < pageBytes.length; i++) {
    const b = i >= 22 && i < 26 ? 0 : pageBytes[i];
    crc = ((crc << 8) ^ OGG_CRC_TABLE[((crc >>> 24) ^ b) & 0xff]) >>> 0;
  }
  return crc >>> 0;
}

/**
 * Updates Vorbis/Opus comment packet (`OpusTags`) inside an Ogg container if found, preserving CRC32.
 */
export async function injectOggVorbisComments(oggBlob: Blob, tags?: AudioTrackTags): Promise<Blob> {
  if (!tags || (!tags.title && !tags.artist && !tags.album && !tags.genre && !tags.year && !tags.trackNumber)) {
    return oggBlob;
  }
  try {
    const bytes = new Uint8Array(await oggBlob.arrayBuffer());
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    // Find second OggS page (OpusTags header page)
    let offset = 0;
    let pageIdx = 0;
    while (offset + 27 <= bytes.length) {
      if (
        bytes[offset] !== 0x4f ||
        bytes[offset + 1] !== 0x67 ||
        bytes[offset + 2] !== 0x67 ||
        bytes[offset + 3] !== 0x53
      ) {
        return oggBlob;
      }
      const segCount = bytes[offset + 26];
      if (offset + 27 + segCount > bytes.length) return oggBlob;
      let payloadLen = 0;
      for (let i = 0; i < segCount; i++) {
        payloadLen += bytes[offset + 27 + i];
      }
      const headerLen = 27 + segCount;
      const pageEnd = offset + headerLen + payloadLen;
      if (pageEnd > bytes.length) return oggBlob;

      if (pageIdx === 1) {
        const magic = new TextDecoder().decode(bytes.subarray(offset + headerLen, offset + headerLen + 8));
        if (magic !== 'OpusTags') return oggBlob;

        const comments: string[] = [];
        if (tags.title) comments.push(`TITLE=${tags.title}`);
        if (tags.artist) comments.push(`ARTIST=${tags.artist}`);
        if (tags.album) comments.push(`ALBUM=${tags.album}`);
        if (tags.genre) comments.push(`GENRE=${tags.genre}`);
        if (tags.year) comments.push(`DATE=${tags.year}`);
        if (tags.trackNumber) comments.push(`TRACKNUMBER=${tags.trackNumber}`);

        const enc = new TextEncoder();
        const vendor = enc.encode('NEXUS MEDIA');
        const encodedComments = comments.map((c) => enc.encode(c));
        const newPayloadLen =
          8 + 4 + vendor.length + 4 + encodedComments.reduce((acc, c) => acc + 4 + c.length, 0);

        if (newPayloadLen > 255 * 255) return oggBlob;

        const newSegs: number[] = [];
        let rem = newPayloadLen;
        while (rem >= 255) {
          newSegs.push(255);
          rem -= 255;
        }
        newSegs.push(rem);

        const newHeaderLen = 27 + newSegs.length;
        const newPage = new Uint8Array(newHeaderLen + newPayloadLen);
        newPage.set(bytes.subarray(offset, offset + 26), 0);
        newPage[26] = newSegs.length;
        newPage.set(newSegs, 27);

        const pv = new DataView(newPage.buffer);
        let p = newHeaderLen;
        newPage.set(enc.encode('OpusTags'), p);
        p += 8;
        pv.setUint32(p, vendor.length, true);
        p += 4;
        newPage.set(vendor, p);
        p += vendor.length;
        pv.setUint32(p, encodedComments.length, true);
        p += 4;
        for (const c of encodedComments) {
          pv.setUint32(p, c.length, true);
          p += 4;
          newPage.set(c, p);
          p += c.length;
        }

        const crc = computeOggPageCrc(newPage);
        pv.setUint32(22, crc, true);

        const out = new Uint8Array(offset + newPage.length + (bytes.length - pageEnd));
        out.set(bytes.subarray(0, offset), 0);
        out.set(newPage, offset);
        out.set(bytes.subarray(pageEnd), offset + newPage.length);
        return new Blob([out], { type: oggBlob.type || 'audio/ogg' });
      }

      offset = pageEnd;
      pageIdx += 1;
    }

    void view;
    return oggBlob;
  } catch {
    return oggBlob;
  }
}

async function encodeAudioBufferWithMediaRecorder(
  buffer: AudioBuffer,
  mimeType: string,
  bitrateKbps: number,
  opts: AudioConvertOptions
): Promise<Blob> {
  const AudioCtx =
    window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx({ sampleRate: buffer.sampleRate });
  const dest = ctx.createMediaStreamDestination();
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(dest);

  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(dest.stream, {
    mimeType,
    audioBitsPerSecond: bitrateKbps * 1000,
  });

  return new Promise<Blob>((resolve, reject) => {
    const abortHandler = () => {
      try {
        if (recorder.state !== 'inactive') recorder.stop();
        src.stop();
      } catch {
        // ignore
      }
      void ctx.close().catch(() => {});
      reject(new Error('Conversão cancelada pelo usuário.'));
    };

    opts.signal?.addEventListener('abort', abortHandler, { once: true });

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    recorder.onerror = () => {
      opts.signal?.removeEventListener('abort', abortHandler);
      void ctx.close().catch(() => {});
      reject(new Error(`Falha ao codificar para ${mimeType}.`));
    };
    recorder.onstop = () => {
      opts.signal?.removeEventListener('abort', abortHandler);
      void ctx.close().catch(() => {});
      resolve(new Blob(chunks, { type: mimeType.split(';')[0] }));
    };

    const totalMs = Math.max(250, buffer.duration * 1000);
    const startAt = performance.now();
    const progressTimer = window.setInterval(() => {
      const pct = Math.min(95, 65 + Math.round(((performance.now() - startAt) / totalMs) * 30));
      opts.onProgress?.(pct);
    }, 250);

    src.onended = () => {
      window.clearInterval(progressTimer);
      if (recorder.state !== 'inactive') recorder.stop();
    };

    recorder.start(250);
    src.start(0);
  });
}

export async function convertOrTrimAudioToWav(
  sourceBlob: Blob,
  opts: AudioConvertOptions = {}
): Promise<{ blob: Blob; durationSec: number; sampleRate: number; channels: number; formatLabel: string; ext: string }> {
  if (opts.signal?.aborted) {
    throw new Error('Conversão cancelada.');
  }
  if (sourceBlob.size > MAX_CONVERTER_BLOB_BYTES) {
    throw new Error(
      `Arquivo excede o limite seguro de memória do navegador (${Math.round(MAX_CONVERTER_BLOB_BYTES / (1024 * 1024))} MB) para decodificação PCM offline.`
    );
  }

  opts.onProgress?.(10);
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Web Audio API indisponível neste navegador para conversão.');
  }

  const tempCtx = new AudioCtx();
  try {
    const rawBuf = await sourceBlob.arrayBuffer();
    if (opts.signal?.aborted) throw new Error('Conversão cancelada.');
    opts.onProgress?.(30);

    const decoded = await tempCtx.decodeAudioData(rawBuf);
    if (opts.signal?.aborted) throw new Error('Conversão cancelada.');
    opts.onProgress?.(55);

    const start = Math.max(0, Math.min(decoded.duration, opts.startSec ?? 0));
    const end = Math.max(start + 0.25, Math.min(decoded.duration, opts.endSec ?? decoded.duration));
    const clipDuration = end - start;
    const outRate = opts.targetSampleRate ?? decoded.sampleRate;
    const outChannels = opts.mono ? 1 : Math.min(2, decoded.numberOfChannels);
    const outFrames = Math.max(1, Math.floor(clipDuration * outRate));

    const offline = new OfflineAudioContext(outChannels, outFrames, outRate);
    const src = offline.createBufferSource();
    src.buffer = decoded;

    if (opts.normalize) {
      const targetDbfs = opts.normalizeTargetDbfs ?? -1;
      const targetLinear = Math.min(0.99, Math.max(0.05, Math.pow(10, targetDbfs / 20)));
      let maxPeak = 0;
      for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
        const chData = decoded.getChannelData(ch);
        const sIdx = Math.floor(start * decoded.sampleRate);
        const eIdx = Math.min(chData.length, Math.floor(end * decoded.sampleRate));
        for (let i = sIdx; i < eIdx; i++) {
          const abs = Math.abs(chData[i]);
          if (abs > maxPeak) maxPeak = abs;
        }
      }
      const gain = offline.createGain();
      gain.gain.value = maxPeak > 0.005 ? Math.min(4.0, targetLinear / maxPeak) : 1;
      src.connect(gain);
      gain.connect(offline.destination);
    } else {
      src.connect(offline.destination);
    }

    src.start(0, start, clipDuration);
    const rendered = await offline.startRendering();
    if (opts.signal?.aborted) throw new Error('Conversão cancelada.');

    const target = opts.targetFormat ?? 'wav';
    const caps = getSupportedConversionCapabilities();

    if (target === 'mp3') {
      const mp3Blob = await encodeAudioBufferToMp3(rendered, opts.bitrateKbps ?? 192, opts);
      opts.onProgress?.(100);
      return {
        blob: mp3Blob,
        durationSec: Math.round(clipDuration),
        sampleRate: outRate,
        channels: outChannels,
        formatLabel: 'MP3',
        ext: 'mp3',
      };
    }

    if (target === 'aac-m4a') {
      const m4aBlob = await encodeAudioWithMp4Muxer(rendered, opts.bitrateKbps ?? 192, opts);
      opts.onProgress?.(100);
      return {
        blob: m4aBlob,
        durationSec: Math.round(clipDuration),
        sampleRate: outRate,
        channels: outChannels,
        formatLabel: 'M4A (AAC)',
        ext: 'm4a',
      };
    }

    if (target === 'opus-webm' || target === 'webm-opus') {
      const webmBlob = await encodeAudioWithWebmMuxer(rendered, opts.bitrateKbps ?? 160, opts);
      opts.onProgress?.(100);
      return {
        blob: webmBlob,
        durationSec: Math.round(clipDuration),
        sampleRate: rendered.sampleRate === outRate ? outRate : 48000,
        channels: outChannels,
        formatLabel: 'WEBM (Opus)',
        ext: 'webm',
      };
    }

    if (target === 'ogg-opus' && caps.canEncodeOggOpus) {
      const rawOgg = await encodeAudioBufferWithMediaRecorder(
        rendered,
        'audio/ogg;codecs=opus',
        opts.bitrateKbps ?? 160,
        opts
      );
      const taggedOgg = await injectOggVorbisComments(rawOgg, opts.tags);
      opts.onProgress?.(100);
      return {
        blob: taggedOgg,
        durationSec: Math.round(clipDuration),
        sampleRate: outRate,
        channels: outChannels,
        formatLabel: 'OGG (Opus)',
        ext: 'ogg',
      };
    }

    opts.onProgress?.(90);
    const bitDepth = target === 'wav24' ? 24 : 16;
    const wavBlob = encodeAudioBufferToWav(rendered, bitDepth);
    opts.onProgress?.(100);

    return {
      blob: wavBlob,
      durationSec: Math.round(clipDuration),
      sampleRate: outRate,
      channels: outChannels,
      formatLabel: bitDepth === 24 ? 'WAV 24-bit' : 'WAV 16-bit',
      ext: 'wav',
    };
  } catch (err) {
    if (err instanceof Error && (err.message.includes('cancelada') || err.message.includes('WebCodecs') || err.message.includes('AAC'))) {
      throw err;
    }
    throw new Error(
      'Este arquivo não pôde ser decodificado nativamente pelo navegador (codecs proprietários/MKV podem exigir FFmpeg nativo).'
    );
  } finally {
    await tempCtx.close().catch(() => {});
  }
}

export async function transcodeVideoInBrowser(
  sourceBlob: Blob,
  opts: VideoTranscodeOptions = {}
): Promise<{ blob: Blob; durationSec: number; resolution: string; ext: string; formatLabel: string }> {
  if (sourceBlob.size > MAX_CONVERTER_BLOB_BYTES) {
    throw new Error('Vídeo excede o limite de 250 MB para transcodificação direta em memória no navegador.');
  }
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('MediaRecorder indisponível neste navegador.');
  }

  const caps = getSupportedConversionCapabilities();
  const target = opts.targetFormat ?? (caps.canEncodeVideoWebmVp9 ? 'webm-vp9' : 'webm-vp8');
  const mimeType =
    target === 'mp4' && caps.canEncodeVideoMp4
      ? 'video/mp4'
      : target === 'webm-vp9' && caps.canEncodeVideoWebmVp9
      ? 'video/webm;codecs=vp9,opus'
      : caps.canEncodeVideoWebmVp8
      ? 'video/webm;codecs=vp8,opus'
      : 'video/webm';

  if (!MediaRecorder.isTypeSupported(mimeType)) {
    throw new Error(`Codec de saída (${mimeType}) não suportado pelo MediaRecorder deste navegador.`);
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(sourceBlob);
    const video = document.createElement('video');
    video.src = url;
    video.muted = false;
    video.playsInline = true;
    video.crossOrigin = 'anonymous';

    const cleanup = () => {
      URL.revokeObjectURL(url);
      video.pause();
      video.removeAttribute('src');
      video.load();
    };

    video.onerror = () => {
      cleanup();
      reject(new Error('Não foi possível reproduzir/decodificar este vídeo no navegador.'));
    };

    video.onloadedmetadata = async () => {
      try {
        const streamCapture = video as HTMLVideoElement & {
          captureStream?: () => MediaStream;
          mozCaptureStream?: () => MediaStream;
        };
        const stream = streamCapture.captureStream?.() ?? streamCapture.mozCaptureStream?.();
        if (!stream) {
          cleanup();
          reject(new Error('captureStream() não suportado neste navegador para re-codificação de vídeo.'));
          return;
        }

        const chunks: BlobPart[] = [];
        const recorder = new MediaRecorder(stream, {
          mimeType,
          videoBitsPerSecond: (opts.videoBitrateMbps ?? 2.5) * 1_000_000,
        });

        const abortHandler = () => {
          if (recorder.state !== 'inactive') recorder.stop();
          cleanup();
          reject(new Error('Conversão de vídeo cancelada.'));
        };
        opts.signal?.addEventListener('abort', abortHandler, { once: true });

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };
        recorder.onstop = () => {
          opts.signal?.removeEventListener('abort', abortHandler);
          const dur = Math.round(video.duration || 0);
          const res = `${video.videoWidth}×${video.videoHeight}`;
          cleanup();
          opts.onProgress?.(100);
          resolve({
            blob: new Blob(chunks, { type: mimeType.split(';')[0] }),
            durationSec: dur,
            resolution: res,
            ext: mimeType.includes('mp4') ? 'mp4' : 'webm',
            formatLabel: mimeType.includes('mp4') ? 'MP4' : 'WEBM',
          });
        };

        video.ontimeupdate = () => {
          if (video.duration > 0) {
            opts.onProgress?.(Math.min(98, Math.round((video.currentTime / video.duration) * 100)));
          }
        };

        video.onended = () => {
          if (recorder.state !== 'inactive') recorder.stop();
        };

        recorder.start(300);
        await video.play();
      } catch (err) {
        cleanup();
        reject(err instanceof Error ? err : new Error('Erro ao iniciar gravação do fluxo de vídeo.'));
      }
    };
  });
}

export async function convertImageBlob(
  sourceBlob: Blob,
  opts: ImageConvertOptions
): Promise<{ blob: Blob; resolution: string; metadataStrippedNote: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(sourceBlob);
    const img = new Image();
    img.onload = () => {
      try {
        const rot = opts.rotationDeg ?? 0;
        const swap = rot === 90 || rot === 270;
        const scale = opts.maxWidth && img.width > opts.maxWidth ? opts.maxWidth / img.width : 1;
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = swap ? targetH : targetW;
        canvas.height = swap ? targetW : targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Contexto gráfico 2D indisponível.'));
          return;
        }

        if (opts.mimeType === 'image/jpeg') {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        } else {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }

        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((rot * Math.PI) / 180);
        ctx.drawImage(img, -targetW / 2, -targetH / 2, targetW, targetH);

        canvas.toBlob(
          (outBlob) => {
            URL.revokeObjectURL(url);
            if (!outBlob) {
              reject(new Error('Falha ao codificar imagem no formato selecionado.'));
              return;
            }
            resolve({
              blob: outBlob,
              resolution: `${canvas.width}×${canvas.height}`,
              metadataStrippedNote: 'A re-codificação Canvas remove metadados EXIF e achata quadros animados.',
            });
          },
          opts.mimeType,
          Math.max(0.1, Math.min(1, opts.quality))
        );
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err instanceof Error ? err : new Error('Erro na conversão de imagem.'));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Não foi possível decodificar esta imagem no navegador.'));
    };
    img.src = url;
  });
}
