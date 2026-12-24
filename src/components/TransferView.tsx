import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FolderPlus,
  Link2,
  Pause,
  Play,
  QrCode,
  Radio,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
  UploadCloud,
  Users,
  Wifi,
  XCircle,
} from 'lucide-react';
import { useNexus } from '../context/NexusContext';
import { computeSha256 } from '../services/storageDb';
import {
  P2pReceivedFile,
  P2pTransferProgress,
  WebRtcP2pSession,
} from '../services/webrtcTransfer';
import { classifyFile, formatBytes, sanitizeFilename } from '../utils/classifier';
import { generateQrMatrix } from '../utils/qrGenerator';

interface RemoteTransferFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  sha256?: string;
  uploadedAt: number;
}

interface SessionPermissionsState {
  allowPeerUpload: boolean;
  allowPeerDownload: boolean;
}

export const TransferView: React.FC = () => {
  const { library, getBlobForMedia, importConvertedFile, pushToast } = useNexus();

  const [transport, setTransport] = useState<'p2p' | 'lan'>('lan');
  const [mode, setMode] = useState<'host' | 'connect'>('host');
  const [hostCode, setHostCode] = useState<string | null>(null);
  const [hostToken, setHostToken] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<number>(0);
  const [sessionFiles, setSessionFiles] = useState<RemoteTransferFile[]>([]);
  const [permissions, setPermissions] = useState<SessionPermissionsState>({
    allowPeerUpload: true,
    allowPeerDownload: true,
  });
  const [peerCount, setPeerCount] = useState<number>(0);

  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [connectedCode, setConnectedCode] = useState<string | null>(null);
  const [peerToken, setPeerToken] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ fileName: string; pct: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const [selectedLibraryId, setSelectedLibraryId] = useState('');

  // P2P WebRTC state
  const [p2pRole, setP2pRole] = useState<'host' | 'guest'>('host');
  const [p2pState, setP2pState] = useState<string>('idle');
  const [p2pLocalToken, setP2pLocalToken] = useState('');
  const [p2pRemoteTokenInput, setP2pRemoteTokenInput] = useState('');
  const [p2pProgress, setP2pProgress] = useState<P2pTransferProgress | null>(null);
  const [p2pPaused, setP2pPaused] = useState(false);
  const [p2pReceivedFiles, setP2pReceivedFiles] = useState<P2pReceivedFile[]>([]);
  const [p2pBusy, setP2pBusy] = useState(false);
  const p2pSessionRef = useRef<WebRtcP2pSession | null>(null);
  const p2pUploadInputRef = useRef<HTMLInputElement | null>(null);

  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const activeXhrRef = useRef<XMLHttpRequest | null>(null);

  const canWebShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    return () => {
      p2pSessionRef.current?.close();
      p2pSessionRef.current = null;
    };
  }, []);

  const ensureP2pSession = useCallback(() => {
    if (p2pSessionRef.current) return p2pSessionRef.current;
    const session = new WebRtcP2pSession({
      onStateChange: (st) => {
        setP2pState(st);
        if (st === 'connected') {
          pushToast('Canal direto WebRTC P2P conectado!', 'success');
        } else if (st === 'closed' || st === 'failed') {
          setP2pProgress(null);
        }
      },
      onProgress: (prog) => setP2pProgress(prog),
      onFileReceived: (rf) => {
        setP2pReceivedFiles((prev) => [rf, ...prev]);
        pushToast(
          rf.verified
            ? `Arquivo P2P "${rf.name}" recebido (SHA-256 verificado).`
            : `Arquivo P2P "${rf.name}" recebido (atenção: hash diferente).`,
          rf.verified ? 'success' : 'warning'
        );
      },
      onError: (msg) => pushToast(msg, 'error'),
    });
    p2pSessionRef.current = session;
    return session;
  }, [pushToast]);

  const handleP2pCreateOffer = async () => {
    setP2pBusy(true);
    try {
      const s = ensureP2pSession();
      const token = await s.createOfferToken();
      setP2pLocalToken(token);
      setP2pRemoteTokenInput('');
      pushToast('Oferta P2P gerada. Copie o código nxp2p: e envie ao outro dispositivo.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Falha ao iniciar sessão WebRTC.', 'error');
    } finally {
      setP2pBusy(false);
    }
  };

  const handleP2pAcceptOffer = async () => {
    if (!p2pRemoteTokenInput.trim()) {
      pushToast('Cole o código de oferta nxp2p: recebido do outro dispositivo.', 'warning');
      return;
    }
    setP2pBusy(true);
    try {
      const s = ensureP2pSession();
      const answer = await s.acceptOfferAndCreateAnswer(p2pRemoteTokenInput.trim());
      setP2pLocalToken(answer);
      pushToast('Resposta P2P gerada! Envie este código de volta ao anfitrião.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Código de oferta P2P inválido.', 'error');
    } finally {
      setP2pBusy(false);
    }
  };

  const handleP2pApplyAnswer = async () => {
    if (!p2pRemoteTokenInput.trim()) {
      pushToast('Cole o código de resposta nxp2p: gerado pelo dispositivo convidado.', 'warning');
      return;
    }
    setP2pBusy(true);
    try {
      await ensureP2pSession().applyAnswerToken(p2pRemoteTokenInput.trim());
      pushToast('Resposta aplicada. Aguardando abertura do canal direto P2P...', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Falha ao aplicar resposta P2P.', 'error');
    } finally {
      setP2pBusy(false);
    }
  };

  const handleP2pSendBlob = async (blob: Blob, name: string, mimeType: string) => {
    if (!p2pSessionRef.current?.isConnected()) {
      pushToast('Conecte o canal P2P primeiro antes de enviar arquivos.', 'warning');
      return;
    }
    setP2pBusy(true);
    try {
      await p2pSessionRef.current.sendFile(blob, name, mimeType);
      pushToast(`"${name}" enviado diretamente via WebRTC P2P.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Erro no envio P2P.', 'error');
    } finally {
      setP2pBusy(false);
      setP2pPaused(false);
    }
  };

  const shareBlobWithWebShare = async (blob: Blob, name: string, mimeType: string) => {
    if (!canWebShare) return;
    try {
      const file = new File([blob], name, { type: mimeType || 'application/octet-stream' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: name, files: [file] });
        return;
      }
      pushToast('Compartilhamento de arquivos não suportado para este formato neste navegador.', 'info');
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        pushToast('Não foi possível abrir o compartilhamento nativo.', 'warning');
      }
    }
  };

  const shareableLibraryItems = useMemo(
    () => library.filter((m) => Boolean(m.blobId) || Boolean(m.synthSeed)),
    [library]
  );

  const activeSessionCode = mode === 'host' ? hostCode : connectedCode;
  const activeBearerToken = mode === 'host' ? hostToken : peerToken;

  const isLocalHttpOnly =
    typeof window !== 'undefined' &&
    window.location.protocol === 'http:' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1';

  const refreshSession = useCallback(
    async (code: string, token: string) => {
      try {
        const res = await fetch(`/api/transfer/session/${encodeURIComponent(code)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          if (res.status === 404 || res.status === 401) {
            if (mode === 'host') {
              setHostCode(null);
              setHostToken(null);
            } else {
              setConnectedCode(null);
              setPeerToken(null);
            }
            if (res.status === 401) {
              pushToast('Acesso revogado pelo anfitrião ou token inválido.', 'warning');
            }
          }
          return;
        }
        const data = (await res.json()) as {
          expiresAt: number;
          files: RemoteTransferFile[];
          permissions?: SessionPermissionsState;
          peerCount?: number;
        };
        setExpiresAt(data.expiresAt);
        setSessionFiles(data.files ?? []);
        if (data.permissions) setPermissions(data.permissions);
        if (typeof data.peerCount === 'number') setPeerCount(data.peerCount);
      } catch {
        // Ignore transient poll errors
      }
    },
    [mode, pushToast]
  );

  const connectToSession = useCallback(
    async (rawCode: string) => {
      const clean = rawCode.trim();
      if (!/^\d{6}$/.test(clean)) {
        pushToast('Informe um código PIN válido de 6 dígitos.', 'warning');
        return;
      }
      setBusy(true);
      try {
        const res = await fetch(`/api/transfer/pair/${encodeURIComponent(clean)}`, { method: 'POST' });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Sessão não encontrada.');
        }
        setConnectedCode(clean);
        setPeerToken(data.peerToken);
        setExpiresAt(data.expiresAt);
        setSessionFiles(data.files ?? []);
        if (data.permissions) setPermissions(data.permissions);
        pushToast(`Pareamento seguro concluído na sessão ${clean}.`, 'success');
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Falha ao conectar à sessão.', 'error');
      } finally {
        setBusy(false);
      }
    },
    [pushToast]
  );

  // Detect ?transfer=XXXXXX from QR scan
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('transfer');
    if (code && /^\d{6}$/.test(code.trim())) {
      setMode('connect');
      setJoinCodeInput(code.trim());
      void connectToSession(code.trim());
    }
  }, [connectToSession]);

  useEffect(() => {
    if (!activeSessionCode || !activeBearerToken) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshSession(activeSessionCode, activeBearerToken);
      }
    }, 3500);
    return () => window.clearInterval(timer);
  }, [activeBearerToken, activeSessionCode, refreshSession]);

  const startHostSession = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/transfer/session', { method: 'POST' });
      if (!res.ok) throw new Error('Servidor local indisponível.');
      const data = (await res.json()) as {
        code: string;
        hostToken: string;
        expiresAt: number;
        permissions: SessionPermissionsState;
        peerCount: number;
        files: RemoteTransferFile[];
      };
      setHostCode(data.code);
      setHostToken(data.hostToken);
      setExpiresAt(data.expiresAt);
      setPermissions(data.permissions);
      setPeerCount(data.peerCount ?? 0);
      setSessionFiles(data.files ?? []);
      pushToast(`Sessão LAN criada com PIN ${data.code}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Erro ao iniciar sessão de transferência.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const updateHostPermissions = async (patch: {
    allowPeerUpload?: boolean;
    allowPeerDownload?: boolean;
    revokePeers?: boolean;
  }) => {
    if (!hostCode || !hostToken) return;
    try {
      const res = await fetch(`/api/transfer/session/${encodeURIComponent(hostCode)}/permissions`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${hostToken}`,
        },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao atualizar permissões.');
      setPermissions(data.permissions);
      setPeerCount(data.peerCount ?? 0);
      if (patch.revokePeers) pushToast('Todos os dispositivos pareados foram desconectados.', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Falha ao atualizar permissões.', 'error');
    }
  };

  const closeHostSession = async () => {
    if (!hostCode || !hostToken) return;
    try {
      await fetch(`/api/transfer/session/${encodeURIComponent(hostCode)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${hostToken}` },
      });
    } catch {
      // ignore
    }
    setHostCode(null);
    setHostToken(null);
    setSessionFiles([]);
    setPeerCount(0);
    pushToast('Sessão de transferência encerrada e arquivos temporários removidos.', 'info');
  };

  const uploadBlobToSession = async (blob: Blob, fileName: string, mimeType: string) => {
    if (!activeSessionCode || !activeBearerToken) return;
    if (blob.size > 100 * 1024 * 1024) {
      pushToast('Arquivo excede o limite de 100 MB por transferência.', 'warning');
      return;
    }

    setBusy(true);
    setUploadProgress({ fileName, pct: 0 });
    try {
      const sha256 = await computeSha256(blob);
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        activeXhrRef.current = xhr;
        xhr.open('POST', `/api/transfer/upload/${encodeURIComponent(activeSessionCode)}`);
        xhr.setRequestHeader('Authorization', `Bearer ${activeBearerToken}`);
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');
        xhr.setRequestHeader('x-file-name', encodeURIComponent(fileName));
        xhr.setRequestHeader('x-file-mime', mimeType || 'application/octet-stream');
        if (sha256) xhr.setRequestHeader('x-content-sha256', sha256);

        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            setUploadProgress({ fileName, pct: Math.round((ev.loaded / ev.total) * 100) });
          }
        };
        xhr.onload = () => {
          activeXhrRef.current = null;
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve();
          } else {
            try {
              const errData = JSON.parse(xhr.responseText);
              reject(new Error(errData.error || `Erro ${xhr.status} no envio.`));
            } catch {
              reject(new Error(`Falha no envio (${xhr.status}).`));
            }
          }
        };
        xhr.onerror = () => {
          activeXhrRef.current = null;
          reject(new Error('Erro de rede durante o envio.'));
        };
        xhr.onabort = () => {
          activeXhrRef.current = null;
          reject(new Error('Envio cancelado pelo usuário.'));
        };
        xhr.send(blob);
      });

      await refreshSession(activeSessionCode, activeBearerToken);
      pushToast(`"${fileName}" enviado com verificação SHA-256.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Erro ao enviar arquivo.', 'error');
    } finally {
      setBusy(false);
      setUploadProgress(null);
    }
  };

  const fetchAuthenticatedRemoteBlob = async (rf: RemoteTransferFile): Promise<Blob> => {
    if (!activeSessionCode || !activeBearerToken) {
      throw new Error('Sessão não autenticada.');
    }
    const res = await fetch(
      `/api/transfer/download/${encodeURIComponent(activeSessionCode)}/${encodeURIComponent(rf.id)}`,
      { headers: { Authorization: `Bearer ${activeBearerToken}` } }
    );
    if (!res.ok) {
      let msg = 'Falha ao baixar arquivo da sessão.';
      try {
        const d = await res.json();
        if (d.error) msg = d.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    const blob = await res.blob();
    if (rf.sha256) {
      const actual = await computeSha256(blob);
      if (actual && actual !== rf.sha256) {
        throw new Error('Divergência de integridade SHA-256 ao baixar o arquivo.');
      }
    }
    return blob;
  };

  const handlePublishFromLibrary = async () => {
    const media = library.find((m) => m.id === selectedLibraryId);
    if (!media) return;
    const blob = await getBlobForMedia(media);
    if (!blob) {
      pushToast('Mídia sem arquivo binário local para envio.', 'warning');
      return;
    }
    const fname = `${sanitizeFilename(media.title)}.${sanitizeFilename(media.format.toLowerCase())}`;
    await uploadBlobToSession(blob, fname, media.mimeType);
  };

  const handleImportRemoteFile = async (rf: RemoteTransferFile) => {
    setBusy(true);
    try {
      const blob = await fetchAuthenticatedRemoteBlob(rf);
      const guessedCat = classifyFile(rf.name, rf.mimeType);
      await importConvertedFile(blob, rf.name, guessedCat);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Erro ao importar arquivo recebido.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadRemoteFile = async (rf: RemoteTransferFile) => {
    setBusy(true);
    try {
      const blob = await fetchAuthenticatedRemoteBlob(rf);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = rf.name;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Erro ao baixar arquivo.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const shareUrl = useMemo(() => {
    if (!hostCode) return '';
    return `${window.location.origin}/?transfer=${hostCode}`;
  }, [hostCode]);

  const qrMatrix = useMemo(() => (shareUrl ? generateQrMatrix(shareUrl) : null), [shareUrl]);

  const copyShareLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      pushToast('Link de transferência copiado.', 'success');
    } catch {
      pushToast('Copie o link exibido na tela.', 'info');
    }
  };

  return (
    <div className="flex flex-col gap-5 nm-animate-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2" style={{ color: 'var(--nm-text)' }}>
            <Wifi className="w-6 h-6" style={{ color: 'var(--nm-accent-bright)' }} />
            Transferência entre Dispositivos (P2P & LAN)
          </h1>
          <p className="text-xs" style={{ color: 'var(--nm-text-secondary)' }}>
            Troque arquivos diretamente entre dispositivos via WebRTC P2P (sem servidor intermediário) ou via sessão LAN temporária com PIN + SHA-256.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTransport('p2p')}
            className="px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: transport === 'p2p' ? 'var(--nm-accent)' : 'var(--nm-surface)',
              borderColor: transport === 'p2p' ? 'var(--nm-accent)' : 'var(--nm-border-subtle)',
              color: transport === 'p2p' ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
            }}
          >
            <Radio className="w-3.5 h-3.5" />
            P2P Direto (WebRTC)
          </button>
          <button
            type="button"
            onClick={() => setTransport('lan')}
            className="px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: transport === 'lan' ? 'var(--nm-accent)' : 'var(--nm-surface)',
              borderColor: transport === 'lan' ? 'var(--nm-accent)' : 'var(--nm-border-subtle)',
              color: transport === 'lan' ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
            }}
          >
            <Wifi className="w-3.5 h-3.5" />
            Servidor LAN (PIN / QR)
          </button>
        </div>
      </div>

      {/* P2P Direct WebRTC Transport */}
      {transport === 'p2p' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section
            aria-label="Pareamento P2P Direto WebRTC"
            className="lg:col-span-5 rounded-xl border p-4 flex flex-col gap-3"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">Pareamento WebRTC (Zero Servidor)</span>
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-mono-tabular font-semibold"
                style={{
                  backgroundColor: p2pState === 'connected' ? 'var(--nm-success-bg)' : 'var(--nm-accent-soft)',
                  color: p2pState === 'connected' ? 'var(--nm-success)' : 'var(--nm-accent-bright)',
                }}
              >
                {p2pState === 'connected' ? 'Conectado' : p2pState === 'idle' ? 'Pronto' : p2pState}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setP2pRole('host');
                  setP2pLocalToken('');
                  setP2pRemoteTokenInput('');
                }}
                className="py-1.5 rounded-lg border font-semibold cursor-pointer"
                style={{
                  backgroundColor: p2pRole === 'host' ? 'var(--nm-accent-soft)' : 'var(--nm-surface-muted)',
                  borderColor: p2pRole === 'host' ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                  color: 'var(--nm-text)',
                }}
              >
                1. Gerar Oferta (Anfitrião)
              </button>
              <button
                type="button"
                onClick={() => {
                  setP2pRole('guest');
                  setP2pLocalToken('');
                  setP2pRemoteTokenInput('');
                }}
                className="py-1.5 rounded-lg border font-semibold cursor-pointer"
                style={{
                  backgroundColor: p2pRole === 'guest' ? 'var(--nm-accent-soft)' : 'var(--nm-surface-muted)',
                  borderColor: p2pRole === 'guest' ? 'var(--nm-accent-bright)' : 'var(--nm-border-subtle)',
                  color: 'var(--nm-text)',
                }}
              >
                2. Aceitar Oferta (Convidado)
              </button>
            </div>

            {p2pRole === 'host' ? (
              <div className="flex flex-col gap-2.5 text-xs">
                <button
                  type="button"
                  disabled={p2pBusy}
                  onClick={() => void handleP2pCreateOffer()}
                  className="py-2 px-3 rounded-lg font-semibold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                >
                  {p2pBusy ? 'Gerando Oferta ICE...' : 'Gerar Código de Oferta P2P'}
                </button>
                {p2pLocalToken && (
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                      Envie este código compacto ao outro dispositivo:
                    </span>
                    <textarea
                      readOnly
                      value={p2pLocalToken}
                      rows={3}
                      aria-label="Código de oferta P2P local"
                      className="w-full p-2 rounded-lg border text-[11px] font-mono-tabular outline-none"
                      style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard?.writeText(p2pLocalToken);
                        pushToast('Código de oferta nxp2p copiado.', 'success');
                      }}
                      className="py-1.5 px-3 rounded-lg border font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)' }}
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copiar Oferta
                    </button>
                  </div>
                )}
                {p2pLocalToken && p2pState !== 'connected' && (
                  <div className="flex flex-col gap-1.5 pt-2 border-t" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                    <span className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                      Cole o código de resposta recebido do convidado:
                    </span>
                    <textarea
                      value={p2pRemoteTokenInput}
                      onChange={(e) => setP2pRemoteTokenInput(e.target.value)}
                      placeholder="nxp2p:..."
                      rows={2}
                      aria-label="Código de resposta P2P do convidado"
                      className="w-full p-2 rounded-lg border text-[11px] font-mono-tabular outline-none"
                      style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                    />
                    <button
                      type="button"
                      disabled={p2pBusy || !p2pRemoteTokenInput.trim()}
                      onClick={() => void handleP2pApplyAnswer()}
                      className="py-1.5 px-3 rounded-lg font-semibold cursor-pointer disabled:opacity-45"
                      style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                    >
                      Conectar Canal P2P
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-2.5 text-xs">
                <span className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                  Cole o código de oferta nxp2p: gerado no dispositivo anfitrião:
                </span>
                <textarea
                  value={p2pRemoteTokenInput}
                  onChange={(e) => setP2pRemoteTokenInput(e.target.value)}
                  placeholder="nxp2p:..."
                  rows={3}
                  aria-label="Código de oferta P2P recebido"
                  className="w-full p-2 rounded-lg border text-[11px] font-mono-tabular outline-none"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                />
                <button
                  type="button"
                  disabled={p2pBusy || !p2pRemoteTokenInput.trim()}
                  onClick={() => void handleP2pAcceptOffer()}
                  className="py-2 px-3 rounded-lg font-semibold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                >
                  {p2pBusy ? 'Gerando Resposta...' : 'Aceitar e Gerar Código de Resposta'}
                </button>
                {p2pLocalToken && (
                  <div className="flex flex-col gap-1.5 pt-2 border-t" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                    <span className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                      Envie esta resposta de volta para o anfitrião finalizar:
                    </span>
                    <textarea
                      readOnly
                      value={p2pLocalToken}
                      rows={3}
                      aria-label="Código de resposta P2P local"
                      className="w-full p-2 rounded-lg border text-[11px] font-mono-tabular outline-none"
                      style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard?.writeText(p2pLocalToken);
                        pushToast('Resposta nxp2p copiada.', 'success');
                      }}
                      className="py-1.5 px-3 rounded-lg border font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                      style={{ borderColor: 'var(--nm-border-subtle)' }}
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copiar Resposta
                    </button>
                  </div>
                )}
              </div>
            )}

            {p2pState !== 'idle' && (
              <button
                type="button"
                onClick={() => {
                  p2pSessionRef.current?.close();
                  p2pSessionRef.current = null;
                  setP2pState('idle');
                  setP2pLocalToken('');
                  setP2pRemoteTokenInput('');
                  setP2pProgress(null);
                }}
                className="mt-1 py-1.5 px-3 rounded-lg border text-xs font-medium cursor-pointer"
                style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-error)' }}
              >
                Reiniciar / Encerrar Sessão P2P
              </button>
            )}
          </section>

          <section
            aria-label="Envio e recebimento P2P"
            className="lg:col-span-7 rounded-xl border p-4 flex flex-col gap-3"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Transferência Direta de Arquivos ({p2pReceivedFiles.length})</h2>
            </div>

            {p2pProgress && (
              <div
                className="rounded-xl border p-3 flex flex-col gap-2 text-xs"
                style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-accent-bright)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold truncate">
                    {p2pProgress.direction === 'send' ? 'Enviando' : 'Recebendo'}: {p2pProgress.fileName}
                  </span>
                  <div className="flex items-center gap-2 font-mono-tabular text-[11px]">
                    <span>
                      {p2pProgress.totalBytes > 0
                        ? Math.round((p2pProgress.transferredBytes / p2pProgress.totalBytes) * 100)
                        : 0}
                      %
                    </span>
                    <span>{formatBytes(p2pProgress.speedBytesPerSec)}/s</span>
                    <span>ETA {p2pProgress.etaSec}s</span>
                    {p2pProgress.direction === 'send' && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = !p2pPaused;
                          setP2pPaused(next);
                          p2pSessionRef.current?.setPaused(next);
                        }}
                        className="px-2 py-0.5 rounded border flex items-center gap-1 cursor-pointer"
                        style={{ borderColor: 'var(--nm-border-subtle)' }}
                      >
                        {p2pPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                        {p2pPaused ? 'Retomar' : 'Pausar'}
                      </button>
                    )}
                  </div>
                </div>
                <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--nm-slider-track)' }}>
                  <div
                    className="h-full transition-all"
                    style={{
                      width: `${
                        p2pProgress.totalBytes > 0
                          ? Math.min(100, Math.round((p2pProgress.transferredBytes / p2pProgress.totalBytes) * 100))
                          : 0
                      }%`,
                      backgroundColor: 'var(--nm-accent-bright)',
                    }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pb-2 border-b" style={{ borderColor: 'var(--nm-border-subtle)' }}>
              <input
                ref={p2pUploadInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  void (async () => {
                    for (const f of files) {
                      await handleP2pSendBlob(f, f.name, f.type);
                    }
                  })();
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={p2pState !== 'connected' || p2pBusy}
                onClick={() => p2pUploadInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
              >
                <UploadCloud className="w-3.5 h-3.5" />
                Enviar Arquivo P2P
              </button>

              <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                <select
                  aria-label="Selecionar mídia da biblioteca para P2P"
                  value={selectedLibraryId}
                  onChange={(e) => setSelectedLibraryId(e.target.value)}
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border text-xs outline-none"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <option value="">Selecionar mídia da biblioteca...</option>
                  {shareableLibraryItems.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title} ({m.format})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!selectedLibraryId || p2pState !== 'connected' || p2pBusy}
                  onClick={async () => {
                    const media = library.find((m) => m.id === selectedLibraryId);
                    if (!media) return;
                    const blob = await getBlobForMedia(media);
                    if (!blob) {
                      pushToast('Mídia sem binário local para envio P2P.', 'warning');
                      return;
                    }
                    const fname = `${sanitizeFilename(media.title)}.${sanitizeFilename(media.format.toLowerCase())}`;
                    await handleP2pSendBlob(blob, fname, media.mimeType);
                  }}
                  className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 cursor-pointer disabled:opacity-45"
                  style={{ borderColor: 'var(--nm-border)' }}
                >
                  <Send className="w-3.5 h-3.5" />
                  Enviar
                </button>
              </div>
            </div>

            {p2pReceivedFiles.length === 0 ? (
              <p className="text-xs py-10 text-center" style={{ color: 'var(--nm-text-secondary)' }}>
                {p2pState === 'connected'
                  ? 'Canal conectado! Envie ou aguarde arquivos em chunks de 128 KB com verificação SHA-256.'
                  : 'Conclua o pareamento ao lado usando os códigos compactos nxp2p: (sem necessidade de servidor LAN).'}
              </p>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                {p2pReceivedFiles.map((rf) => (
                  <div key={rf.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="font-semibold truncate">{rf.name}</p>
                        <span
                          className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                          style={{
                            backgroundColor: rf.verified ? 'var(--nm-success-bg)' : 'var(--nm-accent-soft)',
                            color: rf.verified ? 'var(--nm-success)' : 'var(--nm-warning)',
                          }}
                        >
                          {rf.verified ? 'SHA-256 OK' : 'Sem confirmação'}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono-tabular truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                        {formatBytes(rf.sizeBytes)} · {rf.mimeType}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {canWebShare && (
                        <button
                          type="button"
                          onClick={() => void shareBlobWithWebShare(rf.blob, rf.name, rf.mimeType)}
                          className="px-2 py-1 rounded border text-[11px] flex items-center gap-1 cursor-pointer"
                          style={{ borderColor: 'var(--nm-border-subtle)' }}
                        >
                          <Share2 className="w-3 h-3" />
                          Compartilhar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const url = URL.createObjectURL(rf.blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = rf.name;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                        className="px-2.5 py-1 rounded border text-[11px] flex items-center gap-1 cursor-pointer"
                        style={{ borderColor: 'var(--nm-border-subtle)' }}
                      >
                        <Download className="w-3 h-3" />
                        Baixar
                      </button>
                      <button
                        type="button"
                        onClick={() => void importConvertedFile(rf.blob, rf.name, classifyFile(rf.name, rf.mimeType))}
                        className="px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                        style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                      >
                        <FolderPlus className="w-3 h-3" />
                        Importar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {transport === 'lan' && (
        <>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMode('host')}
              className="px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: mode === 'host' ? 'var(--nm-accent)' : 'var(--nm-surface)',
                borderColor: mode === 'host' ? 'var(--nm-accent)' : 'var(--nm-border-subtle)',
                color: mode === 'host' ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
              }}
            >
              <QrCode className="w-3.5 h-3.5" />
              Gerar Sessão / Enviar
            </button>
            <button
              type="button"
              onClick={() => setMode('connect')}
              className="px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: mode === 'connect' ? 'var(--nm-accent)' : 'var(--nm-surface)',
                borderColor: mode === 'connect' ? 'var(--nm-accent)' : 'var(--nm-border-subtle)',
                color: mode === 'connect' ? 'var(--nm-accent-btn-text)' : 'var(--nm-text-secondary)',
              }}
            >
              <Link2 className="w-3.5 h-3.5" />
              Conectar por PIN
            </button>
          </div>

      {/* Honest LAN Security Note */}
      <div
        className="rounded-xl border px-3.5 py-2.5 flex items-start gap-2.5 text-xs"
        style={{
          backgroundColor: 'var(--nm-surface)',
          borderColor: isLocalHttpOnly ? 'var(--nm-warning)' : 'var(--nm-border-subtle)',
          color: 'var(--nm-text-secondary)',
        }}
      >
        <AlertTriangle
          className="w-4 h-4 shrink-0 mt-0.5"
          style={{ color: isLocalHttpOnly ? 'var(--nm-warning)' : 'var(--nm-accent-bright)' }}
        />
        <span>
          {isLocalHttpOnly
            ? 'Conexão HTTP na rede local: use apenas em Wi-Fi confiável. O tráfego é autenticado por PIN + token temporário e validado por SHA-256, mas não possui criptografia TLS ponta-a-ponta neste endereço LAN.'
            : 'Todos os arquivos enviados recebem assinatura SHA-256 e ficam isolados em pasta temporária do servidor, exigindo Bearer token de pareamento para leitura ou envio.'}
        </span>
      </div>

      {/* Active Upload Progress Bar */}
      {uploadProgress && (
        <div
          className="rounded-xl border p-3 flex flex-col gap-2 text-xs"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-accent-bright)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold truncate">Enviando: {uploadProgress.fileName}</span>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono-tabular">{uploadProgress.pct}%</span>
              <button
                type="button"
                onClick={() => activeXhrRef.current?.abort()}
                className="px-2 py-0.5 rounded border text-[11px] flex items-center gap-1 cursor-pointer"
                style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-error)' }}
              >
                <XCircle className="w-3 h-3" />
                Cancelar
              </button>
            </div>
          </div>
          <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--nm-slider-track)' }}>
            <div
              className="h-full transition-all"
              style={{ width: `${uploadProgress.pct}%`, backgroundColor: 'var(--nm-accent-bright)' }}
            />
          </div>
        </div>
      )}

      {/* Host Session Panel */}
      {mode === 'host' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section
            aria-label="Pareamento e QR Code"
            className="lg:col-span-5 rounded-xl border p-4 flex flex-col items-center text-center gap-3"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            {!hostCode ? (
              <div className="py-8 flex flex-col items-center gap-3">
                <QrCode className="w-10 h-10" style={{ color: 'var(--nm-accent-bright)' }} />
                <p className="text-sm font-semibold">Criar Sessão Temporária Protegida</p>
                <p className="text-xs max-w-xs" style={{ color: 'var(--nm-text-secondary)' }}>
                  Gere um PIN único de 6 dígitos e QR Code para trocar arquivos entre celular e computador sem conta ou nuvem externa.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void startHostSession()}
                  className="px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                >
                  {busy ? 'Gerando PIN...' : 'Gerar Código PIN e QR'}
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between w-full text-xs">
                  <span className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--nm-accent-bright)' }}>
                    <ShieldCheck className="w-4 h-4" />
                    Sessão Ativa ({peerCount} pareado{peerCount === 1 ? '' : 's'})
                  </span>
                  <span className="font-mono-tabular text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                    Expira às {new Date(expiresAt).toLocaleTimeString()}
                  </span>
                </div>

                <div className="px-5 py-2.5 rounded-xl border" style={{ backgroundColor: 'var(--nm-bg)', borderColor: 'var(--nm-border)' }}>
                  <span className="text-[10px] uppercase tracking-widest block" style={{ color: 'var(--nm-text-muted)' }}>
                    PIN de Pareamento
                  </span>
                  <span className="font-mono-tabular text-3xl font-bold tracking-[0.25em]" style={{ color: 'var(--nm-accent-bright)' }}>
                    {hostCode}
                  </span>
                </div>

                {qrMatrix && (
                  <div className="p-3 rounded-xl bg-white border">
                    <svg
                      width={168}
                      height={168}
                      viewBox={`0 0 ${qrMatrix.length} ${qrMatrix.length}`}
                      role="img"
                      aria-label={`QR Code para conectar à sessão ${hostCode}`}
                    >
                      <rect width={qrMatrix.length} height={qrMatrix.length} fill="#FFFFFF" />
                      {qrMatrix.map((row, r) =>
                        row.map((dark, c) =>
                          dark ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0A090B" /> : null
                        )
                      )}
                    </svg>
                  </div>
                )}

                {/* Host Granular Controls */}
                <div
                  className="w-full rounded-lg border p-2.5 flex flex-col gap-2 text-left text-xs"
                  style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                >
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Permitir envio de peers</span>
                    <input
                      type="checkbox"
                      checked={permissions.allowPeerUpload}
                      onChange={(e) => void updateHostPermissions({ allowPeerUpload: e.target.checked })}
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Permitir download por peers</span>
                    <input
                      type="checkbox"
                      checked={permissions.allowPeerDownload}
                      onChange={(e) => void updateHostPermissions({ allowPeerDownload: e.target.checked })}
                    />
                  </label>
                  {peerCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void updateHostPermissions({ revokePeers: true })}
                      className="mt-0.5 py-1 px-2.5 rounded border text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                      style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-warning)' }}
                    >
                      <Users className="w-3.5 h-3.5" />
                      Revogar Tokens dos Peers ({peerCount})
                    </button>
                  )}
                </div>

                <div className="w-full flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void copyShareLink()}
                    className="flex-1 py-1.5 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                    style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text)' }}
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copiado' : 'Copiar Link'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void closeHostSession()}
                    className="py-1.5 px-3 rounded-lg border text-xs font-medium flex items-center gap-1 cursor-pointer"
                    style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-error)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Encerrar
                  </button>
                </div>
              </>
            )}
          </section>

          <section
            aria-label="Arquivos na sessão"
            className="lg:col-span-7 rounded-xl border p-4 flex flex-col gap-3"
            style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Arquivos na Sessão ({sessionFiles.length})</h2>
              {hostCode && hostToken && (
                <button
                  type="button"
                  onClick={() => void refreshSession(hostCode, hostToken)}
                  className="px-2.5 py-1 rounded-lg border text-[11px] flex items-center gap-1 cursor-pointer"
                  style={{ borderColor: 'var(--nm-border-subtle)' }}
                >
                  <RefreshCw className="w-3 h-3" />
                  Atualizar
                </button>
              )}
            </div>

            {hostCode && (
              <div className="flex flex-wrap items-center gap-2 pb-2 border-b" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                <input
                  ref={uploadInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    files.forEach((f) => void uploadBlobToSession(f, f.name, f.type));
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => uploadInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  Enviar Arquivo Local
                </button>

                <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                  <select
                    aria-label="Compartilhar item da biblioteca"
                    value={selectedLibraryId}
                    onChange={(e) => setSelectedLibraryId(e.target.value)}
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border text-xs outline-none"
                    style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
                  >
                    <option value="">Selecionar mídia da biblioteca...</option>
                    {shareableLibraryItems.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title} ({m.format})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!selectedLibraryId || busy}
                    onClick={() => void handlePublishFromLibrary()}
                    className="px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 cursor-pointer disabled:opacity-45"
                    style={{ borderColor: 'var(--nm-border)' }}
                  >
                    <Send className="w-3.5 h-3.5" />
                    Enviar
                  </button>
                </div>
              </div>
            )}

            {sessionFiles.length === 0 ? (
              <p className="text-xs py-10 text-center" style={{ color: 'var(--nm-text-secondary)' }}>
                {hostCode
                  ? 'Nenhum arquivo publicado ainda. Envie mídias deste dispositivo ou do dispositivo pareado usando o PIN.'
                  : 'Inicie uma sessão ao lado para começar a enviar ou receber arquivos.'}
              </p>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                {sessionFiles.map((rf) => (
                  <div key={rf.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold truncate">{rf.name}</p>
                      <p className="text-[11px] font-mono-tabular truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                        {formatBytes(rf.sizeBytes)} · {rf.mimeType}
                        {rf.sha256 ? ` · SHA-256 ${rf.sha256.slice(0, 10)}…` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {canWebShare && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            try {
                              const b = await fetchAuthenticatedRemoteBlob(rf);
                              await shareBlobWithWebShare(b, rf.name, rf.mimeType);
                            } catch (err) {
                              pushToast(err instanceof Error ? err.message : 'Erro ao compartilhar.', 'error');
                            }
                          }}
                          className="px-2 py-1 rounded border text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-45"
                          style={{ borderColor: 'var(--nm-border-subtle)' }}
                        >
                          <Share2 className="w-3 h-3" />
                          Compartilhar
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDownloadRemoteFile(rf)}
                        className="px-2.5 py-1 rounded border text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-45"
                        style={{ borderColor: 'var(--nm-border-subtle)' }}
                      >
                        <Download className="w-3 h-3" />
                        Baixar
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleImportRemoteFile(rf)}
                        className="px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-45"
                        style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                      >
                        <FolderPlus className="w-3 h-3" />
                        Importar na Biblioteca
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Peer Connect Panel */}
      {mode === 'connect' && (
        <section
          aria-label="Conectar a uma sessão por PIN"
          className="rounded-xl border p-4 flex flex-col gap-4"
          style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void connectToSession(joinCodeInput);
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Digite o PIN de 6 dígitos (ex: 482910)"
              aria-label="Código PIN de 6 dígitos"
              className="px-3.5 py-2 rounded-lg border text-xs font-mono-tabular outline-none w-64"
              style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
            />
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
            >
              {busy ? 'Pareando...' : 'Parear e Conectar'}
            </button>
          </form>

          {connectedCode && peerToken && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                <div className="flex flex-col">
                  <span className="text-xs font-semibold" style={{ color: 'var(--nm-accent-bright)' }}>
                    Conectado à sessão {connectedCode} ({sessionFiles.length} arquivo(s))
                  </span>
                  <span className="text-[11px]" style={{ color: 'var(--nm-text-secondary)' }}>
                    Permissões: {permissions.allowPeerUpload ? 'Envio liberado' : 'Envio bloqueado'} ·{' '}
                    {permissions.allowPeerDownload ? 'Download liberado' : 'Download bloqueado'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    ref={uploadInputRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []);
                      files.forEach((f) => void uploadBlobToSession(f, f.name, f.type));
                      e.target.value = '';
                    }}
                  />
                  {permissions.allowPeerUpload && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => uploadInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                    >
                      <UploadCloud className="w-3.5 h-3.5" />
                      Enviar para Sessão
                    </button>
                  )}
                </div>
              </div>

              {sessionFiles.length === 0 ? (
                <p className="text-xs py-6 text-center" style={{ color: 'var(--nm-text-secondary)' }}>
                  Nenhum arquivo compartilhado ainda nesta sessão.
                </p>
              ) : (
                <div className="divide-y" style={{ borderColor: 'var(--nm-border-subtle)' }}>
                  {sessionFiles.map((rf) => (
                    <div key={rf.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold truncate">{rf.name}</p>
                        <p className="text-[11px] font-mono-tabular truncate" style={{ color: 'var(--nm-text-secondary)' }}>
                          {formatBytes(rf.sizeBytes)} · {rf.mimeType}
                          {rf.sha256 ? ` · SHA-256 ${rf.sha256.slice(0, 10)}…` : ''}
                        </p>
                      </div>
                      {permissions.allowPeerDownload && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDownloadRemoteFile(rf)}
                            className="px-2.5 py-1 rounded border text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-45"
                            style={{ borderColor: 'var(--nm-border-subtle)' }}
                          >
                            <Download className="w-3 h-3" />
                            Baixar
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleImportRemoteFile(rf)}
                            className="px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-45"
                            style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
                          >
                            <FolderPlus className="w-3 h-3" />
                            Aprovar e Importar
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
              </>
            )}
          </section>
        )}
        </>
      )}
    </div>
  );
};
