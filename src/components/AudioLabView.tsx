import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AudioWaveform,
  BatteryCharging,
  Check,
  Copy,
  Cpu,
  Download,
  Edit3,
  Headphones,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Save,
  SkipBack,
  SkipForward,
  Sliders,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { audioEngine } from '../services/audioEngine';
import { ThemeId, VisualizerMode } from '../types/media';
import { formatBytes, formatDuration } from '../utils/classifier';
import {
  AUDIO_OUTPUT_PROFILES,
  DEFAULT_EQ_PRESETS,
  EQ_FREQUENCIES,
  getEqFrequenciesForMode,
} from '../utils/eqPresets';
import { EqCurveSvg, EqualizerPanel } from './EqualizerPanel';
import { MediaArtwork } from './NeutralCover';
import { StudioExtrasPanel } from './StudioExtrasPanel';
import { VisualizerCanvas } from './VisualizerCanvas';

const VISUALIZER_MODES: { id: VisualizerMode; label: string }[] = [
  { id: 'bars', label: 'Barras' },
  { id: 'spectrum', label: 'Espectro' },
  { id: 'waveform', label: 'Waveform' },
  { id: 'circular', label: 'Circular' },
  { id: 'minimal', label: 'Minimalista' },
  { id: 'particles', label: 'Partículas' },
  { id: 'neon', label: 'Pulsação Neon' },
  { id: 'frequency-rings', label: 'Anéis Harmônicos' },
  { id: 'dynamic-waves', label: 'Ondas Dinâmicas' },
];

type AudioLabTab = 'equalizer' | 'presets' | 'dsp' | 'visualizer' | 'custom' | 'extras';

