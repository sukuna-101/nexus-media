import React, { useEffect } from 'react';
import { Maximize2, Sliders, X } from 'lucide-react';
import { useNexus } from '../../context/NexusContext';
import { MobileSurfacePalette } from '../../utils/mobileMusicData';
import { DEFAULT_EQ_PRESETS } from '../../utils/eqPresets';
import { EqualizerPanel } from '../EqualizerPanel';

interface MobileEqSheetProps {
  open: boolean;
  onClose: () => void;
  onOpenAudioLab: () => void;
  palette: MobileSurfacePalette;
}

export const MobileEqSheet: React.FC<MobileEqSheetProps> = ({
  open,
  onClose,
  onOpenAudioLab,
  palette,
}) => {
  const { eq, registerBackHandler, settings, updateSettings } = useNexus();
  const activePresetName =
    [...DEFAULT_EQ_PRESETS, ...eq.customPresets].find((preset) => preset.id === eq.presetId)?.name ??
    (eq.presetId === 'custom' ? 'Personalizado' : eq.presetId);

  useEffect(() => {
    if (!open) return;
    if (!settings.onboardingEqChecked) {
      updateSettings({ onboardingEqChecked: true });
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const unregister = registerBackHandler('mobile-eq-sheet', () => {
      onClose();
      return true;
    });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unregister();
    };
  }, [onClose, open, registerBackHandler, settings.onboardingEqChecked, updateSettings]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Equalizador e DSP mobile"
      className="fixed inset-0 z-50 md:hidden flex items-end bg-black/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-h-[86vh] rounded-t-3xl p-4 pb-safe flex flex-col gap-3 overflow-y-auto nm-animate-in"
        style={{
          backgroundColor: palette.surfaceElevated,
          borderTop: `1px solid ${palette.borderSubtle}`,
          color: palette.text,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full mx-auto shrink-0" style={{ backgroundColor: palette.borderSubtle }} />

        <div
          className="flex items-center justify-between gap-2 pb-2 shrink-0"
          style={{ borderBottom: `1px solid ${palette.borderSubtle}` }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Sliders className="w-4 h-4 shrink-0" style={{ color: palette.accent }} />
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate leading-tight">Equalizador & Áudio DSP</h2>
              <p className="text-[11px] truncate" style={{ color: palette.textSecondary }}>
                {eq.enabled ? `Ativo · ${activePresetName}` : 'Bypass · Toque para ajustar'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAudioLab();
              }}
              className="min-h-[38px] px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer nm-btn-press"
              style={{ backgroundColor: palette.accentSoft, color: palette.accent }}
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Audio Lab
            </button>
            <button
              type="button"
              aria-label="Fechar equalizador"
              onClick={onClose}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer"
              style={{ color: palette.textSecondary }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <EqualizerPanel showLiveCurve />
      </div>
    </div>
  );
};
