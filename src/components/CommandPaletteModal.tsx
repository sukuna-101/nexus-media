import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Disc3,
  Download,
  FileCode2,
  FileText,
  Film,
  Folder,
  FolderOpen,
  HelpCircle,
  Image as ImageIcon,
  ListMusic,
  Mic2,
  Music,
  Palette,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sliders,
  Sparkles,
  Square,
  Wifi,
  X,
} from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { storageDb } from '../services/storageDb';
import { MediaItem } from '../types/media';
import { formatDuration } from '../utils/classifier';
import { fuzzyScoreText } from '../utils/fuzzySearch';

interface CommandEntry {
  id: string;
  group: 'Ações rápidas' | 'Mídias' | 'Álbuns & Artistas' | 'Playlists & Pastas';
  title: string;
  subtitle: string;
  score: number;
  mediaItem?: MediaItem;
  icon: React.ReactNode;
  run: () => void;
}

export const CommandPaletteModal: React.FC = () => {
  const {
    commandPaletteOpen,
    closeCommandPalette,
    openShortcutsModal,
    library,
    playlists,
    folders,
    eq,
    resolvedTheme,
    toggleTheme,
    setEqEnabled,
    playItem,
    getBlobForMedia,
    openPreviewModal,
    openAddContentModal,
    openExpandedPlayer,
    setActiveSection,
    searchHistory,
    recordSearchQuery,
    clearSearchHistory,
    pushToast,
  } = useNexus();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [previewTrackId, setPreviewTrackId] = useState<string | null>(null);
  const [previewSecLeft, setPreviewSecLeft] = useState<number>(0);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const previewTimerRef = useRef<number | null>(null);
  const deferredQuery = useDeferredValue(query);

  const stopPreview = useCallback(() => {
    if (previewTimerRef.current !== null) {
      window.clearInterval(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.removeAttribute('src');
      previewAudioRef.current = null;
    }
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewTrackId(null);
    setPreviewSecLeft(0);
  }, []);

  const toggleTrackPreview = useCallback(
    async (item: MediaItem, e: React.MouseEvent) => {
      e.stopPropagation();
      if (previewTrackId === item.id) {
        stopPreview();
        return;
      }
      stopPreview();
      const blob = await getBlobForMedia(item);
      if (!blob) {
        pushToast('Áudio local indisponível para prévia de 15s.', 'warning');
        return;
      }
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      previewUrlRef.current = url;
      previewAudioRef.current = audio;
      setPreviewTrackId(item.id);
      setPreviewSecLeft(15);

      audio.onended = () => stopPreview();
      try {
        if (Number.isFinite(item.durationSec) && item.durationSec > 40) {
          audio.currentTime = Math.min(20, Math.floor(item.durationSec * 0.25));
        }
        await audio.play();
      } catch {
        stopPreview();
        return;
      }

      previewTimerRef.current = window.setInterval(() => {
        setPreviewSecLeft((prev) => {
          if (prev <= 1) {
            stopPreview();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    },
    [getBlobForMedia, previewTrackId, pushToast, stopPreview]
  );

  useEffect(() => {
    if (!commandPaletteOpen) {
      stopPreview();
      setQuery('');
      setSelectedIndex(0);
      return;
    }
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    return () => {
      window.clearTimeout(timer);
    };
  }, [commandPaletteOpen, stopPreview]);

  useEffect(() => () => stopPreview(), [stopPreview]);

  const entries = useMemo<CommandEntry[]>(() => {
    const q = deferredQuery.trim();
    const results: CommandEntry[] = [];

    const quickActions: Omit<CommandEntry, 'score'>[] = [
      {
        id: 'act-add-files',
        group: 'Ações rápidas',
        title: 'Adicionar arquivos locais',
        subtitle: 'Importar músicas, vídeos, imagens ou documentos',
        icon: <Plus className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />,
        run: () => openAddContentModal('files'),
      },
      {
        id: 'act-scan-folder',
        group: 'Ações rápidas',
        title: 'Escanear pasta do dispositivo',
        subtitle: 'Indexar subpastas em lote de forma 100% local',
        icon: <FolderOpen className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />,
        run: () => openAddContentModal('folders'),
      },
      {
        id: 'act-toggle-theme',
        group: 'Ações rápidas',
        title: `Alternar tema (atual: ${resolvedTheme.name})`,
        subtitle: 'Ciclar entre os temas do Nexus Media',
        icon: <Palette className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />,
        run: () => toggleTheme(),
      },
      {
        id: 'act-audio-lab',
        group: 'Ações rápidas',
        title: 'Abrir Audio Lab & Equalizador 10/15/31B',
        subtitle: 'Ajustar curvas de resposta, limitador e visualizadores',
        icon: <Sliders className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />,
        run: () => setActiveSection('audio-lab'),
      },
      {
        id: 'act-studio-extras',
        group: 'Ações rápidas',
        title: 'Sala Sincronizada, Comparador A/B & Despertador',
        subtitle: 'Abrir aba Sync & Diferenciais no Audio Lab',
        icon: <Sparkles className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />,
        run: () => setActiveSection('audio-lab'),
      },
      {
        id: 'act-toggle-eq',
        group: 'Ações rápidas',
        title: eq.enabled ? 'Desativar Equalizador DSP' : 'Ativar Equalizador DSP',
        subtitle: `Estado atual: ${eq.enabled ? 'Ativo' : 'Desativado'} · Preset ${eq.presetId}`,
        icon: <Sliders className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />,
        run: () => setEqEnabled(!eq.enabled),
      },
      {
        id: 'act-expanded-player',
        group: 'Ações rápidas',
        title: 'Abrir Reprodutor Expandido',
        subtitle: 'Visualização imersiva com Modo Foco e Letras LRC',
        icon: <Music className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />,
        run: () => openExpandedPlayer(),
      },
      {
        id: 'act-shortcuts',
        group: 'Ações rápidas',
        title: 'Atalhos de teclado (?)',
        subtitle: 'Exibir lista completa de teclas de atalho globais',
        icon: <HelpCircle className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />,
        run: () => openShortcutsModal(),
      },
      {
        id: 'act-tokenizer',
        group: 'Ações rápidas',
        title: 'Abrir Tokenizador Local',
        subtitle: 'Analisar tokens, bytes UTF-8, palavras e exportar JSON',
        icon: <FileCode2 className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />,
        run: () => setActiveSection('tokenizer'),
      },
      {
        id: 'act-backup-lite',
        group: 'Ações rápidas',
        title: 'Exportar Backup Leve (JSON)',
        subtitle: 'Salvar metadados, playlists, pastas e configurações',
        icon: <Download className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />,
        run: () => {
          void storageDb.exportMetadataBackup().then((json) => {
            const blob = new Blob([json], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `nexus-backup-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(url);
            pushToast('Backup de metadados exportado.', 'success');
          });
        },
      },
      {
        id: 'act-memories',
        group: 'Ações rápidas',
        title: 'Ir para Memórias & Estatísticas',
        subtitle: 'Explorar linha do tempo, mapa de horários e artistas',
        icon: <Sparkles className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />,
        run: () => setActiveSection('memorias'),
      },
      {
        id: 'act-converter',
        group: 'Ações rápidas',
        title: 'Ir para Conversor Local',
        subtitle: 'Converter áudio (MP3/WAV/M4A/Opus) e imagens no navegador',
        icon: <RefreshCw className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />,
        run: () => setActiveSection('conversor'),
      },
      {
        id: 'act-transfer',
        group: 'Ações rápidas',
        title: 'Ir para Transferência P2P & LAN',
        subtitle: 'Enviar ou receber mídias por WebRTC direto ou rede local',
        icon: <Wifi className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />,
        run: () => setActiveSection('transferencia'),
      },
      {
        id: 'act-settings',
        group: 'Ações rápidas',
        title: 'Abrir Configurações & Theme Studio',
        subtitle: 'Temas, Auto-DJ, armazenamento, privacidade e atalhos',
        icon: <Settings className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />,
        run: () => setActiveSection('configuracoes'),
      },
    ];

    for (const act of quickActions) {
      const m = fuzzyScoreText(`${act.title} ${act.subtitle}`, q);
      if (m.matched) {
        results.push({ ...act, score: q ? m.score + 5 : 10 });
      }
    }

    if (q) {
      const mediaHits: CommandEntry[] = [];
      for (const m of library) {
        const match = fuzzyScoreText(`${m.title} ${m.artist} ${m.album} ${m.format}`, q);
        if (match.matched) {
          const icon =
            m.category === 'video' ? (
              <Film className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
            ) : m.category === 'image' ? (
              <ImageIcon className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
            ) : m.category === 'document' ? (
              <FileText className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
            ) : (
              <Music className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
            );
          const durStr = m.durationSec > 0 ? ` · ${formatDuration(m.durationSec)}` : '';
          mediaHits.push({
            id: `media-${m.id}`,
            group: 'Mídias',
            title: m.title,
            subtitle: `${m.artist} · ${m.album} · ${m.format}${durStr}`,
            score: match.score,
            mediaItem: m,
            icon,
            run: () => {
              if (m.category === 'music' || m.category === 'video') void playItem(m);
              else openPreviewModal(m);
            },
          });
        }
      }
      mediaHits.sort((a, b) => b.score - a.score);
      results.push(...mediaHits.slice(0, 10));

      const seenAlbums = new Set<string>();
      const seenArtists = new Set<string>();
      const albumArtistHits: CommandEntry[] = [];
      for (const m of library.filter((x) => x.category === 'music')) {
        const albumMatch = fuzzyScoreText(m.album, q);
        const albumKey = m.album.toLowerCase();
        if (albumMatch.matched && !seenAlbums.has(albumKey)) {
          seenAlbums.add(albumKey);
          albumArtistHits.push({
            id: `alb-${albumKey}`,
            group: 'Álbuns & Artistas',
            title: m.album,
            subtitle: `Álbum · ${m.artist}`,
            score: albumMatch.score,
            icon: <Disc3 className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />,
            run: () => setActiveSection('albuns'),
          });
        }
        const artistMatch = fuzzyScoreText(m.artist, q);
        const artistKey = m.artist.toLowerCase();
        if (artistMatch.matched && !seenArtists.has(artistKey)) {
          seenArtists.add(artistKey);
          albumArtistHits.push({
            id: `art-${artistKey}`,
            group: 'Álbuns & Artistas',
            title: m.artist,
            subtitle: 'Artista na biblioteca',
            score: artistMatch.score,
            icon: <Mic2 className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />,
            run: () => setActiveSection('artistas'),
          });
        }
      }
      albumArtistHits.sort((a, b) => b.score - a.score);
      results.push(...albumArtistHits.slice(0, 6));

      for (const pl of playlists) {
        const match = fuzzyScoreText(pl.name, q);
        if (match.matched) {
          results.push({
            id: `pl-${pl.id}`,
            group: 'Playlists & Pastas',
            title: pl.name,
            subtitle: `Playlist · ${pl.trackIds.length} faixa(s)`,
            score: match.score,
            icon: <ListMusic className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />,
            run: () => setActiveSection('playlists'),
          });
        }
      }

      for (const fld of folders) {
        const match = fuzzyScoreText(fld.name, q);
        if (match.matched) {
          results.push({
            id: `fld-${fld.id}`,
            group: 'Playlists & Pastas',
            title: fld.name,
            subtitle: 'Pasta local no File Manager',
            score: match.score,
            icon: <Folder className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />,
            run: () => setActiveSection('media-hub'),
          });
        }
      }
    }

    return results.slice(0, 22);
  }, [
    deferredQuery,
    eq.enabled,
    eq.presetId,
    folders,
    library,
    openAddContentModal,
    openExpandedPlayer,
    openPreviewModal,
    openShortcutsModal,
    playItem,
    playlists,
    pushToast,
    resolvedTheme.name,
    setActiveSection,
    setEqEnabled,
    toggleTheme,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [entries.length, deferredQuery]);

  const executeEntry = useCallback(
    (entry: CommandEntry) => {
      if (query.trim().length > 1) {
        recordSearchQuery(query.trim());
      }
      stopPreview();
      closeCommandPalette();
      entry.run();
    },
    [closeCommandPalette, query, recordSearchQuery, stopPreview]
  );

  useEffect(() => {
    if (!commandPaletteOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        stopPreview();
        closeCommandPalette();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (entries.length > 0 ? (prev + 1) % entries.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (entries.length > 0 ? (prev - 1 + entries.length) % entries.length : 0));
      } else if (e.key === 'Enter' && entries[selectedIndex]) {
        e.preventDefault();
        executeEntry(entries[selectedIndex]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeCommandPalette, commandPaletteOpen, entries, executeEntry, selectedIndex, stopPreview]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector(`[data-cmd-idx="${selectedIndex}"]`);
    if (activeEl instanceof HTMLElement) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  if (!commandPaletteOpen) return null;

  const recentFive = searchHistory.slice(0, 5);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Paleta de comandos e busca rápida"
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-black/65 backdrop-blur-xs"
      onClick={() => {
        stopPreview();
        closeCommandPalette();
      }}
    >
      <div
        className="w-full max-w-xl rounded-2xl border overflow-hidden flex flex-col nm-animate-in"
        style={{
          backgroundColor: 'var(--nm-surface-elevated)',
          borderColor: 'var(--nm-border)',
          boxShadow: 'var(--nm-shadow)',
          color: 'var(--nm-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-4 py-3 flex items-center gap-2.5 border-b"
          style={{ borderColor: 'var(--nm-border-subtle)' }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Busca fuzzy por músicas, álbuns, documentos ou comandos..."
            aria-label="Buscar na paleta de comandos"
            className="flex-1 bg-transparent text-sm outline-none"
            style={{ color: 'var(--nm-text)' }}
          />
          <button
            type="button"
            onClick={() => {
              stopPreview();
              closeCommandPalette();
            }}
            aria-label="Fechar paleta de comandos"
            className="p-1 rounded-md hover:opacity-80 cursor-pointer"
            style={{ color: 'var(--nm-text-secondary)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!query.trim() && recentFive.length > 0 && (
          <div
            className="px-4 py-2 border-b flex flex-wrap items-center gap-1.5"
            style={{ borderColor: 'var(--nm-border-subtle)', backgroundColor: 'var(--nm-surface)' }}
          >
            <span className="text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1 mr-1" style={{ color: 'var(--nm-text-muted)' }}>
              <Clock className="w-3 h-3" />
              Recentes:
            </span>
            {recentFive.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => setQuery(term)}
                className="px-2 py-0.5 rounded-md border text-[11px] cursor-pointer hover:opacity-85"
                style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
              >
                {term}
              </button>
            ))}
            <button
              type="button"
              onClick={clearSearchHistory}
              className="ml-auto text-[10px] cursor-pointer underline"
              style={{ color: 'var(--nm-text-muted)' }}
            >
              Limpar
            </button>
          </div>
        )}

        <div ref={listRef} className="max-h-[56vh] overflow-y-auto p-2 flex flex-col gap-0.5" role="listbox">
          {entries.length === 0 ? (
            <div className="py-10 text-center text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
              Nenhum resultado ou comando encontrado para &ldquo;{query}&rdquo;.
            </div>
          ) : (
            entries.map((item, idx) => {
              const showHeader = idx === 0 || entries[idx - 1].group !== item.group;
              const active = idx === selectedIndex;
              const isAudioPreviewable = item.mediaItem?.category === 'music' && Boolean(item.mediaItem.blobId);
              const isPreviewingThis = previewTrackId === item.mediaItem?.id;

              return (
                <React.Fragment key={item.id}>
                  {showHeader && (
                    <p
                      className="px-2.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em]"
                      style={{ color: 'var(--nm-text-muted)' }}
                    >
                      {item.group}
                    </p>
                  )}
                  <div
                    role="option"
                    aria-selected={active}
                    data-cmd-idx={idx}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className="w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--nm-accent-soft)' : 'transparent',
                      border: active ? '1px solid var(--nm-border)' : '1px solid transparent',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => executeEntry(item)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer py-0.5"
                    >
                      <span className="shrink-0">{item.icon}</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                          {item.title}
                        </p>
                        <p className="text-[11px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                          {item.subtitle}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isAudioPreviewable && item.mediaItem && (
                        <button
                          type="button"
                          aria-label={isPreviewingThis ? `Parar prévia de ${item.title}` : `Prévia de 15s de ${item.title}`}
                          onClick={(e) => void toggleTrackPreview(item.mediaItem!, e)}
                          className="px-2 py-1 rounded-md border text-[10px] font-mono-tabular flex items-center gap-1 cursor-pointer"
                          style={{
                            borderColor: isPreviewingThis ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                            color: isPreviewingThis ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)',
                          }}
                        >
                          {isPreviewingThis ? <Square className="w-2.5 h-2.5" fill="currentColor" /> : <Play className="w-2.5 h-2.5" fill="currentColor" />}
                          {isPreviewingThis ? `${previewSecLeft}s` : '15s'}
                        </button>
                      )}
                      <ArrowRight
                        className="w-3.5 h-3.5 shrink-0 transition-opacity"
                        style={{
                          color: 'var(--nm-accent-bright)',
                          opacity: active ? 1 : 0,
                        }}
                      />
                    </div>
                  </div>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div
          className="px-4 py-2 border-t flex items-center justify-between text-[11px]"
          style={{
            borderColor: 'var(--nm-border-subtle)',
            backgroundColor: 'var(--nm-surface)',
            color: 'var(--nm-text-muted)',
          }}
        >
          <span>↑↓ Navegar · Enter Executar · Prévia 15s</span>
          <span className="font-mono-tabular">Esc Fechar</span>
        </div>
      </div>
    </div>
  );
};
