import React, { useMemo, useState } from 'react';
import { Code2, Copy, Download, FileText, Hash, Sparkles, Trash2 } from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { formatBytes } from '../utils/classifier';
import { analyzeTextTokens, TokenKind } from '../utils/tokenizer';

const SAMPLE_TEXT = `[00:08.50] Sombra e luz ecoam na arquitetura local do NEXUS MEDIA
[00:14.20] Processamento 100% offline: 0 bytes enviados para servidores!
日本語テスト · UTF-8 bytes & subword BPE segmentation 2026.`;

const KIND_STYLES: Record<TokenKind, { bg: string; fg: string; label: string }> = {
  word: { bg: 'rgba(59, 130, 246, 0.16)', fg: '#93C5FD', label: 'Palavra' },
  subword: { bg: 'rgba(168, 85, 247, 0.18)', fg: '#D8B4FE', label: 'Subpalavra' },
  number: { bg: 'rgba(16, 185, 129, 0.18)', fg: '#6EE7B7', label: 'Número' },
  punct: { bg: 'rgba(245, 158, 11, 0.18)', fg: '#FCD34D', label: 'Pontuação' },
  cjk: { bg: 'rgba(244, 63, 94, 0.18)', fg: '#FDA4AF', label: 'CJK' },
  whitespace: { bg: 'rgba(148, 163, 184, 0.12)', fg: '#94A3B8', label: 'Espaço' },
};

