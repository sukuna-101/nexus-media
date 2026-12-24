export type PlatformTarget = 'web' | 'android-capacitor' | 'ios-capacitor';

export interface PlatformCapabilities {
  platform: PlatformTarget;
  isCapacitorNative: boolean;
  hasFilePicker: boolean;
  hasDirectoryPicker: boolean;
  hasLaunchQueue: boolean;
  hasWebShare: boolean;
  hasWakeLock: boolean;
  hasMediaStoreBridge: boolean;
  hasSAFPersistentUri: boolean;
  hasIOSShareExtension: boolean;
  summaryNote: string;
}

export interface FileWithRelativePath {
  file: File;
  relativePath: string;
  sizeBytes: number;
  lastModified: number;
}

export interface DirectoryScanCursor {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dirHandle: any;
  offset: number;
  folderName: string;
}

export interface FileImportResult {
  files: File[];
  filesWithPaths?: FileWithRelativePath[];
  sourceLabel: string;
  folderName?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dirHandle?: any;
  truncated?: boolean;
  totalDiscovered?: number;
  skippedCount?: number;
  unreadableCount?: number;
  continuationCursor?: DirectoryScanCursor;
  cancelled?: boolean;
  error?: string;
}

export interface DirectoryScanOptions {
  batchLimit?: number;
  startIndex?: number;
  ignoredExtensions?: string[];
  minSizeBytes?: number;
  signal?: AbortSignal;
  onProgress?: (scannedCount: number, currentPath: string) => void;
}

export interface FileImportProvider {
  readonly id: PlatformTarget;
  readonly label: string;
  getCapabilities(): PlatformCapabilities;
  pickDirectory?(opts?: DirectoryScanOptions): Promise<FileImportResult>;
  pickFiles(accept?: string, multiple?: boolean): Promise<FileImportResult>;
}

/**
 * Native Capacitor bridge contracts — intentionally separated from browser fallbacks.
 * Browser runtime NEVER simulates or claims these capabilities when plugins are absent.
 */
export interface AndroidMediaStoreEntry {
  uri: string;
  displayName: string;
  relativePath?: string;
  mimeType?: string;
  artist?: string;
  album?: string;
  durationMs?: number;
  sizeBytes: number;
  dateModifiedSec?: number;
}

export interface AndroidSafDirectoryResult {
  uri?: string;
  folderName?: string;
  persisted?: boolean;
  cancelled?: boolean;
  entries?: AndroidMediaStoreEntry[];
}

export interface AndroidMediaStorePluginContract {
  scanAudio(opts?: { minDurationMs?: number; minSizeBytes?: number; includeAllAudio?: boolean }): Promise<{
    tracks: AndroidMediaStoreEntry[];
  }>;
  scanVideo?(opts?: { minSizeBytes?: number }): Promise<{
    videos: AndroidMediaStoreEntry[];
  }>;
  scanImages?(opts?: { minSizeBytes?: number }): Promise<{
    images: AndroidMediaStoreEntry[];
  }>;
  queryChangedMedia?(opts: { sinceEpochSec: number; includeAllAudio?: boolean }): Promise<{
    addedOrModified: AndroidMediaStoreEntry[];
    removedUris: string[];
  }>;
  openSafDirectory?(): Promise<AndroidSafDirectoryResult>;
  persistSafTreeUri?(opts: { uri: string }): Promise<{ persisted: boolean; reason?: string }>;
  getPersistedSafTreeUris?(): Promise<{ uris: string[] }>;
  setAsRingtone(opts: { uri: string }): Promise<{ granted: boolean; reason?: string }>;
}

export interface IOSPickedDocument {
  bookmarkBase64?: string;
  localPath?: string;
  fileName: string;
  mimeType?: string;
  sizeBytes: number;
}

export interface IOSFileProviderContract {
  pickDocuments?(opts?: { allowMultiple?: boolean; utis?: string[] }): Promise<{
    urls: IOSPickedDocument[];
  }>;
  getSharedExtensionInbox?(): Promise<{
    files: Array<{ localPath: string; fileName: string; mimeType?: string; sizeBytes: number }>;
  }>;
  clearSharedExtensionItem?(opts: { localPath: string }): Promise<{ removed: boolean }>;
}

