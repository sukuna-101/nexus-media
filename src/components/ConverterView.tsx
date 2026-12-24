import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  Download,
  Film,
  FolderPlus,
  History,
  Image as ImageIcon,
  Music,
  Play,
  RefreshCw,
  Scissors,
  Smartphone,
  Square,
  UploadCloud,
  X,
  XCircle,
} from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import {
  AudioTargetFormat,
  convertImageBlob,
  convertOrTrimAudioToWav,
  getSupportedConversionCapabilities,
  probeWebCodecsAudioSupport,
  transcodeVideoInBrowser,
  VideoTargetFormat,
} from '../services/converterService';
import { formatBytes, formatDuration, sanitizeFilename } from '../utils/classifier';

type ConverterTab = 'audio-ringtone' | 'video' | 'images';

interface ImageBatchItem {
  id: string;
  name: string;
  originalSize: number;
  status: 'pending' | 'processing' | 'done' | 'error' | 'cancelled';
  sourceBlob: Blob;
  outputBlob?: Blob;
  outputExt?: string;
  resolution?: string;
  metadataStrippedNote?: string;
  error?: string;
}

interface ConversionHistoryEntry {
  id: string;
  fileName: string;
  formatLabel: string;
  sizeBytes: number;
  timestamp: number;
}

interface AudioBatchItem {
  id: string;
  name: string;
  originalSize: number;
  status: 'pending' | 'processing' | 'done' | 'error' | 'cancelled';
  sourceBlob: Blob;
  tags?: {
    title?: string;
    artist?: string;
    album?: string;
    genre?: string;
    year?: number;
    trackNumber?: number;
    coverUrl?: string;
  };
  outputBlob?: Blob;
  outputFileName?: string;
  formatLabel?: string;
  error?: string;
}

