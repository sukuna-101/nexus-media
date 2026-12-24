import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';
import { useNexus } from '../context/NexusContext';

const SHORTCUT_GROUPS = [
  {
    title: 'Reprodução',
    items: [
      { keys: ['Espaço'], desc: 'Tocar / Pausar faixa atual' },
      { keys: ['→', '←'], desc: 'Avançar ou retroceder 5 segundos' },
      { keys: ['Shift', '→ / ←'], desc: 'Avançar ou retroceder 30 segundos' },
      { keys: ['↑', '↓'], desc: 'Aumentar ou diminuir volume (+5% / -5%)' },
      { keys: ['M'], desc: 'Silenciar / Ativar som' },
      { keys: ['N'], desc: 'Próxima faixa da fila' },
      { keys: ['L'], desc: 'Alternar modo de repetição (Desligado / Tudo / Uma)' },
      { keys: ['S'], desc: 'Alternar ordem aleatória (Shuffle)' },
      { keys: ['+', '-'], desc: 'Ajustar velocidade (±0.25x)' },
    ],
  },
  {
    title: 'Navegação & Ferramentas',
    items: [
      { keys: ['Ctrl / Cmd', 'K'], desc: 'Abrir busca rápida global' },
      { keys: ['F'], desc: 'Expandir / recolher player em tela cheia' },
      { keys: ['V'], desc: 'Abrir Audio Lab (Equalizador & Visualizador)' },
      { keys: ['?'], desc: 'Exibir ou fechar este guia de atalhos' },
    ],
  },
];

export const KeyboardShortcutsModal: React.FC = () => {
  const { shortcutsModalOpen, closeShortcutsModal, registerBackHandler } = useNexus();

  useEffect(() => {
    if (!shortcutsModalOpen) return;
    const unreg = registerBackHandler('shortcuts-modal', () => {
      closeShortcutsModal();
      return true;
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeShortcutsModal();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unreg();
      window.removeEventListener('keydown', onKey);
    };
  }, [closeShortcutsModal, registerBackHandler, shortcutsModalOpen]);

  if (!shortcutsModalOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Atalhos de teclado"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(6, 5, 10, 0.78)', backdropFilter: 'blur(8px)' }}
      onClick={closeShortcutsModal}
    >
      <div
        className="w-full max-w-xl rounded-2xl border p-5 flex flex-col gap-4 nm-animate-in max-h-[85vh] overflow-y-auto"
        style={{
          backgroundColor: 'var(--nm-surface)',
          borderColor: 'var(--nm-border)',
          boxShadow: 'var(--nm-shadow)',
          color: 'var(--nm-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b" style={{ borderColor: 'var(--nm-border-subtle)' }}>
          <div className="flex items-center gap-2">
            <Keyboard className="w-5 h-5" style={{ color: 'var(--nm-accent-bright)' }} />
            <h2 className="font-display text-base font-bold">Atalhos de Teclado</h2>
          </div>
          <button
            type="button"
            onClick={closeShortcutsModal}
            aria-label="Fechar atalhos"
            className="p-1.5 rounded-lg hover:opacity-80 cursor-pointer"
            style={{ color: 'var(--nm-text-secondary)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col gap-4">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="flex flex-col gap-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--nm-text-muted)' }}>
                {group.title}
              </h3>
              <div className="divide-y rounded-xl border overflow-hidden" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                {group.items.map((item) => (
                  <div
                    key={item.desc}
                    className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                    style={{ backgroundColor: 'var(--nm-surface-muted)' }}
                  >
                    <span style={{ color: 'var(--nm-text)' }}>{item.desc}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.keys.map((k) => (
                        <kbd
                          key={k}
                          className="px-1.5 py-0.5 rounded border text-[10px] font-mono-tabular font-semibold"
                          style={{
                            backgroundColor: 'var(--nm-surface)',
                            borderColor: 'var(--nm-border)',
                            color: 'var(--nm-accent-bright)',
                          }}
                        >
                          {k}
                        </kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
