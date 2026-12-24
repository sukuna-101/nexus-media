import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import {
  AppearanceConfig,
  AppSettings,
  AutoImportLogEntry,
  BackupConflictMode,
  BackupSelectionOptions,
  BlueOceanConfig,
  CustomThemeDefinition,
  DownloadQueueItem,
  EqState,
  HistoryEntry,
  MediaFolder,
  MediaItem,
  NexusCollection,
  Playlist,
  ThemeId,
  WatchedFolderInfo,
} from '../types/media';
import { DEFAULT_EQ_PRESETS } from '../utils/eqPresets';
import { computeFullBlobSha256 } from '../utils/sha256Stream';
import {
  DEFAULT_APPEARANCE_CONFIG,
  DEFAULT_BLUE_OCEAN_CONFIG,
  isPresetThemeId,
} from '../utils/themes';
import {
  clearOpfsBlobs,
  deleteOpfsBlob,
  getOpfsBlob,
  isOpfsSupported,
  listOpfsBlobKeys,
  saveOpfsBlob,
} from './opfsStorage';

const DB_NAME = 'nexus_media_local_db';
const DB_VERSION = 5;

const STORES = {
  MEDIA: 'media',
  FILES: 'files',
  PLAYLISTS: 'playlists',
  HISTORY: 'history',
  FOLDERS: 'folders',
  COLLECTIONS: 'collections',
  DIR_HANDLES: 'dir_handles',
  WAVEFORMS: 'waveforms',
  THUMBNAILS: 'thumbnails',
} as const;

const LS_KEYS = {
  THEME: 'nexus_theme',
  APPEARANCE: 'nexus_appearance_v1',
  BLUE_OCEAN: 'nexus_blue_ocean_v1',
  CUSTOM_THEMES: 'nexus_custom_themes_v1',
  EQ: 'nexus_eq_state',
  SETTINGS: 'nexus_settings',
  PLAYBACK: 'nexus_playback_state',
  WATCHED_FOLDERS: 'nexus_watched_folders',
  DOWNLOAD_HISTORY: 'nexus_download_history',
  AUTO_IMPORT_HISTORY: 'nexus_auto_import_history',
  SEARCH_HISTORY: 'nexus_search_history',
  SEEDED: 'nexus_seeded_v1',
  ZERO_SEED_MIGRATION: 'nexus_zero_seed_migrated_v1',
} as const;

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'pt-BR',
  startSection: 'inicio',
  density: 'comfortable',
  animationsEnabled: true,
  resumeOnStartup: true,
  minimizeToTrayNotice: false,
  playbackSpeed: 1,
  crossfadeSec: 0,
  gaplessPlayback: true,
  dynamicCoverColors: true,
  gesturesEnabled: true,
  doubleTapSeekSec: 10,
  wakeLockEnabled: false,
  pauseOnHeadphoneDisconnect: true,
  lyricsAutoScroll: true,
  lyricsKaraokeMode: true,
  lyricsFontSize: 16,
  subtitleFontSize: 16,
  subtitleOffsetSec: 0,
  subtitleColor: '#FFFFFF',
  subtitleBgOpacity: 0.78,
  subtitlePosition: 'bottom',
  importMode: 'auto',
  downloadTarget: 'library',
  autoImportCategories: ['music', 'video', 'image', 'document', 'archive', 'other'],
  autoImportRules: {
    ignoredExtensions: ['tmp', 'crdownload', 'part', 'log', 'ds_store'],
    largeFileWarnMb: 120,
    duplicatePolicy: 'ignore',
  },
  scanMinDurationSec: 30,
  scanMinSizeKb: 50,
  hiddenFolders: [],
  notifyOnImport: true,
  notifyOnDownload: true,
  notifyOnPlayback: false,
  autoOrganizeByMetadata: true,
  saveHistory: true,
  sidebarCollapsed: false,
  albumGridScale: 'md',
  homeSections: {
    stats: true,
    recommendations: true,
    mediaHub: true,
    quickLibrary: true,
    appearance: true,
    collections: true,
    memories: true,
  },
  homeSectionOrder: ['stats', 'recommendations', 'collections', 'mediaHub', 'quickLibrary', 'memories', 'appearance'],
  autoDjEnabled: true,
  onboardingDismissed: false,
  firstImportCelebrated: false,
  sidebarToolsExpanded: true,
  autoThemeStrategy: 'system',
  onboardingEqChecked: false,
  onboardingThemeChecked: false,
  customStorageQuotaMb: undefined,
  uiSoundsEnabled: false,
  lastActiveSection: 'inicio',
  pinnedMemoryIds: [],
  libraryViewPrefs: {},
  preservesPitch: true,
  autoFetchLyricsOnline: true,
  autoFetchCoversOnline: true,
  aiLyricsEnabled: false,
  musicOnlyMode: false,
  floatingLyricsEnabled: false,
  autoBackgroundVideoAudio: true,
};

