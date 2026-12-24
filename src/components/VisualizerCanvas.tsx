import React, { useEffect, useRef, useState } from 'react';
import { audioEngine } from '../services/audioEngine';
import { ThemeId, VisualizerMode } from '../types/media';

interface VisualizerCanvasProps {
  mode: VisualizerMode;
  isPlaying: boolean;
  enabled: boolean;
  theme: ThemeId;
  sensitivity?: number;
  batterySaver?: boolean;
  className?: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
}

export const VisualizerCanvas: React.FC<VisualizerCanvasProps> = ({
  mode,
  isPlaying,
  enabled,
  theme,
  sensitivity = 1,
  batterySaver = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animRef = useRef<number>(0);
  const particlesRef = useRef<Particle[]>([]);
  const phaseRef = useRef<number>(0);
  const lastFrameTimeRef = useRef<number>(0);
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible'
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setInView(entry.isIntersecting);
      },
      { threshold: 0.05 }
    );
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onVis = () => setTabVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resizeCanvas = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.max(240, Math.round((rect.width || 360) * dpr));
      const targetH = Math.max(64, Math.round((rect.height || 110) * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    resizeCanvas();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resizeCanvas) : null;
    ro?.observe(canvas);

    if (particlesRef.current.length === 0) {
      particlesRef.current = Array.from({ length: 42 }, (_, idx) => ({
        x: ((idx * 97) % 100) / 100,
        y: ((idx * 53) % 100) / 100,
        vx: (((idx % 7) - 3) * 0.0012) || 0.001,
        vy: (((idx % 5) - 2) * 0.0014) || -0.001,
        r: 2 + (idx % 4),
        alpha: 0.35 + ((idx % 5) * 0.12),
      }));
    }

    const readPalette = () => {
      const styles = getComputedStyle(document.documentElement);
      return {
        accent: styles.getPropertyValue('--nm-accent-bright').trim() || '#FF2E4C',
        accentDeep: styles.getPropertyValue('--nm-accent').trim() || '#B00020',
        accentSoft: styles.getPropertyValue('--nm-accent-soft').trim() || 'rgba(255,46,76,0.28)',
        subtle: styles.getPropertyValue('--nm-border-subtle').trim() || 'rgba(232,224,224,0.16)',
      };
    };

    let palette = readPalette();
    let accent = palette.accent;
    let accentDeep = palette.accentDeep;
    let accentSoft = palette.accentSoft;
    let subtle = palette.subtle;

    const mo =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            palette = readPalette();
            accent = palette.accent;
            accentDeep = palette.accentDeep;
            accentSoft = palette.accentSoft;
            subtle = palette.subtle;
          })
        : null;
    mo?.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-theme'] });

    const freqData = new Uint8Array(128);
    const timeData = new Uint8Array(256);
    const sens = Math.max(0.5, Math.min(2.0, sensitivity));
    const minFrameDelta = batterySaver ? 42 : 0; // ~24fps in battery saver

    const shouldAnimate = isPlaying && enabled && inView && tabVisible;

    const draw = (nowTs = 0) => {
      if (shouldAnimate && minFrameDelta > 0 && nowTs - lastFrameTimeRef.current < minFrameDelta) {
        animRef.current = requestAnimationFrame(draw);
        return;
      }
      lastFrameTimeRef.current = nowTs;
      phaseRef.current += 0.045;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const analyser = audioEngine.getAnalyser();
      if (enabled && analyser && isPlaying) {
        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(timeData);
      } else {
        freqData.fill(6);
        timeData.fill(128);
      }

      const energyAt = (idx: number) => Math.min(1, ((freqData[idx % freqData.length] ?? 0) / 255) * sens);
      let avgEnergy = 0;
      for (let i = 0; i < 32; i++) avgEnergy += energyAt(i);
      avgEnergy = Math.min(1, avgEnergy / 32);

      if (mode === 'bars' || mode === 'spectrum') {
        const barCount = mode === 'bars' ? 32 : 48;
        const gap = mode === 'bars' ? 4 : 3;
        const barW = Math.max(2, (w - gap * (barCount - 1)) / barCount);

        for (let i = 0; i < barCount; i++) {
          const val = energyAt(i);
          const barH = Math.max(4, val * (h - 12));
          const x = i * (barW + gap);
          const y = mode === 'spectrum' ? (h - barH) / 2 : h - barH;

          const grad = ctx.createLinearGradient(0, y, 0, y + barH);
          grad.addColorStop(0, accent);
          grad.addColorStop(1, accentDeep);
          ctx.fillStyle = enabled ? grad : subtle;
          ctx.beginPath();
          ctx.roundRect(x, y, barW, barH, 3);
          ctx.fill();
        }
      } else if (mode === 'waveform') {
        ctx.strokeStyle = enabled ? accent : subtle;
        ctx.lineWidth = Math.max(2, Math.round(w / 220));
        ctx.beginPath();
        const slice = w / timeData.length;
        for (let i = 0; i < timeData.length; i++) {
          const centered = (timeData[i] - 128) / 128;
          const y = h / 2 + centered * (h * 0.44 * sens);
          if (i === 0) ctx.moveTo(0, y);
          else ctx.lineTo(i * slice, y);
        }
        ctx.stroke();
      } else if (mode === 'circular') {
        const cx = w / 2;
        const cy = h / 2;
        const radius = Math.min(w, h) * 0.25;
        const bars = 44;

        ctx.strokeStyle = subtle;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.stroke();

        for (let i = 0; i < bars; i++) {
          const angle = (i / bars) * Math.PI * 2 - Math.PI / 2;
          const amp = energyAt(i) * (Math.min(w, h) * 0.2);
          const x1 = cx + Math.cos(angle) * radius;
          const y1 = cy + Math.sin(angle) * radius;
          const x2 = cx + Math.cos(angle) * (radius + Math.max(4, amp));
          const y2 = cy + Math.sin(angle) * (radius + Math.max(4, amp));

          ctx.strokeStyle = enabled ? accent : subtle;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      } else if (mode === 'particles') {
        const speedBoost = 1 + avgEnergy * 3.2;
        for (const p of particlesRef.current) {
          if (shouldAnimate) {
            p.x += p.vx * speedBoost;
            p.y += p.vy * speedBoost;
            if (p.x < 0 || p.x > 1) p.vx *= -1;
            if (p.y < 0 || p.y > 1) p.vy *= -1;
          }
          const px = Math.max(0, Math.min(1, p.x)) * w;
          const py = Math.max(0, Math.min(1, p.y)) * h;
          const radius = p.r * (1 + avgEnergy * 1.4);
          ctx.fillStyle = enabled ? accent : subtle;
          ctx.globalAlpha = enabled ? Math.min(1, p.alpha + avgEnergy * 0.45) : 0.35;
          ctx.beginPath();
          ctx.arc(px, py, radius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else if (mode === 'neon') {
        const barCount = 36;
        const gap = 4;
        const barW = Math.max(2, (w - gap * (barCount - 1)) / barCount);
        ctx.save();
        ctx.shadowColor = accent;
        ctx.shadowBlur = enabled ? 14 : 0;
        for (let i = 0; i < barCount; i++) {
          const val = energyAt(i);
          const barH = Math.max(4, val * (h - 18));
          const x = i * (barW + gap);
          const y = h - barH - 4;
          ctx.fillStyle = enabled ? accent : subtle;
          ctx.beginPath();
          ctx.roundRect(x, y, barW, barH, 4);
          ctx.fill();
        }
        ctx.restore();
      } else if (mode === 'frequency-rings') {
        const cx = w / 2;
        const cy = h / 2;
        const maxR = Math.min(w, h) * 0.44;
        for (let ring = 0; ring < 5; ring++) {
          const bandEnergy = energyAt(ring * 8 + 2);
          const r = maxR * (0.24 + ring * 0.16) + bandEnergy * 12;
          ctx.strokeStyle = enabled ? (ring % 2 === 0 ? accent : accentDeep) : subtle;
          ctx.lineWidth = 2 + bandEnergy * 2.5;
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(6, r), 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (mode === 'dynamic-waves') {
        for (let layer = 0; layer < 3; layer++) {
          ctx.beginPath();
          ctx.strokeStyle = enabled ? (layer === 0 ? accent : layer === 1 ? accentDeep : accentSoft) : subtle;
          ctx.lineWidth = layer === 0 ? 3 : 2;
          const amp = (h * (0.18 + layer * 0.06)) * Math.max(0.18, avgEnergy);
          for (let x = 0; x <= w; x += 6) {
            const t = (x / w) * Math.PI * (3 + layer) + phaseRef.current * (1 + layer * 0.35);
            const y = h / 2 + Math.sin(t) * amp;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      } else {
        // Minimal mode
        ctx.strokeStyle = enabled ? accent : subtle;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, h / 2);
        ctx.quadraticCurveTo(w * 0.25, h / 2 - avgEnergy * (h * 0.45), w * 0.5, h / 2);
        ctx.quadraticCurveTo(w * 0.75, h / 2 + avgEnergy * (h * 0.45), w, h / 2);
        ctx.stroke();
      }

      if (shouldAnimate) {
        animRef.current = requestAnimationFrame(draw);
      }
    };

    animRef.current = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(animRef.current);
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [batterySaver, enabled, inView, isPlaying, mode, sensitivity, tabVisible, theme]);

  return (
    <canvas
      ref={canvasRef}
      width={360}
      height={110}
      data-testid="audio-visualizer-canvas"
      className={`w-full h-full block ${className}`}
    />
  );
};
