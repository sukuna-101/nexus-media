import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  DatabaseBackup,
  Download,
  Eye,
  EyeOff,
  FolderSearch,
  Headphones,
  Info,
  Palette,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { ThemeStudioPanel } from '../ThemeStudioPanel';
import { VaultPinGate } from '../VaultPinGate';
import { useNexus } from '../../context/NexusContext';
import { getPlatformCapabilities, getSyncMethodDescription } from '../../services/fileProviders';
import { requestNativeBatteryExemption, requestNativeOverlayPermission } from '../../services/nativeBridge';
import { groupMusicByDirectory } from '../../services/libraryService';
import { storageDb } from '../../services/storageDb';
import { NavSection } from '../../types/media';
import { formatBytes } from '../../utils/classifier';
import { MobileSurfacePalette } from '../../utils/mobileMusicData';

type SettingsSubPage = 'main' | 'scan' | 'hidden' | 'backup' | 'transfer' | 'about';

interface MobileSettingsViewProps {
  palette: MobileSurfacePalette;
  onClose: () => void;
  onOpenTool: (section: NavSection) => void;
}

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: () => void;
  label: string;
  palette: MobileSurfacePalette;
}> = ({ checked, onChange, label, palette }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={onChange}
    className="w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 flex items-center"
    style={{
      backgroundColor: checked ? palette.accent : palette.surfaceElevated,
      border: `1px solid ${checked ? palette.accent : palette.borderSubtle}`,
    }}
  >
    <span
      className="w-4 h-4 rounded-full bg-white shadow transition-transform"
      style={{
        transform: checked ? 'translateX(20px)' : 'translateX(2px)',
      }}
    />
  </button>
);

