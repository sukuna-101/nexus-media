import React, { useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Download,
  FolderOpen,
  HardDrive,
  Keyboard,
  Pause,
  Play,
  RefreshCw,
  Search,
  Shield,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { ThemeStudioPanel } from './ThemeStudioPanel';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { errorLogger } from '../services/errorLogger';
import { getPlatformCapabilities, getSyncMethodDescription } from '../services/fileProviders';
import { storageDb } from '../services/storageDb';
import {
  BackupConflictMode,
  BackupSelectionOptions,
  DownloadTargetMode,
  DuplicatePolicy,
  HomeSectionsConfig,
  ImportMode,
  MediaCategory,
  NavSection,
} from '../types/media';
import { formatBytes, formatDuration, getFormatCompatibilityMatrix, normalizeSearchText } from '../utils/classifier';
import { translate } from '../utils/i18n';
import { computeStorageHealth } from '../utils/onboardingAndUx';
import { playUiClickSound } from '../utils/uiSounds';

type SettingsTab =
  | 'geral'
  | 'aparencia'
  | 'reproducao'
  | 'audio'
  | 'video'
  | 'biblioteca'
  | 'armazenamento'
  | 'download-center'
  | 'privacidade'
  | 'atalhos'
  | 'estatisticas'
  | 'diagnostico'
  | 'sobre';

const TABS: { id: SettingsTab; label: string; keywords: string }[] = [
  { id: 'geral', label: 'Geral', keywords: 'idioma pwa tela inicial plataforma android ios' },
  { id: 'aparencia', label: 'Aparência', keywords: 'tema blue oceano gojo personalizar appearance cores gradientes animacoes densidade blocos inicio' },
  { id: 'reproducao', label: 'Reprodução & Gestos', keywords: 'crossfade velocidade fade retomar continuar gestos letras karaoke' },
  { id: 'audio', label: 'Áudio', keywords: 'equalizador audio lab bypass loudness bass dsp reverb mono' },
  { id: 'video', label: 'Vídeo', keywords: 'legenda srt vtt fonte sincronizacao cor' },
  { id: 'biblioteca', label: 'Biblioteca', keywords: 'organizar metadados grade albuns tamanho' },
  { id: 'armazenamento', label: 'Armazenamento & Backup', keywords: 'backup restaurar json blob orfao limpar indexeddb sha-256' },
  { id: 'download-center', label: 'Download Center', keywords: 'importacao categorias automaticas notificacoes destino downloads' },
  { id: 'privacidade', label: 'Privacidade', keywords: 'historico local-first dados privacidade limpar' },
  { id: 'atalhos', label: 'Atalhos', keywords: 'teclado espaco ctrl k' },
  { id: 'estatisticas', label: 'Estatísticas', keywords: 'tempo ouvido faixas reproducoes ranking' },
  { id: 'diagnostico', label: 'Diagnóstico', keywords: 'logs erros eventos exportacao json' },
  { id: 'sobre', label: 'Sobre & Nativo', keywords: 'versao nexus media capacitor plataforma android ios' },
];

const HOME_SECTION_LABELS: { key: keyof HomeSectionsConfig; label: string }[] = [
  { key: 'stats', label: 'Exibir resumo rápido da biblioteca' },
  { key: 'recommendations', label: 'Exibir recomendações' },
  { key: 'collections', label: 'Exibir coleções e atalhos rápidos' },
  { key: 'memories', label: 'Exibir memórias e continuar reprodução' },
  { key: 'mediaHub', label: 'Exibir painel rápido do File Manager' },
  { key: 'quickLibrary', label: 'Exibir biblioteca rápida no Início' },
  { key: 'appearance', label: 'Exibir seletor rápido de tema no Início' },
];

const AUTO_IMPORT_CAT_LABELS: { id: MediaCategory; label: string }[] = [
  { id: 'music', label: 'Músicas' },
  { id: 'video', label: 'Vídeos' },
  { id: 'image', label: 'Imagens' },
  { id: 'document', label: 'Documentos' },
  { id: 'archive', label: 'Compactados' },
  { id: 'other', label: 'Outros' },
];

export const SettingsView: React.FC = () => {
  const {
    settings,
    updateSettings,
    library,
    history,
    storageStats,
    refreshStorageStats,
    requestPersistentStorage,
    removeMediaBatch,
    openShortcutsModal,
    restoreFromBackupBundle,
    clearHistory,
    clearAllLocalData,
    toggleHiddenMedia,
    toggleHiddenFolder,
    watchedFolders,
    revalidateWatchedFolders,
    rescanWatchedFolder,
    toggleWatchedFolderPaused,
    removeWatchedFolder,
    openAddContentModal,
    reprocessLibraryMetadata,
    autoImportHistory,
    setActiveSection,
    pushToast,
    requestConfirm,
  } = useNexus();
  const [cleanupCategories, setCleanupCategories] = useState<MediaCategory[]>([]);
  const [customQuotaInputMb, setCustomQuotaInputMb] = useState<string>(() =>
    settings.customStorageQuotaMb ? String(settings.customStorageQuotaMb) : ''
  );
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [tab, setTab] = useState<SettingsTab>('aparencia');
  const [settingsSearch, setSettingsSearch] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [reprocessing, setReprocessing] = useState(false);
  const [backupProgress, setBackupProgress] = useState(0);
  const [backupSelection, setBackupSelection] = useState<BackupSelectionOptions>({
    includeMedia: true,
    includePlaylists: true,
    includeFolders: true,
    includeCollections: true,
    includeHistory: true,
    includeSettingsAndEq: true,
    includeBinaries: false,
    incrementalSinceIso: '',
  });
  const [restoreConflictMode, setRestoreConflictMode] = useState<BackupConflictMode>('merge');
  const [ignoredExtInput, setIgnoredExtInput] = useState(() =>
    settings.autoImportRules.ignoredExtensions.join(', ')
  );
  const [diagVersion, setDiagVersion] = useState(0);
  const [orphanReport, setOrphanReport] = useState<{ totalBlobs: number; orphanCount: number; orphanBytes: number } | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const backupAbortRef = useRef<AbortController | null>(null);

  const capabilities = useMemo(() => getPlatformCapabilities(), []);
  const syncDescription = useMemo(() => getSyncMethodDescription(capabilities.platform), [capabilities.platform]);
  const formatMatrix = useMemo(() => getFormatCompatibilityMatrix(), []);
  const hiddenMediaItems = useMemo(() => library.filter((m) => m.hidden), [library]);
  const diagnosticLogs = useMemo(() => {
    void diagVersion;
    return errorLogger.getLogs();
  }, [diagVersion]);

  const filteredTabs = useMemo(() => {
    const q = normalizeSearchText(settingsSearch);
    if (!q) return TABS;
    return TABS.filter(
      (t) => normalizeSearchText(t.label).includes(q) || normalizeSearchText(t.keywords).includes(q)
    );
  }, [settingsSearch]);

  const stats = useMemo(() => {
    const totalPlaySec = history.reduce((acc, h) => acc + h.durationListenedSec, 0);
    const trackCount = library.filter((m) => m.category === 'music' && !m.isSeed).length;
    const videoCount = library.filter((m) => m.category === 'video' && !m.isSeed).length;
    const topTracks = [...library]
      .filter((m) => !m.isSeed && m.playCount > 0)
      .sort((a, b) => b.playCount - a.playCount)
      .slice(0, 5);
    return { totalPlaySec, trackCount, videoCount, topTracks };
  }, [history, library]);

  const storageHealth = useMemo(
    () => computeStorageHealth(storageStats.usage, storageStats.quota, settings.customStorageQuotaMb),
    [settings.customStorageQuotaMb, storageStats.usage, storageStats.quota]
  );

  const categoryStorageSummary = useMemo(() => {
    const cats: MediaCategory[] = ['music', 'video', 'image', 'document'];
    return cats.map((cat) => {
      const items = library.filter((m) => m.category === cat && !m.isSeed);
      const bytes = items.reduce((acc, m) => acc + (m.sizeBytes ?? 0), 0);
      return { cat, count: items.length, bytes, ids: items.map((m) => m.id) };
    });
  }, [library]);

  const handleExportSelective = async (overrideBinaries?: boolean) => {
    const opts: BackupSelectionOptions = {
      ...backupSelection,
      includeBinaries: overrideBinaries !== undefined ? overrideBinaries : backupSelection.includeBinaries,
      incrementalSinceIso: backupSelection.incrementalSinceIso?.trim() || undefined,
    };
    const controller = new AbortController();
    backupAbortRef.current = controller;
    setBackupBusy(true);
    setBackupProgress(5);
    try {
      const res = await storageDb.exportSelectiveBackup(opts, setBackupProgress, controller.signal);
      const blob = new Blob([res.json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nexus-media-${opts.includeBinaries ? 'completo' : 'seletivo'}-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast(
        opts.includeBinaries
          ? res.skippedLargeFiles.length > 0
            ? `Backup exportado (${res.fileCount} arquivos; ${res.skippedLargeFiles.length} >50 MB omitido(s)).`
            : `Backup completo (${res.fileCount} arquivos + SHA-256) exportado.`
          : 'Backup seletivo de metadados + SHA-256 exportado.',
        'success'
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Não foi possível exportar o backup.', 'error');
    } finally {
      backupAbortRef.current = null;
      setBackupBusy(false);
    }
  };

  const handleExportZip = async () => {
    const opts: BackupSelectionOptions = {
      ...backupSelection,
      includeBinaries: true,
      incrementalSinceIso: backupSelection.incrementalSinceIso?.trim() || undefined,
    };
    const controller = new AbortController();
    backupAbortRef.current = controller;
    setBackupBusy(true);
    setBackupProgress(5);
    try {
      const res = await storageDb.exportZipBackup(opts, setBackupProgress, controller.signal);
      const blob = new Blob([res.zipBytes.buffer as ArrayBuffer], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nexus-media-dedup-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast(
        res.deduplicatedCount > 0
          ? `Backup ZIP criado (${res.fileCount} arquivo(s) únicos, ${res.deduplicatedCount} duplicado(s) deduplicados por SHA-256).`
          : `Backup ZIP completo criado (${res.fileCount} arquivo(s) + manifesto SHA-256).`,
        'success'
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Falha ao gerar arquivo ZIP de backup.', 'error');
    } finally {
      backupAbortRef.current = null;
      setBackupBusy(false);
    }
  };

  const handleRestoreFile = async (file: File) => {
    try {
      const isZip =
        file.name.toLowerCase().endsWith('.zip') ||
        file.type === 'application/zip' ||
        file.type === 'application/x-zip-compressed';
      const verification = isZip
        ? await storageDb.restoreZipBackup(await file.arrayBuffer())
        : await storageDb.parseAndVerifyBackup(await file.text());
      if (!verification.valid || !verification.bundle) {
        pushToast(verification.reason ?? 'Arquivo de backup inválido ou corrompido.', 'error');
        return;
      }
      const { bundle, integrityVerified } = verification;
      const modeLabel =
        restoreConflictMode === 'replace'
          ? 'Substituir tudo (apagar biblioteca atual antes)'
          : restoreConflictMode === 'overwrite-newer'
          ? 'Sobrescrever se mais recente'
          : restoreConflictMode === 'keep-existing'
          ? 'Manter existentes'
          : 'Mesclar dados';
      requestConfirm({
        title: isZip ? 'Restaurar Backup ZIP Local' : 'Restaurar Backup Local',
        message: `Backup com ${bundle.media.length} item(ns), ${
          bundle.playlists.length
        } playlist(s) e ${Object.keys(bundle.files ?? {}).length} arquivo(s) binário(s).${
          integrityVerified ? ' Assinatura SHA-256 verificada.' : ''
        } Estratégia selecionada: ${modeLabel}.`,
        confirmLabel: 'Confirmar Restauração',
        destructive: restoreConflictMode === 'replace',
        onConfirm: () => void restoreFromBackupBundle(bundle, restoreConflictMode),
      });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Arquivo de backup inválido ou corrompido.', 'error');
    }
  };

  const handleDiagnoseOrphans = async () => {
    const diag = await storageDb.diagnoseOrphanBlobs();
    const report = {
      totalBlobs: diag.totalKeys,
      orphanCount: diag.orphanKeys.length,
      orphanBytes: diag.totalOrphanBytes,
    };
    setOrphanReport(report);
    if (report.orphanCount === 0) {
      pushToast(`Verificação concluída: 0 arquivos órfãos entre ${report.totalBlobs} blobs locais.`, 'success');
    } else {
      pushToast(`${report.orphanCount} blob(s) órfão(s) detectado(s) (${formatBytes(report.orphanBytes)}).`, 'warning');
    }
  };

  const handleCleanupOrphans = async () => {
    const bytesToReclaim = orphanReport?.orphanBytes ?? 0;
    const removedCount = await storageDb.cleanupOrphanBlobs();
    await refreshStorageStats();
    setOrphanReport({ totalBlobs: 0, orphanCount: 0, orphanBytes: 0 });
    pushToast(
      bytesToReclaim > 0
        ? `${removedCount} blob(s) órfão(s) removido(s), liberando ${formatBytes(bytesToReclaim)}.`
        : `${removedCount} blob(s) órfão(s) removido(s).`,
      'success'
    );
  };

  const toggleAutoImportCat = (cat: MediaCategory) => {
    const exists = settings.autoImportCategories.includes(cat);
    const next = exists
      ? settings.autoImportCategories.filter((c) => c !== cat)
      : [...settings.autoImportCategories, cat];
    updateSettings({ autoImportCategories: next });
  };

  return (
    <div className="flex flex-col gap-4 nm-animate-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--nm-text)' }}>
          {translate(settings.language, 'settings_title')}
        </h1>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--nm-text-secondary)' }} />
          <input
            type="search"
            value={settingsSearch}
            onChange={(e) => {
              const q = e.target.value;
              setSettingsSearch(q);
              const nq = normalizeSearchText(q);
              const first = TABS.find(
                (t) => normalizeSearchText(t.label).includes(nq) || normalizeSearchText(t.keywords).includes(nq)
              );
              if (first && nq) setTab(first.id);
            }}
            placeholder={translate(settings.language, 'search_settings')}
            aria-label={translate(settings.language, 'search_settings')}
            className="w-full pl-9 pr-3 py-1.5 rounded-lg border text-xs outline-none"
            style={{
              backgroundColor: 'var(--nm-surface)',
              borderColor: 'var(--nm-border-subtle)',
              color: 'var(--nm-text)',
            }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Sub-navigation */}
        <nav
          aria-label="Categorias de configurações"
          className="lg:col-span-3 rounded-xl border p-2 flex lg:flex-col gap-1 overflow-x-auto"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
        >
          {filteredTabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className="px-3 py-2 rounded-lg text-xs font-medium text-left whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                style={{
                  backgroundColor: active ? 'var(--nm-surface-muted)' : 'transparent',
                  border: active ? '1px solid var(--nm-border)' : '1px solid transparent',
                  color: active ? 'var(--nm-text)' : 'var(--nm-text-secondary)',
                }}
              >
                {t.label}
              </button>
            );
          })}
        </nav>

        {/* Content Pane */}
        <div
          className="lg:col-span-9 rounded-xl border p-5 flex flex-col gap-4"
          style={{
            backgroundColor: 'var(--nm-surface)',
            borderColor: 'var(--nm-border)',
            boxShadow: 'var(--nm-shadow-sm)',
          }}
        >
          {tab === 'aparencia' && (
            <>
              <h2 className="text-sm font-semibold" style={{ color: 'var(--nm-text)' }}>
                Theme Studio & Aparência
              </h2>
              <ThemeStudioPanel />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t text-xs" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                <div className="flex items-center justify-between gap-2">
                  <span>Animações suaves de interface</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.animationsEnabled}
                    aria-label="Animações suaves de interface"
                    onClick={() => updateSettings({ animationsEnabled: !settings.animationsEnabled })}
                    className="w-9 h-5 rounded-full p-0.5 flex items-center cursor-pointer"
                    style={{
                      backgroundColor: settings.animationsEnabled ? 'var(--nm-accent)' : 'var(--nm-slider-track)',
                      justifyContent: settings.animationsEnabled ? 'flex-end' : 'flex-start',
                    }}
                  >
                    <span className="w-4 h-4 rounded-full bg-white block" />
                  </button>
                </div>

                <label className="flex items-center justify-between gap-2">
                  <span>Densidade do layout</span>
                  <select
                    aria-label="Densidade do layout"
                    value={settings.density}
                    onChange={(e) => updateSettings({ density: e.target.value as 'compact' | 'comfortable' })}
                    className="px-2.5 py-1 rounded-lg border outline-none"
                    style={{
                      backgroundColor: 'var(--nm-surface-muted)',
                      borderColor: 'var(--nm-border-subtle)',
                      color: 'var(--nm-text)',
                    }}
                  >
                    <option value="comfortable">Confortável</option>
                    <option value="compact">Compacto</option>
                  </select>
                </label>
              </div>

              <div className="pt-2 border-t flex flex-col gap-2" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                <h3 className="text-xs font-semibold" style={{ color: 'var(--nm-text)' }}>
                  Blocos da Tela Inicial
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {HOME_SECTION_LABELS.map((sec) => (
                    <label key={sec.key} className="flex items-center justify-between gap-2 cursor-pointer">
                      <span style={{ color: 'var(--nm-text-secondary)' }}>{sec.label}</span>
                      <input
                        type="checkbox"
                        checked={settings.homeSections[sec.key]}
                        onChange={(e) =>
                          updateSettings({
                            homeSections: { ...settings.homeSections, [sec.key]: e.target.checked },
                          })
                        }
                      />
                    </label>
                  ))}
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <span style={{ color: 'var(--nm-text-secondary)' }}>Exibir guia &ldquo;Primeiros passos&rdquo; no Início</span>
                    <input
                      type="checkbox"
                      checked={!settings.onboardingDismissed}
                      onChange={(e) => updateSettings({ onboardingDismissed: !e.target.checked })}
                    />
                  </label>
                </div>
              </div>
            </>
          )}

          {tab === 'geral' && (
            <>
              <h2 className="text-sm font-semibold" style={{ color: 'var(--nm-text)' }}>
                Configurações Gerais
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <label className="flex flex-col gap-1.5">
                  <span style={{ color: 'var(--nm-text-secondary)' }}>Idioma</span>
                  <select
                    value={settings.language}
                    onChange={(e) => updateSettings({ language: e.target.value as 'pt-BR' | 'en-US' })}
                    className="px-3 py-2 rounded-lg border outline-none"
                    style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                  >
                    <option value="pt-BR">Português (Brasil)</option>
                    <option value="en-US">English</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span style={{ color: 'var(--nm-text-secondary)' }}>Tela inicial ao abrir</span>
                  <select
                    value={settings.startSection}
                    onChange={(e) => updateSettings({ startSection: e.target.value as NavSection })}
                    className="px-3 py-2 rounded-lg border outline-none"
                    style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                  >
                    <option value="inicio">Início</option>
                    <option value="musicas">Músicas</option>
                    <option value="download-center">Download Center</option>
                    <option value="media-hub">NEXUS FILE MANAGER</option>
                  </select>
                </label>
              </div>

              <div
                className="rounded-xl border p-3.5 flex items-center justify-between gap-3 text-xs"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <div>
                  <span className="font-semibold block" style={{ color: 'var(--nm-text)' }}>
                    Sons sutis de interface (Web Audio)
                  </span>
                  <span className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                    Opcional (desativado por padrão): toque suave sintetizado localmente ao interagir com opções.
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(settings.uiSoundsEnabled)}
                  aria-label="Sons sutis de interface"
                  onClick={() => {
                    const next = !settings.uiSoundsEnabled;
                    updateSettings({ uiSoundsEnabled: next });
                    if (next) playUiClickSound(true);
                  }}
                  className="w-9 h-5 rounded-full p-0.5 flex items-center shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: settings.uiSoundsEnabled ? 'var(--nm-accent)' : 'var(--nm-slider-track)',
                    justifyContent: settings.uiSoundsEnabled ? 'flex-end' : 'flex-start',
                  }}
                >
                  <span className="w-4 h-4 rounded-full bg-white block" />
                </button>
              </div>

              {(isInstallable || isInstalled || isIOS) && (
                <div
                  className="rounded-xl border p-3.5 flex items-center justify-between gap-3 text-xs"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <div>
                    <p className="font-semibold" style={{ color: 'var(--nm-text)' }}>
                      Aplicativo Instalável (PWA)
                    </p>
                    <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                      {isInstalled
                        ? 'Instalado e pronto para uso offline em janela dedicada.'
                        : isIOS
                        ? 'No Safari iOS, toque em Compartilhar -> Adicionar à Tela de Início.'
                        : 'Instale o NEXUS MEDIA para abrir como aplicativo nativo e receber arquivos compartilhados.'}
                    </p>
                  </div>
                  {isInstallable && !isInstalled && (
                    <button
                      type="button"
                      onClick={() => void install()}
                      className="px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                      style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                    >
                      <Download className="w-3.5 h-3.5" />
                      Instalar App
                    </button>
                  )}
                </div>
              )}
            </>
          )}

          {tab === 'reproducao' && (
            <>
              <h2 className="text-sm font-semibold" style={{ color: 'var(--nm-text)' }}>
                Reprodução, Gestos & Letras
              </h2>
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span>Retomar reprodução de onde parou</span>
                <input
                  type="checkbox"
                  checked={settings.resumeOnStartup}
                  onChange={(e) => updateSettings({ resumeOnStartup: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span>Reprodução contínua (Gapless / pré-carregamento da próxima faixa)</span>
                <input
                  type="checkbox"
                  checked={settings.gaplessPlayback}
                  onChange={(e) => updateSettings({ gaplessPlayback: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span>Preservar tom vocal ao alterar velocidade (preservesPitch)</span>
                <input
                  type="checkbox"
                  checked={settings.preservesPitch !== false}
                  onChange={(e) => updateSettings({ preservesPitch: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between text-xs cursor-pointer gap-3">
                <div>
                  <span className="block">Auto-DJ local (continuação inteligente)</span>
                  <span className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                    Escolhe automaticamente a próxima música da biblioteca por gênero/artista quando a fila terminar.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoDjEnabled ?? true}
                  onChange={(e) => updateSettings({ autoDjEnabled: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span>Manter tela ativa durante reprodução (Screen Wake Lock)</span>
                <input
                  type="checkbox"
                  checked={settings.wakeLockEnabled}
                  onChange={(e) => updateSettings({ wakeLockEnabled: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span>Pausar ao desconectar fones de ouvido (MediaDevices)</span>
                <input
                  type="checkbox"
                  checked={settings.pauseOnHeadphoneDisconnect}
                  onChange={(e) => updateSettings({ pauseOnHeadphoneDisconnect: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span>Cores dinâmicas extraídas da capa na Sala de Audição</span>
                <input
                  type="checkbox"
                  checked={settings.dynamicCoverColors}
                  onChange={(e) => updateSettings({ dynamicCoverColors: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span>Gestos táteis no player</span>
                <input
                  type="checkbox"
                  checked={settings.gesturesEnabled}
                  onChange={(e) => updateSettings({ gesturesEnabled: e.target.checked })}
                />
              </label>
              <label className="text-xs flex items-center justify-between gap-4">
                <span>Salto de toque duplo / botões ±s</span>
                <select
                  value={settings.doubleTapSeekSec}
                  onChange={(e) => updateSettings({ doubleTapSeekSec: Number(e.target.value) })}
                  className="px-2.5 py-1 rounded-lg border outline-none"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <option value={5}>5 segundos</option>
                  <option value={10}>10 segundos</option>
                  <option value={15}>15 segundos</option>
                  <option value={30}>30 segundos</option>
                </select>
              </label>
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span>Rolagem automática e destaque karaokê nas letras</span>
                <input
                  type="checkbox"
                  checked={settings.lyricsKaraokeMode}
                  onChange={(e) => updateSettings({ lyricsKaraokeMode: e.target.checked, lyricsAutoScroll: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span>Notificar ao iniciar nova faixa</span>
                <input
                  type="checkbox"
                  checked={settings.notifyOnPlayback}
                  onChange={(e) => updateSettings({ notifyOnPlayback: e.target.checked })}
                />
              </label>
              <label className="text-xs flex items-center justify-between gap-4">
                <span>Velocidade padrão ({settings.playbackSpeed}x)</span>
                <input
                  type="range"
                  min={0.5}
                  max={2}
                  step={0.25}
                  value={settings.playbackSpeed}
                  onChange={(e) => updateSettings({ playbackSpeed: Number(e.target.value) })}
                  className="nm-range w-44"
                />
              </label>
              <label className="text-xs flex items-center justify-between gap-4">
                <span>Crossfade / Fade de entrada ({settings.crossfadeSec}s)</span>
                <input
                  type="range"
                  min={0}
                  max={6}
                  step={1}
                  value={settings.crossfadeSec}
                  onChange={(e) => updateSettings({ crossfadeSec: Number(e.target.value) })}
                  className="nm-range w-44"
                />
              </label>

              <div
                className="mt-2 pt-3 border-t flex flex-col gap-2.5"
                style={{ borderColor: 'var(--nm-border-subtle)' }}
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold" style={{ color: 'var(--nm-text)' }}>
                      Letras com IA (Opcional — Chave Própria)
                    </p>
                    <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                      Desligado por padrão. Nenhuma informação sai do aparelho a menos que você ative e clique em &ldquo;Buscar com IA&rdquo; no painel de letras.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    aria-label="Ativar busca de letras com IA usando chave própria"
                    checked={Boolean(settings.aiLyricsEnabled)}
                    onChange={(e) => updateSettings({ aiLyricsEnabled: e.target.checked })}
                  />
                </div>
                {settings.aiLyricsEnabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="flex flex-col gap-1 text-[11px]">
                      <span style={{ color: 'var(--nm-text-secondary)' }}>Chave de API (local)</span>
                      <input
                        type="password"
                        value={settings.aiLyricsApiKey ?? ''}
                        onChange={(e) => updateSettings({ aiLyricsApiKey: e.target.value })}
                        placeholder="sk-..."
                        className="px-2.5 py-1.5 rounded-lg border text-xs outline-none"
                        style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[11px]">
                      <span style={{ color: 'var(--nm-text-secondary)' }}>Endpoint OpenAI-compatible</span>
                      <input
                        type="text"
                        value={settings.aiLyricsEndpoint ?? 'https://api.openai.com/v1/chat/completions'}
                        onChange={(e) => updateSettings({ aiLyricsEndpoint: e.target.value })}
                        className="px-2.5 py-1.5 rounded-lg border text-xs outline-none"
                        style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[11px]">
                      <span style={{ color: 'var(--nm-text-secondary)' }}>Modelo</span>
                      <input
                        type="text"
                        value={settings.aiLyricsModel ?? 'gpt-4o-mini'}
                        onChange={(e) => updateSettings({ aiLyricsModel: e.target.value })}
                        className="px-2.5 py-1.5 rounded-lg border text-xs outline-none"
                        style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                      />
                    </label>
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'audio' && (
            <>
              <h2 className="text-sm font-semibold" style={{ color: 'var(--nm-text)' }}>
                Áudio e Equalizador
              </h2>
              <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
                Ajuste 10, 15 ou 31 bandas, Limitador Anti-Clipping, pré-amplificação, comparação A/B Bypass, Bass Boost, Loudness e 9 visualizadores no Audio Lab.
              </p>
              <button
                type="button"
                onClick={() => setActiveSection('audio-lab')}
                className="self-start px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                Abrir Audio Lab
              </button>
            </>
          )}

          {tab === 'video' && (
            <>
              <h2 className="text-sm font-semibold" style={{ color: 'var(--nm-text)' }}>
                Vídeo e Legendas
              </h2>
              <label className="text-xs flex items-center justify-between gap-4">
                <span>Tamanho da fonte das legendas ({settings.subtitleFontSize}px)</span>
                <input
                  type="range"
                  min={12}
                  max={28}
                  step={1}
                  value={settings.subtitleFontSize}
                  onChange={(e) => updateSettings({ subtitleFontSize: Number(e.target.value) })}
                  className="nm-range w-44"
                />
              </label>
              <label className="text-xs flex items-center justify-between gap-4">
                <span>Sincronização padrão de legenda ({settings.subtitleOffsetSec.toFixed(1)}s)</span>
                <input
                  type="range"
                  min={-5}
                  max={5}
                  step={0.5}
                  value={settings.subtitleOffsetSec}
                  onChange={(e) => updateSettings({ subtitleOffsetSec: Number(e.target.value) })}
                  className="nm-range w-44"
                />
              </label>
            </>
          )}

          {tab === 'biblioteca' && (
            <>
              <h2 className="text-sm font-semibold" style={{ color: 'var(--nm-text)' }}>
                Organização, Scanner & Conteúdo Oculto
              </h2>
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span>Organizar automaticamente pelos metadados do arquivo</span>
                <input
                  type="checkbox"
                  checked={settings.autoOrganizeByMetadata}
                  onChange={(e) => updateSettings({ autoOrganizeByMetadata: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                <div>
                  <span>Buscar letras automaticamente no LRCLIB ao reproduzir</span>
                  <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                    Consulta apenas nome da faixa, artista e duração quando online e salva no cache offline.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoFetchLyricsOnline ?? true}
                  onChange={(e) => updateSettings({ autoFetchLyricsOnline: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                <div>
                  <span>Buscar capas ausentes no Cover Art Archive quando online</span>
                  <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                    Respeita capas embutidas, cover.jpg da pasta e capas personalizadas pelo usuário.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoFetchCoversOnline ?? true}
                  onChange={(e) => updateSettings({ autoFetchCoversOnline: e.target.checked })}
                />
              </label>
              <label className="text-xs flex items-center justify-between gap-4">
                <span>Tamanho padrão da grade de álbuns e mídias</span>
                <select
                  value={settings.albumGridScale}
                  onChange={(e) => updateSettings({ albumGridScale: e.target.value as 'sm' | 'md' | 'lg' })}
                  className="px-2.5 py-1.5 rounded-lg border outline-none"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <option value="sm">Compacto</option>
                  <option value="md">Médio</option>
                  <option value="lg">Grande</option>
                </select>
              </label>

              <div className="pt-2 border-t flex flex-col gap-2 text-xs" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                <span className="font-semibold">Filtros do Scanner de Música</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span style={{ color: 'var(--nm-text-secondary)' }}>Ignorar áudios mais curtos que</span>
                    <select
                      value={settings.scanMinDurationSec}
                      onChange={(e) => updateSettings({ scanMinDurationSec: Number(e.target.value) })}
                      className="px-2.5 py-1.5 rounded-lg border outline-none"
                      style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                    >
                      <option value={0}>Sem mínimo</option>
                      <option value={10}>10 segundos</option>
                      <option value={30}>30 segundos</option>
                      <option value={60}>60 segundos</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span style={{ color: 'var(--nm-text-secondary)' }}>Ignorar arquivos menores que</span>
                    <select
                      value={settings.scanMinSizeKb}
                      onChange={(e) => updateSettings({ scanMinSizeKb: Number(e.target.value) })}
                      className="px-2.5 py-1.5 rounded-lg border outline-none"
                      style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                    >
                      <option value={0}>Sem mínimo</option>
                      <option value={50}>50 KB</option>
                      <option value={100}>100 KB</option>
                      <option value={250}>250 KB</option>
                    </select>
                  </label>
                </div>
              </div>

              <div
                className="pt-3 border-t flex flex-wrap items-center justify-between gap-3 text-xs"
                style={{ borderColor: 'var(--nm-border-subtle)' }}
              >
                <div>
                  <p className="font-semibold">Capas & Metadados embutidos</p>
                  <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                    Reanalisa arquivos locais para extrair capas ID3/Vorbis/MP4 e aplicar arte do mesmo álbum quando faltarem.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={reprocessing}
                  onClick={() => {
                    setReprocessing(true);
                    void reprocessLibraryMetadata().finally(() => setReprocessing(false));
                  }}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${reprocessing ? 'animate-spin' : ''}`} />
                  {reprocessing ? 'Reprocessando...' : 'Reprocessar capas e metadados'}
                </button>
              </div>

              <div className="pt-3 border-t flex flex-col gap-2.5 text-xs" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    Pastas Monitoradas ({watchedFolders.length})
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {watchedFolders.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void revalidateWatchedFolders(true)}
                        className="px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer"
                        style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-accent-bright)' }}
                      >
                        Revalidar Permissões
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openAddContentModal('watched')}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                    >
                      <FolderOpen className="w-3 h-3" />
                      Adicionar pasta vigiada
                    </button>
                  </div>
                </div>

                <div
                  className="rounded-lg border p-2.5 text-[11px]"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <span className="font-semibold" style={{ color: 'var(--nm-accent-bright)' }}>
                    {syncDescription.badge}:
                  </span>{' '}
                  <span style={{ color: 'var(--nm-text-secondary)' }}>{syncDescription.explanation}</span>
                </div>

                {watchedFolders.length === 0 ? (
                  <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                    Nenhuma pasta local vinculada. Autorize uma pasta real do aparelho para reescaneamento rápido.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {watchedFolders.map((wf) => {
                      const statusLabel = wf.paused
                        ? 'Pausada'
                        : wf.permissionStatus === 'granted'
                        ? 'Ativa'
                        : wf.permissionStatus === 'prompt'
                        ? 'Revalidar'
                        : 'Compatibilidade';
                      return (
                        <div
                          key={wf.id}
                          className="rounded-lg border px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                          style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold truncate">{wf.name}</span>
                              <span
                                className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                                style={{
                                  backgroundColor: 'var(--nm-accent-soft)',
                                  color: wf.paused ? 'var(--nm-text-muted)' : 'var(--nm-accent-bright)',
                                }}
                              >
                                {statusLabel}
                              </span>
                            </div>
                            <p className="text-[11px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                              {wf.fileCount} arquivo(s) · {formatBytes(wf.totalBytes ?? 0)}
                            </p>
                            {(wf.foundCount !== undefined || wf.lastSyncError) && (
                              <p className="text-[10px] font-mono-tabular" style={{ color: 'var(--nm-text-muted)' }}>
                                {wf.foundCount !== undefined
                                  ? `Encontrados: ${wf.foundCount} · Novos: ${wf.newCount ?? 0} · Ignorados: ${wf.ignoredCount ?? 0} · Duplicados: ${wf.duplicateCount ?? 0} · Removidos: ${wf.removedCount ?? 0}`
                                  : ''}
                                {wf.lastSyncError ? ` · Erro: ${wf.lastSyncError}` : ''}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              aria-label={`Reescanear ${wf.name}`}
                              onClick={() => void rescanWatchedFolder(wf.id, true)}
                              className="p-1.5 rounded border cursor-pointer"
                              style={{ borderColor: 'var(--nm-border-subtle)' }}
                              title="Reescanear"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={wf.paused ? `Retomar ${wf.name}` : `Pausar ${wf.name}`}
                              onClick={() => toggleWatchedFolderPaused(wf.id)}
                              className="p-1.5 rounded border cursor-pointer"
                              style={{ borderColor: 'var(--nm-border-subtle)' }}
                              title={wf.paused ? 'Retomar' : 'Pausar'}
                            >
                              {wf.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              aria-label={`Remover ${wf.name}`}
                              onClick={() => removeWatchedFolder(wf.id)}
                              className="p-1.5 rounded border cursor-pointer"
                              style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-error)' }}
                              title="Remover"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {(hiddenMediaItems.length > 0 || settings.hiddenFolders.length > 0) && (
                <div className="pt-2 border-t flex flex-col gap-2 text-xs" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                  <span className="font-semibold">
                    Itens e Pastas Ocultas ({hiddenMediaItems.length + settings.hiddenFolders.length})
                  </span>
                  <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
                    {settings.hiddenFolders.map((folderKey) => (
                      <div key={folderKey} className="flex items-center justify-between gap-2">
                        <span className="truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                          Pasta: {folderKey}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleHiddenFolder(folderKey)}
                          className="text-[11px] hover:underline cursor-pointer shrink-0"
                          style={{ color: 'var(--nm-accent-bright)' }}
                        >
                          Restaurar
                        </button>
                      </div>
                    ))}
                    {hiddenMediaItems.map((m) => (
                      <div key={m.id} className="flex items-center justify-between gap-2">
                        <span className="truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                          Faixa: {m.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => void toggleHiddenMedia(m.id)}
                          className="text-[11px] hover:underline cursor-pointer shrink-0"
                          style={{ color: 'var(--nm-accent-bright)' }}
                        >
                          Restaurar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'armazenamento' && (
            <>
              <h2 className="text-sm font-semibold flex items-center gap-1.5" style={{ color: 'var(--nm-text)' }}>
                <HardDrive className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
                Armazenamento Local & Backup Seletivo / Incremental
              </h2>
              <div
                className="rounded-xl border p-3.5 flex flex-col gap-2 text-xs"
                style={{
                  backgroundColor: 'var(--nm-surface-muted)',
                  borderColor:
                    storageHealth.tier === 'critical'
                      ? 'var(--nm-error)'
                      : storageHealth.tier === 'warning'
                      ? 'var(--nm-warning)'
                      : 'var(--nm-border-subtle)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold" style={{ color: 'var(--nm-text)' }}>
                    {storageHealth.label}
                  </span>
                  <span className="font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                    {storageStats.usage !== null ? formatBytes(storageStats.usage) : 'Indisponível'} /{' '}
                    {settings.customStorageQuotaMb
                      ? `${settings.customStorageQuotaMb} MB (Orçamento)`
                      : storageStats.quota !== null
                      ? formatBytes(storageStats.quota)
                      : 'Indisponível'}{' '}
                    ({storageHealth.usagePercent}%)
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--nm-slider-track)' }}>
                  <div
                    className="h-full transition-all"
                    style={{
                      width: `${Math.max(storageHealth.usagePercent > 0 ? 2 : 0, storageHealth.usagePercent)}%`,
                      backgroundColor:
                        storageHealth.tier === 'critical'
                          ? 'var(--nm-error)'
                          : storageHealth.tier === 'warning'
                          ? 'var(--nm-warning)'
                          : 'var(--nm-accent-bright)',
                    }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <span className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                    {storageHealth.recommendation ?? 'Espaço local adequado para armazenar mídias e metadados offline.'}
                  </span>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span
                      className="text-[11px] px-2 py-0.5 rounded border"
                      style={{
                        borderColor: 'var(--nm-border-subtle)',
                        backgroundColor: 'var(--nm-surface)',
                        color: 'var(--nm-accent-bright)',
                      }}
                    >
                      Motor: {storageDb.isOpfsActive() ? 'OPFS ativo (streaming 1–4 GB)' : 'IndexedDB (fallback local)'}
                    </span>
                    <span className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                      Armazenamento persistente:{' '}
                      <strong>
                        {storageStats.persisted === true
                          ? 'Sim'
                          : storageStats.persisted === false
                          ? 'Não'
                          : 'Indisponível'}
                      </strong>
                    </span>
                    {storageStats.persisted !== true && (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await requestPersistentStorage();
                          pushToast(
                            ok === true
                              ? 'Persistência garantida pelo navegador.'
                              : ok === false
                              ? 'O navegador manteve o armazenamento como temporário.'
                              : 'API de persistência indisponível neste navegador.',
                            ok === true ? 'success' : 'info'
                          );
                        }}
                        className="px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer"
                        style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-accent-bright)' }}
                      >
                        Solicitar Persistência
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={() => void handleExportSelective(false)}
                      className="px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                      style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-accent-bright)' }}
                    >
                      Exportar Backup Metadados
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                  <span className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                    Orçamento local personalizado (MB — vazio usa estimativa do navegador):
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={64}
                      max={65536}
                      placeholder="Auto"
                      aria-label="Orçamento personalizado em MB"
                      value={customQuotaInputMb}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setCustomQuotaInputMb(raw);
                        const num = Number(raw);
                        updateSettings({
                          customStorageQuotaMb: raw.trim() && Number.isFinite(num) && num >= 64 ? Math.round(num) : undefined,
                        });
                      }}
                      className="w-24 px-2 py-1 rounded-lg border font-mono-tabular text-[11px] outline-none"
                      style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                    />
                    {customQuotaInputMb && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomQuotaInputMb('');
                          updateSettings({ customStorageQuotaMb: undefined });
                        }}
                        className="px-2 py-1 rounded border text-[11px] cursor-pointer"
                        style={{ borderColor: 'var(--nm-border-subtle)' }}
                      >
                        Auto
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Cleanup by Category */}
              <div
                className="rounded-xl border p-3.5 flex flex-col gap-2.5 text-xs"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">Limpeza por Categoria</span>
                  <button
                    type="button"
                    disabled={cleanupCategories.length === 0}
                    onClick={() => {
                      const ids = categoryStorageSummary
                        .filter((c) => cleanupCategories.includes(c.cat))
                        .flatMap((c) => c.ids);
                      if (ids.length === 0) {
                        pushToast('Nenhum item importado nas categorias marcadas.', 'info');
                        return;
                      }
                      requestConfirm({
                        title: 'Remover arquivos por categoria',
                        message: `Remover ${ids.length} item(ns) das categorias selecionadas? Os arquivos binários no IndexedDB também serão limpos.`,
                        confirmLabel: 'Remover Selecionados',
                        destructive: true,
                        onConfirm: async () => {
                          await removeMediaBatch(ids);
                          setCleanupCategories([]);
                        },
                      });
                    }}
                    className="px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                    style={{ backgroundColor: 'var(--nm-error)', color: '#FFFFFF' }}
                  >
                    Remover Categorias Selecionadas
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {categoryStorageSummary.map((c) => {
                    const label =
                      c.cat === 'music' ? 'Músicas' : c.cat === 'video' ? 'Vídeos' : c.cat === 'image' ? 'Imagens' : 'Documentos';
                    const checked = cleanupCategories.includes(c.cat);
                    return (
                      <label
                        key={c.cat}
                        className="rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2 cursor-pointer"
                        style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                      >
                        <div className="min-w-0">
                          <span className="block font-medium truncate">{label}</span>
                          <span className="text-[10px] font-mono-tabular" style={{ color: 'var(--nm-text-secondary)' }}>
                            {c.count} · {formatBytes(c.bytes)}
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setCleanupCategories((prev) =>
                              e.target.checked ? [...prev, c.cat] : prev.filter((x) => x !== c.cat)
                            )
                          }
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Selective Backup Checkboxes + Incremental Date */}
              <div
                className="rounded-xl border p-3.5 flex flex-col gap-2.5 text-xs"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <span className="font-semibold">Escopo do Backup (Exportação Seletiva + SHA-256)</span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { key: 'includeMedia', label: 'Metadados de Mídia' },
                      { key: 'includePlaylists', label: 'Playlists' },
                      { key: 'includeFolders', label: 'Pastas' },
                      { key: 'includeCollections', label: 'Coleções' },
                      { key: 'includeHistory', label: 'Histórico' },
                      { key: 'includeSettingsAndEq', label: 'Configurações & EQ' },
                      { key: 'includeBinaries', label: 'Arquivos Binários (<=50MB)' },
                    ] as const
                  ).map((opt) => (
                    <label key={opt.key} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={backupSelection[opt.key]}
                        onChange={(e) =>
                          setBackupSelection((prev) => ({ ...prev, [opt.key]: e.target.checked }))
                        }
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>

                <label className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                  <span style={{ color: 'var(--nm-text-secondary)' }}>
                    Incremental desde (opcional — vazio = tudo):
                  </span>
                  <input
                    type="date"
                    value={backupSelection.incrementalSinceIso ?? ''}
                    onChange={(e) =>
                      setBackupSelection((prev) => ({ ...prev, incrementalSinceIso: e.target.value }))
                    }
                    className="px-2.5 py-1 rounded-lg border outline-none"
                    style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                  />
                </label>
              </div>

              {backupBusy && (
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--nm-slider-track)' }}>
                    <div className="h-full transition-all" style={{ width: `${backupProgress}%`, backgroundColor: 'var(--nm-accent-bright)' }} />
                  </div>
                  <span className="font-mono-tabular text-[11px]">{backupProgress}%</span>
                  <button
                    type="button"
                    onClick={() => backupAbortRef.current?.abort()}
                    className="px-2.5 py-1 rounded border text-[11px] cursor-pointer"
                    style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-error)' }}
                  >
                    Cancelar
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={() => void handleExportSelective()}
                  className="px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                >
                  <Download className="w-3.5 h-3.5" />
                  Exportar Backup Configurado
                </button>
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={() => void handleExportSelective(true)}
                  className="px-4 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
                >
                  <Download className="w-3.5 h-3.5" />
                  Backup Completo Rápido (.JSON)
                </button>
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={() => void handleExportZip()}
                  className="px-4 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  style={{ borderColor: 'var(--nm-accent)', color: 'var(--nm-accent-bright)' }}
                >
                  <Download className="w-3.5 h-3.5" />
                  Exportar ZIP Deduplicado (.ZIP)
                </button>
              </div>

              {/* Restore Conflict Policy + Input */}
              <div
                className="pt-3 border-t flex flex-wrap items-center justify-between gap-2 text-xs"
                style={{ borderColor: 'var(--nm-border-subtle)' }}
              >
                <label className="flex items-center gap-2">
                  <span style={{ color: 'var(--nm-text-secondary)' }}>Conflitos na restauração:</span>
                  <select
                    aria-label="Política de conflito na restauração"
                    value={restoreConflictMode}
                    onChange={(e) => setRestoreConflictMode(e.target.value as BackupConflictMode)}
                    className="px-2.5 py-1.5 rounded-lg border outline-none"
                    style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                  >
                    <option value="merge">Mesclar (atualizar itens iguais)</option>
                    <option value="overwrite-newer">Sobrescrever apenas se mais recente</option>
                    <option value="keep-existing">Manter itens existentes</option>
                    <option value="replace">Substituir biblioteca completa</option>
                  </select>
                </label>

                <input
                  ref={restoreInputRef}
                  type="file"
                  accept=".json,.zip,application/json,application/zip"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleRestoreFile(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => restoreInputRef.current?.click()}
                  className="px-4 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Restaurar Backup (.JSON / .ZIP)
                </button>
              </div>

              <div className="pt-3 border-t flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                <div className="text-xs">
                  <p className="font-semibold">Manutenção e Integridade do IndexedDB</p>
                  <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                    {orphanReport
                      ? `${orphanReport.totalBlobs} blobs totais · ${orphanReport.orphanCount} órfão(s) (${formatBytes(orphanReport.orphanBytes)})`
                      : 'Verifique e limpe arquivos binários órfãos sem referência na biblioteca.'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleDiagnoseOrphans()}
                    className="px-3 py-1.5 rounded-lg border text-xs cursor-pointer"
                    style={{ borderColor: 'var(--nm-border-subtle)' }}
                  >
                    Diagnosticar
                  </button>
                  {orphanReport && orphanReport.orphanCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleCleanupOrphans()}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      style={{ backgroundColor: 'var(--nm-error)', color: '#FFFFFF' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Limpar Órfãos
                    </button>
                  )}
                </div>
              </div>
            </>
          )}

          {tab === 'download-center' && (
            <>
              <h2 className="text-sm font-semibold" style={{ color: 'var(--nm-text)' }}>
                Download Center & Regras de Importação Automática
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="flex flex-col gap-1.5">
                  <span style={{ color: 'var(--nm-text-secondary)' }}>Modo padrão de recebimento</span>
                  <select
                    value={settings.importMode}
                    onChange={(e) => updateSettings({ importMode: e.target.value as ImportMode })}
                    className="px-3 py-2 rounded-lg border outline-none"
                    style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                  >
                    <option value="auto">Importação automática</option>
                    <option value="review">Revisar antes de importar</option>
                    <option value="manual">Escolher categoria manualmente</option>
                    <option value="inbox-only">Manter na área de recebimento</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span style={{ color: 'var(--nm-text-secondary)' }}>Destino padrão de downloads URL</span>
                  <select
                    value={settings.downloadTarget}
                    onChange={(e) => updateSettings({ downloadTarget: e.target.value as DownloadTargetMode })}
                    className="px-3 py-2 rounded-lg border outline-none"
                    style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                  >
                    <option value="library">Adicionar à Biblioteca</option>
                    <option value="downloads-only">Manter apenas em Downloads</option>
                  </select>
                </label>
              </div>

              <div className="pt-2 border-t flex flex-col gap-2" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                <span className="text-xs font-semibold">Tipos com importação automática permitida</span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                  {AUTO_IMPORT_CAT_LABELS.map((cat) => (
                    <label key={cat.id} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.autoImportCategories.includes(cat.id)}
                        onChange={() => toggleAutoImportCat(cat.id)}
                      />
                      <span>{cat.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Granular Auto-Import Rules */}
              <div className="pt-2 border-t grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span style={{ color: 'var(--nm-text-secondary)' }}>Extensões ignoradas (separadas por vírgula)</span>
                  <input
                    type="text"
                    value={ignoredExtInput}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setIgnoredExtInput(raw);
                      const list = raw
                        .split(',')
                        .map((s) => s.trim().replace(/^\./, '').toLowerCase())
                        .filter(Boolean);
                      updateSettings({
                        autoImportRules: { ...settings.autoImportRules, ignoredExtensions: list },
                      });
                    }}
                    placeholder="tmp, crdownload, part, log"
                    className="px-3 py-1.5 rounded-lg border font-mono-tabular outline-none"
                    style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--nm-text-secondary)' }}>Política de duplicados</span>
                  <select
                    value={settings.autoImportRules.duplicatePolicy}
                    onChange={(e) =>
                      updateSettings({
                        autoImportRules: {
                          ...settings.autoImportRules,
                          duplicatePolicy: e.target.value as DuplicatePolicy,
                        },
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg border outline-none"
                    style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                  >
                    <option value="ignore">Perguntar / Ignorar</option>
                    <option value="replace">Substituir existente</option>
                    <option value="keep-both">Manter ambos automaticamente</option>
                  </select>
                </label>
              </div>

              <label className="flex items-center justify-between text-xs gap-4">
                <span>Avisar ao importar arquivos maiores que</span>
                <select
                  value={settings.autoImportRules.largeFileWarnMb}
                  onChange={(e) =>
                    updateSettings({
                      autoImportRules: { ...settings.autoImportRules, largeFileWarnMb: Number(e.target.value) },
                    })
                  }
                  className="px-2.5 py-1 rounded-lg border outline-none"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <option value={50}>50 MB</option>
                  <option value={120}>120 MB</option>
                  <option value={250}>250 MB</option>
                  <option value={500}>500 MB</option>
                </select>
              </label>

              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span>Notificar ao concluir importação</span>
                <input
                  type="checkbox"
                  checked={settings.notifyOnImport}
                  onChange={(e) => updateSettings({ notifyOnImport: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span>Notificar ao concluir download externo</span>
                <input
                  type="checkbox"
                  checked={settings.notifyOnDownload}
                  onChange={(e) => updateSettings({ notifyOnDownload: e.target.checked })}
                />
              </label>

              <div className="pt-2 border-t flex items-center justify-between text-xs" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                <span style={{ color: 'var(--nm-text-secondary)' }}>
                  {autoImportHistory.length} evento(s) no log de regras automáticas
                </span>
                <button
                  type="button"
                  onClick={() => setActiveSection('download-center')}
                  className="text-xs font-medium hover:underline cursor-pointer"
                  style={{ color: 'var(--nm-accent-bright)' }}
                >
                  Abrir Download Center
                </button>
              </div>
            </>
          )}

          {tab === 'privacidade' && (
            <>
              <h2 className="text-sm font-semibold flex items-center gap-1.5" style={{ color: 'var(--nm-text)' }}>
                <Shield className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
                Privacidade e Dados Locais
              </h2>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--nm-text-secondary)' }}>
                O NEXUS MEDIA opera 100% local-first. Nenhuma mídia, histórico ou metadado é enviado a servidores externos, nenhuma conta é exigida e arquivos compactados nunca são extraídos automaticamente.
              </p>
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span>Registrar histórico de reprodução localmente</span>
                <input
                  type="checkbox"
                  checked={settings.saveHistory}
                  onChange={(e) => updateSettings({ saveHistory: e.target.checked })}
                />
              </label>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    requestConfirm({
                      title: 'Limpar histórico local',
                      message: 'Deseja apagar todos os registros de reprodução armazenados localmente?',
                      confirmLabel: 'Limpar Histórico',
                      destructive: true,
                      onConfirm: () => void clearHistory(),
                    })
                  }
                  className="px-3.5 py-1.5 rounded-lg border text-xs cursor-pointer"
                  style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-error)' }}
                >
                  Limpar Histórico Local
                </button>
                <button
                  type="button"
                  onClick={() =>
                    requestConfirm({
                      title: 'Apagar todos os dados locais',
                      message:
                        'Isto removerá permanentemente sua biblioteca, playlists, pastas monitoradas, histórico, temas personalizados e binários salvos no IndexedDB.',
                      confirmLabel: 'Apagar Tudo',
                      destructive: true,
                      onConfirm: () => void clearAllLocalData(),
                    })
                  }
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  style={{ backgroundColor: 'var(--nm-error)', color: '#FFFFFF' }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Apagar todos os dados locais
                </button>
              </div>
            </>
          )}

          {tab === 'atalhos' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold flex items-center gap-1.5" style={{ color: 'var(--nm-text)' }}>
                  <Keyboard className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
                  Atalhos de Teclado
                </h2>
                <button
                  type="button"
                  onClick={openShortcutsModal}
                  className="px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
                  style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-accent-bright)' }}
                >
                  Abrir Painel Flutuante (?)
                </button>
              </div>
              <div className="divide-y text-xs" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                {[
                  ['Exibir guia rápido de atalhos', '?'],
                  ['Focar busca rápida global', 'Ctrl+K ou /'],
                  ['Reproduzir / Pausar', 'Espaço'],
                  ['Avançar / Retroceder 5s (ou 30s com Shift)', 'Seta Direita / Esquerda'],
                  ['Aumentar / Diminuir Volume', 'Seta Cima / Baixo'],
                  ['Silenciar / Ativar Som', 'M'],
                  ['Próxima faixa da fila', 'N'],
                  ['Alternar repetição (Desligado / Tudo / Uma)', 'L'],
                  ['Alternar modo aleatório (Shuffle)', 'S'],
                  ['Ajustar velocidade (±0.25x)', '+ / -'],
                  ['Expandir / recolher player em tela cheia', 'F'],
                  ['Abrir Audio Lab (Equalizador & Visualizador)', 'V'],
                  ['Fechar janela / modal ativo', 'Esc'],
                ].map(([action, key]) => (
                  <div key={action} className="py-2 flex items-center justify-between">
                    <span style={{ color: 'var(--nm-text-secondary)' }}>{action}</span>
                    <kbd
                      className="px-2 py-0.5 rounded border font-mono-tabular text-[11px]"
                      style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                    >
                      {key}
                    </kbd>
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === 'estatisticas' && (
            <>
              <h2 className="text-sm font-semibold flex items-center gap-1.5" style={{ color: 'var(--nm-text)' }}>
                <BarChart3 className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
                Estatísticas Reais da Biblioteca
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-lg border p-3" style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}>
                  <p className="font-mono-tabular text-lg font-bold">{formatDuration(stats.totalPlaySec)}</p>
                  <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>Tempo total ouvido</p>
                </div>
                <div className="rounded-lg border p-3" style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}>
                  <p className="font-mono-tabular text-lg font-bold">{stats.trackCount}</p>
                  <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>Faixas de áudio</p>
                </div>
                <div className="rounded-lg border p-3" style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}>
                  <p className="font-mono-tabular text-lg font-bold">{history.length}</p>
                  <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>Reproduções</p>
                </div>
              </div>

              {stats.topTracks.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
                  Reproduza faixas para gerar rankings reais.
                </p>
              ) : (
                <div className="flex flex-col gap-1.5 pt-2">
                  <p className="text-xs font-semibold">Mais Reproduzidas</p>
                  {stats.topTracks.map((t) => (
                    <div key={t.id} className="flex items-center justify-between text-xs">
                      <span className="truncate">{t.title} — {t.artist}</span>
                      <span className="font-mono-tabular" style={{ color: 'var(--nm-accent-bright)' }}>
                        {t.playCount}x
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'diagnostico' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold" style={{ color: 'var(--nm-text)' }}>
                  Registros de Diagnóstico Local ({diagnosticLogs.length})
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const blob = new Blob([JSON.stringify(diagnosticLogs, null, 2)], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `nexus-diagnostico-${new Date().toISOString().slice(0, 10)}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="px-2.5 py-1 rounded-lg border text-xs cursor-pointer"
                    style={{ borderColor: 'var(--nm-border-subtle)' }}
                  >
                    Exportar JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      errorLogger.clear();
                      setDiagVersion((v) => v + 1);
                      pushToast('Logs de diagnóstico limpos.', 'info');
                    }}
                    className="px-2.5 py-1 rounded-lg border text-xs cursor-pointer"
                    style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-error)' }}
                  >
                    Limpar
                  </button>
                </div>
              </div>
              {diagnosticLogs.length === 0 ? (
                <p className="text-xs py-6 text-center" style={{ color: 'var(--nm-text-secondary)' }}>
                  Nenhum evento ou erro registrado nesta sessão.
                </p>
              ) : (
                <div className="divide-y max-h-72 overflow-y-auto text-xs" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                  {diagnosticLogs.map((log) => (
                    <div key={log.id} className="py-2 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono-tabular text-[11px] font-semibold">
                          [{log.level.toUpperCase()}] {log.scope}
                        </p>
                        <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                          {log.message}
                        </p>
                      </div>
                      <span className="font-mono-tabular text-[10px] shrink-0" style={{ color: 'var(--nm-text-muted)' }}>
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'sobre' && (
            <>
              <h2 className="font-display text-xl font-bold" style={{ color: 'var(--nm-text)' }}>
                NEXUS MEDIA — Arquitetura Local-First & Capacidades por Plataforma
              </h2>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--nm-text-secondary)' }}>
                Your Media. Your Space. Your Experience. Central multimídia offline com IndexedDB, Web Audio API DSP de 10/15/31 bandas + Limitador, A/B Bypass, Conversor Áudio/Vídeo/Imagem, Download Center HTTP Range, Transferência LAN autenticada por Bearer token e verificação SHA-256.
              </p>

              <div
                className="rounded-xl border p-3.5 flex flex-col gap-2 text-xs"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <p className="font-semibold flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
                  Provedor de Plataforma Ativo: {capabilities.platform.toUpperCase()}
                </p>

                <div className="overflow-x-auto pt-1">
                  <table className="w-full text-left text-[11px] border-collapse">
                    <thead>
                      <tr className="border-b" style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-muted)' }}>
                        <th className="py-1.5 pr-3">Recurso</th>
                        <th className="py-1.5 pr-3">Web / PWA Atual</th>
                        <th className="py-1.5">Android / iOS (Capacitor)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                      <tr>
                        <td className="py-1.5 pr-3 font-medium">Varredura de pastas</td>
                        <td className="py-1.5 pr-3" style={{ color: 'var(--nm-text-secondary)' }}>
                          {capabilities.hasDirectoryPicker ? 'File System Access API (com permissão)' : 'webkitdirectory / Drag & Drop'}
                        </td>
                        <td className="py-1.5" style={{ color: 'var(--nm-text-secondary)' }}>SAF / MediaStore / Files App</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 pr-3 font-medium">Conversão WAV / WebM / Imagem</td>
                        <td className="py-1.5 pr-3" style={{ color: 'var(--nm-text-secondary)' }}>100% local via Web Audio / MediaRecorder / Canvas</td>
                        <td className="py-1.5" style={{ color: 'var(--nm-text-secondary)' }}>Opcional FFmpeg nativo para MP3/MKV</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 pr-3 font-medium">Toques de chamada</td>
                        <td className="py-1.5 pr-3" style={{ color: 'var(--nm-text-secondary)' }}>Exporta .WAV local (seleção manual no SO)</td>
                        <td className="py-1.5" style={{ color: 'var(--nm-text-secondary)' }}>Android RingtoneManager / iOS GarageBand</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 pr-3 font-medium">Reprodução em 2º plano</td>
                        <td className="py-1.5 pr-3" style={{ color: 'var(--nm-text-secondary)' }}>Media Session API + Wake Lock opcional</td>
                        <td className="py-1.5" style={{ color: 'var(--nm-text-secondary)' }}>Foreground Service / AVAudioSession</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div
                className="rounded-xl border p-3.5 flex flex-col gap-3 text-xs"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <p className="font-semibold">Matriz de Compatibilidade de Formatos</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {formatMatrix.map((grp) => (
                    <div
                      key={grp.category}
                      className="rounded-lg border p-2.5 flex flex-col gap-2"
                      style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                    >
                      <span className="font-semibold" style={{ color: 'var(--nm-accent-bright)' }}>
                        {grp.title}
                      </span>
                      {grp.formats.map((fmt) => (
                        <div key={fmt.ext} className="space-y-0.5 text-[11px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-tabular font-semibold">{fmt.ext}</span>
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0"
                              style={{
                                backgroundColor:
                                  fmt.support === 'native' ? 'var(--nm-success-bg)' : 'var(--nm-accent-soft)',
                                color: fmt.support === 'native' ? 'var(--nm-success)' : 'var(--nm-accent-bright)',
                              }}
                            >
                              {fmt.support === 'native' ? 'Nativo' : fmt.support === 'limited' ? 'Limitado' : 'Catalogado'}
                            </span>
                          </div>
                          <p style={{ color: 'var(--nm-text-secondary)' }}>{fmt.note}</p>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
