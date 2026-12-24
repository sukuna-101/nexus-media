export type PresetThemeId =
  | 'dark-romance'
  | 'johan-liebert'
  | 'blue-oceano'
  | 'midnight-black'
  | 'crimson-neon'
  | 'obsidian'
  | 'purple-night'
  | 'ocean-blue'
  | 'emerald'
  | 'rose-gold'
  | 'ivory-light'
  | 'aurora'
  | 'dune'
  | 'floresta'
  | 'cassette-1984';

export type AutoThemeStrategy = 'system' | 'schedule';

export type ThemeId = PresetThemeId | 'auto' | (string & {});

export type ThemeBorderRadius = 'sharp' | 'rounded' | 'pill';
export type ThemeCardStyle = 'bordered' | 'elevated' | 'glass';
export type ThemePlayerStyle = 'classic' | 'modern' | 'minimal';
export type ThemeLibraryBackdrop = 'solid' | 'gradient' | 'subtle-art';
export type ThemeFontProfile = 'editorial' | 'modern' | 'technical';

export interface BlueOceanConfig {
  showArtwork: boolean;
  artworkVariant: 'hollow-purple' | 'lightning';
  predominance: 'blue' | 'purple';
  effectIntensity: number; // 0..100
  brightness: number; // 60..130
  animationsEnabled: boolean;
  customAccent?: string;
}

export interface AppearanceConfig {
  primaryOverride?: string;
  secondaryOverride?: string;
  accentOverride?: string;
  glowIntensity: number; // 0..100
  useGradients: boolean;
  glassOpacity: number; // 60..98
  borderRadius: ThemeBorderRadius;
  cardStyle: ThemeCardStyle;
  playerStyle: ThemePlayerStyle;
  libraryBackdrop: ThemeLibraryBackdrop;
  fontProfile?: ThemeFontProfile;
  fontScale?: number; // 0.9 .. 1.15
}

export interface CustomThemeDefinition {
  id: string;
  name: string;
  description?: string;
  baseMode: 'dark' | 'light';
  bg: string;
  surface: string;
  surfaceElevated: string;
  accent: string;
  accentBright: string;
  accentDeep: string;
  text?: string;
  appearance?: Partial<AppearanceConfig>;
  createdAt: number;
  updatedAt: number;
}

export type NavSection =
  | 'inicio'
  | 'musicas'
  | 'videos'
  | 'albuns'
  | 'artistas'
  | 'playlists'
  | 'galeria'
  | 'documentos'
  | 'favoritos'
  | 'recentes'
  | 'historico'
  | 'media-hub'
  | 'audio-lab'
  | 'conversor'
  | 'transferencia'
  | 'memorias'
  | 'tokenizer'
  | 'download-center'
  | 'configuracoes';

export type MusicSubTab =
  | 'para-voce'
  | 'faixas'
  | 'playlists'
  | 'pastas'
  | 'albuns'
  | 'artistas'
  | 'generos';

export type MediaCategory = 'music' | 'video' | 'image' | 'document' | 'archive' | 'other';

export type ImportMode = 'auto' | 'review' | 'manual' | 'inbox-only';

export type DownloadTargetMode = 'library' | 'downloads-only';

export type DuplicatePolicy = 'ignore' | 'replace' | 'keep-both';

export type RepeatMode = 'off' | 'all' | 'one';

export type EqBandMode = 10 | 15 | 31;

export type VisualizerMode =
  | 'spectrum'
  | 'bars'
  | 'waveform'
  | 'circular'
  | 'minimal'
  | 'particles'
  | 'neon'
  | 'frequency-rings'
  | 'dynamic-waves';

export type AudioProfileId = 'custom' | 'headphones' | 'speakers' | 'laptop' | 'bluetooth';

export interface MediaTechnicalInfo {
  codec?: string;
  format: string;
  bitrate?: string;
  sampleRate?: number;
  channels?: number;
  resolution?: string;
  signatureDetected?: string;
}

export interface MediaFolder {
  id: string;
  name: string;
  description?: string;
  parentId?: string;
  relativePath?: string;
  hidden?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface NexusCollection {
  id: string;
  name: string;
  description?: string;
  itemIds: string[];
  accentColor?: string;
  createdAt: number;
  updatedAt: number;
}

export interface MediaItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumArtist?: string;
  genre?: string;
  year?: number;
  trackNumber?: number;
  discNumber?: number;
  comment?: string;
  fileLastModified?: number;
  folderId?: string;
  relativePath?: string;
  category: MediaCategory;
  format: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  coverUrl?: string;
  coverSource?: 'embedded' | 'custom' | 'folder-cover' | 'folder-image' | 'album-sibling' | 'cover-art-archive';
  coverLockedByUser?: boolean;
  metadataStatus?: 'complete' | 'partial' | 'timed-out';
  blobId?: string;
  synthSeed?: number;
  isSeed?: boolean;
  unavailable?: boolean;
  hidden?: boolean;
  favorite: boolean;
  playCount: number;
  lastPositionSec: number;
  addedAt: number;
  lastPlayedAt?: number;
  sha256?: string;
  source: 'library' | 'upload' | 'drop' | 'folder' | 'share-target' | 'url' | 'converter' | 'transfer';
  compatibility: 'native' | 'limited' | 'unsupported';
  compatibilityNote?: string;
  technical: MediaTechnicalInfo;
  textPreview?: string;
  lyrics?: string;
  lyricsSource?: 'embedded' | 'lrc-file' | 'lrclib' | 'manual' | 'ai';
  lyricsOffsetSec?: number;
  linkedMvMediaId?: string;
  attachedDocumentIds?: string[];
  thumbnailUrl?: string;
  metadataInferred?: boolean;
}

