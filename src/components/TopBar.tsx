import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Clock,
  Disc3,
  Download,
  FileText,
  Film,
  Folder,
  Image as ImageIcon,
  Keyboard,
  ListMusic,
  Mic2,
  Moon,
  Music,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { NavSection } from '../types/media';
import { normalizeSearchText } from '../utils/classifier';
import { formatLocalizedTime, translate, TranslationKey } from '../utils/i18n';

const SECTION_TRANSLATION_KEYS: Record<NavSection, TranslationKey> = {
  inicio: 'nav_inicio',
  musicas: 'nav_musicas',
  videos: 'nav_videos',
  albuns: 'nav_albuns',
  artistas: 'nav_artistas',
  playlists: 'nav_playlists',
  favoritos: 'nav_favoritos',
  recentes: 'nav_recentes',
  historico: 'nav_historico',
  galeria: 'nav_galeria',
  documentos: 'nav_documentos',
  'download-center': 'nav_download_center',
  'media-hub': 'nav_media_hub',
  'audio-lab': 'nav_audio_lab',
  conversor: 'nav_conversor',
  transferencia: 'nav_transferencia',
  memorias: 'nav_memorias',
  tokenizer: 'nav_tokenizer',
  configuracoes: 'nav_configuracoes',
};

interface TopBarProps {
  showRightPanels: boolean;
  onToggleRightPanels: () => void;
}

type SearchScope =
  | 'all'
  | 'music'
  | 'albums'
  | 'artists'
  | 'video'
  | 'image'
  | 'document'
  | 'folders'
  | 'playlists'
  | 'downloads';

const SCOPE_LABELS: { id: SearchScope; label: string }[] = [
  { id: 'all', label: 'Tudo' },
  { id: 'music', label: 'Músicas' },
  { id: 'albums', label: 'Álbuns' },
  { id: 'artists', label: 'Artistas' },
  { id: 'video', label: 'Vídeos' },
  { id: 'image', label: 'Imagens' },
  { id: 'document', label: 'Documentos' },
  { id: 'folders', label: 'Pastas' },
  { id: 'playlists', label: 'Playlists' },
  { id: 'downloads', label: 'Downloads' },
];