export interface CapacitorBridgeWindow {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    convertFileSrc?: (filePath: string) => string;
    Plugins?: {
      MediaStore?: AndroidMediaStorePluginContract;
      Filesystem?: unknown;
      ShareExtension?: IOSFileProviderContract;
      DocumentPicker?: IOSFileProviderContract;
    };
  };
  launchQueue?: {
    setConsumer?: (consumer: (launchParams: { files?: Array<{ getFile: () => Promise<File> }> }) => void) => void;
  };
  showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
}

const IGNORED_SYSTEM_FILES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini']);
const IGNORED_TEMP_EXTS = new Set(['.tmp', '.crdownload', '.part', '.download', '.nomedia']);

export function getPlatformCapabilities(): PlatformCapabilities {
  if (typeof window === 'undefined') {
    return {
      platform: 'web',
      isCapacitorNative: false,
      hasFilePicker: false,
      hasDirectoryPicker: false,
      hasLaunchQueue: false,
      hasWebShare: false,
      hasWakeLock: false,
      hasMediaStoreBridge: false,
      hasSAFPersistentUri: false,
      hasIOSShareExtension: false,
      summaryNote: 'Ambiente sem DOM de navegador.',
    };
  }

  const w = window as unknown as CapacitorBridgeWindow;
  const isCapacitorNative = Boolean(w.Capacitor?.isNativePlatform?.());
  const nativePlatform = w.Capacitor?.getPlatform?.();
  const platform: PlatformTarget =
    isCapacitorNative && nativePlatform === 'android'
      ? 'android-capacitor'
      : isCapacitorNative && nativePlatform === 'ios'
      ? 'ios-capacitor'
      : 'web';

  const hasLaunchQueue =
    typeof w.launchQueue === 'object' &&
    w.launchQueue !== null &&
    typeof w.launchQueue.setConsumer === 'function';

  const hasDirectoryPicker = typeof w.showDirectoryPicker === 'function';
  const hasWebShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const hasWakeLock = typeof navigator !== 'undefined' && 'wakeLock' in navigator;

  const plugins = w.Capacitor?.Plugins ?? {};
  const hasMediaStoreBridge = Boolean(isCapacitorNative && platform === 'android-capacitor' && plugins.MediaStore);
  const hasSAFPersistentUri = Boolean(
    isCapacitorNative &&
      platform === 'android-capacitor' &&
      (plugins.MediaStore?.persistSafTreeUri || plugins.MediaStore?.openSafDirectory || plugins.Filesystem)
  );
  const hasIOSShareExtension = Boolean(
    isCapacitorNative &&
      platform === 'ios-capacitor' &&
      (plugins.ShareExtension?.getSharedExtensionInbox || plugins.DocumentPicker?.getSharedExtensionInbox)
  );

  const summaryNote =
    platform === 'android-capacitor'
      ? 'Container Capacitor Android com MediaStore e Storage Access Framework (sem exigir MANAGE_EXTERNAL_STORAGE).'
      : platform === 'ios-capacitor'
      ? 'Container Capacitor iOS com DocumentPicker, FileProvider e Share Extension dentro da sandbox.'
      : 'Runtime Web/PWA: pastas autorizadas revalidam permissão ao abrir o app (sem daemon em segundo plano; MediaStore/SAF nativo e toque do sistema requerem build Capacitor).';

  return {
    platform,
    isCapacitorNative,
    hasFilePicker: typeof document !== 'undefined',
    hasDirectoryPicker,
    hasLaunchQueue,
    hasWebShare,
    hasWakeLock,
    hasMediaStoreBridge,
    hasSAFPersistentUri,
    hasIOSShareExtension,
    summaryNote,
  };
}

function openHtmlFilePicker(accept = '*', multiple = true): Promise<FileImportResult> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = multiple;
    if (accept !== '*') input.accept = accept;
    input.onchange = () => {
      const files = Array.from(input.files ?? []);
      const filesWithPaths = files.map((file) => ({
        file,
        relativePath: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
        sizeBytes: file.size,
        lastModified: file.lastModified,
      }));
      resolve({ files, filesWithPaths, sourceLabel: 'upload', cancelled: files.length === 0 });
    };
    input.click();
  });
}

