import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Film,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  Music,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AddContentTab, useNexus } from '../context/NexusContext';
import { getPlatformCapabilities, getSyncMethodDescription } from '../services/fileProviders';
import { formatBytes, getFormatCompatibilityMatrix } from '../utils/classifier';

export const AddContentModal: React.FC = () => {
  const {
    addContentModalOpen,
    addContentInitialTab,
    closeAddContentModal,
    importFiles,
    pickAndScanFolder,
    watchedFolders,
    rescanWatchedFolder,
    toggleWatchedFolderAuto,
    toggleWatchedFolderPaused,
    removeWatchedFolder,
    folders,
    createFolder,
    lastScanSummary,
    continueFolderScan,
    library,
    populateDemoLibrary,
    clearDemoLibrary,
    pushToast,
    registerBackHandler,
  } = useNexus();

  const [tab, setTab] = useState<AddContentTab>(addContentInitialTab);
  const [selectedFolderId, setSelectedFolderId] = useState<string>('');
  const [newFolderName, setNewFolderName] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [busyFolderId, setBusyFolderId] = useState<string | null>(null);
  const [showFormatMatrix, setShowFormatMatrix] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dirFallbackRef = useRef<HTMLInputElement>(null);
  const caps = getPlatformCapabilities();
  const syncInfo = getSyncMethodDescription(caps.platform);
  const formatMatrix = getFormatCompatibilityMatrix();

  useEffect(() => {
    if (addContentModalOpen) {
      setTab(addContentInitialTab);
    }
  }, [addContentInitialTab, addContentModalOpen]);

  useEffect(() => {
    if (!addContentModalOpen) return;
    return registerBackHandler('add-content-modal', () => {
      closeAddContentModal();
      return true;
    });
  }, [addContentModalOpen, closeAddContentModal, registerBackHandler]);

  if (!addContentModalOpen) return null;

  const triggerFilePicker = (accept: string) => {
    const input = fileInputRef.current;
    if (!input) return;
    input.accept = accept;
    input.value = '';
    input.click();
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    await importFiles(files, 'upload', undefined, selectedFolderId || undefined);
    closeAddContentModal();
  };

  const handleFolderScan = async () => {
    if (caps.hasDirectoryPicker) {
      await pickAndScanFolder();
      setTab('watched');
    } else if (dirFallbackRef.current) {
      dirFallbackRef.current.value = '';
      dirFallbackRef.current.click();
    }
  };

  const handleQuickCreateFolder = async () => {
    const clean = newFolderName.trim();
    if (!clean) return;
    const created = await createFolder(clean);
    setSelectedFolderId(created.id);
    setNewFolderName('');
  };

  const handleRescan = async (id: string) => {
    setBusyFolderId(id);
    try {
      await rescanWatchedFolder(id, true);
    } finally {
      setBusyFolderId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-content-title"
      onClick={closeAddContentModal}
    >
      <div
        className="w-full max-w-2xl rounded-2xl overflow-hidden flex flex-col max-h-[90vh] nm-animate-in"
        style={{
          background: 'var(--nm-surface)',
          border: '1px solid var(--nm-border)',
          boxShadow: 'var(--nm-shadow)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Hidden inputs */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => void handleFilesSelected(e.target.files)}
        />
        <input
          ref={dirFallbackRef}
          type="file"
          multiple
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          {...({ webkitdirectory: '', directory: '' } as any)}
          className="hidden"
          onChange={async (e) => {
            if (e.target.files && e.target.files.length > 0) {
              await importFiles(e.target.files, 'folder', 'auto', selectedFolderId || undefined);
              pushToast(`${e.target.files.length} arquivo(s) importado(s) da pasta.`, 'success');
              closeAddContentModal();
            }
          }}
        />

        {/* Header */}
        <div
          className="px-5 py-4 flex items-center justify-between gap-3"
          style={{ borderBottom: '1px solid var(--nm-border-subtle)' }}
        >
          <div>
            <h2 id="add-content-title" className="text-lg font-bold flex items-center gap-2">
              <Upload size={18} style={{ color: 'var(--nm-accent-bright)' }} />
              Adicionar conteúdo
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--nm-text-muted)' }}>
              Importe arquivos do seu dispositivo diretamente para o armazenamento local seguro.
            </p>
          </div>
          <button
            type="button"
            onClick={closeAddContentModal}
            aria-label="Fechar janela de adição"
            className="w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer"
            style={{ background: 'var(--nm-surface-elevated)', color: 'var(--nm-text-secondary)' }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div
          className="px-5 pt-3 flex gap-2 overflow-x-auto no-scrollbar"
          style={{ borderBottom: '1px solid var(--nm-border-subtle)' }}
        >
          {(
            [
              { id: 'files', label: 'Selecionar arquivos' },
              { id: 'folders', label: 'Escanear pasta' },
              { id: 'watched', label: `Pastas monitoradas (${watchedFolders.length})` },
            ] as const
          ).map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className="px-3.5 py-2 text-xs font-semibold rounded-t-lg cursor-pointer whitespace-nowrap transition-colors"
                style={{
                  background: active ? 'var(--nm-accent-soft)' : 'transparent',
                  color: active ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)',
                  borderBottom: active ? '2px solid var(--nm-accent-bright)' : '2px solid transparent',
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {tab === 'files' && (
            <>
              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={async (e) => {
                  e.preventDefault();
                  setDragOver(false);
                  if (e.dataTransfer.files?.length > 0) {
                    await importFiles(e.dataTransfer.files, 'drop', undefined, selectedFolderId || undefined);
                    closeAddContentModal();
                  }
                }}
                onClick={() =>
                  triggerFilePicker(
                    'audio/*,video/*,image/*,.pdf,.txt,.md,.srt,.vtt,.csv,.rtf,.docx,.xlsx,.pptx,.doc,.xls,.ppt,.odt,.epub,.zip,.mkv,.flac,.aiff,.aif,.alac,.wma,.ape,.ac3,.dts,.heic,.heif,.tiff,.tif'
                  )
                }
                className="rounded-xl p-6 text-center cursor-pointer transition-all"
                style={{
                  background: dragOver ? 'var(--nm-accent-soft)' : 'var(--nm-surface-elevated)',
                  border: `2px dashed ${dragOver ? 'var(--nm-accent-bright)' : 'var(--nm-border)'}`,
                }}
              >
                <Upload
                  size={28}
                  className="mx-auto mb-2"
                  style={{ color: 'var(--nm-accent-bright)' }}
                />
                <p className="text-sm font-semibold">
                  Arraste arquivos aqui ou clique para selecionar do dispositivo
                </p>
                <p className="text-xs mt-1" style={{ color: 'var(--nm-text-muted)' }}>
                  Classificação automática por assinatura mágica, extração de capas embutidas, hash SHA-256 e armazenamento offline.
                </p>
              </div>

              {/* Category quick pickers */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--nm-text-muted)' }}>
                    Seletores rápidos por categoria
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowFormatMatrix((v) => !v)}
                    className="text-[11px] font-semibold hover:underline cursor-pointer"
                    style={{ color: 'var(--nm-accent-bright)' }}
                  >
                    {showFormatMatrix ? 'Ocultar matriz de formatos' : 'Ver formatos suportados'}
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      triggerFilePicker(
                        'audio/*,.mp3,.flac,.wav,.aac,.m4a,.alac,.ogg,.opus,.wma,.aiff,.aif,.ape,.ac3,.dts'
                      )
                    }
                    className="p-3 rounded-xl flex flex-col items-center gap-1.5 cursor-pointer text-xs font-medium"
                    style={{
                      background: 'var(--nm-surface-elevated)',
                      border: '1px solid var(--nm-border-subtle)',
                    }}
                  >
                    <Music size={20} style={{ color: 'var(--nm-accent-bright)' }} />
                    Áudios
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerFilePicker(
                        'video/*,.mp4,.mkv,.webm,.mov,.avi,.mpeg,.mpg,.m4v,.3gp,.ts,.mts,.wmv,.flv'
                      )
                    }
                    className="p-3 rounded-xl flex flex-col items-center gap-1.5 cursor-pointer text-xs font-medium"
                    style={{
                      background: 'var(--nm-surface-elevated)',
                      border: '1px solid var(--nm-border-subtle)',
                    }}
                  >
                    <Film size={20} style={{ color: 'var(--nm-accent-bright)' }} />
                    Vídeos
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerFilePicker('image/*,.png,.jpg,.jpeg,.webp,.gif,.bmp,.tiff,.tif,.heic,.heif,.svg')
                    }
                    className="p-3 rounded-xl flex flex-col items-center gap-1.5 cursor-pointer text-xs font-medium"
                    style={{
                      background: 'var(--nm-surface-elevated)',
                      border: '1px solid var(--nm-border-subtle)',
                    }}
                  >
                    <ImageIcon size={20} style={{ color: 'var(--nm-accent-bright)' }} />
                    Imagens
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerFilePicker(
                        '.pdf,.txt,.md,.srt,.vtt,.csv,.rtf,.epub,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt'
                      )
                    }
                    className="p-3 rounded-xl flex flex-col items-center gap-1.5 cursor-pointer text-xs font-medium"
                    style={{
                      background: 'var(--nm-surface-elevated)',
                      border: '1px solid var(--nm-border-subtle)',
                    }}
                  >
                    <FileText size={20} style={{ color: 'var(--nm-accent-bright)' }} />
                    Documentos
                  </button>
                </div>

                {showFormatMatrix && (
                  <div
                    className="mt-2.5 p-3 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]"
                    style={{ background: 'var(--nm-surface-muted)', border: '1px solid var(--nm-border-subtle)' }}
                  >
                    {formatMatrix.map((grp) => (
                      <div key={grp.category} className="space-y-1">
                        <p className="font-bold" style={{ color: 'var(--nm-text)' }}>
                          {grp.title}
                        </p>
                        {grp.formats.map((fmt) => (
                          <p key={fmt.ext} style={{ color: 'var(--nm-text-secondary)' }}>
                            <strong style={{ color: 'var(--nm-accent-bright)' }}>{fmt.ext}</strong> — {fmt.note}
                          </p>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Optional target folder */}
              <div
                className="p-3.5 rounded-xl space-y-2.5"
                style={{
                  background: 'var(--nm-surface-muted)',
                  border: '1px solid var(--nm-border-subtle)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold" htmlFor="add-target-folder">
                    Pasta de destino na biblioteca (opcional)
                  </label>
                  <select
                    id="add-target-folder"
                    value={selectedFolderId}
                    onChange={(e) => setSelectedFolderId(e.target.value)}
                    className="text-xs px-2.5 py-1.5 rounded-lg"
                    style={{
                      background: 'var(--nm-surface-elevated)',
                      color: 'var(--nm-text)',
                      border: '1px solid var(--nm-border-subtle)',
                    }}
                  >
                    <option value="">Biblioteca geral (raiz)</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder="Ou criar nova pasta rápida..."
                    className="flex-1 text-xs px-3 py-1.5 rounded-lg"
                    style={{
                      background: 'var(--nm-surface-elevated)',
                      color: 'var(--nm-text)',
                      border: '1px solid var(--nm-border-subtle)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => void handleQuickCreateFolder()}
                    disabled={!newFolderName.trim()}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                    style={{
                      background: 'var(--nm-accent)',
                      color: 'var(--nm-accent-btn-text)',
                    }}
                  >
                    <FolderPlus size={14} /> Criar
                  </button>
                </div>
              </div>
            </>
          )}

          {tab === 'folders' && (
            <div className="space-y-4">
              <div
                className="p-5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                style={{
                  background: 'var(--nm-surface-elevated)',
                  border: '1px solid var(--nm-border)',
                }}
              >
                <div className="space-y-1">
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <FolderOpen size={17} style={{ color: 'var(--nm-accent-bright)' }} />
                    Escanear pasta do dispositivo
                  </h3>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--nm-text-secondary)' }}>
                    {caps.hasDirectoryPicker
                      ? 'Autorize uma pasta local para varredura recursiva e sincronização incremental automática ao abrir ou voltar ao app.'
                      : 'Seu navegador importará todos os arquivos da pasta selecionada de uma só vez (sem suporte nativo a re-leitura automática de diretório).'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleFolderScan()}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold cursor-pointer shrink-0"
                  style={{
                    background: 'var(--nm-accent)',
                    color: 'var(--nm-accent-btn-text)',
                  }}
                >
                  Selecionar pasta
                </button>
              </div>

              <div
                className="p-3.5 rounded-xl text-xs space-y-1"
                style={{ background: 'var(--nm-surface-muted)', border: '1px solid var(--nm-border-subtle)' }}
              >
                <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--nm-accent-bright)' }}>
                  {syncInfo.badge}
                </span>
                <p className="font-semibold">{syncInfo.headline}</p>
                <p style={{ color: 'var(--nm-text-secondary)' }}>{syncInfo.explanation}</p>
                <p style={{ color: 'var(--nm-text-muted)' }}>
                  Gatilho automático: {syncInfo.automaticTrigger}
                </p>
              </div>

              {lastScanSummary && (
                <div
                  className="p-4 rounded-xl text-xs space-y-2"
                  style={{
                    background: 'var(--nm-surface-muted)',
                    border: '1px solid var(--nm-border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">
                      Última varredura: {lastScanSummary.folderName}
                    </span>
                    <span style={{ color: 'var(--nm-text-muted)' }}>
                      {lastScanSummary.scannedInBatch} / {lastScanSummary.totalDiscovered} arquivos
                    </span>
                  </div>
                  {lastScanSummary.truncated && lastScanSummary.continuationCursor && (
                    <button
                      type="button"
                      onClick={() => void continueFolderScan()}
                      className="px-3 py-1.5 rounded-lg font-semibold cursor-pointer"
                      style={{
                        background: 'var(--nm-accent-soft)',
                        color: 'var(--nm-accent-bright)',
                      }}
                    >
                      Continuar próximo lote da pasta
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === 'watched' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
                  Pastas autorizadas podem ser reescaneadas para importar novos arquivos e detectar arquivos removidos do disco.
                </p>
                <button
                  type="button"
                  onClick={() => void handleFolderScan()}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0"
                  style={{
                    background: 'var(--nm-accent)',
                    color: 'var(--nm-accent-btn-text)',
                  }}
                >
                  + Conectar pasta
                </button>
              </div>

              {watchedFolders.length === 0 ? (
                <div
                  className="p-6 rounded-xl text-center space-y-2"
                  style={{
                    background: 'var(--nm-surface-elevated)',
                    border: '1px solid var(--nm-border-subtle)',
                  }}
                >
                  <FolderOpen size={24} className="mx-auto opacity-60" />
                  <p className="text-sm font-medium">Nenhuma pasta monitorada ainda</p>
                  <p className="text-xs" style={{ color: 'var(--nm-text-muted)' }}>
                    Conecte uma pasta local para manter suas músicas, vídeos ou documentos sempre à mão.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {watchedFolders.map((wf) => {
                    const statusLabel =
                      wf.permissionStatus === 'granted'
                        ? 'Autorizada'
                        : wf.permissionStatus === 'prompt'
                        ? 'Requer confirmação'
                        : 'Vínculo expirado';
                    const isBusy = busyFolderId === wf.id;
                    return (
                      <div
                        key={wf.id}
                        className="p-3.5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        style={{
                          background: 'var(--nm-surface-elevated)',
                          border: '1px solid var(--nm-border-subtle)',
                        }}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold truncate">{wf.name}</span>
                            <span
                              className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md font-medium"
                              style={{
                                background:
                                  wf.permissionStatus === 'granted'
                                    ? 'var(--nm-success-bg)'
                                    : 'var(--nm-warning-bg)',
                                color:
                                  wf.permissionStatus === 'granted'
                                    ? 'var(--nm-success)'
                                    : 'var(--nm-warning)',
                              }}
                            >
                              {wf.permissionStatus === 'granted' ? (
                                <CheckCircle2 size={11} />
                              ) : (
                                <AlertCircle size={11} />
                              )}
                              {statusLabel}
                            </span>
                            {wf.paused && (
                              <span
                                className="text-[11px] px-2 py-0.5 rounded-md"
                                style={{
                                  background: 'var(--nm-surface-muted)',
                                  color: 'var(--nm-text-muted)',
                                }}
                              >
                                Auto-importação pausada
                              </span>
                            )}
                          </div>
                          <p className="text-xs mt-1" style={{ color: 'var(--nm-text-muted)' }}>
                            {wf.fileCount} arquivo(s)
                            {wf.totalBytes ? ` · ${formatBytes(wf.totalBytes)}` : ''} · Última leitura:{' '}
                            {new Date(wf.lastScannedAt).toLocaleString('pt-BR')}
                          </p>
                          {(wf.foundCount !== undefined || wf.lastSyncError) && (
                            <p className="text-[11px] font-mono-tabular mt-0.5" style={{ color: 'var(--nm-text-secondary)' }}>
                              {wf.foundCount !== undefined
                                ? `Encontrados: ${wf.foundCount} · Novos: ${wf.newCount ?? 0} · Ignorados: ${wf.ignoredCount ?? 0} · Duplicados: ${wf.duplicateCount ?? 0} · Removidos: ${wf.removedCount ?? 0}`
                                : ''}
                              {wf.lastSyncError ? ` · Aviso: ${wf.lastSyncError}` : ''}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleRescan(wf.id)}
                            disabled={isBusy}
                            title="Reescanear pasta agora"
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer flex items-center gap-1"
                            style={{
                              background: 'var(--nm-accent-soft)',
                              color: 'var(--nm-accent-bright)',
                            }}
                          >
                            <RefreshCw size={13} className={isBusy ? 'animate-spin' : ''} />
                            Reescanear
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              toggleWatchedFolderPaused(wf.id);
                              toggleWatchedFolderAuto(wf.id);
                            }}
                            title={wf.paused ? 'Retomar sincronização' : 'Pausar sincronização'}
                            className="p-1.5 rounded-lg cursor-pointer"
                            style={{
                              background: 'var(--nm-surface-muted)',
                              color: 'var(--nm-text-secondary)',
                            }}
                          >
                            {wf.paused ? <Play size={14} /> : <Pause size={14} />}
                          </button>
                          <button
                            type="button"
                            onClick={() => removeWatchedFolder(wf.id)}
                            title="Remover vínculo da pasta (preserva arquivos reais)"
                            className="p-1.5 rounded-lg cursor-pointer"
                            style={{
                              background: 'var(--nm-error-bg)',
                              color: 'var(--nm-error)',
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Demo Sample Library Quick Toggle (P2.4 / P3) */}
          <div
            className="p-3 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs"
            style={{
              background: 'var(--nm-surface-elevated)',
              border: '1px solid var(--nm-border-subtle)',
            }}
          >
            <span style={{ color: 'var(--nm-text-secondary)' }}>
              Quer testar player, EQ e visualizador sem importar seus arquivos agora?
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {library.some((m) => m.isSeed) ? (
                <button
                  type="button"
                  onClick={() => void clearDemoLibrary()}
                  className="px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                >
                  <Trash2 size={13} style={{ color: 'var(--nm-accent-bright)' }} />
                  Remover exemplos
                </button>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    await populateDemoLibrary();
                    closeAddContentModal();
                  }}
                  className="px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-accent-bright)' }}
                >
                  <Sparkles size={13} />
                  Popular biblioteca com exemplos
                </button>
              )}
            </div>
          </div>

          {/* Honest browser permissions notice */}
          <div
            className="p-3 rounded-xl flex items-start gap-2.5 text-xs"
            style={{
              background: 'var(--nm-surface-muted)',
              border: '1px solid var(--nm-border-subtle)',
              color: 'var(--nm-text-muted)',
            }}
          >
            <ShieldCheck size={16} className="shrink-0 mt-0.5" style={{ color: 'var(--nm-accent-bright)' }} />
            <span>
              <strong>Privacidade local-first:</strong> no navegador/PWA, o NEXUS MEDIA só lê os arquivos e pastas que você autorizar explicitamente e armazena sua biblioteca localmente no IndexedDB/OPFS do dispositivo.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
