import React, { useDeferredValue, useMemo, useState } from 'react';
import {
  Check,
  Disc3,
  Download,
  Eye,
  FolderOpen,
  Heart,
  Image as ImageIcon,
  Layers,
  RefreshCw,
  Search,
  Share2,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { MediaItem } from '../types/media';
import { formatBytes, normalizeSearchText, sanitizeFilename } from '../utils/classifier';
import { EmptyState } from './EmptyState';
import { MediaArtwork } from './NeutralCover';

type GallerySort = 'recent' | 'title' | 'size';

export const GalleryView: React.FC = () => {
  const {
    library,
    folders,
    collections,
    settings,
    updateSettings,
    openPreviewModal,
    toggleFavorite,
    removeMediaFromLibrary,
    addItemsToCollection,
    createCollection,
    updateMediaMetadata,
    getBlobForMedia,
    setActiveSection,
    openAddContentModal,
    requestConfirm,
    pushToast,
  } = useNexus();

  const [query, setQuery] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sortBy, setSortBy] = useState<GallerySort>('recent');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [assignCoverSource, setAssignCoverSource] = useState<MediaItem | null>(null);
  const [targetTrackId, setTargetTrackId] = useState<string>('');
  const deferredQuery = useDeferredValue(query);

  const images = useMemo(() => {
    let list = library.filter((m) => m.category === 'image');
    if (favoritesOnly) {
      list = list.filter((m) => m.favorite);
    }
    if (folderFilter !== 'all') {
      list = folderFilter === 'root' ? list.filter((m) => !m.folderId) : list.filter((m) => m.folderId === folderFilter);
    }
    const q = normalizeSearchText(deferredQuery);
    if (q) {
      list = list.filter(
        (m) =>
          normalizeSearchText(m.title).includes(q) ||
          normalizeSearchText(m.format).includes(q) ||
          normalizeSearchText(m.relativePath).includes(q)
      );
    }
    const sorted = [...list];
    if (sortBy === 'title') sorted.sort((a, b) => a.title.localeCompare(b.title));
    else if (sortBy === 'size') sorted.sort((a, b) => b.sizeBytes - a.sizeBytes);
    else sorted.sort((a, b) => b.addedAt - a.addedAt);
    return sorted;
  }, [deferredQuery, favoritesOnly, folderFilter, library, sortBy]);

  const audioTargets = useMemo(() => library.filter((m) => m.category === 'music' || m.category === 'video'), [library]);

  const gridColsClass =
    settings.albumGridScale === 'sm'
      ? 'grid-cols-2 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6'
      : settings.albumGridScale === 'lg'
      ? 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3'
      : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4';

  const handleDownloadImage = async (item: MediaItem) => {
    const blob = await getBlobForMedia(item);
    if (!blob) {
      pushToast('Imagem local sem binário anexado para download.', 'warning');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFilename(item.title)}.${sanitizeFilename(item.format.toLowerCase())}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleShareImage = async (item: MediaItem) => {
    const blob = await getBlobForMedia(item);
    if (!blob) {
      pushToast('Imagem local sem binário anexado para compartilhamento.', 'warning');
      return;
    }
    const file = new File([blob], `${sanitizeFilename(item.title)}.${sanitizeFilename(item.format.toLowerCase())}`, {
      type: blob.type || item.mimeType,
    });
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ title: item.title, files: [file] });
        return;
      } catch {
        // User cancelled or share unsupported; fall back to download
      }
    }
    await handleDownloadImage(item);
  };

  const handleAssignAsCover = async () => {
    if (!assignCoverSource || !targetTrackId) return;
    let coverUrl = assignCoverSource.coverUrl;
    if (!coverUrl && assignCoverSource.blobId) {
      const blob = await getBlobForMedia(assignCoverSource);
      if (blob) {
        coverUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
          reader.onerror = () => resolve('');
          reader.readAsDataURL(blob);
        });
      }
    }
    if (!coverUrl) {
      pushToast('Não foi possível extrair miniatura desta imagem para capa.', 'warning');
      return;
    }
    await updateMediaMetadata(targetTrackId, { coverUrl });
    pushToast('Capa aplicada com sucesso à mídia selecionada.', 'success');
    setAssignCoverSource(null);
    setTargetTrackId('');
  };

  const handleAddBatchToCollection = async (colId: string) => {
    if (!colId || selectedIds.length === 0) return;
    await addItemsToCollection(colId, selectedIds);
    setSelectedIds([]);
  };

  return (
    <div className="flex flex-col gap-4 nm-animate-in">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2" style={{ color: 'var(--nm-text)' }}>
            <ImageIcon className="w-6 h-6" style={{ color: 'var(--nm-accent-bright)' }} />
            Galeria de Imagens ({images.length})
          </h1>
          <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
            Visualizador em lightbox com zoom, slideshow, organização em coleções e definição rápida de capa para álbuns.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSection('conversor')}
            className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Converter Imagens
          </button>
          <button
            type="button"
            onClick={() => openAddContentModal('files')}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
          >
            <UploadCloud className="w-3.5 h-3.5" />
            Adicionar conteúdo
          </button>
        </div>
      </div>

      {/* Filters, Sort, Favorites & Scale */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--nm-text-secondary)' }} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nome, formato ou pasta..."
              aria-label="Buscar imagens"
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border text-xs outline-none"
              style={{
                backgroundColor: 'var(--nm-surface)',
                borderColor: 'var(--nm-border-subtle)',
                color: 'var(--nm-text)',
              }}
            />
          </div>

          {folders.length > 0 && (
            <select
              aria-label="Filtrar por pasta"
              value={folderFilter}
              onChange={(e) => setFolderFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border text-xs outline-none cursor-pointer"
              style={{
                backgroundColor: 'var(--nm-surface)',
                borderColor: 'var(--nm-border-subtle)',
                color: 'var(--nm-text)',
              }}
            >
              <option value="all">Todas as pastas</option>
              <option value="root">Sem pasta</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Ordenar imagens"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as GallerySort)}
            className="px-2.5 py-1.5 rounded-lg border text-xs outline-none cursor-pointer"
            style={{
              backgroundColor: 'var(--nm-surface)',
              borderColor: 'var(--nm-border-subtle)',
              color: 'var(--nm-text)',
            }}
          >
            <option value="recent">Mais recentes</option>
            <option value="title">Nome (A–Z)</option>
            <option value="size">Maior tamanho</option>
          </select>

          <button
            type="button"
            onClick={() => setFavoritesOnly((v) => !v)}
            className="px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 cursor-pointer"
            style={{
              backgroundColor: favoritesOnly ? 'var(--nm-accent-soft)' : 'var(--nm-surface)',
              borderColor: favoritesOnly ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
              color: favoritesOnly ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)',
            }}
          >
            <Heart className="w-3.5 h-3.5" fill={favoritesOnly ? 'currentColor' : 'none'} />
            Favoritas
          </button>
        </div>

        <div className="flex items-center gap-1">
          {(['sm', 'md', 'lg'] as const).map((sz) => (
            <button
              key={sz}
              type="button"
              onClick={() => updateSettings({ albumGridScale: sz })}
              className="px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer"
              style={{
                backgroundColor: settings.albumGridScale === sz ? 'var(--nm-accent)' : 'var(--nm-surface)',
                borderColor: 'var(--nm-border-subtle)',
                color: settings.albumGridScale === sz ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
              }}
            >
              {sz === 'sm' ? 'Compacto' : sz === 'md' ? 'Médio' : 'Grande'}
            </button>
          ))}
        </div>
      </div>

      {/* Multi-select batch action bar */}
      {selectedIds.length > 0 && (
        <div
          className="rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
        >
          <span className="font-medium">{selectedIds.length} imagem(ns) selecionada(s)</span>
          <div className="flex flex-wrap items-center gap-2">
            {collections.length > 0 ? (
              <select
                aria-label="Adicionar selecionadas à coleção"
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) void handleAddBatchToCollection(e.target.value);
                  e.target.value = '';
                }}
                className="px-2.5 py-1 rounded-lg border text-xs outline-none cursor-pointer"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <option value="">+ Adicionar à Coleção...</option>
                {collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : (
              <button
                type="button"
                onClick={() =>
                  void createCollection('Galeria Selecionada').then((c) => addItemsToCollection(c.id, selectedIds)).then(() => setSelectedIds([]))
                }
                className="px-2.5 py-1 rounded-lg border text-xs flex items-center gap-1 cursor-pointer"
                style={{ borderColor: 'var(--nm-border-subtle)' }}
              >
                <Layers className="w-3.5 h-3.5" />
                Criar Coleção com Seleção
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                requestConfirm({
                  title: 'Remover imagens selecionadas',
                  message: `Remover ${selectedIds.length} imagem(ns) do armazenamento local?`,
                  confirmLabel: 'Remover',
                  destructive: true,
                  onConfirm: () => {
                    selectedIds.forEach((id) => void removeMediaFromLibrary(id));
                    setSelectedIds([]);
                  },
                })
              }
              className="px-2.5 py-1 rounded-lg border text-xs flex items-center gap-1 cursor-pointer"
              style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-error)' }}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remover
            </button>
            <button type="button" onClick={() => setSelectedIds([])} className="px-2 py-1 text-[11px] cursor-pointer" style={{ color: 'var(--nm-text-secondary)' }}>
              Limpar
            </button>
          </div>
        </div>
      )}

      {images.length === 0 ? (
        <EmptyState
          icon={<ImageIcon className="w-6 h-6" />}
          title="Sua galeria ainda está vazia"
          description="Adicione imagens PNG, JPG, WEBP ou GIF do seu dispositivo para navegar em lightbox com zoom, slideshow e definição de capa."
          primaryAction={{
            label: 'Adicionar imagens',
            onClick: () => openAddContentModal('files'),
            icon: <UploadCloud className="w-3.5 h-3.5" />,
          }}
        />
      ) : (
        <div className={`grid ${gridColsClass} gap-3`}>
          {images.map((item) => {
            const checked = selectedIds.includes(item.id);
            return (
              <div
                key={item.id}
                className="rounded-xl border overflow-hidden flex flex-col group"
                style={{ backgroundColor: 'var(--nm-surface)', borderColor: checked ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)' }}
              >
                <div className="relative aspect-square w-full overflow-hidden">
                  <button
                    type="button"
                    onClick={() => openPreviewModal(item)}
                    aria-label={`Abrir ${item.title}`}
                    className="w-full h-full block cursor-pointer"
                  >
                    <MediaArtwork
                      src={item.coverUrl}
                      alt={item.title}
                      kind="image"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      iconSize={28}
                    />
                  </button>
                  <button
                    type="button"
                    aria-label={`Selecionar ${item.title}`}
                    onClick={() =>
                      setSelectedIds((prev) => (prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id]))
                    }
                    className="absolute top-2 left-2 w-6 h-6 rounded-md border flex items-center justify-center cursor-pointer"
                    style={{
                      backgroundColor: checked ? 'var(--nm-accent)' : 'rgba(0,0,0,0.58)',
                      borderColor: 'rgba(255,255,255,0.35)',
                      color: checked ? 'var(--nm-accent-btn-text)' : '#FFFFFF',
                    }}
                  >
                    {checked && <Check className="w-3.5 h-3.5" />}
                  </button>
                  <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded text-[10px] font-mono-tabular font-semibold bg-black/70 text-white">
                    {item.format}
                  </span>
                </div>

                <div className="p-2.5 flex flex-col gap-1">
                  <p className="text-xs font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                    {item.title}
                  </p>
                  <p className="text-[10px] font-mono-tabular truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                    {item.technical.resolution ? `${item.technical.resolution} · ` : ''}
                    {formatBytes(item.sizeBytes)}
                  </p>
                  {item.relativePath && (
                    <p className="text-[10px] truncate flex items-center gap-1" style={{ color: 'var(--nm-text-muted)' }}>
                      <FolderOpen className="w-3 h-3 shrink-0" />
                      {item.relativePath}
                    </p>
                  )}

                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        aria-label={`Favoritar ${item.title}`}
                        onClick={() => void toggleFavorite(item.id)}
                        className="p-1 rounded cursor-pointer"
                        style={{ color: item.favorite ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)' }}
                      >
                        <Heart className="w-3.5 h-3.5" fill={item.favorite ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Abrir lightbox ${item.title}`}
                        onClick={() => openPreviewModal(item)}
                        className="p-1 rounded cursor-pointer"
                        style={{ color: 'var(--nm-text-secondary)' }}
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Definir ${item.title} como capa`}
                        title="Usar como capa de música/álbum"
                        onClick={() => {
                          setAssignCoverSource(item);
                          setTargetTrackId(audioTargets[0]?.id ?? '');
                        }}
                        className="p-1 rounded cursor-pointer"
                        style={{ color: 'var(--nm-text-secondary)' }}
                      >
                        <Disc3 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {item.blobId && (
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          aria-label={`Compartilhar ${item.title}`}
                          onClick={() => void handleShareImage(item)}
                          className="p-1 rounded cursor-pointer"
                          style={{ color: 'var(--nm-text-secondary)' }}
                        >
                          <Share2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Baixar ${item.title}`}
                          onClick={() => void handleDownloadImage(item)}
                          className="p-1 rounded cursor-pointer"
                          style={{ color: 'var(--nm-text-secondary)' }}
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Assign Cover Modal */}
      {assignCoverSource && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Aplicar imagem como capa"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setAssignCoverSource(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border p-5 flex flex-col gap-3 nm-animate-in"
            style={{ backgroundColor: 'var(--nm-surface-elevated)', borderColor: 'var(--nm-border)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-base font-bold">Usar imagem como capa</h3>
            <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
              Escolha a faixa ou vídeo que receberá &ldquo;{assignCoverSource.title}&rdquo; como capa local.
            </p>
            <select
              aria-label="Selecionar mídia destino"
              value={targetTrackId}
              onChange={(e) => setTargetTrackId(e.target.value)}
              className="px-3 py-2 rounded-lg border text-xs outline-none"
              style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
            >
              {audioTargets.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} — {m.artist}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAssignCoverSource(null)}
                className="px-3 py-1.5 rounded-lg border text-xs cursor-pointer"
                style={{ borderColor: 'var(--nm-border-subtle)' }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleAssignAsCover()}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                Aplicar Capa
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
