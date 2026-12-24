import React, { useEffect, useState } from 'react';
import { Check, Globe, Loader2, Pencil, Save, X } from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { MediaItem } from '../types/media';
import { lookupOnlineTrackMetadata, OnlineTrackMatch } from '../utils/metadataLookup';

interface QuickMetadataEditModalProps {
  media: MediaItem | null;
  onClose: () => void;
}

export const QuickMetadataEditModal: React.FC<QuickMetadataEditModalProps> = ({ media, onClose }) => {
  const { updateMediaMetadata, pushToast } = useNexus();
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [matches, setMatches] = useState<OnlineTrackMatch[]>([]);

  useEffect(() => {
    if (!media) return;
    setTitle(media.title);
    setArtist(media.artist);
    setAlbum(media.album);
    setMatches([]);
    setLookupError(null);
  }, [media]);

  if (!media) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateMediaMetadata(media.id, {
      title: title.trim() || media.title,
      artist: artist.trim() || 'Artista Desconhecido',
      album: album.trim() || 'Importados',
    });
    onClose();
  };

  const handleLookupOnline = async () => {
    setLookupBusy(true);
    setLookupError(null);
    setMatches([]);
    try {
      const results = await lookupOnlineTrackMetadata(title || media.title, artist || media.artist);
      if (results.length === 0) {
        setLookupError('Nenhuma correspondência encontrada no MusicBrainz para este título.');
      } else {
        setMatches(results);
      }
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Erro ao consultar MusicBrainz.');
    } finally {
      setLookupBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(6px)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Editar metadados da faixa"
    >
      <div
        className="w-full max-w-md rounded-2xl border p-5 flex flex-col gap-4 shadow-2xl"
        style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Pencil className="w-4 h-4 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />
            <h3 className="text-sm font-semibold truncate">Editar Metadados da Faixa</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar edição de metadados"
            className="p-1.5 rounded-lg hover:opacity-80 cursor-pointer"
            style={{ color: 'var(--nm-text-secondary)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {media.metadataInferred && (
          <div
            className="px-3 py-2 rounded-xl border text-[11px]"
            style={{
              backgroundColor: 'var(--nm-surface-muted)',
              borderColor: 'var(--nm-border-subtle)',
              color: 'var(--nm-text-secondary)',
            }}
          >
            Estes metadados foram inferidos automaticamente <strong>do nome do arquivo</strong>. Você pode ajustá-los abaixo.
          </div>
        )}

        <form onSubmit={(e) => void handleSave(e)} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-xs">
            <span style={{ color: 'var(--nm-text-secondary)' }}>Título</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="px-3 py-2 rounded-xl border text-xs outline-none"
              style={{
                backgroundColor: 'var(--nm-bg)',
                borderColor: 'var(--nm-border-subtle)',
                color: 'var(--nm-text)',
              }}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span style={{ color: 'var(--nm-text-secondary)' }}>Artista</span>
            <input
              type="text"
              value={artist}
              onChange={(e) => setArtist(e.target.value)}
              className="px-3 py-2 rounded-xl border text-xs outline-none"
              style={{
                backgroundColor: 'var(--nm-bg)',
                borderColor: 'var(--nm-border-subtle)',
                color: 'var(--nm-text)',
              }}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span style={{ color: 'var(--nm-text-secondary)' }}>Álbum</span>
            <input
              type="text"
              value={album}
              onChange={(e) => setAlbum(e.target.value)}
              className="px-3 py-2 rounded-xl border text-xs outline-none"
              style={{
                backgroundColor: 'var(--nm-bg)',
                borderColor: 'var(--nm-border-subtle)',
                color: 'var(--nm-text)',
              }}
            />
          </label>

          {/* Optional online lookup (OFF by default, runs only when user explicitly clicks) */}
          <div className="pt-1 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => void handleLookupOnline()}
              disabled={lookupBusy}
              className="px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90"
              style={{
                borderColor: 'var(--nm-border-subtle)',
                backgroundColor: 'var(--nm-surface-muted)',
                color: 'var(--nm-accent-bright)',
              }}
            >
              {lookupBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
              Buscar metadados online (MusicBrainz)
            </button>

            {lookupError && (
              <p className="text-[11px]" style={{ color: 'var(--nm-warning)' }}>
                {lookupError}
              </p>
            )}

            {matches.length > 0 && (
              <div className="max-h-36 overflow-y-auto flex flex-col gap-1.5">
                {matches.map((m, i) => (
                  <div
                    key={`${m.title}-${m.artist}-${i}`}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-[11px]"
                    style={{ borderColor: 'var(--nm-border-subtle)', backgroundColor: 'var(--nm-bg)' }}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{m.title}</p>
                      <p className="truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                        {m.artist}
                        {m.album ? ` · ${m.album}` : ''}
                        {m.year ? ` (${m.year})` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTitle(m.title);
                        setArtist(m.artist);
                        if (m.album) setAlbum(m.album);
                        setMatches([]);
                        pushToast('Proposta aplicada no formulário. Clique em Salvar para confirmar.', 'info');
                      }}
                      className="px-2 py-1 rounded-md text-[11px] font-semibold shrink-0 flex items-center gap-1 cursor-pointer"
                      style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                    >
                      <Check className="w-3 h-3" />
                      Usar
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border text-xs cursor-pointer"
              style={{ borderColor: 'var(--nm-border-subtle)' }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
            >
              <Save className="w-3.5 h-3.5" />
              Salvar Alterações
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