export interface SmartPlaylistRules {
  favoriteOnly?: boolean;
  recentAddedDays?: number;
  minPlayCount?: number;
  neverPlayedOnly?: boolean;
  hasLyricsOnly?: boolean;
  genre?: string;
  artist?: string;
  minDurationSec?: number;
  sortBy?: 'recent' | 'most-played' | 'title' | 'duration';
  limit?: number;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  coverUrl?: string;
  favorite?: boolean;
  trackIds: string[];
  smartRules?: SmartPlaylistRules;
  createdAt: number;
  updatedAt: number;
}

export interface HistoryEntry {
  id: string;
  mediaId: string;
  title: string;
  artist: string;
  category: MediaCategory;
  playedAt: number;
  durationListenedSec: number;
  isSeed?: boolean;
}

export type DownloadStatus =
  | 'waiting'
  | 'preparing'
  | 'downloading'
  | 'paused'
  | 'processing'
  | 'duplicate'
  | 'inbox'
  | 'downloads-only'
  | 'completed'
  | 'error'
  | 'cancelled';

export type DuplicateReason =
  | 'identical'
  | 'same-content-renamed'
  | 'same-name-different-content'
  | 'possible-duplicate';

export interface DuplicateCandidate {
  existingId: string;
  existingTitle: string;
  reason: DuplicateReason;
}

export interface DownloadQueueItem {
  id: string;
  fileName: string;
  relativePath?: string;
  format: string;
  mimeType: string;
  sizeBytes: number;
  bytesLoaded?: number;
  speedBytesPerSec?: number;
  etaSec?: number;
  sourceUrl?: string;
  suggestedCategory: MediaCategory;
  chosenCategory: MediaCategory;
  targetFolderId?: string;
  downloadTarget?: DownloadTargetMode;
  downloadBlobId?: string;
  rangeSupported?: boolean;
  receivedAt: number;
  source: 'upload' | 'drop' | 'folder' | 'share-target' | 'file-handler' | 'url' | 'converter' | 'transfer';
  status: DownloadStatus;
  progress: number;
  sha256?: string;
  errorMessage?: string;
  duplicateOf?: DuplicateCandidate;
  mediaId?: string;
  tempBlob?: Blob;
  previewUrl?: string;
}

export interface AutoImportLogEntry {
  id: string;
  fileName: string;
  category: MediaCategory;
  source: string;
  status: 'imported' | 'skipped-filter' | 'duplicate-ignored' | 'duplicate-replaced' | 'pending-confirm';
  detail?: string;
  timestamp: number;
}

export interface ActivityEntry {
  id: string;
  title: string;
  detail: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  timestamp: number;
}

export interface EqPreset {
  id: string;
  name: string;
  gains: number[]; // 10 bands in dB (-12 to +12)
  preamp: number; // -12 to +12
}

export interface EqState {
  enabled: boolean;
  bypassAB: boolean;
  eqBandMode: EqBandMode;
  presetId: string;
  bands: number[]; // 10 bands base: 60..16k
  bands15?: number[];
  bands31?: number[];
  preampDb: number;
  bassBoost: boolean;
  visualizerEnabled: boolean;
  loudness: boolean;
  limiterEnabled: boolean;
  visualizerMode: VisualizerMode;
  visualizerSensitivity: number; // 0.5 to 2.0
  visualizerBatterySaver: boolean;
  stereoBalance: number; // -1 (L) to +1 (R)
  monoAudio: boolean;
  compressorEnabled: boolean;
  reverbLevel: number; // 0 to 0.8
  audioProfile: AudioProfileId;
  customPresets: EqPreset[];
  autoPreamp?: boolean;
  perTrackPresets?: Record<string, string>;
  perAlbumPresets?: Record<string, string>;
  themePresetLinks?: Record<string, string>;
}

export interface SubtitleCue {
  id: number;
  startSec: number;
  endSec: number;
  text: string;
}

export interface LyricLine {
  id: number;
  timeSec: number | null;
  text: string;
}

export type SleepTimerMode = 'off' | 'minutes' | 'end-of-track' | 'end-of-playlist' | 'end-of-album';