export const MobileSettingsView: React.FC<MobileSettingsViewProps> = ({
  palette,
  onClose,
  onOpenTool,
}) => {
  const {
    settings,
    updateSettings,
    library,
    folders,
    storageStats,
    pickAndScanFolder,
    reprocessLibraryMetadata,
    importFiles,
    toggleHiddenMedia,
    toggleHiddenFolder,
    vaultUnlocked,
    setVaultUnlocked,
    restoreFromBackupBundle,
    clearAllLocalData,
    pushToast,
    requestConfirm,
    registerBackHandler,
  } = useNexus();

  const [subPage, setSubPage] = useState<SettingsSubPage>('main');
  const [hiddenTab, setHiddenTab] = useState<'pastas' | 'faixas'>('pastas');
  const [backupBusy, setBackupBusy] = useState(false);
  const [reprocessing, setReprocessing] = useState(false);

  const audioImportRef = useRef<HTMLInputElement | null>(null);
  const backupFileRef = useRef<HTMLInputElement | null>(null);
  const syncInfo = useMemo(() => getSyncMethodDescription(getPlatformCapabilities().platform), []);

  useEffect(() => {
    if (subPage === 'main') return;
    return registerBackHandler('mobile-settings-subpage', () => {
      setSubPage('main');
      return true;
    });
  }, [registerBackHandler, subPage]);

  const allMusic = useMemo(() => library.filter((m) => m.category === 'music'), [library]);
  const hiddenTracks = useMemo(() => allMusic.filter((m) => m.hidden), [allMusic]);
  const hiddenFolderGroups = useMemo(() => {
    const groups = groupMusicByDirectory(allMusic, folders, settings.hiddenFolders ?? [], true);
    return groups.filter((g) => g.hidden);
  }, [allMusic, folders, settings.hiddenFolders]);

  const handleExportBackup = async () => {
    try {
      setBackupBusy(true);
      const res = await storageDb.exportFullBackup();
      const blob = new Blob([res.json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nexus-media-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast('Backup completo exportado com verificação SHA-256.', 'success');
    } catch {
      pushToast('Não foi possível gerar o backup local.', 'error');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreBackupFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = await storageDb.parseAndVerifyBackup(text);
      if (!parsed.valid || !parsed.bundle) {
        pushToast(parsed.reason || 'Arquivo de backup inválido.', 'error');
        return;
      }
      requestConfirm({
        title: 'Restaurar dados do NEXUS MEDIA',
        message: `Arquivo válido (${parsed.bundle.media.length} mídias, ${parsed.bundle.playlists.length} playlists). Deseja mesclar com a biblioteca atual?`,
        confirmLabel: 'Restaurar',
        onConfirm: () => void restoreFromBackupBundle(parsed.bundle!, 'merge'),
      });
    } catch {
      pushToast('Falha ao ler o arquivo de backup.', 'error');
    }
  };

  const subTitleMap: Record<SettingsSubPage, string> = {
    main: 'Definições',
    scan: 'Escanear Música',
    hidden: 'Pasta Privada & Ocultas',
    backup: 'Dados backup & restaurar',
    transfer: 'Transferência de música',
    about: 'Sobre o NEXUS MEDIA',
  };

  return (
    <div
      className="flex flex-col min-h-screen pb-24 nm-animate-in"
      style={{ backgroundColor: palette.bg, color: palette.text }}
    >
      <input
        ref={audioImportRef}
        type="file"
        accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a,.aac,.opus"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void importFiles(e.target.files, 'upload', 'auto');
            e.target.value = '';
          }
        }}
      />
      <input
        ref={backupFileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleRestoreBackupFile(f);
          e.target.value = '';
        }}
      />

      {/* Sticky Back Header */}
      <header
        className="sticky top-0 z-30 h-14 pt-safe px-2 flex items-center gap-2 backdrop-blur-md"
        style={{
          backgroundColor: palette.glass,
          borderBottom: `1px solid ${palette.borderSubtle}`,
        }}
      >
        <button
          type="button"
          aria-label={subPage === 'main' ? 'Fechar definições' : 'Voltar para definições'}
          onClick={() => (subPage === 'main' ? onClose() : setSubPage('main'))}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer"
          style={{ color: palette.text }}
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-base font-bold truncate">{subTitleMap[subPage]}</h1>
      </header>

      <main className="flex-1 p-4 flex flex-col gap-5">
        {subPage === 'main' && (
          <>
            {/* Theme Studio Compact Selector */}
            <section className="flex flex-col gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider px-1" style={{ color: palette.textSecondary }}>
                Tema visual & Personalização
              </h2>
              <div
                className="rounded-2xl p-3.5"
                style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
              >
                <ThemeStudioPanel compact />
              </div>
            </section>

            {/* Primary Navigation Entries matching reference video 01:25 */}
            <section
              className="rounded-2xl overflow-hidden flex flex-col divide-y"
              style={{
                backgroundColor: palette.surface,
                border: `1px solid ${palette.borderSubtle}`,
              }}
            >
              {[
                {
                  id: 'scan' as const,
                  label: 'Escanear Música',
                  sub: `Filtros: ≥ ${settings.scanMinDurationSec}s · ≥ ${settings.scanMinSizeKb} KB`,
                  icon: FolderSearch,
                },
                {
                  id: 'hidden' as const,
                  label: 'Pasta privada & Ocultas',
                  sub: `${settings.vaultPinHash ? 'PIN ativo · ' : ''}${hiddenFolderGroups.length} pasta(s) · ${hiddenTracks.length} faixa(s)`,
                  icon: EyeOff,
                },
                {
                  id: 'backup' as const,
                  label: 'Dados backup & restaurar',
                  sub: 'Exportação e restauração local segura',
                  icon: DatabaseBackup,
                },
                {
                  id: 'transfer' as const,
                  label: 'Transferência de música',
                  sub: 'Enviar ou receber faixas na rede local',
                  icon: Send,
                },
              ].map((row) => {
                const Icon = row.icon;
                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => setSubPage(row.id)}
                    className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                    style={{ borderColor: palette.borderSubtle }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon className="w-5 h-5 shrink-0" style={{ color: palette.accent }} />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{row.label}</p>
                        <p className="text-xs truncate" style={{ color: palette.textSecondary }}>
                          {row.sub}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 shrink-0" style={{ color: palette.textMuted }} />
                  </button>
                );
              })}
            </section>

            {/* Reprodução */}
            <section className="flex flex-col gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider px-1" style={{ color: palette.textSecondary }}>
                Reprodução
              </h2>
              <div
                className="rounded-2xl p-4 flex flex-col gap-4"
                style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">Crossfade entre faixas</span>
                    <span className="text-xs font-bold tabular-nums" style={{ color: palette.accent }}>
                      {settings.crossfadeSec === 0 ? 'Desligado' : `${settings.crossfadeSec}s`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={8}
                    step={1}
                    value={settings.crossfadeSec}
                    aria-label="Crossfade em segundos"
                    onChange={(e) => updateSettings({ crossfadeSec: Number(e.target.value) })}
                    className="nm-range w-full"
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">Reprodução sem pausas</p>
                    <p className="text-xs" style={{ color: palette.textSecondary }}>
                      Pré-carrega a próxima faixa automaticamente
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.gaplessPlayback}
                    onChange={() => updateSettings({ gaplessPlayback: !settings.gaplessPlayback })}
                    label="Reprodução sem pausas"
                    palette={palette}
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">Pausar ao desconectar fone</p>
                    <p className="text-xs" style={{ color: palette.textSecondary }}>
                      Interrompe o áudio se o dispositivo de saída cair
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.pauseOnHeadphoneDisconnect}
                    onChange={() =>
                      updateSettings({ pauseOnHeadphoneDisconnect: !settings.pauseOnHeadphoneDisconnect })
                    }
                    label="Pausar ao desconectar fone"
                    palette={palette}
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">Cores dinâmicas da capa</p>
                    <p className="text-xs" style={{ color: palette.textSecondary }}>
                      Extrai acento visual da capa no player expandido
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.dynamicCoverColors}
                    onChange={() => updateSettings({ dynamicCoverColors: !settings.dynamicCoverColors })}
                    label="Cores dinâmicas da capa"
                    palette={palette}
                  />
                </div>
              </div>
            </section>

            {/* Preferências */}
            <section className="flex flex-col gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider px-1" style={{ color: palette.textSecondary }}>
                Preferência
              </h2>
              <div
                className="rounded-2xl p-4 flex flex-col gap-4"
                style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">Manter tela ligada</p>
                    <p className="text-xs" style={{ color: palette.textSecondary }}>
                      Impede bloqueio automático durante reprodução
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.wakeLockEnabled}
                    onChange={() => updateSettings({ wakeLockEnabled: !settings.wakeLockEnabled })}
                    label="Manter tela ligada"
                    palette={palette}
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">Notificação de reprodução</p>
                    <p className="text-xs" style={{ color: palette.textSecondary }}>
                      Exibir aviso breve ao trocar de música
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.notifyOnPlayback}
                    onChange={() => updateSettings({ notifyOnPlayback: !settings.notifyOnPlayback })}
                    label="Notificação de reprodução"
                    palette={palette}
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">Letras flutuantes</p>
                    <p className="text-xs" style={{ color: palette.textSecondary }}>
                      Exibe janela arrastável com a letra sincronizada (e sobreposição no Android)
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={Boolean(settings.floatingLyricsEnabled)}
                    onChange={() => {
                      const next = !settings.floatingLyricsEnabled;
                      updateSettings({ floatingLyricsEnabled: next });
                      if (next) void requestNativeOverlayPermission();
                    }}
                    label="Letras flutuantes"
                    palette={palette}
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">Modo foco (Só Música)</p>
                    <p className="text-xs" style={{ color: palette.textSecondary }}>
                      Oculta ferramentas extras (PDF, Galeria, Conversor) para uma navegação leve
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={Boolean(settings.musicOnlyMode)}
                    onChange={() => updateSettings({ musicOnlyMode: !settings.musicOnlyMode })}
                    label="Modo foco só música"
                    palette={palette}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    void requestNativeBatteryExemption().then((res) => {
                      if (!res.supported) {
                        pushToast('No Android APK, este botão libera execução em segundo plano sem interrupções.', 'info');
                      } else if (res.alreadyIgnoring) {
                        pushToast('App já está livre da otimização de bateria do Android.', 'success');
                      } else if (res.requested) {
                        pushToast('Solicitação de bateria enviada ao sistema Android.', 'success');
                      }
                    });
                  }}
                  className="w-full min-h-[42px] px-3.5 rounded-xl text-xs font-semibold flex items-center justify-between cursor-pointer"
                  style={{
                    backgroundColor: palette.surfaceElevated,
                    border: `1px solid ${palette.borderSubtle}`,
                    color: palette.text,
                  }}
                >
                  <span>Blindar segundo plano (Bateria Android)</span>
                  <ChevronRight className="w-4 h-4 shrink-0" style={{ color: palette.accent }} />
                </button>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium">Idioma da interface</span>
                  <div className="flex items-center gap-1.5">
                    {(
                      [
                        { id: 'pt-BR', label: 'PT-BR' },
                        { id: 'en-US', label: 'EN' },
                      ] as const
                    ).map((lang) => (
                      <button
                        key={lang.id}
                        type="button"
                        onClick={() => updateSettings({ language: lang.id })}
                        className="min-h-[34px] px-3 rounded-full text-xs font-semibold cursor-pointer"
                        style={{
                          backgroundColor: settings.language === lang.id ? palette.accent : palette.surfaceElevated,
                          color: settings.language === lang.id ? palette.accentTextOnPrimary : palette.textSecondary,
                        }}
                      >
                        {lang.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* Quick Access to Full NEXUS Modules + About */}
            <section
              className="rounded-2xl overflow-hidden flex flex-col divide-y"
              style={{
                backgroundColor: palette.surface,
                border: `1px solid ${palette.borderSubtle}`,
              }}
            >
              <button
                type="button"
                onClick={() => onOpenTool('audio-lab')}
                className="w-full min-h-[54px] px-4 flex items-center justify-between text-left cursor-pointer"
                style={{ borderColor: palette.borderSubtle }}
              >
                <span className="flex items-center gap-3 text-sm font-medium">
                  <Headphones className="w-4 h-4" style={{ color: palette.accent }} />
                  Audio Lab & Equalizador 31 Bandas
                </span>
                <ChevronRight className="w-4 h-4" style={{ color: palette.textMuted }} />
              </button>
              <button
                type="button"
                onClick={() => onOpenTool('configuracoes')}
                className="w-full min-h-[54px] px-4 flex items-center justify-between text-left cursor-pointer"
                style={{ borderColor: palette.borderSubtle }}
              >
                <span className="flex items-center gap-3 text-sm font-medium">
                  <Palette className="w-4 h-4" style={{ color: palette.accent }} />
                  Configurações avançadas & Diagnóstico
                </span>
                <ChevronRight className="w-4 h-4" style={{ color: palette.textMuted }} />
              </button>
              <button
                type="button"
                onClick={() => setSubPage('about')}
                className="w-full min-h-[54px] px-4 flex items-center justify-between text-left cursor-pointer"
                style={{ borderColor: palette.borderSubtle }}
              >
                <span className="flex items-center gap-3 text-sm font-medium">
                  <Info className="w-4 h-4" style={{ color: palette.accent }} />
                  Sobre
                </span>
                <ChevronRight className="w-4 h-4" style={{ color: palette.textMuted }} />
              </button>
            </section>
          </>
        )}

        {/* Sub-screen: Escanear Música matching video 01:26-01:28 */}
        {subPage === 'scan' && (
          <div className="flex flex-col gap-5">
            <div
              className="rounded-3xl p-6 flex flex-col items-center text-center gap-3"
              style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
            >
              <div
                className="w-24 h-24 rounded-full flex items-center justify-center"
                style={{
                  backgroundColor: palette.accentSoft,
                  border: `2px solid ${palette.borderAccent}`,
                  color: palette.accent,
                }}
              >
                <Radio className="w-10 h-10" />
              </div>
              <h2 className="text-base font-bold">Varredura local de músicas</h2>
              <p className="text-xs leading-relaxed" style={{ color: palette.textSecondary }}>
                Autorize uma pasta do aparelho para importar MP3, FLAC, WAV, OGG e M4A preservando a estrutura de subpastas.
              </p>
            </div>

            <div
              className="rounded-2xl p-4 flex flex-col gap-4"
              style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
            >
              <div className="flex flex-col gap-2">
                <p className="text-xs font-bold uppercase tracking-wider" style={{ color: palette.textSecondary }}>
                  Ignorar faixas com duração menor que
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {[0, 30, 60].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => updateSettings({ scanMinDurationSec: sec })}
                      className="min-h-[42px] rounded-xl text-xs font-semibold tabular-nums cursor-pointer"
                      style={{
                        backgroundColor: settings.scanMinDurationSec === sec ? palette.accent : palette.surfaceElevated,
                        color: settings.scanMinDurationSec === sec ? palette.accentTextOnPrimary : palette.text,
                      }}
                    >
                      {sec === 0 ? 'Sem filtro' : `< ${sec}s`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <p className="text-xs font-bold uppercase tracking-wider" style={{ color: palette.textSecondary }}>
                  Ignorar arquivos menores que
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {[0, 50, 100].map((kb) => (
                    <button
                      key={kb}
                      type="button"
                      onClick={() => updateSettings({ scanMinSizeKb: kb })}
                      className="min-h-[42px] rounded-xl text-xs font-semibold tabular-nums cursor-pointer"
                      style={{
                        backgroundColor: settings.scanMinSizeKb === kb ? palette.accent : palette.surfaceElevated,
                        color: settings.scanMinSizeKb === kb ? palette.accentTextOnPrimary : palette.text,
                      }}
                    >
                      {kb === 0 ? 'Sem filtro' : `< ${kb} KB`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div
              className="rounded-2xl p-3.5 text-xs flex flex-col gap-1"
              style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
            >
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: palette.accent }}>
                {syncInfo.badge}
              </span>
              <p className="font-semibold">{syncInfo.headline}</p>
              <p className="leading-relaxed" style={{ color: palette.textSecondary }}>
                {syncInfo.explanation}
              </p>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => void pickAndScanFolder()}
                className="w-full min-h-[48px] rounded-full text-sm font-bold tracking-wide cursor-pointer active:scale-[0.98] transition-transform"
                style={{ backgroundColor: palette.accent, color: palette.accentTextOnPrimary }}
              >
                EXAMINAR PASTA LOCAL
              </button>
              <button
                type="button"
                onClick={() => audioImportRef.current?.click()}
                className="w-full min-h-[44px] rounded-full text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: palette.surfaceElevated, color: palette.text }}
              >
                Selecionar arquivos de áudio manualmente
              </button>
              <button
                type="button"
                disabled={reprocessing}
                onClick={() => {
                  setReprocessing(true);
                  void reprocessLibraryMetadata().finally(() => setReprocessing(false));
                }}
                className="w-full min-h-[44px] rounded-full text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                style={{
                  backgroundColor: palette.surface,
                  border: `1px solid ${palette.borderSubtle}`,
                  color: palette.accent,
                }}
              >
                <RefreshCw className={`w-4 h-4 ${reprocessing ? 'animate-spin' : ''}`} />
                {reprocessing ? 'Reprocessando capas e metadados...' : 'Reprocessar capas e metadados'}
              </button>
            </div>
          </div>
        )}

        {/* Sub-screen: Pasta Privada / Músicas ocultas com PIN */}
        {subPage === 'hidden' && (
          <div className="flex flex-col gap-4">
            <VaultPinGate
              hasPin={Boolean(settings.vaultPinHash && settings.vaultPinSalt)}
              pinHash={settings.vaultPinHash}
              pinSalt={settings.vaultPinSalt}
              unlocked={vaultUnlocked}
              onSavePin={(hash, salt) => updateSettings({ vaultPinHash: hash, vaultPinSalt: salt })}
              onRemovePin={() => {
                updateSettings({ vaultPinHash: undefined, vaultPinSalt: undefined });
                setVaultUnlocked(false);
              }}
              onUnlock={() => setVaultUnlocked(true)}
              onLock={() => setVaultUnlocked(false)}
              onNotify={(msg, tone) => pushToast(msg, tone)}
            />

            {(!settings.vaultPinHash || vaultUnlocked) && (
              <>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl" style={{ backgroundColor: palette.surface }}>
                  {(
                    [
                      { id: 'pastas', label: `Pastas (${hiddenFolderGroups.length})` },
                      { id: 'faixas', label: `Faixas (${hiddenTracks.length})` },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setHiddenTab(item.id)}
                      className="min-h-[40px] rounded-xl text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor: hiddenTab === item.id ? palette.accent : 'transparent',
                        color: hiddenTab === item.id ? palette.accentTextOnPrimary : palette.textSecondary,
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

            {hiddenTab === 'pastas' ? (
              hiddenFolderGroups.length === 0 ? (
                <div
                  className="rounded-2xl p-6 text-center text-xs"
                  style={{ backgroundColor: palette.surface, color: palette.textSecondary }}
                >
                  Nenhuma pasta ocultada no momento.
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {hiddenFolderGroups.map((dir) => (
                    <div
                      key={dir.key}
                      className="rounded-2xl p-3.5 flex items-center justify-between gap-3"
                      style={{ backgroundColor: palette.surface }}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{dir.name}</p>
                        <p className="text-xs tabular-nums" style={{ color: palette.textSecondary }}>
                          {dir.trackCount} música(s)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleHiddenFolder(dir.key)}
                        className="min-h-[38px] px-3 rounded-full text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        style={{ backgroundColor: palette.accentSoft, color: palette.accent }}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Exibir
                      </button>
                    </div>
                  ))}
                </div>
              )
            ) : hiddenTracks.length === 0 ? (
              <div
                className="rounded-2xl p-6 text-center text-xs"
                style={{ backgroundColor: palette.surface, color: palette.textSecondary }}
              >
                Nenhuma faixa ocultada no momento.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {hiddenTracks.map((track) => (
                  <div
                    key={track.id}
                    className="rounded-2xl p-3.5 flex items-center justify-between gap-3"
                    style={{ backgroundColor: palette.surface }}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{track.title}</p>
                      <p className="text-xs truncate" style={{ color: palette.textSecondary }}>
                        {track.artist}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void toggleHiddenMedia(track.id)}
                      className="min-h-[38px] px-3 rounded-full text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      style={{ backgroundColor: palette.accentSoft, color: palette.accent }}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Exibir
                    </button>
                  </div>
                ))}
              </div>
            )}
              </>
            )}
          </div>
        )}

        {/* Sub-screen: Backup & Restore */}
        {subPage === 'backup' && (
          <div className="flex flex-col gap-4">
            <div
              className="rounded-2xl p-5 flex flex-col gap-2"
              style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
            >
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5" style={{ color: palette.accent }} />
                <h2 className="text-sm font-bold">Backup criptografado por integridade SHA-256</h2>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: palette.textSecondary }}>
                Exporte sua biblioteca, playlists, equalizador, pastas e configurações em um arquivo JSON verificável para restaurar em qualquer dispositivo.
              </p>
            </div>

            <button
              type="button"
              disabled={backupBusy}
              onClick={() => void handleExportBackup()}
              className="w-full min-h-[48px] rounded-full text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: palette.accent, color: palette.accentTextOnPrimary }}
            >
              <Download className="w-4 h-4" />
              {backupBusy ? 'Gerando backup...' : 'Exportar backup completo (.JSON)'}
            </button>

            <button
              type="button"
              onClick={() => backupFileRef.current?.click()}
              className="w-full min-h-[48px] rounded-full text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              style={{ backgroundColor: palette.surfaceElevated, color: palette.text }}
            >
              <Upload className="w-4 h-4" />
              Restaurar de um arquivo (.JSON)
            </button>

            <button
              type="button"
              onClick={() =>
                requestConfirm({
                  title: 'Apagar todos os dados locais',
                  message:
                    'Isto apagará biblioteca, playlists, pastas monitoradas, histórico, temas personalizados e arquivos salvos no IndexedDB.',
                  confirmLabel: 'Apagar Tudo',
                  destructive: true,
                  onConfirm: () => void clearAllLocalData(),
                })
              }
              className="w-full min-h-[46px] rounded-full text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer mt-2"
              style={{ backgroundColor: 'rgba(225, 29, 72, 0.14)', color: '#FB7185' }}
            >
              <Trash2 className="w-4 h-4" />
              Apagar todos os dados locais
            </button>
          </div>
        )}

        {/* Sub-screen: Transferência de música matching video 01:30 */}
        {subPage === 'transfer' && (
          <div className="flex flex-col gap-4">
            <div
              className="rounded-2xl p-5 flex flex-col gap-2 text-center items-center"
              style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
            >
              <Smartphone className="w-8 h-8" style={{ color: palette.accent }} />
              <h2 className="text-base font-bold">Transferência direta na rede local</h2>
              <p className="text-xs leading-relaxed" style={{ color: palette.textSecondary }}>
                Compartilhe músicas entre celular e computador via QR Code ou link local da mesma rede Wi-Fi sem perda de qualidade.
              </p>
            </div>

            <button
              type="button"
              onClick={() => onOpenTool('transferencia')}
              className="w-full min-h-[52px] rounded-2xl px-4 flex items-center justify-between text-left cursor-pointer"
              style={{ backgroundColor: palette.accent, color: palette.accentTextOnPrimary }}
            >
              <div>
                <p className="text-sm font-bold">Quero enviar</p>
                <p className="text-xs opacity-90">Gerar sessão e QR Code para compartilhar faixas</p>
              </div>
              <Send className="w-5 h-5 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onOpenTool('transferencia')}
              className="w-full min-h-[52px] rounded-2xl px-4 flex items-center justify-between text-left cursor-pointer"
              style={{ backgroundColor: palette.surfaceElevated, color: palette.text }}
            >
              <div>
                <p className="text-sm font-bold">Quero receber</p>
                <p className="text-xs" style={{ color: palette.textSecondary }}>
                  Abrir receptor LAN e receber arquivos no dispositivo
                </p>
              </div>
              <Download className="w-5 h-5 shrink-0" style={{ color: palette.accent }} />
            </button>
          </div>
        )}

        {/* Sub-screen: Sobre */}
        {subPage === 'about' && (
          <div
            className="rounded-2xl p-5 flex flex-col gap-4"
            style={{ backgroundColor: palette.surface, border: `1px solid ${palette.borderSubtle}` }}
          >
            <div className="flex items-center gap-3">
              <Sparkles className="w-6 h-6" style={{ color: palette.accent }} />
              <div>
                <h2 className="text-base font-bold">NEXUS MEDIA</h2>
                <p className="text-xs" style={{ color: palette.textSecondary }}>
                  Your Media. Your Space. Your Experience.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs pt-2" style={{ borderTop: `1px solid ${palette.borderSubtle}` }}>
              <div>
                <p style={{ color: palette.textSecondary }}>Faixas na biblioteca</p>
                <p className="font-bold text-sm tabular-nums mt-0.5">{allMusic.length}</p>
              </div>
              <div>
                <p style={{ color: palette.textSecondary }}>Uso local IndexedDB</p>
                <p className="font-bold text-sm tabular-nums mt-0.5">
                  {storageStats.usage !== null ? formatBytes(storageStats.usage) : 'Indisponível'}
                </p>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
