import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownWideNarrow,
  CheckCircle2,
  ClipboardPaste,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  History,
  Loader2,
  Mic2,
  Play,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Upload,
  WifiOff,
} from 'lucide-react';
import { useNexus, usePlaybackTime } from '../context/NexusContext';
import { MediaItem } from '../types/media';
import { sanitizeFilename } from '../utils/classifier';
import {
  exportLyricsToLrc,
  formatLrcTimestamp,
  getActiveLyricIndex,
  parseLyricsDocument,
  sortLyricsChronologically,
} from '../utils/lyrics';
import {
  buildLyricsSearchLinks,
  evaluatePastedLyricsSuspicion,
  fetchLyricsFromLrclib,
  fetchLyricsWithUserAiKey,
  getLyricsHistory,
  IndexedLyricsRecord,
} from '../utils/lyricsIndex';

interface LyricsPanelProps {
  media: MediaItem;
  accentHex?: string;
}

const LYRICS_SOURCE_LABELS: Record<NonNullable<MediaItem['lyricsSource']>, string> = {
  embedded: 'Embutida no arquivo',
  'lrc-file': 'Arquivo .LRC local',
  lrclib: 'LRCLIB (cache offline)',
  manual: 'Adicionada localmente',
  ai: 'Assistida por IA (opt-in)',
};

