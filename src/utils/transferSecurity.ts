import crypto from 'node:crypto';
import path from 'node:path';

export interface SessionPermissions {
  allowPeerUpload: boolean;
  allowPeerDownload: boolean;
}

export type TransferRole = 'host' | 'peer';
export type TransferAction = 'upload' | 'download' | 'manage' | 'inspect';

export function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function extractBearerToken(authHeader?: string | string[]): string {
  if (!authHeader) return '';
  const raw = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  const match = /^Bearer\s+(.+)$/i.exec(String(raw).trim());
  return match ? match[1].trim() : '';
}

export function sanitizeTransferFilename(raw: string): string {
  let decoded = raw || 'arquivo.bin';
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Keep raw if malformed percent-encoding
  }
  const base = path.basename(decoded);
  const cleaned = base.replace(/[^a-zA-Z0-9._\- ()]/g, '_').slice(0, 140);
  if (!cleaned || cleaned === '.' || cleaned === '..') return 'arquivo.bin';
  return cleaned;
}

export function resolveConfinedTempPath(baseDir: string, fileKey: string): string {
  const safeKey = path.basename(fileKey).replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!safeKey || safeKey === '.' || safeKey === '..') {
    throw new Error('Nome de arquivo temporário inválido.');
  }
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, safeKey);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Caminho temporário fora do diretório confinado.');
  }
  return resolvedTarget;
}

export function verifySha256Hex(
  buffer: Buffer,
  expectedHex?: string
): { valid: boolean; actualHex: string } {
  const actualHex = crypto.createHash('sha256').update(buffer).digest('hex');
  if (!expectedHex) {
    return { valid: true, actualHex };
  }
  const cleanExpected = expectedHex.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(cleanExpected)) {
    return { valid: false, actualHex };
  }
  return { valid: constantTimeEqual(actualHex, cleanExpected), actualHex };
}

export function canPerformTransferAction(
  role: TransferRole,
  action: TransferAction,
  permissions: SessionPermissions
): boolean {
  if (role === 'host') return true;
  if (action === 'manage') return false;
  if (action === 'inspect') return true;
  if (action === 'upload') return permissions.allowPeerUpload;
  if (action === 'download') return permissions.allowPeerDownload;
  return false;
}

interface AttemptRecord {
  failures: number;
  lockedUntil: number;
  windowResetAt: number;
}

export class PinAttemptLimiter {
  private readonly records = new Map<string, AttemptRecord>();
  private readonly maxFailures: number;
  private readonly windowMs: number;
  private readonly lockoutMs: number;

  constructor(opts?: { maxFailures?: number; windowMs?: number; lockoutMs?: number }) {
    this.maxFailures = opts?.maxFailures ?? 8;
    this.windowMs = opts?.windowMs ?? 5 * 60 * 1000;
    this.lockoutMs = opts?.lockoutMs ?? 2 * 60 * 1000;
  }

  isBlocked(ip: string, now = Date.now()): { blocked: boolean; retryAfterSec: number } {
    const rec = this.records.get(ip);
    if (!rec) return { blocked: false, retryAfterSec: 0 };
    if (rec.lockedUntil > now) {
      return {
        blocked: true,
        retryAfterSec: Math.max(1, Math.ceil((rec.lockedUntil - now) / 1000)),
      };
    }
    if (rec.windowResetAt <= now) {
      this.records.delete(ip);
    }
    return { blocked: false, retryAfterSec: 0 };
  }

  recordFailure(ip: string, now = Date.now()): { locked: boolean; remaining: number } {
    const existing = this.records.get(ip);
    const active = existing && existing.windowResetAt > now ? existing : null;
    const failures = (active?.failures ?? 0) + 1;
    const locked = failures >= this.maxFailures;
    this.records.set(ip, {
      failures,
      windowResetAt: active?.windowResetAt ?? now + this.windowMs,
      lockedUntil: locked ? now + this.lockoutMs : 0,
    });
    return {
      locked,
      remaining: Math.max(0, this.maxFailures - failures),
    };
  }

  recordSuccess(ip: string): void {
    this.records.delete(ip);
  }

  sweep(now = Date.now()): void {
    for (const [ip, rec] of this.records.entries()) {
      if (rec.lockedUntil <= now && rec.windowResetAt <= now) {
        this.records.delete(ip);
      }
    }
  }
}

export class SessionCreateLimiter {
  private readonly timestamps = new Map<string, number[]>();
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(opts?: { maxRequests?: number; windowMs?: number }) {
    this.maxRequests = opts?.maxRequests ?? 10;
    this.windowMs = opts?.windowMs ?? 60 * 1000;
  }

  allow(ip: string, now = Date.now()): { allowed: boolean; retryAfterSec: number } {
    const cutoff = now - this.windowMs;
    const prev = (this.timestamps.get(ip) ?? []).filter((t) => t > cutoff);
    if (prev.length >= this.maxRequests) {
      const oldest = prev[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.timestamps.set(ip, prev);
      return { allowed: false, retryAfterSec };
    }
    prev.push(now);
    this.timestamps.set(ip, prev);
    return { allowed: true, retryAfterSec: 0 };
  }

  sweep(now = Date.now()): void {
    const cutoff = now - this.windowMs;
    for (const [ip, list] of this.timestamps.entries()) {
      const fresh = list.filter((t) => t > cutoff);
      if (fresh.length === 0) {
        this.timestamps.delete(ip);
      } else {
        this.timestamps.set(ip, fresh);
      }
    }
  }
}
