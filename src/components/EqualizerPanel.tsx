import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Link2, Maximize2, RotateCcw, Save, X } from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { audioEngine } from '../services/audioEngine';
import { EqBandMode } from '../types/media';
import {
  AUDIO_OUTPUT_PROFILES,
  computeAutoPreampDb,
  DEFAULT_EQ_PRESETS,
  formatEqFreqLabel,
  getEqFrequenciesForMode,
} from '../utils/eqPresets';
import { computeEqFrequencyCurvePoints } from '../utils/metadataHelpers';

interface EqualizerPanelProps {
  compact?: boolean;
  onExpand?: () => void;
  showLiveCurve?: boolean;
}

const BAND_MODES: EqBandMode[] = [10, 15, 31];

export const EqCurveSvg: React.FC<{
  freqs: readonly number[];
  gains: readonly number[];
  preampDb?: number;
  bassBoost?: boolean;
  loudness?: boolean;
  bypassed?: boolean;
  height?: number;
  className?: string;
}> = ({
  freqs,
  gains,
  preampDb = 0,
  bassBoost = false,
  loudness = false,
  bypassed = false,
  height = 72,
  className = '',
}) => {
  const { linePath, areaPath } = useMemo(() => {
    const effectiveGains = bypassed ? gains.map(() => 0) : gains;
    const pts = computeEqFrequencyCurvePoints(
      freqs,
      effectiveGains,
      bypassed ? 0 : preampDb,
      bypassed ? false : bassBoost,
      bypassed ? false : loudness,
      44
    );
    const w = 320;
    const h = 80;
    const coords = pts.map((pt, idx) => {
      const x = (idx / Math.max(1, pts.length - 1)) * w;
      const y = h / 2 - (pt.db / 16) * (h * 0.42);
      return { x: Number(x.toFixed(1)), y: Number(Math.max(4, Math.min(h - 4, y)).toFixed(1)) };
    });
    const line = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x} ${c.y}`)
      .join(' ');
    const area = `${line} L ${w} ${h / 2} L 0 ${h / 2} Z`;
    return { linePath: line, areaPath: area };
  }, [freqs, gains, preampDb, bassBoost, loudness, bypassed]);

  return (
    <svg
      viewBox="0 0 320 80"
      preserveAspectRatio="none"
      style={{ height: `${height}px` }}
      className={`w-full block ${className}`}
      aria-hidden="true"
    >
      <line x1="0" y1="40" x2="320" y2="40" stroke="var(--nm-border-subtle)" strokeWidth="1" strokeDasharray="3 3" />
      <line x1="0" y1="20" x2="320" y2="20" stroke="var(--nm-border-subtle)" strokeWidth="0.6" opacity="0.5" />
      <line x1="0" y1="60" x2="320" y2="60" stroke="var(--nm-border-subtle)" strokeWidth="0.6" opacity="0.5" />
      <path d={areaPath} fill="var(--nm-accent-soft)" />
      <path
        d={linePath}
        fill="none"
        stroke={bypassed ? 'var(--nm-text-muted)' : 'var(--nm-accent-bright)'}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const EqualizerPanel: React.FC<EqualizerPanelProps> = ({
  compact = false,
  onExpand,
  showLiveCurve = true,
}) => {
  const {
    theme,
    currentMedia,
    eq,
    setEqEnabled,
    setEqBandMode,
    setEqBand,
    setEqPreamp,
    applyEqPreset,
    saveCustomPreset,
    resetEq,
    toggleBassBoost,
    toggleVisualizer,
    toggleLoudness,
    toggleLimiter,
    toggleAutoPreamp,
    setTrackEqPreset,
    setAlbumEqPreset,
    setThemeEqPreset,
    pushToast,
  } = useNexus();

  const [saveOpen, setSaveOpen] = useState(false);
  const [presetDraftName, setPresetDraftName] = useState('');
  const curveCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const allPresets = [...DEFAULT_EQ_PRESETS, ...eq.customPresets];
  const activeProfile = AUDIO_OUTPUT_PROFILES.find((p) => p.id === eq.audioProfile);
  const mode: EqBandMode = compact ? 10 : eq.eqBandMode;
  const freqs = getEqFrequenciesForMode(mode);
  const activeGains =
    mode === 31
      ? eq.bands31 ?? eq.bands
      : mode === 15
      ? eq.bands15 ?? eq.bands
      : eq.bands;

  const autoPreampOffset = eq.autoPreamp ? computeAutoPreampDb(activeGains, eq.bassBoost, eq.loudness) : 0;
  const effectivePreamp = Math.max(-18, Math.min(12, eq.preampDb + autoPreampOffset));

  useEffect(() => {
    if (!showLiveCurve) return;
    const canvas = curveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = canvas.clientWidth || 320;
    const height = compact ? 52 : 76;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const styles = getComputedStyle(document.documentElement);
    const accentColor = styles.getPropertyValue('--nm-accent-bright').trim() || '#a855f7';
    const mutedColor = styles.getPropertyValue('--nm-text-muted').trim() || '#64748b';
    const gridColor = styles.getPropertyValue('--nm-border-subtle').trim() || 'rgba(255,255,255,0.12)';
    const bypassed = !eq.enabled || eq.bypassAB;

    // Grid lines (+12dB, 0dB, -12dB)
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    [0.25, 0.5, 0.75].forEach((ratio) => {
      const y = Math.round(height * ratio) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    const pts = audioEngine.computeFilterFrequencyResponse(eq, 64);
    const coords = pts.map((pt, idx) => {
      const x = (idx / Math.max(1, pts.length - 1)) * width;
      const y = height / 2 - (pt.db / 16) * (height * 0.42);
      return { x, y: Math.max(4, Math.min(height - 4, y)) };
    });

    if (coords.length > 1) {
      ctx.beginPath();
      ctx.moveTo(coords[0].x, coords[0].y);
      for (let i = 1; i < coords.length; i++) {
        ctx.lineTo(coords[i].x, coords[i].y);
      }
      ctx.strokeStyle = bypassed ? mutedColor : accentColor;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      ctx.lineTo(width, height / 2);
      ctx.lineTo(0, height / 2);
      ctx.closePath();
      ctx.globalAlpha = bypassed ? 0.08 : 0.18;
      ctx.fillStyle = bypassed ? mutedColor : accentColor;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }, [compact, eq, showLiveCurve, theme]);

  const trackLinkedPreset = currentMedia ? eq.perTrackPresets?.[currentMedia.id] ?? '' : '';
  const albumLinkedPreset = currentMedia?.album ? eq.perAlbumPresets?.[currentMedia.album] ?? '' : '';
  const themeLinkedPreset = eq.themePresetLinks?.[theme] ?? '';

  return (
    <section
      aria-label="Equalizador"
      className="rounded-xl border p-3.5 flex flex-col gap-3"
      style={{
        backgroundColor: 'var(--nm-surface)',
        borderColor: 'var(--nm-border)',
        boxShadow: 'var(--nm-shadow-sm)',
      }}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-[13px] font-semibold tracking-tight" style={{ color: 'var(--nm-text)' }}>
            Equalizador ({mode} Bandas)
          </h2>
          {!compact && activeProfile && eq.audioProfile !== 'custom' && (
            <p className="text-[10px] truncate" style={{ color: 'var(--nm-accent-bright)' }}>
              Perfil: {activeProfile.name}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {!compact && (
            <div
              role="group"
              aria-label="Quantidade de bandas do equalizador"
              className="flex items-center rounded-lg border overflow-hidden"
              style={{ borderColor: 'var(--nm-border-subtle)', backgroundColor: 'var(--nm-surface-muted)' }}
            >
              {BAND_MODES.map((m) => {
                const active = eq.eqBandMode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setEqBandMode(m)}
                    className="px-2 py-0.5 text-[10px] font-mono-tabular font-semibold cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--nm-accent)' : 'transparent',
                      color: active ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
                    }}
                  >
                    {m}B
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            role="switch"
            aria-checked={eq.enabled}
            aria-label="Ativar ou desativar equalizador"
            onClick={() => setEqEnabled(!eq.enabled)}
            className="w-9 h-5 rounded-full p-0.5 transition-colors flex items-center cursor-pointer shrink-0"
            style={{
              backgroundColor: eq.enabled ? 'var(--nm-accent)' : 'var(--nm-slider-track)',
              justifyContent: eq.enabled ? 'flex-end' : 'flex-start',
            }}
          >
            <span className="w-4 h-4 rounded-full bg-white shadow-sm block" />
          </button>
        </div>
      </div>

      {/* Preset Selector + Actions */}
      <div className="flex items-center gap-1.5">
        <select
          aria-label="Preset de equalização"
          value={eq.presetId}
          onChange={(e) => applyEqPreset(e.target.value)}
          className="flex-1 min-w-0 rounded-lg border px-2.5 py-1.5 text-xs font-medium outline-none cursor-pointer"
          style={{
            backgroundColor: 'var(--nm-surface-muted)',
            borderColor: 'var(--nm-border-subtle)',
            color: 'var(--nm-text)',
          }}
        >
          {allPresets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
          {eq.presetId === 'custom' && <option value="custom">Personalizado</option>}
        </select>

        <button
          type="button"
          onClick={() => setSaveOpen((p) => !p)}
          title="Salvar preset personalizado"
          aria-label="Salvar preset personalizado"
          aria-expanded={saveOpen}
          className="p-2 rounded-lg border transition-colors hover:opacity-80 cursor-pointer"
          style={{
            backgroundColor: saveOpen ? 'var(--nm-accent-soft)' : 'var(--nm-surface-muted)',
            borderColor: saveOpen ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
            color: saveOpen ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)',
          }}
        >
          <Save className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={resetEq}
          title="Restaurar equalizador"
          aria-label="Restaurar equalizador"
          className="p-2 rounded-lg border transition-colors hover:opacity-80 cursor-pointer"
          style={{
            backgroundColor: 'var(--nm-surface-muted)',
            borderColor: 'var(--nm-border-subtle)',
            color: 'var(--nm-text-secondary)',
          }}
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        {onExpand && (
          <button
            type="button"
            onClick={onExpand}
            title="Abrir Audio Lab"
            aria-label="Abrir Audio Lab"
            className="p-2 rounded-lg border transition-colors hover:opacity-80 cursor-pointer"
            style={{
              backgroundColor: 'var(--nm-surface-muted)',
              borderColor: 'var(--nm-border-subtle)',
              color: 'var(--nm-text-secondary)',
            }}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {saveOpen && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const clean = presetDraftName.trim() || `Meu Preset ${eq.customPresets.length + 1}`;
            saveCustomPreset(clean);
            setPresetDraftName('');
            setSaveOpen(false);
          }}
          className="flex items-center gap-1.5"
        >
          <input
            type="text"
            value={presetDraftName}
            onChange={(e) => setPresetDraftName(e.target.value)}
            placeholder="Nome do preset personalizado..."
            aria-label="Nome do novo preset"
            autoFocus
            className="flex-1 min-w-0 rounded-lg border px-2.5 py-1.5 text-xs outline-none"
            style={{
              backgroundColor: 'var(--nm-surface-muted)',
              borderColor: 'var(--nm-border-subtle)',
              color: 'var(--nm-text)',
            }}
          />
          <button
            type="submit"
            aria-label="Confirmar preset"
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
            style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
          >
            <Check className="w-3.5 h-3.5" />
            Salvar
          </button>
          <button
            type="button"
            aria-label="Cancelar"
            onClick={() => setSaveOpen(false)}
            className="p-1.5 rounded-lg border cursor-pointer shrink-0"
            style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </form>
      )}

      {/* Real Web Audio Filter Frequency-Response Curve */}
      {showLiveCurve && (
        <div
          className="rounded-lg border px-2.5 py-1.5 flex flex-col gap-1"
          style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
          data-testid="eq-live-curve"
        >
          <div className="flex items-center justify-between gap-2 text-[10px] whitespace-nowrap">
            <span className="font-semibold truncate" style={{ color: 'var(--nm-text-secondary)' }}>
              Resposta Biquad ({eq.bypassAB ? 'Bypass' : eq.enabled ? 'Ativa' : 'Desligada'})
            </span>
            <span className="font-mono-tabular shrink-0" style={{ color: 'var(--nm-text-muted)' }}>
              20Hz–20kHz
            </span>
          </div>
          <canvas
            ref={curveCanvasRef}
            data-testid="eq-live-canvas"
            style={{ height: compact ? '52px' : '76px' }}
            className="w-full block"
            aria-hidden="true"
          />
        </div>
      )}

      {/* Vertical Frequency Sliders (10, 15, or 31 bands) */}
      <div className="flex flex-col gap-1">
        {mode > 10 && (
          <p className="text-[10px] sm:hidden" style={{ color: 'var(--nm-text-muted)' }}>
            Deslize horizontalmente para ajustar todas as {mode} bandas
          </p>
        )}
        <div
          className={`w-full overflow-x-auto snap-x snap-mandatory touch-pan-x pb-1.5 transition-opacity ${
            !eq.enabled ? 'opacity-45' : ''
          }`}
          role="group"
          aria-label="Bandas de frequência"
        >
          <div
            className="grid gap-1.5 items-end pt-1"
            style={{
              gridTemplateColumns: `repeat(${freqs.length}, minmax(${mode === 31 ? '28px' : mode === 15 ? '32px' : '0px'}, 1fr))`,
              minWidth: mode === 31 ? '880px' : mode === 15 ? '500px' : undefined,
            }}
          >
            {freqs.map((freq, idx) => {
              const val = activeGains[idx] ?? 0;
              const shortLabel = formatEqFreqLabel(freq);
              const unit = freq >= 1000 ? 'kHz' : 'Hz';
              const numPart = freq >= 1000 ? shortLabel.replace('k', '') : shortLabel;
              return (
                <div key={freq} className="flex flex-col items-center gap-1 snap-start">
                  <span
                    className="text-[9px] font-mono-tabular select-none"
                    style={{ color: val !== 0 ? 'var(--nm-accent-bright)' : 'var(--nm-text-muted)' }}
                  >
                    {val > 0 ? `+${val}` : val}
                  </span>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={val}
                    aria-label={`Frequência ${shortLabel} ${unit}`}
                    onChange={(e) => setEqBand(idx, Number(e.target.value))}
                    className="nm-eq-slider"
                    style={{ height: compact ? '88px' : '116px' }}
                  />
                  <span
                    className="text-[9px] leading-tight text-center font-mono-tabular select-none"
                    style={{ color: 'var(--nm-text-secondary)' }}
                  >
                    {numPart}
                    <br />
                    {unit}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Preamp Slider */}
      <div className="flex flex-col gap-1.5 pt-2 border-t" style={{ borderColor: 'var(--nm-border-subtle)' }}>
        <div className="flex items-center justify-between text-[11px]">
          <span style={{ color: 'var(--nm-text-secondary)' }}>
            Pré-amplificação {eq.autoPreamp ? `(Auto ${autoPreampOffset.toFixed(1)} dB)` : ''}
          </span>
          <span className="font-mono-tabular font-medium" style={{ color: 'var(--nm-text)' }}>
            {effectivePreamp >= 0 ? `+${effectivePreamp.toFixed(1)}` : effectivePreamp.toFixed(1)} dB
          </span>
        </div>
        <input
          type="range"
          min={-12}
          max={12}
          step={0.5}
          value={eq.preampDb}
          aria-label="Pré-amplificação"
          onChange={(e) => setEqPreamp(Number(e.target.value))}
          className="nm-range w-full"
        />
      </div>

      {/* Toggle Switches: Auto Preamp, Bass Boost, Visualizer, Loudness, Limiter */}
      <div className="flex flex-col gap-2 pt-1">
        {[
          { label: 'Pré-amp Automático', checked: Boolean(eq.autoPreamp), onToggle: toggleAutoPreamp },
          { label: 'Bass Boost', checked: eq.bassBoost, onToggle: toggleBassBoost },
          { label: 'Visualizer', checked: eq.visualizerEnabled, onToggle: toggleVisualizer },
          { label: 'Loudness', checked: eq.loudness, onToggle: toggleLoudness },
          { label: 'Limiter Anti-Clipping', checked: eq.limiterEnabled, onToggle: toggleLimiter },
        ].map((row) => (
          <div key={row.label} className="flex items-center justify-between text-xs">
            <span style={{ color: 'var(--nm-text-secondary)' }}>{row.label}</span>
            <button
              type="button"
              role="switch"
              aria-checked={row.checked}
              aria-label={row.label}
              onClick={row.onToggle}
              className="w-8 h-4 rounded-full p-0.5 transition-colors flex items-center cursor-pointer"
              style={{
                backgroundColor: row.checked ? 'var(--nm-accent)' : 'var(--nm-slider-track)',
                justifyContent: row.checked ? 'flex-end' : 'flex-start',
              }}
            >
              <span className="w-3 h-3 rounded-full bg-white shadow-xs block" />
            </button>
          </div>
        ))}
      </div>

      {/* Per-Track / Per-Album / Per-Theme Preset Links (Full View) */}
      {!compact && (
        <div
          className="pt-2.5 border-t flex flex-col gap-2 text-xs"
          style={{ borderColor: 'var(--nm-border-subtle)' }}
        >
          <span className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--nm-text)' }}>
            <Link2 className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
            Vínculos Automáticos de Preset
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
            <label className="flex flex-col gap-1">
              <span className="truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                Faixa ({currentMedia?.title || 'Nenhuma'})
              </span>
              <select
                disabled={!currentMedia || eq.presetId === 'custom'}
                value={trackLinkedPreset}
                onChange={(e) => {
                  if (!currentMedia) return;
                  const val = e.target.value || null;
                  setTrackEqPreset(currentMedia.id, val);
                  pushToast(val ? 'Preset vinculado a esta faixa.' : 'Vínculo da faixa removido.', 'info');
                }}
                className="px-2 py-1 rounded-lg border outline-none disabled:opacity-50"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <option value="">Sem vínculo específico</option>
                {allPresets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                Álbum ({currentMedia?.album || 'Nenhum'})
              </span>
              <select
                disabled={!currentMedia?.album}
                value={albumLinkedPreset}
                onChange={(e) => {
                  if (!currentMedia?.album) return;
                  const val = e.target.value || null;
                  setAlbumEqPreset(currentMedia.album, val);
                  pushToast(val ? 'Preset vinculado a este álbum.' : 'Vínculo do álbum removido.', 'info');
                }}
                className="px-2 py-1 rounded-lg border outline-none disabled:opacity-50"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <option value="">Sem vínculo de álbum</option>
                {allPresets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                Tema ativo ({theme})
              </span>
              <select
                value={themeLinkedPreset}
                onChange={(e) => {
                  const val = e.target.value || null;
                  setThemeEqPreset(theme, val);
                  pushToast(val ? 'Preset vinculado a este tema.' : 'Vínculo do tema removido.', 'info');
                }}
                className="px-2 py-1 rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <option value="">Sem vínculo de tema</option>
                {allPresets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}
    </section>
  );
};
