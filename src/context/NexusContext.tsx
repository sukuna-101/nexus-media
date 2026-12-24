import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmDialog, ConfirmDialogState } from '../components/ConfirmDialog';
import { audioEngine } from '../services/audioEngine';
import { encodeImageFileToCoverThumbnail, enqueueOnlineCoverFetch, fetchOnlineAlbumCover } from '../services/coverArtService';
import { errorLogger } from '../services/errorLogger';
import {
  AndroidFileProvider,
  createActiveFileProvider,
  DirectoryScanCursor,
  getPlatformCapabilities,
  materializeNativeUriAsFile,
  readFileHeaderBytes,
  scanDirectoryHandleBatched,
  verifyDirectoryHandlePermission,
} from '../services/fileProviders';
import {
  clearImportCheckpoint,
  createIdleImportProgress,
  ImportJobCheckpoint,
  ImportRunController,
  loadImportCheckpoint,
  saveImportCheckpoint,
} from '../services/importJobManager';
import { shouldSkipAutoImportByRules } from '../services/libraryService';
import { probeAndHashViaWorker, probeMediaMetadata } from '../services/mediaProbe';
import { computeSha256, NexusBackupBundle, storageDb } from '../services/storageDb';
import { syncNativePlaybackAndWidgets } from '../services/nativeBridge';
import { buildShuffledOrder, getNextShuffledTrackId } from '../utils/vault';
import { createSeedMediaItems, createSeedPlaylists } from '../data/seedLibrary';
import {
  ActivityEntry,
  AppearanceConfig,
  AppSettings,
  AudioProfileId,
  AutoImportLogEntry,
  BackupConflictMode,
  BlueOceanConfig,
  CustomThemeDefinition,
  DownloadQueueItem,
  DownloadTargetMode,
  EqBandMode,
  EqPreset,
  EqState,
  HistoryEntry,
  ImportBatchProgress,
  ImportMode,
  MediaCategory,
  MediaFolder,
  MediaItem,
  MusicSubTab,
  NavSection,
  NexusCollection,
  Playlist,
  RepeatMode,
  SleepTimerMode,
  SleepTimerState,
  SmartPlaylistRules,
  ThemeId,
  VisualizerMode,
  WatchedFolderInfo,
} from '../types/media';
import {
  checkPlaybackCompatibility,
  classifyFile,
  detectFileSignature,
  diffWatchedFolderFiles,
  findDuplicate,
  getFileExtension,
  getNextTrackIndex,
  getPreviousTrackIndex,
  normalizeSearchText,
  parseMediaFilename,
  validateDownloadUrl,
} from '../utils/classifier';
import {
  clearNegativeExternalCoverCache,
  getDirectoryPath,
  resolveCoverArtPriority,
  selectFolderCoverCandidate,
} from '../utils/coverArt';
import {
  DEFAULT_EQ_PRESETS,
  EQ_FREQUENCIES,
  getEqFrequenciesForMode,
  interpolateEqBands,
} from '../utils/eqPresets';
import { migrateLegacySeedData } from '../utils/libraryMigration';
import { inferMetadataFromFilename } from '../utils/filenameInference';
import { fetchLyricsFromLrclib, findIndexedLyrics, indexTrackLyrics } from '../utils/lyricsIndex';
import { isGenericAlbumName, isGenericArtistName } from '../utils/metadataHelpers';
import {
  computeEffectiveCrossfadeSec,
  shouldPreloadGaplessNext,
  shouldTriggerCrossfadeLookahead,
} from '../utils/playbackMath';
import { pickAutoDjNextTrack } from '../utils/onboardingAndUx';
import { generateProceduralWavBlob } from '../utils/sampleAudio';
import { evaluateSmartPlaylist } from '../utils/smartPlaylists';
import { ResolvedThemeResult } from '../utils/themes';
import { useEqualizerState } from './useEqualizerState';
import { usePlaybackSleepAndAb } from './usePlaybackSleepAndAb';
import { useThemeAndAppearance } from './useThemeAndAppearance';

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

interface PlaybackTimeContextValue {
  currentTime: number;
  duration: number;
}

export interface ScanBatchSummary {
  folderName: string;
  totalDiscovered: number;
  scannedInBatch: number;
  skippedCount: number;
  unreadableCount: number;
  truncated: boolean;
  continuationCursor?: DirectoryScanCursor;
}

interface PartialDownloadSession {
  chunks: BlobPart[];
  loaded: number;
  totalBytes: number;
  contentType: string;
  resolvedCat: MediaCategory;
  fileName: string;
  sourceUrl: string;
  targetMode: DownloadTargetMode;
  targetFolderId?: string;
  pausedByUser: boolean;
}

export type AddContentTab = 'files' | 'folders' | 'watched';

interface NexusContextValue {
  theme: ThemeId;
  setTheme: (theme: ThemeId) => void;
  toggleTheme: () => void;
  appearance: AppearanceConfig;
  updateAppearance: (patch: Partial<AppearanceConfig>) => void;
  resetAppearance: () => void;
  blueOceanConfig: BlueOceanConfig;
  updateBlueOceanConfig: (patch: Partial<BlueOceanConfig>) => void;
  resetBlueOceanConfig: () => void;
  customThemes: CustomThemeDefinition[];
  saveCustomTheme: (themeInput: Omit<CustomThemeDefinition, 'id' | 'createdAt' | 'updatedAt'>) => CustomThemeDefinition;
  updateCustomTheme: (id: string, patch: Partial<CustomThemeDefinition>) => void;
  duplicateCustomTheme: (id: string) => CustomThemeDefinition | null;
  deleteCustomTheme: (id: string) => void;
  exportThemesJson: (themeIds?: string[]) => string;
  importThemesJson: (rawJson: string) => { imported: number; reason?: string };
  resolvedTheme: ResolvedThemeResult;
  addContentModalOpen: boolean;
  addContentInitialTab: AddContentTab;
  openAddContentModal: (tab?: AddContentTab) => void;
  closeAddContentModal: () => void;
  commandPaletteOpen: boolean;
  openCommandPalette: () => void;
  closeCommandPalette: () => void;
  shortcutsModalOpen: boolean;
  openShortcutsModal: () => void;
  closeShortcutsModal: () => void;
  firstImportCelebration: { title: string; mediaId: string } | null;
  dismissFirstImportCelebration: () => void;
  activeSection: NavSection;
  setActiveSection: (section: NavSection) => void;
  musicSubTab: MusicSubTab;
  setMusicSubTab: (tab: MusicSubTab) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  searchHistory: string[];
  recordSearchQuery: (q: string) => void;
  clearSearchHistory: () => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (v: boolean) => void;
  library: MediaItem[];
  libraryLoading: boolean;
  playlists: Playlist[];
  folders: MediaFolder[];
  collections: NexusCollection[];
  history: HistoryEntry[];
  downloads: DownloadQueueItem[];
  autoImportHistory: AutoImportLogEntry[];
  clearAutoImportHistory: () => void;
  activities: ActivityEntry[];
  clearActivities: () => void;
  watchedFolders: WatchedFolderInfo[];
  lastScanSummary: ScanBatchSummary | null;
  continueFolderScan: () => Promise<void>;
  revalidateWatchedFolders: (requestPrompt?: boolean) => Promise<void>;
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => void;
  eq: EqState;
  setEqEnabled: (enabled: boolean) => void;
  setEqBypassAB: (bypass: boolean) => void;
  setEqBandMode: (mode: EqBandMode) => void;
  setEqBand: (index: number, db: number) => void;
  setEqPreamp: (db: number) => void;
  applyEqPreset: (presetId: string) => void;
  saveCustomPreset: (name: string) => void;
  renameCustomPreset: (id: string, name: string) => void;
  duplicateCustomPreset: (id: string) => EqPreset | null;
  deleteCustomPreset: (id: string) => void;
  exportEqPresetsJson: () => string;
  importEqPresetsJson: (rawJson: string) => { imported: number; reason?: string };
  resetEq: () => void;
  toggleBassBoost: () => void;
  toggleVisualizer: () => void;
  toggleLoudness: () => void;
  toggleLimiter: () => void;
  setVisualizerMode: (mode: VisualizerMode) => void;
  setVisualizerSensitivity: (val: number) => void;
  toggleVisualizerBatterySaver: () => void;
  setStereoBalance: (balance: number) => void;
  toggleMonoAudio: () => void;
  toggleCompressor: () => void;
  setReverbLevel: (level: number) => void;
  toggleAutoPreamp: () => void;
  setTrackEqPreset: (trackId: string, presetId: string | null) => void;
  setAlbumEqPreset: (albumName: string, presetId: string | null) => void;
  setThemeEqPreset: (themeId: string, presetId: string | null) => void;
  applyAudioProfile: (profileId: AudioProfileId) => void;
  sleepTimer: SleepTimerState;
  startSleepTimer: (mode: SleepTimerMode, minutes?: number, fadeOut?: boolean) => void;
  cancelSleepTimer: () => void;
  abLoop: { startSec: number | null; endSec: number | null; enabled: boolean };
  setAbLoopStart: (sec?: number) => void;
  setAbLoopEnd: (sec?: number) => void;
  clearAbLoop: () => void;
  toggleAbLoop: () => void;
  currentMedia: MediaItem | null;
  queue: MediaItem[];
  isPlaying: boolean;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  expandedPlayerOpen: boolean;
  openExpandedPlayer: () => void;
  closeExpandedPlayer: () => void;
  playItem: (
    item: MediaItem,
    customQueue?: MediaItem[],
    useCrossfade?: boolean,
    options?: { startPositionSec?: number; startVolumeZero?: boolean }
  ) => Promise<void>;
  triggerWakeFadeIn: (item: MediaItem, fadeSec?: number) => Promise<void>;
  togglePlay: () => Promise<void>;
  stopPlayback: () => void;
  nextTrack: () => Promise<void>;
  prevTrack: () => Promise<void>;
  seekTo: (sec: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  addToQueue: (item: MediaItem) => void;
  playNextInQueue: (item: MediaItem) => void;
  clearQueue: () => void;
  removeFromQueue: (id: string) => void;
  reorderQueue: (fromIdx: number, toIdx: number) => void;
  toggleFavorite: (id: string) => Promise<void>;
  toggleHiddenMedia: (id: string) => Promise<void>;
  toggleHiddenFolder: (folderKey: string) => void;
  updateMediaMetadata: (
    id: string,
    patch: Partial<
      Pick<
        MediaItem,
        | 'title'
        | 'artist'
        | 'album'
        | 'albumArtist'
        | 'genre'
        | 'year'
        | 'trackNumber'
        | 'discNumber'
        | 'comment'
        | 'coverUrl'
        | 'coverSource'
        | 'coverLockedByUser'
        | 'thumbnailUrl'
        | 'attachedDocumentIds'
        | 'category'
        | 'folderId'
        | 'lyrics'
        | 'lyricsSource'
        | 'lyricsOffsetSec'
        | 'linkedMvMediaId'
        | 'hidden'
      >
    >
  ) => Promise<void>;
  reprocessLibraryMetadata: () => Promise<{ updated: number; coversFound: number }>;
  updateVideoPosition: (id: string, positionSec: number) => Promise<void>;
  removeMediaFromLibrary: (id: string) => Promise<void>;
  removeMediaBatch: (ids: string[]) => Promise<void>;
  createFolder: (name: string, description?: string) => Promise<MediaFolder>;
  renameFolder: (id: string, name: string) => Promise<void>;
  deleteFolder: (id: string) => Promise<void>;
  moveMediaToFolder: (mediaId: string, folderId?: string) => Promise<void>;
  createCollection: (name: string, description?: string, accentColor?: string) => Promise<NexusCollection>;
  deleteCollection: (id: string) => Promise<void>;
  addItemsToCollection: (collectionId: string, itemIds: string[]) => Promise<void>;
  removeItemFromCollection: (collectionId: string, itemId: string) => Promise<void>;
  importFiles: (
    files: FileList | File[],
    source: DownloadQueueItem['source'],
    modeOverride?: ImportMode,
    targetFolderId?: string,
    relativePaths?: string[]
  ) => Promise<void>;
  importConvertedFile: (
    blob: Blob,
    fileName: string,
    category: MediaCategory,
    targetFolderId?: string,
    collectionId?: string
  ) => Promise<MediaItem | null>;
  downloadFromUrl: (
    rawUrl: string,
    options?: { targetMode?: DownloadTargetMode; categoryOverride?: MediaCategory; folderId?: string }
  ) => Promise<void>;
  pauseDownload: (downloadId: string) => void;
  resumeDownload: (downloadId: string) => Promise<void>;
  cancelDownload: (downloadId: string) => void;
  retryDownload: (downloadId: string) => Promise<void>;
  resolveDuplicate: (downloadId: string, action: 'keep-both' | 'replace' | 'cancel') => Promise<void>;
  confirmInboxImport: (downloadId: string, category?: MediaCategory, folderId?: string) => Promise<void>;
  dismissDownloadItem: (downloadId: string) => void;
  clearCompletedDownloads: () => void;
  pickAndScanFolder: () => Promise<void>;
  rescanWatchedFolder: (folderId: string, requestPrompt?: boolean) => Promise<void>;
  toggleWatchedFolderAuto: (folderId: string) => void;
  toggleWatchedFolderPaused: (folderId: string) => void;
  removeWatchedFolder: (folderId: string) => void;
  createPlaylist: (name: string, description?: string, smartRules?: SmartPlaylistRules) => Promise<Playlist>;
  renamePlaylist: (id: string, name: string) => Promise<void>;
  duplicatePlaylist: (id: string) => Promise<Playlist | null>;
  updatePlaylistDetails: (
    id: string,
    patch: Partial<Pick<Playlist, 'name' | 'description' | 'favorite' | 'coverUrl' | 'smartRules'>>
  ) => Promise<void>;
  resolvePlaylistTracks: (playlist: Playlist) => MediaItem[];
  deletePlaylist: (id: string) => Promise<void>;
  addTrackToPlaylist: (playlistId: string, mediaId: string) => Promise<void>;
  addTracksToPlaylist: (playlistId: string, mediaIds: string[]) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: string, mediaId: string) => Promise<void>;
  reorderPlaylistTracks: (playlistId: string, fromIdx: number, toIdx: number) => Promise<void>;
  importM3UPlaylist: (file: File) => Promise<void>;
  clearHistory: () => Promise<void>;
  clearAllLocalData: () => Promise<void>;
  activeVideoModalItem: MediaItem | null;
  openVideoModal: (item: MediaItem) => void;
  closeVideoModal: () => void;
  floatingVideoItem: { item: MediaItem; startTimeSec: number } | null;
  openFloatingVideo: (item: MediaItem, startTimeSec?: number) => void;
  closeFloatingVideo: () => void;
  quickRingtoneItem: MediaItem | null;
  openQuickRingtone: (item: MediaItem) => void;
  closeQuickRingtone: () => void;
  vaultUnlocked: boolean;
  setVaultUnlocked: (unlocked: boolean) => void;
  previewItem: MediaItem | null;
  openPreviewModal: (item: MediaItem) => void;
  closePreviewModal: () => void;
  storageStats: { usage: number | null; quota: number | null; available: boolean; persisted: boolean | null };
  refreshStorageStats: () => Promise<void>;
  requestPersistentStorage: () => Promise<boolean | null>;
  restoreFromBackupBundle: (bundle: NexusBackupBundle, mode: BackupConflictMode) => Promise<void>;
  importBatchProgress: ImportBatchProgress;
  pauseImportBatch: () => void;
  resumeImportBatch: () => void;
  cancelImportBatch: () => void;
  interruptedImportCheckpoint: ImportJobCheckpoint | null;
  dismissInterruptedImportCheckpoint: () => void;
  populateDemoLibrary: () => Promise<void>;
  clearDemoLibrary: () => Promise<void>;
  toasts: ToastMessage[];
  pushToast: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
  getBlobForMedia: (item: MediaItem) => Promise<Blob | undefined>;
  requestConfirm: (state: ConfirmDialogState) => void;
  registerBackHandler: (id: string, handler: () => boolean) => () => void;
  dispatchBackAction: () => boolean;
}

const NexusContext = createContext<NexusContextValue | null>(null);
const PlaybackTimeContext = createContext<PlaybackTimeContextValue>({ currentTime: 0, duration: 0 });
const MAX_TEXT_READ_BYTES = 2 * 1024 * 1024;

