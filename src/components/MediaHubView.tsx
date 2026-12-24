import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Check,
  Clock,
  Download,
  Edit3,
  Eye,
  FileText,
  Film,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Heart,
  Image as ImageIcon,
  Inbox,
  Layers,
  LayoutGrid,
  List,
  Music,
  Play,
  Plus,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { storageDb } from '../services/storageDb';
import { MediaCategory, MediaItem } from '../types/media';
import { formatBytes, formatDuration, normalizeSearchText, sanitizeFilename } from '../utils/classifier';
import { formatLocalizedDate, translate } from '../utils/i18n';
import { EmptyState } from './EmptyState';
import { MediaArtwork } from './NeutralCover';

type HubTab =
  | 'overview'
  | 'music'
  | 'video'
  | 'image'
  | 'document'
  | 'archive'
  | 'other'
  | 'recent'
  | 'favorites'
  | 'downloads'
  | 'folders'
  | 'collections'
  | 'pending';

const CATEGORY_OPTIONS: { value: MediaCategory; label: string }[] = [
  { value: 'music', label: 'Música' },
  { value: 'video', label: 'Vídeo' },
  { value: 'image', label: 'Imagem' },
  { value: 'document', label: 'Documento' },
  { value: 'archive', label: 'Compactado' },
  { value: 'other', label: 'Outro' },
];

const PAGE_SIZE = 24;

