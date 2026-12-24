import React from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Disc3,
  Download,
  FileText,
  Film,
  FolderKanban,
  Heart,
  History,
  Home,
  Image as ImageIcon,
  ListMusic,
  Mic2,
  Music,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Settings,
  Sliders,
  Sparkles,
  Wifi,
  X,
} from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { NavSection } from '../types/media';
import { translate, TranslationKey } from '../utils/i18n';

interface NavGroup {
  groupLabelPt: string;
  groupLabelEn: string;
  items: {
    id: NavSection;
    key: TranslationKey;
    icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    groupLabelPt: 'Descoberta',
    groupLabelEn: 'Discover',
    items: [
      { id: 'inicio', key: 'nav_inicio', icon: Home },
      { id: 'recentes', key: 'nav_recentes', icon: Clock },
      { id: 'favoritos', key: 'nav_favoritos', icon: Heart },
      { id: 'historico', key: 'nav_historico', icon: History },
    ],
  },
  {
    groupLabelPt: 'Biblioteca',
    groupLabelEn: 'Library',
    items: [
      { id: 'musicas', key: 'nav_musicas', icon: Music },
      { id: 'videos', key: 'nav_videos', icon: Film },
      { id: 'albuns', key: 'nav_albuns', icon: Disc3 },
      { id: 'artistas', key: 'nav_artistas', icon: Mic2 },
      { id: 'playlists', key: 'nav_playlists', icon: ListMusic },
      { id: 'galeria', key: 'nav_galeria', icon: ImageIcon },
      { id: 'documentos', key: 'nav_documentos', icon: FileText },
    ],
  },
  {
    groupLabelPt: 'Ferramentas',
    groupLabelEn: 'Tools',
    items: [
      { id: 'media-hub', key: 'nav_media_hub', icon: FolderKanban },
      { id: 'audio-lab', key: 'nav_audio_lab', icon: Sliders },
      { id: 'conversor', key: 'nav_conversor', icon: RefreshCw },
      { id: 'transferencia', key: 'nav_transferencia', icon: Wifi },
      { id: 'memorias', key: 'nav_memorias', icon: Sparkles },
      { id: 'tokenizer', key: 'nav_tokenizer', icon: Code2 },
      { id: 'download-center', key: 'nav_download_center', icon: Download },
    ],
  },
  {
    groupLabelPt: 'Sistema',
    groupLabelEn: 'System',
    items: [{ id: 'configuracoes', key: 'nav_configuracoes', icon: Settings }],
  },
];

