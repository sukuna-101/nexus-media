import { useCallback } from 'react';
import { storageDb } from '../services/storageDb';
import { AppSettings, AudioProfileId, EqBandMode, EqPreset, EqState, VisualizerMode } from '../types/media';
import {
  AUDIO_OUTPUT_PROFILES,
  DEFAULT_EQ_PRESETS,
  EQ_FREQUENCIES,
  getEqFrequenciesForMode,
  interpolateEqBands,
} from '../utils/eqPresets';

export function useEqualizerState(opts: {
  eq: EqState;
  setEq: React.Dispatch<React.SetStateAction<EqState>>;
  setSettings: React.Dispatch<React.SetStateAction<AppSettings>>;
  pushToast: (text: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
}) {
  const { eq, setEq, setSettings, pushToast } = opts;

  const markEqUsed = useCallback(() => {
    setSettings((prev) => {
      if (prev.onboardingEqChecked) return prev;
      const updated = { ...prev, onboardingEqChecked: true };
      storageDb.saveSettings(updated);
      return updated;
    });
  }, [setSettings]);

  const setEqEnabled = useCallback(
    (enabled: boolean) => {
      setEq((prev) => ({ ...prev, enabled }));
      markEqUsed();
    },
    [markEqUsed, setEq]
  );

  const setEqBypassAB = useCallback((bypassAB: boolean) => setEq((prev) => ({ ...prev, bypassAB })), [setEq]);

  const setEqBandMode = useCallback(
    (mode: EqBandMode) => {
      setEq((prev) => {
        const prevMode = prev.eqBandMode || 10;
        if (prevMode === mode) return prev;
        const srcFreqs = getEqFrequenciesForMode(prevMode);
        const srcGains =
          prevMode === 31 && prev.bands31?.length === 31
            ? prev.bands31
            : prevMode === 15 && prev.bands15?.length === 15
            ? prev.bands15
            : prev.bands;
        const dstFreqs = getEqFrequenciesForMode(mode);
        const mapped = interpolateEqBands(srcGains, srcFreqs, dstFreqs);
        return {
          ...prev,
          eqBandMode: mode,
          bands15: mode === 15 ? mapped : prev.bands15,
          bands31: mode === 31 ? mapped : prev.bands31,
          bands: mode === 10 ? mapped : prev.bands,
        };
      });
      markEqUsed();
    },
    [markEqUsed, setEq]
  );

  const setEqBand = useCallback(
    (index: number, db: number) => {
      const clamped = Math.max(-12, Math.min(12, db));
      setEq((prev) => {
        const mode = prev.eqBandMode || 10;
        if (mode === 15) {
          const base =
            prev.bands15?.length === 15
              ? [...prev.bands15]
              : interpolateEqBands(prev.bands, EQ_FREQUENCIES, getEqFrequenciesForMode(15));
          base[index] = clamped;
          return { ...prev, bands15: base, presetId: 'custom', bypassAB: false };
        }
        if (mode === 31) {
          const base =
            prev.bands31?.length === 31
              ? [...prev.bands31]
              : interpolateEqBands(prev.bands, EQ_FREQUENCIES, getEqFrequenciesForMode(31));
          base[index] = clamped;
          return { ...prev, bands31: base, presetId: 'custom', bypassAB: false };
        }
        const nextBands = [...prev.bands];
        nextBands[index] = clamped;
        return { ...prev, bands: nextBands, presetId: 'custom', bypassAB: false };
      });
      markEqUsed();
    },
    [markEqUsed, setEq]
  );

  const setEqPreamp = useCallback(
    (db: number) => {
      setEq((prev) => ({ ...prev, preampDb: Math.max(-12, Math.min(12, db)), bypassAB: false }));
      markEqUsed();
    },
    [markEqUsed, setEq]
  );

  const applyEqPreset = useCallback(
    (presetId: string) => {
      setEq((prev) => {
        const all = [...DEFAULT_EQ_PRESETS, ...prev.customPresets];
        const found = all.find((p) => p.id === presetId);
        if (!found) return prev;
        return {
          ...prev,
          presetId: found.id,
          bands: [...found.gains],
          bands15: interpolateEqBands(found.gains, EQ_FREQUENCIES, getEqFrequenciesForMode(15)),
          bands31: interpolateEqBands(found.gains, EQ_FREQUENCIES, getEqFrequenciesForMode(31)),
          preampDb: found.preamp,
          bypassAB: false,
        };
      });
      markEqUsed();
    },
    [markEqUsed, setEq]
  );

  const saveCustomPreset = useCallback(
    (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      setEq((prev) => {
        const preset: EqPreset = {
          id: `custom-${Date.now()}`,
          name: clean,
          gains: [...prev.bands],
          preamp: prev.preampDb,
        };
        return { ...prev, presetId: preset.id, customPresets: [...prev.customPresets, preset] };
      });
      pushToast(`Preset "${clean}" salvo localmente.`, 'success');
    },
    [pushToast, setEq]
  );

  const renameCustomPreset = useCallback(
    (id: string, name: string) => {
      const clean = name.trim();
      if (!clean) return;
      setEq((prev) => ({
        ...prev,
        customPresets: prev.customPresets.map((p) => (p.id === id ? { ...p, name: clean } : p)),
      }));
      pushToast(`Preset renomeado para "${clean}".`, 'success');
    },
    [pushToast, setEq]
  );

  const duplicateCustomPreset = useCallback(
    (id: string): EqPreset | null => {
      const source = [...DEFAULT_EQ_PRESETS, ...eq.customPresets].find((p) => p.id === id);
      if (!source) return null;
      const copy: EqPreset = {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: `${source.name} (Cópia)`,
        gains: [...source.gains],
        preamp: source.preamp,
      };
      setEq((prev) => ({
        ...prev,
        presetId: copy.id,
        customPresets: [...prev.customPresets, copy],
      }));
      pushToast(`Preset "${copy.name}" criado.`, 'success');
      return copy;
    },
    [eq.customPresets, pushToast, setEq]
  );

  const deleteCustomPreset = useCallback(
    (id: string) => {
      setEq((prev) => ({
        ...prev,
        presetId: prev.presetId === id ? 'normal' : prev.presetId,
        customPresets: prev.customPresets.filter((p) => p.id !== id),
      }));
      pushToast('Preset personalizado removido.', 'info');
    },
    [pushToast, setEq]
  );

  const exportEqPresetsJson = useCallback(() => {
    return JSON.stringify(
      {
        nexusAudioPresetsVersion: 1,
        exportedAt: new Date().toISOString(),
        presets: eq.customPresets,
      },
      null,
      2
    );
  }, [eq.customPresets]);

  const importEqPresetsJson = useCallback(
    (rawJson: string): { imported: number; reason?: string } => {
      try {
        const parsed = JSON.parse(rawJson);
        const list: unknown[] = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.presets)
          ? parsed.presets
          : parsed && typeof parsed === 'object'
          ? [parsed]
          : [];
        const valid: EqPreset[] = [];
        for (const item of list) {
          if (!item || typeof item !== 'object') continue;
          const obj = item as Record<string, unknown>;
          const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 50) : '';
          const gains = Array.isArray(obj.gains)
            ? obj.gains.slice(0, 10).map((g) => Math.max(-12, Math.min(12, Number(g) || 0)))
            : [];
          if (!name || gains.length < 10) continue;
          const preamp = Math.max(-12, Math.min(12, Number(obj.preamp) || 0));
          valid.push({
            id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name,
            gains,
            preamp,
          });
        }
        if (valid.length === 0) {
          return { imported: 0, reason: 'Nenhum preset válido encontrado no JSON.' };
        }
        setEq((prev) => ({
          ...prev,
          customPresets: [...prev.customPresets, ...valid],
          presetId: valid[0].id,
          bands: [...valid[0].gains],
          preampDb: valid[0].preamp,
        }));
        pushToast(`${valid.length} preset(s) de áudio importado(s).`, 'success');
        return { imported: valid.length };
      } catch {
        return { imported: 0, reason: 'Arquivo JSON inválido.' };
      }
    },
    [pushToast, setEq]
  );

  const resetEq = useCallback(() => {
    setEq((prev) => ({
      ...prev,
      presetId: 'normal',
      bypassAB: false,
      bands: Array(10).fill(0),
      bands15: Array(15).fill(0),
      bands31: Array(31).fill(0),
      preampDb: 0,
      bassBoost: false,
      loudness: false,
      limiterEnabled: true,
      stereoBalance: 0,
      monoAudio: false,
      compressorEnabled: false,
      reverbLevel: 0,
      audioProfile: 'custom',
    }));
  }, [setEq]);

  const toggleBassBoost = useCallback(
    () => setEq((prev) => ({ ...prev, bassBoost: !prev.bassBoost, bypassAB: false })),
    [setEq]
  );
  const toggleVisualizer = useCallback(
    () => setEq((prev) => ({ ...prev, visualizerEnabled: !prev.visualizerEnabled })),
    [setEq]
  );
  const toggleLoudness = useCallback(
    () => setEq((prev) => ({ ...prev, loudness: !prev.loudness, bypassAB: false })),
    [setEq]
  );
  const toggleLimiter = useCallback(
    () => setEq((prev) => ({ ...prev, limiterEnabled: prev.limiterEnabled === false })),
    [setEq]
  );
  const setVisualizerMode = useCallback(
    (visualizerMode: VisualizerMode) => setEq((prev) => ({ ...prev, visualizerMode })),
    [setEq]
  );
  const setVisualizerSensitivity = useCallback(
    (val: number) => setEq((prev) => ({ ...prev, visualizerSensitivity: Math.max(0.5, Math.min(2.0, val)) })),
    [setEq]
  );
  const toggleVisualizerBatterySaver = useCallback(
    () => setEq((prev) => ({ ...prev, visualizerBatterySaver: !prev.visualizerBatterySaver })),
    [setEq]
  );
  const setStereoBalance = useCallback(
    (balance: number) =>
      setEq((prev) => ({ ...prev, stereoBalance: Math.max(-1, Math.min(1, balance)), bypassAB: false })),
    [setEq]
  );
  const toggleMonoAudio = useCallback(() => setEq((prev) => ({ ...prev, monoAudio: !prev.monoAudio })), [setEq]);
  const toggleCompressor = useCallback(
    () => setEq((prev) => ({ ...prev, compressorEnabled: !prev.compressorEnabled, bypassAB: false })),
    [setEq]
  );
  const setReverbLevel = useCallback(
    (level: number) => setEq((prev) => ({ ...prev, reverbLevel: Math.max(0, Math.min(0.8, level)), bypassAB: false })),
    [setEq]
  );
  const toggleAutoPreamp = useCallback(() => {
    setEq((prev) => ({ ...prev, autoPreamp: !prev.autoPreamp }));
  }, [setEq]);
  const setTrackEqPreset = useCallback(
    (trackId: string, presetId: string | null) => {
      setEq((prev) => {
        const next = { ...(prev.perTrackPresets ?? {}) };
        if (!presetId) delete next[trackId];
        else next[trackId] = presetId;
        return { ...prev, perTrackPresets: next };
      });
    },
    [setEq]
  );
  const setAlbumEqPreset = useCallback(
    (albumName: string, presetId: string | null) => {
      setEq((prev) => {
        const next = { ...(prev.perAlbumPresets ?? {}) };
        if (!presetId) delete next[albumName];
        else next[albumName] = presetId;
        return { ...prev, perAlbumPresets: next };
      });
    },
    [setEq]
  );
  const setThemeEqPreset = useCallback(
    (themeId: string, presetId: string | null) => {
      setEq((prev) => {
        const next = { ...(prev.themePresetLinks ?? {}) };
        if (!presetId) delete next[themeId];
        else next[themeId] = presetId;
        return { ...prev, themePresetLinks: next };
      });
    },
    [setEq]
  );

  const applyAudioProfile = useCallback(
    (profileId: AudioProfileId) => {
      const profile = AUDIO_OUTPUT_PROFILES.find((p) => p.id === profileId);
      if (!profile) return;
      const preset = DEFAULT_EQ_PRESETS.find((pr) => pr.id === profile.presetId);
      setEq((prev) => ({
        ...prev,
        audioProfile: profileId,
        presetId: preset ? preset.id : prev.presetId,
        bands: preset ? [...preset.gains] : prev.bands,
        bands15: preset ? interpolateEqBands(preset.gains, EQ_FREQUENCIES, getEqFrequenciesForMode(15)) : prev.bands15,
        bands31: preset ? interpolateEqBands(preset.gains, EQ_FREQUENCIES, getEqFrequenciesForMode(31)) : prev.bands31,
        preampDb: preset ? preset.preamp : prev.preampDb,
        bassBoost: profile.bassBoost,
        loudness: profile.loudness,
        compressorEnabled: profile.compressor,
        bypassAB: false,
      }));
      pushToast(`Perfil de saída "${profile.name}" aplicado.`, 'success');
    },
    [pushToast, setEq]
  );

  return {
    setEqEnabled,
    setEqBypassAB,
    setEqBandMode,
    setEqBand,
    setEqPreamp,
    applyEqPreset,
    saveCustomPreset,
    renameCustomPreset,
    duplicateCustomPreset,
    deleteCustomPreset,
    exportEqPresetsJson,
    importEqPresetsJson,
    resetEq,
    toggleBassBoost,
    toggleVisualizer,
    toggleLoudness,
    toggleLimiter,
    setVisualizerMode,
    setVisualizerSensitivity,
    toggleVisualizerBatterySaver,
    setStereoBalance,
    toggleMonoAudio,
    toggleCompressor,
    setReverbLevel,
    toggleAutoPreamp,
    setTrackEqPreset,
    setAlbumEqPreset,
    setThemeEqPreset,
    applyAudioProfile,
  };
}