function openHtmlDirectoryPicker(): Promise<FileImportResult> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.setAttribute('webkitdirectory', '');
    input.setAttribute('directory', '');
    input.onchange = () => {
      const files = Array.from(input.files ?? []);
      const filesWithPaths = files.map((file) => ({
        file,
        relativePath: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
        sizeBytes: file.size,
        lastModified: file.lastModified,
      }));
      const firstRel = filesWithPaths[0]?.relativePath || '';
      const folderName = firstRel.includes('/') ? firstRel.split('/')[0] : 'Pasta Selecionada';
      resolve({
        files,
        filesWithPaths,
        sourceLabel: 'folder',
        folderName,
        totalDiscovered: files.length,
        cancelled: files.length === 0,
      });
    };
    input.click();
  });
}

export async function scanDirectoryHandleBatched(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dirHandle: any,
  opts: DirectoryScanOptions = {}
): Promise<{
  collected: FileWithRelativePath[];
  totalDiscovered: number;
  skippedCount: number;
  unreadableCount: number;
  truncated: boolean;
}> {
  const batchLimit = Math.max(50, opts.batchLimit ?? 10000);
  const startIndex = Math.max(0, opts.startIndex ?? 0);
  const minSizeBytes = Math.max(0, opts.minSizeBytes ?? 0);
  const ignoredSet = new Set([
    ...IGNORED_TEMP_EXTS,
    ...(opts.ignoredExtensions ?? []).map((e) => (e.startsWith('.') ? e.toLowerCase() : `.${e.toLowerCase()}`)),
  ]);

  const collected: FileWithRelativePath[] = [];
  let totalDiscovered = 0;
  let skippedCount = 0;
  let unreadableCount = 0;
  let truncated = false;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async function walk(handle: any, prefix: string): Promise<void> {
    if (opts.signal?.aborted) return;

    for await (const [name, entry] of handle.entries()) {
      if (opts.signal?.aborted) return;

      const lower = String(name).toLowerCase();
      if (IGNORED_SYSTEM_FILES.has(lower)) {
        skippedCount += 1;
        continue;
      }

      const currentPath = prefix ? `${prefix}/${name}` : name;
      if (entry.kind === 'file') {
        const dotIdx = lower.lastIndexOf('.');
        const ext = dotIdx >= 0 ? lower.slice(dotIdx) : '';
        if (ignoredSet.has(ext)) {
          skippedCount += 1;
          continue;
        }

        totalDiscovered += 1;
        if (totalDiscovered <= startIndex) {
          continue;
        }

        if (collected.length >= batchLimit) {
          truncated = true;
          continue;
        }

        try {
          const file: File = await entry.getFile();
          if (file.size < minSizeBytes) {
            skippedCount += 1;
            continue;
          }
          collected.push({
            file,
            relativePath: currentPath,
            sizeBytes: file.size,
            lastModified: file.lastModified,
          });
          if (collected.length % 25 === 0) {
            opts.onProgress?.(collected.length, currentPath);
          }
        } catch {
          unreadableCount += 1;
        }
      } else if (entry.kind === 'directory') {
        await walk(entry, currentPath);
      }
    }
  }

  await walk(dirHandle, dirHandle.name || 'Pasta');
  return { collected, totalDiscovered, skippedCount, unreadableCount, truncated };
}

export async function verifyDirectoryHandlePermission(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dirHandle: any,
  requestIfPrompt = false
): Promise<'granted' | 'prompt' | 'denied' | 'unavailable'> {
  if (!dirHandle || typeof dirHandle.queryPermission !== 'function') return 'unavailable';
  try {
    const state = await dirHandle.queryPermission({ mode: 'read' });
    if (state === 'granted') return 'granted';
    if (requestIfPrompt && typeof dirHandle.requestPermission === 'function') {
      const next = await dirHandle.requestPermission({ mode: 'read' });
      return next === 'granted' ? 'granted' : 'denied';
    }
    return state === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'unavailable';
  }
}

export class WebFileProvider implements FileImportProvider {
  readonly id: PlatformTarget = 'web';
  readonly label = 'Navegador / PWA (Web File & File System Access)';