export const NexusProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [addContentModalOpen, setAddContentModalOpen] = useState(false);
  const [addContentInitialTab, setAddContentInitialTab] = useState<AddContentTab>('files');
  const [settings, setSettings] = useState<AppSettings>(() => storageDb.getSettings());
  const [activeSection, setActiveSectionState] = useState<NavSection>(
    () => settings.lastActiveSection || settings.startSection || 'inicio'
  );
  const [musicSubTab, setMusicSubTab] = useState<MusicSubTab>('para-voce');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHistory, setSearchHistory] = useState<string[]>(() => storageDb.getSearchHistory());

  const [library, setLibrary] = useState<MediaItem[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [folders, setFolders] = useState<MediaFolder[]>([]);
  const [collections, setCollections] = useState<NexusCollection[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [downloads, setDownloads] = useState<DownloadQueueItem[]>(() => storageDb.getDownloadHistory());
  const [autoImportHistory, setAutoImportHistory] = useState<AutoImportLogEntry[]>(() =>
    storageDb.getAutoImportHistory()
  );
  const [activities, setActivities] = useState<ActivityEntry[]>([]);
  const [watchedFolders, setWatchedFolders] = useState<WatchedFolderInfo[]>(() => storageDb.getWatchedFolders());
  const [lastScanSummary, setLastScanSummary] = useState<ScanBatchSummary | null>(null);
  const [eq, setEq] = useState<EqState>(() => storageDb.getEqState());

  const [currentMediaId, setCurrentMediaId] = useState<string | null>(null);
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(() => storageDb.getPlaybackState().volume ?? 0.8);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState<boolean>(() => Boolean(storageDb.getPlaybackState().shuffle));
  const [shuffleOrder, setShuffleOrder] = useState<string[]>(() => storageDb.getPlaybackState().shuffleOrder ?? []);
  const [repeat, setRepeat] = useState<RepeatMode>(() => storageDb.getPlaybackState().repeat ?? 'all');
  const [expandedPlayerOpen, setExpandedPlayerOpen] = useState(false);

  const [activeVideoModalItem, setActiveVideoModalItem] = useState<MediaItem | null>(null);
  const [floatingVideoItem, setFloatingVideoItem] = useState<{ item: MediaItem; startTimeSec: number } | null>(null);
  const [quickRingtoneItem, setQuickRingtoneItem] = useState<MediaItem | null>(null);
  const [vaultUnlocked, setVaultUnlocked] = useState(false);
  const [previewItem, setPreviewItem] = useState<MediaItem | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [firstImportCelebration, setFirstImportCelebration] = useState<{ title: string; mediaId: string } | null>(null);
  const [storageStats, setStorageStats] = useState<{
    usage: number | null;
    quota: number | null;
    available: boolean;
    persisted: boolean | null;
  }>({
    usage: null,
    quota: null,
    available: false,
    persisted: null,
  });
  const [importBatchProgress, setImportBatchProgress] = useState<ImportBatchProgress>(createIdleImportProgress);
  const [interruptedImportCheckpoint, setInterruptedImportCheckpoint] = useState<ImportJobCheckpoint | null>(() =>
    loadImportCheckpoint()
  );
  const importRunControllerRef = useRef<ImportRunController | null>(null);
  const persistRequestedOnceRef = useRef(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const partialDownloadsRef = useRef<Map<string, PartialDownloadSession>>(new Map());
  const crossfadeTriggeredForTrackRef = useRef<string | null>(null);
  const preloadedNextForTrackRef = useRef<string | null>(null);
  const scanningFolderIdsRef = useRef<Set<string>>(new Set());
  const lastAutoSyncMsRef = useRef<Map<string, number>>(new Map());
  const backHandlersRef = useRef<Array<{ id: string; handler: () => boolean }>>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const wakeLockSentinelRef = useRef<any>(null);

  const historyRef = useRef<HistoryEntry[]>(history);
  historyRef.current = history;
  const libraryRef = useRef<MediaItem[]>(library);
  libraryRef.current = library;
  const foldersRef = useRef<MediaFolder[]>(folders);
  foldersRef.current = folders;
  const watchedFoldersRef = useRef<WatchedFolderInfo[]>(watchedFolders);
  watchedFoldersRef.current = watchedFolders;
  const confirmStateRef = useRef<ConfirmDialogState | null>(confirmState);
  confirmStateRef.current = confirmState;
  const queueIdsRef = useRef<string[]>(queueIds);
  queueIdsRef.current = queueIds;
  const currentMediaIdRef = useRef<string | null>(currentMediaId);
  currentMediaIdRef.current = currentMediaId;
  const shuffleRef = useRef(shuffle);
  shuffleRef.current = shuffle;
  const shuffleOrderRef = useRef<string[]>(shuffleOrder);
  shuffleOrderRef.current = shuffleOrder;
  const repeatRef = useRef(repeat);
  repeatRef.current = repeat;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const eqRef = useRef(eq);
  eqRef.current = eq;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const downloadsRef = useRef(downloads);
  downloadsRef.current = downloads;

  const logActivity = useCallback((title: string, detail: string, tone: ActivityEntry['tone'] = 'info') => {
    const entry: ActivityEntry = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      detail,
      tone,
      timestamp: Date.now(),
    };
    setActivities((prev) => [entry, ...prev].slice(0, 30));
    if (tone === 'error' || tone === 'warning') {
      errorLogger.log(tone === 'error' ? 'error' : 'warn', title, detail);
    }
  }, []);

  const recordAutoImportLog = useCallback((entry: Omit<AutoImportLogEntry, 'id' | 'timestamp'>) => {
    const full: AutoImportLogEntry = {
      ...entry,
      id: `imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
    };
    setAutoImportHistory((prev) => {
      const next = [full, ...prev].slice(0, 100);
      storageDb.saveAutoImportHistory(next);
      return next;
    });
  }, []);

  const clearAutoImportHistory = useCallback(() => {
    setAutoImportHistory([]);
    storageDb.saveAutoImportHistory([]);
  }, []);

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshStorageStats = useCallback(async () => {
    const est = await storageDb.getStorageEstimate();
    setStorageStats(est);
  }, []);

  const requestPersistentStorage = useCallback(async (): Promise<boolean | null> => {
    const granted = await storageDb.requestPersistentStorage();
    await refreshStorageStats();
    if (granted === true) {
      pushToast('Armazenamento persistente ativado pelo navegador.', 'success');
    } else if (granted === false) {
      pushToast('O navegador manteve o armazenamento como temporário (best-effort).', 'info');
    } else {
      pushToast('API StorageManager persist() indisponível neste navegador.', 'warning');
    }
    return granted;
  }, [pushToast, refreshStorageStats]);

  const setActiveSection = useCallback((section: NavSection) => {
    setActiveSectionState(section);
    setSettings((prev) => {
      if (prev.lastActiveSection === section) return prev;
      const updated = { ...prev, lastActiveSection: section };
      storageDb.saveSettings(updated);
      return updated;
    });
  }, []);

  useEffect(() => {
    storageDb.saveDownloadHistory(downloads);
  }, [downloads]);

  const {
    theme,
    themeRef,
    setThemeState,
    setTheme,
    toggleTheme,
    appearance,
    setAppearance,
    updateAppearance,
    resetAppearance,
    blueOceanConfig,
    setBlueOceanConfig,
    updateBlueOceanConfig,
    resetBlueOceanConfig,
    customThemes,
    setCustomThemes,
    saveCustomTheme,
    updateCustomTheme,
    duplicateCustomTheme,
    deleteCustomTheme,
    exportThemesJson,
    importThemesJson,
    resolvedTheme,
  } = useThemeAndAppearance({
    settings,
    setSettings,
    eqRef,
    setEq,
    pushToast,
  });

  const {
    sleepTimer,
    sleepTimerRef,
    setSleepTimer,
    startSleepTimer,
    cancelSleepTimer,
    abLoop,
    abLoopRef,
    setAbLoop,
    setAbLoopStart,
    setAbLoopEnd,
    clearAbLoop,
    toggleAbLoop,
  } = usePlaybackSleepAndAb({
    setIsPlaying,
    pushToast,
  });

  const eqActions = useEqualizerState({
    eq,
    setEq,
    setSettings,
    pushToast,
  });

  const openAddContentModal = useCallback((tab: AddContentTab = 'files') => {
    setAddContentInitialTab(tab);
    setAddContentModalOpen(true);
  }, []);

  const closeAddContentModal = useCallback(() => {
    setAddContentModalOpen(false);
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next: AppSettings = {
        ...prev,
        ...patch,
        autoImportRules: patch.autoImportRules
          ? { ...prev.autoImportRules, ...patch.autoImportRules }
          : prev.autoImportRules,
        homeSections: patch.homeSections ? { ...prev.homeSections, ...patch.homeSections } : prev.homeSections,
      };
      storageDb.saveSettings(next);
      if (patch.playbackSpeed !== undefined) {
        audioEngine.setPlaybackRate(patch.playbackSpeed);
      }
      if (patch.preservesPitch !== undefined) {
        audioEngine.setPreservesPitch(patch.preservesPitch);
      }
      return next;
    });
  }, []);

  const setSidebarCollapsed = useCallback(
    (collapsed: boolean) => updateSettings({ sidebarCollapsed: collapsed }),
    [updateSettings]
  );

  const recordSearchQuery = useCallback((q: string) => {
    const clean = q.trim();
    if (clean.length < 2) return;
    setSearchHistory((prev) => {
      const next = [clean, ...prev.filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
      storageDb.saveSearchHistory(next);
      return next;
    });
  }, []);

  const clearSearchHistory = useCallback(() => {
    setSearchHistory([]);
    storageDb.saveSearchHistory([]);
  }, []);

  const revalidateWatchedFolders = useCallback(async (requestPrompt = false) => {
    const saved = storageDb.getWatchedFolders();
    if (saved.length === 0) return;

    const updated: WatchedFolderInfo[] = [];
    for (const wf of saved) {
      if (!wf.handleKey) {
        updated.push({ ...wf, permissionStatus: 'unavailable' });
        continue;
      }
      const handle = await storageDb.getDirectoryHandle(wf.handleKey);
      if (!handle) {
        updated.push({ ...wf, permissionStatus: 'unavailable' });
        continue;
      }
      const perm = await verifyDirectoryHandlePermission(handle, requestPrompt);
      updated.push({
        ...wf,
        permissionStatus: perm === 'granted' ? 'granted' : perm === 'unavailable' ? 'unavailable' : 'prompt',
      });
    }
    setWatchedFolders(updated);
    storageDb.saveWatchedFolders(updated);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [rawItems, rawPls, flds, cols, rawHist] = await Promise.all([
          storageDb.getAllMedia(),
          storageDb.getAllPlaylists(),
          storageDb.getAllFolders(),
          storageDb.getAllCollections(),
          storageDb.getAllHistory(),
        ]);

        const savedPlayback = storageDb.getPlaybackState();
        let items = rawItems;
        let pls = rawPls;
        let hist = rawHist;
        let initialCurrentId: string | null = savedPlayback.currentId ?? null;
        let initialQueueIds: string[] = savedPlayback.queueIds ?? [];

        if (!storageDb.hasZeroSeedMigrationDone()) {
          const migrated = migrateLegacySeedData({
            media: rawItems,
            playlists: rawPls,
            history: rawHist,
            currentMediaId: savedPlayback.currentId ?? null,
            queueIds: savedPlayback.queueIds ?? [],
          });
          if (migrated.changed) {
            await Promise.all([
              ...migrated.removedMediaIds.map((id) => storageDb.deleteMedia(id)),
              ...migrated.removedPlaylistIds.map((id) => storageDb.deletePlaylist(id)),
              ...migrated.playlists.map((p) => storageDb.savePlaylist(p)),
            ]);
            if (migrated.removedHistoryIds.length > 0) {
              await storageDb.clearHistory();
              await Promise.all(migrated.history.map((h) => storageDb.addHistory(h)));
            }
            storageDb.savePlaybackState({
              currentId: migrated.currentMediaId ?? undefined,
              queueIds: migrated.queueIds,
              positionSec: migrated.currentMediaId ? savedPlayback.positionSec ?? 0 : 0,
              volume: savedPlayback.volume ?? 0.8,
            });
            items = migrated.media;
            pls = migrated.playlists;
            hist = migrated.history;
            initialCurrentId = migrated.currentMediaId;
            initialQueueIds = migrated.queueIds;
          }
          storageDb.markZeroSeedMigrationDone();
        }

        if (!mounted) return;

        setLibrary(items);
        setPlaylists(pls);
        setFolders(flds);
        setCollections(cols);
        setHistory(hist);
        setLibraryLoading(false);

        const musicItems = items.filter((i) => i.category === 'music' && !i.hidden);
        const initialQueue =
          initialQueueIds.length > 0
            ? initialQueueIds.filter((id) => items.some((m) => m.id === id))
            : musicItems.map((m) => m.id);
        setQueueIds(initialQueue);

        const initialTrack =
          (initialCurrentId ? items.find((i) => i.id === initialCurrentId) : undefined) ??
          musicItems[0] ??
          null;

        if (initialTrack) {
          setCurrentMediaId(initialTrack.id);
          setDuration(initialTrack.durationSec || 0);
          const startPos = settingsRef.current.resumeOnStartup ? savedPlayback.positionSec ?? 0 : 0;
          setCurrentTime(startPos);
          const blob = initialTrack.blobId ? await storageDb.getFileBlob(initialTrack.blobId) : undefined;
          if (blob) {
            audioEngine.loadBlob(blob, startPos);
          }
        } else {
          setCurrentMediaId(null);
          setDuration(0);
          setCurrentTime(0);
        }

        audioEngine.setVolume(savedPlayback.volume ?? 0.8, false);
        audioEngine.setPlaybackRate(settingsRef.current.playbackSpeed || 1);
        audioEngine.setPreservesPitch(settingsRef.current.preservesPitch ?? true);
        await refreshStorageStats();
        await revalidateWatchedFolders(false);

        const params = new URLSearchParams(window.location.search);
        if (params.get('share-target') === '1') {
          const sharedTitle = params.get('title') || params.get('text') || params.get('url');
          if (sharedTitle) {
            setActiveSection('download-center');
            pushToast(`Conteúdo compartilhado recebido: ${sharedTitle}`, 'info');
            logActivity('Conteúdo compartilhado', sharedTitle, 'info');
          }
        }
      } catch {
        if (mounted) {
          setLibraryLoading(false);
          pushToast('Falha ao inicializar banco local IndexedDB.', 'error');
        }
      }
    })();

    const onFocus = () => {
      void revalidateWatchedFolders(false);
    };
    window.addEventListener('focus', onFocus);

    return () => {
      mounted = false;
      window.removeEventListener('focus', onFocus);
    };
  }, [logActivity, pushToast, refreshStorageStats, revalidateWatchedFolders]);

  useEffect(() => {
    storageDb.saveEqState(eq);
    audioEngine.applyEq(eq);
  }, [eq]);

  // Wake Lock management while playing
  useEffect(() => {
    const nav = navigator as unknown as { wakeLock?: { request: (type: 'screen') => Promise<unknown> } };
    if (settings.wakeLockEnabled && isPlaying && nav.wakeLock) {
      nav.wakeLock
        .request('screen')
        .then((sentinel) => {
          wakeLockSentinelRef.current = sentinel;
        })
        .catch(() => {});
    } else if (wakeLockSentinelRef.current?.release) {
      void wakeLockSentinelRef.current.release().catch(() => {});
      wakeLockSentinelRef.current = null;
    }
  }, [isPlaying, settings.wakeLockEnabled]);

  // Pause safely when audio output device disconnects (if supported by browser)
  useEffect(() => {
    if (!navigator.mediaDevices?.addEventListener) return;
    let prevAudioOutputs = -1;
    const checkDevices = async () => {
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        const outputs = list.filter((d) => d.kind === 'audiooutput').length;
        if (prevAudioOutputs !== -1 && outputs < prevAudioOutputs && settingsRef.current.pauseOnHeadphoneDisconnect) {
          audioEngine.pause();
          setIsPlaying(false);
          pushToast('Saída de áudio desconectada — reprodução pausada.', 'info');
        }
        prevAudioOutputs = outputs;
      } catch {
        // Ignore restricted environments
      }
    };
    void checkDevices();
    navigator.mediaDevices.addEventListener('devicechange', checkDevices);
    return () => navigator.mediaDevices.removeEventListener('devicechange', checkDevices);
  }, [pushToast]);

  const getBlobForMedia = useCallback(async (item: MediaItem): Promise<Blob | undefined> => {
    if (item.blobId) {
      return storageDb.getFileBlob(item.blobId);
    }
    if (item.category === 'music' && item.synthSeed !== undefined) {
      return generateProceduralWavBlob(item.synthSeed, item.durationSec || 24);
    }
    return undefined;
  }, []);

  const currentMedia = useMemo(
    () => library.find((m) => m.id === currentMediaId) ?? null,
    [library, currentMediaId]
  );

  const queue = useMemo(
    () =>
      queueIds
        .map((id) => library.find((m) => m.id === id))
        .filter((m): m is MediaItem => Boolean(m)),
    [queueIds, library]
  );

  const recordPlayHistory = useCallback(async (item: MediaItem) => {
    const updatedItem: MediaItem = {
      ...item,
      playCount: item.playCount + 1,
      lastPlayedAt: Date.now(),
    };
    setLibrary((prev) => prev.map((m) => (m.id === item.id ? updatedItem : m)));
    await storageDb.saveMedia(updatedItem);

    if (settingsRef.current.saveHistory) {
      const entry: HistoryEntry = {
        id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        mediaId: item.id,
        title: item.title,
        artist: item.artist,
        category: item.category,
        playedAt: Date.now(),
        durationListenedSec: item.durationSec || 24,
        isSeed: Boolean(item.isSeed),
      };
      setHistory((prev) => [entry, ...prev].slice(0, 200));
      await storageDb.addHistory(entry);
    }
  }, []);

  const playItem = useCallback(
    async (
      item: MediaItem,
      customQueue?: MediaItem[],
      useCrossfade = false,
      options?: { startPositionSec?: number; startVolumeZero?: boolean }
    ) => {
      if (item.category === 'video') {
        audioEngine.pause();
        setIsPlaying(false);
        setActiveVideoModalItem(item);
        await recordPlayHistory(item);
        return;
      }

      if (item.category === 'image' || item.category === 'document' || item.category === 'archive' || item.category === 'other') {
        setPreviewItem(item);
        return;
      }

      if (customQueue) {
        setQueueIds(customQueue.map((q) => q.id));
      } else if (!queueIdsRef.current.includes(item.id)) {
        setQueueIds((prev) => [item.id, ...prev]);
      }

      crossfadeTriggeredForTrackRef.current = null;
      preloadedNextForTrackRef.current = null;
      if (currentMediaIdRef.current !== item.id) {
        setAbLoop({ startSec: null, endSec: null, enabled: false });
      }

      // Apply per-track, per-album, or per-theme linked EQ preset if configured
      const linkedEqId =
        eqRef.current.perTrackPresets?.[item.id] ??
        (item.album ? eqRef.current.perAlbumPresets?.[item.album] : undefined) ??
        eqRef.current.themePresetLinks?.[themeRef.current];
      let effectiveEq = eqRef.current;
      if (linkedEqId && linkedEqId !== effectiveEq.presetId) {
        const allPresets = [...DEFAULT_EQ_PRESETS, ...effectiveEq.customPresets];
        const foundPreset = allPresets.find((p) => p.id === linkedEqId);
        if (foundPreset) {
          effectiveEq = {
            ...effectiveEq,
            presetId: foundPreset.id,
            bands: [...foundPreset.gains],
            bands15: interpolateEqBands(foundPreset.gains, EQ_FREQUENCIES, getEqFrequenciesForMode(15)),
            bands31: interpolateEqBands(foundPreset.gains, EQ_FREQUENCIES, getEqFrequenciesForMode(31)),
            preampDb: foundPreset.preamp,
            bypassAB: false,
          };
          setEq(effectiveEq);
        }
      }

      // Auto-link saved lyrics from persistent index OR query LRCLIB asynchronously when online
      let playableItem = item;
      if (!item.lyrics && item.category === 'music') {
        const matchedLyrics = findIndexedLyrics(item.artist, item.title, item.durationSec);
        if (matchedLyrics) {
          playableItem = {
            ...item,
            lyrics: matchedLyrics.lyrics,
            lyricsSource: matchedLyrics.source || 'manual',
          };
          setLibrary((prev) => prev.map((m) => (m.id === item.id ? playableItem : m)));
          void storageDb.saveMedia(playableItem);
        } else if (!item.isSeed && (settingsRef.current.autoFetchLyricsOnline ?? true)) {
          void fetchLyricsFromLrclib({
            title: item.title,
            artist: item.artist,
            album: item.album,
            durationSec: item.durationSec,
          }).then((lrclibRes) => {
            if (lrclibRes.status === 'found' && lrclibRes.lyrics) {
              const target = libraryRef.current.find((m) => m.id === item.id);
              if (target && !target.lyrics) {
                const enriched: MediaItem = {
                  ...target,
                  lyrics: lrclibRes.lyrics,
                  lyricsSource: 'lrclib',
                };
                setLibrary((prev) => prev.map((m) => (m.id === item.id ? enriched : m)));
                void storageDb.saveMedia(enriched);
              }
            }
          });
        }
      }

      const startPos = Math.max(0, options?.startPositionSec ?? 0);
      setCurrentMediaId(playableItem.id);
      setCurrentTime(startPos);
      setDuration(playableItem.durationSec || 24);

      const blob = await getBlobForMedia(item);
      if (!blob) {
        pushToast(`Arquivo de áudio "${item.title}" indisponível no armazenamento local.`, 'error');
        logActivity('Falha na reprodução', `${item.title}: arquivo indisponível`, 'error');
        return;
      }

      try {
        const targetVol = options?.startVolumeZero ? 0 : volumeRef.current;
        const targetMuted = options?.startVolumeZero ? false : mutedRef.current;
        if (useCrossfade && settingsRef.current.crossfadeSec > 0) {
          const eff = computeEffectiveCrossfadeSec(settingsRef.current.crossfadeSec, settingsRef.current.crossfadeSec, item.durationSec);
          await audioEngine.crossfadeToBlob(blob, eff, {
            preloadKey: item.id,
            startPositionSec: startPos,
            volume: targetVol,
            muted: targetMuted,
            playbackRate: settingsRef.current.playbackSpeed || 1,
          });
        } else {
          audioEngine.loadBlob(blob, startPos);
          audioEngine.setVolume(targetVol, targetMuted);
          audioEngine.setPlaybackRate(settingsRef.current.playbackSpeed || 1);
          await audioEngine.play(options?.startVolumeZero ? 0 : settingsRef.current.crossfadeSec > 0 ? 0.25 : 0);
        }

        audioEngine.applyEq(effectiveEq);
        setIsPlaying(true);
        await recordPlayHistory(item);
        if (settingsRef.current.notifyOnPlayback) {
          pushToast(`Reproduzindo: ${item.title} — ${item.artist}`, 'info');
        }
      } catch (err) {
        setIsPlaying(false);
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotSupportedError') {
          pushToast(`Formato "${item.format}" não suportado pelo decodificador de áudio deste navegador.`, 'error');
          logActivity('Formato incompatível', `${item.title} (${item.format})`, 'error');
        } else {
          pushToast('Toque novamente em reproduzir para liberar a reprodução de áudio no navegador.', 'warning');
        }
      }
    },
    [getBlobForMedia, logActivity, pushToast, recordPlayHistory]
  );

  const nextTrack = useCallback(
    async (useCrossfade = false) => {
      const q = queueIdsRef.current;
      let nextItem: MediaItem | undefined;
      if (shuffleRef.current) {
        const res = getNextShuffledTrackId(q, shuffleOrderRef.current, currentMediaIdRef.current, repeatRef.current);
        shuffleOrderRef.current = res.nextOrder;
        setShuffleOrder(res.nextOrder);
        if (res.nextId) {
          nextItem = libraryRef.current.find((m) => m.id === res.nextId);
        }
      } else {
        const idx = q.indexOf(currentMediaIdRef.current ?? '');
        const nextIdx = getNextTrackIndex(idx, q.length, false, repeatRef.current);
        if (nextIdx >= 0) {
          nextItem = libraryRef.current.find((m) => m.id === q[nextIdx]);
        }
      }
      if (!nextItem) {
        if (settingsRef.current.autoDjEnabled) {
          const currentTrack = libraryRef.current.find((m) => m.id === currentMediaIdRef.current) ?? null;
          const djTrack = pickAutoDjNextTrack(currentTrack, libraryRef.current, q, historyRef.current);
          if (djTrack) {
            setQueueIds((prev) => (prev.includes(djTrack.id) ? prev : [...prev, djTrack.id]));
            pushToast(`Auto-DJ: tocando "${djTrack.title}"`, 'info');
            await playItem(djTrack, undefined, useCrossfade);
            return;
          }
        }
        audioEngine.stop();
        setIsPlaying(false);
        setCurrentTime(0);
        return;
      }
      await playItem(nextItem, undefined, useCrossfade);
    },
    [playItem, pushToast]
  );

  const prevTrack = useCallback(async () => {
    const audio = audioEngine.getAudioElement();
    if (audio.currentTime > 3) {
      audioEngine.seek(0);
      setCurrentTime(0);
      return;
    }
    const q = queueIdsRef.current;
    const idx = q.indexOf(currentMediaIdRef.current ?? '');
    const prevIdx = getPreviousTrackIndex(idx, q.length, repeatRef.current);
    const prevItem = libraryRef.current.find((m) => m.id === q[prevIdx]);
    if (prevItem) {
      await playItem(prevItem);
    }
  }, [playItem]);

  const togglePlay = useCallback(async () => {
    const audio = audioEngine.getAudioElement();
    if (isPlaying) {
      await audioEngine.fadeOutAndPause(settingsRef.current.crossfadeSec > 0 ? 0.25 : 0.14);
      setIsPlaying(false);
      return;
    }
    if (!currentMedia) {
      const firstPlayable = libraryRef.current.find(
        (m) => m.category === 'music' && !m.hidden && !m.unavailable
      );
      if (firstPlayable) {
        await playItem(firstPlayable);
      }
      return;
    }
    if (!audio.src && currentMedia) {
      await playItem(currentMedia);
      return;
    }
    try {
      await audioEngine.play(settingsRef.current.crossfadeSec > 0 ? 0.35 : 0.14);
      audioEngine.applyEq(eqRef.current);
      setIsPlaying(true);
    } catch {
      if (currentMedia) {
        await playItem(currentMedia);
      }
    }
  }, [currentMedia, isPlaying, playItem]);

  const stopPlayback = useCallback(() => {
    audioEngine.stop();
    setIsPlaying(false);
    setCurrentTime(0);
  }, []);

  const seekTo = useCallback((sec: number) => {
    audioEngine.seek(sec);
    setCurrentTime(sec);
    crossfadeTriggeredForTrackRef.current = null;
  }, []);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    audioEngine.setVolume(clamped, mutedRef.current);
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      audioEngine.setVolume(volumeRef.current, next);
      return next;
    });
  }, []);

  const toggleShuffle = useCallback(() => {
    setShuffle((prev) => {
      const next = !prev;
      const nextOrder = next ? buildShuffledOrder(queueIdsRef.current, currentMediaIdRef.current) : [];
      shuffleOrderRef.current = nextOrder;
      setShuffleOrder(nextOrder);
      storageDb.savePlaybackState({
        currentId: currentMediaIdRef.current ?? undefined,
        queueIds: queueIdsRef.current,
        positionSec: audioEngine.getAudioElement().currentTime || 0,
        volume: volumeRef.current,
        shuffle: next,
        shuffleOrder: nextOrder,
        repeat: repeatRef.current,
      });
      return next;
    });
  }, []);
  const cycleRepeat = useCallback(
    () =>
      setRepeat((prev) => {
        const next: RepeatMode = prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off';
        storageDb.savePlaybackState({
          currentId: currentMediaIdRef.current ?? undefined,
          queueIds: queueIdsRef.current,
          positionSec: audioEngine.getAudioElement().currentTime || 0,
          volume: volumeRef.current,
          shuffle: shuffleRef.current,
          shuffleOrder: shuffleOrderRef.current,
          repeat: next,
        });
        return next;
      }),
    []
  );

  const wakeFadeTimerRef = useRef<number | null>(null);
  const lastAlarmTriggerMinuteRef = useRef<string>('');

  const triggerWakeFadeIn = useCallback(
    async (item: MediaItem, fadeSec = 30) => {
      if (wakeFadeTimerRef.current !== null) {
        window.clearInterval(wakeFadeTimerRef.current);
        wakeFadeTimerRef.current = null;
      }
      const targetVol = Math.max(0.2, volumeRef.current || 0.8);
      await playItem(item, undefined, false, { startVolumeZero: true });
      const steps = Math.max(10, Math.min(120, Math.round(fadeSec * 4)));
      const stepMs = (fadeSec * 1000) / steps;
      let currentStep = 0;
      wakeFadeTimerRef.current = window.setInterval(() => {
        currentStep += 1;
        const progress = Math.min(1, currentStep / steps);
        const nextVol = Number((targetVol * progress).toFixed(3));
        audioEngine.setVolume(nextVol, false);
        setVolumeState(nextVol);
        if (currentStep >= steps && wakeFadeTimerRef.current !== null) {
          window.clearInterval(wakeFadeTimerRef.current);
          wakeFadeTimerRef.current = null;
        }
      }, stepMs);
      pushToast(`Despertador iniciado com fade-in de ${fadeSec}s: "${item.title}".`, 'info');
    },
    [playItem, pushToast]
  );

  useEffect(() => {
    const checkWakeAlarm = () => {
      try {
        const raw = localStorage.getItem('nexus_wake_alarm_v1');
        if (!raw) return;
        const parsed = JSON.parse(raw) as {
          enabled?: boolean;
          timeHHMM?: string;
          trackId?: string;
          fadeSec?: number;
        };
        if (!parsed.enabled || !parsed.timeHHMM) return;
        const now = new Date();
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');
        const currentHHMM = `${hh}:${mm}`;
        const dayKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()} ${currentHHMM}`;
        if (currentHHMM === parsed.timeHHMM && lastAlarmTriggerMinuteRef.current !== dayKey) {
          lastAlarmTriggerMinuteRef.current = dayKey;
          const musicTracks = libraryRef.current.filter((m) => m.category === 'music');
          const track =
            musicTracks.find((m) => m.id === parsed.trackId) ??
            musicTracks[0];
          if (track) {
            void triggerWakeFadeIn(track, parsed.fadeSec ?? 30);
          }
        }
      } catch {
        // ignore invalid alarm JSON
      }
    };
    const timer = window.setInterval(checkWakeAlarm, 5000);
    return () => {
      window.clearInterval(timer);
      if (wakeFadeTimerRef.current !== null) {
        window.clearInterval(wakeFadeTimerRef.current);
        wakeFadeTimerRef.current = null;
      }
    };
  }, [triggerWakeFadeIn]);

  // Unified dual-deck audio engine event routing + gapless preload + overlapping crossfade lookahead + A-B loop
  useEffect(() => {
    let lastSavedAt = 0;
    let lastMediaPosAt = 0;

    audioEngine.setDeckEventHandlers({
      onTimeUpdate: (t, dur) => {
        setCurrentTime(t);
        const now = Date.now();

        const loop = abLoopRef.current;
        if (
          loop.enabled &&
          loop.startSec !== null &&
          loop.endSec !== null &&
          loop.endSec > loop.startSec + 0.2 &&
          t >= loop.endSec
        ) {
          audioEngine.seek(loop.startSec);
          setCurrentTime(loop.startSec);
          return;
        }

        if (now - lastSavedAt > 900) {
          lastSavedAt = now;
          storageDb.savePlaybackState({
            currentId: currentMediaIdRef.current ?? undefined,
            queueIds: queueIdsRef.current,
            positionSec: t,
            volume: volumeRef.current,
            shuffle: shuffleRef.current,
            shuffleOrder: shuffleOrderRef.current,
            repeat: repeatRef.current,
          });
          const curItem = currentMediaIdRef.current
            ? libraryRef.current.find((m) => m.id === currentMediaIdRef.current)
            : undefined;
          if (curItem) {
            void syncNativePlaybackAndWidgets({
              title: curItem.title,
              artist: curItem.artist,
              album: curItem.album,
              coverUrl: curItem.coverUrl,
              isPlaying: !audioEngine.getAudioElement().paused,
              positionSec: t,
              durationSec: dur || curItem.durationSec || 0,
            });
          }
        }

        if (
          now - lastMediaPosAt > 1000 &&
          'mediaSession' in navigator &&
          typeof navigator.mediaSession.setPositionState === 'function' &&
          Number.isFinite(dur) &&
          dur > 0
        ) {
          lastMediaPosAt = now;
          try {
            navigator.mediaSession.setPositionState({
              duration: dur,
              playbackRate: settingsRef.current.playbackSpeed || 1,
              position: Math.min(dur, Math.max(0, t)),
            });
          } catch {
            // Ignore unsupported MediaSession position state
          }
        }

        const activeId = currentMediaIdRef.current;
        if (!activeId || !Number.isFinite(dur) || dur <= 0 || repeatRef.current === 'one') return;

        const q = queueIdsRef.current;
        const idx = q.indexOf(activeId);
        const nextIdx = getNextTrackIndex(idx, q.length, shuffleRef.current, repeatRef.current);
        const nextItem = nextIdx >= 0 ? libraryRef.current.find((m) => m.id === q[nextIdx]) : undefined;
        if (!nextItem) return;

        if (
          shouldPreloadGaplessNext(
            t,
            dur,
            settingsRef.current.gaplessPlayback || settingsRef.current.crossfadeSec > 0,
            preloadedNextForTrackRef.current === activeId
          )
        ) {
          preloadedNextForTrackRef.current = activeId;
          void getBlobForMedia(nextItem).then((blob) => {
            if (blob) audioEngine.preloadStandbyBlob(nextItem.id, blob);
          });
        }

        if (
          shouldTriggerCrossfadeLookahead(
            t,
            dur,
            settingsRef.current.crossfadeSec,
            crossfadeTriggeredForTrackRef.current === activeId
          )
        ) {
          const eff = computeEffectiveCrossfadeSec(
            settingsRef.current.crossfadeSec,
            dur - t,
            nextItem.durationSec
          );
          if (eff >= 0.25) {
            crossfadeTriggeredForTrackRef.current = activeId;
            void playItem(nextItem, undefined, true);
          }
        }
      },
      onLoadedMetadata: (dur) => {
        if (Number.isFinite(dur) && dur > 0) setDuration(dur);
      },
      onEnded: () => {
        const st = sleepTimerRef.current;
        if (st.mode === 'end-of-track') {
          audioEngine.pause();
          setIsPlaying(false);
          setSleepTimer((prev) => ({ ...prev, mode: 'off', remainingSec: 0 }));
          pushToast('Timer de sono concluído ao fim da faixa.', 'info');
          return;
        }
        if (st.mode === 'end-of-album') {
          const q = queueIdsRef.current;
          const idx = q.indexOf(currentMediaIdRef.current ?? '');
          const curItem = libraryRef.current.find((m) => m.id === currentMediaIdRef.current);
          const nextItem = idx >= 0 && idx + 1 < q.length ? libraryRef.current.find((m) => m.id === q[idx + 1]) : undefined;
          const curAlbum = curItem?.album?.trim().toLowerCase() ?? '';
          const nextAlbum = nextItem?.album?.trim().toLowerCase() ?? '';
          if (!nextItem || nextAlbum !== curAlbum) {
            audioEngine.pause();
            setIsPlaying(false);
            setSleepTimer((prev) => ({ ...prev, mode: 'off', remainingSec: 0 }));
            pushToast('Timer de sono concluído ao fim do álbum.', 'info');
            return;
          }
        }
        if (st.mode === 'end-of-playlist') {
          const q = queueIdsRef.current;
          const idx = q.indexOf(currentMediaIdRef.current ?? '');
          if (idx >= q.length - 1) {
            audioEngine.pause();
            setIsPlaying(false);
            setSleepTimer((prev) => ({ ...prev, mode: 'off', remainingSec: 0 }));
            pushToast('Timer de sono concluído ao fim da fila.', 'info');
            return;
          }
        }
        void nextTrack(false);
      },
      onPlayStateChange: (playing) => setIsPlaying(playing),
    });
  }, [getBlobForMedia, nextTrack, playItem, pushToast]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentMedia) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentMedia.title,
        artist: currentMedia.artist,
        album: currentMedia.album,
        artwork: currentMedia.coverUrl
          ? [{ src: currentMedia.coverUrl, sizes: '512x512', type: 'image/jpeg' }]
          : [
              { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
              { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            ],
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      navigator.mediaSession.setActionHandler('play', () => void togglePlay());
      navigator.mediaSession.setActionHandler('pause', () => audioEngine.pause());
      navigator.mediaSession.setActionHandler('stop', () => stopPlayback());
      navigator.mediaSession.setActionHandler('previoustrack', () => void prevTrack());
      navigator.mediaSession.setActionHandler('nexttrack', () => void nextTrack(false));
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (details.seekTime !== undefined) seekTo(details.seekTime);
      });
      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        const audio = audioEngine.getAudioElement();
        const offset = details.seekOffset ?? 10;
        seekTo(Math.max(0, audio.currentTime - offset));
      });
      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        const audio = audioEngine.getAudioElement();
        const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 24;
        const offset = details.seekOffset ?? 10;
        seekTo(Math.min(dur, audio.currentTime + offset));
      });
    } catch {
      // Ignore restricted mediaSession environments
    }
  }, [currentMedia, isPlaying, nextTrack, prevTrack, seekTo, stopPlayback, togglePlay]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === '?' && !activeVideoModalItem && !previewItem && !confirmState && !commandPaletteOpen) {
        e.preventDefault();
        setShortcutsModalOpen((prev) => !prev);
        return;
      }
      if (activeVideoModalItem || previewItem || confirmState || commandPaletteOpen || shortcutsModalOpen) return;

      const audio = audioEngine.getAudioElement();
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 24;
      const keyLower = e.key.toLowerCase();

      if (e.code === 'Space' && !expandedPlayerOpen) {
        e.preventDefault();
        void togglePlay();
      } else if (e.code === 'ArrowRight' && !expandedPlayerOpen) {
        e.preventDefault();
        seekTo(Math.min(dur, audio.currentTime + (e.shiftKey ? 30 : 5)));
      } else if (e.code === 'ArrowLeft' && !expandedPlayerOpen) {
        e.preventDefault();
        seekTo(Math.max(0, audio.currentTime - (e.shiftKey ? 30 : 5)));
      } else if (e.code === 'ArrowUp' && !expandedPlayerOpen) {
        e.preventDefault();
        setVolume(Math.min(1, volumeRef.current + 0.05));
      } else if (e.code === 'ArrowDown' && !expandedPlayerOpen) {
        e.preventDefault();
        setVolume(Math.max(0, volumeRef.current - 0.05));
      } else if (keyLower === 'm') {
        toggleMute();
      } else if (keyLower === 'l') {
        setRepeat((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
      } else if (keyLower === 's') {
        setShuffle((prev) => !prev);
      } else if (keyLower === 'f') {
        setExpandedPlayerOpen((prev) => !prev);
      } else if (keyLower === 'v') {
        setActiveSection('audio-lab');
      } else if (keyLower === 'n') {
        void nextTrack(false);
      } else if (e.key === '+' || e.key === '=') {
        const nextSpd = Math.min(2.0, Math.round(((settingsRef.current.playbackSpeed || 1) + 0.25) * 100) / 100);
        updateSettings({ playbackSpeed: nextSpd });
      } else if (e.key === '-') {
        const nextSpd = Math.max(0.5, Math.round(((settingsRef.current.playbackSpeed || 1) - 0.25) * 100) / 100);
        updateSettings({ playbackSpeed: nextSpd });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeVideoModalItem,
    commandPaletteOpen,
    confirmState,
    expandedPlayerOpen,
    nextTrack,
    previewItem,
    seekTo,
    setActiveSection,
    setVolume,
    shortcutsModalOpen,
    toggleMute,
    togglePlay,
    updateSettings,
  ]);

  const addToQueue = useCallback(
    (item: MediaItem) => {
      setQueueIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
      pushToast(`"${item.title}" adicionado à fila de reprodução.`, 'success');
    },
    [pushToast]
  );

  const playNextInQueue = useCallback(
    (item: MediaItem) => {
      setQueueIds((prev) => {
        const filtered = prev.filter((id) => id !== item.id);
        const currentIdx = currentMediaIdRef.current ? filtered.indexOf(currentMediaIdRef.current) : -1;
        if (currentIdx === -1) {
          return [item.id, ...filtered];
        }
        filtered.splice(currentIdx + 1, 0, item.id);
        return filtered;
      });
      pushToast(`"${item.title}" tocará em seguida.`, 'success');
    },
    [pushToast]
  );

  const clearQueue = useCallback(() => {
    const active = currentMediaIdRef.current;
    setQueueIds(active ? [active] : []);
    pushToast('Fila limpa.', 'info');
  }, [pushToast]);

  const removeFromQueue = useCallback((id: string) => {
    setQueueIds((prev) => prev.filter((q) => q !== id));
  }, []);

  const reorderQueue = useCallback((fromIdx: number, toIdx: number) => {
    setQueueIds((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      if (moved) copy.splice(toIdx, 0, moved);
      return copy;
    });
  }, []);

  const toggleFavorite = useCallback(async (id: string) => {
    const target = libraryRef.current.find((m) => m.id === id);
    if (!target) return;
    const updated = { ...target, favorite: !target.favorite };
    setLibrary((prev) => prev.map((m) => (m.id === id ? updated : m)));
    await storageDb.saveMedia(updated);
  }, []);

  const toggleHiddenMedia = useCallback(
    async (id: string) => {
      const target = libraryRef.current.find((m) => m.id === id);
      if (!target) return;
      const updated = { ...target, hidden: !target.hidden };
      setLibrary((prev) => prev.map((m) => (m.id === id ? updated : m)));
      await storageDb.saveMedia(updated);
      pushToast(updated.hidden ? `"${target.title}" ocultado da listagem principal.` : `"${target.title}" restaurado para a biblioteca.`, 'info');
    },
    [pushToast]
  );

  const toggleHiddenFolder = useCallback(
    (folderKey: string) => {
      const current = settingsRef.current.hiddenFolders ?? [];
      const exists = current.includes(folderKey);
      const next = exists ? current.filter((k) => k !== folderKey) : [...current, folderKey];
      updateSettings({ hiddenFolders: next });
      pushToast(exists ? 'Pasta restaurada para exibição.' : 'Pasta ocultada da listagem.', 'info');
    },
    [pushToast, updateSettings]
  );

  const updateMediaMetadata = useCallback(
    async (
      id: string,
      patch: Partial<
        Pick<
          MediaItem,
          | 'title'
          | 'artist'
          | 'album'
          | 'albumArtist'
          | 'genre'
          | 'year'
          | 'trackNumber'
          | 'discNumber'
          | 'comment'
          | 'coverUrl'
          | 'coverSource'
          | 'coverLockedByUser'
          | 'thumbnailUrl'
          | 'attachedDocumentIds'
          | 'category'
          | 'folderId'
          | 'lyrics'
          | 'lyricsSource'
          | 'lyricsOffsetSec'
          | 'linkedMvMediaId'
          | 'hidden'
        >
      >
    ) => {
      const target = libraryRef.current.find((m) => m.id === id);
      if (!target) return;
      const manualMetaEdit =
        patch.title !== undefined || patch.artist !== undefined || patch.album !== undefined;
      const coverPatch =
        patch.coverUrl !== undefined && patch.coverSource === undefined
          ? {
              coverSource: patch.coverUrl ? ('custom' as const) : undefined,
              coverLockedByUser: Boolean(patch.coverUrl),
            }
          : {};
      const lyricsSourcePatch =
        patch.lyrics !== undefined && patch.lyricsSource === undefined
          ? { lyricsSource: target.lyricsSource || ('manual' as const) }
          : {};
      const updated: MediaItem = {
        ...target,
        ...patch,
        ...coverPatch,
        ...lyricsSourcePatch,
        ...(manualMetaEdit ? { metadataInferred: false } : {}),
      };
      if (typeof patch.lyrics === 'string' && patch.lyrics.trim()) {
        indexTrackLyrics(
          updated.artist,
          updated.title,
          updated.durationSec,
          patch.lyrics,
          updated.lyricsSource || 'manual'
        );
      }
      setLibrary((prev) => prev.map((m) => (m.id === id ? updated : m)));
      await storageDb.saveMedia(updated);
      pushToast('Metadados atualizados na biblioteca local.', 'success');
    },
    [pushToast]
  );

  const reprocessLibraryMetadata = useCallback(async (): Promise<{ updated: number; coversFound: number }> => {
    const candidates = libraryRef.current.filter(
      (m) => m.blobId && (m.category === 'music' || m.category === 'video' || m.category === 'image')
    );
    if (candidates.length === 0) {
      pushToast('Nenhum arquivo local elegível para reprocessar na biblioteca.', 'info');
      return { updated: 0, coversFound: 0 };
    }

    clearNegativeExternalCoverCache();

    let updatedCount = 0;
    let coversFound = 0;
    const workingLibrary = [...libraryRef.current];
    const modifiedItems: MediaItem[] = [];

    for (const item of candidates) {
      if (!item.blobId) continue;
      const blob = await storageDb.getFileBlob(item.blobId);
      if (!blob) continue;

      const ext = item.format ? `.${item.format.toLowerCase()}` : '';
      const meta = await probeMediaMetadata(blob, item.category, `${item.title}${ext}`);
      const parsed = parseMediaFilename(`${item.title}${ext}`, settingsRef.current.autoOrganizeByMetadata);

      const nextTitle =
        meta.title && (isGenericArtistName(item.artist) || item.metadataInferred || item.title === parsed.title || !item.title)
          ? meta.title
          : item.title;
      const nextArtist =
        meta.artist && !isGenericArtistName(meta.artist) && (isGenericArtistName(item.artist) || item.metadataInferred)
          ? meta.artist
          : item.artist;
      const nextAlbum =
        meta.album && !isGenericAlbumName(meta.album) && (isGenericAlbumName(item.album) || item.metadataInferred)
          ? meta.album
          : item.album;
      const nextAlbumArtist = item.albumArtist || meta.albumArtist;

      let coverDecision = resolveCoverArtPriority({
        existingCoverUrl: item.coverUrl,
        existingCoverSource: item.coverSource,
        coverLockedByUser: item.coverLockedByUser,
        embeddedCoverUrl: meta.coverUrl,
        album: nextAlbum,
        albumArtist: nextAlbumArtist,
        artist: nextArtist,
        library: workingLibrary,
        excludeItemId: item.id,
      });

      if (!coverDecision.coverUrl && item.category === 'music' && (settingsRef.current.autoFetchCoversOnline ?? true)) {
        const onlineCover = await fetchOnlineAlbumCover({
          artist: nextArtist,
          album: nextAlbum,
          title: nextTitle,
        });
        if (onlineCover.coverUrl) {
          coverDecision = resolveCoverArtPriority({
            existingCoverUrl: item.coverUrl,
            existingCoverSource: item.coverSource,
            coverLockedByUser: item.coverLockedByUser,
            album: nextAlbum,
            albumArtist: nextAlbumArtist,
            artist: nextArtist,
            library: workingLibrary,
            excludeItemId: item.id,
            externalCoverUrl: onlineCover.coverUrl,
          });
        }
      }

      const gainedCover = !item.coverUrl && Boolean(coverDecision.coverUrl);
      const nextDuration = item.durationSec > 0 ? item.durationSec : meta.durationSec;
      const nextLyrics = item.lyrics || meta.embeddedLyrics;
      const nextLyricsSource = item.lyrics
        ? item.lyricsSource
        : meta.embeddedLyrics
        ? ('embedded' as const)
        : undefined;
      if (!item.lyrics && meta.embeddedLyrics) {
        indexTrackLyrics(nextArtist, nextTitle, nextDuration, meta.embeddedLyrics, 'embedded');
      }

      const nextItem: MediaItem = {
        ...item,
        title: nextTitle,
        artist: nextArtist,
        album: nextAlbum,
        albumArtist: nextAlbumArtist,
        genre: item.genre || meta.genre,
        year: item.year || meta.year,
        trackNumber: item.trackNumber || meta.trackNumber,
        discNumber: item.discNumber || meta.discNumber,
        comment: item.comment || meta.comment,
        durationSec: nextDuration,
        coverUrl: coverDecision.coverUrl,
        coverSource: coverDecision.coverSource,
        lyrics: nextLyrics,
        lyricsSource: nextLyricsSource,
        metadataStatus: meta.metadataStatus || item.metadataStatus,
        technical: {
          ...item.technical,
          bitrate: item.technical.bitrate || meta.bitrate,
          sampleRate: item.technical.sampleRate || meta.sampleRate,
          channels: item.technical.channels || meta.channels,
          codec: item.technical.codec || meta.codec,
          resolution: item.technical.resolution || meta.resolution,
        },
      };

      const changed =
        gainedCover ||
        nextItem.coverUrl !== item.coverUrl ||
        nextItem.coverSource !== item.coverSource ||
        nextItem.lyrics !== item.lyrics ||
        nextItem.title !== item.title ||
        nextItem.artist !== item.artist ||
        nextItem.album !== item.album ||
        nextItem.albumArtist !== item.albumArtist ||
        nextItem.genre !== item.genre ||
        nextItem.year !== item.year ||
        nextItem.trackNumber !== item.trackNumber ||
        nextItem.discNumber !== item.discNumber ||
        nextItem.durationSec !== item.durationSec ||
        nextItem.technical.bitrate !== item.technical.bitrate ||
        nextItem.technical.codec !== item.technical.codec;

      if (changed) {
        updatedCount += 1;
        if (gainedCover) coversFound += 1;
        const idx = workingLibrary.findIndex((m) => m.id === item.id);
        if (idx >= 0) workingLibrary[idx] = nextItem;
        modifiedItems.push(nextItem);
      }
    }

    // Second pass for music tracks that lacked embedded art and whose album peer just extracted a cover
    for (let i = 0; i < workingLibrary.length; i++) {
      const m = workingLibrary[i];
      if (m.category === 'music' && !m.coverUrl && !m.coverLockedByUser) {
        const inheritedDecision = resolveCoverArtPriority({
          album: m.album,
          albumArtist: m.albumArtist,
          artist: m.artist,
          library: workingLibrary,
          excludeItemId: m.id,
        });
        if (inheritedDecision.coverUrl) {
          const withCover: MediaItem = {
            ...m,
            coverUrl: inheritedDecision.coverUrl,
            coverSource: inheritedDecision.coverSource,
          };
          workingLibrary[i] = withCover;
          const modIdx = modifiedItems.findIndex((x) => x.id === m.id);
          if (modIdx >= 0) {
            modifiedItems[modIdx] = withCover;
          } else {
            modifiedItems.push(withCover);
            updatedCount += 1;
          }
          coversFound += 1;
        }
      }
    }

    if (modifiedItems.length > 0) {
      const byId = new Map(modifiedItems.map((m) => [m.id, m]));
      setLibrary((prev) => prev.map((m) => byId.get(m.id) ?? m));
      await Promise.all(modifiedItems.map((m) => storageDb.saveMedia(m)));
    }

    logActivity(
      'Reprocessamento de metadados',
      `${updatedCount} item(ns) atualizados · ${coversFound} capa(s) recuperadas`,
      updatedCount > 0 ? 'success' : 'info'
    );
    pushToast(
      updatedCount > 0
        ? `Reprocessamento concluído: ${updatedCount} item(ns) atualizados (${coversFound} capa(s)).`
        : 'Biblioteca já está com todas as capas e tags disponíveis extraídas.',
      updatedCount > 0 ? 'success' : 'info'
    );
    return { updated: updatedCount, coversFound };
  }, [logActivity, pushToast]);

  const updateVideoPosition = useCallback(async (id: string, positionSec: number) => {
    const target = libraryRef.current.find((m) => m.id === id);
    if (!target) return;
    const updated = { ...target, lastPositionSec: Math.max(0, Math.floor(positionSec)) };
    setLibrary((prev) => prev.map((m) => (m.id === id ? updated : m)));
    await storageDb.saveMedia(updated);
  }, []);

  const removeMediaFromLibrary = useCallback(
    async (id: string) => {
      const target = libraryRef.current.find((m) => m.id === id);
      if (!target) return;
      if (currentMediaIdRef.current === id) {
        stopPlayback();
        setCurrentMediaId(null);
      }
      setLibrary((prev) => prev.filter((m) => m.id !== id));
      setQueueIds((prev) => prev.filter((q) => q !== id));
      await storageDb.deleteMedia(id, target.blobId);
      await refreshStorageStats();
      pushToast(`"${target.title}" removido da biblioteca local.`, 'info');
      logActivity('Arquivo removido', target.title, 'info');
    },
    [logActivity, pushToast, refreshStorageStats, stopPlayback]
  );

  const removeMediaBatch = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      if (currentMediaIdRef.current && idSet.has(currentMediaIdRef.current)) {
        stopPlayback();
        setCurrentMediaId(null);
      }
      const targets = libraryRef.current.filter((m) => idSet.has(m.id));
      setLibrary((prev) => prev.filter((m) => !idSet.has(m.id)));
      setQueueIds((prev) => prev.filter((q) => !idSet.has(q)));
      await Promise.all(targets.map((t) => storageDb.deleteMedia(t.id, t.blobId)));
      await refreshStorageStats();
      pushToast(`${targets.length} item(ns) removidos da biblioteca local.`, 'info');
      logActivity('Limpeza em lote', `${targets.length} arquivo(s) removido(s)`, 'info');
    },
    [logActivity, pushToast, refreshStorageStats, stopPlayback]
  );

  const createFolder = useCallback(
    async (name: string, description = ''): Promise<MediaFolder> => {
      const folder: MediaFolder = {
        id: `fld-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim() || 'Nova Pasta',
        description: description.trim() || undefined,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setFolders((prev) => [...prev, folder].sort((a, b) => a.name.localeCompare(b.name)));
      await storageDb.saveFolder(folder);
      pushToast(`Pasta "${folder.name}" criada.`, 'success');
      logActivity('Pasta criada', folder.name, 'success');
      return folder;
    },
    [logActivity, pushToast]
  );

  const renameFolder = useCallback(
    async (id: string, name: string) => {
      const clean = name.trim();
      if (!clean) return;
      let target: MediaFolder | undefined;
      setFolders((prev) =>
        prev
          .map((f) => {
            if (f.id === id) {
              target = { ...f, name: clean, updatedAt: Date.now() };
              return target;
            }
            return f;
          })
          .sort((a, b) => a.name.localeCompare(b.name))
      );
      if (target) {
        await storageDb.saveFolder(target);
        pushToast(`Pasta renomeada para "${clean}".`, 'success');
      }
    },
    [pushToast]
  );

  const deleteFolder = useCallback(
    async (id: string) => {
      setFolders((prev) => prev.filter((f) => f.id !== id));
      await storageDb.deleteFolder(id);
      const affected = libraryRef.current.filter((m) => m.folderId === id);
      if (affected.length > 0) {
        setLibrary((prev) => prev.map((m) => (m.folderId === id ? { ...m, folderId: undefined } : m)));
        await Promise.all(affected.map((m) => storageDb.saveMedia({ ...m, folderId: undefined })));
      }
      pushToast('Pasta removida. Os arquivos permanecem na biblioteca.', 'info');
    },
    [pushToast]
  );

  const moveMediaToFolder = useCallback(
    async (mediaId: string, folderId?: string) => {
      const target = libraryRef.current.find((m) => m.id === mediaId);
      if (!target) return;
      const updated = { ...target, folderId };
      setLibrary((prev) => prev.map((m) => (m.id === mediaId ? updated : m)));
      await storageDb.saveMedia(updated);
      pushToast(folderId ? 'Arquivo movido para a pasta selecionada.' : 'Arquivo movido para a raiz.', 'success');
    },
    [pushToast]
  );

  const createCollection = useCallback(
    async (name: string, description = '', accentColor?: string): Promise<NexusCollection> => {
      const col: NexusCollection = {
        id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim() || 'Nova Coleção',
        description: description.trim() || undefined,
        itemIds: [],
        accentColor,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setCollections((prev) => [col, ...prev]);
      await storageDb.saveCollection(col);
      pushToast(`Coleção "${col.name}" criada.`, 'success');
      logActivity('Coleção criada', col.name, 'success');
      return col;
    },
    [logActivity, pushToast]
  );

  const deleteCollection = useCallback(
    async (id: string) => {
      setCollections((prev) => prev.filter((c) => c.id !== id));
      await storageDb.deleteCollection(id);
      pushToast('Coleção removida.', 'info');
    },
    [pushToast]
  );

  const addItemsToCollection = useCallback(
    async (collectionId: string, itemIds: string[]) => {
      let updatedTarget: NexusCollection | undefined;
      setCollections((prev) =>
        prev.map((c) => {
          if (c.id === collectionId) {
            const merged = Array.from(new Set([...c.itemIds, ...itemIds]));
            updatedTarget = { ...c, itemIds: merged, updatedAt: Date.now() };
            return updatedTarget;
          }
          return c;
        })
      );
      if (updatedTarget) {
        await storageDb.saveCollection(updatedTarget);
        pushToast(`${itemIds.length} item(ns) adicionado(s) à coleção "${updatedTarget.name}".`, 'success');
      }
    },
    [pushToast]
  );

  const removeItemFromCollection = useCallback(async (collectionId: string, itemId: string) => {
    let updatedTarget: NexusCollection | undefined;
    setCollections((prev) =>
      prev.map((c) => {
        if (c.id === collectionId) {
          updatedTarget = { ...c, itemIds: c.itemIds.filter((id) => id !== itemId), updatedAt: Date.now() };
          return updatedTarget;
        }
        return c;
      })
    );
    if (updatedTarget) await storageDb.saveCollection(updatedTarget);
  }, []);

  const finalizeFileToLibrary = useCallback(
    async (
      qItem: DownloadQueueItem,
      categoryOverride?: MediaCategory,
      folderIdOverride?: string,
      replaceExistingId?: string,
      folderCover?: { coverUrl?: string; coverSource?: 'folder-cover' | 'folder-image' }
    ) => {
      let blobToStore: Blob | undefined = qItem.tempBlob;
      if (!blobToStore && qItem.downloadBlobId) {
        blobToStore = await storageDb.getFileBlob(qItem.downloadBlobId);
      }
      if (!blobToStore) {
        setDownloads((prev) =>
          prev.map((d) =>
            d.id === qItem.id ? { ...d, status: 'error', errorMessage: 'Buffer do arquivo indisponível na sessão.' } : d
          )
        );
        return;
      }

      try {
        const category = categoryOverride ?? qItem.chosenCategory;
        const headerBytes = await readFileHeaderBytes(blobToStore, 64);
        const sig = detectFileSignature(headerBytes, qItem.fileName);
        const knownArtists = libraryRef.current
          .map((m) => m.artist)
          .filter((a) => a && !isGenericArtistName(a));
        const parsed = inferMetadataFromFilename(
          qItem.fileName,
          knownArtists,
          settingsRef.current.autoOrganizeByMetadata
        );
        const fileObj = new File([blobToStore], qItem.fileName, { type: qItem.mimeType });
        const meta = await probeMediaMetadata(fileObj, category, qItem.fileName);
        const compat = checkPlaybackCompatibility(qItem.fileName, qItem.mimeType, headerBytes);

        if (replaceExistingId) {
          const old = libraryRef.current.find((m) => m.id === replaceExistingId);
          if (old?.blobId) await storageDb.deleteFileBlob(old.blobId);
        }

        const blobId = qItem.downloadBlobId || `blob-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        if (!qItem.downloadBlobId) {
          await storageDb.saveFileBlob(blobId, blobToStore);
        }

        const resolvedTitle = meta.title || parsed.title;
        const resolvedArtist = meta.artist || parsed.artist;
        const resolvedAlbum = meta.album || parsed.album || 'Importados';
        const resolvedAlbumArtist = meta.albumArtist;
        const usedFilenameFallback = category === 'music' && (!meta.title || !meta.artist);
        const indexedLrc = category === 'music'
          ? findIndexedLyrics(resolvedArtist, resolvedTitle, meta.durationSec)
          : undefined;
        let resolvedLyrics = meta.embeddedLyrics || indexedLrc?.lyrics;
        let resolvedLyricsSource: MediaItem['lyricsSource'] = meta.embeddedLyrics
          ? 'embedded'
          : indexedLrc
          ? indexedLrc.source || 'manual'
          : undefined;
        if (category === 'music' && meta.embeddedLyrics) {
          indexTrackLyrics(resolvedArtist, resolvedTitle, meta.durationSec, meta.embeddedLyrics, 'embedded');
        }

        const coverDecision = resolveCoverArtPriority({
          embeddedCoverUrl: meta.coverUrl,
          folderCoverUrl: folderCover?.coverUrl,
          folderCoverSource: folderCover?.coverSource,
          album: resolvedAlbum,
          albumArtist: resolvedAlbumArtist,
          artist: resolvedArtist,
          library: libraryRef.current,
        });
        const lastMod = qItem.tempBlob instanceof File ? qItem.tempBlob.lastModified : undefined;

        const newMedia: MediaItem = {
          id: replaceExistingId || `media-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          title: resolvedTitle,
          artist: resolvedArtist,
          album: resolvedAlbum,
          albumArtist: resolvedAlbumArtist,
          genre: meta.genre,
          year: meta.year,
          trackNumber: meta.trackNumber,
          discNumber: meta.discNumber,
          comment: meta.comment,
          fileLastModified: lastMod && lastMod > 0 ? lastMod : Date.now(),
          folderId: folderIdOverride ?? qItem.targetFolderId,
          relativePath: qItem.relativePath,
          category,
          format: (qItem.format || sig.ext || 'ARQUIVO').toUpperCase(),
          mimeType: qItem.mimeType || sig.mime || 'application/octet-stream',
          sizeBytes: qItem.sizeBytes || blobToStore.size,
          durationSec: meta.durationSec,
          coverUrl: coverDecision.coverUrl,
          coverSource: coverDecision.coverSource,
          coverLockedByUser: false,
          metadataStatus: meta.metadataStatus,
          blobId,
          favorite: false,
          playCount: 0,
          lastPositionSec: 0,
          addedAt: Date.now(),
          sha256: qItem.sha256,
          source: qItem.source === 'file-handler' ? 'upload' : qItem.source,
          compatibility: compat.compatibility,
          compatibilityNote: compat.note,
          textPreview: meta.textPreview,
          lyrics: resolvedLyrics,
          lyricsSource: resolvedLyricsSource,
          metadataInferred: usedFilenameFallback,
          technical: {
            format: (qItem.format || sig.ext || 'ARQUIVO').toUpperCase(),
            bitrate: meta.bitrate,
            sampleRate: meta.sampleRate,
            channels: meta.channels,
            codec: meta.codec,
            resolution: meta.resolution,
            signatureDetected: sig.label,
          },
        };

        const wasLibraryEmpty = libraryRef.current.length === 0;
        await storageDb.saveMedia(newMedia);
        setLibrary((prev) =>
          replaceExistingId
            ? prev.map((m) => (m.id === replaceExistingId ? newMedia : m))
            : [newMedia, ...prev]
        );
        if (newMedia.category === 'music' && !replaceExistingId) {
          setQueueIds((prev) => [...prev, newMedia.id]);
        }
        if (wasLibraryEmpty && !settingsRef.current.firstImportCelebrated) {
          setFirstImportCelebration({ title: newMedia.title, mediaId: newMedia.id });
          setSettings((prev) => {
            const updated = { ...prev, firstImportCelebrated: true };
            storageDb.saveSettings(updated);
            return updated;
          });
        }
        if (!persistRequestedOnceRef.current) {
          persistRequestedOnceRef.current = true;
          void storageDb.requestPersistentStorage().then(() => void refreshStorageStats());
        }

        // Background cover enrichment (MusicBrainz + Cover Art Archive + iTunes fallback)
        if (!coverDecision.coverUrl && category === 'music' && (settingsRef.current.autoFetchCoversOnline ?? true)) {
          const targetAlbumNorm = !isGenericAlbumName(resolvedAlbum) ? normalizeSearchText(resolvedAlbum) : '';
          const targetArtistNorm = !isGenericArtistName(resolvedAlbumArtist || resolvedArtist)
            ? normalizeSearchText(resolvedAlbumArtist || resolvedArtist)
            : '';
          enqueueOnlineCoverFetch(
            {
              artist: resolvedArtist,
              album: resolvedAlbum,
              title: resolvedTitle,
            },
            (resolvedCoverUrl) => {
              const currentSnapshot = libraryRef.current;
              const matches = new Map<string, MediaItem>();
              for (const m of currentSnapshot) {
                if (m.category !== 'music' || m.coverUrl || m.coverLockedByUser) continue;
                const sameTrack = m.id === newMedia.id;
                const sameAlbumSibling =
                  Boolean(targetAlbumNorm && targetArtistNorm) &&
                  normalizeSearchText(m.album) === targetAlbumNorm &&
                  normalizeSearchText(m.albumArtist || m.artist) === targetArtistNorm;
                if (!sameTrack && !sameAlbumSibling) continue;
                matches.set(m.id, {
                  ...m,
                  coverUrl: resolvedCoverUrl,
                  coverSource: sameTrack ? 'cover-art-archive' : 'album-sibling',
                });
              }
              if (!matches.has(newMedia.id) && !newMedia.coverUrl && !newMedia.coverLockedByUser) {
                matches.set(newMedia.id, {
                  ...newMedia,
                  coverUrl: resolvedCoverUrl,
                  coverSource: 'cover-art-archive',
                });
              }
              if (matches.size === 0) return;
              setLibrary((prev) =>
                prev.map((m) => {
                  if (m.coverUrl || m.coverLockedByUser) return m;
                  return matches.get(m.id) ?? m;
                })
              );
              for (const enriched of matches.values()) {
                void storageDb.saveMedia(enriched);
              }
            }
          );
        }

        setDownloads((prev) =>
          prev.map((d) =>
            d.id === qItem.id
              ? {
                  ...d,
                  status: 'completed',
                  progress: 100,
                  mediaId: newMedia.id,
                  downloadBlobId: undefined,
                  chosenCategory: category,
                  errorMessage: undefined,
                }
              : d
          )
        );

        recordAutoImportLog({
          fileName: qItem.fileName,
          category,
          source: qItem.source,
          status: replaceExistingId ? 'duplicate-replaced' : 'imported',
          detail: `${newMedia.format} · ${(newMedia.sizeBytes / 1024).toFixed(0)} KB`,
        });

        await refreshStorageStats();
        logActivity('Importação concluída', `${newMedia.title} (${newMedia.format})`, 'success');
        if (settingsRef.current.notifyOnImport) {
          pushToast(`"${newMedia.title}" importado para a biblioteca.`, 'success');
        }
      } catch {
        setDownloads((prev) =>
          prev.map((d) =>
            d.id === qItem.id
              ? {
                  ...d,
                  status: 'error',
                  errorMessage: 'Erro ao gravar arquivo no armazenamento local (espaço insuficiente ou restrição de cota).',
                }
              : d
          )
        );
        pushToast(`Falha ao importar "${qItem.fileName}".`, 'error');
        logActivity('Erro na importação', qItem.fileName, 'error');
      }
    },
    [logActivity, pushToast, recordAutoImportLog, refreshStorageStats]
  );

  const pauseImportBatch = useCallback(() => {
    const controller = importRunControllerRef.current;
    if (!controller || controller.isCancelled() || controller.isPaused()) return;
    controller.pause();
    setImportBatchProgress((prev) => ({
      ...prev,
      status: 'paused',
      active: true,
    }));
    pushToast('Importação em lote pausada. Você pode retomar a qualquer momento.', 'info');
  }, [pushToast]);

  const resumeImportBatch = useCallback(() => {
    const controller = importRunControllerRef.current;
    if (!controller || controller.isCancelled() || !controller.isPaused()) return;
    controller.resume();
    setImportBatchProgress((prev) => ({
      ...prev,
      status: 'importing',
      active: true,
    }));
    pushToast('Importação em lote retomada.', 'info');
  }, [pushToast]);

  const cancelImportBatch = useCallback(() => {
    importRunControllerRef.current?.cancel();
    importRunControllerRef.current = null;
    clearImportCheckpoint();
    setInterruptedImportCheckpoint(null);
    setImportBatchProgress((prev) => ({
      ...prev,
      status: 'cancelled',
      cancelled: true,
      active: false,
    }));
    pushToast('Importação em lote cancelada.', 'info');
  }, [pushToast]);

  const dismissInterruptedImportCheckpoint = useCallback(() => {
    clearImportCheckpoint();
    setInterruptedImportCheckpoint(null);
  }, []);

  const populateDemoLibrary = useCallback(async () => {
    const existingSeedIds = new Set(libraryRef.current.filter((m) => m.isSeed).map((m) => m.id));
    const seedMedia = createSeedMediaItems();
    const toAdd = seedMedia.filter((m) => !existingSeedIds.has(m.id));
    if (toAdd.length === 0) {
      pushToast('Os exemplos de demonstração já estão na biblioteca.', 'info');
      return;
    }
    await storageDb.saveMediaBatch(toAdd, 50);
    const seedPlaylists = createSeedPlaylists();
    const existingPlIds = new Set(playlists.map((p) => p.id));
    const newPls = seedPlaylists.filter((p) => !existingPlIds.has(p.id));
    for (const pl of newPls) {
      await storageDb.savePlaylist(pl);
    }
    setLibrary((prev) => [...toAdd, ...prev]);
    if (newPls.length > 0) setPlaylists((prev) => [...newPls, ...prev]);
    setQueueIds((prev) => [...prev, ...toAdd.filter((m) => m.category === 'music').map((m) => m.id)]);
    pushToast(`${toAdd.length} faixas de demonstração adicionadas (100% locais e removíveis em 1 clique).`, 'success');
    logActivity('Biblioteca demo carregada', `${toAdd.length} exemplos sintetizados`, 'success');
  }, [logActivity, playlists, pushToast]);

  const clearDemoLibrary = useCallback(async () => {
    const seedItems = libraryRef.current.filter((m) => m.isSeed);
    if (seedItems.length === 0) return;
    await Promise.all(seedItems.map((m) => storageDb.deleteMedia(m.id, m.blobId)));
    const seedIds = new Set(seedItems.map((m) => m.id));
    setLibrary((prev) => prev.filter((m) => !m.isSeed));
    setQueueIds((prev) => prev.filter((id) => !seedIds.has(id)));
    if (currentMediaIdRef.current && seedIds.has(currentMediaIdRef.current)) {
      audioEngine.stop();
      setIsPlaying(false);
      setCurrentMediaId(null);
    }
    pushToast('Exemplos de demonstração removidos.', 'info');
  }, [pushToast]);

  const importFiles = useCallback(
    async (
      files: FileList | File[],
      source: DownloadQueueItem['source'],
      modeOverride?: ImportMode,
      targetFolderId?: string,
      relativePaths?: string[]
    ) => {
      const list = Array.from(files);
      if (list.length === 0) return;

      if (!persistRequestedOnceRef.current) {
        persistRequestedOnceRef.current = true;
        void storageDb.requestPersistentStorage().then(() => void refreshStorageStats());
      }

      const mode = modeOverride ?? settingsRef.current.importMode;
      const rules = settingsRef.current.autoImportRules;

      // Index sibling .lrc lyric files & folder cover candidates in the same batch
      const siblingLyricsByDirBase = new Map<string, File>();
      const siblingLyricsByBase = new Map<string, File>();
      const folderCoverCandidates: Array<{ fileName: string; relativePath: string; sizeBytes: number; file: File }> = [];

      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        const rel = relativePaths?.[i] || (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
        if (/\.(lrc)$/i.test(f.name)) {
          const noExt = rel.replace(/\.[^/.]+$/, '').toLowerCase();
          const baseName = f.name.replace(/\.[^/.]+$/, '').toLowerCase();
          siblingLyricsByDirBase.set(noExt, f);
          if (!siblingLyricsByBase.has(baseName)) siblingLyricsByBase.set(baseName, f);
        } else if (/\.(jpe?g|png|webp)$/i.test(f.name)) {
          folderCoverCandidates.push({
            fileName: f.name,
            relativePath: rel,
            sizeBytes: f.size,
            file: f,
          });
        }
      }

      const encodedFolderCoverCache = new Map<string, Promise<string | undefined>>();
      const getFolderCoverForTrack = async (
        relPath: string
      ): Promise<{ coverUrl?: string; coverSource?: 'folder-cover' | 'folder-image' } | undefined> => {
        if (folderCoverCandidates.length === 0) return undefined;
        const selected = selectFolderCoverCandidate(relPath, folderCoverCandidates);
        if (!selected) return undefined;
        const cacheKey = `${getDirectoryPath(relPath)}::${selected.candidate.fileName.toLowerCase()}`;
        let pending = encodedFolderCoverCache.get(cacheKey);
        if (!pending) {
          pending = encodeImageFileToCoverThumbnail(selected.candidate.file);
          encodedFolderCoverCache.set(cacheKey, pending);
        }
        const coverUrl = await pending;
        if (!coverUrl) return undefined;
        return { coverUrl, coverSource: selected.source };
      };

      const isBatchAuto = mode === 'auto' && list.length > 3;
      if (!isBatchAuto) {
        for (let idx = 0; idx < list.length; idx++) {
          const file = list[idx];
          const relPath =
            relativePaths?.[idx] ||
            (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
            file.name;
          const id = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          try {
            const headerBytes = await readFileHeaderBytes(file, 64);
            const sig = detectFileSignature(headerBytes, file.name);
            const ext = getFileExtension(file.name) || sig.ext || '';
            const category = classifyFile(file.name, file.type, headerBytes);
            const compat = checkPlaybackCompatibility(file.name, file.type, headerBytes);

            if (mode === 'auto') {
              const filterRes = shouldSkipAutoImportByRules(
                file.name,
                category,
                settingsRef.current.autoImportCategories,
                rules
              );
              if (filterRes.skip) {
                recordAutoImportLog({
                  fileName: file.name,
                  category,
                  source,
                  status: 'skipped-filter',
                  detail: filterRes.reason,
                });
                continue;
              }
            }

            const initialItem: DownloadQueueItem = {
              id,
              fileName: file.name,
              relativePath: relPath,
              format: ext.toUpperCase() || 'ARQUIVO',
              mimeType: file.type || sig.mime || 'application/octet-stream',
              sizeBytes: file.size,
              bytesLoaded: 0,
              suggestedCategory: category,
              chosenCategory: category,
              targetFolderId,
              receivedAt: Date.now(),
              source,
              status: 'processing',
              progress: 25,
              tempBlob: file,
            };
            setDownloads((prev) => [initialItem, ...prev.slice(0, 60)]);

            const workerOut = await probeAndHashViaWorker(file, category, file.name);
            const sha256 = workerOut.sha256 ?? (await computeSha256(file));
            const duplicate = findDuplicate({ fileName: file.name, sizeBytes: file.size, sha256 }, libraryRef.current);
            const updatedItem: DownloadQueueItem = {
              ...initialItem,
              sha256,
              bytesLoaded: file.size,
              progress: 85,
            };
            const folderCover = category === 'music' ? await getFolderCoverForTrack(relPath) : undefined;

            if (duplicate) {
              if (mode === 'auto' && rules.duplicatePolicy === 'replace') {
                await finalizeFileToLibrary(updatedItem, category, targetFolderId, duplicate.existingId, folderCover);
                continue;
              }
              if (mode === 'auto' && rules.duplicatePolicy === 'keep-both') {
                await finalizeFileToLibrary(updatedItem, category, targetFolderId, undefined, folderCover);
                continue;
              }
              if (mode === 'auto' && source === 'folder' && rules.duplicatePolicy === 'ignore') {
                setDownloads((prev) => prev.filter((d) => d.id !== id));
                recordAutoImportLog({
                  fileName: file.name,
                  category,
                  source,
                  status: 'duplicate-ignored',
                  detail: `Já presente: ${duplicate.existingTitle}`,
                });
                continue;
              }
              setDownloads((prev) =>
                prev.map((d) =>
                  d.id === id ? { ...updatedItem, status: 'duplicate', progress: 100, duplicateOf: duplicate } : d
                )
              );
              pushToast(`Duplicado detectado: "${file.name}".`, 'warning');
              continue;
            }

            const largeBytesLimit = (rules.largeFileWarnMb || 120) * 1024 * 1024;
            if (mode === 'auto' && !storageDb.isOpfsActive() && file.size > largeBytesLimit) {
              setDownloads((prev) =>
                prev.map((d) =>
                  d.id === id
                    ? {
                        ...updatedItem,
                        status: 'inbox',
                        progress: 100,
                        errorMessage: `Arquivo grande (>${rules.largeFileWarnMb} MB): confirme o salvamento local.`,
                      }
                    : d
                )
              );
              continue;
            }

            if (mode === 'auto') {
              await finalizeFileToLibrary(updatedItem, category, targetFolderId, undefined, folderCover);
              const dirKey = relPath.replace(/\.[^/.]+$/, '').toLowerCase();
              const baseKey = file.name.replace(/\.[^/.]+$/, '').toLowerCase();
              const lrcFile = siblingLyricsByDirBase.get(dirKey) ?? siblingLyricsByBase.get(baseKey);
              if (lrcFile && category === 'music') {
                try {
                  const lrcText = await lrcFile.text();
                  const latest = libraryRef.current.find((m) => m.sha256 === sha256 || m.relativePath === relPath);
                  if (latest && !latest.lyrics) {
                    await updateMediaMetadata(latest.id, { lyrics: lrcText, lyricsSource: 'lrc-file' });
                  }
                } catch {
                  // ignore bad lrc
                }
              }
            } else {
              setDownloads((prev) =>
                prev.map((d) =>
                  d.id === id
                    ? {
                        ...updatedItem,
                        status: 'inbox',
                        progress: 100,
                        errorMessage: compat.compatibility === 'unsupported' ? compat.note : undefined,
                      }
                    : d
                )
              );
            }
          } catch {
            pushToast(`Falha ao ler "${file.name}".`, 'warning');
            logActivity('Erro ao ler arquivo', file.name, 'error');
          }
        }
        return;
      }

      // Concurrent Web Worker + 50-item Chunked Batch Import for 500–5,000+ folder imports with Pause/Resume/Checkpoint
      importRunControllerRef.current?.cancel();
      const controller = new ImportRunController();
      importRunControllerRef.current = controller;
      clearImportCheckpoint();
      setInterruptedImportCheckpoint(null);

      const jobId = `job-${Date.now()}`;
      const total = list.length;
      const knownArtists = libraryRef.current
        .map((m) => m.artist)
        .filter((a) => a && !isGenericArtistName(a));
      const seenLibraryHashes = new Set(
        libraryRef.current.map((m) => m.sha256).filter((s): s is string => Boolean(s))
      );
      const batchAlbumCoverCache = new Map<string, { coverUrl: string; coverSource: MediaItem['coverSource'] }>();

      setImportBatchProgress({
        active: true,
        status: 'importing',
        found: total,
        total,
        processed: 0,
        imported: 0,
        duplicates: 0,
        ignored: 0,
        skipped: 0,
        errors: 0,
        currentFile: list[0]?.name || '',
        cancelled: false,
      });

      const CONCURRENCY = 4;
      const CHUNK_SIZE = 50;
      const YIELD_EVERY = 25;
      let cursor = 0;
      let processedCount = 0;
      let importedCount = 0;
      let duplicatesCount = 0;
      let ignoredCount = 0;
      let errorCount = 0;
      const chunkBuffer: MediaItem[] = [];
      const importedMusicItems: MediaItem[] = [];
      const wasLibraryEmpty = libraryRef.current.length === 0;

      const persistCheckpointSnapshot = () => {
        const remainingStart = Math.min(total, processedCount);
        const samplePending = list.slice(remainingStart, remainingStart + 6).map((f) => f.name);
        const cp: ImportJobCheckpoint = {
          id: jobId,
          source,
          total,
          found: total,
          processed: processedCount,
          imported: importedCount,
          duplicates: duplicatesCount,
          ignored: ignoredCount,
          errors: errorCount,
          pendingCount: Math.max(0, total - processedCount),
          samplePendingNames: samplePending,
          savedAt: Date.now(),
        };
        saveImportCheckpoint(cp);
      };

      const flushChunk = async () => {
        if (chunkBuffer.length === 0) return;
        const batch = chunkBuffer.splice(0, chunkBuffer.length);
        await storageDb.saveMediaBatch(batch, CHUNK_SIZE);
        setLibrary((prev) => [...batch, ...prev]);
        const newMusicIds = batch.filter((m) => m.category === 'music').map((m) => m.id);
        if (newMusicIds.length > 0) {
          setQueueIds((prev) => [...prev, ...newMusicIds]);
        }
      };

      const emitProgress = (currentName: string) => {
        const paused = controller.isPaused();
        const cancelled = controller.isCancelled();
        setImportBatchProgress({
          active: !cancelled && (paused || processedCount < total),
          status: cancelled ? 'cancelled' : paused ? 'paused' : processedCount >= total ? 'completed' : 'importing',
          found: total,
          total,
          processed: processedCount,
          imported: importedCount,
          duplicates: duplicatesCount,
          ignored: ignoredCount,
          skipped: duplicatesCount + ignoredCount,
          errors: errorCount,
          currentFile: currentName,
          cancelled,
          checkpointSavedAt: Date.now(),
        });
      };

      const processOne = async (idx: number) => {
        if (controller.isCancelled()) return;
        const file = list[idx];
        const relPath =
          relativePaths?.[idx] ||
          (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
          file.name;

        try {
          const headerBytes = await readFileHeaderBytes(file, 64);
          const sig = detectFileSignature(headerBytes, file.name);
          const ext = getFileExtension(file.name) || sig.ext || '';
          const category = classifyFile(file.name, file.type, headerBytes);

          const filterRes = shouldSkipAutoImportByRules(
            file.name,
            category,
            settingsRef.current.autoImportCategories,
            rules
          );
          if (filterRes.skip) {
            ignoredCount += 1;
            return;
          }

          const { metadata: meta, sha256: workerSha } = await probeAndHashViaWorker(file, category, file.name);
          if (controller.isCancelled()) return;
          const sha256 = workerSha ?? (await computeSha256(file));

          if (sha256 && seenLibraryHashes.has(sha256) && rules.duplicatePolicy === 'ignore') {
            duplicatesCount += 1;
            return;
          }
          if (sha256) seenLibraryHashes.add(sha256);

          const blobId = `blob-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`;
          await storageDb.saveFileBlob(blobId, file);

          const parsed = inferMetadataFromFilename(
            file.name,
            knownArtists,
            settingsRef.current.autoOrganizeByMetadata
          );
          const compat = checkPlaybackCompatibility(file.name, file.type, headerBytes);
          const resolvedTitle = meta.title || parsed.title;
          const resolvedArtist = meta.artist || parsed.artist;
          const resolvedAlbum = meta.album || parsed.album || 'Importados';
          const usedFilenameFallback = category === 'music' && (!meta.title || !meta.artist);

          const folderCover = category === 'music' ? await getFolderCoverForTrack(relPath) : undefined;
          const albumCacheKey = `${normalizeSearchText(meta.albumArtist || resolvedArtist)}::${normalizeSearchText(resolvedAlbum)}`;
          const batchCachedCover = !isGenericAlbumName(resolvedAlbum) ? batchAlbumCoverCache.get(albumCacheKey) : undefined;

          const coverDecision = resolveCoverArtPriority({
            embeddedCoverUrl: meta.coverUrl,
            folderCoverUrl: folderCover?.coverUrl ?? batchCachedCover?.coverUrl,
            folderCoverSource:
              folderCover?.coverSource ??
              (batchCachedCover ? ('folder-image' as const) : undefined),
            album: resolvedAlbum,
            albumArtist: meta.albumArtist,
            artist: resolvedArtist,
            library: libraryRef.current,
          });
          if (coverDecision.coverUrl && !isGenericAlbumName(resolvedAlbum) && !batchAlbumCoverCache.has(albumCacheKey)) {
            batchAlbumCoverCache.set(albumCacheKey, {
              coverUrl: coverDecision.coverUrl,
              coverSource: coverDecision.coverSource,
            });
          }

          let autoLyrics: string | undefined;
          let autoLyricsSource: MediaItem['lyricsSource'];
          if (category === 'music') {
            if (meta.embeddedLyrics) {
              autoLyrics = meta.embeddedLyrics;
              autoLyricsSource = 'embedded';
              indexTrackLyrics(resolvedArtist, resolvedTitle, meta.durationSec, autoLyrics, 'embedded');
            } else {
              const dirKey = relPath.replace(/\.[^/.]+$/, '').toLowerCase();
              const baseKey = file.name.replace(/\.[^/.]+$/, '').toLowerCase();
              const lrcFile = siblingLyricsByDirBase.get(dirKey) ?? siblingLyricsByBase.get(baseKey);
              if (lrcFile) {
                try {
                  autoLyrics = await lrcFile.text();
                  autoLyricsSource = 'lrc-file';
                  indexTrackLyrics(resolvedArtist, resolvedTitle, meta.durationSec, autoLyrics, 'lrc-file');
                } catch {
                  // ignore malformed lrc
                }
              } else {
                const indexed = findIndexedLyrics(resolvedArtist, resolvedTitle, meta.durationSec);
                if (indexed) {
                  autoLyrics = indexed.lyrics;
                  autoLyricsSource = indexed.source || 'manual';
                }
              }
            }
          }

          const item: MediaItem = {
            id: `media-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
            title: resolvedTitle,
            artist: resolvedArtist,
            album: resolvedAlbum,
            albumArtist: meta.albumArtist,
            genre: meta.genre,
            year: meta.year,
            trackNumber: meta.trackNumber,
            discNumber: meta.discNumber,
            comment: meta.comment,
            fileLastModified: file.lastModified > 0 ? file.lastModified : Date.now(),
            folderId: targetFolderId,
            relativePath: relPath,
            category,
            format: (ext || sig.ext || 'ARQUIVO').toUpperCase(),
            mimeType: file.type || sig.mime || 'application/octet-stream',
            sizeBytes: file.size,
            durationSec: meta.durationSec,
            coverUrl: coverDecision.coverUrl,
            coverSource: coverDecision.coverSource,
            coverLockedByUser: false,
            metadataStatus: meta.metadataStatus,
            blobId,
            favorite: false,
            playCount: 0,
            lastPositionSec: 0,
            addedAt: Date.now(),
            sha256,
            source: source === 'file-handler' ? 'upload' : source,
            compatibility: compat.compatibility,
            compatibilityNote: compat.note,
            textPreview: meta.textPreview,
            lyrics: autoLyrics,
            lyricsSource: autoLyricsSource,
            metadataInferred: usedFilenameFallback,
            technical: {
              format: (ext || sig.ext || 'ARQUIVO').toUpperCase(),
              bitrate: meta.bitrate,
              sampleRate: meta.sampleRate,
              channels: meta.channels,
              codec: meta.codec,
              resolution: meta.resolution,
              signatureDetected: sig.label,
            },
          };

          chunkBuffer.push(item);
          if (item.category === 'music') {
            importedMusicItems.push(item);
          }
          importedCount += 1;
          if (chunkBuffer.length >= CHUNK_SIZE) {
            await flushChunk();
          }
        } catch {
          errorCount += 1;
        } finally {
          processedCount += 1;
          if (processedCount % 6 === 0 || processedCount === total || controller.isPaused()) {
            emitProgress(file.name);
          }
          if (processedCount % YIELD_EVERY === 0) {
            persistCheckpointSnapshot();
            await new Promise<void>((r) => setTimeout(r, 0));
          }
        }
      };

      const workers = Array.from({ length: Math.min(CONCURRENCY, total) }, async () => {
        while (!controller.isCancelled()) {
          await controller.waitIfPaused();
          if (controller.isCancelled()) break;
          const nextIdx = cursor++;
          if (nextIdx >= total) break;
          await processOne(nextIdx);
        }
      });

      await Promise.all(workers);
      await flushChunk();
      if (importRunControllerRef.current === controller) {
        importRunControllerRef.current = null;
      }
      clearImportCheckpoint();
      setInterruptedImportCheckpoint(null);

      // Second pass: share covers across same-album siblings imported in parallel
      if (importedMusicItems.length > 0 && !controller.isCancelled()) {
        const snapshot = [...importedMusicItems, ...libraryRef.current];
        const siblingPatches: MediaItem[] = [];
        for (const track of importedMusicItems) {
          if (track.coverUrl || track.coverLockedByUser) continue;
          const inherited = resolveCoverArtPriority({
            album: track.album,
            albumArtist: track.albumArtist,
            artist: track.artist,
            library: snapshot,
            excludeItemId: track.id,
          });
          if (inherited.coverUrl) {
            const patched: MediaItem = {
              ...track,
              coverUrl: inherited.coverUrl,
              coverSource: inherited.coverSource,
            };
            siblingPatches.push(patched);
            track.coverUrl = inherited.coverUrl;
            track.coverSource = inherited.coverSource;
          }
        }
        if (siblingPatches.length > 0) {
          const patchMap = new Map(siblingPatches.map((m) => [m.id, m]));
          setLibrary((prev) => prev.map((m) => patchMap.get(m.id) ?? m));
          await storageDb.saveMediaBatch(siblingPatches, 50);
        }

        // Background queued online cover enrichment for batch-imported music tracks still missing covers
        if (settingsRef.current.autoFetchCoversOnline ?? true) {
          const queuedKeys = new Set<string>();
          for (const track of importedMusicItems) {
            if (track.coverUrl || track.coverLockedByUser) continue;
            if (isGenericArtistName(track.artist)) continue;
            const hasAlbum = !isGenericAlbumName(track.album);
            if (!hasAlbum && !track.title?.trim()) continue;
            const key = `${normalizeSearchText(track.albumArtist || track.artist)}::${normalizeSearchText(
              hasAlbum ? track.album : track.title
            )}`;
            if (queuedKeys.has(key)) continue;
            queuedKeys.add(key);

            const targetAlbumNorm = hasAlbum ? normalizeSearchText(track.album) : '';
            const targetArtistNorm = normalizeSearchText(track.albumArtist || track.artist);
            const targetId = track.id;
            const fallbackTrackSnapshot = { ...track };

            enqueueOnlineCoverFetch(
              {
                artist: track.artist,
                album: track.album,
                title: track.title,
              },
              (resolvedCoverUrl) => {
                const currentSnapshot = [...importedMusicItems, ...libraryRef.current];
                const matches = new Map<string, MediaItem>();
                for (const m of currentSnapshot) {
                  if (m.category !== 'music' || m.coverUrl || m.coverLockedByUser || matches.has(m.id)) continue;
                  const sameTrack = m.id === targetId;
                  const sameAlbumSibling =
                    Boolean(targetAlbumNorm && targetArtistNorm) &&
                    normalizeSearchText(m.album) === targetAlbumNorm &&
                    normalizeSearchText(m.albumArtist || m.artist) === targetArtistNorm;
                  if (!sameTrack && !sameAlbumSibling) continue;
                  matches.set(m.id, {
                    ...m,
                    coverUrl: resolvedCoverUrl,
                    coverSource: sameTrack ? 'cover-art-archive' : 'album-sibling',
                  });
                }
                if (!matches.has(targetId) && !fallbackTrackSnapshot.coverUrl && !fallbackTrackSnapshot.coverLockedByUser) {
                  matches.set(targetId, {
                    ...fallbackTrackSnapshot,
                    coverUrl: resolvedCoverUrl,
                    coverSource: 'cover-art-archive',
                  });
                }
                if (matches.size === 0) return;
                setLibrary((prev) =>
                  prev.map((m) => {
                    if (m.coverUrl || m.coverLockedByUser) return m;
                    return matches.get(m.id) ?? m;
                  })
                );
                for (const enriched of matches.values()) {
                  void storageDb.saveMedia(enriched);
                }
              }
            );
          }
        }
      }

      setImportBatchProgress({
        active: false,
        status: controller.isCancelled() ? 'cancelled' : 'completed',
        found: total,
        total,
        processed: processedCount,
        imported: importedCount,
        duplicates: duplicatesCount,
        ignored: ignoredCount,
        skipped: duplicatesCount + ignoredCount,
        errors: errorCount,
        currentFile: '',
        cancelled: controller.isCancelled(),
      });

      if (wasLibraryEmpty && importedCount > 0 && !settingsRef.current.firstImportCelebrated) {
        const firstImported = libraryRef.current[0];
        if (firstImported) {
          setFirstImportCelebration({ title: firstImported.title, mediaId: firstImported.id });
        }
        setSettings((prev) => {
          const updated = { ...prev, firstImportCelebrated: true };
          storageDb.saveSettings(updated);
          return updated;
        });
      }

      await refreshStorageStats();
      logActivity(
        controller.isCancelled() ? 'Importação em lote cancelada' : 'Importação em lote concluída',
        `${importedCount} importado(s) · ${duplicatesCount} duplicado(s) · ${ignoredCount} ignorado(s) · ${errorCount} erro(s)`,
        errorCount > 0 ? 'warning' : 'success'
      );
      pushToast(
        `${importedCount} arquivo(s) importado(s)${duplicatesCount + ignoredCount > 0 ? ` · ${duplicatesCount} duplicado(s) · ${ignoredCount} ignorado(s)` : ''}.`,
        importedCount > 0 ? 'success' : 'info'
      );
    },
    [finalizeFileToLibrary, logActivity, pushToast, recordAutoImportLog, refreshStorageStats, updateMediaMetadata]
  );

  const importConvertedFile = useCallback(
    async (
      blob: Blob,
      fileName: string,
      category: MediaCategory,
      targetFolderId?: string,
      collectionId?: string
    ): Promise<MediaItem | null> => {
      try {
        const headerBytes = await readFileHeaderBytes(blob, 64);
        const sig = detectFileSignature(headerBytes, fileName);
        const sha256 = await computeSha256(blob);
        const fileObj = new File([blob], fileName, { type: blob.type || sig.mime || 'application/octet-stream' });
        const meta = await probeMediaMetadata(fileObj, category, fileName);
        const compat = checkPlaybackCompatibility(fileName, fileObj.type, headerBytes);
        const blobId = `blob-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        await storageDb.saveFileBlob(blobId, blob);

        const ext = getFileExtension(fileName) || sig.ext || 'BIN';
        const resolvedArtist = meta.artist || 'NEXUS Converter';
        const resolvedAlbum = meta.album || (collectionId ? 'Toques & Exportações' : 'Convertidos');
        const newMedia: MediaItem = {
          id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          title: meta.title || fileName.replace(/\.[^/.]+$/, ''),
          artist: resolvedArtist,
          album: resolvedAlbum,
          albumArtist: meta.albumArtist,
          genre: meta.genre,
          year: meta.year,
          trackNumber: meta.trackNumber,
          discNumber: meta.discNumber,
          fileLastModified: Date.now(),
          folderId: targetFolderId,
          category,
          format: ext.toUpperCase(),
          mimeType: fileObj.type,
          sizeBytes: blob.size,
          durationSec: meta.durationSec,
          coverUrl: meta.coverUrl,
          blobId,
          favorite: false,
          playCount: 0,
          lastPositionSec: 0,
          addedAt: Date.now(),
          sha256,
          source: 'converter',
          compatibility: compat.compatibility,
          compatibilityNote: compat.note,
          technical: {
            format: ext.toUpperCase(),
            bitrate: meta.bitrate,
            sampleRate: meta.sampleRate,
            channels: meta.channels,
            codec: meta.codec,
            resolution: meta.resolution,
            signatureDetected: sig.label,
          },
        };

        await storageDb.saveMedia(newMedia);
        setLibrary((prev) => [newMedia, ...prev]);
        if (category === 'music') {
          setQueueIds((prev) => [...prev, newMedia.id]);
        }
        if (collectionId) {
          await addItemsToCollection(collectionId, [newMedia.id]);
        }
        await refreshStorageStats();
        logActivity('Arquivo convertido salvo', `${newMedia.title} (${newMedia.format})`, 'success');
        pushToast(`"${newMedia.title}" salvo na biblioteca.`, 'success');
        return newMedia;
      } catch {
        logActivity('Erro ao salvar conversão', fileName, 'error');
        pushToast(`Falha ao salvar "${fileName}".`, 'error');
        return null;
      }
    },
    [addItemsToCollection, logActivity, pushToast, refreshStorageStats]
  );

  // Wire PWA File Handling launchQueue.setConsumer when really supported
  useEffect(() => {
    const caps = getPlatformCapabilities();
    if (!caps.hasLaunchQueue) return;
    const lq = (
      window as unknown as {
        launchQueue?: {
          setConsumer?: (cb: (params: { files?: Array<{ getFile: () => Promise<File> }> }) => void) => void;
        };
      }
    ).launchQueue;
    try {
      lq?.setConsumer?.(async (launchParams) => {
        if (!launchParams?.files || launchParams.files.length === 0) return;
        const resolved = await Promise.all(launchParams.files.map((h) => h.getFile()));
        if (resolved.length > 0) {
          await importFiles(resolved, 'file-handler');
        }
      });
    } catch {
      // Safe fallback
    }
  }, [importFiles]);

  const executeStreamDownload = useCallback(
    async (id: string, session: PartialDownloadSession, resumeFromByte = 0) => {
      const controller = new AbortController();
      abortControllersRef.current.set(id, controller);
      session.pausedByUser = false;

      try {
        const headers: Record<string, string> = {};
        if (resumeFromByte > 0) headers.Range = `bytes=${resumeFromByte}-`;

        const res = await fetch(session.sourceUrl, { signal: controller.signal, headers });
        if (!res.ok) throw new Error(`Servidor retornou HTTP ${res.status}.`);

        if (resumeFromByte > 0 && res.status !== 206) {
          session.chunks = [];
          session.loaded = 0;
        }

        const acceptRanges = res.headers.get('accept-ranges');
        const rangeSupported = res.status === 206 || acceptRanges === 'bytes';
        const contentType = res.headers.get('content-type') || session.contentType || 'application/octet-stream';
        const contentLenHeader = res.headers.get('content-length');
        const chunkLen = contentLenHeader ? Number(contentLenHeader) : 0;
        const totalBytes = res.status === 206 ? session.loaded + chunkLen : chunkLen || session.totalBytes;

        session.contentType = contentType;
        session.totalBytes = totalBytes;

        setDownloads((prev) =>
          prev.map((d) =>
            d.id === id
              ? { ...d, mimeType: contentType, sizeBytes: totalBytes, rangeSupported, status: 'downloading' }
              : d
          )
        );

        const startTime = performance.now();
        const startLoaded = session.loaded;

        if (res.body) {
          const reader = res.body.getReader();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              session.chunks.push(value);
              session.loaded += value.byteLength;
              const elapsedSec = Math.max(0.1, (performance.now() - startTime) / 1000);
              const speed = (session.loaded - startLoaded) / elapsedSec;
              const eta =
                totalBytes > session.loaded && speed > 0 ? (totalBytes - session.loaded) / speed : undefined;
              const pct = totalBytes > 0 ? Math.min(99, Math.round((session.loaded / totalBytes) * 100)) : 0;

              setDownloads((prev) =>
                prev.map((d) =>
                  d.id === id
                    ? {
                        ...d,
                        status: 'downloading',
                        bytesLoaded: session.loaded,
                        sizeBytes: totalBytes || session.loaded,
                        speedBytesPerSec: speed,
                        etaSec: eta,
                        progress: pct,
                      }
                    : d
                )
              );
            }
          }
        } else {
          const buf = await res.arrayBuffer();
          session.chunks.push(buf);
          session.loaded += buf.byteLength;
        }

        abortControllersRef.current.delete(id);
        partialDownloadsRef.current.delete(id);

        const blob = new Blob(session.chunks, { type: contentType });
        const headerBytes = await readFileHeaderBytes(blob, 64);
        const resolvedCat = classifyFile(session.fileName, contentType, headerBytes);
        const sha256 = await computeSha256(blob);
        const duplicate = findDuplicate({ fileName: session.fileName, sizeBytes: blob.size, sha256 }, libraryRef.current);

        const finalQueueItem: DownloadQueueItem = {
          id,
          fileName: session.fileName,
          format: (getFileExtension(session.fileName) || 'BIN').toUpperCase(),
          mimeType: contentType,
          sizeBytes: blob.size,
          bytesLoaded: blob.size,
          sourceUrl: session.sourceUrl,
          suggestedCategory: resolvedCat,
          chosenCategory: resolvedCat,
          targetFolderId: session.targetFolderId,
          downloadTarget: session.targetMode,
          receivedAt: Date.now(),
          source: 'url',
          rangeSupported,
          sha256,
          tempBlob: blob,
          progress: 100,
          status: duplicate
            ? 'duplicate'
            : session.targetMode === 'downloads-only'
            ? 'downloads-only'
            : settingsRef.current.importMode === 'auto'
            ? 'processing'
            : 'inbox',
          duplicateOf: duplicate,
        };

        if (duplicate) {
          setDownloads((prev) => prev.map((d) => (d.id === id ? finalQueueItem : d)));
          pushToast(`Duplicado detectado: "${session.fileName}".`, 'warning');
          return;
        }

        if (session.targetMode === 'downloads-only' || settingsRef.current.importMode === 'inbox-only') {
          const downloadBlobId = `dlblob-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          await storageDb.saveFileBlob(downloadBlobId, blob);
          setDownloads((prev) =>
            prev.map((d) => (d.id === id ? { ...finalQueueItem, status: 'downloads-only', downloadBlobId } : d))
          );
          await refreshStorageStats();
          if (settingsRef.current.notifyOnDownload) {
            pushToast(`"${session.fileName}" salvo na pasta de Downloads.`, 'success');
          }
          logActivity('Download salvo', `${session.fileName} (Downloads)`, 'success');
          return;
        }

        const catAllowed = settingsRef.current.autoImportCategories.includes(resolvedCat);
        if (settingsRef.current.importMode === 'auto' && catAllowed) {
          setDownloads((prev) => prev.map((d) => (d.id === id ? finalQueueItem : d)));
          await finalizeFileToLibrary(finalQueueItem, resolvedCat, session.targetFolderId);
        } else {
          setDownloads((prev) => prev.map((d) => (d.id === id ? { ...finalQueueItem, status: 'inbox' } : d)));
          if (settingsRef.current.notifyOnDownload) {
            pushToast(`Download "${session.fileName}" pronto para revisão.`, 'info');
          }
        }
      } catch (err) {
        abortControllersRef.current.delete(id);
        if (err instanceof DOMException && err.name === 'AbortError') {
          if (session.pausedByUser) {
            setDownloads((prev) =>
              prev.map((d) => (d.id === id ? { ...d, status: 'paused', speedBytesPerSec: 0, etaSec: undefined } : d))
            );
            logActivity('Download pausado', session.fileName, 'info');
            return;
          }
          partialDownloadsRef.current.delete(id);
          setDownloads((prev) =>
            prev.map((d) => (d.id === id ? { ...d, status: 'cancelled', errorMessage: 'Cancelado pelo usuário.' } : d))
          );
          logActivity('Download cancelado', session.fileName, 'warning');
          return;
        }
        partialDownloadsRef.current.delete(id);
        const message =
          err instanceof Error && err.message.startsWith('Servidor')
            ? err.message
            : 'Falha de rede ou servidor sem suporte a CORS para download direto no navegador.';
        setDownloads((prev) => prev.map((d) => (d.id === id ? { ...d, status: 'error', errorMessage: message } : d)));
        pushToast(`Falha no download de "${session.fileName}".`, 'error');
        logActivity('Falha no download', `${session.fileName}: ${message}`, 'error');
      }
    },
    [finalizeFileToLibrary, logActivity, pushToast, refreshStorageStats]
  );

  const downloadFromUrl = useCallback(
    async (
      rawUrl: string,
      options?: { targetMode?: DownloadTargetMode; categoryOverride?: MediaCategory; folderId?: string }
    ) => {
      const check = validateDownloadUrl(rawUrl);
      if (!check.valid || !check.normalized) {
        pushToast(check.reason ?? 'URL inválida.', 'error');
        return;
      }

      const urlObj = new URL(check.normalized);
      const rawName = decodeURIComponent(urlObj.pathname.split('/').pop() || 'midia-remota');
      const fileName = rawName.includes('.') ? rawName : `${rawName}.bin`;
      const ext = getFileExtension(fileName);
      const category = options?.categoryOverride ?? classifyFile(fileName);
      const targetMode = options?.targetMode ?? settingsRef.current.downloadTarget;
      const id = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      const session: PartialDownloadSession = {
        chunks: [],
        loaded: 0,
        totalBytes: 0,
        contentType: 'application/octet-stream',
        resolvedCat: category,
        fileName,
        sourceUrl: check.normalized,
        targetMode,
        targetFolderId: options?.folderId,
        pausedByUser: false,
      };
      partialDownloadsRef.current.set(id, session);

      const initialItem: DownloadQueueItem = {
        id,
        fileName,
        format: ext.toUpperCase() || 'STREAM',
        mimeType: 'application/octet-stream',
        sizeBytes: 0,
        bytesLoaded: 0,
        sourceUrl: check.normalized,
        suggestedCategory: category,
        chosenCategory: category,
        targetFolderId: options?.folderId,
        downloadTarget: targetMode,
        receivedAt: Date.now(),
        source: 'url',
        status: 'preparing',
        progress: 0,
      };
      setDownloads((prev) => [initialItem, ...prev]);

      await executeStreamDownload(id, session, 0);
    },
    [executeStreamDownload, pushToast]
  );

  const pauseDownload = useCallback((downloadId: string) => {
    const session = partialDownloadsRef.current.get(downloadId);
    const controller = abortControllersRef.current.get(downloadId);
    if (session && controller) {
      session.pausedByUser = true;
      controller.abort();
      abortControllersRef.current.delete(downloadId);
    }
  }, []);

  const resumeDownload = useCallback(
    async (downloadId: string) => {
      const session = partialDownloadsRef.current.get(downloadId);
      if (!session) {
        pushToast('Sessão parcial indisponível — reiniciando download.', 'info');
        const target = downloadsRef.current.find((d) => d.id === downloadId);
        if (target?.sourceUrl) {
          setDownloads((prev) => prev.filter((d) => d.id !== downloadId));
          await downloadFromUrl(target.sourceUrl, { targetMode: target.downloadTarget, folderId: target.targetFolderId });
        }
        return;
      }
      await executeStreamDownload(downloadId, session, session.loaded);
    },
    [downloadFromUrl, executeStreamDownload, pushToast]
  );

  const cancelDownload = useCallback((downloadId: string) => {
    const session = partialDownloadsRef.current.get(downloadId);
    if (session) session.pausedByUser = false;
    const controller = abortControllersRef.current.get(downloadId);
    if (controller) {
      controller.abort();
      abortControllersRef.current.delete(downloadId);
    } else {
      partialDownloadsRef.current.delete(downloadId);
      setDownloads((prev) =>
        prev.map((d) => (d.id === downloadId ? { ...d, status: 'cancelled', errorMessage: 'Cancelado pelo usuário.' } : d))
      );
    }
  }, []);

  const retryDownload = useCallback(
    async (downloadId: string) => {
      const target = downloadsRef.current.find((d) => d.id === downloadId);
      if (!target) return;
      if (target.sourceUrl) {
        setDownloads((prev) => prev.filter((d) => d.id !== downloadId));
        await downloadFromUrl(target.sourceUrl, {
          targetMode: target.downloadTarget,
          folderId: target.targetFolderId,
        });
      } else if (target.tempBlob || target.downloadBlobId) {
        setDownloads((prev) =>
          prev.map((d) => (d.id === downloadId ? { ...d, status: 'processing', errorMessage: undefined } : d))
        );
        await finalizeFileToLibrary(target, target.chosenCategory, target.targetFolderId);
      } else {
        pushToast('Selecione novamente o arquivo local para reimportar.', 'warning');
      }
    },
    [downloadFromUrl, finalizeFileToLibrary, pushToast]
  );

  const resolveDuplicate = useCallback(
    async (downloadId: string, action: 'keep-both' | 'replace' | 'cancel') => {
      const target = downloadsRef.current.find((d) => d.id === downloadId);
      if (!target) return;
      if (action === 'cancel') {
        setDownloads((prev) =>
          prev.map((d) => (d.id === downloadId ? { ...d, status: 'cancelled', errorMessage: 'Duplicado ignorado.' } : d))
        );
        pushToast(`Importação de "${target.fileName}" ignorada.`, 'info');
        return;
      }
      if (action === 'replace' && target.duplicateOf?.existingId) {
        await finalizeFileToLibrary(target, target.chosenCategory, target.targetFolderId, target.duplicateOf.existingId);
        return;
      }
      await finalizeFileToLibrary(target, target.chosenCategory, target.targetFolderId);
    },
    [finalizeFileToLibrary, pushToast]
  );

  const confirmInboxImport = useCallback(
    async (downloadId: string, category?: MediaCategory, folderId?: string) => {
      const target = downloadsRef.current.find((d) => d.id === downloadId);
      if (!target) return;
      await finalizeFileToLibrary(target, category ?? target.chosenCategory, folderId ?? target.targetFolderId);
    },
    [finalizeFileToLibrary]
  );

  const dismissDownloadItem = useCallback((downloadId: string) => {
    partialDownloadsRef.current.delete(downloadId);
    abortControllersRef.current.get(downloadId)?.abort();
    abortControllersRef.current.delete(downloadId);
    setDownloads((prev) => prev.filter((d) => d.id !== downloadId));
  }, []);

  const clearCompletedDownloads = useCallback(() => {
    setDownloads((prev) => prev.filter((d) => d.status !== 'completed' && d.status !== 'cancelled'));
  }, []);

  const pickAndScanFolder = useCallback(async () => {
    const provider = createActiveFileProvider();
    if (!provider.pickDirectory) {
      pushToast('Seleção direta de diretório não disponível nesta plataforma.', 'warning');
      return;
    }
    const minSizeBytes = (settingsRef.current.scanMinSizeKb || 0) * 1024;
    const res = await provider.pickDirectory({
      batchLimit: 3000,
      minSizeBytes,
      ignoredExtensions: settingsRef.current.autoImportRules.ignoredExtensions,
    });
    if (res.error) {
      pushToast(res.error, 'warning');
      return;
    }
    if (res.cancelled) return;

    const rootName = res.folderName || 'Pasta Autorizada';
    let rootFolder = folders.find((f) => f.name === rootName);
    if (!rootFolder) {
      rootFolder = await createFolder(rootName, 'Pasta local escaneada recursivamente');
    }

    const handleKey = `handle-${rootName}-${Date.now()}`;
    if (res.dirHandle) {
      await storageDb.saveDirectoryHandle(handleKey, res.dirHandle);
    }

    const totalBytes = res.files.reduce((acc, f) => acc + f.size, 0);
    const folderInfo: WatchedFolderInfo = {
      id: `dir-${Date.now()}`,
      name: rootName,
      autoImport: settingsRef.current.importMode === 'auto',
      paused: false,
      ignoredExtensions: settingsRef.current.autoImportRules.ignoredExtensions,
      lastScannedAt: Date.now(),
      fileCount: res.files.length,
      totalBytes,
      permissionStatus: 'granted',
      scanTruncated: res.truncated,
      skippedCount: res.skippedCount,
      handleKey: res.dirHandle ? handleKey : undefined,
    };

    setWatchedFolders((prev) => {
      const next = [folderInfo, ...prev.filter((f) => f.name !== folderInfo.name)];
      storageDb.saveWatchedFolders(next);
      return next;
    });

    setLastScanSummary({
      folderName: rootName,
      totalDiscovered: res.totalDiscovered ?? res.files.length,
      scannedInBatch: res.files.length,
      skippedCount: res.skippedCount ?? 0,
      unreadableCount: res.unreadableCount ?? 0,
      truncated: Boolean(res.truncated),
      continuationCursor: res.continuationCursor,
    });

    const relPaths = res.filesWithPaths?.map((f) => f.relativePath);
    await importFiles(res.files, 'folder', 'auto', rootFolder.id, relPaths);
  }, [createFolder, folders, importFiles, pushToast]);

  const rescanWatchedFolder = useCallback(
    async (folderId: string, requestPrompt = true, silent = false) => {
      if (scanningFolderIdsRef.current.has(folderId)) return;
      const wf = watchedFoldersRef.current.find((w) => w.id === folderId);
      if (!wf) return;

      scanningFolderIdsRef.current.add(folderId);
      try {
        if (!wf.handleKey) {
          setWatchedFolders((prev) => {
            const next = prev.map((f) =>
              f.id === folderId
                ? {
                    ...f,
                    permissionStatus: 'unavailable' as const,
                    lastSyncError: 'Handle de diretório não persistido; selecione a pasta novamente.',
                  }
                : f
            );
            storageDb.saveWatchedFolders(next);
            return next;
          });
          if (!silent) {
            pushToast('Este navegador requer selecionar a pasta novamente para reescanear.', 'warning');
          }
          return;
        }
        const handle = await storageDb.getDirectoryHandle(wf.handleKey);
        if (!handle) {
          setWatchedFolders((prev) => {
            const next = prev.map((f) =>
              f.id === folderId
                ? {
                    ...f,
                    permissionStatus: 'unavailable' as const,
                    lastSyncError: 'Permissão expirada ou diretório movido.',
                  }
                : f
            );
            storageDb.saveWatchedFolders(next);
            return next;
          });
          if (!silent) {
            pushToast(`Permissão da pasta "${wf.name}" expirou neste navegador.`, 'warning');
          }
          return;
        }
        const perm = await verifyDirectoryHandlePermission(handle, requestPrompt);
        if (perm !== 'granted') {
          setWatchedFolders((prev) => {
            const next = prev.map((f) =>
              f.id === folderId
                ? {
                    ...f,
                    permissionStatus: perm === 'unavailable' ? ('unavailable' as const) : ('prompt' as const),
                    lastSyncError: 'Acesso aguardando autorização do usuário.',
                  }
                : f
            );
            storageDb.saveWatchedFolders(next);
            return next;
          });
          if (!silent) {
            pushToast(`Autorize o acesso à pasta "${wf.name}" para concluir a varredura.`, 'info');
          }
          return;
        }

        const minSizeBytes = (settingsRef.current.scanMinSizeKb || 0) * 1024;
        const scan = await scanDirectoryHandleBatched(handle, {
          batchLimit: 3000,
          startIndex: 0,
          minSizeBytes,
          ignoredExtensions: settingsRef.current.autoImportRules.ignoredExtensions,
        });

        const rootFolder = foldersRef.current.find((f) => f.name === wf.name);
        const totalBytes = scan.collected.reduce((acc, c) => acc + c.file.size, 0);
        const existingFolderItems = rootFolder
          ? libraryRef.current.filter((m) => m.folderId === rootFolder.id && m.relativePath)
          : [];

        const diff = diffWatchedFolderFiles(
          scan.collected.map((c) => ({
            ...c,
            fileName: c.file.name,
          })),
          existingFolderItems
        );

        const removedSet = new Set(diff.removedIds);
        const recoveredSet = new Set(diff.recoveredIds);
        if (removedSet.size > 0 || recoveredSet.size > 0) {
          const changedItems: MediaItem[] = [];
          for (const item of existingFolderItems) {
            if (removedSet.has(item.id) && !item.unavailable) {
              changedItems.push({ ...item, unavailable: true });
            } else if (recoveredSet.has(item.id) && item.unavailable) {
              changedItems.push({ ...item, unavailable: false });
            }
          }
          if (changedItems.length > 0) {
            const byId = new Map(changedItems.map((c) => [c.id, c]));
            setLibrary((prev) => prev.map((m) => byId.get(m.id) ?? m));
            await Promise.all(changedItems.map((c) => storageDb.saveMedia(c)));
          }
        }

        let incompatibleCount = 0;
        for (const cand of diff.toImport) {
          if (checkPlaybackCompatibility(cand.fileName, cand.file.type).compatibility === 'unsupported') {
            incompatibleCount += 1;
          }
        }

        lastAutoSyncMsRef.current.set(folderId, Date.now());
        setWatchedFolders((prev) => {
          const next = prev.map((f) =>
            f.id === folderId
              ? {
                  ...f,
                  permissionStatus: 'granted' as const,
                  lastScannedAt: Date.now(),
                  fileCount: scan.collected.length,
                  totalBytes,
                  scanTruncated: scan.truncated,
                  skippedCount: scan.skippedCount,
                  foundCount: scan.totalDiscovered,
                  newCount: diff.toImport.length,
                  ignoredCount: scan.skippedCount,
                  incompatibleCount,
                  duplicateCount: diff.unchanged.length,
                  removedCount: diff.removedIds.length,
                  lastSyncError: scan.unreadableCount > 0 ? `${scan.unreadableCount} arquivo(s) ilegíveis` : undefined,
                }
              : f
          );
          storageDb.saveWatchedFolders(next);
          return next;
        });

        if (!wf.paused && diff.toImport.length > 0) {
          await importFiles(
            diff.toImport.map((c) => c.file),
            'folder',
            'auto',
            rootFolder?.id,
            diff.toImport.map((c) => c.relativePath)
          );
        }

        if (!silent) {
          pushToast(
            `Pasta "${wf.name}" sincronizada: ${diff.toImport.length} novo(s), ${diff.unchanged.length} inalterado(s), ${diff.removedIds.length} ausente(s).`,
            'success'
          );
        } else if (diff.toImport.length > 0) {
          pushToast(
            `Sincronização automática (${wf.name}): ${diff.toImport.length} novo(s) arquivo(s) importado(s).`,
            'info'
          );
        }
      } finally {
        scanningFolderIdsRef.current.delete(folderId);
      }
    },
    [importFiles, pushToast]
  );

  // Automatic non-prompting incremental sync on startup (after library load), window focus, and tab return
  useEffect(() => {
    if (libraryLoading) return;
    let nativeSyncInFlight = false;
    let lastNativeSyncAttemptMs = 0;

    const runNativeAndroidAutoScan = async () => {
      if (nativeSyncInFlight || Date.now() - lastNativeSyncAttemptMs < 60_000) return;
      const caps = getPlatformCapabilities();
      if (caps.platform !== 'android-capacitor' || !caps.hasMediaStoreBridge) return;
      nativeSyncInFlight = true;
      lastNativeSyncAttemptMs = Date.now();
      const syncFlagKey = 'nexus_last_mediastore_sync_sec';
      const nowSec = Math.floor(Date.now() / 1000);
      const lastSyncSec = Number(localStorage.getItem(syncFlagKey) || '0') || 0;
      const androidProvider = new AndroidFileProvider();

      try {
        let entries: Array<{
          uri: string;
          displayName: string;
          relativePath?: string;
          mimeType?: string;
          sizeBytes: number;
          dateModifiedSec?: number;
        }> = [];

        if (lastSyncSec > 0) {
          const delta = await androidProvider.syncMediaStoreIncremental(lastSyncSec);
          entries = delta.addedOrModified;
        } else {
          const full = await androidProvider.scanDeviceMediaLibrary();
          entries = [...full.tracks, ...full.videos, ...full.images];
        }

        if (entries.length > 0) {
          const materializedFiles: File[] = [];
          const relPaths: string[] = [];
          for (const entry of entries) {
            const file = await materializeNativeUriAsFile(
              entry.uri,
              entry.displayName,
              entry.mimeType,
              (entry.dateModifiedSec ?? 0) * 1000 || Date.now()
            );
            if (!file) continue;
            materializedFiles.push(file);
            relPaths.push(entry.relativePath || entry.displayName);
          }
          if (materializedFiles.length > 0) {
            await importFiles(materializedFiles, 'folder', 'auto', undefined, relPaths);
          }
        }
        localStorage.setItem(syncFlagKey, String(nowSec));
      } catch {
        // Silent best-effort sync; user can still pick folders manually
      } finally {
        nativeSyncInFlight = false;
      }
    };

    const runAutoSync = () => {
      const now = Date.now();
      for (const wf of watchedFoldersRef.current) {
        if (wf.paused || !wf.autoImport || wf.permissionStatus !== 'granted') continue;
        const lastCheck = lastAutoSyncMsRef.current.get(wf.id) ?? 0;
        if (now - lastCheck < 30_000) continue;
        void rescanWatchedFolder(wf.id, false, true);
      }
      void runNativeAndroidAutoScan();
    };
    const startupTimer = window.setTimeout(runAutoSync, 900);
    const onFocus = () => runAutoSync();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') runAutoSync();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(startupTimer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [importFiles, libraryLoading, rescanWatchedFolder]);

  const continueFolderScan = useCallback(async () => {
    const cursor = lastScanSummary?.continuationCursor;
    if (!cursor) return;

    const minSizeBytes = (settingsRef.current.scanMinSizeKb || 0) * 1024;
    const scan = await scanDirectoryHandleBatched(cursor.dirHandle, {
      batchLimit: 3000,
      startIndex: cursor.offset,
      minSizeBytes,
      ignoredExtensions: settingsRef.current.autoImportRules.ignoredExtensions,
    });

    const rootFolder = folders.find((f) => f.name === cursor.folderName);
    setLastScanSummary({
      folderName: cursor.folderName,
      totalDiscovered: scan.totalDiscovered,
      scannedInBatch: scan.collected.length,
      skippedCount: scan.skippedCount,
      unreadableCount: scan.unreadableCount,
      truncated: scan.truncated,
      continuationCursor: scan.truncated
        ? { ...cursor, offset: cursor.offset + scan.collected.length }
        : undefined,
    });

    await importFiles(
      scan.collected.map((c) => c.file),
      'folder',
      'auto',
      rootFolder?.id,
      scan.collected.map((c) => c.relativePath)
    );
  }, [folders, importFiles, lastScanSummary]);

  const toggleWatchedFolderAuto = useCallback((folderId: string) => {
    setWatchedFolders((prev) => {
      const next = prev.map((f) => (f.id === folderId ? { ...f, autoImport: !f.autoImport } : f));
      storageDb.saveWatchedFolders(next);
      return next;
    });
  }, []);

  const toggleWatchedFolderPaused = useCallback((folderId: string) => {
    setWatchedFolders((prev) => {
      const next = prev.map((f) => (f.id === folderId ? { ...f, paused: !f.paused } : f));
      storageDb.saveWatchedFolders(next);
      return next;
    });
  }, []);

  const removeWatchedFolder = useCallback((folderId: string) => {
    const target = watchedFolders.find((f) => f.id === folderId);
    if (target?.handleKey) void storageDb.deleteDirectoryHandle(target.handleKey);
    setWatchedFolders((prev) => {
      const next = prev.filter((f) => f.id !== folderId);
      storageDb.saveWatchedFolders(next);
      return next;
    });
    pushToast('Vínculo da pasta removido do NEXUS MEDIA (arquivos locais preservados no dispositivo).', 'info');
  }, [pushToast, watchedFolders]);


  const createPlaylist = useCallback(
    async (name: string, description = '', smartRules?: SmartPlaylistRules): Promise<Playlist> => {
      const pl: Playlist = {
        id: `pl-${Date.now()}`,
        name: name.trim() || 'Nova Playlist',
        description,
        favorite: false,
        trackIds: [],
        smartRules,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setPlaylists((prev) => [pl, ...prev]);
      await storageDb.savePlaylist(pl);
      pushToast(
        smartRules ? `Playlist inteligente "${pl.name}" criada.` : `Playlist "${pl.name}" criada.`,
        'success'
      );
      logActivity('Playlist criada', pl.name, 'success');
      return pl;
    },
    [logActivity, pushToast]
  );

  const renamePlaylist = useCallback(
    async (id: string, name: string) => {
      const clean = name.trim();
      if (!clean) return;
      let updatedTarget: Playlist | undefined;
      setPlaylists((prev) =>
        prev.map((p) => {
          if (p.id === id) {
            updatedTarget = { ...p, name: clean, updatedAt: Date.now() };
            return updatedTarget;
          }
          return p;
        })
      );
      if (updatedTarget) {
        await storageDb.savePlaylist(updatedTarget);
        pushToast(`Playlist renomeada para "${clean}".`, 'success');
      }
    },
    [pushToast]
  );

  const updatePlaylistDetails = useCallback(
    async (
      id: string,
      patch: Partial<Pick<Playlist, 'name' | 'description' | 'favorite' | 'coverUrl' | 'smartRules'>>
    ) => {
      let updatedTarget: Playlist | undefined;
      setPlaylists((prev) =>
        prev.map((p) => {
          if (p.id === id) {
            updatedTarget = { ...p, ...patch, updatedAt: Date.now() };
            return updatedTarget;
          }
          return p;
        })
      );
      if (updatedTarget) await storageDb.savePlaylist(updatedTarget);
    },
    []
  );

  const resolvePlaylistTracks = useCallback(
    (playlist: Playlist): MediaItem[] => {
      if (playlist.smartRules) {
        return evaluateSmartPlaylist(playlist.smartRules, library);
      }
      const byId = new Map(library.map((m) => [m.id, m]));
      return playlist.trackIds.map((tid) => byId.get(tid)).filter((m): m is MediaItem => Boolean(m));
    },
    [library]
  );

  const duplicatePlaylist = useCallback(
    async (id: string): Promise<Playlist | null> => {
      const source = playlists.find((p) => p.id === id);
      if (!source) return null;
      const now = Date.now();
      const copy: Playlist = {
        ...source,
        id: `pl-${now}-${Math.random().toString(36).slice(2, 5)}`,
        name: `${source.name} (Cópia)`,
        trackIds: [...source.trackIds],
        createdAt: now,
        updatedAt: now,
      };
      setPlaylists((prev) => [copy, ...prev]);
      await storageDb.savePlaylist(copy);
      pushToast(`Playlist "${copy.name}" duplicada.`, 'success');
      return copy;
    },
    [playlists, pushToast]
  );

  const deletePlaylist = useCallback(
    async (id: string) => {
      setPlaylists((prev) => prev.filter((p) => p.id !== id));
      await storageDb.deletePlaylist(id);
      pushToast('Playlist excluída.', 'info');
    },
    [pushToast]
  );

  const addTrackToPlaylist = useCallback(
    async (playlistId: string, mediaId: string) => {
      let updatedTarget: Playlist | undefined;
      setPlaylists((prev) =>
        prev.map((p) => {
          if (p.id === playlistId && !p.trackIds.includes(mediaId)) {
            updatedTarget = { ...p, trackIds: [...p.trackIds, mediaId], updatedAt: Date.now() };
            return updatedTarget;
          }
          return p;
        })
      );
      if (updatedTarget) {
        await storageDb.savePlaylist(updatedTarget);
        pushToast(`Adicionado à playlist "${updatedTarget.name}".`, 'success');
      }
    },
    [pushToast]
  );

  const addTracksToPlaylist = useCallback(
    async (playlistId: string, mediaIds: string[]) => {
      if (mediaIds.length === 0) return;
      let updatedTarget: Playlist | undefined;
      setPlaylists((prev) =>
        prev.map((p) => {
          if (p.id === playlistId) {
            const merged = Array.from(new Set([...p.trackIds, ...mediaIds]));
            updatedTarget = { ...p, trackIds: merged, updatedAt: Date.now() };
            return updatedTarget;
          }
          return p;
        })
      );
      if (updatedTarget) {
        await storageDb.savePlaylist(updatedTarget);
        pushToast(`${mediaIds.length} música(s) adicionada(s) à playlist "${updatedTarget.name}".`, 'success');
      }
    },
    [pushToast]
  );

  const removeTrackFromPlaylist = useCallback(async (playlistId: string, mediaId: string) => {
    let updatedTarget: Playlist | undefined;
    setPlaylists((prev) =>
      prev.map((p) => {
        if (p.id === playlistId) {
          updatedTarget = { ...p, trackIds: p.trackIds.filter((id) => id !== mediaId), updatedAt: Date.now() };
          return updatedTarget;
        }
        return p;
      })
    );
    if (updatedTarget) await storageDb.savePlaylist(updatedTarget);
  }, []);

  const reorderPlaylistTracks = useCallback(async (playlistId: string, fromIdx: number, toIdx: number) => {
    let updatedTarget: Playlist | undefined;
    setPlaylists((prev) =>
      prev.map((p) => {
        if (p.id === playlistId) {
          const copy = [...p.trackIds];
          const [moved] = copy.splice(fromIdx, 1);
          if (!moved) return p;
          copy.splice(toIdx, 0, moved);
          updatedTarget = { ...p, trackIds: copy, updatedAt: Date.now() };
          return updatedTarget;
        }
        return p;
      })
    );
    if (updatedTarget) await storageDb.savePlaylist(updatedTarget);
  }, []);

  const importM3UPlaylist = useCallback(
    async (file: File) => {
      if (file.size > MAX_TEXT_READ_BYTES) {
        pushToast('Arquivo de playlist excede o limite seguro de 2 MB.', 'error');
        return;
      }
      const text = await file.text();
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#'));
      const matchedIds: string[] = [];
      for (const line of lines) {
        const normLine = line.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
        const exactFileName = (normLine.split('/').pop() ?? '').toLowerCase();
        const fileBase = normalizeSearchText(exactFileName.replace(/\.[^/.]+$/, ''));
        if (!fileBase) continue;
        const found =
          libraryRef.current.find(
            (m) => m.relativePath && m.relativePath.replace(/\\/g, '/').toLowerCase().endsWith(normLine)
          ) ||
          libraryRef.current.find((m) => {
            const relBase = m.relativePath?.replace(/\\/g, '/').split('/').pop()?.toLowerCase();
            return relBase && relBase === exactFileName;
          }) ||
          libraryRef.current.find((m) => {
            const normTitle = normalizeSearchText(m.title);
            return normTitle === fileBase || normTitle.includes(fileBase) || fileBase.includes(normTitle);
          });
        if (found) matchedIds.push(found.id);
      }
      const pl: Playlist = {
        id: `pl-${Date.now()}`,
        name: file.name.replace(/\.[^/.]+$/, ''),
        description: `Importada de ${file.name} (${matchedIds.length} faixas correspondentes na biblioteca)`,
        favorite: false,
        trackIds: matchedIds,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setPlaylists((prev) => [pl, ...prev]);
      await storageDb.savePlaylist(pl);
      pushToast(`Playlist "${pl.name}" importada com ${matchedIds.length} faixa(s).`, 'success');
      logActivity('Playlist M3U importada', pl.name, 'success');
    },
    [logActivity, pushToast]
  );

  const restoreFromBackupBundle = useCallback(
    async (bundle: NexusBackupBundle, mode: BackupConflictMode) => {
      const res = await storageDb.restoreBackup(bundle, mode);
      const [items, pls, flds, cols, hist] = await Promise.all([
        storageDb.getAllMedia(),
        storageDb.getAllPlaylists(),
        storageDb.getAllFolders(),
        storageDb.getAllCollections(),
        storageDb.getAllHistory(),
      ]);
      setLibrary(items);
      setPlaylists(pls);
      setFolders(flds);
      setCollections(cols);
      setHistory(hist);
      setThemeState(storageDb.getTheme());
      setAppearance(storageDb.getAppearance());
      setBlueOceanConfig(storageDb.getBlueOceanConfig());
      setCustomThemes(storageDb.getCustomThemes());
      setSettings(storageDb.getSettings());
      setEq(storageDb.getEqState());
      setWatchedFolders(storageDb.getWatchedFolders());
      await refreshStorageStats();
      pushToast(
        `Backup restaurado: ${res.restoredMedia} mídia(s) e ${res.restoredFiles} arquivo(s).`,
        'success'
      );
      logActivity('Backup restaurado', `${res.restoredMedia} itens (${mode})`, 'success');
    },
    [logActivity, pushToast, refreshStorageStats]
  );

  const clearHistory = useCallback(async () => {
    setHistory([]);
    await storageDb.clearHistory();
    pushToast('Histórico limpo localmente.', 'info');
  }, [pushToast]);

  const clearAllLocalData = useCallback(async () => {
    audioEngine.stop();
    setIsPlaying(false);
    setCurrentMediaId(null);
    setQueueIds([]);
    setCurrentTime(0);
    setDuration(0);
    await storageDb.clearAllLocalData();
    setLibrary([]);
    setPlaylists([]);
    setFolders([]);
    setCollections([]);
    setHistory([]);
    setDownloads([]);
    setAutoImportHistory([]);
    setActivities([]);
    setWatchedFolders([]);
    setSearchHistory([]);
    await refreshStorageStats();
    pushToast('Todos os dados locais da biblioteca foram removidos.', 'info');
  }, [pushToast, refreshStorageStats]);

  const clearActivities = useCallback(() => setActivities([]), []);
  const openExpandedPlayer = useCallback(() => setExpandedPlayerOpen(true), []);
  const closeExpandedPlayer = useCallback(() => setExpandedPlayerOpen(false), []);
  const openVideoModal = useCallback((item: MediaItem) => setActiveVideoModalItem(item), []);
  const closeVideoModal = useCallback(() => setActiveVideoModalItem(null), []);
  const openPreviewModal = useCallback((item: MediaItem) => setPreviewItem(item), []);
  const closePreviewModal = useCallback(() => setPreviewItem(null), []);
  const requestConfirm = useCallback((state: ConfirmDialogState) => setConfirmState(state), []);
  const openCommandPalette = useCallback(() => setCommandPaletteOpen(true), []);
  const closeCommandPalette = useCallback(() => setCommandPaletteOpen(false), []);
  const openShortcutsModal = useCallback(() => setShortcutsModalOpen(true), []);
  const closeShortcutsModal = useCallback(() => setShortcutsModalOpen(false), []);
  const dismissFirstImportCelebration = useCallback(() => setFirstImportCelebration(null), []);

  const playbackTimeValue = useMemo<PlaybackTimeContextValue>(
    () => ({ currentTime, duration }),
    [currentTime, duration]
  );

  const value = useMemo<NexusContextValue>(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      appearance,
      updateAppearance,
      resetAppearance,
      blueOceanConfig,
      updateBlueOceanConfig,
      resetBlueOceanConfig,
      customThemes,
      saveCustomTheme,
      updateCustomTheme,
      duplicateCustomTheme,
      deleteCustomTheme,
      exportThemesJson,
      importThemesJson,
      resolvedTheme,
      addContentModalOpen,
      addContentInitialTab,
      openAddContentModal,
      closeAddContentModal,
      commandPaletteOpen,
      openCommandPalette,
      closeCommandPalette,
      shortcutsModalOpen,
      openShortcutsModal,
      closeShortcutsModal,
      firstImportCelebration,
      dismissFirstImportCelebration,
      activeSection,
      setActiveSection,
      musicSubTab,
      setMusicSubTab,
      searchQuery,
      setSearchQuery,
      searchHistory,
      recordSearchQuery,
      clearSearchHistory,
      sidebarCollapsed: settings.sidebarCollapsed,
      setSidebarCollapsed,
      library,
      libraryLoading,
      playlists,
      folders,
      collections,
      history,
      downloads,
      autoImportHistory,
      clearAutoImportHistory,
      activities,
      clearActivities,
      watchedFolders,
      lastScanSummary,
      continueFolderScan,
      revalidateWatchedFolders,
      settings,
      updateSettings,
      eq,
      ...eqActions,
      sleepTimer,
      startSleepTimer,
      cancelSleepTimer,
      abLoop,
      setAbLoopStart,
      setAbLoopEnd,
      clearAbLoop,
      toggleAbLoop,
      currentMedia,
      queue,
      isPlaying,
      volume,
      muted,
      shuffle,
      repeat,
      expandedPlayerOpen,
      openExpandedPlayer,
      closeExpandedPlayer,
      playItem: (item, cq, ucf, opts) => playItem(item, cq, ucf, opts),
      triggerWakeFadeIn,
      togglePlay,
      stopPlayback,
      nextTrack: () => nextTrack(false),
      prevTrack,
      seekTo,
      setVolume,
      toggleMute,
      toggleShuffle,
      cycleRepeat,
      addToQueue,
      playNextInQueue,
      clearQueue,
      removeFromQueue,
      reorderQueue,
      toggleFavorite,
      toggleHiddenMedia,
      toggleHiddenFolder,
      updateMediaMetadata,
      reprocessLibraryMetadata,
      updateVideoPosition,
      removeMediaFromLibrary,
      removeMediaBatch,
      createFolder,
      renameFolder,
      deleteFolder,
      moveMediaToFolder,
      createCollection,
      deleteCollection,
      addItemsToCollection,
      removeItemFromCollection,
      importFiles,
      importConvertedFile,
      downloadFromUrl,
      pauseDownload,
      resumeDownload,
      cancelDownload,
      retryDownload,
      resolveDuplicate,
      confirmInboxImport,
      dismissDownloadItem,
      clearCompletedDownloads,
      pickAndScanFolder,
      rescanWatchedFolder,
      toggleWatchedFolderAuto,
      toggleWatchedFolderPaused,
      removeWatchedFolder,
      createPlaylist,
      renamePlaylist,
      duplicatePlaylist,
      updatePlaylistDetails,
      resolvePlaylistTracks,
      deletePlaylist,
      addTrackToPlaylist,
      addTracksToPlaylist,
      removeTrackFromPlaylist,
      reorderPlaylistTracks,
      importM3UPlaylist,
      clearHistory,
      clearAllLocalData,
      activeVideoModalItem,
      openVideoModal,
      closeVideoModal,
      floatingVideoItem,
      openFloatingVideo: (item: MediaItem, startTimeSec = 0) => setFloatingVideoItem({ item, startTimeSec }),
      closeFloatingVideo: () => setFloatingVideoItem(null),
      quickRingtoneItem,
      openQuickRingtone: (item: MediaItem) => setQuickRingtoneItem(item),
      closeQuickRingtone: () => setQuickRingtoneItem(null),
      vaultUnlocked,
      setVaultUnlocked,
      previewItem,
      openPreviewModal,
      closePreviewModal,
      storageStats,
      refreshStorageStats,
      requestPersistentStorage,
      restoreFromBackupBundle,
      importBatchProgress,
      pauseImportBatch,
      resumeImportBatch,
      cancelImportBatch,
      interruptedImportCheckpoint,
      dismissInterruptedImportCheckpoint,
      populateDemoLibrary,
      clearDemoLibrary,
      toasts,
      pushToast,
      dismissToast,
      getBlobForMedia,
      requestConfirm,
      registerBackHandler: (id, handler) => {
        backHandlersRef.current = [...backHandlersRef.current.filter((h) => h.id !== id), { id, handler }];
        return () => {
          backHandlersRef.current = backHandlersRef.current.filter((h) => h.id !== id);
        };
      },
      dispatchBackAction: () => {
        if (confirmStateRef.current) {
          setConfirmState(null);
          return true;
        }
        for (let i = backHandlersRef.current.length - 1; i >= 0; i--) {
          if (backHandlersRef.current[i].handler()) {
            return true;
          }
        }
        return false;
      },
    }),
    [
      theme,
      setTheme,
      toggleTheme,
      appearance,
      updateAppearance,
      resetAppearance,
      blueOceanConfig,
      updateBlueOceanConfig,
      resetBlueOceanConfig,
      customThemes,
      saveCustomTheme,
      updateCustomTheme,
      duplicateCustomTheme,
      deleteCustomTheme,
      exportThemesJson,
      importThemesJson,
      resolvedTheme,
      addContentModalOpen,
      addContentInitialTab,
      openAddContentModal,
      closeAddContentModal,
      commandPaletteOpen,
      openCommandPalette,
      closeCommandPalette,
      shortcutsModalOpen,
      openShortcutsModal,
      closeShortcutsModal,
      firstImportCelebration,
      dismissFirstImportCelebration,
      activeSection,
      setActiveSection,
      musicSubTab,
      searchQuery,
      searchHistory,
      recordSearchQuery,
      clearSearchHistory,
      settings,
      setSidebarCollapsed,
      library,
      libraryLoading,
      playlists,
      folders,
      collections,
      history,
      downloads,
      autoImportHistory,
      clearAutoImportHistory,
      activities,
      clearActivities,
      watchedFolders,
      lastScanSummary,
      continueFolderScan,
      revalidateWatchedFolders,
      updateSettings,
      eq,
      eqActions,
      sleepTimer,
      startSleepTimer,
      cancelSleepTimer,
      abLoop,
      setAbLoopStart,
      setAbLoopEnd,
      clearAbLoop,
      toggleAbLoop,
      currentMedia,
      queue,
      isPlaying,
      volume,
      muted,
      shuffle,
      repeat,
      expandedPlayerOpen,
      openExpandedPlayer,
      closeExpandedPlayer,
      playItem,
      triggerWakeFadeIn,
      togglePlay,
      stopPlayback,
      nextTrack,
      prevTrack,
      seekTo,
      setVolume,
      toggleMute,
      toggleShuffle,
      cycleRepeat,
      addToQueue,
      playNextInQueue,
      clearQueue,
      removeFromQueue,
      reorderQueue,
      toggleFavorite,
      toggleHiddenMedia,
      toggleHiddenFolder,
      updateMediaMetadata,
      reprocessLibraryMetadata,
      updateVideoPosition,
      removeMediaFromLibrary,
      removeMediaBatch,
      createFolder,
      renameFolder,
      deleteFolder,
      moveMediaToFolder,
      createCollection,
      deleteCollection,
      addItemsToCollection,
      removeItemFromCollection,
      importFiles,
      importConvertedFile,
      downloadFromUrl,
      pauseDownload,
      resumeDownload,
      cancelDownload,
      retryDownload,
      resolveDuplicate,
      confirmInboxImport,
      dismissDownloadItem,
      clearCompletedDownloads,
      pickAndScanFolder,
      rescanWatchedFolder,
      toggleWatchedFolderAuto,
      toggleWatchedFolderPaused,
      removeWatchedFolder,
      createPlaylist,
      renamePlaylist,
      duplicatePlaylist,
      updatePlaylistDetails,
      resolvePlaylistTracks,
      deletePlaylist,
      addTrackToPlaylist,
      addTracksToPlaylist,
      removeTrackFromPlaylist,
      reorderPlaylistTracks,
      importM3UPlaylist,
      clearHistory,
      clearAllLocalData,
      activeVideoModalItem,
      openVideoModal,
      closeVideoModal,
      floatingVideoItem,
      quickRingtoneItem,
      vaultUnlocked,
      previewItem,
      openPreviewModal,
      closePreviewModal,
      storageStats,
      refreshStorageStats,
      requestPersistentStorage,
      restoreFromBackupBundle,
      importBatchProgress,
      pauseImportBatch,
      resumeImportBatch,
      cancelImportBatch,
      interruptedImportCheckpoint,
      dismissInterruptedImportCheckpoint,
      populateDemoLibrary,
      clearDemoLibrary,
      toasts,
      pushToast,
      dismissToast,
      getBlobForMedia,
      requestConfirm,
    ]
  );

  return (
    <NexusContext.Provider value={value}>
      <PlaybackTimeContext.Provider value={playbackTimeValue}>
        {children}
        <ConfirmDialog dialog={confirmState} onClose={() => setConfirmState(null)} />
      </PlaybackTimeContext.Provider>
    </NexusContext.Provider>
  );
};

export function useNexus(): NexusContextValue {
  const ctx = useContext(NexusContext);
  if (!ctx) throw new Error('useNexus must be used within NexusProvider');
  return ctx;
}

export function usePlaybackTime(): PlaybackTimeContextValue {
  return useContext(PlaybackTimeContext);
}
