import React from 'react';
import { FolderKanban, LayoutGrid, Music, Sliders } from 'lucide-react';
import { MobileSurfacePalette } from '../../utils/mobileMusicData';

export type MobileNavTabId = 'musicas' | 'midias' | 'equalizador' | 'ferramentas';

interface MobileBottomNavProps {
  activeTab: MobileNavTabId;
  eqEnabled: boolean;
  eqSheetOpen: boolean;
  palette: MobileSurfacePalette;
  onSelectTab: (tab: MobileNavTabId) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  eqEnabled,
  eqSheetOpen,
  palette,
  onSelectTab,
}) => {
  const items: {
    id: MobileNavTabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'musicas', label: 'Músicas', icon: Music },
    { id: 'midias', label: 'Mídias', icon: FolderKanban },
    { id: 'equalizador', label: 'Equalizador', icon: Sliders },
    { id: 'ferramentas', label: 'Mais', icon: LayoutGrid },
  ];

  return (
    <nav
      aria-label="Navegação principal mobile"
      className="h-[52px] px-1.5 grid grid-cols-4 items-center"
      style={{
        borderTop: `1px solid ${palette.borderSubtle}`,
        backgroundColor: palette.glass,
      }}
    >
      {items.map((item) => {
        const Icon = item.icon;
        const isEq = item.id === 'equalizador';
        const active = isEq ? eqSheetOpen : activeTab === item.id && !eqSheetOpen;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            aria-current={active ? 'page' : undefined}
            className="min-h-[44px] w-full flex flex-col items-center justify-center gap-0.5 rounded-xl cursor-pointer transition-colors active:scale-95"
            style={{
              color: active ? palette.accent : isEq && eqEnabled ? palette.text : palette.textSecondary,
            }}
          >
            <Icon className="w-[18px] h-[18px]" />
            <span className="text-[10px] font-semibold tracking-tight leading-none">
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
};