export interface SleepTimerState {
  mode: SleepTimerMode;
  remainingSec: number;
  fadeOut: boolean;
  pausePlayback: boolean;
}

export interface WatchedFolderInfo {
  id: string;
  name: string;
  autoImport: boolean;
  paused?: boolean;
  ignoredExtensions: string[];
  lastScannedAt: number;
  fileCount: number;
  totalBytes?: number;
  permissionStatus?: 'granted' | 'prompt' | 'unavailable';
  scanTruncated?: boolean;
  skippedCount?: number;
  foundCount?: number;
  newCount?: number;
  ignoredCount?: number;
  incompatibleCount?: number;
  duplicateCount?: number;
  removedCount?: number;
  lastSyncError?: string;
  handleKey?: string;
}

export interface HomeSectionsConfig {
  stats: boolean;
  recommendations: boolean;
  mediaHub: boolean;
  quickLibrary: boolean;
  appearance: boolean;
  collections: boolean;
  memories: boolean;
}

export interface DiagnosticLogEntry {
  id: string;
  level: 'info' | 'warn' | 'error';
  scope: string;
  message: string;
  timestamp: number;
}

export interface AutoImportRulesConfig {
  ignoredExtensions: string[];
  largeFileWarnMb: number;
  duplicatePolicy: DuplicatePolicy;
}

export interface AppSettings {
  language: 'pt-BR' | 'en-US';
  startSection: NavSection;
  density: 'compact' | 'comfortable';
  animationsEnabled: boolean;
  resumeOnStartup: boolean;
  minimizeToTrayNotice: boolean;
  playbackSpeed: number;
  crossfadeSec: number;
  gaplessPlayback: boolean;
  dynamicCoverColors: boolean;
  gesturesEnabled: boolean;
  doubleTapSeekSec: number;
  wakeLockEnabled: boolean;
  pauseOnHeadphoneDisconnect: boolean;
  lyricsAutoScroll: boolean;
  lyricsKaraokeMode: boolean;
  lyricsFontSize: number;
  subtitleFontSize: number;
  subtitleOffsetSec: number;
  subtitleColor: string;
  subtitleBgOpacity: number;
  subtitlePosition: 'bottom' | 'top';
  importMode: ImportMode;
  downloadTarget: DownloadTargetMode;
  autoImportCategories: MediaCategory[];
  autoImportRules: AutoImportRulesConfig;
  scanMinDurationSec: number;
  scanMinSizeKb: number;
  hiddenFolders: string[];
  notifyOnImport: boolean;
  notifyOnDownload: boolean;
  notifyOnPlayback: boolean;
  autoOrganizeByMetadata: boolean;
  saveHistory: boolean;
  sidebarCollapsed: boolean;
  albumGridScale: 'sm' | 'md' | 'lg';
  homeSections: HomeSectionsConfig;
  homeSectionOrder: (keyof HomeSectionsConfig)[];
  autoDjEnabled?: boolean;
  onboardingDismissed?: boolean;
  firstImportCelebrated?: boolean;
  sidebarToolsExpanded?: boolean;
  autoThemeStrategy?: AutoThemeStrategy;
  onboardingEqChecked?: boolean;
  onboardingThemeChecked?: boolean;
  customStorageQuotaMb?: number;
  uiSoundsEnabled?: boolean;
  lastActiveSection?: NavSection;
  pinnedMemoryIds?: string[];
  libraryViewPrefs?: Record<string, { sortBy: string; sortDir?: 'asc' | 'desc'; columns?: string[] }>;
  preservesPitch?: boolean;
  autoFetchLyricsOnline?: boolean;
  autoFetchCoversOnline?: boolean;
  aiLyricsEnabled?: boolean;
  aiLyricsApiKey?: string;
  aiLyricsEndpoint?: string;
  aiLyricsModel?: string;
  vaultPinHash?: string;
  vaultPinSalt?: string;
  musicOnlyMode?: boolean;
  floatingLyricsEnabled?: boolean;
  autoBackgroundVideoAudio?: boolean;
}

export type ImportBatchStatus =
  | 'idle'
  | 'scanning'
  | 'importing'
  | 'paused'
  | 'completed'
  | 'cancelled'
  | 'error';

export interface ImportBatchProgress {
  active: boolean;
  status: ImportBatchStatus;
  found: number;
  total: number;
  processed: number;
  imported: number;
  duplicates: number;
  ignored: number;
  skipped: number;
  errors: number;
  currentFile: string;
  cancelled: boolean;
  checkpointSavedAt?: number;
}

export interface BackupSelectionOptions {
  includeMedia: boolean;
  includePlaylists: boolean;
  includeFolders: boolean;
  includeCollections: boolean;
  includeHistory: boolean;
  includeSettingsAndEq: boolean;
  includeBinaries: boolean;
  incrementalSinceIso?: string;
}

export type BackupConflictMode = 'merge' | 'overwrite-newer' | 'keep-existing' | 'replace';
