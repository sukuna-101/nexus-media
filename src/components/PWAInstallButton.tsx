import React from 'react';
import { CheckCircle2, Download, Share } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  if (isInstalled) {
    return (
      <div
        className="w-full px-3 py-2 rounded-lg border text-[11px] flex items-center gap-2"
        style={{
          backgroundColor: 'var(--nm-surface-muted)',
          borderColor: 'var(--nm-border-subtle)',
          color: 'var(--nm-success)',
        }}
      >
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>App instalado no dispositivo</span>
      </div>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="w-full min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.98]"
        style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
      >
        <Download className="w-4 h-4" />
        Instalar NEXUS MEDIA
      </button>
    );
  }

  if (isIOS) {
    return (
      <div
        className="w-full px-3 py-2 rounded-lg border text-[11px] flex items-start gap-2"
        style={{
          backgroundColor: 'var(--nm-surface-muted)',
          borderColor: 'var(--nm-border-subtle)',
          color: 'var(--nm-text-secondary)',
        }}
      >
        <Share className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: 'var(--nm-accent-bright)' }} />
        <span>No Safari, toque em Compartilhar e escolha &ldquo;Adicionar à Tela de Início&rdquo;.</span>
      </div>
    );
  }

  return null;
};