export const TokenizerView: React.FC = () => {
  const { library, pushToast, resolvedTheme } = useNexus();
  const [text, setText] = useState(SAMPLE_TEXT);
  const [showWhitespace, setShowWhitespace] = useState(false);

  const textLibrarySources = useMemo(
    () =>
      library.filter(
        (m) =>
          !m.isSeed &&
          ((typeof m.lyrics === 'string' && m.lyrics.trim().length > 0) ||
            (typeof m.textPreview === 'string' && m.textPreview.trim().length > 0))
      ),
    [library]
  );

  const report = useMemo(() => analyzeTextTokens(text), [text]);
  const visibleTokens = useMemo(
    () => (showWhitespace ? report.tokens : report.tokens.filter((t) => t.kind !== 'whitespace')),
    [report.tokens, showWhitespace]
  );

  const handleLoadFromLibrary = (itemId: string) => {
    const found = textLibrarySources.find((m) => m.id === itemId);
    if (!found) return;
    const content = found.lyrics?.trim() || found.textPreview?.trim() || '';
    setText(content);
    pushToast(`Texto de "${found.title}" carregado no Tokenizador.`, 'success');
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      sourceApp: 'NEXUS MEDIA',
      summary: {
        chars: report.chars,
        bytesUtf8: report.bytesUtf8,
        words: report.words,
        lines: report.lines,
        punctCount: report.punctCount,
        nonSpaceTokens: report.nonSpaceTokens,
        totalTokens: report.totalTokens,
        avgCharsPerToken: report.avgCharsPerToken,
      },
      topFrequencies: report.topFrequencies,
      tokens: report.tokens,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexus-tokens-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Relatório de tokens (.JSON) exportado localmente.', 'success');
  };

  const handleCopySummary = async () => {
    const summary = `Tokens: ${report.nonSpaceTokens} · Bytes UTF-8: ${report.bytesUtf8} · Caracteres: ${report.chars} · Palavras: ${report.words} · Média chars/token: ${report.avgCharsPerToken}`;
    try {
      await navigator.clipboard.writeText(summary);
      pushToast('Resumo copiado para a área de transferência.', 'success');
    } catch {
      pushToast('Não foi possível acessar a área de transferência.', 'warning');
    }
  };

  return (
    <div className="flex flex-col gap-5 nm-animate-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2" style={{ color: 'var(--nm-text)' }}>
            <Code2 className="w-6 h-6" style={{ color: 'var(--nm-accent-bright)' }} />
            Tokenizador Local & Analisador UTF-8
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--nm-text-secondary)' }}>
            Segmentação heurística BPE/CJK em tempo real para letras, legendas, documentos e textos — 100% no navegador.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopySummary()}
            className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
          >
            <Copy className="w-3.5 h-3.5" />
            Copiar Resumo
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
          >
            <Download className="w-3.5 h-3.5" />
            Exportar .JSON
          </button>
        </div>
      </div>

      {/* Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {[
          { label: 'Tokens', value: report.nonSpaceTokens.toLocaleString('pt-BR') },
          { label: 'Bytes UTF-8', value: `${report.bytesUtf8.toLocaleString('pt-BR')} (${formatBytes(report.bytesUtf8)})` },
          { label: 'Caracteres', value: report.chars.toLocaleString('pt-BR') },
          { label: 'Palavras', value: report.words.toLocaleString('pt-BR') },
          { label: 'Linhas', value: report.lines.toLocaleString('pt-BR') },
          { label: 'Chars / Token', value: report.avgCharsPerToken.toFixed(2) },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border p-3 flex flex-col gap-0.5"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
          >
            <span className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
              {stat.label}
            </span>
            <span className="font-mono-tabular text-sm font-bold truncate" style={{ color: 'var(--nm-text)' }}>
              {stat.value}
            </span>
          </div>
        ))}
      </div>

      {/* Source selector & Editor */}
      <div
        className="rounded-2xl border p-4 flex flex-col gap-3"
        style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-xs">
              <FileText className="w-3.5 h-3.5" style={{ color: 'var(--nm-accent-bright)' }} />
              <span style={{ color: 'var(--nm-text-secondary)' }}>Carregar da biblioteca:</span>
              <select
                aria-label="Carregar texto da biblioteca"
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) handleLoadFromLibrary(e.target.value);
                  e.target.value = '';
                }}
                className="px-2.5 py-1.5 rounded-lg border text-xs outline-none max-w-[240px]"
                style={{
                  backgroundColor: 'var(--nm-surface-muted)',
                  borderColor: 'var(--nm-border-subtle)',
                  color: 'var(--nm-text)',
                }}
              >
                <option value="">
                  {textLibrarySources.length > 0
                    ? `Selecionar (${textLibrarySources.length} item(ns))...`
                    : 'Nenhuma letra/documento na biblioteca'}
                </option>
                {textLibrarySources.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} ({m.lyrics ? 'Letra' : m.format})
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => setText(SAMPLE_TEXT)}
              className="px-2.5 py-1 rounded-lg border text-[11px] flex items-center gap-1 cursor-pointer"
              style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
            >
              <Sparkles className="w-3 h-3" />
              Exemplo
            </button>
            <button
              type="button"
              onClick={() => setText('')}
              className="px-2.5 py-1 rounded-lg border text-[11px] flex items-center gap-1 cursor-pointer"
              style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
            >
              <Trash2 className="w-3 h-3" />
              Limpar
            </button>
          </div>

          <label className="flex items-center gap-1.5 text-xs cursor-pointer" style={{ color: 'var(--nm-text-secondary)' }}>
            <input
              type="checkbox"
              checked={showWhitespace}
              onChange={(e) => setShowWhitespace(e.target.checked)}
            />
            Mostrar espaços/quebras
          </label>
        </div>

        <textarea
          aria-label="Texto para análise de tokens"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          placeholder="Cole letras LRC, legendas SRT/VTT, trechos de PDF ou qualquer texto para inspecionar tokens e bytes UTF-8..."
          className="w-full rounded-xl border p-3 text-xs font-mono-tabular outline-none resize-y"
          style={{
            backgroundColor: 'var(--nm-surface-muted)',
            borderColor: 'var(--nm-border-subtle)',
            color: 'var(--nm-text)',
          }}
        />
      </div>

      {/* Token Visualization & Top Frequencies */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section
          aria-label="Visualização colorida de tokens"
          className="lg:col-span-8 rounded-2xl border p-4 flex flex-col gap-3"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold flex items-center gap-1.5" style={{ color: 'var(--nm-text)' }}>
              <Hash className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
              Mapa de Tokens ({visibleTokens.length})
            </h2>
            <div className="flex flex-wrap items-center gap-1.5">
              {(Object.entries(KIND_STYLES) as [TokenKind, { bg: string; fg: string; label: string }][]).map(
                ([kind, st]) => (
                  <span
                    key={kind}
                    className="px-2 py-0.5 rounded text-[10px] font-medium"
                    style={{
                      backgroundColor: st.bg,
                      color: resolvedTheme.isDark ? st.fg : 'var(--nm-text)',
                    }}
                  >
                    {st.label}
                  </span>
                )
              )}
            </div>
          </div>

          {visibleTokens.length === 0 ? (
            <p className="text-xs py-8 text-center" style={{ color: 'var(--nm-text-secondary)' }}>
              Digite ou carregue um texto acima para inspecionar a segmentação de tokens.
            </p>
          ) : (
            <div
              className="rounded-xl border p-3 max-h-80 overflow-y-auto flex flex-wrap gap-1.5 items-start content-start"
              style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
            >
              {visibleTokens.slice(0, 600).map((tok) => {
                const st = KIND_STYLES[tok.kind];
                const display =
                  tok.kind === 'whitespace'
                    ? tok.text.replace(/\n/g, '↵').replace(/\t/g, '→').replace(/ /g, '·')
                    : tok.text;
                return (
                  <span
                    key={tok.index}
                    title={`#${tok.index} · ${st.label} · ${tok.bytes} byte(s) UTF-8`}
                    className="px-1.5 py-0.5 rounded font-mono-tabular text-[11px] border"
                    style={{
                      backgroundColor: st.bg,
                      borderColor: 'rgba(255,255,255,0.08)',
                      color: resolvedTheme.isDark ? st.fg : 'var(--nm-text)',
                    }}
                  >
                    {display}
                  </span>
                );
              })}
              {visibleTokens.length > 600 && (
                <span className="text-[11px] px-2 py-1" style={{ color: 'var(--nm-text-secondary)' }}>
                  +{visibleTokens.length - 600} token(s) omitidos da prévia (completos no .JSON).
                </span>
              )}
            </div>
          )}
        </section>

        <section
          aria-label="Tokens mais frequentes"
          className="lg:col-span-4 rounded-2xl border p-4 flex flex-col gap-3"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
        >
          <h2 className="text-sm font-semibold" style={{ color: 'var(--nm-text)' }}>
            Frequência de Tokens
          </h2>
          {report.topFrequencies.length === 0 ? (
            <p className="text-xs py-6 text-center" style={{ color: 'var(--nm-text-secondary)' }}>
              Sem tokens analisados.
            </p>
          ) : (
            <div className="flex flex-col gap-1.5 max-h-80 overflow-y-auto">
              {report.topFrequencies.map((item, idx) => (
                <div
                  key={`${item.kind}-${item.token}-${idx}`}
                  className="rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[10px] font-mono-tabular w-4" style={{ color: 'var(--nm-text-muted)' }}>
                      {idx + 1}
                    </span>
                    <span className="font-mono-tabular truncate" style={{ color: 'var(--nm-text)' }}>
                      {item.token}
                    </span>
                  </div>
                  <span className="font-mono-tabular text-[11px] font-semibold shrink-0" style={{ color: 'var(--nm-accent-bright)' }}>
                    {item.count}×
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