export const AudioLabView: React.FC = () => {
  const {
    theme,
    eq,
    setEqBypassAB,
    applyEqPreset,
    saveCustomPreset,
    renameCustomPreset,
    duplicateCustomPreset,
    deleteCustomPreset,
    exportEqPresetsJson,
    importEqPresetsJson,
    resetEq,
    setVisualizerMode,
    setVisualizerSensitivity,
    toggleVisualizerBatterySaver,
    setStereoBalance,
    toggleMonoAudio,
    toggleCompressor,
    setReverbLevel,
    applyAudioProfile,
    currentMedia,
    isPlaying,
    togglePlay,
    nextTrack,
    prevTrack,
    settings,
    updateSettings,
    pushToast,
    registerBackHandler,
  } = useNexus();

  const [labTab, setLabTab] = useState<AudioLabTab>('equalizer');
  const [presetName, setPresetName] = useState('');
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
  const [editingPresetName, setEditingPresetName] = useState('');
  const [peakTelemetry, setPeakTelemetry] = useState({ peakNormalized: 0, clipping: false, peakDb: -60 });
  const [fullscreenVisOpen, setFullscreenVisOpen] = useState(false);
  const importPresetsRef = useRef<HTMLInputElement>(null);

  const engineState = useMemo(() => audioEngine.getEngineState(), [isPlaying, eq]);

  const activeFreqs = getEqFrequenciesForMode(eq.eqBandMode);
  const activeGains =
    eq.eqBandMode === 31
      ? eq.bands31 ?? eq.bands
      : eq.eqBandMode === 15
      ? eq.bands15 ?? eq.bands
      : eq.bands;

  useEffect(() => {
    if (!isPlaying) {
      setPeakTelemetry({ peakNormalized: 0, clipping: false, peakDb: -60 });
      return;
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setPeakTelemetry(audioEngine.getPeakTelemetry());
      }
    }, 90);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  useEffect(() => {
    if (!fullscreenVisOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreenVisOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const unregister = registerBackHandler('audio-lab-fullscreen-vis', () => {
      setFullscreenVisOpen(false);
      return true;
    });
    return () => {
      window.removeEventListener('keydown', onKey);
      unregister();
    };
  }, [fullscreenVisOpen, registerBackHandler]);

  const handleExportPresets = () => {
    const json = exportEqPresetsJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nexus-presets-equalizador.json';
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Presets exportados em JSON.', 'success');
  };

  const handleImportPresetsFile = async (file?: File) => {
    if (!file) return;
    const txt = await file.text();
    const res = importEqPresetsJson(txt);
    if (res.imported === 0 && res.reason) {
      pushToast(res.reason, 'warning');
    }
  };

  const tabs: Array<{ id: AudioLabTab; label: string }> = [
    { id: 'equalizer', label: 'Equalizador & Curva' },
    { id: 'presets', label: `Presets & Perfis (${DEFAULT_EQ_PRESETS.length})` },
    { id: 'dsp', label: 'Efeitos DSP' },
    { id: 'visualizer', label: 'Visualizador' },
    { id: 'custom', label: `Meus Presets (${eq.customPresets.length})` },
    { id: 'extras', label: 'Sync & Diferenciais' },
  ];

  return (
    <div className="flex flex-col gap-5 nm-animate-in">
      <input
        ref={importPresetsRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => void handleImportPresetsFile(e.target.files?.[0])}
      />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--nm-text)' }}>
            Audio Lab — Estúdio DSP & Equalização
          </h1>
          <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
            Motor Web Audio API em tempo real com equalizador de 10/15/31 bandas, curva de resposta, A/B Bypass, DSP estéreo e 9 visualizadores.
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={eq.bypassAB}
          onClick={() => setEqBypassAB(!eq.bypassAB)}
          className="px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors"
          style={{
            backgroundColor: eq.bypassAB ? 'var(--nm-warning-bg)' : 'var(--nm-surface)',
            borderColor: eq.bypassAB ? 'var(--nm-warning)' : 'var(--nm-border)',
            color: eq.bypassAB ? 'var(--nm-warning)' : 'var(--nm-text)',
          }}
        >
          <Volume2 className="w-4 h-4" />
          <span>{eq.bypassAB ? 'A/B Bypass: Original (Flat)' : 'A/B Bypass: Processamento Ativo'}</span>
        </button>
      </div>

      {/* Studio Tabs */}
      <div
        role="tablist"
        aria-label="Seções do Audio Lab"
        className="flex items-center gap-2 overflow-x-auto pb-1"
      >
        {tabs.map((t) => {
          const active = labTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setLabTab(t.id)}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors shrink-0"
              style={{
                backgroundColor: active ? 'var(--nm-accent)' : 'var(--nm-surface)',
                color: active ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
                border: `1px solid ${active ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)'}`,
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: EQUALIZER & LIVE CURVE */}
      {labTab === 'equalizer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8 flex flex-col gap-4">
            <EqualizerPanel showLiveCurve />

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!presetName.trim()) return;
                saveCustomPreset(presetName);
                setPresetName('');
              }}
              className="rounded-xl border p-3.5 flex flex-wrap sm:flex-nowrap items-center gap-2"
              style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
            >
              <Sliders className="w-4 h-4 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Salvar curva atual como preset personalizado..."
                aria-label="Nome do preset personalizado"
                className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg border text-xs outline-none"
                style={{
                  backgroundColor: 'var(--nm-surface-muted)',
                  borderColor: 'var(--nm-border-subtle)',
                  color: 'var(--nm-text)',
                }}
              />
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                <Save className="w-3.5 h-3.5" />
                Salvar Preset
              </button>
            </form>
          </div>

          {/* Right Summary Card: Live Peak + Playback Dynamics + Quick Curve Stats */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            <section
              aria-label="Medidor de pico e dinâmica"
              className="rounded-xl border p-4 flex flex-col gap-3"
              style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--nm-text)' }}>
                  <Activity className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
                  Saída & Transição
                </span>
                <button
                  type="button"
                  onClick={resetEq}
                  className="text-[11px] flex items-center gap-1 hover:underline cursor-pointer"
                  style={{ color: 'var(--nm-text-secondary)' }}
                >
                  <RotateCcw className="w-3 h-3" /> Flat
                </button>
              </div>

              {/* Real Peak Meter */}
              <div className="flex flex-col gap-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span style={{ color: 'var(--nm-text-secondary)' }}>Pico em tempo real</span>
                  <span
                    className="font-mono-tabular text-[11px] font-semibold"
                    style={{ color: peakTelemetry.clipping ? 'var(--nm-error)' : 'var(--nm-text)' }}
                  >
                    {peakTelemetry.peakDb.toFixed(1)} dBFS {peakTelemetry.clipping ? 'CLIP' : ''}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--nm-slider-track)' }}>
                  <div
                    className="h-full transition-all duration-75"
                    style={{
                      width: `${Math.round(peakTelemetry.peakNormalized * 100)}%`,
                      backgroundColor: peakTelemetry.clipping ? 'var(--nm-error)' : 'var(--nm-accent-bright)',
                    }}
                  />
                </div>
              </div>

              {/* Speed */}
              <div className="pt-2 border-t flex flex-col gap-2" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                <span className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
                  Velocidade de reprodução
                </span>
                <div className="flex items-center gap-1 flex-wrap">
                  {[0.75, 1, 1.25, 1.5, 2].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => updateSettings({ playbackSpeed: spd })}
                      className="px-2.5 py-1 rounded text-[11px] font-mono-tabular cursor-pointer transition-colors"
                      style={{
                        backgroundColor: settings.playbackSpeed === spd ? 'var(--nm-accent)' : 'var(--nm-surface-muted)',
                        color: settings.playbackSpeed === spd ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
                      }}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>

              {/* Crossfade */}
              <label className="flex flex-col gap-1.5 text-xs pt-2 border-t" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                <div className="flex items-center justify-between">
                  <span style={{ color: 'var(--nm-text-secondary)' }}>Fade entre faixas</span>
                  <span className="font-mono-tabular font-semibold">{settings.crossfadeSec}s</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={6}
                  step={1}
                  value={settings.crossfadeSec}
                  aria-label="Tempo de fade entre faixas"
                  onChange={(e) => updateSettings({ crossfadeSec: Number(e.target.value) })}
                  className="nm-range w-full"
                />
              </label>

              {/* Current curve highlights */}
              <div
                className="rounded-lg p-3 text-xs grid grid-cols-2 gap-2"
                style={{ backgroundColor: 'var(--nm-surface-muted)' }}
              >
                <div>
                  <p className="text-[10px]" style={{ color: 'var(--nm-text-muted)' }}>Bandas ativas</p>
                  <p className="font-mono-tabular font-semibold">{eq.eqBandMode} Bandas</p>
                </div>
                <div>
                  <p className="text-[10px]" style={{ color: 'var(--nm-text-muted)' }}>Pré-amp</p>
                  <p className="font-mono-tabular font-semibold">
                    {eq.preampDb >= 0 ? `+${eq.preampDb.toFixed(1)}` : eq.preampDb.toFixed(1)} dB
                  </p>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: PRESETS & PROFILES WITH MINI CURVE THUMBNAILS */}
      {labTab === 'presets' && (
        <div className="flex flex-col gap-5">
          {/* Audio Output Profiles */}
          <section
            aria-label="Perfis de saída de áudio"
            className="rounded-xl border p-4 flex flex-col gap-3"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--nm-text)' }}>
                <Headphones className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
                Perfis de Saída & Calibração Rápida
              </span>
              <span className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                Ajusta EQ, Compressor e Loudness para seu dispositivo
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {AUDIO_OUTPUT_PROFILES.map((profile) => {
                const active = eq.audioProfile === profile.id;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => applyAudioProfile(profile.id)}
                    className="rounded-lg border px-3 py-2.5 text-left flex flex-col gap-1 cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--nm-accent-soft)' : 'var(--nm-surface-muted)',
                      borderColor: active ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                    }}
                  >
                    <span
                      className="text-xs font-semibold truncate"
                      style={{ color: active ? 'var(--nm-accent-bright)' : 'var(--nm-text)' }}
                    >
                      {profile.name}
                    </span>
                    <span className="text-[10px] line-clamp-2 leading-tight" style={{ color: 'var(--nm-text-secondary)' }}>
                      {profile.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Visual Presets Grid with Mini SVG Curves */}
          <section
            aria-label="Galeria visual de presets"
            className="rounded-xl border p-4 flex flex-col gap-3"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold" style={{ color: 'var(--nm-text)' }}>
                Presets Acústicos ({DEFAULT_EQ_PRESETS.length}) — Clique para aplicar
              </span>
              <span className="text-[11px]" style={{ color: 'var(--nm-text-muted)' }}>
                Pré-visualização em curva de 20 Hz a 20 kHz
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {DEFAULT_EQ_PRESETS.map((preset) => {
                const active = eq.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyEqPreset(preset.id)}
                    className="rounded-xl border p-3 text-left flex flex-col gap-2 cursor-pointer transition-all"
                    style={{
                      backgroundColor: active ? 'var(--nm-accent-soft)' : 'var(--nm-surface-muted)',
                      borderColor: active ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className="text-xs font-semibold truncate"
                        style={{ color: active ? 'var(--nm-accent-bright)' : 'var(--nm-text)' }}
                      >
                        {preset.name}
                      </span>
                      {active && <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />}
                    </div>
                    <EqCurveSvg
                      freqs={EQ_FREQUENCIES}
                      gains={preset.gains}
                      preampDb={preset.preamp}
                      height={42}
                    />
                    <div className="flex items-center justify-between text-[10px] font-mono-tabular" style={{ color: 'var(--nm-text-muted)' }}>
                      <span>Pré: {preset.preamp >= 0 ? `+${preset.preamp}` : preset.preamp} dB</span>
                      <span>Pico: {Math.max(...preset.gains) > 0 ? `+${Math.max(...preset.gains)}` : Math.max(...preset.gains)} dB</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: DSP EFFECTS & TECHNICAL TELEMETRY */}
      {labTab === 'dsp' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section
            aria-label="Efeitos DSP"
            className="rounded-xl border p-4 flex flex-col gap-4"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            <h2 className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--nm-text)' }}>
              <AudioWaveform className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
              Estágio DSP — Estéreo, Dinâmica & Espacialidade
            </h2>

            <div className="flex flex-col gap-3 text-xs">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span style={{ color: 'var(--nm-text-secondary)' }}>Balanço Estéreo (L / R)</span>
                  <button
                    type="button"
                    onClick={() => setStereoBalance(0)}
                    className="font-mono-tabular text-[11px] hover:underline cursor-pointer"
                    style={{ color: 'var(--nm-accent-bright)' }}
                    title="Centralizar balanço"
                  >
                    {eq.stereoBalance === 0
                      ? 'Centro'
                      : eq.stereoBalance < 0
                      ? `E ${Math.round(Math.abs(eq.stereoBalance) * 100)}%`
                      : `D ${Math.round(eq.stereoBalance * 100)}%`}
                  </button>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  value={eq.stereoBalance}
                  aria-label="Balanço estéreo esquerda direita"
                  onChange={(e) => setStereoBalance(Number(e.target.value))}
                  className="nm-range w-full"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span style={{ color: 'var(--nm-text-secondary)' }}>Reverb Sala Acústica</span>
                  <span className="font-mono-tabular text-[11px]" style={{ color: 'var(--nm-text)' }}>
                    {Math.round((eq.reverbLevel / 0.8) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.8}
                  step={0.05}
                  value={eq.reverbLevel}
                  aria-label="Nível de reverb acústico"
                  onChange={(e) => setReverbLevel(Number(e.target.value))}
                  className="nm-range w-full"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div
                className="rounded-lg border px-3 py-2.5 flex items-center justify-between text-xs"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <div>
                  <p className="font-medium">Áudio Mono</p>
                  <p className="text-[10px]" style={{ color: 'var(--nm-text-secondary)' }}>
                    Soma L+R para uso em 1 fone
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={eq.monoAudio}
                  aria-label="Áudio Mono"
                  onClick={toggleMonoAudio}
                  className="w-9 h-5 rounded-full p-0.5 flex items-center cursor-pointer"
                  style={{
                    backgroundColor: eq.monoAudio ? 'var(--nm-accent)' : 'var(--nm-slider-track)',
                    justifyContent: eq.monoAudio ? 'flex-end' : 'flex-start',
                  }}
                >
                  <span className="w-4 h-4 rounded-full bg-white block" />
                </button>
              </div>

              <div
                className="rounded-lg border px-3 py-2.5 flex items-center justify-between text-xs"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <div>
                  <p className="font-medium">Compressor Dinâmico</p>
                  <p className="text-[10px]" style={{ color: 'var(--nm-text-secondary)' }}>
                    Nivelador de volume anti-clipping
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={eq.compressorEnabled}
                  aria-label="Compressor Dinâmico"
                  onClick={toggleCompressor}
                  className="w-9 h-5 rounded-full p-0.5 flex items-center cursor-pointer"
                  style={{
                    backgroundColor: eq.compressorEnabled ? 'var(--nm-accent)' : 'var(--nm-slider-track)',
                    justifyContent: eq.compressorEnabled ? 'flex-end' : 'flex-start',
                  }}
                >
                  <span className="w-4 h-4 rounded-full bg-white block" />
                </button>
              </div>
            </div>
          </section>

          <section
            aria-label="Informações técnicas da mídia"
            className="rounded-xl border p-4 flex flex-col gap-3"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
          >
            <h2 className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--nm-text)' }}>
              <Cpu className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
              Informações Técnicas & Estado do Motor
            </h2>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>Motor Web Audio</p>
                <p className="font-mono-tabular font-semibold" style={{ color: 'var(--nm-text)' }}>
                  {engineState.active ? `Ativo (${engineState.state})` : 'Em espera'}
                </p>
              </div>
              <div>
                <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>Formato</p>
                <p className="font-mono-tabular font-semibold" style={{ color: 'var(--nm-text)' }}>
                  {currentMedia?.technical.format ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>Codec / Assinatura</p>
                <p className="font-mono-tabular font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                  {currentMedia?.technical.codec ?? currentMedia?.technical.signatureDetected ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>Bitrate</p>
                <p className="font-mono-tabular font-semibold" style={{ color: 'var(--nm-text)' }}>
                  {currentMedia?.technical.bitrate ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>Sample Rate / Ch</p>
                <p className="font-mono-tabular font-semibold" style={{ color: 'var(--nm-text)' }}>
                  {currentMedia?.technical.sampleRate
                    ? `${currentMedia.technical.sampleRate} Hz${currentMedia.technical.channels ? ` · ${currentMedia.technical.channels}ch` : ''}`
                    : engineState.sampleRate
                    ? `${engineState.sampleRate} Hz`
                    : '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>Duração / Tamanho</p>
                <p className="font-mono-tabular font-semibold" style={{ color: 'var(--nm-text)' }}>
                  {currentMedia
                    ? `${formatDuration(currentMedia.durationSec)} · ${formatBytes(currentMedia.sizeBytes)}`
                    : '—'}
                </p>
              </div>
            </div>

            <div className="pt-2 border-t" style={{ borderColor: 'var(--nm-border-subtle)' }}>
              <EqCurveSvg
                freqs={activeFreqs}
                gains={activeGains}
                preampDb={eq.preampDb}
                bassBoost={eq.bassBoost}
                loudness={eq.loudness}
                bypassed={!eq.enabled || eq.bypassAB}
                height={76}
              />
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: VISUALIZER STUDIO */}
      {labTab === 'visualizer' && (
        <section
          aria-label="Visualizador em tempo real"
          className="rounded-xl border p-4 flex flex-col gap-3"
          style={{
            backgroundColor: 'var(--nm-surface)',
            borderColor: 'var(--nm-border)',
            boxShadow: 'var(--nm-shadow-sm)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--nm-text)' }}>
              <Activity className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
              Visualizador de Áudio Real ({VISUALIZER_MODES.length} modos)
            </span>

            <button
              type="button"
              onClick={() => setFullscreenVisOpen(true)}
              className="px-2.5 py-1 rounded-md border text-[11px] font-medium flex items-center gap-1 cursor-pointer"
              style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
            >
              <Maximize2 className="w-3 h-3" />
              Tela Cheia
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {VISUALIZER_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setVisualizerMode(m.id)}
                className="px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors"
                style={{
                  backgroundColor: eq.visualizerMode === m.id ? 'var(--nm-accent)' : 'var(--nm-surface-muted)',
                  color: eq.visualizerMode === m.id ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
                }}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div
            className="h-56 rounded-lg border p-2"
            style={{ backgroundColor: 'var(--nm-bg)', borderColor: 'var(--nm-border-subtle)' }}
          >
            <VisualizerCanvas
              mode={eq.visualizerMode}
              isPlaying={isPlaying}
              enabled={eq.visualizerEnabled}
              theme={theme}
              sensitivity={eq.visualizerSensitivity}
              batterySaver={eq.visualizerBatterySaver}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs pt-0.5">
            <label className="flex items-center gap-2">
              <span className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                Sensibilidade ({eq.visualizerSensitivity.toFixed(1)}x)
              </span>
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.1}
                value={eq.visualizerSensitivity}
                aria-label="Sensibilidade do visualizador"
                onChange={(e) => setVisualizerSensitivity(Number(e.target.value))}
                className="nm-range w-28"
              />
            </label>

            <button
              type="button"
              role="switch"
              aria-checked={eq.visualizerBatterySaver}
              onClick={toggleVisualizerBatterySaver}
              className="px-2.5 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: eq.visualizerBatterySaver ? 'var(--nm-accent-soft)' : 'var(--nm-surface-muted)',
                borderColor: eq.visualizerBatterySaver ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                color: eq.visualizerBatterySaver ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)',
              }}
            >
              <BatteryCharging className="w-3.5 h-3.5" />
              Modo Economia (~24 fps)
            </button>
          </div>
        </section>
      )}

      {/* TAB 5: CUSTOM PRESET MANAGER (CREATE, RENAME, DUPLICATE, DELETE, IMPORT/EXPORT) */}
      {labTab === 'custom' && (
        <div className="flex flex-col gap-4">
          <div
            className="rounded-xl border p-4 flex flex-col gap-3"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold" style={{ color: 'var(--nm-text)' }}>
                  Gerenciador de Presets Personalizados
                </h2>
                <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
                  Crie, renomeie, duplique ou exporte suas curvas de equalização em JSON.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => importPresetsRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                >
                  <Upload className="w-3.5 h-3.5" /> Importar JSON
                </button>
                {eq.customPresets.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportPresets}
                    className="px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                  >
                    <Download className="w-3.5 h-3.5" /> Exportar JSON
                  </button>
                )}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!presetName.trim()) return;
                saveCustomPreset(presetName);
                setPresetName('');
              }}
              className="flex flex-wrap sm:flex-nowrap items-center gap-2"
            >
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Nome para salvar a equalização atual..."
                aria-label="Nome do novo preset personalizado"
                className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border text-xs outline-none"
                style={{
                  backgroundColor: 'var(--nm-surface-muted)',
                  borderColor: 'var(--nm-border-subtle)',
                  color: 'var(--nm-text)',
                }}
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                <Save className="w-3.5 h-3.5" /> Salvar Curva Atual
              </button>
            </form>
          </div>

          {eq.customPresets.length === 0 ? (
            <div
              className="rounded-xl border p-8 text-center text-xs"
              style={{
                backgroundColor: 'var(--nm-surface)',
                borderColor: 'var(--nm-border-subtle)',
                color: 'var(--nm-text-muted)',
              }}
            >
              Você ainda não salvou presets personalizados. Ajuste as bandas na aba Equalizador e salve acima ou importe um arquivo JSON.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {eq.customPresets.map((preset) => {
                const active = eq.presetId === preset.id;
                const isEditing = editingPresetId === preset.id;
                return (
                  <div
                    key={preset.id}
                    className="rounded-xl border p-3.5 flex flex-col gap-2.5"
                    style={{
                      backgroundColor: active ? 'var(--nm-accent-soft)' : 'var(--nm-surface)',
                      borderColor: active ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      {isEditing ? (
                        <form
                          className="flex-1 flex items-center gap-1.5"
                          onSubmit={(e) => {
                            e.preventDefault();
                            renameCustomPreset(preset.id, editingPresetName);
                            setEditingPresetId(null);
                          }}
                        >
                          <input
                            type="text"
                            autoFocus
                            value={editingPresetName}
                            onChange={(e) => setEditingPresetName(e.target.value)}
                            className="flex-1 min-w-0 px-2 py-1 rounded border text-xs outline-none"
                            style={{
                              backgroundColor: 'var(--nm-surface-muted)',
                              borderColor: 'var(--nm-border)',
                              color: 'var(--nm-text)',
                            }}
                          />
                          <button
                            type="submit"
                            className="px-2 py-1 rounded text-[11px] font-semibold cursor-pointer"
                            style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                          >
                            OK
                          </button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => applyEqPreset(preset.id)}
                          className="flex-1 text-left font-semibold text-xs truncate cursor-pointer"
                          style={{ color: active ? 'var(--nm-accent-bright)' : 'var(--nm-text)' }}
                        >
                          {preset.name}
                        </button>
                      )}

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          title="Renomear preset"
                          aria-label={`Renomear ${preset.name}`}
                          onClick={() => {
                            setEditingPresetId(preset.id);
                            setEditingPresetName(preset.name);
                          }}
                          className="p-1.5 rounded hover:opacity-80 cursor-pointer"
                          style={{ backgroundColor: 'var(--nm-surface-muted)', color: 'var(--nm-text-secondary)' }}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Duplicar preset"
                          aria-label={`Duplicar ${preset.name}`}
                          onClick={() => duplicateCustomPreset(preset.id)}
                          className="p-1.5 rounded hover:opacity-80 cursor-pointer"
                          style={{ backgroundColor: 'var(--nm-surface-muted)', color: 'var(--nm-text-secondary)' }}
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Excluir preset"
                          aria-label={`Excluir ${preset.name}`}
                          onClick={() => deleteCustomPreset(preset.id)}
                          className="p-1.5 rounded hover:opacity-80 cursor-pointer"
                          style={{ backgroundColor: 'var(--nm-error-bg)', color: 'var(--nm-error)' }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => applyEqPreset(preset.id)}
                      className="cursor-pointer text-left"
                    >
                      <EqCurveSvg freqs={EQ_FREQUENCIES} gains={preset.gains} preampDb={preset.preamp} height={44} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 6: SYNC ROOM, A/B COMPARATOR & WAKE ALARM */}
      {labTab === 'extras' && <StudioExtrasPanel />}

      {/* Fullscreen Visualizer Stage Modal */}
      {fullscreenVisOpen && (
        <AudioLabFullscreenStage
          currentMedia={currentMedia}
          eqMode={eq.visualizerMode}
          isPlaying={isPlaying}
          theme={theme}
          sensitivity={eq.visualizerSensitivity}
          batterySaver={eq.visualizerBatterySaver}
          onChangeMode={setVisualizerMode}
          onPrev={() => void prevTrack()}
          onTogglePlay={() => void togglePlay()}
          onNext={() => void nextTrack()}
          onClose={() => setFullscreenVisOpen(false)}
        />
      )}
    </div>
  );
};

interface AudioLabFullscreenStageProps {
  currentMedia: ReturnType<typeof useNexus>['currentMedia'];
  eqMode: VisualizerMode;
  isPlaying: boolean;
  theme: ThemeId;
  sensitivity: number;
  batterySaver: boolean;
  onChangeMode: (mode: VisualizerMode) => void;
  onPrev: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onClose: () => void;
}

const AudioLabFullscreenStage: React.FC<AudioLabFullscreenStageProps> = ({
  currentMedia,
  eqMode,
  isPlaying,
  theme,
  sensitivity,
  batterySaver,
  onChangeMode,
  onPrev,
  onTogglePlay,
  onNext,
  onClose,
}) => {
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const [zenAmbient, setZenAmbient] = React.useState(false);

  const toggleNativeFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else if (typeof el.requestFullscreen === 'function') {
      void el.requestFullscreen().catch(() => {});
    }
  };

  return (
    <div
      ref={stageRef}
      role="dialog"
      aria-modal="true"
      aria-label="Visualizador em Tela Cheia"
      className="fixed inset-0 z-50 flex flex-col justify-between p-6 nm-animate-in"
      style={{ backgroundColor: '#070609', color: '#ECE5E5' }}
    >
      <div
        className={`flex items-center justify-between gap-3 transition-opacity duration-300 ${
          zenAmbient ? 'opacity-20 hover:opacity-100 focus-within:opacity-100' : 'opacity-100'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <MediaArtwork
            src={currentMedia?.coverUrl}
            alt={currentMedia?.title || 'Capa'}
            kind={currentMedia?.category ?? 'music'}
            className="w-11 h-11 rounded-lg object-cover border border-white/15 shrink-0"
            iconSize={18}
          />
          <div className="min-w-0">
            <p className="font-display text-lg font-bold truncate">
              {currentMedia?.title ?? 'Visualizador NEXUS MEDIA'}
            </p>
            <p className="text-xs text-white/65 truncate">{currentMedia?.artist ?? 'Audio Lab'}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setZenAmbient((z) => !z)}
            className="px-2.5 py-1.5 rounded-lg border border-white/20 bg-black/60 text-xs text-white cursor-pointer"
            style={{ borderColor: zenAmbient ? 'var(--nm-accent-bright)' : undefined }}
          >
            {zenAmbient ? 'HUD Normal' : 'Ambiente Zen'}
          </button>
          <button
            type="button"
            onClick={toggleNativeFullscreen}
            className="px-2.5 py-1.5 rounded-lg border border-white/20 bg-black/60 text-xs text-white cursor-pointer"
          >
            Tela Cheia Nativa
          </button>
          <select
            aria-label="Modo do visualizador"
            value={eqMode}
            onChange={(e) => onChangeMode(e.target.value as VisualizerMode)}
            className="px-2.5 py-1.5 rounded-lg border border-white/20 bg-black/60 text-xs text-white outline-none"
          >
            {VISUALIZER_MODES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label="Fechar visualizador em tela cheia"
            onClick={() => {
              if (document.fullscreenElement) {
                void document.exitFullscreen().catch(() => {});
              }
              onClose();
            }}
            className="min-w-[40px] min-h-[40px] rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 my-4 rounded-2xl border border-white/10 p-3 bg-black/40">
        <VisualizerCanvas
          mode={eqMode}
          isPlaying={isPlaying}
          enabled
          theme={theme}
          sensitivity={sensitivity}
          batterySaver={batterySaver}
        />
      </div>

      <div
        className={`flex items-center justify-center gap-4 transition-opacity duration-300 ${
          zenAmbient ? 'opacity-15 hover:opacity-100 focus-within:opacity-100' : 'opacity-100'
        }`}
      >
        <button
          type="button"
          aria-label="Faixa anterior"
          onClick={onPrev}
          className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
        >
          <SkipBack className="w-5 h-5" fill="currentColor" />
        </button>
        <button
          type="button"
          aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
          onClick={onTogglePlay}
          className="w-14 h-14 rounded-full flex items-center justify-center cursor-pointer shadow-xl"
          style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
        >
          {isPlaying ? <Pause className="w-6 h-6" fill="currentColor" /> : <Play className="w-6 h-6 ml-0.5" fill="currentColor" />}
        </button>
        <button
          type="button"
          aria-label="Próxima faixa"
          onClick={onNext}
          className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
        >
          <SkipForward className="w-5 h-5" fill="currentColor" />
        </button>
      </div>
    </div>
  );
};
