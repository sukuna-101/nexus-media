import React, { useDeferredValue, useMemo, useState } from 'react';
import {
  Archive,
  BookOpen,
  Download,
  Eye,
  FileCode2,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Heart,
  Paperclip,
  Search,
  ShieldAlert,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { MediaItem } from '../types/media';
import { formatBytes, normalizeSearchText, sanitizeFilename } from '../utils/classifier';
import { EmptyState } from './EmptyState';
import { formatLocalizedDate } from '../utils/i18n';

type DocGroup = 'all' | 'pdf' | 'text' | 'subtitles' | 'office' | 'archives';
type DocSort = 'recent' | 'title' | 'size';

export const DocumentsView: React.FC = () => {
  const {
    library,
    folders,
    settings,
    openPreviewModal,
    toggleFavorite,
    removeMediaFromLibrary,
    importConvertedFile,
    updateMediaMetadata,
    getBlobForMedia,
    openAddContentModal,
    requestConfirm,
    pushToast,
  } = useNexus();

  const [group, setGroup] = useState<DocGroup>('all');
  const [sortBy, setSortBy] = useState<DocSort>('recent');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteFormat, setNoteFormat] = useState<'md' | 'txt'>('md');
  const [noteBody, setNoteBody] = useState('');
  const [attachTargetDoc, setAttachTargetDoc] = useState<MediaItem | null>(null);
  const [attachScope, setAttachScope] = useState<'track' | 'album'>('track');
  const [attachTrackId, setAttachTrackId] = useState('');
  const [attachAlbumName, setAttachAlbumName] = useState('');
  const deferredQuery = useDeferredValue(query);

  const audioTracks = useMemo(
    () => library.filter((m) => m.category === 'music' && !m.hidden),
    [library]
  );

  const albumNames = useMemo(
    () => Array.from(new Set(audioTracks.map((t) => t.album).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [audioTracks]
  );

  const encarteUsageCountMap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of library) {
      for (const docId of m.attachedDocumentIds ?? []) {
        counts.set(docId, (counts.get(docId) ?? 0) + 1);
      }
    }
    return counts;
  }, [library]);

  const docItems = useMemo(() => {
    const base = library.filter((m) => m.category === 'document' || m.category === 'archive' || m.category === 'other');

    let filtered = base;
    if (group === 'pdf') filtered = base.filter((m) => m.format === 'PDF');
    else if (group === 'text') filtered = base.filter((m) => ['TXT', 'MD', 'CSV', 'JSON', 'LOG'].includes(m.format));
    else if (group === 'subtitles') filtered = base.filter((m) => ['SRT', 'VTT'].includes(m.format));
    else if (group === 'office') filtered = base.filter((m) => ['DOC', 'DOCX', 'XLS', 'XLSX', 'PPT', 'PPTX', 'EPUB'].includes(m.format));
    else if (group === 'archives') filtered = base.filter((m) => m.category === 'archive');

    if (favoritesOnly) {
      filtered = filtered.filter((m) => m.favorite);
    }

    if (folderFilter !== 'all') {
      filtered =
        folderFilter === 'root'
          ? filtered.filter((m) => !m.folderId)
          : filtered.filter((m) => m.folderId === folderFilter);
    }

    const q = normalizeSearchText(deferredQuery);
    if (q) {
      filtered = filtered.filter(
        (m) =>
          normalizeSearchText(m.title).includes(q) ||
          normalizeSearchText(m.format).includes(q) ||
          normalizeSearchText(m.relativePath).includes(q)
      );
    }

    const sorted = [...filtered];
    if (sortBy === 'title') sorted.sort((a, b) => a.title.localeCompare(b.title));
    else if (sortBy === 'size') sorted.sort((a, b) => b.sizeBytes - a.sizeBytes);
    else sorted.sort((a, b) => b.addedAt - a.addedAt);

    return sorted;
  }, [deferredQuery, favoritesOnly, folderFilter, group, library, sortBy]);

  const counts = useMemo(() => {
    const base = library.filter((m) => m.category === 'document' || m.category === 'archive' || m.category === 'other');
    return {
      all: base.length,
      pdf: base.filter((m) => m.format === 'PDF').length,
      text: base.filter((m) => ['TXT', 'MD', 'CSV', 'JSON', 'LOG'].includes(m.format)).length,
      subtitles: base.filter((m) => ['SRT', 'VTT'].includes(m.format)).length,
      office: base.filter((m) => ['DOC', 'DOCX', 'XLS', 'XLSX', 'PPT', 'PPTX', 'EPUB'].includes(m.format)).length,
      archives: base.filter((m) => m.category === 'archive').length,
    };
  }, [library]);

  const handleDownload = async (item: MediaItem) => {
    const blob = await getBlobForMedia(item);
    if (!blob) {
      pushToast('Arquivo binário local indisponível para cópia.', 'warning');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFilename(item.title)}.${sanitizeFilename(item.format.toLowerCase())}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteBody.trim()) return;
    const fname = `${sanitizeFilename(noteTitle.trim())}.${noteFormat}`;
    const mime = noteFormat === 'md' ? 'text/markdown' : 'text/plain';
    const blob = new Blob([noteBody], { type: mime });
    await importConvertedFile(blob, fname, 'document');
    setNoteTitle('');
    setNoteBody('');
    setNoteModalOpen(false);
  };

  const openAttachModal = (doc: MediaItem) => {
    setAttachTargetDoc(doc);
    setAttachScope('track');
    setAttachTrackId(audioTracks[0]?.id ?? '');
    setAttachAlbumName(albumNames[0] ?? '');
  };

  const handleConfirmAttach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attachTargetDoc) return;
    const targets =
      attachScope === 'album'
        ? audioTracks.filter((t) => t.album === attachAlbumName)
        : audioTracks.filter((t) => t.id === attachTrackId);
    if (targets.length === 0) {
      pushToast('Nenhuma faixa selecionada para anexar o encarte.', 'warning');
      return;
    }
    for (const track of targets) {
      const existing = track.attachedDocumentIds ?? [];
      if (!existing.includes(attachTargetDoc.id)) {
        await updateMediaMetadata(track.id, {
          attachedDocumentIds: [...existing, attachTargetDoc.id],
        });
      }
    }
    pushToast(
      `Encarte "${attachTargetDoc.title}" anexado a ${targets.length} faixa(s).`,
      'success'
    );
    setAttachTargetDoc(null);
  };

  const renderIcon = (item: MediaItem) => {
    if (item.category === 'archive') return <Archive className="w-5 h-5" style={{ color: 'var(--nm-accent-bright)' }} />;
    if (item.format === 'CSV' || item.format === 'XLSX' || item.format === 'XLS') {
      return <FileSpreadsheet className="w-5 h-5" style={{ color: 'var(--nm-accent-bright)' }} />;
    }
    if (item.format === 'EPUB') return <BookOpen className="w-5 h-5" style={{ color: 'var(--nm-accent-bright)' }} />;
    if (item.format === 'SRT' || item.format === 'VTT' || item.format === 'MD') {
      return <FileCode2 className="w-5 h-5" style={{ color: 'var(--nm-accent-bright)' }} />;
    }
    return <FileText className="w-5 h-5" style={{ color: 'var(--nm-accent-bright)' }} />;
  };

  return (
    <div className="flex flex-col gap-4 nm-animate-in">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2" style={{ color: 'var(--nm-text)' }}>
            <FileText className="w-6 h-6" style={{ color: 'var(--nm-accent-bright)' }} />
            Central de Documentos ({docItems.length})
          </h1>
          <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
            Leitura integrada de PDF, Markdown, CSV em tabela, TXT, legendas SRT/VTT e criação rápida de notas locais.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setNoteModalOpen(true)}
            className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            Nova Nota (.MD/.TXT)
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

      {/* Category Filter Strip */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'all', label: `Todos (${counts.all})` },
            { id: 'pdf', label: `PDF (${counts.pdf})` },
            { id: 'text', label: `TXT / MD / CSV (${counts.text})` },
            { id: 'subtitles', label: `Legendas (${counts.subtitles})` },
            { id: 'office', label: `Office / EPUB (${counts.office})` },
            { id: 'archives', label: `Compactados (${counts.archives})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setGroup(tab.id)}
            className="px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors"
            style={{
              backgroundColor: group === tab.id ? 'var(--nm-accent)' : 'var(--nm-surface)',
              borderColor: group === tab.id ? 'var(--nm-accent)' : 'var(--nm-border-subtle)',
              color: group === tab.id ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search, Folder, Sort & Favorites */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--nm-text-secondary)' }} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrar documentos por nome, formato ou pasta..."
            aria-label="Filtrar documentos"
            className="w-full pl-9 pr-3 py-1.5 rounded-lg border text-xs outline-none"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
          />
        </div>

        {folders.length > 0 && (
          <select
            aria-label="Filtrar por pasta"
            value={folderFilter}
            onChange={(e) => setFolderFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border text-xs outline-none cursor-pointer"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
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
          aria-label="Ordenar documentos"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as DocSort)}
          className="px-2.5 py-1.5 rounded-lg border text-xs outline-none cursor-pointer"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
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
          Favoritos
        </button>
      </div>

      {/* Security Note */}
      <div
        className="rounded-xl border px-3.5 py-2.5 flex items-center gap-2.5 text-xs"
        style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
      >
        <ShieldAlert className="w-4 h-4 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />
        <span>
          Arquivos compactados (.ZIP/.RAR/.7Z) e pacotes executáveis nunca são extraídos ou executados automaticamente; documentos Office/EPUB podem ser baixados para abertura no aplicativo padrão do sistema.
        </span>
      </div>

      {docItems.length === 0 ? (
        <EmptyState
          icon={<FileText className="w-6 h-6" />}
          title="Nenhum documento por aqui"
          description="Importe PDFs, Markdown, CSV, TXT ou legendas SRT/VTT do seu dispositivo, ou crie uma nota local rápida."
          primaryAction={{
            label: 'Adicionar arquivos',
            onClick: () => openAddContentModal('files'),
            icon: <UploadCloud className="w-3.5 h-3.5" />,
          }}
          secondaryAction={{
            label: 'Nova Nota (.MD/.TXT)',
            onClick: () => setNoteModalOpen(true),
            icon: <FilePlus2 className="w-3.5 h-3.5" />,
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {docItems.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border p-3.5 flex items-center justify-between gap-3"
              style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div
                  className="w-10 h-10 rounded-lg border flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  {renderIcon(item)}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-xs font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                      {item.title}
                    </p>
                    {(encarteUsageCountMap.get(item.id) ?? 0) > 0 && (
                      <span
                        className="px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0"
                        style={{ backgroundColor: 'var(--nm-accent-soft)', color: 'var(--nm-accent-bright)' }}
                      >
                        Encarte ({encarteUsageCountMap.get(item.id)})
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-mono-tabular truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                    {item.format} · {formatBytes(item.sizeBytes)} · {formatLocalizedDate(item.addedAt, settings.language)}
                  </p>
                  {item.relativePath && (
                    <p className="text-[10px] truncate flex items-center gap-1 mt-0.5" style={{ color: 'var(--nm-text-muted)' }}>
                      <FolderOpen className="w-3 h-3 shrink-0" />
                      {item.relativePath}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  aria-label={`Favoritar ${item.title}`}
                  onClick={() => void toggleFavorite(item.id)}
                  className="p-1.5 rounded-lg border cursor-pointer"
                  style={{
                    borderColor: 'var(--nm-border-subtle)',
                    color: item.favorite ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)',
                  }}
                >
                  <Heart className="w-3.5 h-3.5" fill={item.favorite ? 'currentColor' : 'none'} />
                </button>
                <button
                  type="button"
                  aria-label={`Anexar ${item.title} como encarte`}
                  title="Anexar como encarte a uma faixa ou álbum"
                  onClick={() => openAttachModal(item)}
                  className="p-1.5 rounded-lg border cursor-pointer"
                  style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
                >
                  <Paperclip className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => openPreviewModal(item)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                >
                  <Eye className="w-3.5 h-3.5" />
                  Abrir
                </button>
                {item.blobId && (
                  <button
                    type="button"
                    aria-label={`Baixar ${item.title}`}
                    onClick={() => void handleDownload(item)}
                    className="p-1.5 rounded-lg border cursor-pointer"
                    style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Remover ${item.title}`}
                  onClick={() =>
                    requestConfirm({
                      title: 'Remover documento',
                      message: `Remover "${item.title}" da biblioteca local?`,
                      confirmLabel: 'Remover',
                      destructive: true,
                      onConfirm: () => void removeMediaFromLibrary(item.id),
                    })
                  }
                  className="p-1.5 rounded-lg border cursor-pointer"
                  style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-error)' }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Quick Create Local Note Modal */}
      {noteModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Criar nota local"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setNoteModalOpen(false)}
        >
          <form
            onSubmit={(e) => void handleCreateNote(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border p-5 flex flex-col gap-3 nm-animate-in"
            style={{ backgroundColor: 'var(--nm-surface-elevated)', borderColor: 'var(--nm-border)' }}
          >
            <h3 className="font-display text-base font-bold">Nova Nota / Documento Local</h3>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Título do documento..."
                aria-label="Título da nota"
                className="flex-1 px-3 py-1.5 rounded-lg border text-xs outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              />
              <select
                aria-label="Formato da nota"
                value={noteFormat}
                onChange={(e) => setNoteFormat(e.target.value as 'md' | 'txt')}
                className="px-2.5 py-1.5 rounded-lg border text-xs outline-none"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <option value="md">.MD</option>
                <option value="txt">.TXT</option>
              </select>
            </div>
            <textarea
              required
              rows={6}
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              placeholder="# Anotações locais..."
              aria-label="Conteúdo da nota"
              className="w-full p-3 rounded-lg border text-xs font-mono-tabular outline-none resize-y"
              style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNoteModalOpen(false)}
                className="px-3 py-1.5 rounded-lg border text-xs cursor-pointer"
                style={{ borderColor: 'var(--nm-border-subtle)' }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                Salvar nos Documentos
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Attach Document as Encarte Modal */}
      {attachTargetDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Anexar documento como encarte"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setAttachTargetDoc(null)}
        >
          <form
            onSubmit={(e) => void handleConfirmAttach(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border p-5 flex flex-col gap-3 nm-animate-in"
            style={{ backgroundColor: 'var(--nm-surface-elevated)', borderColor: 'var(--nm-border)' }}
          >
            <h3 className="font-display text-base font-bold flex items-center gap-2">
              <Paperclip className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
              Anexar como Encarte
            </h3>
            <p className="text-xs truncate" style={{ color: 'var(--nm-text-secondary)' }}>
              Documento: <strong>{attachTargetDoc.title}</strong> ({attachTargetDoc.format})
            </p>

            {audioTracks.length === 0 ? (
              <p className="text-xs py-3" style={{ color: 'var(--nm-text-secondary)' }}>
                Importe ao menos uma faixa de música para vincular este documento como encarte.
              </p>
            ) : (
              <>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setAttachScope('track')}
                    className="px-3 py-1.5 rounded-lg border font-medium cursor-pointer"
                    style={{
                      backgroundColor: attachScope === 'track' ? 'var(--nm-accent)' : 'var(--nm-surface)',
                      borderColor: attachScope === 'track' ? 'var(--nm-accent)' : 'var(--nm-border-subtle)',
                      color: attachScope === 'track' ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
                    }}
                  >
                    Faixa específica
                  </button>
                  <button
                    type="button"
                    onClick={() => setAttachScope('album')}
                    className="px-3 py-1.5 rounded-lg border font-medium cursor-pointer"
                    style={{
                      backgroundColor: attachScope === 'album' ? 'var(--nm-accent)' : 'var(--nm-surface)',
                      borderColor: attachScope === 'album' ? 'var(--nm-accent)' : 'var(--nm-border-subtle)',
                      color: attachScope === 'album' ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
                    }}
                  >
                    Álbum inteiro
                  </button>
                </div>

                {attachScope === 'track' ? (
                  <label className="flex flex-col gap-1 text-xs">
                    <span style={{ color: 'var(--nm-text-secondary)' }}>Selecione a faixa</span>
                    <select
                      value={attachTrackId}
                      onChange={(e) => setAttachTrackId(e.target.value)}
                      className="px-3 py-2 rounded-lg border outline-none"
                      style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                    >
                      {audioTracks.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title} — {t.artist}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className="flex flex-col gap-1 text-xs">
                    <span style={{ color: 'var(--nm-text-secondary)' }}>Selecione o álbum</span>
                    <select
                      value={attachAlbumName}
                      onChange={(e) => setAttachAlbumName(e.target.value)}
                      className="px-3 py-2 rounded-lg border outline-none"
                      style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                    >
                      {albumNames.map((alb) => (
                        <option key={alb} value={alb}>
                          {alb}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAttachTargetDoc(null)}
                className="px-3 py-1.5 rounded-lg border text-xs cursor-pointer"
                style={{ borderColor: 'var(--nm-border-subtle)' }}
              >
                Cancelar
              </button>
              {audioTracks.length > 0 && (
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                >
                  Vincular Encarte
                </button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
