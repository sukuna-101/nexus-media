import { strFromU8, strToU8, unzlibSync, zlibSync } from 'fflate';
import { computeSha256 } from './storageDb';

const CHUNK_SIZE = 128 * 1024; // 128 KB DataChannel chunks

export interface P2pFileOffer {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
}

export interface P2pTransferProgress {
  fileId: string;
  fileName: string;
  transferredBytes: number;
  totalBytes: number;
  speedBytesPerSec: number;
  etaSec: number;
  direction: 'send' | 'receive';
  paused: boolean;
}

export interface P2pReceivedFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  verified: boolean;
  blob: Blob;
  receivedAt: number;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  const chunk = 0x8000;
  let bin = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64u: string): Uint8Array {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function encodeCompactSdpToken(desc: RTCSessionDescriptionInit): string {
  const json = JSON.stringify({ t: desc.type, s: desc.sdp });
  const compressed = zlibSync(strToU8(json), { level: 9 });
  return `nxp2p:${bytesToBase64Url(compressed)}`;
}

export function decodeCompactSdpToken(token: string): RTCSessionDescriptionInit {
  const clean = token.trim();
  const payload = clean.startsWith('nxp2p:') ? clean.slice(6) : clean;
  const raw = unzlibSync(base64UrlToBytes(payload));
  const parsed = JSON.parse(strFromU8(raw)) as { t: RTCSdpType; s: string };
  if (!parsed || !parsed.t || !parsed.s) {
    throw new Error('Código P2P inválido ou corrompido.');
  }
  return { type: parsed.t, sdp: parsed.s };
}

function waitForIceGatheringComplete(pc: RTCPeerConnection, timeoutMs = 4500): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      pc.removeEventListener('icegatheringstatechange', onState);
      window.clearTimeout(timer);
      resolve();
    };
    const onState = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    pc.addEventListener('icegatheringstatechange', onState);
  });
}

type ControlMsg =
  | { type: 'meta'; id: string; name: string; mimeType: string; sizeBytes: number; sha256: string }
  | { type: 'eof'; id: string };

export class WebRtcP2pSession {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private paused = false;
  private pauseResolver: (() => void) | null = null;
  private incomingMeta: { id: string; name: string; mimeType: string; sizeBytes: number; sha256: string } | null = null;
  private incomingChunks: ArrayBuffer[] = [];
  private incomingBytes = 0;
  private receiveStartMs = 0;

  private onStateChange?: (state: string) => void;
  private onProgress?: (progress: P2pTransferProgress | null) => void;
  private onFileReceived?: (file: P2pReceivedFile) => void;
  private onError?: (msg: string) => void;

  constructor(callbacks: {
    onStateChange?: (state: string) => void;
    onProgress?: (progress: P2pTransferProgress | null) => void;
    onFileReceived?: (file: P2pReceivedFile) => void;
    onError?: (msg: string) => void;
  }) {
    this.onStateChange = callbacks.onStateChange;
    this.onProgress = callbacks.onProgress;
    this.onFileReceived = callbacks.onFileReceived;
    this.onError = callbacks.onError;
  }

  private createPeerConnection(): RTCPeerConnection {
    if (typeof RTCPeerConnection === 'undefined') {
      throw new Error('WebRTC não suportado neste navegador.');
    }
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    pc.onconnectionstatechange = () => {
      this.onStateChange?.(pc.connectionState);
    };
    return pc;
  }

  private attachDataChannel(dc: RTCDataChannel): void {
    this.dc = dc;
    dc.binaryType = 'arraybuffer';
    dc.bufferedAmountLowThreshold = CHUNK_SIZE * 2;

    dc.onopen = () => this.onStateChange?.('connected');
    dc.onclose = () => this.onStateChange?.('closed');
    dc.onerror = () => this.onError?.('Erro no canal P2P WebRTC.');

    dc.onmessage = async (ev) => {
      if (typeof ev.data === 'string') {
        try {
          const msg = JSON.parse(ev.data) as ControlMsg;
          if (msg.type === 'meta') {
            this.incomingMeta = {
              id: msg.id,
              name: msg.name,
              mimeType: msg.mimeType,
              sizeBytes: msg.sizeBytes,
              sha256: msg.sha256,
            };
            this.incomingChunks = [];
            this.incomingBytes = 0;
            this.receiveStartMs = performance.now();
          } else if (msg.type === 'eof' && this.incomingMeta) {
            const meta = this.incomingMeta;
            const blob = new Blob(this.incomingChunks, { type: meta.mimeType || 'application/octet-stream' });
            this.incomingMeta = null;
            this.incomingChunks = [];
            this.onProgress?.(null);

            const actualSha = (await computeSha256(blob)) ?? '';
            const verified = Boolean(meta.sha256 && actualSha === meta.sha256);
            this.onFileReceived?.({
              id: meta.id,
              name: meta.name,
              mimeType: meta.mimeType,
              sizeBytes: blob.size,
              sha256: actualSha || meta.sha256,
              verified,
              blob,
              receivedAt: Date.now(),
            });
          }
        } catch {
          this.onError?.('Mensagem de controle P2P inválida.');
        }
        return;
      }

      if (ev.data instanceof ArrayBuffer && this.incomingMeta) {
        this.incomingChunks.push(ev.data);
        this.incomingBytes += ev.data.byteLength;
        const elapsedSec = Math.max(0.05, (performance.now() - this.receiveStartMs) / 1000);
        const speed = this.incomingBytes / elapsedSec;
        const remaining = Math.max(0, this.incomingMeta.sizeBytes - this.incomingBytes);
        this.onProgress?.({
          fileId: this.incomingMeta.id,
          fileName: this.incomingMeta.name,
          transferredBytes: this.incomingBytes,
          totalBytes: this.incomingMeta.sizeBytes,
          speedBytesPerSec: speed,
          etaSec: speed > 0 ? Math.ceil(remaining / speed) : 0,
          direction: 'receive',
          paused: false,
        });
      }
    };
  }