export const TopBar: React.FC<TopBarProps> = ({ showRightPanels, onToggleRightPanels }) => {
  const {
    resolvedTheme,
    toggleTheme,
    openAddContentModal,
    openCommandPalette,
    openShortcutsModal,
    activeSection,
    setActiveSection,
    searchQuery,
    setSearchQuery,
    searchHistory,
    recordSearchQuery,
    clearSearchHistory,
    library,
    playlists,
    folders,
    downloads,
    activities,
    clearActivities,
    playItem,
    openPreviewModal,
    settings,
  } = useNexus();

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const activityRef = useRef<HTMLDivElement | null>(null);

  const [searchFocused, setSearchFocused] = useState(false);
  const [searchScope, setSearchScope] = useState<SearchScope>('all');
  const [activityOpen, setActivityOpen] = useState(false);

  const deferredSearch = useDeferredValue(searchQuery);

  // Keyboard shortcut "/" focuses quick search (Ctrl+K / Cmd+K is handled globally by CommandPaletteModal)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

      if (!isEditable && e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        setSearchFocused(false);
        setActivityOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
      if (activityRef.current && !activityRef.current.contains(e.target as Node)) {
        setActivityOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const searchResults = useMemo(() => {
    const q = normalizeSearchText(deferredSearch);
    if (!q) return [];

    const items: {
      id: string;
      title: string;
      subtitle: string;
      scope: SearchScope;
      onSelect: () => void;
    }[] = [];

    if (searchScope === 'all' || searchScope === 'music' || searchScope === 'video' || searchScope === 'image' || searchScope === 'document') {
      for (const m of library) {
        if (searchScope !== 'all' && m.category !== searchScope) continue;
        if (
          normalizeSearchText(m.title).includes(q) ||
          normalizeSearchText(m.artist).includes(q) ||
          normalizeSearchText(m.album).includes(q) ||
          normalizeSearchText(m.format).includes(q)
        ) {
          items.push({
            id: `m-${m.id}`,
            title: m.title,
            subtitle: `${m.artist} · ${m.format}`,
            scope: m.category === 'video' ? 'video' : m.category === 'image' ? 'image' : m.category === 'document' ? 'document' : 'music',
            onSelect: () => {
              recordSearchQuery(searchQuery);
              setSearchFocused(false);
              if (m.category === 'music' || m.category === 'video') void playItem(m);
              else openPreviewModal(m);
            },
          });
        }
      }
    }

    if (searchScope === 'all' || searchScope === 'albums') {
      const seen = new Set<string>();
      for (const m of library.filter((x) => x.category === 'music')) {
        const albumKey = normalizeSearchText(m.album);
        if (albumKey.includes(q) && !seen.has(albumKey)) {
          seen.add(albumKey);
          items.push({
            id: `alb-${m.album}`,
            title: m.album,
            subtitle: `Álbum · ${m.artist}`,
            scope: 'albums',
            onSelect: () => {
              recordSearchQuery(searchQuery);
              setSearchFocused(false);
              setActiveSection('albuns');
            },
          });
        }
      }
    }

    if (searchScope === 'all' || searchScope === 'artists') {
      const seen = new Set<string>();
      for (const m of library.filter((x) => x.category === 'music')) {
        const artistKey = normalizeSearchText(m.artist);
        if (artistKey.includes(q) && !seen.has(artistKey)) {
          seen.add(artistKey);
          items.push({
            id: `art-${m.artist}`,
            title: m.artist,
            subtitle: 'Artista',
            scope: 'artists',
            onSelect: () => {
              recordSearchQuery(searchQuery);
              setSearchFocused(false);
              setActiveSection('artistas');
            },
          });
        }
      }
    }

    if (searchScope === 'all' || searchScope === 'folders') {
      for (const f of folders) {
        if (normalizeSearchText(f.name).includes(q)) {
          items.push({
            id: `fld-${f.id}`,
            title: f.name,
            subtitle: 'Pasta local',
            scope: 'folders',
            onSelect: () => {
              recordSearchQuery(searchQuery);
              setSearchFocused(false);
              setActiveSection('media-hub');
            },
          });
        }
      }
    }

    if (searchScope === 'all' || searchScope === 'playlists') {
      for (const p of playlists) {
        if (normalizeSearchText(p.name).includes(q)) {
          items.push({
            id: `pl-${p.id}`,
            title: p.name,
            subtitle: `Playlist · ${p.trackIds.length} faixa(s)`,
            scope: 'playlists',
            onSelect: () => {
              recordSearchQuery(searchQuery);
              setSearchFocused(false);
              setActiveSection('playlists');
            },
          });
        }
      }
    }

    if (searchScope === 'all' || searchScope === 'downloads') {
      for (const d of downloads) {
        if (normalizeSearchText(d.fileName).includes(q)) {
          items.push({
            id: `dl-${d.id}`,
            title: d.fileName,
            subtitle: `Download (${d.status})`,
            scope: 'downloads',
            onSelect: () => {
              recordSearchQuery(searchQuery);
              setSearchFocused(false);
              setActiveSection('download-center');
            },
          });
        }
      }
    }

    return items.slice(0, 14);
  }, [deferredSearch, downloads, folders, library, openPreviewModal, playItem, playlists, recordSearchQuery, searchQuery, searchScope, setActiveSection]);

  const showHistoryDropdown = searchFocused && !searchQuery.trim() && searchHistory.length > 0;
  const showResultsDropdown = searchFocused && searchQuery.trim().length > 0;

  const scopeIcon = (scope: SearchScope) => {
    switch (scope) {
      case 'music':
        return <Music className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />;
      case 'video':
        return <Film className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />;
      case 'image':
        return <ImageIcon className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />;
      case 'document':
        return <FileText className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />;
      case 'albums':
        return <Disc3 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />;
      case 'artists':
        return <Mic2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />;
      case 'folders':
        return <Folder className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />;
      case 'playlists':
        return <ListMusic className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />;
      default:
        return <Download className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />;
    }
  };

  return (
    <header
      className="h-[60px] px-4 lg:px-5 flex items-center justify-between gap-4 border-b shrink-0 backdrop-blur-md sticky top-0 z-30"
      style={{
        backgroundColor: 'var(--nm-glass)',
        borderColor: 'var(--nm-border-subtle)',
      }}
    >
      {/* Unboxed Breadcrumb */}
      <nav aria-label="Localização atual" className="hidden xl:flex items-center gap-1.5 text-xs whitespace-nowrap shrink-0">
        <button
          type="button"
          onClick={() => setActiveSection('inicio')}
          className="font-medium hover:underline cursor-pointer whitespace-nowrap"
          style={{ color: 'var(--nm-text-secondary)' }}
        >
          NEXUS MEDIA
        </button>
        <span aria-hidden="true" style={{ color: 'var(--nm-text-muted)' }}>·</span>
        <span className="font-semibold whitespace-nowrap" style={{ color: 'var(--nm-text)' }}>
          {translate(settings.language, SECTION_TRANSLATION_KEYS[activeSection] ?? 'nav_inicio')}
        </span>
      </nav>

      {/* Global Search Field with Category Popover */}
      <div ref={searchContainerRef} className="relative flex-1 max-w-[540px]">
        <Search
          className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          style={{ color: 'var(--nm-text-secondary)' }}
        />
        <input
          ref={searchInputRef}
          type="search"
          value={searchQuery}
          onFocus={() => setSearchFocused(true)}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            if (!searchFocused) setSearchFocused(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && searchQuery.trim()) {
              recordSearchQuery(searchQuery);
              if (searchResults[0]) {
                searchResults[0].onSelect();
              } else {
                setSearchFocused(false);
                if (activeSection === 'configuracoes' || activeSection === 'audio-lab') {
                  setActiveSection('musicas');
                }
              }
            }
          }}
          placeholder={translate(settings.language, 'search_placeholder')}
          aria-label={translate(settings.language, 'search_placeholder')}
          className="w-full pl-9 pr-20 py-2 rounded-lg border text-[13px] outline-none transition-colors"
          style={{
            backgroundColor: 'var(--nm-surface)',
            borderColor: searchFocused ? 'var(--nm-border)' : 'var(--nm-border-subtle)',
            color: 'var(--nm-text)',
          }}
        />
        {searchQuery ? (
          <button
            type="button"
            aria-label="Limpar busca"
            onClick={() => {
              setSearchQuery('');
              searchInputRef.current?.focus();
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded hover:opacity-80 cursor-pointer"
            style={{ color: 'var(--nm-text-secondary)' }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={openCommandPalette}
            aria-label="Abrir paleta de comandos (Ctrl+K)"
            title="Paleta de Comandos Rápidos (Ctrl+K)"
            className="hidden sm:inline-flex items-center absolute right-2 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded text-[10px] font-mono-tabular border cursor-pointer hover:opacity-85 whitespace-nowrap shrink-0"
            style={{
              backgroundColor: 'var(--nm-surface-muted)',
              borderColor: 'var(--nm-border-subtle)',
              color: 'var(--nm-text-secondary)',
            }}
          >
            Ctrl K
          </button>
        )}

        {showHistoryDropdown && (
          <div
            className="absolute left-0 right-0 top-full mt-1.5 rounded-xl border p-2 z-50 flex flex-col gap-1 nm-animate-in"
            style={{
              backgroundColor: 'var(--nm-surface-elevated)',
              borderColor: 'var(--nm-border)',
              boxShadow: 'var(--nm-shadow)',
            }}
          >
            <div className="flex items-center justify-between px-2 py-1">
              <span className="text-[11px] font-medium" style={{ color: 'var(--nm-text-secondary)' }}>
                Pesquisas recentes
              </span>
              <button
                type="button"
                onClick={clearSearchHistory}
                className="text-[11px] hover:underline cursor-pointer"
                style={{ color: 'var(--nm-accent-bright)' }}
              >
                Limpar
              </button>
            </div>
            {searchHistory.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setSearchQuery(item);
                  setSearchFocused(true);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center gap-2 hover:opacity-85 cursor-pointer"
                style={{ color: 'var(--nm-text)', backgroundColor: 'var(--nm-surface)' }}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--nm-text-secondary)' }} />
                <span className="truncate">{item}</span>
              </button>
            ))}
          </div>
        )}

        {showResultsDropdown && (
          <div
            role="listbox"
            aria-label="Resultados da busca global"
            className="absolute left-0 right-0 top-full mt-1.5 rounded-xl border p-2.5 z-50 flex flex-col gap-2 nm-animate-in"
            style={{
              backgroundColor: 'var(--nm-surface-elevated)',
              borderColor: 'var(--nm-border)',
              boxShadow: 'var(--nm-shadow)',
            }}
          >
            <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b" style={{ borderColor: 'var(--nm-border-subtle)' }}>
              {SCOPE_LABELS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSearchScope(s.id)}
                  className="px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: searchScope === s.id ? 'var(--nm-accent)' : 'var(--nm-surface)',
                    color: searchScope === s.id ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {searchResults.length === 0 ? (
              <p className="text-xs py-4 text-center" style={{ color: 'var(--nm-text-secondary)' }}>
                Nenhum resultado encontrado para &ldquo;{searchQuery}&rdquo;.
              </p>
            ) : (
              <div className="max-h-72 overflow-y-auto flex flex-col gap-1">
                {searchResults.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    onClick={res.onSelect}
                    className="w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2.5 hover:opacity-90 cursor-pointer"
                    style={{ backgroundColor: 'var(--nm-surface)', color: 'var(--nm-text)' }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {scopeIcon(res.scope)}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{res.title}</p>
                        <p className="text-[11px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                          {res.subtitle}
                        </p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right Utility Controls */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => openAddContentModal('files')}
          className="px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-transform active:scale-95 cursor-pointer"
          style={{
            backgroundColor: 'var(--nm-accent)',
            color: 'var(--nm-accent-btn-text)',
          }}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{translate(settings.language, 'add_content')}</span>
        </button>

        {/* Real Activity Log Popover */}
        <div ref={activityRef} className="relative">
          <button
            type="button"
            onClick={() => setActivityOpen((o) => !o)}
            aria-label="Atividades e notificações"
            aria-expanded={activityOpen}
            title="Registro de atividades"
            className="relative p-2 rounded-lg border transition-colors hover:opacity-85 cursor-pointer shrink-0"
            style={{
              backgroundColor: 'var(--nm-surface)',
              borderColor: activityOpen ? 'var(--nm-border)' : 'var(--nm-border-subtle)',
              color: 'var(--nm-text)',
            }}
          >
            <Bell className="w-4 h-4" />
            {activities.length > 0 && (
              <span
                className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: 'var(--nm-accent-bright)' }}
              />
            )}
          </button>

          {activityOpen && (
            <div
              className="absolute right-0 top-full mt-2 w-80 rounded-xl border p-3 z-50 flex flex-col gap-2 nm-animate-in"
              style={{
                backgroundColor: 'var(--nm-surface-elevated)',
                borderColor: 'var(--nm-border)',
                boxShadow: 'var(--nm-shadow)',
              }}
            >
              <div className="flex items-center justify-between pb-1.5 border-b" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                <span className="text-xs font-semibold" style={{ color: 'var(--nm-text)' }}>
                  Registro de Atividades ({activities.length})
                </span>
                {activities.length > 0 && (
                  <button
                    type="button"
                    onClick={clearActivities}
                    aria-label="Limpar atividades"
                    className="p-1 rounded hover:opacity-80 cursor-pointer"
                    style={{ color: 'var(--nm-text-secondary)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {activities.length === 0 ? (
                <p className="text-xs py-4 text-center" style={{ color: 'var(--nm-text-secondary)' }}>
                  Nenhuma atividade registrada nesta sessão.
                </p>
              ) : (
                <div className="max-h-64 overflow-y-auto flex flex-col gap-1.5">
                  {activities.map((act) => (
                    <div
                      key={act.id}
                      className="rounded-lg border px-2.5 py-2 text-xs"
                      style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                          {act.title}
                        </span>
                        <span className="text-[10px] font-mono-tabular shrink-0" style={{ color: 'var(--nm-text-muted)' }}>
                          {formatLocalizedTime(act.timestamp, settings.language)}
                        </span>
                      </div>
                      <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--nm-text-secondary)' }}>
                        {act.detail}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Alternar tema"
          title={`Tema atual: ${resolvedTheme.name}. Clique para alternar rapidamente.`}
          className="p-2 rounded-lg border transition-colors hover:opacity-85 cursor-pointer shrink-0"
          style={{
            backgroundColor: 'var(--nm-surface)',
            borderColor: 'var(--nm-border-subtle)',
            color: 'var(--nm-text)',
          }}
        >
          {resolvedTheme.isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={openShortcutsModal}
          aria-label="Atalhos de teclado (?)"
          title="Atalhos de teclado (?)"
          className="hidden sm:flex p-2 rounded-lg border transition-colors hover:opacity-85 cursor-pointer shrink-0"
          style={{
            backgroundColor: 'var(--nm-surface)',
            borderColor: 'var(--nm-border-subtle)',
            color: 'var(--nm-text)',
          }}
        >
          <Keyboard className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('configuracoes')}
          aria-label="Abrir configurações"
          title="Configurações"
          className="p-2 rounded-lg border transition-colors hover:opacity-85 cursor-pointer shrink-0"
          style={{
            backgroundColor: activeSection === 'configuracoes' ? 'var(--nm-accent-soft)' : 'var(--nm-surface)',
            borderColor: activeSection === 'configuracoes' ? 'var(--nm-border)' : 'var(--nm-border-subtle)',
            color: 'var(--nm-text)',
          }}
        >
          <Settings className="w-4 h-4" />
        </button>

        {activeSection === 'inicio' && (
          <button
            type="button"
            onClick={onToggleRightPanels}
            aria-label={showRightPanels ? 'Recolher painéis laterais' : 'Exibir painéis laterais'}
            title={showRightPanels ? 'Recolher painéis laterais' : 'Exibir painéis laterais'}
            className="hidden lg:flex p-2 rounded-lg border transition-colors hover:opacity-85 cursor-pointer shrink-0"
            style={{
              backgroundColor: 'var(--nm-surface)',
              borderColor: 'var(--nm-border-subtle)',
              color: 'var(--nm-text)',
            }}
          >
            {showRightPanels ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
          </button>
        )}
      </div>
    </header>
  );
};
