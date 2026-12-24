import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  canPerformTransferAction,
  constantTimeEqual,
  extractBearerToken,
  PinAttemptLimiter,
  resolveConfinedTempPath,
  sanitizeTransferFilename,
  SessionCreateLimiter,
  SessionPermissions,
  TransferRole,
} from './src/utils/transferSecurity';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface TransferFileEntry {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  uploadedAt: number;
  tempFilePath: string;
  uploadedBy: TransferRole;
}

interface TransferSession {
  code: string;
  hostToken: string;
  peerTokens: Set<string>;
  permissions: SessionPermissions;
  createdAt: number;
  expiresAt: number;
  files: TransferFileEntry[];
  activeUploads: number;
}

const SESSION_TTL_MS = 15 * 60 * 1000;
const MAX_FILE_BYTES = 100 * 1024 * 1024;
const MAX_GLOBAL_DISK_BYTES = 350 * 1024 * 1024;
const MAX_FILES_PER_SESSION = 30;
const MAX_CONCURRENT_UPLOADS_PER_SESSION = 3;
const MAX_GLOBAL_SESSIONS = 40;
const MAX_GLOBAL_ACTIVE_UPLOADS = 12;

const TRANSFER_TMP_DIR = path.join(os.tmpdir(), 'nexus-transfer-tmp');
const sessions = new Map<string, TransferSession>();
let globalActiveUploads = 0;
const pinLimiter = new PinAttemptLimiter({
  maxFailures: 8,
  windowMs: 5 * 60 * 1000,
  lockoutMs: 2 * 60 * 1000,
});
const sessionCreateLimiter = new SessionCreateLimiter({
  maxRequests: 12,
  windowMs: 60 * 1000,
});

function ensureTempDirClean(): void {
  fs.mkdirSync(TRANSFER_TMP_DIR, { recursive: true, mode: 0o700 });
  try {
    for (const entry of fs.readdirSync(TRANSFER_TMP_DIR)) {
      const target = resolveConfinedTempPath(TRANSFER_TMP_DIR, entry);
      fs.rmSync(target, { force: true });
    }
  } catch {
    // ignore startup sweep errors
  }
}

function deleteSessionFiles(session: TransferSession): void {
  for (const f of session.files) {
    try {
      fs.rmSync(f.tempFilePath, { force: true });
    } catch {
      // ignore individual unlink failure
    }
  }
  session.files = [];
}

function getGlobalDiskBytes(): number {
  let total = 0;
  for (const s of sessions.values()) {
    for (const f of s.files) total += f.sizeBytes;
  }
  return total;
}

function sweepExpiredSessions(): void {
  const now = Date.now();
  for (const [code, session] of sessions.entries()) {
    if (session.expiresAt <= now) {
      deleteSessionFiles(session);
      sessions.delete(code);
    }
  }
  pinLimiter.sweep(now);
  sessionCreateLimiter.sweep(now);
}

function resolveSessionAuth(
  session: TransferSession,
  req: express.Request
): TransferRole | null {
  const bearer = extractBearerToken(req.header('authorization'));
  const legacyHost = String(req.header('x-host-token') || '').trim();
  const candidate = bearer || legacyHost;
  if (!candidate) return null;
  if (constantTimeEqual(candidate, session.hostToken)) return 'host';
  for (const pt of session.peerTokens) {
    if (constantTimeEqual(candidate, pt)) return 'peer';
  }
  return null;
}