  getCapabilities(): PlatformCapabilities {
    return getPlatformCapabilities();
  }

  async pickFiles(accept = '*', multiple = true): Promise<FileImportResult> {
    return openHtmlFilePicker(accept, multiple);
  }

  async pickDirectory(opts: DirectoryScanOptions = {}): Promise<FileImportResult> {
    const caps = this.getCapabilities();
    if (!caps.hasDirectoryPicker) {
      return openHtmlDirectoryPicker();
    }
    try {
      const picker = (window as unknown as CapacitorBridgeWindow).showDirectoryPicker!;
      const dirHandle = await picker({ mode: 'read' });
      const scan = await scanDirectoryHandleBatched(dirHandle, opts);
      return {
        files: scan.collected.map((c) => c.file),
        filesWithPaths: scan.collected,
        sourceLabel: 'folder',
        folderName: dirHandle.name,
        dirHandle,
        truncated: scan.truncated,
        totalDiscovered: scan.totalDiscovered,
        skippedCount: scan.skippedCount,
        unreadableCount: scan.unreadableCount,
        continuationCursor: scan.truncated
          ? { dirHandle, offset: (opts.startIndex ?? 0) + scan.collected.length, folderName: dirHandle.name }
          : undefined,
      };
    } catch {
      return { files: [], sourceLabel: 'folder', cancelled: true };
    }
  }
}

export async function materializeNativeUriAsFile(
  uriOrPath: string,
  fileName: string,
  mimeType = 'application/octet-stream',
  lastModified = Date.now()
): Promise<File | null> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return null;
  const w = window as unknown as CapacitorBridgeWindow;
  const resolvedUrl = w.Capacitor?.convertFileSrc ? w.Capacitor.convertFileSrc(uriOrPath) : uriOrPath;
  try {
    const res = await fetch(resolvedUrl);
    if (!res.ok) return null;
    const blob = await res.blob();
    return new File([blob], fileName, {
      type: mimeType || blob.type || 'application/octet-stream',
      lastModified,
    });
  } catch {
    return null;
  }
}

export class AndroidFileProvider implements FileImportProvider {
  readonly id: PlatformTarget = 'android-capacitor';
  readonly label = 'Android (MediaStore + Storage Access Framework via Capacitor)';

  getCapabilities(): PlatformCapabilities {
    return getPlatformCapabilities();
  }

  private getMediaStorePlugin(): AndroidMediaStorePluginContract | undefined {
    if (typeof window === 'undefined') return undefined;
    return (window as unknown as CapacitorBridgeWindow).Capacitor?.Plugins?.MediaStore;
  }

  async pickDirectory(opts: DirectoryScanOptions = {}): Promise<FileImportResult> {
    const plugin = this.getMediaStorePlugin();
    if (!plugin?.openSafDirectory) {
      return openHtmlDirectoryPicker();
    }
    try {
      const saf = await plugin.openSafDirectory();
      if (saf.cancelled) {
        return { files: [], sourceLabel: 'folder', cancelled: true };
      }
      const entries = saf.entries ?? [];
      const limit = opts.batchLimit ?? entries.length;
      const slice = entries.slice(opts.startIndex ?? 0, (opts.startIndex ?? 0) + limit);
      const filesWithPaths: FileWithRelativePath[] = [];
      let unreadableCount = 0;

      for (const entry of slice) {
        const file = await materializeNativeUriAsFile(
          entry.uri,
          entry.displayName,
          entry.mimeType,
          (entry.dateModifiedSec ?? 0) * 1000 || Date.now()
        );
        if (!file) {
          unreadableCount += 1;
          continue;
        }
        filesWithPaths.push({
          file,
          relativePath: entry.relativePath || entry.displayName,
          sizeBytes: file.size || entry.sizeBytes,
          lastModified: file.lastModified,
        });
      }

      return {
        files: filesWithPaths.map((f) => f.file),
        filesWithPaths,
        sourceLabel: 'folder',
        folderName: saf.folderName || 'Pasta Android SAF',
        totalDiscovered: entries.length,
        unreadableCount,
        truncated: entries.length > (opts.startIndex ?? 0) + slice.length,
      };
    } catch {
      return {
        files: [],
        sourceLabel: 'folder',
        error: 'Não foi possível abrir o diretório Android via Storage Access Framework.',
      };
    }
  }