export const DEFAULT_EQ_STATE: EqState = {
  enabled: true,
  bypassAB: false,
  eqBandMode: 10,
  presetId: 'rock',
  bands: [...DEFAULT_EQ_PRESETS[1].gains],
  preampDb: 6,
  bassBoost: false,
  visualizerEnabled: true,
  loudness: false,
  limiterEnabled: true,
  visualizerMode: 'bars',
  visualizerSensitivity: 1.0,
  visualizerBatterySaver: false,
  stereoBalance: 0,
  monoAudio: false,
  compressorEnabled: false,
  reverbLevel: 0,
  audioProfile: 'custom',
  customPresets: [],
  autoPreamp: true,
  perTrackPresets: {},
  perAlbumPresets: {},
  themePresetLinks: {},
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.MEDIA)) db.createObjectStore(STORES.MEDIA, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORES.FILES)) db.createObjectStore(STORES.FILES);
      if (!db.objectStoreNames.contains(STORES.PLAYLISTS)) db.createObjectStore(STORES.PLAYLISTS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORES.HISTORY)) db.createObjectStore(STORES.HISTORY, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORES.FOLDERS)) db.createObjectStore(STORES.FOLDERS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORES.COLLECTIONS)) db.createObjectStore(STORES.COLLECTIONS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORES.DIR_HANDLES)) db.createObjectStore(STORES.DIR_HANDLES);
      if (!db.objectStoreNames.contains(STORES.WAVEFORMS)) db.createObjectStore(STORES.WAVEFORMS);
      if (!db.objectStoreNames.contains(STORES.THUMBNAILS)) db.createObjectStore(STORES.THUMBNAILS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

function safeSetLocalStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Handle QuotaExceededError gracefully
  }
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAllKeys(storeName: string): Promise<IDBValidKey[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAllKeys();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut<T>(storeName: string, value: T, key?: IDBValidKey): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = key !== undefined ? store.put(value, key) : store.put(value);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function idbPutBatch<T>(storeName: string, items: T[]): Promise<void> {
  if (items.length === 0) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const item of items) {
      store.put(item);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function idbGet<T>(storeName: string, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function idbDelete(storeName: string, key: IDBValidKey): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function idbClear(storeName: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

export interface NexusBackupBundle {
  backupType: 'metadata-only' | 'nexus-full-v1' | 'nexus-selective-v2';
  exportedAt: string;
  app: string;
  theme?: ThemeId;
  appearance?: AppearanceConfig;
  blueOceanConfig?: BlueOceanConfig;
  customThemes?: CustomThemeDefinition[];
  settings?: AppSettings;
  eq?: EqState;
  media: MediaItem[];
  playlists: Playlist[];
  folders?: MediaFolder[];
  collections?: NexusCollection[];
  history: HistoryEntry[];
  watchedFolders?: WatchedFolderInfo[];
  files?: Record<string, { mimeType: string; sizeBytes: number; dataBase64: string }>;
  integritySha256?: string;
}

export async function computeTextSha256(text: string): Promise<string | undefined> {
  try {
    if (!crypto?.subtle) return undefined;
    const enc = new TextEncoder().encode(text);
    const buf = await crypto.subtle.digest('SHA-256', enc);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return undefined;
  }
}

export const storageDb = {
  isSeeded(): boolean {
    return localStorage.getItem(LS_KEYS.SEEDED) === '1';
  },
  markSeeded(): void {
    safeSetLocalStorage(LS_KEYS.SEEDED, '1');
  },
  hasZeroSeedMigrationDone(): boolean {
    return localStorage.getItem(LS_KEYS.ZERO_SEED_MIGRATION) === '1';
  },
  markZeroSeedMigrationDone(): void {
    safeSetLocalStorage(LS_KEYS.ZERO_SEED_MIGRATION, '1');
  },
  async clearAllLocalData(): Promise<void> {
    await Promise.all([
      clearOpfsBlobs().catch(() => {}),
      idbClear(STORES.MEDIA),
      idbClear(STORES.FILES),
      idbClear(STORES.PLAYLISTS),
      idbClear(STORES.HISTORY),
      idbClear(STORES.FOLDERS),
      idbClear(STORES.COLLECTIONS),
      idbClear(STORES.DIR_HANDLES),
      idbClear(STORES.WAVEFORMS),
      idbClear(STORES.THUMBNAILS),
    ]);
    try {
      for (const key of Object.values(LS_KEYS)) {
        if (key !== LS_KEYS.ZERO_SEED_MIGRATION) {
          localStorage.removeItem(key);
        }
      }
      safeSetLocalStorage(LS_KEYS.ZERO_SEED_MIGRATION, '1');
    } catch {
      // ignore
    }
  },
  isOpfsActive(): boolean {
    return isOpfsSupported();
  },
  async saveWaveform(mediaId: string, peaks: number[]): Promise<void> {
    try {
      await idbPut(STORES.WAVEFORMS, peaks, mediaId);
    } catch {
      // ignore cache errors
    }
  },
  async getWaveform(mediaId: string): Promise<number[] | undefined> {
    try {
      return await idbGet<number[]>(STORES.WAVEFORMS, mediaId);
    } catch {
      return undefined;
    }
  },
  async saveThumbnail(key: string, value: Blob | string | string[]): Promise<void> {
    try {
      await idbPut(STORES.THUMBNAILS, value, key);
    } catch {
      // ignore cache errors
    }
  },
  async getThumbnail<T = Blob | string | string[]>(key: string): Promise<T | undefined> {
    try {
      return await idbGet<T>(STORES.THUMBNAILS, key);
    } catch {
      return undefined;
    }
  },
  async getAllMedia(): Promise<MediaItem[]> {
    return idbGetAll<MediaItem>(STORES.MEDIA);
  },
  async saveMedia(item: MediaItem): Promise<void> {
    return idbPut(STORES.MEDIA, item);
  },
  async saveMediaBatch(items: MediaItem[], chunkSize = 50): Promise<void> {
    for (let i = 0; i < items.length; i += chunkSize) {
      await idbPutBatch(STORES.MEDIA, items.slice(i, i + chunkSize));
    }
  },
  async deleteMedia(id: string, blobId?: string): Promise<void> {
    await idbDelete(STORES.MEDIA, id);
    await idbDelete(STORES.WAVEFORMS, id).catch(() => {});
    await idbDelete(STORES.THUMBNAILS, `thumb:${id}`).catch(() => {});
    await idbDelete(STORES.THUMBNAILS, `strip:${id}`).catch(() => {});
    if (blobId) {
      await deleteOpfsBlob(blobId).catch(() => {});
      await idbDelete(STORES.FILES, blobId).catch(() => {});
    }
  },
  async saveFileBlob(blobId: string, blob: Blob): Promise<void> {
    if (isOpfsSupported()) {
      const saved = await saveOpfsBlob(blobId, blob);
      if (saved) return;
    }
    return idbPut(STORES.FILES, blob, blobId);
  },
  async getFileBlob(blobId: string): Promise<Blob | undefined> {
    if (isOpfsSupported()) {
      const opfsFile = await getOpfsBlob(blobId);
      if (opfsFile) return opfsFile;
    }
    return idbGet<Blob>(STORES.FILES, blobId);
  },
  async deleteFileBlob(blobId: string): Promise<void> {
    await deleteOpfsBlob(blobId).catch(() => {});
    return idbDelete(STORES.FILES, blobId);
  },
  async getAllFileKeys(): Promise<string[]> {
    const [opfsKeys, idbKeys] = await Promise.all([
      listOpfsBlobKeys().catch(() => []),
      idbGetAllKeys(STORES.FILES).catch(() => []),
    ]);
    const set = new Set<string>(opfsKeys);
    for (const k of idbKeys) set.add(String(k));
    return Array.from(set);
  },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async saveDirectoryHandle(handleKey: string, handle: any): Promise<void> {
    try {
      await idbPut(STORES.DIR_HANDLES, handle, handleKey);
    } catch {
      // Structured-clone unsupported in some browsers
    }
  },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async getDirectoryHandle(handleKey: string): Promise<any | undefined> {
    try {
      return await idbGet(STORES.DIR_HANDLES, handleKey);
    } catch {
      return undefined;
    }
  },
  async deleteDirectoryHandle(handleKey: string): Promise<void> {
    try {
      await idbDelete(STORES.DIR_HANDLES, handleKey);
    } catch {
      // ignore
    }
  },
  async getAllPlaylists(): Promise<Playlist[]> {
    return idbGetAll<Playlist>(STORES.PLAYLISTS);
  },
  async savePlaylist(playlist: Playlist): Promise<void> {
    return idbPut(STORES.PLAYLISTS, playlist);
  },
  async deletePlaylist(id: string): Promise<void> {
    return idbDelete(STORES.PLAYLISTS, id);
  },
  async getAllFolders(): Promise<MediaFolder[]> {
    const list = await idbGetAll<MediaFolder>(STORES.FOLDERS);
    return list.sort((a, b) => a.name.localeCompare(b.name));
  },
  async saveFolder(folder: MediaFolder): Promise<void> {
    return idbPut(STORES.FOLDERS, folder);
  },
  async deleteFolder(id: string): Promise<void> {
    return idbDelete(STORES.FOLDERS, id);
  },
  async getAllCollections(): Promise<NexusCollection[]> {
    const list = await idbGetAll<NexusCollection>(STORES.COLLECTIONS);
    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  },
  async saveCollection(collection: NexusCollection): Promise<void> {
    return idbPut(STORES.COLLECTIONS, collection);
  },
  async deleteCollection(id: string): Promise<void> {
    return idbDelete(STORES.COLLECTIONS, id);
  },
  async getAllHistory(): Promise<HistoryEntry[]> {
    const list = await idbGetAll<HistoryEntry>(STORES.HISTORY);
    return list.sort((a, b) => b.playedAt - a.playedAt);
  },
  async addHistory(entry: HistoryEntry): Promise<void> {
    return idbPut(STORES.HISTORY, entry);
  },
  async clearHistory(): Promise<void> {
    return idbClear(STORES.HISTORY);
  },
  getTheme(): ThemeId {
    const saved = localStorage.getItem(LS_KEYS.THEME)?.trim();
    if (!saved) return 'dark-romance';
    if (saved === 'auto' || isPresetThemeId(saved) || saved.startsWith('custom-')) {
      return saved;
    }
    return 'dark-romance';
  },
  saveTheme(theme: ThemeId): void {
    safeSetLocalStorage(LS_KEYS.THEME, theme);
  },
  getAppearance(): AppearanceConfig {
    try {
      const raw = localStorage.getItem(LS_KEYS.APPEARANCE);
      if (!raw) return DEFAULT_APPEARANCE_CONFIG;
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_APPEARANCE_CONFIG,
        ...(parsed ?? {}),
      };
    } catch {
      return DEFAULT_APPEARANCE_CONFIG;
    }
  },
  saveAppearance(config: AppearanceConfig): void {
    safeSetLocalStorage(LS_KEYS.APPEARANCE, JSON.stringify(config));
  },
  getBlueOceanConfig(): BlueOceanConfig {
    try {
      const raw = localStorage.getItem(LS_KEYS.BLUE_OCEAN);
      if (!raw) return DEFAULT_BLUE_OCEAN_CONFIG;
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_BLUE_OCEAN_CONFIG,
        ...(parsed ?? {}),
      };
    } catch {
      return DEFAULT_BLUE_OCEAN_CONFIG;
    }
  },
  saveBlueOceanConfig(config: BlueOceanConfig): void {
    safeSetLocalStorage(LS_KEYS.BLUE_OCEAN, JSON.stringify(config));
  },
  getCustomThemes(): CustomThemeDefinition[] {
    try {
      const raw = localStorage.getItem(LS_KEYS.CUSTOM_THEMES);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },
  saveCustomThemes(themes: CustomThemeDefinition[]): void {
    safeSetLocalStorage(LS_KEYS.CUSTOM_THEMES, JSON.stringify(themes));
  },
  getEqState(): EqState {
    try {
      const raw = localStorage.getItem(LS_KEYS.EQ);
      if (!raw) return DEFAULT_EQ_STATE;
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_EQ_STATE,
        ...parsed,
        eqBandMode: parsed?.eqBandMode === 31 ? 31 : parsed?.eqBandMode === 15 ? 15 : 10,
        bands: Array.isArray(parsed?.bands) && parsed.bands.length === 10 ? parsed.bands : DEFAULT_EQ_STATE.bands,
        customPresets: Array.isArray(parsed?.customPresets) ? parsed.customPresets : [],
      };
    } catch {
      return DEFAULT_EQ_STATE;
    }
  },
  saveEqState(eq: EqState): void {
    safeSetLocalStorage(LS_KEYS.EQ, JSON.stringify(eq));
  },
  getSettings(): AppSettings {
    try {
      const raw = localStorage.getItem(LS_KEYS.SETTINGS);
      if (!raw) return DEFAULT_SETTINGS;
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        autoImportCategories: Array.isArray(parsed?.autoImportCategories)
          ? parsed.autoImportCategories
          : DEFAULT_SETTINGS.autoImportCategories,
        autoImportRules: {
          ...DEFAULT_SETTINGS.autoImportRules,
          ...(parsed?.autoImportRules ?? {}),
        },
        hiddenFolders: Array.isArray(parsed?.hiddenFolders) ? parsed.hiddenFolders : [],
        homeSections: {
          ...DEFAULT_SETTINGS.homeSections,
          ...(parsed?.homeSections ?? {}),
        },
        homeSectionOrder:
          Array.isArray(parsed?.homeSectionOrder) && parsed.homeSectionOrder.length > 0
            ? parsed.homeSectionOrder
            : DEFAULT_SETTINGS.homeSectionOrder,
      };
    } catch {
      return DEFAULT_SETTINGS;
    }
  },
  saveSettings(settings: AppSettings): void {
    safeSetLocalStorage(LS_KEYS.SETTINGS, JSON.stringify(settings));
  },
  getPlaybackState(): {
    currentId?: string;
    queueIds?: string[];
    positionSec?: number;
    volume?: number;
    shuffle?: boolean;
    shuffleOrder?: string[];
    repeat?: 'off' | 'all' | 'one';
  } {
    try {
      const raw = localStorage.getItem(LS_KEYS.PLAYBACK);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  },
  savePlaybackState(state: {
    currentId?: string;
    queueIds: string[];
    positionSec: number;
    volume: number;
    shuffle?: boolean;
    shuffleOrder?: string[];
    repeat?: 'off' | 'all' | 'one';
  }): void {
    safeSetLocalStorage(LS_KEYS.PLAYBACK, JSON.stringify(state));
  },
  getWatchedFolders(): WatchedFolderInfo[] {
    try {
      const raw = localStorage.getItem(LS_KEYS.WATCHED_FOLDERS);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },
  saveWatchedFolders(folders: WatchedFolderInfo[]): void {
    safeSetLocalStorage(LS_KEYS.WATCHED_FOLDERS, JSON.stringify(folders));
  },
  getDownloadHistory(): DownloadQueueItem[] {
    try {
      const raw = localStorage.getItem(LS_KEYS.DOWNLOAD_HISTORY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },
  saveDownloadHistory(items: DownloadQueueItem[]): void {
    const serializable = items
      .filter(
        (i) =>
          i.status === 'completed' ||
          i.status === 'error' ||
          i.status === 'cancelled' ||
          i.status === 'downloads-only'
      )
      .slice(0, 60)
      .map(({ tempBlob: _t, previewUrl: _p, ...rest }) => rest);
    safeSetLocalStorage(LS_KEYS.DOWNLOAD_HISTORY, JSON.stringify(serializable));
  },
  getAutoImportHistory(): AutoImportLogEntry[] {
    try {
      const raw = localStorage.getItem(LS_KEYS.AUTO_IMPORT_HISTORY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.slice(0, 100) : [];
    } catch {
      return [];
    }
  },
  saveAutoImportHistory(entries: AutoImportLogEntry[]): void {
    safeSetLocalStorage(LS_KEYS.AUTO_IMPORT_HISTORY, JSON.stringify(entries.slice(0, 100)));
  },
  getSearchHistory(): string[] {
    try {
      const raw = localStorage.getItem(LS_KEYS.SEARCH_HISTORY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
    } catch {
      return [];
    }
  },
  saveSearchHistory(queries: string[]): void {
    safeSetLocalStorage(LS_KEYS.SEARCH_HISTORY, JSON.stringify(queries.slice(0, 8)));
  },
  async getStorageEstimate(): Promise<{
    usage: number | null;
    quota: number | null;
    available: boolean;
    persisted: boolean | null;
  }> {
    let persisted: boolean | null = null;
    try {
      if (navigator.storage && typeof navigator.storage.persisted === 'function') {
        persisted = await navigator.storage.persisted();
      }
    } catch {
      persisted = null;
    }
    if (navigator.storage && typeof navigator.storage.estimate === 'function') {
      try {
        const est = await navigator.storage.estimate();
        return {
          usage: typeof est.usage === 'number' ? est.usage : null,
          quota: typeof est.quota === 'number' ? est.quota : null,
          available: typeof est.usage === 'number' && typeof est.quota === 'number',
          persisted,
        };
      } catch {
        return { usage: null, quota: null, available: false, persisted };
      }
    }
    return { usage: null, quota: null, available: false, persisted };
  },
  async requestPersistentStorage(): Promise<boolean | null> {
    try {
      if (navigator.storage && typeof navigator.storage.persist === 'function') {
        return await navigator.storage.persist();
      }
    } catch {
      // ignore
    }
    return null;
  },
  async diagnoseOrphanBlobs(): Promise<{ totalKeys: number; orphanKeys: string[]; totalOrphanBytes: number }> {
    const [keys, media] = await Promise.all([this.getAllFileKeys(), this.getAllMedia()]);
    const referenced = new Set<string>();
    for (const m of media) {
      if (m.blobId) referenced.add(m.blobId);
    }
    for (const d of this.getDownloadHistory()) {
      if (d.downloadBlobId) referenced.add(d.downloadBlobId);
    }
    const orphanKeys = keys.filter((k) => !referenced.has(k));
    let totalOrphanBytes = 0;
    for (const k of orphanKeys) {
      const blob = await this.getFileBlob(k);
      if (blob) totalOrphanBytes += blob.size;
    }
    return { totalKeys: keys.length, orphanKeys, totalOrphanBytes };
  },
  async cleanupOrphanBlobs(): Promise<number> {
    const diag = await this.diagnoseOrphanBlobs();
    for (const key of diag.orphanKeys) {
      await this.deleteFileBlob(key);
    }
    return diag.orphanKeys.length;
  },
  async exportMetadataBackup(): Promise<string> {
    const res = await this.exportSelectiveBackup({
      includeMedia: true,
      includePlaylists: true,
      includeFolders: true,
      includeCollections: true,
      includeHistory: true,
      includeSettingsAndEq: true,
      includeBinaries: false,
    });
    return res.json;
  },
  async exportFullBackup(onProgress?: (pct: number) => void, signal?: AbortSignal): Promise<{
    json: string;
    fileCount: number;
    skippedLargeFiles: string[];
  }> {
    return this.exportSelectiveBackup(
      {
        includeMedia: true,
        includePlaylists: true,
        includeFolders: true,
        includeCollections: true,
        includeHistory: true,
        includeSettingsAndEq: true,
        includeBinaries: true,
      },
      onProgress,
      signal
    );
  },
  async exportSelectiveBackup(
    opts: BackupSelectionOptions,
    onProgress?: (pct: number) => void,
    signal?: AbortSignal
  ): Promise<{ json: string; fileCount: number; skippedLargeFiles: string[] }> {
    onProgress?.(5);
    const [allMedia, allPlaylists, allFolders, allCollections, allHistory] = await Promise.all([
      opts.includeMedia ? this.getAllMedia() : Promise.resolve([]),
      opts.includePlaylists ? this.getAllPlaylists() : Promise.resolve([]),
      opts.includeFolders ? this.getAllFolders() : Promise.resolve([]),
      opts.includeCollections ? this.getAllCollections() : Promise.resolve([]),
      opts.includeHistory ? this.getAllHistory() : Promise.resolve([]),
    ]);

    const sinceMs = opts.incrementalSinceIso ? Date.parse(opts.incrementalSinceIso) : 0;
    const media = sinceMs > 0 ? allMedia.filter((m) => m.addedAt >= sinceMs) : allMedia;
    const playlists = sinceMs > 0 ? allPlaylists.filter((p) => p.updatedAt >= sinceMs) : allPlaylists;
    const history = sinceMs > 0 ? allHistory.filter((h) => h.playedAt >= sinceMs) : allHistory;

    const files: Record<string, { mimeType: string; sizeBytes: number; dataBase64: string }> = {};
    const skippedLargeFiles: string[] = [];
    const MAX_SINGLE_BLOB_IN_JSON = 50 * 1024 * 1024;
    let fileCount = 0;

    if (opts.includeBinaries) {
      const binaryCandidates = media.filter((m) => Boolean(m.blobId));
      for (let idx = 0; idx < binaryCandidates.length; idx++) {
        if (signal?.aborted) throw new Error('Backup cancelado pelo usuário.');
        const m = binaryCandidates[idx];
        const blob = m.blobId ? await this.getFileBlob(m.blobId) : undefined;
        if (!blob || !m.blobId) continue;
        if (blob.size > MAX_SINGLE_BLOB_IN_JSON) {
          skippedLargeFiles.push(m.title);
          continue;
        }
        const bytes = new Uint8Array(await blob.arrayBuffer());
        files[m.blobId] = {
          mimeType: blob.type || m.mimeType,
          sizeBytes: blob.size,
          dataBase64: uint8ToBase64(bytes),
        };
        fileCount += 1;
        onProgress?.(15 + Math.round(((idx + 1) / Math.max(1, binaryCandidates.length)) * 70));
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    onProgress?.(90);
    const core = {
      backupType: opts.includeBinaries ? ('nexus-full-v1' as const) : ('nexus-selective-v2' as const),
      exportedAt: new Date().toISOString(),
      app: 'NEXUS MEDIA',
      ...(opts.includeSettingsAndEq
        ? {
            theme: this.getTheme(),
            appearance: this.getAppearance(),
            blueOceanConfig: this.getBlueOceanConfig(),
            customThemes: this.getCustomThemes(),
            settings: this.getSettings(),
            eq: this.getEqState(),
            watchedFolders: this.getWatchedFolders(),
          }
        : {}),
      media,
      playlists,
      folders: allFolders,
      collections: allCollections,
      history,
      ...(opts.includeBinaries ? { files } : {}),
    };
    const integritySha256 = await computeTextSha256(JSON.stringify(core));
    onProgress?.(100);
    return {
      json: JSON.stringify({ ...core, integritySha256 }, null, 2),
      fileCount,
      skippedLargeFiles,
    };
  },
  async exportZipBackup(
    opts: BackupSelectionOptions,
    onProgress?: (pct: number) => void,
    signal?: AbortSignal
  ): Promise<{ zipBytes: Uint8Array; fileCount: number; deduplicatedCount: number; skippedLargeFiles: string[] }> {
    onProgress?.(5);
    const [allMedia, allPlaylists, allFolders, allCollections, allHistory] = await Promise.all([
      opts.includeMedia ? this.getAllMedia() : Promise.resolve([]),
      opts.includePlaylists ? this.getAllPlaylists() : Promise.resolve([]),
      opts.includeFolders ? this.getAllFolders() : Promise.resolve([]),
      opts.includeCollections ? this.getAllCollections() : Promise.resolve([]),
      opts.includeHistory ? this.getAllHistory() : Promise.resolve([]),
    ]);

    const sinceMs = opts.incrementalSinceIso ? Date.parse(opts.incrementalSinceIso) : 0;
    const media = sinceMs > 0 ? allMedia.filter((m) => m.addedAt >= sinceMs) : allMedia;
    const playlists = sinceMs > 0 ? allPlaylists.filter((p) => p.updatedAt >= sinceMs) : allPlaylists;
    const history = sinceMs > 0 ? allHistory.filter((h) => h.playedAt >= sinceMs) : allHistory;

    const zipEntries: Record<string, Uint8Array | [Uint8Array, { level: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 }]> = {};
    const blobIndex: Record<string, { zipPath: string; mimeType: string; sizeBytes: number }> = {};
    const hashToPath = new Map<string, string>();
    const skippedLargeFiles: string[] = [];
    let fileCount = 0;
    let deduplicatedCount = 0;

    if (opts.includeBinaries) {
      const binaryCandidates = media.filter((m) => Boolean(m.blobId));
      for (let idx = 0; idx < binaryCandidates.length; idx++) {
        if (signal?.aborted) throw new Error('Backup ZIP cancelado pelo usuário.');
        const m = binaryCandidates[idx];
        if (!m.blobId) continue;
        const blob = await this.getFileBlob(m.blobId);
        if (!blob) continue;

        const dedupKey = m.sha256 ? `sha_${m.sha256}` : `blob_${m.blobId}`;
        const existingPath = hashToPath.get(dedupKey);
        if (existingPath) {
          blobIndex[m.blobId] = {
            zipPath: existingPath,
            mimeType: blob.type || m.mimeType,
            sizeBytes: blob.size,
          };
          deduplicatedCount += 1;
        } else {
          const safeExt = (m.format || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
          const zipPath = `blobs/${dedupKey}.${safeExt}`;
          const bytes = new Uint8Array(await blob.arrayBuffer());
          zipEntries[zipPath] = [bytes, { level: 0 }];
          hashToPath.set(dedupKey, zipPath);
          blobIndex[m.blobId] = {
            zipPath,
            mimeType: blob.type || m.mimeType,
            sizeBytes: blob.size,
          };
          fileCount += 1;
        }
        onProgress?.(10 + Math.round(((idx + 1) / Math.max(1, binaryCandidates.length)) * 70));
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    onProgress?.(85);
    const core = {
      backupType: opts.includeBinaries ? ('nexus-full-v1' as const) : ('nexus-selective-v2' as const),
      exportedAt: new Date().toISOString(),
      app: 'NEXUS MEDIA',
      ...(opts.includeSettingsAndEq
        ? {
            theme: this.getTheme(),
            appearance: this.getAppearance(),
            blueOceanConfig: this.getBlueOceanConfig(),
            customThemes: this.getCustomThemes(),
            settings: this.getSettings(),
            eq: this.getEqState(),
            watchedFolders: this.getWatchedFolders(),
          }
        : {}),
      media,
      playlists,
      folders: allFolders,
      collections: allCollections,
      history,
      blobIndex,
    };
    const integritySha256 = await computeTextSha256(JSON.stringify(core));
    const manifestStr = JSON.stringify({ ...core, integritySha256 }, null, 2);
    zipEntries['manifest.json'] = [strToU8(manifestStr), { level: 1 }];
    onProgress?.(94);
    const zipBytes = zipSync(zipEntries);
    onProgress?.(100);
    return { zipBytes, fileCount, deduplicatedCount, skippedLargeFiles };
  },
  async restoreZipBackup(
    buffer: ArrayBuffer
  ): Promise<{ valid: boolean; bundle?: NexusBackupBundle; integrityVerified: boolean; reason?: string }> {
    try {
      const files = unzipSync(new Uint8Array(buffer));
      const manifestRaw = files['manifest.json'];
      if (!manifestRaw) {
        return { valid: false, integrityVerified: false, reason: 'O arquivo ZIP não contém manifest.json do NEXUS MEDIA.' };
      }
      const manifestText = strFromU8(manifestRaw);
      const parsed = JSON.parse(manifestText) as NexusBackupBundle & {
        blobIndex?: Record<string, { zipPath: string; mimeType: string; sizeBytes: number }>;
      };
      if (!parsed || parsed.app !== 'NEXUS MEDIA' || !Array.isArray(parsed.media) || !Array.isArray(parsed.playlists)) {
        return { valid: false, integrityVerified: false, reason: 'Manifesto ZIP inválido para o NEXUS MEDIA.' };
      }

      let integrityVerified = false;
      if (parsed.integritySha256) {
        const { integritySha256: expected, ...rest } = parsed;
        const actual = await computeTextSha256(JSON.stringify(rest));
        if (actual && actual !== expected) {
          return {
            valid: false,
            integrityVerified: false,
            reason: 'Falha na verificação SHA-256 do manifesto ZIP.',
          };
        }
        integrityVerified = Boolean(actual && actual === expected);
      }

      const restoredFiles: Record<string, { mimeType: string; sizeBytes: number; dataBase64: string }> = {};
      if (parsed.blobIndex) {
        for (const [blobId, info] of Object.entries(parsed.blobIndex)) {
          const entryBytes = files[info.zipPath];
          if (entryBytes) {
            restoredFiles[blobId] = {
              mimeType: info.mimeType,
              sizeBytes: info.sizeBytes,
              dataBase64: uint8ToBase64(entryBytes),
            };
          }
        }
      }
      const bundle: NexusBackupBundle = {
        ...parsed,
        files: Object.keys(restoredFiles).length > 0 ? restoredFiles : parsed.files,
      };
      return { valid: true, bundle, integrityVerified };
    } catch {
      return { valid: false, integrityVerified: false, reason: 'Arquivo ZIP corrompido ou ilegível.' };
    }
  },
  async parseAndVerifyBackup(
    jsonText: string
  ): Promise<{ valid: boolean; bundle?: NexusBackupBundle; integrityVerified: boolean; reason?: string }> {
    try {
      const parsed = JSON.parse(jsonText) as NexusBackupBundle;
      if (!parsed || parsed.app !== 'NEXUS MEDIA' || !Array.isArray(parsed.media) || !Array.isArray(parsed.playlists)) {
        return { valid: false, integrityVerified: false, reason: 'Arquivo não corresponde ao formato válido do NEXUS MEDIA.' };
      }

      let integrityVerified = false;
      if (parsed.integritySha256) {
        const { integritySha256: expected, ...rest } = parsed;
        const actual = await computeTextSha256(JSON.stringify(rest));
        if (actual && actual !== expected) {
          return {
            valid: false,
            integrityVerified: false,
            reason: 'Falha na verificação de integridade (SHA-256 divergente). O backup pode estar corrompido.',
          };
        }
        integrityVerified = Boolean(actual && actual === expected);
      }
      return { valid: true, bundle: parsed, integrityVerified };
    } catch {
      return { valid: false, integrityVerified: false, reason: 'JSON inválido ou arquivo corrompido.' };
    }
  },
  async restoreBackup(
    bundle: NexusBackupBundle,
    mode: BackupConflictMode,
    onProgress?: (pct: number) => void
  ): Promise<{ restoredMedia: number; restoredFiles: number; skippedConflicts: number }> {
    onProgress?.(10);
    if (mode === 'replace') {
      await Promise.all([
        clearOpfsBlobs().catch(() => {}),
        idbClear(STORES.MEDIA),
        idbClear(STORES.FILES),
        idbClear(STORES.PLAYLISTS),
        idbClear(STORES.FOLDERS),
        idbClear(STORES.COLLECTIONS),
        idbClear(STORES.HISTORY),
      ]);
    }

    const existingMediaMap = new Map((await this.getAllMedia()).map((m) => [m.id, m]));
    const existingPlMap = new Map((await this.getAllPlaylists()).map((p) => [p.id, p]));

    let restoredFiles = 0;
    if (bundle.files) {
      const entries = Object.entries(bundle.files);
      for (let i = 0; i < entries.length; i++) {
        const [blobId, entry] = entries[i];
        if (entry?.dataBase64) {
          const blob = base64ToBlob(entry.dataBase64, entry.mimeType);
          await this.saveFileBlob(blobId, blob);
          restoredFiles += 1;
        }
        onProgress?.(15 + Math.round(((i + 1) / Math.max(1, entries.length)) * 45));
      }
    }

    let restoredMedia = 0;
    let skippedConflicts = 0;
    for (const m of bundle.media) {
      const existing = existingMediaMap.get(m.id);
      if (existing && mode === 'keep-existing') {
        skippedConflicts += 1;
        continue;
      }
      if (existing && mode === 'overwrite-newer' && existing.addedAt > m.addedAt) {
        skippedConflicts += 1;
        continue;
      }
      await this.saveMedia(m);
      restoredMedia += 1;
    }

    for (const p of bundle.playlists) {
      const existing = existingPlMap.get(p.id);
      if (existing && mode === 'keep-existing') continue;
      if (existing && mode === 'overwrite-newer' && existing.updatedAt > p.updatedAt) continue;
      await this.savePlaylist(p);
    }

    await Promise.all([
      ...(bundle.folders ?? []).map((f) => this.saveFolder(f)),
      ...(bundle.collections ?? []).map((c) => this.saveCollection(c)),
      ...(bundle.history ?? []).map((h) => this.addHistory(h)),
    ]);

    if (bundle.theme) this.saveTheme(bundle.theme);
    if (bundle.appearance) this.saveAppearance({ ...DEFAULT_APPEARANCE_CONFIG, ...bundle.appearance });
    if (bundle.blueOceanConfig) this.saveBlueOceanConfig({ ...DEFAULT_BLUE_OCEAN_CONFIG, ...bundle.blueOceanConfig });
    if (Array.isArray(bundle.customThemes)) this.saveCustomThemes(bundle.customThemes);
    if (bundle.settings) this.saveSettings({ ...DEFAULT_SETTINGS, ...bundle.settings });
    if (bundle.eq) this.saveEqState({ ...DEFAULT_EQ_STATE, ...bundle.eq });
    if (bundle.watchedFolders) this.saveWatchedFolders(bundle.watchedFolders);

    onProgress?.(100);
    return { restoredMedia, restoredFiles, skippedConflicts };
  },
};

export async function computeSha256(
  blob: Blob,
  opts?: import('../utils/sha256Stream').Sha256ComputeOptions
): Promise<string | undefined> {
  return computeFullBlobSha256(blob, opts);
}