ensureTempDirClean();
setInterval(sweepExpiredSessions, 60_000).unref();

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), camera=(), microphone=()');
    next();
  });

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeSessions: sessions.size });
  });

  // Create ephemeral 6-digit PIN LAN transfer session
  app.post('/api/transfer/session', (req, res) => {
    sweepExpiredSessions();
    const ip = req.ip || 'unknown';
    const rate = sessionCreateLimiter.allow(ip);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        error: `Muitas sessões criadas recentemente. Aguarde ${rate.retryAfterSec}s.`,
      });
      return;
    }
    if (sessions.size >= MAX_GLOBAL_SESSIONS) {
      res.status(503).json({
        error: 'Capacidade temporária de sessões de transferência atingida. Tente novamente em instantes.',
      });
      return;
    }

    let code = String(crypto.randomInt(100000, 1000000));
    while (sessions.has(code)) {
      code = String(crypto.randomInt(100000, 1000000));
    }
    const hostToken = crypto.randomBytes(24).toString('hex');
    const now = Date.now();
    const session: TransferSession = {
      code,
      hostToken,
      peerTokens: new Set<string>(),
      permissions: { allowPeerUpload: true, allowPeerDownload: true },
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
      files: [],
      activeUploads: 0,
    };
    sessions.set(code, session);
    res.status(201).json({
      code: session.code,
      hostToken: session.hostToken,
      expiresAt: session.expiresAt,
      permissions: session.permissions,
      peerCount: 0,
      files: [],
    });
  });

  // Pair a device via 6-digit PIN -> enforces per-IP brute-force lockout and issues scoped peerToken
  app.post('/api/transfer/pair/:code', (req, res) => {
    sweepExpiredSessions();
    const ip = req.ip || 'unknown';
    const check = pinLimiter.isBlocked(ip);
    if (check.blocked) {
      res.setHeader('Retry-After', String(check.retryAfterSec));
      res.status(429).json({
        error: `Muitas tentativas de PIN inválidas. Aguarde ${check.retryAfterSec}s.`,
      });
      return;
    }

    const code = String(req.params.code || '').trim();
    const session = sessions.get(code);
    if (!/^\d{6}$/.test(code) || !session || session.expiresAt <= Date.now()) {
      const fail = pinLimiter.recordFailure(ip);
      res.status(fail.locked ? 429 : 404).json({
        error: fail.locked
          ? 'Muitas tentativas inválidas. Pareamento bloqueado temporariamente.'
          : `PIN não encontrado ou expirado (${fail.remaining} tentativa(s) restante(s)).`,
      });
      return;
    }

    pinLimiter.recordSuccess(ip);
    const peerToken = crypto.randomBytes(24).toString('hex');
    session.peerTokens.add(peerToken);
    res.status(201).json({
      code: session.code,
      peerToken,
      expiresAt: session.expiresAt,
      permissions: session.permissions,
      files: session.files.map((f) => ({
        id: f.id,
        name: f.name,
        mimeType: f.mimeType,
        sizeBytes: f.sizeBytes,
        sha256: f.sha256,
        uploadedAt: f.uploadedAt,
      })),
    });
  });

  // Update host permissions or revoke connected peers
  app.patch('/api/transfer/session/:code/permissions', express.json({ limit: '16kb' }), (req, res) => {
    sweepExpiredSessions();
    const code = String(req.params.code || '').trim();
    const session = sessions.get(code);
    if (!session || session.expiresAt <= Date.now()) {
      res.status(404).json({ error: 'Sessão não encontrada ou expirada.' });
      return;
    }
    const role = resolveSessionAuth(session, req);
    if (role !== 'host') {
      res.status(403).json({ error: 'Apenas o anfitrião pode alterar permissões da sessão.' });
      return;
    }

    const body = (req.body ?? {}) as {
      allowPeerUpload?: unknown;
      allowPeerDownload?: unknown;
      revokePeers?: unknown;
    };
    if (typeof body.allowPeerUpload === 'boolean') {
      session.permissions.allowPeerUpload = body.allowPeerUpload;
    }
    if (typeof body.allowPeerDownload === 'boolean') {
      session.permissions.allowPeerDownload = body.allowPeerDownload;
    }
    if (body.revokePeers === true) {
      session.peerTokens.clear();
    }

    res.json({
      permissions: session.permissions,
      peerCount: session.peerTokens.size,
    });
  });

  // Inspect active session (requires valid host or peer Bearer token)
  app.get('/api/transfer/session/:code', (req, res) => {
    sweepExpiredSessions();
    const code = String(req.params.code || '').trim();
    const session = sessions.get(code);
    if (!session || session.expiresAt <= Date.now()) {
      res.status(404).json({ error: 'Sessão não encontrada ou expirada.' });
      return;
    }

    const role = resolveSessionAuth(session, req);
    if (!role) {
      res.status(401).json({ error: 'Pareamento necessário (token Bearer ausente ou revogado).' });
      return;
    }

    res.json({
      code: session.code,
      role,
      expiresAt: session.expiresAt,
      permissions: session.permissions,
      peerCount: session.peerTokens.size,
      files: session.files.map((f) => ({
        id: f.id,
        name: f.name,
        mimeType: f.mimeType,
        sizeBytes: f.sizeBytes,
        sha256: f.sha256,
        uploadedAt: f.uploadedAt,
      })),
    });
  });

  // Upload binary payload streamed cleanly to disk temp storage (requires host or permitted peer token)
  app.post('/api/transfer/upload/:code', (req, res) => {
    sweepExpiredSessions();
    const code = String(req.params.code || '').trim();
    const session = sessions.get(code);
    if (!session || session.expiresAt <= Date.now()) {
      res.status(404).json({ error: 'Sessão de transferência inválida ou expirada.' });
      return;
    }

    const role = resolveSessionAuth(session, req);
    if (!role) {
      res.status(401).json({ error: 'Token de sessão inválido ou revogado.' });
      return;
    }
    if (!canPerformTransferAction(role, 'upload', session.permissions)) {
      res.status(403).json({ error: 'O anfitrião bloqueou envios de dispositivos pareados.' });
      return;
    }
    if (session.files.length >= MAX_FILES_PER_SESSION) {
      res.status(429).json({ error: `Limite de ${MAX_FILES_PER_SESSION} arquivos por sessão atingido.` });
      return;
    }
    if (session.activeUploads >= MAX_CONCURRENT_UPLOADS_PER_SESSION || globalActiveUploads >= MAX_GLOBAL_ACTIVE_UPLOADS) {
      res.status(429).json({ error: 'Muitos envios simultâneos nesta sessão. Aguarde concluir.' });
      return;
    }

    const declaredLength = Number(req.header('content-length') || '0');
    if (Number.isFinite(declaredLength) && declaredLength > MAX_FILE_BYTES) {
      res.status(413).json({ error: 'Arquivo excede o limite máximo de 100 MB por envio.' });
      return;
    }
    if (Number.isFinite(declaredLength) && getGlobalDiskBytes() + declaredLength > MAX_GLOBAL_DISK_BYTES) {
      res.status(507).json({ error: 'Limite temporário de armazenamento de transferência do servidor atingido.' });
      return;
    }

    const expectedShaRaw = req.header('x-content-sha256');
    const cleanExpectedSha = expectedShaRaw ? expectedShaRaw.trim().toLowerCase() : undefined;
    if (cleanExpectedSha !== undefined && !/^[a-f0-9]{64}$/.test(cleanExpectedSha)) {
      res.status(422).json({ error: 'Cabeçalho SHA-256 esperado inválido.' });
      return;
    }

    const safeName = sanitizeTransferFilename(String(req.header('x-file-name') || 'arquivo_recebido.bin'));
    const rawMime = String(req.header('x-file-mime') || 'application/octet-stream')
      .replace(/[\r\n\0]/g, '')
      .trim()
      .slice(0, 120);
    const mimeType =
      !rawMime || /text\/html|application\/xhtml|image\/svg\+xml|javascript|ecmascript/i.test(rawMime)
        ? 'application/octet-stream'
        : rawMime;
    const fileId = `trf-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    const tempFilePath = resolveConfinedTempPath(TRANSFER_TMP_DIR, `${fileId}.bin`);

    session.activeUploads += 1;
    globalActiveUploads += 1;

    const hash = crypto.createHash('sha256');
    const writeStream = fs.createWriteStream(tempFilePath, { mode: 0o600 });
    let bytesReceived = 0;
    let settled = false;

    const cleanupFailure = (status: number, message: string) => {
      if (settled) return;
      settled = true;
      session.activeUploads = Math.max(0, session.activeUploads - 1);
      globalActiveUploads = Math.max(0, globalActiveUploads - 1);
      try {
        req.unpipe?.(writeStream);
        req.destroy();
      } catch {
        // ignore
      }
      writeStream.destroy();
      try {
        fs.rmSync(tempFilePath, { force: true });
      } catch {
        // ignore
      }
      if (!res.headersSent) {
        res.status(status).json({ error: message });
      }
    };

    req.on('aborted', () => {
      cleanupFailure(499, 'Envio cancelado pelo dispositivo.');
    });

    req.on('error', () => {
      cleanupFailure(400, 'Falha na leitura do fluxo de envio.');
    });

    writeStream.on('error', () => {
      cleanupFailure(500, 'Falha ao gravar arquivo temporário no servidor.');
    });

    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      bytesReceived += chunk.length;
      if (bytesReceived > MAX_FILE_BYTES) {
        cleanupFailure(413, 'Arquivo excede o limite máximo de 100 MB por envio.');
        return;
      }
      if (getGlobalDiskBytes() + bytesReceived > MAX_GLOBAL_DISK_BYTES) {
        cleanupFailure(507, 'Limite temporário de armazenamento de transferência do servidor atingido.');
        return;
      }
      hash.update(chunk);
      if (!writeStream.write(chunk)) {
        req.pause();
        writeStream.once('drain', () => {
          if (!settled) req.resume();
        });
      }
    });

    req.on('end', () => {
      if (settled) return;
      writeStream.end(() => {
        if (settled) return;
        if (bytesReceived === 0) {
          cleanupFailure(400, 'Arquivo vazio ou corpo inválido.');
          return;
        }
        const actualHex = hash.digest('hex');
        if (cleanExpectedSha && !constantTimeEqual(actualHex, cleanExpectedSha)) {
          cleanupFailure(422, 'Falha na verificação de integridade SHA-256 do arquivo enviado.');
          return;
        }
        settled = true;
        session.activeUploads = Math.max(0, session.activeUploads - 1);
        globalActiveUploads = Math.max(0, globalActiveUploads - 1);

        const entry: TransferFileEntry = {
          id: fileId,
          name: safeName,
          mimeType,
          sizeBytes: bytesReceived,
          sha256: actualHex,
          uploadedAt: Date.now(),
          tempFilePath,
          uploadedBy: role,
        };
        session.files.push(entry);

        res.status(201).json({
          id: entry.id,
          name: entry.name,
          mimeType: entry.mimeType,
          sizeBytes: entry.sizeBytes,
          sha256: entry.sha256,
          uploadedAt: entry.uploadedAt,
        });
      });
    });
  });

  // Download transferred file with Bearer auth, permission check, attachment disposition, and SHA-256 header
  app.get('/api/transfer/download/:code/:fileId', (req, res) => {
    sweepExpiredSessions();
    const session = sessions.get(String(req.params.code || '').trim());
    if (!session || session.expiresAt <= Date.now()) {
      res.status(404).json({ error: 'Sessão expirada.' });
      return;
    }

    const role = resolveSessionAuth(session, req);
    if (!role) {
      res.status(401).json({ error: 'Autenticação necessária para baixar arquivos da sessão.' });
      return;
    }
    if (!canPerformTransferAction(role, 'download', session.permissions)) {
      res.status(403).json({ error: 'O anfitrião desativou downloads para dispositivos pareados.' });
      return;
    }

    const file = session.files.find((f) => f.id === req.params.fileId);
    if (!file || !fs.existsSync(file.tempFilePath)) {
      res.status(404).json({ error: 'Arquivo não encontrado na sessão.' });
      return;
    }

    const safeHeaderFilename = file.name.replace(/["\\\r\n]/g, '_');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(file.sizeBytes));
    res.setHeader('Content-Disposition', `attachment; filename="${safeHeaderFilename}"`);
    res.setHeader('X-Original-Mime', file.mimeType);
    res.setHeader('X-Content-Sha256', file.sha256);

    const stream = fs.createReadStream(file.tempFilePath);
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).json({ error: 'Erro ao ler arquivo temporário.' });
    });
    stream.pipe(res);
  });

  // Close session and purge disk temp files (requires matching hostToken)
  app.delete('/api/transfer/session/:code', (req, res) => {
    const code = String(req.params.code || '').trim();
    const session = sessions.get(code);
    if (!session) {
      res.status(404).json({ error: 'Sessão não encontrada.' });
      return;
    }
    const role = resolveSessionAuth(session, req);
    if (role !== 'host') {
      res.status(403).json({ error: 'Token do anfitrião inválido.' });
      return;
    }
    deleteSessionFiles(session);
    sessions.delete(code);
    res.json({ closed: true });
  });

  // Mount Vite middleware in dev OR serve dist/ in production
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const idx = path.join(distPath, 'index.html');
      if (fs.existsSync(idx)) res.sendFile(idx);
      else res.status(404).send('Build dist/ não encontrado.');
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = 3000;
  const httpsKeyPath = process.env.HTTPS_KEY_PATH?.trim();
  const httpsCertPath = process.env.HTTPS_CERT_PATH?.trim();

  if (
    httpsKeyPath &&
    httpsCertPath &&
    fs.existsSync(httpsKeyPath) &&
    fs.existsSync(httpsCertPath)
  ) {
    const tlsOptions = {
      key: fs.readFileSync(httpsKeyPath),
      cert: fs.readFileSync(httpsCertPath),
    };
    https.createServer(tlsOptions, app).listen(PORT, '0.0.0.0', () => {
      console.log(`NEXUS MEDIA HTTPS server running at https://0.0.0.0:${PORT}`);
    });
    return;
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NEXUS MEDIA server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NEXUS MEDIA server:', err);
  process.exit(1);
});