  async syncMediaStoreIncremental(sinceEpochSec = 0): Promise<{
    addedOrModified: AndroidMediaStoreEntry[];
    removedUris: string[];
  }> {
    const plugin = this.getMediaStorePlugin();
    if (!plugin?.queryChangedMedia) {
      return { addedOrModified: [], removedUris: [] };
    }
    return plugin.queryChangedMedia({ sinceEpochSec });
  }

  async scanDeviceMediaLibrary(): Promise<{
    tracks: AndroidMediaStoreEntry[];
    videos: AndroidMediaStoreEntry[];
    images: AndroidMediaStoreEntry[];
  }> {
    const plugin = this.getMediaStorePlugin();
    if (!plugin) {
      return { tracks: [], videos: [], images: [] };
    }
    const [audioRes, videoRes, imageRes] = await Promise.all([
      plugin.scanAudio().catch(() => ({ tracks: [] })),
      plugin.scanVideo ? plugin.scanVideo().catch(() => ({ videos: [] })) : Promise.resolve({ videos: [] }),
      plugin.scanImages ? plugin.scanImages().catch(() => ({ images: [] })) : Promise.resolve({ images: [] }),
    ]);
    return {
      tracks: audioRes.tracks ?? [],
      videos: videoRes.videos ?? [],
      images: imageRes.images ?? [],
    };
  }

  async pickFiles(accept = '*', multiple = true): Promise<FileImportResult> {
    const caps = this.getCapabilities();
    const plugin = this.getMediaStorePlugin();
    if (!caps.hasMediaStoreBridge && !caps.hasSAFPersistentUri) {
      return {
        files: [],
        sourceLabel: 'upload',
        error:
          'Plugin nativo Android (Capacitor SAF/MediaStore) ausente neste runtime. Use o seletor Web padrão.',
      };
    }

    if (plugin) {
      const scan = await plugin.scanAudio({ includeAllAudio: true }).catch(() => ({ tracks: [] }));
      if (scan.tracks.length > 0) {
        const filesWithPaths: FileWithRelativePath[] = [];
        let unreadableCount = 0;
        for (const entry of scan.tracks) {
          const file = await materializeNativeUriAsFile(
            entry.uri,
            entry.displayName,
            entry.mimeType,
            (entry.dateModifiedSec ?? 0) * 1000 || Date.now()
          );
          if (!file) {
            unreadableCount += 1;
            continue;
          }
          filesWithPaths.push({
            file,
            relativePath: entry.relativePath || entry.displayName,
            sizeBytes: file.size || entry.sizeBytes,
            lastModified: file.lastModified,
          });
        }
        if (filesWithPaths.length > 0) {
          return {
            files: filesWithPaths.map((f) => f.file),
            filesWithPaths,
            sourceLabel: 'folder',
            unreadableCount,
            totalDiscovered: scan.tracks.length,
          };
        }
      }
    }

    return openHtmlFilePicker(accept, multiple);
  }
}

export class IOSFileProvider implements FileImportProvider {
  readonly id: PlatformTarget = 'ios-capacitor';
  readonly label = 'iPhone / iPad (Arquivos / Document Picker / Share Sheet)';

  getCapabilities(): PlatformCapabilities {
    return getPlatformCapabilities();
  }

  private getDocumentPickerPlugin(): IOSFileProviderContract | undefined {
    if (typeof window === 'undefined') return undefined;
    const plugins = (window as unknown as CapacitorBridgeWindow).Capacitor?.Plugins;
    return plugins?.DocumentPicker ?? plugins?.ShareExtension;
  }