export const ConverterView: React.FC = () => {
  const {
    library,
    collections,
    createCollection,
    getBlobForMedia,
    importConvertedFile,
    pushToast,
  } = useNexus();

  const [capabilities, setCapabilities] = useState(() => getSupportedConversionCapabilities());
  const [tab, setTab] = useState<ConverterTab>('audio-ringtone');
  const [historyLog, setHistoryLog] = useState<ConversionHistoryEntry[]>([]);

  // Audio / Ringtone Studio state
  const audioTracks = useMemo(() => library.filter((m) => m.category === 'music'), [library]);
  const [selectedAudioId, setSelectedAudioId] = useState<string>(audioTracks[0]?.id ?? '');
  const [localAudioFile, setLocalAudioFile] = useState<File | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [audioDuration, setAudioDuration] = useState<number>(30);
  const [startSec, setStartSec] = useState<number>(0);
  const [endSec, setEndSec] = useState<number>(25);
  const [audioTargetFormat, setAudioTargetFormat] = useState<AudioTargetFormat>('mp3');
  const [audioBitrateKbps, setAudioBitrateKbps] = useState<number>(192);
  const [sampleRate, setSampleRate] = useState<number>(44100);
  const [monoOut, setMonoOut] = useState<boolean>(false);
  const [normalizePeak, setNormalizePeak] = useState<boolean>(true);
  const [normalizeTargetDbfs, setNormalizeTargetDbfs] = useState<number>(-1);
  const [auditionPlaying, setAuditionPlaying] = useState<boolean>(false);
  const [convertProgress, setConvertProgress] = useState<number>(0);
  const [convertingAudio, setConvertingAudio] = useState<boolean>(false);
  const [resultAudio, setResultAudio] = useState<{
    blob: Blob;
    fileName: string;
    durationSec: number;
    sampleRate: number;
    channels: number;
    formatLabel: string;
  } | null>(null);
  const [audioBatchQueue, setAudioBatchQueue] = useState<AudioBatchItem[]>([]);
  const [audioBatchBusy, setAudioBatchBusy] = useState(false);

  const auditionRef = useRef<HTMLAudioElement | null>(null);
  const localAudioInputRef = useRef<HTMLInputElement | null>(null);
  const batchAudioInputRef = useRef<HTMLInputElement | null>(null);
  const audioAbortRef = useRef<AbortController | null>(null);
  const audioBatchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    void probeWebCodecsAudioSupport().then(() => {
      setCapabilities(getSupportedConversionCapabilities());
    });
  }, []);

  // Video Transcode state
  const videoItems = useMemo(() => library.filter((m) => m.category === 'video' && Boolean(m.blobId)), [library]);
  const [selectedVideoId, setSelectedVideoId] = useState<string>(videoItems[0]?.id ?? '');
  const [localVideoFile, setLocalVideoFile] = useState<File | null>(null);
  const [videoTargetFormat, setVideoTargetFormat] = useState<VideoTargetFormat>(
    capabilities.canEncodeVideoWebmVp9 ? 'webm-vp9' : capabilities.canEncodeVideoWebmVp8 ? 'webm-vp8' : 'mp4'
  );
  const [videoBitrateMbps, setVideoBitrateMbps] = useState<number>(2.5);
  const [convertingVideo, setConvertingVideo] = useState<boolean>(false);
  const [videoProgress, setVideoProgress] = useState<number>(0);
  const [resultVideo, setResultVideo] = useState<{
    blob: Blob;
    fileName: string;
    durationSec: number;
    resolution: string;
    formatLabel: string;
  } | null>(null);

  const localVideoInputRef = useRef<HTMLInputElement | null>(null);
  const videoAbortRef = useRef<AbortController | null>(null);

  // Image Batch Converter state
  const imageItems = useMemo(() => library.filter((m) => m.category === 'image' && Boolean(m.blobId)), [library]);
  const [imgQueue, setImgQueue] = useState<ImageBatchItem[]>([]);
  const [imgFormat, setImgFormat] = useState<'image/webp' | 'image/jpeg' | 'image/png'>('image/webp');
  const [imgQuality, setImgQuality] = useState<number>(0.85);
  const [imgMaxWidth, setImgMaxWidth] = useState<number>(0);
  const [imgRotation, setImgRotation] = useState<0 | 90 | 180 | 270>(0);
  const [imgBusy, setImgBusy] = useState<boolean>(false);
  const imgCancelledRef = useRef<boolean>(false);
  const imgUploadRef = useRef<HTMLInputElement | null>(null);

  const pushHistory = (fileName: string, formatLabel: string, sizeBytes: number) => {
    setHistoryLog((prev) => [
      {
        id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fileName,
        formatLabel,
        sizeBytes,
        timestamp: Date.now(),
      },
      ...prev.slice(0, 14),
    ]);
  };

  useEffect(() => {
    let revoked: string | null = null;
    setResultAudio(null);
    setAuditionPlaying(false);

    if (localAudioFile) {
      revoked = URL.createObjectURL(localAudioFile);
      setAudioPreviewUrl(revoked);
      return () => {
        if (revoked) URL.revokeObjectURL(revoked);
      };
    }

    const media = audioTracks.find((m) => m.id === selectedAudioId);
    if (!media) {
      setAudioPreviewUrl(null);
      return;
    }

    (async () => {
      const blob = await getBlobForMedia(media);
      if (blob) {
        revoked = URL.createObjectURL(blob);
        setAudioPreviewUrl(revoked);
      } else {
        setAudioPreviewUrl(null);
      }
    })();

    return () => {
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [audioTracks, getBlobForMedia, localAudioFile, selectedAudioId]);

  useEffect(() => {
    const el = auditionRef.current;
    if (!el || !auditionPlaying) return;
    const onTime = () => {
      if (el.currentTime >= endSec) {
        el.pause();
        setAuditionPlaying(false);
      }
    };
    el.addEventListener('timeupdate', onTime);
    return () => el.removeEventListener('timeupdate', onTime);
  }, [auditionPlaying, endSec]);

  const toggleAudition = () => {
    const el = auditionRef.current;
    if (!el || !audioPreviewUrl) return;
    if (auditionPlaying) {
      el.pause();
      setAuditionPlaying(false);
    } else {
      el.currentTime = startSec;
      void el.play();
      setAuditionPlaying(true);
    }
  };

  const handleConvertAudio = async (saveMode: 'download' | 'library' | 'ringtone') => {
    let sourceBlob: Blob | undefined;
    let baseTitle = 'audio_convertido';
    let trackTags: AudioBatchItem['tags'];

    if (localAudioFile) {
      sourceBlob = localAudioFile;
      baseTitle = localAudioFile.name.replace(/\.[^.]+$/, '');
      trackTags = { title: baseTitle };
    } else {
      const media = audioTracks.find((m) => m.id === selectedAudioId);
      if (!media) {
        pushToast('Selecione uma faixa ou envie um arquivo local primeiro.', 'warning');
        return;
      }
      sourceBlob = await getBlobForMedia(media);
      baseTitle = media.title;
      trackTags = {
        title: media.title,
        artist: media.artist,
        album: media.album,
        genre: media.genre,
        year: media.year,
        trackNumber: media.trackNumber,
        coverUrl: media.coverUrl,
      };
    }

    if (!sourceBlob) {
      pushToast('Esta faixa não possui binário local importado. Envie um áudio local.', 'warning');
      return;
    }

    const controller = new AbortController();
    audioAbortRef.current = controller;
    setConvertingAudio(true);
    setConvertProgress(5);
    try {
      const out = await convertOrTrimAudioToWav(sourceBlob, {
        targetFormat: saveMode === 'ringtone' ? 'wav' : audioTargetFormat,
        startSec,
        endSec,
        targetSampleRate: sampleRate,
        bitrateKbps: audioBitrateKbps,
        mono: monoOut,
        normalize: normalizePeak,
        normalizeTargetDbfs,
        tags: trackTags,
        signal: controller.signal,
        onProgress: setConvertProgress,
      });

      const suffix = saveMode === 'ringtone' ? '_toque' : '_editado';
      const fileName = `${sanitizeFilename(baseTitle)}${suffix}.${out.ext}`;
      setResultAudio({ ...out, fileName });
      pushHistory(fileName, out.formatLabel, out.blob.size);

      if (saveMode === 'download') {
        const url = URL.createObjectURL(out.blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
        pushToast(`${out.formatLabel} exportado (${formatBytes(out.blob.size)}).`, 'success');
      } else {
        let targetColId: string | undefined;
        if (saveMode === 'ringtone') {
          const existingCol = collections.find((c) => c.name === 'Toques & Ringtone');
          targetColId = existingCol
            ? existingCol.id
            : (await createCollection('Toques & Ringtone', 'Cortes de áudio prontos para toque')).id;
        }
        await importConvertedFile(out.blob, fileName, 'music', undefined, targetColId);
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Falha na conversão de áudio.', 'error');
    } finally {
      audioAbortRef.current = null;
      setConvertingAudio(false);
    }
  };

  const addLibraryAudioToBatch = async (mediaId: string) => {
    const media = audioTracks.find((m) => m.id === mediaId);
    if (!media) return;
    const blob = await getBlobForMedia(media);
    if (!blob) {
      pushToast('Esta faixa não possui arquivo local disponível.', 'warning');
      return;
    }
    setAudioBatchQueue((prev) => [
      ...prev,
      {
        id: `ab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: media.title,
        originalSize: blob.size,
        status: 'pending',
        sourceBlob: blob,
        tags: {
          title: media.title,
          artist: media.artist,
          album: media.album,
          genre: media.genre,
          year: media.year,
          trackNumber: media.trackNumber,
          coverUrl: media.coverUrl,
        },
      },
    ]);
  };

  const runAudioBatch = async () => {
    if (audioBatchQueue.length === 0) return;
    const controller = new AbortController();
    audioBatchAbortRef.current = controller;
    setAudioBatchBusy(true);

    for (const item of audioBatchQueue) {
      if (controller.signal.aborted) {
        setAudioBatchQueue((prev) =>
          prev.map((x) => (x.id === item.id && x.status === 'pending' ? { ...x, status: 'cancelled' } : x))
        );
        continue;
      }
      if (item.status === 'done') continue;
      setAudioBatchQueue((prev) => prev.map((x) => (x.id === item.id ? { ...x, status: 'processing' } : x)));
      try {
        const out = await convertOrTrimAudioToWav(item.sourceBlob, {
          targetFormat: audioTargetFormat,
          targetSampleRate: sampleRate,
          bitrateKbps: audioBitrateKbps,
          mono: monoOut,
          normalize: normalizePeak,
          normalizeTargetDbfs,
          tags: item.tags,
          signal: controller.signal,
        });
        const base = sanitizeFilename(item.name.replace(/\.[^.]+$/, ''));
        const outputFileName = `${base}.${out.ext}`;
        pushHistory(outputFileName, out.formatLabel, out.blob.size);
        setAudioBatchQueue((prev) =>
          prev.map((x) =>
            x.id === item.id
              ? { ...x, status: 'done', outputBlob: out.blob, outputFileName, formatLabel: out.formatLabel }
              : x
          )
        );
      } catch (err) {
        setAudioBatchQueue((prev) =>
          prev.map((x) =>
            x.id === item.id
              ? {
                  ...x,
                  status: controller.signal.aborted ? 'cancelled' : 'error',
                  error: err instanceof Error ? err.message : 'Erro na conversão',
                }
              : x
          )
        );
      }
    }

    audioBatchAbortRef.current = null;
    setAudioBatchBusy(false);
    if (!controller.signal.aborted) pushToast('Fila de conversão de áudio concluída.', 'success');
  };

  const handleConvertVideo = async (saveMode: 'download' | 'library') => {
    let sourceBlob: Blob | undefined;
    let baseTitle = 'video_convertido';

    if (localVideoFile) {
      sourceBlob = localVideoFile;
      baseTitle = localVideoFile.name.replace(/\.[^.]+$/, '');
    } else {
      const media = videoItems.find((m) => m.id === selectedVideoId);
      if (!media) {
        pushToast('Selecione ou envie um vídeo local primeiro.', 'warning');
        return;
      }
      sourceBlob = await getBlobForMedia(media);
      baseTitle = media.title;
    }

    if (!sourceBlob) {
      pushToast('Vídeo selecionado não possui binário local.', 'warning');
      return;
    }

    const controller = new AbortController();
    videoAbortRef.current = controller;
    setConvertingVideo(true);
    setVideoProgress(3);
    setResultVideo(null);
    try {
      const out = await transcodeVideoInBrowser(sourceBlob, {
        targetFormat: videoTargetFormat,
        videoBitrateMbps,
        signal: controller.signal,
        onProgress: setVideoProgress,
      });
      const fileName = `${sanitizeFilename(baseTitle)}_nexus.${out.ext}`;
      setResultVideo({ ...out, fileName });
      pushHistory(fileName, out.formatLabel, out.blob.size);

      if (saveMode === 'download') {
        const url = URL.createObjectURL(out.blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
        pushToast(`Vídeo ${out.formatLabel} exportado (${formatBytes(out.blob.size)}).`, 'success');
      } else {
        await importConvertedFile(out.blob, fileName, 'video');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Falha ao converter vídeo no navegador.', 'error');
    } finally {
      videoAbortRef.current = null;
      setConvertingVideo(false);
    }
  };

  const addLibraryImageToQueue = async (mediaId: string) => {
    const media = library.find((m) => m.id === mediaId);
    if (!media) return;
    const blob = await getBlobForMedia(media);
    if (!blob) {
      pushToast('Binário local indisponível para esta imagem.', 'warning');
      return;
    }
    setImgQueue((prev) => [
      ...prev,
      {
        id: `imgq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: `${media.title}.${media.format.toLowerCase()}`,
        originalSize: blob.size,
        status: 'pending',
        sourceBlob: blob,
      },
    ]);
  };

  const runImageBatch = async () => {
    if (imgQueue.length === 0) return;
    setImgBusy(true);
    imgCancelledRef.current = false;
    const ext = imgFormat === 'image/png' ? 'png' : imgFormat === 'image/jpeg' ? 'jpg' : 'webp';

    for (const item of imgQueue) {
      if (imgCancelledRef.current) {
        setImgQueue((prev) => prev.map((x) => (x.id === item.id && x.status === 'pending' ? { ...x, status: 'cancelled' } : x)));
        continue;
      }
      if (item.status === 'done') continue;
      setImgQueue((prev) => prev.map((x) => (x.id === item.id ? { ...x, status: 'processing' } : x)));
      try {
        const res = await convertImageBlob(item.sourceBlob, {
          mimeType: imgFormat,
          quality: imgQuality,
          maxWidth: imgMaxWidth > 0 ? imgMaxWidth : undefined,
          rotationDeg: imgRotation,
        });
        pushHistory(`${item.name}.${ext}`, ext.toUpperCase(), res.blob.size);
        setImgQueue((prev) =>
          prev.map((x) =>
            x.id === item.id
              ? {
                  ...x,
                  status: 'done',
                  outputBlob: res.blob,
                  outputExt: ext,
                  resolution: res.resolution,
                  metadataStrippedNote: res.metadataStrippedNote,
                }
              : x
          )
        );
      } catch (err) {
        setImgQueue((prev) =>
          prev.map((x) =>
            x.id === item.id
              ? { ...x, status: 'error', error: err instanceof Error ? err.message : 'Falha ao converter' }
              : x
          )
        );
      }
    }
    setImgBusy(false);
    if (!imgCancelledRef.current) pushToast('Fila de conversão de imagens concluída.', 'success');
  };

  return (
    <div className="flex flex-col gap-5 nm-animate-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2" style={{ color: 'var(--nm-text)' }}>
            <RefreshCw className="w-6 h-6" style={{ color: 'var(--nm-accent-bright)' }} />
            Conversor Multimídia & Estúdio de Toques
          </h1>
          <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
            Conversão 100% local via Web Audio, MediaRecorder e Canvas 2D — limite seguro de buffer em memória: {capabilities.maxSafeBrowserBufferMb} MB.
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setTab('audio-ringtone')}
            className="px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: tab === 'audio-ringtone' ? 'var(--nm-accent)' : 'var(--nm-surface)',
              borderColor: tab === 'audio-ringtone' ? 'var(--nm-accent)' : 'var(--nm-border-subtle)',
              color: tab === 'audio-ringtone' ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
            }}
          >
            <Scissors className="w-3.5 h-3.5" />
            Áudio & Toques
          </button>
          <button
            type="button"
            onClick={() => setTab('video')}
            className="px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: tab === 'video' ? 'var(--nm-accent)' : 'var(--nm-surface)',
              borderColor: tab === 'video' ? 'var(--nm-accent)' : 'var(--nm-border-subtle)',
              color: tab === 'video' ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
            }}
          >
            <Film className="w-3.5 h-3.5" />
            Vídeo
          </button>
          <button
            type="button"
            onClick={() => setTab('images')}
            className="px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: tab === 'images' ? 'var(--nm-accent)' : 'var(--nm-surface)',
              borderColor: tab === 'images' ? 'var(--nm-accent)' : 'var(--nm-border-subtle)',
              color: tab === 'images' ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
            }}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            Imagens
          </button>
        </div>
      </div>

      {/* Honest Runtime Capabilities Disclosure */}
      <section
        aria-label="Capacidades de codificação do navegador"
        className="rounded-xl border px-3.5 py-2.5 flex flex-col gap-1.5 text-xs"
        style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
      >
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="font-semibold" style={{ color: 'var(--nm-text)' }}>Codecs locais detectados:</span>
          {[
            { label: 'MP3 (LAME + ID3)', ok: capabilities.canEncodeMp3 },
            { label: 'WAV 16/24-bit', ok: capabilities.canEncodeWav },
            { label: 'M4A AAC', ok: capabilities.canEncodeAacM4a },
            { label: 'WebM Opus', ok: capabilities.canEncodeWebmOpus },
            { label: 'OGG Opus', ok: capabilities.canEncodeOggOpus },
            { label: 'WebM VP9', ok: capabilities.canEncodeVideoWebmVp9 },
            { label: 'WebM VP8', ok: capabilities.canEncodeVideoWebmVp8 },
            { label: 'MP4', ok: capabilities.canEncodeVideoMp4 },
          ].map((c) => (
            <span
              key={c.label}
              className="px-2 py-0.5 rounded border font-mono-tabular"
              style={{
                borderColor: c.ok ? 'var(--nm-accent)' : 'var(--nm-border-subtle)',
                color: c.ok ? 'var(--nm-accent-bright)' : 'var(--nm-text-muted)',
              }}
            >
              {c.label}: {c.ok ? 'OK' : 'Off'}
            </span>
          ))}
        </div>
        <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
          {capabilities.honestNote}
        </p>
      </section>

      {tab === 'audio-ringtone' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section
            aria-label="Configuração de corte e conversão de áudio"
            className="lg:col-span-7 rounded-xl border p-4 flex flex-col gap-4"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold flex items-center gap-1.5">
                <Music className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
                Fonte de Áudio
              </h2>
              <div>
                <input
                  ref={localAudioInputRef}
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setLocalAudioFile(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => localAudioInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  Enviar Arquivo Local
                </button>
              </div>
            </div>

            {localAudioFile ? (
              <div
                className="rounded-lg border px-3 py-2 flex items-center justify-between text-xs"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-accent-bright)' }}
              >
                <span className="truncate font-medium">
                  Arquivo local: {localAudioFile.name} ({formatBytes(localAudioFile.size)})
                </span>
                <button type="button" onClick={() => setLocalAudioFile(null)} className="p-1 cursor-pointer" aria-label="Voltar para biblioteca">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <select
                aria-label="Escolher faixa da biblioteca"
                value={selectedAudioId}
                onChange={(e) => setSelectedAudioId(e.target.value)}
                className="px-3 py-2 rounded-lg border text-xs outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
              >
                {audioTracks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} — {t.artist} ({t.format})
                  </option>
                ))}
              </select>
            )}

            {audioPreviewUrl && (
              <audio
                ref={auditionRef}
                src={audioPreviewUrl}
                onLoadedMetadata={(e) => {
                  const dur = Math.max(1, Math.floor(e.currentTarget.duration || 30));
                  setAudioDuration(dur);
                  setStartSec(0);
                  setEndSec(Math.min(dur, 30));
                }}
                onEnded={() => setAuditionPlaying(false)}
                className="hidden"
              />
            )}

            {/* Trim Range */}
            <div className="rounded-xl border p-3.5 flex flex-col gap-3" style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">Recorte de Trecho / Toque</span>
                <span className="font-mono-tabular" style={{ color: 'var(--nm-accent-bright)' }}>
                  {formatDuration(startSec)} → {formatDuration(endSec)} ({Math.max(1, endSec - startSec)}s)
                </span>
              </div>

              <label className="flex items-center justify-between gap-3 text-xs">
                <span style={{ color: 'var(--nm-text-secondary)' }}>Início ({formatDuration(startSec)})</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, endSec - 1)}
                  step={1}
                  value={startSec}
                  onChange={(e) => setStartSec(Number(e.target.value))}
                  className="nm-range w-48"
                />
              </label>

              <label className="flex items-center justify-between gap-3 text-xs">
                <span style={{ color: 'var(--nm-text-secondary)' }}>Fim ({formatDuration(endSec)})</span>
                <input
                  type="range"
                  min={Math.min(audioDuration, startSec + 1)}
                  max={audioDuration}
                  step={1}
                  value={endSec}
                  onChange={(e) => setEndSec(Number(e.target.value))}
                  className="nm-range w-48"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  disabled={!audioPreviewUrl}
                  onClick={toggleAudition}
                  className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                  style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
                >
                  {auditionPlaying ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {auditionPlaying ? 'Parar Prévia' : 'Ouvir Trecho'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStartSec(0);
                    setEndSec(Math.min(audioDuration, 30));
                  }}
                  className="text-[11px] hover:underline cursor-pointer"
                  style={{ color: 'var(--nm-accent-bright)' }}
                >
                  Predefinição 30s (Toque Padrão)
                </button>
              </div>
            </div>

            {/* Output Options */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <label className="flex flex-col gap-1">
                <span style={{ color: 'var(--nm-text-secondary)' }}>Formato Saída</span>
                <select
                  aria-label="Formato de saída do áudio"
                  value={audioTargetFormat}
                  onChange={(e) => setAudioTargetFormat(e.target.value as AudioTargetFormat)}
                  className="px-2.5 py-1.5 rounded-lg border outline-none"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <option value="mp3">MP3 (ID3v2 + Capa)</option>
                  <option value="wav">WAV (PCM 16-bit)</option>
                  <option value="wav24">WAV (PCM 24-bit)</option>
                  {capabilities.canEncodeAacM4a && <option value="aac-m4a">M4A (AAC WebCodecs)</option>}
                  {capabilities.canEncodeWebmOpus && <option value="webm-opus">WebM (Opus)</option>}
                  {capabilities.canEncodeOggOpus && <option value="ogg-opus">OGG (Opus + Tags)</option>}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span style={{ color: 'var(--nm-text-secondary)' }}>Sample Rate</span>
                <select
                  aria-label="Taxa de amostragem"
                  value={sampleRate}
                  onChange={(e) => setSampleRate(Number(e.target.value))}
                  className="px-2.5 py-1.5 rounded-lg border outline-none"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <option value={44100}>44.1 kHz (CD)</option>
                  <option value={48000}>48.0 kHz (Estúdio)</option>
                </select>
              </label>

              {audioTargetFormat !== 'wav' && audioTargetFormat !== 'wav24' && (
                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--nm-text-secondary)' }}>
                    {audioTargetFormat === 'mp3' ? 'Bitrate MP3' : 'Bitrate Áudio'}
                  </span>
                  <select
                    aria-label="Taxa de bits do áudio"
                    value={audioBitrateKbps}
                    onChange={(e) => setAudioBitrateKbps(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded-lg border outline-none"
                    style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                  >
                    <option value={128}>128 kbps</option>
                    <option value={192}>192 kbps</option>
                    <option value={320}>320 kbps</option>
                  </select>
                </label>
              )}

              <div className="flex flex-col gap-1.5 justify-center">
                <label className="flex items-center justify-between rounded-lg border px-2.5 py-1 cursor-pointer" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                  <span>Mono</span>
                  <input type="checkbox" checked={monoOut} onChange={(e) => setMonoOut(e.target.checked)} />
                </label>
                <label className="flex items-center justify-between rounded-lg border px-2.5 py-1 cursor-pointer" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                  <span>Normalizar</span>
                  <input type="checkbox" checked={normalizePeak} onChange={(e) => setNormalizePeak(e.target.checked)} />
                </label>
                {normalizePeak && (
                  <select
                    aria-label="Alvo dBFS da normalização"
                    value={normalizeTargetDbfs}
                    onChange={(e) => setNormalizeTargetDbfs(Number(e.target.value))}
                    className="px-2 py-1 rounded-lg border text-[11px] outline-none"
                    style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                  >
                    <option value={-0.5}>Pico: -0.5 dBFS</option>
                    <option value={-1}>Pico: -1.0 dBFS</option>
                    <option value={-3}>Pico: -3.0 dBFS</option>
                    <option value={-6}>Pico: -6.0 dBFS</option>
                    <option value={-14}>Loudness: -14 dBFS</option>
                  </select>
                )}
              </div>
            </div>

            {convertingAudio && (
              <div className="flex items-center gap-2">
                <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--nm-slider-track)' }}>
                  <div className="h-full transition-all" style={{ width: `${convertProgress}%`, backgroundColor: 'var(--nm-accent-bright)' }} />
                </div>
                <button
                  type="button"
                  onClick={() => audioAbortRef.current?.abort()}
                  className="px-2.5 py-1 rounded border text-[11px] flex items-center gap-1 cursor-pointer"
                  style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-error)' }}
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Cancelar
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={convertingAudio || !audioPreviewUrl}
                onClick={() => void handleConvertAudio('download')}
                className="px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
              >
                <Download className="w-3.5 h-3.5" />
                Converter & Baixar
              </button>
              <button
                type="button"
                disabled={convertingAudio || !audioPreviewUrl}
                onClick={() => void handleConvertAudio('library')}
                className="px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
              >
                <FolderPlus className="w-3.5 h-3.5" />
                Salvar na Biblioteca
              </button>
              <button
                type="button"
                disabled={convertingAudio || !audioPreviewUrl}
                onClick={() => void handleConvertAudio('ringtone')}
                className="px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                <BellRing className="w-3.5 h-3.5" />
                Criar Toque (.WAV)
              </button>
            </div>
          </section>

          <aside className="lg:col-span-5 flex flex-col gap-3">
            {resultAudio && (
              <div className="rounded-xl border p-4 flex flex-col gap-2" style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-accent-bright)' }}>
                <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--nm-accent-bright)' }}>
                  <CheckCircle2 className="w-4 h-4" />
                  Áudio {resultAudio.formatLabel} Renderizado com Sucesso
                </div>
                <p className="text-xs font-medium truncate">{resultAudio.fileName}</p>
                <p className="text-[11px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                  {formatBytes(resultAudio.blob.size)} · {resultAudio.durationSec}s · {resultAudio.sampleRate} Hz ·{' '}
                  {resultAudio.channels === 1 ? 'Mono' : 'Estéreo'}
                </p>
              </div>
            )}

            <div className="rounded-xl border p-4 flex flex-col gap-2.5 text-xs" style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}>
              <h3 className="font-semibold flex items-center gap-1.5">
                <Smartphone className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
                Como usar o toque no Android e iOS
              </h3>
              <p className="leading-relaxed text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                Navegadores web não possuem permissão direta para gravar toques nas configurações do sistema operacional por segurança.
                <br />
                <strong>Android:</strong> Baixe o arquivo <code>.wav</code> gerado acima e selecione-o em <em>Configurações &gt; Som e Vibração &gt; Toque do telefone</em> (ou via plugin nativo <code>RingtoneManager</code> no pacote Capacitor).
                <br />
                <strong>iOS (iPhone):</strong> Salve em <em>Arquivos</em> e importe o trecho de até 30s no <em>GarageBand</em> para exportar como Toque.
              </p>
            </div>

            {/* Multi-file Audio Batch Queue */}
            <div className="rounded-xl border p-4 flex flex-col gap-3 text-xs" style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold">Conversão em Lote de Áudio ({audioBatchQueue.length})</h3>
                {audioBatchQueue.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setAudioBatchQueue([])}
                    className="text-[11px] hover:underline cursor-pointer"
                    style={{ color: 'var(--nm-text-secondary)' }}
                  >
                    Limpar fila
                  </button>
                )}
              </div>

              <input
                ref={batchAudioInputRef}
                type="file"
                accept="audio/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  setAudioBatchQueue((prev) => [
                    ...prev,
                    ...files.map((f, idx) => ({
                      id: `ab-${Date.now()}-${idx}`,
                      name: f.name,
                      originalSize: f.size,
                      status: 'pending' as const,
                      sourceBlob: f,
                      tags: { title: f.name.replace(/\.[^.]+$/, '') },
                    })),
                  ]);
                  e.target.value = '';
                }}
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => batchAudioInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
                  style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  Adicionar Arquivos
                </button>
                {audioTracks.length > 0 && (
                  <select
                    aria-label="Adicionar música da biblioteca ao lote"
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) void addLibraryAudioToBatch(e.target.value);
                      e.target.value = '';
                    }}
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border text-[11px] outline-none"
                    style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                  >
                    <option value="">+ Adicionar da Biblioteca...</option>
                    {audioTracks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} — {t.format}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {audioBatchQueue.length > 0 && (
                <>
                  <div className="divide-y max-h-48 overflow-y-auto" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                    {audioBatchQueue.map((item) => (
                      <div key={item.id} className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                        <div className="min-w-0">
                          <p className="font-medium truncate">{item.name}</p>
                          <p style={{ color: 'var(--nm-text-secondary)' }}>
                            {formatBytes(item.originalSize)} · {item.status}
                            {item.outputBlob ? ` → ${formatBytes(item.outputBlob.size)}` : ''}
                            {item.error ? ` · ${item.error}` : ''}
                          </p>
                        </div>
                        {item.outputBlob && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!item.outputBlob || !item.outputFileName) return;
                              const url = URL.createObjectURL(item.outputBlob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = item.outputFileName;
                              a.click();
                              URL.revokeObjectURL(url);
                            }}
                            className="px-2 py-0.5 rounded border cursor-pointer shrink-0"
                            style={{ borderColor: 'var(--nm-border-subtle)' }}
                          >
                            Baixar
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={audioBatchBusy}
                      onClick={() => void runAudioBatch()}
                      className="flex-1 py-1.5 px-3 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-45"
                      style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                    >
                      {audioBatchBusy ? 'Convertendo Lote...' : 'Converter Fila'}
                    </button>
                    {audioBatchBusy && (
                      <button
                        type="button"
                        onClick={() => audioBatchAbortRef.current?.abort()}
                        className="px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer"
                        style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-error)' }}
                      >
                        Cancelar
                      </button>
                    )}
                    {audioBatchQueue.some((i) => i.outputBlob) && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            audioBatchQueue.forEach((i) => {
                              if (!i.outputBlob || !i.outputFileName) return;
                              const url = URL.createObjectURL(i.outputBlob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = i.outputFileName;
                              a.click();
                              URL.revokeObjectURL(url);
                            });
                          }}
                          className="px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer"
                          style={{ borderColor: 'var(--nm-border-subtle)' }}
                        >
                          Baixar Todos
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void (async () => {
                              let saved = 0;
                              for (const i of audioBatchQueue) {
                                if (i.outputBlob && i.outputFileName) {
                                  await importConvertedFile(i.outputBlob, i.outputFileName, 'music');
                                  saved += 1;
                                }
                              }
                              if (saved > 0) pushToast(`${saved} arquivo(s) salvos na biblioteca.`, 'success');
                            })();
                          }}
                          className="px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer"
                          style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-accent-bright)' }}
                        >
                          Salvar Todos na Biblioteca
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          </aside>
        </div>
      )}

      {tab === 'video' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section
            aria-label="Transcodificação de vídeo no navegador"
            className="lg:col-span-7 rounded-xl border p-4 flex flex-col gap-4"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold flex items-center gap-1.5">
                <Film className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
                Fonte de Vídeo (Recodificação Local)
              </h2>
              <div>
                <input
                  ref={localVideoInputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setLocalVideoFile(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => localVideoInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  Enviar Vídeo Local
                </button>
              </div>
            </div>

            {localVideoFile ? (
              <div
                className="rounded-lg border px-3 py-2 flex items-center justify-between text-xs"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-accent-bright)' }}
              >
                <span className="truncate font-medium">
                  {localVideoFile.name} ({formatBytes(localVideoFile.size)})
                </span>
                <button type="button" onClick={() => setLocalVideoFile(null)} className="p-1 cursor-pointer" aria-label="Remover vídeo selecionado">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <select
                aria-label="Escolher vídeo da biblioteca"
                value={selectedVideoId}
                onChange={(e) => setSelectedVideoId(e.target.value)}
                className="px-3 py-2 rounded-lg border text-xs outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
              >
                {videoItems.length === 0 && <option value="">Nenhum vídeo local na biblioteca — envie um arquivo acima</option>}
                {videoItems.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title} ({v.format} · {formatBytes(v.sizeBytes)})
                  </option>
                ))}
              </select>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="flex flex-col gap-1">
                <span style={{ color: 'var(--nm-text-secondary)' }}>Codec / Container de Saída</span>
                <select
                  value={videoTargetFormat}
                  onChange={(e) => setVideoTargetFormat(e.target.value as VideoTargetFormat)}
                  className="px-2.5 py-1.5 rounded-lg border outline-none"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  {capabilities.canEncodeVideoWebmVp9 && <option value="webm-vp9">WebM (VP9 + Opus)</option>}
                  {capabilities.canEncodeVideoWebmVp8 && <option value="webm-vp8">WebM (VP8 + Opus)</option>}
                  {capabilities.canEncodeVideoMp4 && <option value="mp4">MP4 (Codec Nativo)</option>}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span style={{ color: 'var(--nm-text-secondary)' }}>Taxa de Bits de Vídeo</span>
                <select
                  value={videoBitrateMbps}
                  onChange={(e) => setVideoBitrateMbps(Number(e.target.value))}
                  className="px-2.5 py-1.5 rounded-lg border outline-none"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <option value={1.5}>1.5 Mbps (Compacto)</option>
                  <option value={2.5}>2.5 Mbps (Balanceado)</option>
                  <option value={5}>5.0 Mbps (Alta Qualidade)</option>
                </select>
              </label>
            </div>

            {convertingVideo && (
              <div className="flex items-center gap-2">
                <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--nm-slider-track)' }}>
                  <div className="h-full transition-all" style={{ width: `${videoProgress}%`, backgroundColor: 'var(--nm-accent-bright)' }} />
                </div>
                <span className="font-mono-tabular text-[11px]">{videoProgress}%</span>
                <button
                  type="button"
                  onClick={() => videoAbortRef.current?.abort()}
                  className="px-2.5 py-1 rounded border text-[11px] flex items-center gap-1 cursor-pointer"
                  style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-error)' }}
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Cancelar
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={convertingVideo || (!localVideoFile && !selectedVideoId)}
                onClick={() => void handleConvertVideo('download')}
                className="px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
              >
                <Download className="w-3.5 h-3.5" />
                Recodificar & Baixar
              </button>
              <button
                type="button"
                disabled={convertingVideo || (!localVideoFile && !selectedVideoId)}
                onClick={() => void handleConvertVideo('library')}
                className="px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                <FolderPlus className="w-3.5 h-3.5" />
                Salvar na Biblioteca
              </button>
            </div>
          </section>

          <aside className="lg:col-span-5 flex flex-col gap-3">
            {resultVideo && (
              <div className="rounded-xl border p-4 flex flex-col gap-2" style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-accent-bright)' }}>
                <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--nm-accent-bright)' }}>
                  <CheckCircle2 className="w-4 h-4" />
                  Vídeo {resultVideo.formatLabel} Exportado
                </div>
                <p className="text-xs font-medium truncate">{resultVideo.fileName}</p>
                <p className="text-[11px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                  {formatBytes(resultVideo.blob.size)} · {resultVideo.durationSec}s · {resultVideo.resolution}
                </p>
              </div>
            )}
            <div className="rounded-xl border p-4 flex flex-col gap-2 text-xs" style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}>
              <h3 className="font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
                Sobre conversão de vídeo no navegador
              </h3>
              <p className="text-[11px] leading-relaxed" style={{ color: 'var(--nm-text-secondary)' }}>
                A transcodificação Web via <code>captureStream()</code> + <code>MediaRecorder</code> reproduz o vídeo em tempo real para gerar o novo container sem enviar arquivos à nuvem. Arquivos em HEVC/MKV dependem de suporte nativo do dispositivo ou FFmpeg empacotado.
              </p>
            </div>
          </aside>
        </div>
      )}

      {tab === 'images' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section
            aria-label="Opções de conversão de imagens"
            className="lg:col-span-5 rounded-xl border p-4 flex flex-col gap-3"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            <h2 className="text-sm font-semibold">Configuração do Lote</h2>

            <div className="rounded-lg border p-2.5 text-[11px] flex items-start gap-2" style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}>
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--nm-warning)' }} />
              <span>
                Aviso: a re-codificação via Canvas 2D remove metadados EXIF (câmera/GPS) por privacidade e converte GIFs animados em quadro estático.
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="flex flex-col gap-1">
                <span style={{ color: 'var(--nm-text-secondary)' }}>Formato de saída</span>
                <select
                  value={imgFormat}
                  onChange={(e) => setImgFormat(e.target.value as typeof imgFormat)}
                  className="px-2.5 py-1.5 rounded-lg border outline-none"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <option value="image/webp">WEBP (Compacto)</option>
                  <option value="image/jpeg">JPEG (Compatível)</option>
                  <option value="image/png">PNG (Sem perdas)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span style={{ color: 'var(--nm-text-secondary)' }}>Largura máxima</span>
                <select
                  value={imgMaxWidth}
                  onChange={(e) => setImgMaxWidth(Number(e.target.value))}
                  className="px-2.5 py-1.5 rounded-lg border outline-none"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <option value={0}>Original</option>
                  <option value={1920}>1920 px (Full HD)</option>
                  <option value={1280}>1280 px (HD)</option>
                  <option value={800}>800 px (Leve)</option>
                </select>
              </label>
            </div>

            <label className="flex items-center justify-between gap-3 text-xs">
              <span style={{ color: 'var(--nm-text-secondary)' }}>Qualidade ({Math.round(imgQuality * 100)}%)</span>
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.05}
                value={imgQuality}
                onChange={(e) => setImgQuality(Number(e.target.value))}
                className="nm-range w-44"
              />
            </label>

            <label className="flex items-center justify-between gap-3 text-xs">
              <span style={{ color: 'var(--nm-text-secondary)' }}>Rotação</span>
              <select
                value={imgRotation}
                onChange={(e) => setImgRotation(Number(e.target.value) as 0 | 90 | 180 | 270)}
                className="px-2.5 py-1 rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <option value={0}>0°</option>
                <option value={90}>90°</option>
                <option value={180}>180°</option>
                <option value={270}>270°</option>
              </select>
            </label>

            <div className="pt-2 border-t flex flex-col gap-2" style={{ borderColor: 'var(--nm-border-subtle)' }}>
              <input
                ref={imgUploadRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  setImgQueue((prev) => [
                    ...prev,
                    ...files.map((f, idx) => ({
                      id: `up-${Date.now()}-${idx}`,
                      name: f.name,
                      originalSize: f.size,
                      status: 'pending' as const,
                      sourceBlob: f,
                    })),
                  ]);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => imgUploadRef.current?.click()}
                className="w-full py-2 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
              >
                <UploadCloud className="w-3.5 h-3.5" />
                Adicionar Imagens do Dispositivo
              </button>

              {imageItems.length > 0 && (
                <select
                  aria-label="Adicionar imagem da galeria"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) void addLibraryImageToQueue(e.target.value);
                    e.target.value = '';
                  }}
                  className="px-2.5 py-1.5 rounded-lg border text-xs outline-none"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <option value="">+ Adicionar da Galeria NEXUS...</option>
                  {imageItems.map((img) => (
                    <option key={img.id} value={img.id}>
                      {img.title} ({img.format})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={imgBusy || imgQueue.length === 0}
                onClick={() => void runImageBatch()}
                className="flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-45"
                style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                {imgBusy ? 'Convertendo...' : 'Converter Fila'}
              </button>
              {imgBusy && (
                <button
                  type="button"
                  onClick={() => {
                    imgCancelledRef.current = true;
                  }}
                  className="px-3 py-2 rounded-lg border text-xs cursor-pointer"
                  style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-error)' }}
                >
                  Cancelar
                </button>
              )}
            </div>
          </section>

          <section
            aria-label="Fila de conversão de imagens"
            className="lg:col-span-7 rounded-xl border p-4 flex flex-col gap-3"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Fila de Imagens ({imgQueue.length})</h2>
              {imgQueue.length > 0 && (
                <button
                  type="button"
                  onClick={() => setImgQueue([])}
                  className="text-xs hover:underline cursor-pointer"
                  style={{ color: 'var(--nm-text-secondary)' }}
                >
                  Limpar fila
                </button>
              )}
            </div>

            {imgQueue.length === 0 ? (
              <p className="text-xs py-8 text-center" style={{ color: 'var(--nm-text-secondary)' }}>
                Adicione imagens para converter em lote entre PNG, JPG e WEBP com redimensionamento e controle de qualidade.
              </p>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                {imgQueue.map((q) => (
                  <div key={q.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold truncate">{q.name}</p>
                      <p className="text-[11px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                        Original: {formatBytes(q.originalSize)}
                        {q.outputBlob ? ` → Convertido: ${formatBytes(q.outputBlob.size)} (${q.resolution})` : ` · ${q.status}`}
                      </p>
                      {q.error && (
                        <p className="text-[11px]" style={{ color: 'var(--nm-error)' }}>
                          {q.error}
                        </p>
                      )}
                    </div>

                    {q.outputBlob && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (!q.outputBlob) return;
                            const url = URL.createObjectURL(q.outputBlob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `${sanitizeFilename(q.name.replace(/\.[^.]+$/, ''))}.${q.outputExt ?? 'webp'}`;
                            a.click();
                            URL.revokeObjectURL(url);
                          }}
                          className="px-2.5 py-1 rounded border text-[11px] flex items-center gap-1 cursor-pointer"
                          style={{ borderColor: 'var(--nm-border-subtle)' }}
                        >
                          <Download className="w-3 h-3" />
                          Baixar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!q.outputBlob) return;
                            const fname = `${sanitizeFilename(q.name.replace(/\.[^.]+$/, ''))}.${q.outputExt ?? 'webp'}`;
                            void importConvertedFile(q.outputBlob, fname, 'image');
                          }}
                          className="px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer"
                          style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                        >
                          Salvar Galeria
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Session Conversion History */}
      {historyLog.length > 0 && (
        <section
          aria-label="Histórico de conversões nesta sessão"
          className="rounded-xl border p-4 flex flex-col gap-2"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
              Conversões Realizadas ({historyLog.length})
            </h2>
            <button
              type="button"
              onClick={() => setHistoryLog([])}
              className="text-[11px] hover:underline cursor-pointer"
              style={{ color: 'var(--nm-text-secondary)' }}
            >
              Limpar
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
            {historyLog.map((h) => (
              <div
                key={h.id}
                className="rounded-lg border px-3 py-2 flex items-center justify-between gap-2"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <span className="truncate font-medium">{h.fileName}</span>
                <span className="text-[10px] font-mono-tabular shrink-0" style={{ color: 'var(--nm-accent-bright)' }}>
                  {h.formatLabel} · {formatBytes(h.sizeBytes)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
