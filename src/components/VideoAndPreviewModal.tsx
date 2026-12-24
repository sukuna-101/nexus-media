import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crop,
  Download,
  FileText,
  FlipHorizontal2,
  FlipVertical2,
  Headphones,
  Info,
  Lock,
  Maximize,
  Minimize2,
  Music,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  Unlock,
  UploadCloud,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { audioEngine } from '../services/audioEngine';
import { createSafeImagePreviewUrl } from '../services/mediaProbe';
import { storageDb } from '../services/storageDb';
import { SubtitleCue } from '../types/media';
import { formatBytes, formatDuration, normalizeSearchText, parseSubtitles, sanitizeFilename } from '../utils/classifier';
import { ParsedExifInfo, parseExifFromBuffer } from '../utils/exifParser';
import { formatLocalizedDate } from '../utils/i18n';
import { generateProceduralWavBlob } from '../utils/sampleAudio';
import { MediaArtwork } from './NeutralCover';
import { VisualizerCanvas } from './VisualizerCanvas';

const PdfReader = React.lazy(() => import('./PdfReader').then((m) => ({ default: m.PdfReader })));

const SUBTITLE_COLORS = ['#FFFFFF', '#FDE047', '#FCA5A5', '#93C5FD'] as const;

function parseCsvRows(text: string): string[][] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, 200);
  return lines.map((line) => {
    const cells: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if ((ch === ',' || ch === ';') && !inQuotes) {
        cells.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells.slice(0, 16);
  });
}