  public async createOfferToken(): Promise<string> {
    this.close();
    const pc = this.createPeerConnection();
    this.pc = pc;
    const dc = pc.createDataChannel('nexus-p2p', { ordered: true });
    this.attachDataChannel(dc);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIceGatheringComplete(pc);
    this.onStateChange?.('offer-ready');
    return encodeCompactSdpToken(pc.localDescription!);
  }

  public async acceptOfferAndCreateAnswer(offerToken: string): Promise<string> {
    this.close();
    const pc = this.createPeerConnection();
    this.pc = pc;
    pc.ondatachannel = (ev) => {
      this.attachDataChannel(ev.channel);
    };

    const offerDesc = decodeCompactSdpToken(offerToken);
    await pc.setRemoteDescription(offerDesc);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitForIceGatheringComplete(pc);
    this.onStateChange?.('answer-ready');
    return encodeCompactSdpToken(pc.localDescription!);
  }

  public async applyAnswerToken(answerToken: string): Promise<void> {
    if (!this.pc) throw new Error('Nenhuma oferta P2P aberta para parear.');
    const answerDesc = decodeCompactSdpToken(answerToken);
    await this.pc.setRemoteDescription(answerDesc);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused && this.pauseResolver) {
      const r = this.pauseResolver;
      this.pauseResolver = null;
      r();
    }
  }

  public isConnected(): boolean {
    return this.dc?.readyState === 'open';
  }

  public async sendFile(blob: Blob, name: string, mimeType: string): Promise<void> {
    if (!this.dc || this.dc.readyState !== 'open') {
      throw new Error('Canal P2P ainda não conectado.');
    }
    const sha256 = (await computeSha256(blob)) ?? '';
    const fileId = `p2p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const metaMsg: ControlMsg = {
      type: 'meta',
      id: fileId,
      name,
      mimeType: mimeType || 'application/octet-stream',
      sizeBytes: blob.size,
      sha256,
    };
    this.dc.send(JSON.stringify(metaMsg));

    const startMs = performance.now();
    let offset = 0;

    while (offset < blob.size) {
      if (!this.dc || this.dc.readyState !== 'open') {
        throw new Error('Conexão P2P encerrada durante o envio.');
      }

      if (this.paused) {
        this.onProgress?.({
          fileId,
          fileName: name,
          transferredBytes: offset,
          totalBytes: blob.size,
          speedBytesPerSec: 0,
          etaSec: 0,
          direction: 'send',
          paused: true,
        });
        await new Promise<void>((resolve) => {
          this.pauseResolver = resolve;
        });
      }

      if (this.dc.bufferedAmount > CHUNK_SIZE * 4) {
        await new Promise<void>((resolve) => {
          const dcRef = this.dc!;
          const onLow = () => {
            dcRef.removeEventListener('bufferedamountlow', onLow);
            resolve();
          };
          dcRef.addEventListener('bufferedamountlow', onLow);
        });
      }

      const end = Math.min(blob.size, offset + CHUNK_SIZE);
      const buf = await blob.slice(offset, end).arrayBuffer();
      this.dc.send(buf);
      offset = end;

      const elapsedSec = Math.max(0.05, (performance.now() - startMs) / 1000);
      const speed = offset / elapsedSec;
      const remaining = Math.max(0, blob.size - offset);
      this.onProgress?.({
        fileId,
        fileName: name,
        transferredBytes: offset,
        totalBytes: blob.size,
        speedBytesPerSec: speed,
        etaSec: speed > 0 ? Math.ceil(remaining / speed) : 0,
        direction: 'send',
        paused: false,
      });
    }

    this.dc.send(JSON.stringify({ type: 'eof', id: fileId } satisfies ControlMsg));
    this.onProgress?.(null);
  }

  public close(): void {
    this.setPaused(false);
    try {
      this.dc?.close();
    } catch {
      // ignore
    }
    try {
      this.pc?.close();
    } catch {
      // ignore
    }
    this.dc = null;
    this.pc = null;
    this.incomingMeta = null;
    this.incomingChunks = [];
  }
}
