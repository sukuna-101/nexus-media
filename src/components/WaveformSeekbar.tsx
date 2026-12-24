import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNexus } from '../context/NexusContext';
import { storageDb } from '../services/storageDb';
import { formatDuration } from '../utils/classifier';
import { createDeterministicWaveform, extractWaveformFromBlob } from '../utils/waveform';

interface WaveformSeekbarProps {
  mediaId?: string;
  currentTime: number;
  duration: number;
  onSeek: (sec: number) => void;
  abLoop?: { startSec: number | null; endSec: number | null; enabled: boolean };
  accentColor?: string;
  height?: number;
  disabled?: boolean;
}

export const WaveformSeekbar: React.FC<WaveformSeekbarProps> = ({
  mediaId,
  currentTime,
  duration,
  onSeek,
  abLoop,
  accentColor = 'var(--nm-accent-bright)',
  height = 42,
  disabled = false,
}) => {
  const { library, getBlobForMedia } = useNexus();
  const [peaks, setPeaks] = useState<number[]>(() => createDeterministicWaveform(mediaId || 'idle', 88));
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!mediaId) {
      setPeaks(createDeterministicWaveform('idle', 88));
      return;
    }

    (async () => {
      const cached = await storageDb.getWaveform(mediaId);
      if (cancelled) return;
      if (cached && cached.length >= 16) {
        setPeaks(cached);
        return;
      }
      const media = library.find((m) => m.id === mediaId);
      if (!media) return;
      const blob = await getBlobForMedia(media);
      if (cancelled) return;
      const computed = blob
        ? await extractWaveformFromBlob(blob, 88)
        : createDeterministicWaveform(String(media.synthSeed ?? media.id), 88);
      if (cancelled) return;
      setPeaks(computed);
      await storageDb.saveWaveform(mediaId, computed);
    })();

    return () => {
      cancelled = true;
    };
  }, [getBlobForMedia, library, mediaId]);

  const ratio = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;

  const seekAtClientX = useCallback(
    (clientX: number) => {
      if (disabled || !trackRef.current || duration <= 0) return;
      const rect = trackRef.current.getBoundingClientRect();
      const r = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      onSeek(r * duration);
    },
    [disabled, duration, onSeek]
  );

  const abBand = useMemo(() => {
    if (!abLoop || duration <= 0 || abLoop.startSec === null) return null;
    const startPct = Math.max(0, Math.min(100, (abLoop.startSec / duration) * 100));
    const endPct =
      abLoop.endSec !== null ? Math.max(startPct, Math.min(100, (abLoop.endSec / duration) * 100)) : null;
    return { startPct, endPct };
  }, [abLoop, duration]);

  return (
    <div className="w-full relative select-none">
      {hoverRatio !== null && duration > 0 && !disabled && (
        <div
          className="absolute -top-6 -translate-x-1/2 px-1.5 py-0.5 rounded text-[10px] font-mono-tabular pointer-events-none border z-10"
          style={{
            left: `${Math.max(4, Math.min(96, hoverRatio * 100))}%`,
            backgroundColor: 'var(--nm-surface-elevated)',
            borderColor: 'var(--nm-border)',
            color: 'var(--nm-text)',
          }}
        >
          {formatDuration(hoverRatio * duration)}
        </div>
      )}

      <div
        ref={trackRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label="Linha do tempo em forma de onda"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration || 0)}
        aria-valuenow={Math.round(currentTime)}
        onPointerDown={(e) => {
          if (disabled) return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          seekAtClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!trackRef.current) return;
          const rect = trackRef.current.getBoundingClientRect();
          const r = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
          setHoverRatio(r);
          if (e.buttons === 1) seekAtClientX(e.clientX);
        }}
        onPointerLeave={() => setHoverRatio(null)}
        onKeyDown={(e) => {
          if (disabled || duration <= 0) return;
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            onSeek(Math.min(duration, currentTime + 5));
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onSeek(Math.max(0, currentTime - 5));
          }
        }}
        className={`w-full relative flex items-center gap-[2px] px-1 rounded-lg border outline-none ${
          disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
        }`}
        style={{
          height: `${height}px`,
          backgroundColor: 'var(--nm-surface-muted)',
          borderColor: 'var(--nm-border-subtle)',
        }}
      >
        {/* A-B Loop Highlight */}
        {abBand && (
          <div
            aria-hidden="true"
            className="absolute inset-y-0 pointer-events-none"
            style={{
              left: `${abBand.startPct}%`,
              width: abBand.endPct !== null ? `${Math.max(1, abBand.endPct - abBand.startPct)}%` : '2px',
              backgroundColor: abLoop?.enabled ? 'var(--nm-accent-soft)' : 'rgba(255,255,255,0.08)',
              borderLeft: `2px solid ${accentColor}`,
              borderRight: abBand.endPct !== null ? `2px solid ${accentColor}` : undefined,
            }}
          />
        )}

        {peaks.map((peak, idx) => {
          const barRatio = (idx + 0.5) / peaks.length;
          const active = barRatio <= ratio;
          const hovered = hoverRatio !== null && barRatio <= hoverRatio;
          return (
            <span
              key={idx}
              className="flex-1 rounded-full transition-colors"
              style={{
                height: `${Math.max(14, Math.round(peak * 86))}%`,
                backgroundColor: active
                  ? accentColor
                  : hovered
                  ? 'var(--nm-text-secondary)'
                  : 'var(--nm-slider-track)',
                opacity: active ? 1 : hovered ? 0.7 : 0.55,
              }}
            />
          );
        })}
      </div>
    </div>
  );
};