export const Sidebar: React.FC = () => {
  const {
    resolvedTheme,
    toggleTheme,
    activeSection,
    setActiveSection,
    sidebarCollapsed,
    setSidebarCollapsed,
    downloads,
    settings,
    updateSettings,
  } = useNexus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSModal, setShowIOSModal] = React.useState(false);
  const toolsExpanded = settings.sidebarToolsExpanded ?? true;

  const pendingDownloads = downloads.filter(
    (d) =>
      d.status === 'inbox' ||
      d.status === 'duplicate' ||
      d.status === 'processing' ||
      d.status === 'downloading' ||
      d.status === 'preparing'
  ).length;

  return (
    <aside
      aria-label="Navegação principal"
      className={`hidden md:flex flex-col shrink-0 border-r select-none transition-all duration-200 ${
        sidebarCollapsed ? 'w-[70px]' : 'w-[224px]'
      }`}
      style={{
        backgroundColor: 'var(--nm-bg)',
        borderColor: 'var(--nm-border-subtle)',
      }}
    >
      {/* Brand Lockup + Collapse Button */}
      <div
        className="h-[60px] px-3.5 flex items-center justify-between gap-2 border-b shrink-0"
        style={{ borderColor: 'var(--nm-border-subtle)' }}
      >
        <button
          type="button"
          onClick={() => setActiveSection('inicio')}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer text-left rounded-lg py-1"
          title="NEXUS MEDIA — Início"
        >
          <svg viewBox="0 0 32 32" className="w-7 h-7 shrink-0" aria-hidden="true">
            <path
              d="M16 2L19.4 12.6L30 16L19.4 19.4L16 30L12.6 19.4L2 16L12.6 12.6L16 2Z"
              fill="var(--nm-accent)"
            />
            <circle cx="16" cy="16" r="2.3" fill="var(--nm-text)" />
          </svg>
          {!sidebarCollapsed && (
            <div className="leading-none truncate">
              <span className="font-display text-[17px] font-bold tracking-[0.08em] block" style={{ color: 'var(--nm-text)' }}>
                NEXUS
              </span>
              <span
                className="font-display text-[10px] font-semibold tracking-[0.28em] block mt-0.5"
                style={{ color: 'var(--nm-accent-bright)' }}
              >
                MEDIA
              </span>
            </div>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          aria-label={sidebarCollapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
          aria-expanded={!sidebarCollapsed}
          title={sidebarCollapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
          className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg hover:opacity-85 transition-colors cursor-pointer shrink-0"
          style={{
            color: 'var(--nm-text-secondary)',
            backgroundColor: sidebarCollapsed ? 'var(--nm-surface)' : 'transparent',
          }}
        >
          {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      {/* Categorized Navigation */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 flex flex-col gap-3">
        {NAV_GROUPS.map((group, gIdx) => {
          const musicOnlyHidden = new Set<NavSection>([
            'galeria',
            'documentos',
            'media-hub',
            'conversor',
            'transferencia',
            'memorias',
            'tokenizer',
          ]);
          const visibleItems = settings.musicOnlyMode
            ? group.items.filter((it) => !musicOnlyHidden.has(it.id))
            : group.items;
          if (visibleItems.length === 0) return null;

          const isToolsGroup = group.groupLabelPt === 'Ferramentas';
          const showGroupItems = !isToolsGroup || sidebarCollapsed || toolsExpanded;
          const groupLabel = settings.language === 'en-US' ? group.groupLabelEn : group.groupLabelPt;

          return (
            <div key={group.groupLabelPt} className="flex flex-col gap-0.5">
              {!sidebarCollapsed ? (
                isToolsGroup ? (
                  <button
                    type="button"
                    aria-expanded={toolsExpanded}
                    onClick={() => updateSettings({ sidebarToolsExpanded: !toolsExpanded })}
                    className="px-2.5 pb-1 flex items-center justify-between text-[10px] font-semibold tracking-[0.12em] uppercase select-none cursor-pointer hover:opacity-80"
                    style={{ color: 'var(--nm-text-muted)' }}
                  >
                    <span>{groupLabel}</span>
                    {toolsExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                ) : (
                  <p
                    className="px-2.5 pb-1 text-[10px] font-semibold tracking-[0.12em] uppercase select-none"
                    style={{ color: 'var(--nm-text-muted)' }}
                  >
                    {groupLabel}
                  </p>
                )
              ) : (
                gIdx > 0 && <div className="my-1 mx-2 h-px" style={{ backgroundColor: 'var(--nm-border-subtle)' }} />
              )}

              {showGroupItems &&
                visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeSection === item.id;
                  const label = translate(settings.language, item.key);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveSection(item.id)}
                      title={sidebarCollapsed ? label : undefined}
                      aria-current={active ? 'page' : undefined}
                      className={`relative w-full flex items-center ${
                        sidebarCollapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5'
                      } py-2 rounded-lg text-[13px] font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer text-left group`}
                      style={{
                        background: active
                          ? resolvedTheme.isDark
                            ? 'linear-gradient(90deg, var(--nm-accent-soft) 0%, transparent 100%)'
                            : 'var(--nm-surface-elevated)'
                          : 'transparent',
                        color: active ? 'var(--nm-text)' : 'var(--nm-text-secondary)',
                        border: active ? '1px solid var(--nm-border)' : '1px solid transparent',
                        boxShadow: active ? 'var(--nm-shadow-sm)' : undefined,
                      }}
                    >
                      <Icon
                        className="w-4 h-4 shrink-0 transition-transform group-hover:scale-105"
                        style={{ color: active ? 'var(--nm-accent-bright)' : 'inherit' }}
                      />
                      {!sidebarCollapsed && <span className="truncate flex-1">{label}</span>}
                      {!sidebarCollapsed && item.id === 'download-center' && pendingDownloads > 0 && (
                        <span
                          className="text-[11px] font-mono-tabular font-semibold"
                          style={{ color: 'var(--nm-accent-bright)' }}
                        >
                          {pendingDownloads}
                        </span>
                      )}
                      {sidebarCollapsed && item.id === 'download-center' && pendingDownloads > 0 && (
                        <span
                          className="absolute top-1 right-1.5 text-[9px] font-mono-tabular font-bold"
                          style={{ color: 'var(--nm-accent-bright)' }}
                        >
                          {pendingDownloads}
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>
          );
        })}
      </nav>

      {/* Bottom Theme Switch & PWA Install */}
      <div className="p-3 border-t flex flex-col gap-2 shrink-0" style={{ borderColor: 'var(--nm-border-subtle)' }}>
        {!isInstalled && (isInstallable || isIOS) && !sidebarCollapsed && (
          <button
            type="button"
            onClick={() => {
              if (isInstallable) void install();
              else setShowIOSModal(true);
            }}
            className="w-full py-2 px-2.5 rounded-lg text-xs font-medium border flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap hover:opacity-90"
            style={{
              backgroundColor: 'var(--nm-surface)',
              borderColor: 'var(--nm-border)',
              color: 'var(--nm-text)',
            }}
          >
            <Download className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
            Instalar App
          </button>
        )}

        <button
          type="button"
          role="switch"
          aria-checked={!resolvedTheme.isDark}
          aria-label={`Alternar tema rápido (atual: ${resolvedTheme.name})`}
          title={`Tema atual: ${resolvedTheme.name}. Clique para alternar ou personalize em Configurações.`}
          onClick={toggleTheme}
          className={`w-full flex items-center ${
            sidebarCollapsed ? 'justify-center px-1.5' : 'justify-between px-2.5'
          } py-2 rounded-lg border text-xs cursor-pointer transition-colors hover:opacity-90`}
          style={{
            backgroundColor: 'var(--nm-surface)',
            borderColor: 'var(--nm-border-subtle)',
            color: 'var(--nm-text)',
          }}
        >
          {!sidebarCollapsed && (
            <span className="truncate text-[11px] font-medium">
              {resolvedTheme.name}
            </span>
          )}
          <span
            className="w-8 h-4 rounded-full p-0.5 flex items-center shrink-0 transition-colors"
            style={{
              backgroundColor: 'var(--nm-accent)',
              justifyContent: resolvedTheme.isDark ? 'flex-start' : 'flex-end',
            }}
          >
            <span className="w-3 h-3 rounded-full bg-white block shadow-xs" />
          </span>
        </button>
      </div>

      {showIOSModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Instalar no iOS"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setShowIOSModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border p-5 flex flex-col gap-3 nm-animate-in"
            style={{ backgroundColor: 'var(--nm-surface-elevated)', borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold">Instalar no iPhone / iPad</h3>
              <button type="button" onClick={() => setShowIOSModal(false)} aria-label="Fechar" className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--nm-text-secondary)' }}>
              1. Toque no botão Compartilhar na barra do Safari.
              <br />
              2. Role e selecione &ldquo;Adicionar à Tela de Início&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSModal(false)}
              className="w-full py-2 rounded-lg text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
            >
              Fechar
            </button>
          </div>
        </div>
      )}
    </aside>
  );
};
