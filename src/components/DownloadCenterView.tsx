import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FolderOpen,
  FolderPlus,
  Globe,
  HardDriveDownload,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  StopCircle,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { getPlatformCapabilities } from '../services/fileProviders';
import { storageDb } from '../services/storageDb';
import { DownloadTargetMode, DownloadStatus, DuplicateReason, ImportMode, MediaCategory } from '../types/media';
import { formatBytes, formatSpeedAndEta, sanitizeFilename } from '../utils/classifier';
import { formatLocalizedDate, formatLocalizedTime } from '../utils/i18n';

const CATEGORY_OPTIONS: { value: MediaCategory; label: string }[] = [
  { value: 'music', label: 'Música' },
  { value: 'video', label: 'Vídeo' },
  { value: 'image', label: 'Imagem' },
  { value: 'document', label: 'Documento' },
  { value: 'archive', label: 'Compactado' },
  { value: 'other', label: 'Outros' },
];

const DUPLICATE_REASON_LABEL: Record<DuplicateReason, string> = {
  identical: 'Arquivo exatamente igual (mesmo nome e SHA-256)',
  'same-content-renamed': 'Mesmo conteúdo binário com nome diferente (SHA-256 idêntico)',
  'same-name-different-content': 'Mesmo título com conteúdo diferente',
  'possible-duplicate': 'Possível duplicado (mesmo nome e tamanho)',
};

type QueueFilter = 'all' | 'active' | 'review' | 'done';

const ACTIVE_STATUSES: DownloadStatus[] = ['waiting', 'preparing', 'downloading', 'paused', 'processing'];
const REVIEW_STATUSES: DownloadStatus[] = ['inbox', 'duplicate', 'downloads-only'];

