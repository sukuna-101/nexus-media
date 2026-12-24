import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, ListMusic, Play, Plus, Trash2, X } from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { formatDuration } from '../utils/classifier';
import { MediaArtwork } from './NeutralCover';

interface QueueDrawerProps {
  open: boolean;
  onClose: () => void;
}

export const QueueDrawer: React.FC<QueueDrawerProps> = ({ open, onClose }) => {
  const { queue, currentMedia, playItem, removeFromQueue, clearQueue, reorderQueue, setActiveSection, openAddContentModal } =
    useNexus();
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dropIdx, setDropIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Fila de Reprodução"
      className="fixed inset-0 z-50 hidden md:flex items-stretch justify-end bg-black/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-sm max-h-[82vh] md:max-h-none md:h-full rounded-t-2xl md:rounded-none border-t md:border-t-0 md:border-l p-4 pb-safe flex flex-col gap-3 nm-animate-in"
        style={{
          backgroundColor: 'var(--nm-surface)',
          borderColor: 'var(--nm-border)',
          boxShadow: 'var(--nm-shadow)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:hidden w-10 h-1 rounded-full mx-auto mb-1" style={{ backgroundColor: 'var(--nm-border)' }} />

        <div className="flex items-center justify-between gap-2 pb-2.5 border-b" style={{ borderColor: 'var(--nm-border-subtle)' }}>
          <div className="flex items-center gap-2 min-w-0">
            <ListMusic className="w-4 h-4 shrink-0" style={{ color: 'var(--nm-accent-bright)' }} />
            <h2 className="text-sm font-semibold truncate" style={{ color: 'var(--nm-text)' }}>
              Fila de Reprodução ({queue.length})
            </h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {queue.length > 0 && (
              <button
                type="button"
                onClick={clearQueue}
                className="px-2 py-1 rounded-lg border text-[11px] font-medium hover:opacity-85 cursor-pointer"
                style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-error)' }}
              >
                Limpar fila
              </button>
            )}
            <button
              type="button"
              aria-label="Fechar fila"
              onClick={onClose}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:opacity-80 cursor-pointer"
              style={{ color: 'var(--nm-text-secondary)', backgroundColor: 'var(--nm-surface-muted)' }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <p className="text-[10.5px]" style={{ color: 'var(--nm-text-muted)' }}>
          Arraste os itens ou use Alt + Seta ↑/↓ (e Delete para remover).
        </p>

        <div className="flex-1 overflow-y-auto divide-y pr-0.5" style={{ borderColor: 'var(--nm-border-subtle)' }}>
          {queue.length === 0 ? (
            <div className="py-10 px-4 text-center flex flex-col items-center gap-3">
              <div
                className="w-11 h-11 rounded-full border flex items-center justify-center"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
              >
                <ListMusic className="w-5 h-5" style={{ color: 'var(--nm-text-secondary)' }} />
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--nm-text-secondary)' }}>
                Sua fila está vazia no momento. Escolha uma faixa da biblioteca ou adicione arquivos do seu dispositivo.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    openAddContentModal('files');
                  }}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar conteúdo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    setActiveSection('musicas');
                  }}
                  className="px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer"
                  style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                >
                  Explorar Músicas
                </button>
              </div>
            </div>
          ) : (
            queue.map((item, idx) => {
              const active = currentMedia?.id === item.id;
              const isDropTarget = dropIdx === idx && dragIdx !== null && dragIdx !== idx;
              return (
                <div
                  key={item.id}
                  draggable
                  tabIndex={0}
                  onDragStart={(e) => {
                    setDragIdx(idx);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dropIdx !== idx) setDropIdx(idx);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragIdx !== null && dragIdx !== idx) {
                      reorderQueue(dragIdx, idx);
                    }
                    setDragIdx(null);
                    setDropIdx(null);
                  }}
                  onDragEnd={() => {
                    setDragIdx(null);
                    setDropIdx(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.altKey && e.key === 'ArrowUp' && idx > 0) {
                      e.preventDefault();
                      reorderQueue(idx, idx - 1);
                    } else if (e.altKey && e.key === 'ArrowDown' && idx < queue.length - 1) {
                      e.preventDefault();
                      reorderQueue(idx, idx + 1);
                    } else if (e.key === 'Delete' || e.key === 'Backspace') {
                      e.preventDefault();
                      removeFromQueue(item.id);
                    }
                  }}
                  className="py-2.5 flex items-center justify-between gap-2 text-xs rounded-lg px-1.5 outline-none focus-visible:ring-1"
                  style={{
                    backgroundColor: active ? 'var(--nm-accent-soft)' : 'transparent',
                    borderTop: isDropTarget ? '2px solid var(--nm-accent-bright)' : undefined,
                  }}
                >
                  <GripVertical
                    aria-hidden="true"
                    className="w-3.5 h-3.5 shrink-0 cursor-grab"
                    style={{ color: 'var(--nm-text-muted)' }}
                  />
                  <button
                    type="button"
                    onClick={() => void playItem(item)}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div
                      className="w-9 h-9 rounded-md overflow-hidden shrink-0 border"
                      style={{ borderColor: 'var(--nm-border-subtle)' }}
                    >
                      <MediaArtwork
                        src={item.coverUrl}
                        alt={item.title}
                        kind={item.category}
                        className="w-full h-full object-cover"
                        iconSize={16}
                      />
                    </div>
                    <div className="min-w-0">
                      <p
                        className="font-semibold truncate"
                        style={{ color: active ? 'var(--nm-accent-bright)' : 'var(--nm-text)' }}
                      >
                        {item.title}
                      </p>
                      <p className="text-[11px] truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                        {item.artist} · {formatDuration(item.durationSec)}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      aria-label={`Subir ${item.title} na fila`}
                      disabled={idx === 0}
                      onClick={() => reorderQueue(idx, idx - 1)}
                      className="p-1.5 rounded hover:opacity-80 disabled:opacity-30 cursor-pointer"
                      style={{ color: 'var(--nm-text-secondary)' }}
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Descer ${item.title} na fila`}
                      disabled={idx === queue.length - 1}
                      onClick={() => reorderQueue(idx, idx + 1)}
                      className="p-1.5 rounded hover:opacity-80 disabled:opacity-30 cursor-pointer"
                      style={{ color: 'var(--nm-text-secondary)' }}
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Tocar ${item.title}`}
                      onClick={() => void playItem(item)}
                      className="p-1.5 rounded hover:opacity-80 cursor-pointer"
                      style={{ color: active ? 'var(--nm-accent-bright)' : 'var(--nm-text-secondary)' }}
                    >
                      <Play className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remover ${item.title} da fila`}
                      onClick={() => removeFromQueue(item.id)}
                      className="p-1.5 rounded hover:opacity-80 cursor-pointer"
                      style={{ color: 'var(--nm-error)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