function renderMarkdownSafe(text: string): React.ReactNode[] {
  const lines = text.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let inCode = false;
  let codeLines: string[] = [];

  lines.forEach((rawLine, idx) => {
    const line = rawLine;
    if (line.trim().startsWith('```')) {
      if (inCode) {
        blocks.push(
          <pre
            key={`code-${idx}`}
            className="p-3 rounded-lg border text-xs font-mono-tabular overflow-x-auto my-2"
            style={{ backgroundColor: 'var(--nm-bg)', borderColor: 'var(--nm-border-subtle)' }}
          >
            {codeLines.join('\n')}
          </pre>
        );
        codeLines = [];
        inCode = false;
      } else {
        inCode = true;
      }
      return;
    }

    if (inCode) {
      codeLines.push(line);
      return;
    }

    if (/^###\s+/.test(line)) {
      blocks.push(
        <h4 key={idx} className="text-sm font-bold mt-3 mb-1" style={{ color: 'var(--nm-text)' }}>
          {line.replace(/^###\s+/, '')}
        </h4>
      );
    } else if (/^##\s+/.test(line)) {
      blocks.push(
        <h3 key={idx} className="text-base font-bold mt-3 mb-1" style={{ color: 'var(--nm-text)' }}>
          {line.replace(/^##\s+/, '')}
        </h3>
      );
    } else if (/^#\s+/.test(line)) {
      blocks.push(
        <h2 key={idx} className="font-display text-lg font-bold mt-2 mb-1.5" style={{ color: 'var(--nm-accent-bright)' }}>
          {line.replace(/^#\s+/, '')}
        </h2>
      );
    } else if (/^>\s?/.test(line)) {
      blocks.push(
        <blockquote
          key={idx}
          className="pl-3 border-l-2 italic text-xs my-1.5"
          style={{ borderColor: 'var(--nm-accent-bright)', color: 'var(--nm-text-secondary)' }}
        >
          {line.replace(/^>\s?/, '')}
        </blockquote>
      );
    } else if (/^\s*[-*]\s+/.test(line)) {
      blocks.push(
        <div key={idx} className="flex items-start gap-2 text-xs pl-2 my-0.5">
          <span style={{ color: 'var(--nm-accent-bright)' }}>•</span>
          <span>{line.replace(/^\s*[-*]\s+/, '')}</span>
        </div>
      );
    } else if (/^---+$/.test(line.trim())) {
      blocks.push(<hr key={idx} className="my-2" style={{ borderColor: 'var(--nm-border-subtle)' }} />);
    } else if (!line.trim()) {
      blocks.push(<div key={idx} className="h-2" />);
    } else {
      blocks.push(
        <p key={idx} className="text-xs leading-relaxed">
          {line}
        </p>
      );
    }
  });

  if (inCode && codeLines.length > 0) {
    blocks.push(
      <pre
        key="code-tail"
        className="p-3 rounded-lg border text-xs font-mono-tabular overflow-x-auto my-2"
        style={{ backgroundColor: 'var(--nm-bg)', borderColor: 'var(--nm-border-subtle)' }}
      >
        {codeLines.join('\n')}
      </pre>
    );
  }

  return blocks;
}

export const VideoAndPreviewModal: React.FC = () => {
  const {
    library,
    activeVideoModalItem,
    openVideoModal,
    closeVideoModal,
    openFloatingVideo,
    previewItem,
    openPreviewModal,
    closePreviewModal,
    getBlobForMedia,
    importFiles,
    updateVideoPosition,
    playItem,
    settings,
    updateSettings,
    eq,
    setActiveSection,
    openAddContentModal,
    pushToast,
    registerBackHandler,
  } = useNexus();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const seedAudioRef = useRef<HTMLAudioElement | null>(null);
  const subInputRef = useRef<HTMLInputElement | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [seedAudioUrl, setSeedAudioUrl] = useState<string | null>(null);
  const [cues, setCues] = useState<SubtitleCue[]>([]);
  const [currentTime, setCurrentTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoMuted, setVideoMuted] = useState(false);
  const [videoVolume, setVideoVolume] = useState(0.85);
  const [videoBrightness, setVideoBrightness] = useState(1);
  const [aspectMode, setAspectMode] = useState<'contain' | 'cover' | '16:9' | '4:3'>('contain');
  const [rotationDeg, setRotationDeg] = useState<0 | 90 | 180 | 270>(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [controlsLocked, setControlsLocked] = useState(false);
  const [subtitleStyleOpen, setSubtitleStyleOpen] = useState(false);
  const [showVideoInfo, setShowVideoInfo] = useState(false);
  const [gestureHud, setGestureHud] = useState<string | null>(null);
  const [frameStrip, setFrameStrip] = useState<string[]>([]);
  const [scrubHoverRatio, setScrubHoverRatio] = useState<number | null>(null);
  const [nextVideoCountdown, setNextVideoCountdown] = useState<number | null>(null);

  const [imageZoom, setImageZoom] = useState(1);
  const [slideshowPlaying, setSlideshowPlaying] = useState(false);
  const [kenBurnsEnabled, setKenBurnsEnabled] = useState(true);
  const [kenBurnsTogglePhase, setKenBurnsTogglePhase] = useState(false);
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);
  const [exifInfo, setExifInfo] = useState<ParsedExifInfo | null>(null);
  const [showExifDrawer, setShowExifDrawer] = useState(false);
  const [imageEditorOpen, setImageEditorOpen] = useState(false);
  const [editRotDeg, setEditRotDeg] = useState<0 | 90 | 180 | 270>(0);
  const [editFlipH, setEditFlipH] = useState(false);
  const [editFlipV, setEditFlipV] = useState(false);
  const [editCropRatio, setEditCropRatio] = useState<'free' | '1:1' | '4:3' | '16:9'>('free');
  const [subRawView, setSubRawView] = useState(false);
  const touchSwipeXRef = useRef<number | null>(null);

  const gestureRef = useRef<{
    startX: number;
    startY: number;
    side: 'left' | 'right';
    startVal: number;
    dragging: boolean;
    longPressTimer: number | null;
    longPressActive: boolean;
    lastTapAt: number;
    lastTapSide: 'left' | 'right';
  }>({
    startX: 0,
    startY: 0,
    side: 'left',
    startVal: 1,
    dragging: false,
    longPressTimer: null,
    longPressActive: false,
    lastTapAt: 0,
    lastTapSide: 'left',
  });

  const videos = useMemo(() => library.filter((m) => m.category === 'video'), [library]);
  const images = useMemo(() => library.filter((m) => m.category === 'image'), [library]);

  const currentVideoIdx = activeVideoModalItem ? videos.findIndex((v) => v.id === activeVideoModalItem.id) : -1;
  const currentImageIdx = previewItem?.category === 'image' ? images.findIndex((i) => i.id === previewItem.id) : -1;

  const linkedAudioTrack = useMemo(() => {
    if (!activeVideoModalItem) return null;
    const explicit = library.find((m) => m.linkedMvMediaId === activeVideoModalItem.id);
    if (explicit) return explicit;
    const baseTitle = normalizeSearchText(activeVideoModalItem.title);
    return library.find((m) => m.category === 'music' && normalizeSearchText(m.title) === baseTitle) ?? null;
  }, [activeVideoModalItem, library]);

  const showHud = useCallback((text: string) => {
    setGestureHud(text);
    window.setTimeout(() => {
      setGestureHud((prev) => (prev === text ? null : prev));
    }, 950);
  }, []);

  const handleCloseVideo = useCallback(() => {
    if (activeVideoModalItem && videoRef.current && videoRef.current.currentTime > 1) {
      void updateVideoPosition(activeVideoModalItem.id, videoRef.current.currentTime);
    }
    setControlsLocked(false);
    setSubtitleStyleOpen(false);
    closeVideoModal();
  }, [activeVideoModalItem, closeVideoModal, updateVideoPosition]);

  useEffect(() => {
    if (!activeVideoModalItem && !previewItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeVideoModalItem) handleCloseVideo();
        else if (previewItem) closePreviewModal();
      } else if (previewItem?.category === 'image' && images.length > 1) {
        if (e.key === 'ArrowRight') {
          openPreviewModal(images[(currentImageIdx + 1) % images.length]);
        } else if (e.key === 'ArrowLeft') {
          openPreviewModal(images[(currentImageIdx - 1 + images.length) % images.length]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const unregister = registerBackHandler('video-or-preview-modal', () => {
      if (activeVideoModalItem) handleCloseVideo();
      else if (previewItem) closePreviewModal();
      return true;
    });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unregister();
    };
  }, [activeVideoModalItem, closePreviewModal, currentImageIdx, handleCloseVideo, images, openPreviewModal, previewItem, registerBackHandler]);

  useEffect(() => {
    let revokedUrl: string | null = null;
    setCurrentTime(0);
    setVideoDuration(0);
    setVideoPlaying(false);
    setCues([]);
    setRotationDeg(0);
    setVideoBrightness(1);
    setFrameStrip([]);
    setScrubHoverRatio(null);
    setNextVideoCountdown(null);

    if (!activeVideoModalItem) {
      setVideoUrl(null);
      setSeedAudioUrl(null);
      return;
    }

    (async () => {
      if (activeVideoModalItem.blobId) {
        const blob = await getBlobForMedia(activeVideoModalItem);
        if (blob) {
          revokedUrl = URL.createObjectURL(blob);
          setVideoUrl(revokedUrl);
          setSeedAudioUrl(null);
          return;
        }
      }
      if (activeVideoModalItem.isSeed) {
        const wavBlob = generateProceduralWavBlob(activeVideoModalItem.synthSeed ?? 0, activeVideoModalItem.durationSec || 24);
        revokedUrl = URL.createObjectURL(wavBlob);
        setVideoUrl(null);
        setSeedAudioUrl(revokedUrl);
        return;
      }
      setVideoUrl(null);
      setSeedAudioUrl(null);
    })();

    return () => {
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [activeVideoModalItem, getBlobForMedia]);

  // Extract & IDB-cache 10-frame thumbnail scrub strip for active video
  useEffect(() => {
    if (!activeVideoModalItem || !videoUrl) return;
    let cancelled = false;
    const stripKey = `vstrip:${activeVideoModalItem.id}`;

    (async () => {
      const cached = await storageDb.getThumbnail(stripKey);
      if (cancelled) return;
      if (Array.isArray(cached) && cached.length > 0) {
        setFrameStrip(cached);
        return;
      }

      const helper = document.createElement('video');
      helper.muted = true;
      helper.preload = 'metadata';
      helper.playsInline = true;
      helper.src = videoUrl;

      await new Promise<void>((resolve) => {
        const done = () => resolve();
        helper.onloadedmetadata = done;
        helper.onerror = done;
      });
      if (cancelled || !Number.isFinite(helper.duration) || helper.duration <= 0.5) return;

      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 72;
      const ctx2d = canvas.getContext('2d');
      if (!ctx2d) return;

      const frames: string[] = [];
      const count = 10;
      for (let i = 0; i < count; i++) {
        if (cancelled) break;
        const targetTime = ((i + 0.5) / count) * helper.duration;
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            resolve();
          };
          const timer = window.setTimeout(finish, 900);
          helper.onseeked = () => {
            window.clearTimeout(timer);
            finish();
          };
          try {
            helper.currentTime = targetTime;
          } catch {
            window.clearTimeout(timer);
            finish();
          }
        });
        if (cancelled) break;
        try {
          ctx2d.drawImage(helper, 0, 0, canvas.width, canvas.height);
          frames.push(canvas.toDataURL('image/jpeg', 0.62));
        } catch {
          // ignore frame draw errors
        }
      }
      helper.removeAttribute('src');
      helper.load();

      if (!cancelled && frames.length > 0) {
        setFrameStrip(frames);
        await storageDb.saveThumbnail(stripKey, frames);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeVideoModalItem, videoUrl]);

  // 5-second cancelable next-video countdown
  useEffect(() => {
    if (nextVideoCountdown === null) return;
    if (nextVideoCountdown <= 0) {
      setNextVideoCountdown(null);
      if (videos.length > 1 && currentVideoIdx >= 0) {
        openVideoModal(videos[(currentVideoIdx + 1) % videos.length]);
      }
      return;
    }
    const timer = window.setTimeout(() => {
      setNextVideoCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [currentVideoIdx, nextVideoCountdown, openVideoModal, videos]);

  useEffect(() => {
    let revoked: string | null = null;
    let active = true;
    setImageZoom(1);
    setExifInfo(null);
    setShowExifDrawer(false);
    setImageEditorOpen(false);
    setEditRotDeg(0);
    setEditFlipH(false);
    setEditFlipV(false);
    setEditCropRatio('free');
    setKenBurnsTogglePhase((p) => !p);

    if (!previewItem) {
      setPreviewObjectUrl(null);
      setSlideshowPlaying(false);
      return;
    }

    if ((previewItem.format === 'PDF' || previewItem.category === 'image') && previewItem.blobId) {
      (async () => {
        const blob = await getBlobForMedia(previewItem);
        if (!active) return;
        if (blob) {
          if (previewItem.category === 'image') {
            try {
              const headSlice = blob.slice(0, Math.min(blob.size, 256 * 1024));
              const buf = await headSlice.arrayBuffer();
              if (active) setExifInfo(parseExifFromBuffer(buf));
            } catch {
              // ignore non-EXIF image
            }
          }
          const safeUrl =
            previewItem.category === 'image'
              ? await createSafeImagePreviewUrl(
                  blob,
                  `${previewItem.title}.${previewItem.format}`,
                  previewItem.mimeType
                )
              : URL.createObjectURL(blob);
          if (!active) {
            URL.revokeObjectURL(safeUrl);
            return;
          }
          revoked = safeUrl;
          setPreviewObjectUrl(safeUrl);
        } else {
          setPreviewObjectUrl(null);
        }
      })();
    } else {
      setPreviewObjectUrl(null);
    }

    return () => {
      active = false;
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [getBlobForMedia, previewItem]);

  useEffect(() => {
    if (!slideshowPlaying || !previewItem || previewItem.category !== 'image' || images.length < 2) return;
    const timer = window.setInterval(() => {
      const next = images[(currentImageIdx + 1) % images.length];
      if (next) openPreviewModal(next);
    }, 3500);
    return () => window.clearInterval(timer);
  }, [currentImageIdx, images, openPreviewModal, previewItem, slideshowPlaying]);

  const renderEditedImageBlob = useCallback(async (): Promise<Blob | null> => {
    const src = previewObjectUrl || previewItem?.coverUrl;
    if (!src) return null;
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const rotated90 = editRotDeg === 90 || editRotDeg === 270;
        const rw = rotated90 ? h : w;
        const rh = rotated90 ? w : h;

        let cropW = rw;
        let cropH = rh;
        if (editCropRatio !== 'free') {
          const [aw, ah] = editCropRatio === '1:1' ? [1, 1] : editCropRatio === '4:3' ? [4, 3] : [16, 9];
          const targetRatio = aw / ah;
          if (rw / rh > targetRatio) {
            cropW = Math.round(rh * targetRatio);
            cropH = rh;
          } else {
            cropW = rw;
            cropH = Math.round(rw / targetRatio);
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, cropW);
        canvas.height = Math.max(1, cropH);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((editRotDeg * Math.PI) / 180);
        ctx.scale(editFlipH ? -1 : 1, editFlipV ? -1 : 1);
        ctx.drawImage(img, -w / 2, -h / 2);
        canvas.toBlob((blob) => resolve(blob), 'image/png', 0.94);
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }, [editCropRatio, editFlipH, editFlipV, editRotDeg, previewItem?.coverUrl, previewObjectUrl]);

  const activeCueText = useMemo(() => {
    const t = currentTime + settings.subtitleOffsetSec;
    return cues.find((c) => t >= c.startSec && t <= c.endSec)?.text ?? '';
  }, [cues, currentTime, settings.subtitleOffsetSec]);

  const handleSubtitleUpload = async (file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      pushToast('Arquivo de legenda muito grande (máx. 2 MB).', 'warning');
      return;
    }
    const text = await file.text();
    const parsed = parseSubtitles(text);
    setCues(parsed);
    pushToast(`${parsed.length} legenda(s) carregada(s) de "${file.name}".`, 'success');
  };

  const toggleVideoPlay = () => {
    if (controlsLocked) return;
    const mediaEl: HTMLMediaElement | null = videoRef.current ?? seedAudioRef.current;
    if (!mediaEl) return;
    if (mediaEl.paused) void mediaEl.play();
    else mediaEl.pause();
  };

  const seekVideoBy = (delta: number) => {
    const mediaEl: HTMLMediaElement | null = videoRef.current ?? seedAudioRef.current;
    if (!mediaEl) return;
    const next = Math.max(0, Math.min(videoDuration || mediaEl.duration || 0, mediaEl.currentTime + delta));
    mediaEl.currentTime = next;
    setCurrentTime(next);
    showHud(delta > 0 ? `+${delta}s` : `${delta}s`);
  };

  const onStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (controlsLocked || !videoUrl || !settings.gesturesEnabled) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    const side: 'left' | 'right' = relX < 0.5 ? 'left' : 'right';

    if (gestureRef.current.longPressTimer) window.clearTimeout(gestureRef.current.longPressTimer);
    gestureRef.current.startX = e.clientX;
    gestureRef.current.startY = e.clientY;
    gestureRef.current.side = side;
    gestureRef.current.startVal = side === 'left' ? videoBrightness : videoVolume;
    gestureRef.current.dragging = false;
    gestureRef.current.longPressActive = false;

    gestureRef.current.longPressTimer = window.setTimeout(() => {
      if (!gestureRef.current.dragging && videoRef.current) {
        gestureRef.current.longPressActive = true;
        videoRef.current.playbackRate = 2;
        setGestureHud('2x Acelerado');
      }
    }, 420);
  };

  const onStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (controlsLocked || !videoUrl || !settings.gesturesEnabled) return;
    const dy = gestureRef.current.startY - e.clientY;
    const dx = Math.abs(e.clientX - gestureRef.current.startX);
    if (Math.abs(dy) > 18 && Math.abs(dy) > dx && e.buttons === 1) {
      gestureRef.current.dragging = true;
      if (gestureRef.current.longPressTimer) {
        window.clearTimeout(gestureRef.current.longPressTimer);
        gestureRef.current.longPressTimer = null;
      }
      const delta = dy / 220;
      if (gestureRef.current.side === 'left') {
        const nextBr = Math.max(0.4, Math.min(1.25, Number((gestureRef.current.startVal + delta).toFixed(2))));
        setVideoBrightness(nextBr);
        setGestureHud(`Brilho ${Math.round(nextBr * 100)}%`);
      } else {
        const nextVol = Math.max(0, Math.min(1, Number((gestureRef.current.startVal + delta).toFixed(2))));
        setVideoVolume(nextVol);
        if (videoRef.current) videoRef.current.volume = nextVol;
        setGestureHud(`Volume ${Math.round(nextVol * 100)}%`);
      }
    }
  };

  const onStagePointerUp = () => {
    if (gestureRef.current.longPressTimer) {
      window.clearTimeout(gestureRef.current.longPressTimer);
      gestureRef.current.longPressTimer = null;
    }
    if (gestureRef.current.longPressActive) {
      if (videoRef.current) videoRef.current.playbackRate = playbackRate;
      gestureRef.current.longPressActive = false;
      setGestureHud(null);
      return;
    }
    if (gestureRef.current.dragging) {
      gestureRef.current.dragging = false;
      window.setTimeout(() => setGestureHud(null), 650);
      return;
    }

    if (controlsLocked || !videoUrl || !settings.gesturesEnabled) return;
    const now = Date.now();
    if (now - gestureRef.current.lastTapAt < 280 && gestureRef.current.lastTapSide === gestureRef.current.side) {
      seekVideoBy(gestureRef.current.side === 'left' ? -10 : 10);
      gestureRef.current.lastTapAt = 0;
    } else {
      gestureRef.current.lastTapAt = now;
      gestureRef.current.lastTapSide = gestureRef.current.side;
    }
  };

  const togglePiP = async () => {
    const v = videoRef.current;
    if (!v || !document.pictureInPictureEnabled) {
      pushToast('Picture-in-Picture não suportado para este vídeo ou navegador.', 'warning');
      return;
    }
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await v.requestPictureInPicture();
    } catch {
      pushToast('Não foi possível ativar Picture-in-Picture.', 'warning');
    }
  };

  const handleDownloadPreviewCopy = async () => {
    if (!previewItem) return;
    const blob = await getBlobForMedia(previewItem);
    if (!blob) {
      pushToast('Arquivo binário local indisponível para cópia.', 'warning');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFilename(previewItem.title)}.${sanitizeFilename(previewItem.format.toLowerCase())}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const csvRows = useMemo(() => {
    if (!previewItem?.textPreview || previewItem.format !== 'CSV') return null;
    return parseCsvRows(previewItem.textPreview);
  }, [previewItem]);

  const subtitleCuesPreview = useMemo(() => {
    if (!previewItem?.textPreview || (previewItem.format !== 'SRT' && previewItem.format !== 'VTT')) return null;
    return parseSubtitles(previewItem.textPreview);
  }, [previewItem]);

  const videoProgress = videoDuration > 0 ? Math.min(100, (currentTime / videoDuration) * 100) : 0;

  return (
    <>
      {activeVideoModalItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Reprodutor de vídeo: ${activeVideoModalItem.title}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-2 sm:p-4"
          onClick={handleCloseVideo}
        >
          <div
            className="w-full max-w-4xl rounded-2xl border overflow-hidden flex flex-col nm-animate-in max-h-[94vh]"
            style={{
              backgroundColor: 'var(--nm-surface)',
              borderColor: 'var(--nm-border)',
              boxShadow: 'var(--nm-shadow)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-4 py-2.5 flex items-center justify-between gap-2 border-b" style={{ borderColor: 'var(--nm-border-subtle)' }}>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
                  {activeVideoModalItem.title}
                </h2>
                <p className="text-[11px] font-mono-tabular truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                  {activeVideoModalItem.format} · {activeVideoModalItem.technical.resolution ?? 'HD'}
                  {activeVideoModalItem.lastPositionSec > 2 ? ` · Retomando de ${formatDuration(activeVideoModalItem.lastPositionSec)}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {linkedAudioTrack && (
                  <button
                    type="button"
                    onClick={() => {
                      handleCloseVideo();
                      void playItem(linkedAudioTrack);
                    }}
                    className="px-2.5 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                    style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-accent-bright)' }}
                  >
                    <Music className="w-3.5 h-3.5" />
                    Alternar para Áudio
                  </button>
                )}

                {videoUrl && !controlsLocked && (
                  <>
                    <button
                      type="button"
                      aria-label="Ouvir vídeo em segundo plano como áudio"
                      onClick={() => {
                        const t = videoRef.current?.currentTime ?? 0;
                        const item = activeVideoModalItem;
                        handleCloseVideo();
                        void playItem(item, undefined, false, { startPositionSec: t });
                        pushToast('Reproduzindo áudio do vídeo em segundo plano.', 'info');
                      }}
                      className="px-2 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                      title="Continuar ouvindo apenas o áudio em segundo plano"
                    >
                      <Headphones className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
                      <span className="hidden sm:inline">Só Áudio</span>
                    </button>
                    <button
                      type="button"
                      aria-label="Minimizar para janela flutuante"
                      onClick={() => {
                        const t = videoRef.current?.currentTime ?? 0;
                        const item = activeVideoModalItem;
                        closeVideoModal();
                        openFloatingVideo(item, t);
                      }}
                      className="px-2 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                      title="Abrir em janela flutuante arrastável"
                    >
                      <Minimize2 className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
                      <span className="hidden sm:inline">Flutuar</span>
                    </button>
                  </>
                )}

                {videos.length > 1 && !controlsLocked && (
                  <>
                    <button
                      type="button"
                      aria-label="Vídeo anterior"
                      onClick={() => openVideoModal(videos[(currentVideoIdx - 1 + videos.length) % videos.length])}
                      className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg border cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
                    >
                      <SkipBack className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Próximo vídeo"
                      onClick={() => openVideoModal(videos[(currentVideoIdx + 1) % videos.length])}
                      className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg border cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  aria-label="Informações técnicas do vídeo"
                  onClick={() => setShowVideoInfo((v) => !v)}
                  className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg border cursor-pointer"
                  style={{
                    borderColor: showVideoInfo ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                    color: showVideoInfo ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)',
                  }}
                >
                  <Info className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  aria-label={controlsLocked ? 'Desbloquear tela' : 'Bloquear controles de toque'}
                  onClick={() => setControlsLocked((l) => !l)}
                  className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg border cursor-pointer"
                  style={{
                    borderColor: controlsLocked ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                    color: controlsLocked ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)',
                  }}
                >
                  {controlsLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  aria-label="Fechar reprodutor de vídeo"
                  onClick={handleCloseVideo}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg cursor-pointer"
                  style={{ color: 'var(--nm-text-secondary)', backgroundColor: 'var(--nm-surface-muted)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {activeVideoModalItem.compatibility !== 'native' && (
              <div
                className="px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-xs"
                style={{
                  backgroundColor: 'var(--nm-warning-bg)',
                  borderColor: 'var(--nm-border-subtle)',
                  color: 'var(--nm-text)',
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: 'var(--nm-warning)' }} />
                  <span className="truncate">
                    {activeVideoModalItem.compatibilityNote ||
                      `Formato ${activeVideoModalItem.format} pode não ter suporte nativo neste navegador.`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    handleCloseVideo();
                    setActiveSection('conversor');
                  }}
                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold shrink-0 cursor-pointer"
                  style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                >
                  Converter para WebM
                </button>
              </div>
            )}

            {/* Stage with Gestures, Rotation & Brightness */}
            <div
              onPointerDown={onStagePointerDown}
              onPointerMove={onStagePointerMove}
              onPointerUp={onStagePointerUp}
              className="relative bg-black aspect-video w-full flex items-center justify-center overflow-hidden select-none touch-none"
            >
              {videoUrl ? (
                <video
                  ref={videoRef}
                  src={videoUrl}
                  autoPlay
                  onClick={toggleVideoPlay}
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  onLoadedMetadata={(e) => {
                    const el = e.currentTarget;
                    const dur = el.duration || 0;
                    setVideoDuration(dur);
                    el.volume = videoVolume;
                    el.playbackRate = playbackRate;
                    if (audioEngine.connectVideoElement(el)) {
                      audioEngine.applyEq(eq);
                    }
                    if (
                      activeVideoModalItem.lastPositionSec > 2 &&
                      dur > 4 &&
                      activeVideoModalItem.lastPositionSec < dur - 2
                    ) {
                      el.currentTime = activeVideoModalItem.lastPositionSec;
                    }
                  }}
                  onPlay={(e) => {
                    setVideoPlaying(true);
                    setNextVideoCountdown(null);
                    if (audioEngine.connectVideoElement(e.currentTarget)) {
                      audioEngine.applyEq(eq);
                    }
                  }}
                  onPause={(e) => {
                    setVideoPlaying(false);
                    void updateVideoPosition(activeVideoModalItem.id, e.currentTarget.currentTime);
                  }}
                  onEnded={() => {
                    void updateVideoPosition(activeVideoModalItem.id, 0);
                    if (videos.length > 1) {
                      setNextVideoCountdown(5);
                    }
                  }}
                  style={{
                    filter: `brightness(${videoBrightness})`,
                    transform: `rotate(${rotationDeg}deg)`,
                    aspectRatio: aspectMode === '16:9' ? '16 / 9' : aspectMode === '4:3' ? '4 / 3' : undefined,
                  }}
                  className={`w-full h-full cursor-pointer transition-transform ${
                    aspectMode === 'cover' ? 'object-cover' : aspectMode === 'contain' ? 'object-contain' : 'object-fill'
                  }`}
                />
              ) : seedAudioUrl ? (
                <div
                  onClick={toggleVideoPlay}
                  className="relative w-full h-full flex flex-col items-center justify-center p-6 cursor-pointer overflow-hidden"
                >
                  <MediaArtwork
                    src={activeVideoModalItem.coverUrl}
                    alt={activeVideoModalItem.title}
                    kind="video"
                    className="absolute inset-0 w-full h-full object-cover opacity-30"
                    iconSize={44}
                  />
                  <div className="relative z-10 w-full max-w-2xl h-44">
                    <VisualizerCanvas mode="circular" isPlaying={videoPlaying} enabled theme="dark-romance" />
                  </div>
                  <p className="relative z-10 text-xs font-medium text-white/90 mt-2">
                    {activeVideoModalItem.title} · Demonstração interativa offline
                  </p>
                  <audio
                    ref={seedAudioRef}
                    src={seedAudioUrl}
                    autoPlay
                    onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                    onLoadedMetadata={(e) => {
                      setVideoDuration(e.currentTarget.duration || activeVideoModalItem.durationSec || 24);
                      e.currentTarget.volume = videoVolume;
                      e.currentTarget.muted = videoMuted;
                    }}
                    onPlay={() => setVideoPlaying(true)}
                    onPause={() => setVideoPlaying(false)}
                    onEnded={() => setVideoPlaying(false)}
                  />
                </div>
              ) : (
                <div className="relative w-full h-full flex flex-col items-center justify-center text-center p-6">
                  <MediaArtwork
                    src={activeVideoModalItem.coverUrl}
                    alt={activeVideoModalItem.title}
                    kind="video"
                    className="absolute inset-0 w-full h-full object-cover opacity-35"
                    iconSize={44}
                  />
                  <div className="relative z-10 max-w-md flex flex-col items-center gap-2">
                    <p className="text-sm font-semibold text-white">
                      {activeVideoModalItem.blobId
                        ? 'Preparando vídeo local...'
                        : 'Arquivo binário não encontrado localmente'}
                    </p>
                    <p className="text-xs text-neutral-300">
                      Adicione um vídeo MP4, WEBM ou MOV do seu dispositivo para reprodução com legendas SRT/VTT, gestos e Picture-in-Picture.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        handleCloseVideo();
                        openAddContentModal('files');
                      }}
                      className="mt-1 px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                    >
                      <UploadCloud className="w-3.5 h-3.5" />
                      Adicionar conteúdo
                    </button>
                  </div>
                </div>
              )}

              {gestureHud && (
                <div className="absolute top-4 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/75 border border-white/20 text-white font-mono-tabular text-xs font-semibold pointer-events-none">
                  {gestureHud}
                </div>
              )}

              {activeCueText && (
                <div
                  className={`absolute ${
                    settings.subtitlePosition === 'top' ? 'top-6' : 'bottom-6'
                  } left-1/2 -translate-x-1/2 px-3 py-1 rounded text-center pointer-events-none max-w-[88%]`}
                  style={{
                    fontSize: `${settings.subtitleFontSize}px`,
                    color: settings.subtitleColor,
                    backgroundColor: `rgba(0, 0, 0, ${settings.subtitleBgOpacity})`,
                  }}
                >
                  {activeCueText}
                </div>
              )}
              {nextVideoCountdown !== null && videos.length > 1 && (
                <div className="absolute inset-0 z-20 bg-black/75 flex flex-col items-center justify-center gap-3 p-4 text-center">
                  <p className="text-xs uppercase tracking-wider text-neutral-300">A seguir</p>
                  <p className="text-sm font-semibold text-white max-w-md truncate">
                    {videos[(currentVideoIdx + 1) % videos.length]?.title}
                  </p>
                  <p className="text-xs font-mono-tabular text-neutral-300">
                    Próximo vídeo em {nextVideoCountdown}s...
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setNextVideoCountdown(null);
                        openVideoModal(videos[(currentVideoIdx + 1) % videos.length]);
                      }}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                    >
                      Reproduzir agora
                    </button>
                    <button
                      type="button"
                      onClick={() => setNextVideoCountdown(null)}
                      className="px-3.5 py-1.5 rounded-lg border border-white/25 text-xs text-white cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Scrubber & Controls */}
            {(videoUrl || seedAudioUrl) && !controlsLocked && (
              <div
                className="px-4 pt-2.5 pb-1 flex flex-col gap-1.5 border-t"
                style={{ borderColor: 'var(--nm-border-subtle)', backgroundColor: 'var(--nm-surface-muted)' }}
              >
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    aria-label={videoPlaying ? 'Pausar vídeo' : 'Reproduzir vídeo'}
                    onClick={toggleVideoPlay}
                    className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
                    style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                  >
                    {videoPlaying ? <Pause className="w-3.5 h-3.5" fill="currentColor" /> : <Play className="w-3.5 h-3.5 ml-0.5" fill="currentColor" />}
                  </button>
                  <span className="font-mono-tabular text-[11px] w-10 text-right shrink-0" style={{ color: 'var(--nm-text-secondary)' }}>
                    {formatDuration(currentTime)}
                  </span>
                  <div
                    className="relative flex-1 flex items-center"
                    onMouseMove={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                      setScrubHoverRatio(ratio);
                    }}
                    onMouseLeave={() => setScrubHoverRatio(null)}
                  >
                    {scrubHoverRatio !== null && videoDuration > 0 && (
                      <div
                        className="absolute bottom-full mb-2 -translate-x-1/2 pointer-events-none rounded-lg border overflow-hidden shadow-lg z-30 flex flex-col items-center"
                        style={{
                          left: `${Math.max(10, Math.min(90, scrubHoverRatio * 100))}%`,
                          backgroundColor: 'var(--nm-surface-elevated)',
                          borderColor: 'var(--nm-border)',
                        }}
                      >
                        {frameStrip.length > 0 && (
                          <img
                            src={frameStrip[Math.min(frameStrip.length - 1, Math.floor(scrubHoverRatio * frameStrip.length))]}
                            alt="Prévia do quadro"
                            className="w-28 h-16 object-cover bg-black"
                          />
                        )}
                        <span className="px-2 py-0.5 text-[10px] font-mono-tabular" style={{ color: 'var(--nm-text)' }}>
                          {formatDuration(scrubHoverRatio * videoDuration)}
                        </span>
                      </div>
                    )}
                    <input
                      type="range"
                      min={0}
                      max={videoDuration || 1}
                      step={0.1}
                      value={currentTime}
                      aria-label="Linha do tempo do vídeo"
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (videoRef.current) videoRef.current.currentTime = val;
                        if (seedAudioRef.current) seedAudioRef.current.currentTime = val;
                        setCurrentTime(val);
                      }}
                      className="nm-range w-full"
                      style={{
                        background: `linear-gradient(to right, var(--nm-accent-bright) ${videoProgress}%, var(--nm-slider-track) ${videoProgress}%)`,
                      }}
                    />
                  </div>
                  <span className="font-mono-tabular text-[11px] w-10 shrink-0" style={{ color: 'var(--nm-text-secondary)' }}>
                    {formatDuration(videoDuration)}
                  </span>
                  <button
                    type="button"
                    aria-label={videoMuted ? 'Ativar som do vídeo' : 'Silenciar vídeo'}
                    onClick={() => {
                      const next = !videoMuted;
                      setVideoMuted(next);
                      if (videoRef.current) videoRef.current.muted = next;
                      if (seedAudioRef.current) seedAudioRef.current.muted = next;
                    }}
                    className="p-1.5 rounded cursor-pointer"
                    style={{ color: 'var(--nm-text-secondary)' }}
                  >
                    {videoMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {/* Action Toolbar + Optional Subtitle Styling Drawer */}
            {!controlsLocked && (
              <div className="px-4 py-2.5 flex flex-col gap-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      ref={subInputRef}
                      type="file"
                      accept=".srt,.vtt"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleSubtitleUpload(f);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => subInputRef.current?.click()}
                      className="px-2.5 py-1 rounded border flex items-center gap-1.5 cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                    >
                      <Subtitles className="w-3.5 h-3.5" />
                      Legenda (.SRT/.VTT)
                    </button>

                    <button
                      type="button"
                      onClick={() => setSubtitleStyleOpen((o) => !o)}
                      className="px-2 py-1 rounded border flex items-center gap-1 cursor-pointer"
                      style={{
                        borderColor: subtitleStyleOpen ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                        color: subtitleStyleOpen ? 'var(--nm-accent-bright)' : 'var(--nm-text)',
                      }}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      Estilo Legenda
                    </button>

                    {cues.length > 0 && (
                      <div className="flex items-center gap-1 rounded border px-1.5 py-0.5" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                        <button
                          type="button"
                          aria-label="Atrasar legenda em 0.5s"
                          onClick={() => updateSettings({ subtitleOffsetSec: Number((settings.subtitleOffsetSec - 0.5).toFixed(2)) })}
                          className="px-1 cursor-pointer"
                        >
                          -0.5s
                        </button>
                        <button
                          type="button"
                          aria-label="Atrasar legenda em 250ms"
                          onClick={() => updateSettings({ subtitleOffsetSec: Number((settings.subtitleOffsetSec - 0.25).toFixed(2)) })}
                          className="px-1 cursor-pointer text-[11px]"
                        >
                          -250ms
                        </button>
                        <span className="font-mono-tabular text-[11px]" style={{ color: 'var(--nm-accent-bright)' }}>
                          {settings.subtitleOffsetSec.toFixed(2)}s
                        </span>
                        <button
                          type="button"
                          aria-label="Adiantar legenda em 250ms"
                          onClick={() => updateSettings({ subtitleOffsetSec: Number((settings.subtitleOffsetSec + 0.25).toFixed(2)) })}
                          className="px-1 cursor-pointer text-[11px]"
                        >
                          +250ms
                        </button>
                        <button
                          type="button"
                          aria-label="Adiantar legenda em 0.5s"
                          onClick={() => updateSettings({ subtitleOffsetSec: Number((settings.subtitleOffsetSec + 0.5).toFixed(2)) })}
                          className="px-1 cursor-pointer"
                        >
                          +0.5s
                        </button>
                      </div>
                    )}

                    <select
                      aria-label="Proporção do vídeo"
                      value={aspectMode}
                      onChange={(e) => setAspectMode(e.target.value as typeof aspectMode)}
                      className="px-2 py-1 rounded border outline-none"
                      style={{
                        backgroundColor: 'var(--nm-surface-muted)',
                        borderColor: 'var(--nm-border-subtle)',
                        color: 'var(--nm-text)',
                      }}
                    >
                      <option value="contain">Ajustar</option>
                      <option value="cover">Preencher</option>
                      <option value="16:9">16:9</option>
                      <option value="4:3">4:3</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => setRotationDeg((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270))}
                      className="px-2 py-1 rounded border flex items-center gap-1 cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      {rotationDeg}°
                    </button>

                    <select
                      aria-label="Velocidade do vídeo"
                      value={playbackRate}
                      onChange={(e) => {
                        const r = Number(e.target.value);
                        setPlaybackRate(r);
                        if (videoRef.current) videoRef.current.playbackRate = r;
                      }}
                      className="px-2 py-1 rounded border outline-none"
                      style={{
                        backgroundColor: 'var(--nm-surface-muted)',
                        borderColor: 'var(--nm-border-subtle)',
                        color: 'var(--nm-text)',
                      }}
                    >
                      {[0.5, 1, 1.25, 1.5, 2].map((r) => (
                        <option key={r} value={r}>
                          {r}x
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void togglePiP()}
                      className="px-2.5 py-1 rounded border flex items-center gap-1 cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                    >
                      <PictureInPicture2 className="w-3.5 h-3.5" />
                      PiP
                    </button>
                    <button
                      type="button"
                      onClick={() => void videoRef.current?.requestFullscreen?.()}
                      className="px-2.5 py-1 rounded flex items-center gap-1 cursor-pointer font-semibold"
                      style={{
                        backgroundColor: 'var(--nm-accent)',
                        color: 'var(--nm-accent-btn-text)',
                      }}
                    >
                      <Maximize className="w-3.5 h-3.5" />
                      Tela Cheia
                    </button>
                  </div>
                </div>

                {subtitleStyleOpen && (
                  <div
                    className="rounded-lg border p-2.5 flex flex-wrap items-center justify-between gap-3"
                    style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>Cor:</span>
                      {SUBTITLE_COLORS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Cor da legenda ${hex}`}
                          onClick={() => updateSettings({ subtitleColor: hex })}
                          className="w-5 h-5 rounded-full border cursor-pointer"
                          style={{
                            backgroundColor: hex,
                            borderColor: settings.subtitleColor === hex ? 'var(--nm-accent-bright)' : 'rgba(255,255,255,0.25)',
                          }}
                        />
                      ))}
                    </div>

                    <label className="flex items-center gap-2 text-[11px]">
                      <span style={{ color: 'var(--nm-text-secondary)' }}>Tamanho ({settings.subtitleFontSize}px)</span>
                      <input
                        type="range"
                        min={12}
                        max={28}
                        step={1}
                        value={settings.subtitleFontSize}
                        onChange={(e) => updateSettings({ subtitleFontSize: Number(e.target.value) })}
                        className="nm-range w-20"
                      />
                    </label>

                    <label className="flex items-center gap-2 text-[11px]">
                      <span style={{ color: 'var(--nm-text-secondary)' }}>Fundo</span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.1}
                        value={settings.subtitleBgOpacity}
                        onChange={(e) => updateSettings({ subtitleBgOpacity: Number(e.target.value) })}
                        className="nm-range w-20"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => updateSettings({ subtitlePosition: settings.subtitlePosition === 'bottom' ? 'top' : 'bottom' })}
                      className="px-2 py-0.5 rounded border text-[11px] cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)' }}
                    >
                      Posição: {settings.subtitlePosition === 'bottom' ? 'Inferior' : 'Superior'}
                    </button>
                  </div>
                )}

                {showVideoInfo && (
                  <div
                    className="rounded-lg border p-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]"
                    style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                  >
                    <div>
                      <span className="block text-[10px]" style={{ color: 'var(--nm-text-muted)' }}>Formato / Codec</span>
                      <span className="font-mono-tabular font-semibold">
                        {activeVideoModalItem.format} ({activeVideoModalItem.technical.codec ?? activeVideoModalItem.mimeType})
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px]" style={{ color: 'var(--nm-text-muted)' }}>Resolução / Tamanho</span>
                      <span className="font-mono-tabular font-semibold">
                        {activeVideoModalItem.technical.resolution ?? 'Auto'} · {formatBytes(activeVideoModalItem.sizeBytes)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px]" style={{ color: 'var(--nm-text-muted)' }}>Assinatura</span>
                      <span className="font-mono-tabular font-semibold truncate block">
                        {activeVideoModalItem.technical.signatureDetected ?? 'Detectada'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px]" style={{ color: 'var(--nm-text-muted)' }}>SHA-256</span>
                      <span className="font-mono-tabular font-semibold truncate block">
                        {activeVideoModalItem.sha256 ? `${activeVideoModalItem.sha256.slice(0, 14)}…` : 'Não calculado'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Image Gallery Lightbox & Document / Archive Viewer */}
      {previewItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Prévia: ${previewItem.title}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-4"
          onClick={closePreviewModal}
        >
          <div
            className="w-full max-w-3xl rounded-2xl border overflow-hidden flex flex-col max-h-[90vh] nm-animate-in"
            style={{
              backgroundColor: 'var(--nm-surface-elevated)',
              borderColor: 'var(--nm-border)',
              color: 'var(--nm-text)',
              boxShadow: 'var(--nm-shadow)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-b" style={{ borderColor: 'var(--nm-border-subtle)' }}>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-semibold truncate">{previewItem.title}</h2>
                <p className="text-[11px] font-mono-tabular truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                  {previewItem.format} · {formatBytes(previewItem.sizeBytes)}
                  {previewItem.technical.resolution ? ` · ${previewItem.technical.resolution}` : ''} ·{' '}
                  {formatLocalizedDate(previewItem.addedAt, settings.language)}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                {previewItem.category === 'image' && images.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="Imagem anterior"
                      onClick={() => openPreviewModal(images[(currentImageIdx - 1 + images.length) % images.length])}
                      className="p-1.5 rounded border cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSlideshowPlaying((p) => !p)}
                      className="px-2 py-1 rounded border text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                      style={{
                        borderColor: slideshowPlaying ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                        color: slideshowPlaying ? 'var(--nm-accent-bright)' : 'var(--nm-text)',
                      }}
                    >
                      {slideshowPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                      Slideshow
                    </button>
                    {slideshowPlaying && (
                      <button
                        type="button"
                        onClick={() => setKenBurnsEnabled((k) => !k)}
                        title="Alternar efeito Ken Burns no slideshow"
                        className="px-2 py-1 rounded border text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                        style={{
                          borderColor: kenBurnsEnabled ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                          color: kenBurnsEnabled ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)',
                        }}
                      >
                        <Sparkles className="w-3 h-3" />
                        Ken Burns
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="Próxima imagem"
                      onClick={() => openPreviewModal(images[(currentImageIdx + 1) % images.length])}
                      className="p-1.5 rounded border cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}

                {previewItem.category === 'image' && (previewObjectUrl || previewItem.coverUrl) && (
                  <>
                    <button
                      type="button"
                      aria-label="Metadados EXIF da foto"
                      onClick={() => setShowExifDrawer((s) => !s)}
                      className="px-2 py-1 rounded border text-[11px] flex items-center gap-1 cursor-pointer"
                      style={{
                        borderColor: showExifDrawer ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                        color: showExifDrawer ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)',
                      }}
                    >
                      <Camera className="w-3 h-3" />
                      EXIF
                    </button>
                    <button
                      type="button"
                      aria-label="Editar imagem (Cortar/Girar/Espelhar)"
                      onClick={() => setImageEditorOpen((o) => !o)}
                      className="px-2 py-1 rounded border text-[11px] flex items-center gap-1 cursor-pointer"
                      style={{
                        borderColor: imageEditorOpen ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                        color: imageEditorOpen ? 'var(--nm-accent-bright)' : 'var(--nm-text)',
                      }}
                    >
                      <Crop className="w-3 h-3" />
                      Editar
                    </button>
                    <button
                      type="button"
                      aria-label="Reduzir zoom"
                      onClick={() => setImageZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                      className="p-1.5 rounded border cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Redefinir zoom"
                      onClick={() => setImageZoom(1)}
                      className="px-2 py-1 rounded border text-[11px] font-mono-tabular flex items-center gap-1 cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                    >
                      <RotateCcw className="w-3 h-3" />
                      {Math.round(imageZoom * 100)}%
                    </button>
                    <button
                      type="button"
                      aria-label="Aumentar zoom"
                      onClick={() => setImageZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                      className="p-1.5 rounded border cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}

                {previewItem.blobId && (
                  <button
                    type="button"
                    aria-label="Baixar cópia do arquivo"
                    onClick={() => void handleDownloadPreviewCopy()}
                    className="px-2.5 py-1 rounded border text-[11px] flex items-center gap-1 cursor-pointer"
                    style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Baixar
                  </button>
                )}

                <button
                  type="button"
                  onClick={closePreviewModal}
                  aria-label="Fechar prévia"
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg cursor-pointer"
                  style={{ color: 'var(--nm-text-secondary)', backgroundColor: 'var(--nm-surface-muted)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div
              className="p-4 overflow-auto flex-1 flex flex-col gap-3"
              onTouchStart={(e) => {
                if (previewItem.category !== 'image' || e.touches.length !== 1) return;
                touchSwipeXRef.current = e.touches[0].clientX;
              }}
              onTouchEnd={(e) => {
                if (previewItem.category !== 'image' || touchSwipeXRef.current === null || images.length < 2) return;
                const endX = e.changedTouches[0]?.clientX ?? touchSwipeXRef.current;
                const dx = endX - touchSwipeXRef.current;
                touchSwipeXRef.current = null;
                if (Math.abs(dx) >= 48) {
                  if (dx < 0) openPreviewModal(images[(currentImageIdx + 1) % images.length]);
                  else openPreviewModal(images[(currentImageIdx - 1 + images.length) % images.length]);
                }
              }}
            >
              {previewItem.category === 'image' && imageEditorOpen && (
                <div
                  className="rounded-xl border p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditRotDeg((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270))}
                      className="px-2 py-1 rounded border flex items-center gap-1 cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)' }}
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      Girar ({editRotDeg}°)
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditFlipH((f) => !f)}
                      className="px-2 py-1 rounded border flex items-center gap-1 cursor-pointer"
                      style={{
                        borderColor: editFlipH ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                        color: editFlipH ? 'var(--nm-accent-bright)' : 'var(--nm-text)',
                      }}
                    >
                      <FlipHorizontal2 className="w-3.5 h-3.5" />
                      Espelhar H
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditFlipV((f) => !f)}
                      className="px-2 py-1 rounded border flex items-center gap-1 cursor-pointer"
                      style={{
                        borderColor: editFlipV ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                        color: editFlipV ? 'var(--nm-accent-bright)' : 'var(--nm-text)',
                      }}
                    >
                      <FlipVertical2 className="w-3.5 h-3.5" />
                      Espelhar V
                    </button>
                    <select
                      aria-label="Proporção de corte"
                      value={editCropRatio}
                      onChange={(e) => setEditCropRatio(e.target.value as typeof editCropRatio)}
                      className="px-2 py-1 rounded border text-xs outline-none"
                      style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
                    >
                      <option value="free">Corte: Livre</option>
                      <option value="1:1">Corte 1:1</option>
                      <option value="4:3">Corte 4:3</option>
                      <option value="16:9">Corte 16:9</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        void renderEditedImageBlob().then((blob) => {
                          if (!blob) return;
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `${sanitizeFilename(previewItem.title)}-editada.png`;
                          a.click();
                          URL.revokeObjectURL(url);
                          pushToast('Imagem editada exportada localmente.', 'success');
                        });
                      }}
                      className="px-2.5 py-1 rounded border cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)' }}
                    >
                      Exportar PNG
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void renderEditedImageBlob().then(async (blob) => {
                          if (!blob) return;
                          const file = new File([blob], `${sanitizeFilename(previewItem.title)}-editada.png`, {
                            type: 'image/png',
                          });
                          await importFiles([file], 'upload');
                          setImageEditorOpen(false);
                          pushToast('Imagem editada salva na biblioteca local!', 'success');
                        });
                      }}
                      className="px-2.5 py-1 rounded font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                    >
                      Salvar na Biblioteca
                    </button>
                  </div>
                </div>
              )}

              {previewItem.category === 'image' && showExifDrawer && (
                <div
                  className="rounded-xl border p-3 text-xs grid grid-cols-2 sm:grid-cols-3 gap-2"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  {exifInfo ? (
                    <>
                      <div>
                        <span className="text-[10px] block" style={{ color: 'var(--nm-text-muted)' }}>Câmera</span>
                        <span className="font-semibold">
                          {[exifInfo.make, exifInfo.model].filter(Boolean).join(' ') || 'Não informada'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] block" style={{ color: 'var(--nm-text-muted)' }}>Captura</span>
                        <span className="font-mono-tabular font-semibold">{exifInfo.dateTimeOriginal || '—'}</span>
                      </div>
                      <div>
                        <span className="text-[10px] block" style={{ color: 'var(--nm-text-muted)' }}>Exposição / ISO</span>
                        <span className="font-mono-tabular font-semibold">
                          {[exifInfo.exposureTime, exifInfo.fNumber, exifInfo.iso ? `ISO ${exifInfo.iso}` : undefined, exifInfo.focalLength]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </span>
                      </div>
                      {exifInfo.gpsLat !== undefined && exifInfo.gpsLon !== undefined && (
                        <div className="col-span-2 sm:col-span-3">
                          <span className="text-[10px] block" style={{ color: 'var(--nm-text-muted)' }}>Coordenadas GPS</span>
                          <span className="font-mono-tabular font-semibold">
                            {exifInfo.gpsLat}, {exifInfo.gpsLon}
                          </span>
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="col-span-2 sm:col-span-3" style={{ color: 'var(--nm-text-secondary)' }}>
                      Nenhum bloco EXIF encontrado nesta imagem (comum em PNG/WEBP ou imagens já recomprimidas).
                    </p>
                  )}
                </div>
              )}

              {previewItem.category === 'image' && (previewObjectUrl || previewItem.coverUrl) && (
                <div className="flex items-center justify-center min-h-[260px] overflow-hidden rounded-lg">
                  <img
                    src={previewObjectUrl || previewItem.coverUrl}
                    alt={previewItem.title}
                    style={{
                      transform: `scale(${
                        slideshowPlaying && kenBurnsEnabled && settings.animationsEnabled
                          ? kenBurnsTogglePhase
                            ? imageZoom * 1.09
                            : imageZoom * 1.03
                          : imageZoom
                      }) rotate(${editRotDeg}deg) scaleX(${editFlipH ? -1 : 1}) scaleY(${editFlipV ? -1 : 1})`,
                      transformOrigin: 'center center',
                      aspectRatio: editCropRatio === 'free' ? undefined : editCropRatio.replace(':', ' / '),
                      objectFit: editCropRatio === 'free' ? 'contain' : 'cover',
                      transition: slideshowPlaying && kenBurnsEnabled && settings.animationsEnabled
                        ? 'transform 3.4s ease-out'
                        : 'transform 150ms ease',
                    }}
                    className="max-h-[62vh] rounded-lg"
                  />
                </div>
              )}

              {previewItem.format === 'PDF' && previewObjectUrl && (
                <Suspense
                  fallback={
                    <div
                      className="rounded-xl border p-8 text-center text-xs"
                      style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                    >
                      Carregando leitor de PDF local...
                    </div>
                  }
                >
                  <PdfReader
                    blobUrl={previewObjectUrl}
                    docId={previewItem.sha256 || previewItem.id}
                    title={previewItem.title}
                  />
                </Suspense>
              )}

              {csvRows && csvRows.length > 0 && (
                <div className="overflow-x-auto rounded-lg border" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr style={{ backgroundColor: 'var(--nm-surface-muted)' }}>
                        {csvRows[0].map((cell, ci) => (
                          <th key={ci} className="px-3 py-2 font-semibold border-b whitespace-nowrap" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                            {cell || `Col ${ci + 1}`}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {csvRows.slice(1).map((row, ri) => (
                        <tr key={ri} className="border-b" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                          {row.map((cell, ci) => (
                            <td key={ci} className="px-3 py-1.5 whitespace-nowrap">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {subtitleCuesPreview && subtitleCuesPreview.length > 0 && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs">
                    <span style={{ color: 'var(--nm-text-secondary)' }}>
                      {subtitleCuesPreview.length} legenda(s) estruturada(s) ({previewItem.format})
                    </span>
                    <button
                      type="button"
                      onClick={() => setSubRawView((r) => !r)}
                      className="px-2.5 py-1 rounded border text-[11px] cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-accent-bright)' }}
                    >
                      {subRawView ? 'Ver tabela estruturada' : 'Ver texto bruto'}
                    </button>
                  </div>
                  {!subRawView ? (
                    <div className="overflow-x-auto rounded-lg border max-h-[55vh]" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr style={{ backgroundColor: 'var(--nm-surface-muted)' }}>
                            <th className="px-2.5 py-2 font-semibold border-b w-10">#</th>
                            <th className="px-2.5 py-2 font-semibold border-b whitespace-nowrap">Início</th>
                            <th className="px-2.5 py-2 font-semibold border-b whitespace-nowrap">Fim</th>
                            <th className="px-2.5 py-2 font-semibold border-b">Texto</th>
                            <th className="px-2.5 py-2 font-semibold border-b w-10 text-right">Ação</th>
                          </tr>
                        </thead>
                        <tbody>
                          {subtitleCuesPreview.map((cue, idx) => (
                            <tr key={`${cue.startSec}-${idx}`} className="border-b" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                              <td className="px-2.5 py-1.5 font-mono-tabular" style={{ color: 'var(--nm-text-muted)' }}>
                                {idx + 1}
                              </td>
                              <td className="px-2.5 py-1.5 font-mono-tabular whitespace-nowrap">
                                {formatDuration(cue.startSec)}
                              </td>
                              <td className="px-2.5 py-1.5 font-mono-tabular whitespace-nowrap">
                                {formatDuration(cue.endSec)}
                              </td>
                              <td className="px-2.5 py-1.5 whitespace-pre-wrap">{cue.text}</td>
                              <td className="px-2.5 py-1.5 text-right">
                                <button
                                  type="button"
                                  aria-label={`Copiar legenda ${idx + 1}`}
                                  onClick={() => {
                                    void navigator.clipboard?.writeText(cue.text);
                                    pushToast('Trecho copiado.', 'success');
                                  }}
                                  className="p-1 rounded border cursor-pointer"
                                  style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <pre
                      className="text-xs whitespace-pre-wrap font-mono-tabular p-3 rounded-lg border"
                      style={{ backgroundColor: 'var(--nm-bg)', borderColor: 'var(--nm-border-subtle)' }}
                    >
                      {previewItem.textPreview}
                    </pre>
                  )}
                </div>
              )}

              {previewItem.textPreview && previewItem.format === 'MD' && (
                <div
                  className="p-4 rounded-lg border"
                  style={{ backgroundColor: 'var(--nm-bg)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  {renderMarkdownSafe(previewItem.textPreview)}
                </div>
              )}

              {previewItem.textPreview &&
                previewItem.format !== 'CSV' &&
                previewItem.format !== 'MD' &&
                !(subtitleCuesPreview && subtitleCuesPreview.length > 0) && (
                  <pre
                    className="text-xs whitespace-pre-wrap font-mono-tabular p-3 rounded-lg border"
                    style={{ backgroundColor: 'var(--nm-bg)', borderColor: 'var(--nm-border-subtle)' }}
                  >
                    {previewItem.textPreview}
                  </pre>
                )}

              {!previewItem.textPreview &&
                previewItem.category !== 'image' &&
                !(previewItem.format === 'PDF' && previewObjectUrl) && (
                  <div className="text-xs space-y-2.5 py-8 text-center flex flex-col items-center" style={{ color: 'var(--nm-text-secondary)' }}>
                    <FileText className="w-8 h-8" style={{ color: 'var(--nm-accent-bright)' }} />
                    <p className="font-semibold" style={{ color: 'var(--nm-text)' }}>
                      Arquivo armazenado com segurança no NEXUS FILE MANAGER
                    </p>
                    <p className="max-w-md">
                      {previewItem.compatibilityNote ||
                        'Este formato fica catalogado em segurança no armazenamento local. Clique em "Baixar" acima para abrir no leitor padrão do seu sistema.'}
                    </p>
                  </div>
                )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
