import React from 'react';

interface EmptyStateAction {
  label: string;
  onClick: () => void;
  icon?: React.ReactNode;
}

interface EmptyStateProps {
  title: string;
  description: string;
  icon?: React.ReactNode;
  primaryAction?: EmptyStateAction;
  secondaryAction?: EmptyStateAction;
  compact?: boolean;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  icon,
  primaryAction,
  secondaryAction,
  compact = false,
}) => {
  return (
    <div
      className={`rounded-2xl border flex flex-col items-center text-center ${
        compact ? 'p-6 gap-2.5' : 'p-8 sm:p-10 gap-3.5'
      } nm-animate-in`}
      style={{
        background: `radial-gradient(circle at 50% 0%, var(--nm-accent-soft), transparent 62%), var(--nm-surface)`,
        borderColor: 'var(--nm-border-subtle)',
        boxShadow: 'var(--nm-shadow-sm)',
      }}
    >
      {icon ? (
        <div
          className={`${
            compact ? 'w-12 h-12' : 'w-14 h-14'
          } rounded-2xl border flex items-center justify-center relative`}
          style={{
            backgroundColor: 'var(--nm-accent-soft)',
            borderColor: 'var(--nm-border)',
            color: 'var(--nm-accent-bright)',
            boxShadow: 'var(--nm-glow)',
          }}
          aria-hidden="true"
        >
          {icon}
        </div>
      ) : (
        <svg
          viewBox="0 0 80 56"
          className={compact ? 'w-14 h-10' : 'w-16 h-12'}
          aria-hidden="true"
        >
          <circle
            cx="40"
            cy="28"
            r="21"
            fill="none"
            stroke="var(--nm-border)"
            strokeWidth="1.2"
          />
          <circle
            cx="40"
            cy="28"
            r="13"
            fill="var(--nm-accent-soft)"
            stroke="var(--nm-accent)"
            strokeWidth="1.2"
          />
          <path
            d="M10 28 H22 M58 28 H70"
            stroke="var(--nm-border)"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <path
            d="M32 28 V24 M36 32 V22 M40 35 V19 M44 31 V23 M48 29 V25"
            stroke="var(--nm-accent-bright)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      )}

      <div className="max-w-md flex flex-col gap-1">
        <h3
          className={`font-display font-bold tracking-tight ${compact ? 'text-lg' : 'text-xl'}`}
          style={{ color: 'var(--nm-text)' }}
        >
          {title}
        </h3>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--nm-text-secondary)' }}>
          {description}
        </p>
      </div>

      {(primaryAction || secondaryAction) && (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {primaryAction && (
            <button
              type="button"
              onClick={primaryAction.onClick}
              className="px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer nm-btn-press"
              style={{
                backgroundColor: 'var(--nm-accent)',
                color: 'var(--nm-accent-btn-text)',
              }}
            >
              {primaryAction.icon}
              <span>{primaryAction.label}</span>
            </button>
          )}
          {secondaryAction && (
            <button
              type="button"
              onClick={secondaryAction.onClick}
              className="px-3.5 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer nm-btn-press"
              style={{
                backgroundColor: 'var(--nm-surface-muted)',
                borderColor: 'var(--nm-border-subtle)',
                color: 'var(--nm-text)',
              }}
            >
              {secondaryAction.icon}
              <span>{secondaryAction.label}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
