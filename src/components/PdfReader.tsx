import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Loader2,
  Search,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface PdfReaderProps {
  blobUrl: string;
  docId: string;
  title: string;
}

interface SearchHit {
  page: number;
  snippet: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PdfDocumentProxy = any;

export const PdfReader: React.FC<PdfReaderProps> = ({ blobUrl, docId, title }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfDocRef = useRef<PdfDocumentProxy | null>(null);
  const renderTaskRef = useRef<{ cancel: () => void } | null>(null);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [pageNum, setPageNum] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [scale, setScale] = useState(1.15);
  const [showThumbs, setShowThumbs] = useState(false);
  const [thumbs, setThumbs] = useState<Record<number, string>>({});

  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);

  const bookmarkKey = `nexus_pdf_bookmarks_${docId}`;
  const [bookmarks, setBookmarks] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem(bookmarkKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((n): n is number => typeof n === 'number') : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(bookmarkKey);
      const parsed = raw ? JSON.parse(raw) : [];
      setBookmarks(Array.isArray(parsed) ? parsed.filter((n): n is number => typeof n === 'number') : []);
    } catch {
      setBookmarks([]);
    }
  }, [bookmarkKey]);

  const toggleBookmark = (page: number) => {
    setBookmarks((prev) => {
      const next = prev.includes(page) ? prev.filter((p) => p !== page) : [...prev, page].sort((a, b) => a - b);
      try {
        localStorage.setItem(bookmarkKey, JSON.stringify(next));
      } catch {
        // ignore storage limits
      }
      return next;
    });
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    setThumbs({});
    setSearchHits([]);
    setPageNum(1);
    setPageInput('1');

    (async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/build/pdf.worker.min.mjs',
          import.meta.url
        ).toString();

        const resp = await fetch(blobUrl);
        const buffer = await resp.arrayBuffer();
        const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
        const doc = await loadingTask.promise;
        if (cancelled) {
          void (doc as unknown as { destroy?: () => Promise<void> }).destroy?.();
          return;
        }
        pdfDocRef.current = doc;
        setNumPages(doc.numPages || 1);
        setLoading(false);
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Falha ao carregar o PDF localmente.');
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel?.();
      void pdfDocRef.current?.destroy?.();
      pdfDocRef.current = null;
    };
  }, [blobUrl]);

  const renderPage = useCallback(async (targetPage: number, targetScale: number) => {
    const doc = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas) return;
    try {
      renderTaskRef.current?.cancel?.();
      const page = await doc.getPage(targetPage);
      const viewport = page.getViewport({ scale: targetScale });
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const task = page.render({ canvasContext: ctx, viewport });
      renderTaskRef.current = task;
      await task.promise;
    } catch {
      // Cancelled or interrupted render
    }
  }, []);

  useEffect(() => {
    if (!loading && !errorMsg && numPages > 0) {
      void renderPage(pageNum, scale);
    }
  }, [errorMsg, loading, numPages, pageNum, renderPage, scale]);

  useEffect(() => {
    if (!showThumbs || !pdfDocRef.current || numPages === 0) return;
    let cancelled = false;
    const doc = pdfDocRef.current;

    (async () => {
      const limit = Math.min(numPages, 24);
      for (let p = 1; p <= limit; p++) {
        if (cancelled) return;
        if (thumbs[p]) continue;
        try {
          const page = await doc.getPage(p);
          const vp = page.getViewport({ scale: 0.22 });
          const c = document.createElement('canvas');
          c.width = Math.max(40, Math.floor(vp.width));
          c.height = Math.max(56, Math.floor(vp.height));
          const ctx = c.getContext('2d');
          if (!ctx) continue;
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          if (!cancelled) {
            const url = c.toDataURL('image/jpeg', 0.65);
            setThumbs((prev) => ({ ...prev, [p]: url }));
          }
        } catch {
          // skip failed thumbnail page
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [numPages, showThumbs, thumbs]);

  const goToPage = (next: number) => {
    const clamped = Math.max(1, Math.min(numPages || 1, next));
    setPageNum(clamped);
    setPageInput(String(clamped));
  };

  const handleSearchPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim().toLowerCase();
    const doc = pdfDocRef.current;
    if (!q || !doc) {
      setSearchHits([]);
      return;
    }
    setSearching(true);
    const hits: SearchHit[] = [];
    try {
      const limit = Math.min(numPages, 120);
      for (let p = 1; p <= limit; p++) {
        const page = await doc.getPage(p);
        const content = await page.getTextContent();
        const pageText = (content.items as Array<{ str?: string }>)
          .map((item) => item.str || '')
          .join(' ');
        const idx = pageText.toLowerCase().indexOf(q);
        if (idx !== -1) {
          const start = Math.max(0, idx - 28);
          const end = Math.min(pageText.length, idx + q.length + 42);
          hits.push({
            page: p,
            snippet: `${start > 0 ? '...' : ''}${pageText.slice(start, end)}${end < pageText.length ? '...' : ''}`,
          });
          if (hits.length >= 25) break;
        }
      }
      setSearchHits(hits);
      if (hits.length > 0) {
        goToPage(hits[0].page);
      }
    } finally {
      setSearching(false);
    }
  };

  const isBookmarked = bookmarks.includes(pageNum);

  return (
    <div className="flex flex-col gap-2.5" aria-label={`Leitor PDF: ${title}`}>
      {/* Controls Bar */}
      <div
        className="rounded-xl border p-2 flex flex-wrap items-center justify-between gap-2 text-xs"
        style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={pageNum <= 1}
            aria-label="Página anterior do PDF"
            onClick={() => goToPage(pageNum - 1)}
            className="p-1.5 rounded border cursor-pointer disabled:opacity-40"
            style={{ borderColor: 'var(--nm-border-subtle)' }}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              goToPage(Number(pageInput) || 1);
            }}
            className="flex items-center gap-1 font-mono-tabular"
          >
            <input
              type="number"
              min={1}
              max={Math.max(1, numPages)}
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={() => goToPage(Number(pageInput) || pageNum)}
              aria-label="Ir para página do PDF"
              className="w-12 px-1.5 py-0.5 rounded border text-center outline-none"
              style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
            />
            <span style={{ color: 'var(--nm-text-secondary)' }}>/ {numPages || '—'}</span>
          </form>

          <button
            type="button"
            disabled={pageNum >= numPages}
            aria-label="Próxima página do PDF"
            onClick={() => goToPage(pageNum + 1)}
            className="p-1.5 rounded border cursor-pointer disabled:opacity-40"
            style={{ borderColor: 'var(--nm-border-subtle)' }}
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => toggleBookmark(pageNum)}
            aria-label={isBookmarked ? 'Remover marcador da página' : 'Marcar página'}
            className="px-2 py-1 rounded border flex items-center gap-1 cursor-pointer"
            style={{
              borderColor: isBookmarked ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
              color: isBookmarked ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)',
            }}
          >
            <Bookmark className="w-3.5 h-3.5" fill={isBookmarked ? 'currentColor' : 'none'} />
            <span className="hidden sm:inline">{isBookmarked ? 'Marcada' : 'Marcar'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowThumbs((t) => !t)}
            aria-pressed={showThumbs}
            className="px-2 py-1 rounded border flex items-center gap-1 cursor-pointer"
            style={{
              borderColor: showThumbs ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
              color: showThumbs ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)',
            }}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Miniaturas</span>
          </button>
        </div>

        {/* Search & Zoom */}
        <div className="flex flex-wrap items-center gap-1.5">
          <form onSubmit={(e) => void handleSearchPdf(e)} className="flex items-center gap-1">
            <div className="relative">
              <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2" style={{ color: 'var(--nm-text-muted)' }} />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar no PDF..."
                aria-label="Buscar texto no PDF"
                className="pl-6 pr-2 py-1 rounded border text-[11px] w-32 sm:w-40 outline-none"
                style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="px-2 py-1 rounded text-[11px] font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
            >
              {searching ? '...' : 'Ir'}
            </button>
          </form>

          <button
            type="button"
            aria-label="Diminuir zoom do PDF"
            onClick={() => setScale((s) => Math.max(0.6, Number((s - 0.15).toFixed(2))))}
            className="p-1.5 rounded border cursor-pointer"
            style={{ borderColor: 'var(--nm-border-subtle)' }}
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono-tabular text-[11px] min-w-[40px] text-center">{Math.round(scale * 100)}%</span>
          <button
            type="button"
            aria-label="Aumentar zoom do PDF"
            onClick={() => setScale((s) => Math.min(2.2, Number((s + 0.15).toFixed(2))))}
            className="p-1.5 rounded border cursor-pointer"
            style={{ borderColor: 'var(--nm-border-subtle)' }}
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Bookmarks & Search Hits */}
      {(bookmarks.length > 0 || searchHits.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {bookmarks.map((p) => (
            <button
              key={`bm-${p}`}
              type="button"
              onClick={() => goToPage(p)}
              className="px-2 py-0.5 rounded-full border flex items-center gap-1 cursor-pointer"
              style={{
                borderColor: p === pageNum ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                color: p === pageNum ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)',
                backgroundColor: 'var(--nm-surface)',
              }}
            >
              <Bookmark className="w-2.5 h-2.5" fill="currentColor" />
              Pág. {p}
            </button>
          ))}
          {searchHits.map((hit, idx) => (
            <button
              key={`hit-${hit.page}-${idx}`}
              type="button"
              onClick={() => goToPage(hit.page)}
              title={hit.snippet}
              className="px-2 py-0.5 rounded border truncate max-w-[200px] cursor-pointer"
              style={{
                borderColor: hit.page === pageNum ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                backgroundColor: 'var(--nm-accent-soft)',
                color: 'var(--nm-text)',
              }}
            >
              Pág. {hit.page}: {hit.snippet}
            </button>
          ))}
        </div>
      )}

      {/* Main Stage (+ Optional Thumbnail Rail) */}
      <div className="flex gap-3 min-h-[48vh] max-h-[62vh]">
        {showThumbs && numPages > 0 && (
          <div
            className="w-24 shrink-0 overflow-y-auto rounded-lg border p-1.5 flex flex-col gap-2"
            style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
          >
            {Array.from({ length: Math.min(numPages, 24) }, (_, i) => i + 1).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => goToPage(p)}
                className="rounded border p-1 flex flex-col items-center gap-1 cursor-pointer"
                style={{
                  borderColor: p === pageNum ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                  backgroundColor: p === pageNum ? 'var(--nm-accent-soft)' : 'var(--nm-surface)',
                }}
              >
                {thumbs[p] ? (
                  <img src={thumbs[p]} alt={`Página ${p}`} className="w-full rounded object-contain bg-white" />
                ) : (
                  <div className="w-full h-16 rounded bg-white/10 flex items-center justify-center text-[10px]">
                    {p}
                  </div>
                )}
                <span className="text-[10px] font-mono-tabular">Pág. {p}</span>
              </button>
            ))}
          </div>
        )}

        <div
          className="flex-1 overflow-auto rounded-lg border flex items-start justify-center p-3"
          style={{ backgroundColor: '#1a1a1e', borderColor: 'var(--nm-border-subtle)' }}
        >
          {loading ? (
            <div className="py-16 flex flex-col items-center gap-2 text-xs text-white/75">
              <Loader2 className="w-6 h-6 animate-spin" />
              <span>Renderizando PDF localmente...</span>
            </div>
          ) : errorMsg ? (
            <div className="py-12 text-center text-xs text-rose-300 space-y-1">
              <p className="font-semibold">Não foi possível renderizar este PDF no leitor interno.</p>
              <p className="opacity-80">{errorMsg}</p>
            </div>
          ) : (
            <canvas ref={canvasRef} className="rounded shadow-lg bg-white max-w-full h-auto" />
          )}
        </div>
      </div>
    </div>
  );
};
