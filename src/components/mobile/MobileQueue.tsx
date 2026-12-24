import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, ListMusic, Trash2, X } from 'lucide-react';
import { MediaArtwork } from '../NeutralCover';
import { useNexus } from '../../context/NexusContext';
import { formatDuration } from '../../utils/classifier';
import { MobileSurfacePalette } from '../../utils/mobileMusicData';

interface MobileQueueProps {
  open: boolean;
  onClose: () => void;
  palette: MobileSurfacePalette;
}

export const MobileQueue: React.FC<MobileQueueProps> = ({ open, onClose, palette }) => {
  const { queue, currentMedia, playItem, removeFromQueue, reorderQueue, clearQueue } = useNexus();
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dropIdx, setDropIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Fila de Reprodução móvel"
      className="fixed inset-0 z-50 md:hidden flex items-end bg-black/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-h-[78vh] rounded-t-3xl p-4 pb-safe flex flex-col gap-3 nm-animate-in"
        style={{
          backgroundColor: palette.surfaceElevated,
          borderTop: `1px solid ${palette.borderSubtle}`,
          color: palette.text,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full mx-auto" style={{ backgroundColor: palette.borderSubtle }} />

        <div className="flex items-center justify-between pb-2" style={{ borderBottom: `1px solid ${palette.borderSubtle}` }}>
          <div className="flex items-center gap-2">
            <ListMusic className="w-4 h-4" style={{ color: palette.accent }} />
            <h2 className="text-sm font-bold tabular-nums">
              Fila de reprodução ({queue.length})
            </h2>
          </div>
          <div className="flex items-center gap-1">
            {queue.length > 0 && (
              <button
                type="button"
                onClick={() => clearQueue()}
                className="min-h-[36px] px-2.5 rounded-full text-xs font-semibold cursor-pointer"
                style={{ color: '#FB7185' }}
              >
                Limpar
              </button>
            )}
            <button
              type="button"
              aria-label="Fechar fila de reprodução"
              onClick={onClose}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full cursor-pointer"
              style={{ color: palette.textSecondary }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto flex flex-col gap-1">
          {queue.length === 0 ? (
            <p className="text-xs text-center py-8" style={{ color: palette.textSecondary }}>
              Sua fila de reprodução está vazia.
            </p>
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
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl outline-none"
                  style={{
                    backgroundColor: active ? palette.accentSoft : 'transparent',
                    borderTop: isDropTarget ? `2px solid ${palette.accent}` : undefined,
                  }}
                >
                  <GripVertical aria-hidden="true" className="w-3.5 h-3.5 shrink-0" style={{ color: palette.textMuted }} />
                  <button
                    type="button"
                    onClick={() => void playItem(item)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <MediaArtwork
                      src={item.coverUrl}
                      alt={item.title}
                      kind="music"
                      iconSize={16}
                      className="w-10 h-10 rounded-lg object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        className="text-sm font-semibold truncate"
                        style={{ color: active ? palette.accent : palette.text }}
                      >
                        {item.title}
                      </p>
                      <p className="text-xs truncate tabular-nums" style={{ color: palette.textSecondary }}>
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
                      className="min-w-[34px] min-h-[40px] flex items-center justify-center disabled:opacity-25 cursor-pointer"
                      style={{ color: palette.textSecondary }}
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Descer ${item.title} na fila`}
                      disabled={idx === queue.length - 1}
                      onClick={() => reorderQueue(idx, idx + 1)}
                      className="min-w-[34px] min-h-[40px] flex items-center justify-center disabled:opacity-25 cursor-pointer"
                      style={{ color: palette.textSecondary }}
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remover ${item.title} da fila`}
                      onClick={() => removeFromQueue(item.id)}
                      className="min-w-[36px] min-h-[40px] flex items-center justify-center cursor-pointer"
                      style={{ color: '#FB7185' }}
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
