import React, { useEffect, useRef, useState } from 'react';
import { BellRing, Download, Pause, Play, Scissors, X } from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { convertOrTrimAudioToWav } from '../services/converterService';
import { setNativeTrackAsRingtone } from '../services/nativeBridge';
import { formatDuration, sanitizeFilename } from '../utils/classifier';

/**
 * 1-tap Ringtone Cutter & System Setter modal (InShot Music Player parity).
 * Opens directly from any track menu without navigating to the full Converter tab.
 */
export const QuickRingtoneModal: React.FC = () => {
  const {
    quickRingtoneItem,
    closeQuickRingtone,
    getBlobForMedia,
    importConvertedFile,
    pushToast,
    registerBackHandler,
  } = useNexus();

  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(30);
  const [normalize, setNormalize] = useState(true);
  const [previewing, setPreviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);

  const duration = Math.max(1, quickRingtoneItem?.durationSec || 30);

  useEffect(() => {
    if (!quickRingtoneItem) {
      setAudioUrl(null);
      setPreviewing(false);
      return;
    }
    const maxDur = Math.max(1, quickRingtoneItem.durationSec || 30);
    setStartSec(0);
    setEndSec(Math.min(30, maxDur));
    setProgress(0);

    let revoked: string | null = null;
    let active = true;
    (async () => {
      const blob = await getBlobForMedia(quickRingtoneItem);
      if (!active) return;
      if (blob) {
        revoked = URL.createObjectURL(blob);
        setAudioUrl(revoked);
      } else {
        setAudioUrl(null);
      }
    })();

    const unregister = registerBackHandler('quick-ringtone-modal', () => {
      closeQuickRingtone();
      return true;
    });

    return () => {
      active = false;
      unregister();
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [closeQuickRingtone, getBlobForMedia, quickRingtoneItem, registerBackHandler]);

  if (!quickRingtoneItem) return null;

  const clipLen = Math.max(0.5, endSec - startSec);

  const togglePreview = () => {
    const el = previewAudioRef.current;
    if (!el || !audioUrl) return;
    if (previewing) {
      el.pause();
      setPreviewing(false);
    } else {
      el.currentTime = startSec;
      void el.play().then(() => setPreviewing(true)).catch(() => {});
    }
  };

  const handleSaveRingtone = async (applySystem: boolean) => {
    try {
      setBusy(true);
      setProgress(5);
      const blob = await getBlobForMedia(quickRingtoneItem);
      if (!blob) {
        pushToast('Arquivo de áudio local indisponível para corte.', 'error');
        return;
      }
      const res = await convertOrTrimAudioToWav(blob, {
        startSec,
        endSec,
        normalize,
        normalizeTargetDbfs: -1,
        onProgress: setProgress,
      });
      const outName = `${sanitizeFilename(quickRingtoneItem.title)}_toque.wav`;
      await importConvertedFile(res.blob, outName, 'music');

      if (applySystem) {
        const nativeRes = await setNativeTrackAsRingtone(
          quickRingtoneItem.blobId?.startsWith('content://') ? quickRingtoneItem.blobId : undefined
        );
        if (nativeRes.supported && nativeRes.granted) {
          pushToast('Toque definido no sistema Android!', 'success');
          closeQuickRingtone();
          return;
        }
      }

      const url = URL.createObjectURL(res.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = outName;
      a.click();
      URL.revokeObjectURL(url);
      pushToast(
        applySystem
          ? `Toque salvo (${formatDuration(clipLen)})! Selecione "${outName}" nas configurações de som do celular.`
          : `Toque recortado (${formatDuration(clipLen)}) e salvo na biblioteca.`,
        'success'
      );
      closeQuickRingtone();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Falha ao cortar toque.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cortar e definir toque"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3"
      onClick={closeQuickRingtone}
    >
      <div
        className="w-full max-w-md rounded-2xl border p-5 flex flex-col gap-4 shadow-2xl nm-animate-in"
        style={{
          backgroundColor: 'var(--nm-surface-elevated)',
          borderColor: 'var(--nm-border)',
          color: 'var(--nm-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--nm-accent-soft)', color: 'var(--nm-accent-bright)' }}
            >
              <Scissors className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate">Cortar & Definir Toque</h2>
              <p className="text-xs truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                {quickRingtoneItem.title} · {formatDuration(duration)}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Fechar"
            onClick={closeQuickRingtone}
            className="p-1.5 rounded-lg cursor-pointer"
            style={{ color: 'var(--nm-text-secondary)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {audioUrl && (
          <audio
            ref={previewAudioRef}
            src={audioUrl}
            onTimeUpdate={(e) => {
              if (e.currentTarget.currentTime >= endSec) {
                e.currentTarget.pause();
                setPreviewing(false);
              }
            }}
            onEnded={() => setPreviewing(false)}
          />
        )}

        <div
          className="rounded-xl p-3.5 flex flex-col gap-3 border"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
        >
          <div className="flex items-center justify-between text-xs font-mono-tabular">
            <span>Início: <strong>{formatDuration(startSec)}</strong></span>
            <span style={{ color: 'var(--nm-accent-bright)' }}>Trecho: {formatDuration(clipLen)}</span>
            <span>Fim: <strong>{formatDuration(endSec)}</strong></span>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-[11px] flex items-center justify-between" style={{ color: 'var(--nm-text-secondary)' }}>
              <span>Ponto inicial</span>
              <span className="font-mono-tabular">{formatDuration(startSec)}</span>
            </label>
            <input
              type="range"
              min={0}
              max={Math.max(0.5, endSec - 1)}
              step={0.5}
              value={startSec}
              onChange={(e) => setStartSec(Number(e.target.value))}
              className="nm-range w-full"
            />
            <label className="text-[11px] flex items-center justify-between" style={{ color: 'var(--nm-text-secondary)' }}>
              <span>Ponto final</span>
              <span className="font-mono-tabular">{formatDuration(endSec)}</span>
            </label>
            <input
              type="range"
              min={Math.min(duration, startSec + 1)}
              max={duration}
              step={0.5}
              value={endSec}
              onChange={(e) => setEndSec(Number(e.target.value))}
              className="nm-range w-full"
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={!audioUrl}
              onClick={togglePreview}
              className="px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
            >
              {previewing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {previewing ? 'Pausar prévia' : 'Ouvir trecho'}
            </button>
            <label className="flex items-center gap-1.5 text-xs cursor-pointer" style={{ color: 'var(--nm-text-secondary)' }}>
              <input
                type="checkbox"
                checked={normalize}
                onChange={(e) => setNormalize(e.target.checked)}
              />
              Normalizar volume
            </label>
          </div>
        </div>

        {busy && (
          <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--nm-slider-track)' }}>
            <div
              className="h-full transition-all"
              style={{ width: `${progress}%`, backgroundColor: 'var(--nm-accent-bright)' }}
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSaveRingtone(false)}
            className="min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
          >
            <Download className="w-4 h-4" />
            Salvar toque
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSaveRingtone(true)}
            className="min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
          >
            <BellRing className="w-4 h-4" />
            Definir toque
          </button>
        </div>
      </div>
    </div>
  );
};
