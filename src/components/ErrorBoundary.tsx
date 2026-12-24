import React from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  sectionName?: string;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  showDetails: boolean;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    error: null,
    showDetails: false,
  };

  public static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error): void {
    try {
      console.error(`[NEXUS ErrorBoundary${this.props.sectionName ? `: ${this.props.sectionName}` : ''}]`, error);
    } catch {
      // ignore logging error
    }
  }

  private handleReloadSection = () => {
    this.setState({ hasError: false, error: null, showDetails: false });
  };

  public render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="rounded-2xl border p-6 flex flex-col items-center text-center gap-3 my-2"
        style={{
          backgroundColor: 'var(--nm-surface)',
          borderColor: 'var(--nm-border)',
          color: 'var(--nm-text)',
        }}
      >
        <div
          className="w-12 h-12 rounded-2xl flex items-center justify-center border"
          style={{ backgroundColor: 'var(--nm-accent-soft)', borderColor: 'var(--nm-border-subtle)' }}
        >
          <AlertTriangle className="w-6 h-6" style={{ color: 'var(--nm-warning)' }} />
        </div>

        <div className="max-w-md space-y-1">
          <h2 className="font-display text-lg font-bold">
            Algo falhou nesta seção{this.props.sectionName ? ` (${this.props.sectionName})` : ''}
          </h2>
          <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
            Sua biblioteca local e sua reprodução permanecem seguras. Você pode recarregar apenas este painel sem perder seus dados.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={this.handleReloadSection}
            className="px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Recarregar seção
          </button>

          {this.state.error && (
            <button
              type="button"
              onClick={() => this.setState((prev) => ({ showDetails: !prev.showDetails }))}
              className="px-3.5 py-2 rounded-xl border text-xs font-medium flex items-center gap-1 cursor-pointer"
              style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
            >
              Detalhes técnicos
              {this.state.showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        {this.state.showDetails && this.state.error && (
          <pre
            className="w-full max-w-xl text-left text-[11px] font-mono-tabular p-3 rounded-xl border overflow-x-auto"
            style={{
              backgroundColor: 'var(--nm-surface-muted)',
              borderColor: 'var(--nm-border-subtle)',
              color: 'var(--nm-text-secondary)',
            }}
          >
            {this.state.error.message}
            {this.state.error.stack ? `\n\n${this.state.error.stack.split('\n').slice(0, 6).join('\n')}` : ''}
          </pre>
        )}
      </div>
    );
  }
}
