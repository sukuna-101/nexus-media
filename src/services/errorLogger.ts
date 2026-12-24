import { DiagnosticLogEntry } from '../types/media';

const LS_DIAG_KEY = 'nexus_diagnostic_logs';
const MAX_LOGS = 80;

class NexusErrorLogger {
  private logs: DiagnosticLogEntry[] = [];

  constructor() {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LS_DIAG_KEY) : null;
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) this.logs = parsed.slice(0, MAX_LOGS);
    } catch {
      this.logs = [];
    }
  }

  private persist(): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LS_DIAG_KEY, JSON.stringify(this.logs.slice(0, MAX_LOGS)));
      }
    } catch {
      // Ignore storage quota errors cleanly
    }
  }

  log(level: DiagnosticLogEntry['level'], scope: string, message: string): DiagnosticLogEntry {
    const entry: DiagnosticLogEntry = {
      id: `diag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      level,
      scope,
      message,
      timestamp: Date.now(),
    };
    this.logs = [entry, ...this.logs].slice(0, MAX_LOGS);
    this.persist();
    return entry;
  }

  getLogs(): DiagnosticLogEntry[] {
    return this.logs;
  }

  clear(): void {
    this.logs = [];
    this.persist();
  }
}

export const errorLogger = new NexusErrorLogger();