  async importSharedExtensionInbox(): Promise<FileImportResult> {
    const plugin = this.getDocumentPickerPlugin();
    if (!plugin?.getSharedExtensionInbox) {
      return { files: [], sourceLabel: 'upload' };
    }
    const { files: sharedEntries } = await plugin.getSharedExtensionInbox();
    const filesWithPaths: FileWithRelativePath[] = [];
    let unreadableCount = 0;

    for (const entry of sharedEntries ?? []) {
      const file = await materializeNativeUriAsFile(entry.localPath, entry.fileName, entry.mimeType);
      if (!file) {
        unreadableCount += 1;
        continue;
      }
      filesWithPaths.push({
        file,
        relativePath: entry.fileName,
        sizeBytes: file.size || entry.sizeBytes,
        lastModified: file.lastModified,
      });
    }

    return {
      files: filesWithPaths.map((f) => f.file),
      filesWithPaths,
      sourceLabel: 'upload',
      totalDiscovered: sharedEntries?.length ?? 0,
      unreadableCount,
    };
  }

  async pickFiles(accept = '*', multiple = true): Promise<FileImportResult> {
    const plugin = this.getDocumentPickerPlugin();
    if (plugin?.pickDocuments) {
      try {
        const picked = await plugin.pickDocuments({ allowMultiple: multiple });
        const urls = picked.urls ?? [];
        if (urls.length === 0) {
          return { files: [], sourceLabel: 'upload', cancelled: true };
        }
        const filesWithPaths: FileWithRelativePath[] = [];
        let unreadableCount = 0;

        for (const doc of urls) {
          const uriOrPath = doc.localPath;
          if (!uriOrPath) {
            unreadableCount += 1;
            continue;
          }
          const file = await materializeNativeUriAsFile(uriOrPath, doc.fileName, doc.mimeType);
          if (!file) {
            unreadableCount += 1;
            continue;
          }
          filesWithPaths.push({
            file,
            relativePath: doc.fileName,
            sizeBytes: file.size || doc.sizeBytes,
            lastModified: file.lastModified,
          });
        }

        return {
          files: filesWithPaths.map((f) => f.file),
          filesWithPaths,
          sourceLabel: 'upload',
          totalDiscovered: urls.length,
          unreadableCount,
        };
      } catch {
        return {
          files: [],
          sourceLabel: 'upload',
          error: 'Falha ao acessar documentos selecionados via UIDocumentPicker iOS.',
        };
      }
    }
    return openHtmlFilePicker(accept, multiple);
  }
}

export function createActiveFileProvider(): FileImportProvider {
  const caps = getPlatformCapabilities();
  if (caps.platform === 'android-capacitor') return new AndroidFileProvider();
  if (caps.platform === 'ios-capacitor') return new IOSFileProvider();
  return new WebFileProvider();
}

export async function readFileHeaderBytes(blob: Blob, length = 64): Promise<Uint8Array | undefined> {
  try {
    const slice = blob.slice(0, Math.min(length, blob.size));
    const buf = await slice.arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return undefined;
  }
}

export function getSyncMethodDescription(platform: PlatformTarget): {
  badge: string;
  headline: string;
  explanation: string;
  automaticTrigger: string;
} {
  if (platform === 'android-capacitor') {
    return {
      badge: 'Android Nativo (Capacitor)',
      headline: 'Leitura direta via MediaStore e Storage Access Framework (SAF)',
      explanation:
        'Acesso persistente a pastas musicais e galeria do Android sem precisar reautorizar após reiniciar.',
      automaticTrigger: 'Sincronização incremental na inicialização e ao retornar para o app.',
    };
  }
  if (platform === 'ios-capacitor') {
    return {
      badge: 'iOS Sandbox (Capacitor)',
      headline: 'Importação segura via Seletor de Documentos e Share Extension',
      explanation:
        'Respeita a sandbox do iOS; arquivos autorizados são catalogados localmente com verificação SHA-256.',
      automaticTrigger: 'Revalidação manual ou ao abrir o aplicativo com pastas vinculadas.',
    };
  }
  return {
    badge: 'Web / PWA (Navegador)',
    headline: 'Sincronização incremental ao abrir e ao retornar para a aba',
    explanation:
      'Por segurança dos navegadores, não existe daemon permanente em segundo plano nem escrita de tags no arquivo original do disco. Pastas já autorizadas via File System Access revalidam diferenças de tamanho e data antes de calcular SHA-256.',
    automaticTrigger: 'Ao iniciar o app, ao focar a janela e no botão Re-escanear pasta.',
  };
}