export const DownloadCenterView: React.FC = () => {
  const {
    downloads,
    watchedFolders,
    settings,
    updateSettings,
    importFiles,
    downloadFromUrl,
    pauseDownload,
    resumeDownload,
    cancelDownload,
    retryDownload,
    resolveDuplicate,
    confirmInboxImport,
    dismissDownloadItem,
    clearCompletedDownloads,
    autoImportHistory,
    clearAutoImportHistory,
    pickAndScanFolder,
    rescanWatchedFolder,
    toggleWatchedFolderAuto,
    toggleWatchedFolderPaused,
    removeWatchedFolder,
    pushToast,
  } = useNexus();

  const [dragActive, setDragActive] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [targetMode, setTargetMode] = useState<DownloadTargetMode>(settings.downloadTarget);
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('all');
  const [selectedCategories, setSelectedCategories] = useState<Record<string, MediaCategory>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const capabilities = useMemo(() => getPlatformCapabilities(), []);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files?.length) {
      void importFiles(e.dataTransfer.files, 'drop');
    }
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    void downloadFromUrl(trimmed, { targetMode });
    setUrlInput('');
  };

  const handleDownloadSavedCopy = async (blobId: string, fileName: string) => {
    const blob = await storageDb.getFileBlob(blobId);
    if (!blob) {
      pushToast('Arquivo binário indisponível no armazenamento local.', 'warning');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sanitizeFilename(fileName);
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredDownloads = useMemo(() => {
    if (queueFilter === 'active') return downloads.filter((d) => ACTIVE_STATUSES.includes(d.status));
    if (queueFilter === 'review') return downloads.filter((d) => REVIEW_STATUSES.includes(d.status));
    if (queueFilter === 'done')
      return downloads.filter((d) => d.status === 'completed' || d.status === 'error' || d.status === 'cancelled');
    return downloads;
  }, [downloads, queueFilter]);

  const hasCompletedOrCancelled = downloads.some((d) => d.status === 'completed' || d.status === 'cancelled');

  return (
    <div className="flex flex-col gap-5 nm-animate-in">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--nm-text)' }}>
            Download Center — Central de Recebimento
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--nm-text-secondary)' }}>
            Receba arquivos locais, baixe mídias por URL direta com pausa/retomada e valide duplicados via SHA-256.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="nm-import-mode" className="text-xs font-medium" style={{ color: 'var(--nm-text-secondary)' }}>
            Modo de importação:
          </label>
          <select
            id="nm-import-mode"
            aria-label="Modo de importação"
            value={settings.importMode}
            onChange={(e) => updateSettings({ importMode: e.target.value as ImportMode })}
            className="px-3 py-1.5 rounded-lg border text-xs outline-none cursor-pointer"
            style={{
              backgroundColor: 'var(--nm-surface)',
              borderColor: 'var(--nm-border)',
              color: 'var(--nm-text)',
            }}
          >
            <option value="auto">Importação automática</option>
            <option value="review">Revisar antes de importar</option>
            <option value="manual">Escolher categoria manualmente</option>
            <option value="inbox-only">Manter na área de recebimento</option>
          </select>
        </div>
      </div>

      {/* URL Download Form */}
      <form
        onSubmit={handleUrlSubmit}
        className="rounded-xl border p-4 flex flex-col gap-2.5"
        style={{
          backgroundColor: 'var(--nm-surface)',
          borderColor: 'var(--nm-border)',
          boxShadow: 'var(--nm-shadow-sm)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />
            <h2 className="text-xs font-semibold" style={{ color: 'var(--nm-text)' }}>
              Baixar mídia por URL direta (HTTP / HTTPS)
            </h2>
          </div>

          <select
            aria-label="Destino do download"
            value={targetMode}
            onChange={(e) => {
              const mode = e.target.value as DownloadTargetMode;
              setTargetMode(mode);
              updateSettings({ downloadTarget: mode });
            }}
            className="px-2.5 py-1 rounded-lg border text-[11px] outline-none cursor-pointer"
            style={{
              backgroundColor: 'var(--nm-surface-muted)',
              borderColor: 'var(--nm-border-subtle)',
              color: 'var(--nm-text)',
            }}
          >
            <option value="library">Destino: Adicionar à Biblioteca</option>
            <option value="downloads-only">Destino: Manter apenas em Downloads</option>
          </select>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://exemplo.com/faixa-ou-documento.mp3"
            aria-label="URL direta da mídia"
            className="flex-1 min-w-0 px-3 py-2 rounded-lg border text-xs outline-none"
            style={{
              backgroundColor: 'var(--nm-surface-muted)',
              borderColor: 'var(--nm-border-subtle)',
              color: 'var(--nm-text)',
            }}
          />
          <button
            type="submit"
            disabled={!urlInput.trim()}
            className="px-4 py-2 rounded-lg text-xs font-semibold disabled:opacity-45 shrink-0 cursor-pointer"
            style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
          >
            Iniciar Download
          </button>
        </div>
        <p className="text-[11px]" style={{ color: 'var(--nm-text-muted)' }}>
          Progresso, velocidade, pausa/retomada (HTTP Range) e ETA reais no navegador. Servidores remotos precisam permitir CORS para leitura direta.
        </p>
      </form>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className="rounded-xl border-2 border-dashed p-6 flex flex-col items-center justify-center text-center gap-3 transition-colors"
        style={{
          backgroundColor: 'var(--nm-surface)',
          borderColor: dragActive ? 'var(--nm-accent-bright)' : 'var(--nm-border)',
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void importFiles(e.target.files, 'upload');
              e.target.value = '';
            }
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          webkitdirectory=""
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void importFiles(e.target.files, 'folder');
              e.target.value = '';
            }
          }}
        />

        <UploadCloud className="w-10 h-10" style={{ color: 'var(--nm-accent-bright)' }} />
        <div>
          <p className="text-sm font-semibold" style={{ color: 'var(--nm-text)' }}>
            Arraste e solte arquivos ou pastas baixadas aqui
          </p>
          <p className="text-xs mt-0.5" style={{ color: 'var(--nm-text-secondary)' }}>
            Suporte a MP3, FLAC, WAV, OGG, MP4, WEBM, MKV, imagens, PDF, TXT, DOCX/EPUB, ZIP/RAR/7Z e outros formatos.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
          >
            <HardDriveDownload className="w-3.5 h-3.5" />
            Selecionar Arquivos
          </button>

          <button
            type="button"
            onClick={() => (capabilities.hasDirectoryPicker ? void pickAndScanFolder() : folderInputRef.current?.click())}
            className="px-4 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
          >
            <FolderPlus className="w-3.5 h-3.5" />
            Selecionar Pasta
          </button>
        </div>
      </div>

      {/* Platform Capabilities Disclosure */}
      <section
        aria-label="Métodos de recebimento disponíveis"
        className="rounded-xl border p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs"
        style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
      >
        <div>
          <p className="font-semibold" style={{ color: 'var(--nm-text)' }}>
            Seleção & Arrastar/Soltar
          </p>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--nm-text-secondary)' }}>
            Disponível — Seleção múltipla, drop direto e assinatura binária ativos.
          </p>
        </div>
        <div>
          <p className="font-semibold" style={{ color: 'var(--nm-text)' }}>
            File System Access API
          </p>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--nm-text-secondary)' }}>
            {capabilities.hasDirectoryPicker
              ? 'Disponível — Acesso direto a diretórios autorizados.'
              : 'Indisponível neste navegador — Usando seletor de pasta compatível.'}
          </p>
        </div>
        <div>
          <p className="font-semibold" style={{ color: 'var(--nm-text)' }}>
            PWA Share Target
          </p>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--nm-text-secondary)' }}>
            Configurado no Manifest — Disponível ao instalar como aplicativo.
          </p>
        </div>
        <div>
          <p className="font-semibold" style={{ color: 'var(--nm-text)' }}>
            File Handling API (launchQueue)
          </p>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--nm-text-secondary)' }}>
            {capabilities.hasLaunchQueue
              ? 'Suportado — Receptor launchQueue registrado com sucesso.'
              : 'Limitado ao PWA desktop instalado — Use importação direta.'}
          </p>
        </div>
      </section>

      {/* Watched Folders */}
      {watchedFolders.length > 0 && (
        <section
          aria-label="Pastas autorizadas"
          className="rounded-xl border p-4 flex flex-col gap-2.5"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold flex items-center gap-2" style={{ color: 'var(--nm-text)' }}>
              <FolderOpen className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
              Diretórios Autorizados
            </h2>
            <button
              type="button"
              onClick={() => void pickAndScanFolder()}
              className="text-xs flex items-center gap-1 hover:underline cursor-pointer"
              style={{ color: 'var(--nm-accent-bright)' }}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reescanear pasta
            </button>
          </div>
          <div className="divide-y" style={{ borderColor: 'var(--nm-border-subtle)' }}>
            {watchedFolders.map((folder) => {
              const permLabel =
                folder.permissionStatus === 'granted'
                  ? 'Ativa'
                  : folder.permissionStatus === 'prompt'
                  ? 'Revalidar'
                  : 'Compatibilidade';
              return (
                <div key={folder.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold" style={{ color: 'var(--nm-text)' }}>
                        {folder.name}
                      </p>
                      <span
                        className="px-2 py-0.5 rounded text-[10px] font-semibold"
                        style={{
                          backgroundColor: folder.paused ? 'var(--nm-surface-muted)' : 'var(--nm-accent-soft)',
                          color: folder.paused ? 'var(--nm-text-muted)' : 'var(--nm-accent-bright)',
                        }}
                      >
                        {folder.paused ? 'Pausada' : permLabel}
                      </span>
                    </div>
                    <p className="text-[11px] mt-0.5" style={{ color: 'var(--nm-text-secondary)' }}>
                      {folder.fileCount} arquivo(s)
                      {folder.totalBytes ? ` · ${formatBytes(folder.totalBytes)}` : ''} · Atualizada:{' '}
                      {formatLocalizedDate(folder.lastScannedAt, settings.language)}
                      {folder.ignoredExtensions.length > 0 ? ` · Ignorados: ${folder.ignoredExtensions.join(', ')}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void rescanWatchedFolder(folder.id, true)}
                      className="px-2.5 py-1 rounded border text-[11px] flex items-center gap-1 cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-accent-bright)' }}
                    >
                      <RefreshCw className="w-3 h-3" />
                      Reescanear
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleWatchedFolderPaused(folder.id)}
                      className="px-2.5 py-1 rounded border text-[11px] cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
                    >
                      {folder.paused ? 'Retomar' : 'Pausar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleWatchedFolderAuto(folder.id)}
                      className="px-2.5 py-1 rounded border text-[11px] cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                    >
                      {folder.autoImport ? 'Auto-importar: ON' : 'Auto-importar: OFF'}
                    </button>
                    <button
                      type="button"
                      aria-label={`Remover pasta ${folder.name}`}
                      onClick={() => removeWatchedFolder(folder.id)}
                      className="p-1.5 rounded cursor-pointer"
                      style={{ color: 'var(--nm-error)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Receiving Queue / Inbox / Duplicates / History */}
      <section aria-label="Fila de recebimento" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold" style={{ color: 'var(--nm-text)' }}>
            Área de Recebimento e Processamento ({downloads.length})
          </h2>
          {hasCompletedOrCancelled && (
            <button
              type="button"
              onClick={clearCompletedDownloads}
              className="px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer"
              style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
            >
              Limpar concluídos
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: 'all', label: 'Todos' },
              { id: 'active', label: 'Em andamento' },
              { id: 'review', label: 'Revisão / Downloads' },
              { id: 'done', label: 'Concluídos / Falhas' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setQueueFilter(f.id)}
              className="px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors"
              style={{
                backgroundColor: queueFilter === f.id ? 'var(--nm-accent)' : 'var(--nm-surface)',
                color: queueFilter === f.id ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
                border: '1px solid var(--nm-border-subtle)',
              }}
            >
              {f.label}
            </button>
          ))}
        </div>

        {filteredDownloads.length === 0 ? (
          <div
            className="rounded-xl border p-8 text-center text-xs"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
          >
            Nenhum item nesta fila. Envie uma URL ou arraste arquivos acima para classificá-los e importá-los.
          </div>
        ) : (
          <div
            className="rounded-xl border divide-y overflow-hidden"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
          >
            {filteredDownloads.map((item) => {
              const cat = selectedCategories[item.id] ?? item.chosenCategory;
              const isActive = ACTIVE_STATUSES.includes(item.status);
              const speedLine = formatSpeedAndEta(item.speedBytesPerSec, item.etaSec);

              return (
                <div key={item.id} className="p-3.5 flex flex-col gap-2 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {item.status === 'completed' && (
                          <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--nm-success)' }} />
                        )}
                        {item.status === 'duplicate' && (
                          <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: 'var(--nm-warning)' }} />
                        )}
                        <p className="font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                          {item.fileName}
                        </p>
                      </div>
                      <p className="text-[11px] mt-0.5 font-mono-tabular truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                        {item.format} · {formatBytes(item.bytesLoaded ?? item.sizeBytes)}
                        {item.sizeBytes > 0 && item.bytesLoaded !== undefined && item.bytesLoaded < item.sizeBytes
                          ? ` / ${formatBytes(item.sizeBytes)}`
                          : ''}{' '}
                        · Origem: {item.source} · {formatLocalizedTime(item.receivedAt, settings.language)}
                        {item.sha256 ? ` · SHA-256: ${item.sha256.slice(0, 10)}…` : ''}
                      </p>
                      {isActive && speedLine && (
                        <p className="text-[11px] mt-0.5 font-mono-tabular" style={{ color: 'var(--nm-accent-bright)' }}>
                          {item.status === 'paused' ? 'Pausado' : speedLine} ({item.progress}%)
                        </p>
                      )}
                      {item.status === 'duplicate' && item.duplicateOf && (
                        <p className="text-[11px] mt-1" style={{ color: 'var(--nm-warning)' }}>
                          {DUPLICATE_REASON_LABEL[item.duplicateOf.reason]} em relação a &ldquo;{item.duplicateOf.existingTitle}&rdquo;.
                        </p>
                      )}
                      {item.errorMessage && (
                        <p className="text-[11px] mt-1" style={{ color: 'var(--nm-error)' }}>
                          {item.errorMessage}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {item.status === 'downloading' && (
                        <button
                          type="button"
                          onClick={() => pauseDownload(item.id)}
                          className="px-2.5 py-1 rounded-md border text-[11px] flex items-center gap-1 cursor-pointer"
                          style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
                        >
                          <PauseCircle className="w-3.5 h-3.5" />
                          Pausar
                        </button>
                      )}

                      {item.status === 'paused' && (
                        <button
                          type="button"
                          onClick={() => void resumeDownload(item.id)}
                          className="px-2.5 py-1 rounded-md border text-[11px] flex items-center gap-1 cursor-pointer"
                          style={{ borderColor: 'var(--nm-accent)', color: 'var(--nm-accent-bright)' }}
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                          Retomar
                        </button>
                      )}

                      {isActive && (
                        <button
                          type="button"
                          onClick={() => cancelDownload(item.id)}
                          className="px-2.5 py-1 rounded-md border text-[11px] flex items-center gap-1 cursor-pointer"
                          style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-error)' }}
                        >
                          <StopCircle className="w-3.5 h-3.5" />
                          Cancelar
                        </button>
                      )}

                      {(item.status === 'error' || item.status === 'cancelled') && (
                        <button
                          type="button"
                          onClick={() => void retryDownload(item.id)}
                          className="px-2.5 py-1 rounded-md border text-[11px] flex items-center gap-1 cursor-pointer"
                          style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Tentar Novamente
                        </button>
                      )}

                      {(item.status === 'inbox' || item.status === 'duplicate' || item.status === 'downloads-only') && (
                        <select
                          aria-label={`Categoria para ${item.fileName}`}
                          value={cat}
                          onChange={(e) =>
                            setSelectedCategories((prev) => ({
                              ...prev,
                              [item.id]: e.target.value as MediaCategory,
                            }))
                          }
                          className="px-2 py-1 rounded-md border text-[11px] outline-none"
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
                      )}

                      {(item.status === 'inbox' || item.status === 'downloads-only') && (
                        <button
                          type="button"
                          onClick={() => void confirmInboxImport(item.id, cat)}
                          className="px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer"
                          style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                        >
                          Importar para Biblioteca
                        </button>
                      )}

                      {item.status === 'downloads-only' && item.downloadBlobId && (
                        <button
                          type="button"
                          onClick={() => void handleDownloadSavedCopy(item.downloadBlobId!, item.fileName)}
                          className="px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1 cursor-pointer"
                          style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                        >
                          <Download className="w-3.5 h-3.5" />
                          Baixar cópia
                        </button>
                      )}

                      {item.status === 'duplicate' && (
                        <>
                          <button
                            type="button"
                            onClick={() => void resolveDuplicate(item.id, 'replace')}
                            className="px-3 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer"
                            style={{ borderColor: 'var(--nm-accent)', color: 'var(--nm-accent-bright)' }}
                          >
                            Substituir
                          </button>
                          <button
                            type="button"
                            onClick={() => void resolveDuplicate(item.id, 'keep-both')}
                            className="px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer"
                            style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                          >
                            Manter Ambos
                          </button>
                          <button
                            type="button"
                            onClick={() => void resolveDuplicate(item.id, 'cancel')}
                            className="px-3 py-1.5 rounded-lg border text-[11px] cursor-pointer"
                            style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                          >
                            Ignorar
                          </button>
                        </>
                      )}

                      {item.status === 'completed' && (
                        <span className="text-[11px] font-medium" style={{ color: 'var(--nm-success)' }}>
                          Importado
                        </span>
                      )}

                      <button
                        type="button"
                        aria-label={`Dispensar ${item.fileName}`}
                        onClick={() => dismissDownloadItem(item.id)}
                        className="p-1.5 rounded hover:opacity-80 cursor-pointer"
                        style={{ color: 'var(--nm-text-secondary)' }}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {isActive && (
                    <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--nm-slider-track)' }}>
                      <div
                        className="h-full transition-all duration-200"
                        style={{
                          width: `${Math.max(4, item.progress)}%`,
                          backgroundColor: item.status === 'paused' ? 'var(--nm-warning)' : 'var(--nm-accent-bright)',
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Auto-Import Rules History Log */}
      <section aria-label="Log de importação automática" className="rounded-xl border p-4 flex flex-col gap-2.5" style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold" style={{ color: 'var(--nm-text)' }}>
            Log de Importação Automática ({autoImportHistory.length})
          </h2>
          {autoImportHistory.length > 0 && (
            <button
              type="button"
              onClick={clearAutoImportHistory}
              className="text-xs hover:underline cursor-pointer"
              style={{ color: 'var(--nm-text-secondary)' }}
            >
              Limpar histórico
            </button>
          )}
        </div>

        {autoImportHistory.length === 0 ? (
          <p className="text-xs py-3" style={{ color: 'var(--nm-text-secondary)' }}>
            Nenhum evento de regra automática registrado ainda. Regras de extensões ignoradas, duplicados e importações diretas aparecerão aqui.
          </p>
        ) : (
          <div className="divide-y max-h-56 overflow-y-auto text-xs" style={{ borderColor: 'var(--nm-border-subtle)' }}>
            {autoImportHistory.slice(0, 30).map((entry) => (
              <div key={entry.id} className="py-2 flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-medium truncate" style={{ color: 'var(--nm-text)' }}>
                    {entry.fileName}
                  </p>
                  <p className="text-[10px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                    {entry.status === 'imported'
                      ? 'Importado automaticamente'
                      : entry.status === 'skipped-filter'
                      ? 'Ignorado por filtro/extensão'
                      : entry.status === 'duplicate-ignored'
                      ? 'Duplicado ignorado por regra'
                      : entry.status === 'duplicate-replaced'
                      ? 'Duplicado substituído'
                      : 'Aguardando confirmação'}
                    {entry.detail ? ` · ${entry.detail}` : ''} · Origem: {entry.source}
                  </p>
                </div>
                <span className="text-[10px] font-mono-tabular shrink-0" style={{ color: 'var(--nm-text-muted)' }}>
                  {formatLocalizedTime(entry.timestamp, settings.language)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
