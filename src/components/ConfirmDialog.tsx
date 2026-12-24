import React, { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
}

interface ConfirmDialogProps {
  dialog: ConfirmDialogState | null;
  onClose: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({ dialog, onClose }) => {
  useEffect(() => {
    if (!dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog, onClose]);

  if (!dialog) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="nm-confirm-title"
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border p-5 flex flex-col gap-4 nm-animate-in pb-safe"
        style={{
          backgroundColor: 'var(--nm-surface-elevated)',
          borderColor: 'var(--nm-border)',
          color: 'var(--nm-text)',
          boxShadow: 'var(--nm-shadow)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1 rounded-full mx-auto -mt-1" style={{ backgroundColor: 'var(--nm-border)' }} />
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
              style={{
                backgroundColor: dialog.destructive ? 'var(--nm-error-bg)' : 'var(--nm-accent-soft)',
                color: dialog.destructive ? 'var(--nm-error)' : 'var(--nm-accent-bright)',
              }}
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
            <h2 id="nm-confirm-title" className="font-display text-lg font-bold leading-tight">
              {dialog.title}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Fechar confirmação"
            onClick={onClose}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:opacity-80 cursor-pointer"
            style={{ color: 'var(--nm-text-secondary)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs leading-relaxed" style={{ color: 'var(--nm-text-secondary)' }}>
          {dialog.message}
        </p>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-lg border text-xs font-medium cursor-pointer transition-colors hover:opacity-90"
            style={{
              backgroundColor: 'var(--nm-surface)',
              borderColor: 'var(--nm-border-subtle)',
              color: 'var(--nm-text)',
            }}
          >
            {dialog.cancelLabel ?? 'Cancelar'}
          </button>
          <button
            type="button"
            onClick={() => {
              void dialog.onConfirm();
              onClose();
            }}
            className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-transform active:scale-[0.98]"
            style={{
              backgroundColor: 'var(--nm-accent)',
              color: 'var(--nm-accent-btn-text)',
            }}
          >
            {dialog.confirmLabel ?? 'Confirmar'}
          </button>
        </div>
      </div>
    </div>
  );
};