export const LyricsPanel: React.FC<LyricsPanelProps> = ({ media, accentHex }) => {
  const { updateMediaMetadata, seekTo, settings, updateSettings, pushToast } = useNexus();
  const { currentTime } = usePlaybackTime();

  const [editing, setEditing] = useState(false);
  const [helperOpen, setHelperOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [helperText, setHelperText] = useState('');
  const [suspicionWarning, setSuspicionWarning] = useState<string | null>(null);
  const [clipboardReturnPrompt, setClipboardReturnPrompt] = useState(false);
  const [awaitingExternalReturn, setAwaitingExternalReturn] = useState(false);
  const [lrclibBusy, setLrclibBusy] = useState(false);
  const [lrclibNotice, setLrclibNotice] = useState<{
    tone: 'info' | 'warning' | 'success';
    message: string;
  } | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiProposal, setAiProposal] = useState<string | null>(null);
  const [draft, setDraft] = useState(media.lyrics ?? '');
  const [tapIdx, setTapIdx] = useState(0);
  const [historyItems, setHistoryItems] = useState<IndexedLyricsRecord[]>([]);
  const lrcInputRef = useRef<HTMLInputElement | null>(null);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setDraft(media.lyrics ?? '');
    setEditing(false);
    setHelperOpen(false);
    setHistoryOpen(false);
    setHelperText('');
    setSuspicionWarning(null);
    setClipboardReturnPrompt(false);
    setAwaitingExternalReturn(false);
    setLrclibNotice(null);
    setAiProposal(null);
    setTapIdx(0);
  }, [media.id, media.lyrics]);

  useEffect(() => {
    if (historyOpen) {
      setHistoryItems(getLyricsHistory(40));
    }
  }, [historyOpen, media.lyrics]);

  // Lark-style return detection: when returning from Google/Genius/Vagalume tab, offer paste card
  useEffect(() => {
    if (!awaitingExternalReturn) return;
    const handleReturn = () => {
      if (document.visibilityState === 'hidden') return;
      setClipboardReturnPrompt(true);
      setHelperOpen(true);
      setAwaitingExternalReturn(false);
    };
    window.addEventListener('focus', handleReturn);
    document.addEventListener('visibilitychange', handleReturn);
    return () => {
      window.removeEventListener('focus', handleReturn);
      document.removeEventListener('visibilitychange', handleReturn);
    };
  }, [awaitingExternalReturn]);

  const parsedDoc = useMemo(() => parseLyricsDocument(media.lyrics ?? ''), [media.lyrics]);
  const parsedLines = parsedDoc.lines;
  const hasTimedLines = parsedDoc.hasTimedLines;
  const lrcOffsetSec = (parsedDoc.metadata.offsetMs ?? 0) / 1000;
  const offsetSec = (media.lyricsOffsetSec ?? 0) + lrcOffsetSec;

  const activeIndex = useMemo(
    () => (hasTimedLines ? getActiveLyricIndex(parsedLines, currentTime, offsetSec) : -1),
    [currentTime, hasTimedLines, offsetSec, parsedLines]
  );

  const searchLinks = useMemo(
    () => buildLyricsSearchLinks(media.artist, media.title),
    [media.artist, media.title]
  );

  useEffect(() => {
    if (!settings.lyricsAutoScroll || activeIndex < 0) return;
    activeLineRef.current?.scrollIntoView({
      behavior: settings.animationsEnabled ? 'smooth' : 'auto',
      block: 'center',
    });
  }, [activeIndex, settings.animationsEnabled, settings.lyricsAutoScroll]);

  const handleAutoFetchLrclib = async (forceRefresh = false) => {
    setLrclibBusy(true);
    setLrclibNotice(null);
    try {
      const result = await fetchLyricsFromLrclib({
        title: media.title,
        artist: media.artist,
        album: media.album,
        durationSec: media.durationSec,
        forceRefresh,
      });

      if (result.status === 'found' && result.lyrics) {
        await updateMediaMetadata(media.id, {
          lyrics: result.lyrics,
          lyricsSource: 'lrclib',
        });
        setDraft(result.lyrics);
        setLrclibNotice({
          tone: 'success',
          message: `${
            result.synced ? 'Letra sincronizada' : 'Letra simples'
          } obtida via ${result.source === 'cache' ? 'cache offline' : 'LRCLIB'} (${result.matchedTitle} — ${
            result.matchedArtist
          }).`,
        });
        pushToast(
          result.synced ? 'Letra sincronizada salva para uso offline ✓' : 'Letra simples salva para uso offline ✓',
          'success'
        );
      } else if (result.status === 'offline') {
        setLrclibNotice({
          tone: 'warning',
          message: 'Você está offline. Conecte-se para consultar LRCLIB ou importe um arquivo .LRC/.TXT.',
        });
      } else if (result.status === 'instrumental') {
        setLrclibNotice({
          tone: 'info',
          message: result.reason || 'Esta faixa está catalogada como instrumental no LRCLIB.',
        });
      } else {
        setLrclibNotice({
          tone: 'info',
          message:
            result.reason ||
            'Nenhuma letra compatível encontrada automaticamente. Use Buscar letra ou cole manualmente.',
        });
      }
    } finally {
      setLrclibBusy(false);
    }
  };

  const applyAndSavePastedLyrics = async (
    rawText: string,
    bypassSuspicion = false,
    openSyncAfter = false,
    source: NonNullable<MediaItem['lyricsSource']> = 'manual'
  ) => {
    const check = evaluatePastedLyricsSuspicion(rawText);
    if (check.suspicious && !bypassSuspicion) {
      setSuspicionWarning(check.reason || 'Texto suspeito ou incompleto.');
      return;
    }
    setSuspicionWarning(null);
    await updateMediaMetadata(media.id, { lyrics: rawText, lyricsSource: source });
    setDraft(rawText);
    setHelperOpen(false);
    setClipboardReturnPrompt(false);
    if (openSyncAfter) {
      setEditing(true);
      pushToast('Letra salva e carregada no sincronizador LRC.', 'info');
    } else {
      pushToast('Letra vinculada ✓ e indexada automaticamente para próximas execuções.', 'success');
    }
  };

  const handleReadClipboard = async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        const text = await navigator.clipboard.readText();
        if (text && text.trim()) {
          setHelperText(text);
          setSuspicionWarning(null);
          pushToast('Letra lida da área de transferência. Revise e salve abaixo.', 'info');
          return;
        }
        pushToast('Área de transferência vazia. Cole manualmente no campo abaixo.', 'warning');
      } else {
        pushToast('Leitura automática indisponível neste navegador — cole no campo abaixo.', 'info');
      }
    } catch {
      pushToast('Permissão de área de transferência negada — cole manualmente no campo abaixo.', 'info');
    }
    setHelperOpen(true);
  };

  const handleOpenExternalSearch = (url: string) => {
    setAwaitingExternalReturn(true);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleFetchWithAi = async () => {
    const apiKey = settings.aiLyricsApiKey?.trim();
    if (!apiKey) {
      pushToast('Configure sua chave de API própria em Configurações → Letras com IA (opcional).', 'warning');
      return;
    }
    setAiBusy(true);
    setAiProposal(null);
    try {
      const text = await fetchLyricsWithUserAiKey({
        artist: media.artist,
        title: media.title,
        apiKey,
        endpoint: settings.aiLyricsEndpoint,
        model: settings.aiLyricsModel,
      });
      setAiProposal(text);
      setHelperOpen(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Falha na busca assistida por IA.', 'error');
    } finally {
      setAiBusy(false);
    }
  };

  const handleImportFile = async (file: File) => {
    if (file.size > 1024 * 1024) {
      pushToast('Arquivo de letra muito grande (máx. 1 MB).', 'warning');
      return;
    }
    const text = await file.text();
    const doc = parseLyricsDocument(text);
    setDraft(text);
    await updateMediaMetadata(media.id, { lyrics: text, lyricsSource: 'lrc-file' });
    if (doc.metadata.title || doc.metadata.artist) {
      pushToast(
        `Letra importada (${doc.metadata.title ?? media.title}${doc.metadata.artist ? ` — ${doc.metadata.artist}` : ''}).`,
        'success'
      );
    } else {
      pushToast(`Letras importadas de "${file.name}".`, 'success');
    }
  };

  const handleExportLrc = () => {
    if (parsedLines.length === 0) {
      pushToast('Nenhuma letra cadastrada para exportar.', 'warning');
      return;
    }
    const lrcText = exportLyricsToLrc(
      parsedLines,
      parsedDoc.metadata.title ?? media.title,
      parsedDoc.metadata.artist ?? media.artist,
      parsedDoc.metadata.album ?? media.album,
      Math.round((media.lyricsOffsetSec ?? 0) * 1000)
    );
    const blob = new Blob([lrcText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFilename(media.title)}.lrc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSortDraftChronologically = () => {
    const doc = parseLyricsDocument(draft);
    const sorted = sortLyricsChronologically(doc.lines);
    const formatted = exportLyricsToLrc(
      sorted,
      doc.metadata.title,
      doc.metadata.artist,
      doc.metadata.album,
      doc.metadata.offsetMs
    );
    setDraft(formatted);
    pushToast('Linhas LRC ordenadas cronologicamente.', 'info');
  };

  const handleStampLineInDraft = () => {
    const rawRows = draft.split(/\r?\n/);
    if (tapIdx >= rawRows.length) {
      setTapIdx(0);
      return;
    }
    const tag = formatLrcTimestamp(currentTime);
    const cleaned = rawRows[tapIdx].replace(/^\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]\s*/, '');
    rawRows[tapIdx] = `${tag} ${cleaned}`;
    setDraft(rawRows.join('\n'));
    setTapIdx(Math.min(rawRows.length - 1, tapIdx + 1));
  };

  const highlightColor = accentHex || 'var(--nm-accent-bright)';
  const helperParsed = useMemo(() => parseLyricsDocument(helperText), [helperText]);

  return (
    <div className="w-full flex flex-col gap-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b" style={{ borderColor: 'var(--nm-border-subtle)' }}>
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={lrcInputRef}
            type="file"
            accept=".lrc,.txt"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={lrclibBusy}
            onClick={() => void handleAutoFetchLrclib(parsedLines.length > 0)}
            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
          >
            {lrclibBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            {parsedLines.length > 0 ? 'Atualizar LRCLIB' : 'Buscar LRCLIB'}
          </button>

          <button
            type="button"
            onClick={() => lrcInputRef.current?.click()}
            className="px-2.5 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 cursor-pointer"
            style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
          >
            <Upload className="w-3.5 h-3.5" />
            Importar .LRC/.TXT
          </button>

          <button
            type="button"
            onClick={() => setEditing((e) => !e)}
            className="px-2.5 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 cursor-pointer"
            style={{
              borderColor: editing ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
              color: editing ? 'var(--nm-accent-bright)' : 'var(--nm-text)',
            }}
          >
            <Edit3 className="w-3.5 h-3.5" />
            {editing ? 'Voltar para Exibição' : 'Editar / Sincronizar'}
          </button>

          <button
            type="button"
            onClick={() => setHelperOpen((h) => !h)}
            className="px-2.5 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 cursor-pointer"
            style={{
              borderColor: helperOpen ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
              color: helperOpen ? 'var(--nm-accent-bright)' : 'var(--nm-text)',
            }}
          >
            <Search className="w-3.5 h-3.5" />
            Colar / Web
          </button>

          <button
            type="button"
            onClick={() => setHistoryOpen((h) => !h)}
            className="px-2.5 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 cursor-pointer"
            style={{
              borderColor: historyOpen ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
              color: historyOpen ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)',
            }}
          >
            <History className="w-3.5 h-3.5" />
            Cache offline
          </button>

          {parsedLines.length > 0 && (
            <span
              className="px-2 py-0.5 rounded-md text-[10px] font-semibold inline-flex items-center gap-1"
              style={{ backgroundColor: 'var(--nm-accent-soft)', color: highlightColor }}
            >
              <CheckCircle2 className="w-3 h-3" />
              {media.lyricsSource ? LYRICS_SOURCE_LABELS[media.lyricsSource] : 'Letra vinculada ✓'}
            </span>
          )}

          {parsedLines.length > 0 && (
            <button
              type="button"
              onClick={handleExportLrc}
              className="px-2.5 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 cursor-pointer"
              style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
            >
              <Download className="w-3.5 h-3.5" />
              Exportar .LRC
            </button>
          )}
        </div>

        {/* Sync Offset & Options */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {hasTimedLines && (
            <div className="flex items-center gap-1 rounded-lg border px-1.5 py-0.5" style={{ borderColor: 'var(--nm-border-subtle)' }}>
              <Clock className="w-3 h-3" style={{ color: 'var(--nm-text-muted)' }} />
              <button
                type="button"
                aria-label="Atrasar letra em 0.5s"
                onClick={() => void updateMediaMetadata(media.id, { lyricsOffsetSec: Number(((media.lyricsOffsetSec ?? 0) - 0.5).toFixed(1)) })}
                className="px-1 cursor-pointer"
              >
                -0.5s
              </button>
              <span className="font-mono-tabular" style={{ color: highlightColor }}>
                {offsetSec >= 0 ? `+${offsetSec.toFixed(1)}` : offsetSec.toFixed(1)}s
              </span>
              <button
                type="button"
                aria-label="Adiantar letra em 0.5s"
                onClick={() => void updateMediaMetadata(media.id, { lyricsOffsetSec: Number(((media.lyricsOffsetSec ?? 0) + 0.5).toFixed(1)) })}
                className="px-1 cursor-pointer"
              >
                +0.5s
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => updateSettings({ autoFetchLyricsOnline: !(settings.autoFetchLyricsOnline ?? true) })}
            className="px-2 py-0.5 rounded border cursor-pointer"
            style={{
              borderColor: settings.autoFetchLyricsOnline ?? true ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
              color: settings.autoFetchLyricsOnline ?? true ? highlightColor : 'var(--nm-text-secondary)',
            }}
            title="Buscar letra automaticamente via LRCLIB ao reproduzir"
          >
            Auto LRCLIB {settings.autoFetchLyricsOnline ?? true ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={() => updateSettings({ lyricsKaraokeMode: !settings.lyricsKaraokeMode })}
            className="px-2 py-0.5 rounded border cursor-pointer"
            style={{
              borderColor: settings.lyricsKaraokeMode ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
              color: settings.lyricsKaraokeMode ? highlightColor : 'var(--nm-text-secondary)',
            }}
          >
            Karaokê {settings.lyricsKaraokeMode ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={() => updateSettings({ lyricsFontSize: settings.lyricsFontSize >= 20 ? 14 : settings.lyricsFontSize + 2 })}
            className="px-2 py-0.5 rounded border font-mono-tabular cursor-pointer"
            style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
            title="Alternar tamanho da letra"
          >
            {settings.lyricsFontSize}px
          </button>
        </div>
      </div>

      {lrclibNotice && (
        <div
          className="rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
          style={{
            backgroundColor: 'var(--nm-surface-muted)',
            borderColor:
              lrclibNotice.tone === 'success'
                ? 'var(--nm-success)'
                : lrclibNotice.tone === 'warning'
                ? 'var(--nm-warning)'
                : 'var(--nm-border-subtle)',
            color: 'var(--nm-text-secondary)',
          }}
        >
          <span className="flex items-center gap-1.5">
            {lrclibNotice.tone === 'warning' && <WifiOff className="w-3.5 h-3.5 shrink-0" />}
            {lrclibNotice.message}
          </span>
          <button
            type="button"
            onClick={() => setLrclibNotice(null)}
            className="text-[10px] underline cursor-pointer shrink-0"
          >
            Ocultar
          </button>
        </div>
      )}

      {historyOpen && (
        <div
          className="rounded-xl border p-3 flex flex-col gap-2 text-xs"
          style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">Histórico e cache offline de letras ({historyItems.length})</span>
            <button
              type="button"
              onClick={() => setHistoryOpen(false)}
              className="text-[11px] underline cursor-pointer"
              style={{ color: 'var(--nm-text-secondary)' }}
            >
              Fechar
            </button>
          </div>
          {historyItems.length === 0 ? (
            <p className="text-[11px]" style={{ color: 'var(--nm-text-muted)' }}>
              Nenhuma letra salva no cache local ainda.
            </p>
          ) : (
            <div className="max-h-36 overflow-y-auto flex flex-col gap-1">
              {historyItems.map((entry) => (
                <div
                  key={`${entry.key}-${entry.durationSec}`}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border"
                  style={{ backgroundColor: 'var(--nm-bg)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold truncate">
                      {entry.titleDisplay || entry.titleNorm}
                    </p>
                    <p className="text-[10px] truncate" style={{ color: 'var(--nm-text-muted)' }}>
                      {entry.artistDisplay || entry.artistNorm || 'Artista desconhecido'} ·{' '}
                      {entry.hasTimedLines ? 'Sincronizada (LRC)' : 'Texto simples'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void updateMediaMetadata(media.id, {
                        lyrics: entry.lyrics,
                        lyricsSource: entry.source || 'manual',
                      });
                      setHistoryOpen(false);
                      pushToast('Letra aplicada do cache local ✓', 'success');
                    }}
                    className="px-2 py-1 rounded text-[10px] font-semibold cursor-pointer shrink-0"
                    style={{ backgroundColor: 'var(--nm-accent-soft)', color: highlightColor }}
                  >
                    Aplicar aqui
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {helperOpen && (
        <div
          className="rounded-xl border p-3 flex flex-col gap-2.5 text-xs"
          style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">
              Buscar &amp; Colar Letra — {media.artist} · {media.title}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleOpenExternalSearch(searchLinks.googleUrl)}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                <ExternalLink className="w-3 h-3" />
                Google
              </button>
              <button
                type="button"
                onClick={() => handleOpenExternalSearch(searchLinks.geniusUrl)}
                className="px-2 py-1 rounded-lg border text-[11px] flex items-center gap-1 cursor-pointer"
                style={{ borderColor: 'var(--nm-border-subtle)' }}
              >
                Genius
              </button>
              <button
                type="button"
                onClick={() => handleOpenExternalSearch(searchLinks.vagalumeUrl)}
                className="px-2 py-1 rounded-lg border text-[11px] flex items-center gap-1 cursor-pointer"
                style={{ borderColor: 'var(--nm-border-subtle)' }}
              >
                Vagalume
              </button>
              {settings.aiLyricsEnabled && Boolean(settings.aiLyricsApiKey?.trim()) && (
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() => void handleFetchWithAi()}
                  className="px-2 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                  style={{ borderColor: 'var(--nm-accent-bright)', color: highlightColor }}
                >
                  {aiBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                  Buscar com IA
                </button>
              )}
            </div>
          </div>

          {clipboardReturnPrompt && (
            <div
              className="rounded-lg border px-3 py-2 flex flex-wrap items-center justify-between gap-2"
              style={{ borderColor: 'var(--nm-accent-bright)', backgroundColor: 'var(--nm-accent-soft)' }}
            >
              <span className="text-[11px] font-semibold" style={{ color: 'var(--nm-text)' }}>
                Bem-vindo de volta! Deseja colar a letra copiada?
              </span>
              <button
                type="button"
                onClick={() => void handleReadClipboard()}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                <ClipboardPaste className="w-3 h-3" />
                Colar letra copiada
              </button>
            </div>
          )}

          {aiProposal && (
            <div
              className="rounded-lg border p-2.5 flex flex-col gap-2"
              style={{ borderColor: 'var(--nm-border)', backgroundColor: 'var(--nm-bg)' }}
            >
              <p className="text-[11px] font-semibold" style={{ color: highlightColor }}>
                Proposta gerada via API configurada (revise antes de salvar):
              </p>
              <pre className="max-h-32 overflow-y-auto whitespace-pre-wrap text-[11px] font-sans">{aiProposal}</pre>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAiProposal(null)}
                  className="px-2 py-1 rounded border text-[11px] cursor-pointer"
                  style={{ borderColor: 'var(--nm-border-subtle)' }}
                >
                  Descartar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHelperText(aiProposal);
                    setAiProposal(null);
                  }}
                  className="px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                >
                  Carregar para Revisão
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
              Busque a letra, copie e cole aqui. Timestamps <code>[mm:ss.xx]</code> ativam karaokê; texto simples pode ser sincronizado depois.
            </p>
            <button
              type="button"
              onClick={() => void handleReadClipboard()}
              className="px-2.5 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 cursor-pointer"
              style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
            >
              <ClipboardPaste className="w-3 h-3" />
              Colar
            </button>
          </div>

          <textarea
            rows={4}
            value={helperText}
            onChange={(e) => {
              setHelperText(e.target.value);
              setSuspicionWarning(null);
            }}
            placeholder="Cole aqui a letra simples ou com marcações [mm:ss.xx]..."
            aria-label="Colar letra para busca e visualização local"
            className="w-full rounded-lg border p-2.5 text-xs font-mono-tabular outline-none"
            style={{ backgroundColor: 'var(--nm-bg)', borderColor: 'var(--nm-border-subtle)' }}
          />

          {suspicionWarning && (
            <div
              className="rounded-lg border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
              style={{ borderColor: 'var(--nm-warning)', color: 'var(--nm-warning)' }}
            >
              <span>{suspicionWarning}</span>
              <button
                type="button"
                onClick={() => void applyAndSavePastedLyrics(helperText, true, false)}
                className="px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer"
                style={{ borderColor: 'var(--nm-warning)', color: 'var(--nm-text)' }}
              >
                Confirmar mesmo assim
              </button>
            </div>
          )}

          {helperText.trim() && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                Detectado: {helperParsed.lines.length} linha(s){' '}
                {helperParsed.hasTimedLines ? 'sincronizadas (LRC)' : '(estática / texto simples)'}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {!helperParsed.hasTimedLines && (
                  <button
                    type="button"
                    onClick={() => void applyAndSavePastedLyrics(helperText, false, true)}
                    className="px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer"
                    style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                  >
                    Salvar e Sincronizar Depois
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void applyAndSavePastedLyrics(helperText, false, false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                >
                  Vincular e Salvar Letra
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Parsed LRC Metadata Banner */}
      {(parsedDoc.metadata.title || parsedDoc.metadata.artist || parsedDoc.metadata.by) && !editing && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-[11px]" style={{ backgroundColor: 'var(--nm-bg)', color: 'var(--nm-text-secondary)' }}>
          <span>
            {parsedDoc.metadata.title && <strong>{parsedDoc.metadata.title}</strong>}
            {parsedDoc.metadata.artist && ` · ${parsedDoc.metadata.artist}`}
            {parsedDoc.metadata.album && ` · ${parsedDoc.metadata.album}`}
          </span>
          {parsedDoc.metadata.by && <span>LRC por {parsedDoc.metadata.by}</span>}
        </div>
      )}

      {/* Editor / Tap-to-Sync Mode */}
      {editing ? (
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
            <span>Cole letras simples ou com tags [mm:ss.xx]. Marque timestamps enquanto a música toca.</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleSortDraftChronologically}
                className="px-2 py-1 rounded-lg border text-[11px] flex items-center gap-1 cursor-pointer"
                style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
              >
                <ArrowDownWideNarrow className="w-3 h-3" />
                Ordenar timestamps
              </button>
              <button
                type="button"
                onClick={handleStampLineInDraft}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                <Play className="w-3 h-3" />
                Marcar Linha {tapIdx + 1} ({formatLrcTimestamp(currentTime)})
              </button>
            </div>
          </div>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={8}
            placeholder="[00:12.00] Primeira linha da letra&#10;[00:18.50] Segunda linha..."
            aria-label="Editor de letras da música"
            className="w-full rounded-xl border p-3 text-xs font-mono-tabular outline-none resize-y"
            style={{
              backgroundColor: 'var(--nm-bg)',
              borderColor: 'var(--nm-border-subtle)',
              color: 'var(--nm-text)',
            }}
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setDraft(media.lyrics ?? '');
                setEditing(false);
              }}
              className="px-3 py-1.5 rounded-lg border text-xs cursor-pointer"
              style={{ borderColor: 'var(--nm-border-subtle)' }}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                void updateMediaMetadata(media.id, { lyrics: draft, lyricsSource: 'manual' });
                setEditing(false);
              }}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
              style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
            >
              <Save className="w-3.5 h-3.5" />
              Salvar Letras
            </button>
          </div>
        </div>
      ) : parsedLines.length === 0 ? (
        <div
          className="rounded-xl border p-6 text-center flex flex-col items-center gap-2"
          style={{ backgroundColor: 'var(--nm-bg)', borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
        >
          <Mic2 className="w-7 h-7" style={{ color: highlightColor }} />
          <p className="text-xs font-semibold" style={{ color: 'var(--nm-text)' }}>
            Nenhuma letra vinculada a &ldquo;{media.title}&rdquo;
          </p>
          <p className="text-[11px] max-w-sm">
            Consulte letras sincronizadas no LRCLIB (com cache offline), importe um arquivo .LRC/.TXT ou adicione manualmente.
          </p>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              disabled={lrclibBusy}
              onClick={() => void handleAutoFetchLrclib(true)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
            >
              {lrclibBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              Buscar no LRCLIB
            </button>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 cursor-pointer"
              style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
            >
              <FileText className="w-3.5 h-3.5" />
              Adicionar Manualmente
            </button>
          </div>
        </div>
      ) : (
        <div
          className="max-h-64 overflow-y-auto rounded-xl border px-4 py-3 flex flex-col gap-1.5 text-center"
          style={{ backgroundColor: 'var(--nm-bg)', borderColor: 'var(--nm-border-subtle)' }}
        >
          {!hasTimedLines && (
            <p className="text-[10px] uppercase tracking-wider pb-1" style={{ color: 'var(--nm-text-muted)' }}>
              Letra sem marcação temporal (.TXT)
            </p>
          )}
          {parsedLines.map((line, i) => {
            const isActive = i === activeIndex;
            const isPast = activeIndex >= 0 && i < activeIndex;
            return (
              <button
                key={line.id}
                ref={isActive ? activeLineRef : undefined}
                type="button"
                disabled={line.timeSec === null}
                onClick={() => {
                  if (line.timeSec !== null) seekTo(Math.max(0, line.timeSec - offsetSec));
                }}
                className={`px-3 py-1.5 rounded-lg transition-all text-center ${
                  line.timeSec !== null ? 'cursor-pointer hover:opacity-95' : 'cursor-default'
                }`}
                style={{
                  fontSize: `${isActive && settings.lyricsKaraokeMode ? settings.lyricsFontSize + 2 : settings.lyricsFontSize}px`,
                  fontWeight: isActive ? 700 : 500,
                  color: isActive ? highlightColor : isPast ? 'var(--nm-text-muted)' : 'var(--nm-text)',
                  backgroundColor: isActive && settings.lyricsKaraokeMode ? 'var(--nm-accent-soft)' : 'transparent',
                }}
              >
                {line.text}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
