import React, { useEffect, useRef } from 'react';
import { MusicSubTab } from '../../types/media';
import { MobileSurfacePalette } from '../../utils/mobileMusicData';

const TABS: { id: MusicSubTab; label: string }[] = [
  { id: 'para-voce', label: 'Para você' },
  { id: 'faixas', label: 'Faixas' },
  { id: 'playlists', label: 'Playlists' },
  { id: 'pastas', label: 'Pastas' },
  { id: 'albuns', label: 'Álbuns' },
  { id: 'artistas', label: 'Artistas' },
  { id: 'generos', label: 'Gêneros' },
];

interface MobileMusicTabsProps {
  activeTab: MusicSubTab;
  onChange: (tab: MusicSubTab) => void;
  palette: MobileSurfacePalette;
}

export const MobileMusicTabs: React.FC<MobileMusicTabsProps> = ({ activeTab, onChange, palette }) => {
  const tabRefs = useRef<Partial<Record<MusicSubTab, HTMLButtonElement | null>>>({});

  useEffect(() => {
    const el = tabRefs.current[activeTab];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [activeTab]);

  return (
    <div
      role="tablist"
      aria-label="Categorias musicais"
      className="relative z-10 flex items-center gap-1 overflow-x-auto no-scrollbar px-2"
      style={{
        backgroundColor: palette.bg,
        borderBottom: `1px solid ${palette.borderSubtle}`,
      }}
    >
      {TABS.map((tab) => {
        const active = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            ref={(node) => {
              tabRefs.current[tab.id] = node;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className="relative min-h-[44px] px-3 flex items-center justify-center text-[14px] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            style={{
              color: active ? palette.text : palette.textSecondary,
              fontWeight: active ? 700 : 500,
            }}
          >
            {tab.label}
            {active && (
              <span
                aria-hidden="true"
                className="absolute bottom-0 left-3 right-3 h-[2.5px] rounded-full transition-transform duration-200"
                style={{ backgroundColor: palette.accent }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
};
