import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { storageDb } from '../services/storageDb';
import {
  AppearanceConfig,
  AppSettings,
  BlueOceanConfig,
  CustomThemeDefinition,
  EqState,
  ThemeId,
} from '../types/media';
import { DEFAULT_EQ_PRESETS, EQ_FREQUENCIES, getEqFrequenciesForMode, interpolateEqBands } from '../utils/eqPresets';
import {
  applyResolvedThemeToDocument,
  DEFAULT_APPEARANCE_CONFIG,
  DEFAULT_BLUE_OCEAN_CONFIG,
  ResolvedThemeResult,
  resolveThemeTokens,
  validateCustomThemeImport,
} from '../utils/themes';

export function useThemeAndAppearance(opts: {
  settings: AppSettings;
  setSettings: React.Dispatch<React.SetStateAction<AppSettings>>;
  eqRef: React.MutableRefObject<EqState>;
  setEq: React.Dispatch<React.SetStateAction<EqState>>;
  pushToast: (text: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
}) {
  const { settings, setSettings, eqRef, setEq, pushToast } = opts;

  const [theme, setThemeState] = useState<ThemeId>(() => storageDb.getTheme());
  const [appearance, setAppearance] = useState<AppearanceConfig>(() => storageDb.getAppearance());
  const [blueOceanConfig, setBlueOceanConfig] = useState<BlueOceanConfig>(() => storageDb.getBlueOceanConfig());
  const [customThemes, setCustomThemes] = useState<CustomThemeDefinition[]>(() => storageDb.getCustomThemes());
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : true
  );
  const [scheduleHour, setScheduleHour] = useState<number>(() => new Date().getHours());

  const themeRef = useRef(theme);
  themeRef.current = theme;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    setSystemPrefersDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (theme !== 'auto' || settings.autoThemeStrategy !== 'schedule') return;
    setScheduleHour(new Date().getHours());
    const id = window.setInterval(() => setScheduleHour(new Date().getHours()), 60_000);
    return () => window.clearInterval(id);
  }, [settings.autoThemeStrategy, theme]);

  const resolvedTheme: ResolvedThemeResult = useMemo(
    () =>
      resolveThemeTokens(
        theme,
        appearance,
        customThemes,
        blueOceanConfig,
        settings.density,
        settings.animationsEnabled,
        {
          systemPrefersDark,
          autoStrategy: settings.autoThemeStrategy ?? 'system',
          hour: scheduleHour,
        }
      ),
    [
      appearance,
      blueOceanConfig,
      customThemes,
      scheduleHour,
      settings.animationsEnabled,
      settings.autoThemeStrategy,
      settings.density,
      systemPrefersDark,
      theme,
    ]
  );

  useEffect(() => {
    document.documentElement.lang = settings.language;
    applyResolvedThemeToDocument(resolvedTheme, {
      cardStyle: appearance.cardStyle,
      playerStyle: appearance.playerStyle,
      backdrop: appearance.libraryBackdrop,
      animationsEnabled: settings.animationsEnabled,
    });
    storageDb.saveTheme(theme);
  }, [
    appearance.cardStyle,
    appearance.libraryBackdrop,
    appearance.playerStyle,
    resolvedTheme,
    settings.animationsEnabled,
    settings.language,
    theme,
  ]);

  const markThemeChecked = useCallback(() => {
    setSettings((prev) => {
      if (prev.onboardingThemeChecked) return prev;
      const updated = { ...prev, onboardingThemeChecked: true };
      storageDb.saveSettings(updated);
      return updated;
    });
  }, [setSettings]);

  const setTheme = useCallback(
    (next: ThemeId) => {
      setThemeState(next);
      const linkedPreset = eqRef.current.themePresetLinks?.[next];
      if (linkedPreset) {
        setEq((prev) => {
          const all = [...DEFAULT_EQ_PRESETS, ...prev.customPresets];
          const found = all.find((p) => p.id === linkedPreset);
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
      }
      markThemeChecked();
    },
    [eqRef, markThemeChecked, setEq]
  );

  const toggleTheme = useCallback(() => {
    setThemeState((prev) =>
      prev === 'dark-romance'
        ? 'johan-liebert'
        : prev === 'johan-liebert'
        ? 'blue-oceano'
        : prev === 'blue-oceano'
        ? 'auto'
        : 'dark-romance'
    );
    markThemeChecked();
  }, [markThemeChecked]);

  const updateAppearance = useCallback((patch: Partial<AppearanceConfig>) => {
    setAppearance((prev) => {
      const next = { ...prev, ...patch };
      storageDb.saveAppearance(next);
      return next;
    });
  }, []);

  const resetAppearance = useCallback(() => {
    setAppearance(DEFAULT_APPEARANCE_CONFIG);
    storageDb.saveAppearance(DEFAULT_APPEARANCE_CONFIG);
    pushToast('Personalização visual restaurada para o padrão do tema.', 'info');
  }, [pushToast]);

  const updateBlueOceanConfig = useCallback((patch: Partial<BlueOceanConfig>) => {
    setBlueOceanConfig((prev) => {
      const next = { ...prev, ...patch };
      storageDb.saveBlueOceanConfig(next);
      return next;
    });
  }, []);

  const resetBlueOceanConfig = useCallback(() => {
    setBlueOceanConfig(DEFAULT_BLUE_OCEAN_CONFIG);
    storageDb.saveBlueOceanConfig(DEFAULT_BLUE_OCEAN_CONFIG);
  }, []);

  const saveCustomTheme = useCallback(
    (themeInput: Omit<CustomThemeDefinition, 'id' | 'createdAt' | 'updatedAt'>): CustomThemeDefinition => {
      const now = Date.now();
      const created: CustomThemeDefinition = {
        ...themeInput,
        id: `custom-${now}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: now,
        updatedAt: now,
      };
      setCustomThemes((prev) => {
        const next = [created, ...prev];
        storageDb.saveCustomThemes(next);
        return next;
      });
      setThemeState(created.id);
      pushToast(`Tema "${created.name}" criado e aplicado.`, 'success');
      return created;
    },
    [pushToast]
  );

  const updateCustomTheme = useCallback(
    (id: string, patch: Partial<CustomThemeDefinition>) => {
      setCustomThemes((prev) => {
        const next = prev.map((t) => (t.id === id ? { ...t, ...patch, updatedAt: Date.now() } : t));
        storageDb.saveCustomThemes(next);
        return next;
      });
      pushToast('Tema personalizado atualizado.', 'success');
    },
    [pushToast]
  );

  const duplicateCustomTheme = useCallback(
    (id: string): CustomThemeDefinition | null => {
      const found = customThemes.find((t) => t.id === id);
      if (!found) return null;
      const now = Date.now();
      const copy: CustomThemeDefinition = {
        ...found,
        id: `custom-${now}-${Math.random().toString(36).slice(2, 6)}`,
        name: `${found.name} (Cópia)`,
        createdAt: now,
        updatedAt: now,
      };
      setCustomThemes((prev) => {
        const next = [copy, ...prev];
        storageDb.saveCustomThemes(next);
        return next;
      });
      setThemeState(copy.id);
      pushToast(`Tema "${copy.name}" duplicado.`, 'success');
      return copy;
    },
    [customThemes, pushToast]
  );

  const deleteCustomTheme = useCallback(
    (id: string) => {
      setCustomThemes((prev) => {
        const next = prev.filter((t) => t.id !== id);
        storageDb.saveCustomThemes(next);
        return next;
      });
      setThemeState((prev) => (prev === id ? 'dark-romance' : prev));
      pushToast('Tema personalizado removido.', 'info');
    },
    [pushToast]
  );

  const exportThemesJson = useCallback(
    (themeIds?: string[]) => {
      const selected = themeIds ? customThemes.filter((t) => themeIds.includes(t.id)) : customThemes;
      return JSON.stringify(
        {
          app: 'NEXUS MEDIA',
          type: 'nexus-themes-v1',
          exportedAt: new Date().toISOString(),
          themes: selected,
        },
        null,
        2
      );
    },
    [customThemes]
  );

  const importThemesJson = useCallback(
    (rawJson: string): { imported: number; reason?: string } => {
      const res = validateCustomThemeImport(rawJson);
      if (!res.valid) {
        pushToast(res.reason || 'Não foi possível importar o tema.', 'error');
        return { imported: 0, reason: res.reason };
      }
      setCustomThemes((prev) => {
        const existingIds = new Set(prev.map((t) => t.id));
        const normalized = res.themes.map((t) =>
          existingIds.has(t.id) ? { ...t, id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` } : t
        );
        const next = [...normalized, ...prev];
        storageDb.saveCustomThemes(next);
        if (normalized[0]) setThemeState(normalized[0].id);
        return next;
      });
      pushToast(`${res.themes.length} tema(s) personalizado(s) importado(s).`, 'success');
      return { imported: res.themes.length };
    },
    [pushToast]
  );

  return {
    theme,
    themeRef,
    setThemeState,
    setTheme,
    toggleTheme,
    appearance,
    setAppearance,
    updateAppearance,
    resetAppearance,
    blueOceanConfig,
    setBlueOceanConfig,
    updateBlueOceanConfig,
    resetBlueOceanConfig,
    customThemes,
    setCustomThemes,
    saveCustomTheme,
    updateCustomTheme,
    duplicateCustomTheme,
    deleteCustomTheme,
    exportThemesJson,
    importThemesJson,
    resolvedTheme,
  };
}
