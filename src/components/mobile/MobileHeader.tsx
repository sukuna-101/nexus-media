import React from 'react';
import { Menu, Moon, Plus, Search, Settings, Sun } from 'lucide-react';
import { MobileSurfacePalette } from '../../utils/mobileMusicData';

interface MobileHeaderProps {
  palette: MobileSurfacePalette;
  isDark: boolean;
  themeName: string;
  onOpenDrawer: () => void;
  onOpenSearch: () => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
  onPickAudioFiles?: () => void;
  title?: string;
}

export const MobileHeader: React.FC<MobileHeaderProps> = ({
  palette,
  isDark,
  themeName,
  onOpenDrawer,
  onOpenSearch,
  onOpenSettings,
  onToggleTheme,
  onPickAudioFiles,
  title,
}) => {
  return (
    <header
      className="relative z-20 h-11 pt-safe px-2 flex items-center justify-between gap-2"
      style={{
        backgroundColor: palette.bg,
        borderBottom: `1px solid ${palette.borderSubtle}`,
        color: palette.text,
      }}
    >
      <div className="flex items-center gap-1 min-w-0">
        <button
          type="button"
          onClick={onOpenDrawer}
          aria-label="Abrir menu do aplicativo"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer active:scale-95 transition-transform shrink-0"
          style={{ color: palette.text }}
        >
          <Menu className="w-5 h-5" />
        </button>

        <span className="font-display text-base font-bold tracking-wider truncate select-none">
          {title ? (
            title
          ) : (
            <>
              NEXUS <span style={{ color: palette.accent }}>MEDIA</span>
            </>
          )}
        </span>
      </div>

      <div className="flex items-center gap-0.5 shrink-0">
        {onPickAudioFiles && (
          <button
            type="button"
            onClick={onPickAudioFiles}
            aria-label="Adicionar conteúdo"
            title="Adicionar conteúdo"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer active:scale-95 transition-transform"
            style={{ color: palette.accent }}
          >
            <Plus className="w-5 h-5" />
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={`Tema atual: ${themeName}. Alternar tema rápido`}
          className="min-w-[42px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer active:scale-95 transition-transform"
          style={{ color: palette.textSecondary }}
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Pesquisar músicas"
          className="min-w-[42px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer active:scale-95 transition-transform"
          style={{ color: palette.text }}
        >
          <Search className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Abrir definições"
          className="min-w-[42px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer active:scale-95 transition-transform"
          style={{ color: palette.text }}
        >
          <Settings className="w-5 h-5" />
        </button>
      </div>
    </header>
  );
};