export const MediaHubView: React.FC = () => {
  const {
    library,
    libraryLoading,
    folders,
    collections,
    downloads,
    storageStats,
    settings,
    importFiles,
    playItem,
    openPreviewModal,
    removeMediaFromLibrary,
    updateMediaMetadata,
    createFolder,
    renameFolder,
    deleteFolder,
    moveMediaToFolder,
    createCollection,
    deleteCollection,
    addItemsToCollection,
    removeItemFromCollection,
    confirmInboxImport,
    getBlobForMedia,
    setActiveSection,
    openAddContentModal,
    pushToast,
    requestConfirm,
  } = useNexus();

  const [activeTab, setActiveTab] = useState<HubTab>('overview');
  const [selectedFolderId, setSelectedFolderId] = useState<string>('all');
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>('all');
  const [newCollectionName, setNewCollectionName] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [hubQuery, setHubQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [dragActive, setDragActive] = useState(false);

  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const deferredQuery = useDeferredValue(hubQuery);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [activeTab, selectedFolderId, deferredQuery]);

  const counts = useMemo(() => {
    const map: Record<string, { count: number; bytes: number }> = {
      all: { count: library.length, bytes: 0 },
      music: { count: 0, bytes: 0 },
      video: { count: 0, bytes: 0 },
      image: { count: 0, bytes: 0 },
      document: { count: 0, bytes: 0 },
      archive: { count: 0, bytes: 0 },
      other: { count: 0, bytes: 0 },
    };
    let latestAdded = 0;
    for (const item of library) {
      map.all.bytes += item.sizeBytes;
      map[item.category].count += 1;
      map[item.category].bytes += item.sizeBytes;
      if (item.addedAt > latestAdded) latestAdded = item.addedAt;
    }
    return { map, latestAdded };
  }, [library]);

  const pendingDownloads = useMemo(
    () =>
      downloads.filter(
        (d) => d.status === 'inbox' || d.status === 'duplicate' || d.status === 'downloading' || d.status === 'paused'
      ),
    [downloads]
  );

  const savedOnlyDownloads = useMemo(
    () => downloads.filter((d) => d.status === 'downloads-only' || (d.source === 'url' && d.status === 'completed')),
    [downloads]
  );

  const filteredItems = useMemo(() => {
    let base: MediaItem[] = library;
    if (
      activeTab === 'music' ||
      activeTab === 'video' ||
      activeTab === 'image' ||
      activeTab === 'document' ||
      activeTab === 'archive' ||
      activeTab === 'other'
    ) {
      base = library.filter((m) => m.category === activeTab);
    } else if (activeTab === 'recent') {
      base = [...library].sort((a, b) => b.addedAt - a.addedAt);
    } else if (activeTab === 'favorites') {
      base = library.filter((m) => m.favorite);
    } else if (activeTab === 'folders') {
      base =
        selectedFolderId === 'all'
          ? library
          : selectedFolderId === 'unassigned'
          ? library.filter((m) => !m.folderId)
          : library.filter((m) => m.folderId === selectedFolderId);
    } else if (activeTab === 'collections') {
      if (selectedCollectionId === 'all') {
        base = library;
      } else {
        const col = collections.find((c) => c.id === selectedCollectionId);
        const setIds = new Set(col?.itemIds ?? []);
        base = library.filter((m) => setIds.has(m.id));
      }
    }

    const q = normalizeSearchText(deferredQuery);
    if (!q) return base;
    return base.filter(
      (m) =>
        normalizeSearchText(m.title).includes(q) ||
        normalizeSearchText(m.artist).includes(q) ||
        normalizeSearchText(m.album).includes(q) ||
        normalizeSearchText(m.format).includes(q) ||
        normalizeSearchText(m.relativePath).includes(q)
    );
  }, [activeTab, collections, deferredQuery, library, selectedCollectionId, selectedFolderId]);

  const visible = useMemo(() => filteredItems.slice(0, visibleCount), [filteredItems, visibleCount]);

  const tabs: {
    id: HubTab;
    label: string;
    count?: number;
    icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  }[] = [
    { id: 'overview', label: 'Visão geral', count: library.length, icon: Layers },
    { id: 'music', label: 'Músicas', count: counts.map.music.count, icon: Music },
    { id: 'video', label: 'Vídeos', count: counts.map.video.count, icon: Film },
    { id: 'image', label: 'Imagens', count: counts.map.image.count, icon: ImageIcon },
    { id: 'document', label: 'Documentos', count: counts.map.document.count, icon: FileText },
    { id: 'archive', label: 'Compactados', count: counts.map.archive.count, icon: Archive },
    { id: 'other', label: 'Outros', count: counts.map.other.count, icon: Layers },
    { id: 'recent', label: 'Recentes', icon: Clock },
    { id: 'favorites', label: 'Favoritos', count: library.filter((m) => m.favorite).length, icon: Heart },
    { id: 'downloads', label: 'Downloads', count: savedOnlyDownloads.length, icon: Download },
    { id: 'folders', label: 'Pastas', count: folders.length, icon: Folder },
    { id: 'collections', label: 'Coleções', count: collections.length, icon: Layers },
    { id: 'pending', label: 'Pendentes', count: pendingDownloads.length, icon: Inbox },
  ];

  const handleBackupExport = async (full: boolean) => {
    setBackupBusy(true);
    try {
      let jsonText = '';
      let skipped: string[] = [];
      if (full) {
        const res = await storageDb.exportFullBackup();
        jsonText = res.json;
        skipped = res.skippedLargeFiles;
      } else {
        jsonText = await storageDb.exportMetadataBackup();
      }
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nexus-${full ? 'full' : 'metadata'}-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast(
        full
          ? skipped.length > 0
            ? `Backup completo exportado (${skipped.length} arquivo(s) >50 MB omitido(s) do JSON).`
            : 'Backup completo (arquivos + metadados + SHA-256) exportado.'
          : 'Backup leve (metadados, pastas e playlists) exportado.',
        'success'
      );
    } catch {
      pushToast('Não foi possível gerar o backup JSON.', 'error');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleDownloadOriginal = async (item: MediaItem) => {
    const blob = await getBlobForMedia(item);
    if (!blob) {
      pushToast('Arquivo binário local indisponível para download.', 'warning');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFilename(item.title)}.${sanitizeFilename(item.format.toLowerCase())}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const usagePct =
    storageStats.usage !== null && storageStats.quota !== null && storageStats.quota > 0
      ? Math.min(100, Math.round((storageStats.usage / storageStats.quota) * 100))
      : 0;

  return (
    <div className="flex flex-col gap-5 nm-animate-in">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--nm-text)' }}>
            {translate(settings.language, 'file_manager_title')}
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--nm-text-secondary)' }}>
            {translate(settings.language, 'file_manager_subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handleBackupExport(false)}
            className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
          >
            <Download className="w-3.5 h-3.5" />
            Backup Leve
          </button>
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handleBackupExport(true)}
            className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            style={{ borderColor: 'var(--nm-accent)', color: 'var(--nm-accent-bright)' }}
          >
            <HardDrive className="w-3.5 h-3.5" />
            Backup Completo
          </button>
          <button
            type="button"
            onClick={() => openAddContentModal('files')}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
          >
            Adicionar conteúdo
          </button>
        </div>
      </div>

      {/* Category & View Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className="px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer transition-colors"
              style={{
                backgroundColor: active ? 'var(--nm-accent)' : 'var(--nm-surface)',
                borderColor: active ? 'var(--nm-accent)' : 'var(--nm-border-subtle)',
                color: active ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
              }}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
              {t.count !== undefined && (
                <span className="font-mono-tabular text-[10px] opacity-85">({t.count})</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Overview Dashboard */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div
            className="rounded-xl border p-4 flex flex-col gap-1"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            <span className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
              Total de Arquivos
            </span>
            <span className="font-mono-tabular text-2xl font-bold" style={{ color: 'var(--nm-text)' }}>
              {library.length}
            </span>
            <span className="text-[11px]" style={{ color: 'var(--nm-text-muted)' }}>
              {folders.length} pasta(s) virtual(is) · {counts.map.document.count} doc(s)
            </span>
          </div>

          <div
            className="rounded-xl border p-4 flex flex-col gap-1.5"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
              <span>Armazenamento IndexedDB</span>
              <span className="font-mono-tabular">{storageStats.available ? `${usagePct}%` : '—'}</span>
            </div>
            <span className="font-mono-tabular text-lg font-bold" style={{ color: 'var(--nm-text)' }}>
              {storageStats.usage !== null ? formatBytes(storageStats.usage) : 'Indisponível'}
            </span>
            <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--nm-slider-track)' }}>
              <div
                className="h-full"
                style={{ width: `${storageStats.available ? Math.max(2, usagePct) : 0}%`, backgroundColor: 'var(--nm-accent-bright)' }}
              />
            </div>
            <span className="text-[10px] font-mono-tabular" style={{ color: 'var(--nm-text-muted)' }}>
              Cota estimada: {storageStats.quota !== null ? formatBytes(storageStats.quota) : 'Indisponível'}
            </span>
          </div>

          <div
            className="rounded-xl border p-4 flex flex-col gap-1"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            <span className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
              Última Importação
            </span>
            <span className="font-mono-tabular text-sm font-semibold pt-1" style={{ color: 'var(--nm-text)' }}>
              {counts.latestAdded > 0 ? formatLocalizedDate(counts.latestAdded, settings.language) : '—'}
            </span>
            <span className="text-[11px]" style={{ color: 'var(--nm-text-muted)' }}>
              Classificação via magic bytes ativa
            </span>
          </div>

          <div
            className="rounded-xl border p-4 flex flex-col justify-between gap-2"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            <span className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
              Recebimento & Fila
            </span>
            <div className="flex items-baseline justify-between">
              <span className="font-mono-tabular text-2xl font-bold" style={{ color: 'var(--nm-accent-bright)' }}>
                {pendingDownloads.length}
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('pending')}
                className="text-xs font-medium hover:underline cursor-pointer"
                style={{ color: 'var(--nm-accent-bright)' }}
              >
                Revisar pendentes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (e.dataTransfer.files?.length) {
            const targetFld = activeTab === 'folders' && selectedFolderId !== 'all' && selectedFolderId !== 'unassigned'
              ? selectedFolderId
              : undefined;
            void importFiles(e.dataTransfer.files, 'drop', undefined, targetFld);
            setActiveSection('download-center');
          }
        }}
        className="rounded-xl border border-dashed p-4 flex flex-wrap items-center justify-between gap-3"
        style={{
          backgroundColor: 'var(--nm-surface)',
          borderColor: dragActive ? 'var(--nm-accent-bright)' : 'var(--nm-border)',
        }}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              const targetFld = activeTab === 'folders' && selectedFolderId !== 'all' && selectedFolderId !== 'unassigned'
                ? selectedFolderId
                : undefined;
              void importFiles(e.target.files, 'upload', undefined, targetFld);
              setActiveSection('download-center');
              e.target.value = '';
            }
          }}
        />
        <div className="flex items-center gap-3 min-w-0">
          <UploadCloud className="w-6 h-6 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />
          <div className="min-w-0">
            <p className="text-xs font-semibold" style={{ color: 'var(--nm-text)' }}>
              Importação rápida para o NEXUS FILE MANAGER
            </p>
            <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
              Arquivos compactados (.ZIP/.RAR/.7Z) e documentos (.DOCX/.EPUB) nunca são executados nem extraídos automaticamente.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
          style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
        >
          Selecionar Arquivos
        </button>
      </div>

      {/* Virtual Folders Management Section */}
      {activeTab === 'folders' && (
        <section
          aria-label="Pastas virtuais"
          className="rounded-xl border p-4 flex flex-col gap-3"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold flex items-center gap-2" style={{ color: 'var(--nm-text)' }}>
              <FolderPlus className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
              Organização em Pastas Locais ({folders.length})
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newFolderName.trim()) return;
                void createFolder(newFolderName).then((f) => {
                  setSelectedFolderId(f.id);
                  setNewFolderName('');
                });
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Nova pasta..."
                aria-label="Nome da nova pasta"
                className="px-3 py-1.5 rounded-lg border text-xs outline-none w-44"
                style={{
                  backgroundColor: 'var(--nm-surface-muted)',
                  borderColor: 'var(--nm-border-subtle)',
                  color: 'var(--nm-text)',
                }}
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                Criar
              </button>
            </form>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedFolderId('all')}
              className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: selectedFolderId === 'all' ? 'var(--nm-accent)' : 'var(--nm-surface-muted)',
                borderColor: 'var(--nm-border-subtle)',
                color: selectedFolderId === 'all' ? 'var(--nm-accent-btn-text)' : 'var(--nm-text)',
              }}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Todos ({library.length})
            </button>
            <button
              type="button"
              onClick={() => setSelectedFolderId('unassigned')}
              className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: selectedFolderId === 'unassigned' ? 'var(--nm-accent)' : 'var(--nm-surface-muted)',
                borderColor: 'var(--nm-border-subtle)',
                color: selectedFolderId === 'unassigned' ? 'var(--nm-accent-btn-text)' : 'var(--nm-text)',
              }}
            >
              Raiz sem pasta ({library.filter((m) => !m.folderId).length})
            </button>

            {folders.map((fld) => {
              const active = selectedFolderId === fld.id;
              const count = library.filter((m) => m.folderId === fld.id).length;
              return (
                <div
                  key={fld.id}
                  className="rounded-lg border px-2.5 py-1 flex items-center gap-1.5 text-xs"
                  style={{
                    backgroundColor: active ? 'var(--nm-accent-soft)' : 'var(--nm-surface-muted)',
                    borderColor: active ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                    color: 'var(--nm-text)',
                  }}
                >
                  {renamingFolderId === fld.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void renameFolder(fld.id, renameDraft);
                        setRenamingFolderId(null);
                      }}
                      className="flex items-center gap-1"
                    >
                      <input
                        type="text"
                        value={renameDraft}
                        autoFocus
                        onChange={(e) => setRenameDraft(e.target.value)}
                        className="px-1.5 py-0.5 rounded border text-xs w-28 outline-none"
                        style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
                      />
                      <button type="submit" aria-label="Salvar nome da pasta" className="p-0.5 cursor-pointer">
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => setRenamingFolderId(null)} aria-label="Cancelar" className="p-0.5 cursor-pointer">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setSelectedFolderId(fld.id)}
                        className="flex items-center gap-1.5 font-medium cursor-pointer"
                      >
                        <Folder className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
                        <span>{fld.name}</span>
                        <span className="font-mono-tabular text-[10px] opacity-75">({count})</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Renomear pasta ${fld.name}`}
                        onClick={() => {
                          setRenamingFolderId(fld.id);
                          setRenameDraft(fld.name);
                        }}
                        className="p-1 opacity-75 hover:opacity-100 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Excluir pasta ${fld.name}`}
                        onClick={() =>
                          requestConfirm({
                            title: 'Excluir pasta',
                            message: `Excluir a pasta "${fld.name}"? Os ${count} arquivo(s) permanecerão seguros na biblioteca.`,
                            confirmLabel: 'Excluir Pasta',
                            destructive: true,
                            onConfirm: () => {
                              if (selectedFolderId === fld.id) setSelectedFolderId('all');
                              void deleteFolder(fld.id);
                            },
                          })
                        }
                        className="p-1 cursor-pointer"
                        style={{ color: 'var(--nm-error)' }}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Nexus Collections Management Section */}
      {activeTab === 'collections' && (
        <section
          aria-label="Coleções personalizadas"
          className="rounded-xl border p-4 flex flex-col gap-3"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold flex items-center gap-2" style={{ color: 'var(--nm-text)' }}>
              <Layers className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
              Coleções Mistas ({collections.length})
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newCollectionName.trim()) return;
                void createCollection(newCollectionName).then((c) => {
                  setSelectedCollectionId(c.id);
                  setNewCollectionName('');
                });
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                placeholder="Nova coleção..."
                aria-label="Nome da nova coleção"
                className="px-3 py-1.5 rounded-lg border text-xs outline-none w-44"
                style={{
                  backgroundColor: 'var(--nm-surface-muted)',
                  borderColor: 'var(--nm-border-subtle)',
                  color: 'var(--nm-text)',
                }}
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                Criar
              </button>
            </form>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedCollectionId('all')}
              className="px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: selectedCollectionId === 'all' ? 'var(--nm-accent)' : 'var(--nm-surface-muted)',
                borderColor: 'var(--nm-border-subtle)',
                color: selectedCollectionId === 'all' ? 'var(--nm-accent-btn-text)' : 'var(--nm-text)',
              }}
            >
              Todos os itens ({library.length})
            </button>
            {collections.map((col) => {
              const active = selectedCollectionId === col.id;
              return (
                <div
                  key={col.id}
                  className="rounded-lg border px-2.5 py-1 flex items-center gap-1.5 text-xs"
                  style={{
                    backgroundColor: active ? 'var(--nm-accent-soft)' : 'var(--nm-surface-muted)',
                    borderColor: active ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedCollectionId(col.id)}
                    className="font-medium cursor-pointer"
                  >
                    {col.name} <span className="font-mono-tabular text-[10px] opacity-75">({col.itemIds.length})</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Excluir coleção ${col.name}`}
                    onClick={() =>
                      requestConfirm({
                        title: 'Excluir coleção',
                        message: `Remover a coleção "${col.name}"? Os arquivos permanecerão intactos na biblioteca.`,
                        confirmLabel: 'Excluir Coleção',
                        destructive: true,
                        onConfirm: () => {
                          if (selectedCollectionId === col.id) setSelectedCollectionId('all');
                          void deleteCollection(col.id);
                        },
                      })
                    }
                    className="p-0.5 cursor-pointer"
                    style={{ color: 'var(--nm-error)' }}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Downloads-only & Pending Views */}
      {activeTab === 'downloads' && (
        <section
          aria-label="Arquivos mantidos em Downloads"
          className="rounded-xl border p-4 flex flex-col gap-3"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold" style={{ color: 'var(--nm-text)' }}>
              Itens em Downloads ({savedOnlyDownloads.length})
            </h2>
            <button
              type="button"
              onClick={() => setActiveSection('download-center')}
              className="text-xs font-medium hover:underline cursor-pointer"
              style={{ color: 'var(--nm-accent-bright)' }}
            >
              Ir ao Download Center
            </button>
          </div>
          {savedOnlyDownloads.length === 0 ? (
            <EmptyState
              compact
              title="Nenhum download registrado"
              description="Arquivos salvos apenas na pasta de downloads externa aparecerão aqui."
            />
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--nm-border-subtle)' }}>
              {savedOnlyDownloads.map((d) => (
                <div key={d.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                      {d.fileName}
                    </p>
                    <p className="text-[11px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                      {d.format} · {formatBytes(d.sizeBytes)} · {d.status === 'downloads-only' ? 'Somente Downloads' : 'Adicionado à Biblioteca'}
                    </p>
                  </div>
                  {d.status === 'downloads-only' && (
                    <button
                      type="button"
                      onClick={() => void confirmInboxImport(d.id, d.chosenCategory)}
                      className="px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                    >
                      Promover para Biblioteca
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === 'pending' && (
        <section
          aria-label="Importações pendentes"
          className="rounded-xl border p-4 flex flex-col gap-3"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold" style={{ color: 'var(--nm-text)' }}>
              Importações Pendentes & Revisões ({pendingDownloads.length})
            </h2>
            <button
              type="button"
              onClick={() => setActiveSection('download-center')}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
            >
              Gerenciar no Download Center
            </button>
          </div>
          {pendingDownloads.length === 0 ? (
            <EmptyState
              compact
              title="Sem importações pendentes"
              description="Novos arquivos aguardando revisão ou classificação aparecerão aqui."
            />
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--nm-border-subtle)' }}>
              {pendingDownloads.map((d) => (
                <div key={d.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{d.fileName}</p>
                    <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                      Status: {d.status} · {formatBytes(d.sizeBytes)}
                    </p>
                  </div>
                  {d.status === 'inbox' && (
                    <button
                      type="button"
                      onClick={() => void confirmInboxImport(d.id, d.chosenCategory)}
                      className="px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                    >
                      Importar Agora
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Search & View Switcher for File Browser */}
      {activeTab !== 'downloads' && activeTab !== 'pending' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--nm-text-secondary)' }} />
              <input
                type="search"
                value={hubQuery}
                onChange={(e) => setHubQuery(e.target.value)}
                placeholder="Filtrar arquivos no File Manager..."
                aria-label="Filtrar arquivos no File Manager"
                className="w-full pl-9 pr-3 py-1.5 rounded-lg border text-xs outline-none"
                style={{
                  backgroundColor: 'var(--nm-surface)',
                  borderColor: 'var(--nm-border-subtle)',
                  color: 'var(--nm-text)',
                }}
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                {filteredItems.length} arquivo(s)
              </span>
              <button
                type="button"
                aria-label="Modo lista"
                onClick={() => setViewMode('list')}
                className="p-1.5 rounded-lg border cursor-pointer"
                style={{
                  backgroundColor: viewMode === 'list' ? 'var(--nm-accent)' : 'var(--nm-surface)',
                  borderColor: 'var(--nm-border-subtle)',
                  color: viewMode === 'list' ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
                }}
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Modo grade"
                onClick={() => setViewMode('grid')}
                className="p-1.5 rounded-lg border cursor-pointer"
                style={{
                  backgroundColor: viewMode === 'grid' ? 'var(--nm-accent)' : 'var(--nm-surface)',
                  borderColor: 'var(--nm-border-subtle)',
                  color: viewMode === 'grid' ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
                }}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {libraryLoading ? (
            <div className="p-6 text-center text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
              Carregando índice local...
            </div>
          ) : visible.length === 0 ? (
            <EmptyState
              title="Nenhum arquivo encontrado"
              description="Adicione arquivos ou pastas do seu dispositivo nesta categoria ou ajuste o filtro de busca."
              primaryAction={{
                label: 'Adicionar conteúdo',
                onClick: () => openAddContentModal('files'),
                icon: <UploadCloud className="w-3.5 h-3.5" />,
              }}
            />
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
              {visible.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border overflow-hidden flex flex-col"
                  style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <div className="relative aspect-square w-full overflow-hidden">
                    <MediaArtwork
                      src={item.coverUrl}
                      alt={item.title}
                      kind={item.category}
                      className="w-full h-full object-cover"
                      iconSize={28}
                    />
                    <span
                      className="absolute top-2 left-2 px-1.5 py-0.5 rounded text-[10px] font-mono-tabular font-semibold bg-black/70 text-white"
                    >
                      {item.format}
                    </span>
                    <button
                      type="button"
                      aria-label={`Abrir ${item.title}`}
                      onClick={() => (item.category === 'music' || item.category === 'video' ? void playItem(item) : openPreviewModal(item))}
                      className="absolute bottom-2 right-2 w-8 h-8 rounded-full flex items-center justify-center shadow cursor-pointer"
                      style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                    >
                      {item.category === 'music' || item.category === 'video' ? (
                        <Play className="w-3.5 h-3.5 ml-0.5" fill="currentColor" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  <div className="p-2.5 flex flex-col gap-1">
                    <p className="text-xs font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                      {item.title}
                    </p>
                    <p className="text-[11px] font-mono-tabular truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                      {formatBytes(item.sizeBytes)} {item.durationSec > 0 ? `· ${formatDuration(item.durationSec)}` : ''}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div
              className="rounded-xl border divide-y overflow-hidden"
              style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
            >
              {visible.map((item) => (
                <div key={item.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                      {item.title}
                    </p>
                    <p className="text-[11px] font-mono-tabular truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                      {item.format} · {formatBytes(item.sizeBytes)} · {item.source}
                      {item.relativePath ? ` · ${item.relativePath}` : ''}
                      {item.technical.signatureDetected ? ` · ${item.technical.signatureDetected}` : ''}
                    </p>
                  </div>

                  {/* Manual category + folder assignment controls */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <select
                      aria-label={`Categoria de ${item.title}`}
                      value={item.category}
                      onChange={(e) => void updateMediaMetadata(item.id, { category: e.target.value as MediaCategory })}
                      className="px-2 py-1 rounded border text-[11px] outline-none"
                      style={{
                        backgroundColor: 'var(--nm-surface-muted)',
                        borderColor: 'var(--nm-border-subtle)',
                        color: 'var(--nm-text)',
                      }}
                    >
                      {CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    {folders.length > 0 && (
                      <select
                        aria-label={`Pasta de ${item.title}`}
                        value={item.folderId ?? ''}
                        onChange={(e) => void moveMediaToFolder(item.id, e.target.value || undefined)}
                        className="px-2 py-1 rounded border text-[11px] outline-none max-w-[130px]"
                        style={{
                          backgroundColor: 'var(--nm-surface-muted)',
                          borderColor: 'var(--nm-border-subtle)',
                          color: 'var(--nm-text)',
                        }}
                      >
                        <option value="">Sem pasta</option>
                        {folders.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                    )}

                    {activeTab === 'collections' && selectedCollectionId !== 'all' ? (
                      <button
                        type="button"
                        onClick={() => void removeItemFromCollection(selectedCollectionId, item.id)}
                        className="px-2 py-1 rounded border text-[10px] cursor-pointer"
                        style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-warning)' }}
                      >
                        Tirar da Coleção
                      </button>
                    ) : collections.length > 0 ? (
                      <select
                        aria-label={`Adicionar ${item.title} à coleção`}
                        defaultValue=""
                        onChange={(e) => {
                          if (e.target.value) {
                            void addItemsToCollection(e.target.value, [item.id]);
                            e.target.value = '';
                          }
                        }}
                        className="px-2 py-1 rounded border text-[11px] outline-none max-w-[120px]"
                        style={{
                          backgroundColor: 'var(--nm-surface-muted)',
                          borderColor: 'var(--nm-border-subtle)',
                          color: 'var(--nm-text)',
                        }}
                      >
                        <option value="">+ Coleção</option>
                        {collections.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    ) : null}

                    {(item.category === 'music' || item.category === 'video') && (
                      <button
                        type="button"
                        aria-label={`Reproduzir ${item.title}`}
                        onClick={() => void playItem(item)}
                        className="p-1.5 rounded-md cursor-pointer"
                        style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                      >
                        <Play className="w-3.5 h-3.5" fill="currentColor" />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Visualizar detalhes de ${item.title}`}
                      onClick={() => openPreviewModal(item)}
                      className="p-1.5 rounded-md border cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Baixar cópia de ${item.title}`}
                      onClick={() => void handleDownloadOriginal(item)}
                      className="p-1.5 rounded-md border cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remover ${item.title} da biblioteca`}
                      onClick={() =>
                        requestConfirm({
                          title: 'Remover arquivo',
                          message: `Deseja remover "${item.title}" do armazenamento local?`,
                          confirmLabel: 'Remover',
                          destructive: true,
                          onConfirm: () => void removeMediaFromLibrary(item.id),
                        })
                      }
                      className="p-1.5 rounded-md border cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-error)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {filteredItems.length > visibleCount && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="px-4 py-2 rounded-lg border text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--nm-surface)',
                  borderColor: 'var(--nm-border)',
                  color: 'var(--nm-text)',
                }}
              >
                Carregar mais ({filteredItems.length - visibleCount} restantes)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
